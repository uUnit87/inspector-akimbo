// PIN lock. Only a salted PBKDF2 hash is stored. It keeps strangers out of the app; the data itself is not encrypted.
import { settings } from '../core/db.js';

const ITERATIONS = 250_000;
const FREE_TRIES = 5;
const WAIT_MS = 30_000;

async function hash(pin, salt, iterations) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256);
  return [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const pinInfo = () => settings.get('pin'); // { salt, hash, iterations, length } or null

export async function setPin(pin) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  await settings.set('pin', { salt, hash: await hash(pin, salt, ITERATIONS), iterations: ITERATIONS, length: pin.length });
  await settings.set('pinFails', { count: 0, until: 0 });
}
export const removePin = () => settings.set('pin', null);

/** Returns { ok, wait } - wait = seconds until the next try is allowed. */
export async function checkPin(pin) {
  const info = await pinInfo();
  if (!info) return { ok: true, wait: 0 };
  const fails = await settings.get('pinFails', { count: 0, until: 0 });
  const left = fails.until - Date.now();
  if (left > 0) return { ok: false, wait: Math.ceil(Math.min(left, WAIT_MS) / 1000) };
  if ((await hash(pin, info.salt, info.iterations)) === info.hash) {
    await settings.set('pinFails', { count: 0, until: 0 });
    return { ok: true, wait: 0 };
  }
  const count = fails.count + 1;
  const wait = count >= FREE_TRIES ? WAIT_MS : 0;
  await settings.set('pinFails', { count, until: wait ? Date.now() + wait : 0 });
  return { ok: false, wait: wait / 1000 };
}
