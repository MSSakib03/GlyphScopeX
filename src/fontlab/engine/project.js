// The editable font ("project"): open a font file into plain data, change it, write a TTF again.
//
// Tables the Lab edits are read into objects (outlines, advances, names, cmap, metrics). Every
// other table stays as raw bytes and is written back unchanged, so features, hinting, colour
// tables and anything unknown survive. Glyph ids never move: new glyphs go at the end, and
// glyphs are removed only when exporting (through HarfBuzz, which renumbers the layout tables).

import { isVerticalFont, writeVertical } from './vertical';
import { adoptColorTables, writeColorTables } from './color';
import { readSfnt, writeSfnt } from './sfnt';
import { readHead, writeHead, readHhea, writeHhea, readMaxp, writeMaxp, readPost, writePost } from './tables/basic';
import { readOS2, writeOS2 } from './tables/os2';
import { readName, writeName, getName } from './tables/name';
import { readCmap, writeCmap } from './tables/cmap';
import { readLoca, parseGlyph, writeGlyph, writeGlyfLoca, emptyGlyph } from './tables/glyf';
import { readGvar, writeGvar } from './gvar';
import { toQuadratic, boundsOfContours, exactBounds, commandsToContours, reverseContour, applyPoint } from './outline';
import { Reader } from './binary';
import { buildHvar } from './varStore';
import { withRules, hasUserLayout, RULES_TAG, encodeRules, decodeRules, decodeAnchors, decodeSourceData } from './rules';
import { applySourceData, encodeSourceData, hasSourceData } from './source';

// Tables that are rebuilt from the project
const REBUILT = new Set(['head', 'hhea', 'maxp', 'OS/2', 'hmtx', 'cmap', 'glyf', 'loca', 'post', 'name', 'gvar', 'CFF ', 'VORG', 'DSIG', RULES_TAG]);
// Device-metric caches that go stale when outlines or advances change
const CACHES = ['hdmx', 'LTSH', 'VDMX'];
const HINTING = ['fpgm', 'prep', 'cvt ', 'cvar', 'hdmx', 'LTSH', 'VDMX'];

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

/**
 * Open a font file as a project.
 * @param {ArrayBuffer|Uint8Array} data  sfnt (TTF/OTF); WOFF/WOFF2 must be decoded first
 * @param {object} [opts]
 * @param {function} [opts.parseCff]  (buffer) → opentype.js font, needed for CFF fonts
 * @param {string} [opts.fileName]
 */
export const openProject = async (data, { parseCff, fileName = '' } = {}) => {
  const { flavor, tables } = readSfnt(data);
  if (tables.has('CFF2')) throw new Error('Variable CFF2 fonts can be viewed but not edited yet.');
  if (!tables.has('head') || !tables.has('hhea') || !tables.has('maxp')) throw new Error('This font is missing required tables (head, hhea or maxp).');
  const head = readHead(tables.get('head'));
  const hhea = readHhea(tables.get('hhea'));
  const maxp = readMaxp(tables.get('maxp'));
  const numGlyphs = maxp.numGlyphs;
  const os2 = tables.has('OS/2') ? readOS2(tables.get('OS/2')) : defaultOS2(head, hhea);
  const { header: post, names: postNames } = tables.has('post') ? readPost(tables.get('post'), numGlyphs) : { header: { italicAngle: 0, underlinePosition: -100, underlineThickness: 50, isFixedPitch: 0 }, names: [] };
  const names = tables.has('name') ? readName(tables.get('name')) : [];
  const cmap = tables.has('cmap') ? readCmap(tables.get('cmap')) : { map: new Map(), symbol: false, uvs: null };
  const { adv, lsb } = tables.has('hmtx') ? readHmtx(tables.get('hmtx'), hhea.numberOfHMetrics, numGlyphs) : { adv: new Array(numGlyphs).fill(0), lsb: [] };

  let outlines;
  let source = 'glyf';
  let glyphNames = postNames;
  if (tables.has('glyf') && tables.has('loca')) {
    const loca = readLoca(tables.get('loca'), numGlyphs, head.indexToLocFormat === 1);
    const glyf = tables.get('glyf');
    outlines = [];
    for (let i = 0; i < numGlyphs; i++) {
      const s = loca[i]; const e = loca[i + 1];
      outlines.push(e > s && e <= glyf.length ? parseGlyph(glyf.subarray(s, e)) : emptyGlyph());
    }
  } else if (tables.has('CFF ')) {
    if (!parseCff) throw new Error('CFF outlines need opentype.js.');
    source = 'cff';
    const buf = data instanceof Uint8Array ? data.slice().buffer : data;
    const otf = parseCff(buf);
    outlines = [];
    glyphNames = [];
    for (let i = 0; i < numGlyphs; i++) {
      const g = otf.glyphs.get(i);
      glyphNames.push(g?.name || null);
      // CFF contours run counter-clockwise; TrueType's run clockwise
      const contours = g?.path ? commandsToContours(g.path.commands).map(reverseContour) : [];
      outlines.push({ contours, components: [], instructions: null });
    }
  } else throw new Error('This font has no outlines that can be edited.');

  const unicodes = Array.from({ length: numGlyphs }, () => []);
  cmap.map.forEach((gid, cp) => { if (gid < numGlyphs) unicodes[gid].push(cp); });

  const gvar = tables.has('gvar') && source === 'glyf' ? readGvar(tables.get('gvar')) : null;
  const usedNames = new Set();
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
      // Some fonts store a left side bearing that differs from the outline's xMin; rasterizers
      // then shift the glyph by the difference. Kept until the glyph is edited.
      lsbDelta: outline.headerXMin !== undefined && lsb[i] !== undefined ? lsb[i] - outline.headerXMin : 0,
    };
  });

  const raw = {};
  tables.forEach((bytes, tag) => { if (!REBUILT.has(tag)) raw[tag] = bytes.slice(); });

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
  };
  // colour glyphs (COLR version 0) become layers the Studio can edit
  const colored = adoptColorTables(opened);
  return tables.has(RULES_TAG) ? applySourceData(colored, decodeSourceData(tables.get(RULES_TAG))) : colored;
};

export const uniName = (cp) => (cp <= 0xFFFF ? `uni${cp.toString(16).toUpperCase().padStart(4, '0')}` : `u${cp.toString(16).toUpperCase().padStart(5, '0')}`);

export const familyName = (p) => getName(p.names, 16) || getName(p.names, 1) || 'Untitled';
export const styleName = (p) => getName(p.names, 17) || getName(p.names, 2) || 'Regular';
export const fullName = (p) => getName(p.names, 4) || `${familyName(p)} ${styleName(p)}`;
export const isVariable = (p) => !!p.raw.fvar;

/**
 * The outline of a glyph with every component resolved, as contours (font units).
 * @returns {{ x, y, on, cubic? }[][]}
 */
export const resolveContours = (p, gid, depth = 0, cache = null) => {
  const g = p.glyphs[gid];
  if (!g) return [];
  if (cache?.has(gid)) return cache.get(gid);
  let out = g.contours;
  if (g.components?.length && depth < 16) {
    out = [];
    g.components.forEach(c => {
      const sub = resolveContours(p, c.glyph, depth + 1, cache);
      const m = [c.a, c.b, c.c, c.d, c.dx || 0, c.dy || 0];
      sub.forEach(contour => out.push(contour.map(pt => { const [x, y] = applyPoint(m, pt.x, pt.y); return { ...pt, x, y }; })));
    });
  }
  cache?.set(gid, out);
  return out;
};

export const glyphBounds = (p, gid, cache = null) => boundsOfContours(resolveContours(p, gid, 0, cache));
/** Whether a glyph shows anything: its own outline, or a part that is drawn. A copy of an empty letter is not drawn yet. */
export const hasInk = (p, g, depth = 0) => !!g && !g.removed && (!!g.contours?.length || (depth < 8 && !!g.components?.some(c => hasInk(p, p.glyphs[c.glyph], depth + 1))));
/** Bounds of the ink (curve extremes), for showing and checking glyphs. */
export const inkBounds = (p, gid, cache = null) => exactBounds(resolveContours(p, gid, 0, cache));

const safeName = (n, i) => (n || `glyph${i}`).replace(/[^\x21-\x7E]/g, '').replace(/[[\](){}<>/%]/g, '').slice(0, 63) || `glyph${i}`;

/**
 * Write the project as a TrueType font.
 * @param {object} p
 * @param {{ dropHinting?: boolean }} [opts]
 * @returns {ArrayBuffer}
 */
/**
 * The font file for a project. `forStorage` keeps the person's rules apart (in a private table)
 * so the saved project can be opened and edited again; otherwise they are joined into GSUB/GPOS.
 */
export const compileProject = (p, { dropHinting = false, forStorage = false } = {}) => {
  const n = p.glyphs.length;
  const glyphsChanged = n !== p.originalGlyphCount;
  const cache = new Map();
  // Outlines as quadratics
  const quads = p.glyphs.map(g => (g.components?.length ? null : toQuadratic(g.contours)));
  const qProject = { glyphs: p.glyphs.map((g, i) => (quads[i] ? { ...g, contours: quads[i] } : g)) };
  const bounds = p.glyphs.map((_, i) => glyphBounds(qProject, i, cache));

  let maxPoints = 0; let maxContours = 0; let maxCPoints = 0; let maxCContours = 0; let maxElements = 0; let maxDepth = 0; let maxInstr = 0;
  const depthOf = (i, d = 0) => (d > 16 ? d : Math.max(d, ...(p.glyphs[i]?.components || []).map(c => depthOf(c.glyph, d + 1))));
  const records = p.glyphs.map((g, i) => {
    const b = bounds[i] ? { xMin: Math.round(bounds[i].xMin), yMin: Math.round(bounds[i].yMin), xMax: Math.round(bounds[i].xMax), yMax: Math.round(bounds[i].yMax) } : null;
    const instructions = dropHinting ? null : g.instructions;
    if (instructions) maxInstr = Math.max(maxInstr, instructions.length);
    if (g.components?.length) {
      maxElements = Math.max(maxElements, g.components.length);
      maxDepth = Math.max(maxDepth, depthOf(i));
      const flat = resolveContours(qProject, i, 0, cache);
      maxCPoints = Math.max(maxCPoints, flat.reduce((s, c) => s + c.length, 0));
      maxCContours = Math.max(maxCContours, flat.length);
      return b ? writeGlyph({ ...g, instructions }, b) : new Uint8Array(0);
    }
    const contours = quads[i].filter(c => c.length);
    maxPoints = Math.max(maxPoints, contours.reduce((s, c) => s + c.length, 0));
    maxContours = Math.max(maxContours, contours.length);
    return b ? writeGlyph({ contours, components: [], instructions, overlap: g.overlap }, b) : new Uint8Array(0);
  });
  const { glyf, loca, longFormat } = writeGlyfLoca(records);

  // hmtx (trailing glyphs of equal width share the last advance)
  const adv = p.glyphs.map(g => Math.max(0, Math.round(g.advance)));
  let numberOfHMetrics = n;
  while (numberOfHMetrics > 1 && adv[numberOfHMetrics - 1] === adv[numberOfHMetrics - 2]) numberOfHMetrics--;
  const hmtx = new Uint8Array(numberOfHMetrics * 4 + (n - numberOfHMetrics) * 2);
  const hv = new DataView(hmtx.buffer);
  let advanceWidthMax = 0; let minLsb = Infinity; let minRsb = Infinity; let xMaxExtent = -Infinity;
  p.glyphs.forEach((_, i) => {
    const b = bounds[i];
    const g = p.glyphs[i];
    const lsb = b ? Math.round(b.xMin) + (g.edited ? 0 : g.lsbDelta || 0) : 0;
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

  const tables = new Map();
  tables.set('head', writeHead({ ...p.head, unitsPerEm: p.upm, ...fb, indexToLocFormat: longFormat ? 1 : 0, modified: Date.now() }));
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
  tables.set('cmap', writeCmap(cmapMap, { symbol: p.cmapOptions?.symbol, uvs: glyphsChanged ? filterUvs(p.cmapOptions?.uvs) : p.cmapOptions?.uvs }));

  const cps = [...cmapMap.keys()].sort((a, b) => a - b);
  const widths = adv.filter(a => a > 0);
  tables.set('OS/2', writeOS2({
    ...p.os2,
    xAvgCharWidth: p.os2.xAvgCharWidth || (widths.length ? Math.round(widths.reduce((s, a) => s + a, 0) / widths.length) : 0),
    usFirstCharIndex: cps.length ? Math.min(cps[0], 0xFFFF) : 0,
    usLastCharIndex: cps.length ? Math.min(cps[cps.length - 1], 0xFFFF) : 0,
  }));
  tables.set('hmtx', hmtx);
  tables.set('glyf', glyf);
  tables.set('loca', loca);
  const used = new Set();
  tables.set('post', writePost(p.post, p.glyphs.map((g, i) => {
    let name = i === 0 ? '.notdef' : safeName(g.name, i);
    if (used.has(name)) name = `${name}.${i}`;
    used.add(name);
    return name;
  })));
  tables.set('name', writeName(p.names));
  if (p.gvarInfo) {
    tables.set('gvar', writeGvar({ ...p.gvarInfo, glyphs: p.glyphs.map(g => g.vars || null) }));
  }

  const changedMetrics = p.dirtyCaches || glyphsChanged || p.glyphs.some(g => g.edited);
  Object.entries(p.raw).forEach(([tag, bytes]) => {
    if (dropHinting && HINTING.includes(tag)) return;
    if (changedMetrics && CACHES.includes(tag)) return;
    if (glyphsChanged && (tag === 'vhea' || tag === 'vmtx' || tag === 'VVAR')) return;
    if (tag === 'HVAR' && p.gvarInfo) return; // rebuilt from the outlines below
    tables.set(tag, bytes);
  });
  if (dropHinting && tables.has('gasp')) tables.delete('gasp');
  // vertical metrics of an East Asian font, from the glyphs as they are now
  if (isVerticalFont(p) && (changedMetrics || !tables.has('vhea'))) {
    const { vhea, vmtx } = writeVertical(p, bounds);
    tables.set('vhea', vhea); tables.set('vmtx', vmtx);
    tables.delete('VVAR');
  }
  // colour layers and palettes drawn in the Studio
  const color = writeColorTables(p, { flat: forStorage }); // gradients are kept in the source data
  if (color) { tables.set('COLR', color.COLR); tables.set('CPAL', color.CPAL); }
  // advance widths of a variable font, from the outlines as they are now
  if (p.gvarInfo && tables.has('fvar')) { const hvar = buildHvar(p); if (hvar) tables.set('HVAR', hvar); }
  const keepSource = forStorage && hasSourceData(p);
  if (p.rules?.length || p.anchors?.length || keepSource || hasUserLayout(p)) {
    if (forStorage) tables.set(RULES_TAG, encodeRules(p.rules || [], p.anchors || [], keepSource ? encodeSourceData(p) : null));
    else if (hasUserLayout(p)) {
      const joined = withRules(p, { GSUB: tables.get('GSUB') || null, GPOS: tables.get('GPOS') || null, GDEF: tables.get('GDEF') || null });
      ['GSUB', 'GPOS', 'GDEF'].forEach(t => { if (joined[t]) tables.set(t, joined[t]); });
    }
  }
  return writeSfnt(tables, 0x00010000);
};

// A cmap format 14 subtable refers to glyph ids; it stays valid while ids don't move, which is
// always true here (glyphs are only appended), so it can be kept as it is.
const filterUvs = (uvs) => uvs;
