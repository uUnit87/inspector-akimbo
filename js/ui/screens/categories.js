// Finding categories: the standard list plus the user's own.
import { h } from '../dom.js';
import { icons } from '../icons.js';
import { topbar, page, iconBtn } from '../layout.js';
import { t } from '../../core/i18n.js';
import { customCategories, addCategory, removeCategory } from '../../services/data.js';
import { CATEGORIES } from '../../data/defaults.js';
import { field, textInput } from '../widgets.js';

export async function render(root) {
  const list = h('div.stack');
  const name = textInput('', { maxlength: '40', placeholder: 'Cargo Gear' });
  async function refresh() {
    const own = await customCategories();
    list.replaceChildren(
      ...own.map((c) => h('div.row.line', {}, [h('span.grow', { text: c }), h('button.btn.btn-icon', { 'aria-label': t('common.delete'), html: icons.trash, onclick: async () => { await removeCategory(c); refresh(); } })])),
      ...CATEGORIES.map((c) => h('div.row.line', {}, [h('span.grow', { text: c }), h('span.muted', { text: t('cat.standard') })])),
    );
  }
  root.append(topbar(t('cat.title'), { back: 'settings', actions: [] }), page([
    h('div.card', {}, [h('p', { text: t('cat.about') }), field(t('cat.name'), name), iconBtn(icons.plus, t('cat.add'), async () => {
      if (!name.value.trim()) return;
      await addCategory(name.value.trim());
      name.value = '';
      refresh();
    }, '.btn-primary')]),
    h('div.card', {}, [list]),
  ]));
  await refresh();
}
