// Translation model file: one pack made by tools/pack-translator.py, copied to the phone by cable like Whisper.
import { files } from '../../core/files.js';

export const MODEL_PATH = 'models/translator.bin';

/** Opens a pack (Blob/File). Returns { part(name) -> Blob }. Throws if it is another file or is cut short. */
export async function openPack(blob) {
  const head = new DataView(await blob.slice(0, 8).arrayBuffer());
  const magic = head.byteLength === 8 ? String.fromCharCode(...new Uint8Array(head.buffer, 0, 4)) : '';
  if (magic !== 'IATR') throw new Error('Not a translator model file (translator-ru-en.bin)');
  const size = head.getUint32(4, true);
  const info = JSON.parse(await blob.slice(8, 8 + size).text());
  const base = 8 + size;
  const end = base + Math.max(...Object.values(info.files).map(([pos, len]) => pos + len));
  if (blob.size < end) throw new Error('The translator model file is incomplete, copy it again');
  return { part: (name) => blob.slice(base + info.files[name][0], base + info.files[name][0] + info.files[name][1]) };
}

export async function modelInfo() {
  try { const f = await files.read(MODEL_PATH); return { installed: true, mb: Math.round(f.size / 1048576) }; }
  catch { return { installed: false, mb: 0 }; }
}
