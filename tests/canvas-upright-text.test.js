// Words of a script written downwards as columns: how large they may be (uprightText.js).
import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup as html } from 'react-dom/server';
import Stand from '../src/studio/Stand.jsx';
import { Upright, columnSize } from '../src/studio/uprightText.js';
import { GlyphThumb } from '../src/studio/FontTab.jsx';

const project = { upm: 1000, glyphs: [{ name: '.notdef', unicodes: [], advance: 500 }, { name: 'uni1820', unicodes: [0x1820], advance: 500, contours: [], components: [] }, { name: 'n', unicodes: [0x6E], advance: 600, contours: [], components: [] }] };
const on = (el, value = true) => html(React.createElement(Upright, { value }, el)); const thumb = (gid) => React.createElement(GlyphThumb, { project, gid, frame: { top: 800, bottom: -200 } });

describe('a script written downwards beside the canvas', () => {
  it('sets the longest word as large as it fits, within limits', () => {
    expect(columnSize(project, 'ᠠᠠᠠᠠ ᠠ', 80, 56)).toBe(40); expect(columnSize(project, 'ᠠ', 80, 56)).toBe(56); expect(columnSize(project, 'ᠠ'.repeat(40), 80, 56)).toBe(12); expect(columnSize(project, '', 80, 56)).toBe(56); expect(columnSize(null, 'ᠠᠠ', 60, 56)).toBe(50);
  });
  it('stands its letters and its drawn cells upright, and only when that is on', () => {
    expect(on(React.createElement(Stand, null, 'ᠠ'))).toContain('vertical-lr'); expect(on(React.createElement(Stand, null, 'ᠠ'), false)).toBe('ᠠ');
    expect(on(thumb(1))).toContain('rotate(90) scale(1,-1)'); expect(on(thumb(1), false)).not.toContain('rotate');
  });
  it('leaves every other script exactly as it was', () => {
    expect(on(React.createElement(Stand, null, 'n'))).toBe('n'); expect(on(thumb(2))).toBe(on(thumb(2), false)); expect(on(thumb(2))).toContain('viewBox="0 -800 600 1000"');
  });
});
