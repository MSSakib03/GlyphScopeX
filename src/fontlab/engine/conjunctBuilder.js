// Building conjuncts from the letters already drawn (ক + ্ + ত → ক্ত), as FontLab's auto layers
// build accented letters: the glyph remembers its letters and how each one is placed, scaled,
// turned and cut, so it is made again whenever a letter is redrawn or a new picture is traced.
//
// Kept with the glyph as meta.conjunct:
//   { text, preset, auto, live, join, weight, lsb, rsb, parts: [{ glyph, x, y, sx, sy, rot, flipX, flipY, crop }] }
// x, y are where the middle of the letter's ink goes, in font units; crop is { t, r, b, l } in
// parts of the ink box (0–0.9). While `auto` is on the preset places the parts, so a letter drawn
// in another size still fits; moving a part by hand turns it off. While `weight` is on, a letter made
// smaller is thickened again, so its strokes are nearly as dark as the letters around it.

import { resolveContours, inkBounds } from './project';
import { transformContours, multiply, makeMatrix, exactBounds } from './outline';
import { lineHits } from './contourOps';
import { inkSpans } from './stems';
import { replaceGlyphs } from './edits';
import { setMeta, sourceOf } from './source';
import { mastersOf, masterGlyph, setMasterGlyph, hasMasters } from './masters';
import { planLigatures, makeLigatures } from './ligature';
import { conjunctGlyph, makeConjunct, viramaOf } from './conjuncts';
import { combine, removeOverlaps, offsetOutline, pathOpsReady } from './pathops';
import { refit } from './curveFit';
import { headlineBand, headlineIn } from './headline';
import { widthGrid } from './newFont';

export const PRESETS = [
  { id: 'stack', label: 'One above the other' },
  { id: 'shared', label: 'One shared stem' },
  { id: 'side', label: 'Side by side' },
  { id: 'half', label: 'Half first letter' },
  { id: 'below', label: 'Small below' },
  { id: 'after', label: 'Small after' },
  { id: 'reph', label: 'Reph (small above)' },
];
const RA = 0x30; const YA = 0x2F; // the same place in every ISCII-based block
const isRa = (cp) => cp === 0x09F0 || (cp >= 0x900 && cp < 0xD80 && (cp & 0x7F) === RA); // (Assamese has a ra of its own)
const r = Math.round;
const NO_CROP = { t: 0, r: 0, b: 0, l: 0 };
export const newPart = (glyph) => ({ glyph, x: 0, y: 0, sx: 1, sy: 1, rot: 0, flipX: false, flipY: false, crop: { ...NO_CROP } });

const nameMap = (p) => { const m = new Map(); p.glyphs.forEach((g, i) => { if (!g.removed && !m.has(g.name)) m.set(g.name, i); }); return m; };
const codeMap = (p) => { const m = new Map(); p.glyphs.forEach((g, i) => { if (!g.removed) g.unicodes.forEach(cp => { if (!m.has(cp)) m.set(cp, i); }); }); return m; };

/** The letters of a conjunct without its virama and joiners: 'ক্ত' → ['ক', 'ত']. */
export const lettersOf = (text) => {
  const v = viramaOf(text);
  return [...text].filter((ch) => { const cp = ch.codePointAt(0); return cp !== v && cp !== 0x200C && cp !== 0x200D && ch.trim(); });
};

// Bangla letters whose stem ends them on the right, and those that begin with a stem on the left: স + চ
// is written with one stem for both. Pairs that stand next to each other keep their own.
const STEM_RIGHT = new Set('খগঘণথধনপবমযলশষস'); const STEM_LEFT = new Set('চছটঢদ');
const BESIDE = new Set(['চচ', 'চছ', 'চঞ', 'জজ', 'ডড', 'কচ', 'কথ', 'কপ', 'বব', 'দগ', 'দঘ']);
/** The usual shape of a conjunct: reph for র্ first, small below for ্র, after for ্য, one stem for স্চ, else stacked. */
export const presetFor = (text) => {
  const cps = lettersOf(text).map(ch => ch.codePointAt(0)); const typed = [...text].map(ch => ch.codePointAt(0)); const v = viramaOf(text);
  if (cps.length > 1 && isRa(cps[0]) && typed[1] === v) return 'reph'; // (রু is ra with a sign, not a reph)
  const last = cps[cps.length - 1];
  if (isRa(last)) return 'below';
  if (last === 0x0980 + YA) return 'after';
  if (cps.length === 2) {
    const [a, b] = lettersOf(text);
    if (STEM_RIGHT.has(a) && STEM_LEFT.has(b)) return 'shared';
    if (BESIDE.has(a + b)) return 'side';
  }
  return 'stack';
};

/** Work a value out once for each outline (a letter in twenty conjuncts is looked at once). */
const perOutline = (fn) => { const kept = new WeakMap(); return (contours) => { if (!kept.has(contours)) kept.set(contours, fn(contours)); return kept.get(contours); }; };

/** How much of a letter's height its headline (matra) takes, from the top: 0–0.35, 0 with none. */
export const headlineShare = perOutline((contours) => {
  const b = exactBounds(contours);
  if (!b) return 0;
  const w = b.xMax - b.xMin; const h = b.yMax - b.yMin;
  if (w < 10 || h < 10) return 0;
  const covered = (y) => {
    const hits = lineHits(contours, { x: b.xMin - 10, y }, { x: b.xMax + 10, y });
    let sum = 0;
    for (let i = 0; i + 1 < hits.length; i += 2) sum += hits[i + 1].x - hits[i].x;
    return sum / w;
  };
  const steps = 60;
  let start = -1; let end = -1;
  for (let i = 1; i < steps * 0.45; i++) {
    const full = covered(b.yMax - (h * i) / steps + 0.13) > 0.72;
    if (full && start < 0) start = i;
    if (full) end = i;
    else if (start >= 0) break;
    else if (i > steps * 0.12) return 0; // the top is not a bar
  }
  if (start < 0) return 0;
  // a bar drawn by hand is uneven: follow its lower edge until the rows stop shrinking
  const row = (i) => covered(b.yMax - (h * i) / steps + 0.13);
  const far = end + Math.max(2, end - start + 1);
  while (end < far && row(end + 1) > row(end + 4) + 0.05) end++;
  const share = (end + 1) / steps;
  return share > 0.35 ? 0 : share;
});

/**
 * The upright strokes a letter begins and ends with: { left, right }, each [from, to] or null.
 * An upright stroke keeps its place over most of the rows between the headline and the foot; the one
 * a letter begins with may be short, as in দ and ছ, and stand only under the headline.
 */
export const outerStems = perOutline((contours) => {
  const b = exactBounds(contours);
  if (!b) return { left: null, right: null };
  const w = b.xMax - b.xMin; const h = b.yMax - b.yMin; const rows = 15;
  const near = 0.03 * w;
  const steadyIn = (from, to) => {
    const spans = Array.from({ length: rows }, (_, i) => inkSpans(contours, 'x', b.yMin + h * (from + ((to - from) * i) / (rows - 1))).filter(([lo, hi]) => hi - lo < 0.4 * w));
    const steady = [];
    spans.flat().forEach(([lo, hi]) => {
      if (steady.some(s => Math.abs(s[0] - lo) < near && Math.abs(s[1] - hi) < near)) return;
      const same = spans.filter(row => row.some(([a, c]) => Math.abs(a - lo) < near && Math.abs(c - hi) < near)).length;
      if (same >= rows * 0.5) steady.push([r(lo), r(hi)]);
    });
    return steady.sort((p, q) => p[0] - q[0]);
  };
  const begins = (s) => (s && s[0] - b.xMin < 0.3 * w && s[1] - b.xMin < 0.5 * w ? s : null);
  const steady = steadyIn(0.12, 0.74);
  const last = steady[steady.length - 1];
  return {
    left: begins(steady[0]) || begins(steadyIn(0.55, 0.85)[0]),
    right: last && b.xMax - last[1] < 0.3 * w && last[0] - b.xMin > 0.4 * w ? last : null,
  };
});

/** The part's ink box with its crop, before it is placed. */
const croppedBox = (b, crop = NO_CROP) => {
  const w = b.xMax - b.xMin; const h = b.yMax - b.yMin;
  return { xMin: b.xMin + w * (crop.l || 0), xMax: b.xMax - w * (crop.r || 0), yMin: b.yMin + h * (crop.b || 0), yMax: b.yMax - h * (crop.t || 0) };
};

/** The matrix that puts a part in place: about the middle of its ink. */
export const partMatrix = (part, b) => {
  const cx = (b.xMin + b.xMax) / 2; const cy = (b.yMin + b.yMax) / 2;
  const shape = makeMatrix({ sx: part.sx * (part.flipX ? -1 : 1), sy: part.sy * (part.flipY ? -1 : 1), rotate: part.rot || 0 });
  return multiply([1, 0, 0, 1, part.x, part.y], multiply(shape, [1, 0, 0, 1, -cx, -cy]));
};

/** Put a part's (cropped) ink so that its box has these edges; one x and one y edge are given. */
const placeAt = (part, b, { xMin, xMax, xMid, yMin, yMax }) => {
  const c = croppedBox(b, part.crop);
  const mx = (b.xMin + b.xMax) / 2; const my = (b.yMin + b.yMax) / 2;
  const L = (c.xMin - mx) * part.sx; const R = (c.xMax - mx) * part.sx;
  const B = (c.yMin - my) * part.sy; const T = (c.yMax - my) * part.sy;
  const x = xMin !== undefined ? xMin - L : xMax !== undefined ? xMax - R : xMid - (L + R) / 2;
  const y = yMin !== undefined ? yMin - B : yMax - T;
  return { ...part, x: r(x), y: r(y) };
};
const placedBox = (part, b) => {
  const c = croppedBox(b, part.crop); const mx = (b.xMin + b.xMax) / 2; const my = (b.yMin + b.yMax) / 2;
  return { xMin: part.x + (c.xMin - mx) * part.sx, xMax: part.x + (c.xMax - mx) * part.sx, yMin: part.y + (c.yMin - my) * part.sy, yMax: part.y + (c.yMax - my) * part.sy };
};

/**
 * Place the parts by a preset. `boxes` are the parts' ink boxes and `bars` the share of each
 * that is headline (cut from a letter that goes under another); `stems` are their outer upright strokes
 * and `inks` their outlines, for letters that must touch; `over` is how far each reaches above its headline.
 */
export const layoutPreset = (parts, boxes, preset, { bars = [], headline = null, stems = [], inks = [], over = [] } = {}) => {
  const n = parts.length;
  if (!n || boxes.some(b => !b)) return parts;
  const clean = parts.map(p => ({ ...newPart(p.glyph) }));
  const top = headline ?? Math.max(...boxes.map(b => b.yMax));
  const bottom = Math.min(...boxes.map(b => b.yMin));
  const H = Math.max(1, top - bottom);
  const cut = (p, i) => ({ ...p, crop: { ...p.crop, t: Math.min(0.35, bars[i] || 0) } });
  const height = (i, part) => { const c = croppedBox(boxes[i], part.crop); return Math.max(1, c.yMax - c.yMin); };
  if (n === 1) return [placeAt(clean[0], boxes[0], { xMin: boxes[0].xMin, yMin: boxes[0].yMin })];

  const stack = (idx) => {
    // equal shares of the height, each a little into the one above so the strokes meet
    const lap = 0.03 * H;
    const share = (H + lap * (idx.length - 1)) / idx.length;
    const out = []; let at = top;
    const wide = Math.max(...idx.map(i => boxes[i].xMax - boxes[i].xMin));
    // letters that all end in a stem stand on one: their stems in one line
    const lined = idx.every(i => stems[i]?.right);
    let line = null;
    idx.forEach((i, k) => {
      let part = k ? cut(clean[i], i) : clean[i]; const up = k ? 0 : over[i] || 0; // the first keeps its headline on the line, whatever stands on it
      part = { ...part, sx: Math.max(0.55, Math.min(1, 0.9 - 0.08 * (idx.length - 2))), sy: share / Math.max(1, height(i, part) - up) };
      part = placeAt(part, boxes[i], { xMid: wide / 2, yMax: at + up * part.sy });
      if (lined) {
        const [lo, hi] = stems[i].right;
        const mid = part.x + ((lo + hi) / 2 - (boxes[i].xMin + boxes[i].xMax) / 2) * part.sx;
        line ??= mid;
        part = { ...part, x: r(part.x + line - mid) };
      }
      out.push([i, part]);
      at -= share - lap;
    });
    return out;
  };
  const byIndex = (pairs) => { const out = clean.slice(); pairs.forEach(([i, part]) => { out[i] = part; }); return out; };

  if (preset === 'shared' && n === 2 && stems[1]?.left) {
    // the first letter without its own stem, smaller and raised, its strokes running into the second's
    const own = stems[0]?.right; const b = boxes[0]; const w = Math.max(1, b.xMax - b.xMin);
    let small = { ...clean[0], sx: 0.8, crop: { ...NO_CROP, r: own ? Math.min(0.6, Math.max(0, (b.xMax - own[0]) / w)) : 0 } };
    small = { ...small, sy: (0.66 * H) / height(0, small) };
    small = placeAt(small, b, { xMin: 0, yMax: over[0] ? top + over[0] * small.sy : Math.min(top, b.yMax) });
    const stem = stems[1].left;
    const meet = placedBox(small, b).xMax - 0.35 * (stem[1] - stem[0]);
    return [small, placeAt(clean[1], boxes[1], { xMin: meet - (stem[0] - boxes[1].xMin), yMin: boxes[1].yMin })];
  }
  if ((preset === 'side' || preset === 'shared') && inks.length === n) {
    // each letter a little smaller than the last one, moved up to the next until their strokes meet
    // below the headline, not only along it
    const out = [];
    const sweep = 16;
    clean.forEach((part, i) => {
      const last = i === n - 1;
      let q = placeAt({ ...part, sx: last ? 0.9 : 0.8, sy: last ? 1 : 0.8 }, boxes[i], last ? { xMin: 0, yMin: boxes[i].yMin } : { xMin: 0, yMax: over[i] ? top + over[i] * 0.8 : Math.min(top, boxes[i].yMax) });
      if (i) {
        const a = transformContours(inks[i - 1], partMatrix(out[i - 1], boxes[i - 1])); const c = transformContours(inks[i], partMatrix(q, boxes[i]));
        const pa = placedBox(out[i - 1], boxes[i - 1]);
        const low = Math.max(pa.yMin, placedBox(q, boxes[i]).yMin); const high = top - (Math.max(bars[i - 1] || 0, bars[i] || 0) + 0.05) * H;
        let gap = Infinity;
        for (let k = 0; k <= sweep && high > low; k++) {
          const y = low + ((high - low) * k) / sweep; const sa = inkSpans(a, 'x', y); const sc = inkSpans(c, 'x', y);
          if (sa.length && sc.length) gap = Math.min(gap, sc[0][0] - sa[sa.length - 1][1]);
        }
        const wide = pa.xMax - pa.xMin;
        // (never so far that one letter hides the other)
        const to = Number.isFinite(gap) ? Math.max(-gap - 0.035 * H, pa.xMin + 0.6 * wide) : pa.xMax - 0.02 * H;
        q = { ...q, x: r(q.x + to) };
      }
      out.push(q);
    });
    return out;
  }
  if (preset === 'after' && n > 2) {
    // the letters before the last are a conjunct of their own (ক্ষ in ক্ষ্য): stacked, and the last one after them
    const pairs = stack(clean.slice(0, -1).map((_, i) => i)); const i = n - 1;
    const right = Math.max(...pairs.map(([k, part]) => placedBox(part, boxes[k]).xMax));
    pairs.push([i, placeAt({ ...clean[i], sx: 0.6 }, boxes[i], { xMin: right - 0.02 * H, yMin: boxes[i].yMin })]);
    return byIndex(pairs);
  }
  if (preset === 'side' || preset === 'shared' || preset === 'half' || preset === 'after') {
    let x = 0; const out = [];
    clean.forEach((part, i) => {
      const last = i === n - 1;
      const sx = preset === 'half' ? (last ? 0.9 : 0.58) : preset === 'after' ? (last ? 0.6 : 1) : 0.82;
      let q = { ...part, sx };
      q = placeAt(q, boxes[i], { xMin: i ? x - 0.02 * H : 0, yMin: boxes[i].yMin });
      x = placedBox(q, boxes[i]).xMax;
      out.push(q);
    });
    return out;
  }
  if (preset === 'below') {
    // the last letter goes small under the others
    const upper = clean.slice(0, -1).map((_, i) => i);
    const pairs = upper.length > 1 ? stack(upper) : [[0, placeAt(clean[0], boxes[0], { xMin: 0, yMin: boxes[0].yMin })]];
    const host = pairs.map(([i, part]) => placedBox(part, boxes[i])).reduce((a, b) => ({ xMin: Math.min(a.xMin, b.xMin), xMax: Math.max(a.xMax, b.xMax), yMin: Math.min(a.yMin, b.yMin), yMax: Math.max(a.yMax, b.yMax) }));
    const i = n - 1;
    let low = { ...cut(clean[i], i), sx: 0.6 };
    low = { ...low, sy: (0.36 * H) / height(i, low) };
    pairs.push([i, placeAt(low, boxes[i], { xMid: (host.xMin + host.xMax) / 2, yMax: host.yMin + 0.05 * H })]);
    return byIndex(pairs);
  }
  if (preset === 'reph') {
    // the first letter goes small above the right end of the others
    const rest = clean.slice(1).map((_, k) => k + 1);
    const pairs = rest.length > 1 ? stack(rest) : [[1, placeAt(clean[1], boxes[1], { xMin: 0, yMin: boxes[1].yMin })]];
    const right = Math.max(...pairs.map(([i, part]) => placedBox(part, boxes[i]).xMax));
    let up = { ...cut(clean[0], 0), sx: 0.42 };
    up = { ...up, sy: (0.3 * H) / height(0, up) };
    pairs.push([0, placeAt(up, boxes[0], { xMax: right, yMin: top + 0.02 * H })]);
    return byIndex(pairs);
  }
  return byIndex(stack(clean.map((_, i) => i)));
};

const bandsOf = new WeakMap(); // glyphs → master → its headline
const bandIn = (p, master) => {
  if (!master) return headlineBand(p);
  const m = bandsOf.get(p.glyphs) || bandsOf.set(p.glyphs, new Map()).get(p.glyphs);
  if (!m.has(master)) m.set(master, headlineBand({ upm: p.upm, glyphs: p.glyphs.map((g, i) => (g.meta?.masters?.[master] ? { ...g, ...masterGlyph(p, i, master) } : g)) }));
  return m.get(master);
};

/** The outline of a part's glyph, in one master. */
const outlineOf = (p, gid, master = null) => {
  const g = p.glyphs[gid];
  if (!g) return [];
  if (g.components?.length || !master) return resolveContours(p, gid);
  return masterGlyph(p, gid, master).contours;
};

/**
 * A conjunct's parts with where they go now: their glyphs, ink boxes and outlines, laid out by
 * the preset while `auto` is on. `missing` names letters that are not in the font or not drawn.
 */
export const resolveConjunct = (p, conj, { master = null } = {}) => {
  const names = nameMap(p);
  const missing = [];
  const items = conj.parts.map((part) => {
    const gid = names.get(part.glyph);
    const contours = gid === undefined ? [] : outlineOf(p, gid, master);
    const box = exactBounds(contours);
    if (!box) missing.push(part.glyph);
    return { part, gid: gid ?? null, contours, box };
  });
  if (missing.length) return { items, missing };
  const band = conj.auto === false ? null : bandIn(p, master);
  const over = items.map(i => (band && i.box.yMax > band.hi + band.thick * 0.35 && headlineIn(i.contours, band) ? i.box.yMax - band.hi : 0));
  const parts = conj.auto === false ? conj.parts
    : layoutPreset(conj.parts, items.map(i => i.box), conj.preset || 'stack', { bars: items.map(i => headlineShare(i.contours)), over, headline: band?.hi ?? sourceOf(p).settings?.headline ?? null, stems: items.map(i => outerStems(i.contours)), inks: items.map(i => i.contours) });
  return { items: items.map((it, i) => ({ ...it, part: parts[i] })), missing };
};

/** About how thick an outline's strokes are: a stroke's area is its width times its length, half its outline. */
export const strokeWeight = (contours) => {
  let area = 0; let around = 0;
  contours.forEach((c) => c.forEach((p, i) => { const q = c[(i + 1) % c.length]; area += p.x * q.y - q.x * p.y; around += Math.hypot(q.x - p.x, q.y - p.y); }));
  return around ? Math.abs(area) / around : 0;
};

/** A placed part made thicker by what scaling took from its strokes, inside the same box. */
const thicken = (placed, before, scale) => {
  if (scale > 0.97 || !pathOpsReady()) return placed;
  // small letters are drawn a little lighter than big ones, or their counters fill up
  const want = strokeWeight(before) * (1 - 0.4 * (1 - scale));
  const d = (want - strokeWeight(placed)) / 2; const b = exactBounds(placed);
  const w = b.xMax - b.xMin; const h = b.yMax - b.yMin;
  if (d < 1.5 || w < 6 * d || h < 6 * d) return placed;
  const kx = (w - 2 * d) / w; const ky = (h - 2 * d) / h; const cx = (b.xMin + b.xMax) / 2; const cy = (b.yMin + b.yMax) / 2;
  const inner = transformContours(placed, [kx, 0, 0, ky, cx * (1 - kx), cy * (1 - ky)]);
  const out = refit(offsetOutline(inner, d), 1);
  return out.length ? out : placed;
};

/**
 * A placed part with its headline as thick as the letters', and in line with theirs: scaling (and
 * making the strokes thicker) changed it. Only heights move, so the points stay the same.
 */
const keepHeadline = (placed, { part, contours, box }, { band, upm, auto }) => {
  if (!band || part.crop?.t || part.rot || part.flipY || (part.sx === 1 && part.sy === 1) || !headlineIn(contours, band)) return placed;
  const m = partMatrix(part, box); const lo = m[3] * band.lo + m[5]; const hi = m[3] * band.hi + m[5];
  if (Math.abs(hi - band.hi) > upm * (auto ? 0.2 : 0.03)) return placed; // it isn't the conjunct's own headline
  // where it runs now: the stretches of ink at its height that are about as thick
  const b = exactBounds(placed); const mid = (lo + hi) / 2; const seen = [];
  for (let k = 1; k < 40; k++) inkSpans(placed, 'y', b.xMin + ((b.xMax - b.xMin) * k) / 40).forEach(([from, to]) => { if (from <= mid && to >= mid && to - from < band.thick * 1.6) seen.push([from, to]); });
  if (seen.length < 4) return placed;
  const middle = (l) => l.sort((x, y) => x - y)[Math.floor(l.length / 2)]; const from = middle(seen.map(s => s[0])); const to = middle(seen.map(s => s[1]));
  const foot = b.yMin; if (from - foot < band.thick || band.lo - foot < band.thick) return placed;
  const y = (v) => (v >= to ? band.hi + v - to : v >= from ? band.lo + ((v - from) * band.thick) / (to - from) : foot + ((v - foot) * (band.lo - foot)) / (from - foot));
  return placed.map(c => c.map(pt => ({ ...pt, y: y(pt.y) })));
};

/** One part's outline cut to its crop and put in place. `head`: the font's headline, for a part that keeps its own. */
export const partOutline = ({ part, contours, box }, { weight = false, head = null } = {}) => {
  // cut and thickened about its own middle, which is the same wherever it goes: letters that did not change keep it
  const forms = shapedParts.get(contours) || shapedParts.set(contours, new Map()).get(contours); const { t, r: right, b, l } = part.crop || NO_CROP;
  const key = [part.sx, part.sy, part.rot || 0, !!part.flipX, !!part.flipY, t, right, b, l, weight && pathOpsReady()].join();
  if (!forms.has(key)) forms.set(key, shapePart({ part: { ...part, x: 0, y: 0 }, contours, box }, weight));
  let placed = transformContours(forms.get(key), [1, 0, 0, 1, part.x, part.y]);
  if (head) placed = keepHeadline(placed, { part, contours, box }, head);
  return placed.map(k => k.map(pt => ({ ...pt, x: r(pt.x), y: r(pt.y) })));
};
const shapedParts = new WeakMap();
const shapePart = ({ part, contours, box }, weight) => {
  const c = part.crop || NO_CROP;
  let cs = contours;
  if ((c.t || c.r || c.b || c.l) && pathOpsReady()) {
    const k = croppedBox(box, c); const far = 5000;
    // only the sides that are cut stop at the ink; the others reach well past it
    const x0 = c.l ? k.xMin : k.xMin - far; const x1 = c.r ? k.xMax : k.xMax + far;
    const y0 = c.b ? k.yMin : k.yMin - far; const y1 = c.t ? k.yMax : k.yMax + far;
    cs = combine(cs, [[{ x: x0, y: y0, on: true }, { x: x0, y: y1, on: true }, { x: x1, y: y1, on: true }, { x: x1, y: y0, on: true }]], 'intersect');
  }
  const placed = transformContours(cs, partMatrix(part, box));
  return weight ? thicken(placed, cs, Math.sqrt(Math.abs(part.sx * part.sy))) : placed;
};

/** The finished outline, width and side bearings of a conjunct; null when a letter is not drawn yet. */
export const composeConjunct = (p, conj, opts = {}) => {
  const { items, missing } = resolveConjunct(p, conj, opts);
  if (missing.length || !items.length) return null;
  // (masters must keep the same points, so their parts are only scaled)
  const weight = !!conj.weight && !hasMasters(p);
  const head = conj.weight ? { band: bandIn(p, opts.master), upm: p.upm, auto: conj.auto !== false } : null;
  let contours = items.flatMap(it => partOutline(it, { weight, head }));
  if (conj.join !== false && items.length > 1 && !hasMasters(p) && pathOpsReady()) contours = removeOverlaps(contours);
  const b = exactBounds(contours);
  if (!b) return null;
  const cell = widthGrid(p)?.fit(Math.max(...items.map(it => p.glyphs[it.gid].advance)));
  if (cell) { // every glyph of the font is as wide: the ink stands in the middle, narrower when it has no room
    const wide = b.xMax - b.xMin; const k = Math.min(1, (cell * 0.94) / wide); const x0 = r((cell - wide * k) / 2);
    const lsb = x0; const rsb = r(cell - x0 - wide * k);
    return { contours: contours.map(c => c.map(pt => ({ ...pt, x: r(x0 + (pt.x - b.xMin) * k) }))), advance: cell, lsb, rsb, box: b, items };
  }
  const side = (it, end) => { const g = p.glyphs[it.gid]; const v = end === 'l' ? it.box.xMin : g.advance - it.box.xMax; return r(Math.max(-0.1 * p.upm, Math.min(0.2 * p.upm, v))); };
  const lsb = conj.lsb ?? side(items[0], 'l'); const rsb = conj.rsb ?? side(items[items.length - 1], 'r');
  const dx = r(lsb - b.xMin);
  return {
    contours: contours.map(c => c.map(pt => ({ ...pt, x: pt.x + dx }))),
    advance: Math.max(0, r(b.xMax - b.xMin + lsb + rsb)), lsb, rsb, box: b, items,
  };
};


/** Set how a glyph is built and build it (in every master). It stays as it is while letters are missing. */
export const buildConjunct = (p, gid, conj) => {
  const q = conj === p.glyphs[gid].meta?.conjunct ? p : setMeta(p, [gid], { conjunct: conj });
  const made = composeConjunct(q, conj);
  if (!made) return q;
  const g = q.glyphs[gid];
  let out = replaceGlyphs(q, new Map([[gid, { ...g, contours: made.contours, components: [], advance: made.advance, edited: true, instructions: null, vars: null }]]));
  mastersOf(q).masters.forEach((m) => {
    const own = composeConjunct(q, conj, { master: m.name });
    if (own) out = setMasterGlyph(out, gid, m.name, own);
  });
  return out;
};

/** A new conjunct description for some text, or null when the font lacks one of its letters. */
export const newConjunct = (p, text, preset = presetFor(text)) => {
  const codes = codeMap(p);
  const gids = lettersOf(text).map(ch => codes.get(ch.codePointAt(0)));
  if (gids.length < 1 || gids.some(g => g === undefined)) return null;
  return { text, preset, auto: true, live: true, join: true, weight: true, parts: gids.map(g => newPart(p.glyphs[g].name)) };
};

export { conjunctGlyph };
/** The glyph a font's own rules give for a conjunct (`seen`: its result from testConjuncts), or -1. */
const shapedGlyph = (p, seen) => (seen?.joined && seen.glyphs.length === 1 ? p.glyphs.findIndex(g => !g.removed && g.name === seen.glyphs[0]) : -1);

/**
 * The glyph of a conjunct, added with its rule when the font has none.
 * @returns {{ project, gid: number, missing: string[] }} gid is -1 when a letter is missing
 */
export const ensureConjunct = (p, text, seen = null) => {
  let gid = conjunctGlyph(p, text);
  if (gid < 0) gid = shapedGlyph(p, seen);
  if (gid >= 0) return { project: p, gid, missing: [] };
  const res = seen?.status === 'broken' ? makeConjunct(p, seen) : null;
  if (res) return { ...res, missing: [] };
  const plan = planLigatures(p, text);
  const missing = plan.flatMap(x => x.missing);
  const made = missing.length ? { project: p, gids: [] } : makeLigatures(p, plan, { fromParts: false });
  return { project: made.project, gid: made.gids[0] ?? -1, missing };
};

/** What was typed as a conjunct: 'ক + ত' or 'ক ত' → 'ক্ত'; text with its own virama is kept. */
export const readConjunct = (typed) => {
  const text = typed.normalize('NFC').trim();
  const v = viramaOf(text);
  if (!v) return text.replace(/[\s+]+/g, '');
  const parts = text.split(/[\s+]+/).filter(Boolean);
  return parts.length > 1 ? parts.join(String.fromCodePoint(v)) : parts[0] || '';
};

const isDrawn = (g) => !!(g?.contours?.length || g?.components?.length);

/**
 * Make conjuncts from their letters: a glyph and its rule for each, built now or, when a letter
 * is still empty, as soon as it is drawn. Glyphs drawn by hand are left alone unless `force`.
 * @param {Map<string, object>} [shaped]  results of testConjuncts, for fonts with rules of their own
 * @returns {{ project, gids: number[], waiting: number, kept: number, missing: string[] }}
 */
export const makeConjuncts = (p, texts, { force = false, preset, shaped = null } = {}) => {
  let q = p; const gids = []; const missing = new Set(); let waiting = 0; let kept = 0;
  [...new Set(texts)].forEach((text) => {
    const conj = newConjunct(q, text, preset);
    if (!conj) { const have = codeMap(q); [...text].filter(ch => !have.has(ch.codePointAt(0))).forEach(ch => missing.add(ch)); return; }
    const seen = shaped?.get(text);
    const have = Math.max(conjunctGlyph(q, text), shapedGlyph(q, seen));
    if (have >= 0 && isDrawn(q.glyphs[have]) && !force) { kept++; return; }
    const res = ensureConjunct(q, text, seen);
    res.missing.forEach(ch => missing.add(ch));
    if (res.gid < 0) return;
    q = res.project; const { gid } = res;
    q = buildConjunct(q, gid, conj);
    if (resolveConjunct(q, conj).missing.length) waiting++;
    gids.push(gid);
  });
  return { project: q, gids, waiting, kept, missing: [...missing] };
};

/** Build every live conjunct again (after the shape tools have loaded, or on request). */
export const refreshConjuncts = (p, { only = null } = {}) => p.glyphs.reduce((acc, g, gid) => {
  const conj = g.meta?.conjunct;
  if (g.removed || !conj || conj.live === false || (only && !only(g, gid))) return acc;
  return buildConjunct(acc, gid, conj);
}, p);

/** How far an outline was moved as a whole: { dx, dy }, or null when its shape changed. */
const movedBy = (a, b) => {
  if (a === b) return { dx: 0, dy: 0 };
  if (!a.length || a.length !== b.length) return null;
  const dx = b[0][0].x - a[0][0].x; const dy = b[0][0].y - a[0][0].y;
  return a.every((c, i) => c.length === b[i].length && c.every((pt, k) => pt.on === b[i][k].on && b[i][k].x - pt.x === dx && b[i][k].y - pt.y === dy)) ? { dx, dy } : null;
};

/**
 * After a change: conjuncts whose letters changed are built again, and a conjunct redrawn by
 * hand stops following its letters (new side bearings are kept as its own).
 */
export const followConjuncts = (prev, next) => {
  if (!prev || prev.glyphs === next.glyphs || !next.glyphs.some(g => g.meta?.conjunct && !g.removed)) return next;
  let q = next;
  const changed = new Set();
  next.glyphs.forEach((g, i) => { const was = prev.glyphs[i]; if (was !== g && (!was || was.contours !== g.contours || was.components !== g.components || was.advance !== g.advance || was.name !== g.name || was.meta?.masters !== g.meta?.masters)) changed.add(g.name); });
  if (!changed.size) return next;
  next.glyphs.forEach((g) => { if (g.components?.some(c => changed.has(next.glyphs[c.glyph]?.name))) changed.add(g.name); });
  next.glyphs.forEach((g, gid) => {
    const conj = g.meta?.conjunct; const was = prev.glyphs[gid];
    if (!conj || conj.live === false || !was || was.meta?.conjunct !== conj || (was.contours === g.contours && was.advance === g.advance)) return;
    const by = was.contours.length ? movedBy(was.contours, g.contours) : g.contours.length ? null : { dx: 0, dy: 0 };
    if (!by) { q = setMeta(q, [gid], { conjunct: { ...conj, live: false } }); return; }
    const b = inkBounds(q, gid);
    if (!b) return;
    q = setMeta(q, [gid], { conjunct: { ...conj, lsb: r(b.xMin), rsb: r(g.advance - b.xMax), ...(by.dy ? { auto: false, parts: resolveConjunct(q, conj).items.map(it => ({ ...it.part, y: it.part.y + by.dy })) } : {}) } });
  });
  // a conjunct can be a part of another: follow along until nothing more changes
  let wave = changed;
  for (let pass = 0; pass < 4 && wave.size; pass++) {
    const more = new Set();
    for (let gid = 0; gid < q.glyphs.length; gid++) {
      const g = q.glyphs[gid]; const conj = g.meta?.conjunct;
      if (g.removed || !conj || conj.live === false || !conj.parts.some(x => wave.has(x.glyph)) || conj.parts.some(x => x.glyph === g.name)) continue;
      const done = buildConjunct(q, gid, conj);
      if (done !== q) { q = done; more.add(g.name); }
    }
    wave = more;
  }
  return q;
};

