// Microphone recording -> 16 kHz mono Float32Array (what Whisper needs). Audio is never stored.
import { log } from '../../core/logger.js';

export const MAX_DICTATION_SECONDS = 120;

export async function startRecording(onTick) {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
  });
  const mime = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm'].find((m) => MediaRecorder.isTypeSupported(m));
  const rec = new MediaRecorder(stream, { mimeType: mime });
  const chunks = [];
  const started = performance.now();
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const timer = setInterval(() => {
    const s = (performance.now() - started) / 1000;
    onTick?.(s);
    if (s >= MAX_DICTATION_SECONDS) stop();
  }, 200);
  const done = new Promise((resolve, reject) => {
    rec.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      try { resolve(await toPcm16k(new Blob(chunks, { type: mime }))); } catch (e) { reject(e); }
    };
  });
  function stop() {
    clearInterval(timer);
    if (rec.state !== 'inactive') rec.stop();
  }
  rec.start(250);
  log.info('voice', `recording started, ${mime}`);
  return { stop, done };
}

// Decode + resample to 16 kHz mono via OfflineAudioContext.
export async function toPcm16k(blob) {
  const buf = await blob.arrayBuffer();
  const ctx = new AudioContext();
  const decoded = await ctx.decodeAudioData(buf);
  ctx.close();
  const length = Math.ceil(decoded.duration * 16000);
  const off = new OfflineAudioContext(1, length, 16000);
  const src = off.createBufferSource();
  src.buffer = decoded;
  src.connect(off.destination);
  src.start();
  const rendered = await off.startRendering();
  return rendered.getChannelData(0);
}
