# Maravel Modis — Website Penjualan, Sewa & Jahit Custom Tenun NTT

Website e-commerce dan layanan tenun NTT untuk **Maravel Modis (Kupang)** dengan arsitektur terpisah: **Frontend**, **Backend API**, dan **Database MySQL**.

## Struktur Proyek

```text
Maraville_Modiest/
├── database/
│   └── schema_xampp.sql   # Skema MySQL/MariaDB (XAMPP / Aiven) + data awal
├── backend/               # Node.js + Express + MySQL2 REST API
│   ├── config/db.js
│   ├── middleware/auth.js
│   ├── routes/
│   ├── import_sql.js      # Script import schema_xampp.sql ke MySQL
│   ├── vercel.json        # Konfigurasi deploy Vercel
│   └── server.js
└── frontend/              # HTML, CSS, ES Modules JS (multi-halaman)
    ├── index.html         # Beranda, Katalog & Galeri Multi-Foto, Cek Keaslian
    ├── sewa.html          # Menu Sewa Tenun & Paket Acara
    ├── custom.html        # Menu Jahit Custom & Input Ukuran Tubuh
    ├── janji-temu.html    # Janji Temu Konsultasi & Pengukuran
    ├── lacak.html         # Lacak Status Pesanan & Keluhan Pelanggan
    ├── member.html        # Akun Member, Poin Loyalitas & Tukar Voucher
    ├── mitra.html         # Daftar Mitra & Ulasan Pelanggan
    └── admin.html         # Dashboard Admin (terpisah, dilindungi ADMIN_KEY)
```

---

## Menjalankan Secara Lokal (XAMPP)

1. **Database**: Jalankan **Apache & MySQL** di XAMPP Control Panel, buka `http://localhost/phpmyadmin`, lalu import [database/schema_xampp.sql](database/schema_xampp.sql).
2. **Backend**:
   ```powershell
   cd backend
   npm install
   npm start
   ```
   API berjalan di `http://localhost:3000` (cek `http://localhost:3000/api/health`).
3. **Frontend**: Buka `frontend/index.html` melalui VS Code Live Server, `npx serve frontend`, atau XAMPP Apache.

---

## Deploy Online (Aiven MySQL + Vercel)

1. **Database MySQL (Aiven)**:
   - Buat service MySQL di Aiven, isi `backend/.env` dengan kredensial Aiven (`DB_NAME=defaultdb`), lalu jalankan:
     ```powershell
     cd backend
     node import_sql.js
     ```
2. **Backend (`backend/`) di Vercel**:
   - Import repository GitHub ke Vercel dengan **Root Directory**: `backend`.
   - Tambahkan Environment Variables: `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `SECRET`, dan `ADMIN_KEY`.
3. **Frontend (`frontend/`) di Vercel**:
   - Ubah `DEFAULT_API_BASE` di `frontend/js/api.js` ke URL backend Vercel Anda, push ke GitHub, lalu deploy `frontend` sebagai **Root Directory** di Vercel.
