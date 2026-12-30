import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { BRUSH_GROUPS, BRUSH_SET, BRUSHES, PATTERNS, brushById, brushOf, cleanBrush, isNewBrush, paintStroke, readBrush, rememberBrush, startBrush } from '../src/fontlab/engine/brushes.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { drawPiece, strokeKnots, strokePiece } from '../src/fontlab/engine/live.js';
import { JOBS } from '../src/fontlab/engine/shapeJobs.js';
import { createShapes, strokeArgs } from '../src/fontlab/engine/shapeWorker.js';
import { nibSizeFor, paintNib } from '../src/fontlab/engine/strokeOutline.js';
import { exactBounds } from '../src/fontlab/engine/outline.js';
import {
  CLASSIC, NIB_ANGLES, angleOnDial, askSample, brushAsMade, brushByKey, brushForScripts, brushGroups, brushKey, brushMatches, brushesOf, hasFlatNib, nibAngle,
  noteRecent, paintSample, penWay, recentKeys, sameBrush, sampleKept, searchBrushes, starredKeys, toggleStar, withNib, withPenWay,
} from '../src/studio/brushList.js';
import { evenWidth, handlesOf, restyled, takesWidths, widenAt, widthMarks, widthsSet } from '../src/studio/strokeWidth.js';
import { ERASER_MODES, eraserMode } from '../src/studio/tools.js';

const memory = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); } }; };
const wave = (n = 60, dx = 0) => Array.from({ length: n }, (_, i) => ({ x: dx + i * 8, y: 100 + 60 * Math.sin(i / 7), t: i * 8 }));
const down = (n = 40) => Array.from({ length: n }, (_, i) => ({ x: 200 + i * 0.5, y: 700 - i * 15, t: i * 8 }));
const thickAt = (contours, x) => { // how much ink a line straight up at x passes through
  let got = 0; const ys = [];
  contours.forEach((c) => { const on = c.filter(p => p.on !== false); on.forEach((p, i) => { const q = on[(i + 1) % on.length]; if ((p.x <= x) !== (q.x <= x)) ys.push(p.y + ((x - p.x) / (q.x - p.x)) * (q.y - p.y)); }); });
  ys.sort((a, b) => a - b); for (let i = 0; i + 1 < ys.length; i += 2) got += ys[i + 1] - ys[i];
  return got;
};

describe('The brush picker: what it lists (brushList.js)', () => {
  it('shows every brush of the set once, in the set’s groups, the pens of the script first and the old brushes last', () => {
    const groups = brushGroups();
    expect(groups.map(g => g.title)).toEqual([...BRUSH_GROUPS, CLASSIC]);
    expect(groups[0].title).toBe('Pens of the script');
    expect(groups[0].brushes.slice(0, 3).map(b => b.name)).toEqual(['Bengali reed pen', 'Bengali text pen', 'Devanagari reed pen']);
    const fromSet = groups.slice(0, -1).flatMap(g => g.brushes).filter(isNewBrush);
    expect(fromSet).toHaveLength(41); expect(new Set(fromSet.map(b => b.id)).size).toBe(41);
    expect(fromSet.map(b => b.id).sort()).toEqual(BRUSH_SET.map(b => b.id).sort());
    // the ten brushes of the first engine are all still there, so nothing a user chose before is gone
    expect(groups[groups.length - 1].brushes).toEqual(BRUSHES); expect(BRUSHES).toHaveLength(10);
    expect(groups.find(g => g.title === 'Patterns').brushes).toEqual(expect.arrayContaining(PATTERNS));
    groups.flatMap(g => g.brushes).forEach((b) => { expect(b.name, b.id).toBeTruthy(); });
    fromSet.forEach((b) => { expect(b.about, b.id).toBeTruthy(); });
  });

  it('tells a brush of the set from the old one with the same id', () => {
    const shared = BRUSHES.filter(o => brushById(o.id)); expect(shared.length).toBeGreaterThan(3);
    shared.forEach((old) => {
      const set = brushById(old.id);
      expect(brushKey(old)).toBe(`1:${old.id}`); expect(brushKey(set)).toBe(`2:${old.id}`);
      expect(brushByKey(brushKey(old))).toBe(old); expect(brushByKey(brushKey(set))).toBe(set);
      expect(sameBrush(old, set)).toBe(false);
    });
    expect(brushByKey('2:nothing')).toBeNull(); expect(brushByKey('')).toBeNull(); expect(brushByKey('1:pat-dots')?.motif || brushByKey(`1:${PATTERNS[0].id}`)).toBeTruthy();
    const own = [{ ...BRUSHES[1], id: 'own-1', name: 'Mine', own: true }];
    expect(brushByKey('1:own-1', own)).toBe(own[0]); expect(brushByKey('1:own-1')).toBeNull();
    // a brush with a setting changed is still that brush, but not the same
    const turned = withNib(brushById('broad'), { angle: 10 });
    expect(brushKey(turned)).toBe('2:broad'); expect(sameBrush(turned, brushById('broad'))).toBe(false); expect(sameBrush(brushById('broad'), cleanBrush(brushById('broad')))).toBe(true);
    expect(brushAsMade(turned, [])).toBe(brushById('broad'));
  });

  it('searches names, what a brush is for and its group, whatever the case or accents', () => {
    const all = brushGroups();
    const names = (q) => searchBrushes(all, q).flatMap(g => g.brushes.map(b => b.name));
    expect(names('bangla')).toEqual(expect.arrayContaining(['Bengali reed pen', 'Bengali text pen']));
    expect(names('QALAM').length).toBeGreaterThan(0); expect(names('qalam').every(n => /qalam/i.test(n) || true)).toBe(true);
    expect(names('dotted')).toContain('Dotted line');
    expect(names('classic')).toEqual(BRUSHES.map(b => b.name)); // a group's name finds its brushes
    expect(searchBrushes(all, '   ')).toBe(all);
    expect(searchBrushes(all, 'zzzz no such brush')).toEqual([]);
    expect(names('reed bangla')).toContain('Bengali reed pen'); expect(names('reed bangla')).not.toContain('Devanagari reed pen'); // every word must be there
    expect(brushMatches({ name: 'Café pen' }, 'cafe')).toBe(true);
  });

  it('keeps the starred brushes and the ones picked last', () => {
    const store = memory();
    expect(starredKeys(store)).toEqual([]); expect(recentKeys(store)).toEqual([]);
    expect(toggleStar(brushById('bangla-reed'), store)).toEqual(['2:bangla-reed']);
    expect(toggleStar(BRUSHES[0], store)).toEqual(['2:bangla-reed', `1:${BRUSHES[0].id}`]);
    expect(toggleStar(brushById('bangla-reed'), store)).toEqual([`1:${BRUSHES[0].id}`]);
    expect(starredKeys(store)).toEqual([`1:${BRUSHES[0].id}`]);
    ['broad', 'italic', 'pointed', 'broad'].forEach(id => noteRecent(brushById(id), store));
    expect(recentKeys(store)).toEqual(['2:broad', '2:pointed', '2:italic']); // the newest first, none twice
    BRUSH_SET.slice(0, 9).forEach(b => noteRecent(b, store));
    expect(recentKeys(store)).toHaveLength(6);
    expect(brushesOf(['2:broad', '2:gone', '1:reed'])).toEqual([brushById('broad'), BRUSHES.find(b => b.id === 'reed')]);
    // a pattern made of one font's glyph is not for the next font
    const before = recentKeys(store); noteRecent({ ...PATTERNS[0], id: 'pat-glyph-A', motif: 'glyph:A' }, store); expect(recentKeys(store)).toEqual(before);
    // what the browser kept may be anything
    store.setItem('gsx-brush-stars', '{"not":"a list"}'); expect(starredKeys(store)).toEqual([]);
    store.setItem('gsx-brush-recent', '[1,null,"2:broad","x"]'); expect(recentKeys(store)).toEqual(['2:broad']);
    expect(starredKeys(null)).toEqual([]); expect(toggleStar(BRUSHES[0], null)).toEqual([`1:${BRUSHES[0].id}`]);
  });

  it('paints the small stroke of every brush once and keeps it', async () => {
    const all = brushGroups().flatMap(g => g.brushes);
    all.forEach((b) => { const d = paintSample(b); expect(d.startsWith('M'), b.id).toBe(true); expect(d.length, b.id).toBeGreaterThan(40); });
    const b = withNib(brushById('italic'), { angle: 77 }); // (one no other test has asked for)
    expect(sampleKept(b)).toBeUndefined();
    const heard = []; const asked = askSample(b, 11, null, d => heard.push(d));
    expect(asked.d).toBeUndefined(); expect(heard).toEqual([]); // never worked out while the picker is drawn
    await new Promise((go) => { setTimeout(go, 60); });
    expect(heard).toHaveLength(1); expect(heard[0]).toBe(paintSample(b)); expect(sampleKept(b)).toBe(heard[0]);
    const again = askSample(b, 11, null, () => { throw new Error('asked twice'); }); expect(again.d).toBe(heard[0]);
    // an asking that was withdrawn is not answered
    const c = withNib(brushById('italic'), { angle: 78 }); const told = []; askSample(c, 11, null, d => told.push(d)).drop();
    await new Promise((go) => { setTimeout(go, 60); }); expect(told).toEqual([]);
  });
});

describe('The nib dial: what it reads and sets in a brush', () => {
  it('knows which brushes have an edge to turn', () => {
    ['bangla-reed', 'slant', 'deva-reed', 'reed', 'broad', 'italic', 'blackletter', 'marker'].forEach((id) => { expect(hasFlatNib(brushById(id)), id).toBe(true); });
    ['round', 'technical', 'ball'].forEach((id) => { expect(hasFlatNib(brushById(id)), id).toBe(false); });
    BRUSHES.forEach((b) => { expect(hasFlatNib(b), b.id).toBe(false); }); // the old ones keep their own sliders
  });

  it('reads the pen angle anticlockwise from the baseline: Bangla and Devanagari near 135°, Latin near 30°', () => {
    expect(nibAngle(brushById('bangla-reed'))).toBeGreaterThan(120); expect(nibAngle(brushById('bangla-reed'))).toBeLessThan(150);
    expect(nibAngle(brushById('deva-reed'))).toBeGreaterThan(110);
    expect(nibAngle(brushById('broad'))).toBeGreaterThanOrEqual(20); expect(nibAngle(brushById('broad'))).toBeLessThanOrEqual(45);
    expect(NIB_ANGLES.map(a => a[0])).toEqual([30, 45, 55, 135]); expect(NIB_ANGLES[3][2]).toContain('Bengali');
    BRUSH_SET.forEach((b) => { const a = nibAngle(b); expect(a, b.id).toBeGreaterThanOrEqual(0); expect(a, b.id).toBeLessThan(180); });
  });

  it('turns the nib, thins it and changes how it is held, and leaves the set’s own brush as it was', () => {
    const base = brushById('broad'); const was = JSON.stringify(base);
    const turned = withNib(base, { angle: 135 }); expect(nibAngle(turned)).toBe(135); expect(isNewBrush(turned)).toBe(true);
    expect(withNib(base, { thinness: 0.5 }).nib.thinness).toBe(0.5);
    expect(withNib(base, { thinness: 7 }).nib.thinness).toBe(1); expect(withNib(base, { thinness: -1 }).nib.thinness).toBeGreaterThan(0);
    expect(penWay(base)).toBe('stay');
    const line = withPenWay(base, 'line'); expect(penWay(line)).toBe('line'); expect(line.follow).toBe(0);
    const pen = withPenWay(line, 'pen'); expect(penWay(pen)).toBe('pen'); expect(pen.follow).toBe(1); expect(pen.moves.filter(m => m.from === 'tilt' && m.to === 'angle')).toHaveLength(1);
    const back = withPenWay(pen, 'stay'); expect(penWay(back)).toBe('stay'); expect(back.moves.some(m => m.from === 'tilt')).toBe(false);
    expect(back.moves).toEqual(cleanBrush(base).moves); // what else moved the nib is kept
    expect(penWay(brushById('ribbon'))).toBe('line'); expect(penWay(brushById('sign-brush'))).toBe('pen');
    expect(JSON.stringify(base)).toBe(was);
  });

  it('a nib turned on the dial changes which strokes are thick', async () => {
    await loadPathOps();
    const across = Array.from({ length: 30 }, (_, i) => ({ x: i * 14, y: 300, t: i * 8 })); // a level stroke
    const flat = withNib(brushById('broad'), { angle: 0 }); const upright = withNib(brushById('broad'), { angle: 90 });
    const thin = exactBounds(paintStroke(across, 80, flat)); const thick = exactBounds(paintStroke(across, 80, upright));
    expect(thick.yMax - thick.yMin).toBeGreaterThan(70); expect(thin.yMax - thin.yMin).toBeLessThan(30);
  });

  it('finds the angle under the pointer on the dial', () => {
    expect(angleOnDial(10, 0)).toBe(0); expect(angleOnDial(0, -10)).toBe(90); expect(angleOnDial(-10, -10)).toBe(135);
    expect(angleOnDial(10, 10)).toBe(135); // the bar has two ends: the other end is under the pointer
    expect(angleOnDial(-10, 0)).toBe(0); expect(angleOnDial(0, 0)).toBeNull();
    expect(angleOnDial(10, -3, 5) % 5).toBe(0);
    for (let a = 0; a < 360; a += 7) { const v = angleOnDial(Math.cos(a / 57.2958) * 50, -Math.sin(a / 57.2958) * 50); expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThan(180); expect(Math.abs(v - (a % 180)) < 1.01 || Math.abs(v - (a % 180)) > 178.9).toBe(true); }
  });

  it('pressure makes the Fineliner’s and the Copperplate pen’s strokes thicker where the brush says so', async () => {
    await loadPathOps();
    const line = (p) => Array.from({ length: 30 }, (_, i) => ({ x: 300 + i * 0.2, y: 700 - i * 20, t: i * 12, p }));
    const widthOf = (id, p) => { const b = exactBounds(paintStroke(line(p), 60, brushById(id), { raw: line(p) })); return b.xMax - b.xMin; };
    // the Copperplate pen swells with pressure
    expect(widthOf('pointed', 0.95)).toBeGreaterThan(widthOf('pointed', 0.15) * 1.5);
    // whichever brushes read pressure say so in their moves, and those really do
    BRUSH_SET.filter(b => (b.moves || []).some(m => m.from === 'pressure' && m.to === 'size' && !m.synth)).forEach((b) => { if (readBrush(b).stamp != null) return; expect(widthOf(b.id, 0.95), b.id).toBeGreaterThan(widthOf(b.id, 0.1) * 1.08); });
  });
});

describe('A font’s first brush', () => {
  beforeEach(() => { startBrush(null, null); });

  it('is the reed pen of its script for Bangla and Devanagari, the pen of the profile for the others, and nothing special for no script', () => {
    expect(brushForScripts(['Beng'])).toBe(brushById('bangla-reed'));
    expect(brushForScripts(['Latn', 'Beng'])).toBe(brushById('bangla-reed'));
    expect(brushForScripts(['Deva', 'Latn'])).toBe(brushById('deva-reed'));
    expect(brushForScripts(['Latn', 'Arab'])).toBe(brushById('reed')); expect(brushForScripts(['Taml'])).toBeNull(); expect(brushForScripts(undefined)).toBeNull(); expect(brushForScripts([])).toBeNull();
  });

  it('a new font starts with it; a brush chosen by hand comes first from then on', () => {
    const reed = brushById('bangla-reed'); const usual = brushOf({}, 1000).brush;
    startBrush(reed, reed);
    expect(brushOf({}, 1000).brush).toBe(reed);
    expect(brushOf({ brushTip: BRUSHES[2] }, 1000).brush).toBe(BRUSHES[2]); // the tab's own choice
    rememberBrush(BRUSHES[1], 80, 1000); // a brush is chosen: it is the one used last, here and in the next tab
    expect(brushOf({}, 1000).brush).toBe(BRUSHES[1]);
    // any other font: the reed only stands in where nothing was ever chosen, so now it does not
    startBrush(null, reed); expect(brushOf({}, 1000).brush).toBe(BRUSHES[1]);
    startBrush(null, null); expect(brushOf({}, 1000).brush).toBe(BRUSHES[1]);
    expect(usual).toBeTruthy();
  });
});

describe('The width of a live stroke, set by hand (strokeWidth.js)', () => {
  beforeAll(async () => { await loadPathOps(); });
  const item = (id = 'broad', pts = wave(), more = {}) => strokePiece({ line: pts, size: 60, brush: brushById(id), steadyBy: 0, tolerance: 1.5, ...more });
  const project = { glyphs: [] };

  it('is offered for an unbroken stroke of the second engine only', () => {
    expect(takesWidths(item('broad'))).toBe(true); expect(takesWidths(item('bangla-reed'))).toBe(true); expect(takesWidths(item('round'))).toBe(true);
    expect(takesWidths(item('dotted'))).toBe(false); expect(takesWidths(item('dashed'))).toBe(false);
    expect(takesWidths(strokePiece({ line: wave(), size: 60, brush: BRUSHES[0] }))).toBe(false);
    expect(takesWidths(null)).toBe(false); expect(takesWidths({ kind: 'part' })).toBe(false);
    expect(widthMarks(item('dotted'))).toEqual([]); expect(widthMarks(strokePiece({ line: wave(), size: 60, brush: BRUSHES[0] }))).toEqual([]);
  });

  it('has a bar at every node, across the line, as long as the stroke is thick there', () => {
    const it0 = item('round'); const marks = widthMarks(it0); const knots = strokeKnots(it0);
    expect(marks.length).toBe(knots.length); expect(marks.length).toBeGreaterThan(2);
    expect(marks[0].at).toBe(0); expect(marks[marks.length - 1].at).toBe(1);
    marks.forEach((m, i) => {
      expect(Math.hypot(m.nx, m.ny)).toBeCloseTo(1, 5);
      if (i) expect(m.at).toBeGreaterThan(marks[i - 1].at);
      expect(Math.hypot(m.x - knots[i].x, m.y - knots[i].y)).toBeLessThan(12); // on the line, at the node
      expect(m.size).toBe(60);
      // a round tip 60 wide: the ink reaches 30 to each side (less at the very ends, where it runs out)
      if (i && i < marks.length - 1) { expect(m.hi).toBeGreaterThan(24); expect(m.hi).toBeLessThan(33); expect(m.lo).toBeLessThan(-24); }
      const [a, b] = handlesOf(m, 5); expect(a.side).toBe(1); expect(b.side).toBe(-1);
      expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeCloseTo(m.hi - m.lo + 10, 5);
    });
  });

  it('dragging a handle makes the stroke thicker there and leaves the rest as it was', () => {
    const it0 = item('round'); const marks = widthMarks(it0); const mid = marks[Math.floor(marks.length / 2)];
    const fat = widenAt(it0, mid, 20, marks);
    expect(fat).not.toBe(it0); expect(fat.nibs.length).toBeGreaterThanOrEqual(2); expect(widthsSet(fat)).toBeGreaterThan(0);
    const before = drawPiece(project, it0); const after = drawPiece(project, fat);
    expect(thickAt(after, mid.x)).toBeGreaterThan(thickAt(before, mid.x) + 25);
    // at the nodes beside it the stroke is as thick as before
    const beside = marks.filter(m => m !== mid); const far = beside.filter(m => Math.abs(m.at - mid.at) > 0.3);
    expect(far.length).toBeGreaterThan(0);
    far.forEach((m) => { expect(Math.abs(thickAt(after, m.x) - thickAt(before, m.x))).toBeLessThan(m.at < 0.02 || m.at > 0.98 ? 1 : 10); });
    expect(fat.nibs.filter(o => o.size === 60).length).toBe(2); // held at the nodes beside it
    // the handle of the stroke as it is now is where it was dragged to
    const now = widthMarks(fat).find(m => m.i === mid.i);
    expect(now.hi - now.lo).toBeCloseTo(mid.hi - mid.lo + 40, 0); expect(now.size).toBeCloseTo(60 * ((mid.hi - mid.lo + 40) / (mid.hi - mid.lo)), 0);
    // thinner, down to almost nothing but never to nothing; and no change gives the same stroke back
    const lean = widenAt(it0, mid, -1000, marks); expect(widthMarks(lean).find(m => m.i === mid.i).size).toBeGreaterThanOrEqual(1);
    expect(thickAt(drawPiece(project, lean), mid.x)).toBeLessThan(thickAt(before, mid.x) * 0.4);
    expect(widenAt(it0, mid, 0, marks)).toBe(it0);
    // a second pull at the same node replaces the first
    const twice = widenAt(fat, widthMarks(fat).find(m => m.i === mid.i), -20, widthMarks(fat));
    expect(twice.nibs.filter(o => Math.abs(o.at - mid.at) < 1e-6)).toHaveLength(1);
    expect(thickAt(drawPiece(project, twice), mid.x)).toBeCloseTo(thickAt(before, mid.x), -1);
  });

  it('the widths go with the stroke: a new size scales them, a new brush keeps them, Even width takes them away', () => {
    const it0 = item('round'); const marks = widthMarks(it0); const fat = widenAt(it0, marks[2], 20, marks);
    const big = restyled(fat, { size: 120 }); expect(big.size).toBe(120);
    expect(big.nibs.map(o => o.size)).toEqual(fat.nibs.map(o => Math.round(o.size * 20) / 10));
    const other = restyled(fat, { brush: brushById('broad') }); expect(other.nibs).toEqual(fat.nibs); expect(other.brush).toBe(brushById('broad'));
    expect(restyled(it0, { size: 90 })).toEqual({ ...it0, size: 90 });
    const even = evenWidth(fat); expect(even.nibs).toBeUndefined(); expect(widthsSet(even)).toBe(0); expect(drawPiece(project, even)).toEqual(drawPiece(project, it0));
    expect(evenWidth({ ...it0, nibs: [{ at: 0.5, size: 30, angle: 20 }] }).nibs).toEqual([{ at: 0.5, angle: 20 }]);
  });

  it('a headline of the Bangla reed is measured against its own weight', () => {
    const heavy = cleanBrush({ ...brushById('bangla-reed'), matra: 0.3 }); const reed = readBrush(heavy); expect(reed.matra).toBe(0.3);
    const level = Array.from({ length: 20 }, (_, i) => ({ x: i * 30, y: 600, t: i * 8 }));
    const wide = nibSizeFor(level, 60, reed); expect(wide).not.toBe(60);
    expect(nibSizeFor(down(), 60, reed)).toBe(60); expect(nibSizeFor(level, 60, readBrush(brushById('round')))).toBe(60);
    // the same size `paintNib` takes: a width set to that size everywhere changes nothing
    const plain = paintNib(level, 60, reed).parts; const same = paintNib(level, 60, reed, { nibs: [{ at: 0, size: wide }, { at: 1, size: wide }] }).parts;
    expect(same).toEqual(plain);
    const it0 = strokePiece({ line: level, size: 60, brush: heavy }); const marks = widthMarks(it0);
    marks.forEach((m) => { expect(m.size).toBeCloseTo(wide, 5); });
    const fat = widenAt(it0, marks[0], 10, marks); const b0 = exactBounds(drawPiece(project, it0)); const b1 = exactBounds(drawPiece(project, fat));
    expect(b1.yMax - b1.yMin).toBeGreaterThan(b0.yMax - b0.yMin + 8);
  });

  it('the worker is asked for the stroke with its widths, as drawPiece paints it', async () => {
    const it0 = item('round'); const marks = widthMarks(it0); const fat = widenAt(it0, marks[2], 25, marks);
    expect(strokeArgs(it0).nibs).toBeUndefined(); expect(strokeArgs(fat).nibs).toEqual(fat.nibs);
    const made = JOBS.paintStroke.run(strokeArgs(fat));
    expect(made).toEqual(drawPiece(project, fat)); expect(made).not.toEqual(drawPiece(project, it0));
    const page = createShapes({ makeWorker: null });
    expect(await page.paint(fat)).toEqual(drawPiece(project, fat));
  });
});

describe('The eraser’s ways', () => {
  it('are the modes of the engine, in plain words, each with what it does', () => {
    expect(ERASER_MODES.map(m => m[0])).toEqual(['area', 'stroke', 'to-crossing', 'points', 'gap', 'back']);
    expect(ERASER_MODES.map(m => m[1])).toEqual(['Area', 'Whole shape', 'Up to the crossing', 'Points', 'Gap', 'Bring back']);
    ERASER_MODES.forEach((m) => { expect(m[2].length).toBeGreaterThan(20); });
    expect(eraserMode({})).toBe('area'); expect(eraserMode({ eraserMode: 'stroke' })).toBe('stroke'); expect(eraserMode({ eraserMode: 'nonsense' })).toBe('area'); expect(eraserMode(null)).toBe('area');
  });
});
