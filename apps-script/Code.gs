/**
 * =====================================================================
 *  API KEUANGAN PROYEK  (Google Sheets + Google Drive)
 * =====================================================================
 *  Cara pasang singkat (detail: docs/PANDUAN_GOOGLE_SHEETS.md):
 *  1. Buat Google Spreadsheet baru → Extensions → Apps Script
 *  2. Hapus isi Code.gs, tempel seluruh file ini, lalu ganti TOKEN di bawah
 *  3. Pilih fungsi "setup" → Run → izinkan akses (Sheets & Drive)
 *  4. Deploy → New deployment → Web app
 *       Execute as      : Me
 *       Who has access  : Anyone
 *  5. Salin URL Web App + TOKEN ke aplikasi (menu Pengaturan)
 * =====================================================================
 */

// GANTI dengan kode rahasia Anda sendiri (minimal 12 karakter, acak).
const TOKEN = 'GANTI_DENGAN_KODE_RAHASIA_ANDA';

// Nama folder Google Drive untuk menyimpan foto/file nota
const NAMA_FOLDER = 'Nota Keuangan Proyek';

/* Struktur sheet. Tipe: t = teks, n = angka, d = tanggal, j = JSON
   JANGAN mengubah urutan kolom di sheet. Kolom baru boleh ditambah di paling kanan. */
const SCHEMA = {
  proyek: { sheet: 'Proyek', cols: [
    ['id', 't'], ['kode', 't'], ['nama', 't'], ['klien', 't'], ['lokasi', 't'],
    ['nilaiKontrak', 'n'], ['anggaran', 'n'], ['tglMulai', 'd'], ['tglSelesai', 'd'],
    ['status', 't'], ['catatan', 't'], ['dibuat', 'n'], ['diubah', 'n'],
  ] },
  transaksi: { sheet: 'Transaksi', cols: [
    ['id', 't'], ['proyekId', 't'], ['jenis', 't'], ['tanggal', 'd'], ['kategori', 't'],
    ['uraian', 't'], ['jumlah', 'n'], ['metode', 't'], ['noNota', 't'], ['pihak', 't'],
    ['dibuat', 'n'], ['diubah', 'n'],
  ] },
  lampiran: { sheet: 'Lampiran', cols: [
    ['id', 't'], ['transaksiId', 't'], ['proyekId', 't'], ['nama', 't'], ['tipe', 't'],
    ['fileId', 't'], ['url', 't'], ['ukuran', 'n'], ['dibuat', 'n'],
  ] },
  setelan: { sheet: 'Setelan', key: 'key', cols: [
    ['key', 't'], ['perusahaan', 't'], ['alamat', 't'], ['penandatangan', 't'], ['pembuat', 't'],
    ['kategoriMasuk', 'j'], ['kategoriKeluar', 'j'],
  ] },
};

/* ------------------------------------------------------------------ */

function setup() {
  Object.keys(SCHEMA).forEach(sheetOf);
  const f = rootFolder();
  const ss = SpreadsheetApp.getActive();
  const def = ss.getSheetByName('Sheet1');
  if (def && ss.getSheets().length > 1 && def.getLastRow() === 0) ss.deleteSheet(def);
  Logger.log('Siap! Spreadsheet: ' + ss.getUrl());
  Logger.log('Folder nota: ' + f.getUrl());
  if (TOKEN === 'GANTI_DENGAN_KODE_RAHASIA_ANDA') Logger.log('PERINGATAN: TOKEN belum diganti!');
}

function doGet() {
  return json({ ok: true, result: 'API Keuangan Proyek aktif. Gunakan URL ini di menu Pengaturan aplikasi.' });
}

function doPost(e) {
  let body;
  try { body = JSON.parse(e.postData.contents); } catch (err) { return json({ ok: false, error: 'Request tidak valid' }); }
  if (TOKEN === 'GANTI_DENGAN_KODE_RAHASIA_ANDA') return json({ ok: false, error: 'TOKEN di Apps Script belum diganti' });
  if (body.token !== TOKEN) return json({ ok: false, error: 'Kode rahasia (token) salah' });

  const tulis = ['putMany', 'delMany', 'clear'].indexOf(body.action) >= 0;
  const lock = LockService.getScriptLock();
  try {
    if (tulis) lock.waitLock(30000);
    return json({ ok: true, result: handle(body) });
  } catch (err) {
    return json({ ok: false, error: String((err && err.message) || err) });
  } finally {
    if (tulis) lock.releaseLock();
  }
}

function handle(b) {
  switch (b.action) {
    case 'ping': {
      const ss = SpreadsheetApp.getActive();
      return { nama: ss.getName(), url: ss.getUrl(), folderUrl: rootFolder().getUrl() };
    }
    case 'all': {
      const r = {};
      Object.keys(SCHEMA).forEach(function (s) { r[s] = bacaSemua(s); });
      return r;
    }
    case 'putMany': return putMany(b.store, b.objs || []);
    case 'delMany': return delMany(b.store, b.ids || []);
    case 'clear': return clearStore(b.store);
    case 'file': {
      const blob = DriveApp.getFileById(b.fileId).getBlob();
      return 'data:' + blob.getContentType() + ';base64,' + Utilities.base64Encode(blob.getBytes());
    }
    default: throw new Error('Aksi tidak dikenal: ' + b.action);
  }
}

/* ---------- Sheet ---------- */

function schemaOf(store) {
  const sc = SCHEMA[store];
  if (!sc) throw new Error('Store tidak dikenal: ' + store);
  return sc;
}

function formatOf(t) { return t === 'n' ? '#,##0' : t === 'd' ? 'yyyy-mm-dd' : '@'; }

function sheetOf(store) {
  const sc = schemaOf(store);
  const ss = SpreadsheetApp.getActive();
  let sh = ss.getSheetByName(sc.sheet);
  if (!sh) {
    sh = ss.insertSheet(sc.sheet);
    sh.getRange(1, 1, 1, sc.cols.length)
      .setValues([sc.cols.map(function (c) { return c[0]; })])
      .setFontWeight('bold').setBackground('#12243f').setFontColor('#ffffff');
    sh.setFrozenRows(1);
  }
  return sh;
}

function keyName(store) { return schemaOf(store).key || 'id'; }

function toCell(v, t) {
  if (v === undefined || v === null) return '';
  if (t === 'n') return Number(v) || 0;
  if (t === 'j') return JSON.stringify(v);
  return String(v);
}

function fromCell(v, t, tz) {
  if (t === 'd') return v instanceof Date ? Utilities.formatDate(v, tz, 'yyyy-MM-dd') : String(v || '');
  if (t === 'n') return v === '' ? 0 : Number(v) || 0;
  if (t === 'j') { try { return v ? JSON.parse(v) : []; } catch (e) { return []; } }
  return v instanceof Date ? Utilities.formatDate(v, tz, 'yyyy-MM-dd') : String(v);
}

function bacaSemua(store) {
  const sc = schemaOf(store);
  const sh = sheetOf(store);
  const tz = SpreadsheetApp.getActive().getSpreadsheetTimeZone();
  const values = sh.getDataRange().getValues();
  if (values.length < 2) return [];
  const header = values[0].map(String);
  const tipe = {};
  sc.cols.forEach(function (c) { tipe[c[0]] = c[1]; });
  const key = keyName(store);
  const hasil = [];
  for (let r = 1; r < values.length; r++) {
    const o = {};
    header.forEach(function (h, i) { if (tipe[h]) o[h] = fromCell(values[r][i], tipe[h], tz); });
    if (o[key]) hasil.push(o);
  }
  return hasil;
}

function daftarKunci(sh) {
  const last = sh.getLastRow();
  return last > 1 ? sh.getRange(2, 1, last - 1, 1).getDisplayValues().map(function (r) { return r[0]; }) : [];
}

function putMany(store, objs) {
  const sc = schemaOf(store);
  const sh = sheetOf(store);
  const key = keyName(store);
  const keys = daftarKunci(sh);
  const fmts = sc.cols.map(function (c) { return formatOf(c[1]); });
  const hasil = [];
  objs.forEach(function (o) {
    if (!o || !o[key]) throw new Error('Data tanpa ' + key);
    if (store === 'lampiran') simpanFile(o);
    const row = sc.cols.map(function (c) { return toCell(o[c[0]], c[1]); });
    let idx = keys.indexOf(String(o[key]));
    let r;
    if (idx >= 0) { r = idx + 2; } else { r = keys.length + 2; keys.push(String(o[key])); }
    const rg = sh.getRange(r, 1, 1, row.length);
    rg.setNumberFormats([fmts]);
    rg.setValues([row]);
    const bersih = {};
    sc.cols.forEach(function (c) { if (o[c[0]] !== undefined) bersih[c[0]] = o[c[0]]; });
    hasil.push(bersih);
  });
  return hasil;
}

function delMany(store, ids) {
  const sh = sheetOf(store);
  const keys = daftarKunci(sh);
  if (store === 'lampiran') {
    bacaSemua('lampiran').forEach(function (l) { if (ids.indexOf(l.id) >= 0) buangFile(l.fileId); });
  }
  const baris = [];
  keys.forEach(function (k, i) { if (ids.indexOf(k) >= 0) baris.push(i + 2); });
  baris.sort(function (a, b) { return b - a; }).forEach(function (r) { sh.deleteRow(r); });
  return baris.length;
}

function clearStore(store) {
  const sh = sheetOf(store);
  if (store === 'lampiran') bacaSemua('lampiran').forEach(function (l) { buangFile(l.fileId); });
  const last = sh.getLastRow();
  if (last > 1) sh.deleteRows(2, last - 1);
  return true;
}

/* ---------- Drive ---------- */

function rootFolder() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('ROOT_FOLDER');
  if (id) { try { const f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (e) { /* buat ulang */ } }
  const f = DriveApp.createFolder(NAMA_FOLDER);
  props.setProperty('ROOT_FOLDER', f.getId());
  return f;
}

function folderProyek(proyekId) {
  const props = PropertiesService.getScriptProperties();
  const k = 'F_' + proyekId;
  const id = props.getProperty(k);
  if (id) { try { const f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (e) { /* buat ulang */ } }
  const p = bacaSemua('proyek').filter(function (x) { return x.id === proyekId; })[0];
  const nama = p ? ((p.kode ? p.kode + ' - ' : '') + p.nama) : 'Tanpa Proyek';
  const f = rootFolder().createFolder(nama);
  props.setProperty(k, f.getId());
  return f;
}

function simpanFile(o) {
  if (o.fileId) {
    // file sudah ada: pindahkan folder bila proyek berubah
    try { DriveApp.getFileById(o.fileId).moveTo(folderProyek(o.proyekId)); } catch (e) { /* abaikan */ }
    delete o.data;
    return;
  }
  if (!o.data) return;
  const m = /^data:([^;,]+)?(;base64)?,(.*)$/.exec(o.data);
  if (!m) throw new Error('Format file nota tidak dikenal');
  const tipe = m[1] || 'application/octet-stream';
  const bytes = m[2] ? Utilities.base64Decode(m[3]) : Utilities.newBlob(decodeURIComponent(m[3])).getBytes();
  const file = folderProyek(o.proyekId).createFile(Utilities.newBlob(bytes, tipe, o.nama || 'nota'));
  o.fileId = file.getId();
  o.url = file.getUrl();
  o.ukuran = file.getSize();
  o.tipe = tipe;
  delete o.data;
}

function buangFile(fileId) {
  if (!fileId) return;
  try { DriveApp.getFileById(fileId).setTrashed(true); } catch (e) { /* sudah terhapus */ }
}

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
