// What a drawing shows, as outlines. An SVG or a PDF paints its shapes one over another; a glyph has ink or none. Two shapes of
// one colour are one shape, however they lie; a shape of another colour inside one is a hole in it. The contours that no edge
// of the ink runs along are left out, and the others run as a font wants them, so that nesting alone tells ink from hole.

import { asNumbers, boundsOfContours, reverseContour, signedArea, wrongDirection } from './outline';
import { combine, evenOddOutline, pathOpsReady, removeOverlaps } from './pathops';

const SIZE = 4000; // the drawing is looked at as if it were this large
const GLYPH = 1000;
const OFF = 0.4; // how far beside an edge it is asked what is there
const MOST = 1500; // contours; what lies in what tells it in a drawing of more
const PROBES = 400; const STEP = 60; // looked at in so many places of a curved contour at most, and every so far on a long side

/** Two colours that look the same: [r, g, b] from 0 to 1, or the name of something else (a gradient). */
const alike = (a, b) => (Array.isArray(a) && Array.isArray(b) ? a.every((v, i) => Math.abs(v - b[i]) < 0.06) : a === b);
const touch = (a, b) => a.xMin <= b.xMax && b.xMin <= a.xMax && a.yMin <= b.yMax && b.yMin <= a.yMax;
const itemOf = (c, own = null) => ({ c, own, v: asNumbers(c), box: boundsOfContours([c]) });
const turned = (it) => { const c = reverseContour(it.c); return { ...it, c, own: it.own && reverseContour(it.own), v: asNumbers(c) }; };
const boxOf = (items) => boundsOfContours(items.map(it => it.c));

/** How often the contours go round a place: [turns, crossings]. */
const round = (items, x, y) => {
  let turns = 0; let all = 0;
  for (const { v, box } of items) {
    if (x < box.xMin || x > box.xMax || y < box.yMin || y > box.yMax) continue;
    for (let i = 0, j = v.length - 2; i < v.length; j = i, i += 2) { const ay = v[j + 1]; const by = v[i + 1]; if ((ay > y) !== (by > y) && x < ((v[i] - v[j]) * (y - ay)) / (by - ay) + v[j]) { turns += by > ay ? 1 : -1; all++; } }
  }
  return [turns, all];
};
const BANDS = 64;
/** (x, y) → whether that place is in the shape. Of many contours only those at that height are looked at. */
const inShape = (items, even = false) => {
  const n = even ? 1 : 0; const says = (list, x, y) => { const v = round(list, x, y)[n]; return even ? v % 2 === 1 : v !== 0; }; if (items.length < 24) return (x, y) => says(items, x, y);
  const box = boxOf(items); const tall = (box.yMax - box.yMin) / BANDS || 1; const at = (y) => Math.floor((y - box.yMin) / tall); const bands = Array.from({ length: BANDS + 1 }, () => []);
  items.forEach((it) => { for (let i = at(it.box.yMin); i <= at(it.box.yMax); i++) bands[Math.min(BANDS, i)].push(it); });
  return (x, y) => { const band = bands[at(y)]; return !!band && says(band, x, y); };
};
/** How much of a contour has the ink of `inked(x, y)` on its right, on its left, on both sides or on none. */
const sides = ({ v }, inked) => {
  const out = { right: 0, left: 0, both: 0, none: 0 }; const n = v.length / 2; const step = Math.max(1, Math.ceil(n / PROBES));
  for (let i = 0; i < n; i += step) {
    const j = (i + 1) % n; const dx = v[j * 2] - v[i * 2]; const dy = v[j * 2 + 1] - v[i * 2 + 1]; const l = Math.hypot(dx, dy); if (l < OFF) continue;
    const ox = (dy / l) * OFF; const oy = (-dx / l) * OFF; const parts = Math.ceil(l / STEP);
    for (let h = 0; h < parts; h++) { const t = (h + 0.5) / parts; const x = v[i * 2] + dx * t; const y = v[i * 2 + 1] + dy * t; const r = inked(x + ox, y + oy); const w = inked(x - ox, y - oy); out[r ? (w ? 'both' : 'right') : w ? 'left' : 'none'] += l / parts; }
  }
  return out;
};
/** The contours with the ink on their right, those left out that it does not end at. `odd`: one has it on its right and on its left in turn (a loop, two that cross), or nowhere; `cut`: one lies partly inside the ink, so none can be left out. */
const edges = (items, inked) => {
  let odd = false; let cut = false; const kept = []; const whole = [];
  for (const it of items) { const { right, left, both, none } = sides(it, inked); if (Math.min(right, left) > (right + left) * 0.01 || none > (right + left + both) * 0.01) odd = true; const now = (right || left ? left > right : signedArea(it.c) > 0) ? turned(it) : it; whole.push(now); if (right || left) { kept.push(now); if (both || none) cut = true; } }
  return { items: cut ? whole : kept, odd, cut };
};
/** Whether nothing of the shape `a` is seen behind `b`: b is there all along the inner side of a's edges, and a is nowhere beyond b's own. */
const hides = (b, a) => { const inA = inShape(a); const inB = inShape(b); const seen = (x, y) => inA(x, y) && !inB(x, y); return !a.some(it => sides(it, seen).right) && !b.some(it => sides(it, seen).left); };
/**
 * The outlines of shapes painted in this order.
 * @param {{ contours, colour: number[]|string, even?: boolean }[]} shapes  y down, as in SVG; `even`: filled by the even-odd rule
 * @param {{ paper?: number[]|string|null }} opts  the colour behind them, where it is known: painting with it takes ink away
 * @returns contours, y down, that a glyph can take as they are once they are turned up. Shapes that run across one another are joined only when the shape tools have loaded (pathops.js)
 */
export const paintedOutline = (shapes, { paper = null } = {}) => {
  const all = shapes.flatMap(s => s.contours); const b = boundsOfContours(all); if (!b || all.length > MOST) return all;
  const k = SIZE / Math.max(b.xMax - b.xMin, b.yMax - b.yMin, 1e-9); const seen = (c) => c.map(q => ({ ...q, x: (q.x - b.xMin) * k, y: -(q.y - b.yMin) * k })); const back = (c) => c.map(q => ({ ...q, x: q.x / k + b.xMin, y: -q.y / k + b.yMin }));
  const cs = (items) => items.map(it => it.c); const tryTo = (fn, or) => { if (!pathOpsReady()) return or; try { return fn().map(c => itemOf(c)); } catch { return or; } };
  const near = (items) => cs(items).map(c => c.map(q => ({ ...q, x: (q.x * GLYPH) / SIZE, y: (q.y * GLYPH) / SIZE }))); // as large as it stands in a glyph
  /** The same ink from contours that nesting alone tells right. A shape that lies partly over an edge inside another would be taken for a hole: then they are joined. */
  const plain = (items, even = false) => {
    const e = edges(items, inShape(items, even)); if (!e.odd && (!e.cut || (!even && !wrongDirection(near(e.items)).length))) return e.cut ? e.items.map(it => ({ ...it, over: true })) : e.items;
    return tryTo(() => (even ? evenOddOutline(cs(items)) : removeOverlaps(cs(items), { whole: false })), e.items);
  };
  // shapes of one colour are one, unless something of another colour was painted between them where the later one lies
  const groups = []; const isPaper = (g) => paper !== null && alike(g.colour, paper); let kinds = paper === null ? [] : [paper];
  shapes.forEach(({ contours, colour, even }) => {
    const items = plain(contours.map(c => itemOf(seen(c), c)), even); if (!items.length) return; const box = boxOf(items); if (!kinds.some(c => alike(c, colour))) kinds = [...kinds, colour];
    let i = groups.length - 1; while (i >= 0 && !alike(groups[i].colour, colour) && !touch(groups[i].box, box)) i--;
    if (i < 0 || !alike(groups[i].colour, colour)) { groups.push({ colour, items, box, of: 1 }); return; }
    const both = [...groups[i].items, ...items]; groups[i] = { colour, items: both, box: boxOf(both), of: 2 };
  });
  groups.forEach((g) => { if (g.of > 1) g.items = plain(g.items); });
  // a hole in shapes that lie over one another would go through one of them only
  groups.forEach((g, i) => { if (g.items.some(it => it.over) && groups.some((o, j) => j > i && o.items.length && touch(o.box, g.box))) g.items = tryTo(() => removeOverlaps(cs(g.items), { whole: false }), g.items); });
  // painted with the colour of the paper: a hole where it lies in ink, nothing on the paper, and over an edge of the ink that much of it goes
  groups.forEach((g, i) => {
    if (!isPaper(g)) return; const under = groups.slice(0, i).filter(o => !isPaper(o) && o.items.length && touch(o.box, g.box)); const inks = under.map(o => inShape(o.items)); const within = (it) => { const e = sides(it, (x, y) => inks.some(f => f(x, y))); return !e.right && !e.left && !e.none; };
    if (under.length < 2 && g.items.every(within) && !groups.some((o, j) => j > i && !isPaper(o) && touch(o.box, g.box))) return;
    under.forEach((o) => { o.items = tryTo(() => combine(cs(o.items), cs(g.items), 'difference'), o.items); }); g.items = pathOpsReady() ? [] : g.items.filter(within);
  });
  // in two colours it is plain what is ink; in a picture of more of them, what lies in what tells it
  if (kinds.length <= 2 && paper !== null) {
    const ink = groups.filter(g => !isPaper(g) && g.items.length); if (ink.length > 1) { ink[0].items = plain(ink.flatMap(g => g.items)); ink.slice(1).forEach((g) => { g.items = []; }); }
  } else if (kinds.length <= 2) {
    groups.forEach((g, i) => { if (groups.some((o, j) => j > i && o.items.length && touch(o.box, g.box) && hides(o.items, g.items))) g.items = []; });
    const real = groups.filter(g => g.items.length); const ins = real.map(g => inShape(g.items));
    real.forEach((g) => {
      const here = real.flatMap((o, i) => (touch(o.box, g.box) ? [i] : []));
      const inked = (x, y) => { let ink = false; let at = null; here.forEach((i) => { if (!ins[i](x, y)) return; if (at === null) ink = true; else if (!alike(at, real[i].colour)) ink = !ink; at = real[i].colour; }); return ink; };
      g.items = edges(g.items, inked).items;
    });
  }
  const out = groups.flatMap(g => g.items); const wrong = new Set(wrongDirection(near(out)));
  return out.map((it, i) => (wrong.has(i) ? turned(it) : it)).map(it => it.own || back(it.c));
};
