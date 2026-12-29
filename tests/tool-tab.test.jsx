// The Tool tab of the right panel: it stands first where a letter is drawn, and holds everything of the tool in folding groups.
import { describe, expect, it } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { SIDE_TABS, sideTab, sideTabs } from '../src/studio/sidePanel';
import { AidsParts } from '../src/studio/AidsPanel.jsx';
import { BrushGroups } from '../src/studio/BrushPanel.jsx';
import { BRUSHES } from '../src/fontlab/engine/brushes';
const none = () => {}; const panels = (html) => [...html.matchAll(/data-panel="([^"]+)"/g)].map(m => m[1]);
const aids = { tidy: 'off', hold: true, rulers: true, side: 'middle', square: 'off', steps: false };
const parts = (more) => renderToString(<AidsParts aids={aids} onAids={none} axis={null} middle={{ x: 0, y: 0 }} onAxis={none} rulers={0} onRulerTool={none} onUsual={none} onAgain={none} canAgain={false} {...more} />);
describe('the Tool tab', () => {
  it('stands first while a letter is drawn, and is not there on the pages without one', () => {
    expect(SIDE_TABS.map(x => x.id)).toEqual(['tool', 'layers', 'glyph', 'edit', 'history']); expect(sideTab(null, true)).toBe('tool'); expect(sideTab('layers', true)).toBe('layers');
    expect(sideTabs(false).map(x => x.id)).toEqual(['glyph', 'edit', 'history']); expect(sideTab('tool', false)).toBe('glyph'); expect(sideTabs(true, false).map(x => x.id)).toEqual(['layers', 'glyph', 'edit', 'history']); expect(sideTab('tool', true, false)).toBe('layers');
  });
  it('the aids are folding groups there, those of the tool in hand only', () => {
    expect(panels(parts({ panels: true, tool: 'brush' }))).toEqual(['tool-tidy', 'tool-rulers', 'tool-mirror', 'tool-font']); expect(panels(parts({ panels: true, tool: 'eraser' }))).toEqual(['tool-rulers', 'tool-mirror']); expect(panels(parts({ narrowBar: true, tool: 'brush' }))).toEqual([]);
  });
  it('a brush has its kinds, its tip and a name of one’s own', () => { const html = renderToString(<BrushGroups brush={BRUSHES[0]} onChange={none} shapeOf={null} glyphNames={[]} size={80} onSize={none} upm={1000} />); const at = panels(html); expect(at[0]).toBe('tool-brush'); expect(at).toContain('tool-nib'); expect(at.at(-1)).toBe('tool-keep'); });
  it('a brush of the first kind has each heading once, with its ends and its pressure folded', () => {
    const old = { id: 'round', name: 'Round pen', thin: 100, angle: 0, turn: 'stay', edge: 100, rough: 0, start: 0, end: 0, cap: 'round', pressure: 0, least: 15, feel: 0, speed: 0, swell: 0 };
    const html = renderToString(<BrushGroups brush={old} onChange={none} shapeOf={null} glyphNames={[]} size={80} onSize={none} upm={1000} />); expect(panels(html).slice(0, 4)).toEqual(['tool-brush', 'tool-nib', 'tool-ends', 'tool-moves']);
    expect(html.match(/>Tip</g)).toHaveLength(1); expect(html).toContain('Tip thickness'); expect(html).not.toContain('Thinnest'); expect(html).not.toContain('Thin start');
  });
});
