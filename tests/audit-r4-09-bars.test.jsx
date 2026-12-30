// Fourth round of the deep audit: the headline the Studio lays on letters without one, in a font with other masters.
import { describe, it, expect, beforeAll, vi } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { FONTS } from './designs-hand.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { exactBounds } from '../src/fontlab/engine/outline.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { setSpacing } from '../src/fontlab/engine/edits.js';
import { addMaster, sameShape, setMasterGlyph } from '../src/fontlab/engine/masters.js';
import { dropDesign, useDesign as putDesign } from '../src/fontlab/engine/designs.js';
import { addLayer, layersOf, setLayer } from '../src/fontlab/engine/layers.js';
import { inOneGo } from '../src/fontlab/engine/pieces.js';
import { soon } from '../src/studio/afterChange.js';
import { editMaster } from '../src/studio/commands.js';
import HeadlineBars from '../src/studio/HeadlineBars.jsx';

// (letters without a headline are looked for in the background: here at once; and the buttons of the card, to be pressed)
vi.mock('../src/studio/useWorked', async (load) => { const real = await load(); const { inOneGo } = await import('../src/fontlab/engine/pieces.js'); return { ...real, useWorked: (make) => { const g = make(); return [g ? inOneGo(g) : undefined, false]; } }; });
const pressed = vi.hoisted(() => ({ buttons: [] }));
vi.mock('../src/components/UIComponents', async (load) => ({ ...await load(), Button: ({ children, onClick }) => { pressed.buttons.push([[children].flat().join(''), onClick]); return null; } }));
const told = vi.hoisted(() => ({ words: [] })); vi.mock('react-hot-toast', () => { const say = (w) => { told.words.push(w); }; return { default: Object.assign(say, { success: say, error: say }) }; });
beforeAll(async () => { await loadPathOps(); });

const box = (x0, y0, x1, y1) => [[x0, y0], [x0, y1], [x1, y1], [x1, y0]].map(([x, y]) => ({ x, y, on: true }));
const step = (p, fn) => followAll(p, fn(p));
const press = (p, words) => { pressed.buttons.length = 0; let q = p; renderToString(<HeadlineBars project={p} apply={(fn) => { q = step(p, fn); return true; }} />); const b = pressed.buttons.find(([t]) => t.includes(words)); expect([words, !!b]).toEqual([words, true]); b[1](); return q; };
/** As the Studio does it: a letter whose locked layer would change is given back. */
const pressLocked = (p, words) => { pressed.buttons.length = 0; told.words.length = 0; let q = p; renderToString(<HeadlineBars project={p} apply={(fn) => { const s = soon(p, fn(p)); q = s.rest ? inOneGo(s.rest.gen) : s.project; return q !== p; }} />); pressed.buttons.find(([t]) => t.includes(words))[1](); return q; };
const edges = (cs) => cs.map((c) => { const b = exactBounds([c]); return [b.xMin, b.yMin, b.xMax, b.yMax]; });
const there = (g) => g.meta.masters.Bold;

describe('a laid headline in a font whose Bold has a thicker line', () => {
  /** ল drawn without a line, beside letters with one: in Bold their line goes 40 units higher. */
  const font = () => {
    let p = { names: [], raw: {}, ...FONTS.Beng() }; p = { ...p, glyphs: [...p.glyphs, { name: 'uni09B2', unicodes: [0x9B2], advance: 500, contours: [box(100, 0, 180, 500), box(300, 0, 380, 500)], components: [] }] };
    p = step(p, x => addMaster(x, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', name: 'Weight', default: 400 } }).project); const last = p.glyphs.length - 1;
    return [step(p, x => x.glyphs.reduce((q, g, i) => (i === last || !g.contours.length ? q : setMasterGlyph(q, i, 'Bold', { contours: g.contours.map(c => c.map(o => ({ ...o, y: Math.round(o.y > 520 ? o.y + 40 : o.y) }))), advance: g.advance })), x)), last];
  };
  it('is as thick there as the letters around it, and goes away or gets another thickness there too', () => {
    const [p, i] = font(); const laid = press(p, 'Lay the headline'); const g = laid.glyphs[i];
    expect(edges(g.contours)[2]).toEqual([0, 490, 500, 550]); expect(edges(there(g).contours)[2]).toEqual([0, 490, 500, 590]);
    expect(sameShape(g.contours, there(g).contours)).toBe(true);
    const off = press(laid, 'Take them off').glyphs[i]; expect(off.contours).toEqual(p.glyphs[i].contours); expect(there(off).contours).toEqual(there(p.glyphs[i]).contours); expect(off.meta.matra).toBeUndefined();
    const again = press(laid, 'Use this thickness').glyphs[i]; expect(edges(again.contours)).toEqual(edges(g.contours)); expect(edges(there(again).contours)).toEqual(edges(there(g).contours));
  });
  it('follows the width of its letter in each master, and one redrawn by hand there is left', () => {
    const [p, i] = font(); const laid = press(p, 'Lay the headline');
    const bold = step(laid, x => editMaster(x, 'Bold', y => setSpacing(y, i, { advance: 640 })).project).glyphs[i]; expect(edges(there(bold).contours)[2]).toEqual([0, 490, 640, 590]); expect(edges(bold.contours)[2]).toEqual([0, 490, 500, 550]);
    const main = step(laid, x => setSpacing(x, i, { advance: 610 })).glyphs[i]; expect(edges(main.contours)[2]).toEqual([0, 490, 610, 550]); expect(edges(there(main).contours)[2]).toEqual([0, 490, 500, 590]);
    const own = step(laid, x => setMasterGlyph(x, i, 'Bold', { contours: there(x.glyphs[i]).contours.map((c, k) => (k === 2 ? box(60, 490, 450, 590) : c)), advance: 500 })); const wide = step(own, x => editMaster(x, 'Bold', y => setSpacing(y, i, { advance: 640 })).project).glyphs[i];
    expect(edges(there(wide).contours)[2]).toEqual([60, 490, 450, 590]); expect(sameShape(wide.contours, there(wide).contours)).toBe(true);
  });
  it('a letter with a locked layer stays as it is, and is not counted as hanging from the line', () => {
    const [p0, i] = font(); const p1 = step(p0, x => ({ ...x, glyphs: [...x.glyphs, { name: 'uni09B8', unicodes: [0x9B8], advance: 500, contours: [box(100, 0, 180, 500), box(300, 0, 380, 500)], components: [] }] })); const two = p1.glyphs.length - 1;
    const p = step(p1, x => ({ ...x, glyphs: x.glyphs.map((g, k) => { if (k !== two) return g; const q = addLayer(g, { kind: 'ink', contours: [box(200, 100, 240, 140)] }); return setLayer(q, layersOf(q).filter(l => l.kind === 'ink')[0].id, { lock: true }); }) }));
    const q = pressLocked(p, 'Lay the headline'); expect(q.glyphs[two].contours).toEqual(p.glyphs[two].contours); expect(q.glyphs[i].contours).toHaveLength(3); expect(told.words).toEqual(['1 letter hangs from the headline now.']);
  });
  it('under a design as well', () => {
    const [p, i] = font(); const q = step(p, x => putDesign(x, 'slant', { angle: 8 }).project); const plain = (x) => step(x, y => dropDesign(y, 'slant').project).glyphs[i];
    const laid = press(q, 'Lay the headline'); expect(edges(there(plain(laid)).contours)[2]).toEqual([0, 490, 500, 590]); const off = plain(press(laid, 'Take them off')); expect(off.contours).toHaveLength(2); expect(there(off).contours).toEqual(there(p.glyphs[i]).contours);
  });
});
