import { describe, it, expect, beforeAll } from 'vitest';
import { BRUSHES, END_NAMES, brushFile, brushFromFile, endOf, moveDepth, nextEnd, surprise, withDepth, withEnd } from './brush-more.helper';
import { cleanBrush } from '../src/fontlab/engine/brushes';
import { END_KINDS } from '../src/fontlab/engine/brushSet';
import { endFollows } from '../src/fontlab/engine/strokeEdit';
import { drawPiece, strokePiece } from '../src/fontlab/engine/live';
import { loadPathOps } from '../src/fontlab/engine/pathops';
import { exactBounds } from '../src/fontlab/engine/outline';
import { tipOf } from '../src/studio/tipOf';

const broad = BRUSHES('broad'); const paint = (brush, to = [0, 400]) => drawPiece({ glyphs: [] }, strokePiece({ line: [{ x: 0, y: 0, t: 0 }, { x: to[0] / 2, y: to[1] / 2, t: 50 }, { x: to[0], y: to[1], t: 100 }], raw: [], size: 80, brush }));
beforeAll(() => loadPathOps());

describe('the rest of a brush', () => {
  it('names every end the engine has, and each paints', () => { expect(END_NAMES.map(e => e[0]).sort()).toEqual([...END_KINDS].sort()); END_KINDS.forEach((k) => { const b = withEnd(broad, 'exit', k); expect(endOf(cleanBrush(b), 'exit')).toBe(k); expect(endOf(b, 'entry')).toBe(endOf(broad, 'entry')); expect(paint(b).length, k).toBeGreaterThan(0); }); let k = 'nib'; const seen = new Set(); for (let i = 0; i < END_KINDS.length; i++) { seen.add(k); k = nextEnd(k); } expect(seen.size).toBe(END_KINDS.length); expect(k).toBe('nib'); });
  it('leaves a brush of the first engine alone', () => { const old = { thin: 40, angle: 0 }; expect(withEnd(old, 'exit', 'round')).toBe(old); });
  it('ink on one side of the line', () => { const b = (side) => exactBounds(paint({ ...broad, side })); expect(b('left').xMax).toBeLessThan(6); expect(b('right').xMin).toBeGreaterThan(-6); });
  it('pressure, pace and direction are read as they were set; 0 takes them off', () => { ['pressure', 'speed', 'direction'].forEach((k) => { const b = cleanBrush(withDepth(broad, k, 0.6)); expect(moveDepth(b, k)).toBeCloseTo(0.6, 1); expect(moveDepth(withDepth(b, k, 0), k)).toBe(0); }); const d = withDepth({ ...broad, nib: { ...broad.nib, thinness: 1, shape: 'ellipse' } }, 'direction', 1); const w = (to) => { const b = exactBounds(paint(d, to)); return b.xMax - b.xMin; }; expect(w([0, -400])).toBeGreaterThan(w([0, 400]) * 3); });
  it('a chance variation is a brush that paints, another each time, the nib’s place kept', () => { let n = 0; const rand = () => { n = (n * 9301 + 49297) % 233280; return n / 233280; }; const all = Array.from({ length: 12 }, () => surprise(broad, rand)); all.forEach(b => expect(paint(cleanBrush(b)).length).toBeGreaterThan(0)); expect(new Set(all.map(b => JSON.stringify(b.nib))).size).toBeGreaterThan(8); });
  it('goes into a file and comes back; another file is no brush', () => { const b = { ...withEnd(broad, 'exit', 'ball'), name: 'Mine' }; const back = brushFromFile(brushFile(b)); expect(back.name).toBe('Mine'); expect(endOf(back, 'exit')).toBe('ball'); expect(back.nib).toEqual(cleanBrush(b).nib); ['', '{}', '{"gsx-brush":1}', 'x'].forEach(s => expect(brushFromFile(s)).toBeNull()); });
});
describe('a join that stays a join', () => {
  const stem = { id: 'a', kind: 'stroke', line: [[100, 0], [100, 350], [100, 700]], size: 80 }; const arm = { id: 'b', kind: 'stroke', line: [[101, 350], [200, 350], [300, 350]], size: 80 };
  it('the end goes along with the stroke it lies on, the other end stays', () => { const moved = { ...stem, line: stem.line.map(([x, y]) => [x + 40, y]) }; const got = endFollows(arm, stem, moved); expect(got.line[0]).toEqual([141, 350]); expect(got.line[2]).toEqual([300, 350]); expect(got.line[1][0]).toBeGreaterThan(200); });
  it('a stroke that only crosses it, or lies apart, is left', () => { const moved = { ...stem, line: stem.line.map(([x, y]) => [x + 40, y]) }; const across = { ...arm, line: [[0, 350], [300, 350]] }; expect(endFollows(across, stem, moved)).toBe(across); expect(endFollows(stem, stem, moved)).toBe(stem); });
});
it('a tip says the name without the key', () => { expect(tipOf({ title: 'Brush: paint a stroke (B)\nThe quickest way' })).toBe('Brush: paint a stroke'); expect(tipOf({ title: '', getAttribute: () => 'Undo' })).toBe('Undo'); });
