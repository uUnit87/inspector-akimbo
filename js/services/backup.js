// Backup = one ZIP: data.json + all photos, videos, unfinished dictations, logo and signature. The Whisper model and the PIN are not included.
// Restore replaces everything; the file is checked completely before anything is changed.
import { db, settings } from '../core/db.js';
import { files } from '../core/files.js';
import { log } from '../core/logger.js';
import { APP_VERSION } from '../core/version.js';
import { makeZip, readZip, crc32 } from './zip.js';
import { mediaPaths } from './data.js';

const FORMAT = 2; // 2 = 0.2.0: report profile with logo and signature
const STORES = ['ships', 'inspections', 'findings', 'voice'];
const SETTINGS = ['activeShip', 'categories', 'glossary', 'lang', 'theme', 'profile', 'translationTerms'];
const SAFE_PATH = /^(media|voice|profile)\/[\w-]+\.\w{2,5}$/;

const pathsOf = (data) => [...data.findings.flatMap((f) => (f.media || []).flatMap(mediaPaths)), ...data.voice.map((v) => v.path),
  ...[data.settings?.profile?.logo, data.settings?.profile?.signature].filter(Boolean)];

export async function createBackup(onProgress) {
  const data = { app: 'inspector-akimbo', format: FORMAT, version: APP_VERSION, createdAt: new Date().toISOString(), settings: {} };
  for (const s of STORES) data[s] = await db.getAll(s);
  for (const k of SETTINGS) data.settings[k] = await settings.get(k);
  const entries = [];
  data.missing = []; // a lost photo must not prevent saving all the rest
  for (const path of pathsOf(data)) {
    try { entries.push({ name: path, blob: await files.read(path) }); } catch { data.missing.push(path); }
  }
  if (data.missing.length) log.warn('backup', `${data.missing.length} files missing`, data.missing);
  entries.unshift({ name: 'data.json', blob: new Blob([JSON.stringify(data)]) });
  const blob = await makeZip(entries, onProgress);
  log.info('backup', `created: ${data.findings.length} findings, ${entries.length - 1} files, ${Math.round(blob.size / 1024)} KB`);
  return { blob, missing: data.missing.length };
}

export const markBackedUp = () => settings.set('lastBackup', new Date().toISOString());

/** Checks the file and returns a description; nothing is changed yet. */
export async function openBackup(file, onProgress) {
  const zip = await readZip(file);
  const entry = zip.get('data.json');
  if (!entry) throw new Error('This ZIP is not an Inspector Akimbo backup');
  const data = JSON.parse(await entry.blob.text());
  if (data.app !== 'inspector-akimbo') throw new Error('This ZIP is not an Inspector Akimbo backup');
  if (data.format > FORMAT) throw new Error('Backup was made by a newer version: update the app first');
  if (!STORES.every((s) => Array.isArray(data[s]))) throw new Error('Backup file is damaged');
  const paths = pathsOf(data);
  const missing = new Set(data.missing || []);
  for (const [i, path] of paths.entries()) {
    if (!SAFE_PATH.test(path)) throw new Error(`Unexpected file name in the backup: ${path}`);
    if (missing.has(path)) continue;
    const e = zip.get(path);
    if (!e || (await crc32(e.blob)) !== e.crc) throw new Error(`Backup file is damaged: ${path}`);
    onProgress?.((i + 1) / paths.length);
  }
  return { data, zip, paths: paths.filter((p) => !missing.has(p)) };
}

export async function restoreBackup({ data, zip, paths }, onProgress) {
  // 1. files (names are unique ids, so current ones are not damaged), 2. all records at once, 3. clean-up
  for (const [i, path] of paths.entries()) {
    await files.write(path, zip.get(path).blob);
    onProgress?.((i + 1) / paths.length);
  }
  await db.tx([...STORES, 'settings'], (store) => {
    for (const s of STORES) {
      store(s).clear();
      data[s].forEach((row) => store(s).put(row));
    }
    for (const k of SETTINGS) if (data.settings?.[k] != null) store('settings').put(data.settings[k], k);
  });
  const keep = new Set(paths);
  const folders = data.settings?.profile ? ['media', 'voice', 'profile'] : ['media', 'voice']; // an old backup keeps the current profile
  for (const path of (await Promise.all(folders.map((f) => files.list(f)))).flat()) {
    if (!keep.has(path)) await files.remove(path).catch(() => {});
  }
  log.info('backup', `restored: ${data.findings.length} findings, ${paths.length} files, made ${data.createdAt}`);
}

/** Days since the last backup; null = never; 0 when there is nothing to save. */
export async function daysSinceBackup() {
  if (!(await db.count('findings'))) return 0;
  const last = await settings.get('lastBackup');
  return last ? Math.floor((Date.now() - new Date(last)) / 86_400_000) : null;
}
