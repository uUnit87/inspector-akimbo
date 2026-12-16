// Camera: photos (native camera app or in-app viewfinder), video up to 15 s, frame extraction, compression.
import { log } from '../core/logger.js';

export const VIDEO_MAX_SECONDS = 15;
export const PHOTO_MAX_SIDE = 1600;
export const PHOTO_QUALITY = 0.85;

// --- Native camera app (best quality, Samsung camera opens) ---
export function pickFromNativeCamera(kind = 'image') {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = kind === 'image' ? 'image/*' : 'video/*';
    input.capture = 'environment';
    input.onchange = () => resolve(input.files?.[0] || null);
    input.oncancel = () => resolve(null);
    input.click();
  });
}

// --- Compress photo to max side 1600 px JPEG (keeps reports small) ---
export async function compressPhoto(blob, maxSide = PHOTO_MAX_SIDE, quality = PHOTO_QUALITY) {
  const bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' });
  const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * scale);
  const hgt = Math.round(bmp.height * scale);
  const canvas = new OffscreenCanvas(w, hgt);
  canvas.getContext('2d').drawImage(bmp, 0, 0, w, hgt);
  bmp.close();
  return canvas.convertToBlob({ type: 'image/jpeg', quality });
}

// --- In-app viewfinder ---
export async function openCameraStream(videoEl, { audio = false } = {}) {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
    audio,
  });
  videoEl.srcObject = stream;
  videoEl.muted = true;
  videoEl.playsInline = true;
  await videoEl.play();
  return stream;
}

export function stopStream(stream) {
  stream?.getTracks().forEach((t) => t.stop());
}

export async function snapPhoto(videoEl) {
  const canvas = new OffscreenCanvas(videoEl.videoWidth, videoEl.videoHeight);
  canvas.getContext('2d').drawImage(videoEl, 0, 0);
  const raw = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.92 });
  return compressPhoto(raw);
}

// Records video from an open stream; auto-stops at VIDEO_MAX_SECONDS.
// Returns { stop(), done: Promise<Blob> }
export function recordVideo(stream, onTick) {
  const mime = ['video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'].find((m) => MediaRecorder.isTypeSupported(m));
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 2_500_000 });
  const chunks = [];
  const started = performance.now();
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const timer = setInterval(() => {
    const s = (performance.now() - started) / 1000;
    onTick?.(s);
    if (s >= VIDEO_MAX_SECONDS) stop();
  }, 200);
  const done = new Promise((resolve, reject) => {
    rec.onstop = () => resolve(new Blob(chunks, { type: mime }));
    rec.onerror = (e) => reject(e.error || e);
  });
  function stop() {
    clearInterval(timer);
    if (rec.state !== 'inactive') rec.stop();
  }
  rec.start(500);
  log.info('camera', `video recording started, ${mime}`);
  return { stop, done };
}

// Frame for reports (reports never contain video itself).
export async function videoFrame(blob, atSeconds = 0.5) {
  const url = URL.createObjectURL(blob);
  try {
    const v = document.createElement('video');
    v.muted = true;
    v.playsInline = true;
    v.src = url;
    await new Promise((res, rej) => { v.onloadeddata = res; v.onerror = () => rej(new Error('Cannot decode video')); });
    v.currentTime = Math.min(atSeconds, (v.duration || 1) / 2);
    await new Promise((res) => { v.onseeked = res; });
    const canvas = new OffscreenCanvas(v.videoWidth, v.videoHeight);
    canvas.getContext('2d').drawImage(v, 0, 0);
    return compressPhoto(await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.92 }));
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function videoDuration(blob) {
  const url = URL.createObjectURL(blob);
  try {
    const v = document.createElement('video');
    v.src = url;
    await new Promise((res, rej) => { v.onloadedmetadata = res; v.onerror = rej; });
    return v.duration;
  } finally {
    URL.revokeObjectURL(url);
  }
}
