// PIN pad and the lock over the whole app: at start and after 5 minutes in the background.
import { h } from './dom.js';
import { icons } from './icons.js';
import { t } from '../core/i18n.js';
import { pinInfo, checkPin } from '../services/pin.js';

const AWAY_MS = 5 * 60_000;
const KEY = 'unlockedAt'; // survives a page reload (update, camera), not closing the app
let locked = false;

/** PIN pad. onEnter(pin, say) gets the digits; say(text) shows a message. length = null: confirm with a button (new PIN). */
export function pinPad(title, length, onEnter) {
  let pin = '', busy = false;
  const dots = h('div.dots');
  const message = h('p.muted.center', { text: '\u00a0' });
  const ok = h('button.key', { 'aria-label': t('common.done'), html: icons.check, onclick: () => submit() });
  ok.style.visibility = length ? 'hidden' : 'visible';
  const say = (text) => { message.textContent = text || '\u00a0'; };
  function draw() { dots.replaceChildren(...Array.from({ length: length || Math.max(4, pin.length) }, (_, i) => h(`span${i < pin.length ? '.on' : ''}`))); }
  async function submit() {
    if (busy || (!length && pin.length < 4)) { if (!busy) say(t('pin.tooShort')); return; }
    busy = true;
    try { await onEnter(pin, say); } finally { pin = ''; busy = false; draw(); }
  }
  function press(d) {
    if (busy || pin.length >= (length || 8)) return;
    say('');
    pin += d;
    draw();
    if (length && pin.length === length) submit();
  }
  draw();
  const key = (d) => h('button.key', { text: d, onclick: () => press(d) });
  return h('div.pin', {}, [
    h('div.empty-ic', { html: icons.lock }), h('h2', { text: title }), dots, message,
    h('div.keys', {}, [...'123456789'].map(key).concat([
      ok, key('0'), h('button.key', { 'aria-label': t('common.delete'), html: icons.backspace, onclick: () => { if (!busy) { pin = pin.slice(0, -1); draw(); } } }),
    ])),
  ]);
}

const remember = () => sessionStorage.setItem(KEY, String(Date.now()));
const recently = () => Date.now() - Number(sessionStorage.getItem(KEY) || 0) < AWAY_MS;

async function lock() {
  if (locked) return;
  const info = await pinInfo();
  if (!info || locked) return;
  locked = true;
  sessionStorage.removeItem(KEY);
  const app = document.getElementById('app');
  app.hidden = true;
  document.querySelectorAll('dialog[open]').forEach((d) => d.close());
  await new Promise((resolve) => {
    const overlay = h('div.lock', {}, [pinPad(t('pin.enter'), info.length, async (pin, say) => {
      const { ok, wait } = await checkPin(pin);
      if (ok) { overlay.remove(); resolve(); } else say(wait ? t('pin.wait', { s: wait }) : t('pin.wrong'));
    })]);
    document.body.append(overlay);
  });
  app.hidden = false;
  locked = false;
  remember();
}

/** Resolves when the app may be shown. */
export async function startLock() {
  if (!recently()) await lock();
  document.addEventListener('visibilitychange', () => {
    if (locked) return;
    if (document.hidden) remember();
    else if (!recently()) lock();
  });
}
