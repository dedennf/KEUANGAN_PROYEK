# Rancangan Aplikasi Keuangan Proyek

Aplikasi untuk mencatat **nota**, **pemasukan** dan **pengeluaran** per proyek, menyimpan
**bukti/dokumentasi** (foto nota, kwitansi, PDF), lalu menghasilkan **laporan** yang bisa
dicetak ke PDF atau diekspor ke Excel (CSV).

## 1. Tujuan

| Masalah di lapangan | Solusi di aplikasi |
|---|---|
| Nota kertas hilang / pudar | Foto nota disimpan menempel di setiap transaksi |
| Pengeluaran tercampur antar proyek | Setiap transaksi wajib terikat ke satu proyek |
| Sulit tahu sisa anggaran | Dashboard: anggaran vs realisasi + persentase |
| Laporan dibuat manual di Excel | Laporan otomatis per proyek & periode, cetak/PDF/CSV |
| Data hanya di satu HP/laptop | Backup & restore file JSON (termasuk foto nota) |

## 2. Pengguna

- **Admin / Bendahara proyek**: input transaksi, unggah nota, buat laporan.
- **Pemilik / Manajer**: membaca dashboard dan laporan.

(Versi 1 berjalan lokal di browser, satu pengguna per perangkat.)

## 3. Fitur

1. **Manajemen Proyek**: kode, nama, klien, lokasi, nilai kontrak, anggaran (RAB), tanggal mulai/selesai, status.
2. **Pencatatan Transaksi**
   - Jenis: Pemasukan (termin, DP, pelunasan, dll) atau Pengeluaran (material, upah, alat, dll).
   - Field: tanggal, kategori, uraian, jumlah, metode bayar, no. nota, pihak (vendor/pemberi dana).
   - Lampiran nota: banyak foto/PDF per transaksi, foto otomatis dikompres.
3. **Dokumentasi Nota**: galeri semua nota per proyek, klik untuk memperbesar.
4. **Dashboard**: total masuk, keluar, saldo, serapan anggaran per proyek, 5 transaksi terakhir.
5. **Laporan**
   - Filter: proyek (atau semua), rentang tanggal.
   - Isi: ringkasan, rekap per kategori, anggaran vs realisasi, buku kas (saldo berjalan), lampiran nota.
   - Output: **Cetak / Simpan PDF**, **Ekspor CSV** (dibuka di Excel).
6. **Pengaturan**: kelola kategori, nama perusahaan (kop laporan), backup & restore.

## 4. Model Data (ERD)

```
┌──────────────┐ 1      n ┌────────────────┐ 1      n ┌──────────────┐
│   PROYEK     │──────────│   TRANSAKSI    │──────────│   LAMPIRAN   │
├──────────────┤          ├────────────────┤          ├──────────────┤
│ id (PK)      │          │ id (PK)        │          │ id (PK)      │
│ kode         │          │ proyekId (FK)  │          │ transaksiId  │
│ nama         │          │ jenis masuk/   │          │ nama file    │
│ klien        │          │   keluar       │          │ tipe (mime)  │
│ lokasi       │          │ tanggal        │          │ fileId / url │
│ nilaiKontrak │          │ kategori       │          │ dibuat       │
│ anggaran     │          │ uraian         │          └──────────────┘
│ tglMulai     │          │ jumlah         │
│ tglSelesai   │          │ metode         │
│ status       │          │ noNota         │
│ catatan      │          │ pihak          │
└──────────────┘          │ dibuat/diubah  │
                          └────────────────┘
```

Penyimpanan (bisa dipilih di menu Pengaturan):

1. **Lokal**: IndexedDB di browser (offline, satu perangkat).
2. **Google Sheets + Google Drive**: setiap entitas menjadi satu sheet (`Proyek`, `Transaksi`,
   `Lampiran`, `Setelan`). File nota disimpan di Drive (`Nota Keuangan Proyek/<proyek>/`) dan
   tabel `Lampiran` menyimpan `fileId` + link-nya. Aplikasi berkomunikasi lewat Google Apps Script
   Web App yang dilindungi TOKEN. Lihat `docs/PANDUAN_GOOGLE_SHEETS.md`.

## 5. Alur Kerja

```
Buat Proyek ──► Catat Transaksi ──► Foto/Unggah Nota ──► Dashboard (pantau saldo)
                                                         │
                                                         ▼
                                   Laporan (filter) ──► Cetak PDF / Ekspor CSV
```

## 6. Rumus

- Total Pemasukan = Σ jumlah (jenis = masuk)
- Total Pengeluaran = Σ jumlah (jenis = keluar)
- Saldo = Pemasukan − Pengeluaran
- Serapan Anggaran = Pengeluaran ÷ Anggaran × 100%
- Laba Kotor (estimasi) = Nilai Kontrak − Pengeluaran
- Saldo berjalan (buku kas) dihitung urut tanggal.

## 7. Teknologi

- HTML + CSS + JavaScript murni (tanpa framework, tanpa internet).
- Bisa dibuka langsung `index.html`, atau di-host di GitHub Pages / hosting statis.
- Bisa "Install" ke HP sebagai shortcut (tambahkan ke layar utama).

## 8. Pengembangan Lanjutan (Roadmap)

- ~~Sinkron antar perangkat~~ ✅ sudah via Google Sheets + Drive.
- Login & hak akses (admin, viewer).
- OCR otomatis membaca nominal dari foto nota.
- Ekspor XLSX langsung & laporan termin ke klien.
