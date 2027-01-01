// A letter of each script, as an outline with its points, for the first page and the list of scripts: taken from the open model fonts
// (public/models, licences beside them; which font each letter comes from stands with it as a key of src/data/modelFiles.json).
// The lines are measured on letters of the same font. Writes src/data/letters/first.json (the first page) more.json (the rest) and wall.json.
//   npx vite-node tools/script-letters.mjs

import fs from 'node:fs';
import wawoff2 from 'wawoff2';
import * as opentype from 'opentype.js';

const files = JSON.parse(fs.readFileSync('src/data/modelFiles.json', 'utf8')); const M = 'public/models/';
// [script, model, letter, lines]: a line is a name with the letter whose top (^) or foot (_) it runs along, or a height
const FIRST = [
  ['Latn', 'eb-garamond|latin', 'g', [['x-height', '^x'], ['Baseline', 0], ['Descender', '_p']]], ['Arab', 'amiri|arabic', 'ع', [['Top of alif', '^ا'], ['Baseline', 0], ['Foot of the bowl', '_ع']]],
  ['Deva', 'tiro-devanagari-hindi|devanagari', 'क', [['Headline', '^न'], ['Baseline', 0]]], ['Hani', 'noto-serif-sc|chinese-simplified', '永', [['Top of the square', 880], ['Foot of the square', -120]]], ['Cyrl', 'pt-serif|cyrillic', 'Ж', [['Cap height', '^Н'], ['Baseline', 0]]],
  ['Beng', 'tiro-bangla|bengali', 'ক', [['Headline', '^ক'], ['Baseline', 0]]], ['Hang', 'noto-serif-kr|korean', '한', [['Top of the square', 880], ['Foot of the square', -120]]], ['Thai', 'noto-sans-thai|thai', 'ก', [['Letter height', '^บ'], ['Baseline', 0]]],
  ['Ethi', 'abyssinica-sil|ethiopic', 'ሐ', [['Letter height', '^ሐ'], ['Baseline', 0]]], ['Hebr', 'frank-ruhl-libre|hebrew', 'א', [['Letter height', '^ה'], ['Baseline', 0]]], ['Taml', 'tiro-tamil|tamil', 'அ', [['Letter height', '^ப'], ['Baseline', 0]]], ['Grek', 'gfs-didot|greek', 'α', [['x-height', '^ν'], ['Baseline', 0]]],
];
const MORE = [['Kana', 'noto-serif-jp|japanese', 'あ'], ['Telu', 'tiro-telugu|telugu', 'అ'], ['Guru', 'tiro-gurmukhi|gurmukhi', 'ਅ'], ['Gujr', 'rasa|gujarati', 'ક'], ['Orya', 'noto-serif-oriya|oriya', 'ଅ'], ['Knda', 'tiro-kannada|kannada', 'ಕ'], ['Mlym', 'noto-serif-malayalam|malayalam', 'അ'], ['Sinh', 'noto-sans-sinhala|sinhala', 'අ'],
  ['Armn', 'noto-serif-armenian|armenian', 'Ա'], ['Geor', 'noto-serif-georgian|georgian', 'ქ'], ['Laoo', 'noto-serif-lao|lao', 'ກ'], ['Khmr', 'battambang|khmer', 'ក'], ['Mymr', 'padauk|myanmar', 'က'], ['Tibt', 'noto-serif-tibetan|tibetan', 'ཀ'], ['Tfng', 'noto-sans-tifinagh|tifinagh', 'ⵣ'], ['Mong', 'noto-sans-mongolian|mongolian', 'ᠮ']];
// a second letter for some, so that the wall of letters (HomeWall.jsx) is full
const WALL = [['Latn', 'great-vibes|latin', 'S'], ['Hani', 'noto-serif-sc|chinese-simplified', '字'], ['Arab', 'amiri|arabic', 'ك'], ['Cyrl', 'pt-serif|cyrillic', 'Я'], ['Hang', 'noto-serif-kr|korean', '글'], ['Grek', 'gfs-didot|greek', 'Ω'], ['Hebr', 'frank-ruhl-libre|hebrew', 'ש'], ['Taml', 'tiro-tamil|tamil', 'இ']];
const inPack = (text, cp) => text.split(',').some((x) => { const [a, b = a] = x.split('-').map(v => parseInt(v, 36)); return cp >= a && cp <= b; });
const fonts = new Map(); const fontAt = async (p) => { if (!fonts.has(p)) { const u = await wawoff2.decompress(fs.readFileSync(M + p)); fonts.set(p, opentype.parse(u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength))); } return fonts.get(p); };
const glyphOf = async (key, ch) => {
  const f = files[key]; if (!f) throw new Error(`no model ${key}`); const cp = ch.codePointAt(0);
  const path = f.file || `${f.dir}/${JSON.parse(fs.readFileSync(`${M}${f.dir}/slices.json`, 'utf8')).find(q => inPack(q[1], cp))[0]}.woff2`; const font = await fontAt(path); const g = font.charToGlyph(ch); if (!g?.index) throw new Error(`${key} has no ${ch}`);
  return { g, k: 1000 / font.unitsPerEm, cmds: g.getPath(0, 0, 1000).commands };
};
const spread = (cmds) => { const y = cmds.flatMap(c => [c.y, c.y1, c.y2].filter(v => v !== undefined)); return [Math.min(...y), Math.max(...y)]; };
const make = async (rows) => {
  const out = {};
  for (const [id, key, ch, lines] of rows) {
    const { g, k, cmds } = await glyphOf(key, ch); const at = (x, y) => `${Math.round(x)} ${Math.round(y)}`;
    const d = cmds.map(c => c.type + [[c.x1, c.y1], [c.x2, c.y2], [c.x, c.y]].filter(p => p[0] !== undefined).map(p => at(...p)).join(' ')).join('');
    const measured = []; for (const [name, how] of lines || []) { let y = how; if (typeof how === 'string') { const [top, foot] = spread((await glyphOf(key, how[1])).cmds); y = -(how[0] === '^' ? top : foot); } measured.push([name, Math.round(y)]); }
    out[id] = { ch, from: key, w: Math.round(g.advanceWidth * k), d, ...(measured.length && { lines: measured }) }; console.log(id, ch, d.length, cmds.length, JSON.stringify(measured), spread(cmds).map(Math.round).join(' '));
  }
  return out;
};
fs.mkdirSync('src/data/letters', { recursive: true });
for (const [name, rows] of [['first', FIRST], ['more', MORE], ['wall', WALL]]) { const text = JSON.stringify(await make(rows)); fs.writeFileSync(`src/data/letters/${name}.json`, `${text}\n`); console.log(name, text.length); }
