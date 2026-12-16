const express = require('express');
const { pool, query, queryOne, transaction, getSettings, parseImageList, attachProductImages } = require('../config/db');
const { requireAdmin } = require('../middleware/auth');

const router = express.Router();
router.use(requireAdmin);

router.get('/summary', async (_req, res, next) => {
  try {
    const count = async (sql) => Number((await queryOne(sql)).n || 0);
    const omzet = await count("SELECT COALESCE(SUM(total), 0) AS n FROM orders WHERE status = 'selesai'");
    const biaya = await count('SELECT COALESCE(SUM(nominal), 0) AS n FROM expenses');
    res.json({
      pesanan: await count('SELECT COUNT(*) AS n FROM orders'),
      menunggu_bayar: await count("SELECT COUNT(*) AS n FROM orders WHERE status = 'menunggu_bayar'"),
      diproses: await count("SELECT COUNT(*) AS n FROM orders WHERE status IN ('diproses','siap_diambil','dikirim')"),
      omzet,
      biaya_operasional: biaya,
      laba_bersih: omzet - biaya,
      produk: await count('SELECT COUNT(*) AS n FROM products WHERE is_active = 1'),
      pelanggan: await count('SELECT COUNT(*) AS n FROM users'),
      keluhan_baru: await count("SELECT COUNT(*) AS n FROM complaints WHERE status = 'baru'"),
      janji_temu_menunggu: await count("SELECT COUNT(*) AS n FROM appointments WHERE status = 'menunggu'")
    });
  } catch (err) {
    next(err);
  }
});

router.get('/orders', async (_req, res, next) => {
  try {
    res.json(await query('SELECT * FROM orders ORDER BY id DESC'));
  } catch (err) {
    next(err);
  }
});

router.get('/orders/:kode/items', async (req, res, next) => {
  try {
    const o = await queryOne('SELECT id, kode, ukuran, catatan, sewa_mulai, sewa_selesai FROM orders WHERE kode = ?', [
      req.params.kode
    ]);
    if (!o) return res.status(404).json({ error: 'Pesanan tidak ada.' });
    const items = await query(
      `SELECT oi.qty, oi.varian, oi.harga_satuan, p.nama
       FROM order_items oi
       JOIN products p ON p.id = oi.product_id
       WHERE oi.order_id = ?`,
      [o.id]
    );
    res.json({ ...o, items });
  } catch (err) {
    next(err);
  }
});

router.put('/orders/:kode/status', async (req, res, next) => {
  try {
    const o = await queryOne('SELECT * FROM orders WHERE kode = ?', [req.params.kode]);
    if (!o) return res.status(404).json({ error: 'Pesanan tidak ada.' });

    const s = await getSettings();
    await transaction(async (conn) => {
      await conn.execute('UPDATE orders SET status = ? WHERE id = ?', [req.body.status, o.id]);

      // Kembalikan stok otomatis jika pesanan dibatalkan
      if (req.body.status === 'batal' && o.status !== 'batal') {
        const [items] = await conn.execute(
          `SELECT oi.product_id, oi.qty, p.is_custom
           FROM order_items oi
           JOIN products p ON p.id = oi.product_id
           WHERE oi.order_id = ?`,
          [o.id]
        );
        for (const it of items) {
          if (!it.is_custom) {
            await conn.execute('UPDATE products SET stok = stok + ? WHERE id = ?', [it.qty, it.product_id]);
          }
        }
      }

      if (req.body.status === 'selesai' && o.status !== 'selesai' && o.user_id) {
        const poin = Math.floor(o.total / Number(s.poin_per_rupiah || 10000));
        if (poin > 0) {
          await conn.execute('UPDATE users SET poin = poin + ? WHERE id = ?', [poin, o.user_id]);
          await conn.execute(
            'INSERT INTO point_logs (user_id, order_id, poin, keterangan) VALUES (?, ?, ?, ?)',
            [o.user_id, o.id, poin, 'Pesanan ' + o.kode]
          );
        }
      }
    });
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.put('/orders/:kode/bayar', async (req, res, next) => {
  try {
    if (!['belum', 'menunggu_verifikasi', 'lunas'].includes(req.body.status_bayar)) {
      return res.status(400).json({ error: 'Status bayar tidak valid.' });
    }
    await pool.execute('UPDATE orders SET status_bayar = ? WHERE kode = ?', [
      req.body.status_bayar,
      req.params.kode
    ]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Update Ekspedisi & Nomor Resi Antarpulau
router.put('/orders/:kode/resi', async (req, res, next) => {
  try {
    const { ekspedisi, no_resi } = req.body;
    await pool.execute('UPDATE orders SET ekspedisi = ?, no_resi = ? WHERE kode = ?', [
      (ekspedisi || '').trim(),
      (no_resi || '').trim(),
      req.params.kode
    ]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.get('/users', async (_req, res, next) => {
  try {
    res.json(
      await query(
        'SELECT id, nama, email, no_wa, kota, segmen, poin, role, created_at FROM users ORDER BY id DESC'
      )
    );
  } catch (err) {
    next(err);
  }
});

router.get('/appointments', async (_req, res, next) => {
  try {
    res.json(await query('SELECT * FROM appointments ORDER BY tanggal ASC, id DESC'));
  } catch (err) {
    next(err);
  }
});

router.put('/appointments/:id', async (req, res, next) => {
  try {
    await pool.execute('UPDATE appointments SET status = ? WHERE id = ?', [
      req.body.status,
      req.params.id
    ]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.get('/complaints', async (_req, res, next) => {
  try {
    res.json(await query('SELECT * FROM complaints ORDER BY id DESC'));
  } catch (err) {
    next(err);
  }
});

router.put('/complaints/:id', async (req, res, next) => {
  try {
    await pool.execute('UPDATE complaints SET status = ?, tanggapan_admin = ? WHERE id = ?', [
      req.body.status,
      req.body.tanggapan_admin || '',
      req.params.id
    ]);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.get('/settings', async (_req, res, next) => {
  try {
    res.json(await getSettings());
  } catch (err) {
    next(err);
  }
});

router.put('/settings', async (req, res, next) => {
  try {
    await transaction(async (conn) => {
      for (const [kunci, nilai] of Object.entries(req.body || {})) {
        await conn.execute(
          'INSERT INTO settings (kunci, nilai) VALUES (?, ?) ON DUPLICATE KEY UPDATE nilai = VALUES(nilai)',
          [kunci, String(nilai)]
        );
      }
    });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Produk (mendukung banyak foto via tabel product_images)
const PRODUCT_COLS = [
  'category_id',
  'nama',
  'deskripsi',
  'cerita_motif',
  'nama_penenun',
  'asal_daerah',
  'kode_keaslian',
  'harga',
  'stok',
  'varian',
  'estimasi_hari',
  'gambar_url',
  'video_url',
  'is_custom',
  'is_active'
];

async function syncProductImages(conn, productId, extraImages) {
  await conn.execute('DELETE FROM product_images WHERE product_id = ?', [productId]);
  for (let i = 0; i < extraImages.length; i++) {
    await conn.execute(
      'INSERT INTO product_images (product_id, gambar_url, urutan) VALUES (?, ?, ?)',
      [productId, extraImages[i], i + 1]
    );
  }
}

router.get('/products', async (_req, res, next) => {
  try {
    const rows = await query('SELECT * FROM products ORDER BY id DESC');
    res.json(await attachProductImages(rows));
  } catch (err) {
    next(err);
  }
});

router.post('/products', async (req, res) => {
  try {
    const cols = PRODUCT_COLS.filter((c) => req.body[c] !== undefined && req.body[c] !== '');
    const placeholders = cols.map(() => '?').join(', ');
    const extraImages = parseImageList(req.body.images || req.body.gambar_tambahan);

    const id = await transaction(async (conn) => {
      const [result] = await conn.execute(
        `INSERT INTO products (${cols.join(', ')}) VALUES (${placeholders})`,
        cols.map((c) => req.body[c])
      );
      await syncProductImages(conn, result.insertId, extraImages);
      return result.insertId;
    });
    res.json({ id });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.put('/products/:id', async (req, res) => {
  try {
    const cols = PRODUCT_COLS.filter((c) => req.body[c] !== undefined);
    const sets = cols.map((c) => `${c} = ?`).join(', ');
    const hasExtra = req.body.images !== undefined || req.body.gambar_tambahan !== undefined;
    const extraImages = hasExtra ? parseImageList(req.body.images || req.body.gambar_tambahan) : [];

    await transaction(async (conn) => {
      if (cols.length) {
        await conn.execute(
          `UPDATE products SET ${sets} WHERE id = ?`,
          [...cols.map((c) => (req.body[c] === '' ? null : req.body[c])), req.params.id]
        );
      }
      if (hasExtra) {
        await syncProductImages(conn, req.params.id, extraImages);
      }
    });
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.delete('/products/:id', async (req, res) => {
  try {
    await pool.execute('DELETE FROM products WHERE id = ?', [req.params.id]);
    res.json({ ok: true });
  } catch (_err) {
    res.status(400).json({
      error: 'Data sudah dipakai di transaksi/pesanan. Untuk produk, ubah Tampil di website menjadi 0.'
    });
  }
});

// Generic CRUD untuk tabel master & operasional lainnya
const TABLES = {
  categories: ['nama', 'slug'],
  reviews: ['product_id', 'nama', 'rating', 'komentar', 'is_approved'],
  partners: ['nama', 'jenis', 'deskripsi', 'kontak', 'lokasi'],
  payment_methods: ['kode', 'nama', 'kelompok', 'instruksi', 'biaya', 'is_active', 'urutan'],
  vouchers: ['kode', 'nama', 'tipe_diskon', 'nilai_diskon', 'min_belanja', 'kuota', 'berlaku_sampai', 'is_active'],
  expenses: ['tanggal', 'kategori', 'keterangan', 'nominal']
};

for (const [table, allowedCols] of Object.entries(TABLES)) {
  router.get(`/${table}`, async (_req, res, next) => {
    try {
      res.json(await query(`SELECT * FROM ${table} ORDER BY id DESC`));
    } catch (err) {
      next(err);
    }
  });

  router.post(`/${table}`, async (req, res) => {
    try {
      const cols = allowedCols.filter((c) => req.body[c] !== undefined && req.body[c] !== '');
      const placeholders = cols.map(() => '?').join(', ');
      const [result] = await pool.execute(
        `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${placeholders})`,
        cols.map((c) => req.body[c])
      );
      res.json({ id: result.insertId });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  router.put(`/${table}/:id`, async (req, res) => {
    try {
      const cols = allowedCols.filter((c) => req.body[c] !== undefined);
      const sets = cols.map((c) => `${c} = ?`).join(', ');
      await pool.execute(
        `UPDATE ${table} SET ${sets} WHERE id = ?`,
        [...cols.map((c) => (req.body[c] === '' ? null : req.body[c])), req.params.id]
      );
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  router.delete(`/${table}/:id`, async (req, res) => {
    try {
      await pool.execute(`DELETE FROM ${table} WHERE id = ?`, [req.params.id]);
      res.json({ ok: true });
    } catch (_err) {
      res.status(400).json({
        error: 'Data sudah dipakai di transaksi/pesanan. Untuk produk, ubah Tampil di website menjadi 0.'
      });
    }
  });
}

module.exports = router;
