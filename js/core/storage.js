// Persistent storage: asks Chrome not to evict our data under storage pressure.
import { log } from './logger.js';

export async function ensurePersistent() {
  if (!navigator.storage?.persist) return { supported: false, persisted: false };
  let persisted = await navigator.storage.persisted();
  if (!persisted) persisted = await navigator.storage.persist();
  log.info('storage', `persistent=${persisted}`);
  return { supported: true, persisted };
}

export async function storageEstimate() {
  if (!navigator.storage?.estimate) return null;
  const { usage = 0, quota = 0 } = await navigator.storage.estimate();
  return { usageMB: Math.round(usage / 1048576), quotaMB: Math.round(quota / 1048576) };
}
