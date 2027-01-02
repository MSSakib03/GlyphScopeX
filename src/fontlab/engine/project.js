// The editable font ("project"): open a font file into plain data, change it, write a TTF again.
//
// Tables the Lab edits are read into objects (outlines, advances, names, cmap, metrics). Every
// other table stays as raw bytes and is written back unchanged, so features, hinting, colour
// tables and anything unknown survive. Glyph ids never move: new glyphs go at the end, and
// glyphs are removed only when exporting (through HarfBuzz, which renumbers the layout tables).

import { isVerticalFont, writeVertical, vertOrigin } from './vertical';
import { adoptColorTables, writeColorTables } from './color';
import { readSfnt, writeSfnt } from './sfnt';
import { readHead, writeHead, readHhea, writeHhea, readMaxp, writeMaxp, readPost, writePost } from './tables/basic';
import { readOS2, writeOS2 } from './tables/os2';
import { readName, writeName, getName } from './tables/name';
import { readCmap, writeCmap } from './tables/cmap';
import { readLoca, parseGlyph, writeGlyph, writeGlyfLoca, emptyGlyph } from './tables/glyf';
import { readGvar, writeGvar, flattenVariations } from './gvar';
import { toQuadratic, boundsOfContours, exactBounds, commandsToContours, reverseContour, applyPoint, structureKey, flipsOrientation } from './outline';
import { Reader, Writer } from './binary';
import { buildHvar } from './varStore';
import { maxContext, layoutReads, kernAsGpos, placedAlike, readGdef, rightToLeftPairs } from './layoutMerge';
import { joiningRules, hasUserLayout, ruleScriptsOf, RULES_TAG, decodeRules, decodeAnchors, decodeSourceData } from './rules';
import { kernsByTable } from './kerning';
import { readSaved } from './savedData';
import { applySourceData, hasSourceData, savingData, encodeGlyphState, applyGlyphState, sourceOf } from './source';
import { forFont, shippedContours } from './layerOps';
import { withNastaliq } from './nastaliq';
import { withSetNames } from './setNames';
import { inOneGo } from './pieces';

// Tables that are rebuilt from the project
const REBUILT = new Set(['head', 'hhea', 'maxp', 'OS/2', 'hmtx', 'cmap', 'glyf', 'loca', 'post', 'name', 'gvar', 'CFF ', 'CFF2', 'VORG', 'DSIG', RULES_TAG]);
// Device-metric caches that go stale when outlines or advances change
const CACHES = ['hdmx', 'LTSH', 'VDMX'];
const HINTING = ['fpgm', 'prep', 'cvt ', 'cvar', 'hdmx', 'LTSH', 'VDMX'];
// Pictures of the glyphs at small sizes, which would go on showing the old drawing
const BITMAPS = ['EBDT', 'EBLC', 'EBSC'];

let nextId = 1;
export const newProjectId = () => `p${Date.now().toString(36)}${(nextId++).toString(36)}`;

const readHmtx = (bytes, numberOfHMetrics, numGlyphs) => {
  const r = new Reader(bytes);
  const adv = []; const lsb = [];
  let last = 0;
  for (let i = 0; i < numGlyphs; i++) {
    if (i < numberOfHMetrics && r.pos + 4 <= bytes.length) { last = r.u16(); adv.push(last); lsb.push(r.i16()); }
    else { adv.push(last); lsb.push(r.pos + 2 <= bytes.length ? r.i16() : 0); }
  }
  return { adv, lsb };
};

/** An sbix table with an empty picture for every glyph added since (each size lists an offset per glyph). */
const growSbix = (bytes, n) => {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 12) return bytes;
  const count = v.getUint32(4);
  const at = Array.from({ length: count }, (_, i) => v.getUint32(8 + i * 4));
  if (!count || at.some(s => s + 8 > bytes.length)) return bytes;
  const have = v.getUint32(at[0] + 4) / 4 - 2; // glyphs it was made for
  if (!Number.isInteger(have) || have < 0 || have >= n || at.some(s => v.getUint32(s + 4) !== (have + 2) * 4 || s + (have + 2) * 4 > bytes.length)) return bytes;
  const w = new Writer(bytes.length + count * (n - have) * 4 + 16);
  w.bytes(bytes.subarray(0, 8)); at.forEach(() => w.u32(0));
  at.forEach((s, i) => {
    w.pad(4).setU32(8 + i * 4, w.pos);
    const end = v.getUint32(s + 4 + have * 4);
    w.bytes(bytes.subarray(s, s + 4));
    for (let g = 0; g <= n; g++) w.u32(v.getUint32(s + 4 + Math.min(g, have) * 4) + (n - have) * 4);
    w.bytes(bytes.subarray(s + (have + 2) * 4, s + end));
  });
  return w.toBytes();
};

/** How many glyphs a vmtx table has entries for. */
const vmtxCount = (raw) => { const long = new Reader(raw.vhea, 34).u16(); return long + Math.max(0, (raw.vmtx.length - long * 4) >> 1); };
const commonest = (list) => { const n = new Map(); list.forEach(v => n.set(v, (n.get(v) || 0) + 1)); return [...n].sort((a, b) => b[1] - a[1])[0]?.[0]; };
/**
 * vhea and vmtx of a font that came with them: its own values stay, a redrawn glyph keeps the
 * height its column starts at, and new glyphs get what most of the others have.
 */
const keepVertical = (p, bounds) => {
  const n = p.glyphs.length; const have = Math.min(n, vmtxCount(p.raw));
  const { adv, lsb: tsb } = readHmtx(p.raw.vmtx, new Reader(p.raw.vhea, 34).u16(), have);
  const usualAdv = commonest(adv) ?? p.upm; const usualTop = commonest(p.glyphs.map(g => g.vorg).filter(Number.isFinite)) ?? vertOrigin(p);
  const heights = p.glyphs.map((g, i) => Math.max(0, Math.round(g.meta?.vadvance ?? (i < have ? adv[i] : usualAdv))));
  const tops = p.glyphs.map((g, i) => (!bounds[i] || (i < have && !g.edited && p.source === 'glyf') ? tsb[i] ?? 0 : Math.round((g.vorg ?? usualTop) - bounds[i].yMax)));
  let long = n; while (long > 1 && heights[long - 1] === heights[long - 2]) long--;
  const vmtx = new Writer(n * 4);
  heights.forEach((h, i) => { if (i < long) vmtx.u16(h); vmtx.i16(tops[i]); });
  const inked = bounds.flatMap((b, i) => (b ? [{ t: tops[i], b: heights[i] - tops[i] - (b.yMax - b.yMin), e: tops[i] + b.yMax - b.yMin }] : []));
  const vhea = p.raw.vhea.slice(); const v = new DataView(vhea.buffer);
  const most = (f, key, x) => x.reduce((s, o) => f(s, o[key]), x[0][key]);
  const put = (o, x) => v.setInt16(o, Math.max(-32768, Math.min(32767, Math.round(x))));
  v.setUint16(10, heights.reduce((s, h) => Math.max(s, h), 0));
  if (inked.length) { put(12, most(Math.min, 't', inked)); put(14, most(Math.min, 'b', inked)); put(16, most(Math.max, 'e', inked)); }
  v.setUint16(34, long);
  return { vhea, vmtx: vmtx.toBytes() };
};

const defaultOS2 = (head, hhea) => ({
  version: 4, xAvgCharWidth: 500, usWeightClass: 400, usWidthClass: 5, fsType: 0,
  ySubscriptXSize: 650, ySubscriptYSize: 600, ySubscriptXOffset: 0, ySubscriptYOffset: 75,
  ySuperscriptXSize: 650, ySuperscriptYSize: 600, ySuperscriptXOffset: 0, ySuperscriptYOffset: 350,
  yStrikeoutSize: 50, yStrikeoutPosition: 250, sFamilyClass: 0, panose: new Array(10).fill(0),
  ulUnicodeRange: [0, 0, 0, 0], achVendID: 'NONE', fsSelection: 64, usFirstCharIndex: 0, usLastCharIndex: 0,
  sTypoAscender: hhea.ascender, sTypoDescender: hhea.descender, sTypoLineGap: hhea.lineGap,
  usWinAscent: Math.max(0, head.yMax), usWinDescent: Math.max(0, -head.yMin), ulCodePageRange: [1, 0],
  sxHeight: 0, sCapHeight: 0, usDefaultChar: 0, usBreakChar: 32, usMaxContext: 0,
});

/** opentype.js looks for the variations and private values a static CFF2 font can do without: empty ones are put there. */
export const fillCff2 = (font) => {
  const top = font.tables?.cff2?.topDict; if (!top) return font;
  top._vstore ||= {};
  (top._fdArray || []).forEach((fd) => { fd._privateDict ||= {}; fd._subrs ||= []; fd._subrsBias ||= 0; });
  return font;
};

/**
 * Open a font file as a project.
 * @param {ArrayBuffer|Uint8Array} data  sfnt (TTF/OTF); WOFF/WOFF2 must be decoded first
 * @param {object} [opts]
 * @param {function} [opts.parseCff]  (buffer) → opentype.js font, needed for CFF fonts
 * @param {string} [opts.fileName]
 * @param {() => (Promise|void)} [opts.pause]  called now and then while the outlines are read, so that a page can breathe
 */
export const openProject = async (data, { parseCff, fileName = '', pause = null } = {}) => {
  const { flavor, tables } = readSfnt(data);
  if (tables.has('CFF2') && tables.has('fvar')) throw new Error('Variable CFF2 fonts can be viewed but not edited yet.');
  if (!tables.has('head') || !tables.has('hhea') || !tables.has('maxp')) throw new Error('This font is missing required tables (head, hhea or maxp).');
  const head = readHead(tables.get('head'));
  const hhea = readHhea(tables.get('hhea'));
  const maxp = readMaxp(tables.get('maxp'));
  const numGlyphs = maxp.numGlyphs;
  const os2 = tables.has('OS/2') ? readOS2(tables.get('OS/2')) : defaultOS2(head, hhea);
  const { header: post, names: postNames } = tables.has('post') ? readPost(tables.get('post'), numGlyphs) : { header: { italicAngle: 0, underlinePosition: -100, underlineThickness: 50, isFixedPitch: 0 }, names: [] };
  // an old OS/2 table can end before the line heights; written back as 0 they would clip every glyph
  if (os2.usWinAscent === undefined) Object.assign(os2, { sTypoAscender: hhea.ascender, sTypoDescender: hhea.descender, sTypoLineGap: hhea.lineGap, usWinAscent: Math.max(0, hhea.ascender, head.yMax), usWinDescent: Math.max(0, -hhea.descender, -head.yMin) });
  const names = tables.has('name') ? readName(tables.get('name')) : [];
  const cmap = tables.has('cmap') ? readCmap(tables.get('cmap')) : { map: new Map(), symbol: false, uvs: null };
  const { adv, lsb } = tables.has('hmtx') ? readHmtx(tables.get('hmtx'), hhea.numberOfHMetrics, numGlyphs) : { adv: new Array(numGlyphs).fill(0), lsb: [] };

  let outlines;
  const unreadable = []; // glyphs whose record is damaged: opened empty
  let source = 'glyf';
  let glyphNames = postNames;
  if (tables.has('glyf') && tables.has('loca')) {
    const loca = readLoca(tables.get('loca'), numGlyphs, head.indexToLocFormat === 1);
    const glyf = tables.get('glyf');
    outlines = [];
    for (let i = 0; i < numGlyphs; i++) {
      if (pause && i % 64 === 63) await pause();
      const s = loca[i]; const e = loca[i + 1];
      try { outlines.push(e > s && e <= glyf.length ? parseGlyph(glyf.subarray(s, e)) : emptyGlyph()); } catch { outlines.push(emptyGlyph()); unreadable.push(i); }
    }
  } else if (tables.has('CFF ') || tables.has('CFF2')) {
    if (!parseCff) throw new Error('CFF outlines need opentype.js.');
    source = 'cff';
    const buf = data instanceof Uint8Array ? data.slice().buffer : data;
    const otf = parseCff(buf);
    fillCff2(otf);
    outlines = [];
    glyphNames = [];
    for (let i = 0; i < numGlyphs; i++) {
      if (pause && i % 64 === 63) await pause();
      const g = otf.glyphs.get(i);
      // the first kind of CID charset gives plain numbers, the others 'cid00034'
      glyphNames.push(typeof g?.name === 'number' ? `cid${String(g.name).padStart(5, '0')}` : g?.name || null);
      // CFF contours run counter-clockwise; TrueType's run clockwise
      const contours = g?.path ? commandsToContours(g.path.commands).map(reverseContour) : [];
      outlines.push({ contours, components: [], instructions: null });
    }
  } else throw new Error('This font has no outlines that can be edited.');

  const unicodes = Array.from({ length: numGlyphs }, () => []);
  cmap.map.forEach((gid, cp) => { if (gid < numGlyphs) unicodes[gid].push(cp); });

  const gvar = tables.has('gvar') && source === 'glyf' ? readGvar(tables.get('gvar')) : null;
  if (source === 'glyf') outlines = shiftToBearings(gvar ? outlines : outlines.map(plainOffsets), lsb);
  const usedNames = new Set();
  // the height each glyph's column starts at in vertical text
  const vertical = tables.has('vhea') && tables.has('vmtx') && tables.get('vhea').length >= 36;
  const tsb = vertical ? readHmtx(tables.get('vmtx'), new Reader(tables.get('vhea'), 34).u16(), numGlyphs).lsb : null;
  const vorg = vertical && tables.has('VORG') ? readVorg(tables.get('VORG')) : null;
  const columnTop = (o, i) => { if (vorg) return vorg(i); const top = o.headerYMax ?? boundsOfContours(o.contours)?.yMax; return top === undefined ? undefined : top + tsb[i]; };
  const glyphs = outlines.map((outline, i) => {
    let name = glyphNames[i] || (i === 0 ? '.notdef' : unicodes[i][0] !== undefined ? uniName(unicodes[i][0]) : `glyph${i}`);
    while (usedNames.has(name)) name = `${name}.${i}`;
    usedNames.add(name);
    return {
      name,
      unicodes: unicodes[i].sort((a, b) => a - b),
      advance: adv[i] ?? 0,
      contours: outline.contours,
      components: outline.components,
      overlap: !!outline.overlap,
      instructions: outline.instructions,
      vars: gvar ? gvar.glyphs[i] || null : null,
      ...(vertical && { vorg: columnTop(outline, i) }),
    };
  });

  const raw = {};
  tables.forEach((bytes, tag) => { if (!REBUILT.has(tag)) raw[tag] = bytes.slice(); });

  const damaged = ['GSUB', 'GPOS'].filter(t => raw[t] && !layoutReads(raw[t], t)); // rules that can't be read
  try { if (raw.GDEF) readGdef(raw.GDEF); } catch { damaged.push('GDEF'); delete raw.GDEF; } // (no app can use it, and everything made here asks it for the marks: the glyphs say which they are)
  const opened = {
    id: newProjectId(),
    source, flavor, fileName,
    upm: head.unitsPerEm,
    head, hhea, os2, post, names,
    cmapOptions: { symbol: cmap.symbol, uvs: cmap.uvs },
    maxpInstr: maxp, // instruction limits from the original (zones, stack, function defs…)
    gvarInfo: gvar ? { axisCount: gvar.axisCount, shared: gvar.shared } : null,
    raw,
    rules: tables.has(RULES_TAG) ? decodeRules(tables.get(RULES_TAG)) : [],
    anchors: tables.has(RULES_TAG) ? decodeAnchors(tables.get(RULES_TAG)) : [],
    glyphs,
    originalGlyphCount: numGlyphs,
    dirtyCaches: false,
    ...(damaged.length && { damagedTables: damaged }),
    ...(unreadable.length && { unreadable: unreadable.map(i => glyphs[i].name) }),
  };
  // colour glyphs (COLR version 0) become layers the Studio can edit
  const colored = adoptColorTables(opened);
  if (!tables.has(RULES_TAG)) return colored;
  const saved = tables.get(RULES_TAG);
  // the real names first: the rest of the source data goes by name
  const { data: kept, lost } = readSaved(saved); const whole = applySourceData(applyGlyphState(kept.opened ? { ...colored, opened: true } : colored, kept.state || null), decodeSourceData(saved));
  return lost.length ? { ...whole, damaged: lost } : whole; // what of the saved data could not be read
};

/** Parts whose place is told in their own scale (old Apple fonts) get it as every other part has it. */
const SCALED_OFFSET = 0x0800; const UNSCALED_OFFSET = 0x1000;
const plainOffsets = (o) => (o.components.some(c => (c.flags & SCALED_OFFSET) && !c.match) ? { ...o, components: o.components.map((c) => {
  if (!(c.flags & SCALED_OFFSET) || c.match) return c;
  const flags = c.flags & ~SCALED_OFFSET; return c.flags & UNSCALED_OFFSET ? { ...c, flags } : { ...c, flags, dx: Math.round(c.a * c.dx + c.c * c.dy), dy: Math.round(c.b * c.dx + c.d * c.dy) };
}) } : o);

/**
 * Some fonts store a left side bearing that differs from the outline's left edge; rasterisers then
 * draw the glyph moved by the difference. Here every outline is put where it is drawn, so that it
 * stays there when it is edited, measured or written in another format.
 */
const shiftToBearings = (outlines, lsb) => {
  const memo = new Map();
  const shiftOf = (i, depth = 0) => {
    if (memo.has(i)) return memo.get(i);
    const o = outlines[i]; if (!o || depth > 16) return 0;
    let by = o.headerXMin !== undefined && lsb[i] !== undefined ? lsb[i] - o.headerXMin : 0;
    o.components.forEach((c) => { if (c.flags & 0x0200) by = shiftOf(c.glyph, depth + 1); }); // a part whose metrics are used gives its shift too
    memo.set(i, by);
    return by;
  };
  if (!outlines.some((_, i) => shiftOf(i))) return outlines;
  return outlines.map((o, i) => {
    const by = shiftOf(i);
    // a part is moved by its own shift already
    if (o.components.length) return { ...o, components: o.components.map((c) => { const own = shiftOf(c.glyph); return c.match || (!by && !own) ? c : { ...c, dx: Math.round(c.dx + by - c.a * own), dy: Math.round(c.dy - c.b * own) }; }) };
    return by ? { ...o, contours: o.contours.map(c => c.map(pt => ({ ...pt, x: pt.x + by }))) } : o;
  });
};

/** VORG: the vertical origin of a glyph id. */
const readVorg = (bytes) => {
  const r = new Reader(bytes, 4); const usual = r.i16(); const n = r.u16(); const own = new Map();
  for (let i = 0; i < n; i++) own.set(r.u16(), r.i16());
  return (gid) => own.get(gid) ?? usual;
};

export const uniName = (cp) => (cp <= 0xFFFF ? `uni${cp.toString(16).toUpperCase().padStart(4, '0')}` : `u${cp.toString(16).toUpperCase().padStart(5, '0')}`);

export const familyName = (p) => getName(p.names, 16) || getName(p.names, 1) || 'Untitled';
export const styleName = (p) => getName(p.names, 17) || getName(p.names, 2) || 'Regular';
export const fullName = (p) => getName(p.names, 4) || `${familyName(p)} ${styleName(p)}`;
/** The project without the font's own layout tables that can't be read, for what is made from it: no app can use them. */
export const withoutDamaged = (p) => { if (!p.damagedTables?.length) return p; const { damagedTables, ...rest } = p; return { ...rest, raw: Object.fromEntries(Object.entries(p.raw).filter(([t]) => !damagedTables.includes(t))) }; };
export const isVariable = (p) => !!p.raw.fvar;

/**
 * The outline of a glyph with every component resolved, as contours (font units).
 * @returns {{ x, y, on, cubic? }[][]}
 */
export const resolveContours = (p, gid, depth = 0, cache = null) => {
  const g = p.glyphs[gid];
  if (!g) return [];
  if (cache?.has(gid)) return cache.get(gid);
  let out = g.meta?.layers ? shippedContours(g) : g.contours; // (a layer that is cut out, kept or left out of the font: layers.js)
  if (g.components?.length && depth < 16) {
    out = [];
    g.components.forEach(c => {
      const sub = resolveContours(p, c.glyph, depth + 1, cache);
      let m = [c.a, c.b, c.c, c.d, c.dx || 0, c.dy || 0];
      if (c.match) { // placed so that a point of the part falls on a point drawn before it
        const to = out.flat()[c.match[0]]; const pt = sub.flat()[c.match[1]];
        if (to && pt) { const [x, y] = applyPoint(m, pt.x, pt.y); m = [c.a, c.b, c.c, c.d, m[4] + to.x - x, m[5] + to.y - y]; }
      }
      sub.forEach(contour => out.push(contour.map(pt => { const [x, y] = applyPoint(m, pt.x, pt.y); return { ...pt, x, y }; })));
    });
  }
  cache?.set(gid, out);
  return out;
};

/** For each contour of resolveContours, whether a mirrored part turned its direction round. */
const mirroredContours = (p, gid, flip = false, depth = 0) => {
  const g = p.glyphs[gid];
  if (!g?.components?.length || depth >= 16) return (g?.contours || []).map(() => flip);
  return g.components.flatMap(c => mirroredContours(p, c.glyph, flip !== flipsOrientation([c.a, c.b, c.c, c.d]), depth + 1));
};
/** A glyph of parts as plain contours in whole units, each running the way it should, with its variation data. */
export const drawnOut = (p, gid) => {
  const turned = mirroredContours(p, gid);
  const contours = resolveContours(p, gid).map((c, i) => { const r = c.map(pt => ({ ...pt, x: Math.round(pt.x), y: Math.round(pt.y) })); return turned[i] ? reverseContour(r) : r; });
  return { contours, vars: flattenVariations(p, gid, turned) };
};

export const glyphBounds = (p, gid, cache = null) => boundsOfContours(resolveContours(p, gid, 0, cache));
/** Glyphs in an order in which every part comes before the glyphs built from it, else as given. */
export const partsFirst = (p, gids) => {
  const deep = new Map();
  const depth = (i, d = 0) => { if (!deep.has(i)) deep.set(i, d < 16 ? Math.max(0, ...(p.glyphs[i]?.components || []).map(c => 1 + depth(c.glyph, d + 1))) : 0); return deep.get(i); };
  return [...gids].sort((a, b) => depth(a) - depth(b));
};
/** Whether a glyph shows anything: its own outline, or a part that is drawn. A copy of an empty letter is not drawn yet. */
export const hasInk = (p, g, depth = 0) => !!g && !g.removed && (!!g.contours?.length || (depth < 8 && !!g.components?.some(c => hasInk(p, p.glyphs[c.glyph], depth + 1))));
/** Bounds of the ink (curve extremes), for showing and checking glyphs. */
export const inkBounds = (p, gid, cache = null) => exactBounds(resolveContours(p, gid, 0, cache));

const alike = new WeakMap(); // a font's GPOS → the same with forms in it, and which
/**
 * The project as it is written: forms that rules put in the place of letters (in turn, at the start
 * or end of a word, fitted) kern and carry marks as those letters do. Copies and small capitals
 * (meta.like) carry the font's marks where their letter does.
 */
const withForms = (p) => {
  const at = new Map(); p.glyphs.forEach((g, i) => { if (!g.removed && !at.has(g.name)) at.set(g.name, i); });
  const of = new Map(); const put = (form, letter) => { if (form !== letter && at.has(form) && at.has(letter) && !of.has(form)) of.set(form, letter); };
  (p.rules || []).forEach((r) => { if (r.kind === 'cycle') r.sets.forEach(s => s.slice(1).forEach(f => put(f, s[0]))); else if (r.kind === 'edge') r.pairs.forEach(([a, b]) => put(b, a)); else if (r.kind === 'fit') r.cases.forEach(c => put(c.to, r.sign)); else if (r.kind === 'near') r.cases.forEach(c => c.to.forEach((n, i) => put(n, of.get((c.of || c.from)[i]) || (c.of || c.from)[i]))); });
  const twins = new Map(); p.glyphs.forEach((g, i) => { const l = !g.removed && g.meta?.like; if (l && at.get(g.name) === i && at.has(l.glyph) && at.get(l.glyph) !== i && !of.has(g.name)) twins.set(i, { of: at.get(l.glyph), x: l.x, y: l.y }); });
  if (!of.size && !twins.size) return p;
  const like = new Map([...of].map(([form, letter]) => [at.get(form), at.get(letter)]));
  const same = (places) => { const all = { ...places }; of.forEach((letter, form) => { if (places?.[letter] && !all[form]) all[form] = places[letter]; }); return all; };
  let raw = p.raw;
  if (of.size && kernsByTable(p)) raw = kernAsGpos(raw, rightToLeftPairs(p.glyphs), ruleScriptsOf(p));
  if (raw.GPOS && !p.damagedTables?.includes('GPOS')) {
    const key = `${[...like].join(';')}|${twins.size ? JSON.stringify([...twins]) : ''}`; let made = alike.get(raw.GPOS);
    if (made?.key !== key) { made = { key, GPOS: placedAlike(raw.GPOS, like, twins) }; alike.set(raw.GPOS, made); }
    raw = { ...raw, GPOS: made.GPOS };
  }
  // the form of a mark is a mark too
  const classes = p.raw.GDEF ? readGdef(p.raw.GDEF).glyphClasses : new Map(); const marks = [...like, ...[...twins].map(([i, m]) => [i, m.of])].filter(([i, from]) => classes.get(from) === 3 && classes.get(i) !== 3 && !p.glyphs[i].meta?.gdef);
  let { glyphs } = p; if (marks.length) { glyphs = glyphs.slice(); marks.forEach(([i]) => { glyphs[i] = { ...glyphs[i], meta: { ...glyphs[i].meta, gdef: 'mark' } }; }); }
  return { ...p, glyphs, raw, anchors: (p.anchors || []).map(c => ({ ...c, marks: same(c.marks), bases: same(c.bases) })) };
};

export const safeName = (n, i) => (n || `glyph${i}`).replace(/[^\x21-\x7E]/g, '').replace(/[[\](){}<>/%]/g, '').slice(0, 63) || `glyph${i}`;

/**
 * Write the project as a TrueType font.
 * @param {object} p
 * @param {{ dropHinting?: boolean }} [opts]
 * @returns {ArrayBuffer}
 */
// what a drawing becomes in the file, kept for as long as the drawing is there: a font is written again after every change,
// and all but one or two of its glyphs are as they were
const quadsFor = new WeakMap(); const made = new WeakMap(); // contours → quadratics; quadratics → { bounds, bytes, … }
const quadsOf = (contours) => { let q = quadsFor.get(contours); if (!q) { q = toQuadratic(contours).filter(c => c.length); quadsFor.set(contours, q); made.set(q, {}); } return q; };

/**
 * The font file for a project. `forStorage` keeps the person's rules apart (in a private table)
 * so the saved project can be opened and edited again; otherwise they are joined into GSUB/GPOS.
 */
export const compileProject = (p, opts) => inOneGo(compiling(p, opts));
/** The same as a generator, for pieces.js: a font of many glyphs takes seconds, and the page goes on meanwhile. */
export const compiling = function* (p, { dropHinting = false, forStorage = false } = {}) {
  if (!forStorage) p = withForms(withNastaliq(forFont(p))); // (the saved project keeps every layer; the font gets what they make together)
  yield;
  const n = p.glyphs.length;
  const glyphsChanged = n !== p.originalGlyphCount;
  const cache = new Map();
  const adv = p.glyphs.map(g => Math.max(0, Math.round(g.advance)));
  // The file holds a part's scale from -2 to just under 2: a glyph with a larger one is drawn out
  const drawn = p.glyphs.map((g, i) => {
    if (!g.components?.length) return g;
    if (g.components.some(c => [c.a, c.b, c.c, c.d].some(v => v < -2 || v >= 2))) return { ...g, ...drawnOut(p, i), components: [], instructions: null };
    // "use this part's width" only while the widths agree
    if (g.components.some(c => c.flags & 0x0200 && adv[c.glyph] !== adv[i])) return { ...g, components: g.components.map(c => (adv[c.glyph] !== adv[i] ? { ...c, flags: c.flags & ~0x0200 } : c)) };
    return g;
  });
  // Outlines as quadratics
  const quads = []; for (const g of drawn) { quads.push(g.components?.length ? null : quadsOf(g.contours)); yield; }
  // (what is measured is what is written: a saved project keeps the drawing of a layer that is left out of the font)
  const qProject = { glyphs: drawn.map((g, i) => (quads[i] ? { ...g, contours: quads[i], meta: undefined } : g)) };
  /** The glyphs with the variation data that still fits what is written. */
  const varying = () => drawn.map((g, i) => (g.vars && quads[i] && structureKey(qProject.glyphs[i]) !== structureKey(g) ? { ...g, vars: null } : g));
  const boundsAt = (i) => { if (!quads[i]) return glyphBounds(qProject, i, cache); const kept = made.get(quads[i]); if (!('bounds' in kept)) kept.bounds = glyphBounds(qProject, i, cache); return kept.bounds; };
  const bounds = []; for (let i = 0; i < n; i++) { bounds.push(boundsAt(i)); yield; }

  let maxPoints = 0; let maxContours = 0; let maxCPoints = 0; let maxCContours = 0; let maxElements = 0; let maxDepth = 0; let maxInstr = 0;
  // the program of a glyph of parts counts the points of all of them: it goes when a part lost its own by a redraw
  const redrawn = new Map();
  const partRedrawn = (i, d = 0) => {
    if (!redrawn.has(i)) redrawn.set(i, d < 16 && !!p.glyphs[i]?.components?.some(({ glyph }) => { const g = p.glyphs[glyph]; return !!g && ((g.edited && !g.instructions) || partRedrawn(glyph, d + 1)); }));
    return redrawn.get(i);
  };
  const depthOf = (i, d = 0) => (d > 16 ? d : Math.max(d, ...(p.glyphs[i]?.components || []).map(c => depthOf(c.glyph, d + 1))));
  const recordOf = (g, i) => {
    const b = bounds[i] ? { xMin: Math.round(bounds[i].xMin), yMin: Math.round(bounds[i].yMin), xMax: Math.round(bounds[i].xMax), yMax: Math.round(bounds[i].yMax) } : null;
    const instructions = dropHinting || (g.instructions && partRedrawn(i)) ? null : g.instructions;
    if (instructions) maxInstr = Math.max(maxInstr, instructions.length);
    if (g.components?.length) {
      maxElements = Math.max(maxElements, g.components.length);
      maxDepth = Math.max(maxDepth, depthOf(i));
      const flat = resolveContours(qProject, i, 0, cache);
      maxCPoints = Math.max(maxCPoints, flat.reduce((s, c) => s + c.length, 0));
      maxCContours = Math.max(maxCContours, flat.length);
      return writeGlyph({ ...g, instructions }, b || { xMin: 0, yMin: 0, xMax: 0, yMax: 0 }); // parts not drawn yet stay linked
    }
    const contours = quads[i];
    maxPoints = Math.max(maxPoints, contours.reduce((s, c) => s + c.length, 0));
    maxContours = Math.max(maxContours, contours.length);
    if (!b) return new Uint8Array(0); const kept = made.get(contours);
    if (!kept.bytes || kept.instructions !== instructions || kept.overlap !== g.overlap) Object.assign(kept, { instructions, overlap: g.overlap, bytes: writeGlyph({ contours, components: [], instructions, overlap: g.overlap }, b) });
    return kept.bytes;
  };
  const records = []; for (let i = 0; i < n; i++) { records.push(recordOf(drawn[i], i)); yield; }
  const { glyf, loca, longFormat } = writeGlyfLoca(records);

  // hmtx (trailing glyphs of equal width share the last advance)
  let numberOfHMetrics = n;
  while (numberOfHMetrics > 1 && adv[numberOfHMetrics - 1] === adv[numberOfHMetrics - 2]) numberOfHMetrics--;
  const hmtx = new Uint8Array(numberOfHMetrics * 4 + (n - numberOfHMetrics) * 2);
  const hv = new DataView(hmtx.buffer);
  let advanceWidthMax = 0; let minLsb = Infinity; let minRsb = Infinity; let xMaxExtent = -Infinity;
  p.glyphs.forEach((_, i) => {
    const b = bounds[i];
    const lsb = b ? Math.round(b.xMin) : 0;
    if (i < numberOfHMetrics) { hv.setUint16(i * 4, adv[i]); hv.setInt16(i * 4 + 2, lsb); }
    else hv.setInt16(numberOfHMetrics * 4 + (i - numberOfHMetrics) * 2, lsb);
    advanceWidthMax = Math.max(advanceWidthMax, adv[i]);
    if (b) {
      minLsb = Math.min(minLsb, Math.round(b.xMin));
      minRsb = Math.min(minRsb, adv[i] - Math.round(b.xMax));
      xMaxExtent = Math.max(xMaxExtent, Math.round(b.xMax));
    }
  });

  const all = bounds.filter(Boolean);
  const fb = all.length ? {
    xMin: Math.round(Math.min(...all.map(b => b.xMin))), yMin: Math.round(Math.min(...all.map(b => b.yMin))),
    xMax: Math.round(Math.max(...all.map(b => b.xMax))), yMax: Math.round(Math.max(...all.map(b => b.yMax))),
  } : { xMin: 0, yMin: 0, xMax: 0, yMax: 0 };

  yield;
  const tables = new Map();
  // the date is the day a font was made: a saved project keeps the one it has, so that the same drawing is saved as the same bytes
  tables.set('head', writeHead({ ...p.head, unitsPerEm: p.upm, ...fb, indexToLocFormat: longFormat ? 1 : 0, modified: forStorage ? p.head.modified : Date.now() }));
  tables.set('hhea', writeHhea({
    ...p.hhea, advanceWidthMax, numberOfHMetrics,
    minLeftSideBearing: Number.isFinite(minLsb) ? minLsb : 0, minRightSideBearing: Number.isFinite(minRsb) ? minRsb : 0, xMaxExtent: Number.isFinite(xMaxExtent) ? xMaxExtent : 0,
  }));
  const instrLimits = p.source === 'glyf' && !dropHinting ? p.maxpInstr : {};
  tables.set('maxp', writeMaxp({
    numGlyphs: n, maxPoints, maxContours, maxCompositePoints: maxCPoints, maxCompositeContours: maxCContours,
    maxZones: instrLimits.maxZones || 1, maxTwilightPoints: instrLimits.maxTwilightPoints || 0, maxStorage: instrLimits.maxStorage || 0,
    maxFunctionDefs: instrLimits.maxFunctionDefs || 0, maxInstructionDefs: instrLimits.maxInstructionDefs || 0, maxStackElements: instrLimits.maxStackElements || 0,
    maxSizeOfInstructions: Math.max(maxInstr, instrLimits.maxSizeOfInstructions || 0), maxComponentElements: maxElements, maxComponentDepth: maxDepth,
  }));

  const cmapMap = new Map();
  p.glyphs.forEach((g, i) => g.unicodes.forEach(cp => { if (!cmapMap.has(cp)) cmapMap.set(cp, i); }));
  tables.set('cmap', writeCmap(cmapMap, { symbol: p.cmapOptions?.symbol, uvs: p.cmapOptions?.uvs })); // (its glyph ids stay right: glyphs are only added at the end)

  yield;
  const cps = [...cmapMap.keys()].sort((a, b) => a - b);
  const widths = adv.filter(a => a > 0);
  const changed = glyphsChanged || p.glyphs.some(g => g.edited);
  const os2 = {
    ...p.os2,
    xAvgCharWidth: (!changed && p.os2.xAvgCharWidth) || (widths.length ? Math.round(widths.reduce((s, a) => s + a, 0) / widths.length) : 0),
    usFirstCharIndex: cps.length ? Math.min(cps[0], 0xFFFF) : 0,
    usLastCharIndex: cps.length ? Math.min(cps[cps.length - 1], 0xFFFF) : 0,
  };
  tables.set('hmtx', hmtx);
  tables.set('glyf', glyf);
  tables.set('loca', loca);
  const used = new Set();
  const written = [];
  // a deleted glyph never takes the name of one that is there
  [false, true].forEach(gone => p.glyphs.forEach((g, i) => {
    if (!!g.removed !== gone) return;
    let name = i === 0 ? '.notdef' : safeName(g.name, i);
    while (used.has(name)) name = `${name.slice(0, 57)}.${i}`;
    used.add(name);
    written[i] = name;
  }));
  yield;
  tables.set('post', writePost(p.post, written));
  tables.set('name', writeName(p.names));
  if (p.gvarInfo) {
    tables.set('gvar', writeGvar({ ...p.gvarInfo, glyphs: varying().map(g => g.vars || null) }));
  }

  yield;
  const changedMetrics = p.dirtyCaches || changed;
  Object.entries(p.raw).forEach(([tag, bytes]) => {
    if (dropHinting && HINTING.includes(tag)) return;
    if (changedMetrics && CACHES.includes(tag)) return;
    if (glyphsChanged && tag === 'VVAR') return;
    if (changed && !forStorage && BITMAPS.includes(tag)) return; // a saved project keeps them, in case the change is undone
    if (tag === 'HVAR' && p.gvarInfo) return; // rebuilt from the outlines below
    tables.set(tag, tag === 'sbix' ? growSbix(bytes, n) : bytes);
  });
  if (dropHinting && tables.has('gasp')) tables.delete('gasp');
  // vertical metrics of an East Asian font, from the glyphs as they are now
  const ownVertical = p.raw.vhea?.length >= 36 && !!p.raw.vmtx;
  if (isVerticalFont(p) && (changed || !ownVertical || p.source !== 'glyf')) {
    const { vhea, vmtx } = ownVertical ? keepVertical(p, bounds) : writeVertical(p, bounds);
    tables.set('vhea', vhea); tables.set('vmtx', vmtx);
    if (!ownVertical) tables.delete('VVAR');
  }
  // colour layers and palettes drawn in the Studio
  const color = writeColorTables(p, { flat: forStorage }); // gradients are kept in the source data
  if (color) { tables.set('COLR', color.COLR); tables.set('CPAL', color.CPAL); }
  // advance widths of a variable font, from the outlines as they are now
  if (p.gvarInfo && tables.has('fvar')) { const hvar = buildHvar({ ...p, glyphs: varying() }); if (hvar) tables.set('HVAR', hvar); }
  yield;
  if (forStorage) {
    const state = encodeGlyphState(p, written, qProject.glyphs); yield;
    if (state || p.opened || p.rules?.length || p.anchors?.length || hasSourceData(p)) tables.set(RULES_TAG, yield* savingData(p, state));
  } else if (hasUserLayout(p)) {
    // rules of one's own can't be joined to a damaged table: they take its place
    const own = (t) => (p.damagedTables?.includes(t) ? null : tables.get(t) || null);
    const joined = yield* joiningRules(p, { GSUB: own('GSUB'), GPOS: own('GPOS'), GDEF: tables.get('GDEF') || null });
    ['GSUB', 'GPOS', 'GDEF'].forEach(t => { if (joined[t]) tables.set(t, joined[t]); });
  }
  yield;
  // the names of stylistic sets, for the programs that show them
  if (!forStorage && sourceOf(p).settings?.setNames) { const named = withSetNames(tables.get('GSUB'), p.names, sourceOf(p).settings.setNames); if (named) { tables.set('GSUB', named.GSUB); tables.set('name', writeName(named.names)); } }
  // how far the rules look: the font's own number, unless rules were added or it has none
  if (!forStorage && (hasUserLayout(p) || !os2.usMaxContext)) os2.usMaxContext = Math.max(os2.usMaxContext || 0, maxContext(tables.get('GSUB'), 'GSUB'), maxContext(tables.get('GPOS'), 'GPOS'));
  tables.set('OS/2', writeOS2(os2));
  yield;
  return writeSfnt(tables, 0x00010000);
};
