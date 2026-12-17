// IndexedDB storage. Receipt records and their images live in separate
// stores so the list view never loads image bytes it does not need.

const DB_NAME = 'receipt-scanner';
const VERSION = 1;
let dbPromise;

function open() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      const r = db.createObjectStore('receipts', { keyPath: 'id' });
      r.createIndex('date', 'date');
      db.createObjectStore('images', { keyPath: 'id' });
      db.createObjectStore('meta', { keyPath: 'key' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function tx(stores, mode, fn) {
  return open().then((db) => new Promise((resolve, reject) => {
    const t = db.transaction(stores, mode);
    const out = fn(t);
    t.oncomplete = () => resolve(out && 'result' in out ? out.result : out);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  }));
}

export const db = {
  allReceipts: () => tx(['receipts'], 'readonly', (t) => t.objectStore('receipts').getAll()),
  getReceipt: (id) => tx(['receipts'], 'readonly', (t) => t.objectStore('receipts').get(id)),
  getImage: (id) => tx(['images'], 'readonly', (t) => t.objectStore('images').get(id))
    .then((r) => (r ? r.blob : null)),

  saveReceipt(rec, blob) {
    rec.updatedAt = new Date().toISOString();
    return tx(['receipts', 'images'], 'readwrite', (t) => {
      t.objectStore('receipts').put(rec);
      if (blob) t.objectStore('images').put({ id: rec.id, blob });
    });
  },

  updateMany(recs) {
    const now = new Date().toISOString();
    return tx(['receipts'], 'readwrite', (t) => {
      for (const r of recs) { r.updatedAt = now; t.objectStore('receipts').put(r); }
    });
  },

  deleteReceipt: (id) => tx(['receipts', 'images'], 'readwrite', (t) => {
    t.objectStore('receipts').delete(id);
    t.objectStore('images').delete(id);
  }),

  getMeta: (key, fallback) => tx(['meta'], 'readonly', (t) => t.objectStore('meta').get(key))
    .then((r) => (r ? r.value : fallback)),
  setMeta: (key, value) => tx(['meta'], 'readwrite', (t) => t.objectStore('meta').put({ key, value })),
};

export function newId() {
  return `r_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}
