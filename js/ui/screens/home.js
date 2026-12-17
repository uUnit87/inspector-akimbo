// Home: active ship and its inspections.
import { h } from '../dom.js';
import { icons } from '../icons.js';
import { topbar, page, iconBtn } from '../layout.js';
import { t } from '../../core/i18n.js';
import { go } from '../../core/router.js';
import { getActiveShip, listInspections, listFindings } from '../../services/data.js';
import { daysSinceBackup } from '../../services/backup.js';
import { formatDate, sevPill } from '../widgets.js';
import { SEVERITIES } from '../../data/defaults.js';

async function card(inspection) {
  const findings = await listFindings(inspection.id);
  const counts = SEVERITIES.toReversed().map((s) => [s, findings.filter((f) => f.severity === s).length]).filter(([, n]) => n);
  return h('button.card.card-btn', { onclick: () => go(`inspection/${inspection.id}`) }, [
    h('h2', { text: inspection.name }),
    h('span.muted', { text: `${formatDate(inspection.startedAt)} · ${t('home.findings', { n: findings.length })}` }),
    counts.length && h('div.row.tight', {}, counts.map(([s, n]) => { const p = sevPill(s); p.append(` ${n}`); return p; })),
  ].filter(Boolean));
}

export async function render(root) {
  const ship = await getActiveShip();
  const actions = [h('button.btn.btn-icon', { 'aria-label': t('settings.title'), html: icons.settings, onclick: () => go('settings') })];
  root.append(topbar(t('app.title'), { actions }));

  if (!ship) {
    root.append(page([h('div.empty', {}, [
      h('div.empty-ic', { html: icons.ship }),
      h('h2', { text: t('home.welcome') }),
      h('p.muted', { text: t('home.welcomeHint') }),
      iconBtn(icons.plus, t('ship.add'), () => go('ship/new'), '.btn-primary'),
    ])]));
    return;
  }

  const days = await daysSinceBackup();
  const list = await Promise.all((await listInspections(ship.id)).map(card));
  root.append(page([
    h('button.tile', { onclick: () => go('ships') }, [
      h('div.ic', { html: icons.ship }),
      h('div.grow', {}, [h('b', { text: ship.name }), h('span', { text: [ship.type, ship.flag, ship.imo && `IMO ${ship.imo}`].filter(Boolean).join(' · ') || t('home.shipHint') })]),
      h('span.link', { text: t('home.change') }),
    ]),
    (days === null || days >= 7) && h('button.notice', { onclick: () => go('backup') }, [
      h('span.ic', { html: icons.archive }),
      h('span', { text: days === null ? t('home.noBackup') : t('home.oldBackup', { n: days }) }),
    ]),
    iconBtn(icons.plus, t('insp.new'), () => go('inspection-edit/new'), '.btn-primary.btn-block.btn-big'),
    list.length ? h('h3.section', { text: t('home.inspections') }) : h('p.muted.center', { text: t('home.empty') }),
    ...list,
  ].filter(Boolean)));
}
