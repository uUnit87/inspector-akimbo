// User's own words: corrections for dictation (#/dictionary) and translations of terms (#/dictionary/translation).
import { h, toast } from '../dom.js';
import { icons } from '../icons.js';
import { topbar, page, iconBtn } from '../layout.js';
import { t } from '../../core/i18n.js';
import { userTerms, addTerm, removeTerm, correct } from '../../services/voice/glossary.js';
import { GLOSSARY } from '../../data/glossary.js';
import { TERMS } from '../../data/translate-terms.js';
import { translationTerms, addTranslation, removeTranslation } from '../../services/translate/dictionary.js';
import { hasRussian } from '../../services/report/english.js';
import { field, textInput } from '../widgets.js';

const DICTATION = {
  key: 'dict', all: userTerms, add: addTerm, remove: removeTerm,
  builtIn: GLOSSARY.map(([term, ...v]) => `${v.join(', ')} → ${term}`),
};
const TRANSLATION = {
  key: 'tdict', all: translationTerms, add: addTranslation, remove: removeTranslation,
  builtIn: [...new Set(TERMS.map(([, en]) => en).filter((en) => !hasRussian(en)))].sort((a, b) => a.localeCompare(b)),
};

export async function render(root, param) {
  const kind = param === 'translation' ? TRANSLATION : DICTATION;
  const isDictation = kind === DICTATION;
  const text = (name, v) => t(`${kind.key}.${name}`, v);
  const list = h('div.stack');
  const from = textInput('', { placeholder: text('fromHint'), maxlength: '60' });
  const to = textInput('', { placeholder: text('toHint'), maxlength: '60' });
  const test = textInput('', { placeholder: t('dict.testHint') });
  const out = h('p.muted');
  const runTest = async () => { out.textContent = test.value ? correct(test.value, await kind.all()) : ''; };
  test.addEventListener('input', runTest);

  async function refresh() {
    const terms = await kind.all();
    list.replaceChildren(...(terms.length ? terms.map((x) => h('div.row.line', {}, [
      h('span.grow', { text: `${x.from} → ${x.to}` }),
      h('button.btn.btn-icon', { 'aria-label': t('common.delete'), html: icons.trash, onclick: async () => { await kind.remove(x.from); refresh(); } }),
    ])) : [h('p.muted', { text: t('dict.empty') })]));
    runTest();
  }
  async function add() {
    if (!from.value.trim() || !to.value.trim()) { toast(t('dict.needBoth'), 'error'); return; }
    if (!isDictation && (!hasRussian(from.value) || hasRussian(to.value))) { toast(t('tdict.wrongWay'), 'error'); return; }
    await kind.add(from.value.trim(), to.value.trim());
    from.value = to.value = '';
    await refresh();
    toast(t('common.saved'));
  }

  root.append(topbar(text('title'), { back: 'settings', actions: [] }), page([
    h('div.card', {}, [h('p', { text: text('about') }), field(text('from'), from), field(text('to'), to), iconBtn(icons.plus, t('dict.add'), add, '.btn-primary')]),
    h('div.card', {}, [h('h2', { text: t('dict.mine') }), list]),
    isDictation && h('div.card', {}, [h('h2', { text: t('dict.test') }), test, out]),
    h('details.card', {}, [h('summary', { text: t('dict.builtIn', { n: kind.builtIn.length }) }), ...kind.builtIn.map((line) => h('p', { text: line }))]),
  ].filter(Boolean)));
  await refresh();
}
