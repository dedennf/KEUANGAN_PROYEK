/* ===================================================================
   Lapisan penyimpanan. Dua mode dengan API yang sama:
   - 'lokal'  : IndexedDB di browser
   - 'gsheet' : Google Sheets (data) + Google Drive (foto nota)
                melalui Google Apps Script Web App (lihat apps-script/Code.gs)
   =================================================================== */

/* ---------- IndexedDB generik ---------- */
function bukaIDB(NAME) {
  const STORES = ['proyek', 'transaksi', 'lampiran', 'setelan'];
  let dbPromise;
  function open() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('proyek')) db.createObjectStore('proyek', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('transaksi')) db.createObjectStore('transaksi', { keyPath: 'id' }).createIndex('proyekId', 'proyekId');
        if (!db.objectStoreNames.contains('lampiran')) db.createObjectStore('lampiran', { keyPath: 'id' }).createIndex('transaksiId', 'transaksiId');
        if (!db.objectStoreNames.contains('setelan')) db.createObjectStore('setelan', { keyPath: 'key' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbPromise;
  }
  async function tx(store, mode, fn) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const t = db.transaction(store, mode);
      const s = t.objectStore(store);
      let result;
      const r = fn(s);
      if (r && 'onsuccess' in r) r.onsuccess = () => { result = r.result; };
      t.oncomplete = () => resolve(result);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  }
  const api = {
    STORES,
    all: (store) => tx(store, 'readonly', (s) => s.getAll()),
    get: (store, id) => tx(store, 'readonly', (s) => s.get(id)),
    put: (store, obj) => tx(store, 'readwrite', (s) => s.put(obj)),
    del: (store, id) => tx(store, 'readwrite', (s) => s.delete(id)),
    clear: (store) => tx(store, 'readwrite', (s) => s.clear()),
    putMany: (store, objs) => tx(store, 'readwrite', (s) => { objs.forEach((o) => s.put(o)); }),
    delMany: (store, ids) => tx(store, 'readwrite', (s) => { ids.forEach((id) => s.delete(id)); }),
  };
  return api;
}

const LocalDB = bukaIDB('keuangan_proyek');
const CacheDB = bukaIDB('keuangan_proyek_cache'); // cache foto nota saat mode Google Sheets

/* ---------- Konfigurasi koneksi (disimpan di localStorage perangkat) ---------- */
const Koneksi = {
  get() {
    try { return { mode: 'lokal', url: '', token: '', ...JSON.parse(localStorage.getItem('kp_koneksi') || '{}') }; }
    catch { return { mode: 'lokal', url: '', token: '' }; }
  },
  set(c) { localStorage.setItem('kp_koneksi', JSON.stringify(c)); },
};

/* ---------- Klien Google Apps Script ---------- */
function buatRemote(cfg) {
  const mem = { proyek: [], transaksi: [], lampiran: [], setelan: [] };
  const keyOf = (store) => (store === 'setelan' ? 'key' : 'id');
  let sibuk = 0;
  const tandaiSibuk = (d) => { sibuk += d; document.body.classList.toggle('sibuk', sibuk > 0); };

  async function call(action, payload = {}) {
    tandaiSibuk(1);
    try {
      // body string => Content-Type text/plain => tanpa preflight CORS (cocok untuk Apps Script)
      const res = await fetch(cfg.url, { method: 'POST', body: JSON.stringify({ token: cfg.token, action, ...payload }) });
      if (!res.ok) throw new Error('Server Google merespons HTTP ' + res.status);
      let j;
      try { j = await res.json(); } catch { throw new Error('Respons bukan JSON. Pastikan URL Web App benar dan akses "Anyone".'); }
      if (!j.ok) throw new Error(j.error || 'Gagal');
      return j.result;
    } catch (e) {
      if (e instanceof TypeError) throw new Error('Tidak bisa terhubung ke Google Sheets. Periksa internet dan URL Web App.');
      throw e;
    } finally { tandaiSibuk(-1); }
  }

  // batasi unduhan foto paralel agar tidak kena limit Apps Script
  let aktif = 0; const antre = [];
  const pool = (fn) => new Promise((res, rej) => {
    const jalan = async () => { aktif++; try { res(await fn()); } catch (e) { rej(e); } finally { aktif--; antre.length && antre.shift()(); } };
    aktif < 4 ? jalan() : antre.push(jalan);
  });
  const sedangDiambil = {};

  const upsertMem = (store, o) => {
    const k = keyOf(store);
    const i = mem[store].findIndex((x) => x[k] === o[k]);
    if (i >= 0) mem[store][i] = o; else mem[store].push(o);
  };
  const tanpaData = ({ data, ...m }) => m;

  // kirim lampiran per kelompok (maks ±8 MB per request)
  function kelompokkan(objs) {
    const grup = []; let g = [], size = 0;
    for (const o of objs) {
      const s = (o.data || '').length;
      if (g.length && size + s > 8e6) { grup.push(g); g = []; size = 0; }
      g.push(o); size += s;
    }
    if (g.length) grup.push(g);
    return grup;
  }

  return {
    STORES: LocalDB.STORES,
    remote: true,
    async init() { Object.assign(mem, await call('all')); },
    refresh() { return this.init(); },
    ping: () => call('ping'),
    cekLink: (jenis, link) => call('cekLink', { jenis, link }),
    rekapSheet: (link, laporan) => call('rekapSheet', { link, laporan }),
    async all(store) { return mem[store].map((o) => ({ ...o })); },
    async get(store, id) {
      const o = mem[store].find((x) => x[keyOf(store)] === id);
      if (!o) return undefined;
      if (store !== 'lampiran') return { ...o };
      const c = await CacheDB.get('lampiran', id);
      if (c) return { ...o, data: c.data };
      if (!o.fileId) return { ...o, data: '' };
      if (!sedangDiambil[id]) {
        sedangDiambil[id] = pool(() => call('file', { fileId: o.fileId }))
          .then(async (data) => { await CacheDB.put('lampiran', { id, data }); return data; })
          .finally(() => delete sedangDiambil[id]);
      }
      return { ...o, data: await sedangDiambil[id] };
    },
    async put(store, obj) { await this.putMany(store, [obj]); },
    async putMany(store, objs) {
      if (!objs.length) return;
      if (store !== 'lampiran') {
        const hasil = await call('putMany', { store, objs });
        hasil.forEach((o) => upsertMem(store, o));
        return;
      }
      // lampiran yang sudah punya fileId tidak diunggah ulang
      const kirim = objs.map((o) => (o.fileId ? tanpaData(o) : o));
      for (const grup of kelompokkan(kirim)) {
        const hasil = await call('putMany', { store, objs: grup });
        for (const o of hasil) {
          const asal = objs.find((x) => x.id === o.id);
          if (asal && asal.data) await CacheDB.put('lampiran', { id: o.id, data: asal.data });
          upsertMem(store, o);
        }
      }
    },
    async del(store, id) { await this.delMany(store, [id]); },
    async delMany(store, ids) {
      if (!ids.length) return;
      await call('delMany', { store, ids });
      const k = keyOf(store);
      mem[store] = mem[store].filter((o) => !ids.includes(o[k]));
      if (store === 'lampiran') await CacheDB.delMany('lampiran', ids);
    },
    async clear(store) {
      await call('clear', { store });
      mem[store] = [];
      if (store === 'lampiran') await CacheDB.clear('lampiran');
    },
  };
}

/* ---------- Fasad yang dipakai aplikasi ---------- */
const DB = (() => {
  let impl = LocalDB;
  const lokal = { ...LocalDB, remote: false, init: async () => {}, refresh: async () => {} };
  impl = lokal;
  return new Proxy({}, {
    get(_, prop) {
      if (prop === 'pakai') return (cfg) => { impl = cfg && cfg.mode === 'gsheet' ? buatRemote(cfg) : lokal; return impl; };
      if (prop === 'lokal') return lokal;
      return impl[prop];
    },
  });
})();
