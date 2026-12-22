import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fill, useT } from '../src/fontlab/i18n.js';

const files = (dir) => readdirSync(dir).flatMap((f) => { const at = join(dir, f); return statSync(at).isDirectory() ? files(at) : /\.jsx?$/.test(f) ? [at] : []; });

describe('Studio texts', () => {
  it('fills in the parts in braces and leaves the rest as it is', () => {
    expect(fill('Glyphs')).toBe('Glyphs');
    expect(useT()('Nothing matches “{q}”.', { q: 'ক' })).toBe('Nothing matches “ক”.');
    expect(fill('{n} of {total}', { n: 0 })).toBe('0 of {total}');
  });
  it('has no language switch or Bangla dictionary', () => {
    const all = [...files('src/studio'), ...files('src/fontlab')];
    expect(all.filter(f => /\.bn\.js$/.test(f))).toEqual([]);
    expect(all.filter(f => /LANG_PREF|gsx\.lang|বাংলায় দেখুন/.test(readFileSync(f, 'utf8')))).toEqual([]);
  });
});
