// A letter of one of the open fonts in public/models, as contours in units of 1000 to the em. For tests.
import fs from 'node:fs';
import path from 'node:path';
import wawoff2 from 'wawoff2';
import FILES from '../src/data/modelFiles.json';
import { openProject, resolveContours } from '../src/fontlab/engine/project';

const DIR = path.resolve(__dirname, '../public/models'); const opened = new Map();
const open = async (file) => { if (!opened.has(file)) { const u = await wawoff2.decompress(fs.readFileSync(path.join(DIR, file))); opened.set(file, await openProject(u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength), { fileName: file })); } return opened.get(file); };
const inPack = (text, cp) => text.split(',').some((x) => { const [a, b = a] = x.split('-').map(v => parseInt(v, 36)); return cp >= a && cp <= b; });
/** `key`: of modelFiles.json. null where the model has no such letter. */
export const modelLetter = async (key, ch) => {
  const f = FILES[key]; const cp = ch.codePointAt(0); let { file } = f;
  if (!file) { const s = JSON.parse(fs.readFileSync(path.join(DIR, f.dir, 'slices.json'), 'utf8')).find(q => inPack(q[1], cp)); if (!s) return null; file = `${f.dir}/${s[0]}.woff2`; }
  const p = await open(file); const i = p.glyphs.findIndex(g => g.unicodes.includes(cp)); if (i < 0) return null; const k = 1000 / p.upm; return resolveContours(p, i).map(c => c.map(q => ({ ...q, x: q.x * k, y: q.y * k })));
};
