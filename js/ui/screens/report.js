// Report of one inspection: what must be checked first, then PDF, Word, Excel and the videos.
import { h, toast, downloadBlob } from '../dom.js';
import { icons } from '../icons.js';
import { topbar, page, iconBtn } from '../layout.js';
import { t } from '../../core/i18n.js';
import { log } from '../../core/logger.js';
import { go } from '../../core/router.js';
import { files } from '../../core/files.js';
import { on } from '../../core/bus.js';
import { getInspection } from '../../services/data.js';
import { makeZip } from '../../services/zip.js';
import { buildReport, ORDER } from '../../services/report/model.js';
import { hasRussian } from '../../services/report/english.js';
import * as queue from '../../services/voice/queue.js';
import * as drafts from '../../services/translate/drafts.js';
import { confirmDialog } from '../widgets.js';

let off = null;
export function destroy() { off?.(); off = null; }

// The report libraries are big: loaded only when a report is made.
const KINDS = {
  pdf: async (r, p) => (await import('../../services/report/pdf.js')).makePdf(r, p),
  docx: async (r, p) => (await import('../../services/report/docx.js')).makeDocx(r, p),
  xlsx: async (r, p) => (await import('../../services/report/xlsx.js')).makeXlsx(r, p),
};

export async function render(root, id) {
  const insp = await getInspection(id);
  if (!insp) { go('home', { replace: true }); return; }
  const checks = h('div.stack');
  const counts = h('div.row');
  const bar = h('div.progress', { hidden: true }, [h('div')]);
  const status = h('p.muted');
  let report = null;
  let unread = 0; // dictations not recognised yet

  const notice = (text, path) => h('button.notice', { onclick: () => go(path) }, [h('span', { html: icons.edit }), h('span.grow', { text })]);
  async function refresh() {
    report = await buildReport(id);
    unread = 0;
    const waiting = [];
    for (const f of report.findings) {
      const n = (await queue.forFinding(f.id)).length;
      unread += n;
      if (n) waiting.push(f);
    }
    counts.replaceChildren(h('b', { text: t('rep.total', { n: report.findings.length }) }),
      ...ORDER.filter((s) => report.counts[s]).map((s) => h(`span.pill.sev-${s}`, { text: `${t(`sev.${s}`)} ${report.counts[s]}` })));
    const unchecked = report.findings.filter((f) => f.state !== 'ok').length;
    const { ship, profile } = report;
    checks.replaceChildren(...[
      ...waiting.map((f) => notice(t('rep.voice', { n: f.no }), `finding/${f.id}`)),
      unchecked > 0 && notice(t('rep.check', { n: unchecked }), `translation/${id}`),
      hasRussian(insp.name) && notice(t('rep.name'), `inspection-edit/${id}`),
      hasRussian([ship.name, ship.flag, ship.type].join(' ')) && notice(t('rep.ship'), `ship/${ship.id}`),
      report.categories.some((c) => hasRussian(c.name)) && notice(t('rep.category'), 'categories'),
      hasRussian([profile.company, profile.name, profile.position].join(' ')) && notice(t('rep.profileRu'), 'profile'),
      !profile.name && notice(t('rep.profile'), 'profile'),
    ].filter(Boolean));
    videoBtn.hidden = !report.findings.some((f) => f.videos.length);
  }

  async function work(fn) {
    buttons.forEach((b) => { b.disabled = true; });
    bar.hidden = false;
    bar.firstChild.style.width = '0%';
    status.textContent = t('rep.making');
    try {
      const { blob, name } = await fn((p) => { bar.firstChild.style.width = `${Math.round(p * 100)}%`; });
      downloadBlob(blob, name);
      status.textContent = t('rep.done', { name, mb: Math.max(0.1, blob.size / 1048576).toFixed(1) });
    } catch (e) {
      log.error('report', e.message || String(e), e);
      toast(e.message || String(e), 'error');
      status.textContent = t('rep.failed');
    }
    bar.hidden = true;
    buttons.forEach((b) => { b.disabled = false; });
  }

  const make = (kind) => async () => {
    await refresh();
    const bad = report.findings.filter((f) => f.state !== 'ok').length;
    const question = [unread && t('rep.askVoice', { n: unread }), bad && t('rep.ask', { n: bad })].filter(Boolean).join(' ');
    if (question && !(await confirmDialog(question, t('rep.anyway')))) return;
    await work(async (p) => {
      const t0 = performance.now();
      const blob = await KINDS[kind](report, p);
      log.info('report', `${kind}: ${report.findings.length} findings, ${Math.round(blob.size / 1024)} KB, ${Math.round(performance.now() - t0)} ms`);
      return { blob, name: `${report.fileName}.${kind}` };
    });
  };
  const videos = () => work(async (p) => {
    const entries = [];
    for (const v of report.findings.flatMap((f) => f.videos)) {
      try { entries.push({ name: v.name, blob: await files.read(v.path) }); } catch (e) { log.warn('report', `video skipped: ${v.name}`, e); }
    }
    return { blob: await makeZip(entries, p), name: `${report.fileName}_videos.zip` };
  });

  const pdfBtn = iconBtn(icons.report, 'PDF', make('pdf'), '.btn-primary.btn-block.btn-big');
  const wordBtn = iconBtn(icons.log, 'Word', make('docx'), '.grow.btn-big');
  const excelBtn = iconBtn(icons.log, 'Excel', make('xlsx'), '.grow.btn-big');
  const videoBtn = iconBtn(icons.video, t('rep.videos'), videos, '.btn-block');
  const buttons = [pdfBtn, wordBtn, excelBtn, videoBtn];
  const offs = ['voice', 'draft'].map((name) => on(name, () => refresh().catch(() => {})));
  off = () => offs.forEach((f) => f());
  await refresh();
  drafts.run();
  root.append(topbar(t('rep.title'), { back: `inspection/${id}`, actions: [] }), page([
    h('div.card', {}, [h('h2', { text: insp.name }), h('p.muted', { text: `${report.ship.name} · ${report.date}` }), counts]),
    checks,
    h('div.card', {}, [h('p', { text: t('rep.about') }), pdfBtn, h('div.row.nowrap', {}, [wordBtn, excelBtn]), videoBtn, bar, status]),
  ]));
}
