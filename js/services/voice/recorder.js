// Microphone recording, and decoding to 16 kHz mono Float32Array (what Whisper needs).
import { log } from '../../core/logger.js';

export const MAX_DICTATION_SECONDS = 120;

// Last dictation, kept in memory only (until the next one or closing the app), for troubleshooting.
let last = null;
export const lastRecording = () => last;

/**
 * Records until stop() or MAX_DICTATION_SECONDS. Returns { stop(), done: Promise<Blob> }.
 * processing = the phone's call filters (echo/noise suppression, auto gain). They distort speech for Whisper, so off.
 */
export async function recordAudio(onTick, { processing = false } = {}) {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: processing, noiseSuppression: processing, autoGainControl: processing },
  });
  // A sleeping screen can cut the microphone off.
  const wake = await navigator.wakeLock?.request('screen').catch(() => null);
  const mime = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm'].find((m) => MediaRecorder.isTypeSupported(m));
  const rec = new MediaRecorder(stream, { mimeType: mime, audioBitsPerSecond: 128000 });
  const chunks = [];
  const started = performance.now();
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const timer = setInterval(() => {
    const s = (performance.now() - started) / 1000;
    onTick?.(s);
    if (s >= MAX_DICTATION_SECONDS) stop();
  }, 200);
  const done = new Promise((resolve) => {
    rec.onstop = () => {
      clearInterval(timer);
      stream.getTracks().forEach((t) => t.stop());
      wake?.release().catch(() => {});
      last = new Blob(chunks, { type: mime });
      resolve(last);
    };
  });
  function stop() {
    if (rec.state !== 'inactive') rec.stop();
  }
  rec.start(250);
  const s = stream.getAudioTracks()[0].getSettings(); // what the phone really applied
  log.info('voice', `recording started, ${mime}, ${s.sampleRate} Hz, echo=${s.echoCancellation} noise=${s.noiseSuppression} gain=${s.autoGainControl}`);
  return { stop, done };
}

// Peak and average loudness in dB: helps to spot a too quiet or clipped recording in the log.
function logLevel(pcm) {
  let peak = 0, sum = 0;
  for (const x of pcm) { peak = Math.max(peak, Math.abs(x)); sum += x * x; }
  const db = (v) => Math.round(20 * Math.log10(v + 1e-6));
  log.info('voice', `recorded ${(pcm.length / 16000).toFixed(1)} s, peak ${db(peak)} dB, average ${db(Math.sqrt(sum / (pcm.length || 1)))} dB`);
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
  const pcm = (await off.startRendering()).getChannelData(0);
  logLevel(pcm);
  return pcm;
}
