// Ships, inspections, findings and their media. Screens use only these functions, never the database directly.
import { db, settings } from '../core/db.js';
import { files } from '../core/files.js';
import { log } from '../core/logger.js';
import { CATEGORIES } from '../data/defaults.js';
import { compressPhoto, videoFrame } from './camera.js';

const now = () => new Date().toISOString();
const newId = () => crypto.randomUUID();
const drop = (paths) => Promise.all(paths.filter(Boolean).map((p) => files.remove(p).catch(() => {})));

// --- Ships: { id, name, imo, flag, type } ---
export const listShips = async () => (await db.getAll('ships')).sort((a, b) => a.name.localeCompare(b.name));
export const getShip = (id) => db.get('ships', id);

export async function saveShip(ship) {
  const isNew = !ship.id;
  const full = { createdAt: now(), ...ship, id: ship.id || newId(), updatedAt: now() };
  await db.put('ships', full);
  if (isNew) await setActiveShip(full.id);
  return full;
}

export const countShipInspections = async (id) => (await db.getAllBy('inspections', 'shipId', id)).length;

export async function deleteShip(id) {
  if (await countShipInspections(id)) throw new Error('Ship has inspections');
  await db.delete('ships', id);
}

export async function getActiveShip() {
  const ships = await listShips();
  const id = await settings.get('activeShip');
  return ships.find((s) => s.id === id) || ships[0] || null;
}
export const setActiveShip = (id) => settings.set('activeShip', id);

// --- Inspections: { id, shipId, name, startedAt: "2026-12-16T09:30" (ship's local time) } ---
export const getInspection = (id) => db.get('inspections', id);

export async function listInspections(shipId) {
  return (await db.getAllBy('inspections', 'shipId', shipId)).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

export async function saveInspection(inspection) {
  const full = { createdAt: now(), ...inspection, id: inspection.id || newId(), updatedAt: now() };
  await db.put('inspections', full);
  return full;
}

export async function deleteInspection(id) {
  for (const f of await db.getAllBy('findings', 'inspectionId', id)) await deleteFinding(f.id);
  await db.delete('inspections', id);
  log.info('data', 'inspection deleted');
}

// --- Findings: { id, inspectionId, no, text, location, severity, category, status, media: [],
//                 textEn?, locationEn?, enChecked? (the user confirmed the English version),
//                 enDraft? (last machine translation, see translate/drafts.js) } ---
export const getFinding = (id) => db.get('findings', id);

export async function listFindings(inspectionId) {
  return (await db.getAllBy('findings', 'inspectionId', inspectionId)).sort((a, b) => a.no - b.no);
}

export async function createFinding(inspectionId) {
  return db.tx(['findings'], async (store, wrap) => {
    const all = await wrap(store('findings').index('inspectionId').getAll(inspectionId));
    const finding = {
      id: newId(), inspectionId, no: Math.max(0, ...all.map((f) => f.no)) + 1,
      text: '', location: '', severity: 'medium', category: '', status: 'open', media: [],
      createdAt: now(), updatedAt: now(),
    };
    store('findings').add(finding);
    return finding;
  });
}

/** When the original text changes, its English version must be checked again. */
export const withStaleEnglish = (before, after) => (
  after.enChecked && (after.text !== before.text || after.location !== before.location) ? { ...after, enChecked: false } : after);

// Reads and writes in one step, so typing and background dictation never overwrite each other's fields.
async function change(id, fn) {
  return db.tx(['findings'], async (store, wrap) => {
    const finding = await wrap(store('findings').get(id));
    if (!finding) return null;
    const next = withStaleEnglish(finding, { ...finding, ...fn(finding), updatedAt: now() });
    store('findings').put(next);
    return next;
  });
}
export const patchFinding = (id, patch) => change(id, () => patch);

/** Saves a machine translation of `text` or `location`. English edited by the user stays, unless force. */
export function saveDraft(id, field, draft, { force = false } = {}) {
  const key = `${field}En`;
  return change(id, (f) => {
    if (f[field] !== draft.from) return {}; // the Russian text changed while the program was translating
    const replace = force || !f[key]?.trim() || f[key] === f.enDraft?.[field]?.en;
    return { enDraft: { ...f.enDraft, [field]: draft }, ...(replace && { [key]: draft.en, enChecked: false }) };
  });
}

export async function deleteFinding(id) {
  const finding = await getFinding(id);
  const voice = await db.getAllBy('voice', 'findingId', id);
  await db.tx(['findings', 'voice'], (store) => {
    store('findings').delete(id);
    voice.forEach((v) => store('voice').delete(v.id));
  });
  await drop([...voice.map((v) => v.path), ...(finding?.media || []).flatMap(mediaPaths)]);
}

/** Nothing entered at all: such a finding is removed when the user leaves the screen. */
export async function isEmptyFinding(id) {
  const f = await getFinding(id);
  return !!f && !f.text.trim() && !f.location.trim() && !f.media.length
    && !(await db.getAllBy('voice', 'findingId', id)).length;
}

/** Locations already used on this ship, newest first: suggestions for the location field. */
export async function knownLocations(shipId) {
  const ids = new Set((await listInspections(shipId)).map((i) => i.id));
  const used = (await db.getAll('findings')).filter((f) => ids.has(f.inspectionId) && f.location.trim())
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return [...new Set(used.map((f) => f.location.trim()))].slice(0, 100);
}

// --- Media: { id, type: 'photo'|'video', image, thumb, video? } - image is the photo or the frame for reports ---
export const mediaPaths = (m) => [m.image, m.thumb, m.video].filter(Boolean);

export async function addPhoto(findingId, blob) {
  return addMedia(findingId, 'photo', await compressPhoto(blob));
}
export async function addVideo(findingId, blob) {
  return addMedia(findingId, 'video', await videoFrame(blob), blob);
}

async function addMedia(findingId, type, image, video) {
  const id = newId();
  const m = { id, type, image: `media/${id}.jpg`, thumb: `media/${id}_t.jpg`, createdAt: now() };
  if (video) m.video = `media/${id}.${video.type.includes('mp4') ? 'mp4' : 'webm'}`;
  await files.write(m.image, image);
  await files.write(m.thumb, await compressPhoto(image, 360, 0.8));
  if (video) await files.write(m.video, video);
  const saved = await change(findingId, (f) => ({ media: [...f.media, m] }));
  if (!saved) await drop(mediaPaths(m));
  return saved;
}

export async function removeMedia(findingId, mediaId) {
  let gone = null;
  const saved = await change(findingId, (f) => {
    gone = f.media.find((m) => m.id === mediaId);
    return { media: f.media.filter((m) => m.id !== mediaId) };
  });
  if (gone) await drop(mediaPaths(gone));
  return saved;
}

// --- Categories ---
export const customCategories = () => settings.get('categories', []);
export const listCategories = async () => [...CATEGORIES, ...(await customCategories())];
export async function addCategory(name) {
  const all = await listCategories();
  if (!all.some((c) => c.toLowerCase() === name.toLowerCase())) await settings.set('categories', [...(await customCategories()), name]);
}
export const removeCategory = async (name) => settings.set('categories', (await customCategories()).filter((c) => c !== name));
