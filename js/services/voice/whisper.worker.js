// Web Worker that hosts the whisper.cpp WebAssembly engine.
// Messages: { id, type: 'init', engineUrl, modelPath, threads } -> { id, result: systemInfo }
//           { id, type: 'transcribe', pcm, lang, prompt }      -> { id, result: text }
import { files } from '../../core/files.js';

let engine = null;

async function init({ engineUrl, modelPath, threads }) {
  if (engine) return engine.systemInfo();
  const { default: createWhisper } = await import(engineUrl);
  const mod = await createWhisper({
    print: (s) => console.log('[whisper]', s),
    printErr: (s) => console.log('[whisper]', s),
  });

  // Model: OPFS -> in-memory FS of the engine -> loaded into wasm memory -> FS copy removed.
  const file = await files.read(modelPath);
  mod.FS.writeFile('/model.bin', new Uint8Array(await file.arrayBuffer()));
  const ok = mod.init('/model.bin', threads);
  mod.FS.unlink('/model.bin');
  if (!ok) throw new Error('Whisper could not load the model file');
  mod.warmup(); // otherwise the first phrase is several times slower
  engine = mod;
  return mod.systemInfo();
}

self.onmessage = async ({ data }) => {
  const { id, type } = data;
  try {
    let result;
    if (type === 'init') result = await init(data);
    else if (type === 'transcribe') {
      if (!engine) throw new Error('Whisper is not loaded');
      result = engine.transcribe(data.pcm, data.lang, data.prompt || '');
    } else throw new Error(`Unknown message ${type}`);
    self.postMessage({ id, result });
  } catch (e) {
    self.postMessage({ id, error: e?.message || String(e) });
  }
};
