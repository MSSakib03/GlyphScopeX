import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { Foot } from '../src/studio/SetUpColumn.jsx';

const f = (more) => ({ begin: 'svg', start: null, cps: [65], lacks: null, busy: false, create() {}, ...more });

describe('New font, the button that makes it', () => {
  it('says what it still waits for', () => {
    const html = renderToString(React.createElement(Foot, { f: f({ lacks: 'Choose the SVG files first.' }) }));
    expect(html).toContain('Choose the SVG files first.'); expect(html).toMatch(/data-create[^>]*disabled/);
    expect(renderToString(React.createElement(Foot, { f: f() }))).not.toContain('role="status"');
  });
  it('does so at the foot of a small screen too', () => {
    const src = fs.readFileSync('src/studio/NewFontWizard.jsx', 'utf8'); const foot = src.slice(src.indexOf('<footer'), src.indexOf('</footer>'));
    expect(foot).toContain('<Foot f={f}'); expect(foot).not.toContain('<Create ');
  });
});
