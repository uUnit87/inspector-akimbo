// Hash router: #/home, #/diagnostics, #/log ...
// Each screen module exports: render(container, params) and optionally destroy().
import { log } from './logger.js';

const routes = new Map();
let current = null;
let outlet = null;

export function registerRoute(name, loader) { routes.set(name, loader); }

export function go(name) { location.hash = `#/${name}`; }

export function startRouter(container) {
  outlet = container;
  window.addEventListener('hashchange', renderCurrent);
  renderCurrent();
}

async function renderCurrent() {
  const name = location.hash.replace(/^#\//, '') || 'home';
  const loader = routes.get(name) || routes.get('home');
  try {
    current?.destroy?.();
    const mod = await loader();
    current = mod;
    outlet.replaceChildren();
    await mod.render(outlet);
    window.scrollTo(0, 0);
  } catch (e) {
    log.error('router', `Failed to render ${name}`, e);
    outlet.textContent = `Error: ${e.message}`;
  }
}

export function rerender() { renderCurrent(); }
