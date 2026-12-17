// Ship profile: create or edit.
import { h, toast } from '../dom.js';
import { icons } from '../icons.js';
import { topbar, page, iconBtn } from '../layout.js';
import { t } from '../../core/i18n.js';
import { goBack } from '../../core/router.js';
import { getShip, saveShip, deleteShip, countShipInspections, listShips } from '../../services/data.js';
import { SHIP_TYPES } from '../../data/defaults.js';
import { field, textInput, select, confirmDialog } from '../widgets.js';

export async function render(root, id) {
  const ship = id === 'new' ? null : await getShip(id);
  const first = !(await listShips()).length;
  const back = first ? 'home' : 'ships';
  const name = textInput(ship?.name, { maxlength: '60', autocapitalize: 'characters' });
  const imo = textInput(ship?.imo, { inputmode: 'numeric', maxlength: '7' });
  const flag = textInput(ship?.flag, { maxlength: '40' });
  const type = select([['', '—'], ...SHIP_TYPES.map((x) => [x, x])], ship?.type || '');

  async function save() {
    if (!name.value.trim()) { toast(t('ship.needName'), 'error'); name.focus(); return; }
    if (imo.value.trim() && !/^\d{7}$/.test(imo.value.trim())) { toast(t('ship.badImo'), 'error'); imo.focus(); return; }
    await saveShip({ ...ship, name: name.value.trim(), imo: imo.value.trim(), flag: flag.value.trim(), type: type.value });
    goBack(back);
  }
  async function remove() {
    const n = await countShipInspections(ship.id);
    if (n) { toast(t('ship.hasInspections', { n }), 'error'); return; }
    if (!(await confirmDialog(t('ship.deleteAsk', { name: ship.name }), t('common.delete'), { danger: true }))) return;
    await deleteShip(ship.id);
    goBack('ships');
  }

  root.append(topbar(ship ? ship.name : t('ship.add'), { back, actions: [] }), page([
    h('div.card', {}, [
      field(t('ship.name'), name), field(t('ship.type'), type), field(t('ship.flag'), flag), field(t('ship.imo'), imo),
    ]),
    iconBtn(icons.check, t('common.save'), save, '.btn-primary.btn-block.btn-big'),
    ship && iconBtn(icons.trash, t('common.delete'), remove, '.btn-block'),
  ].filter(Boolean)));
}
