// Glyph generators (FontLab "Generate glyphs" with stem compensation, FontForge Element ›
// Style › Small Capitals / Superscript): scaled copies whose strokes keep the font's weight,
// with the features that use them.

import { boundsOfContours, correctDirections, transformContours } from './outline';
import { offsetOutline } from './pathops';
import { resolveContours } from './project';
import { addGlyph, placeLike } from './edits';
import { stemWidth } from './effects';
import { leanOf } from './anchors';
import { hasMasters, masterDrawnOut, masterProjects, mastersOf, sameShape, setMasterGlyph } from './masters';
import { matchContours } from './matchmaker';
import { pushOut } from './inkAxis';
import { toolStepsUnderDesigns } from './designs';
import { inOneGo } from './pieces';

const r = Math.round;
const DIGITS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];

/** The top of the drawing of the glyph for code point `cp`, or 0. */
const topOf = (p, cp) => {
  const gid = glyphByCode(p, cp);
  const b = gid >= 0 ? boundsOfContours(resolveContours(p, gid)) : null;
  return b ? r(b.yMax) : 0;
};
const capHeight = (p) => p.os2.sCapHeight || topOf(p, 0x48) || r(p.upm * 0.7);

/**
 * For makers of glyphs from others, in a font with other masters: `put(q, gid, src, draw)` draws the
 * new glyph `gid` in each master that has something of its own for the glyph `src`. `draw(there)` gets
 * the project as that master has it and gives { contours, advance }, or null.
 */
export const drawnInMasters = (p) => {
  const there = masterProjects(p).slice(1).map((mp, i) => ({ name: mastersOf(p).masters[i].name, mp }));
  return (q, gid, src, draw) => there.reduce((acc, { name, mp }) => {
    const own = masterDrawnOut(p, src, name) && draw(mp); if (!own?.contours?.length) return acc;
    const main = acc.glyphs[gid].contours; const fit = sameShape(own.contours, main) ? null : matchContours(main, own.contours);
    return setMasterGlyph(acc, gid, name, { ...own, contours: fit?.contours || own.contours });
  }, q);
};

/** The outline of `gid` scaled by k (about the origin) and made heavier by what the scaling took off its stems. */
const scaledCopy = (p, gid, k, { stem, compensate = 1 } = {}) => {
  const src = resolveContours(p, gid).map(c => c.map(pt => ({ ...pt })));
  if (!src.length) return [];
  let out = transformContours(src, [k, 0, 0, k, 0, 0]).map(c => c.map(pt => ({ ...pt, x: r(pt.x), y: r(pt.y) })));
  const s = stem ?? stemWidth(src);
  const d = (s * (1 - k) * compensate) / 2;
  if (d >= 1) {
    const before = boundsOfContours(out);
    // (masters must keep the same points, so there the points move out instead)
    out = hasMasters(p) ? pushOut(correctDirections(out), () => d) : offsetOutline(out, d);
    // back to the scaled height and left edge, so the copy sits where it should
    const after = boundsOfContours(out);
    const ky = (before.yMax - before.yMin) / ((after.yMax - after.yMin) || 1);
    out = transformContours(out, [1, 0, 0, ky, before.xMin - after.xMin, before.yMin - after.yMin * ky]).map(c => c.map(pt => ({ ...pt, x: r(pt.x), y: r(pt.y) })));
  }
  return out;
};

/** Work a value out once for each project (each master). */
const perProject = (fn) => { const kept = new Map(); return (p) => { if (!kept.has(p)) kept.set(p, fn(p)); return kept.get(p); }; };
const glyphByCode = (p, cp) => p.glyphs.findIndex(g => !g.removed && g.unicodes.includes(cp));
/** Rules added to the font's own, each only once. */
const withRules = (p, rules) => { const key = (x) => JSON.stringify([x.kind, x.feature, x.input, x.output]); const has = new Set((p.rules || []).map(key)); return { ...p, rules: [...(p.rules || []), ...rules.filter(x => !has.has(key(x)))] }; };
const hasName = (p, n) => p.glyphs.some(g => !g.removed && g.name === n);

/**
 * Small capitals from the capitals (a.sc … z.sc), as tall as `height` (default a little above
 * the x-height), with smcp (a → a.sc) and c2sc (A → a.sc) rules. Needs PathKit loaded.
 * @returns {{ project, made: string[] }}
 */
export const makeSmallCaps = (p, o) => inOneGo(makingSmallCaps(p, o));
/** The same in pieces (pieces.js): a letter at a time. */
export const makingSmallCaps = (p, o) => toolStepsUnderDesigns(p, d => smallCapsMade(d, o));
const smallCapsMade = function* (p, { height = null, compensate = 0.85 } = {}) {
  const cap = capHeight(p); const xh = p.os2.sxHeight || topOf(p, 0x78) || r(p.upm * 0.5);
  const target = height || r(xh + (cap - xh) * 0.15);
  const k = target / cap;
  let q = p; const made = []; const rules = [];
  const H = glyphByCode(p, 0x48);
  const stemOf = perProject(at => (H >= 0 ? stemWidth(resolveContours(at, H)) : undefined)); const inMasters = drawnInMasters(p);
  for (let cp = 0x41; cp <= 0x5A; cp++) {
    yield; const up = glyphByCode(q, cp); const low = glyphByCode(q, cp + 32);
    if (up < 0) continue;
    const lowName = low >= 0 ? q.glyphs[low].name : String.fromCharCode(cp + 32);
    const name = `${lowName}.sc`;
    if (hasName(q, name)) continue;
    const g = q.glyphs[up];
    const draw = (at) => {
      const contours = scaledCopy(at, up, k, { stem: stemOf(at), compensate });
      if (!contours.length) return null;
      const b0 = boundsOfContours(resolveContours(at, up)); const b1 = boundsOfContours(contours);
      const lsb = r((b0?.xMin || 0) * k); const rsb = r((at.glyphs[up].advance - (b0?.xMax || 0)) * k);
      return { advance: r(lsb + (b1.xMax - b1.xMin) + rsb), contours: contours.map(c => c.map(pt => ({ ...pt, x: pt.x - b1.xMin + lsb }))) };
    };
    const cap1 = draw(p); if (!cap1) continue;
    q = inMasters(addGlyph(q, { name, ...cap1 }), q.glyphs.length, up, draw);
    // accents stand on it as on the capital, by its size
    const [b0, b1] = [boundsOfContours(resolveContours(p, up)), boundsOfContours(cap1.contours)]; const kx = (b1.xMax - b1.xMin) / ((b0.xMax - b0.xMin) || 1);
    q = placeLike(q, q.glyphs.length - 1, up, { x: [kx, b1.xMin - b0.xMin * kx], y: [k, 0] });
    made.push(name);
    if (low >= 0) rules.push({ kind: 'sub', feature: 'smcp', input: [lowName], output: name });
    rules.push({ kind: 'sub', feature: 'c2sc', input: [g.name], output: name });
  }
  return { project: withRules(q, rules), made };
};

/**
 * Superior and inferior figures (one.sups, one.subs …) from the digits, at `scale` of their
 * size, with sups and subs rules. Superiors stand with their top at the cap height; inferiors
 * hang below the baseline. Needs PathKit loaded.
 */
export const makeFigures = (p, o) => inOneGo(makingFigures(p, o));
/** The same in pieces: a figure at a time. */
export const makingFigures = (p, o) => toolStepsUnderDesigns(p, d => figuresMade(d, o));
const figuresMade = function* (p, { scale = 0.6, compensate = 0.85 } = {}) {
  const cap = capHeight(p);
  let q = p; const made = []; const rules = [];
  const zero = glyphByCode(p, 0x30);
  const stemOf = perProject(at => (zero >= 0 ? stemWidth(resolveContours(at, zero)) : undefined)); const inMasters = drawnInMasters(p);
  for (let i = 0; i < 10; i++) {
    yield; const src = glyphByCode(q, 0x30 + i);
    if (src < 0) continue;
    const base = q.glyphs[src].name || DIGITS[i];
    const small = perProject(at => scaledCopy(at, src, scale, { stem: stemOf(at), compensate }));
    if (!small(p).length) continue;
    ['sups', 'subs'].forEach((suffix) => {
      const name = `${base}.${suffix}`;
      if (hasName(q, name)) return;
      const draw = (at) => {
        const contours = small(at); const b = boundsOfContours(contours); if (!b) return null; const dy = suffix === 'sups' ? cap - b.yMax : -r(cap * scale * 0.25) - b.yMin;
        return { advance: r(at.glyphs[src].advance * scale), contours: contours.map(c => c.map(pt => ({ ...pt, x: r(pt.x + dy * leanOf(at)), y: r(pt.y + dy) }))) }; // (in an italic they rise along its slant)
      };
      q = inMasters(addGlyph(q, { name, ...draw(p) }), q.glyphs.length, src, draw);
      made.push(name);
      rules.push({ kind: 'sub', feature: suffix, input: [base], output: name });
    });
  }
  return { project: withRules(q, rules), made };
};
