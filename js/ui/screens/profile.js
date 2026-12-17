// Report profile: company, logo, name, position, signature. Saved while typing.
import { h, toast } from '../dom.js';
import { icons } from '../icons.js';
import { topbar, page, iconBtn } from '../layout.js';
import { t } from '../../core/i18n.js';
import { log } from '../../core/logger.js';
import { getProfile, patchProfile, setPicture, toPng } from '../../services/profile.js';
import { field, textInput, mediaUrls } from '../widgets.js';

let media = null;
export function destroy() { media?.release(); media = null; }

function fail(e) { log.error('profile', e.message || String(e), e); toast(e.message || String(e), 'error'); }

/** Drawing pad. Resolves a PNG cut to the ink, or null. */
function signDialog() {
  return new Promise((resolve) => {
    const canvas = h('canvas.sign');
    let ctx; let box = null; let last = null; let result = null;
    const point = (e) => { const r = canvas.getBoundingClientRect(); return [(e.clientX - r.left) * (canvas.width / r.width), (e.clientY - r.top) * (canvas.height / r.height)]; };
    function grow([x, y]) {
      box = box ? [Math.min(box[0], x), Math.min(box[1], y), Math.max(box[2], x), Math.max(box[3], y)] : [x, y, x, y];
    }
    function reset() {
      const r = canvas.getBoundingClientRect();
      canvas.width = Math.round(r.width * 2); canvas.height = Math.round(r.height * 2);
      ctx = canvas.getContext('2d');
      ctx.lineWidth = 6; ctx.lineCap = ctx.lineJoin = 'round'; ctx.strokeStyle = '#14275a';
      box = null;
    }
    canvas.onpointerdown = (e) => { try { canvas.setPointerCapture(e.pointerId); } catch { /* not a real pointer */ } last = point(e); grow(last); ctx.beginPath(); ctx.moveTo(...last); ctx.lineTo(...last); ctx.stroke(); };
    canvas.onpointermove = (e) => {
      if (!last) return;
      for (const ev of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) {
        const p = point(ev);
        ctx.beginPath(); ctx.moveTo(...last); ctx.lineTo(...p); ctx.stroke();
        last = p; grow(p);
      }
    };
    canvas.onpointerup = canvas.onpointercancel = () => { last = null; };
    const dlg = h('dialog.full.paper', {}, [
      h('p.sign-hint', { text: t('prof.signHint') }), canvas,
      h('div.full-bar', {}, [
        h('button.btn.btn-icon', { 'aria-label': t('common.cancel'), html: icons.close, onclick: () => dlg.close() }),
        h('button.btn.grow', { text: t('prof.clear'), onclick: reset }),
        h('button.btn.btn-primary.grow', { text: t('common.done'), onclick: async () => {
          if (!box) { dlg.close(); return; }
          const m = 8;
          const x = Math.max(0, box[0] - m); const y = Math.max(0, box[1] - m);
          const cut = new OffscreenCanvas(Math.ceil(box[2] - box[0] + 2 * m), Math.ceil(box[3] - box[1] + 2 * m));
          cut.getContext('2d').drawImage(canvas, -x, -y);
          result = await cut.convertToBlob({ type: 'image/png' });
          dlg.close();
        } }),
      ]),
    ]);
    const leave = () => dlg.close();
    window.addEventListener('hashchange', leave);
    dlg.addEventListener('close', () => { window.removeEventListener('hashchange', leave); dlg.remove(); resolve(result); });
    document.body.append(dlg);
    dlg.showModal();
    reset();
  });
}

export async function render(root) {
  media = mediaUrls();
  let profile = await getProfile();
  const input = (key, props) => {
    const el = textInput(profile[key], { maxlength: '80', ...props });
    el.addEventListener('input', () => patchProfile({ [key]: el.value.trim() }).catch(fail));
    return el;
  };

  function picture(kind, label, make) {
    const view = h('div.paper-box');
    const buttons = h('div.row');
    async function set(blob) {
      try { profile = await setPicture(kind, blob); } catch (e) { fail(e); }
      draw();
    }
    function draw() {
      view.hidden = !profile[kind];
      view.replaceChildren(...(profile[kind] ? [media.img(profile[kind])] : []));
      buttons.replaceChildren(
        iconBtn(profile[kind] ? icons.edit : icons.plus, profile[kind] ? t('prof.replace') : label, async () => { try { const b = await make(); if (b) await set(b); } catch (e) { fail(e); } }),
        ...(profile[kind] ? [iconBtn(icons.trash, t('common.delete'), () => set(null))] : []),
      );
    }
    draw();
    return [view, buttons];
  }
  const pickLogo = () => new Promise((resolve, reject) => {
    const el = h('input', { type: 'file', accept: 'image/*' });
    el.onchange = () => (el.files[0] ? toPng(el.files[0]).then(resolve, reject) : resolve(null));
    el.oncancel = () => resolve(null);
    el.click();
  });

  root.append(topbar(t('prof.title'), { back: 'settings', actions: [] }), page([
    h('p.muted', { text: t('prof.about') }),
    h('div.card', {}, [field(t('prof.company'), input('company', { placeholder: 'Ocean Shipping Ltd' })), ...picture('logo', t('prof.logoAdd'), pickLogo)]),
    h('div.card', {}, [
      field(t('prof.name'), input('name', { placeholder: 'John Smith' })),
      field(t('prof.position'), input('position', { placeholder: 'Chief Officer' })),
      ...picture('signature', t('prof.signAdd'), signDialog),
    ]),
  ]));
}
