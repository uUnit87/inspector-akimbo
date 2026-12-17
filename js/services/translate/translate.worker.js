// Web Worker with the Opus-MT model (ONNX Runtime Web, CPU). Beam search, returns several variants.
// Messages: { id, type: 'init', path, threads } -> { id, result: true }
//           { id, type: 'translate', text }     -> { id, result: [{ text, score }], best first }
import * as ort from '../../../vendor/ort/ort.wasm.min.mjs';
import { files } from '../../core/files.js';
import { openPack } from './model.js';
import { createTokenizer, EOS } from './tokenizer.js';

const PAD = 62517; // also the start token; the model must never produce it
const BEAMS = 6;
const HEADS = 8;
const DIM = 64;
const MAX_STEPS = 160;

let tok; let encoder; let decoder; let pastNames;

async function init({ path, threads }) {
  if (decoder) return true;
  const base = new URL('../../../vendor/ort/', import.meta.url).href;
  ort.env.wasm.wasmPaths = { mjs: `${base}ort-wasm-simd-threaded.mjs`, wasm: `${base}ort-wasm-simd-threaded.wasm` };
  ort.env.wasm.numThreads = threads;
  const pack = await openPack(await files.read(path));
  tok = createTokenizer(JSON.parse(await pack.part('vocab.json').text()));
  const open = async (name) => ort.InferenceSession.create(await pack.part(name).arrayBuffer(), { executionProviders: ['wasm'] });
  encoder = await open('encoder.onnx');
  decoder = await open('decoder.onnx');
  pastNames = decoder.inputNames.filter((n) => n.startsWith('past_key_values'));
  return true;
}

const ints = (list, dims) => new ort.Tensor('int64', BigInt64Array.from(list, BigInt), dims);

/** Takes rows of the first dimension in the given order. */
function pickRows(tensor, rows) {
  const size = tensor.data.length / tensor.dims[0];
  const out = new Float32Array(size * rows.length);
  rows.forEach((r, i) => out.set(tensor.data.subarray(r * size, (r + 1) * size), i * size));
  return new ort.Tensor('float32', out, [rows.length, ...tensor.dims.slice(1)]);
}

/** Best `count` next tokens of one row: [token, log probability]. */
function topTokens(logits, start, size, count) {
  let max = -Infinity;
  for (let t = 0; t < size; t++) if (t !== PAD && logits[start + t] > max) max = logits[start + t];
  let sum = 0;
  const top = [];
  for (let t = 0; t < size; t++) {
    if (t === PAD) continue;
    const v = logits[start + t] - max;
    sum += Math.exp(v);
    if (top.length < count || v > top[top.length - 1][1]) {
      let k = top.length;
      while (k > 0 && top[k - 1][1] < v) k--;
      top.splice(k, 0, [t, v]);
      if (top.length > count) top.pop();
    }
  }
  const norm = Math.log(sum);
  return top.map(([t, v]) => [t, v - norm]);
}

async function translate(text) {
  const ids = tok.encode(text);
  const one = { input_ids: ints(ids, [1, ids.length]), attention_mask: ints(ids.map(() => 1), [1, ids.length]) };
  const hidden = (await encoder.run(one)).last_hidden_state;
  const all = Array(BEAMS).fill(0);
  const feeds = {
    encoder_hidden_states: pickRows(hidden, all),
    encoder_attention_mask: ints(Array(BEAMS * ids.length).fill(1), [BEAMS, ids.length]),
  };
  for (const n of pastNames) feeds[n] = new ort.Tensor('float32', new Float32Array(0), [BEAMS, HEADS, 0, DIM]);

  let beams = all.map((_, i) => ({ ids: [], score: i ? -1e9 : 0 })); // at the start all rows are equal: use one
  let last = all.map(() => PAD);
  const done = [];
  for (let step = 0; step < Math.min(MAX_STEPS, ids.length * 4 + 20); step++) {
    const out = await decoder.run({
      ...feeds, input_ids: ints(last, [BEAMS, 1]), use_cache_branch: new ort.Tensor('bool', [step > 0], [1]),
    });
    const vocab = out.logits.dims[2];
    const next = beams
      .flatMap((b, row) => topTokens(out.logits.data, row * vocab, vocab, BEAMS * 2).map(([t, lp]) => ({ row, t, score: b.score + lp })))
      .sort((a, b) => b.score - a.score).slice(0, BEAMS * 2);
    const chosen = [];
    for (const c of next) {
      const prev = beams[c.row].ids;
      if (c.t === EOS) { if (prev.length) done.push({ ids: prev, score: c.score / (prev.length + 1) }); }
      else if (chosen.length < BEAMS) chosen.push({ ...c, ids: [...prev, c.t] });
    }
    if (done.length >= BEAMS) break;
    const rows = chosen.map((c) => c.row);
    for (const n of pastNames) {
      // the encoder part is computed only on the first step and is the same for every row
      if (n.includes('.encoder.')) { if (!step) feeds[n] = out[n.replace('past_key_values', 'present')]; }
      else feeds[n] = pickRows(out[n.replace('past_key_values', 'present')], rows);
    }
    beams = chosen;
    last = chosen.map((c) => c.t);
  }
  const result = done.length ? done.sort((a, b) => b.score - a.score) : [{ ids: beams[0].ids, score: -9 }];
  return result.map((r) => ({ text: tok.decode(r.ids), score: r.score }));
}

self.onmessage = async ({ data }) => {
  try {
    const result = data.type === 'init' ? await init(data) : await translate(data.text);
    self.postMessage({ id: data.id, result });
  } catch (e) {
    self.postMessage({ id: data.id, error: e?.message || String(e) });
  }
};
