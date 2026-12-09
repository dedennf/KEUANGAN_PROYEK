# Panduan Menghubungkan ke Google Sheets + Google Drive

Setelah terhubung:
- **Data proyek & transaksi** tersimpan di Google Spreadsheet milik Anda (sheet `Proyek`, `Transaksi`, `Lampiran`, `Setelan`).
- **Foto/file nota** tersimpan di Google Drive, folder `Nota Keuangan Proyek/<Kode - Nama Proyek>/`.
- Aplikasi bisa dibuka dari HP/laptop mana pun dan oleh beberapa orang sekaligus, dengan data yang sama.
- File tetap **privat** di akun Google Anda. Aplikasi hanya mengaksesnya lewat skrip dengan kode rahasia (TOKEN).

Tidak perlu membuat OAuth Client ID atau Google Cloud Project. Semua dilakukan lewat **Google Apps Script** (gratis).

## Arsitektur

```
 Aplikasi (browser HP/laptop)
        │  HTTPS POST + TOKEN
        ▼
 Google Apps Script Web App  (apps-script/Code.gs)
        │                         │
        ▼                         ▼
 Google Spreadsheet          Google Drive
 (Proyek, Transaksi,         (foto/PDF nota,
  Lampiran, Setelan)          folder per proyek)
```

## Langkah Pemasangan (±10 menit, cukup sekali)

1. **Buat spreadsheet**: buka <https://sheets.new>, beri nama misalnya `Keuangan Proyek`.
2. Di spreadsheet klik **Extensions → Apps Script**.
3. Hapus seluruh isi `Code.gs`, lalu tempel isi file [`apps-script/Code.gs`](../apps-script/Code.gs).
   (Di aplikasi: menu **Pengaturan → Langkah memasang → Salin Kode Apps Script**.)
4. Ganti baris berikut dengan kode rahasia buatan Anda sendiri (acak, minimal 12 karakter):
   ```js
   const TOKEN = 'GANTI_DENGAN_KODE_RAHASIA_ANDA';
   ```
   lalu klik 💾 **Save**.
5. Di toolbar pilih fungsi **`setup`** lalu klik **Run**.
   Google akan meminta izin: **Review permissions → pilih akun → Advanced → Go to (nama project) → Allow**.
   Hasilnya: sheet `Proyek`, `Transaksi`, `Lampiran`, `Setelan` dan folder Drive `Nota Keuangan Proyek` otomatis dibuat.
6. Klik **Deploy → New deployment → ⚙ Select type → Web app**:
   - *Description*: `API Keuangan Proyek`
   - *Execute as*: **Me**
   - *Who has access*: **Anyone**
   
   Klik **Deploy**, lalu salin **Web app URL** (berakhiran `/exec`).
7. Buka aplikasi, masuk ke **Pengaturan → Penyimpanan Database**:
   - tempel **URL Web App** dan **TOKEN**
   - klik **Tes Koneksi**. Jika muncul ✔ Terhubung, klik **Simpan & Gunakan Google Sheets**.
8. Punya data lama di mode lokal? Klik **Salin Data Lokal ke Google Sheets**.
9. Di perangkat lain cukup buka aplikasi dan isi URL + TOKEN yang sama.

> Mengapa "Anyone"? Supaya aplikasi bisa memanggil skrip tanpa login Google di setiap perangkat.
> Keamanannya dijaga oleh **TOKEN**: permintaan tanpa TOKEN yang benar ditolak. Jangan bagikan TOKEN
> selain ke orang yang memang boleh mengakses data keuangan.

## Link Folder Nota & Sheet Rekap per Proyek

Setiap proyek bisa memakai **folder Drive** dan **Google Sheet rekap** sendiri, misalnya milik klien atau Drive kantor yang berbeda.

1. Buka menu **Proyek → Ubah** (atau saat membuat proyek baru), bagian **🔗 Link Google**:
   - **Link Folder Google Drive untuk upload nota**: contoh `https://drive.google.com/drive/folders/1AbC...`
   - **Link Google Sheet untuk rekap laporan**: contoh `https://docs.google.com/spreadsheets/d/1XyZ.../edit`
2. Klik **Cek** untuk memastikan link bisa diakses, lalu **Simpan**.
3. Mulai saat itu, foto nota proyek tersebut diunggah ke folder tadi.
   Jika link folder diganti, nota lama proyek itu otomatis **dipindahkan** ke folder baru.
   Jika dikosongkan, nota masuk ke folder bawaan `Nota Keuangan Proyek/<proyek>/`.
4. Untuk rekap: buka **Laporan**, pilih proyek dan periode, lalu klik **📊 Kirim Rekap**.
   Rekap ditulis ke tab `Rekap <kode proyek>` (atau `Rekap Semua Proyek`) di spreadsheet tujuan.
   Jika tab sudah ada, isinya **diperbarui**. Link yang dipakai otomatis diingat.

Isi tab rekap: kop perusahaan, info proyek & periode, ringkasan (masuk, keluar, saldo, serapan anggaran,
estimasi laba), rekap per proyek, rekap per kategori (dengan %), buku kas lengkap dengan saldo berjalan dan
**link "Nota 1, Nota 2" yang bisa diklik** ke file di Drive, peringatan pengeluaran tanpa nota, serta kolom tanda tangan.

### Folder / Sheet milik akun Google lain

Apps Script berjalan sebagai **akun pemilik skrip** (*Execute as: Me*). Jadi folder atau sheet di akun lain
(atau di Shared Drive) harus **dibagikan ke akun tersebut sebagai Editor**:
klik kanan folder/sheet → **Share** → masukkan email akun pemilik Apps Script → pilih **Editor** → Send.
Setelah itu klik **Cek** di aplikasi. Jika muncul ✔, link siap dipakai.

> Pengguna yang sudah memasang versi sebelumnya: tempel ulang `Code.gs` versi terbaru, lalu
> **Deploy → Manage deployments → ✏ Edit → Version: New version → Deploy**. Kolom baru
> (`folderNota`, `sheetLaporan`) akan ditambahkan otomatis di sheet `Proyek` dan `Setelan`.

## Jika Mengubah Code.gs

Setiap kali mengubah kode, buat versi baru: **Deploy → Manage deployments → ✏ Edit → Version: New version → Deploy**.
URL tetap sama.

## Struktur Sheet

| Sheet | Kolom |
|---|---|
| Proyek | id, kode, nama, klien, lokasi, nilaiKontrak, anggaran, tglMulai, tglSelesai, status, catatan, dibuat, diubah, folderNota, sheetLaporan |
| Transaksi | id, proyekId, jenis (masuk/keluar), tanggal, kategori, uraian, jumlah, metode, noNota, pihak, dibuat, diubah |
| Lampiran | id, transaksiId, proyekId, nama, tipe, fileId, url (link Drive), ukuran, dibuat |
| Setelan | key, perusahaan, alamat, penandatangan, pembuat, kategoriMasuk, kategoriKeluar, sheetLaporan |

Catatan:
- **Jangan mengubah urutan kolom atau kolom `id`.** Menambah sheet baru (misalnya pivot/grafik) atau kolom di paling kanan aman.
- Sebaiknya input dan ubah data lewat aplikasi, bukan langsung di sheet.
- Tombol 🔄 di atas aplikasi memuat ulang data terbaru (misalnya setelah rekan menginput dari HP lain).
  Aplikasi juga otomatis memuat ulang saat dibuka kembali setelah lebih dari 1 menit.

## Batasan & Pemecahan Masalah

| Gejala | Solusi |
|---|---|
| `Kode rahasia (token) salah` | TOKEN di aplikasi harus sama persis dengan di `Code.gs` |
| `TOKEN di Apps Script belum diganti` | Ganti TOKEN di Code.gs, Save, lalu buat **New version** deployment |
| `Respons bukan JSON` | URL salah (harus berakhiran `/exec`) atau akses belum *Anyone* |
| `Tidak bisa terhubung` | Periksa internet. Mode Google Sheets butuh koneksi online |
| Foto nota lambat tampil | Wajar saat pertama dibuka. Setelah itu foto disimpan di cache perangkat |
| Error `Authorization is required` | Jalankan ulang fungsi `setup` dan izinkan akses |
| `Folder Drive / Google Sheet tidak bisa diakses` | Link salah, atau folder/sheet belum di-Share sebagai **Editor** ke akun pemilik Apps Script |

Kuota gratis Google Apps Script (akun Gmail biasa) cukup untuk pemakaian proyek kecil hingga menengah,
misalnya ratusan transaksi per hari. Rinciannya ada di <https://developers.google.com/apps-script/guides/services/quotas>.
