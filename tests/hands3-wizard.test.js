// The page of a new font: three columns, and what the font holds opens in its place under the line that counts it.
import { describe, expect, it } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import NewFontWizard from '../src/studio/NewFontWizard.jsx';

const page = (props) => renderToString(React.createElement(NewFontWizard, props)).replace(/<!-- -->/g, '');
describe('a new font', () => {
  it('goes from the script to the style to the set-up, with a sound choice in each', () => {
    const html = page({}); const at = ['aria-label="Find a script"', 'data-types="Latn"', 'aria-label="Name of the font"', 'data-create'].map(x => html.indexOf(x)); at.forEach(i => expect(i).toBeGreaterThan(0)); expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(html).toMatch(/data-script="Latn"[^>]*aria-checked="true"/); expect(html).toMatch(/aria-checked="true"[^>]*data-type="sans"/); expect(html).not.toMatch(/disabled=""[^>]*>Create/);
    expect(html).toMatch(/aria-checked="true" aria-disabled="true" title="Always in the font"[^>]*>Basic/);
  });
  it('the sets of letters stand under the line that counts them', () => { expect(page({})).not.toContain('data-picked'); const html = page({ first: 'characters' }); expect(html.indexOf('data-picked')).toBeGreaterThan(html.indexOf('data-page="characters"')); expect(html.indexOf('data-picked')).toBeLessThan(html.indexOf('data-page="heights"')); });
});
