// The Font Lab's words in English or Bangla (C-14). Strings are looked up by their English
// text, so a string with no Bangla yet simply stays English.

import { usePref } from './labPrefs';
import LAB from './i18n.bn';
import STUDIO from '../studio/strings.bn';

const BN = { ...LAB, ...STUDIO };

export const LANG_PREF = 'gsx.lang';
export const LANGS = [{ value: 'en', label: 'English' }, { value: 'bn', label: 'বাংলা' }];
const fill = (s, vars) => (vars ? s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] ?? m)) : s);

/** One string in a language; {name} parts are filled from `vars`. */
export const translate = (lang, s, vars) => fill(lang === 'bn' ? (BN[s] ?? s) : s, vars);

/** t(string, vars) for the chosen language, with t.lang. */
const makeT = (lang) => Object.assign((s, vars) => translate(lang, s, vars), { lang });
const cache = new Map();
export const useT = () => {
  const [lang] = usePref(LANG_PREF, 'en');
  if (!cache.has(lang)) cache.set(lang, makeT(lang));
  return cache.get(lang);
};
