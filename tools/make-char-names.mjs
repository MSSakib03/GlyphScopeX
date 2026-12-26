// Makes src/editor/charNamesData.js: the names of the characters of the scripts the Studio knows
// well (scriptProfiles.js) and of the signs they share, packed small, for the search boxes.
// The full Unicode table (src/unicodeNamesData.js, 1.8 MB) is loaded only where a name is shown.
//   node node_modules/vite-node/vite-node.mjs tools/make-char-names.mjs
import fs from 'node:fs';
import { createNameLookup } from '../src/unicodeNames.js';
import { scriptOf } from '../src/fontlab/engine/scripts.js';
import { PROFILES } from '../src/fontlab/engine/scriptProfiles.js';

const nameOf = createNameLookup();
const WANTED = new Set(PROFILES.map(p => p.id).filter(id => id !== 'Hani'));
// signs every script shares: punctuation, accents, currency, arrows and a few shapes
const COMMON = [[0x20, 0x7E], [0xA0, 0xBF], [0xD7, 0xD7], [0xF7, 0xF7], [0x2B0, 0x36F], [0x2000, 0x206F], [0x20A0, 0x20C0], [0x2100, 0x2122], [0x2190, 0x2199], [0x2212, 0x2212], [0x25CC, 0x25CC], [0x3000, 0x303F], [0x30A0, 0x30FF]];
const wanted = (cp) => {
  if (COMMON.some(([a, b]) => cp >= a && cp <= b)) return true;
  if (cp > 0x30FF && !(cp >= 0x3130 && cp <= 0x318F) && !(cp >= 0xA640 && cp <= 0xA69F) && !(cp >= 0xAB70 && cp <= 0xABBF)) return false; // (presentation forms, full-width copies and syllable blocks are left to the big table)
  return WANTED.has(scriptOf(cp));
};
const rows = [];
for (let cp = 0x20; cp <= 0xFFFF; cp++) { const n = nameOf(cp.toString(16).toUpperCase().padStart(4, '0')); if (n && wanted(cp)) rows.push([cp, n.toLowerCase()]); }

// runs of neighbours whose names begin with the same word
const runs = [];
rows.forEach(([cp, name]) => {
  const first = name.split(' ')[0]; const rest = name.slice(first.length + 1); const last = runs[runs.length - 1];
  if (last && last.first === first && rest && cp - last.end <= 12) { for (let i = last.end + 1; i < cp; i++) last.names.push(''); last.names.push(rest); last.end = cp; } else runs.push({ start: cp, end: cp, first: rest ? first : '', names: [rest || name] });
});
let text = runs.map(r => `${r.start.toString(16)}:${r.first}:${r.names.join(',')}`).join('\n');
if (/[A-Z]/.test(text)) throw new Error('a capital in the names: the tokens need other signs');
// the phrases that come most often become one capital letter each
const tokens = [];
for (const T of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
  const seen = new Map();
  text.split('\n').forEach((line) => line.slice(line.indexOf(':', line.indexOf(':') + 1) + 1).split(',').forEach((name) => {
    const w = name.split(' ');
    for (let i = 0; i < w.length; i++) for (let j = i + 1; j <= Math.min(w.length, i + 4); j++) { const ph = w.slice(i, j).join(' ') + (j < w.length ? ' ' : ''); if (ph.length > 3 && !/[A-Z]/.test(ph)) seen.set(ph, (seen.get(ph) || 0) + 1); }
  }));
  const best = [...seen].map(([ph, n]) => [ph, n * (ph.length - 1) - ph.length - 1]).sort((a, b) => b[1] - a[1])[0];
  if (!best || best[1] < 40) break;
  tokens.push(best[0]); text = text.split('\n').map((line) => { const at = line.indexOf(':', line.indexOf(':') + 1) + 1; return line.slice(0, at) + line.slice(at).split(best[0]).join(T); }).join('\n');
}
const out = `// Names of the characters of the scripts the Studio knows well, and of the signs they share, packed small.\n// Made by tools/make-char-names.mjs from the Unicode names: do not edit by hand. ${rows.length.toLocaleString('en')} names.\n// A line: <first code point, hex>:<first word of every name>:<the rest of each name, in order; empty = no character>.\n// A capital letter stands for the phrase of that place in TOKENS.\nexport const TOKENS = ${JSON.stringify(tokens)};\nexport const NAMES = ${JSON.stringify(text)};\n`;
fs.writeFileSync(new URL('../src/editor/charNamesData.js', import.meta.url), out);
console.log(rows.length, 'names,', runs.length, 'runs,', out.length, 'bytes');
