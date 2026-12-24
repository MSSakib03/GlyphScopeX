// Builds src/data/languages.json, the characters each language needs, from Unicode CLDR's
// exemplar characters (package cldr-misc-full). Run: node tools/build-languages.mjs <cldr-misc-full folder>
//
// Output: { "<lang>": [base, auxiliary, punctuation and digits, sequences, English name, own name] }.
// The first three are plain strings of characters; sequences are clusters CLDR lists as one letter
// ("ক্ষ", "ch"). Names come from Node's ICU, which knows more of them than some browsers.

import fs from 'node:fs';
import path from 'node:path';
import { additionsFor } from './language-additions.mjs';

const root = process.argv[2];
if (!root) { console.error('usage: node tools/build-languages.mjs <cldr-misc-full folder>'); process.exit(1); }
const main = path.join(root, 'main');

/** Read a CLDR UnicodeSet like "[a b {ch} d-f \u0301]" into single characters and sequences. */
const parseSet = (src) => {
  const chars = new Set(); const seqs = new Set();
  if (!src) return { chars, seqs };
  let s = src.trim();
  if (s.startsWith('[') && s.endsWith(']')) s = s.slice(1, -1);
  const toks = []; // [kind, value]
  for (let i = 0; i < s.length;) {
    const c = s[i];
    if (c === ' ') { i++; continue; }
    if (c === '{') { const j = s.indexOf('}', i); toks.push(['seq', unescape(s.slice(i + 1, j))]); i = j + 1; continue; }
    if (c === '-' ) { toks.push(['dash']); i++; continue; }
    if (c === '\\') {
      if (s[i + 1] === 'u' && /^[0-9a-fA-F]{4}/.test(s.slice(i + 2))) { toks.push(['ch', String.fromCodePoint(parseInt(s.slice(i + 2, i + 6), 16))]); i += 6; continue; }
      if (s[i + 1] === 'U') { toks.push(['ch', String.fromCodePoint(parseInt(s.slice(i + 2, i + 10), 16))]); i += 10; continue; }
      if (s[i + 1] === 'x' && s[i + 2] === '{') { const j = s.indexOf('}', i); toks.push(['ch', String.fromCodePoint(parseInt(s.slice(i + 3, j), 16))]); i = j + 1; continue; }
      const cp = s.codePointAt(i + 1); toks.push(['ch', String.fromCodePoint(cp)]); i += 1 + (cp > 0xFFFF ? 2 : 1); continue;
    }
    const cp = s.codePointAt(i); toks.push(['ch', String.fromCodePoint(cp)]); i += cp > 0xFFFF ? 2 : 1;
  }
  for (let k = 0; k < toks.length; k++) {
    const [kind, v] = toks[k];
    if (kind === 'ch' && toks[k + 1]?.[0] === 'dash' && toks[k + 2]?.[0] === 'ch') {
      const a = v.codePointAt(0), b = toks[k + 2][1].codePointAt(0);
      for (let cp = a; cp <= b; cp++) chars.add(String.fromCodePoint(cp));
      k += 2; continue;
    }
    if (kind === 'ch') chars.add(v);
    else if (kind === 'seq') { if ([...v].length === 1) chars.add(v); else seqs.add(v); }
  }
  return { chars, seqs };
};
function unescape(t) { return t.replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/\\(.)/g, '$1'); }

const out = {};
const join = (set) => [...set].sort((a, b) => a.codePointAt(0) - b.codePointAt(0)).join('');
for (const loc of fs.readdirSync(main).sort()) {
  // Regional variants (en-GB) rarely add letters; keep a variant only where its letters differ.
  const file = path.join(main, loc, 'characters.json');
  if (!fs.existsSync(file)) continue;
  const ch = JSON.parse(fs.readFileSync(file, 'utf8')).main[loc].characters;
  const base = parseSet(ch.exemplarCharacters);
  if (!base.chars.size) continue;
  const aux = parseSet(ch.auxiliary);
  const punct = parseSet(ch.punctuation); const nums = parseSet(ch.numbers);
  const marks = new Set([...punct.chars, ...nums.chars]);
  const { letters, signs, seqs } = additionsFor(loc);
  for (const c of letters) { base.chars.add(c); aux.chars.delete(c); }
  for (const c of signs) { marks.add(c); aux.chars.delete(c); }
  const en = new Intl.DisplayNames(['en'], { type: 'language' }).of(loc);
  let own = '';
  try { own = new Intl.DisplayNames([loc], { type: 'language' }).of(loc); } catch { own = ''; }
  const row = [join(base.chars), join(aux.chars), join(marks), [...new Set([...base.seqs, ...aux.seqs, ...seqs])].join(' '), en === loc ? '' : en, own === loc || own === en ? '' : own];
  if (loc.includes('-')) {
    const parent = out[loc.split('-')[0]];
    if (parent && parent[0] === row[0]) continue;
  }
  out[loc] = row;
}
const dest = path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', 'src', 'data', 'languages.json');
fs.mkdirSync(path.dirname(dest), { recursive: true });
fs.writeFileSync(dest, JSON.stringify(out));
console.log(Object.keys(out).length, 'languages,', fs.statSync(dest).size, 'bytes');
