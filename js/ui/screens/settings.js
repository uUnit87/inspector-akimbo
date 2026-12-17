import { h, toast } from '../dom.js';
import { topbar, page, iconBtn } from '../layout.js';
import { t, getLang, setLang } from '../../core/i18n.js';
import { settings } from '../../core/db.js';
import { rerender, go } from '../../core/router.js';
import { applyTheme } from '../theme.js';
import { icons } from '../icons.js';
import { seg } from '../widgets.js';
import { pinInfo } from '../../services/pin.js';
import { updateApp } from '../../services/updater.js';
import { log } from '../../core/logger.js';
import { APP_VERSION } from '../../core/version.js';

let open = null; // the screen shown now: after a long download never reload under another screen
export function destroy() { open = null; }

function updateCard() {
  const screen = {};
  open = screen;
  const status = h('p.muted', { text: t('upd.version', { v: APP_VERSION }), 'aria-live': 'polite' });
  const btn = iconBtn(icons.refresh, t('upd.button'), async () => {
    btn.disabled = true;
    status.textContent = t('upd.checking');
    try {
      const result = await updateApp(() => { status.textContent = t('upd.loading'); });
      log.info('update', `v${APP_VERSION}: ${result}`);
      if (result === 'ready') {
        if (open === screen) location.reload(); else toast(t('upd.restart'));
        return;
      }
      status.textContent = t('upd.latest', { v: APP_VERSION });
    } catch (e) {
      log.warn('update', e.message, e);
      status.textContent = t(e.code === 'download' ? 'upd.broken' : 'upd.offline');
    }
    btn.disabled = false;
  }, '.btn-block');
  return h('div.card', {}, [h('h2', { text: t('upd.title') }), status, btn]);
}

function tile(icon, title, hint, path) {
  return h('button.tile', { onclick: () => go(path) }, [h('div.ic', { html: icon }), h('div', {}, [h('b', { text: title }), h('span', { text: hint })])]);
}

export async function render(root) {
  const theme = await settings.get('theme', 'auto');
  const pin = await pinInfo();
  root.append(
    topbar(t('settings.title'), { back: 'home' }),
    page([
      tile(icons.ship, t('ship.list'), t('settings.shipsHint'), 'ships'),
      tile(icons.user, t('prof.title'), t('prof.hint'), 'profile'),
      tile(icons.archive, t('backup.title'), t('settings.backupHint'), 'backup'),
      tile(icons.lock, pin ? t('pin.change') : t('pin.turnOn'), pin ? t('pin.isOn') : t('pin.isOff'), 'pin/set'),
      pin && tile(icons.close, t('pin.turnOff'), t('pin.turnOffHint'), 'pin/off'),
      tile(icons.book, t('dict.title'), t('settings.dictHint'), 'dictionary'),
      tile(icons.book, t('tdict.title'), t('tdict.hint'), 'dictionary/translation'),
      tile(icons.tag, t('cat.title'), t('settings.catHint'), 'categories'),
      h('div.card', {}, [
        h('h2', { text: t('settings.lang') }),
        seg([['ru', 'Русский'], ['en', 'English']], getLang(), async (v) => { await setLang(v); rerender(); }),
      ]),
      h('div.card', {}, [
        h('h2', { text: t('settings.theme') }),
        seg([['auto', t('settings.themeAuto')], ['light', t('settings.themeLight')], ['dark', t('settings.themeDark')]], theme,
          async (v) => { await settings.set('theme', v); applyTheme(v); rerender(); }),
      ]),
      updateCard(),
      tile(icons.test, t('home.diag'), t('home.diagHint'), 'diagnostics'),
      tile(icons.log, t('home.log'), t('home.logHint'), 'log'),
    ].filter(Boolean)),
  );
}
