// User's own corrections for dictation.
import { h, toast } from '../dom.js';
import { icons } from '../icons.js';
import { topbar, page, iconBtn } from '../layout.js';
import { t } from '../../core/i18n.js';
import { userTerms, addTerm, removeTerm, correct } from '../../services/voice/glossary.js';
import { GLOSSARY } from '../../data/glossary.js';
import { field, textInput } from '../widgets.js';

export async function render(root) {
  const list = h('div.stack');
  const from = textInput('', { placeholder: t('dict.fromHint'), maxlength: '60' });
  const to = textInput('', { placeholder: t('dict.toHint'), maxlength: '60' });
  const test = textInput('', { placeholder: t('dict.testHint') });
  const out = h('p.muted');
  const runTest = async () => { out.textContent = test.value ? correct(test.value, await userTerms()) : ''; };
  test.addEventListener('input', runTest);

  async function refresh() {
    const terms = await userTerms();
    list.replaceChildren(...(terms.length ? terms.map((x) => h('div.row.line', {}, [
      h('span.grow', { text: `${x.from} → ${x.to}` }),
      h('button.btn.btn-icon', { 'aria-label': t('common.delete'), html: icons.trash, onclick: async () => { await removeTerm(x.from); refresh(); } }),
    ])) : [h('p.muted', { text: t('dict.empty') })]));
    runTest();
  }
  async function add() {
    if (!from.value.trim() || !to.value.trim()) { toast(t('dict.needBoth'), 'error'); return; }
    await addTerm(from.value.trim(), to.value.trim());
    from.value = to.value = '';
    await refresh();
    toast(t('common.saved'));
  }

  root.append(topbar(t('dict.title'), { back: 'settings', actions: [] }), page([
    h('div.card', {}, [h('p', { text: t('dict.about') }), field(t('dict.from'), from), field(t('dict.to'), to), iconBtn(icons.plus, t('dict.add'), add, '.btn-primary')]),
    h('div.card', {}, [h('h2', { text: t('dict.mine') }), list]),
    h('div.card', {}, [h('h2', { text: t('dict.test') }), test, out]),
    h('details.card', {}, [h('summary', { text: t('dict.builtIn', { n: GLOSSARY.length }) }), ...GLOSSARY.map(([term, ...v]) => h('p', { text: `${v.join(', ')} → ${term}` }))]),
  ]));
  await refresh();
}
