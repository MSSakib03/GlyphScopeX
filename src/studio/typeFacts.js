// What follows from a type, said in short for the wizard and for Info (W1): [name, words] each.

import { contrastText, modelOfType, typeById, typeScript } from '../fontlab/engine/fontTypes';
import { SCRIPT_BY_ID } from '../fontlab/engine/scripts';
import { controlLetters, linesOf, profileOf } from '../fontlab/engine/scriptProfiles';
import { brushById } from '../fontlab/engine/brushSet';
import { usualPenText } from './brushList';

/** The kind of font the chosen types ({ script: type }) make, going by script `s`; Latin beside another script does not say it for both. */
export const kindOfTypes = (all, s = 'Latn') => { const lead = s === 'Latn' ? Object.keys(all).find(x => x !== 'Latn') || s : s; return typeById(lead, all[lead])?.kind || 'text'; };

export const LICENCE_LINE = 'It is an open font. Use it for proportions and draw your own shapes; if you follow its outline closely, publish your font under the same licence and a different name.';
/** The pen of a type or a script in words, with the brush it is. */
export const penWords = (pen, contrast = null) => (contrast !== null && contrast < 1.3 && (pen.angle === null || pen.angle === undefined) ? `One thickness everywhere (the brush “${pen.brush === 'round' ? 'Round pen' : brushById(pen.brush)?.name}”)` : usualPenText(pen));
/** `info`: the model's entry (models.js modelInfo), or null while it is not known. */
export const typeFacts = (script, id, { region = 'zh-Hans', info = null, metrics = null } = {}) => {
  const type = typeById(script, id); if (!type) return []; const profile = profileOf(script === 'Kana' ? 'Kana' : script, id); const m = { ...SCRIPT_BY_ID[script].metrics, ...(type.metrics || {}), ...(metrics || {}) };
  const model = modelOfType(type, region); const size = info ? (info.dir ? 'comes in small parts, letter by letter' : `${Math.max(1, Math.round(info.bytes / 1024))} KB`) : '';
  return [
    ['Pen', penWords(profile.pen, type.contrast)], ['Strokes', contrastText(type)], ['Heights', `${Math.round(m.ascender)} above and ${Math.round(-m.descender)} below the line${m.headline ? `, headline at ${m.headline}` : ''}`],
    ['Guides', linesOf(profile, { ...m }).filter(l => l.id !== 'base').map(l => l.name).slice(0, 5).join(', ')], ['Draw first', controlLetters(typeScript(script), id).slice(0, 6).join(' ')],
    ['Behind the canvas', model ? `${info?.family || 'A pale letter of this type'}${size ? ` (${size})` : ''}` : type.note || 'There is no open font of this type: your device’s font stands behind, or a font of your own'],
  ];
};
/** What a model lacks of the languages a font is for, in words, or ''. */
export const lacksText = (info, langs, nameOf) => { const l = Object.entries(info?.lacks || {}).filter(([k]) => langs.includes(k)); return l.length ? l.map(([k, [n, some]]) => `${n.toLocaleString('en')} ${n === 1 ? 'letter' : 'letters'} of ${nameOf(k)} (${[...some].filter(c => c.trim()).slice(0, 8).join(' ')}${n > 8 ? ' …' : ''})`).join('; ') : ''; };
