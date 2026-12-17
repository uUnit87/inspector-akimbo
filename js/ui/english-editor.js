// English version of one finding: text, location, what to check, "Translate again", "Checked".
// Used on the finding screen and on the translation check screen.
import { h, toast } from './dom.js';
import { icons } from './icons.js';
import { iconBtn } from './layout.js';
import { field, textInput } from './widgets.js';
import { t } from '../core/i18n.js';
import { log } from '../core/logger.js';
import { on } from '../core/bus.js';
import { getFinding } from '../services/data.js';
import { hasRussian } from '../services/report/english.js';
import * as drafts from '../services/translate/drafts.js';
import { modelInfo } from '../services/translate/translator.js';

/** What the program is not sure about, in words for the user. */
export const doubtText = (d) => (d && (d.lost.length || d.doubts.length)
  ? t('tr.doubt', { w: [...d.lost, ...d.doubts.map((x) => t(`tr.${x}`))].join(', ') }) : '');

/**
 * save(patch) -> Promise, saves fields of the finding. onState(checked) is called after every change.
 * -> { nodes, source({ text, location }) when the Russian text changes, release() }
 */
export function englishEditor(finding, { save, onState }) {
  let checked = !!finding.enChecked;
  let draft = finding.enDraft || {};
  const src = { text: finding.text, location: finding.location };
  const textEn = h('textarea.input', { placeholder: t('en.textHint'), rows: '3' });
  const locationEn = textInput('', { placeholder: 'Main deck, port side' });
  const textField = field(t('en.text'), textEn);
  const locationField = field(t('en.location'), locationEn);
  const doubt = h('span.pill.warn', { hidden: true });
  const again = iconBtn(icons.refresh, t('en.translate'), translate, '.grow');
  const check = iconBtn(icons.check, '', () => { checked = !checked; save({ enChecked: checked }); draw(); }, '.grow');

  function fill(f) {
    if (document.activeElement !== textEn) textEn.value = f.textEn || '';
    if (document.activeElement !== locationEn) locationEn.value = f.locationEn || '';
    draft = f.enDraft || {};
    checked = !!f.enChecked;
  }
  function draw() {
    const needText = hasRussian(src.text);
    const needLocation = hasRussian(src.location);
    textField.hidden = !needText;
    locationField.hidden = !needLocation;
    const warn = [
      needText && draft.text?.from === src.text && draft.text.en === textEn.value && doubtText(draft.text),
      needLocation && draft.location?.from === src.location && draft.location.en === locationEn.value && doubtText(draft.location),
    ].filter(Boolean).join(' · ');
    doubt.textContent = warn;
    doubt.hidden = !warn || checked;
    check.disabled = (needText && !textEn.value.trim()) || (needLocation && !locationEn.value.trim());
    check.classList.toggle('btn-done', checked);
    check.lastChild.textContent = checked ? t('en.checked') : t('en.check');
    onState?.(checked, needText || needLocation);
  }
  async function translate() {
    again.disabled = true;
    again.lastChild.textContent = t('en.translating');
    try {
      await save({}); // everything typed so far is in the database
      await drafts.translateNow(finding.id);
    } catch (e) {
      log.error('translate', e.message || String(e), e);
      toast(t('en.failed'), 'error');
    }
    again.disabled = false;
    again.lastChild.textContent = t('en.translate');
  }
  const typed = (key, el) => el.addEventListener('input', () => { checked = false; save({ [key]: el.value, enChecked: false }); draw(); });
  typed('textEn', textEn);
  typed('locationEn', locationEn);

  const off = on('draft', async (e) => {
    if (e.findingId !== finding.id) return;
    const f = await getFinding(finding.id);
    if (f) { fill(f); draw(); }
  });
  modelInfo().then((m) => { again.hidden = !m.installed; });
  fill(finding);
  draw();
  return {
    nodes: [textField, locationField, doubt, h('div.row.nowrap', {}, [again, check])],
    source(next) { Object.assign(src, next); checked = false; draw(); }, // data.js clears the mark in the database
    release: off,
  };
}
