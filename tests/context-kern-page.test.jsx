// The Kerning page with three glyphs: the drawing with its gaps, and the list.
import React from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import ContextKern, { ThreeList } from '../src/studio/ContextKern.jsx';
import KerningTab from '../src/studio/KerningTab.jsx';
import { setKernIn } from '../src/fontlab/engine/contextKern.js';
import { setKern } from '../src/fontlab/engine/kerning.js';
import { threeOf, threeRows } from '../src/studio/kernThree.js';
import { boxFont } from './fea-font.helper.js';

const plain = (el) => renderToString(el).replace(/<!-- -->/g, ''); const noop = () => {}; const frame = { top: 900, bottom: -300 };
const page = (p, names, more = {}) => plain(<ContextKern project={p} gids={names.map(n => p.glyphs.findIndex(g => g.name === n))} frame={frame} onValue={noop} onStep={noop} at={0} total={1} onOnly={noop} nameOf={i => p.glyphs[i].name} {...more} />);

describe('three glyphs on the Kerning page', () => {
  it('has a gap on either side of a sign, each with its value and its pair', async () => {
    const p = setKernIn(setKern(await boxFont('latn'), 'T', 'period', -20), 'T', 'period', 'A', [-40, 15]); const html = page(p, ['T', 'period', 'A']);
    expect(html.match(/role="slider"/g)).toHaveLength(2); expect(html).toContain('aria-label="Room T period before A" aria-valuenow="-40"'); expect(html).toContain('aria-label="Room period A after T" aria-valuenow="15"'); expect(html).toContain('(pair −20)'); expect(html).toContain('the other gap'); expect(html).not.toContain('Only these three glyphs');
    expect(page(p, ['T', 'period', 'A'], { from: 'T period A' })).toContain('Only these three glyphs: an exception to T period A');
  });
  it('has one gap where the sign is a mark', async () => {
    const p = setKernIn(await boxFont('beng'), 'uni0995', 'uni09C1', 'uni09A4', [-30, -5]); const html = page(p, ['uni0995', 'uni09C1', 'uni09A4']);
    expect(html.match(/role="slider"/g)).toHaveLength(1); expect(html).toContain('aria-valuenow="-35"'); expect(html).toContain('Between uni0995 and uni09A4'); expect(html).not.toContain('the other gap');
  });
  it('has the numbers as the gaps stand, right to left too', async () => {
    const html = page(await boxFont('arab'), ['uni0627', 'uni060C', 'uni0644']); expect(html.indexOf('After uni060C')).toBeGreaterThan(-1); expect(html.indexOf('After uni060C')).toBeLessThan(html.indexOf('Before uni060C'));
    const left = page(await boxFont('latn'), ['T', 'period', 'A']); expect(left.indexOf('After period')).toBeGreaterThan(left.indexOf('Before period'));
  });
  it('lists them, and the page offers the list', async () => {
    const p = setKernIn(await boxFont('latn'), 'T', 'period', 'A', [-40, 15]); const idOf = new Map(p.glyphs.map((g, i) => [g.name, i])); const html = plain(<ThreeList project={p} rows={threeRows(p)} picked={null} frame={frame} idOf={idOf} threeOf={threeOf} charOf={() => null} onPick={noop} onRemove={noop} />);
    expect(html).toContain('−40'); expect(html).toContain('+15'); expect(plain(<KerningTab project={p} apply={noop} />)).toContain('<option value="three">Three letters</option>');
  });
});
