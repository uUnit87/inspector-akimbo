// Term correction after recognition: "файр дампер" -> "fire damper". Built-in list + the user's own pairs.
import { settings } from '../../core/db.js';
import { GLOSSARY, PATTERNS } from '../../data/glossary.js';

const KEY = 'glossary'; // [{ from, to }]

export const userTerms = () => settings.get(KEY, []);

export async function addTerm(from, to) {
  const list = (await userTerms()).filter((x) => x.from.toLowerCase() !== from.toLowerCase());
  await settings.set(KEY, [{ from, to }, ...list]);
}

export async function removeTerm(from) {
  await settings.set(KEY, (await userTerms()).filter((x) => x.from !== from));
}

const CYRILLIC_ENDING = '(?:а|у|ом|ем|е|ы|и|ов|ам|ами|ах)?';

function toRegExp(from) {
  const body = from.trim().toLowerCase()
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    .replace(/[её]/g, '[её]')
    .replace(/[\s-]+/g, '[\\s-]+');
  const ending = /[а-яё]$/i.test(from.trim()) ? CYRILLIC_ENDING : '';
  return new RegExp(`(?<![\\p{L}\\p{N}])${body}${ending}(?![\\p{L}\\p{N}])`, 'giu');
}

const builtIn = GLOSSARY
  .flatMap(([to, ...variants]) => variants.map((from) => ({ from, to })))
  .sort((a, b) => b.from.length - a.from.length) // "fire dumper panel" before "fire dumper"
  .map((x) => ({ ...x, re: toRegExp(x.from) }))
  .concat(PATTERNS.map(([to, source]) => ({ to, re: new RegExp(`(?<![\\p{L}\\p{N}])${source}(?![\\p{L}\\p{N}])`, 'giu') })));

/** Pure function: easy to test. terms = user's pairs, they win over the built-in list. */
export function correct(text, terms = []) {
  const rules = [...terms.filter((x) => x.from?.trim()).map((x) => ({ ...x, re: toRegExp(x.from) })), ...builtIn];
  let out = text;
  for (const { re, to } of rules) {
    out = out.replace(re, (match, offset, whole) => {
      const sentenceStart = /(^|[.!?]\s*)$/.test(whole.slice(0, offset));
      return sentenceStart ? to[0].toUpperCase() + to.slice(1) : to;
    });
  }
  return out;
}
