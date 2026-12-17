// Dictation queue: the recording is saved at once, the text is recognised in the background and added to the finding.
// The audio file is deleted as soon as its text is saved. After a restart the queue continues by itself.
import { db } from '../../core/db.js';
import { files } from '../../core/files.js';
import { log } from '../../core/logger.js';
import { emit } from '../../core/bus.js';
import { toPcm16k } from './recorder.js';
import * as whisper from './whisper.js';
import { correct, userTerms } from './glossary.js';
import { withStaleEnglish } from '../data.js';

const MAX_ATTEMPTS = 5;
const IDLE_MS = 120_000; // free the engine's memory after 2 quiet minutes
let running = false;
let again = false; // something was added while the queue was finishing
let idleTimer = null;

/** Adds recognised text to what is already written; a new sentence starts with a capital letter. */
export function joinText(a, b) {
  const left = (a || '').trimEnd();
  if (!b) return left;
  const right = !left || /[.!?]$/.test(left) ? b[0].toUpperCase() + b.slice(1) : b;
  return left ? `${left} ${right}` : right;
}

export async function enqueue(findingId, blob) {
  const id = crypto.randomUUID();
  const path = `voice/${id}.${blob.type.includes('mp4') ? 'm4a' : 'webm'}`;
  await files.write(path, blob);
  await db.put('voice', { id, findingId, path, createdAt: new Date().toISOString(), state: 'pending', attempts: 0 });
  emit('voice', { findingId });
  run();
}

export async function retry(findingId) {
  for (const v of await db.getAllBy('voice', 'findingId', findingId)) {
    if (v.state === 'error') await db.put('voice', { ...v, state: 'pending', attempts: 0 });
  }
  emit('voice', { findingId });
  run();
}

/** Dictations are being recognised now: heavy background work should wait for the event 'voice-idle'. */
export const busy = () => running;

export const forFinding = (findingId) => db.getAllBy('voice', 'findingId', findingId);

/** Start (or continue) processing. Safe to call any time. */
export async function run() {
  if (!self.crossOriginIsolated) return; // the very first start: sw-register.js reloads the page, then threads work
  if (running) { again = true; return; }
  running = true;
  let worked = false;
  clearTimeout(idleTimer);
  try {
    for (;;) {
      again = false;
      const next = (await db.getAll('voice')).filter((v) => v.state === 'pending')
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0];
      if (!next && again) continue;
      if (!next || !(await whisper.modelInfo()).installed) break;
      worked = true;
      await process(next);
    }
  } catch (e) {
    log.error('voice-queue', 'queue stopped', e);
  } finally {
    running = false;
    if (worked) emit('voice-idle');
    idleTimer = setTimeout(() => { if (!running) whisper.terminate(); }, IDLE_MS);
  }
}

async function process(item) {
  // Counted before the work: if one recording crashes the app, it cannot do so forever.
  const attempts = item.attempts + 1;
  await db.put('voice', { ...item, attempts });
  try {
    const terms = await userTerms();
    const pcm = await toPcm16k(await files.read(item.path));
    const prompt = [whisper.MARITIME_PROMPT, ...terms.slice(0, 15).map((x) => x.to)].join(' ');
    const { text } = await whisper.transcribe(pcm, { lang: 'ru', prompt });
    const added = correct(text, terms);
    await db.tx(['findings', 'voice'], async (store, wrap) => {
      const finding = await wrap(store('findings').get(item.findingId));
      if (finding && added) {
        store('findings').put(withStaleEnglish(finding, { ...finding, text: joinText(finding.text, added), updatedAt: new Date().toISOString() }));
      }
      store('voice').delete(item.id);
    });
    await files.remove(item.path).catch(() => {});
    emit('voice', { findingId: item.findingId, added, empty: !added });
  } catch (e) {
    log.error('voice-queue', `attempt ${attempts} failed`, e);
    // The finding may have been deleted meanwhile: then its dictation is gone too, do not bring it back.
    if (await db.get('voice', item.id)) {
      await db.put('voice', { ...item, attempts, state: attempts >= MAX_ATTEMPTS ? 'error' : 'pending' });
    }
    emit('voice', { findingId: item.findingId });
    if (attempts < MAX_ATTEMPTS) await new Promise((r) => setTimeout(r, 1500));
  }
}
