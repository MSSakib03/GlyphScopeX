import { describe, it, expect } from 'vitest';
import fs from 'node:fs';

describe('page addresses on the live site', () => {
  it('serves the app at every address a page has, so a reload never ends in a 404', () => {
    const served = JSON.parse(fs.readFileSync('vercel.json', 'utf8')).rewrites.map(r => r.source);
    const code = fs.readFileSync('src/utils/route.js', 'utf8');
    const paths = [...code.matchAll(/path: '(\/[a-z]+)'/g)].map(m => m[1]);
    expect(paths).toContain('/studio');
    paths.forEach(p => expect(served).toContain(p));
    expect(JSON.parse(fs.readFileSync('vercel.json', 'utf8')).redirects.map(r => r.source)).toContain('/lab'); // old links
  });
});