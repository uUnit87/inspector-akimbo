// Capability test: storage, photo, video 15 s, keyboard dictation, Whisper, translation.
import { h, toast, downloadBlob } from '../dom.js';
import { icons } from '../icons.js';
import { topbar, page, iconBtn } from '../layout.js';
import { t } from '../../core/i18n.js';
import { log } from '../../core/logger.js';
import { ensurePersistent, storageEstimate } from '../../core/storage.js';
import * as cam from '../../services/camera.js';
import { recordAudio, lastRecording, toPcm16k } from '../../services/voice/recorder.js';
import * as whisper from '../../services/voice/whisper.js';
import * as translator from '../../services/translate/translator.js';
import { TEST_PHRASES } from '../../data/translate-test.js';

let cleanup = [];
export function destroy() { cleanup.forEach((f) => f()); cleanup = []; }

const kb = (b) => Math.round(b.size / 1024);
const pill = (ok, text) => h(`span.pill.${ok ? 'ok' : 'bad'}`, { text });

function fail(source, e) {
  log.error(source, e.message || String(e), e);
  toast(e.message || String(e), 'error');
}

export async function render(root) {
  root.append(topbar(t('diag.title'), { back: 'settings' }), page([
    await storageCard(),
    photoCard(),
    videoCard(),
    keyboardCard(),
    await whisperCard(),
    await translateCard(),
  ]));
}

async function storageCard() {
  const p = await ensurePersistent();
  const est = await storageEstimate();
  return h('div.card', {}, [
    h('h2', { text: t('diag.storage') }),
    h('div.row', {}, [h('span.grow', { text: t('diag.persist') }), pill(p.persisted, p.persisted ? t('diag.on') : t('diag.off'))]),
    !p.persisted && h('p', { text: t('diag.persistNo') }),
    h('div.row', {}, [h('span.grow', { text: t('diag.isolation') }), pill(crossOriginIsolated, crossOriginIsolated ? t('diag.on') : t('diag.off'))]),
    est && h('p', { text: t('diag.space', { used: est.usageMB, quota: est.quotaMB }) }),
  ]);
}

function showPhoto(out, original, compressed) {
  const url = URL.createObjectURL(compressed);
  const img = h('img.thumb', { src: url });
  img.onload = () => {
    out.replaceChildren(img, h('p.muted', { text: t('diag.photoInfo', { src: kb(original), dst: kb(compressed), w: img.naturalWidth, h: img.naturalHeight }) }));
  };
  cleanup.push(() => URL.revokeObjectURL(url));
}

function photoCard() {
  const out = h('div');
  const vf = h('video.viewfinder', { hidden: true });
  let stream = null;
  const snapBtn = iconBtn(icons.camera, t('diag.snap'), async () => {
    try {
      const photo = await cam.snapPhoto(vf);
      showPhoto(out, photo, photo);
    } catch (e) { fail('camera', e); }
    cam.stopStream(stream); stream = null; vf.hidden = true; snapBtn.hidden = true;
  }, '.btn-accent.btn-block');
  snapBtn.hidden = true;
  cleanup.push(() => cam.stopStream(stream));

  return h('div.card', {}, [
    h('h2', { text: t('diag.photo') }),
    h('div.row', {}, [
      iconBtn(icons.camera, t('diag.photoNative'), async () => {
        try {
          const file = await cam.pickFromNativeCamera('image');
          if (file) showPhoto(out, file, await cam.compressPhoto(file));
        } catch (e) { fail('camera', e); }
      }, '.btn-primary'),
      iconBtn(icons.camera, t('diag.photoInApp'), async () => {
        try { stream = await cam.openCameraStream(vf); vf.hidden = false; snapBtn.hidden = false; } catch (e) { fail('camera', e); }
      }),
    ]),
    vf, snapBtn, out,
  ]);
}

function videoCard() {
  const out = h('div');
  const vf = h('video.viewfinder', { hidden: true });
  const timer = h('span.muted');
  let stream = null;
  let rec = null;
  const btn = iconBtn(icons.video, t('diag.videoStart'), async () => {
    if (rec) { rec.stop(); return; }
    try {
      stream = await cam.openCameraStream(vf, { audio: true });
      vf.hidden = false;
      rec = cam.recordVideo(stream, (s) => (timer.textContent = `${s.toFixed(1)} / ${cam.VIDEO_MAX_SECONDS} s`));
      btn.lastChild.textContent = t('diag.videoStop');
      const blob = await rec.done;
      cam.stopStream(stream); stream = null; rec = null; vf.hidden = true; timer.textContent = '';
      btn.lastChild.textContent = t('diag.videoStart');
      const dur = await cam.videoDuration(blob).catch(() => NaN);
      const frame = await cam.videoFrame(blob);
      const vurl = URL.createObjectURL(blob);
      const furl = URL.createObjectURL(frame);
      cleanup.push(() => { URL.revokeObjectURL(vurl); URL.revokeObjectURL(furl); });
      out.replaceChildren(
        h('video.thumb', { src: vurl, controls: true, playsInline: true }),
        h('p.muted', { text: t('diag.videoInfo', { kb: kb(blob), s: Number.isFinite(dur) ? dur.toFixed(1) : '?' }) }),
        h('img.thumb', { src: furl }),
      );
    } catch (e) {
      fail('video', e);
      cam.stopStream(stream); stream = null; rec = null; vf.hidden = true;
      btn.lastChild.textContent = t('diag.videoStart');
    }
  }, '.btn-primary');
  cleanup.push(() => { rec?.stop(); cam.stopStream(stream); });
  return h('div.card', {}, [h('h2', { text: t('diag.video') }), h('div.row', {}, [btn, timer]), vf, out]);
}

function keyboardCard() {
  return h('div.card', {}, [
    h('h2', { text: t('diag.keyboard') }),
    h('p', { text: t('diag.keyboardHint') }),
    h('textarea.input', { placeholder: t('diag.keyboardPh') }),
  ]);
}

async function whisperCard() {
  const card = h('div.card', {}, [h('h2', { text: t('diag.whisper') })]);
  if (!(await whisper.isEngineAvailable())) {
    card.append(h('p', { text: t('diag.whisperNotBuilt') }));
    return card;
  }

  const modelLine = h('span.pill');
  const bar = h('div.progress', { hidden: true }, [h('div')]);
  const status = h('p.muted');
  async function refreshModel() {
    const m = await whisper.modelInfo();
    modelLine.className = `pill ${m.installed ? 'ok' : 'warn'}`;
    modelLine.textContent = m.installed ? t('diag.modelOk', { mb: m.mb }) : t('diag.modelNone');
    recBtn.disabled = fileBtn.disabled = !m.installed;
  }

  const pick = iconBtn(icons.upload, t('diag.modelPick'), () => {
    const input = h('input', { type: 'file' });
    input.onchange = async () => {
      const f = input.files?.[0];
      if (!f) return;
      bar.hidden = false;
      try {
        await whisper.installModel(f, (p) => {
          bar.firstChild.style.width = `${Math.round(p * 100)}%`;
          status.textContent = t('diag.modelCopy', { p: Math.round(p * 100) });
        });
        status.textContent = '';
        toast(t('common.saved'));
      } catch (e) { fail('whisper', e); }
      bar.hidden = true;
      refreshModel();
    };
    input.click();
  });

  let lang = 'ru'; // also handles English terms inside Russian speech; 'auto' takes twice as long
  const langSeg = h('div.seg', {}, [['auto', t('diag.langAuto')], ['ru', 'RU'], ['en', 'EN']].map(([v, label]) => {
    const b = h(`button${v === lang ? '.on' : ''}`, { text: label, onclick: () => {
      lang = v; langSeg.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
    } });
    return b;
  }));

  let processing = false;
  const micSeg = h('div.seg', {}, [[false, t('diag.off')], [true, t('diag.on')]].map(([v, label]) => {
    const b = h(`button${v === processing ? '.on' : ''}`, { text: label, onclick: () => {
      processing = v; micSeg.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
    } });
    return b;
  }));

  const thrSeg = h('div.seg', {}, [...new Set([2, 4, 6, whisper.defaultThreads()])].sort((a, b) => a - b).map((v) => {
    const b = h(`button${v === whisper.defaultThreads() ? '.on' : ''}`, { text: String(v), onclick: () => {
      if (rec || recBtn.disabled) return; // not while recording or recognising
      whisper.setThreads(v); thrSeg.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
    } });
    return b;
  }));
  whisper.setThreads(whisper.defaultThreads());

  const result = h('textarea.input', { placeholder: t('diag.result') });
  const timing = h('p.muted');
  const recInfo = h('div.row', { hidden: true }, [h('span.rec-dot'), h('span.muted')]);
  async function recognize(pcm) {
    status.textContent = t('diag.transcribing');
    const { text, ms } = await whisper.transcribe(pcm, { lang });
    result.value = text;
    timing.textContent = t('diag.timing', { a: (pcm.length / 16000).toFixed(1), b: (ms / 1000).toFixed(1) });
  }

  // Troubleshooting: take the dictation out of the app, or feed it a file from the phone's voice recorder.
  const saveBtn = iconBtn(icons.download, t('diag.saveAudio'), () => {
    const blob = lastRecording();
    if (blob) downloadBlob(blob, `dictation-${Date.now()}.${blob.type.includes('mp4') ? 'm4a' : 'webm'}`);
  });
  saveBtn.hidden = true;
  const fileBtn = iconBtn(icons.upload, t('diag.audioFile'), () => {
    const input = h('input', { type: 'file', accept: 'audio/*' });
    input.onchange = async () => {
      const f = input.files?.[0];
      if (!f) return;
      fileBtn.disabled = recBtn.disabled = true;
      try { await recognize(await toPcm16k(f)); } catch (e) { fail('whisper', e); }
      status.textContent = '';
      fileBtn.disabled = recBtn.disabled = false;
    };
    input.click();
  });

  let rec = null;
  const recBtn = iconBtn(icons.mic, t('diag.record'), async () => {
    if (rec) { rec.stop(); return; }
    try {
      whisper.load().catch(() => {}); // warm up model while user speaks
      rec = await recordAudio((s) => (recInfo.lastChild.textContent = `${s.toFixed(1)} s`), { processing });
      recInfo.hidden = false;
      recBtn.lastChild.textContent = t('diag.stop');
      const pcm = await toPcm16k(await rec.done);
      rec = null; recInfo.hidden = true;
      recBtn.lastChild.textContent = t('diag.record');
      recBtn.disabled = true;
      saveBtn.hidden = false;
      await recognize(pcm);
    } catch (e) { fail('whisper', e); }
    rec = null; recInfo.hidden = true; status.textContent = '';
    recBtn.lastChild.textContent = t('diag.record');
    recBtn.disabled = false;
  }, '.btn-accent.btn-block');
  cleanup.push(() => rec?.stop());

  card.append(
    h('div.row', {}, [h('span.grow', { text: t('diag.model') }), modelLine]),
    h('p', { text: t('diag.modelHint') }),
    pick, bar,
    h('div.field', {}, [h('label', { text: t('diag.lang') }), langSeg]),
    h('div.field', {}, [h('label', { text: t('diag.micProcessing') }), micSeg]),
    h('div.field', {}, [h('label', { text: t('diag.threads') }), thrSeg]),
    recBtn, recInfo, status, result, timing, saveBtn, fileBtn,
  );
  await refreshModel();
  return card;
}

// Can the phone translate, how fast, and does the translator fit in memory next to Whisper?
async function translateCard() {
  const modelLine = h('span.pill');
  const bar = h('div.progress', { hidden: true }, [h('div')]);
  const status = h('p.muted');
  const out = h('div.stack');
  const own = h('textarea.input', { placeholder: t('tr.ownHint') });
  let busy = false;
  let stopped = false;

  async function refresh() {
    const m = await translator.modelInfo();
    modelLine.className = `pill ${m.installed ? 'ok' : 'warn'}`;
    modelLine.textContent = m.installed ? t('diag.modelOk', { mb: m.mb }) : t('diag.modelNone');
    testBtn.disabled = ownBtn.disabled = busy || !m.installed;
    pick.disabled = busy;
  }

  const row = (ru, r) => h('div', {}, [
    h('p.muted', { text: ru }),
    h('div', { text: r.text }),
    (r.lost.length || r.doubts.length) ? h('span.pill.warn', { text: t('tr.doubt', { w: [...r.lost, ...r.doubts.map((d) => t(`tr.${d}`))].join(', ') }) }) : null,
  ]);

  async function guarded(fn) {
    busy = true; await refresh();
    try { await fn(); } catch (e) { if (!stopped) fail('translate', e); status.textContent = ''; }
    busy = false; await refresh();
  }

  const pick = iconBtn(icons.upload, t('diag.modelPick'), () => {
    const input = h('input', { type: 'file' });
    input.onchange = () => {
      const f = input.files?.[0];
      if (!f) return;
      guarded(async () => {
        bar.hidden = false;
        try {
          await translator.installModel(f, (p) => {
            bar.firstChild.style.width = `${Math.round(p * 100)}%`;
            status.textContent = t('diag.modelCopy', { p: Math.round(p * 100) });
          });
          toast(t('common.saved'));
        } finally { bar.hidden = true; status.textContent = ''; }
      });
    };
    input.click();
  });

  const testBtn = iconBtn(icons.check, t('tr.test'), () => guarded(async () => {
    out.replaceChildren();
    const withWhisper = (await whisper.modelInfo()).installed;
    if (withWhisper) { status.textContent = t('tr.loadingWhisper'); await whisper.load(); }
    status.textContent = t('tr.loading');
    translator.terminate(); // measure a cold start
    const t0 = performance.now();
    await translator.load();
    const loadMs = performance.now() - t0;
    const times = [];
    for (const ru of TEST_PHRASES) {
      status.textContent = t('tr.progress', { n: times.length + 1, all: TEST_PHRASES.length });
      const r = await translator.translate(ru);
      times.push(r.ms);
      out.append(row(ru, r));
    }
    const s = (ms) => (ms / 1000).toFixed(1);
    const summary = t('tr.summary', {
      load: s(loadMs), avg: s(times.reduce((a, b) => a + b) / times.length), max: s(Math.max(...times)),
      w: withWhisper ? t('diag.on') : t('diag.off'),
    });
    status.textContent = summary;
    log.info('translate', `test: load ${Math.round(loadMs)} ms, phrases ${times.join(' ')} ms, whisper in memory: ${withWhisper}`);
  }), '.btn-primary.btn-block');

  const ownBtn = iconBtn(icons.edit, t('tr.own'), () => guarded(async () => {
    if (!own.value.trim()) return;
    status.textContent = t('tr.loading');
    const r = await translator.translate(own.value);
    status.textContent = `${(r.ms / 1000).toFixed(1)} s`;
    out.replaceChildren(row(own.value, r));
  }));

  cleanup.push(() => { stopped = true; translator.terminate(); });
  await refresh();
  return h('div.card', {}, [
    h('h2', { text: t('tr.title') }),
    h('div.row', {}, [h('span.grow', { text: t('diag.model') }), modelLine]),
    h('p', { text: t('tr.modelHint') }),
    pick, bar, testBtn, own, ownBtn, status, out,
  ]);
}
