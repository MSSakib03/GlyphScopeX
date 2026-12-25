import { describe, it, expect } from 'vitest';
import { BRUSHES, PATTERNS, cleanBrush, keepBrush, lastBrush, listOwnBrushes, paintsNew, removeOwnBrush, saveOwnBrush } from '../src/fontlab/engine/brushes.js';
import { BRUSH_GROUPS, BRUSH_SET, END_KINDS, brushById, cleanRecord, isNewBrush, readBrush } from '../src/fontlab/engine/brushSet.js';

// A brush read back from anywhere (a saved file, the browser's storage, an older version) is whole
// and in range, and stays what it was: an old brush old, a brush of the new form new.

const memory = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m }; };
const through = (v) => JSON.parse(JSON.stringify(v));

describe('cleaning a brush', () => {
  it('leaves every brush of the set as it is, also after being stored as text', () => {
    BRUSH_SET.forEach((b) => {
      expect(isNewBrush(b)).toBe(true); expect(b.version).toBe(2);
      expect(cleanBrush(b)).toEqual(b);
      expect(cleanBrush(through(b))).toEqual(b);
      expect(cleanRecord(cleanRecord(b))).toEqual(cleanRecord(b));
    });
  });

  it('has every brush in a group that exists, with a name, a line about it and an id of its own', () => {
    const ids = new Set();
    BRUSH_SET.forEach((b) => {
      expect(BRUSH_GROUPS).toContain(b.group); expect(b.name.length).toBeGreaterThan(2); expect(b.about.length).toBeGreaterThan(10);
      expect(ids.has(b.id)).toBe(false); ids.add(b.id);
      expect(END_KINDS).toContain(b.ends.entry.kind); expect(END_KINDS).toContain(b.ends.exit.kind);
      expect(brushById(b.id)).toBe(b);
    });
    // every group but the patterns of the first engine has brushes
    BRUSH_GROUPS.filter(g => BRUSH_SET.some(b => b.group === g)).forEach(g => expect(BRUSH_SET.filter(b => b.group === g).length).toBeGreaterThan(2));
    expect(BRUSH_SET.filter(b => b.group === 'Pens of the script').map(b => b.id)).toEqual(expect.arrayContaining(['bangla-reed', 'deva-reed']));
    expect(brushById('none')).toBe(null);
  });

  it('keeps a brush of the first engine in its own form', () => {
    BRUSHES.forEach((b) => {
      const c = cleanBrush(b);
      expect(isNewBrush(c)).toBe(false); expect(c.version).toBeUndefined(); expect(c.nib).toBeUndefined();
      expect(cleanBrush(through(c))).toEqual(c); expect(cleanBrush(c)).toEqual(c);
      ['thin', 'angle', 'edge', 'pressure', 'least', 'speed', 'swell', 'start', 'end', 'rough'].forEach(k => expect(Number.isFinite(c[k])).toBe(true));
    });
    // old data with parts missing or out of range
    const old = cleanBrush({ id: 'reed', thin: 900, angle: 'x', rough: -5 });
    expect(old.thin).toBe(100); expect(old.angle).toBe(62); expect(old.rough).toBe(0); expect(old.turn).toBe('stay');
    expect(cleanBrush(null).id).toBe('round'); expect(cleanBrush({}).id).toBe('round');
    PATTERNS.forEach((p) => { const c = cleanBrush(p); expect(c.motif).toBe(p.motif); expect(paintsNew(c)).toBe(false); });
  });

  it('puts a brush of the new form in range, whatever was written into it', () => {
    const b = cleanBrush({ version: 2, id: 7, nib: { shape: 'rect', thinness: -1, angle: 500, tines: 99 }, moves: [{ from: 'nonsense', to: 'size' }, { from: 'pressure', to: 'size', curve: { x0: 0, x1: 1, y0: 0.2, y1: 1 } }, 'x'], ends: { entry: { kind: 'taper', length: 99 }, exit: { kind: 'what' } }, rough: 7, least: -2, follow: 3, stamp: 'a', hollow: 5, side: 'up' });
    expect(b.version).toBe(2); expect(b.id).toBe('7');
    expect(b.nib.thinness).toBeGreaterThan(0); expect(b.nib.angle).toBeGreaterThanOrEqual(0); expect(b.nib.angle).toBeLessThan(180); expect(b.nib.tines).toBeLessThanOrEqual(8);
    expect(b.moves.every(m => m && typeof m === 'object' && m.from !== 'nonsense')).toBe(true); expect(b.moves.length).toBe(1);
    expect(b.ends.entry.kind).toBe('taper'); expect(b.ends.entry.length).toBeLessThanOrEqual(8); expect(b.ends.exit.kind).toBe('nib');
    expect(b.rough).toBe(1); expect(b.least).toBe(0); expect(b.follow).toBe(1); expect(b.hollow).toBeLessThanOrEqual(0.9); expect(b.side).toBe('both');
    expect(cleanBrush(b)).toEqual(b);
    // a nib alone makes it a brush of the new form
    const bare = cleanBrush({ nib: { shape: 'rect', angle: 135 } });
    expect(isNewBrush(bare)).toBe(true); expect(bare.nib.angle).toBe(135); expect(bare.ends.entry.kind).toBe('nib'); expect(bare.moves).toEqual([]);
  });

  it('reads a brush of the first engine into the new form, the same one each time', () => {
    BRUSHES.forEach((b) => {
      const c = cleanBrush(b); const rec = readBrush(c, c);
      expect(rec.version).toBe(2); expect(rec.id).toBe(b.id);
      expect(rec.nib.thinness).toBeCloseTo(b.thin / 100, 6);
      expect(readBrush(c, c)).toBe(rec);
      expect(cleanRecord(rec)).toEqual(rec);
    });
    expect(readBrush(cleanBrush(BRUSHES.find(b => b.id === 'round'))).nib.shape).toBe('ellipse');
    expect(readBrush(cleanBrush(BRUSHES.find(b => b.id === 'broad'))).nib.shape).toBe('rect');
    expect(readBrush(cleanBrush(BRUSHES.find(b => b.id === 'ribbon'))).follow).toBe(0);
    expect(readBrush(cleanBrush(BRUSHES.find(b => b.id === 'pointed'))).moves.map(m => m.from)).toEqual(['pressure', 'direction']);
    // a brush of the new form is read as itself
    const reed = brushById('bangla-reed'); expect(readBrush(reed)).toEqual(reed); expect(readBrush(reed)).toBe(readBrush(reed));
  });

  it('saves a brush of one\'s own in either form and gives it back whole', () => {
    const store = memory();
    const mine = saveOwnBrush('  My reed ', { ...brushById('bangla-reed'), nib: { ...brushById('bangla-reed').nib, angle: 128 }, least: 0.08 }, store);
    expect(mine).toMatchObject({ version: 2, id: 'own-my reed', name: 'My reed', own: true }); expect(mine.nib.angle).toBe(128);
    saveOwnBrush('Old qalam', { ...BRUSHES.find(b => b.id === 'reed'), angle: 70 }, store);
    const list = listOwnBrushes(store);
    expect(list.map(b => b.name)).toEqual(['My reed', 'Old qalam']);
    expect(isNewBrush(list[0])).toBe(true); expect(list[0].nib.angle).toBe(128); expect(list[0].least).toBe(0.08); expect(list[0].own).toBe(true);
    expect(isNewBrush(list[1])).toBe(false); expect(list[1].angle).toBe(70);
    expect(cleanBrush(list[0])).toEqual(list[0]);
    // saving under the same name replaces
    saveOwnBrush('my reed', { ...mine, nib: { ...mine.nib, angle: 140 } }, store);
    expect(listOwnBrushes(store)).toHaveLength(2); expect(listOwnBrushes(store).find(b => b.id === 'own-my reed').nib.angle).toBe(140);
    expect(removeOwnBrush('own-my reed', store).map(b => b.name)).toEqual(['Old qalam']);
    expect(saveOwnBrush('   ', mine, store)).toBe(null);
    // what was stored was spoilt by hand: still a whole brush
    store.setItem('gsx-brushes', JSON.stringify([{ name: 'Broken', version: 2, nib: { shape: 'rect', thinness: 'thin' }, ends: 4 }, { noName: true }, null]));
    const broken = listOwnBrushes(store);
    expect(broken).toHaveLength(1); expect(broken[0].nib.shape).toBe('rect'); expect(broken[0].nib.thinness).toBeGreaterThan(0); expect(broken[0].ends.exit.kind).toBe('nib');
  });

  it('remembers the brush used last in either form', () => {
    const store = memory();
    keepBrush(brushById('deva-reed'), 0.09, store);
    expect(lastBrush(store).size).toBe(0.09); expect(lastBrush(store).brush).toMatchObject({ version: 2, id: 'deva-reed' }); expect(lastBrush(store).brush.nib.angle).toBe(135);
    keepBrush(cleanBrush(BRUSHES[2]), 0.1, store);
    expect(isNewBrush(lastBrush(store).brush)).toBe(false); expect(lastBrush(store).brush.id).toBe('broad');
    expect(lastBrush(memory())).toBe(null);
  });
});
