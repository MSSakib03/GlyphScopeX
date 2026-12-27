import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
const said = vi.hoisted(() => []); vi.mock('react-hot-toast', () => { const t = (m, o) => { said.push([m, o]); return o?.id; }; t.dismiss = () => {}; return { default: t }; });
import { tip } from '../src/studio/hints.jsx';

// A tip on a phone stands over the letter: it must let the fingers through to the canvas (three fingers tapped on it did not redo).

const screen = (width, coarse) => { const kept = new Map(); vi.stubGlobal('window', { innerWidth: width, matchMedia: () => ({ matches: coarse }), localStorage: { getItem: k => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) } }); };
beforeEach(() => { said.length = 0; }); afterEach(() => vi.unstubAllGlobals());
describe('tips', () => {
  it('on a phone are one line that touches go through', () => { screen(360, true); expect(tip('a', 'Tap with two fingers')).toBe(true); expect(said[0][0]).toBe('Tap with two fingers'); expect(said[0][1]).toMatchObject({ id: 'tip', style: { pointerEvents: 'none' } }); expect(tip('a', 'again')).toBe(false); });
  it('elsewhere, and with something to do about them, are a card with buttons', () => { screen(1366, false); tip('b', 'Hello'); expect(typeof said[0][0]).toBe('function'); screen(360, true); tip('c', 'Do it', { label: 'Do', run: () => {} }); expect(typeof said[1][0]).toBe('function'); });
});
