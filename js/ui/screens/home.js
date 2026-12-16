import { h } from '../dom.js';
import { icons } from '../icons.js';
import { topbar, page } from '../layout.js';
import { t } from '../../core/i18n.js';

function tile(icon, title, hint, route) {
  return h('button.tile', { onclick: () => (location.hash = `#/${route}`) }, [
    h('div.ic', { html: icon }),
    h('div', {}, [h('b', { text: title }), h('span', { text: hint })]),
  ]);
}

export function render(root) {
  root.append(
    topbar(t('app.title')),
    page([
      h('p.muted', { text: t('home.subtitle') }),
      tile(icons.test, t('home.diag'), t('home.diagHint'), 'diagnostics'),
      tile(icons.log, t('home.log'), t('home.logHint'), 'log'),
      tile(icons.settings, t('home.settings'), t('home.settingsHint'), 'settings'),
    ]),
  );
}
