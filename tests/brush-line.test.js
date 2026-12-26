import { describe, it, expect } from 'vitest';
import { changedBy, readyStroke, strokeSteady } from '../src/studio/brushLine';
import { draftPainter } from '../src/studio/draft';
import { AIDS, readAids } from '../src/fontlab/engine/aids';

const straight = (n = 40, by = 6) => Array.from({ length: n }, (_, i) => ({ x: i * by, y: 0, t: i * 10 }));

describe('the hand’s line of the Brush', () => {
  it('is left alone when there is nothing to mend', () => { const l = straight(); expect(readyStroke(l, 1)).toBe(l); });
  it('loses the hook a pen makes as it lands', () => { const l = [{ x: 3, y: 9, t: -20 }, { x: 1, y: 5, t: -10 }, ...straight()]; const out = readyStroke(l, 1); expect(Math.max(...out.map(p => p.y))).toBeLessThan(4); });
  it('gets a corner where the hand rested, not where that is switched off', () => {
    const l = [...straight(20), { x: 114, y: 1, t: 200 }, ...Array.from({ length: 20 }, (_, i) => ({ x: 114, y: 6 * (i + 1), t: 620 + i * 10 }))];
    expect(readyStroke(l, 1).filter(p => p.corner)).toHaveLength(1); expect(readyStroke(l, 1, { pause: false }).some(p => p.corner)).toBe(false);
  });
  it('is steadied by the tool and by the pace; the same for all when that is off', () => {
    const slow = straight(40, 1); const fast = straight(40, 40); const by = (pointerType, pts) => strokeSteady(3, 0.5, { pointerType, pts });
    expect(by('touch')).toBeGreaterThan(by('pen')); expect(by('pen', slow)).toBeGreaterThan(by('pen', fast)); expect(strokeSteady(3, 0.5, { pointerType: 'touch', pts: slow, follow: false })).toBe(36); expect(strokeSteady(0, 0.5, { pointerType: 'touch' })).toBe(0);
  });
  it('says how far what was made lies from it', () => { expect(changedBy([{ x: 0, y: 0 }, { x: 50, y: 12 }, { x: 100, y: 0 }], [{ x: 0, y: 0 }, { x: 100, y: 0 }])).toBeCloseTo(12); expect(changedBy([], [])).toBe(0); });
  it('its two choices are kept, on to begin with', () => { expect(AIDS.pause && AIDS.follow).toBe(true); expect(readAids({ pause: false })).toMatchObject({ pause: false, follow: true }); });
});

describe('the draft', () => {
  const canvas = () => { const log = []; const ctx = new Proxy({}, { get: (_, k) => (k in ctx0 ? ctx0[k] : (...a) => { log.push([k, ...a]); }), set: (_, k, v) => { ctx0[k] = v; log.push(['set', k, v]); return true; } }); const ctx0 = {}; return { log, style: {}, width: 0, height: 0, getContext: () => ctx }; };
  const paint = (set) => { const over = canvas(); const p = draftPainter({ frame: () => 1, unframe: () => {}, Path: class { addPath() {} moveTo() {} lineTo() {} closePath() {} } }); p.attach({ ink: { style: {} }, kept: canvas(), tail: canvas(), over, probes: [] }); p.resize(400, 300, 1); p.set({ place: { x: 0, y: 200, s: 1 }, ...set }); p.paint(); return over.log; };
  it('shows a dot at a planted corner while the line is drawn, and a ring at an end that can be gone on with', () => {
    const line = { id: {}, kind: 'pencil', pts: [{ x: 0, y: 0 }, { x: 50, y: 0 }], grow: true, size: 4 };
    expect(paint({ stroke: line, dots: [{ x: 50, y: 0 }] }).filter(c => c[0] === 'arc')).toEqual([['arc', 50, 200, 5, 0, Math.PI * 2]]); expect(paint({ stroke: null, dots: [{ x: 50, y: 0 }] }).some(c => c[0] === 'arc')).toBe(false);
    expect(paint({ mark: { x: 10, y: 10, on: false } }).find(c => c[0] === 'arc').slice(1, 4)).toEqual([10, 190, 6]); expect(paint({ mark: { x: 10, y: 10, on: true } }).find(c => c[0] === 'arc')[3]).toBe(10);
  });
  it('keeps the eraser’s ring in sight while it rubs, and hides the brush’s', () => {
    const rub = { id: {}, kind: 'eraser', pts: [{ x: 0, y: 0 }], grow: true, size: 30 };
    expect(paint({ stroke: rub, ring: { kind: 'eraser', sx: 40, sy: 40, size: 30 } }).some(c => c[0] === 'arc' && c[1] === 40)).toBe(true);
  });
});
