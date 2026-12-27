// Words, lines and families of letters for the scripts that have no table of their own yet, from the study of types:
//   npx vite-node tools/import-script-texts.mjs <folder with types.json>
// Writes src/data/scriptTexts.json. `unsure`: nobody who reads the script has looked at the words yet; the app says so.
import fs from 'node:fs';
import { SCRIPT_BY_ID, scriptOf } from '../src/fontlab/engine/scripts.js';

const T = JSON.parse(fs.readFileSync(`${process.argv[2]}/types.json`, 'utf8')); const out = { words: {}, lines: {}, families: {} };
const key = (k) => ({ 'Hani:zh-Hans': 'Hani', 'Hani:zh-Hant': 'Hani:zh-Hant', 'Arab:fa': 'Arab:fa', 'Arab:ur': 'Arab:ur', 'Beng:as': 'Beng:as' }[k] || k);
const own = (script, text) => [...text].every((c) => { const s = scriptOf(c.codePointAt(0)); return s === script || !SCRIPT_BY_ID[s] || (['Hani', 'Hira', 'Kana'].includes(script) && ['Hani', 'Hira', 'Kana'].includes(s)); });
Object.entries(T.words).forEach(([k, v]) => { const script = k.split(':')[0]; const bad = v.words.filter(w => !own(script, w)); if (bad.length) throw new Error(`${k}: ${bad}`); out.words[key(k)] = { list: v.words.join(' '), ...(v.unsure && { unsure: 1 }) }; });
Object.entries(T.lines.rows).forEach(([k, v]) => { out.lines[key(k)] = v; });
Object.entries(T.families.rows).forEach(([k, rows]) => { out.families[k] = rows.filter(r => r.length > 1).map(r => r.join(' ')); });
fs.writeFileSync('src/data/scriptTexts.json', `${JSON.stringify(out, null, 1)}\n`); console.log(Object.keys(out.words).length, 'lists', fs.statSync('src/data/scriptTexts.json').size);
