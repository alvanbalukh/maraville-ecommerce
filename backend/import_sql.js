require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');

async function main() {
  const dbName = process.env.DB_NAME || 'defaultdb';
  const sqlPath = path.join(__dirname, '..', 'database', 'schema_xampp.sql');
  let sql = fs.readFileSync(sqlPath, 'utf8');

  // Gunakan DB_NAME dari .env (misal defaultdb di Aiven) agar tidak error "No database selected"
  sql = sql
    .replace(/CREATE DATABASE IF NOT EXISTS `maravel_modis`[\s\S]*?;/i, '')
    .replace(/USE `maravel_modis`;/i, `USE \`${dbName}\`;`);

  const conn = await mysql.createConnection({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: dbName,
    multipleStatements: true,
    ssl: process.env.DB_HOST && process.env.DB_HOST !== 'localhost'
      ? { rejectUnauthorized: false }
      : undefined
  });

  console.log('Terhubung ke MySQL:', process.env.DB_HOST, '| Database:', dbName);
  await conn.query('SET SESSION sql_require_primary_key = 0;');
  await conn.query(sql);
  console.log(`Berhasil import schema_xampp.sql ke database ${dbName}!`);
  await conn.end();
}

main().catch((err) => {
  console.error('Gagal import:', err.message);
  process.exit(1);
});
