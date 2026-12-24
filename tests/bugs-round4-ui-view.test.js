import fs from 'node:fs';
import vm from 'node:vm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { missingInLine } from '../src/utils/compare';
import { colorsUnseen } from '../src/utils/typeTester';

// src/sw-template.js run with a stand-in for the browser's cache and network
const start = (network) => {
  const on = {}; const kept = { './': 'app' };
  const cache = { put: async (url, res) => { kept[url] = res.body; } };
  const caches = {
    open: async () => cache,
    match: async (req) => { const key = typeof req === 'string' ? req : req.url; return kept[key] && { from: 'cache', body: kept[key] }; },
  };
  const self = { addEventListener: (name, fn) => { on[name] = fn; }, location: { origin: 'https://x.test', href: 'https://x.test/sw.js' } };
  const code = fs.readFileSync('src/sw-template.js', 'utf8').replace('[/* __GUIDES__ */]', '["./merge-fonts"]').replace('__VERSION__', 'v1');
  vm.runInNewContext(code, { self, caches, fetch: network, URL, setTimeout, clearTimeout, Promise });
  return { kept, on, go: (path) => { let answer; on.fetch({ request: { method: 'GET', mode: 'navigate', url: `https://x.test${path}` }, respondWith: (p) => { answer = p; } }); return answer; } };
};
const reply = (body) => ({ ok: true, from: 'network', body, clone: () => ({ ok: true, body, arrayBuffer: async () => {} }) });
const after = (ms, body) => () => new Promise((resolve) => { setTimeout(() => resolve(reply(body)), ms); });

describe('a guide that is not kept (3035)', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });
  it('is waited for on a slow connection, and kept when it comes', async () => {
    const { go, kept } = start(after(6000, 'the guide'));
    const answer = go('/merge-fonts?from=x');
    await vi.advanceTimersByTimeAsync(7000);
    expect(await answer).toMatchObject({ from: 'network', body: 'the guide' });
    expect(kept['https://x.test/merge-fonts']).toBe('the guide');
  });
  it('gives way to the app offline, and other addresses do not wait', async () => {
    expect(await start(async () => { throw new TypeError('offline'); }).go('/merge-fonts')).toMatchObject({ body: 'app' });
    const answer = start(after(6000, 'late')).go('/studio');
    await vi.advanceTimersByTimeAsync(3000);
    expect(await answer).toMatchObject({ body: 'app' });
  });
  it('says which version it keeps', () => {
    const said = []; start(after(1, '')).on.message({ data: 'store', ports: [{ postMessage: (x) => said.push(x) }] });
    expect(said).toEqual(['glyphscopex-v1']);
  });
});

describe('the characters a font lacks in a set line (3036)', () => {
  const has = (s) => (ch) => s.includes(ch);
  it('are the signs, not the letter they stand on', () => {
    expect(missingInLine('কুক', { glyphs: [{ id: 5, cluster: 0 }, { id: 0, cluster: 0 }, { id: 5, cluster: 2 }] }, has('ক'))).toEqual(['ু']);
    // right to left: the glyphs come in the other order
    expect(missingInLine('بَب', { glyphs: [{ id: 3, cluster: 2 }, { id: 0, cluster: 0 }, { id: 3, cluster: 0 }] }, has('ب'))).toEqual(['َ']);
    expect(missingInLine('কু', { glyphs: [{ id: 0, cluster: 0 }] }, has(''))).toEqual(['ক', 'ু']);
  });
});

describe('a font whose colours only the browser draws (3016)', () => {
  const file = (tag) => { const v = new DataView(new ArrayBuffer(28)); v.setUint16(4, 1); [...tag].forEach((c, i) => v.setUint8(12 + i, c.charCodeAt(0))); return v.buffer; };
  it('is told from one drawn in colour, and from one without colours', () => {
    expect(colorsUnseen({ buffer: file('COLR'), color: null })).toBe(true); expect(colorsUnseen({ buffer: file('SVG '), color: null })).toBe(true);
    expect(colorsUnseen({ buffer: file('COLR'), color: { palettes: [], glyphCount: 1 } })).toBe(false); expect(colorsUnseen({ buffer: file('glyf'), color: null })).toBe(false); expect(colorsUnseen(null)).toBe(false);
  });
});
