// Building conjuncts from the letters already drawn (ক + ্ + ত → ক্ত), as FontLab's auto layers
// build accented letters: the glyph remembers its letters and how each one is placed, scaled,
// turned and cut, so it is made again whenever a letter is redrawn or a new picture is traced.
//
// Kept with the glyph as meta.conjunct:
//   { text, preset, auto, live, join, weight, slant, lsb, rsb, parts: [{ glyph, x, y, sx, sy, rot, flipX, flipY, crop }], masters }
// x, y are where the middle of the letter's ink goes, in font units; crop is { t, r, b, l } in
// parts of the ink box (0–0.9). While `auto` is on the preset places the parts, so a letter drawn
// in another size still fits; moving a part by hand turns it off. While `weight` is on, a letter made
// smaller is thickened again, so its strokes are nearly as dark as the letters around it. The reph,
// ra-phala and ya-phala are the font's own drawings of them, once there are any. All here works on the letters
// as they were drawn: a headline style is put on the finished conjunct (headStyle.js). In a part placed by hand
// `crop.auto` says that a cut is still the program's own, its headline ('t') or the stem it shares ('s'): it is worked
// out from the letter as it is, in every font and master. `slant` is what a
// tool leaned the letters and the conjunct by, in degrees; `pivot` the height that stayed in place, when it
// was one for the whole font (an Italic made from it). Without it every glyph kept its left side.
//
// Other masters: how a conjunct is made (its parts, shape, what is cut) and its points are decided once, on the
// main master, from the main letters alone. Another master works out the numbers from its own letters
// (sizes, places, headline, thickness, slant) and takes the main outline there point by point (carry.js), so it
// always varies as its letters do. A change in one master never touches another. `masters` keeps what was done
// by hand in one of them: { [name]: { lsb, rsb } } or { [name]: { hand: true } }, a drawing that is left alone.

import { resolveContours, inkBounds } from './project';
import { asLines, transformContours, multiply, makeMatrix, exactBounds, wrongDirection } from './outline';
import { lineHits } from './contourOps';
import { inkChanged } from './layerOps';
import { inkSpans, outerStems, perOutline, strokeWeight } from './stems';
import { replaceGlyphs } from './edits';
import { setMeta, setSource, sourceOf } from './source';
import { mastersOf, masterGlyph, masterDrawnOut, sameShape, setMasterGlyph } from './masters';
import { carry, distanceTo, pushed, strayFrom } from './carry';
import { placesIn, planLigatures, makeLigatures } from './ligature';
import { conjunctGlyph, formState, makeConjunct, viramaOf } from './conjuncts';
import { SCRIPTS, consonantsOf } from './scripts';
import { markMove } from './anchors';
import { combine, removeOverlaps, offsetOutline, pathOpsReady } from './pathops';
import { refit } from './curveFit';
import { bandIn, headlineBand, reachesLine, keepBands } from './headline';
import { drawnOf, headedBase, onDrawings, toolStepsOnDrawings } from './headStyle';
import { shapeKey } from './variants';
import { lateDesigns } from './lateDesigns';
import { inOneGo } from './pieces';
import { forFontAt } from './layerOps';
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

const namesOf = new WeakMap();
const nameMap = (p) => { if (!namesOf.has(p.glyphs)) { const m = new Map(); p.glyphs.forEach((g, i) => { if (!g.removed && !m.has(g.name)) m.set(g.name, i); }); namesOf.set(p.glyphs, m); } return namesOf.get(p.glyphs); };
/** `to` came of `from` by another drawing of the conjunct `gid`: what is known of the names and the letters' headline goes on. */
const redrawn = (from, to, gid) => { if (from.glyphs !== to.glyphs) { if (!namesOf.has(to.glyphs)) namesOf.set(to.glyphs, nameMap(from)); if (!to.glyphs[gid].unicodes.length) keepBands(from.glyphs, to.glyphs); } return to; };
const codeMap = (p) => { const m = new Map(); p.glyphs.forEach((g, i) => { if (!g.removed) g.unicodes.forEach(cp => { if (!m.has(cp)) m.set(cp, i); }); }); return m; };

const isNukta = (cp) => cp >= 0x900 && cp < 0xD80 && (cp & 0x7F) === 0x3C;
const dotted = new Map(SCRIPTS.filter(sc => sc.virama).flatMap(sc => consonantsOf(sc.id)).map(cp => [String.fromCodePoint(cp).normalize('NFD'), String.fromCodePoint(cp)]).filter(([two]) => two.length === 2 && isNukta(two.charCodeAt(1))));
const WITH_DOT = new Set(dotted.values());
/** The letters of a conjunct without its virama and joiners: 'ক্ত' → ['ক', 'ত']. A letter typed with its dot after it is one: ড + ় → ড়. */
export const lettersOf = (text) => {
  const v = viramaOf(text); const out = [];
  [...text].forEach((ch) => {
    const cp = ch.codePointAt(0); if (cp === v || cp === 0x200C || cp === 0x200D || !ch.trim()) return;
    const one = isNukta(cp) && dotted.get(out[out.length - 1] + ch); if (one) out[out.length - 1] = one; else out.push(ch);
  });
  return out;
};

// Bangla letters whose stem ends them on the right, and those that begin with a stem on the left: স + চ
// is written with one stem for both. Pairs that stand next to each other keep their own.
const STEM_RIGHT = new Set('খগঘণথধনপবমযলশষস'); const STEM_LEFT = new Set('চছটঢদ');
const BESIDE = new Set(['চচ', 'চছ', 'চঞ', 'জজ', 'ডড', 'কচ', 'কথ', 'কপ', 'বব', 'দগ', 'দঘ']);
/** Whether a text begins with a reph, as shapers see it: ra + virama before a letter. A joiner after them keeps it off, except in Telugu, where only that asks for one; Tamil and Malayalam write none this way. */
const beginsWithReph = ([ra, sign, next], v) => { const block = ra & ~0x7F; return isRa(ra) && sign === v && (block === 0x0C00 ? next === 0x200D : block !== 0x0B80 && block !== 0x0D00 && next !== 0x200C && next !== 0x200D); };
/** The usual shape of a conjunct: reph for র্ first, small below for ্র, after for ্য, one stem for স্চ, else stacked. */
export const presetFor = (text) => {
  const cps = lettersOf(text).map(ch => ch.codePointAt(0)); const typed = [...text].map(ch => ch.codePointAt(0)); const v = viramaOf(text);
  if (cps.length > 1 && beginsWithReph(typed, v)) return 'reph'; // (রু is ra with a sign, not a reph)
  const last = cps[cps.length - 1];
  if (isRa(last)) return 'below';
  if (last === 0x0980 + YA) return 'after';
  return shapeOf(lettersOf(text));
};
// (ড় is not written over another letter: its dot would be in the way)
/** One stem for two letters wherever they allow it: both end in one (they stand on the same), or the first ends where the second begins (স্চ). null: these two have no stem to share. */
export const oneStem = (text) => { const l = lettersOf(text); return l.length !== 2 || WITH_DOT.has(l[0]) || !STEM_RIGHT.has(l[0]) ? null : STEM_LEFT.has(l[1]) ? 'shared' : STEM_RIGHT.has(l[1]) ? 'stack' : null; };
const shapeOf = ([a, b, ...more]) => (!b ? 'stack' : WITH_DOT.has(a) ? 'side' : more.length ? 'stack' : STEM_RIGHT.has(a) && STEM_LEFT.has(b) ? 'shared' : BESIDE.has(a + b) ? 'side' : 'stack');

// Bangla pairs that are written with a shape of their own, not as one small letter on another: ক্ষ is no ক over ষ. Compared
// in Nirmala UI and Kolmi. (ম্প, ন্ন, ল্ল, স্ক… are stacks or stand side by side there too, and are right as they are built.)
const OWN_SHAPE = new Set('ক্ত ক্র ক্ষ ক্স ঙ্ক ঙ্গ গ্ধ দ্ধ ন্ধ ব্ধ জ্ঞ ঞ্চ ঞ্ছ ঞ্জ ঞ্ঝ ট্ট ণ্ড ত্ত ত্থ ত্র ভ্র ন্থ স্থ ষ্ণ হ্ণ হ্ন হ্ম'.split(' '));
/** Whether a conjunct, or a part of it (ক্ষ in ক্ষ্ম), is written with a shape of its own. */
export const hasOwnShape = (text) => lettersOf(text).some((ch, i, all) => i > 0 && OWN_SHAPE.has(`${all[i - 1]}\u09CD${ch}`));
/**
 * Built conjuncts that are only a draft: put together by the usual shape, though readers know another. One whose parts
 * were placed by hand, that was drawn by hand, or that its maker said is right (`ok`) is none.
 * @returns {{ gid: number, text: string }[]}
 */
export const draftConjuncts = (p) => p.glyphs.flatMap((g, gid) => { const c = g.meta?.conjunct; return !g.removed && c && c.live !== false && c.auto !== false && !c.ok && g.contours?.length && hasOwnShape(c.text) ? [{ gid, text: c.text }] : []; });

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
 * and `inks` their outlines, for letters that must touch; `over` is how far each reaches above its headline
 * and `cuts` what goes when it stands under another, from the top (hook and all: ট, ঠ) and at the right.
 */
export const layoutPreset = (parts, boxes, preset, { bars = [], cuts = [], headline = null, stems = [], inks = [], over = [] } = {}) => {
  const n = parts.length;
  if (!n || boxes.some(b => !b)) return parts;
  const clean = parts.map(p => ({ ...newPart(p.glyph) }));
  const top = headline ?? Math.max(...boxes.map(b => b.yMax));
  const bottom = Math.min(...boxes.map(b => b.yMin));
  const H = Math.max(1, top - bottom);
  const cut = (p, i) => ({ ...p, crop: { ...p.crop, t: cuts[i] ? cuts[i].t : Math.min(0.35, bars[i] || 0), r: cuts[i]?.r || p.crop.r, ...((cuts[i] ? cuts[i].t || cuts[i].r : bars[i]) && { auto: 't' }) } });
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
    let small = { ...clean[0], sx: 0.8, crop: { ...NO_CROP, r: own ? Math.min(0.6, Math.max(0, (b.xMax - own[0]) / w)) : 0, ...(own && { auto: 's' }) } };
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

const usedBy = (p, gid, out = []) => { const g = p.glyphs[gid]; if (g && !out.includes(g)) { out.push(g); g.components?.forEach(c => usedBy(p, c.glyph, out)); } return out; };
const drawnFrom = new WeakMap(); // a glyph of parts → master → its outline, and the glyphs it came from
/** The outline and width of a part's glyph, in one master, as the font has it: a layer may be cut out of it or left out. */
const letterIn = (p, gid, master = null) => {
  const g = p.glyphs[gid];
  if (!g) return { contours: [], advance: 0 };
  p = lateDesigns(p)?.project(gid) || p; const before = p.glyphs[gid]; if (before !== g) return letterOf(p, gid, before, master); // (a letter that shows a design that hollows it: as it was before that)
  return letterOf(p, gid, g, master);
};
const letterOf = (p, gid, g, master) => {
  if (!g.components?.length) return masterGlyph(forFontAt(p, gid), gid, master);
  const had = drawnFrom.get(g) || drawnFrom.set(g, new Map()).get(g); const uses = usedBy(p, gid); const last = had.get(master);
  if (last && last.uses.length === uses.length && uses.every((x, i) => x === last.uses[i])) return last.made;
  const made = (master && masterDrawnOut(p, gid, master)) || { contours: resolveContours(p, gid), advance: g.advance };
  had.set(master, { uses, made }); return made;
};
const lean = (contours, deg, pivot = 0) => transformContours(contours, makeMatrix({ skewX: deg, ox: 0, oy: pivot }));
/** A slant on top of another, in degrees. `flat`: how much taller everything became after the first. */
export const slantSum = (a, b, flat = 1) => { const d = (Math.atan(Math.tan(((a || 0) * Math.PI) / 180) / flat + Math.tan(((b || 0) * Math.PI) / 180)) * 180) / Math.PI; return Math.abs(d) < 0.01 ? 0 : d; };
const upright = new WeakMap(); // a slanted letter → stood up again
const standUp = (contours, deg, pivot = 0) => { const had = upright.get(contours); if (had?.deg === deg && had.pivot === pivot) return had.made; const made = lean(contours, -deg, pivot); upright.set(contours, { deg, pivot, made }); return made; };

const codeOf = (g) => g?.unicodes?.[0] ?? 0;
const isMn = (cp) => cp > 0 && /\p{Mn}/u.test(String.fromCodePoint(cp));
/** The form a letter takes in a cluster, once it is drawn: by the rule that makes it, or by its name. */
const FORM_RULE = { reph: ['rphf', 0], below: ['blwf', 1], post: ['pstf', 1] };
const formRules = new WeakMap(); // rules → suffix and letter → the form
const formRule = (rules, suffix, name) => {
  if (!rules) return undefined; let by = formRules.get(rules);
  if (!by) { by = new Map(); formRules.set(rules, by); Object.entries(FORM_RULE).forEach(([s, [feature, last]]) => rules.forEach((x) => { if (x.kind !== 'sub' || x.feature !== feature || !(x.input.length > 1)) return; const key = `${s} ${x.input[last ? x.input.length - 1 : 0]}`; if (!by.has(key)) by.set(key, x.output); })); }
  return by.get(`${suffix} ${name}`);
};
const formOf = (p, names, name, suffix) => {
  const gid = names.get(formRule(p.rules, suffix, name)) ?? names.get(`${name}.${suffix}`); return gid !== undefined && ['drawn', 'parts'].includes(formState(p, gid)) ? gid : undefined;
};
/**
 * The parts of a conjunct that stand as they are drawn instead of as a small letter, part → glyph:
 * a first র্ as the reph, a last ্র as the ra-phala, a last ্য as the ya-phala, and vowel signs. Only in
 * the usual shape for the text: another one that was picked is made of the letters.
 */
const formsIn = (p, conj, names) => {
  const out = new Map(); if (conj.auto === false || conj.preset !== presetFor(conj.text)) return out;
  const gids = conj.parts.map(x => names.get(x.glyph)); const code = (i) => codeOf(p.glyphs[gids[i]]); let from = 0; let to = gids.length;
  const take = (i, suffix) => { const gid = to - from > 1 && gids[i] !== undefined ? formOf(p, names, p.glyphs[gids[i]].name, suffix) : undefined; if (gid !== undefined) out.set(i, gid); return gid !== undefined; };
  while (to - from > 1 && isMn(code(to - 1)) && !isNukta(code(to - 1))) out.set(--to, gids[to]);
  if (conj.preset === 'reph' && isRa(code(0)) && take(0, 'reph')) from++;
  if (take(to - 1, 'post')) to--;
  if (isRa(code(to - 1)) && take(to - 1, 'below')) to--;
  return out;
};
/**
 * A conjunct whose parts were placed by hand names the reph and the phalas it had then. Laid out by a shape again it is made
 * of the letters: the forms would be taken for letters, and made small a second time.
 */
const lettersAgain = (p, conj, names) => {
  if (!conj.parts.some(x => { const g = p.glyphs[names.get(x.glyph)]; return g && !g.unicodes.length; })) return conj;
  const { byCp } = placesIn(p); const letterOf = new Map();
  lettersOf(conj.text).forEach((ch) => { const g = p.glyphs[byCp.get(ch.codePointAt(0))]; if (g) Object.keys(FORM_RULE).forEach(s => [formRule(p.rules, s, g.name), `${g.name}.${s}`].forEach(n => { if (n && n !== g.name && !letterOf.has(n)) letterOf.set(n, g.name); })); });
  return conj.parts.some(x => letterOf.has(x.glyph)) ? { ...conj, parts: conj.parts.map(x => (letterOf.has(x.glyph) ? newPart(letterOf.get(x.glyph)) : x)) } : conj;
};
/** A conjunct as it is laid out by a shape. */
export const inShape = (p, conj, preset) => ({ ...(conj.auto === false ? lettersAgain(p, conj, nameMap(p)) : conj), auto: true, preset });
/** One kept with its forms as parts by an older version: of the letters, where the same forms take their places again. (Another one was picked for that part, and stays.) */
const keptForms = (p, conj, names) => {
  const by = conj.auto === false ? conj : lettersAgain(p, conj, names); if (by === conj) return conj; const forms = formsIn(p, by, names);
  return by.parts.every((x, i) => x === conj.parts[i] || forms.get(i) === names.get(conj.parts[i].glyph)) ? by : conj;
};
/** Parts of a project made when ড় was still two parts, a letter and a dot: one again where the font has the letter. */
const joinDots = (p, asked, names) => {
  const conj = keptForms(p, asked, names); if (conj.auto === false || !conj.parts.some((x, i) => i && isNukta(codeOf(p.glyphs[names.get(x.glyph)])))) return conj;
  const codes = codeMap(p); const parts = [];
  conj.parts.forEach((x) => {
    const cp = codeOf(p.glyphs[names.get(x.glyph)]); const before = parts[parts.length - 1];
    const one = isNukta(cp) && before && dotted.get(String.fromCodePoint(codeOf(p.glyphs[names.get(before.glyph)]), cp)); const gid = one ? codes.get(one.codePointAt(0)) : undefined;
    if (gid !== undefined) parts[parts.length - 1] = newPart(p.glyphs[gid].name); else parts.push(x);
  });
  return parts.length === conj.parts.length ? conj : { ...conj, parts, preset: conj.preset === 'stack' ? presetFor(conj.text) : conj.preset };
};

/** How far a letter's ink stands from the end of its width, for a conjunct that begins or ends with it. */
const bearing = (p, it, end) => { const b = it.own || it.box; const v = end === 'l' ? b.xMin : it.advance - b.xMax; return r(Math.max(-0.1 * p.upm, Math.min(0.2 * p.upm, v))); };
/**
 * What a letter loses when it stands under another: its headline with all above it, or, when it has only
 * a piece of one beside its stem (গ, প, ণ), that piece.
 */
const headOff = ({ contours, box }, band) => {
  const w = box.xMax - box.xMin; const h = box.yMax - box.yMin; const mid = (band.lo + band.hi) / 2; const near = band.thick * 0.35;
  if (Math.max(0, ...inkSpans(contours, 'x', mid).map(([a, b]) => b - a)) > 0.6 * w) return { t: box.yMax > band.hi + near ? Math.min(0.6, (box.yMax - band.lo + band.thick * 0.1) / h) : headlineShare(contours) };
  const end = outerStems(contours).right?.[1]; if (!end || box.xMax - end < 2) return { t: 0 };
  for (let k = 0; k < 6; k++) if (inkSpans(contours, 'y', end + ((box.xMax - end) * (k + 0.7)) / 6).some(([a, b]) => a < band.lo - near || b > band.hi + near)) return { t: 0 };
  return { t: 0, r: (box.xMax - end) / w };
};
const union = (boxes) => boxes.reduce((a, b) => ({ xMin: Math.min(a.xMin, b.xMin), xMax: Math.max(a.xMax, b.xMax), yMin: Math.min(a.yMin, b.yMin), yMax: Math.max(a.yMax, b.yMax) }));

/** What the program cuts from a letter by itself: 't' its headline, 's' the stem it shares with the next one. */
const ownCut = (kind, { cut, bar, stem }, box) => (kind === 's' ? { r: stem.right ? Math.min(0.6, Math.max(0, (box.xMax - stem.right[0]) / Math.max(1, box.xMax - box.xMin))) : 0 } : { t: cut ? cut.t : Math.min(0.35, bar), r: cut?.r || 0 });
/** Which of these a cut is, in a project from before that was kept: the one with the same numbers. */
const cutKind = (crop, look, box) => (!crop || crop.b || crop.l || !(crop.t || crop.r) ? undefined : ['t', 's'].find((k) => { const own = ownCut(k, look, box); return Math.abs((own.t || 0) - (crop.t || 0)) < 0.003 && Math.abs((own.r || 0) - (crop.r || 0)) < 0.003; }));
/** A conjunct placed by hand that knows which of its cuts are the program's own, seen on the letters of `p`. */
export const withCuts = (p, conj) => {
  if (conj.auto !== false || !conj.parts.some(x => (x.crop?.t || x.crop?.r) && !x.crop.auto)) return conj;
  const { items, missing } = resolved(drawnOf(p), conj); if (missing.length || items.length !== conj.parts.length || !items.some((it, i) => it.part.crop?.auto && !conj.parts[i].crop?.auto)) return conj;
  return { ...conj, parts: conj.parts.map((x, i) => (items[i].part.crop?.auto && !x.crop.auto ? { ...x, crop: { ...x.crop, auto: items[i].part.crop.auto } } : x)) };
};

/** What the layout goes by in a letter: how far it reaches above its headline, what it loses under another, its headline and its outer stems. */
const lookAt = (it, band, cutting) => keep(it.contours, `look ${band ? `${band.lo} ${band.hi} ${band.thick}` : ''} ${cutting}`, () => lookNow(it, band, cutting));
const lookNow = ({ contours, box }, band, cutting) => ({
  over: band && box.yMax > band.hi + band.thick * 0.35 && reachesLine(contours, band) ? box.yMax - band.hi : 0,
  cut: band && cutting ? headOff({ contours, box }, band) : null, bar: headlineShare(contours), stem: outerStems(contours),
});
/** The same in another master, with a number for just what the main one has: `was`, seen in the letter `from` there. */
const lookLike = (now, was, it, from, band) => {
  const [a, b] = [from.box, it.box]; const k = (b.xMax - b.xMin) / Math.max(1, a.xMax - a.xMin); const there = (s) => s.map(v => r(b.xMin + (v - a.xMin) * k)); const stem = {};
  ['left', 'right'].forEach((s) => { stem[s] = was.stem[s] ? now.stem[s] || there(was.stem[s]) : null; });
  const kind = (c) => (c?.t ? 't' : c?.r ? 'r' : ''); const what = kind(was.cut);
  const cut = !was.cut ? null : what === kind(now.cut) ? now.cut : what === 't' ? { t: band && b.yMax > band.lo ? Math.min(0.6, (b.yMax - band.lo + band.thick * 0.1) / (b.yMax - b.yMin)) : was.cut.t } : what ? { t: 0, r: Math.min(0.6, Math.max(0.01, (b.xMax - stem.right[1]) / (b.xMax - b.xMin))) } : { t: 0 };
  return { over: was.over ? now.over || Math.max(1, b.yMax - (band?.hi ?? b.yMax)) : 0, cut, bar: was.bar ? now.bar || was.bar : 0, stem };
};
/**
 * How far the letters of another master lean, in degrees, measured against the main ones (which lean by `slant`). Less than
 * three degrees apart is no slant of its own. `pairs`: the letters as [main, there], with the same points.
 */
const leanThere = (pairs, slant) => {
  let xx = 0; let xy = 0; let yy = 0; let xb = 0; let yb = 0; let yy2 = 0;
  pairs.forEach(([one, two]) => {
    const A = one.flat(); const B = two.flat(); const mean = (l, k) => l.reduce((n, q) => n + q[k], 0) / l.length; const [ax, ay, bx, by] = [mean(A, 'x'), mean(A, 'y'), mean(B, 'x'), mean(B, 'y')];
    A.forEach((q, i) => { const x = q.x - ax; const y = q.y - ay; const X = B[i].x - bx; const Y = B[i].y - by; xx += x * x; xy += x * y; yy += y * y; xb += x * X; yb += y * X; yy2 += y * Y; });
  });
  const det = xx * yy - xy * xy; if (!(det > 1) || !(yy2 > 0)) return slant;
  const wide = (yy * xb - xy * yb) / det; const over = (xx * yb - xy * xb) / det; const there = (Math.atan(((wide * Math.tan((slant * Math.PI) / 180) + over) * yy) / yy2) * 180) / Math.PI;
  return Math.abs(there - slant) < 3 ? slant : Math.abs(there) < 1 ? 0 : there;
};

const slantThere = (p, conj, gids, master) => {
  const pairs = gids.filter(i => i !== undefined).map(i => [letterIn(p, i).contours, letterIn(p, i, master).contours]).filter(([a, b]) => a !== b && a.length && sameShape(a, b)); return pairs.length ? leanThere(pairs, conj.slant || 0) : conj.slant || 0;
};
/** What a master's conjuncts are told when it becomes a font of its own: what was done by hand there, and how its letters lean. `p`: the project with the masters. */
export const conjunctsAlone = (p, glyphs, master) => {
  p = drawnOf(p); const names = nameMap(p);
  return glyphs.map((g, gid) => {
    if (g.removed || !g.meta?.conjunct) return g; const conj = withCuts(p, g.meta.conjunct); const { masters, ...rest } = conj; const { hand, lsb, rsb } = masters?.[master] || {}; const slant = conj.live === false ? conj.slant : slantThere(p, conj, conj.parts.map(x => names.get(x.glyph)), master);
    // (side bearings set by hand in the main master are as much wider or tighter here: where they are now)
    const ink = conj.lsb != null || conj.rsb != null ? exactBounds(headedBase(g) || resolveContours({ ...p, glyphs }, gid)) : null; const side = (own, main, now) => own ?? (main != null && ink ? r(now) : undefined); const sides = { lsb: side(lsb, conj.lsb, ink?.xMin), rsb: side(rsb, conj.rsb, g.advance - ink?.xMax) };
    return { ...g, meta: { ...g.meta, conjunct: { ...rest, ...sides, ...(slant !== (conj.slant || 0) && { slant, pivot: undefined }), ...(hand && { live: false }) } } };
  });
};

/**
 * A conjunct's parts with where they go now: their glyphs, ink boxes and outlines, laid out by
 * the preset while `auto` is on. `missing` names letters that are not in the font or not drawn.
 * `asOnce`: as they were laid out before the reph and the phalas were the drawn ones and a lower ট lost its hook.
 * 2: also before they were laid out by the letters' own headline. `like`: the same conjunct in the main master, whose choices another master takes over.
 */
export const resolveConjunct = (whole, asked, opts) => resolved(drawnOf(whole), asked, opts);
const resolved = (p, asked, { master = null, asOnce = false, like = null } = {}) => {
  if (master && !like && asked.auto === false) asked = withCuts(p, asked);
  const names = nameMap(p); const conj = asOnce ? asked : joinDots(p, asked, names); const forms = asOnce ? new Map() : formsIn(p, conj, names);
  const missing = [];
  const gids = conj.parts.map((part, i) => forms.get(i) ?? names.get(part.glyph)); const letters = gids.map(gid => (gid === undefined ? { contours: [], advance: 0 } : letterIn(p, gid, master)));
  const slant = master ? slantThere(p, conj, gids, master) : conj.slant || 0;
  const pivot = slant && slant === conj.slant ? conj.pivot : undefined;
  const items = conj.parts.map((part, i) => {
    const gid = gids[i];
    const drawn = letters[i].contours; const contours = slant ? standUp(drawn, slant, pivot) : drawn;
    const box = exactBounds(contours);
    if (!box) missing.push(part.glyph);
    return { part: forms.has(i) ? newPart(p.glyphs[gid].name) : part, gid: gid ?? null, contours, box, advance: letters[i].advance, ...(slant && box && pivot === undefined ? { own: exactBounds(drawn) } : {}) };
  });
  if (missing.length) return { items, missing, slant, pivot };
  if (conj.auto === false) {
    // placed by hand: as far apart as the letters of this master are wider and taller
    if (like) { const size = (l, a, b) => l.items.reduce((n, it) => n + it.box[b] - it.box[a], 0); const [kx, ky] = [['xMin', 'xMax'], ['yMin', 'yMax']].map(([a, b]) => size({ items }, a, b) / Math.max(1, size(like, a, b))); items.forEach((it) => { it.part = { ...it.part, x: it.part.x * kx, y: it.part.y * ky }; }); }
    if (!items.some(it => it.part.crop?.t || it.part.crop?.r)) return { items, missing, slant, pivot };
    const band = like && !like.band ? null : bandIn(p, master) || like?.band || null;
    const looks = items.map((it, i) => { const now = lookAt(it, band, true); return like?.looks ? lookLike(now, like.looks[i], it, like.items[i], band) : now; });
    items.forEach((it, i) => { const { crop } = it.part; const kind = like ? like.items[i].part.crop?.auto : crop?.auto || cutKind(crop, looks[i], it.box); if (kind) it.part = { ...it.part, crop: { ...crop, ...ownCut(kind, looks[i], it.box), auto: kind } }; });
    return { items, missing, slant, pivot, band, looks };
  }
  const band = asOnce === 2 || (like && !like.band) ? null : bandIn(p, master) || like?.band || null; const lay = items.slice();
  // the dots of letters the font has no whole glyph for go with their letters
  const isDot = (i) => !asOnce && i > 0 && i < items.length && !forms.has(i) && isNukta(codeOf(p.glyphs[items[i].gid]));
  const core = items.map((_, i) => i).filter(i => !forms.has(i) && !isDot(i)); const list = core.map(i => items[i]);
  const looks = list.map((it, k) => { const now = lookAt(it, band, !asOnce); return like ? lookLike(now, like.looks[k], it, like.items[core[k]], band) : now; });
  const char = (i) => { const ch = String.fromCodePoint(codeOf(p.glyphs[items[i].gid])); return (isDot(i + 1) && dotted.get(ch + String.fromCodePoint(codeOf(p.glyphs[items[i + 1].gid])))) || ch; };
  const preset = forms.size || (list.length + forms.size < items.length && conj.preset === presetFor(conj.text)) ? shapeOf(core.map(char)) : conj.preset || 'stack';
  layoutPreset(list.map(i => i.part), list.map(i => i.box), preset, { bars: looks.map(l => l.bar), cuts: looks.map(l => l.cut).filter(Boolean), over: looks.map(l => l.over), headline: band?.hi ?? sourceOf(p).settings?.headline ?? null, stems: looks.map(l => l.stem), inks: list.map(i => i.contours) })
    .forEach((part, k) => { lay[core[k]] = { ...list[k], part }; });
  const put = (i, dx, dy) => { const b = items[i].box; lay[i] = { ...items[i], part: { ...newPart(items[i].part.glyph), x: r((b.xMin + b.xMax) / 2 + dx), y: r((b.yMin + b.yMax) / 2 + dy) } }; };
  const nameAt = (i) => p.glyphs[items[i].gid].name;
  items.forEach((it, i) => {
    if (!isDot(i)) return;
    const host = lay[i - 1]; const { part, box } = host; const by = markMove(p, [nameAt(i - 1)], nameAt(i), { on: box, ink: it.box }) || { dx: (box.xMin + box.xMax - it.box.xMin - it.box.xMax) / 2, dy: box.yMin - 0.02 * p.upm - it.box.yMax };
    const m = partMatrix(part, box); const x = (it.box.xMin + it.box.xMax) / 2 + by.dx; const y = (it.box.yMin + it.box.yMax) / 2 + by.dy;
    lay[i] = { ...it, part: { ...newPart(it.part.glyph), sx: Math.min(part.sx, part.sy), sy: Math.min(part.sx, part.sy), x: r(m[0] * x + m[2] * y + m[4]), y: r(m[1] * x + m[3] * y + m[5]) } };
  });
  if (forms.size) {
    // the letters under the forms, with the room they take; marks go where the font puts them, the rest after it
    const on = union(core.map(i => placedBox(lay[i].part, items[i].box))); let pen = on.xMax + bearing(p, list[list.length - 1], 'r');
    const together = core.length > 1 ? conjunctGlyph(p, core.map(char).join(String.fromCodePoint(viramaOf(conj.text) ?? 0))) : -1;
    const hosts = [...(together >= 0 ? [p.glyphs[together].name] : []), ...core.map(nameAt)]; const below = [];
    [...forms.keys()].sort((a, b) => a - b).forEach((i) => {
      const b = items[i].box; const { advance } = items[i]; const stands = below.reduce((a, x) => ({ ...a, yMin: Math.min(a.yMin, x) }), on);
      const by = advance && !isMn(codeOf(p.glyphs[items[i].gid])) ? null : markMove(p, hosts, nameAt(i), { on: stands, ink: b, drawn: () => core.flatMap(k => transformContours(items[k].contours, partMatrix(lay[k].part, items[k].box))), mark: items[i].contours });
      if (by) { put(i, by.dx, by.dy); if (b.yMax + by.dy < (on.yMin + on.yMax) / 2) below.push(b.yMin + by.dy); } else { put(i, pen, 0); pen += advance; }
    });
  }
  return { items: lay, missing, slant, pivot, band, looks };
};

/** How far the strokes of a placed part go out on each side to get back what scaling took from them; 0 where it needs none. */
const thickBy = (placed, before, scale) => {
  if (scale > 0.97) return { d: 0 };
  // small letters are drawn a little lighter than big ones, or their counters fill up
  const want = strokeWeight(before) * (1 - 0.4 * (1 - scale));
  const d = (want - strokeWeight(placed)) / 2; const b = exactBounds(placed);
  const w = b.xMax - b.xMin; const h = b.yMax - b.yMin;
  return d < 1.5 || w < 6 * d || h < 6 * d ? { d: 0 } : { d, w, h, b };
};
/** Drawn in by `d` on every side, so that it is as big as before once its strokes went out as far. */
const drawnIn = (placed, { d, w, h, b }) => {
  const kx = (w - 2 * d) / w; const ky = (h - 2 * d) / h; const cx = (b.xMin + b.xMax) / 2; const cy = (b.yMin + b.yMax) / 2;
  return transformContours(placed, [kx, 0, 0, ky, cx * (1 - kx), cy * (1 - ky)]);
};
/** A placed part made thicker by what scaling took from its strokes, inside the same box. It gives way between its steps (pieces.js): each can take a few hundredths of a second. */
const thicken = function* (placed, before, scale) {
  const by = pathOpsReady() ? thickBy(placed, before, scale) : { d: 0 }; if (!by.d) return placed;
  yield; const wide = offsetOutline(drawnIn(placed, by), by.d); yield; const out = refit(wide, 1);
  return out.length ? out : placed;
};

/**
 * What brings a placed part's headline to the thickness and the line of the letters' headline, which scaling (and
 * making the strokes thicker) took it from: a new height for each height, or null where there is nothing to do. `shape`: the part's outline about its own middle.
 */
const headlineShift = (shape, { part, contours, box }, { band, upm, auto }) => {
  if (!band || part.crop?.t || part.rot || part.flipY || (part.sx === 1 && part.sy === 1) || !reachesLine(contours, band)) return null;
  const m = partMatrix(part, box); const lo = m[3] * band.lo + m[5]; const hi = m[3] * band.hi + m[5];
  if (Math.abs(hi - band.hi) > upm * (auto ? 0.2 : 0.03)) return null; // it isn't the conjunct's own headline
  // where it runs now: the stretches of ink at its height that are about as thick
  const mid = (lo + hi) / 2 - part.y; const line = keep(shape, `line ${mid} ${band.thick}`, () => {
    const b = exactBounds(shape); const seen = []; const middle = (l) => l.sort((x, y) => x - y)[Math.floor(l.length / 2)];
    for (let k = 1; k < 40; k++) inkSpans(shape, 'y', b.xMin + ((b.xMax - b.xMin) * k) / 40).forEach(([from, to]) => { if (from <= mid && to >= mid && to - from < band.thick * 1.6) seen.push([from, to]); });
    return seen.length < 4 ? null : [middle(seen.map(s => s[0])), middle(seen.map(s => s[1])), b.yMin];
  });
  return line && shiftTo(band, ...line.map(v => v + part.y));
};
const shiftTo = (band, from, to, foot) => {
  if (from - foot < band.thick || band.lo - foot < band.thick) return null;
  return (v) => (v >= to ? band.hi + v - to : v >= from ? band.lo + ((v - from) * band.thick) / (to - from) : foot + ((v - foot) * (band.lo - foot)) / (from - foot));
};
const raised = (contours, y) => (y ? contours.map(c => c.map(pt => ({ ...pt, y: y(pt.y) }))) : contours);

const shapeName = (part, weight) => `s ${[part.sx, part.sy, part.rot || 0, !!part.flipX, !!part.flipY, cropKey(part.crop), !!weight, pathOpsReady()].join()}`;
/** What takes long in partOutline, worked out step by step and kept for it. */
const partAhead = function* ({ part, contours, box }, weight) {
  const name = shapeName(part, weight); if (kept.get(contours)?.has(name)) return; const shape = yield* shapePart({ part: { ...part, x: 0, y: 0 }, contours, box }, weight); keep(contours, name, () => shape); yield;
};
/** One part's outline cut to its crop and put in place. `head`: the font's headline, for a part that keeps its own. */
export const partOutline = ({ part, contours, box }, { weight = false, head = null } = {}) => {
  // cut and thickened about its own middle, which is the same wherever it goes: letters that did not change keep it
  const shape = keep(contours, shapeName(part, weight), () => inOneGo(shapePart({ part: { ...part, x: 0, y: 0 }, contours, box }, weight))); const up = head && headlineShift(shape, { part, contours, box }, head);
  return shape.map(k => k.map((pt) => { const y = pt.y + part.y; return { ...pt, x: r(pt.x + part.x), y: r(up ? up(y) : y) }; }));
};
const uncut = (c = NO_CROP) => !(c.t || c.r || c.b || c.l) || !pathOpsReady();
/** The box a part is cut with. Only the sides that are cut stop at the ink; the others reach well past it. */
const cutBox = (box, c) => {
  const k = croppedBox(box, c); const far = 5000;
  const x0 = c.l ? k.xMin : k.xMin - far; const x1 = c.r ? k.xMax : k.xMax + far;
  const y0 = c.b ? k.yMin : k.yMin - far; const y1 = c.t ? k.yMax : k.yMax + far;
  return [{ x: x0, y: y0, on: true }, { x: x0, y: y1, on: true }, { x: x1, y: y1, on: true }, { x: x1, y: y0, on: true }];
};
const kept = new WeakMap(); // outline → what was worked out from it, by a key
const keep = (contours, key, make) => { const m = kept.get(contours) || kept.set(contours, new Map()).get(contours); if (!m.has(key)) { if (m.size > 400) m.clear(); m.set(key, make()); } return m.get(key); };
const cropKey = (c) => ['t', 'r', 'b', 'l'].map(k => c?.[k] || 0).join();
const cutPart = ({ part, contours, box }) => (uncut(part.crop) ? contours : keep(contours, cropKey(part.crop), () => combine(contours, [cutBox(box, part.crop)], 'intersect')));
const shapePart = function* (it, weight) {
  const cs = cutPart(it); const placed = transformContours(cs, partMatrix(it.part, it.box));
  return weight ? yield* thicken(placed, cs, Math.sqrt(Math.abs(it.part.sx * it.part.sy))) : placed;
};

const idOf = new WeakMap(); let ids = 0; const numbered = (contours) => { if (!idOf.has(contours)) idOf.set(contours, ++ids); return idOf.get(contours); };
/**
 * A part about as partOutline makes it, but with points that every master has: the letter's own, or those of its cut in the
 * main master. `like`: the same part there, as { it, made }.
 */
const partInMasters = (it, { weight, head }, like = null) => {
  const { part, contours, box } = it; const shape = [part.sx, part.sy, part.rot || 0, !!part.flipX, !!part.flipY, cropKey(part.crop), !!weight, pathOpsReady(), like ? `${numbered(like.it.contours)} ${cropKey(like.it.part.crop)}` : ''].join();
  const made = keep(contours, `m ${shape}`, () => {
    const cs = !like || uncut(part.crop) || contours === like.it.contours ? cutPart(it) : carry(cutPart(like.it), [{ from: like.it.contours, to: contours }, { from: [cutBox(like.it.box, like.it.part.crop)], to: [cutBox(box, part.crop)] }]);
    const placed = transformContours(cs, partMatrix({ ...part, x: 0, y: 0 }, box)); const by = weight && pathOpsReady() ? thickBy(placed, cs, Math.sqrt(Math.abs(part.sx * part.sy))) : { d: 0 };
    const wrong = like ? like.made.wrong : new Set(wrongDirection(cs));
    return { cs: by.d ? pushed(drawnIn(placed, by), by.d, wrong) : placed, wrong, by };
  });
  let placed = transformContours(made.cs, [1, 0, 0, 1, part.x, part.y]); let y = null;
  if (like ? like.made.y && head?.band : head && headlineShift(made.cs, it, head)) {
    // where the headline went is known from how the part was placed; to look for it among strokes that run together in a heavy master is less sure
    const { d, h, b } = made.by; const m = partMatrix(part, box); const went = (v) => { const at = m[3] * v + m[5]; const mid = d ? (b.yMin + b.yMax) / 2 + part.y : 0; return d ? mid + ((at - mid) * (h - 2 * d)) / h : at; };
    y = shiftTo(head.band, went(head.band.lo) - d, went(head.band.hi) + d, exactBounds(placed).yMin); placed = raised(placed, y);
  }
  return { cs: placed, wrong: made.wrong, y };
};

/**
 * The finished outline, width and side bearings of a conjunct; null when a letter is not drawn yet. Without a headline
 * style: that is put on the finished conjunct (headStyle.js).
 */
export const composeConjunct = (whole, conj, opts = {}) => compose(drawnOf(whole), conj, opts);
const rounded = (contours) => contours.map(c => c.map(pt => ({ ...pt, x: r(pt.x), y: r(pt.y) })));
/**
 * Everything `composeConjunct` and `partOutline` will ask for, worked out letter by letter (pieces.js) and kept with the letters:
 * after it both are quick. `list`: the conjuncts, one or more ways to put it together; `items`: the parts of the first, as resolveConjunct gives them.
 */
export const composing = function* (whole, list, items = []) {
  for (const it of items) { cutPart(it); yield; partOutline(it); yield; }
  const p = drawnOf(whole);
  for (const conj of list) {
    const drawn = resolved(p, conj); yield; if (drawn.missing.length) return;
    const head = conj.weight ? { band: bandIn(p), upm: p.upm, auto: conj.auto !== false } : null;
    for (const it of drawn.items) { cutPart(it); yield; yield* partAhead(it, !!conj.weight); partOutline(it, { weight: !!conj.weight, head }); yield; }
  }
};
const compose = (p, conj, opts = {}) => {
  const made = composeRaw(p, conj, opts); const last = made && lastDesigns(p, conj); return last ? { ...made, contours: last(made.contours, made.advance) } : made;
};
/** The designs that hollow a letter (lateDesigns.js), for a conjunct whose letters show one: what they make of its outline; null otherwise. `main`: as lateDesigns.js has it, for another master. */
const lastDesigns = (p, conj) => {
  const late = lateDesigns(p); if (!late) return null; const names = nameMap(p); if (!conj.parts.some(x => late.shows(names.get(x.glyph)))) return null;
  const g = { name: '', unicodes: [], meta: { conjunct: conj } }; return (contours, advance, main = null) => late.put(contours, advance, g, main);
};
/** Before a conjunct `gid` is built, in the masters `names` too: what those designs make of it is made by the worker (pieces.js `asks`). */
const lastAhead = function* (p, gid, conj, names) {
  const late = lateDesigns(p); if (!late) return; const at = nameMap(p); for (const x of conj.parts) yield* late.ahead(at.get(x.glyph)); if (!lastDesigns(p, conj)) return;
  for (const n of [null, ...names]) { yield; bandIn(p, n); } // (looked for once in new letters)
  yield; const one = composeRaw(p, conj); if (!one) return; const others = [];
  // (what carriedRaw asks of each part in the main master, kept with the letters)
  const head = conj.weight ? { band: bandIn(p), upm: p.upm, auto: conj.auto !== false } : null; if (names.some(n => !conj.masters?.[n]?.hand)) for (const it of one.items) { yield; partInMasters(it, { weight: conj.weight, head }); }
  for (const n of names) { if (conj.masters?.[n]?.hand) continue; yield; const got = carriedRaw(p, gid, conj, n, one); if (got) others.push({ name: n, contours: got.contours, advance: got.advance }); }
  const job = late.ask(one.contours, one.advance, { name: '', unicodes: [], meta: { conjunct: conj } }, others); if (job) job.keep(yield job);
};
/** A conjunct without the designs that hollow a letter. */
export const composeRaw = (p, conj, opts = {}) => {
  const { items, missing, slant, pivot } = resolved(p, conj, opts);
  if (missing.length || !items.length) return null;
  const head = conj.weight ? { band: bandIn(p, opts.master), upm: p.upm, auto: conj.auto !== false } : null;
  const placed = items.map(it => partOutline(it, { weight: !!conj.weight, head })); let contours = placed.flat(); if (slant) contours = rounded(lean(contours, slant, pivot));
  if (conj.join !== false && items.length > 1 && pathOpsReady()) contours = removeOverlaps(contours);
  const made = spaced(p, conj, items, slant ? placed.map(c => lean(c, slant, pivot)) : placed, exactBounds(contours), conj, pivot === undefined ? null : placed);
  return made && { contours: contours.map(c => c.map(pt => ({ ...pt, x: made.x(pt.x) }))), advance: made.advance, lsb: made.lsb, rsb: made.rsb, box: made.box, items };
};
/** The width and side bearings of a conjunct with the ink box `b`, and where each x goes. `placed`: its parts' outlines, `by`: side bearings set by hand, `up`: the parts as they were before the whole font leaned. */
const spaced = (p, conj, items, placed, b, by = conj, up = null) => {
  if (!b) return null;
  const cell = widthGrid(p)?.fit(Math.max(...items.map(it => it.advance)));
  if (cell) { // every glyph of the font is as wide: the ink stands in the middle, narrower when it has no room
    const wide = b.xMax - b.xMin; const k = Math.min(1, (cell * 0.94) / wide); const x0 = r((cell - wide * k) / 2);
    return { x: (v) => r(x0 + (v - b.xMin) * k), advance: cell, lsb: x0, rsb: r(cell - x0 - wide * k), box: b };
  }
  // marks have no width: what they reach past the letters takes no room, as beside any letter they stand on
  const wide = items.filter(it => it.advance); const ends = wide.length ? wide : items; const past = { l: 0, r: 0 };
  if (ends.length < items.length) { const o = exactBounds(items.flatMap((it, i) => (ends.includes(it) ? placed[i] : []))); past.l = o.xMin - b.xMin; past.r = b.xMax - o.xMax; }
  const free = { lsb: r(bearing(p, ends[0], 'l') - past.l), rsb: r(bearing(p, ends[ends.length - 1], 'r') - past.r) };
  if (up) { const was = spaced(p, conj, items, up, exactBounds(up.flat()), {}); free.lsb = r(b.xMin + was.x(0)); free.rsb = was.advance - r(b.xMax + was.x(0)); } // spaced upright, then leaned with everything else
  const lsb = by.lsb ?? free.lsb; const rsb = by.rsb ?? free.rsb;
  const dx = r(lsb - b.xMin);
  return { x: (v) => v + dx, advance: Math.max(0, r(b.xMax - b.xMin + lsb + rsb)), lsb, rsb, box: b, free };
};

// the ways conjuncts were built, the present one first: laid out as once (see resolveConjunct), the headline kept, the strokes made thicker
const WAYS = [[false, true, true], [false, true, false], [1, true, true], [1, true, false], [2, false, true], [2, false, false]];
const waysOf = new WeakMap(); // main outline → the way it was made
/**
 * The conjunct in another master: the main outline as it is now, whatever made it, taken to that master's letters. Null when
 * a letter there does not have the points of the main one (or is not drawn), so that nothing can be taken over.
 */
const carriedTo = (p, gid, conj, master) => {
  const last = lastDesigns(p, conj); if (!last) return carriedIn(p, gid, conj, master); const main = p.glyphs[gid]; if (!main.contours.length) return null;
  const one = composeRaw(p, conj); const made = one && carriedRaw(p, gid, conj, master, one); return made && { ...made, contours: last(made.contours, made.advance, { from: one, out: main.contours }) };
};
/** The same where `one` is the main outline: the conjunct before the designs that hollow a letter. */
export const carriedRaw = (p, gid, conj, master, one) => { waysOf.set(one.contours, WAYS[0]); return carriedIn(redrawn(p, replaceGlyphs(p, new Map([[gid, { ...p.glyphs[gid], contours: one.contours, advance: one.advance }]])), gid), gid, conj, master); };
const carriedIn = (p, gid, conj, master) => {
  const main = p.glyphs[gid]; if (!main.contours.length) return null;
  const box = exactBounds(main.contours); const auto = conj.auto !== false; let from = null;
  // an outline saved by an older version was made in another way: which one is seen from how near its points lie
  const known = waysOf.get(main.contours); let way = null;
  for (const [asOnce, lined, weight] of known ? [known] : WAYS) {
    const one = resolved(p, conj, { asOnce }); if (one.missing.length || !one.items.length) return null;
    const head = conj.weight && lined ? { band: bandIn(p), upm: p.upm, auto } : null; const parts = one.items.map(it => partInMasters(it, { weight: conj.weight && weight, head }));
    const up = parts.map(x => x.cs); const cs = up.map(c => (one.slant ? lean(c, one.slant, one.pivot) : c)); const b = exactBounds(cs.flat()); const k = widthGrid(p) ? (box.xMax - box.xMin) / Math.max(1, b.xMax - b.xMin) : 1;
    const put = cs.map(c => transformContours(c, [k, 0, 0, 1, box.xMin - b.xMin * k, 0])); const off = known ? 0 : strayFrom(main.contours, put);
    if (!from || off < from.off) { from = { one, parts, cs, up: one.pivot === undefined ? null : up, put, off, asOnce, lined, weight }; way = [asOnce, lined, weight]; }
    if (off < p.upm * 0.002) break;
  }
  waysOf.set(main.contours, way);
  const { one, parts, put } = from; const two = resolved(p, conj, { asOnce: from.asOnce, master, like: one });
  if (two.missing.length || !one.items.every((it, i) => sameShape(it.contours, two.items[i].contours))) return null;
  const head = conj.weight && from.lined ? { band: (auto ? two.band : null) || bandIn(p, master) || bandIn(p), upm: p.upm, auto } : null;
  const flat = two.items.map((it, i) => partInMasters(it, { weight: conj.weight && from.weight, head }, { it: one.items[i], made: parts[i] }).cs); const there = flat.map(cs => (two.slant ? lean(cs, two.slant, two.pivot) : cs)); const up = two.pivot === undefined ? null : flat;
  // side bearings set by hand in the main master are as much wider or tighter here
  const own = conj.masters?.[master] || {}; const free = spaced(p, conj, one.items, from.cs, exactBounds(from.cs.flat()), conj, from.up)?.free; const b = exactBounds(there.flat()); const its = spaced(p, conj, two.items, there, b, {}, up); if (!its) return null;
  const by = Object.fromEntries(['lsb', 'rsb'].map(s => [s, own[s] ?? (conj[s] != null && free ? r(its.free[s] + conj[s] - free[s]) : undefined)]));
  const made = its.free ? spaced(p, conj, two.items, there, b, by, up) : its; const k = its.free ? 1 : (made.x(b.xMax) - made.x(b.xMin)) / Math.max(1, b.xMax - b.xMin);
  const contours = carry(main.contours, put.map((c, i) => ({ from: c, to: transformContours(there[i], [k, 0, 0, 1, made.lsb - b.xMin * k, 0]) })));
  if (contours === main.contours) return { contours, advance: its.free && (own.lsb != null || own.rsb != null) ? Math.max(0, r(box.xMax - box.xMin + made.lsb + made.rsb)) : main.advance }; // (the same ink, and the sides it has there)
  const got = exactBounds(contours); const dx = r(made.lsb - got.xMin);
  return { contours: dx ? contours.map(c => c.map(q => ({ ...q, x: q.x + dx }))) : contours, advance: its.free ? Math.max(0, r(got.xMax - got.xMin + made.lsb + made.rsb)) : made.advance };
};

/** Set how a glyph is built and build it (in every master). It stays as it is while letters are missing. */
export const buildConjunct = (p, gid, asked) => onDrawings(p, d => buildIn(d, gid, asked));
const buildIn = (p, gid, to) => {
  const asked = p.glyphs[gid].meta?.conjunct?.auto === false && to.auto !== false ? inShape(p, { ...to, auto: false }, to.preset) : to;
  const out = buildMain(p, gid, asked);
  if (!out) { const conj = joinDots(p, asked, nameMap(p)); return conj === p.glyphs[gid].meta?.conjunct ? p : setMeta(p, [gid], { conjunct: conj }); }
  return buildThere(out, gid, mastersOf(p).masters.map(m => m.name));
};
const buildMain = (p, gid, asked) => {
  const conj = joinDots(p, asked, nameMap(p));
  const q = conj === p.glyphs[gid].meta?.conjunct ? p : redrawn(p, setMeta(p, [gid], { conjunct: conj }), gid);
  const made = compose(q, conj);
  if (!made) return null;
  const g = q.glyphs[gid]; waysOf.set(made.contours, WAYS[0]);
  return redrawn(q, replaceGlyphs(q, new Map([[gid, { ...g, contours: made.contours, components: [], advance: made.advance, edited: true, instructions: null, vars: null }]])), gid);
};
/** Whether two drawings with the same points are nowhere more than `by` units apart. */
const within = (a, b, by) => sameShape(a, b) && a.every((c, i) => c.every((q, k) => Math.abs(q.x - b[i][k].x) <= by && Math.abs(q.y - b[i][k].y) <= by));
/**
 * A conjunct built in other masters, by the one that stands in the main one now. `quiet`: masters whose own letters did not
 * change, so that only the points of the main one can make them need another outline.
 */
const buildThere = (p, gid, names, { quiet = [] } = {}) => names.reduce((q, name) => {
  const { conjunct: conj, masters } = q.glyphs[gid].meta; const had = masters?.[name]; const still = quiet.includes(name);
  if (conj.masters?.[name]?.hand || (still && !had)) return q;
  if (!had && !conj.parts.some(x => { const i = nameMap(q).get(x.glyph); return i !== undefined && usedBy(q, i).some(g => g.meta?.masters?.[name]); })) return q; // it draws nothing of its own there
  const made = carriedTo(q, gid, conj, name) || (still ? null : compose(q, conj, { master: name })); if (!made) return q;
  if (still && Math.abs(had.advance - made.advance) <= 3 && within(had.contours, made.contours, 3)) return q;
  return redrawn(q, setMasterGlyph(q, gid, name, made), gid);
}, p);

/** How a new conjunct of these letters leans ({ slant, pivot }): as those of the font do that share a letter with it, else as the others, else as the letters were leaned by a tool or the font says. */
const leaning = (p, names) => {
  const said = sourceOf(p).settings?.slant || (Math.abs(p.post?.italicAngle || 0) >= 1 ? -p.post.italicAngle : 0);
  const all = p.glyphs.flatMap(g => (!g.removed && g.contours?.length && g.meta?.conjunct && g.meta.conjunct.live !== false ? [g.meta.conjunct] : [])); const kin = all.filter(c => c.parts.some(x => names.includes(x.glyph)));
  const n = new Map(); (kin.length ? kin : all).forEach(c => { const how = { slant: c.slant ?? said, pivot: c.pivot }; const key = `${Math.round(how.slant)} ${how.pivot}`; const had = n.get(key) || n.set(key, { how, n: 0 }).get(key); had.n++; });
  const { slant, pivot } = [...n.values()].sort((a, b) => b.n - a.n)[0]?.how || { slant: said }; return slant ? { slant, ...(pivot !== undefined && { pivot }) } : {};
};
/** How far two outlines are apart where they are farthest. */
const farApart = (a, b) => { const [A, B] = [a, b].map(cs => cs.map(asLines)); const far = (from, to) => { const off = distanceTo(to); return Math.max(0, ...from.flat().map(off)); }; return A.length && B.length ? Math.max(far(A, B), far(B, A)) : Infinity; };
/**
 * A conjunct that does not vary in a master, given the points of the main one there: built by the main drawing as it stands. One drawn
 * by hand there stays, and so does a drawing that is anywhere more than a few units off what is built.
 * `anyway`: it is built whatever stands there.
 * @returns {{ project, ok: boolean, why?: 'hand'|'letters'|'far' }} `why` it was left: drawn by hand there, its letters have other points there, or the drawing is not what its letters give
 */
export const matchConjunct = (p, gid, master, { anyway = false } = {}) => { let out = null; const project = onDrawings(p, (d) => { out = matchIn(d, gid, master, anyway); return out.project; }); return { ...out, project }; };
const matchIn = (p, gid, master, anyway) => {
  const { conjunct: conj, masters } = p.glyphs[gid].meta; const had = masters?.[master]; const left = (why) => ({ project: p, ok: false, why }); if (!had?.contours.length || (!anyway && conj.masters?.[master]?.hand)) return left('hand');
  const made = carriedTo(p, gid, conj, master); if (!made || !sameShape(made.contours, p.glyphs[gid].contours)) return left('letters');
  // the main one taken there is what stands there, but for how an older version rounded and thickened it; farther off, in one place even, it was drawn by hand
  if (!anyway && farApart(had.contours, made.contours) > p.upm * 0.02) return left('far');
  const { [master]: own, ...rest } = conj.masters || {}; const { hand: _, ...sides } = own || {}; const kept = { ...rest, ...(Object.keys(sides).length && { [master]: sides }) };
  const same = { ...conj, ...(conj.masters && { masters: Object.keys(kept).length ? kept : undefined }) }; tidied.add(same); return { project: setMeta(setMasterGlyph(p, gid, master, made), [gid], { conjunct: same }), ok: true };
};

/** A new conjunct description for some text, or null when the font lacks one of its letters. */
export const newConjunct = (p, text, preset = presetFor(text)) => {
  const codes = codeMap(p);
  const gids = lettersOf(text).flatMap(ch => (codes.has(ch.codePointAt(0)) ? [ch] : [...ch.normalize('NFD')])).map(ch => codes.get(ch.codePointAt(0)));
  if (gids.length < 1 || gids.some(g => g === undefined)) return null;
  const parts = gids.map(g => newPart(p.glyphs[g].name));
  return { text, preset, auto: true, live: true, join: true, weight: true, ...leaning(p, parts.map(x => x.glyph)), parts };
};

export { conjunctGlyph, outerStems, strokeWeight };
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
export const makeConjuncts = (p, texts, o) => inOneGo(makingConjuncts(p, texts, o));
/** The same, one conjunct at a time (`inPieces`). */
export const makingConjuncts = (p, texts, o) => toolStepsOnDrawings(p, d => makeIn(d, texts, o));
const makeIn = function* (p, texts, { force = false, preset, shaped = null } = {}) {
  let q = p; const gids = []; const missing = new Set(); let waiting = 0; let kept = 0;
  for (const text of new Set(texts)) {
    yield;
    const conj = newConjunct(q, text, preset);
    if (!conj) { const have = codeMap(q); [...text].filter(ch => !have.has(ch.codePointAt(0))).forEach(ch => missing.add(ch)); continue; }
    const seen = shaped?.get(text);
    const have = Math.max(conjunctGlyph(q, text), shapedGlyph(q, seen));
    if (have >= 0 && isDrawn(q.glyphs[have]) && !force) { kept++; continue; }
    const res = ensureConjunct(q, text, seen);
    res.missing.forEach(ch => missing.add(ch));
    if (res.gid < 0) continue;
    q = res.project; const { gid } = res;
    q = buildIn(q, gid, conj);
    if (resolved(q, conj).missing.length) waiting++;
    gids.push(gid);
  }
  return { project: q, gids, waiting, kept, missing: [...missing] };
};

/** Build every live conjunct again (after the shape tools have loaded, or on request). */
export const refreshConjuncts = (whole, { only = null } = {}) => onDrawings(whole, p => p.glyphs.reduce((acc, g, gid) => {
  const conj = g.meta?.conjunct;
  if (g.removed || !conj || conj.live === false || (only && !only(g, gid))) return acc;
  return buildIn(acc, gid, conj);
}, p));

/** How far an outline was moved as a whole: { dx, dy }, or null when its shape changed. */
const movedBy = (a, b) => {
  if (a === b) return { dx: 0, dy: 0 };
  if (!a.length || a.length !== b.length) return null;
  const dx = b[0][0].x - a[0][0].x; const dy = b[0][0].y - a[0][0].y;
  return a.every((c, i) => c.length === b[i].length && c.every((pt, k) => pt.on === b[i][k].on && b[i][k].x - pt.x === dx && b[i][k].y - pt.y === dy)) ? { dx, dy } : null;
};

/**
 * After a tool that did the same to a conjunct and its letters: the link stays, and the conjunct is built
 * again from the letters as they are now (followConjuncts). `gids`: the glyphs the tool was used on;
 * `tidy`: it left every shape as it was, so the letters need not have been among them, and the conjunct
 * keeps the tidy outline it has now until a letter changes again.
 * What a tool did in another master is seen from the letters there; only that it was no drawing by hand is kept (linkIn).
 * @param {{ tidy?: boolean, slant?: number, sx?: number, sy?: number }} how  what a hand-placed part, and a slanted letter, need to know
 */
const tidied = new WeakSet();
export const keepLinks = (prev, next, gids, { tidy = false, slant = 0, sx = 1, sy = 1 } = {}) => {
  const names = nameMap(prev); const among = new Set(gids); const changes = new Map();
  gids.forEach((gid) => {
    const was = prev.glyphs[gid]; const g = next.glyphs[gid]; const conj = g?.meta?.conjunct;
    if (!conj || conj.live === false || was.meta?.conjunct !== conj || (!tidy && movedBy(was.contours, g.contours))) return;
    if (tidy) { const same = { ...conj }; tidied.add(same); changes.set(gid, { ...g, meta: { ...g.meta, conjunct: same } }); return; }
    if (!conj.parts.every(x => among.has(names.get(x.glyph)))) return;
    const { pivot: _, ...rest } = conj; const scale = sx !== 1 || sy !== 1; const moved = slant || scale;
    changes.set(gid, { ...g, meta: { ...g.meta, conjunct: { ...(moved ? rest : conj), ...(slant ? { slant: slantSum(conj.slant, slant) } : {}), ...(scale ? { parts: conj.parts.map(x => ({ ...x, x: r(x.x * sx), y: r(x.y * sy) })), ...(conj.lsb != null ? { lsb: r(conj.lsb * Math.abs(sx)) } : {}), ...(conj.rsb != null ? { rsb: r(conj.rsb * Math.abs(sx)) } : {}), ...(conj.masters ? { masters: Object.fromEntries(Object.entries(conj.masters).map(([n, m]) => [n, { ...m, ...(m.lsb != null ? { lsb: r(m.lsb * Math.abs(sx)) } : {}), ...(m.rsb != null ? { rsb: r(m.rsb * Math.abs(sx)) } : {}) }])) } : {}) } : {}) } } });
  });
  return changes.size ? replaceGlyphs(next, changes) : next;
};

/**
 * In an Italic made before conjuncts were told that they lean: the conjunct with its slant, when it was drawn that way
 * rather than built from the leaning letters as from upright ones.
 */
const withSlant = (p, gid, conj) => {
  const angle = -(p.post?.italicAngle || 0); const band = Math.abs(angle) >= 1 && conj.slant === undefined ? headlineBand(p) : null; const g = p.glyphs[gid]; if (!band || !g?.contours.length) return conj;
  const leans = { ...conj, slant: angle, pivot: band.hi / 2 }; const [flat, tilted] = [conj, leans].map((c) => { const made = compose(p, c); return made ? strayFrom(g.contours, [made.contours]) : Infinity; });
  return tilted < flat ? leans : conj;
};
/** After a tool leaned glyphs by `slant` degrees: conjuncts keep their link, and when every letter was among them the next conjuncts lean as well. */
export const keepLean = (prev, next, gids, slant) => {
  if (!slant) return next; const q = keepLinks(prev, next, gids, { slant }); const among = new Set(gids);
  if (!prev.glyphs.every((g, i) => g.removed || among.has(i) || !(g.contours?.length || g.components?.length) || !g.unicodes.some(cp => /\p{L}/u.test(String.fromCodePoint(cp))))) return q;
  const { settings } = sourceOf(q); return setSource(q, { settings: { ...settings, slant: slantSum(settings?.slant, slant) } });
};

const near = (a, b) => a.length === b.length && a.every((c, i) => c.length === b[i].length && c.every((pt, k) => Math.abs(pt.x - b[i][k].x) <= 1 && Math.abs(pt.y - b[i][k].y) <= 1));
/** Conjuncts that an older version took for drawn by hand when they got a headline style: linked again once the style goes. */
export const linkAgain = (prev, next) => next.glyphs.reduce((q, g, gid) => {
  const conj = g.meta?.conjunct; const was = prev.glyphs[gid]; if (conj?.live !== false || !was?.meta?.headed || g.meta.headed || was.meta.conjunct !== conj || was.contours === g.contours) return q;
  return [false, true].some((asOnce) => { const made = compose(drawnOf(q), conj, { asOnce }); return made && near(made.contours, g.contours); }) ? setMeta(q, [gid], { conjunct: { ...conj, live: true } }) : q;
}, next);
/** Marks whose place was changed by hand, for the conjuncts that have them drawn in. */
const placedAgain = (prev, next) => {
  const out = new Set(); if (prev.anchors === next.anchors) return out;
  (next.anchors || []).forEach((c) => { const was = (prev.anchors || []).find(x => x.id === c.id); if (was === c || c.kind === 'mark') return; if (!was && c.auto?.place) { Object.keys(c.marks).forEach(n => out.add(n)); return; } ['marks', 'bases'].forEach(k => (c.auto ? c.own?.[k] || [] : Object.keys(c[k] || {})).forEach((n) => { if (String(was?.[k]?.[n]) !== String(c[k][n])) out.add(n); })); });
  return out;
};

/** The link of a conjunct after a tool that ran in another master: `was`, not taken for one that was drawn on by hand. */
export const linkIn = (was, now) => {
  if (!was || !now || now === was || (now.live === false) !== (was.live === false)) return now;
  const same = { ...was }; if (tidied.has(now)) tidied.add(same); return same;
};
/** Whether two outlines have the same points in the same places. */
const equal = (a, b) => a === b || within(a, b, 0);
/** Whether a drawing is what would be built, though maybe with other points. */
const alike = (a, b) => inkOff(a, b) < 0.08;
/** How much ink two drawings do not share, beside the ink of the first. */
export const inkOff = (a, b) => {
  const [p, q] = [a, b].map(exactBounds); if (!p || !q) return Infinity; const lo = Math.min(p.yMin, q.yMin); const hi = Math.max(p.yMax, q.yMax); let off = 0; let ink = 0;
  for (let k = 0; k < 24; k++) {
    // what one of them inks and the other leaves white, along a row
    const y = lo + ((hi - lo) * (k + 0.5)) / 24; const [one, two] = [a, b].map(cs => inkSpans(cs, 'x', y)); const size = (l) => l.reduce((n, [from, to]) => n + to - from, 0); let both = 0;
    one.forEach(([s, e]) => two.forEach(([t, f]) => { both += Math.max(0, Math.min(e, f) - Math.max(s, t)); })); ink += size(one); off += size(one) + size(two) - 2 * both;
  }
  return ink ? off / ink : Infinity;
};

/** The sides a conjunct has of itself, without those it was given by hand: in the main master ('') and in each of `names`. */
const ownSides = (p, conj, names) => {
  const { lsb: _l, rsb: _r, masters: _m, ...free } = conj; return new Map(['', ...names].map((n) => { const made = composeRaw(p, free, n ? { master: n } : {}); return [n, made && { lsb: made.lsb, rsb: made.rsb }]; }));
};
/**
 * After a design was put on, changed or taken off: side bearings given to a conjunct by hand go as far as its own do (a slanted one
 * stands to the right of where it stood), so that it keeps its room between the letters, and has its old sides again without the design.
 */
const sidesFollow = (prev, next, conj) => {
  const there = Object.keys(conj.masters || {}).filter(n => [conj.masters[n].lsb, conj.masters[n].rsb].some(v => v != null)); if (conj.lsb == null && conj.rsb == null && !there.length) return conj;
  const [was, now] = [prev, next].map(p => ownSides(p, conj, there)); const go = (o, n) => { const [a, b] = [was.get(n), now.get(n)]; return a && b ? { ...o, ...(o.lsb != null && { lsb: r(o.lsb + b.lsb - a.lsb) }), ...(o.rsb != null && { rsb: r(o.rsb + b.rsb - a.rsb) }) } : o; };
  return { ...go(conj, ''), ...(there.length && { masters: { ...conj.masters, ...Object.fromEntries(there.map(n => [n, go(conj.masters[n], n)])) } }) };
};

/** The names of the glyphs that changed: in the main master ('') and in each other one. */
const changedIn = (prev, next, names) => {
  const out = new Map(['', ...names].map(n => [n, new Set()])); const old = new Set(mastersOf(prev).masters.map(m => m.name)); const main = out.get('');
  next.glyphs.forEach((g, i) => {
    const was = prev.glyphs[i]; if (was === g) return;
    if (!was || inkChanged(was, g) || was.components !== g.components || was.advance !== g.advance || was.name !== g.name) main.add(g.name); const other = !!was && was.meta?.layers !== g.meta?.layers;
    names.forEach((n) => {
      const a = was?.meta?.masters?.[n]; const b = g.meta?.masters?.[n];
      if (b ? !a || a.contours !== b.contours || a.advance !== b.advance || a.parts !== b.parts || (other && inkChanged({ ...was, contours: a.contours }, { ...g, contours: b.contours })) : a || main.has(g.name)) { if (!old.has(n) && b && b.advance === g.advance && equal(b.contours, g.contours)) return; out.get(n).add(g.name); } // (a new master is a copy at first)
    });
  });
  out.forEach((set) => { if (set.size) for (let k = 0; k < 4; k++) { const n = set.size; next.glyphs.forEach((g) => { if (!set.has(g.name) && g.components?.some(c => set.has(next.glyphs[c.glyph]?.name))) set.add(g.name); }); if (set.size === n) break; } });
  return out;
};

/**
 * After a change: conjuncts whose letters changed are built again, in the master whose letters did, and a conjunct redrawn by
 * hand stops following its letters (new side bearings are kept as its own), there too. Works on the drawings: a headline
 * style is no change here.
 */
export const followConjuncts = (prev, next) => inOneGo(followingConjuncts(prev, next));
const MANY = 6; // so many outlines to build take longer than a glance
/**
 * The same, giving way after each outline (pieces.js). `hold`: an object; when many conjuncts are to be built they are left as
 * they are, and it gets `held`: the glyphs.
 */
export const followingConjuncts = function* (prev, next, hold = null) {
  if (!prev || (prev.glyphs === next.glyphs && prev.anchors === next.anchors) || !next.glyphs.some(g => g.meta?.conjunct && !g.removed)) return next;
  // (what a shadow or a line beside it adds is no ink its sides are measured from: they are those of the conjunct before such a design)
  const inkOf = (gid, name, was, now, whole) => { const e = was && lateDesigns(prev)?.letter(gid); const x = name ? e?.masters[name] : e; const by = x?.contours.length && movedBy(was, now); const b = by && exactBounds(x.contours); return b ? { xMin: b.xMin + by.dx, xMax: b.xMax + by.dx } : whole(); };
  let q = next; const names = mastersOf(next).masters.map(m => m.name); const old = new Set(mastersOf(prev).masters.map(m => m.name));
  const pins = placedAgain(prev, next); const changed = changedIn(prev, next, names);
  if (![...changed.values()].some(set => set.size) && !pins.size && names.every(n => old.has(n))) return next;
  next.glyphs.forEach((g, gid) => {
    const conj = g.meta?.conjunct; const was = prev.glyphs[gid];
    if (!conj || conj.live === false || !was || was.meta?.conjunct !== conj) return;
    followHand(gid, was, g);
    if (was.contours === g.contours && was.advance === g.advance) return;
    const by = was.contours.length ? movedBy(was.contours, g.contours) : g.contours.length ? null : { dx: 0, dy: 0 };
    if (!by) { q = setMeta(q, [gid], { conjunct: { ...conj, live: false } }); return; }
    const b = inkOf(gid, null, was.contours, g.contours, () => inkBounds(q, gid));
    if (!b) return;
    // the other masters keep the sides they have, as those of any letter: where they stand is noted, or they would take these at their next change
    const now = q.glyphs[gid].meta; const sides = Object.fromEntries(Object.entries(now.masters || {}).flatMap(([n, m]) => { const box = names.includes(n) && m.contours.length && inkOf(gid, n, was.meta.masters?.[n]?.contours, m.contours, () => exactBounds(m.contours)); const own = now.conjunct.masters?.[n]; return box && !own?.hand ? [[n, { lsb: r(box.xMin), rsb: r(m.advance - box.xMax), ...own }]] : []; }));
    q = setMeta(q, [gid], { conjunct: { ...now.conjunct, lsb: r(b.xMin), rsb: r(g.advance - b.xMax), ...(Object.keys(sides).length && { masters: { ...now.conjunct.masters, ...sides } }), ...(by.dy ? { auto: false, parts: resolved(q, withCuts(prev, conj)).items.map(it => ({ ...it.part, y: it.part.y + by.dy })) } : {}) } });
    if (by.dy) q = buildThere(q, gid, names);
  });
  // what was done by hand to a conjunct in another master, or came with it, stays in that master
  function followHand(gid, was, g) {
    names.forEach((n) => {
      const a = was.meta.masters?.[n]; const b = g.meta.masters?.[n]; if (a === b || !b?.contours.length || (a && !a.contours.length)) return;
      let set = null; const by = a && movedBy(a.contours, b.contours);
      if (by && !by.dy) { if (!by.dx && a.advance === b.advance) return; const box = inkOf(gid, n, a.contours, b.contours, () => exactBounds(b.contours)); set = { lsb: r(box.xMin), rsb: r(b.advance - box.xMax) }; } else if (a) set = { hand: true };
      else {
        if (equal(b.contours, g.contours)) return;
        const made = carriedTo(next, gid, g.meta.conjunct, n) || compose(next, g.meta.conjunct, { master: n });
        // (what a thicker pen wrote of it in a master that is new was done by no hand: it is made of its letters there, as one built later)
        if (made && (g.meta.penMade?.[n] === shapeKey(b.contours) || alike(b.contours, made.contours))) { q = setMasterGlyph(q, gid, n, made); return; }
        set = { hand: true };
      }
      const { conjunct } = q.glyphs[gid].meta; if (conjunct.masters?.[n]?.hand) return; q = setMeta(q, [gid], { conjunct: { ...conjunct, masters: { ...conjunct.masters, [n]: set } } });
    });
  }
  // a conjunct can be a part of another: follow along until nothing more changes
  let wave = changed;
  const dressed = (x) => x.glyphs.some(g => g.meta?.designed); const redesigned = prev.design?.settings?.designs !== next.design?.settings?.designs || dressed(prev) !== dressed(next); const stood = new Set();
  if (hold) {
    const held = q.glyphs.flatMap((g, gid) => { const conj = g.meta?.conjunct; return !g.removed && conj && conj.live !== false && conj.parts.some(x => pins.has(x.glyph) || [...changed.values()].some(set => set.has(x.glyph))) ? [gid] : []; });
    if (held.length * (1 + names.length) >= MANY || (held.length && lateDesigns(q))) { hold.held = held; return q; } // (one under a design that hollows letters takes long by itself)
  }
  for (let pass = 0; pass < 4 && ([...wave.values()].some(set => set.size) || (!pass && pins.size)); pass++) {
    const more = new Map(['', ...names].map(n => [n, new Set()]));
    for (let gid = 0; gid < q.glyphs.length; gid++) {
      const g = q.glyphs[gid]; let conj = g.meta?.conjunct;
      if (g.removed || !conj || conj.live === false || conj.parts.some(x => x.glyph === g.name)) continue;
      // (the reph and the phalas it has now, and those it had: one that was cleared is a small letter again)
      const formsOf = (x) => [...formsIn(x, conj, nameMap(x)).values()].map(i => x.glyphs[i].name); const forms = [...new Set([...formsOf(q), ...(pass ? [] : formsOf(prev))])]; const uses = [...conj.parts.map(x => x.glyph), ...forms];
      const pinned = forms.length > 0 && !pass && uses.some(n => pins.has(n)); const hit = (n) => pinned || uses.some(u => wave.get(n).has(u));
      const there = names.filter(hit); let main = hit(''); if (!main && !there.length) continue;
      // (a tool did the same to it and its letters)
      if (!pass && tidied.has(conj) && prev.glyphs[gid]?.meta?.conjunct !== conj) continue;
      if (redesigned && !stood.has(gid)) { stood.add(gid); const now = prev.glyphs[gid] ? sidesFollow(prev, q, conj) : conj; if (now !== conj) { if (!main) q = setMeta(q, [gid], { conjunct: now }); conj = now; } }
      const now = main ? withCuts(prev, pass ? conj : withSlant(prev, gid, conj)) : conj; yield* composing(q, [main ? joinDots(q, now, nameMap(q)) : now]); /* (part by part: a thicker stroke for each takes its time) */
      yield* lastAhead(q, gid, now, names); yield; const was = q.glyphs[gid]; let done = main ? buildMain(q, gid, now) : was.contours.length ? q : null;
      // a letter it was made of is empty again: what was made of it goes with it, and comes back when the letter is drawn
      if (!done && main && was.contours.length && resolved(q, conj).missing.length) done = redrawn(q, replaceGlyphs(q, new Map([[gid, { ...was, contours: [], components: [], edited: true, instructions: null, vars: null, ...(was.meta.masters && { meta: { ...was.meta, masters: Object.fromEntries(Object.entries(was.meta.masters).filter(([n]) => conj.masters?.[n]?.hand)) } }) }]])), gid);
      if (!done) continue;
      // (built as it was: the same drawing stays)
      if (main && was.contours.length && was.advance === done.glyphs[gid].advance && equal(was.contours, done.glyphs[gid].contours) && was.meta.conjunct === done.glyphs[gid].meta.conjunct) { done = q; main = false; }
      // the other masters keep theirs when the main one has the same points and none of them went far
      if (names.length) yield; done = buildThere(done, gid, main && !within(was.contours, done.glyphs[gid].contours, 3) ? names : there, { quiet: names.filter(n => !there.includes(n)) });
      if (done === q) continue;
      if (main) more.get('').add(g.name);
      names.forEach((n) => { if (done.glyphs[gid].meta.masters?.[n] !== was.meta.masters?.[n]) more.get(n).add(g.name); }); q = done;
    }
    wave = more;
  }
  return q;
};
