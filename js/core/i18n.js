// Interface language switch (RU/EN). Reports are always English.
// Usage: t('home.title'), t('diag.time', { s: 3.2 })
import { settings } from './db.js';
import ru from '../i18n/ru.js';
import en from '../i18n/en.js';

const DICTS = { ru, en };
let lang = 'ru';

export async function initI18n() {
  lang = await settings.get('lang', navigator.language?.startsWith('ru') ? 'ru' : 'en');
  document.documentElement.lang = lang;
}

export function getLang() { return lang; }

export async function setLang(next) {
  lang = DICTS[next] ? next : 'en';
  document.documentElement.lang = lang;
  await settings.set('lang', lang);
}

export function t(key, vars) {
  let s = DICTS[lang][key] ?? DICTS.en[key] ?? key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, v);
  return s;
}
