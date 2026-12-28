import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderToString } from 'react-dom/server';
import { liveStore, perFrame, sameFlat, useLive, useSteady, slowly } from '../src/studio/liveStore.js';
import { CALM_MS, afterGesture, gestureBegan, gestureBusy, gestureEnded, gesturePulse, resetGestures } from '../src/fontlab/gesture.js';

describe('a store beside React', () => {
  it('keeps a value and tells those who listen, once for each change', () => {
    const s = liveStore(null); const heard = vi.fn();
    const stop = s.subscribe(heard);
    expect(s.get()).toBe(null);
    s.set({ x: 1, y: 2 });
    expect(s.get()).toEqual({ x: 1, y: 2 }); expect(heard).toHaveBeenCalledTimes(1);
    stop(); s.set({ x: 3, y: 4 });
    expect(heard).toHaveBeenCalledTimes(1); expect(s.get()).toEqual({ x: 3, y: 4 });
  });
  it('says nothing when the new value is the same as the old one', () => {
    const s = liveStore({ x: 1, y: 2 }); const heard = vi.fn(); s.subscribe(heard);
    const was = s.get();
    s.set({ x: 1, y: 2 });
    expect(heard).not.toHaveBeenCalled(); expect(s.get()).toBe(was); // (the same object: nothing that shows it is drawn again)
    s.set(null); s.set(null);
    expect(heard).toHaveBeenCalledTimes(1);
    s.set({ x: 1, y: 2, touch: undefined }); // one key more is another value
    expect(heard).toHaveBeenCalledTimes(2);
  });
  it('takes a function of the value before, and its own rule for what is the same', () => {
    const s = liveStore(1, (a, b) => Math.abs(a - b) < 1); const heard = vi.fn(); s.subscribe(heard);
    s.set(n => n + 0.5); expect(s.get()).toBe(1); expect(heard).not.toHaveBeenCalled();
    s.set(n => n + 2); expect(s.get()).toBe(3); expect(heard).toHaveBeenCalledTimes(1);
  });
  it('lets a listener leave while the others are being told', () => {
    const s = liveStore(0); const seen = [];
    const stopA = s.subscribe(() => { seen.push('a'); stopA(); });
    s.subscribe(() => seen.push('b'));
    s.set(1); s.set(2);
    expect(seen).toEqual(['a', 'b', 'b']);
  });
  it('compares flat objects, one key left out when asked', () => {
    expect(sameFlat({ a: 1, b: 2 }, { a: 1, b: 2 })).toBe(true);
    expect(sameFlat({ a: 1, b: 2 }, { a: 1, b: 3 })).toBe(false);
    expect(sameFlat({ a: 1, view: { s: 1 } }, { a: 1, view: { s: 2 } })).toBe(false);
    expect(sameFlat({ a: 1, view: { s: 1 } }, { a: 1, view: { s: 2 } }, 'view')).toBe(true);
    expect(sameFlat({ a: 1, view: null }, { a: 1 }, 'view')).toBe(false); // (a key that is not there is a difference)
    expect(sameFlat({ a: undefined, b: 1 }, { c: undefined, b: 1 })).toBe(false);
    expect(sameFlat(null, null)).toBe(true); expect(sameFlat(null, {})).toBe(false); expect(sameFlat(NaN, NaN)).toBe(true);
  });
  it('gives a component its value, or nothing when the component does not want it', () => {
    const s = liveStore({ x: 12, y: -3 });
    const Coords = ({ wanted }) => { const c = useLive(s, wanted); return <span>{c ? `x ${c.x} · y ${c.y}` : 'none'}</span>; };
    expect(renderToString(<Coords wanted />)).toBe('<span>x 12 · y -3</span>');
    expect(renderToString(<Coords wanted={false} />)).toBe('<span>none</span>');
  });
  it('hands out functions that call the newest of their name', () => {
    let got = null;
    const Show = ({ fn }) => { const steady = useSteady({ go: fn, none: null }); got = steady; return null; };
    renderToString(<Show fn={(a, b) => a + b} />);
    expect(got.go(2, 3)).toBe(5); expect(got.none(1)).toBe(undefined);
    expect(Object.keys(got)).toEqual(['go', 'none']);
  });
});

describe('once a frame', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });
  const frames = () => { const waiting = new Map(); let n = 0; return { frame: (fn) => { waiting.set(++n, fn); return n; }, unframe: (id) => waiting.delete(id), draw: () => { const all = [...waiting.values()]; waiting.clear(); all.forEach(fn => fn()); }, waiting }; };

  it('does the work once for the moves of one frame, with the last of them', () => {
    const f = frames(); const work = vi.fn(); const m = perFrame(work, f);
    m.ask(1); m.ask(2); m.ask(3);
    expect(work).not.toHaveBeenCalled(); expect(m.waiting()).toBe(true); expect(f.waiting.size).toBe(1);
    f.draw();
    expect(work.mock.calls).toEqual([[3]]); expect(m.waiting()).toBe(false);
    m.ask(4); f.draw();
    expect(work.mock.calls).toEqual([[3], [4]]);
    vi.advanceTimersByTime(1000); expect(work).toHaveBeenCalledTimes(2); // (the timers kept as a net were taken away)
  });
  it('does what waits at once when asked to, and not a second time in the frame', () => {
    const f = frames(); const work = vi.fn(); const m = perFrame(work, f);
    expect(m.flush()).toBe(false);
    m.ask('a'); expect(m.flush()).toBe(true);
    expect(work.mock.calls).toEqual([['a']]); expect(f.waiting.size).toBe(0);
    f.draw(); vi.advanceTimersByTime(1000);
    expect(work).toHaveBeenCalledTimes(1);
  });
  it('forgets what waits when dropped', () => {
    const f = frames(); const work = vi.fn(); const m = perFrame(work, f);
    m.ask('a'); m.drop(); f.draw(); vi.advanceTimersByTime(1000);
    expect(work).not.toHaveBeenCalled(); expect(m.waiting()).toBe(false);
    m.ask('b'); f.draw(); expect(work.mock.calls).toEqual([['b']]);
  });
  it('does not wait for a frame that never comes (a page that is hidden draws none)', () => {
    const work = vi.fn(); const m = perFrame(work, { frame: () => 1, unframe: () => {}, late: 100 });
    m.ask('a'); vi.advanceTimersByTime(99); expect(work).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1); expect(work.mock.calls).toEqual([['a']]);
  });
  it('works where there are no frames at all', () => {
    const work = vi.fn(); const m = perFrame(work, { frame: null, unframe: null, late: 20 });
    m.ask('a'); m.ask('b'); vi.advanceTimersByTime(20);
    expect(work.mock.calls).toEqual([['b']]);
  });
  it('takes a new move asked for by the work itself into the next frame', () => {
    const f = frames(); const seen = []; const m = perFrame((x) => { seen.push(x); if (x === 1) m.ask(2); }, f);
    m.ask(1); f.draw(); expect(seen).toEqual([1]); expect(m.waiting()).toBe(true);
    f.draw(); expect(seen).toEqual([1, 2]);
  });
});

describe('work that waits for the hand', () => {
  beforeEach(() => { vi.useFakeTimers(); resetGestures(); });
  afterEach(() => { resetGestures(); vi.useRealTimers(); });

  it('runs at once when nothing is being drawn', () => {
    const fn = vi.fn(); expect(gestureBusy()).toBe(false);
    afterGesture(fn); expect(fn).toHaveBeenCalledTimes(1);
  });
  it('waits while a stroke is drawn and for a short while after it', () => {
    const fn = vi.fn(); gestureBegan(); expect(gestureBusy()).toBe(true);
    afterGesture(fn); vi.advanceTimersByTime(2000); expect(fn).not.toHaveBeenCalled();
    gestureEnded(); expect(gestureBusy()).toBe(true);
    vi.advanceTimersByTime(CALM_MS - 10); expect(fn).not.toHaveBeenCalled();
    vi.advanceTimersByTime(20); expect(fn).toHaveBeenCalledTimes(1); expect(gestureBusy()).toBe(false);
    vi.advanceTimersByTime(10000); expect(fn).toHaveBeenCalledTimes(1);
  });
  it('goes on waiting when the next stroke begins inside that while', () => {
    const fn = vi.fn(); gestureBegan(); gestureEnded(); afterGesture(fn);
    vi.advanceTimersByTime(CALM_MS - 100); gestureBegan(); vi.advanceTimersByTime(1000); expect(fn).not.toHaveBeenCalled();
    gestureEnded(); vi.advanceTimersByTime(CALM_MS - 10); expect(fn).not.toHaveBeenCalled();
    vi.advanceTimersByTime(20); expect(fn).toHaveBeenCalledTimes(1);
  });
  it('does not wait for ever on a stroke that never ends', () => {
    const fn = vi.fn(); gestureBegan(); afterGesture(fn, 3000);
    vi.advanceTimersByTime(2999); expect(fn).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1); expect(fn).toHaveBeenCalledTimes(1);
    gestureEnded(); vi.advanceTimersByTime(5000); expect(fn).toHaveBeenCalledTimes(1);
  });
  it('can be called off', () => {
    const fn = vi.fn(); const other = vi.fn(); gestureBegan();
    const off = afterGesture(fn); afterGesture(other); off();
    gestureEnded(); vi.advanceTimersByTime(10000);
    expect(fn).not.toHaveBeenCalled(); expect(other).toHaveBeenCalledTimes(1);
  });
  it('counts a step of the wheel as a short gesture, and an end without a beginning as nothing', () => {
    gestureEnded(); expect(gestureBusy()).toBe(false);
    gesturePulse(); expect(gestureBusy()).toBe(true);
    const fn = vi.fn(); afterGesture(fn);
    vi.advanceTimersByTime(CALM_MS / 2); gesturePulse(); vi.advanceTimersByTime(CALM_MS - 10); expect(fn).not.toHaveBeenCalled();
    vi.advanceTimersByTime(20); expect(fn).toHaveBeenCalledTimes(1);
  });
});

describe('a store told of slowly', () => {
  it('tells at once, then at most once in its time, and the last value always arrives', () => {
    let clock = 0; let due = null; const store = liveStore({ x: 0 }); const seen = [];
    const slow = slowly(store, 100, { now: () => clock, later: (fn, wait) => { due = { fn, at: clock + wait }; return 1; }, sooner: () => { due = null; } });
    const off = slow.subscribe(() => seen.push(slow.get().x)); const run = (to) => { clock = to; if (due && due.at <= clock) { const go = due.fn; due = null; go(); } };
    store.set({ x: 1 }); run(0); for (let i = 2; i < 12; i++) { store.set({ x: i }); run(i * 8); } expect(seen).toEqual([1]);
    run(100); expect(seen).toEqual([1, 11]); store.set({ x: 20 }); off(); expect(due).toBe(null);
  });
});
