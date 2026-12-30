// OpenType with PostScript outlines (.otf, CFF): the TrueType font the project compiles to, with
// glyf/loca swapped for a CFF table that opentype.js writes from the same outlines. Everything
// else (names, metrics, cmap, GSUB, GPOS, GDEF, OS/2) stays exactly as compiled.
//
// Curves become cubic (a quadratic converts exactly). PostScript hints only when they are asked for (cffHints.js).

import { readSfnt, writeSfnt } from './sfnt';
import { compileProject, compiling, resolveContours, safeName } from './project';
import { explicitImplied, segmentsOf } from '../editorOps';
import { getName, psName } from './tables/name';
import { familyName, styleName } from './project';
import { inOneGo, inPieces } from './pieces';
import { findZones } from './autohint';
import { blueZones, stemHints, usualWidth, withHints } from './cffHints';

const TT_ONLY = ['glyf', 'loca', 'cvt ', 'fpgm', 'prep', 'hdmx', 'LTSH', 'VDMX', 'gvar', 'cvar', 'DSIG'];

/** A glyph's outline as an opentype.js Path (CFF contours run counter-clockwise: reversed from TrueType). */
const pathOf = (opentype, contours) => {
  const path = new opentype.Path();
  contours.forEach((raw) => {
    if (raw.length < 2) return;
    const c = [raw[0], ...raw.slice(1).reverse()];
    const e = explicitImplied(c);
    const segs = segmentsOf(e);
    if (!segs.length) return;
    const start = e[segs[0].pts[0]];
    path.moveTo(start.x, start.y);
    segs.forEach((s) => {
      const P = s.pts.map(i => e[i]);
      if (s.kind === 'line') path.lineTo(P[1].x, P[1].y);
      else if (s.kind === 'quad') {
        // exact cubic for the quadratic
        const c1 = { x: P[0].x + (2 / 3) * (P[1].x - P[0].x), y: P[0].y + (2 / 3) * (P[1].y - P[0].y) };
        const c2 = { x: P[2].x + (2 / 3) * (P[1].x - P[2].x), y: P[2].y + (2 / 3) * (P[1].y - P[2].y) };
        path.curveTo(Math.round(c1.x), Math.round(c1.y), Math.round(c2.x), Math.round(c2.y), P[2].x, P[2].y);
      } else path.curveTo(P[1].x, P[1].y, P[2].x, P[2].y, P[3].x, P[3].y);
    });
    path.close();
  });
  return path;
};

/** The pieces of a path as whole units, contour by contour: what the hints are worked out from (a closing line is a piece too). */
const piecesOf = (path) => {
  const out = []; let now = null; let from = null; const pt = (x, y) => ({ x: Math.round(x), y: Math.round(y) });
  const shut = () => { if (now && from) { const [a, b] = [now.at, from]; if (a.x !== b.x || a.y !== b.y) now.list.push([a, b]); if (now.list.length) out.push(now.list); } now = null; };
  path.commands.forEach((c) => {
    if (c.type === 'M') { shut(); from = pt(c.x, c.y); now = { at: from, list: [] }; return; } if (c.type === 'Z' || !now) return;
    const to = pt(c.x, c.y); if (c.type === 'L' && to.x === now.at.x && to.y === now.at.y) return;
    now.list.push(c.type === 'C' ? [now.at, pt(c.x1, c.y1), pt(c.x2, c.y2), to] : [now.at, to]); now.at = to;
  });
  shut(); return out;
};

/** maxp version 0.5, as CFF fonts have it. */
const maxp05 = (numGlyphs) => { const b = new Uint8Array(6); const v = new DataView(b.buffer); v.setUint32(0, 0x00005000); v.setUint16(4, numGlyphs); return b; };

/**
 * Build an .otf (CFF outlines) from a project. Variable fonts aren't supported here.
 * @param {object} p        the project
 * @param {object} opentype the opentype.js module
 * @param {{ hints?: boolean }} o  with PostScript hints
 * @returns {ArrayBuffer}
 */
export const buildOtf = (p, opentype, o) => {
  noVariable(p); const ttf = compileProject(p, { dropHinting: true });
  return withCff(p, ttf, cffTable(inOneGo(cffAsk(p, o)), opentype));
};
/** The same without holding the page up. `write(args)`: does what `cffTable` does, away from the page (the job 'cff'). */
export const buildOtfBy = async (p, write, o) => {
  noVariable(p); const ttf = await inPieces(compiling(p, { dropHinting: true }));
  return withCff(p, ttf, await write(await inPieces(cffAsk(p, o))));
};
const noVariable = (p) => { if (p.raw.fvar) throw new Error('Variable fonts can be downloaded as TTF or WOFF2 only.'); };

/** Letters whose strokes are the usual ones of a font (those of autohint.js, and some with uprights). */
const STROKES = new Set([...'HEeftznhlIকগতনकगतनНнЕеבהทน'].map(ch => ch.codePointAt(0)));

/** What the CFF table is written from, as plain data: `contours` of all glyphs in a row, `counts` how many each has. With `hints`, the zones of the font and the letters its usual strokes are measured in. */
export const cffAsk = function* (p, { hints = false } = {}) {
  const cache = new Map(); const glyphs = []; const contours = []; const counts = [];
  for (let i = 0; i < p.glyphs.length; i++) {
    const g = p.glyphs[i]; const own = g.removed ? [] : resolveContours(p, i, 0, cache);
    for (const c of own) contours.push(c.map(q => ({ x: q.x, y: q.y, on: q.on, ...(q.cubic ? { cubic: true } : {}) })));
    counts.push(own.length); glyphs.push([i === 0 ? '.notdef' : safeName(g.name, i), g.advance]); yield;
  }
  const asked = hints ? { zones: findZones(p), letters: p.glyphs.flatMap((g, i) => (!g.removed && g.unicodes.some(cp => STROKES.has(cp)) ? [i] : [])) } : null;
  return { hints: asked, glyphs, contours, counts, upm: p.upm, ascender: p.hhea.ascender, descender: p.hhea.descender, names: { family: getName(p.names, 1) || familyName(p) || 'Untitled', style: getName(p.names, 2) || styleName(p) || 'Regular', ps: getName(p.names, 6) } };
};

/** The CFF table. */
export const cffTable = ({ glyphs: list, contours, counts, upm, ascender, descender, names, hints = null }, opentype) => {
  let at = 0;
  const glyphs = list.map(([name, advanceWidth], i) => { const own = contours.slice(at, at + counts[i]); at += counts[i]; return new opentype.Glyph({ name, unicode: undefined, advanceWidth, path: pathOf(opentype, own) }); });
  // glyph names must be unique in CFF
  const seen = new Set();
  glyphs.forEach((g, i) => { let n = g.name; let k = 1; while (seen.has(n)) n = `${g.name}.${k++}`; seen.add(n); glyphs[i].name = n; });
  // CFF holds plain ASCII names only; the full ones are in the name table. The line metrics are in
  // hhea and OS/2: these are only here because opentype.js refuses to go without
  const { family, style } = names;
  const ascii = (s) => (/^[\x20-\x7E]+$/.test(s) ? s : psName(s));
  const font = new opentype.Font({
    familyName: ascii(family), styleName: ascii(style),
    unitsPerEm: upm, ascender: Math.max(1, ascender), descender: Math.min(-1, descender), glyphs,
    postScriptName: ascii(names.ps || psName(family, style)),
  });
  const cffFont = readSfnt(font.toArrayBuffer());
  const cff = cffFont.tables.get('CFF ');
  if (!cff) throw new Error('The PostScript outlines could not be written.');
  return hints ? hinted(cff, glyphs.map(g => piecesOf(g.path)), hints, upm) : cff.slice();
};
const hinted = (cff, drawings, { zones, letters }, upm) => {
  const blues = blueZones(zones, upm); const usual = letters.map(i => drawings[i]);
  return withHints(cff, drawings.map(d => stemHints(d, upm, blues)), { blues, stdHW: usualWidth(usual, upm, 'y'), stdVW: usualWidth(usual, upm, 'x') });
};

/** The compiled font with its outlines swapped for the CFF table. */
const withCff = (p, ttf, cff) => {
  const { tables } = readSfnt(ttf); const out = new Map();
  tables.forEach((data, tag) => { if (!TT_ONLY.includes(tag)) out.set(tag, data); });
  out.set('CFF ', cff);
  out.set('maxp', maxp05(p.glyphs.length));
  // post version 3: CFF carries the glyph names
  const post = out.get('post');
  if (post) { const q = post.slice(0, 32); new DataView(q.buffer).setUint32(0, 0x00030000); out.set('post', q); }
  return writeSfnt(out, 0x4F54544F);
};
