// A picture of every type for the cards of the wizard: one word, set in the type's model and kept as an outline, so that the cards
// show at once and no font is fetched for them. Writes src/data/typeCards/<script>.json.
//   npx vite-node tools/type-cards.mjs

import fs from 'node:fs';
import wawoff2 from 'wawoff2';
import { shapeToPath } from '../src/utils/hb.js';
import { TYPES, modelOfType } from '../src/fontlab/engine/fontTypes.js';

const files = JSON.parse(fs.readFileSync('src/data/modelFiles.json', 'utf8')); const dir = 'src/data/typeCards'; fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
const WORDS = { Latn: 'Hamburg', Cyrl: 'Привет', Grek: 'Καλημέρα', Armn: 'հայերեն', Geor: 'ქართული', Hebr: 'שלום', Arab: 'نص حكيم', Deva: 'हिन्दी', Beng: 'বাংলা', Guru: 'ਪੰਜਾਬੀ', Gujr: 'ગુજરાતી', Orya: 'ଓଡ଼ିଆ', Taml: 'தமிழ்', Telu: 'తెలుగు', Knda: 'ಕನ್ನಡ', Mlym: 'മലയാളം', Sinh: 'සිංහල', Thai: 'ภาษาไทย', Laoo: 'ພາສາລາວ', Khmr: 'ខ្មែរ', Mymr: 'မြန်မာ', Tibt: 'བོད་ཡིག', Ethi: 'ሰላም', Hang: '한글', Kana: 'あア永', Tfng: 'ⵜⵉⴼⵉⵏⴰⵖ', Mong: 'ᠮᠣᠩᠭᠣᠯ' };
const OWN = { 'Geor:mtavruli': 'ᲥᲐᲠᲗᲣᲚᲘ', 'Geor:khutsuri': 'ႵႠႰႧ ⴕⴀⴐⴇ', 'Arab:nastaliq': 'نستعلیق', 'Latn:display': 'HAMBURG', 'Latn:block': 'BLOCK', 'Cyrl:block': 'БЛОК', 'Latn:pixel': 'Pixel 8' };
const HAN = { 'zh-Hans': '永国', 'zh-Hant': '永國', ja: '永国', ko: '永國' };
const inPack = (text, cp) => text.split(',').some((x) => { const [a, b = a] = x.split('-').map(v => parseInt(v, 36)); return cp >= a && cp <= b; });
const open = new Map(); const bytesOf = async (path) => { if (!open.has(path)) { const u = await wawoff2.decompress(fs.readFileSync(`public/models/${path}`)); open.set(path, u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength)); } return open.get(path); };
/** A path with whole numbers, y down, and its box. */
const tidy = (d) => { const n = d.replace(/-?\d*\.?\d+(?:e-?\d+)?/g, v => String(Math.round(Number(v)))).replace(/\s*([A-Za-z,])\s*/g, '$1').replace(/ -/g, '-'); return n; };
const boxOf = (d) => { const v = (d.match(/-?\d*\.?\d+/g) || []).map(Number); let [a, b, c, e] = [1e9, 1e9, -1e9, -1e9]; for (let i = 0; i + 1 < v.length; i += 2) { a = Math.min(a, v[i]); c = Math.max(c, v[i]); b = Math.min(b, v[i + 1]); e = Math.max(e, v[i + 1]); } return [a, b, c - a, e - b].map(Math.round); };
const picture = async (key, text) => {
  const f = files[key]; const size = 100; if (f.file) return shapeToPath(await bytesOf(f.file), text, { fontSize: size });
  const slices = JSON.parse(fs.readFileSync(`public/models/${f.dir}/slices.json`, 'utf8')); let x = 0; let d = ''; for (const ch of text) { const s = slices.find(q => inPack(q[1], ch.codePointAt(0))); if (!s) throw new Error(`${key} has no ${ch}`); const r = await shapeToPath(await bytesOf(`${f.dir}/${s[0]}.woff2`), ch, { fontSize: size, x }); d += r.d; x += r.width; } return { d };
};
let total = 0;
for (const [script, list] of Object.entries(TYPES)) {
  const out = {};
  for (const t of list) {
    const regions = script === 'Hani' ? Object.keys(HAN) : ['']; for (const r of regions) { const key = modelOfType(t, r || 'ja'); if (!key) continue; const { d } = await picture(key, OWN[`${script}:${t.id}`] || (r ? HAN[r] : WORDS[script])); const p = tidy(d); if (/NaN/.test(p) || !p) throw new Error(`${script} ${t.id}`); out[r ? `${t.id}:${r}` : t.id] = { d: p, box: boxOf(p) }; }
  }
  const text = JSON.stringify(out); total += text.length; fs.writeFileSync(`${dir}/${script}.json`, `${text}\n`); console.log(script, Object.keys(out).length, text.length);
}
console.log('all', total);
