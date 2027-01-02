// Builds src/data/languages.json, the characters each language needs, from Unicode CLDR's
// exemplar characters (package cldr-misc-full). Run: node tools/build-languages.mjs <cldr-misc-full folder>
//
// Output: { "<lang>": [base, auxiliary, punctuation and digits, sequences, English name, own name] }.
// The first three are plain strings of characters; sequences are clusters CLDR lists as one letter
// ("ক্ষ", "ch"). Names come from Node's ICU, which knows more of them than some browsers.

import fs from 'node:fs';
import path from 'node:path';
import { additionsFor } from './language-additions.mjs';
import { join, parseSet } from './exemplars.mjs';

const root = process.argv[2];
if (!root) { console.error('usage: node tools/build-languages.mjs <cldr-misc-full folder>'); process.exit(1); }
const main = path.join(root, 'main');

const out = {};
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
// the languages that package does not have, each with its source (made by gather-languages.mjs)
const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
Object.entries(JSON.parse(fs.readFileSync(path.join(here, 'languages-more.json'), 'utf8'))).forEach(([code, { row }]) => { out[code] ||= row; });
const dest = path.join(here, '..', 'src', 'data', 'languages.json');
fs.mkdirSync(path.dirname(dest), { recursive: true });
fs.writeFileSync(dest, JSON.stringify(out));
console.log(Object.keys(out).length, 'languages,', fs.statSync(dest).size, 'bytes');
