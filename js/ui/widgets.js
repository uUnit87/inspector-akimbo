// Reusable pieces of screens: segmented switch, form field, confirm dialog, severity pill, photos from storage.
import { h } from './dom.js';
import { t, getLang } from '../core/i18n.js';
import { files } from '../core/files.js';

export function seg(options, current, onPick, cls = '') {
  const el = h(`div.seg${cls}`, {}, options.map(([value, label]) =>
    h(`button${value === current ? '.on' : ''}`, { type: 'button', text: label, 'data-v': String(value), onclick: (e) => {
      el.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === e.currentTarget));
      onPick(value);
    } })));
  return el;
}

export const field = (label, control) => h('div.field', {}, [h('label', { text: label }), control]);

export function textInput(value = '', props = {}) {
  const el = h('input.input', { type: 'text', autocomplete: 'off', ...props });
  el.value = value;
  return el;
}

export function select(options, value, props = {}) {
  const el = h('select.input', props, options.map(([v, label]) => h('option', { value: v, text: label })));
  el.value = value;
  return el;
}

/** Resolves true only when the user presses the confirming button. */
export function confirmDialog(text, okLabel, { danger = false } = {}) {
  return new Promise((resolve) => {
    const dlg = h('dialog.dialog', {}, [
      h('p', { text }),
      h('div.row', {}, [
        h('button.btn.grow', { text: t('common.cancel'), onclick: () => dlg.close('') }),
        h(`button.btn.grow.${danger ? 'btn-danger' : 'btn-primary'}`, { text: okLabel, onclick: () => dlg.close('ok') }),
      ]),
    ]);
    dlg.addEventListener('close', () => { dlg.remove(); resolve(dlg.returnValue === 'ok'); });
    document.body.append(dlg);
    dlg.showModal();
  });
}

export const sevPill = (sev) => h(`span.pill.sev-${sev}`, { text: t(`sev.${sev}`) });

export function formatDate(value, withTime = true) {
  return new Intl.DateTimeFormat(getLang() === 'ru' ? 'ru-RU' : 'en-GB',
    { day: 'numeric', month: 'short', year: 'numeric', ...(withTime && { hour: '2-digit', minute: '2-digit' }) }).format(new Date(value));
}

/** "2026-12-16T09:30" in the phone's local time, the format of <input type="datetime-local">. */
export function localStamp(d = new Date()) {
  return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

// Pictures from storage. A screen creates one set and calls release() in destroy().
export function mediaUrls() {
  const urls = [];
  let released = false;
  async function load(el, path) {
    try {
      const file = await files.read(path);
      if (released) return;
      const url = URL.createObjectURL(file);
      urls.push(url);
      el.src = url;
    } catch { el.classList.add('broken'); }
  }
  return {
    img(path, cls = '') { const el = h(`img${cls}`, { alt: '' }); load(el, path); return el; },
    video(path, cls = '') { const el = h(`video${cls}`, { controls: true, playsInline: true }); load(el, path); return el; },
    release() { released = true; urls.forEach((u) => URL.revokeObjectURL(u)); },
  };
}
