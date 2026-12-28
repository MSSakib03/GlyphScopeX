// Puts the model fonts (the pale letters behind the canvas) into public/models and writes what the app knows of them:
//   src/data/fontTypes.json   the types of every script: pen, heights, model, group
//   src/data/modelFiles.json  every model: its file or folder of slices, licence, the characters it has, the letters it lacks by language
// Run once when the fonts change:  npx vite-node tools/import-models.mjs <folder with types.json and models/>
// The files are used as their packages have them (@fontsource/*), not cut again: a cut font may not keep a reserved name.

import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import wawoff2 from 'wawoff2';
import { targetSet } from '../src/studio/glyphSets.js';
import { SCRIPT_BY_ID, scriptOf } from '../src/fontlab/engine/scripts.js';
import { ADDED, COMMON, GROUPS, NOTES } from './model-choices.mjs';

const from = process.argv[2]; if (!from) throw new Error('Which folder?');
const read = (f) => JSON.parse(fs.readFileSync(path.join(from, f), 'utf8'));
const T = read('types.json'); const files = { ...read('models/models.json'), ...read('models/extra.json') }; const slices = read('models/slices.json'); const extras = { ...read('models/latin-more.json'), ...read('models/greek-more.json') };
const out = 'public/models'; fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(`${out}/licences`, { recursive: true });

/** The characters a font file has a glyph for, by its cmap. */
const charsOf = (sfnt) => {
  const v = new DataView(sfnt.buffer, sfnt.byteOffset, sfnt.byteLength); const n = v.getUint16(4); let cmap = 0; for (let i = 0; i < n; i++) if (v.getUint32(12 + i * 16) === 0x636D6170) cmap = v.getUint32(12 + i * 16 + 8);
  const set = new Set(); const subs = new Set(Array.from({ length: v.getUint16(cmap + 2) }, (_, i) => cmap + v.getUint32(cmap + 4 + i * 8 + 4)));
  subs.forEach((s) => {
    const f = v.getUint16(s);
    if (f === 4) { const c = v.getUint16(s + 6) / 2; for (let i = 0; i < c; i++) { const end = v.getUint16(s + 14 + i * 2); const start = v.getUint16(s + 16 + c * 2 + i * 2); const delta = v.getUint16(s + 16 + c * 4 + i * 2); const at = s + 16 + c * 6 + i * 2; const ro = v.getUint16(at); for (let cp = start; cp <= end && cp < 0xFFFF; cp++) { const g = ro ? v.getUint16(at + ro + (cp - start) * 2) : 1; if (ro ? g && (g + delta) & 0xFFFF : (cp + delta) & 0xFFFF) set.add(cp); } } }
    else if (f === 12) { const c = v.getUint32(s + 12); for (let i = 0; i < c; i++) { const a = v.getUint32(s + 16 + i * 12); const b = v.getUint32(s + 20 + i * 12); for (let cp = a; cp <= b; cp++) set.add(cp); } }
  });
  return set;
};
const packed = (set) => { const l = [...set].sort((a, b) => a - b); const r = []; for (let i = 0; i < l.length; i++) { let j = i; while (l[j + 1] === l[j] + 1) j++; r.push(l[i] === l[j] ? l[i].toString(36) : `${l[i].toString(36)}-${l[j].toString(36)}`); i = j; } return r.join(','); };
const reserved = (s) => (!s || /refers to any names/.test(s) ? null : (/["'“‘]([^"'”’]+)["'”’]/.exec(s)?.[1] || s.replace(/^.*Reserved Font Names?\s*/i, '').slice(0, 60)) || null);

// what script a model is for: by the types that use it
const uses = new Map(); const use = (key, script, langs) => { if (!key) return; const u = uses.get(key) || uses.set(key, { script, langs: new Set() }).get(key); langs.forEach(l => u.langs.add(l)); };
const REGION = { 'zh-Hans': ['zh'], 'zh-Hant': ['zh-Hant', 'zh-Hant-HK'], ja: ['ja'], ko: ['ko'] };
const types = {};
Object.entries(T.types).forEach(([script, list]) => {
  types[script] = [...list, ...(ADDED[script] || [])].map((x) => {
    const model = x.model || undefined; const langs = T.languages[script] || [];
    if (model && typeof model === 'object') Object.entries(model).forEach(([r, k]) => use(k, script, REGION[r] || [])); else use(model, script, langs);
    const m = T.metricsByType[script]?.[x.id === 'khutsuri' ? '' : x.id];
    return { id: x.id, own: x.own, en: x.en, about: x.about, features: x.features, group: GROUPS[script]?.[x.id] || GROUPS['*'][x.id] || 'text', ...(COMMON[script].includes(x.id) && { common: 1 }), pen: { brush: x.pen.brush, angle: x.pen.angle ?? null }, contrast: x.pen.contrast, ...(model && { model: typeof model === 'object' ? Object.fromEntries(Object.entries(model).filter(([, k]) => k)) : model }), ...(x.slope && { slope: x.slope }), ...(x.setsKind && { kind: x.setsKind }), ...(m && { metrics: m }), ...(x.unsure?.includes('own') && { unsure: 1 }), ...(NOTES[`${script}:${x.id}`] && { note: NOTES[`${script}:${x.id}`] }) };
  });
});
const models = {}; let bytes = 0; const wrong = [];
const licence = (pkg, key) => { const n = pkg.replace('@fontsource/', ''); const src = path.join(from, 'models/licences', `${n}.txt`); if (!fs.existsSync(src)) { wrong.push(`${key}: no licence text`); return; } fs.copyFileSync(src, `${out}/licences/${n}.txt`); };
const lacksOf = (set, u) => Object.fromEntries([...u.langs].flatMap((l) => { const s = targetSet(`lang:${l}`); if (!s) return []; const miss = s.cps.filter(cp => (scriptOf(cp) === u.script || (['Hani', 'Kana', 'Hang'].includes(u.script) && ['Hani', 'Kana', 'Hira', 'Hang'].includes(scriptOf(cp)))) && !set.has(cp)); return miss.length ? [[l, [miss.length, miss.slice(0, 40).map(c => String.fromCodePoint(c)).join('')]]] : []; })); // how many, and the first of them
for (const [key, u] of uses) {
  const s = slices[key]; const f = files[key]; const src = s || f; const id = src.package.replace('@fontsource/', ''); licence(src.package, key); let set; const row = { family: src.family || id.split('-').map(w => w[0].toUpperCase() + w.slice(1)).join(' '), id, licence: src.licence, ...(reserved(src.reservedName) && { reserved: reserved(src.reservedName) }), version: src.version, script: u.script };
  if (s) {
    fs.mkdirSync(`${out}/${id}`, { recursive: true }); set = new Set(); const list = []; let sum = 0;
    for (const [n, size] of s.files) { const buf = fs.readFileSync(path.join(from, 'models', s.dir, `${n}.woff2`)); if (buf.length !== size) wrong.push(`${key} ${n}: ${buf.length} bytes, not ${size}`); const got = charsOf(await wawoff2.decompress(buf)); got.forEach(c => set.add(c)); fs.writeFileSync(`${out}/${id}/${n}.woff2`, buf); list.push([n, packed(got)]); sum += size; }
    fs.writeFileSync(`${out}/${id}/slices.json`, JSON.stringify(list)); models[key] = { ...row, dir: id, bytes: sum }; bytes += sum;
  } else {
    const buf = fs.readFileSync(path.join(from, 'models', f.file)); if (f.sha256 && createHash('sha256').update(buf).digest('hex') !== f.sha256) wrong.push(`${key}: not the file that was checked`); set = charsOf(await wawoff2.decompress(buf)); fs.writeFileSync(`${out}/${f.file}`, buf); models[key] = { ...row, file: f.file, bytes: buf.length, has: packed(set) }; bytes += buf.length;
  }
  // the accents of further languages lie in files of their own (latin-ext, vietnamese; for Greek the letters with breathings): each brings only what those before it lack
  for (const part of { Latn: ['latin-ext', 'vietnamese'], Grek: ['greek-ext'] }[row.script] || []) {
    const e = extras[`${id}|${part}`]; if (!e) continue; const buf = fs.readFileSync(path.join(from, 'models', e.file)); if (createHash('sha256').update(buf).digest('hex') !== e.sha256) wrong.push(`${key} ${part}: not the file that was checked`); if (e.licence !== row.licence) wrong.push(`${key} ${part}: another licence`);
    const more = new Set([...charsOf(await wawoff2.decompress(buf))].filter(c => !set.has(c))); more.forEach(c => set.add(c)); fs.writeFileSync(`${out}/${e.file}`, buf); (models[key].more ||= []).push({ file: e.file, bytes: buf.length, has: packed(more) }); bytes += buf.length;
  }
  const lacks = lacksOf(set, u); if (Object.keys(lacks).length) models[key].lacks = lacks;
}
if (wrong.length) throw new Error(wrong.join('\n'));
Object.keys(types).forEach(s => { if (!SCRIPT_BY_ID[s]) throw new Error(`No script ${s}`); });
fs.writeFileSync('src/data/fontTypes.json', `${JSON.stringify({ types, align: T.align }).replace(/\{"id":/g, '\n{"id":')}\n`); fs.writeFileSync('src/data/modelFiles.json', `${JSON.stringify(models).replace(/\},"/g, '},\n"')}\n`);
console.log(Object.keys(models).length, 'models', (bytes / 1e6).toFixed(1), 'MB'); Object.entries(models).filter(([, m]) => m.lacks).forEach(([k, m]) => console.log(k, Object.entries(m.lacks).map(([l, [n, c]]) => `${l}:${n} ${[...c].slice(0, 14).join(' ')}`).join(' | ')));
