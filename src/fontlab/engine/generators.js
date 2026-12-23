// Glyph generators (FontLab "Generate glyphs" with stem compensation, FontForge Element ›
// Style › Small Capitals / Superscript): scaled copies whose strokes keep the font's weight,
// with the features that use them.

import { boundsOfContours, transformContours } from './outline';
import { offsetOutline } from './pathops';
import { resolveContours } from './project';
import { addGlyph } from './edits';
import { stemWidth } from './effects';

const r = Math.round;
const DIGITS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];

/** The top of the drawing of the glyph for code point `cp`, or 0. */
const topOf = (p, cp) => {
  const gid = glyphByCode(p, cp);
  const b = gid >= 0 ? boundsOfContours(resolveContours(p, gid)) : null;
  return b ? r(b.yMax) : 0;
};
const capHeight = (p) => p.os2.sCapHeight || topOf(p, 0x48) || r(p.upm * 0.7);

/** The outline of `gid` scaled by k (about the origin) and made heavier by what the scaling took off its stems. */
const scaledCopy = (p, gid, k, { stem, compensate = 1 } = {}) => {
  const src = resolveContours(p, gid).map(c => c.map(pt => ({ ...pt })));
  if (!src.length) return [];
  let out = transformContours(src, [k, 0, 0, k, 0, 0]).map(c => c.map(pt => ({ ...pt, x: r(pt.x), y: r(pt.y) })));
  const s = stem ?? stemWidth(src);
  const d = (s * (1 - k) * compensate) / 2;
  if (d >= 1) {
    const before = boundsOfContours(out);
    out = offsetOutline(out, d);
    // back to the scaled height and left edge, so the copy sits where it should
    const after = boundsOfContours(out);
    const ky = (before.yMax - before.yMin) / ((after.yMax - after.yMin) || 1);
    out = transformContours(out, [1, 0, 0, ky, before.xMin - after.xMin, before.yMin - after.yMin * ky]).map(c => c.map(pt => ({ ...pt, x: r(pt.x), y: r(pt.y) })));
  }
  return out;
};

const glyphByCode = (p, cp) => p.glyphs.findIndex(g => !g.removed && g.unicodes.includes(cp));
/** Rules added to the font's own, each only once. */
const withRules = (p, rules) => { const key = (x) => JSON.stringify([x.kind, x.feature, x.input, x.output]); const has = new Set((p.rules || []).map(key)); return { ...p, rules: [...(p.rules || []), ...rules.filter(x => !has.has(key(x)))] }; };
const hasName = (p, n) => p.glyphs.some(g => !g.removed && g.name === n);

/**
 * Small capitals from the capitals (a.sc … z.sc), as tall as `height` (default a little above
 * the x-height), with smcp (a → a.sc) and c2sc (A → a.sc) rules. Needs PathKit loaded.
 * @returns {{ project, made: string[] }}
 */
export const makeSmallCaps = (p, { height = null, compensate = 0.85 } = {}) => {
  const cap = capHeight(p); const xh = p.os2.sxHeight || topOf(p, 0x78) || r(p.upm * 0.5);
  const target = height || r(xh + (cap - xh) * 0.15);
  const k = target / cap;
  let q = p; const made = []; const rules = [];
  const H = glyphByCode(p, 0x48);
  const stem = H >= 0 ? stemWidth(resolveContours(p, H)) : undefined;
  for (let cp = 0x41; cp <= 0x5A; cp++) {
    const up = glyphByCode(q, cp); const low = glyphByCode(q, cp + 32);
    if (up < 0) continue;
    const lowName = low >= 0 ? q.glyphs[low].name : String.fromCharCode(cp + 32);
    const name = `${lowName}.sc`;
    if (hasName(q, name)) continue;
    const g = q.glyphs[up];
    const contours = scaledCopy(q, up, k, { stem, compensate });
    if (!contours.length) continue;
    const b0 = boundsOfContours(resolveContours(q, up)); const b1 = boundsOfContours(contours);
    const lsb = r((b0?.xMin || 0) * k); const rsb = r((g.advance - (b0?.xMax || 0)) * k);
    const shifted = contours.map(c => c.map(pt => ({ ...pt, x: pt.x - b1.xMin + lsb })));
    q = addGlyph(q, { name, advance: r(lsb + (b1.xMax - b1.xMin) + rsb), contours: shifted });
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
export const makeFigures = (p, { scale = 0.6, compensate = 0.85 } = {}) => {
  const cap = capHeight(p);
  let q = p; const made = []; const rules = [];
  const zero = glyphByCode(p, 0x30);
  const stem = zero >= 0 ? stemWidth(resolveContours(p, zero)) : undefined;
  for (let i = 0; i < 10; i++) {
    const src = glyphByCode(q, 0x30 + i);
    if (src < 0) continue;
    const base = q.glyphs[src].name || DIGITS[i];
    const contours = scaledCopy(q, src, scale, { stem, compensate });
    if (!contours.length) continue;
    const b = boundsOfContours(contours);
    const adv = r(q.glyphs[src].advance * scale);
    [['sups', cap - b.yMax], ['subs', -r(cap * scale * 0.25) - b.yMin]].forEach(([suffix, dy]) => {
      const name = `${base}.${suffix}`;
      if (hasName(q, name)) return;
      q = addGlyph(q, { name, advance: adv, contours: contours.map(c => c.map(pt => ({ ...pt, y: r(pt.y + dy) }))) });
      made.push(name);
      rules.push({ kind: 'sub', feature: suffix, input: [base], output: name });
    });
  }
  return { project: withRules(q, rules), made };
};
