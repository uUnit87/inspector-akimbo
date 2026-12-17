// Automatic English drafts. Works in the background after the user leaves a finding and when all dictations are recognised.
// Finding fields: textEn, locationEn (what the report uses) and enDraft = { text?, location? } - the last machine result:
//   { from: Russian source, en: translation, lost: [terms], doubts: [codes] }.
// Text the user has edited is never replaced by the program, only by the button "Translate again".
import { db, settings } from '../../core/db.js';
import { emit, on } from '../../core/bus.js';
import { log } from '../../core/logger.js';
import { getFinding, saveDraft } from '../data.js';
import { hasRussian } from '../report/english.js';
import * as voice from '../voice/queue.js';
import * as translator from './translator.js';

const IDLE_MS = 120_000; // free the memory after 2 quiet minutes
const MAX_TRIES = 3;
export const FIELDS = { text: 'textEn', location: 'locationEn' };

let running = false;
let again = false;
let idleTimer = null;

/** The English text is still exactly what the program wrote (or there is none). */
const untouched = (f, field) => !f[FIELDS[field]]?.trim() || f[FIELDS[field]] === f.enDraft?.[field]?.en;

export const needsDraft = (f, field) => hasRussian(f[field]) && !f.enChecked && untouched(f, field) && f.enDraft?.[field]?.from !== f[field];

async function nextJob() {
  const all = (await db.getAll('findings')).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  for (const f of all) for (const field of Object.keys(FIELDS)) if (needsDraft(f, field)) return { f, field };
  return null;
}

/** If the phone kills the app during a translation, the same text must not do it forever. */
async function tooManyTries(key) {
  const last = await settings.get('translating');
  const n = last?.key === key ? last.n + 1 : 1;
  await settings.set('translating', { key, n });
  return n > MAX_TRIES;
}

/** Start (or continue) the background work. Safe to call any time. */
export async function run() {
  if (!self.crossOriginIsolated) return;
  if (running) { again = true; return; }
  running = true;
  clearTimeout(idleTimer);
  try {
    if (!(await translator.modelInfo()).installed) return;
    while (!voice.busy()) {
      again = false;
      const job = await nextJob();
      if (!job) { if (again) continue; break; }
      const { f, field } = job;
      const from = f[field];
      const stop = await tooManyTries(`${f.id}:${field}:${from.length}`);
      await saveDraft(f.id, field, stop ? { from, en: '', lost: [], doubts: [] } : await translateField(f, field));
      await settings.set('translating', null);
      emit('draft', { findingId: f.id });
    }
  } catch (e) {
    log.error('drafts', 'translation stopped', e);
  } finally {
    running = false;
    idleTimer = setTimeout(() => { if (!running) translator.terminate(); }, IDLE_MS);
  }
}

// "On aft deck." -> "Aft deck": a location in the report is a name, not a phrase.
const asPlace = (s) => s.replace(/^(?:on|in|at) (?:the )?(?=\S)/i, '').replace(/\.$/, '').replace(/^./, (c) => c.toUpperCase());
async function translateField(f, field) {
  const r = await translator.translate(f[field]);
  return { from: f[field], en: field === 'location' ? asPlace(r.text) : r.text, lost: r.lost, doubts: r.doubts };
}

/** The button "Translate (again)": replaces the English text, even if it was edited. */
export async function translateNow(findingId) {
  clearTimeout(idleTimer);
  const f = await getFinding(findingId);
  for (const field of Object.keys(FIELDS)) {
    if (!f || !hasRussian(f[field])) continue;
    await saveDraft(findingId, field, await translateField(f, field), { force: true });
  }
  emit('draft', { findingId });
  if (!running) idleTimer = setTimeout(() => { if (!running) translator.terminate(); }, IDLE_MS);
}

export function start() {
  on('voice-idle', run);
  setTimeout(run, 3000); // left from the last time; first let the app open
}
