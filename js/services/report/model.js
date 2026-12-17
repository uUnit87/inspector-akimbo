// Collects everything a report needs. PDF, Word and Excel are drawn from this one object, so they always agree.
import { files } from '../../core/files.js';
import { log } from '../../core/logger.js';
import { SEVERITIES } from '../../data/defaults.js';
import { compressPhoto } from '../camera.js';
import { getInspection, getShip, listFindings } from '../data.js';
import { getProfile } from '../profile.js';
import { englishOf } from './english.js';

export const MAX_PHOTOS = 4;
const PHOTO_SIDE = 1000; // enough for half a page, keeps a report with 100 findings e-mailable

export const SEVERITY = {
  critical: { label: 'Critical', color: 'C62F3C', ink: 'FFFFFF' },
  high: { label: 'High', color: 'E36B2B', ink: 'FFFFFF' },
  medium: { label: 'Medium', color: 'E3A72B', ink: '2B1D00' },
  low: { label: 'Low', color: '3B82C4', ink: 'FFFFFF' },
};
export const ORDER = [...SEVERITIES].reverse(); // critical first
export const STATUS = { open: 'Open', progress: 'In progress', closed: 'Closed' };
export const NOTE = { draft: 'Draft translation', missing: 'Not translated', ok: '' };

export const formatDay = (value, time = true) => new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric', ...(time && { hour: '2-digit', minute: '2-digit' }) }).format(new Date(value));

const pad = (n) => String(n).padStart(2, '0');

export async function buildReport(inspectionId) {
  const inspection = await getInspection(inspectionId);
  if (!inspection) throw new Error('Inspection not found');
  const ship = (await getShip(inspection.shipId)) || { name: '' };
  const profile = await getProfile();
  const findings = (await listFindings(inspectionId)).map((f) => {
    const en = englishOf(f);
    let n = 0;
    return {
      id: f.id, no: f.no, severity: f.severity, category: f.category || 'Not specified', status: STATUS[f.status] || STATUS.open,
      text: en.text || 'No description', location: en.location, state: en.state, note: NOTE[en.state],
      photos: f.media.slice(0, MAX_PHOTOS).map((m) => ({ image: m.image, thumb: m.thumb })),
      photoCount: f.media.filter((m) => m.type === 'photo').length,
      videos: f.media.filter((m) => m.video).map((m) => ({ path: m.video, name: `finding-${pad(f.no)}-${++n}.${m.video.split('.').pop()}` })),
    };
  }).sort((a, b) => ORDER.indexOf(a.severity) - ORDER.indexOf(b.severity) || a.no - b.no);

  const count = (list) => Object.fromEntries(ORDER.map((s) => [s, list.filter((f) => f.severity === s).length]));
  const names = [...new Set(findings.map((f) => f.category))].sort((a, b) => a.localeCompare(b));
  return {
    title: 'Inspection Report',
    name: inspection.name,
    ship,
    date: formatDay(inspection.startedAt),
    made: formatDay(new Date()),
    profile,
    info: [
      ['Ship', ship.name], ['Inspection', inspection.name], ['IMO number', ship.imo], ['Date', formatDay(inspection.startedAt)],
      ['Flag', ship.flag], ['Inspected by', profile.name], ['Ship type', ship.type], ['Position', profile.position],
    ].map(([k, v]) => [k, v || '—']),
    findings,
    counts: count(findings),
    categories: names.map((name) => { const own = findings.filter((f) => f.category === name); return { name, ...count(own), total: own.length }; }),
    fileName: [ship.name, inspection.name, inspection.startedAt.slice(0, 10)]
      .map((s) => s.trim().replace(/[^\p{L}\p{N}-]+/gu, '-').replace(/^-+|-+$/g, '')).filter(Boolean).join('_').slice(0, 120),
  };
}

async function size(blob) {
  const bmp = await createImageBitmap(blob);
  const out = { blob, width: bmp.width, height: bmp.height };
  bmp.close();
  return out;
}

/** -> { blob, width, height } or null when the file is lost: one missing photo must not stop the report. */
export async function loadPhoto(path) {
  try { return await size(await compressPhoto(await files.read(path), PHOTO_SIDE, 0.8)); }
  catch (e) { log.warn('report', `photo skipped: ${path}`, e); return null; }
}
export async function loadPicture(path) {
  if (!path) return null;
  try { return await size(await files.read(path)); } catch (e) { log.warn('report', `picture skipped: ${path}`, e); return null; }
}

/** Size that fits the box, in the units of the box. */
export function fit({ width, height }, maxW, maxH) {
  const k = Math.min(maxW / width, maxH / height);
  return [width * k, height * k];
}
