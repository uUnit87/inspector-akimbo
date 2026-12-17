// Binary files (photos, videos, Whisper model) in the Origin Private File System.
// Paths look like "media/abc.jpg" or "models/whisper.bin".

async function root() {
  return navigator.storage.getDirectory();
}

async function dirFor(path, create) {
  const parts = path.split('/').filter(Boolean);
  const name = parts.pop();
  let dir = await root();
  for (const p of parts) dir = await dir.getDirectoryHandle(p, { create });
  return { dir, name };
}

export const files = {
  async write(path, blobOrFile, onProgress) {
    const { dir, name } = await dirFor(path, true);
    const handle = await dir.getFileHandle(name, { create: true });
    const writable = await handle.createWritable();
    // Stream in chunks so large files (models, video) don't need extra RAM and progress is visible.
    const total = blobOrFile.size;
    const CHUNK = 8 * 1024 * 1024;
    for (let pos = 0; pos < total; pos += CHUNK) {
      await writable.write(blobOrFile.slice(pos, pos + CHUNK));
      onProgress?.(Math.min(1, (pos + CHUNK) / total));
    }
    await writable.close();
  },
  async read(path) {
    const { dir, name } = await dirFor(path, false);
    const handle = await dir.getFileHandle(name);
    return handle.getFile();
  },
  async list(folder) {
    try {
      const dir = await (await root()).getDirectoryHandle(folder);
      const names = [];
      for await (const name of dir.keys()) names.push(`${folder}/${name}`);
      return names;
    } catch { return []; }
  },
  async exists(path) {
    try { await this.read(path); return true; } catch { return false; }
  },
  async remove(path) {
    const { dir, name } = await dirFor(path, false);
    await dir.removeEntry(name);
  },
};
