const express = require('express');
const { query, queryOne, getSettings, attachProductImages, hitungOngkir } = require('../config/db');

const router = express.Router();

const cachePublic = (_req, res, next) => {
  res.set('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=60');
  next();
};

const PRODUCT_QUERY = `
  SELECT p.*, c.nama AS kategori, c.slug
  FROM products p
  JOIN categories c ON c.id = p.category_id
  WHERE p.is_active = 1
`;

router.get('/settings', cachePublic, async (_req, res, next) => {
  try {
    const s = await getSettings();
    res.json(s);
  } catch (err) {
    next(err);
  }
});

router.get('/categories', cachePublic, async (_req, res, next) => {
  try {
    const rows = await query('SELECT * FROM categories ORDER BY id ASC');
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

router.get('/products', cachePublic, async (req, res, next) => {
  try {
    const { kategori } = req.query;
    const rows = kategori
      ? await query(`${PRODUCT_QUERY} AND c.slug = ? ORDER BY p.id DESC`, [kategori])
      : await query(`${PRODUCT_QUERY} ORDER BY p.id DESC`);
    res.json(await attachProductImages(rows));
  } catch (err) {
    next(err);
  }
});

// Cek Label Keaslian Tenun (BMC: Value Propositions - Label keaslian)
router.get('/keaslian/:kode', async (req, res, next) => {
  try {
    const kode = req.params.kode.trim().toUpperCase();
    const p = await queryOne(
      `SELECT p.nama, p.kode_keaslian, p.nama_penenun, p.asal_daerah, p.cerita_motif, c.nama AS kategori
       FROM products p JOIN categories c ON c.id = p.category_id
       WHERE UPPER(p.kode_keaslian) = ?`,
      [kode]
    );
    if (!p) {
      return res.status(404).json({ error: 'Kode label keaslian tidak ditemukan.' });
    }
    res.json({ valid: true, produk: p });
  } catch (err) {
    next(err);
  }
});

router.get('/partners', cachePublic, async (_req, res, next) => {
  try {
    const rows = await query('SELECT * FROM partners ORDER BY id ASC');
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

router.get('/reviews', async (_req, res, next) => {
  try {
    const rows = await query(
      `SELECT r.*, p.nama AS nama_produk
       FROM reviews r
       LEFT JOIN products p ON p.id = r.product_id
       WHERE r.is_approved = 1
       ORDER BY r.id DESC
       LIMIT 12`
    );
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

router.post('/reviews', async (req, res, next) => {
  try {
    const { product_id, nama, rating, komentar } = req.body;
    const rVal = Number(rating);
    if (!nama || !komentar || !rVal || rVal < 1 || rVal > 5) {
      return res.status(400).json({ error: 'Isi nama, rating (1-5), dan komentar ulasan.' });
    }
    const [result] = await require('../config/db').pool.execute(
      'INSERT INTO reviews (product_id, nama, rating, komentar, is_approved) VALUES (?, ?, ?, ?, 1)',
      [product_id || null, nama.trim(), rVal, komentar.trim()]
    );
    res.json({ id: result.insertId, ok: true });
  } catch (err) {
    next(err);
  }
});

router.get('/payment-methods', cachePublic, async (_req, res, next) => {
  try {
    const rows = await query(
      'SELECT kode, nama, kelompok, biaya FROM payment_methods WHERE is_active = 1 ORDER BY urutan ASC, id ASC'
    );
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

// Kalkulator / Estimasi Ongkir Otomatis
router.get('/ongkir', async (req, res, next) => {
  try {
    const s = await getSettings();
    const { ongkir, zona } = hitungOngkir(req.query.kota, s);
    res.json({ kota: req.query.kota || '', ongkir, zona });
  } catch (err) {
    next(err);
  }
});

// Daftar Promo & Bundling Aktif
router.get('/promos', cachePublic, async (_req, res, next) => {
  try {
    const rows = await query(
      `SELECT kode, nama, tipe_diskon, nilai_diskon, min_belanja, berlaku_sampai
       FROM vouchers
       WHERE is_active = 1 AND terpakai < kuota
         AND (berlaku_sampai IS NULL OR berlaku_sampai >= CURDATE())
       ORDER BY id DESC`
    );
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

// Cek Voucher / Bundling (BMC: Revenue Streams - Bundling dan voucher)
router.post('/vouchers/cek', async (req, res, next) => {
  try {
    const kode = String(req.body.kode || '').trim().toUpperCase();
    const subtotal = Number(req.body.subtotal || 0);
    if (!kode) return res.status(400).json({ error: 'Masukkan kode voucher.' });

    const v = await queryOne(
      'SELECT * FROM vouchers WHERE UPPER(kode) = ? AND is_active = 1',
      [kode]
    );
    if (!v) return res.status(404).json({ error: 'Voucher tidak ditemukan atau tidak aktif.' });
    if (v.berlaku_sampai && new Date(v.berlaku_sampai) < new Date(new Date().toDateString())) {
      return res.status(400).json({ error: 'Masa berlaku voucher sudah habis.' });
    }
    if (v.terpakai >= v.kuota) {
      return res.status(400).json({ error: 'Kuota voucher sudah habis.' });
    }
    if (subtotal < v.min_belanja) {
      return res.status(400).json({
        error: `Minimal belanja Rp${Number(v.min_belanja).toLocaleString('id-ID')} untuk memakai voucher ini.`
      });
    }
    const diskon =
      v.tipe_diskon === 'persen'
        ? Math.round((subtotal * v.nilai_diskon) / 100)
        : Math.min(subtotal, v.nilai_diskon);

    res.json({ kode: v.kode, nama: v.nama, diskon });
  } catch (err) {
    next(err);
  }
});

// Janji Temu Konsultasi & Pengukuran (BMC: Key Activities & Channels - Toko fisik dengan janji temu)
router.post('/appointments', async (req, res, next) => {
  try {
    const { nama, no_wa, tanggal, jam, keperluan, catatan } = req.body;
    if (!nama || !no_wa || !tanggal || !jam) {
      return res.status(400).json({ error: 'Isi nama, nomor WhatsApp, tanggal, dan jam janji temu.' });
    }
    const validKeperluan = ['konsultasi_custom', 'ukur_badan', 'pilih_kain', 'sewa_acara', 'seragam_instansi'];
    const k = validKeperluan.includes(keperluan) ? keperluan : 'konsultasi_custom';
    const [result] = await require('../config/db').pool.execute(
      'INSERT INTO appointments (user_id, nama, no_wa, tanggal, jam, keperluan, catatan) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [req.uid || null, nama.trim(), no_wa.trim(), tanggal, jam.trim(), k, (catatan || '').trim()]
    );
    res.json({ id: result.insertId, ok: true });
  } catch (err) {
    next(err);
  }
});

// Penanganan Keluhan Pelanggan (BMC: Customer Relationships - Penanganan keluhan)
router.post('/complaints', async (req, res, next) => {
  try {
    const { order_kode, nama, no_wa, kategori, isi_keluhan } = req.body;
    if (!nama || !no_wa || !isi_keluhan) {
      return res.status(400).json({ error: 'Isi nama, nomor WhatsApp, dan detail keluhan.' });
    }
    const validKat = ['ukuran', 'kualitas', 'pengiriman', 'pembayaran', 'lainnya'];
    const kat = validKat.includes(kategori) ? kategori : 'lainnya';
    const [result] = await require('../config/db').pool.execute(
      'INSERT INTO complaints (order_kode, nama, no_wa, kategori, isi_keluhan) VALUES (?, ?, ?, ?, ?)',
      [(order_kode || '').trim().toUpperCase() || null, nama.trim(), no_wa.trim(), kat, isi_keluhan.trim()]
    );
    res.json({ id: result.insertId, ok: true });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
