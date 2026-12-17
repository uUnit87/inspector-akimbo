// Which text goes into the English report. Pure functions, no database.
export const hasRussian = (s) => /[а-яё]/i.test(s || '');

/**
 * -> { text, location, state }
 * state: 'ok' | 'draft' (English version not confirmed by the user) | 'missing' (still Russian in the report)
 */
export function englishOf(f) {
  let used = false;
  let missing = false;
  const pick = (original, english) => {
    if (!hasRussian(original)) return (original || '').trim();
    if (english?.trim()) { used = true; return english.trim(); }
    missing = true;
    return original.trim();
  };
  const text = pick(f.text, f.textEn);
  const location = pick(f.location, f.locationEn);
  return { text, location, state: missing ? 'missing' : used && !f.enChecked ? 'draft' : 'ok' };
}
