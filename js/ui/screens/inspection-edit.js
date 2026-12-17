// Inspection header: name, date and time, ship.
import { h, toast } from '../dom.js';
import { icons } from '../icons.js';
import { topbar, page, iconBtn } from '../layout.js';
import { t } from '../../core/i18n.js';
import { go, goBack } from '../../core/router.js';
import { getInspection, saveInspection, deleteInspection, listShips, getActiveShip, listFindings } from '../../services/data.js';
import { field, textInput, select, confirmDialog, localStamp } from '../widgets.js';

export async function render(root, id) {
  const ships = await listShips();
  if (!ships.length) { go('ship/new', { replace: true }); return; }
  const insp = id === 'new' ? null : await getInspection(id);
  if (!insp && id !== 'new') { go('home', { replace: true }); return; }
  const back = insp ? `inspection/${insp.id}` : 'home';
  const name = textInput(insp?.name ?? t('insp.defaultName'), { maxlength: '80' });
  const date = h('input.input', { type: 'datetime-local' });
  date.value = insp?.startedAt ?? localStamp();
  const ship = select(ships.map((s) => [s.id, s.name]), insp?.shipId ?? (await getActiveShip()).id);

  async function save() {
    if (!name.value.trim()) { toast(t('insp.needName'), 'error'); name.focus(); return; }
    if (!date.value) { toast(t('insp.needDate'), 'error'); return; }
    const saved = await saveInspection({ ...insp, name: name.value.trim(), startedAt: date.value, shipId: ship.value });
    if (insp) goBack(back); else go(`inspection/${saved.id}`, { replace: true });
  }
  async function remove() {
    const n = (await listFindings(insp.id)).length;
    if (!(await confirmDialog(t('insp.deleteAsk', { name: insp.name, n }), t('common.delete'), { danger: true }))) return;
    await deleteInspection(insp.id);
    go('home', { replace: true });
  }

  root.append(topbar(insp ? t('insp.edit') : t('insp.new'), { back, actions: [] }), page([
    h('div.card', {}, [field(t('insp.name'), name), field(t('insp.date'), date), field(t('insp.ship'), ship)]),
    iconBtn(icons.check, insp ? t('common.save') : t('insp.start'), save, '.btn-primary.btn-block.btn-big'),
    insp && iconBtn(icons.trash, t('insp.delete'), remove, '.btn-block'),
  ].filter(Boolean)));
}
