import { h } from '../dom.js';
import { topbar, page } from '../layout.js';
import { t, getLang, setLang } from '../../core/i18n.js';
import { settings } from '../../core/db.js';
import { rerender } from '../../core/router.js';
import { applyTheme } from '../theme.js';

function seg(options, current, onPick) {
  return h('div.seg', {}, options.map(([value, label]) =>
    h(`button${value === current ? '.on' : ''}`, { text: label, onclick: () => onPick(value) })));
}

export async function render(root) {
  const theme = await settings.get('theme', 'auto');
  root.append(
    topbar(t('settings.title'), { back: 'home' }),
    page([
      h('div.card', {}, [
        h('h2', { text: t('settings.lang') }),
        seg([['ru', 'Русский'], ['en', 'English']], getLang(), async (v) => { await setLang(v); rerender(); }),
      ]),
      h('div.card', {}, [
        h('h2', { text: t('settings.theme') }),
        seg([['auto', t('settings.themeAuto')], ['light', t('settings.themeLight')], ['dark', t('settings.themeDark')]], theme,
          async (v) => { await settings.set('theme', v); applyTheme(v); rerender(); }),
      ]),
    ]),
  );
}
