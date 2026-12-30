// A part of the app that does not load: it is tried again, and only its own place says so.
import fs from 'node:fs';
import vm from 'node:vm';
import React, { Suspense } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import PartBoundary from '../src/components/PartBoundary.jsx';
import ViewErrorBoundary from '../src/components/ViewErrorBoundary.jsx';
import { lazyPart } from '../src/components/lazyPart.js';
import { partOf, partsLoading, retryParts, tried } from '../src/utils/partLoad.js';

const gone = () => Promise.reject(new TypeError('Failed to fetch dynamically imported module'));
const loaded = { default: () => <b>here</b> };
/** What React's `lazy` holds, read as React reads it: waits for the part, gives it or throws. */
const reach = async (type) => { for (;;) { try { return type._init(type._payload); } catch (e) { if (typeof e?.then !== 'function') throw e; await e.then(() => {}, () => {}); } } };

describe('a part that does not load', () => {
  it('is tried three times before anything is said', async () => {
    let n = 0; const load = () => (++n < 3 ? gone() : Promise.resolve(loaded)); const got = tried(load, [1, 1]); expect(partsLoading()).toBe(true);
    expect(await got).toBe(loaded); expect(n).toBe(3); expect(partsLoading()).toBe(false);
    await expect(tried(gone, [1, 1])).rejects.toMatchObject({ notLoaded: true }); expect(partsLoading()).toBe(false);
  });
  it('can be asked for again after that, and by leaving its place', async () => {
    let up = false; const part = partOf(() => (up ? Promise.resolve(loaded) : gone()), [1]); let heard = 0; part.hear(() => { heard++; });
    await expect(reach(part.now())).rejects.toMatchObject({ notLoaded: true }); expect(part.now()).toBe(part.now()); // (no endless asking by itself)
    up = true; retryParts(); expect(heard).toBe(1); expect(await reach(part.now())).toBe(loaded.default); const good = part.now(); retryParts(); part.leave(); expect(part.now()).toBe(good);
    const other = partOf(gone, []); const was = other.now(); await expect(reach(was)).rejects.toThrow(); other.leave(); expect(other.now()).not.toBe(was);
  });
  it('says so in its own place, with a way to try again; a window can be closed; on the canvas nothing is drawn', () => {
    const show = (kind, error, extra = {}) => { const b = new PartBoundary({ kind, onAgain() {}, children: 'x', ...extra }); b.state = PartBoundary.getDerivedStateFromError(error); return renderToString(b.render()); };
    const lost = Object.assign(new Error('x'), { notLoaded: true });
    expect(show('place', lost)).toContain('This part could not load'); expect(show('place', lost)).toContain('Try again'); expect(show('place', lost)).not.toContain('Close'); expect(show('place', new Error('y'))).toContain('could not open');
    expect(show('window', lost, { onClose() {} })).toMatch(/role="dialog"[\s\S]*Close/); expect(show('tool', lost)).toBe('');
    const Part = lazyPart(() => Promise.resolve(loaded)); expect(renderToString(<Suspense fallback="wait"><Part /></Suspense>)).toContain('wait');
  });
  it('a whole view that did not load can be asked for again too', async () => {
    const view = new ViewErrorBoundary({ children: 'x' }); view.setState = (s) => { view.state = { ...view.state, ...s }; }; view.state = ViewErrorBoundary.getDerivedStateFromError(Object.assign(new Error('x'), { notLoaded: true })); expect(renderToString(view.render())).toContain('Try again');
    const part = partOf(gone, []); const was = part.now(); await expect(reach(was)).rejects.toThrow(); view.again(); expect(view.render()).toBe('x'); expect(part.now()).not.toBe(was);
  });
  it('no part is fetched through React’s own lazy', () => {
    const all = fs.readdirSync('src', { recursive: true }).map(f => String(f).replace(/\\/g, '/')).filter(f => /\.jsx?$/.test(f) && f !== 'utils/partLoad.js'); expect(all.filter(f => /\blazy\(\s*\(/.test(fs.readFileSync(`src/${f}`, 'utf8')))).toEqual([]);
  });
});

it('the service worker goes to the network when its store can’t be read', async () => {
  const on = {}; const self = { addEventListener: (name, fn) => { on[name] = fn; }, location: { origin: 'https://x.test' } }; const fetch = vi.fn(async () => 'online');
  vm.runInNewContext(fs.readFileSync('src/sw-template.js', 'utf8'), { self, caches: { match: async () => { throw new Error('the store is being cleared'); } }, fetch, URL, setTimeout, clearTimeout, Promise });
  let answer; on.fetch({ request: { method: 'GET', mode: 'cors', url: 'https://x.test/assets/CheckMode-1.js' }, respondWith: (p) => { answer = p; } }); expect(await answer).toBe('online');
});
