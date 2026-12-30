// The grid that the drawing keeps to: the same one that is shown, in a size of the person's own, and never before a line or a point near by.
import React from 'react';
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { AIDS, readAids } from '../src/fontlab/engine/aids.js';
import { gridCellOf, gridLines, gridShown, onGrid } from '../src/fontlab/engine/viewAids.js';
import { GridHold } from '../src/studio/viewAids.js';
import ViewList from '../src/studio/ViewList.jsx';

describe('The grid', () => {
  it('has the size that was set, kept on the device, or one that fits the font', () => {
    expect([gridCellOf(AIDS, 1000), gridCellOf(AIDS, 2048), gridCellOf(AIDS, 16), gridCellOf({ gridCell: 64 }, 1000)]).toEqual([50, 102, 5, 64]);
    expect(readAids(undefined)).toMatchObject({ gridSnap: false, gridCell: 0 }); expect(readAids(JSON.parse(JSON.stringify({ ...AIDS, gridSnap: true, gridCell: 64 })))).toMatchObject({ gridSnap: true, gridCell: 64 }); expect([-5, 'x', null, 0.2, 1e9].map(gridCell => readAids({ gridCell }).gridCell)).toEqual([0, 0, 0, 0, 2000]);
  });
  it('holds a place at its nearest crossing, below the baseline and in a leaning font too', () => {
    expect(onGrid(74, 76, 50)).toEqual({ x: 50, y: 100 }); expect(onGrid(-26, -24, 50)).toEqual({ x: -50, y: 0 }); expect(Object.is(onGrid(0, -3, 50).y, 0)).toBe(true);
    const lean = (y) => y * 0.2; const p = onGrid(74, 490, 50, lean); expect(p.y).toBe(500); expect((p.x - lean(490)) % 50).toBe(0);
  });
  it('shows only lines it holds to: all of them, or every so many where they would run together', () => {
    for (const cell of [1, 3, 10, 50]) for (const px of [0.02, 0.3, 1, 12]) { const step = gridShown(cell, px); expect(step % cell).toBe(0); expect(step * px).toBeGreaterThanOrEqual(5); if (cell * px >= 5) expect(step).toBe(cell); }
    for (const l of gridLines({ x: -130, y: -210, w: 900, h: 900 }, 64)) expect(Math.abs((l.v ? l.x1 : l.y1) % 64)).toBe(0);
  });
  it('is set where it is switched on, and nowhere else', () => {
    const list = (display, grid) => renderToStaticMarkup(<GridHold value={grid}><ViewList display={display} tool="pen" onDisplay={() => {}} /></GridHold>); const grid = { snap: true, cell: 64, own: true, set() {} };
    expect(list({}, grid)).not.toContain('data-grid-row'); const on = list({ grid: true }, grid); expect(on.match(/data-grid-row/g)).toHaveLength(1); expect(on).toContain('value="64"'); expect(on).toMatch(/type="checkbox"[^>]*checked/); expect(on).toContain('Snap to the grid');
  });
});
