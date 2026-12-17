// Minimal ZIP without compression (photos and videos are compressed already). Opens on any PC.
// Writing never loads big files into memory: the result is a Blob that points to the original files.
const TABLE = new Uint32Array(256).map((_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});

export async function crc32(blob) {
  let c = 0xffffffff;
  const reader = blob.stream().getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return (c ^ 0xffffffff) >>> 0;
    for (let i = 0; i < value.length; i++) c = TABLE[(c ^ value[i]) & 0xff] ^ (c >>> 8);
  }
}

const LIMIT = 0xfffffffe; // 4 GB: limit of the classic ZIP format
const UTF8 = 0x0800;

function header(size, fill) {
  const buf = new ArrayBuffer(size);
  fill(new DataView(buf));
  return buf;
}

/** entries: [{ name, blob }] */
export async function makeZip(entries, onProgress) {
  const parts = [], central = [];
  const d = new Date();
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  let offset = 0;
  for (const [i, { name, blob }] of entries.entries()) {
    const nameBytes = new TextEncoder().encode(name);
    const crc = await crc32(blob);
    const common = (v, p) => {
      v.setUint16(p, 20, true); v.setUint16(p + 2, UTF8, true); v.setUint16(p + 4, 0, true);
      v.setUint16(p + 6, time, true); v.setUint16(p + 8, date, true); v.setUint32(p + 10, crc, true);
      v.setUint32(p + 14, blob.size, true); v.setUint32(p + 18, blob.size, true); v.setUint16(p + 22, nameBytes.length, true);
    };
    const at = offset;
    parts.push(header(30, (v) => { v.setUint32(0, 0x04034b50, true); common(v, 4); }), nameBytes, blob);
    central.push(header(46, (v) => { v.setUint32(0, 0x02014b50, true); v.setUint16(4, 20, true); common(v, 6); v.setUint32(42, at, true); }), nameBytes);
    offset += 30 + nameBytes.length + blob.size;
    if (offset > LIMIT) throw new Error('The file would be larger than 4 GB');
    onProgress?.((i + 1) / entries.length);
  }
  if (entries.length > 65534) throw new Error('Too many files');
  const size = central.reduce((s, b) => s + b.byteLength, 0);
  parts.push(...central, header(22, (v) => {
    v.setUint32(0, 0x06054b50, true); v.setUint16(8, entries.length, true); v.setUint16(10, entries.length, true);
    v.setUint32(12, size, true); v.setUint32(16, offset, true);
  }));
  return new Blob(parts, { type: 'application/zip' });
}

/** Returns Map(name -> { blob, crc }). Reads only ZIP files without compression. */
export async function readZip(file) {
  const view = async (a, b) => new DataView(await file.slice(a, b).arrayBuffer());
  const tailStart = Math.max(0, file.size - 65557);
  const tail = await view(tailStart, file.size);
  let p = tail.byteLength - 22;
  while (p >= 0 && tail.getUint32(p, true) !== 0x06054b50) p--;
  if (p < 0) throw new Error('Not a backup file, or the file is incomplete');
  const count = tail.getUint16(p + 10, true);
  const start = tail.getUint32(p + 16, true);
  const dir = await view(start, start + tail.getUint32(p + 12, true));
  const out = new Map();
  for (let i = 0, q = 0; i < count; i++) {
    if (dir.getUint32(q, true) !== 0x02014b50) throw new Error('Backup file is damaged');
    if (dir.getUint16(q + 10, true) !== 0) throw new Error('Compressed ZIP: choose the original backup file');
    const crc = dir.getUint32(q + 16, true), size = dir.getUint32(q + 24, true), nameLen = dir.getUint16(q + 28, true);
    const local = dir.getUint32(q + 42, true);
    const name = new TextDecoder().decode(new Uint8Array(dir.buffer, q + 46, nameLen));
    const lh = await view(local, local + 30);
    const from = local + 30 + lh.getUint16(26, true) + lh.getUint16(28, true);
    out.set(name, { blob: file.slice(from, from + size), crc });
    q += 46 + nameLen + dir.getUint16(q + 30, true) + dir.getUint16(q + 32, true);
  }
  return out;
}
