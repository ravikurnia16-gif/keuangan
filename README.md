# Sistem Informasi Keuangan Keluarga (Multi-Kantong)

Aplikasi manajemen keuangan keluarga berbasis **React JS**, **Node.js + Express**, **MySQL**, **Nginx**, **Docker**, dan integrasi **WhatsApp Web JS (`whatsapp-web.js`)** di halaman Admin.

## Skema Kantong & Rekening Bawaan (Total Rp4.500.000/bulan)
1. **Dana Operasional Bulanan (Rp2.885.000)** — *Tabungan 1 BSI / SeaBank*
   - `1A` Tagihan Wajib (Listrik, Air, Internet): Rp450.000 (tercatat Rp433.000 + penyangga Rp17.000)
   - `1B` BBM 2 Motor (Honda Vario 2012 & Yamaha Vega 2004): Rp400.000
   - `1C` Susu (anak kedua): Rp110.000
   - `1D` Kebutuhan Dapur (±Rp350.000/minggu untuk 4 anggota keluarga): Rp1.400.000
   - `1E` Zakat, Infak, Sosial: Rp75.000
   - `1F` Pegangan Pribadi & Tidak Terduga: Rp450.000
2. **Tabungan Pendidikan Anak (Rp650.000)** — *BSI 2*
   - `2A` Tabungan Pendidikan Anak (TAUD/MIT 2027–2031): Rp650.000
3. **Dana Tahunan dan Aset (Rp575.000)** — *Bank Nagari*
   - `3A` Perawatan Motor dan Pajak: Rp225.000
   - `3B` Kerusakan Rumah: Rp100.000
   - `3C` Pulang Kampung (target Rp1.500.000/tahun): Rp125.000
   - `3D` Lebaran (target Rp1.500.000/tahun): Rp125.000
4. **Dana Darurat (Rp390.000)** — *DANA / Jago*
   - `4A` Lahiran Anak Ketiga: Rp300.000
   - `4B` Dana Darurat Keluarga: Rp90.000

## Akun Login Bawaan
- **Admin**: username `admin`, password `admin123` (akses penuh: pengaturan kantong, kelola user, WhatsApp Web JS, backup & reset data)
- **User Biasa**: username `user`, password `user123` (dashboard, input uang bulanan, catat pengeluaran/mutasi, lihat grafik, ganti password)

> Segera ganti password default pada menu **Pengaturan** setelah login.

## Struktur Folder Terpisah (Backend & Frontend Independen)
- `backend/` — Express API, MySQL2, skema SQL (`backend/database/`), WhatsApp Web JS (`whatsapp-web.js`), dan `backend/Dockerfile` (bisa di-build/push mandiri).
- `frontend/` — React JS (Vite + Recharts), konfigurasi `frontend/nginx.conf`, dan `frontend/Dockerfile` (bisa di-build/push mandiri).
- `nginx/` — Template konfigurasi reverse proxy Nginx host (`nginx/default.conf`).
- `docker-compose.yml` — Orkestrasi lengkap MySQL 8.0 + Backend + Frontend Nginx.

## Cara Menjalankan di Localhost (Uji Lokal dengan MySQL)

1. **Siapkan Database MySQL Lokal**
   Pastikan MySQL 8.0 / MariaDB (misal via MySQL Installer, XAMPP, Laragon, atau Docker MySQL) aktif pada `127.0.0.1:3306`.
   Impor skema dan data awal (atau biarkan script `npm run db:init` membuatnya otomatis):
   ```powershell
   mysql -u root -p < backend/database/schema.sql
   mysql -u root -p < backend/database/seed.sql
   ```

2. **Jalankan Backend**
   ```powershell
   cd backend
   copy .env.example .env
   # Sesuaikan DB_USER, DB_PASSWORD, DB_NAME di .env bila perlu
   npm install
   npm run db:init
   npm run dev
   ```
   Backend berjalan di `http://localhost:5000`.

3. **Jalankan Frontend React JS**
   ```powershell
   cd frontend
   npm install
   npm run dev
   ```
   Buka browser ke `http://localhost:5173`.

## Cara Deploy ke Server dengan Docker & Nginx

1. Salin `.env.example` menjadi `.env` di root proyek dan ubah semua password & `JWT_SECRET`.
2. Jalankan stack lengkap (`MySQL 8.0` + `Backend Express + Chromium WA Web JS` + `React JS Nginx`):
   ```bash
   docker compose up -d --build
   ```
3. Akses aplikasi via Nginx di port `8080` (`http://IP-SERVER:8080`) atau hubungkan dengan Nginx host / SSL (`nginx/default.conf`).
4. Login sebagai **Admin**, masuk ke menu **WhatsApp Web JS**, klik **Mulai & Munculkan QR**, lalu scan QR Code menggunakan aplikasi WhatsApp di ponsel Anda. Sesi tersimpan di volume Docker `wwebjs_auth`.

## Cara Deploy di EasyPanel (Dari GitHub)
Anda dapat memilih salah satu dari dua cara:

### Opsi 1: 1 Service All-in-One (Build Path `/` — paling cepat)
Gunakan langsung `Dockerfile` di root repo (`/`):
- **Build Path**: `/`
- **Domain Port**: `80` atau `5000` (Nginx otomatis mendengarkan di port `80` dan `PORT`, melayani React JS serta meneruskan `/api/` ke Express Backend di dalam container).
- Isi Environment Variables Backend (DB, `JWT_SECRET`, `ADMIN_USERNAME`, `ADMIN_PASSWORD`, dll.).

### Opsi 2: 2 Service Terpisah (`/backend` & `/frontend`)
1. **Service Backend** (Build Path: `/backend`, Dockerfile: `Dockerfile`, Port: `5000`):
   - Isi Environment Variables:
     - `PORT=5000`
     - `DB_HOST=<Host Internal MySQL>`
     - `DB_PORT=3306`
     - `DB_USER=<Pengguna / root>`
     - `DB_PASSWORD=<Kata Sandi>`
     - `DB_NAME=keuangan`
     - (Atau cukup `DATABASE_URL=mysql://user:pass@host:3306/keuangan`)
     - `JWT_SECRET=<string acak minimal 32 karakter>`
     - `ADMIN_USERNAME=admin`
     - `ADMIN_PASSWORD=<password admin yang diinginkan>`
     - `ADMIN_FULL_NAME=Administrator Keuangan`
     - `CORS_ORIGIN=*`
     - `WA_AUTO_INIT=false`
     - `WA_HEADLESS=true`
   - Saat backend menyala, `init.js` otomatis membuat semua tabel dan data awal ke database `keuangan` jika masih kosong (atau Anda bisa impor `backend/database/schema.sql` lalu `backend/database/seed.sql` via phpMyAdmin ke database `keuangan`).
2. **Service Frontend (Nginx + React JS)** (Build Path: `/frontend`, Dockerfile: `Dockerfile`, Port: `80`):
   - Isi Environment Variable:
     - `BACKEND_URL=http://<nama-service-backend-internal>:5000` (contoh: `http://keuangan_backend:5000`)
   - Tambahkan Volume Mount di service backend: `/app/.wwebjs_auth` agar sesi QR WhatsApp tidak hilang saat redeploy.
