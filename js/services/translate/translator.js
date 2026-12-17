// Russian -> English draft translation, fully offline. The result is a DRAFT: the user must check it.
import { files } from '../../core/files.js';
import { log } from '../../core/logger.js';
import { MODEL_PATH, openPack } from './model.js';
import { choose, hasRussian, prepare, sentences, userRules } from './terms.js';
import { translationTerms } from './dictionary.js';

export { modelInfo } from './model.js';

let worker = null;
let ready = null;
let seq = 0;
const pending = new Map();

export async function installModel(file, onProgress) {
  await openPack(file); // checks that it is the right, complete file
  terminate();
  await files.write(MODEL_PATH, file, onProgress);
  log.info('translate', `model installed: ${file.name}, ${Math.round(file.size / 1048576)} MB`);
}

function call(type, payload) {
  const id = ++seq;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    worker.postMessage({ id, type, ...payload });
  });
}

/** Loads engine and model. Safe to call many times. */
export function load() {
  if (ready) return ready;
  ready = (async () => {
    const t0 = performance.now();
    const threads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
    worker = new Worker(new URL('./translate.worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => {
      const p = pending.get(data.id);
      if (!p) return;
      pending.delete(data.id);
      data.error ? p.reject(new Error(data.error)) : p.resolve(data.result);
    };
    worker.onerror = (e) => { log.error('translate', 'worker error', e.message); terminate(); };
    await call('init', { path: MODEL_PATH, threads });
    log.info('translate', `loaded in ${Math.round(performance.now() - t0)} ms, threads=${threads}`);
  })().catch((e) => { terminate(); throw e; });
  return ready;
}

/** -> { text, lost: [terms missing in the translation], doubts: [codes], ms }. English sentences stay as they are. */
export async function translate(text) {
  const out = { text: [], lost: [], doubts: [] };
  const t0 = performance.now();
  const own = userRules(await translationTerms());
  for (const ru of sentences(text)) {
    if (!hasRussian(ru)) { out.text.push(ru); continue; }
    await load();
    const { text: ready4model, terms } = prepare(ru, own);
    const r = choose(ru, terms, await call('translate', { text: ready4model }));
    out.text.push(r.text);
    out.lost.push(...r.lost);
    out.doubts.push(...r.doubts);
  }
  return { text: out.text.join(' '), lost: [...new Set(out.lost)], doubts: [...new Set(out.doubts)], ms: Math.round(performance.now() - t0) };
}

export function terminate() {
  worker?.terminate();
  worker = null;
  ready = null;
  for (const p of pending.values()) p.reject(new Error('Translator stopped'));
  pending.clear();
}
