import { describe, it, expect } from 'vitest';
import { listParts, saveCurrentPart, removePart, placePart } from '../src/fontlab/engine/partsLibrary.js';

const mem = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };
const sq = [[{ x: 100, y: 50, on: true }, { x: 100, y: 150, on: true }, { x: 200, y: 150, on: true }, { x: 200, y: 50, on: true }]];

describe('parts library', () => {
  it('saves, replaces, places and removes parts', () => {
    const s = mem();
    saveCurrentPart('dot', sq, 1000, s);
    saveCurrentPart('bar', sq, 2000, s);
    saveCurrentPart('dot', sq, 1000, s);
    expect(listParts(s).map(p => p.name)).toEqual(['dot', 'bar']);
    expect(listParts(s)[0].contours[0][0]).toEqual({ x: 0, y: 0, on: true });
    const placed = placePart(listParts(s)[1], 1000, 10, 20);
    expect(placed[0][2]).toEqual({ x: 60, y: 70, on: true });
    removePart('dot', s);
    expect(listParts(s).map(p => p.name)).toEqual(['bar']);
  });
  it('ignores bad storage', () => {
    const s = mem(); s.setItem('gsx.lab.parts', '{oops');
    expect(listParts(s)).toEqual([]);
    expect(listParts(null)).toEqual([]);
  });
});
