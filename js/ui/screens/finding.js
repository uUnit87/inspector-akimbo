// One finding. Everything is saved at once while the user types, speaks or takes photos: there is no Save button.
import { h, toast } from '../dom.js';
import { icons } from '../icons.js';
import { topbar, page, iconBtn } from '../layout.js';
import { t } from '../../core/i18n.js';
import { go, goBack } from '../../core/router.js';
import { on } from '../../core/bus.js';
import { log } from '../../core/logger.js';
import * as data from '../../services/data.js';
import * as cam from '../../services/camera.js';
import { recordAudio } from '../../services/voice/recorder.js';
import * as whisper from '../../services/voice/whisper.js';
import * as queue from '../../services/voice/queue.js';
import { SEVERITIES } from '../../data/defaults.js';
import { seg, field, textInput, select, confirmDialog, mediaUrls } from '../widgets.js';
import { hasRussian } from '../../services/report/english.js';
import { videoDialog, viewMedia } from '../media-dialogs.js';

let leave = null;
export async function destroy() { const f = leave; leave = null; await f?.(); }

function fail(source, e) {
  log.error(source, e.message || String(e), e);
  toast(e.name === 'NotAllowedError' ? t('find.noPermission') : e.message || String(e), 'error');
}

export async function render(root, id) {
  let finding = await data.getFinding(id);
  if (!finding) { go('home', { replace: true }); return; }
  const inspection = await data.getInspection(finding.inspectionId);
  const back = `inspection/${finding.inspectionId}`;
  let media = mediaUrls();
  let deleted = false;
  let lastSave = Promise.resolve();
  const save = (patch) => { lastSave = data.patchFinding(id, patch).catch((e) => fail('finding', e)); return lastSave; };

  // --- Photos and videos ---
  const strip = h('div.strip');
  function drawMedia() {
    const old = media;
    media = mediaUrls();
    strip.replaceChildren(...finding.media.map((m) => h('button.shot', { 'aria-label': t(`find.${m.type}`), onclick: () => open(m) }, [
      media.img(m.thumb), m.type === 'video' && h('span.play', { html: icons.video }),
    ])));
    strip.hidden = !finding.media.length;
    old.release();
  }
  async function open(m) {
    if ((await viewMedia(m)) === 'delete') { finding = (await data.removeMedia(id, m.id)) || finding; drawMedia(); }
  }
  async function addFiles(list, add) {
    for (const file of list) {
      const busy = h('div.shot.loading');
      strip.hidden = false;
      strip.append(busy);
      try {
        const saved = await add(id, file);
        if (saved) finding = saved;
      } catch (e) { fail('media', e); }
      drawMedia();
    }
  }
  const pickGallery = () => {
    const input = h('input', { type: 'file', accept: 'image/*', multiple: true });
    input.onchange = () => addFiles([...input.files], data.addPhoto);
    input.click();
  };

  // --- Dictation ---
  const text = h('textarea.input', { placeholder: t('find.textHint'), rows: '4' });
  text.value = finding.text;
  text.addEventListener('input', () => { save({ text: text.value }); drawEnglish(true); });
  const voiceLine = h('div.row.nowrap', { hidden: true });
  async function drawVoice() {
    const items = await queue.forFinding(id);
    const failed = items.some((v) => v.state === 'error');
    voiceLine.hidden = !items.length;
    if (!items.length) return;
    if (failed) voiceLine.replaceChildren(h('span.pill.bad', { text: t('find.voiceError') }), h('button.btn', { text: t('find.retry'), onclick: () => queue.retry(id) }));
    else if (!(await whisper.modelInfo()).installed) voiceLine.replaceChildren(h('span.pill.warn', { text: t('find.noModel') }), h('button.btn', { text: t('find.openTest'), onclick: () => go('diagnostics') }));
    else voiceLine.replaceChildren(h('span.spinner'), h('span.muted', { text: t('find.recognisingHint') }));
  }
  const off = on('voice', (e) => {
    if (e.findingId !== id) return;
    if (e.added) { text.value = queue.joinText(text.value, e.added); save({ text: text.value }); drawEnglish(true); }
    if (e.empty) toast(t('find.noSpeech'));
    drawVoice();
  });

  let rec = null;
  let starting = false;
  let recorded = Promise.resolve(); // the last dictation is safely in the queue
  const micLabel = h('span', { text: t('find.dictate') });
  const mic = h('button.mic', { onclick: toggleMic }, [h('span.mic-ic', { html: icons.mic }), micLabel]);
  async function toggleMic() {
    if (rec) { rec.stop(); return; }
    if (starting) return;
    starting = true;
    try {
      rec = await recordAudio((s) => { micLabel.textContent = t('find.recording', { s: Math.floor(s) }); });
      if (leave !== onLeave) { rec.stop(); rec = null; return; } // screen was closed while the phone asked for permission
      mic.classList.add('on');
      whisper.modelInfo().then((m) => m.installed && whisper.load()).catch(() => {}); // warm up while the user speaks
      const mine = rec;
      recorded = mine.done.then((blob) => (blob.size ? queue.enqueue(id, blob) : null)).catch((e) => fail('voice', e));
      mine.done.then(() => { rec = null; mic.classList.remove('on'); micLabel.textContent = t('find.dictate'); });
    } catch (e) { rec = null; fail('voice', e); } finally { starting = false; }
  }

  // --- Other fields ---
  const places = h('datalist', { id: 'places' }, (await data.knownLocations(inspection.shipId)).map((v) => h('option', { value: v })));
  const location = textInput(finding.location, { list: 'places', placeholder: t('find.locationHint') });
  location.addEventListener('input', () => { save({ location: location.value }); drawEnglish(true); });
  const categories = await data.listCategories();
  if (finding.category && !categories.includes(finding.category)) categories.push(finding.category); // deleted from the list later
  const category = select([['', '—'], ...categories.map((c) => [c, c])], finding.category, { onchange: () => save({ category: category.value }) });

  // --- English version for the report, only when something is written in Russian ---
  let checked = !!finding.enChecked;
  const textEn = h('textarea.input', { placeholder: t('en.textHint'), rows: '3' });
  textEn.value = finding.textEn || '';
  const locationEn = textInput(finding.locationEn || '', { placeholder: 'Main deck, port side' });
  const textEnField = field(t('en.text'), textEn);
  const locationEnField = field(t('en.location'), locationEn);
  const checkBtn = iconBtn(icons.check, '', () => { checked = !checked; save({ enChecked: checked }); drawEnglish(); }, '.btn-block');
  const english = h('div.card', {}, [h('h2', { text: t('en.title') }), textEnField, locationEnField, checkBtn]);
  function drawEnglish(changed = false) {
    if (changed) checked = false; // data.js does the same with the saved finding
    const needText = hasRussian(text.value);
    const needLocation = hasRussian(location.value);
    english.hidden = !needText && !needLocation;
    textEnField.hidden = !needText;
    locationEnField.hidden = !needLocation;
    checkBtn.disabled = (needText && !textEn.value.trim()) || (needLocation && !locationEn.value.trim());
    checkBtn.classList.toggle('btn-done', checked);
    checkBtn.lastChild.textContent = checked ? t('en.checked') : t('en.check');
  }
  textEn.addEventListener('input', () => { save({ textEn: textEn.value, enChecked: false }); drawEnglish(true); });
  locationEn.addEventListener('input', () => { save({ locationEn: locationEn.value, enChecked: false }); drawEnglish(true); });

  async function remove() {
    if (!(await confirmDialog(t('find.deleteAsk', { n: finding.no }), t('common.delete'), { danger: true }))) return;
    rec?.stop();
    await recorded;
    deleted = true;
    await data.deleteFinding(id);
    goBack(back);
  }
  async function next() {
    rec?.stop();
    await recorded;
    await lastSave;
    if (await data.isEmptyFinding(id)) { toast(t('find.emptyFirst')); return; }
    go(`finding/${(await data.createFinding(finding.inspectionId)).id}`, { replace: true });
  }

  async function onLeave() {
    off();
    rec?.stop(); // what was said is kept and recognised in the background
    await recorded;
    await lastSave;
    media.release();
    if (!deleted && await data.isEmptyFinding(id)) await data.deleteFinding(id);
  }
  leave = onLeave;

  root.append(
    topbar(`${t('find.title')} № ${finding.no}`, { back, actions: [h('button.btn.btn-icon', { 'aria-label': t('common.delete'), html: icons.trash, onclick: remove })] }),
    page([
      h('div.card', {}, [
        strip,
        h('div.trio', {}, [
          iconBtn(icons.camera, t('find.photo'), async () => { const f = await cam.pickFromNativeCamera('image'); if (f) addFiles([f], data.addPhoto); }, '.btn-primary'),
          iconBtn(icons.video, t('find.video'), async () => { try { const b = await videoDialog(); if (b) addFiles([b], data.addVideo); } catch (e) { fail('video', e); } }),
          iconBtn(icons.image, t('find.gallery'), pickGallery),
        ]),
      ]),
      h('div.card', {}, [mic, voiceLine, text]),
      h('div.card', {}, [
        field(t('find.location'), location), places,
        field(t('find.severity'), seg(SEVERITIES.map((s) => [s, t(`sev.${s}`)]), finding.severity, (v) => save({ severity: v }), '.seg-sev')),
        field(t('find.category'), category),
      ]),
      english,
    ]),
    h('div.bottombar', {}, [h('div.row', {}, [
      iconBtn(icons.check, t('common.done'), () => goBack(back), '.btn-primary.btn-big.grow'),
      iconBtn(icons.plus, t('find.next'), next, '.btn-big.grow'),
    ])]),
  );
  drawMedia();
  drawEnglish();
  await drawVoice();
}
