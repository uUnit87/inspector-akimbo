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
    req.onsuccess = () => resolve(req.result);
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
  async count(storeName) { return wrap((await store(storeName)).count()); },
};

// Settings helpers
export const settings = {
  get: (key, fallback = null) => db.get('settings', key).then((v) => (v === undefined ? fallback : v)),
  set: (key, value) => db.put('settings', value, key),
};
