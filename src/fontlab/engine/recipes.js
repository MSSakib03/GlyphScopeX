// Recipes (FontLab "glyph recipes", Glyphs "components from names"): how a glyph is built from
// others. Written in the glyph's inspector or suggested from Unicode:
//
//   = A + acutecomb        a base and a mark, the mark placed on the base's anchor
//   = f & i                parts side by side, like typed text
//   = A + acutecomb@0,30   a part moved by x,y
//   = f & i ^560           the width
//   = Á                    characters can stand for their glyphs
//
// Building makes components (linked: the glyph follows its parts) or plain outlines.

import { replaceGlyphs, decompose } from './edits';
import { resolveContours, inkBounds } from './project';

const COMBINING_TO_SPACING = {
  0x300: [0x60, 'grave'], 0x301: [0xB4, 'acute'], 0x302: [0x2C6, 'circumflex'], 0x303: [0x2DC, 'tilde'], 0x304: [0xAF, 'macron'],
  0x306: [0x2D8, 'breve'], 0x307: [0x2D9, 'dotaccent'], 0x308: [0xA8, 'dieresis'], 0x30A: [0x2DA, 'ring'], 0x30B: [0x2DD, 'hungarumlaut'],
  0x30C: [0x2C7, 'caron'], 0x327: [0xB8, 'cedilla'], 0x328: [0x2DB, 'ogonek'], 0x326: [null, 'commaaccent'], 0x323: [null, 'dotbelow'],
};

const byNameMap = (p) => { const m = new Map(); p.glyphs.forEach((g, i) => { if (!g.removed && !m.has(g.name)) m.set(g.name, i); }); return m; };
const byCodeMap = (p) => { const m = new Map(); p.glyphs.forEach((g, i) => { if (!g.removed) g.unicodes.forEach(cp => { if (!m.has(cp)) m.set(cp, i); }); }); return m; };

/** Parse a recipe. Returns { parts: [{ ref, join, dx, dy }], width } or { error }. */
export const parseRecipe = (text) => {
  let s = (text || '').trim();
  if (!s) return { error: 'Empty recipe' };
  if (s.startsWith('=')) s = s.slice(1).trim();
  let width = null;
  const w = /\^\s*(-?\d+)\s*$/.exec(s);
  if (w) { width = Number(w[1]); s = s.slice(0, w.index).trim(); }
  const parts = [];
  const re = /([+&])?\s*([^\s+&]+)/g;
  let m; let first = true;
  while ((m = re.exec(s))) {
    const join = m[1] || (first ? '&' : null);
    if (!join) return { error: 'Join parts with + (mark on the base) or & (side by side).' };
    let ref = m[2]; let dx = 0; let dy = 0;
    const at = /@(-?\d+),(-?\d+)$/.exec(ref);
    if (at) { dx = Number(at[1]); dy = Number(at[2]); ref = ref.slice(0, at.index); }
    if (!ref) return { error: 'A part has no name.' };
    parts.push({ ref, join: first ? '&' : join, dx, dy });
    first = false;
  }
  if (!parts.length) return { error: 'No parts' };
  return { parts, width };
};

/** The glyph a recipe part names: a glyph name, or one character for its glyph. */
const resolveRef = (p, ref, names, codes) => {
  if (names.has(ref)) return names.get(ref);
  const chars = [...ref];
  if (chars.length === 1) { const g = codes.get(ref.codePointAt(0)); if (g !== undefined) return g; }
  if (/^uni[0-9A-Fa-f]{4,6}$|^u[0-9A-Fa-f]{5,6}$/.test(ref)) { const g = codes.get(parseInt(ref.replace(/^uni|^u/, ''), 16)); if (g !== undefined) return g; }
  return null;
};

/** Where the mark's anchor meets the base's: [dx, dy] for the mark, or null with no shared anchor group. */
const anchorOffset = (p, baseGid, markGid) => {
  const b = p.glyphs[baseGid]?.name; const m = p.glyphs[markGid]?.name;
  for (const c of p.anchors || []) {
    if (c.kind !== 'base' && c.kind !== 'mark') continue;
    const ba = c.bases?.[b]; const ma = c.marks?.[m];
    if (ba && ma) return [ba[0] - ma[0], ba[1] - ma[1]];
  }
  return null;
};

/**
 * Lay out a recipe: the components with their offsets and the width.
 * @returns {{ components: { glyph, dx, dy }[], width: number, missing: string[], placed: ('anchor'|'centred'|'side')[] } | { error }}
 */
export const layoutRecipe = (p, recipe) => {
  const r = typeof recipe === 'string' ? parseRecipe(recipe) : recipe;
  if (r.error) return r;
  const names = byNameMap(p); const codes = byCodeMap(p);
  const missing = [];
  const comps = []; const placed = [];
  let x = 0; let base = null; let baseX = 0;
  r.parts.forEach((part) => {
    const gid = resolveRef(p, part.ref, names, codes);
    if (gid === null) { missing.push(part.ref); return; }
    const g = p.glyphs[gid];
    if (part.join === '&' || base === null) {
      comps.push({ glyph: gid, dx: Math.round(x + part.dx), dy: part.dy });
      placed.push('side');
      base = gid; baseX = x;
      x += g.advance;
      return;
    }
    // a mark: on the base's anchor, else centred over the base's ink
    const at = anchorOffset(p, base, gid);
    if (at) { comps.push({ glyph: gid, dx: Math.round(baseX + at[0] + part.dx), dy: Math.round(at[1] + part.dy) }); placed.push('anchor'); return; }
    const bb = inkBounds(p, base); const mb = inkBounds(p, gid);
    const dx = bb && mb ? baseX + (bb.xMin + bb.xMax) / 2 - (mb.xMin + mb.xMax) / 2 : baseX;
    // a spacing accent drawn above the x-height goes above a capital: lift it by the difference
    let dy = 0;
    if (bb && mb && mb.yMin > 0) {
      const xh = p.os2.sxHeight || Math.round(p.upm * 0.5);
      if (bb.yMax > xh + 20 && mb.yMin < bb.yMax) dy = bb.yMax - xh;
    }
    comps.push({ glyph: gid, dx: Math.round(dx + part.dx), dy: Math.round(dy + part.dy) });
    placed.push('centred');
  });
  if (missing.length) return { error: `Not in the font: ${missing.join(', ')}`, missing };
  return { components: comps, width: r.width ?? Math.round(x), placed };
};

/**
 * Build glyph `gid` from its recipe. Linked keeps components (the glyph follows its parts);
 * otherwise the outlines are copied in.
 */
export const buildFromRecipe = (p, gid, recipe, { linked = true } = {}) => {
  const lay = layoutRecipe(p, recipe);
  if (lay.error) return { project: p, error: lay.error };
  if (lay.components.some(c => c.glyph === gid)) return { project: p, error: 'A glyph can’t be built from itself.' };
  const g = p.glyphs[gid];
  const components = lay.components.map(c => ({ glyph: c.glyph, dx: c.dx, dy: c.dy, a: 1, b: 0, c: 0, d: 1, flags: 0x0004, match: null }));
  const meta = { ...(g.meta || {}), recipe: typeof recipe === 'string' ? recipe.trim() : undefined };
  let next = replaceGlyphs(p, new Map([[gid, { ...g, contours: [], components, advance: lay.width, edited: true, instructions: null, vars: null, meta }]]));
  if (!linked) next = decompose(next, gid);
  return { project: next, placed: lay.placed };
};

/** A recipe from the character's Unicode decomposition (Á = A + acute), or from a ligature name (f_i = f & i). */
export const suggestRecipe = (p, gid) => {
  const g = p.glyphs[gid];
  if (!g) return null;
  const names = byNameMap(p); const codes = byCodeMap(p);
  const nameOf = (cp) => { const i = codes.get(cp); return i === undefined ? null : p.glyphs[i].name; };
  const cp = g.unicodes[0];
  if (cp !== undefined) {
    const nfd = String.fromCodePoint(cp).normalize('NFD');
    const cps = [...nfd].map(c => c.codePointAt(0));
    if (cps.length > 1) {
      const base = nameOf(cps[0]);
      if (!base) return null;
      const marks = cps.slice(1).map((m) => {
        const own = nameOf(m); if (own) return own;
        const sp = COMBINING_TO_SPACING[m];
        if (!sp) return null;
        if (names.has(`${sp[1]}comb`)) return `${sp[1]}comb`;
        if (sp[0] !== null && nameOf(sp[0])) return nameOf(sp[0]);
        return names.has(sp[1]) ? sp[1] : null;
      });
      if (marks.some(m => !m)) return null;
      // i and j lose their dot under a mark above
      const above = cps.slice(1).some(m => ![0x323, 0x326, 0x327, 0x328].includes(m));
      let b = base;
      if (above && cps[0] === 0x69) b = nameOf(0x131) || (names.has('dotlessi') ? 'dotlessi' : base);
      if (above && cps[0] === 0x6A) b = nameOf(0x237) || (names.has('dotlessj') ? 'dotlessj' : base);
      return `= ${[b, ...marks].join(' + ')}`;
    }
  }
  if (g.name.includes('_') && !g.name.startsWith('_')) {
    const parts = g.name.split('.')[0].split('_');
    if (parts.length > 1 && parts.every(x => names.has(x))) return `= ${parts.join(' & ')}`;
  }
  return null;
};

// Blocks with letters that decompose into a letter and marks (Unicode NFD)
const BUILDABLE = [
  [0xC0, 0x24F], [0x1E00, 0x1EFF], // Latin, Latin Extended, Vietnamese
  [0x0386, 0x03CE], [0x1F00, 0x1FFE], // Greek with tonos and polytonic Greek
  [0x0400, 0x04FF], [0x0500, 0x052F], // Cyrillic
  [0x0622, 0x0626], [0x06C0, 0x06D3], // Arabic letters with madda or hamza
  [0x0929, 0x0934], [0x0958, 0x095F], [0x09DC, 0x09DF], [0x0A33, 0x0A5E], [0x0B5C, 0x0B5D], [0x0B94, 0x0B94], // Indic letters with nukta
];

/** Letters with accents or marks (Latin, Greek, Cyrillic, Arabic, Indic nukta forms) that this font could build from its own parts. */
export const buildableCharacters = (p) => {
  const codes = byCodeMap(p);
  const out = [];
  for (const cp of BUILDABLE.flatMap(([a, b]) => Array.from({ length: b - a + 1 }, (_, i) => a + i))) {
    if (codes.has(cp)) continue;
    const nfd = String.fromCodePoint(cp).normalize('NFD');
    if ([...nfd].length < 2) continue;
    const probe = { ...p, glyphs: [...p.glyphs, { name: `uni${cp.toString(16).toUpperCase().padStart(4, '0')}`, unicodes: [cp], contours: [], components: [], advance: 0 }] };
    const recipe = suggestRecipe(probe, probe.glyphs.length - 1);
    if (!recipe) continue;
    const lay = layoutRecipe(p, recipe);
    if (lay.error) continue;
    // every part must have a drawing
    if (lay.components.some(c => !resolveContours(p, c.glyph).length)) continue;
    out.push({ cp, recipe });
  }
  return out;
};

// ---------------------------------------------------------------------------
// Detect composites: glyphs whose contours are exact copies of other glyphs
// ---------------------------------------------------------------------------

const contourKey = (c) => { const o = c[0]; return c.map(pt => `${pt.x - o.x},${pt.y - o.y},${pt.on ? 1 : 0}`).join(' '); };

/**
 * Glyphs whose whole outline is made of exact, moved copies of other glyphs' outlines
 * (FontLab "Detect composites"). Returns [{ gid, parts: [{ glyph, dx, dy }] }].
 */
export const detectComposites = (p) => {
  const simple = p.glyphs.map((g, i) => (!g.removed && !g.components?.length && g.contours.length ? i : -1)).filter(i => i >= 0);
  // index: key of a source's first contour → sources
  const byFirst = new Map();
  simple.forEach((i) => { const k = contourKey(p.glyphs[i].contours[0]); (byFirst.get(k) || byFirst.set(k, []).get(k)).push(i); });
  const out = [];
  simple.forEach((gid) => {
    const g = p.glyphs[gid];
    if (g.contours.length < 2) return;
    const keys = g.contours.map(contourKey);
    const used = new Array(keys.length).fill(false);
    const parts = [];
    // try sources with more contours first, so Ä is A + dieresis and not four dots
    const candidates = [...new Set(keys.flatMap(k => byFirst.get(k) || []))].filter(s => s !== gid && p.glyphs[s].contours.length < g.contours.length)
      .sort((a, b) => p.glyphs[b].contours.length - p.glyphs[a].contours.length);
    candidates.forEach((s) => {
      const sc = p.glyphs[s].contours; const sk = sc.map(contourKey);
      // every place the first contour matches
      keys.forEach((k, at) => {
        if (used[at] || k !== sk[0]) return;
        const dx = g.contours[at][0].x - sc[0][0].x; const dy = g.contours[at][0].y - sc[0][0].y;
        const hits = [at];
        for (let j = 1; j < sk.length; j++) {
          const hit = keys.findIndex((kk, q) => !used[q] && !hits.includes(q) && kk === sk[j] && g.contours[q][0].x - sc[j][0].x === dx && g.contours[q][0].y - sc[j][0].y === dy);
          if (hit < 0) return;
          hits.push(hit);
        }
        hits.forEach(h => { used[h] = true; });
        parts.push({ glyph: s, dx, dy });
      });
    });
    if (parts.length && used.every(Boolean)) out.push({ gid, parts });
  });
  return out;
};

/** Replace the outlines of detected glyphs with components. */
export const toComponents = (p, found) => replaceGlyphs(p, new Map(found.map(({ gid, parts }) => [gid, {
  ...p.glyphs[gid], contours: [], components: parts.map(x => ({ glyph: x.glyph, dx: x.dx, dy: x.dy, a: 1, b: 0, c: 0, d: 1, flags: 0x0004, match: null })), edited: true, instructions: null,
}])));

/** Where a glyph is used: as a component, in rules, kerning and anchor groups. */
export const dependentsOf = (p, gid) => {
  const name = p.glyphs[gid]?.name;
  const components = p.glyphs.map((g, i) => (g.components?.some(c => c.glyph === gid) ? i : -1)).filter(i => i >= 0);
  const rules = (p.rules || []).filter(r => [r.input, r.output, r.outputs, r.alternates, r.backtrack, r.lookahead].flat(3).includes(name)).length;
  const design = p.design || {};
  const groups = Object.entries(design.groups || {}).filter(([, m]) => m.includes(name)).map(([n]) => n);
  const kerning = Object.keys(design.kerning || {}).filter(k => k.split('|').includes(name)).length;
  const anchors = (p.anchors || []).filter(c => c.marks?.[name] || c.bases?.[name]).map(c => c.name);
  return { components, rules, groups, kerning, anchors };
};
