// The new-font wizard: what is chosen is never under the list of what the search found.
import { describe, expect, it } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import NewFontWizard from '../src/studio/NewFontWizard.jsx';

describe('the languages of a new font', () => {
  it('stand above the search field, so the list it opens downwards cannot cover a chip’s ×', () => {
    const html = renderToString(React.createElement(NewFontWizard, { long: true }));
    const chip = html.indexOf('aria-label="Remove English"'); const field = html.indexOf('aria-label="Search languages and scripts"'); const common = html.indexOf('aria-label="Common languages"');
    expect(chip).toBeGreaterThan(0); expect(field).toBeGreaterThan(0);
    expect(chip).toBeLessThan(field); expect(field).toBeLessThan(common);
  });
});
