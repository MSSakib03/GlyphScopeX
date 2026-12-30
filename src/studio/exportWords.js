// What changed since the last export, in words: for the Export window, and as lines for the font log.

import { getName } from '../fontlab/engine/tables/name';
import { sourceOf, setSource } from '../fontlab/engine/source';
import { glyphWord } from './glyphWords';
import { plural } from '../utils/utils';

/** Names in a row, the first few of a long list. */
export const some = (list, most = 12) => `${list.slice(0, most).join(', ')}${list.length > most ? ` and ${(list.length - most).toLocaleString()} more` : ''}`;
const isMaster = (w) => w.startsWith('in ');

/**
 * The difference (sinceExport.js) in groups: [{ id, label, list }], the letters by what was done to them.
 * A letter stands in one group only: drawn otherwise, else spaced otherwise (its width or the room at its sides), and so on.
 */
export const changeGroups = (p, { letters, other }) => {
  // (a letter that is only emptied or left out of downloads is there still; one that is gone is known by its name alone: uni0988 is ঈ)
  const goneWord = (name) => { const there = p.glyphs.find(g => g.name === name); const said = there && glyphWord(p, there); if (said && said !== name) return said; const m = /^uni([0-9A-F]{4})$/.exec(name) || /^u([0-9A-F]{5,6})$/.exec(name); return glyphWord(p, { name, unicodes: m ? [parseInt(m[1], 16)] : [] }); };
  const word = (l) => (l.now === null ? goneWord(l.name) : glyphWord(p, p.glyphs[l.now])); const of = (fn) => letters.filter(fn).map(word); const changed = (fn) => of(l => l.kind === 'changed' && fn(l.what));
  const masters = [...new Set(letters.flatMap(l => l.what.filter(isMaster)))]; const plain = (w) => w.find(x => !isMaster(x));
  const groups = [
    { id: 'new', label: 'Added', list: of(l => l.kind === 'new') },
    { id: 'gone', label: 'Taken out', list: of(l => l.kind === 'gone') },
    { id: 'drawing', label: 'Drawn otherwise', list: changed(w => plain(w) === 'drawing') },
    { id: 'width', label: 'Spaced otherwise', list: changed(w => plain(w) === 'width') },
    { id: 'code', label: 'Other character', list: changed(w => plain(w) === 'code') },
    { id: 'colour', label: 'Other colours', list: changed(w => plain(w) === 'colour') },
    ...masters.map(m => ({ id: m, label: `Changed ${m} only`, list: changed(w => !plain(w) && w.find(isMaster) === m) })),
    ...other.map(o => ({ id: o.part, label: o.part, list: o.part === 'Features' ? o.what.map(t => t || 'feature code') : o.what })),
  ];
  return groups.filter(x => x.list.length || other.some(o => o.part === x.id));
};
/** One sentence: "1 glyph added, 3 glyphs drawn otherwise, kerning, line spacing". */
export const changeLine = (groups) => {
  const count = { new: n => `${plural(n, 'glyph')} added`, gone: n => `${plural(n, 'glyph')} taken out`, drawing: n => `${plural(n, 'glyph')} drawn otherwise`, width: n => `${plural(n, 'glyph')} spaced otherwise`, code: n => `${plural(n, 'glyph')} for another character`, colour: n => `${plural(n, 'glyph')} in other colours` };
  return groups.map(g => (count[g.id] ? count[g.id](g.list.length) : g.id.startsWith('in ') ? `${plural(g.list.length, 'glyph')} changed ${g.id} only` : g.label.toLowerCase())).join(', ');
};

const pad = (n) => String(n).padStart(2, '0');
export const logDate = (at) => { const d = new Date(at); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
/** The difference as an entry of a font log: the version and the day, then a line for each kind of change. */
export const logEntry = (p, groups, at = Date.now()) => {
  const version = (getName(p.names, 5) || '').replace(/^Version\s+/i, '').split(';')[0].trim();
  return [`${version ? `${version} – ` : ''}${logDate(at)}`, ...groups.map(g => `- ${g.label}${g.list.length ? `: ${some(g.list, 60)}` : ''}`)].join('\n');
};
/** The font log with an entry on top, the newest first. */
export const withLogEntry = (p, entry) => { const was = (sourceOf(p).fontlog || '').trim(); return setSource(p, { fontlog: was ? `${entry}\n\n${was}\n` : `${entry}\n` }); };
