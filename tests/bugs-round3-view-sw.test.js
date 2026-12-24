import fs from 'node:fs';
import vm from 'node:vm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// src/sw-template.js run with a stand-in for the browser's cache and network
const start = (network) => {
  const on = {};
  const kept = { './': 'app', './guides': 'guides' };
  const caches = {
    match: async (req) => { const key = typeof req === 'string' ? req : `.${new URL(req.url).pathname}`; return kept[key] && { from: 'cache', body: kept[key] }; },
  };
  const self = { addEventListener: (name, fn) => { on[name] = fn; }, location: { origin: 'https://x.test' } };
  vm.runInNewContext(fs.readFileSync('src/sw-template.js', 'utf8'), { self, caches, fetch: network, URL, setTimeout, clearTimeout, Promise });
  return (path) => { let answer; on.fetch({ request: { method: 'GET', mode: 'navigate', url: `https://x.test${path}` }, respondWith: (p) => { answer = p; } }); return answer; };
};
const reply = (body, whole = Promise.resolve()) => ({ from: 'network', body, clone: () => ({ arrayBuffer: () => whole }) });

describe('the service worker answers a page', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('from the network while that answers, so a new version shows', async () => {
    expect(await start(async () => reply('new'))('/studio')).toMatchObject({ from: 'network', body: 'new' });
  });
  it('from the cache when the network never answers, or stops half-way', async () => {
    for (const network of [() => new Promise(() => {}), async () => reply('half', new Promise(() => {}))]) {
      const answer = start(network)('/studio');
      await vi.advanceTimersByTimeAsync(3000);
      expect(await answer).toMatchObject({ from: 'cache', body: 'app' });
    }
  });
  it('offline with the page of that address: a guide is not the app', async () => {
    const go = start(async () => { throw new TypeError('offline'); });
    expect(await go('/guides')).toMatchObject({ body: 'guides' });
    expect(await go('/typetester')).toMatchObject({ body: 'app' });
  });
});
