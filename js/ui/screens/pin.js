// Turn the PIN on, change it or turn it off.
import { h, toast } from '../dom.js';
import { topbar, page } from '../layout.js';
import { t } from '../../core/i18n.js';
import { go, goBack } from '../../core/router.js';
import { pinInfo, checkPin, setPin, removePin } from '../../services/pin.js';
import { pinPad } from '../lock.js';
import { confirmDialog } from '../widgets.js';

export async function render(root, mode) {
  const box = h('div');
  const info = await pinInfo();

  const askNew = () => box.replaceChildren(pinPad(t('pin.new'), null, async (pin) => askAgain(pin)));
  const askAgain = (first) => box.replaceChildren(pinPad(t('pin.repeat'), first.length, async (pin) => {
    if (pin !== first) { toast(t('pin.mismatch'), 'error'); askNew(); return; }
    await setPin(pin);
    toast(t('pin.on'));
    if (await confirmDialog(t('pin.backupAsk'), t('backup.make'))) go('backup', { replace: true });
    else goBack('settings');
  }));
  const askOld = () => box.replaceChildren(pinPad(t('pin.current'), info.length, async (pin, say) => {
    const { ok, wait } = await checkPin(pin);
    if (!ok) { say(wait ? t('pin.wait', { s: wait }) : t('pin.wrong')); return; }
    if (mode === 'off') { await removePin(); toast(t('pin.offDone')); goBack('settings'); } else askNew();
  }));

  root.append(topbar(t('pin.title'), { back: 'settings', actions: [] }), page([box, h('p.muted.center', { text: t('pin.about') })]));
  if (info) askOld(); else askNew();
}
