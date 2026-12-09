# Keuangan Proyek

Aplikasi web sederhana untuk mencatat **nota**, **pemasukan** dan **pengeluaran** proyek,
lengkap dengan **dokumentasi foto nota** dan **laporan** siap cetak (PDF) atau ekspor ke Excel (CSV).

Rancangan lengkap (fitur, ERD, alur, rumus): [`docs/RANCANGAN.md`](docs/RANCANGAN.md)

## Cara Menjalankan

Tidak perlu install apa pun. Pilih salah satu:

1. Buka file `index.html` langsung di Chrome/Edge/Firefox, **atau**
2. Jalankan server lokal:
   ```bash
   python3 -m http.server 8000
   ```
   lalu buka http://localhost:8000
3. Online: aktifkan **GitHub Pages** di repo ini (Settings → Pages → branch), lalu buka dari HP.

Pertama kali, klik **"Coba dengan data contoh"** di Dashboard untuk melihat contoh isian dan laporan.

## Fitur

| Menu | Fungsi |
|---|---|
| Dashboard | Total masuk/keluar/saldo, serapan anggaran tiap proyek, transaksi terakhir |
| Proyek | Data proyek (kode, klien, lokasi, nilai kontrak, RAB, status) + buku kas per proyek. **Link folder Drive untuk nota & link Google Sheet rekap bisa diisi berbeda tiap proyek** |
| Transaksi | Catat pemasukan/pengeluaran, kategori, no. nota, vendor, metode bayar, **unggah foto/PDF nota** (kamera HP bisa langsung dipakai). Filter & pencarian |
| Galeri Nota | Semua bukti nota per proyek, klik untuk memperbesar |
| Laporan | **Kirim rekap ke Google Sheet** pilihan Anda (per proyek / semua proyek). Ringkasan, rekap per proyek, rekap per kategori + grafik, buku kas dengan saldo berjalan, peringatan pengeluaran tanpa nota, lampiran foto nota, kolom tanda tangan. **Cetak / Simpan PDF** dan **Ekspor CSV** |
| Pengaturan | Kop laporan, nama penandatangan, daftar kategori, **backup/restore** (termasuk foto) |

## Penyimpanan Data (2 mode)

| Mode | Data transaksi | Foto nota | Cocok untuk |
|---|---|---|---|
| 💾 **Lokal** (bawaan) | IndexedDB browser | IndexedDB browser | Coba-coba, satu perangkat, offline |
| ☁️ **Google Sheets** | Google Spreadsheet Anda | Google Drive Anda (folder per proyek) | Banyak perangkat / banyak orang |

Cara menghubungkan ke Google Sheets: **[docs/PANDUAN_GOOGLE_SHEETS.md](docs/PANDUAN_GOOGLE_SHEETS.md)**
(singkatnya: tempel `apps-script/Code.gs` ke Apps Script spreadsheet, deploy sebagai Web App, lalu isi URL + TOKEN di menu Pengaturan).

Di kedua mode, menu **Pengaturan → Download Backup** menghasilkan file `.json` berisi semua data dan foto nota.

## Struktur File

```
index.html        halaman utama
css/style.css     tampilan + gaya cetak laporan (A4)
js/db.js          lapisan penyimpanan (mode Lokal & Google Sheets)
apps-script/Code.gs  server Google Apps Script (Sheets + Drive)
js/app.js         logika aplikasi (proyek, transaksi, nota, laporan)
docs/RANCANGAN.md dokumen rancangan
docs/PANDUAN_GOOGLE_SHEETS.md  panduan koneksi Google Sheets
```
