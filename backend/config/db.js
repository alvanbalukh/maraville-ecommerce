const mysql = require('mysql2/promise');

const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD ?? '',
  database: process.env.DB_NAME || 'maravel_modis',
  waitForConnections: true,
  connectionLimit: 5,
  connectTimeout: 5000,
  namedPlaceholders: false
});

async function query(sql, params = []) {
  const [rows] = await pool.execute(sql, params);
  return rows;
}

async function queryOne(sql, params = []) {
  const rows = await query(sql, params);
  return rows[0] || null;
}

async function transaction(fn) {
  const conn = await pool.getConnection();
  await conn.beginTransaction();
  try {
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

async function getSettings() {
  const rows = await query('SELECT kunci, nilai FROM settings');
  return Object.fromEntries(rows.map((r) => [r.kunci, r.nilai]));
}

function parseImageList(input) {
  const raw = Array.isArray(input) ? input : String(input || '').split(/[\r\n,]+/);
  return [...new Set(raw.map((s) => String(s).trim()).filter(Boolean))];
}

async function attachProductImages(products) {
  if (!products.length) return products;
  const ids = products.map((p) => p.id);
  const placeholders = ids.map(() => '?').join(', ');
  const imgRows = await query(
    `SELECT product_id, gambar_url FROM product_images WHERE product_id IN (${placeholders}) ORDER BY urutan ASC, id ASC`,
    ids
  );
  const byProduct = new Map();
  for (const row of imgRows) {
    if (!byProduct.has(row.product_id)) byProduct.set(row.product_id, []);
    byProduct.get(row.product_id).push(row.gambar_url);
  }
  return products.map((p) => {
    const extra = (byProduct.get(p.id) || []).filter(Boolean);
    const all = [];
    if (p.gambar_url && String(p.gambar_url).trim()) {
      all.push(String(p.gambar_url).trim());
    }
    for (const url of extra) {
      if (!all.includes(url)) all.push(url);
    }
    return { ...p, images: all, gambar_tambahan: extra.join('\n') };
  });
}

function hitungOngkir(kota, settings = {}) {
  const k = String(kota || '').trim().toLowerCase();
  if (!k || /kupang/.test(k)) return { ongkir: Number(settings.ongkir_kupang || 15000), zona: 'Kupang' };
  if (/soe|kefamenanu|atambua|ende|maumere|flores|alor|sabu|rote|sumba|waingapu|labuan bajo|manggarai|lembata|larantuka|ntt/.test(k)) {
    return { ongkir: 30000, zona: 'Dalam NTT (Antarpulau)' };
  }
  if (/makassar|denpasar|bali|mataram|lombok|surabaya|malang|sidoarjo/.test(k)) {
    return { ongkir: 45000, zona: 'Indonesia Tengah / Jawa Timur' };
  }
  if (/jakarta|bogor|depok|tangerang|bekasi|bandung|semarang|yogyakarta|jogja|solo/.test(k)) {
    return { ongkir: 55000, zona: 'Jabodetabek & Jawa' };
  }
  return { ongkir: Number(settings.ongkir_luar || 60000), zona: 'Luar NTT / Nasional' };
}

module.exports = {
  pool,
  query,
  queryOne,
  transaction,
  getSettings,
  parseImageList,
  attachProductImages,
  hitungOngkir
};
