// Update by the button in Settings. The browser downloads and checks the new version through the service worker (sw.js);
// if the download breaks, the installed version stays untouched.
import { APP_VERSION } from '../core/version.js';

const CHECK_MS = 30000;

/** Version already downloaded by the browser in the background, but not opened yet. */
async function downloaded() {
  const own = (await caches.keys()).map((k) => /^inspector-akimbo-(\d+\.\d+\.\d+)$/.exec(k)?.[1]).filter(Boolean);
  return own.length > 0 && !own.includes(APP_VERSION);
}

function finished(worker) {
  return new Promise((resolve, reject) => {
    const check = () => {
      if (worker.state === 'activated') resolve();
      else if (worker.state === 'redundant') reject(new Error('download broken'));
    };
    worker.addEventListener('statechange', check);
    check();
  });
}

/**
 * Returns 'latest' or 'ready' (reload the page to open the new version).
 * Throws an error with code 'offline' or 'download'.
 */
export async function updateApp(onDownload) {
  const fail = (code, e) => Object.assign(new Error(e?.message || code), { code });
  const reg = await navigator.serviceWorker?.getRegistration();
  if (!reg) throw fail('offline');
  if (!reg.installing && !reg.waiting) {
    let timer;
    try {
      await Promise.race([reg.update(), new Promise((_, no) => { timer = setTimeout(() => no(new Error('no answer from the server')), CHECK_MS); })]);
    } catch (e) {
      if (await downloaded()) return 'ready';
      throw fail('offline', e);
    } finally { clearTimeout(timer); }
  }
  const worker = reg.installing || reg.waiting;
  if (worker) {
    onDownload?.();
    try { await finished(worker); } catch (e) { throw fail('download', e); }
    return 'ready';
  }
  return (await downloaded()) ? 'ready' : 'latest';
}
