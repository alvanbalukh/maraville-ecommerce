const express = require('express');
const bcrypt = require('bcryptjs');
const { pool, query, queryOne, transaction } = require('../config/db');
const { signToken, requireAuth } = require('../middleware/auth');

const router = express.Router();

router.post('/register', async (req, res, next) => {
  try {
    const { nama, email, no_wa, kota, segmen, password } = req.body;
    if (!nama || !email || !password || password.length < 6) {
      return res.status(400).json({ error: 'Isi nama, email, dan kata sandi minimal 6 karakter.' });
    }
    const validSegmen = ['umum', 'komunitas', 'instansi', 'luar_ntt'];
    const seg = validSegmen.includes(segmen) ? segmen : 'umum';
    const hash = bcrypt.hashSync(password, 10);

    try {
      const [result] = await pool.execute(
        'INSERT INTO users (nama, email, no_wa, kota, segmen, password_hash) VALUES (?, ?, ?, ?, ?, ?)',
        [nama.trim(), email.trim().toLowerCase(), (no_wa || '').trim(), (kota || '').trim(), seg, hash]
      );
      res.json({ token: signToken(result.insertId) });
    } catch (err) {
      if (err.code === 'ER_DUP_ENTRY') {
        return res.status(400).json({ error: 'Email sudah terdaftar. Silakan masuk.' });
      }
      throw err;
    }
  } catch (err) {
    next(err);
  }
});

router.post('/login', async (req, res, next) => {
  try {
    const { email, password } = req.body;
    const u = await queryOne('SELECT * FROM users WHERE email = ?', [(email || '').trim().toLowerCase()]);
    if (!u || !bcrypt.compareSync(password || '', u.password_hash)) {
      return res.status(400).json({ error: 'Email atau kata sandi salah.' });
    }
    res.json({ token: signToken(u.id) });
  } catch (err) {
    next(err);
  }
});

router.get('/me', requireAuth, async (req, res, next) => {
  try {
    const u = await queryOne(
      'SELECT id, nama, email, no_wa, kota, segmen, poin, created_at FROM users WHERE id = ?',
      [req.uid]
    );
    if (!u) return res.status(404).json({ error: 'Akun tidak ditemukan.' });

    const orders = await query(
      'SELECT kode, tipe, total, status, status_bayar, estimasi_selesai, no_resi, created_at FROM orders WHERE user_id = ? ORDER BY id DESC',
      [req.uid]
    );
    const point_logs = await query(
      'SELECT poin, keterangan, created_at FROM point_logs WHERE user_id = ? ORDER BY id DESC LIMIT 10',
      [req.uid]
    );
    res.json({ ...u, orders, point_logs });
  } catch (err) {
    next(err);
  }
});

// Tukar 10 Poin -> Voucher Diskon Rp20.000
router.post('/me/redeem', requireAuth, async (req, res, next) => {
  try {
    const COST = 10;
    const DISCOUNT = 20000;
    const kode = 'POIN' + Date.now().toString(36).toUpperCase();

    await transaction(async (conn) => {
      const [rows] = await conn.execute('SELECT poin FROM users WHERE id = ? FOR UPDATE', [req.uid]);
      const user = rows[0];
      if (!user || user.poin < COST) {
        throw new Error(`Minimal ${COST} poin untuk ditukar menjadi voucher Rp20.000.`);
      }
      await conn.execute('UPDATE users SET poin = poin - ? WHERE id = ?', [COST, req.uid]);
      await conn.execute(
        'INSERT INTO point_logs (user_id, poin, keterangan) VALUES (?, ?, ?)',
        [req.uid, -COST, `Tukar poin ke voucher ${kode}`]
      );
      await conn.execute(
        'INSERT INTO vouchers (kode, nama, tipe_diskon, nilai_diskon, min_belanja, kuota, is_active) VALUES (?, ?, ?, ?, ?, ?, 1)',
        [kode, 'Voucher Tukar Poin Member', 'nominal', DISCOUNT, 100000, 1]
      );
    });

    res.json({ kode, nilai_diskon: DISCOUNT, min_belanja: 100000 });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

module.exports = router;
