// App entry point: start services, register screens, start router.
import { installGlobalHandlers, log } from './core/logger.js';
import { initI18n } from './core/i18n.js';
import { settings } from './core/db.js';
import { ensurePersistent } from './core/storage.js';
import { registerRoute, startRouter } from './core/router.js';
import { applyTheme } from './ui/theme.js';
import { APP_VERSION } from './core/version.js';

// Screens are loaded on demand: one file per screen.
registerRoute('home', () => import('./ui/screens/home.js'));
registerRoute('diagnostics', () => import('./ui/screens/diagnostics.js'));
registerRoute('log', () => import('./ui/screens/log.js'));
registerRoute('settings', () => import('./ui/screens/settings.js'));

async function boot() {
  installGlobalHandlers();
  await initI18n();
  applyTheme(await settings.get('theme', 'auto'));
  ensurePersistent().catch((e) => log.error('storage', 'persist failed', e));
  log.info('app', `start v${APP_VERSION}, isolated=${self.crossOriginIsolated}`);
  startRouter(document.getElementById('app'));
}

boot().catch((e) => {
  document.getElementById('app').textContent = `Startup error: ${e.message}`;
  console.error(e);
});
