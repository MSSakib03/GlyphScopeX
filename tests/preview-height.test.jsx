import { describe, it, expect } from 'vitest';
import { createElement as h } from 'react';
import { renderToString } from 'react-dom/server';
import PreviewPanel from '../src/studio/PreviewPanel.jsx';

// The preview stands under the canvas: another height after the first stroke sizes the canvas anew, and the next stroke lands beside its place.

const box = [{ x: 0, y: 0, on: true }, { x: 0, y: 500, on: true }, { x: 300, y: 500, on: true }, { x: 300, y: 0, on: true }];
const glyph = (ch, contours = []) => ({ name: ch, unicodes: [ch.codePointAt(0)], advance: 400, contours, components: [] });
const project = { upm: 1000, glyphs: [{ name: '.notdef', unicodes: [], advance: 500, contours: [], components: [] }, glyph('n', [box]), ...[...'aeioutdmgh'].map(c => glyph(c))], design: { settings: { scripts: ['Latn'] } } };
const height = (props) => renderToString(h(PreviewPanel, { family: 'x', onText: () => {}, fallback: 'Text', onClose: () => {}, ...props })).match(/<section class="([^"]*)"/)[1].match(/h-\[[^\]]+\]/)[0];

describe('the preview under the canvas', () => {
  it('has one height: before the first stroke, with words for the letter in hand, and without', () => {
    const before = height({ blank: true, pale: 'Hamburg' }); expect(height({ project, gid: 1, onOpen: () => {} })).toBe(before); expect(height({})).toBe(before);
  });
});
