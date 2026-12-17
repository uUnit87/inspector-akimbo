// Pure text work around the model: terms before, repair and doubt checks after. No model here: easy to test.
import { TERMS, AFTER, FILLERS } from '../../data/translate-terms.js';
import { hasRussian } from '../report/english.js';

const word = (src) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${src})(?![\\p{L}\\p{N}])`, 'giu');
const RULES = TERMS.map(([ru, en]) => ({ re: word(ru.replaceAll('~', '[а-яё]*')), en }));
const FIXES = AFTER.map(([src, to]) => [new RegExp(src, 'gi'), to]);

const FILLER = new RegExp(`(^|[,.]\\s*)(?:(?:${FILLERS})(?![\\p{L}])[,\\s]*)+`, 'giu');
// "Петли надо заменить на новые" -> "Надо заменить петли на новые": the model loses the object at the beginning.
const OBJECT_FIRST = /^([^,.]{2,40}?)\s+(надо|нужно|необходимо)\s+([а-яё]+ть(?:ся)?)(?![а-яё])/iu;

export { hasRussian };

/** The user's own pairs [{ from, to }] as rules: "талреп" also finds "талрепы", "талрепа". */
export const userRules = (pairs) => pairs.filter((p) => p.from?.trim() && p.to?.trim())
  .sort((a, b) => b.from.length - a.from.length)
  .map(({ from, to }) => ({
    en: to.trim(),
    re: word(from.trim().split(/[\s-]+/).map((w) => {
      const safe = w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/[её]/gi, '[её]');
      return /[а-яё]$/i.test(w) && w.length > 2 ? `${safe.replace(/(?:(?:ая|яя|о\[её\]|\[её\]\[её\]|ый|ий|ой|ые|ие)|\[её\]|[аиоуыэюяйь])$/i, '')}[а-яё]{0,3}` : safe;
    }).join('[\\s-]+')),
  }));

/** "Леера на баке" -> { text: "Guard rails на forecastle", terms: ["guard rails", "forecastle"] } */
export function prepare(sentence, own = []) {
  const simple = sentence.replace(FILLER, '$1').replace(OBJECT_FIRST, (_, what, need, verb) => `${need} ${verb} ${what[0].toLowerCase()}${what.slice(1)}`);
  const terms = new Set((sentence.match(/[a-z][a-z0-9]+(?:[ -][a-z0-9]+)*/gi) || []));
  let text = /\p{L}/u.test(simple) ? simple.trim() : sentence;
  for (const { re, en } of [...own, ...RULES]) {
    text = text.replace(re, () => { terms.add(en.replace(/[а-яё]+/gi, '').trim()); return en; });
  }
  terms.delete('');
  return { text: text[0].toUpperCase() + text.slice(1), terms: [...terms] };
}

/** Similarity 0..1 by common pieces: "oile water separator" ~ "oily water separator". */
function similar(a, b) {
  const match = (x, y) => {
    let len = 0; let i0 = 0; let j0 = 0;
    for (let i = 0; i < x.length; i++) for (let j = 0; j < y.length; j++) {
      let n = 0;
      while (x[i + n] && x[i + n] === y[j + n]) n++;
      if (n > len) { len = n; i0 = i; j0 = j; }
    }
    return len && len + match(x.slice(0, i0), y.slice(0, j0)) + match(x.slice(i0 + len), y.slice(j0 + len));
  };
  return (2 * match(a, b)) / (a.length + b.length);
}

/** Puts a garbled term right. Returns the text, or null if the term is not there. */
function repair(text, term) {
  const low = term.toLowerCase();
  if (text.toLowerCase().includes(low.replace(/s$/, ''))) return text;
  const words = [...text.matchAll(/[\p{L}\p{N}'-]+/gu)];
  const size = low.split(' ').length;
  let best = { r: 0 };
  for (let n = Math.max(1, size - 1); n <= size + 1; n++) {
    for (let i = 0; i + n <= words.length; i++) {
      const from = words[i].index;
      const to = words[i + n - 1].index + words[i + n - 1][0].length;
      const r = similar(text.slice(from, to).toLowerCase(), low);
      if (r > best.r) best = { r, from, to };
    }
  }
  return best.r >= 0.75 ? text.slice(0, best.from) + term + text.slice(best.to) : null;
}

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const numbers = (s) => (s.match(/\d+/g) || []).sort().join();
const NEGATIVE = /\b(not|no|none|never|without|missing|lack\w*|fail\w*|unable|absent|un\w+|in(?:active|complete|correct|operative)\w*)\b/i;

// Film-subtitle English that has no place in a report: a sign that the model did not understand the sentence.
const SPOKEN = /\b(?:he|him|his|she|her|i|me|my|gonna|gotta|wanna|hey|hello|guys?|okay|damn)\b/i;

/** What may be wrong: 'numbers' | 'side' | 'negation' | 'garbage' | 'meaning'. */
export function doubts(ru, en, terms = []) {
  const out = [];
  const known = `${ru} ${terms.join(' ')}`;
  const plain = (s) => terms.reduce((x, term) => (/\d/.test(term) ? x.replace(new RegExp(escape(term), 'gi'), '') : x), s); // "3rd Officer" is not a number
  if (numbers(plain(ru)) !== numbers(plain(en))) out.push('numbers');
  if ((/лев[а-яё]+ борт/i.test(ru) && !/\bport\b/i.test(en)) || (/прав[а-яё]+ борт/i.test(ru) && !/\bstarboard\b/i.test(en))) out.push('side');
  if (word('не|нет|без|отсутств[а-яё]*').test(ru) && !NEGATIVE.test(en)) out.push('negation');
  const names = en.replace(/[^\p{L}.]+/gu, ' ').split(' ').filter((w) => /^(?:[A-Z]\.){2,}$|^[A-Z]{2,}$/.test(w));
  if (SPOKEN.test(en) || names.some((w) => !known.toLowerCase().includes(w.toLowerCase()))) out.push('meaning');
  if (/[=♪_#]{2}|♪/.test(en) || hasRussian(en) || en.length > ru.length * 3 + 20) out.push('garbage');
  return out;
}

/** Chooses the variant that keeps all terms and passes the checks. -> { text, lost: [terms], doubts: [codes] } */
export function choose(ru, terms, variants) {
  let best = null;
  for (const v of variants) {
    let text = v.text;
    for (const [re, to] of FIXES) text = text.replace(re, to);
    const lost = [];
    for (const term of terms) { const r = repair(text, term); if (r === null) lost.push(term); else text = r; }
    for (const term of terms) if (term === term.toLowerCase()) text = text.replace(new RegExp(`\\b${escape(term)}`, 'gi'), term);
    if (text) text = text[0].toUpperCase() + text.slice(1);
    const found = doubts(ru, text, terms);
    const score = v.score - 2 * lost.length - 2 * found.length;
    if (!best || score > best.score) best = { score, text, lost, doubts: found };
  }
  return { text: best.text, lost: best.lost, doubts: best.doubts };
}

export const sentences = (text) => text.split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter(Boolean);
