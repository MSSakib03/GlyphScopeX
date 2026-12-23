import { describe, it, expect } from 'vitest';
import { createTrail } from '../src/studio/trail.js';

/** A window whose history works like a browser's. */
const fakeWindow = () => {
  const all = [{ state: null }]; let i = 0; const on = new Set();
  const history = { get state() { return all[i].state; }, pushState: (s) => { all.length = i + 1; all.push({ state: s }); i++; }, replaceState: (s) => { all[i] = { state: s }; }, go: (n) => { const to = i + n; if (to < 0 || to >= all.length) return; i = to; on.forEach(f => f({ state: all[i].state })); } };
  return { history, sessionStorage: { setItem() {}, getItem: () => null }, addEventListener: (_, f) => on.add(f), removeEventListener: (_, f) => on.delete(f), at: () => i };
};
const P = (key) => ({ key, label: key });
const begin = () => { const w = fakeWindow(); const t = createTrail(w); let now = null; const visit = (k) => { now = k; t.record(P(k)); }; t.start((p) => { now = p.key; t.record(P(p.key)); }); return { w, t, visit, now: () => now }; };

describe('Back and Forward in the Studio', () => {
  it('goes one step at a time, both ways, and a new step drops what was ahead', () => {
    const { t, visit, now } = begin(); ['home', 'font', 'ka', 'design'].forEach(visit);
    expect(t.labelAt(-1)).toBe('ka'); t.back(); expect(now()).toBe('ka'); t.back(); expect(now()).toBe('font'); expect(t.labelAt(1)).toBe('ka');
    t.forward(); expect(now()).toBe('ka'); visit('info'); expect(t.labelAt(1)).toBe(null); t.back(); expect(now()).toBe('ka'); t.back(); t.back(); expect(now()).toBe('home'); expect(t.labelAt(-1)).toBe(null); expect(t.back()).toBe(false);
  });
  it('closes what is open first, and stays where one is', () => {
    const { t, visit, now } = begin(); ['home', 'ka'].forEach(visit); let open = true; let shut; shut = t.open(() => { open = false; shut(); });
    t.back(); expect(open).toBe(false); expect(now()).toBe('ka'); t.back(); expect(now()).toBe('home');
  });
  it('a dialog closed by its button leaves no empty step', () => {
    const { t, visit, now } = begin(); ['home', 'ka'].forEach(visit); t.open(() => {})(); expect(t.labelAt(-1)).toBe('home'); t.back(); expect(now()).toBe('home'); t.forward(); expect(now()).toBe('ka');
    t.open(() => {})(); visit('kha'); expect(t.list().map(x => x.label)).toEqual(['home', 'ka', 'kha']); t.back(); expect(now()).toBe('ka');
  });
  it('passing quickly through letters is one step', () => {
    const { t, visit } = begin(); visit('font'); ['a', 'b', 'c'].forEach(k => t.record({ ...P(k), soft: true })); expect(t.list().map(x => x.label)).toEqual(['font', 'c']);
  });
});
