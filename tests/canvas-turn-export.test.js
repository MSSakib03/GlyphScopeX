// A letter drawn on a turned page is the same letter in the file (viewTurn.js: only the view turns).
import { describe, it, expect, beforeAll, vi } from 'vitest';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { openProject } from '../src/fontlab/engine/project.js';
import * as E from '../src/fontlab/engine/edits.js';
import { brushStroke, loadPathOps } from '../src/fontlab/engine/pathops.js';
import { buildFontFile } from '../src/fontlab/labExport.js';
import { turnView } from '../src/studio/viewTurn';

const size = { w: 787, h: 461 }; const place = { s: 0.4, ox: 180, oy: 300 };
beforeAll(async () => { await loadPathOps(); });

/** What the canvas makes of a hand's line: window → page → font units, as TextTab's `local()` does. */
const drawn = (deg, seen) => { const T = turnView(deg, size); return seen.map(([x, y]) => { const p = T.toPage(x, y); return { x: Math.round((p.x - place.ox - T.pad.x) / place.s), y: Math.round((place.oy + T.pad.y - p.y) / place.s) }; }); };
const seenAt = (deg, units) => { const T = turnView(deg, size); return units.map(({ x, y }) => { const p = T.toWin(place.ox + T.pad.x + x * place.s, place.oy + T.pad.y - y * place.s); return [p.x, p.y]; }); };

describe('the file of a letter drawn on a turned page', () => {
  it('is the same, byte for byte, at any angle', async () => {
    vi.useFakeTimers({ now: new Date('2026-01-02T03:04:05Z'), toFake: ['Date'] });
    try {
      const line = Array.from({ length: 40 }, (_, i) => ({ x: 60 + i * 11, y: Math.round(240 + 150 * Math.sin(i / 7)) }));
      const make = async (deg) => { const p = await openProject(makeTestFontBuffer(), { parseCff: (b) => opentype.parse(b) }); const id = p.glyphs.findIndex(g => g.name === 'A'); return new Uint8Array(await buildFontFile(E.setOutline(p, id, { contours: brushStroke(drawn(deg, seenAt(deg, line)), 70, { steadyBy: 12 }), components: [] }))); };
      const flat = await make(0); expect(flat.length).toBeGreaterThan(500);
      for (const deg of [90, 37, -120]) expect(Buffer.compare(Buffer.from(await make(deg)), Buffer.from(flat))).toBe(0);
    } finally { vi.useRealTimers(); }
  });
});
