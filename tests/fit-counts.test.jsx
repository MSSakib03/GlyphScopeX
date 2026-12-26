import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { countDrawn, drawnLine, drawnState, drawnText } from '../src/fontlab/engine/counts.js';
import { undrawnChars, emptySlots } from '../src/studio/exportTools.js';
import { drawGroups } from '../src/studio/drawingOrder.js';
import ProgressTab from '../src/studio/ProgressTab.jsx';
import ExportDialog from '../src/studio/ExportDialog.jsx';
import FontTab from '../src/studio/FontTab.jsx';
import FontMapPanel from '../src/studio/FontMapPanel.jsx';
import { draw, fontOf, gidOf } from './fit-hand.js';

const none = () => {};
const text = (html) => html.replace(/<!-- -->/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('one count of what is drawn (H2-003)', () => {
  it('counts a letter drawn by hand as one, and the conjuncts made from it apart', async () => {
    const base = await fontOf(['lang:bn'], ['Beng']); const none0 = countDrawn(base);
    expect(none0.hand).toBe(0); expect(none0.made).toBe(0); expect(none0.total).toBe(none0.empty); expect(drawnText(none0)).toBe(`0 of ${none0.total} glyphs drawn`);
    const one = draw(base, 'ক'); const c1 = countDrawn(one);
    expect(c1.hand).toBe(1); expect(c1.made).toBeGreaterThan(0); expect(c1.total).toBe(none0.total); expect(c1.hand + c1.made + c1.empty).toBe(c1.total);
    expect(drawnText(c1)).toBe(`1 of ${c1.total} glyphs drawn · ${c1.made} made for you`);
    expect(drawnState(one, gidOf(one, 'ক'))).toBe('hand'); expect(drawnState(one, one.glyphs.findIndex(g => g.meta?.conjunct?.text === 'ক্ক'))).toBe('made');
    expect(drawnState(one, gidOf(one, 'খ'))).toBe('empty'); expect(drawnState(one, gidOf(one, ' '))).toBe('blank'); expect(drawnState(one, 0)).toBe('blank');
    const five = draw(base, 'কতনাি'); const c5 = countDrawn(five);
    expect(c5.hand).toBe(5); expect(c5.made).toBeGreaterThan(c1.made); expect(c5.hand + c5.made + c5.empty).toBe(c5.total);
    // the empty ones are the characters Export speaks of and the places it leaves out
    expect(c5.chars).toBe(undrawnChars(five).length); expect(c5.slots).toBe(emptySlots(five).length); expect(c5.chars + c5.slots).toBe(c5.empty);
    expect(drawnLine(c5)).toBe(`5 drawn by hand · ${c5.made} made for you from them · ${c5.empty} empty (${c5.chars} characters, ${c5.slots} conjuncts and forms)`);
  });
  it('a conjunct drawn by hand is drawn; a joining form that is a copy of its letter is made', async () => {
    const { replaceGlyphs } = await import('../src/fontlab/engine/edits.js'); const { followAll } = await import('../src/fontlab/engine/follow.js');
    let p = draw(await fontOf(['lang:bn'], ['Beng']), 'কত'); const gid = p.glyphs.findIndex(g => g.meta?.conjunct?.text === 'ক্ত');
    const before = countDrawn(p);
    p = followAll(p, replaceGlyphs(p, new Map([[gid, { ...p.glyphs[gid], contours: [[{ x: 10, y: 0, on: true }, { x: 610, y: 0, on: true }, { x: 310, y: 640, on: true }]], edited: true }]])));
    expect(drawnState(p, gid)).toBe('hand'); expect(countDrawn(p).hand).toBe(before.hand + 1); expect(countDrawn(p).made).toBe(before.made - 1);
    const ar = draw(await fontOf(['lang:ar'], ['Arab']), 'ب'); const c = countDrawn(ar); expect(c.hand).toBe(1); expect(c.made).toBe(3);
  });
  it('every place shows the same figures', async () => {
    const p = draw(await fontOf(['lang:bn'], ['Beng']), 'কতনাি'); const c = countDrawn(p); const doc = { id: 'x', project: p };
    const progress = text(renderToString(<ProgressTab project={p} apply={none} doc={doc} issues={[]} groups={drawGroups(p)} onGo={none} />));
    expect(progress).toContain(`${drawnText(c)} · ${c.empty} to draw`);
    expect(text(renderToString(<ExportDialog doc={doc} issues={[]} onClose={none} onShowProblems={none} />))).toContain(drawnLine(c));
    const order = p.glyphs.map((_, i) => i);
    const font = text(renderToString(<FontTab project={p} tab={{}} setTab={none} sel={new Set()} setSel={none} current={null} onOpen={none} onAddGlyphs={none} onAddChars={none} order={order} madeHere />));
    expect(font).toMatch(new RegExp(`Not drawn yet ${c.empty} Drawn by hand 5 Made for you ${c.made} `));
    const map = renderToString(<FontMapPanel project={p} order={order} current={null} onPick={none} onOpen={none} onFiles={none} onAdd={none} />);
    expect(text(map)).toContain(`${c.empty} to draw`); expect(map).toContain(`${drawnText(c)} · `);
  });
});
