// Splits Russian text into the pieces the model knows (sentencepiece unigram, best total score) and back.
const SPACE = '\u2581';
const UNK = 2;
export const EOS = 0;

export function createTokenizer({ source, target }) {
  const pieces = new Map(source.map(([p, id, score]) => [p, { id, score }]));
  let longest = 1; let lowest = 0;
  for (const [p, , score] of source) { longest = Math.max(longest, p.length); lowest = Math.min(lowest, score); }

  function encode(text) {
    const s = SPACE + text.normalize('NFKC').trim().replace(/\s+/g, SPACE);
    const best = [{ score: 0 }];
    for (let i = 0; i < s.length; i++) {
      for (let j = i + 1; j <= Math.min(s.length, i + longest); j++) {
        const p = pieces.get(s.slice(i, j)) || (j === i + 1 ? { id: UNK, score: lowest - 10 } : null);
        if (!p) continue;
        const score = best[i].score + p.score;
        if (!best[j] || score > best[j].score) best[j] = { score, from: i, id: p.id };
      }
    }
    const ids = [EOS];
    for (let i = s.length; i > 0; i = best[i].from) ids.unshift(best[i].id);
    return ids;
  }

  const decode = (ids) => ids.map((i) => target[i]).join('').replaceAll(SPACE, ' ').trim();
  return { encode, decode };
}
