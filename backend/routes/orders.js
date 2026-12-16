const express = require('express');
const { query, queryOne, transaction, getSettings, hitungOngkir } = require('../config/db');

const router = express.Router();

// Cek tanggal yang sudah dibooking untuk produk sewa
router.get('/sewa-booked', async (req, res, next) => {
  try {
    const pid = Number(req.query.product_id || 0);
    if (!pid) return res.json([]);
    const rows = await query(
      `SELECT DISTINCT o.sewa_mulai, o.sewa_selesai
       FROM orders o
       JOIN order_items oi ON oi.order_id = o.id
       WHERE o.tipe = 'sewa' AND o.status != 'batal'
         AND oi.product_id = ? AND o.sewa_mulai IS NOT NULL AND o.sewa_selesai >= CURDATE()
       ORDER BY o.sewa_mulai ASC`,
      [pid]
    );
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res) => {
  const b = req.body || {};
  const items = Array.isArray(b.items) ? b.items : [];
  if (!b.nama_penerima || !b.no_wa || !items.length) {
    return res.status(400).json({ error: 'Isi nama penerima, nomor WhatsApp, dan pilih produk.' });
  }

  try {
    const S = await getSettings();
    const result = await transaction(async (conn) => {
      let sub = 0;
      let isCustom = false;
      let maxEstimasi = 2;
      const rows = [];

      for (const item of items) {
        const [pRows] = await conn.execute(
          `SELECT p.*, c.slug FROM products p JOIN categories c ON c.id = p.category_id WHERE p.id = ? AND p.is_active = 1 FOR UPDATE`,
          [item.product_id]
        );
        const p = pRows[0];
        const qty = Math.max(1, Math.floor(Number(item.qty) || 1));
        if (!p) throw new Error('Produk tidak ditemukan.');
        if (!p.is_custom && p.stok < qty) {
          throw new Error(`Stok ${p.nama} tinggal ${p.stok}.`);
        }
        if (p.is_custom) isCustom = true;
        if (p.estimasi_hari && p.estimasi_hari > maxEstimasi) {
          maxEstimasi = p.estimasi_hari;
        }
        sub += p.harga * qty;
        rows.push({ p, qty, varian: (item.varian || '').trim() });
      }

      const [mRows] = await conn.execute(
        'SELECT * FROM payment_methods WHERE kode = ? AND is_active = 1',
        [b.metode_bayar]
      );
      const m = mRows[0];
      if (!m) throw new Error('Pilih metode pembayaran yang tersedia.');

      const isKupang = /kupang/i.test(b.kota || '');
      if (m.kelompok === 'cod' && (isCustom || b.ambil || !isKupang)) {
        throw new Error('COD hanya untuk pembelian produk jadi yang dikirim ke alamat di Kupang.');
      }

      // Cek voucher jika ada
      let diskon = 0;
      let voucherKode = null;
      if (b.voucher_kode) {
        const vCode = String(b.voucher_kode).trim().toUpperCase();
        const [vRows] = await conn.execute(
          'SELECT * FROM vouchers WHERE UPPER(kode) = ? AND is_active = 1 FOR UPDATE',
          [vCode]
        );
        const v = vRows[0];
        if (!v) throw new Error('Kode voucher tidak ditemukan.');
        if (v.berlaku_sampai && new Date(v.berlaku_sampai) < new Date(new Date().toDateString())) {
          throw new Error('Masa berlaku voucher sudah habis.');
        }
        if (v.terpakai >= v.kuota) throw new Error('Kuota voucher sudah habis.');
        if (sub < v.min_belanja) {
          throw new Error(`Minimal belanja Rp${Number(v.min_belanja).toLocaleString('id-ID')} untuk voucher ini.`);
        }
        diskon =
          v.tipe_diskon === 'persen'
            ? Math.round((sub * v.nilai_diskon) / 100)
            : Math.min(sub, v.nilai_diskon);
        voucherKode = v.kode;
        await conn.execute('UPDATE vouchers SET terpakai = terpakai + 1 WHERE id = ?', [v.id]);
      }

      const ongkir = b.ambil ? 0 : hitungOngkir(b.kota, S).ongkir;

      const total = Math.max(0, sub - diskon) + ongkir + Number(m.biaya || 0);
      const kode = 'MM' + Date.now().toString(36).toUpperCase();

      let tipe = 'beli';
      if (rows.some((x) => /sewa/i.test(x.p.slug))) tipe = 'sewa';
      else if (rows.some((x) => /custom/i.test(x.p.slug))) tipe = 'custom';
      else if (rows.some((x) => /seragam/i.test(x.p.slug))) tipe = 'seragam';

      // DP 50% hanya berlaku untuk kategori sewa dan jahit custom
      const hasDpCategory = rows.some((x) => /sewa|custom/i.test(x.p.slug));
      const dp = hasDpCategory ? Math.round(total * 0.5) : 0;

      const estDate = new Date();
      estDate.setDate(estDate.getDate() + maxEstimasi);
      const estimasiSelesai = estDate.toISOString().slice(0, 10);

      const validSegmen = ['umum', 'komunitas', 'instansi', 'luar_ntt'];
      const segmen = validSegmen.includes(b.segmen) ? b.segmen : isKupang ? 'umum' : 'luar_ntt';

      // Validasi tanggal sewa agar tidak bentrok dengan penyewa lain
      const sewaMulai = b.sewa_mulai || null;
      const sewaSelesai = b.sewa_selesai || null;
      if (tipe === 'sewa' && sewaMulai && sewaSelesai) {
        if (sewaSelesai < sewaMulai) {
          throw new Error('Tanggal selesai sewa tidak boleh sebelum tanggal mulai.');
        }
        for (const { p } of rows) {
          if (/sewa/i.test(p.slug)) {
            const [conflicts] = await conn.execute(
              `SELECT o.kode, o.sewa_mulai, o.sewa_selesai
               FROM orders o
               JOIN order_items oi ON oi.order_id = o.id
               WHERE o.tipe = 'sewa' AND o.status != 'batal'
                 AND oi.product_id = ?
                 AND o.sewa_mulai IS NOT NULL AND o.sewa_selesai IS NOT NULL
                 AND o.sewa_mulai <= ? AND o.sewa_selesai >= ?`,
              [p.id, sewaSelesai, sewaMulai]
            );
            if (conflicts.length) {
              throw new Error(
                `Maaf, ${p.nama} sudah dipesan pada tanggal tersebut (${conflicts[0].sewa_mulai.toISOString().slice(0, 10)} s/d ${conflicts[0].sewa_selesai.toISOString().slice(0, 10)}).`
              );
            }
          }
        }
      }

      const [orderRes] = await conn.execute(
        `INSERT INTO orders
          (kode, user_id, nama_penerima, no_wa, alamat, kota, segmen, tipe, metode_bayar, biaya_bayar, voucher_kode, diskon, ukuran, catatan, estimasi_selesai, sewa_mulai, sewa_selesai, subtotal, ongkir, total, dp)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          kode,
          req.uid || null,
          b.nama_penerima.trim(),
          b.no_wa.trim(),
          (b.alamat || '').trim(),
          (b.kota || '').trim(),
          segmen,
          tipe,
          m.kode,
          m.biaya || 0,
          voucherKode,
          diskon,
          (b.ukuran || '').trim(),
          (b.catatan || '').trim(),
          estimasiSelesai,
          sewaMulai,
          sewaSelesai,
          sub,
          ongkir,
          total,
          dp
        ]
      );

      for (const { p, qty, varian } of rows) {
        await conn.execute(
          'INSERT INTO order_items (order_id, product_id, qty, varian, harga_satuan) VALUES (?, ?, ?, ?, ?)',
          [orderRes.insertId, p.id, qty, varian || null, p.harga]
        );
        if (!p.is_custom) {
          await conn.execute('UPDATE products SET stok = stok - ? WHERE id = ?', [qty, p.id]);
        }
      }

      const bayar = ['cod', 'toko'].includes(m.kelompok) ? 0 : dp || total;
      return {
        kode,
        tipe,
        total,
        diskon,
        dp,
        bayar,
        estimasi_selesai: estimasiSelesai,
        metode: m.nama,
        kelompok: m.kelompok,
        instruksi: m.instruksi,
        biaya: m.biaya,
        wa: S.wa
      };
    });

    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.get('/:kode', async (req, res, next) => {
  try {
    const o = await queryOne(
      'SELECT kode, status, status_bayar, metode_bayar, total, diskon, dp, tipe, estimasi_selesai, ekspedisi, no_resi, created_at, no_wa FROM orders WHERE kode = ?',
      [req.params.kode.toUpperCase()]
    );
    if (!o || String(o.no_wa).slice(-4) !== String(req.query.wa || '').slice(-4)) {
      return res
        .status(404)
        .json({ error: 'Pesanan tidak ditemukan. Cek kode dan 4 digit terakhir nomor WhatsApp.' });
    }
    if (o.tipe !== 'beli') {
      o.ekspedisi = null;
      o.no_resi = null;
    }
    delete o.no_wa;
    res.json(o);
  } catch (err) {
    next(err);
  }
});

router.post('/:kode/konfirmasi', async (req, res, next) => {
  try {
    const o = await queryOne('SELECT * FROM orders WHERE kode = ?', [req.params.kode.toUpperCase()]);
    if (!o || String(o.no_wa).slice(-4) !== String(req.body.wa || '').slice(-4)) {
      return res.status(404).json({ error: 'Pesanan tidak ditemukan.' });
    }
    if (o.status_bayar === 'lunas') return res.json({ ok: true });
    await require('../config/db').pool.execute(
      "UPDATE orders SET status_bayar = 'menunggu_verifikasi', no_referensi = ?, bukti_bayar = COALESCE(?, bukti_bayar) WHERE id = ?",
      [
        String(req.body.no_referensi || '').slice(0, 80),
        req.body.bukti_bayar ? String(req.body.bukti_bayar) : null,
        o.id
      ]
    );
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
