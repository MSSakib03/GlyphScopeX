// Third round of the deep audit: a stroke stays in its layer when its new size gives its outline another number of shapes.
import { it, expect, beforeAll } from 'vitest';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import * as L from '../src/fontlab/engine/layers.js';
import { strokePiece, drawPiece, placedPiece, changePieces, livePieces } from '../src/fontlab/engine/live.js';
beforeAll(async () => { await loadPathOps(); });
const rng = (s) => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; };
const arc = (cx, cy, rx, ry, a0, a1, n = 28) => Array.from({ length: n + 1 }, (_, i) => { const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180; return { x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a) }; });
it('strokes stay in their layers', () => {
  let bad = 0; const N = 80; const show = [];
  for (let s = 1; s <= N; s++) {
    const R = rng(s * 7919); const int = (n) => Math.floor(R() * n); let g = { name: 'a', unicodes: [97], advance: 600, contours: [], components: [] }; const p0 = { upm: 1000, glyphs: [g], rules: [] }; const home = new Map();
    const nl = 2 + int(2);
    for (let l = 0; l < nl; l++) { const cs = []; const live = []; const k = 1 + int(2); for (let i = 0; i < k; i++) { const cx = 100 + int(400); const cy = 100 + int(400); const r = 20 + int(200); const line = R() < 0.6 ? arc(cx, cy, r, r, 90, 90 + 200 + int(161)) : [{ x: cx, y: cy }, { x: cx + int(200) - 100, y: cy + int(200) }]; const it0 = strokePiece({ line, size: 30 + int(70), brush: { kind: 'round' } }); const made = drawPiece(p0, it0); live.push(placedPiece(it0, made)); cs.push(...made); }
      if (l) { const had = g; g = L.addLayer(g, { contours: cs, live }); live.forEach(x => home.set(x.id, L.newLayers(had, g)[0])); } else { g = { ...g, contours: cs, meta: { live } }; live.forEach(x => home.set(x.id, 'i1')); } }
    const p = { ...p0, glyphs: [g] }; const d = [-25, 25, 60, 120][int(4)];
    const q = followAll(p, changePieces(p, [0], it => ({ ...it, size: Math.max(5, it.size + d) }))); const h = q.glyphs[0];
    const off = livePieces(h).filter(x => x.idx.some(i => L.layerAt(h, i).id !== home.get(x.item.id)));
    if (off.length || livePieces(h).length !== home.size) { bad++; if (show.length < 5) show.push([s, d, g.contours.length, h.contours.length, livePieces(h).length, home.size, off.length]); }
  }
  expect(show).toEqual([]); expect(bad).toBe(0);
});
