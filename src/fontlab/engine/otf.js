// OpenType with PostScript outlines (.otf, CFF): the TrueType font the project compiles to, with
// glyf/loca swapped for a CFF table that opentype.js writes from the same outlines. Everything
// else (names, metrics, cmap, GSUB, GPOS, GDEF, OS/2) stays exactly as compiled.
//
// Curves become cubic (a quadratic converts exactly). No PostScript hints yet; apps hint CFF
// fonts well by themselves.

import { readSfnt, writeSfnt } from './sfnt';
import { compileProject, resolveContours, safeName } from './project';
import { explicitImplied, segmentsOf } from '../editorOps';
import { getName, psName } from './tables/name';
import { familyName, styleName } from './project';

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

/** maxp version 0.5, as CFF fonts have it. */
const maxp05 = (numGlyphs) => { const b = new Uint8Array(6); const v = new DataView(b.buffer); v.setUint32(0, 0x00005000); v.setUint16(4, numGlyphs); return b; };

/**
 * Build an .otf (CFF outlines) from a project. Variable fonts aren't supported here.
 * @param {object} p        the project
 * @param {object} opentype the opentype.js module
 * @returns {ArrayBuffer}
 */
export const buildOtf = (p, opentype) => {
  if (p.raw.fvar) throw new Error('Variable fonts can be downloaded as TTF or WOFF2 only.');
  const ttf = compileProject(p, { dropHinting: true });
  const { tables } = readSfnt(ttf);
  const cache = new Map();
  const glyphs = p.glyphs.map((g, i) => new opentype.Glyph({
    name: i === 0 ? '.notdef' : safeName(g.name, i),
    unicode: undefined,
    advanceWidth: g.advance,
    path: g.removed ? new opentype.Path() : pathOf(opentype, resolveContours(p, i, 0, cache)),
  }));
  // glyph names must be unique in CFF
  const seen = new Set();
  glyphs.forEach((g, i) => { let n = g.name; let k = 1; while (seen.has(n)) n = `${g.name}.${k++}`; seen.add(n); glyphs[i].name = n; });
  // CFF holds plain ASCII names only; the full ones are in the name table. The line metrics are in
  // hhea and OS/2: these are only here because opentype.js refuses to go without
  const family = getName(p.names, 1) || familyName(p) || 'Untitled'; const style = getName(p.names, 2) || styleName(p) || 'Regular';
  const ascii = (s) => (/^[\x20-\x7E]+$/.test(s) ? s : psName(s));
  const font = new opentype.Font({
    familyName: ascii(family), styleName: ascii(style),
    unitsPerEm: p.upm, ascender: Math.max(1, p.hhea.ascender), descender: Math.min(-1, p.hhea.descender), glyphs,
    postScriptName: ascii(getName(p.names, 6) || psName(family, style)),
  });
  const cffFont = readSfnt(font.toArrayBuffer());
  const cff = cffFont.tables.get('CFF ');
  if (!cff) throw new Error('The PostScript outlines could not be written.');
  const out = new Map();
  tables.forEach((data, tag) => { if (!TT_ONLY.includes(tag)) out.set(tag, data); });
  out.set('CFF ', cff);
  out.set('maxp', maxp05(p.glyphs.length));
  // post version 3: CFF carries the glyph names
  const post = out.get('post');
  if (post) { const q = post.slice(0, 32); new DataView(q.buffer).setUint32(0, 0x00030000); out.set('post', q); }
  return writeSfnt(out, 0x4F54544F);
};
