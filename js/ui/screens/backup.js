// Backup to a file and restore from it.
import { h, toast, downloadBlob } from '../dom.js';
import { icons } from '../icons.js';
import { topbar, page, iconBtn } from '../layout.js';
import { t } from '../../core/i18n.js';
import { log } from '../../core/logger.js';
import { settings } from '../../core/db.js';
import { createBackup, markBackedUp, openBackup, restoreBackup } from '../../services/backup.js';
import { confirmDialog, formatDate, localStamp } from '../widgets.js';

export async function render(root) {
  const bar = h('div.progress', { hidden: true }, [h('div')]);
  const status = h('p.muted');
  const last = h('p');
  const buttons = [];
  const showLast = async () => { const d = await settings.get('lastBackup'); last.textContent = d ? t('backup.last', { d: formatDate(d) }) : t('backup.never'); };
  const progress = (p) => { bar.firstChild.style.width = `${Math.round(p * 100)}%`; };

  async function busy(label, work) {
    buttons.forEach((b) => { b.disabled = true; });
    bar.hidden = false; progress(0); status.textContent = label;
    try { await work(); } catch (e) { log.error('backup', e.message, e); toast(e.message, 'error'); status.textContent = e.message; }
    bar.hidden = true;
    buttons.forEach((b) => { b.disabled = false; });
  }

  const make = iconBtn(icons.download, t('backup.make'), () => busy(t('backup.making'), async () => {
    const { blob, missing } = await createBackup(progress);
    downloadBlob(blob, `inspector-backup-${localStamp().replace('T', '-').replace(':', '')}.zip`);
    await markBackedUp();
    await showLast();
    status.textContent = `${t('backup.done', { mb: (blob.size / 1048576).toFixed(1) })}${missing ? ` ${t('backup.missing', { n: missing })}` : ''}`;
  }), '.btn-primary.btn-block.btn-big');

  const restore = iconBtn(icons.upload, t('backup.restore'), () => {
    const input = h('input', { type: 'file' });
    input.onchange = () => input.files[0] && busy(t('backup.checking'), async () => {
      const backup = await openBackup(input.files[0], progress);
      const { data } = backup;
      const ok = await confirmDialog(t('backup.restoreAsk', { d: formatDate(data.createdAt), i: data.inspections.length, f: data.findings.length }), t('backup.replace'), { danger: true });
      if (!ok) { status.textContent = ''; return; }
      status.textContent = t('backup.restoring');
      await restoreBackup(backup, progress);
      location.hash = '#/home';
      location.reload(); // start clean with the restored language, theme and queue
    });
    input.click();
  }, '.btn-block');
  buttons.push(make, restore);

  root.append(topbar(t('backup.title'), { back: 'settings', actions: [] }), page([
    h('div.card', {}, [last, h('p', { text: t('backup.about') }), make]),
    h('div.card', {}, [h('p', { text: t('backup.restoreAbout') }), restore]),
    bar, status,
  ]));
  await showLast();
}
