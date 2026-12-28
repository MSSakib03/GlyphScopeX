import { describe, it, expect } from 'vitest';
import { BENDS, DIVIDER, FOLD, ICON, LAYOUT, MAIN, MORE, MORE_BARE, PHONE_STRIP, SHAPES, fitToolbar, levels, named, namedAt, placeCard, stripButton, widthOf } from '../src/studio/toolbarFit.js';
import { TOOLS, LINE_TOOLS } from '../src/studio/tools.js';
import { VIEW_AIDS, aidOn, changedAids, stripAids, stripFit } from '../src/studio/viewAids.js';

// The toolbar by its width: names go first, then groups fold into More; and what the canvas shows, by name.

const NAMES = { ...Object.fromEntries([...TOOLS, ...LINE_TOOLS].map(x => [x.id, x.name])), text: 'Text', conjuncts: 'Conjuncts', show: 'View', shape: 'Shapes', bend: 'Bend' };
const groups = LAYOUT.map(g => ({ id: g.id, items: g.items.map(id => ({ id, name: NAMES[id] })) }));
const count = (fit) => groups.filter(g => !fit.more.includes(g.id)).reduce((n, g) => n + g.items.length, 0);

describe('the toolbar by its width', () => {
  it('every tool has its place in the layout, once', () => {
    const ids = LAYOUT.flatMap(g => g.items); expect(new Set(ids).size).toBe(ids.length); expect(ids.every(id => NAMES[id])).toBe(true);
    [...TOOLS, ...LINE_TOOLS].forEach(x => expect(SHAPES.includes(x.id) ? 'shape' : BENDS.includes(x.id) ? 'bend' : x.id, x.id).toBeOneOf(ids)); expect(ids).toHaveLength(25);
    expect(SHAPES).toEqual(TOOLS.filter(x => x.group === 'shape' && x.id !== 'ruler').map(x => x.id)); // the ones behind the one Shapes button
    FOLD.forEach(id => expect(LAYOUT.some(g => g.id === id)).toBe(true)); ['paint', 'show'].forEach(id => expect(FOLD).not.toContain(id)); expect(MAIN).toContain('paint');
  });
  it('with room for all, every tool stands in the open with its name', () => {
    const fit = fitToolbar(2174, groups); expect(fit).toMatchObject({ at: 0, names: true, more: [] }); expect(count(fit)).toBe(25); expect(fit.width).toBeLessThanOrEqual(2174);
    expect(fitToolbar(1540, groups).names).toBe(true); // 1920 px wide window
  });
  it('less room: the names go first, those of the brushes and the points last; every tool is still in the open', () => {
    const some = fitToolbar(1156, groups); expect(some).toMatchObject({ at: 1, names: 'main', more: [] }); expect(namedAt(some, 'paint')).toBe(true); expect(namedAt(some, 'cut')).toBe(false); // 1536
    const none = fitToolbar(widthOf(levels()[2], groups), groups); expect(none).toMatchObject({ at: 2, names: false, more: [] }); expect(count(none)).toBe(25);
  });
  it('still less: the groups used least fold into More, one after another, and the brushes never', () => {
    const w1366 = fitToolbar(986, groups); expect(w1366).toMatchObject({ at: 2, names: false, more: [] }); // (every tool stands in the open at 1366, with the conjuncts tool too)
    const latin = groups.map(g => ({ ...g, items: g.items.filter(x => x.id !== 'conjuncts') })); expect(fitToolbar(986, latin)).toMatchObject({ at: 2, more: [] }); // (without it every tool stands in the open at 1366)
    const w1280 = fitToolbar(900, groups); expect(w1280).toMatchObject({ more: ['view'], bare: true }); expect(count(w1280)).toBe(23); // (only Hand and Zoom wait)
    const w1024 = fitToolbar(644, groups); expect(count(w1024)).toBeGreaterThanOrEqual(14); expect(w1024.more).not.toContain('rulers');
    let last = 26; for (let w = 2200; w >= 200; w -= 20) { const f = fitToolbar(w, groups); expect(count(f)).toBeLessThanOrEqual(last); last = count(f); if (f.at < levels().length - 1) expect(f.width - (f.bare ? MORE - MORE_BARE : 0)).toBeLessThanOrEqual(w); expect(f.more).toEqual(FOLD.slice(0, f.more.length)); }
    const least = fitToolbar(100, groups); expect(least.at).toBe(levels().length - 1); expect(groups.filter(g => !least.more.includes(g.id)).map(g => g.id)).toEqual(['paint', 'show']);
  });
  it('the width of a level: buttons, a thin line between groups, and More when something is folded', () => {
    const two = [{ id: 'a', items: [{ id: 'x', name: 'Brush' }, { id: 'y', name: 'Rectangle' }] }, { id: 'b', items: [{ id: 'z', name: 'Hand' }] }, { id: 'c', items: [] }];
    expect(widthOf({ names: false, more: [] }, two)).toBe(3 * ICON + DIVIDER); expect(widthOf({ names: false, more: ['b'] }, two)).toBe(2 * ICON + MORE + DIVIDER);
    expect(widthOf({ names: true, more: [] }, two)).toBe(named('Brush') + named('Rectangle') + named('Hand') + DIVIDER); expect(named('Pen')).toBe(50); expect(named('Rectangle')).toBeGreaterThan(named('Brush'));
  });
  it('a folded row with room left takes the most used tools out of More, one by one', () => {
    const tablet = fitToolbar(384, groups, { icon: 42 }); expect(tablet.more).toContain('pick'); expect(tablet.extra).toEqual(['points', 'select']); expect(tablet.bare).toBe(true); // (a tablet of 820 px: Contour and Select stand beside the brushes)
    const used = (f, icon) => widthOf(f, groups, { icon }) - (f.bare ? MORE - MORE_BARE : 0) + f.extra.length * icon + new Set(f.extra.map(id => groups.find(g => g.items.some(x => x.id === id)).id)).size * DIVIDER;
    for (let w = 250; w <= 1100; w += 7) for (const icon of [34, 42]) { const f = fitToolbar(w, groups, { icon }); if (f.at < levels().length - 1 || f.extra.length) expect(used(f, icon)).toBeLessThanOrEqual(w); f.extra.forEach(id => expect(f.more).toContain(groups.find(g => g.items.some(x => x.id === id)).id)); }
    expect(fitToolbar(3000, groups).extra).toEqual([]);
  });
  it('a touch screen has wider buttons: fewer stand in the open in the same room', () => {
    const mouse = fitToolbar(700, groups); const finger = fitToolbar(700, groups, { icon: 42 }); expect(count(finger)).toBeLessThan(count(mouse)); expect(finger.width - (finger.bare ? MORE - MORE_BARE : 0)).toBeLessThanOrEqual(700);
    expect(fitToolbar(300, groups, { icon: 42 }).more).toContain('pick');
  });
  it('the card of a button stays in the window, under its button, however near the edge that is', () => {
    const home = { left: 900, right: 932, bottom: 81 }; expect(placeCard(home, 352, 'right', 1280, 720)).toEqual({ left: 580, top: 85, maxHeight: 627 });
    expect(placeCard({ left: 20, right: 52, bottom: 81 }, 352, 'right', 1280, 720).left).toBe(8); expect(placeCard({ left: 1200, right: 1232, bottom: 81 }, 208, 'left', 1280, 720).left).toBe(1064);
    expect(placeCard(home, 352, 'right', 1280, 120).maxHeight).toBe(96);
  });
  it('names switched off, or a level found too wide when measured: it begins further on', () => {
    expect(fitToolbar(3000, groups, { names: false })).toMatchObject({ at: 2, names: false }); expect(fitToolbar(3000, groups, { from: 4 }).at).toBe(4); expect(fitToolbar(3000, groups, { from: 99 }).at).toBe(levels().length - 1);
  });
  it('a phone: six tools, the way out and More in the strip, each 40 px or more down to 328 px', () => {
    expect(PHONE_STRIP).toEqual(['points', 'brush', 'pencil', 'eraser', 'stroke', 'ruler']); expect(stripButton(360)).toBe(44); expect(stripButton(328)).toBe(40); expect(stripButton(412)).toBe(50);
  });
});

describe('what the canvas shows', () => {
  it('every aid has a name and a line that says what it is for', () => {
    expect(VIEW_AIDS).toHaveLength(18); VIEW_AIDS.forEach((a) => { expect(a.name.length).toBeGreaterThan(3); expect(a.about).toMatch(/\.$/); expect(typeof a.on).toBe('boolean'); });
    expect(VIEW_AIDS.map(a => a.name)).toEqual(expect.arrayContaining(['Curvature comb', 'Thickness map', 'Points', 'Edge numbers', 'Pale letter']));
  });
  it('on and off: the usual when nothing was chosen; the anchor tool shows the marks', () => {
    const by = (k) => VIEW_AIDS.find(a => a.key === k);
    expect(aidOn(by('points'))).toBe(true); expect(aidOn(by('comb'))).toBe(false); expect(aidOn(by('comb'), { comb: true })).toBe(true); expect(aidOn(by('points'), { points: false })).toBe(false);
    expect(aidOn(by('cloud'), {}, 'anchor')).toBe(true); expect(aidOn(by('cloud'), {}, 'brush')).toBe(false); expect(aidOn(by('cloud'), { cloud: false }, 'anchor')).toBe(false);
  });
  it('the strip beside the canvas holds every aid of a letter at a fixed place, in one column where there is height for it', () => {
    const all = stripAids().flat(); expect(all.map(a => a.key).sort()).toEqual(VIEW_AIDS.map(a => a.key).filter(k => k !== 'kerning').sort()); expect(stripAids()[1].map(a => a.key)).toEqual(['parts', 'grid', 'comb', 'thick', 'directions', 'inflections', 'weak', 'advice', 'cloud']);
    expect(stripFit(600, all.length)).toEqual({ size: 28, columns: 1 }); expect(stripFit(420, all.length)).toEqual({ size: 22, columns: 1 }); expect(stripFit(300, all.length)).toEqual({ size: 22, columns: 2 });
    expect(stripFit(740, all.length, true)).toEqual({ size: 40, columns: 1 }); expect(stripFit(480, all.length, true)).toEqual({ size: 40, columns: 2 });
    expect(changedAids({})).toBe(0); expect(changedAids({ comb: true, points: false, fill: true })).toBe(2); expect(changedAids({}, 'anchor')).toBe(0);
  });
});
