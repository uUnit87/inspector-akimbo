// IndexedDB wrapper. All structured data lives here.
// Schema changes: add a new step to MIGRATIONS (never edit old steps), bump DB_VERSION.

const DB_NAME = 'inspector-akimbo';

const MIGRATIONS = [
  // v1 — 0.0.1: settings (key/value) and error log
  (db) => {
    db.createObjectStore('settings');
    const logs = db.createObjectStore('logs', { keyPath: 'id', autoIncrement: true });
    logs.createIndex('ts', 'ts');
  },
  // v2 — 0.1.0: ships, inspections, findings, dictations waiting for recognition
  (db) => {
    db.createObjectStore('ships', { keyPath: 'id' });
    db.createObjectStore('inspections', { keyPath: 'id' }).createIndex('shipId', 'shipId');
    db.createObjectStore('findings', { keyPath: 'id' }).createIndex('inspectionId', 'inspectionId');
    db.createObjectStore('voice', { keyPath: 'id' }).createIndex('findingId', 'findingId');
  },
];
const DB_VERSION = MIGRATIONS.length;

let dbPromise = null;

export function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = req.result;
      for (let v = e.oldVersion; v < DB_VERSION; v++) MIGRATIONS[v](db, req.transaction);
    };
    req.onsuccess = () => {
      req.result.onversionchange = () => req.result.close(); // lets a newer version of the app upgrade
      resolve(req.result);
    };
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('Database upgrade blocked: close other tabs of the app'));
  });
  return dbPromise;
}

function wrap(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function store(name, mode = 'readonly') {
  const db = await openDb();
  return db.transaction(name, mode).objectStore(name);
}

export const db = {
  async get(storeName, key) { return wrap((await store(storeName)).get(key)); },
  async getAll(storeName) { return wrap((await store(storeName)).getAll()); },
  async put(storeName, value, key) { return wrap((await store(storeName, 'readwrite')).put(value, key)); },
  async add(storeName, value) { return wrap((await store(storeName, 'readwrite')).add(value)); },
  async delete(storeName, key) { return wrap((await store(storeName, 'readwrite')).delete(key)); },
  async clear(storeName) { return wrap((await store(storeName, 'readwrite')).clear()); },
  async getAllBy(storeName, index, key) { return wrap((await store(storeName)).index(index).getAll(key)); },
  // Several steps as one unit: all saved or nothing. fn receives store(name) and wrap(request); await only those inside.
  async tx(storeNames, fn) {
    const t = (await openDb()).transaction(storeNames, 'readwrite');
    const finished = new Promise((resolve, reject) => {
      t.oncomplete = () => resolve();
      t.onabort = () => reject(t.error || new Error('Transaction aborted'));
    });
    try {
      const result = await fn((n) => t.objectStore(n), wrap);
      await finished;
      return result;
    } catch (e) {
      try { t.abort(); } catch { /* already finished */ }
      finished.catch(() => {});
      throw e;
    }
  },
  async count(storeName) { return wrap((await store(storeName)).count()); },
};

// Settings helpers
export const settings = {
  get: (key, fallback = null) => db.get('settings', key).then((v) => (v === undefined ? fallback : v)),
  set: (key, value) => db.put('settings', value, key),
};
