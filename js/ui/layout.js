// Shared page chrome: top bar with optional back button.
import { h } from './dom.js';
import { icons } from './icons.js';
import { APP_VERSION } from '../core/version.js';
import { t } from '../core/i18n.js';
import { goBack } from '../core/router.js';

export function topbar(title, { back = null, actions = null } = {}) {
  const backBtn = back
    ? h('button.btn.btn-icon', { 'aria-label': t('common.back'), onclick: () => goBack(back), html: icons.back })
    : null;
  return h('header.topbar', {}, [backBtn, h('h1', { text: title }), ...(actions || [h('span.ver', { text: `v${APP_VERSION}` })])]);
}

export function page(children) {
  return h('main.page', {}, children);
}

export function iconBtn(icon, label, onclick, cls = '') {
  const b = h(`button.btn${cls}`, { onclick });
  b.innerHTML = icon;
  b.append(document.createTextNode(label));
  return b;
}
