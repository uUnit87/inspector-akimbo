// One inspection: its findings and the big "Add finding" button.
import { h } from '../dom.js';
import { icons } from '../icons.js';
import { topbar, page, iconBtn } from '../layout.js';
import { t } from '../../core/i18n.js';
import { go } from '../../core/router.js';
import { on } from '../../core/bus.js';
import { getInspection, getShip, listFindings, createFinding } from '../../services/data.js';
import * as queue from '../../services/voice/queue.js';
import { seg, sevPill, mediaUrls, formatDate } from '../widgets.js';
import { SEVERITIES } from '../../data/defaults.js';

let cleanup = [];
let sortBy = 'no'; // kept while the app is open
export function destroy() { cleanup.forEach((f) => f()); cleanup = []; }

export async function render(root, id) {
  const insp = await getInspection(id);
  if (!insp) { go('home', { replace: true }); return; }
  const ship = await getShip(insp.shipId);
  const list = h('div.stack');
  let media = null;

  async function row(f) {
    const voice = await queue.forFinding(f.id);
    const text = f.text.trim() || (voice.length ? '' : t('find.noText'));
    return h('button.finding', { onclick: () => go(`finding/${f.id}`) }, [
      f.media.length ? h('div.finding-pic', {}, [media.img(f.media[0].thumb), f.media.length > 1 && h('span.count', { text: f.media.length })]) : h('div.finding-pic.none', { html: icons.image }),
      h('div.grow', {}, [
        h('div.row.tight', {}, [h('b', { text: `№ ${f.no}` }), sevPill(f.severity),
          voice.length && h(`span.pill.${voice.some((v) => v.state === 'error') ? 'bad' : 'busy'}`, { text: voice.some((v) => v.state === 'error') ? t('find.voiceError') : t('find.recognising') })].filter(Boolean)),
        text && h('p.clamp', { text }),
        h('span.muted', { text: [f.location, f.category].filter(Boolean).join(' · ') }),
      ].filter(Boolean)),
    ]);
  }
  let turn = 0;
  async function refresh() {
    const mine = ++turn;
    const old = media;
    media = mediaUrls();
    const findings = await listFindings(id);
    if (sortBy === 'sev') findings.sort((a, b) => SEVERITIES.indexOf(b.severity) - SEVERITIES.indexOf(a.severity) || a.no - b.no);
    const rows = await Promise.all(findings.map(row));
    if (mine !== turn) return;
    list.replaceChildren(...(rows.length ? rows : [h('p.muted.center', { text: t('insp.empty') })]));
    sorter.hidden = findings.length < 2;
    old?.release();
  }

  const sorter = seg([['no', t('insp.byNumber')], ['sev', t('insp.bySeverity')]], sortBy, (v) => { sortBy = v; refresh(); });
  cleanup.push(on('voice', refresh), () => { turn++; media?.release(); });

  root.append(
    topbar(insp.name, { back: 'home', actions: [h('button.btn.btn-icon', { 'aria-label': t('common.edit'), html: icons.edit, onclick: () => go(`inspection-edit/${id}`) })] }),
    page([h('p.muted', { text: [ship?.name, formatDate(insp.startedAt)].filter(Boolean).join(' · ') }), sorter, list]),
    h('div.bottombar', {}, [h('div.row.nowrap', {}, [
      iconBtn(icons.report, t('rep.short'), () => go(`report/${id}`), '.btn-big'),
      iconBtn(icons.plus, t('find.add'), async () => go(`finding/${(await createFinding(id)).id}`), '.btn-primary.btn-big.grow'),
    ])]),
  );
  await refresh();
}
