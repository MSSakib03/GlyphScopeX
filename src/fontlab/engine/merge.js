// Joining two fonts: characters from a second font are added to a first one (say, Latin from one
// font into a Bangla font), with their shaping and positioning rules, scaled and placed to fit.

import { readSfnt, writeSfnt } from './sfnt';
import { openProject, compileProject, isVariable, uniName, inkBounds } from './project';
import { transformContours } from './outline';
import { setOS2, renameFamily } from './edits';
import { unicodeRangeWords, codePageWords } from './unicodeRanges';
import { mergeLayout, mergeGdef, kernToGpos, INDIC_TAGS } from './layoutMerge';
import { readLayoutSummary } from './layout';
import { scriptOf } from '../../utils/scriptRuns';

/** Script tags a font's GSUB and GPOS use, for a 'kern' table turned into GPOS. */
const scriptTagsOf = (raw) => {
  const tags = new Set(['DFLT', 'latn']);
  ['GSUB', 'GPOS'].forEach(t => { if (raw[t]) readLayoutSummary(raw[t]).scripts.forEach(s => tags.add(s.tag)); });
  return [...tags];
};

/** A font whose kerning is only in the old 'kern' table gets it as GPOS, which every shaper reads. */
const kernAsGpos = (raw) => {
  if (!raw.kern || raw.GPOS) return raw;
  const gpos = kernToGpos(raw.kern, scriptTagsOf(raw));
  if (!gpos) return raw;
  const { kern, ...rest } = raw; // eslint-disable-line no-unused-vars
  return { ...rest, GPOS: gpos };
};

/** The same for a font file (before it is subset, so the pairs travel with the glyphs). */
export const kernAsGposFile = (buffer) => {
  const { tables, flavor } = readSfnt(buffer);
  if (!tables.has('kern') || tables.has('GPOS')) return buffer;
  const raw = Object.fromEntries(tables);
  const gpos = kernToGpos(raw.kern, scriptTagsOf(raw));
  if (!gpos) return buffer;
  tables.delete('kern'); tables.set('GPOS', gpos);
  return writeSfnt(tables, flavor);
};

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

/** The scale that makes the second font's capitals or x-height as tall as the first's. */
export const matchScale = (a, b, match) => {
  const em = a.upm / b.upm;
  // OS/2 gives the heights; older fonts leave them out, so measure H or x instead
  const height = (p, key, cp) => {
    if (p.os2[key]) return p.os2[key];
    const gid = p.glyphs.findIndex(g => g.unicodes.includes(cp));
    return gid > 0 ? inkBounds(p, gid)?.yMax || 0 : 0;
  };
  const ha = match === 'cap' ? height(a, 'sCapHeight', 0x48) : match === 'x' ? height(a, 'sxHeight', 0x78) : 0;
  const hb = match === 'cap' ? height(b, 'sCapHeight', 0x48) : match === 'x' ? height(b, 'sxHeight', 0x78) : 0;
  return ha && hb ? ha / (hb * em) : 1;
};

/**
 * Join fonts. The first font keeps its names, metrics, hinting and shaping; the chosen characters
 * of the second come with everything their shaping needs (ligatures, alternates, kerning, marks).
 * @param {object} a            the first font as a project
 * @param {ArrayBuffer} bBuffer the second font's file
 * @param {object} opts
 * @param {number[]} opts.take      code points to take from the second font (where both have one, its drawing wins)
 * @param {number} [opts.scale]     size against the first font's em (1 = same em size)
 * @param {number} [opts.dy]        raise (+) or lower (−) the taken glyphs, in the first font's units
 * @param {string} [opts.family]    a new family name
 * @param {Function} opts.parseCff  reads CFF outlines
 * @param {Function} opts.subsetFont HarfBuzz subsetting
 */
export const mergeFonts = async (a, bBuffer, { take, scale = 1, dy = 0, family = '', parseCff, subsetFont }) => {
  if (isVariable(a)) throw new Error('Make a static font from the variable one first (in its Axes view).');
  const bFull = await openProject(bBuffer, { parseCff });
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
  const sub = await subsetFont(kernAsGposFile(compileProject(bFull)), { unicodes, glyphIds: [0], dropHinting: true });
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
    // the parts carry the raise, so a component's own offset is only scaled
    components: (g.components || []).map(c => ({ ...c, glyph: c.glyph + go, dx: Math.round(c.dx * k), dy: Math.round(c.dy * k) })),
    advance: Math.round(g.advance * k),
    instructions: null, vars: null, edited: true, lsbDelta: 0,
    removed: i === 0 ? true : g.removed,
    unicodes: i === 0 ? [] : g.unicodes,
  }));

  // layout
  const rawA = kernAsGpos(a.raw);
  const gdef = mergeGdef(rawA.GDEF || null, b.raw.GDEF || null, go);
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
  project = setOS2(project, { ulUnicodeRange: unicodeRangeWords(cps), ulCodePageRange: codePageWords(cps, a.os2.ulCodePageRange) });
  if (family.trim()) {
    const style = (a.names.find(r => r.nameID === 17)?.value) || (a.names.find(r => r.nameID === 2)?.value) || 'Regular';
    project = renameFamily(project, family.trim(), style);
  }
  const replaced = glyphsA.filter((g, i) => g !== a.glyphs[i]).length;
  return { project, report: { added: glyphsB.length - 1, characters: taken.size, replaced, scale: k, controls, bothComplex: bComplex && aComplex } };
};
