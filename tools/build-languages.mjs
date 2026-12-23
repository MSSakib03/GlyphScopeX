// Builds src/data/languages.json, the characters each language needs, from Unicode CLDR's
// exemplar characters (package cldr-misc-full). Run: node tools/build-languages.mjs <cldr-misc-full folder>
//
// Output: { "<lang>": [base, auxiliary, punctuation and digits, sequences, English name, own name] }.
// The first three are plain strings of characters; sequences are clusters CLDR lists as one letter
// ("ক্ষ", "ch"). Names come from Node's ICU, which knows more of them than some browsers.

import fs from 'node:fs';
import path from 'node:path';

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

// Letters CLDR lists only as auxiliary though every text needs them, and dandas its lists leave out
const MAIN_TOO = {
  ur: '\u06BA\u0622\u0623\u0624\u0626\u06C2\u06D3\u064B\u064C\u064D\u064E\u064F\u0650\u0651\u0652\u0670', ug: '\u0626', hy: '\u0587',
  ks: '\u0626\u064E\u064F\u0650\u0654\u0655\u0656\u0657\u065F', sd: '\u0626', as: '\u09CE', mr: '\u0931',
  bho: 'अआइईउऊऋएऐओऔ', mai: 'अआइईउऊऋएऐओऔ', raj: 'आइईउऊऋएऐओऔ', bgc: '\u0902',
};
// Letters with a dot below that a language writes and its lists leave out
const SEQS_TOO = { hi: 'क़ ख़ ग़ ज़ ड़ ढ़ फ़', bho: 'ड़ ढ़', mai: 'ड़ ढ़', xnr: 'ड़ ढ़' };
const DANDA = new Set(['bho', 'brx', 'mai', 'pa', 'raj', 'sa', 'xnr']);
// Digits of the locale's own numbering system where the exemplar list has only 0-9
const DIGIT_ZERO = { sd: 0x660, lrc: 0x6F0, mzn: 0x6F0, 'pa-Arab': 0x6F0, ccp: 0x11136 };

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
  for (const c of MAIN_TOO[loc] || '') { base.chars.add(c); aux.chars.delete(c); }
  if (DANDA.has(loc)) { marks.add('\u0964'); marks.add('\u0965'); }
  if (DIGIT_ZERO[loc]) for (let i = 0; i < 10; i++) marks.add(String.fromCodePoint(DIGIT_ZERO[loc] + i));
  const en = new Intl.DisplayNames(['en'], { type: 'language' }).of(loc);
  let own = '';
  try { own = new Intl.DisplayNames([loc], { type: 'language' }).of(loc); } catch { own = ''; }
  const row = [join(base.chars), join(aux.chars), join(marks), [...new Set([...base.seqs, ...aux.seqs, ...(SEQS_TOO[loc]?.normalize('NFD').split(' ') || [])])].join(' '), en === loc ? '' : en, own === loc || own === en ? '' : own];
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
