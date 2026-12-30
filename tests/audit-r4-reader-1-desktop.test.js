// The same words stand in the Windows app, where there is no browser: what backing up and copying as SVG say must be true there too.
import fs from 'node:fs';
import { describe, it, expect } from 'vitest';

const said = (file, about) => fs.readFileSync(new URL(`../src/studio/${file}`, import.meta.url), 'utf8').split('\n').filter(l => about.test(l) && !/^\s*(\/\/|\*|\/\*)/.test(l));

describe('The words of the new features in the desktop app', () => {
  it.each([['StudioHome.jsx', /Every project in one ZIP|A backup keeps them safe/, 2], ['Studio.jsx', /in one ZIP\. Keep it/, 1], ['StudioEditor.jsx', /Use File › Download as SVG/, 1]])('%s speaks of no browser', (file, about, n) => {
    const lines = said(file, about); expect(lines).toHaveLength(n); for (const l of lines) expect(l).not.toMatch(/browser/i);
  });
});
