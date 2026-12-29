// Joining two fonts: characters from a second font are added to a first one (say, Latin from one
// font into a Bangla font), with their shaping and positioning rules, scaled and placed to fit.

import { openProject, compileProject, isVariable, uniName, inkBounds, withoutDamaged } from './project';
import { transformContours } from './outline';
import { readyForFont } from './layerOps';
import { setOS2, setNames, renameFamily } from './edits';
import { getName } from './tables/name';
import { unicodeRangeWords, codePageWords } from './unicodeRanges';
import { mergeLayout, mergeGdef, placedMarks, kernAsGpos, kernAsGposFile, kernsHebrew, rightToLeftPairs, INDIC_TAGS } from './layoutMerge';
import { charClasses } from './gdef';
import { markReach } from './anchors';
import { colorGlyphs } from './colorGradients';
import { scriptOf } from '../../utils/scriptRuns';

export { kernAsGposFile };

// --- what to take ---------------------------------------------------------------------------
/** Characters that shaping rules of Indic and other complex scripts use: ZWNJ, ZWJ, dotted circle, dandas, NBSP. */
export const SHAPING_CONTROLS = [0x200C, 0x200D, 0x25CC, 0x0964, 0x0965, 0x00A0];
// scripts whose shaping uses those characters (the dotted circle and dandas above all)
const INDIC = new Set(['Devanagari', 'Bengali', 'Gurmukhi', 'Gujarati', 'Oriya', 'Tamil', 'Telugu', 'Kannada', 'Malayalam', 'Sinhala', 'Tibetan', 'Myanmar', 'Khmer', 'Thai', 'Lao', 'Javanese', 'Balinese', 'Sundanese', 'Chakma', 'TaiTham']);
const isComplex = (cp) => INDIC.has(scriptOf(String.fromCodePoint(cp))?.name);

const GROUPS = [
  { id: 'latin', label: 'Latin letters', test: (ch) => scriptOf(ch)?.name === 'Latin' },
  { id: 'digits', label: 'Digits 0–9', test: (ch) => /[0-9]/.test(ch) },
  { id: 'common', label: 'Punctuation, spaces and symbols', test: (ch) => !scriptOf(ch) && !/\p{M}/u.test(ch) },
  { id: 'marks', label: 'Combining marks', test: (ch) => !scriptOf(ch) && /\p{M}/u.test(ch) },
];
/** Characters of the second font in groups: by script, digits, punctuation and symbols. */
export const groupCharacters = (a, b) => {
  const inA = new Set(a.glyphs.flatMap(g => (g.removed ? [] : g.unicodes)));
  const groups = new Map();
  b.glyphs.forEach(g => g.unicodes.forEach(cp => {
    const ch = String.fromCodePoint(cp);
    const fixed = GROUPS.find(gr => gr.test(ch));
    const id = fixed ? fixed.id : scriptOf(ch)?.name || 'other';
    const label = fixed ? fixed.label : id === 'other' ? 'Other characters' : `${id} letters`;
    if (!groups.has(id)) groups.set(id, { id, label, cps: [], shared: [] });
    const gr = groups.get(id);
    gr.cps.push(cp);
    if (inA.has(cp)) gr.shared.push(cp);
  }));
  const order = ['latin', 'digits', 'common', 'marks'];
  return [...groups.values()].map(g => ({ ...g, cps: g.cps.sort((x, y) => x - y), shared: g.shared.sort((x, y) => x - y) }))
    .sort((x, y) => (order.indexOf(x.id) + 1 || 99) - (order.indexOf(y.id) + 1 || 99) || x.label.localeCompare(y.label));
};

/** A font's capital ('cap') or small letter ('x') height, 0 when it has none: OS/2 gives it, older fonts leave it out, so H or x is measured. */
export const matchHeight = (p, match) => {
  const [key, cp] = { cap: ['sCapHeight', 0x48], x: ['sxHeight', 0x78] }[match] || [];
  if (!key) return 0;
  if (p.os2[key]) return p.os2[key];
  const gid = p.glyphs.findIndex(g => g.unicodes.includes(cp));
  return gid > 0 ? inkBounds(p, gid)?.yMax || 0 : 0;
};
/** The scale that makes the second font's capitals or x-height as tall as the first's (1 when either has no such height). */
export const matchScale = (a, b, match) => {
  const ha = matchHeight(a, match); const hb = matchHeight(b, match);
  return ha && hb ? ha / (hb * (a.upm / b.upm)) : 1;
};

// how much a font lets its file be put into documents, the strictest last: installable, editable, print and preview, not at all
const embedding = (fsType) => (!(fsType & 0xE) ? 0 : fsType & 8 ? 1 : fsType & 4 ? 2 : 3);
/** The notices of two fonts in one file: both copyrights, trademarks and licences, and the stricter embedding rights. */
const joinNotices = (a, b) => {
  const both = (id, between) => { const [x, y] = [a, b].map(p => (getName(p.names, id) || '').trim()); return !y || x.includes(y) ? null : x ? `${x}${between}${y}` : y; };
  const names = Object.fromEntries(Object.entries({ 0: both(0, '; '), 7: both(7, '; '), 13: both(13, '\n\n'), 14: getName(a.names, 14)?.trim() ? null : getName(b.names, 14)?.trim() }).filter(([, v]) => v));
  const [x, y] = [a.os2.fsType || 0, b.os2.fsType || 0];
  return { names, fsType: (embedding(y) > embedding(x) ? y & 0xE : x & 0xE) | ((x | y) & 0x300) }; // no cutting down, pictures only: from either
};

/**
 * Join fonts. The first font keeps its names, metrics, hinting and shaping; the chosen characters
 * of the second come with everything their shaping needs (ligatures, alternates, kerning, marks).
 * @param {object} first        the first font as a project
 * @param {ArrayBuffer} bBuffer the second font's file
 * @param {object} opts
 * @param {number[]} opts.take      code points to take from the second font (where both have one, its drawing wins)
 * @param {number} [opts.scale]     size against the first font's em (1 = same em size)
 * @param {number} [opts.dy]        raise (+) or lower (−) the taken glyphs, in the first font's units
 * @param {string} [opts.family]    a new family name
 * @param {Function} opts.parseCff  reads CFF outlines
 * @param {Function} opts.subsetFont HarfBuzz subsetting
 * @returns {Promise<{ project, report }>}  report.colours: taken glyphs whose colours stayed behind; report.taller: the font's clipping limits were raised to the taken glyphs; report.notices: names (0 copyright, 13 licence…) that say what the second font's say too; report.stricter: embedding rights are the second font's
 */
export const mergeFonts = async (first, bBuffer, { take, scale = 1, dy = 0, family = '', parseCff, subsetFont }) => {
  const a = withoutDamaged(first);
  if (isVariable(a)) throw new Error('Make a static font from the variable one first (in its Axes view).');
  const bFull = withoutDamaged(await openProject(bBuffer, { parseCff }));
  if (isVariable(bFull)) throw new Error('The second font is variable. Make a static font from it first (in its Axes view).');
  if (!take.length) throw new Error('Pick some characters to take.');

  // Joiners, the dotted circle and dandas take part in the shaping rules of scripts like Bangla,
  // so they go with the font whose rules shape that script.
  const inA = new Set(a.glyphs.flatMap(g => (g.removed ? [] : g.unicodes)));
  const inB = new Set(bFull.glyphs.flatMap(g => g.unicodes));
  const takeSet = new Set(take);
  const bComplex = take.some(isComplex);
  const aComplex = [...inA].some(cp => isComplex(cp) && !takeSet.has(cp));
  let controls = 'none';
  if (bComplex && !aComplex) { SHAPING_CONTROLS.forEach(cp => { if (inB.has(cp)) takeSet.add(cp); }); controls = 'second'; }
  else if (aComplex) { SHAPING_CONTROLS.forEach(cp => { if (inA.has(cp)) takeSet.delete(cp); }); controls = 'first'; }
  const unicodes = [...takeSet].filter(cp => inB.has(cp));
  if (!unicodes.length) throw new Error('The second font has none of the picked characters.');

  // the second font cut down to what is taken, with the glyphs its shaping reaches
  // (rebuilt first: some fonts carry several character maps that disagree, and HarfBuzz may read the wrong one)
  await readyForFont(bFull);
  const sub = await subsetFont(kernAsGposFile(compileProject(bFull)), { unicodes, glyphIds: [0], dropHinting: true, split: false }); // just the picked characters: the others are the first font's
  const b = await openProject(sub, { parseCff });
  const go = a.glyphs.length;
  if (go + b.glyphs.length > 0xFFFF) throw new Error('The joined font would have more than 65,535 glyphs.');
  const k = (a.upm / b.upm) * scale;
  const m = [k, 0, 0, k, 0, dy];

  const taken = new Set(b.glyphs.flatMap(g => g.unicodes));
  const names = new Set(a.glyphs.map(g => g.name));
  const unique = (name) => { let n = name; let i = 1; while (names.has(n)) n = `${name}.${i === 1 ? 'b' : `b${i}`}`, i++; names.add(n); return n; };
  const glyphsA = a.glyphs.map(g => (g.unicodes.some(cp => taken.has(cp)) ? { ...g, unicodes: g.unicodes.filter(cp => !taken.has(cp)), edited: true } : g));
  const glyphsB = b.glyphs.map((g, i) => ({
    ...g,
    name: unique(i === 0 ? '.notdef.b' : g.name || (g.unicodes.length ? uniName(g.unicodes[0]) : `glyph${i}`)),
    contours: transformContours(g.contours, m).map(c => c.map(p => ({ ...p, x: Math.round(p.x), y: Math.round(p.y) }))),
    // the parts carry the raise, so a component's own offset takes back what its scale or turn makes of it
    components: (g.components || []).map(c => ({ ...c, glyph: c.glyph + go, dx: Math.round(c.dx * k - c.c * dy), dy: Math.round(c.dy * k + dy * (1 - c.d)) })),
    advance: Math.round(g.advance * k),
    instructions: null, vars: null, vorg: undefined, edited: true, lsbDelta: 0,
    removed: i === 0 ? true : g.removed,
    unicodes: i === 0 ? [] : g.unicodes,
    ...(g.meta?.colorLayers && { meta: { ...g.meta, colorLayers: undefined } }), // (its palette is not the first font's)
  }));

  // layout
  const rawA = !a.raw.kern ? a.raw : kernAsGpos(a.raw, rightToLeftPairs(a.glyphs), kernsHebrew(a.raw.kern, new Map(a.glyphs.flatMap((g, i) => (g.removed ? [] : g.unicodes.map(cp => [cp, i]))))) ? ['hebr'] : []);
  const guessed = [[a, rawA.GPOS], [b, b.raw.GPOS]].map(([p, gpos]) => () => { const m = charClasses(p); placedMarks(gpos).forEach(g => m.set(g, 3)); return m; });
  const gdef = mergeGdef(rawA.GDEF || null, b.raw.GDEF || null, go, k, guessed);
  // who draws each Indic script's letters in the joined font
  const owners = {};
  INDIC_TAGS.forEach(([, , name]) => { if (unicodes.some(cp => scriptOf(String.fromCodePoint(cp))?.name === name)) owners[name] = 'b'; });
  const opts = { glyphOffset: go, scale: k, markClassOffset: gdef.markClassOffset, markSetOffset: gdef.markSetOffset, owners };
  const raw = { ...rawA };
  ['GSUB', 'GPOS'].forEach(t => { const merged = mergeLayout(t, rawA[t] || null, b.raw[t] || null, opts); if (merged) raw[t] = merged; else delete raw[t]; });
  if (gdef.bytes) raw.GDEF = gdef.bytes; else delete raw.GDEF;
  delete raw.kern; delete raw.DSIG; delete raw.hdmx; delete raw.LTSH; delete raw.VDMX;

  let project = { ...a, glyphs: [...glyphsA, ...glyphsB], raw };
  const cps = new Set(project.glyphs.flatMap(g => g.unicodes));
  // Windows cuts off what is above or below these; a mark counts where it stands on its letter too
  const inkOf = (i) => inkBounds(project, i, boxes); const boxes = new Map();
  const ink = [...glyphsB.map((g, i) => (g.removed ? null : inkOf(go + i))).filter(Boolean), ...markReach(project, inkOf).filter(m => m.gid >= go)];
  const usWinAscent = Math.max(a.os2.usWinAscent, ...ink.map(b2 => Math.ceil(b2.yMax))); const usWinDescent = Math.max(a.os2.usWinDescent, ...ink.map(b2 => Math.ceil(-b2.yMin)));
  project = setOS2(project, { usWinAscent, usWinDescent, ulUnicodeRange: unicodeRangeWords(cps).map((w, i) => (w | (a.os2.ulUnicodeRange?.[i] || 0)) >>> 0), ulCodePageRange: codePageWords(cps, a.os2.ulCodePageRange) });
  const notices = joinNotices(a, bFull); const stricter = notices.fsType !== (a.os2.fsType || 0);
  project = setNames(setOS2(project, { fsType: notices.fsType }), notices.names);
  if (family.trim()) {
    const style = (a.names.find(r => r.nameID === 17)?.value) || (a.names.find(r => r.nameID === 2)?.value) || 'Regular';
    project = renameFamily(project, family.trim(), style);
  }
  const replaced = glyphsA.filter((g, i) => g !== a.glyphs[i]).length;
  const inColour = b.raw.COLR ? colorGlyphs(b.raw.COLR) : new Set();
  const colours = b.glyphs.filter((g, i) => g.unicodes.length && (inColour.has(i) || g.meta?.colorLayers)).length;
  return { project, report: { added: glyphsB.length - 1, characters: taken.size, replaced, scale: k, controls, bothComplex: bComplex && aComplex, colours, taller: usWinAscent > a.os2.usWinAscent || usWinDescent > a.os2.usWinDescent, notices: Object.keys(notices.names).map(Number), stricter } };
};
