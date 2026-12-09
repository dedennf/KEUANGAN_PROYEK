/* Lapisan penyimpanan IndexedDB sederhana berbasis Promise */
const DB = (() => {
  const NAME = 'keuangan_proyek';
  const VERSION = 1;
  const STORES = ['proyek', 'transaksi', 'lampiran', 'setelan'];
  let dbPromise;

  function open() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(NAME, VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('proyek')) db.createObjectStore('proyek', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('transaksi')) {
          const s = db.createObjectStore('transaksi', { keyPath: 'id' });
          s.createIndex('proyekId', 'proyekId');
        }
        if (!db.objectStoreNames.contains('lampiran')) {
          const s = db.createObjectStore('lampiran', { keyPath: 'id' });
          s.createIndex('transaksiId', 'transaksiId');
        }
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

  return {
    STORES,
    all: (store) => tx(store, 'readonly', (s) => s.getAll()),
    get: (store, id) => tx(store, 'readonly', (s) => s.get(id)),
    put: (store, obj) => tx(store, 'readwrite', (s) => s.put(obj)),
    del: (store, id) => tx(store, 'readwrite', (s) => s.delete(id)),
    clear: (store) => tx(store, 'readwrite', (s) => s.clear()),
    byIndex: (store, index, value) => tx(store, 'readonly', (s) => s.index(index).getAll(value)),
  };
})();
