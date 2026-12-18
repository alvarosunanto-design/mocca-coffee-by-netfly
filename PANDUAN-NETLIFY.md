# Panduan Deploy Mocca Coffe POS ke Netlify (gratis, tanpa kartu)

## Isi paket ini
```
netlify.toml                  pengaturan Netlify
netlify/functions/api.mjs     penghubung /api/* dan /health ke server.js
server.js                     logika kasir (sudah diperbaiki: zona waktu WIB)
storage.js                    penyimpanan Supabase
package.json
google-apps-script/Code.gs    kode untuk Google Sheets
supabase/schema.sql           tabel database
public/                       tampilan: index.html, pos-client.js, qr.js, styles.css
```

## Langkah 1 - Supabase (database)
1. Buka project Supabase Anda, menu **SQL Editor -> New query**.
2. Tempel isi `supabase/schema.sql` lalu **Run** (aman diulang, memakai `if not exists`).
3. Catat dua hal (simpan di tempat pribadi, JANGAN dikirim ke chat):
   - **Project URL** (`https://xxxx.supabase.co`) di **Project Settings -> Data API**
   - **Secret key** (`sb_secret_...`) di **Project Settings -> API Keys**
   Key yang pernah terkirim di chat sebaiknya dibuat ulang dan yang lama dihapus.

## Langkah 2 - GitHub (repository baru)
1. github.com -> **New repository** -> nama `mocca-coffe-pos`.
2. **uploading an existing file**, lalu seret SEMUA isi paket (termasuk folder
   `netlify`, `public`, `google-apps-script`, `supabase`) -> **Commit changes**.
3. Cek di halaman utama repo: `server.js`, `storage.js`, `package.json`, `netlify.toml`
   sejajar dengan folder `netlify` dan `public`.

## Langkah 3 - Netlify
1. Buka app.netlify.com, login dengan GitHub.
2. **Add new project -> Import an existing project -> GitHub** -> pilih repo `mocca-coffe-pos`.
3. Pengaturan build (biasanya terisi otomatis dari `netlify.toml`):
   - Build command: **kosongkan**
   - Publish directory: **public**
   - Functions directory: **netlify/functions**
4. Buka **Environment variables** (sebelum deploy, atau di Site configuration) dan tambahkan:
   | Nama | Nilai |
   |---|---|
   | `SUPABASE_URL` | Project URL dari Supabase |
   | `SUPABASE_SERVICE_ROLE_KEY` | Secret key `sb_secret_...` |
   Pastikan lingkup (scope) mencakup **Functions**.
5. Klik **Deploy**. Jika variabel ditambah sesudah deploy, jalankan
   **Deploys -> Trigger deploy -> Deploy site** supaya terbaca.

## Langkah 4 - Uji
1. Buka `https://NAMA-SITUS.netlify.app/health`. Harus tampil:
   `{"ok":true,"service":"mocca-coffe-pos","storageMode":"supabase"}`
   - `"storageMode":"local"` -> variabel Supabase belum terbaca (cek ejaan, lalu deploy ulang).
2. Buka halaman utama (Ctrl+Shift+R). Menu kopi harus muncul.
3. Coba satu pembayaran tunai, lalu satu **Link / QR Tinggal Bayar** dan bayar dari HP lain.
4. Cek di Supabase: **Table Editor -> mocca_transactions**.

## Langkah 5 - Google (opsional)
- **Google Sheets**: deploy `Code.gs` sebagai Web App (Execute as: Me, Access: Anyone), tempel URL-nya di
  **Pengaturan & Google**, klik tes.
- **Google Sign-In**: tambahkan `https://NAMA-SITUS.netlify.app` ke **Authorized JavaScript origins**
  di Google Cloud Console.

## Catatan penting
- Paket Free Netlify tanpa kartu, penggunaan komersial diizinkan, dengan batas kredit
  bulanan (situs ditangguhkan sampai bulan berikutnya jika terlampaui). Cek netlify.com/pricing.
- Fungsi di paket Free punya batas waktu sekitar 10 detik, jadi timeout Google Sheets diperpendek jadi 7 detik.
- API belum punya login/PIN. Siapa pun yang tahu alamat situs dapat melihat transaksi dan mengubah menu.
  Tambahkan proteksi sebelum dipakai di toko.
