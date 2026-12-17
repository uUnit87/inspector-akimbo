// List of ships: tap to make active, pencil to edit.
import { h } from '../dom.js';
import { icons } from '../icons.js';
import { topbar, page, iconBtn } from '../layout.js';
import { t } from '../../core/i18n.js';
import { go, goBack } from '../../core/router.js';
import { listShips, getActiveShip, setActiveShip } from '../../services/data.js';

export async function render(root) {
  const [ships, active] = [await listShips(), await getActiveShip()];
  root.append(topbar(t('ship.list'), { back: 'home', actions: [] }), page([
    ...ships.map((s) => h(`div.tile${s.id === active?.id ? '.selected' : ''}`, {}, [
      h('button.tile-main', { onclick: async () => { await setActiveShip(s.id); goBack('home'); } }, [
        h('div.ic', { html: s.id === active?.id ? icons.check : icons.ship }),
        h('div.grow', {}, [h('b', { text: s.name }), h('span', { text: [s.type, s.flag, s.imo && `IMO ${s.imo}`].filter(Boolean).join(' · ') })]),
      ]),
      h('button.btn.btn-icon', { 'aria-label': t('common.edit'), html: icons.edit, onclick: () => go(`ship/${s.id}`) }),
    ])),
    iconBtn(icons.plus, t('ship.add'), () => go('ship/new'), '.btn-primary.btn-block'),
  ]));
}
