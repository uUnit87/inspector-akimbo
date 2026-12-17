// Hash router: #/home, #/finding/<id> ...
// Each screen module exports: render(container, param) and optionally destroy() (may be async).
import { log } from './logger.js';

const routes = new Map();
let current = null;
let outlet = null;
let chain = Promise.resolve(); // renders go strictly one after another

export function registerRoute(name, loader) { routes.set(name, loader); }

export function go(path, { replace = false } = {}) {
  if (replace) location.replace(`#/${path}`);
  else location.hash = `#/${path}`;
}

// Return to the parent screen. Uses real history when the parent is the previous entry,
// so the phone's own Back button never has to be pressed twice.
export function goBack(parent) {
  const nav = window.navigation;
  const prev = nav?.entries?.()[nav.currentEntry.index - 1];
  // sameDocument: an entry from before a page reload would restart the whole app
  if (prev?.sameDocument && prev.url?.endsWith(`#/${parent}`)) history.back();
  else go(parent, { replace: true });
}

export function startRouter(container) {
  outlet = container;
  window.addEventListener('hashchange', rerender);
  return rerender();
}

export function rerender() {
  chain = chain.then(renderCurrent);
  return chain;
}

async function renderCurrent() {
  const [name, param] = (location.hash.replace(/^#\//, '') || 'home').split('/');
  const loader = routes.get(name) || routes.get('home');
  const view = document.createElement('div');
  try {
    await current?.destroy?.();
    current = null;
    const mod = await loader();
    current = mod;
    await mod.render(view, param);
  } catch (e) {
    log.error('router', `Failed to render ${name}`, e);
    view.textContent = `Error: ${e.message}`;
  }
  outlet.replaceChildren(view);
  window.scrollTo(0, 0);
}
