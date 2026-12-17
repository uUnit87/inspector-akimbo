// Translation check of one inspection: Russian above, English below, correct in place, press "Checked".
import { h } from '../dom.js';
import { icons } from '../icons.js';
import { topbar, page } from '../layout.js';
import { t } from '../../core/i18n.js';
import { go } from '../../core/router.js';
import { log } from '../../core/logger.js';
import * as data from '../../services/data.js';
import { hasRussian } from '../../services/report/english.js';
import * as drafts from '../../services/translate/drafts.js';
import { modelInfo } from '../../services/translate/translator.js';
import { englishEditor } from '../english-editor.js';
import { sevPill } from '../widgets.js';

let editors = [];
let saving = Promise.resolve();
export async function destroy() { editors.forEach((e) => e.release()); editors = []; await saving; }

// Places where a mistake is dangerous: numbers, side of the ship, negation.
const RISKY = /(\d+(?:[.,]\d+)*|(?:лев|прав)[а-яё]+ борт[а-яё]*|(?<![а-яё])(?:не|нет|без)(?![а-яё]))/gi;
const marked = (s) => s.split(RISKY).map((part, i) => (i % 2 ? h('mark', { text: part }) : part));

export async function render(root, id) {
  const insp = await data.getInspection(id);
  if (!insp) { go('home', { replace: true }); return; }
  const all = (await data.listFindings(id)).filter((f) => hasRussian(f.text) || hasRussian(f.location));
  const done = new Map(all.map((f) => [f.id, !!f.enChecked]));
  const count = h('b');
  const bar = h('div.progress', {}, [h('div')]);
  const drawCount = () => {
    const n = [...done.values()].filter(Boolean).length;
    count.textContent = t('tc.count', { n, all: all.length });
    bar.firstChild.style.width = `${all.length ? (n / all.length) * 100 : 0}%`;
  };
  const save = (f) => (patch) => {
    saving = saving.then(() => data.patchFinding(f.id, patch)).catch((e) => log.error('translation', e.message, e));
    return saving;
  };
  const cards = all.sort((a, b) => !!a.enChecked - !!b.enChecked || a.no - b.no).map((f) => {
    const card = h('div.card');
    const editor = englishEditor(f, { save: save(f), onState: (checked) => { done.set(f.id, checked); card.classList.toggle('is-checked', checked); drawCount(); } });
    editors.push(editor);
    card.append(
      h('button.tc-head', { onclick: () => go(`finding/${f.id}`) }, [h('b', { text: `№ ${f.no}` }), sevPill(f.severity), h('span.grow'), h('span.tc-edit', { html: icons.edit })]),
      h('p.tc-ru', {}, marked(f.text)),
      f.location && h('p.muted', {}, marked(f.location)),
      ...editor.nodes,
    );
    return card;
  });
  const model = (await modelInfo()).installed;
  root.append(topbar(t('tc.title'), { back: `report/${id}`, actions: [] }), page([
    h('div.card', {}, [count, bar, h('p.muted', { text: t(all.length ? 'tc.about' : 'tc.none') })]),
    !model && all.length > 0 && h('button.notice', { onclick: () => go('diagnostics') }, [h('span', { html: icons.download }), h('span.grow', { text: t('tc.noModel') })]),
    ...cards,
  ].filter(Boolean)));
  drawCount();
  drafts.run();
}
