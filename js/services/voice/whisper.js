// Whisper speech-to-text, fully offline. Engine = whisper.cpp compiled to WebAssembly (vendor/whisper/),
// runs inside a Web Worker so the UI never freezes. Model file is stored once in OPFS (models/whisper.bin).
import { files } from '../../core/files.js';
import { log } from '../../core/logger.js';
import { splitAtPauses } from './split.js';

export const MODEL_PATH = 'models/whisper.bin';
const ENGINE_URL = new URL('../../../vendor/whisper/whisper-engine.js', import.meta.url).href;

// Words Whisper should expect. Helps with maritime terms in mixed RU/EN speech.
export const MARITIME_PROMPT =
  'Ship inspection, судовая инспекция. Замечание: fire extinguisher, lifeboat, liferaft, davit, EEBD, SCBA, ' +
  'fire damper, sounding pipe, bilge, ballast tank, oily water separator, ECDIS, GMDSS, SOLAS, MARPOL, ISM, ' +
  'ISPS, PSC, SIRE, mooring winch, hatch cover, manhole, gangway, pilot ladder, emergency generator, ' +
  'machinery space, engine room, bridge, forecastle, poop deck, accommodation, galley, steering gear.';

// Phones have 2 slow cores that hold the others back, so leave two out (S24 Ultra: 6 of 8).
export const defaultThreads = () => Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 4) - 2));
let threads = defaultThreads();
export function setThreads(n) { if (n !== threads) { threads = n; terminate(); } }

let worker = null;
let ready = null;
let seq = 0;
const pending = new Map();

export async function isEngineAvailable() {
  try { return (await fetch(ENGINE_URL)).ok; } catch { return false; }
}

export async function modelInfo() {
  try { const f = await files.read(MODEL_PATH); return { installed: true, mb: Math.round(f.size / 1048576) }; }
  catch { return { installed: false, mb: 0 }; }
}

export async function installModel(file, onProgress) {
  // Basic sanity check: ggml models start with magic "lmgg" (0x67676d6c little-endian).
  const head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  if (String.fromCharCode(...head) !== 'lmgg') throw new Error('Not a whisper.cpp ggml model file');
  await files.write(MODEL_PATH, file, onProgress);
  terminate(); // force reload with the new model
  log.info('whisper', `model installed: ${file.name}, ${Math.round(file.size / 1048576)} MB`);
}

function call(type, payload, transfer = []) {
  const id = ++seq;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    worker.postMessage({ id, type, ...payload }, transfer);
  });
}

// Loads engine + model into the worker. Safe to call many times.
export function load() {
  if (ready) return ready;
  ready = (async () => {
    if (!crossOriginIsolated) log.warn('whisper', 'page is not cross-origin isolated: single thread, slower');
    worker = new Worker(new URL('./whisper.worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => {
      const p = pending.get(data.id);
      if (!p) return;
      pending.delete(data.id);
      data.error ? p.reject(new Error(data.error)) : p.resolve(data.result);
    };
    worker.onerror = (e) => { log.error('whisper', 'worker error', e.message); terminate(); };
    const t0 = performance.now();
    const used = crossOriginIsolated ? threads : 1;
    const info = await call('init', { engineUrl: ENGINE_URL, modelPath: MODEL_PATH, threads: used });
    log.info('whisper', `loaded in ${Math.round(performance.now() - t0)} ms, threads=${used}`, info);
  })().catch((e) => { ready = null; terminate(); throw e; });
  return ready;
}

/** pcm: Float32Array 16 kHz mono. lang: 'auto' | 'ru' | 'en'. Returns { text, ms }. */
export async function transcribe(pcm, { lang = 'auto', prompt = MARITIME_PROMPT } = {}) {
  await load();
  const t0 = performance.now();
  const parts = splitAtPauses(pcm); // own buffers, safe to transfer to the worker
  const texts = [];
  for (const part of parts) texts.push((await call('transcribe', { pcm: part, lang, prompt }, [part.buffer])).trim());
  const ms = Math.round(performance.now() - t0);
  log.info('whisper', `transcribed ${(pcm.length / 16000).toFixed(1)} s audio (${parts.length} parts) in ${ms} ms, lang=${lang}, threads=${threads}`);
  return { text: texts.filter(Boolean).join(' '), ms };
}

export function terminate() {
  worker?.terminate();
  worker = null;
  ready = null;
  for (const p of pending.values()) p.reject(new Error('Whisper stopped'));
  pending.clear();
}
