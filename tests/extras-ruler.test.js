import { describe, it, expect } from 'vitest';
import { RULER_FREE, RULER_HOLD, RULER_REACH, newRuler, onRuler, pullOnto, rulerHold } from '../src/fontlab/engine/rulers.js';
import { AIDS, lineFor } from '../src/fontlab/engine/aids.js';

// A ruler that holds the pen (O3b): it lets go only on a clear pull away, and says whether it holds.

const r = newRuler('straight', { x: 300, y: 200, length: 600 }); // from 0 to 600 at y 200
const rnd = (seed) => { let v = seed; return () => { v = (Math.imul(v, 1664525) + 1013904223) >>> 0; return v / 4294967296; }; };
/** A hand along the ruler from x0 to x1, a sample every 3 px, off the edge by `off(x)`. */
const along = (x0, x1, off = () => 0, step = 3) => { const out = []; for (let x = x0; x <= x1; x += step) out.push({ x, y: 200 + off(x), t: x * 4 }); return out; };
/** A tremor of ±4 px with jolts: at each of `at`, the hand is thrown `far` px off the edge and is back within `wide` px of its way. */
const jolts = (at, far, wide, seed = 5) => { const f = rnd(seed); return (x) => { const j = at.find(a => Math.abs(x - a) < wide / 2); return (f() - 0.5) * 8 + (j == null ? 0 : far * Math.cos(((x - j) / wide) * Math.PI) ** 2); }; };
const onEdge = (pts) => pts.every(p => p.y === 200);

describe('a ruler that holds the pen', () => {
  it('the numbers: as they were out of the box; the firmer hold by pointer, in the drawing’s units', () => {
    expect(RULER_REACH).toBe(14); expect(RULER_FREE).toBe(2.5);
    expect(rulerHold('pen')).toEqual({ reach: 14, free: 35, far: 56, hold: 28 }); expect(rulerHold('touch')).toEqual({ reach: 20, free: 50, far: 80, hold: 40 });
    expect(rulerHold('mouse').far).toBe(49); expect(rulerHold('eraser')).toEqual(rulerHold('pen')); expect(rulerHold()).toEqual(rulerHold('pen'));
    // zoomed in twice, the same pixels are half as many units
    expect(rulerHold('touch', 2)).toEqual({ reach: 10, free: 25, far: 40, hold: 20 });
    expect(RULER_HOLD.touch.reach).toBeGreaterThan(RULER_HOLD.pen.reach); expect(RULER_HOLD.touch.hold).toBeGreaterThan(RULER_HOLD.pen.hold); expect(Object.isFrozen(RULER_HOLD.pen)).toBe(true);
  });

  it('without the new options nothing changes', () => {
    const lines = [along(6, 590, jolts([200, 420], 44, 30)), along(6, 590, jolts([], 0, 1)), [...along(6, 300), ...Array.from({ length: 60 }, (_, i) => ({ x: 300 + i * 2, y: 200 + i * 4 }))]];
    lines.forEach((l) => { expect(pullOnto([r], l, { far: Infinity, hold: 0 })).toEqual(pullOnto([r], l)); expect(pullOnto([r], l, { reach: 14, free: 35 })).toEqual(pullOnto([r], l)); });
  });

  it('a shaky hand along the edge: thrown off as it was, held with the firmer hold', () => {
    // three jolts of 44 px (beyond the 35 at which it lets go), each over within 30 px of the hand's way
    const l = along(6, 590, jolts([150, 300, 450], 44, 30));
    expect(Math.max(...l.map(p => Math.abs(p.y - 200)))).toBeGreaterThan(36);
    const was = pullOnto([r], l); expect(onEdge(was.pts)).toBe(false); // (the owner's complaint: the pen leaves the ruler)
    const held = pullOnto([r], l, rulerHold('pen')); expect(held.touched).toBe(true); expect(onEdge(held.pts)).toBe(true);
    expect(held.on.length).toBeGreaterThan(575); expect(held.pts[0].x).toBeLessThan(10); expect(held.pts[held.pts.length - 1].x).toBeGreaterThan(585);
    // twenty hands, each with its own tremor and jolts: every one stays on
    for (let seed = 1; seed <= 20; seed++) { const f = rnd(seed); const at = [100 + f() * 60, 250 + f() * 60, 420 + f() * 60]; const got = pullOnto([r], along(6, 590, jolts(at, 38 + f() * 14, 18 + f() * 16, seed)), rulerHold('pen')); expect(onEdge(got.pts), `seed ${seed}`).toBe(true); expect(got.on.length).toBeGreaterThan(570); }
    // a finger trembles more: jolts of 60 px lasting 44 px of its way are held for a finger, not for a pen
    const rough = along(6, 590, jolts([200, 400], 60, 44));
    expect(onEdge(pullOnto([r], rough, rulerHold('touch')).pts)).toBe(true); expect(onEdge(pullOnto([r], rough, rulerHold('pen')).pts)).toBe(false);
  });

  it('a deliberate turn away leaves the ruler, and the turn is kept as drawn', () => {
    // along the edge to 300, then away at 60° for 230 px
    const turn = Array.from({ length: 78 }, (_, i) => ({ x: 300 + (i + 1) * 1.5, y: 200 + (i + 1) * 2.6 })); const l = [...along(6, 300), ...turn];
    ['pen', 'touch', 'mouse'].forEach((kind) => {
      const o = rulerHold(kind); const got = pullOnto([r], l, o); expect(got.touched).toBe(true); expect(got.on).toBe(null);
      const last = got.pts[got.pts.length - 1]; expect(last).toEqual(l[l.length - 1]);
      // free from where the hand first went beyond `free`: every sample from there on is the hand's own
      const first = got.pts.findIndex(p => p.y !== 200); expect(got.pts[first].y - 200).toBeGreaterThan(o.free); expect(got.pts[first].y - 200).toBeLessThan(o.free + 3); expect(got.pts.slice(first)).toEqual(l.slice(l.indexOf(got.pts[first])));
    });
    // a hand that drifts off slowly (4 px in 100) is let go too, once it has been out for its `hold`
    const drift = [...along(6, 150), ...Array.from({ length: 400 }, (_, i) => ({ x: 150 + i * 3, y: 200 + i * 0.5 }))].filter(p => p.x <= 600); const got = pullOnto([r], drift, rulerHold('pen')); expect(got.on).toBe(null); expect(got.pts[got.pts.length - 1].y).toBeGreaterThan(260);
    // one sample far beyond `far` lets go at once, whatever the hold
    const jump = [...along(6, 300), { x: 303, y: 290 }, { x: 306, y: 292 }]; const off = pullOnto([r], jump, { ...rulerHold('pen'), hold: 9999 }); expect(off.on).toBe(null); expect(off.pts[off.pts.length - 1]).toEqual({ x: 306, y: 292 });
    // and a hold without end, short of `far`: never let go
    expect(onEdge(pullOnto([r], [...along(6, 300), ...along(303, 590, () => 50)], { ...rulerHold('pen'), hold: Infinity }).pts)).toBe(true);
  });

  it('a finger catches the edge from further off than a pen', () => {
    const l = along(6, 400, () => 18);
    expect(pullOnto([r], l, rulerHold('pen')).touched).toBe(false); expect(onEdge(pullOnto([r], l, rulerHold('touch')).pts)).toBe(true);
    // zoomed in twice, 18 units are 36 px: too far for either
    expect(pullOnto([r], l, rulerHold('touch', 2)).touched).toBe(false);
  });

  it('says whether the ruler holds the hand, and how near it is to letting go', () => {
    const o = rulerHold('pen'); const l = along(6, 590, jolts([300], 46, 30));
    expect(onRuler([r], l.slice(0, 40), o)).toMatchObject({ on: true, leaving: 0, ruler: r, path: 0 });
    const calm = onRuler([r], l.slice(0, 40), o); expect(calm.y).toBe(200); expect(Math.abs(calm.x - l[39].x)).toBeLessThan(1e-6); expect(calm.distance).toBeLessThan(5);
    // at the top of the jolt it still holds, and says it is on its way out
    const top = l.findIndex(p => p.y - 200 > 40); const mid = onRuler([r], l.slice(0, top + 1), o); expect(mid.on).toBe(true); expect(mid.leaving).toBeGreaterThan(0); expect(mid.leaving).toBeLessThan(1); expect(mid.distance).toBeGreaterThan(35);
    expect(onRuler([r], l, o)).toMatchObject({ on: true, leaving: 0 });
    // the same hand without the hold: off from the jolt on, until it runs along the edge again
    expect(onRuler([r], l.slice(0, top + 1)).on).toBe(false);
    // away from every ruler, with none, with a hidden one, with no samples
    expect(onRuler([r], along(6, 300, () => 200), o)).toMatchObject({ on: false, leaving: 0, ruler: null });
    expect(onRuler([], l, o).on).toBe(false); expect(onRuler([{ ...r, hide: true }], l, o).on).toBe(false); expect(onRuler([r], [], o).on).toBe(false);
    // it always agrees with what `pullOnto` does with the same samples: on, as long as the line ends on the ruler
    const turn = [...along(6, 300), ...Array.from({ length: 78 }, (_, i) => ({ x: 300 + (i + 1) * 1.5, y: 200 + (i + 1) * 2.6 }))];
    [l, turn].forEach(line => [undefined, o, rulerHold('touch')].forEach((opts) => { for (let n = 2; n <= line.length; n += 3) expect(onRuler([r], line.slice(0, n), opts).on, `at ${n}`).toBe(!!pullOnto([r], line.slice(0, n), opts).on); }));
    // on the way out of a turn the sign fades and then goes
    const fade = []; for (let n = 100; n <= turn.length; n++) fade.push(onRuler([r], turn.slice(0, n), o)); const out = fade.findIndex(s => !s.on); expect(out).toBeGreaterThan(0); expect(fade[out - 1].leaving).toBeGreaterThan(0.5); expect(fade.slice(out).every(s => !s.on)).toBe(true);
  });

  it('the aids hand the hold on to the ruler', () => {
    const l = along(6, 590, jolts([150, 300, 450], 44, 30)); const aids = { ...AIDS, rulers: true }; const plain = (pts) => ({ pts, straight: false });
    expect(onEdge(lineFor(l, { aids, rulers: [r], plain }).pts)).toBe(false); expect(lineFor(l, { aids, rulers: [r], plain })).toEqual(lineFor(l, { aids, rulers: [r], plain, hold: null }));
    const got = lineFor(l, { aids, rulers: [r], plain, hold: rulerHold('pen') }); expect(got.straight).toBe(true); expect(onEdge(got.pts)).toBe(true); expect(got.on.length).toBeGreaterThan(575);
  });
});
