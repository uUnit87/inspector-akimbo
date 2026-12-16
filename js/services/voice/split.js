// Cuts a long dictation into parts at the quietest moments. Whisper loses text on recordings over ~30 s
// and is faster on short ones. Input/output: 16 kHz mono Float32Array.
const FRAME = 320;            // 20 ms
const MIN_PART = 6 * 50;      // frames: do not cut earlier than 6 s
const MAX_PART = 18 * 50;     // frames: always cut before 18 s
const PAUSE = 15;             // frames: look for the quietest 0.3 s
const SILENCE = 0.004;        // -48 dB: a part that never gets louder has no speech (Whisper invents text there)

export function splitAtPauses(pcm) {
  const frames = Math.floor(pcm.length / FRAME);
  const level = new Float32Array(frames);
  for (let f = 0; f < frames; f++) {
    let sum = 0;
    for (let i = f * FRAME; i < (f + 1) * FRAME; i++) sum += pcm[i] * pcm[i];
    level[f] = Math.sqrt(sum / FRAME);
  }

  const parts = [];
  let start = 0;
  while (frames - start > MAX_PART) {
    let best = start + MAX_PART, bestSum = Infinity, sum = 0;
    for (let f = start + MIN_PART; f < start + MAX_PART; f++) {
      sum += level[f];
      if (f >= start + MIN_PART + PAUSE) sum -= level[f - PAUSE];
      if (f >= start + MIN_PART + PAUSE - 1 && sum < bestSum) { bestSum = sum; best = f - (PAUSE >> 1); }
    }
    parts.push([start, best]);
    start = best;
  }
  parts.push([start, frames]);

  return parts
    .filter(([a, b]) => level.subarray(a, b).some((v) => v > SILENCE))
    .map(([a, b]) => pcm.slice(a * FRAME, b === frames ? pcm.length : b * FRAME));
}
