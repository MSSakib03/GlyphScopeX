// vite-node fonts/kolmi/proof.mjs [set …]: proof sheets of the drawn letters
import { loadPathOps } from '../../src/fontlab/engine/pathops.js';
import * as A from './letters.mjs';
import { CONJUNCTS } from './conjuncts.mjs';
import * as E from './latin.mjs';
import { drawGlyph } from './pen.mjs';
import { grid } from './sheet.mjs';

await loadPathOps();
const L = { ...A, CONJUNCTS, ...E };
const want = process.argv.slice(2);
const only = process.env.ONLY?.split(' ');
for (const [set, all] of Object.entries(L)) {
  const table = only ? Object.fromEntries(Object.entries(all).filter(([k]) => only.includes(k))) : all;
  if (typeof table !== 'object' || (want.length && !want.includes(set))) continue;
  grid(set, Object.entries(table).map(([label, g]) => ({ label, ...drawGlyph(g) })), process.env.BIG ? { cols: 5, s: 0.4 } : { cols: 12, s: +(process.env.S || 0.19), w: 900 });
}
