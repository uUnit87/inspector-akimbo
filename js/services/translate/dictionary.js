// The user's own translations of terms: "талреп" -> "turnbuckle". They win over the built-in list.
import { settings } from '../../core/db.js';

const KEY = 'translationTerms'; // [{ from, to }]

export const translationTerms = () => settings.get(KEY, []);

export async function addTranslation(from, to) {
  const list = (await translationTerms()).filter((x) => x.from.toLowerCase() !== from.toLowerCase());
  await settings.set(KEY, [{ from, to }, ...list]);
}

export async function removeTranslation(from) {
  await settings.set(KEY, (await translationTerms()).filter((x) => x.from !== from));
}
