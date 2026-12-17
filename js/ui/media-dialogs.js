// Full-screen windows: record a video, view a photo or video.
import { h } from './dom.js';
import { icons } from './icons.js';
import { iconBtn } from './layout.js';
import { t } from '../core/i18n.js';
import * as cam from '../services/camera.js';
import { confirmDialog, mediaUrls } from './widgets.js';

/** Camera window. Resolves the recorded Blob, or null when cancelled. Throws if the camera is not available. */
export async function videoDialog() {
  const view = h('video.full-media');
  const timer = h('span.pill', { text: `0 / ${cam.VIDEO_MAX_SECONDS}` });
  let stream = null, rec = null, result = null;
  const btn = iconBtn(icons.video, t('find.videoStart'), async () => {
    if (rec) { rec.stop(); return; }
    rec = cam.recordVideo(stream, (s) => { timer.textContent = `${Math.min(s, cam.VIDEO_MAX_SECONDS).toFixed(0)} / ${cam.VIDEO_MAX_SECONDS}`; });
    btn.lastChild.textContent = t('find.stop');
    btn.classList.add('btn-danger');
    const blob = await rec.done;
    if (dlg.open) { result = blob; dlg.close(); }
  }, '.btn-accent.grow.btn-big');
  const dlg = h('dialog.full', {}, [
    view,
    h('div.full-bar', {}, [h('button.btn.btn-icon', { 'aria-label': t('common.cancel'), html: icons.close, onclick: () => dlg.close() }), btn, timer]),
  ]);
  const closed = new Promise((resolve) => dlg.addEventListener('close', resolve));
  document.body.append(dlg);
  dlg.showModal();
  const leave = () => dlg.close(); // phone's Back button
  window.addEventListener('hashchange', leave);
  try {
    stream = await cam.openCameraStream(view, { audio: true });
    await closed;
    return result;
  } finally {
    window.removeEventListener('hashchange', leave);
    rec?.stop();
    cam.stopStream(stream);
    if (dlg.open) dlg.close();
    dlg.remove();
  }
}

/** Shows one photo or video. Resolves 'delete' when the user confirmed deleting it. */
export function viewMedia(m) {
  return new Promise((resolve) => {
    const media = mediaUrls();
    const dlg = h('dialog.full', {}, [
      m.type === 'video' ? media.video(m.video, '.full-media') : media.img(m.image, '.full-media'),
      h('div.full-bar', {}, [
        h('button.btn.btn-icon', { 'aria-label': t('common.back'), html: icons.close, onclick: () => dlg.close() }),
        h('span.grow'),
        iconBtn(icons.trash, t('common.delete'), async () => {
          if (await confirmDialog(t('find.mediaDeleteAsk'), t('common.delete'), { danger: true })) dlg.close('delete');
        }),
      ]),
    ]);
    const leave = () => dlg.close();
    window.addEventListener('hashchange', leave);
    dlg.addEventListener('close', () => {
      window.removeEventListener('hashchange', leave);
      media.release();
      dlg.remove();
      resolve(dlg.returnValue);
    });
    document.body.append(dlg);
    dlg.showModal();
  });
}
