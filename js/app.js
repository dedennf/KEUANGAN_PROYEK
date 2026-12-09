/* ===================================================================
   Keuangan Proyek: pencatatan nota, pemasukan & pengeluaran proyek
   =================================================================== */

const DEFAULT_SETELAN = {
  key: 'umum',
  perusahaan: 'Nama Perusahaan Anda',
  alamat: 'Alamat perusahaan',
  penandatangan: 'Pimpinan',
  pembuat: 'Bendahara',
  kategoriMasuk: ['Uang Muka (DP)', 'Termin', 'Pelunasan', 'Tambahan Pekerjaan', 'Modal / Setoran', 'Lain-lain'],
  kategoriKeluar: ['Material', 'Upah Tenaga Kerja', 'Sewa Alat', 'Transportasi', 'Konsumsi', 'Perizinan', 'Subkontraktor', 'Operasional Kantor', 'Lain-lain'],
};

const S = { proyek: [], transaksi: [], lampiranMeta: [], setelan: { ...DEFAULT_SETELAN } };

/* ---------- Utilitas ---------- */
const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rp = (n) => 'Rp ' + Math.round(Number(n) || 0).toLocaleString('id-ID');
const num = (n) => Math.round(Number(n) || 0).toLocaleString('id-ID');
const today = () => new Date().toISOString().slice(0, 10);
const tgl = (d) => d ? new Date(d + 'T00:00:00').toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }) : '-';
const tglPanjang = (d) => d ? new Date(d + 'T00:00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }) : '-';
const parseAngka = (s) => Number(String(s).replace(/[^\d]/g, '')) || 0;
const proyekById = (id) => S.proyek.find((p) => p.id === id);
const sum = (arr, f = (x) => x) => arr.reduce((a, b) => a + (Number(f(b)) || 0), 0);

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => (t.hidden = true), 2500);
}

function hitung(trx) {
  const masuk = sum(trx.filter((t) => t.jenis === 'masuk'), (t) => t.jumlah);
  const keluar = sum(trx.filter((t) => t.jenis === 'keluar'), (t) => t.jumlah);
  return { masuk, keluar, saldo: masuk - keluar };
}

const urutTrx = (a, b) => (a.tanggal === b.tanggal ? (a.dibuat || 0) - (b.dibuat || 0) : a.tanggal < b.tanggal ? -1 : 1);

/* ---------- Data ---------- */
async function muat() {
  S.proyek = await DB.all('proyek');
  S.transaksi = await DB.all('transaksi');
  const lamp = await DB.all('lampiran');
  S.lampiranMeta = lamp.map(({ data, ...m }) => m); // metadata saja, data diambil saat perlu
  const st = await DB.get('setelan', 'umum');
  S.setelan = { ...DEFAULT_SETELAN, ...(st || {}) };
  S.proyek.sort((a, b) => (b.tglMulai || '').localeCompare(a.tglMulai || ''));
}
const lampiranTrx = (trxId) => S.lampiranMeta.filter((l) => l.transaksiId === trxId);

/* Kompres foto nota agar hemat ruang (maks 1600px, JPEG 0.8) */
function bacaFile(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => {
      if (!file.type.startsWith('image/')) return resolve({ nama: file.name, tipe: file.type, data: r.result });
      const img = new Image();
      img.onload = () => {
        const max = 1600;
        let { width: w, height: h } = img;
        if (w > max || h > max) { const k = max / Math.max(w, h); w = Math.round(w * k); h = Math.round(h * k); }
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        resolve({ nama: file.name.replace(/\.\w+$/, '') + '.jpg', tipe: 'image/jpeg', data: c.toDataURL('image/jpeg', 0.8) });
      };
      img.onerror = () => resolve({ nama: file.name, tipe: file.type, data: r.result });
      img.src = r.result;
    };
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}

async function lihatLampiran(id) {
  const l = await DB.get('lampiran', id);
  if (!l) return;
  const box = $('#lightbox');
  box.innerHTML = l.tipe.startsWith('image/')
    ? `<img src="${l.data}" alt="${esc(l.nama)}">`
    : l.tipe === 'application/pdf'
      ? `<iframe src="${l.data}"></iframe>`
      : `<a class="btn" href="${l.data}" download="${esc(l.nama)}">Unduh ${esc(l.nama)}</a>`;
  box.hidden = false;
}
$('#lightbox').addEventListener('click', (e) => { if (e.target.tagName !== 'A') { e.currentTarget.hidden = true; e.currentTarget.innerHTML = ''; } });

async function thumbHTML(meta, hapus = false) {
  const l = await DB.get('lampiran', meta.id);
  const isi = l && l.tipe.startsWith('image/') ? `<img src="${l.data}" alt="">` : `📄<br>${esc(meta.nama.slice(0, 14))}`;
  return `<div class="thumb" data-lamp="${meta.id}" title="${esc(meta.nama)}">${isi}${hapus ? `<button type="button" class="x" data-hapus-lamp="${meta.id}">✕</button>` : ''}</div>`;
}

/* ---------- Modal ---------- */
function bukaModal(judul, html) {
  $('#modalTitle').textContent = judul;
  $('#modalBody').innerHTML = html;
  $('#modal').hidden = false;
  const f = $('#modalBody input:not([type=radio]):not([type=hidden]), #modalBody select');
  if (f) setTimeout(() => f.focus(), 50);
}
function tutupModal() { $('#modal').hidden = true; $('#modalBody').innerHTML = ''; }
$('#modalClose').onclick = tutupModal;
$('#modal').addEventListener('mousedown', (e) => { if (e.target.id === 'modal') tutupModal(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { tutupModal(); $('#lightbox').hidden = true; } });

function pasangFormatAngka(root) {
  $$('input[data-angka]', root).forEach((inp) => {
    const fmt = () => { const v = parseAngka(inp.value); inp.value = v ? num(v) : ''; };
    inp.addEventListener('input', fmt);
    fmt();
  });
}

/* ---------- Form Proyek ---------- */
function formProyek(p = {}) {
  bukaModal(p.id ? 'Ubah Proyek' : 'Proyek Baru', `
    <form id="fProyek">
      <div class="row">
        <label>Kode Proyek<input name="kode" value="${esc(p.kode)}" placeholder="PRJ-001"></label>
        <label>Status
          <select name="status">${['berjalan', 'tertunda', 'selesai'].map((s) => `<option ${p.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select>
        </label>
      </div>
      <label>Nama Proyek *<input name="nama" required value="${esc(p.nama)}" placeholder="Renovasi Gedung A"></label>
      <div class="row">
        <label>Klien / Pemberi Kerja<input name="klien" value="${esc(p.klien)}"></label>
        <label>Lokasi<input name="lokasi" value="${esc(p.lokasi)}"></label>
      </div>
      <div class="row">
        <label>Nilai Kontrak (Rp)<input name="nilaiKontrak" data-angka inputmode="numeric" value="${p.nilaiKontrak || ''}"></label>
        <label>Anggaran Biaya / RAB (Rp)<input name="anggaran" data-angka inputmode="numeric" value="${p.anggaran || ''}"></label>
      </div>
      <div class="row">
        <label>Tanggal Mulai<input type="date" name="tglMulai" value="${p.tglMulai || today()}"></label>
        <label>Target Selesai<input type="date" name="tglSelesai" value="${p.tglSelesai || ''}"></label>
      </div>
      <label>Catatan<textarea name="catatan" rows="2">${esc(p.catatan)}</textarea></label>
      <fieldset class="link-set">
        <legend>🔗 Link Google (opsional)</legend>
        ${DB.remote ? '' : '<p class="small out">Link ini baru berfungsi setelah aplikasi terhubung ke Google Sheets (menu Pengaturan).</p>'}
        <label>Link Folder Google Drive untuk upload nota proyek ini
          <div class="input-cek"><input name="folderNota" value="${esc(p.folderNota)}" placeholder="https://drive.google.com/drive/folders/..."><button type="button" class="btn sm" data-cek="folder">Cek</button></div>
          <span class="small muted" data-hasil="folder">Kosongkan untuk memakai folder bawaan "Nota Keuangan Proyek".</span>
        </label>
        <label>Link Google Sheet untuk rekap laporan proyek ini
          <div class="input-cek"><input name="sheetLaporan" value="${esc(p.sheetLaporan)}" placeholder="https://docs.google.com/spreadsheets/d/..."><button type="button" class="btn sm" data-cek="sheet">Cek</button></div>
          <span class="small muted" data-hasil="sheet">Rekap dikirim ke sheet ini dari menu Laporan.</span>
        </label>
        <p class="small muted">Folder/Sheet harus bisa diedit oleh akun Google pemilik Apps Script. Jika milik akun lain, bagikan (Share) sebagai <b>Editor</b> ke akun tersebut.</p>
      </fieldset>
      <p class="small out" id="errProyek"></p>
      <div class="btn-row"><button class="btn primary">Simpan</button><button type="button" class="btn" onclick="tutupModal()">Batal</button></div>
    </form>`);
  pasangFormatAngka($('#fProyek'));
  pasangCekLink($('#fProyek'));
  $('#fProyek').addEventListener('input', () => { $('#errProyek').textContent = ''; });
  $('#fProyek').onsubmit = async (e) => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.target));
    d.folderNota = d.folderNota.trim(); d.sheetLaporan = d.sheetLaporan.trim();
    const obj = { ...p, ...d, id: p.id || uid(), nilaiKontrak: parseAngka(d.nilaiKontrak), anggaran: parseAngka(d.anggaran), diubah: Date.now() };
    if (!p.id) obj.dibuat = Date.now();
    const btn = $('#fProyek button.primary');
    btn.disabled = true; btn.textContent = 'Menyimpan...';
    try {
      if (DB.remote && obj.sheetLaporan && obj.sheetLaporan !== p.sheetLaporan) await DB.cekLink('sheet', obj.sheetLaporan);
      await DB.put('proyek', obj);
    } catch (err) {
      $('#errProyek').textContent = '✖ ' + err.message;
      return;
    } finally { btn.disabled = false; btn.textContent = 'Simpan'; }
    if (DB.remote && p.id && (p.folderNota || '') !== obj.folderNota && obj.folderNota && S.lampiranMeta.some((l) => l.proyekId === p.id)) toast('Nota lama proyek ini dipindahkan ke folder baru');
    await muat();
    tutupModal();
    toast('Proyek disimpan');
    render();
  };
}

/* tombol "Cek" link Drive / Sheet di form */
function pasangCekLink(root) {
  $$('[data-cek]', root).forEach((b) => {
    b.onclick = async () => {
      const jenis = b.dataset.cek;
      const inp = b.previousElementSibling;
      const out = $(`[data-hasil="${jenis}"]`, root);
      if (!inp.value.trim()) { out.innerHTML = '<span class="out">Isi link terlebih dahulu</span>'; return; }
      if (!DB.remote) { out.innerHTML = '<span class="out">Hubungkan ke Google Sheets dulu di menu Pengaturan</span>'; return; }
      out.textContent = '⏳ Memeriksa...';
      try {
        const info = await DB.cekLink(jenis, inp.value.trim());
        out.innerHTML = `<span class="in">✔ ${jenis === 'folder' ? 'Folder' : 'Spreadsheet'} ditemukan: <b>${esc(info.nama)}</b></span> · <a href="${esc(info.url)}" target="_blank">buka</a>`;
      } catch (e) { out.innerHTML = `<span class="out">✖ ${esc(e.message)}</span>`; }
    };
  });
}

async function hapusProyek(id) {
  const trx = S.transaksi.filter((t) => t.proyekId === id);
  if (!confirm(`Hapus proyek ini beserta ${trx.length} transaksi dan nota-notanya? Tindakan ini tidak bisa dibatalkan.`)) return;
  await DB.delMany('lampiran', S.lampiranMeta.filter((l) => trx.some((t) => t.id === l.transaksiId)).map((l) => l.id));
  await DB.delMany('transaksi', trx.map((t) => t.id));
  await DB.del('proyek', id);
  await muat();
  toast('Proyek dihapus');
  location.hash = '#proyek';
}

/* ---------- Form Transaksi ---------- */
async function formTransaksi(t = {}, presetProyek) {
  if (!S.proyek.length) { toast('Buat proyek terlebih dahulu'); formProyek(); return; }
  const jenis = t.jenis || 'keluar';
  const pid = t.proyekId || presetProyek || (S.proyek.find((p) => p.status === 'berjalan') || S.proyek[0]).id;
  const baru = []; // lampiran baru (belum tersimpan)
  const dihapus = new Set();

  bukaModal(t.id ? 'Ubah Transaksi' : 'Catat Transaksi', `
    <form id="fTrx">
      <div class="seg">
        <input type="radio" name="jenis" id="jIn" value="masuk" ${jenis === 'masuk' ? 'checked' : ''}><label for="jIn" class="in">⬇ Pemasukan</label>
        <input type="radio" name="jenis" id="jOut" value="keluar" ${jenis === 'keluar' ? 'checked' : ''}><label for="jOut" class="out">⬆ Pengeluaran</label>
      </div>
      <label>Proyek *<select name="proyekId" required>${S.proyek.map((p) => `<option value="${p.id}" ${p.id === pid ? 'selected' : ''}>${esc(p.kode ? p.kode + ' · ' : '')}${esc(p.nama)}</option>`).join('')}</select></label>
      <div class="row">
        <label>Tanggal *<input type="date" name="tanggal" required value="${t.tanggal || today()}"></label>
        <label>Jumlah (Rp) *<input name="jumlah" data-angka inputmode="numeric" required value="${t.jumlah || ''}" placeholder="0"></label>
      </div>
      <div class="row">
        <label>Kategori<select name="kategori" id="selKat"></select></label>
        <label>Metode<select name="metode">${['Tunai', 'Transfer', 'Giro/Cek', 'QRIS/E-wallet'].map((m) => `<option ${t.metode === m ? 'selected' : ''}>${m}</option>`).join('')}</select></label>
      </div>
      <label>Uraian *<input name="uraian" required value="${esc(t.uraian)}" placeholder="cth: Semen 50 sak @ Rp 65.000"></label>
      <div class="row">
        <label>No. Nota / Kwitansi<input name="noNota" value="${esc(t.noNota)}"></label>
        <label id="lblPihak">Vendor / Penerima<input name="pihak" value="${esc(t.pihak)}"></label>
      </div>
      <label>Foto / File Nota (bisa lebih dari satu)
        <input type="file" id="fileNota" accept="image/*,application/pdf" multiple>
      </label>
      <div class="thumbs" id="thumbs" style="margin-bottom:12px"></div>
      <div class="btn-row"><button class="btn primary">Simpan</button><button type="button" class="btn" onclick="tutupModal()">Batal</button></div>
    </form>`);

  const f = $('#fTrx');
  pasangFormatAngka(f);
  const isiKategori = () => {
    const j = f.jenis.value;
    const list = j === 'masuk' ? S.setelan.kategoriMasuk : S.setelan.kategoriKeluar;
    const opsi = t.kategori && !list.includes(t.kategori) ? [t.kategori, ...list] : list;
    $('#selKat').innerHTML = opsi.map((k) => `<option ${k === t.kategori ? 'selected' : ''}>${esc(k)}</option>`).join('');
    $('#lblPihak').firstChild.textContent = j === 'masuk' ? 'Dari (Pemberi Dana)' : 'Vendor / Penerima';
  };
  $$('input[name=jenis]', f).forEach((r) => (r.onchange = isiKategori));
  isiKategori();

  const gambarThumbs = async () => {
    const lama = t.id ? lampiranTrx(t.id).filter((l) => !dihapus.has(l.id)) : [];
    const h1 = await Promise.all(lama.map((l) => thumbHTML(l, true)));
    const h2 = baru.map((b, i) => `<div class="thumb" title="${esc(b.nama)}">${b.tipe.startsWith('image/') ? `<img src="${b.data}">` : '📄<br>' + esc(b.nama.slice(0, 14))}<button type="button" class="x" data-hapus-baru="${i}">✕</button></div>`);
    $('#thumbs').innerHTML = h1.join('') + h2.join('');
  };
  $('#thumbs').onclick = (e) => {
    const hl = e.target.dataset.hapusLamp, hb = e.target.dataset.hapusBaru;
    if (hl) { dihapus.add(hl); gambarThumbs(); return; }
    if (hb !== undefined) { baru.splice(Number(hb), 1); gambarThumbs(); return; }
    const th = e.target.closest('[data-lamp]');
    if (th) lihatLampiran(th.dataset.lamp);
  };
  $('#fileNota').onchange = async (e) => {
    for (const file of e.target.files) {
      if (file.size > 15 * 1024 * 1024) { toast(`${file.name} terlalu besar (maks 15 MB)`); continue; }
      baru.push({ id: uid(), ...(await bacaFile(file)) });
    }
    e.target.value = '';
    gambarThumbs();
  };
  gambarThumbs();

  f.onsubmit = async (e) => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(f));
    const jumlah = parseAngka(d.jumlah);
    if (!jumlah) { toast('Jumlah harus lebih dari 0'); return; }
    const obj = { ...t, ...d, jumlah, id: t.id || uid(), diubah: Date.now() };
    if (!t.id) obj.dibuat = Date.now();
    const btn = $('button.primary', f);
    btn.disabled = true; btn.textContent = 'Menyimpan...';
    try {
      await DB.put('transaksi', obj);
      await DB.delMany('lampiran', [...dihapus]);
      const dasar = `${obj.tanggal} ${obj.noNota || obj.uraian}`.replace(/[\\/:*?"<>|]+/g, ' ').slice(0, 60).trim();
      await DB.putMany('lampiran', baru.map((b, i) => ({ ...b, transaksiId: obj.id, proyekId: obj.proyekId,
        nama: `${dasar}${baru.length > 1 ? ' (' + (i + 1) + ')' : ''}.${b.nama.split('.').pop()}`, dibuat: Date.now() + i })));
      // sinkronkan proyekId lampiran lama bila proyek diganti
      if (t.id && t.proyekId !== obj.proyekId) {
        await DB.putMany('lampiran', lampiranTrx(t.id).filter((m) => !dihapus.has(m.id)).map((m) => ({ ...m, proyekId: obj.proyekId })));
      }
    } finally { btn.disabled = false; btn.textContent = 'Simpan'; }
    await muat();
    tutupModal();
    toast('Transaksi disimpan');
    render();
  };
}

async function hapusTransaksi(id) {
  if (!confirm('Hapus transaksi ini beserta notanya?')) return;
  await DB.delMany('lampiran', lampiranTrx(id).map((l) => l.id));
  await DB.del('transaksi', id);
  await muat();
  toast('Transaksi dihapus');
  render();
}

/* ---------- Komponen tabel transaksi ---------- */
function tabelTransaksi(list, { tampilProyek = true, saldoBerjalan = false } = {}) {
  if (!list.length) return `<div class="empty">Belum ada transaksi.</div>`;
  let saldo = 0;
  const rows = list.map((t) => {
    saldo += t.jenis === 'masuk' ? t.jumlah : -t.jumlah;
    const p = proyekById(t.proyekId);
    const nLamp = lampiranTrx(t.id).length;
    return `<tr>
      <td style="white-space:nowrap">${tgl(t.tanggal)}</td>
      ${tampilProyek ? `<td>${esc(p ? p.nama : '(proyek terhapus)')}</td>` : ''}
      <td><span class="badge ${t.jenis === 'masuk' ? 'in' : 'out'}">${esc(t.kategori)}</span></td>
      <td>${esc(t.uraian)}<div class="small muted">${[t.noNota && 'No. ' + esc(t.noNota), esc(t.pihak), esc(t.metode)].filter(Boolean).join(' · ')}</div></td>
      <td class="num in">${t.jenis === 'masuk' ? num(t.jumlah) : ''}</td>
      <td class="num out">${t.jenis === 'keluar' ? num(t.jumlah) : ''}</td>
      ${saldoBerjalan ? `<td class="num">${num(saldo)}</td>` : ''}
      <td style="white-space:nowrap">
        ${nLamp ? `<button class="btn sm" data-nota="${t.id}" title="Lihat nota">🧾 ${nLamp}</button>` : '<span class="small muted">tanpa nota</span>'}
        <button class="btn sm" data-edit-trx="${t.id}">Ubah</button>
        <button class="btn sm danger" data-hapus-trx="${t.id}">Hapus</button>
      </td></tr>`;
  });
  const h = hitung(list);
  return `<div class="table-wrap"><table>
    <thead><tr><th>Tanggal</th>${tampilProyek ? '<th>Proyek</th>' : ''}<th>Kategori</th><th>Uraian</th><th class="num">Masuk</th><th class="num">Keluar</th>${saldoBerjalan ? '<th class="num">Saldo</th>' : ''}<th></th></tr></thead>
    <tbody>${rows.join('')}</tbody>
    <tfoot><tr><td colspan="${tampilProyek ? 4 : 3}">Total</td><td class="num in">${num(h.masuk)}</td><td class="num out">${num(h.keluar)}</td>${saldoBerjalan ? `<td class="num">${num(h.saldo)}</td>` : ''}<td></td></tr></tfoot>
  </table></div>`;
}

/* aksi global berbasis data-attribute */
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-edit-trx],[data-hapus-trx],[data-nota],[data-lamp-view]');
  if (!b || b.closest('#modal')) return;
  if (b.dataset.editTrx) formTransaksi(S.transaksi.find((t) => t.id === b.dataset.editTrx));
  else if (b.dataset.hapusTrx) hapusTransaksi(b.dataset.hapusTrx);
  else if (b.dataset.lampView) lihatLampiran(b.dataset.lampView);
  else if (b.dataset.nota) {
    const t = S.transaksi.find((x) => x.id === b.dataset.nota);
    const ls = lampiranTrx(t.id);
    bukaModal(`Nota: ${t.uraian}`, `<p class="muted">${tgl(t.tanggal)} · ${rp(t.jumlah)}</p><div class="thumbs" id="nThumbs"></div>`);
    $('#nThumbs').innerHTML = (await Promise.all(ls.map((l) => thumbHTML(l)))).join('');
    $('#nThumbs').onclick = (ev) => { const th = ev.target.closest('[data-lamp]'); if (th) lihatLampiran(th.dataset.lamp); };
  }
});

/* ---------- Halaman ---------- */
const Pages = {};

Pages.dashboard = () => {
  const h = hitung(S.transaksi);
  const aktif = S.proyek.filter((p) => p.status !== 'selesai');
  const terakhir = [...S.transaksi].sort(urutTrx).reverse().slice(0, 6).reverse();
  return `
    <div class="page-head"><h2>Dashboard</h2></div>
    ${!S.proyek.length ? `<div class="card empty">
        <p style="font-size:40px;margin:0">🏗️</p>
        <p>Selamat datang! Mulai dengan membuat proyek pertama Anda.</p>
        <div class="btn-row" style="justify-content:center"><button class="btn primary" onclick="formProyek()">+ Buat Proyek</button><button class="btn" onclick="isiContoh()">Coba dengan data contoh</button></div>
      </div>` : ''}
    <div class="grid stats" style="margin-bottom:16px">
      <div class="stat"><div class="label">Total Pemasukan</div><div class="value in">${rp(h.masuk)}</div></div>
      <div class="stat"><div class="label">Total Pengeluaran</div><div class="value out">${rp(h.keluar)}</div></div>
      <div class="stat"><div class="label">Saldo Kas</div><div class="value ${h.saldo < 0 ? 'out' : ''}">${rp(h.saldo)}</div></div>
      <div class="stat"><div class="label">Proyek Aktif</div><div class="value">${aktif.length} <span class="small muted">/ ${S.proyek.length}</span></div></div>
    </div>
    <div class="card"><h3>Serapan Anggaran per Proyek</h3>
      ${S.proyek.length ? S.proyek.map((p) => {
        const hp = hitung(S.transaksi.filter((t) => t.proyekId === p.id));
        const pct = p.anggaran ? (hp.keluar / p.anggaran) * 100 : 0;
        return `<div style="margin-bottom:14px">
          <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap">
            <a href="#proyek/${p.id}"><b>${esc(p.nama)}</b></a>
            <span class="small">${rp(hp.keluar)} / ${p.anggaran ? rp(p.anggaran) : '<i>anggaran belum diisi</i>'} ${p.anggaran ? `<b class="${pct > 100 ? 'out' : ''}">(${pct.toFixed(1)}%)</b>` : ''}</span>
          </div>
          <div class="progress ${pct > 100 ? 'over' : ''}"><div style="width:${Math.min(pct, 100)}%"></div></div>
          <div class="small muted" style="margin-top:3px">Masuk ${rp(hp.masuk)} · Saldo ${rp(hp.saldo)}</div>
        </div>`;
      }).join('') : '<div class="muted">Belum ada proyek.</div>'}
    </div>
    <div class="card"><h3>Transaksi Terakhir</h3>${tabelTransaksi(terakhir)}</div>`;
};

Pages.proyek = (arg) => {
  if (arg) return halamanDetailProyek(arg);
  return `
    <div class="page-head"><h2>Daftar Proyek</h2><button class="btn primary" onclick="formProyek()">+ Proyek Baru</button></div>
    <div class="card"><div class="table-wrap">
    ${S.proyek.length ? `<table><thead><tr><th>Kode</th><th>Proyek</th><th>Klien</th><th>Status</th><th class="num">Nilai Kontrak</th><th class="num">Masuk</th><th class="num">Keluar</th><th class="num">Saldo</th></tr></thead><tbody>
      ${S.proyek.map((p) => {
        const h = hitung(S.transaksi.filter((t) => t.proyekId === p.id));
        return `<tr style="cursor:pointer" onclick="location.hash='#proyek/${p.id}'">
          <td>${esc(p.kode) || '-'}</td><td><b>${esc(p.nama)}</b><div class="small muted">${esc(p.lokasi)}</div></td><td>${esc(p.klien) || '-'}</td>
          <td><span class="badge st-${p.status}">${p.status}</span></td>
          <td class="num">${num(p.nilaiKontrak)}</td><td class="num in">${num(h.masuk)}</td><td class="num out">${num(h.keluar)}</td><td class="num">${num(h.saldo)}</td></tr>`;
      }).join('')}</tbody></table>` : '<div class="empty">Belum ada proyek.</div>'}
    </div></div>`;
};

function halamanDetailProyek(id) {
  const p = proyekById(id);
  if (!p) return `<div class="empty">Proyek tidak ditemukan. <a href="#proyek">Kembali</a></div>`;
  const trx = S.transaksi.filter((t) => t.proyekId === id).sort(urutTrx);
  const h = hitung(trx);
  const pct = p.anggaran ? (h.keluar / p.anggaran) * 100 : 0;
  return `
    <div class="page-head">
      <div><a href="#proyek" class="small">← Semua proyek</a><h2>${esc(p.nama)} <span class="badge st-${p.status}">${p.status}</span></h2>
      <div class="muted small">${[p.kode, p.klien, p.lokasi].filter(Boolean).map(esc).join(' · ')} · ${tgl(p.tglMulai)} s/d ${tgl(p.tglSelesai)}</div></div>
      <div class="btn-row">
        <button class="btn primary" onclick="formTransaksi({}, '${id}')">+ Transaksi</button>
        <button class="btn" onclick="location.hash='#laporan/${id}'">📄 Laporan</button>
        <button class="btn" onclick="formProyek(proyekById('${id}'))">Ubah</button>
        <button class="btn danger" onclick="hapusProyek('${id}')">Hapus</button>
      </div>
    </div>
    <div class="grid stats" style="margin-bottom:16px">
      <div class="stat"><div class="label">Nilai Kontrak</div><div class="value">${rp(p.nilaiKontrak)}</div></div>
      <div class="stat"><div class="label">Pemasukan</div><div class="value in">${rp(h.masuk)}</div><div class="small muted">${p.nilaiKontrak ? ((h.masuk / p.nilaiKontrak) * 100).toFixed(1) + '% dari kontrak' : ''}</div></div>
      <div class="stat"><div class="label">Pengeluaran</div><div class="value out">${rp(h.keluar)}</div><div class="small muted">${p.anggaran ? pct.toFixed(1) + '% dari anggaran ' + rp(p.anggaran) : ''}</div></div>
      <div class="stat"><div class="label">Saldo Kas Proyek</div><div class="value ${h.saldo < 0 ? 'out' : ''}">${rp(h.saldo)}</div></div>
    </div>
    ${p.catatan ? `<div class="card"><b>Catatan:</b> ${esc(p.catatan)}</div>` : ''}
    ${p.folderNota || p.sheetLaporan ? `<div class="card btn-row">
      ${p.folderNota ? `<a class="btn" href="${esc(p.folderNota)}" target="_blank">📁 Folder Nota di Drive</a>` : ''}
      ${p.sheetLaporan ? `<a class="btn" href="${esc(p.sheetLaporan)}" target="_blank">📊 Sheet Rekap Laporan</a>` : ''}
    </div>` : ''}
    <div class="card"><h3>Buku Kas Proyek</h3>${tabelTransaksi(trx, { tampilProyek: false, saldoBerjalan: true })}</div>`;
}

Pages.transaksi = () => {
  const f = Pages.transaksi.filter || (Pages.transaksi.filter = { proyek: '', jenis: '', dari: '', sampai: '', q: '' });
  const q = f.q.toLowerCase();
  const list = S.transaksi.filter((t) =>
    (!f.proyek || t.proyekId === f.proyek) && (!f.jenis || t.jenis === f.jenis) &&
    (!f.dari || t.tanggal >= f.dari) && (!f.sampai || t.tanggal <= f.sampai) &&
    (!q || [t.uraian, t.kategori, t.noNota, t.pihak].join(' ').toLowerCase().includes(q))
  ).sort(urutTrx);
  return `
    <div class="page-head"><h2>Semua Transaksi</h2><button class="btn primary" onclick="formTransaksi()">+ Transaksi</button></div>
    <div class="card filters" id="fltTrx">
      <label>Proyek<select data-f="proyek"><option value="">Semua</option>${S.proyek.map((p) => `<option value="${p.id}" ${f.proyek === p.id ? 'selected' : ''}>${esc(p.nama)}</option>`).join('')}</select></label>
      <label>Jenis<select data-f="jenis"><option value="">Semua</option><option value="masuk" ${f.jenis === 'masuk' ? 'selected' : ''}>Pemasukan</option><option value="keluar" ${f.jenis === 'keluar' ? 'selected' : ''}>Pengeluaran</option></select></label>
      <label>Dari<input type="date" data-f="dari" value="${f.dari}"></label>
      <label>Sampai<input type="date" data-f="sampai" value="${f.sampai}"></label>
      <label style="flex:1;min-width:160px">Cari<input data-f="q" value="${esc(f.q)}" placeholder="uraian, vendor, no. nota..."></label>
    </div>
    <div class="card">${tabelTransaksi(list)}</div>`;
};
Pages.transaksi.after = () => {
  $$('#fltTrx [data-f]').forEach((el) => {
    el.addEventListener(el.tagName === 'INPUT' && el.type !== 'date' ? 'change' : 'change', () => { Pages.transaksi.filter[el.dataset.f] = el.value; render(); });
  });
};

Pages.nota = () => {
  const f = Pages.nota.proyek || '';
  const list = S.lampiranMeta.filter((l) => !f || l.proyekId === f).sort((a, b) => (b.dibuat || 0) - (a.dibuat || 0));
  return `
    <div class="page-head"><h2>Galeri Nota & Dokumentasi</h2>
      <label class="small muted">Proyek <select id="notaPrj"><option value="">Semua</option>${S.proyek.map((p) => `<option value="${p.id}" ${f === p.id ? 'selected' : ''}>${esc(p.nama)}</option>`).join('')}</select></label>
    </div>
    ${list.length ? `<div class="gallery" id="gal">${list.map((l) => {
      const t = S.transaksi.find((x) => x.id === l.transaksiId) || {};
      return `<div class="item" data-lamp-view="${l.id}"><div class="img" data-img="${l.id}">📄</div>
        <div class="cap"><b>${esc(t.uraian || l.nama)}</b><br><span class="muted">${tgl(t.tanggal)} · <span class="${t.jenis === 'masuk' ? 'in' : 'out'}">${rp(t.jumlah)}</span></span></div></div>`;
    }).join('')}</div>` : '<div class="card empty">Belum ada nota. Tambahkan foto nota saat mencatat transaksi.</div>'}`;
};
Pages.nota.after = async () => {
  const s = $('#notaPrj');
  if (s) s.onchange = () => { Pages.nota.proyek = s.value; render(); };
  for (const el of $$('#gal [data-img]')) {
    const l = await DB.get('lampiran', el.dataset.img);
    if (l && l.tipe.startsWith('image/')) el.innerHTML = `<img src="${l.data}" alt="" loading="lazy">`;
    else if (l) el.innerHTML = `<span style="font-size:40px">📄</span>`;
  }
};

/* ---------- Laporan ---------- */
Pages.laporan = (arg) => {
  const f = Pages.laporan.f || (Pages.laporan.f = { proyek: '', dari: '', sampai: '', nota: true, ttd: true });
  if (arg) f.proyek = arg;
  return `
    <div class="page-head"><h2>Laporan Keuangan</h2>
      <div class="btn-row"><button class="btn primary" onclick="window.print()">🖨️ Cetak / Simpan PDF</button><button class="btn" onclick="eksporCSV()">⬇ Ekspor CSV (Excel)</button></div>
    </div>
    <div class="card filters filters-card no-print" id="fltLap">
      <label>Proyek<select data-f="proyek"><option value="">Semua Proyek</option>${S.proyek.map((p) => `<option value="${p.id}" ${f.proyek === p.id ? 'selected' : ''}>${esc(p.nama)}</option>`).join('')}</select></label>
      <label>Dari<input type="date" data-f="dari" value="${f.dari}"></label>
      <label>Sampai<input type="date" data-f="sampai" value="${f.sampai}"></label>
      <label style="flex-direction:row;align-items:center"><input type="checkbox" data-f="nota" ${f.nota ? 'checked' : ''}> Sertakan foto nota</label>
      <label style="flex-direction:row;align-items:center"><input type="checkbox" data-f="ttd" ${f.ttd ? 'checked' : ''}> Kolom tanda tangan</label>
    </div>
    <div class="card no-print filters-card" id="cardRekap">
      <h3>📊 Kirim Rekap ke Google Sheet</h3>
      ${DB.remote ? `<div class="filters">
        <label style="flex:1;min-width:240px">Link Google Sheet tujuan ${f.proyek ? '(proyek ini)' : '(rekap semua proyek)'}
          <input id="linkRekap" value="${esc(f.proyek ? proyekById(f.proyek)?.sheetLaporan || '' : S.setelan.sheetLaporan || '')}" placeholder="https://docs.google.com/spreadsheets/d/...">
        </label>
        <button class="btn primary" id="btnRekap">📊 Kirim Rekap</button>
      </div>
      <p class="small muted">Rekap ditulis ke tab <b>${esc(namaTabRekap(f))}</b>. Jika tab sudah ada, isinya diperbarui. Link otomatis diingat untuk ${f.proyek ? 'proyek ini' : 'rekap semua proyek'}.</p>
      <p class="small" id="hasilRekap"></p>` : `<p class="small muted">Fitur ini aktif setelah aplikasi terhubung ke Google Sheets (menu Pengaturan → Penyimpanan Database).</p>`}
    </div>
    <div class="report" id="report">${isiLaporan(f)}</div>`;
};
Pages.laporan.after = async () => {
  const btnR = $('#btnRekap');
  if (btnR) btnR.onclick = () => kirimRekap(Pages.laporan.f);
  $$('#fltLap [data-f]').forEach((el) => el.addEventListener('change', () => {
    Pages.laporan.f[el.dataset.f] = el.type === 'checkbox' ? el.checked : el.value;
    if (el.dataset.f === 'proyek') history.replaceState(null, '', el.value ? '#laporan/' + el.value : '#laporan');
    render();
  }));
  for (const el of $$('#report [data-img]')) {
    const l = await DB.get('lampiran', el.dataset.img);
    if (l) el.src = l.data;
  }
};

function dataLaporan(f) {
  const trx = S.transaksi.filter((t) =>
    (!f.proyek || t.proyekId === f.proyek) && (!f.dari || t.tanggal >= f.dari) && (!f.sampai || t.tanggal <= f.sampai)
  ).sort(urutTrx);
  // saldo awal = transaksi sebelum tanggal "dari"
  const sebelum = f.dari ? S.transaksi.filter((t) => (!f.proyek || t.proyekId === f.proyek) && t.tanggal < f.dari) : [];
  return { trx, saldoAwal: hitung(sebelum).saldo };
}

function rekapKategori(trx, jenis) {
  const m = {};
  trx.filter((t) => t.jenis === jenis).forEach((t) => (m[t.kategori] = (m[t.kategori] || 0) + t.jumlah));
  return Object.entries(m).sort((a, b) => b[1] - a[1]);
}

function isiLaporan(f) {
  const { trx, saldoAwal } = dataLaporan(f);
  const p = f.proyek ? proyekById(f.proyek) : null;
  const h = hitung(trx);
  const st = S.setelan;
  const periode = f.dari || f.sampai ? `${f.dari ? tglPanjang(f.dari) : 'Awal'} s/d ${f.sampai ? tglPanjang(f.sampai) : tglPanjang(today())}` : 'Seluruh periode';
  const kMasuk = rekapKategori(trx, 'masuk'), kKeluar = rekapKategori(trx, 'keluar');
  const maxK = Math.max(1, ...kKeluar.map((k) => k[1]), ...kMasuk.map((k) => k[1]));
  const barK = (rows, warna) => rows.map(([k, v]) => `<div class="bar-row"><span>${esc(k)}</span><div class="bar"><div style="width:${(v / maxK) * 100}%;background:${warna}"></div></div><span class="right">${rp(v)}</span></div>`).join('') || '<div class="muted small">-</div>';
  const tabelKat = (rows, total) => `<table><thead><tr><th>Kategori</th><th class="num">Jumlah (Rp)</th><th class="num">%</th></tr></thead><tbody>
    ${rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td class="num">${num(v)}</td><td class="num">${total ? ((v / total) * 100).toFixed(1) : 0}%</td></tr>`).join('') || '<tr><td colspan="3" class="muted">Tidak ada</td></tr>'}
    </tbody><tfoot><tr><td>Total</td><td class="num">${num(total)}</td><td class="num">100%</td></tr></tfoot></table>`;

  // rekap per proyek bila semua proyek
  const perProyek = !p ? S.proyek.map((pr) => ({ pr, ...hitung(trx.filter((t) => t.proyekId === pr.id)) })).filter((r) => r.masuk || r.keluar) : [];

  let saldo = saldoAwal;
  const bukuKas = trx.map((t, i) => {
    saldo += t.jenis === 'masuk' ? t.jumlah : -t.jumlah;
    return `<tr><td>${i + 1}</td><td style="white-space:nowrap">${tgl(t.tanggal)}</td>${!p ? `<td>${esc(proyekById(t.proyekId)?.kode || proyekById(t.proyekId)?.nama || '-')}</td>` : ''}<td>${esc(t.noNota) || '-'}</td><td>${esc(t.uraian)}<div class="small muted">${esc(t.kategori)}${t.pihak ? ' · ' + esc(t.pihak) : ''}</div></td>
      <td class="num">${t.jenis === 'masuk' ? num(t.jumlah) : ''}</td><td class="num">${t.jenis === 'keluar' ? num(t.jumlah) : ''}</td><td class="num">${num(saldo)}</td></tr>`;
  }).join('');

  const notaList = f.nota ? trx.flatMap((t) => lampiranTrx(t.id).filter((l) => l.tipe.startsWith('image/')).map((l) => ({ l, t }))) : [];
  const tanpaNota = trx.filter((t) => t.jenis === 'keluar' && !lampiranTrx(t.id).length);

  return `
    <div class="kop">
      <div><h2>${esc(st.perusahaan)}</h2><div class="small muted">${esc(st.alamat)}</div></div>
      <div class="right"><b>LAPORAN KEUANGAN PROYEK</b><div class="small muted">Dicetak: ${tglPanjang(today())}</div></div>
    </div>
    <table class="info">
      <tr><td>Proyek</td><td>: <b>${p ? esc(p.nama) : 'Semua Proyek'}</b>${p && p.kode ? ` (${esc(p.kode)})` : ''}</td></tr>
      ${p ? `<tr><td>Klien</td><td>: ${esc(p.klien) || '-'}</td></tr><tr><td>Lokasi</td><td>: ${esc(p.lokasi) || '-'}</td></tr>
      <tr><td>Nilai Kontrak</td><td>: ${rp(p.nilaiKontrak)}</td></tr><tr><td>Anggaran (RAB)</td><td>: ${rp(p.anggaran)}</td></tr>` : ''}
      <tr><td>Periode</td><td>: ${periode}</td></tr>
    </table>

    <h4>A. Ringkasan</h4>
    <table>
      ${f.dari ? `<tr><td>Saldo Awal (per ${tglPanjang(f.dari)})</td><td class="num">${rp(saldoAwal)}</td></tr>` : ''}
      <tr><td>Total Pemasukan</td><td class="num in">${rp(h.masuk)}</td></tr>
      <tr><td>Total Pengeluaran</td><td class="num out">(${rp(h.keluar)})</td></tr>
      <tr><td><b>Saldo Akhir</b></td><td class="num"><b>${rp(saldoAwal + h.saldo)}</b></td></tr>
      <tr><td>Jumlah Transaksi</td><td class="num">${trx.length} transaksi</td></tr>
      ${p && p.anggaran ? (() => {
        const totalKeluar = sum(S.transaksi.filter((t) => t.proyekId === p.id && t.jenis === 'keluar'), (t) => t.jumlah);
        const pct = (totalKeluar / p.anggaran) * 100;
        return `<tr><td>Realisasi Anggaran (kumulatif)</td><td class="num ${pct > 100 ? 'out' : ''}">${rp(totalKeluar)} / ${rp(p.anggaran)} (${pct.toFixed(1)}%)</td></tr>
        <tr><td>Sisa Anggaran</td><td class="num">${rp(p.anggaran - totalKeluar)}</td></tr>
        ${p.nilaiKontrak ? `<tr><td>Estimasi Laba Kotor (Kontrak − Pengeluaran)</td><td class="num">${rp(p.nilaiKontrak - totalKeluar)}</td></tr>` : ''}`;
      })() : ''}
    </table>

    ${perProyek.length ? `<h4>B. Rekap per Proyek</h4><table><thead><tr><th>Proyek</th><th class="num">Masuk</th><th class="num">Keluar</th><th class="num">Saldo</th><th class="num">Serapan Anggaran</th></tr></thead><tbody>
      ${perProyek.map((r) => `<tr><td>${esc(r.pr.nama)}</td><td class="num">${num(r.masuk)}</td><td class="num">${num(r.keluar)}</td><td class="num">${num(r.saldo)}</td><td class="num">${r.pr.anggaran ? ((r.keluar / r.pr.anggaran) * 100).toFixed(1) + '%' : '-'}</td></tr>`).join('')}
      </tbody><tfoot><tr><td>Total</td><td class="num">${num(h.masuk)}</td><td class="num">${num(h.keluar)}</td><td class="num">${num(h.saldo)}</td><td></td></tr></tfoot></table>` : ''}

    <h4>${perProyek.length ? 'C' : 'B'}. Rekap per Kategori</h4>
    <div class="grid" style="grid-template-columns:1fr 1fr">
      <div><b class="small in">PEMASUKAN</b>${tabelKat(kMasuk, h.masuk)}</div>
      <div><b class="small out">PENGELUARAN</b>${tabelKat(kKeluar, h.keluar)}</div>
    </div>
    <div style="margin-top:12px">${barK(kKeluar, 'var(--out)')}</div>

    <h4>${perProyek.length ? 'D' : 'C'}. Buku Kas / Rincian Transaksi</h4>
    ${trx.length ? `<table><thead><tr><th>No</th><th>Tanggal</th>${!p ? '<th>Proyek</th>' : ''}<th>No. Nota</th><th>Uraian</th><th class="num">Masuk</th><th class="num">Keluar</th><th class="num">Saldo</th></tr></thead><tbody>
      ${f.dari ? `<tr><td></td><td colspan="${p ? 3 : 4}"><i>Saldo awal</i></td><td></td><td></td><td class="num">${num(saldoAwal)}</td></tr>` : ''}
      ${bukuKas}</tbody>
      <tfoot><tr><td colspan="${p ? 4 : 5}">Total</td><td class="num">${num(h.masuk)}</td><td class="num">${num(h.keluar)}</td><td class="num">${num(saldoAwal + h.saldo)}</td></tr></tfoot></table>` : '<div class="muted">Tidak ada transaksi pada periode ini.</div>'}
    ${tanpaNota.length ? `<p class="small out">⚠ ${tanpaNota.length} pengeluaran belum dilengkapi bukti nota (total ${rp(sum(tanpaNota, (t) => t.jumlah))}).</p>` : ''}

    ${notaList.length ? `<h4>${perProyek.length ? 'E' : 'D'}. Lampiran Bukti Nota</h4><div class="nota-grid">
      ${notaList.map(({ l, t }) => `<figure><img data-img="${l.id}" alt=""><figcaption><b>${tgl(t.tanggal)}</b> · ${esc(t.uraian)}<br>${t.noNota ? 'No. ' + esc(t.noNota) + ' · ' : ''}${rp(t.jumlah)}</figcaption></figure>`).join('')}
    </div>` : ''}

    ${f.ttd ? `<div class="ttd">
      <div><span>Dibuat oleh,</span><span><b><u>${esc(st.pembuat)}</u></b></span></div>
      <div><span>Mengetahui,</span><span><b><u>${esc(st.penandatangan)}</u></b></span></div>
    </div>` : ''}`;
}

function namaTabRekap(f) {
  const p = f.proyek ? proyekById(f.proyek) : null;
  const per = f.dari || f.sampai ? ` ${f.dari || 'awal'} sd ${f.sampai || today()}` : '';
  return `Rekap ${p ? p.kode || p.nama : 'Semua Proyek'}${per}`.slice(0, 90);
}

/* susun data rekap (dipakai untuk ditulis ke Google Sheet) */
function modelRekap(f) {
  const { trx, saldoAwal } = dataLaporan(f);
  const p = f.proyek ? proyekById(f.proyek) : null;
  const h = hitung(trx);
  const st = S.setelan;
  const periode = f.dari || f.sampai ? `${f.dari ? tglPanjang(f.dari) : 'Awal'} s/d ${f.sampai ? tglPanjang(f.sampai) : tglPanjang(today())}` : 'Seluruh periode';
  const info = [['Proyek', p ? `${p.nama}${p.kode ? ' (' + p.kode + ')' : ''}` : 'Semua Proyek']];
  if (p) info.push(['Klien', p.klien || '-'], ['Lokasi', p.lokasi || '-'], ['Nilai Kontrak', p.nilaiKontrak || 0], ['Anggaran (RAB)', p.anggaran || 0]);
  info.push(['Periode', periode], ['Tanggal Laporan', tglPanjang(today())]);
  const ringkasan = [];
  if (f.dari) ringkasan.push([`Saldo Awal (per ${tglPanjang(f.dari)})`, saldoAwal]);
  ringkasan.push(['Total Pemasukan', h.masuk], ['Total Pengeluaran', h.keluar], ['Saldo Akhir', saldoAwal + h.saldo], ['Jumlah Transaksi', `${trx.length} transaksi`]);
  if (p && p.anggaran) {
    const kel = sum(S.transaksi.filter((t) => t.proyekId === p.id && t.jenis === 'keluar'), (t) => t.jumlah);
    ringkasan.push(['Realisasi Anggaran (kumulatif)', kel], ['Persentase Serapan', `${((kel / p.anggaran) * 100).toFixed(1)}%`], ['Sisa Anggaran', p.anggaran - kel]);
    if (p.nilaiKontrak) ringkasan.push(['Estimasi Laba Kotor (Kontrak - Pengeluaran)', p.nilaiKontrak - kel]);
  }
  const perProyek = p ? null : (() => {
    const rows = S.proyek.map((pr) => ({ pr, ...hitung(trx.filter((t) => t.proyekId === pr.id)) })).filter((r) => r.masuk || r.keluar)
      .map((r) => [r.pr.nama, r.masuk, r.keluar, r.saldo, r.pr.anggaran ? `${((r.keluar / r.pr.anggaran) * 100).toFixed(1)}%` : '-']);
    return { header: ['Proyek', 'Masuk', 'Keluar', 'Saldo', 'Serapan Anggaran'], rows, total: ['Total', h.masuk, h.keluar, h.saldo, ''] };
  })();
  let saldo = saldoAwal;
  const header = ['No', 'Tanggal', ...(p ? [] : ['Proyek']), 'No. Nota', 'Kategori', 'Uraian', 'Pihak', 'Masuk', 'Keluar', 'Saldo', 'Bukti Nota'];
  const iMasuk = header.indexOf('Masuk');
  const rows = trx.map((t, i) => {
    saldo += t.jenis === 'masuk' ? t.jumlah : -t.jumlah;
    const pr = proyekById(t.proyekId);
    return [i + 1, t.tanggal, ...(p ? [] : [pr ? pr.kode || pr.nama : '-']), t.noNota || '-', t.kategori, t.uraian, t.pihak || '',
      t.jenis === 'masuk' ? t.jumlah : '', t.jenis === 'keluar' ? t.jumlah : '', saldo, lampiranTrx(t.id).map((l) => l.url).filter(Boolean)];
  });
  if (f.dari) rows.unshift(['', f.dari, ...(p ? [] : ['']), '', '', 'Saldo awal', '', '', '', saldoAwal, []]);
  const total = Array(header.length - 1).fill('');
  total[0] = 'Total'; total[iMasuk] = h.masuk; total[iMasuk + 1] = h.keluar; total[iMasuk + 2] = saldoAwal + h.saldo;
  const tanpaNota = trx.filter((t) => t.jenis === 'keluar' && !lampiranTrx(t.id).length);
  return {
    tab: namaTabRekap(f), perusahaan: st.perusahaan, alamat: st.alamat, judul: 'LAPORAN KEUANGAN PROYEK',
    info, ringkasan, perProyek,
    katMasuk: rekapKategori(trx, 'masuk'), katKeluar: rekapKategori(trx, 'keluar'),
    bukuKas: { header, rows, total, kolomUang: [iMasuk, iMasuk + 1, iMasuk + 2] },
    catatan: tanpaNota.length ? [`Perhatian: ${tanpaNota.length} pengeluaran belum dilengkapi bukti nota (total ${rp(sum(tanpaNota, (t) => t.jumlah))}).`] : [],
    ttd: f.ttd ? { pembuat: st.pembuat, penandatangan: st.penandatangan } : null,
  };
}

async function kirimRekap(f) {
  const link = $('#linkRekap').value.trim();
  const out = $('#hasilRekap');
  if (!link) { out.innerHTML = '<span class="out">Isi link Google Sheet tujuan terlebih dahulu</span>'; return; }
  const btn = $('#btnRekap');
  btn.disabled = true; out.textContent = '⏳ Menulis rekap ke Google Sheet...';
  try {
    const hasil = await DB.rekapSheet(link, modelRekap(f));
    // ingat link untuk proyek ini / rekap semua proyek
    if (f.proyek) {
      const p = proyekById(f.proyek);
      if (p && p.sheetLaporan !== link) { await DB.put('proyek', { ...p, sheetLaporan: link, diubah: Date.now() }); await muat(); }
    } else if (S.setelan.sheetLaporan !== link) {
      S.setelan = { ...S.setelan, sheetLaporan: link };
      await DB.put('setelan', S.setelan);
    }
    out.innerHTML = `<span class="in">✔ Rekap berhasil ditulis ke <b>${esc(hasil.nama)}</b>, tab <b>${esc(hasil.tab)}</b></span> · <a href="${esc(hasil.url)}" target="_blank">Buka Google Sheet</a>`;
    toast('Rekap terkirim ke Google Sheet');
  } catch (e) {
    out.innerHTML = `<span class="out">✖ ${esc(e.message)}</span>`;
  } finally { btn.disabled = false; }
}

function unduh(nama, isi, tipe) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([isi], { type: tipe }));
  a.download = nama;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function eksporCSV() {
  const f = Pages.laporan.f;
  const { trx, saldoAwal } = dataLaporan(f);
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  let saldo = saldoAwal;
  const rows = [['No', 'Tanggal', 'Kode Proyek', 'Proyek', 'Jenis', 'Kategori', 'Uraian', 'No Nota', 'Pihak', 'Metode', 'Masuk', 'Keluar', 'Saldo', 'Jumlah Lampiran']];
  trx.forEach((t, i) => {
    saldo += t.jenis === 'masuk' ? t.jumlah : -t.jumlah;
    const p = proyekById(t.proyekId) || {};
    rows.push([i + 1, t.tanggal, p.kode, p.nama, t.jenis === 'masuk' ? 'Pemasukan' : 'Pengeluaran', t.kategori, t.uraian, t.noNota, t.pihak, t.metode,
      t.jenis === 'masuk' ? t.jumlah : 0, t.jenis === 'keluar' ? t.jumlah : 0, saldo, lampiranTrx(t.id).length]);
  });
  const h = hitung(trx);
  rows.push([], ['', '', '', '', '', '', 'TOTAL', '', '', '', h.masuk, h.keluar, saldoAwal + h.saldo]);
  const csv = '\ufeff' + rows.map((r) => r.map(q).join(';')).join('\n');
  const p = f.proyek ? proyekById(f.proyek) : null;
  unduh(`laporan_${(p ? p.kode || p.nama : 'semua').replace(/\W+/g, '_')}_${today()}.csv`, csv, 'text/csv;charset=utf-8');
}

/* ---------- Pengaturan ---------- */
Pages.pengaturan = () => {
  const st = S.setelan;
  return `
    <div class="page-head"><h2>Pengaturan</h2></div>
    <div class="card"><h3>Kop & Tanda Tangan Laporan</h3>
      <form id="fSet">
        <label>Nama Perusahaan / Instansi<input name="perusahaan" value="${esc(st.perusahaan)}"></label>
        <label>Alamat / Kontak<input name="alamat" value="${esc(st.alamat)}"></label>
        <div class="row">
          <label>Nama Pembuat Laporan<input name="pembuat" value="${esc(st.pembuat)}"></label>
          <label>Nama Penanggung Jawab (Mengetahui)<input name="penandatangan" value="${esc(st.penandatangan)}"></label>
        </div>
        <div class="row">
          <label>Kategori Pemasukan (satu per baris)<textarea name="kategoriMasuk" rows="7">${esc(st.kategoriMasuk.join('\n'))}</textarea></label>
          <label>Kategori Pengeluaran (satu per baris)<textarea name="kategoriKeluar" rows="7">${esc(st.kategoriKeluar.join('\n'))}</textarea></label>
        </div>
        <button class="btn primary">Simpan Pengaturan</button>
      </form>
    </div>
    <div class="card" id="cardKoneksi"><h3>Penyimpanan Database</h3>
      ${(() => {
        const c = Koneksi.get();
        return `
        <p>Mode saat ini: <b>${c.mode === 'gsheet' ? '☁️ Google Sheets + Google Drive' : '💾 Lokal (hanya di browser perangkat ini)'}</b></p>
        <p class="small muted">Dengan Google Sheets, data transaksi tersimpan di spreadsheet milik Anda dan foto nota di Google Drive. Data bisa dibuka dari HP/laptop mana pun dan oleh beberapa orang. Cara memasang: lihat <a href="docs/PANDUAN_GOOGLE_SHEETS.md" target="_blank">Panduan Google Sheets</a>.</p>
        <details class="panduan"><summary><b>📘 Langkah memasang Google Sheets (±10 menit, sekali saja)</b></summary>
          <ol>
            <li>Buka <a href="https://sheets.new" target="_blank">sheets.new</a> untuk membuat Google Spreadsheet baru, beri nama misalnya <i>Keuangan Proyek</i>.</li>
            <li>Di spreadsheet, klik menu <b>Extensions → Apps Script</b>.</li>
            <li>Hapus semua isi <code>Code.gs</code>, lalu tempel kode dari tombol ini: <button type="button" class="btn sm" id="btnSalinKode">📋 Salin Kode Apps Script</button></li>
            <li>Di baris <code>const TOKEN = '...'</code>, ganti dengan kode rahasia buatan Anda sendiri (contoh: <code>proyek-Bdg-2026-x7Qk</code>). Klik 💾 Simpan.</li>
            <li>Pilih fungsi <b>setup</b> di toolbar, klik <b>Run</b>, lalu izinkan akses (Review permissions → pilih akun → Advanced → Go to project → Allow).</li>
            <li>Klik <b>Deploy → New deployment</b>, pilih ⚙ <b>Web app</b>. Isi <i>Execute as: Me</i> dan <i>Who has access: Anyone</i>, lalu klik Deploy.</li>
            <li>Salin <b>Web app URL</b> (berakhiran <code>/exec</code>) dan TOKEN ke kolom di bawah ini, klik <b>Tes Koneksi</b>, lalu <b>Simpan & Gunakan</b>.</li>
            <li>Di HP/laptop lain cukup buka aplikasi ini lalu isi URL dan TOKEN yang sama.</li>
          </ol>
        </details>
        <form id="fKoneksi">
          <label>URL Web App Google Apps Script<input name="url" value="${esc(c.url)}" placeholder="https://script.google.com/macros/s/..../exec"></label>
          <label>Kode Rahasia (TOKEN)<input name="token" type="password" value="${esc(c.token)}" autocomplete="off"></label>
          <div class="btn-row">
            <button type="button" class="btn" id="btnTes">🔌 Tes Koneksi</button>
            <button class="btn primary">☁️ Simpan & Gunakan Google Sheets</button>
            ${c.mode === 'gsheet' ? `<button type="button" class="btn" onclick="gantiMode('lokal')">💾 Kembali ke Mode Lokal</button>` : ''}
          </div>
        </form>
        <p class="small" id="hasilTes"></p>
        ${c.mode === 'gsheet' ? `<hr style="border:0;border-top:1px solid var(--line);margin:14px 0">
          <p class="small muted">Punya data lama di mode lokal perangkat ini? Salin ke Google Sheets (data yang sudah ada di Sheets tidak dihapus).</p>
          <button class="btn" onclick="migrasiKeSheets()">⬆ Salin Data Lokal ke Google Sheets</button>` : ''}`;
      })()}
    </div>
    <div class="card"><h3>Backup & Restore Data</h3>
      <p class="muted small">${DB.remote ? 'Data tersimpan di Google Sheets & Drive. Backup tetap disarankan sebagai cadangan offline (berisi semua data + foto nota).' : 'Data tersimpan di browser perangkat ini. Lakukan backup rutin (termasuk foto nota) dan simpan file-nya di Google Drive / flashdisk. File backup juga dipakai untuk memindahkan data ke perangkat lain.'}</p>
      <div class="btn-row">
        <button class="btn primary" onclick="backup()">⬇ Download Backup (.json)</button>
        <label class="btn" style="margin:0">⬆ Restore dari Backup<input type="file" accept=".json,application/json" id="fRestore" hidden></label>
        <button class="btn danger" onclick="hapusSemua()">Hapus Semua Data${DB.remote ? ' di Sheets' : ''}</button>
      </div>
      <p class="small muted" id="infoData"></p>
    </div>`;
};
Pages.pengaturan.after = async () => {
  $('#fSet').onsubmit = async (e) => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.target));
    const list = (s) => s.split('\n').map((x) => x.trim()).filter(Boolean);
    S.setelan = { ...S.setelan, ...d, kategoriMasuk: list(d.kategoriMasuk), kategoriKeluar: list(d.kategoriKeluar) };
    await DB.put('setelan', S.setelan);
    toast('Pengaturan disimpan');
  };
  $('#fRestore').onchange = (e) => e.target.files[0] && restore(e.target.files[0]);
  const fk = $('#fKoneksi');
  const bacaForm = () => ({ url: fk.url.value.trim(), token: fk.token.value.trim() });
  const tes = async () => {
    const { url, token } = bacaForm();
    if (!/^https:\/\/script\.google(usercontent)?\.com\/.+/.test(url) && !/^https?:\/\/(localhost|127\.0\.0\.1)/.test(url)) throw new Error('URL harus berupa URL Web App Google Apps Script (https://script.google.com/macros/s/.../exec)');
    if (!token) throw new Error('Kode rahasia (TOKEN) wajib diisi');
    $('#hasilTes').innerHTML = '⏳ Menghubungi Google...';
    const info = await buatRemote({ url, token }).ping();
    $('#hasilTes').innerHTML = `<span class="in">✔ Terhubung ke spreadsheet <b>${esc(info.nama)}</b></span> · <a href="${esc(info.url)}" target="_blank">Buka Spreadsheet</a> · <a href="${esc(info.folderUrl)}" target="_blank">Buka Folder Nota</a>`;
    return info;
  };
  const gagal = (e) => { $('#hasilTes').innerHTML = `<span class="out">✖ ${esc(e.message)}</span>`; };
  $('#btnTes').onclick = () => tes().catch(gagal);
  $('#btnSalinKode').onclick = async () => {
    try {
      const kode = await (await fetch('apps-script/Code.gs')).text();
      await navigator.clipboard.writeText(kode);
      toast('Kode Apps Script disalin, tempel di Code.gs');
    } catch { window.open('apps-script/Code.gs', '_blank'); }
  };
  fk.onsubmit = async (e) => {
    e.preventDefault();
    try {
      await tes();
      Koneksi.set({ mode: 'gsheet', ...bacaForm() });
      toast('Terhubung ke Google Sheets');
      await mulai();
    } catch (err) { gagal(err); }
  };
  if (DB.remote) DB.ping().then((info) => {
    if ($('#hasilTes')) $('#hasilTes').innerHTML = `<span class="in">✔ Terhubung ke <b>${esc(info.nama)}</b></span> · <a href="${esc(info.url)}" target="_blank">Buka Spreadsheet</a> · <a href="${esc(info.folderUrl)}" target="_blank">Buka Folder Nota</a>`;
  }).catch(gagal);
  if (navigator.storage && navigator.storage.estimate) {
    const est = await navigator.storage.estimate();
    $('#infoData').textContent = `${S.proyek.length} proyek · ${S.transaksi.length} transaksi · ${S.lampiranMeta.length} nota · ruang terpakai ±${(est.usage / 1048576).toFixed(1)} MB`;
  }
};

async function backup() {
  const isi = { aplikasi: 'keuangan_proyek', versi: 1, dibuat: new Date().toISOString() };
  toast('Menyiapkan backup...');
  for (const s of DB.STORES) isi[s] = await DB.all(s);
  // sertakan isi foto nota (pada mode Google Sheets diambil dari Drive)
  isi.lampiran = await Promise.all(isi.lampiran.map((m) => DB.get('lampiran', m.id)));
  unduh(`backup_keuangan_proyek_${today()}.json`, JSON.stringify(isi), 'application/json');
  toast('Backup diunduh');
}

async function restore(file) {
  try {
    const isi = JSON.parse(await file.text());
    if (isi.aplikasi !== 'keuangan_proyek') throw new Error('Bukan file backup aplikasi ini');
    if (!confirm(`Restore akan MENGGANTI semua data saat ini dengan backup tanggal ${isi.dibuat?.slice(0, 10)} (${isi.proyek.length} proyek, ${isi.transaksi.length} transaksi). Lanjutkan?`)) return;
    toast('Memulihkan data...');
    for (const s of DB.STORES) { await DB.clear(s); await DB.putMany(s, (isi[s] || []).map(({ fileId, url, ...o }) => o)); }
    await muat();
    toast('Data berhasil dipulihkan');
    render();
  } catch (err) { alert('Gagal restore: ' + err.message); }
}

async function gantiMode(mode) {
  const c = Koneksi.get();
  if (mode === 'lokal' && !confirm('Kembali ke mode lokal? Data di Google Sheets tetap aman, tetapi aplikasi akan memakai data di browser ini.')) return;
  Koneksi.set({ ...c, mode });
  await mulai();
}

async function migrasiKeSheets() {
  const L = DB.lokal;
  const isi = {};
  for (const s of L.STORES) isi[s] = await L.all(s);
  if (!isi.proyek.length && !isi.transaksi.length) { toast('Tidak ada data lokal di perangkat ini'); return; }
  if (!confirm(`Salin ${isi.proyek.length} proyek, ${isi.transaksi.length} transaksi dan ${isi.lampiran.length} nota dari perangkat ini ke Google Sheets?`)) return;
  toast('Menyalin data, mohon tunggu...');
  for (const s of ['setelan', 'proyek', 'transaksi', 'lampiran']) await DB.putMany(s, isi[s]);
  await muat();
  toast('Data lokal berhasil disalin ke Google Sheets');
  render();
}

async function hapusSemua() {
  if (!confirm('Yakin hapus SEMUA data? Sebaiknya download backup dulu.')) return;
  if (prompt('Ketik HAPUS untuk konfirmasi') !== 'HAPUS') return;
  for (const s of DB.STORES) await DB.clear(s);
  await muat();
  toast('Semua data dihapus');
  location.hash = '#dashboard';
}

/* Data contoh untuk mencoba aplikasi */
async function isiContoh() {
  const p1 = { id: uid(), kode: 'PRJ-001', nama: 'Renovasi Ruko 2 Lantai', klien: 'Bpk. Hendra', lokasi: 'Bandung', nilaiKontrak: 350000000, anggaran: 280000000, tglMulai: '2026-09-01', tglSelesai: '2026-12-31', status: 'berjalan', catatan: 'Termin 3x: 30% - 40% - 30%', dibuat: Date.now() };
  const p2 = { id: uid(), kode: 'PRJ-002', nama: 'Pembangunan Pagar & Carport', klien: 'Ibu Ratna', lokasi: 'Cimahi', nilaiKontrak: 85000000, anggaran: 68000000, tglMulai: '2026-10-15', tglSelesai: '2026-11-30', status: 'selesai', catatan: '', dibuat: Date.now() };
  const data = [
    [p1, 'masuk', '2026-09-01', 'Uang Muka (DP)', 'DP 30% sesuai kontrak', 105000000, 'Transfer', 'KW-001', 'Bpk. Hendra'],
    [p1, 'keluar', '2026-09-03', 'Material', 'Semen 100 sak @ Rp 65.000', 6500000, 'Tunai', 'TB-1203', 'TB Sinar Jaya'],
    [p1, 'keluar', '2026-09-05', 'Material', 'Besi beton 10mm 120 batang', 10800000, 'Transfer', 'TB-1219', 'TB Sinar Jaya'],
    [p1, 'keluar', '2026-09-07', 'Upah Tenaga Kerja', 'Upah tukang minggu 1 (6 orang)', 7200000, 'Tunai', '', 'Mandor Asep'],
    [p1, 'keluar', '2026-09-10', 'Sewa Alat', 'Sewa scaffolding 1 bulan', 3500000, 'Transfer', 'SA-088', 'CV Alat Prima'],
    [p1, 'keluar', '2026-09-14', 'Upah Tenaga Kerja', 'Upah tukang minggu 2 (6 orang)', 7200000, 'Tunai', '', 'Mandor Asep'],
    [p1, 'keluar', '2026-09-20', 'Transportasi', 'Angkut material & buang puing', 1750000, 'Tunai', '', 'Pak Ujang'],
    [p1, 'masuk', '2026-10-15', 'Termin', 'Termin II 40%', 140000000, 'Transfer', 'KW-002', 'Bpk. Hendra'],
    [p1, 'keluar', '2026-10-18', 'Material', 'Keramik 60x60 150 m²', 22500000, 'Transfer', 'MK-551', 'Toko Keramik Mulia'],
    [p1, 'keluar', '2026-10-25', 'Subkontraktor', 'Instalasi listrik', 18000000, 'Transfer', 'INV-77', 'CV Elektrindo'],
    [p1, 'keluar', '2026-11-02', 'Konsumsi', 'Konsumsi pekerja Oktober', 2400000, 'Tunai', '', 'Warung Bu Imas'],
    [p2, 'masuk', '2026-10-15', 'Uang Muka (DP)', 'DP 50%', 42500000, 'Transfer', 'KW-010', 'Ibu Ratna'],
    [p2, 'keluar', '2026-10-17', 'Material', 'Besi hollow & plat', 14300000, 'Tunai', 'BJ-221', 'Toko Besi Jaya'],
    [p2, 'keluar', '2026-10-24', 'Upah Tenaga Kerja', 'Upah las & tukang', 12000000, 'Tunai', '', 'Mandor Dedi'],
    [p2, 'keluar', '2026-11-05', 'Material', 'Atap polycarbonate carport', 9800000, 'Transfer', 'PC-019', 'Toko Atap Sentosa'],
    [p2, 'masuk', '2026-11-30', 'Pelunasan', 'Pelunasan 50%', 42500000, 'Transfer', 'KW-011', 'Ibu Ratna'],
  ];
  toast('Menambahkan data contoh...');
  await DB.putMany('proyek', [p1, p2]);
  let i = 0;
  const trx = [], lamp = [];
  for (const [p, jenis, tanggal, kategori, uraian, jumlah, metode, noNota, pihak] of data) {
    const t = { id: uid(), proyekId: p.id, jenis, tanggal, kategori, uraian, jumlah, metode, noNota, pihak, dibuat: Date.now() + i++ };
    trx.push(t);
    if (noNota && jenis === 'keluar') lamp.push({ id: uid(), transaksiId: t.id, proyekId: p.id, nama: `${tanggal} ${noNota}.jpg`, tipe: 'image/jpeg', data: notaContoh(noNota, pihak, uraian, jumlah, tanggal), dibuat: Date.now() + i });
  }
  await DB.putMany('transaksi', trx);
  await DB.putMany('lampiran', lamp);
  await muat();
  toast('Data contoh ditambahkan');
  render();
}

function notaContoh(no, toko, uraian, jumlah, tanggal) {
  const c = document.createElement('canvas');
  c.width = 480; c.height = 640;
  const x = c.getContext('2d');
  x.fillStyle = '#fffdf3'; x.fillRect(0, 0, 480, 640);
  x.fillStyle = '#222'; x.textAlign = 'center';
  x.font = 'bold 28px monospace'; x.fillText(toko, 240, 70);
  x.font = '16px monospace'; x.fillText('NOTA No. ' + no, 240, 105); x.fillText(tanggal, 240, 130);
  x.fillText('-'.repeat(40), 240, 160);
  x.textAlign = 'left'; x.font = '18px monospace';
  const kata = uraian.split(' '); let baris = '', y = 210;
  for (const k of kata) { if ((baris + k).length > 30) { x.fillText(baris, 40, y); y += 28; baris = ''; } baris += k + ' '; }
  x.fillText(baris, 40, y);
  x.textAlign = 'center'; x.fillText('-'.repeat(40), 240, 470);
  x.font = 'bold 24px monospace'; x.fillText('TOTAL ' + rp(jumlah), 240, 510);
  x.font = 'italic 16px monospace'; x.fillText('Terima kasih', 240, 590);
  return c.toDataURL('image/jpeg', 0.7);
}

/* ---------- Router ---------- */
async function render() {
  const [page, arg] = (location.hash.slice(1) || 'dashboard').split('/');
  const fn = Pages[page] || Pages.dashboard;
  $('#app').innerHTML = fn(arg);
  $$('.sidebar a').forEach((a) => a.classList.toggle('active', a.dataset.page === (Pages[page] ? page : 'dashboard')));
  if (fn.after) await fn.after(arg);
}

window.addEventListener('hashchange', () => { $('#sidebar').classList.remove('open'); render(); });
$('#menuBtn').onclick = () => $('#sidebar').classList.toggle('open');
$('#quickAdd').onclick = () => formTransaksi({}, location.hash.startsWith('#proyek/') ? location.hash.split('/')[1] : undefined);

$('#syncBtn').onclick = () => sinkron(true);

/* pesan error yang tidak tertangani ditampilkan ke pengguna */
window.addEventListener('unhandledrejection', (e) => { console.error(e.reason); toast('⚠ ' + ((e.reason && e.reason.message) || e.reason)); });

let terakhirSinkron = 0;
async function sinkron(manual) {
  if (!DB.remote) { if (manual) toast('Mode lokal: data tersimpan di perangkat ini'); return; }
  await DB.refresh();
  terakhirSinkron = Date.now();
  await muat();
  if ($('#modal').hidden) render();
  if (manual) toast('Data terbaru dari Google Sheets dimuat');
}
// ambil data terbaru saat aplikasi dibuka kembali (berguna bila dipakai beberapa orang)
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && DB.remote && Date.now() - terakhirSinkron > 60000) sinkron(false);
});

function tampilModeKoneksi() {
  const c = Koneksi.get();
  $('#modeInfo').textContent = c.mode === 'gsheet' ? '☁️ Google Sheets' : '💾 Lokal';
  $('#syncBtn').hidden = c.mode !== 'gsheet';
}

async function mulai() {
  const c = Koneksi.get();
  DB.pakai(c);
  tampilModeKoneksi();
  $('#app').innerHTML = `<div class="empty">${c.mode === 'gsheet' ? '☁️ Mengambil data dari Google Sheets...' : 'Memuat...'}</div>`;
  try {
    await DB.init();
    terakhirSinkron = Date.now();
    await muat();
    render();
  } catch (e) {
    $('#app').innerHTML = `<div class="card"><h3 class="out">Gagal memuat data</h3><p>${esc(e.message)}</p>
      <div class="btn-row"><button class="btn primary" onclick="mulai()">Coba Lagi</button>
      ${c.mode === 'gsheet' ? `<button class="btn" onclick="gantiMode('lokal')">Pakai Mode Lokal</button>` : ''}</div></div>`;
  }
}
mulai();
