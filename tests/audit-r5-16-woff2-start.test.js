// Fifth round of the audit, area 16: the WOFF2 module in a page that sleeps.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { start } from '../src/utils/woff2Binding';

/** Timers as a browser has them after a sleep: whatever is due comes once, however long it was. */
const sleepy = () => {
  let now = 0; let last = 0; const timers = new Map();
  const add = (every) => (fn, ms) => { timers.set(++last, { fn, ms, at: now + ms, every }); return last; };
  vi.stubGlobal('setTimeout', add(false)); vi.stubGlobal('setInterval', add(true)); vi.stubGlobal('clearTimeout', id => timers.delete(id)); vi.stubGlobal('clearInterval', id => timers.delete(id));
  return { pass: (ms) => { now += ms; [...timers].filter(([, t]) => t.at <= now).sort((a, b) => a[1].at - b[1].at).forEach(([id, t]) => { if (!timers.has(id)) return; if (t.every) t.at = now + t.ms; else timers.delete(id); t.fn(); }); } };
};
const held = { ready: null, fail: null };
const slowModule = 'process; globalThis.__held.ready = () => { Module.compress = () => false; Module.onRuntimeInitialized(); }; globalThis.__held.fail = (e) => Module.onAbort(e);';
const begin = () => { globalThis.__held = held; let got = null; const p = start('compress', slowModule).then(() => { got = 'started'; }, (e) => { got = e.message; }); return { p, got: () => got }; };

describe('the WOFF2 module starts late', () => {
  afterEach(() => { vi.unstubAllGlobals(); delete globalThis.__held; });
  it('says at once why it could not start', async () => {
    const run = begin(); held.fail?.(new Error('out of memory')); await run.p; expect(run.got()).toMatch(/did not start: out of memory/);
  });
  it('is given up after twenty seconds of running without a word', async () => {
    const clock = sleepy(); const run = begin(); for (let i = 0; i < 20; i++) clock.pass(1000); await run.p; expect(run.got()).toMatch(/did not start/);
  });
  it('is not given up because the page slept', async () => {
    const clock = sleepy(); const run = begin(); clock.pass(60000); clock.pass(60000); held.ready(); await run.p; expect(run.got()).toBe('started');
  });
});
