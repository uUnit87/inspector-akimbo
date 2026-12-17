// Who makes the reports: { company, name, position, logo?, signature? } (pictures are files in profile/).
import { settings } from '../core/db.js';
import { files } from '../core/files.js';

export const getProfile = async () => ({ company: '', name: '', position: '', ...(await settings.get('profile')) });

export async function patchProfile(patch) {
  const next = { ...(await getProfile()), ...patch };
  await settings.set('profile', next);
  return next;
}

/** kind: 'logo' | 'signature'; blob: PNG or null to remove. */
export async function setPicture(kind, blob) {
  const old = (await getProfile())[kind];
  const path = blob ? `profile/${crypto.randomUUID()}.png` : null;
  if (blob) await files.write(path, blob);
  const next = await patchProfile({ [kind]: path });
  if (old) await files.remove(old).catch(() => {});
  return next;
}

/** Any picture -> PNG up to maxSide, transparency kept. */
export async function toPng(blob, maxSide = 600) {
  const bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' });
  const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const canvas = new OffscreenCanvas(Math.max(1, Math.round(bmp.width * scale)), Math.max(1, Math.round(bmp.height * scale)));
  canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  return canvas.convertToBlob({ type: 'image/png' });
}
