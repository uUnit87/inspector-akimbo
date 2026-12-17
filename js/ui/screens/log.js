import { h, downloadBlob, toast } from '../dom.js';
import { icons } from '../icons.js';
import { topbar, page, iconBtn } from '../layout.js';
import { t } from '../../core/i18n.js';
import { log } from '../../core/logger.js';

export async function render(root) {
  const box = h('div.logbox');
  async function refresh() {
    const text = await log.exportText();
    const entries = await log.all();
    box.textContent = entries.length ? text : t('log.empty');
  }
  root.append(
    topbar(t('log.title'), { back: 'settings' }),
    page([
      h('div.row', {}, [
        iconBtn(icons.download, t('log.export'), async () => {
          const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
          downloadBlob(new Blob([await log.exportText()], { type: 'text/plain' }), `inspector-log-${stamp}.txt`);
        }, '.btn-primary'),
        iconBtn(icons.trash, t('log.clear'), async () => { await log.clear(); await refresh(); toast(t('common.saved')); }),
      ]),
      box,
    ]),
  );
  await refresh();
}
