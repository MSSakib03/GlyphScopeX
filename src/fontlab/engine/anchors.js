// Mark positioning (GPOS mark-to-base and mark-to-mark): where vowel signs, chandrabindu,
// hasanta and other marks sit on each letter.
//
// A project keeps its anchors as plain data, by glyph name, in groups ("classes"):
//   { id, name, kind: 'base' | 'mark', marks: { [glyph]: [x, y] }, bases: { [glyph]: [x, y] } }
// kind 'base' attaches marks to letters (mark-to-base); kind 'mark' attaches marks to other
// marks (mark-to-mark), so `bases` then holds marks. A mark is drawn where its own anchor meets
// the anchor of the glyph before it. Each group becomes one lookup that comes after the font's
// own, so it wins for the pairs it covers and leaves every other pair as the font has it.

import { Writer } from './binary';
import { readLayout, readGdef } from './layoutMerge';
import { readCoverage, readClassDef } from './layout';
import { DAGESH_LEFT, SCRIPT_BY_ID, consonantsOf, extremeWords, scriptOf, scriptOfName } from './scripts';
import { charClasses } from './gdef';
import { addNamed, joinsPastMarks } from './joining';
import { inkBounds, resolveContours } from './project';
import { exactBounds } from './outline';
import { sourceOf } from './source';
import { SPOTS, SPOT_NAMES, archBefore, holdOf, seatOf, signForms, spotMarks, spotSigns } from './signSpots';
import { ACCENT_SPOTS, accentHold, accentMarks, accentOnMark, letterOf, spotFor } from './accentSpots';

/** Features the lookups go in: Indic shapers ask for abvm/blwm, others for mark/mkmk. */
export const ANCHOR_FEATURES = { base: ['abvm', 'blwm', 'mark'], mark: ['abvm', 'blwm', 'mkmk'] };

let nextClass = 1;
export const newAnchorClass = (name, kind = 'base') => ({ id: `a${Date.now().toString(36)}${(nextClass++).toString(36)}`, name, kind, marks: {}, bases: {} });

/** Bangla marks that sit above or below a letter, for the quick starts. */
export const BANGLA_MARKS = {
  above: ['\u0981'], // chandrabindu
  below: ['\u09C1', '\u09C2', '\u09C3', '\u09C4', '\u09CD', '\u09BC'], // u, uu, ri, rri, hasanta, nukta
};
/** Bangla letters (independent vowels, consonants, khanda ta, ড় ঢ় য়) as bases for the quick starts. */
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
export const BANGLA_BASES = [...range(0x985, 0x98C), 0x98F, 0x990, ...range(0x993, 0x9A8), ...range(0x9AA, 0x9B0), 0x9B2, ...range(0x9B6, 0x9B9), 0x9CE, 0x9DC, 0x9DD, 0x9DF]
  .map(cp => String.fromCodePoint(cp)).join('');

// Which side of the letter a mark goes on when it isn't drawn yet. Indic blocks share one layout
// (ISCII), so the below signs sit at the same offsets in each block.
const INDIC_BELOW = [0x3C, 0x41, 0x42, 0x43, 0x44, 0x4D, 0x62, 0x63];
// where a block differs from that: the viramas of the south stand above, some signs of single scripts below
const INDIC_ABOVE_TOO = new Set([0x0BCD, 0x0C4D, 0x0CCD, 0x0D3C, 0x0D4D]); const INDIC_BELOW_TOO = new Set([0x0952, 0x0956, 0x0957, 0x0A51, 0x0A75, 0x0C56, 0x0DD4, 0x0DD6]);
const DAGESH = 0x05BC;
const BELOW_SETS = [
  [0x0316, 0x0319], [0x031C, 0x0333], [0x0339, 0x033C], [0x0345, 0x0345], [0x0347, 0x0349], [0x034D, 0x034E], [0x0353, 0x0356], [0x0359, 0x035A], [0x035C, 0x035C], [0x035F, 0x035F], [0x0362, 0x0362], // combining marks
  [0x1AB5, 0x1ABA], [0x1ABD, 0x1ABD], [0x1ABF, 0x1AC0], [0x1DC2, 0x1DC2], [0x1DCA, 0x1DCA], [0x1DCF, 0x1DCF], [0x1DF9, 0x1DF9], [0x1DFD, 0x1DFD], [0x1DFF, 0x1DFF],
  [0x0591, 0x0591], [0x0596, 0x0596], [0x059B, 0x059B], [0x05A2, 0x05A7], [0x05AA, 0x05AA], [0x05B0, 0x05B8], [0x05BB, 0x05BB], [0x05BD, 0x05BD], [0x05C5, 0x05C5], [0x05C7, 0x05C7], // Hebrew
  [0x061A, 0x061A], [0x064D, 0x064D], [0x0650, 0x0650], [0x0655, 0x0656], [0x065C, 0x065C], [0x065F, 0x065F], [0x06E3, 0x06E3], [0x06EA, 0x06EA], [0x06ED, 0x06ED], [0x0899, 0x089B], [0x08CF, 0x08D3], [0x08E3, 0x08E3], [0x08E6, 0x08E6], [0x08E9, 0x08E9], [0x08ED, 0x08EF], [0x08F6, 0x08F6], [0x08F9, 0x08FA], // Arabic
  [0x0731, 0x0731], [0x0734, 0x0734], [0x0737, 0x0739], [0x073B, 0x073C], [0x073E, 0x073E], [0x0742, 0x0742], [0x0744, 0x0744], [0x0746, 0x0746], [0x0748, 0x0748], // Syriac
  [0x07A8, 0x07A9], [0x07F2, 0x07F2], [0x0859, 0x085B], // Thaana, N'Ko, Mandaic
  [0x0E38, 0x0E3A], [0x0EB8, 0x0EBA], [0x0EBC, 0x0EBC], // Thai, Lao
  [0x0F18, 0x0F19], [0x0F35, 0x0F35], [0x0F37, 0x0F37], [0x0F71, 0x0F71], [0x0F74, 0x0F75], [0x0F84, 0x0F84], [0x0F8D, 0x0FBC], [0x0FC6, 0x0FC6], // Tibetan, with its subjoined letters
  [0x102F, 0x1030], [0x1037, 0x1037], [0x103D, 0x103E], [0x1058, 0x1059], [0x105E, 0x1060], [0x1082, 0x1082], [0x108D, 0x108D], // Myanmar
  [0x1713, 0x1714], [0x1733, 0x1734], [0x1753, 0x1753], [0x1773, 0x1773], [0x17BB, 0x17BD], [0x1922, 0x1922], [0x193B, 0x193B], [0x1A18, 0x1A18], // Philippine scripts, Khmer, Limbu, Buginese
  [0x1A56, 0x1A56], [0x1A5B, 0x1A5E], [0x1A69, 0x1A6A], [0x1A6C, 0x1A6C], [0x1A7F, 0x1A7F], // Tai Tham
  [0x1B38, 0x1B3A], [0x1B6C, 0x1B6C], [0x1BA2, 0x1BA3], [0x1BA5, 0x1BA5], [0x1BAC, 0x1BAD], [0x1C37, 0x1C37], [0xA9B8, 0xA9B9], [0xA9BD, 0xA9BD], [0xAA2D, 0xAA2D], [0xAA32, 0xAA32], [0xAA35, 0xAA36], [0xAAB4, 0xAAB4], [0xABE8, 0xABE8], [0xABED, 0xABED], // Balinese, Sundanese, Lepcha, Javanese, Cham, Tai Viet, Meetei
  [0xA825, 0xA825], [0xA82C, 0xA82C], [0xA8C4, 0xA8C4], [0xA92B, 0xA92D], // Syloti Nagri, Saurashtra, Kayah Li
  [0x1103C, 0x11041], [0x110B3, 0x110B4], [0x110B9, 0x110BA], [0x1112A, 0x1112B], [0x11131, 0x11132], [0x111B6, 0x111BB], [0x111CA, 0x111CA], [0x1122F, 0x1122F], [0x112E3, 0x112E4], [0x1133C, 0x1133C], [0x11438, 0x1143D], [0x11442, 0x11442], [0x11446, 0x11446], [0x114B3, 0x114B8], [0x114C2, 0x114C3], [0x115B2, 0x115B5], [0x115BF, 0x115C0],
  [0x11633, 0x11638], [0x1163F, 0x1163F], [0x116B0, 0x116B1], [0x116B7, 0x116B7], [0x11724, 0x11725], [0x1182F, 0x11832], [0x11839, 0x1183A], [0x11F36, 0x11F3A], // Brahmi, Kaithi, Chakma, Sharada, Khojki, Khudawadi, Grantha, Newa, Tirhuta, Siddham, Modi, Takri, Ahom, Dogra, Kawi
];

/**
 * Whether a mark sits above or below: from its drawing when it has one (its middle against
 * half the x-height), else from the tables above.
 * @returns {'above'|'below'}
 */
export const markSide = (p, gid) => {
  const g = p.glyphs[gid];
  const pts = (g?.contours || []).flat();
  if (pts.length) {
    const ys = pts.map(pt => pt.y);
    const mid = (Math.min(...ys) + Math.max(...ys)) / 2;
    return mid < (p.os2?.sxHeight || p.upm * 0.5) / 2 ? 'below' : 'above';
  }
  const cp = g?.unicodes?.[0];
  if (cp === undefined) return 'above';
  if (INDIC_BELOW_TOO.has(cp)) return 'below';
  if (cp >= 0x0900 && cp <= 0x0DFF && INDIC_BELOW.includes(cp & 0x7F)) return INDIC_ABOVE_TOO.has(cp) ? 'above' : 'below';
  return BELOW_SETS.some(([a, b]) => cp >= a && cp <= b) ? 'below' : 'above';
};

/**
 * Marks and letters of one script, for a quick start: { above: names[], below: names[], inside: names[], bases: names[] }
 * (inside: the Hebrew dagesh).
 * Marks are combining characters of the script (or shared marks for Latin, Greek and Cyrillic);
 * letters are its encoded letters that aren't marks, and the glyphs made from them (joining forms,
 * conjuncts). Forms without a width of their own (below forms, a reph) count as marks.
 */
const CLUSTER_MARK = { below: 'below', reph: 'above', kinzi: 'above' };
export const scriptMarksAndBases = (p, scriptId) => {
  const above = []; const below = []; const inside = []; const bases = [];
  const sharedMarks = ['Latn', 'Grek', 'Cyrl'].includes(scriptId);
  p.glyphs.forEach((g, gid) => {
    if (g.removed) return;
    if (!g.unicodes.length) {
      if (gid === 0 || scriptOfName(g.name) !== scriptId) return;
      const suffix = g.name.split('.').slice(1).pop(); const side = CLUSTER_MARK[suffix];
      if (side && !g.advance) (side === 'below' ? below : above).push(g.name);
      else if (suffix !== 'half' && g.advance) bases.push(g.name);
      return;
    }
    const cp = g.unicodes[0]; const ch = String.fromCodePoint(cp);
    const sc = scriptOf(cp);
    if (/[\p{Mn}\p{Me}]/u.test(ch)) { if (sc === scriptId || (sharedMarks && (sc === 'Zinh' || sc === 'Zyyy'))) (cp === DAGESH ? inside : markSide(p, gid) === 'below' ? below : above).push(g.name); }
    // vowel signs with a width of their own (ा া) carry marks like letters do
    else if (sc === scriptId && /[\p{L}\p{Mc}]/u.test(ch)) bases.push(g.name);
  });
  return { above, below, inside, bases };
};

const round = (v) => Math.round(Number(v) || 0);

// ---------------------------------------------------------------------------
// Reading the anchors already in a font
// ---------------------------------------------------------------------------

const anchorAt = (v, p) => [v.getInt16(p + 2), v.getInt16(p + 4)];

/**
 * Every mark-to-base and mark-to-mark attachment in a GPOS table.
 * @returns {{ kind: 'base'|'mark', lookup: number, marks: Map<number, { cls: number, at: number[] }>, bases: Map<number, (number[]|null)[]> }[]}
 */
export const readFontAnchors = (gpos) => {
  const out = [];
  if (!gpos) return out;
  const L = readLayout(gpos, 'GPOS');
  const v = new DataView(gpos.buffer, gpos.byteOffset, gpos.byteLength);
  const u16 = (p) => v.getUint16(p);
  L.lookups.forEach((look, li) => {
    if (look.type !== 4 && look.type !== 6) return;
    look.subtables.forEach((p, si) => {
      if (u16(p) !== 1) return;
      const markCov = readCoverage(gpos, p + u16(p + 2));
      const baseCov = readCoverage(gpos, p + u16(p + 4));
      const cc = u16(p + 6);
      const ma = p + u16(p + 8); const ba = p + u16(p + 10);
      const marks = new Map();
      markCov.forEach((g, i) => { if (i >= u16(ma)) return; const off = u16(ma + 4 + i * 4); if (off) marks.set(g, { cls: u16(ma + 2 + i * 4), at: anchorAt(v, ma + off) }); });
      const bases = new Map();
      baseCov.forEach((g, i) => {
        if (i >= u16(ba)) return;
        const list = [];
        for (let c = 0; c < cc; c++) { const off = u16(ba + 2 + (i * cc + c) * 2); list.push(off ? anchorAt(v, ba + off) : null); }
        bases.set(g, list);
      });
      out.push({ kind: look.type === 4 ? 'base' : 'mark', lookup: li, sub: si, classCount: cc, flag: look.flag, marks, bases });
    });
  });
  return out;
};

/**
 * The same for marks on ligatures (type 5): `bases` holds one list for each ligature, the places of
 * its first letter for each class, then those of the second, and so on.
 */
export const readLigAnchors = (gpos) => {
  const out = []; if (!gpos) return out;
  const v = new DataView(gpos.buffer, gpos.byteOffset, gpos.byteLength); const u16 = (q) => v.getUint16(q);
  readLayout(gpos, 'GPOS').lookups.forEach((look, li) => look.type === 5 && look.subtables.forEach((p, si) => {
    if (u16(p) !== 1) return;
    const cc = u16(p + 6); const ma = p + u16(p + 8); const la = p + u16(p + 10); const marks = new Map(); const bases = new Map();
    readCoverage(gpos, p + u16(p + 2)).forEach((g, i) => { const off = i < u16(ma) && u16(ma + 4 + i * 4); if (off) marks.set(g, { cls: u16(ma + 2 + i * 4), at: anchorAt(v, ma + off) }); });
    readCoverage(gpos, p + u16(p + 4)).forEach((g, i) => {
      if (i >= u16(la)) return;
      const lig = la + u16(la + 2 + i * 2); bases.set(g, Array.from({ length: u16(lig) * cc }, (_, k) => { const off = u16(lig + 2 + k * 2); return off ? anchorAt(v, lig + off) : null; }));
    });
    out.push({ kind: 'lig', lookup: li, sub: si, classCount: cc, flag: look.flag, marks, bases });
  }));
  return out;
};

/**
 * Where the font itself puts `mark` on `base` (as in a shaper: the last lookup that has both wins, by its first subtable that does).
 * @returns {{ base: number[], mark: number[], kind: 'base'|'mark' }|null}
 */
export const fontPlacement = (found, baseGid, markGid) => {
  let hit = null; let from = null;
  found.forEach(s => {
    const m = s.marks.get(markGid); const b = s.bases.get(baseGid);
    if (m && b && b[m.cls] && (!hit || s.lookup !== from)) { hit = { base: b[m.cls], mark: m.at, kind: s.kind }; from = s.lookup; }
  });
  return hit;
};

/**
 * The font's own anchors as project groups (one per mark class of each lookup), for editing.
 * Glyph names come from the project.
 */
const ownAnchors = new WeakMap(); const anchorsOf = (p) => { if (!ownAnchors.has(p.raw.GPOS)) { let l = []; try { l = anchorsFromFont(p); } catch { /* a damaged table */ } ownAnchors.set(p.raw.GPOS, l); } return ownAnchors.get(p.raw.GPOS); };
export const anchorsFromFont = (p) => {
  const found = readFontAnchors(p.raw.GPOS);
  const name = (g) => p.glyphs[g]?.name;
  const groups = new Map();
  found.forEach(s => {
    s.marks.forEach(({ cls, at }, g) => {
      const key = `${s.kind}:${s.lookup}:${cls}`;
      if (!groups.has(key)) groups.set(key, { kind: s.kind, lookup: s.lookup, cls, marks: {}, bases: {} });
      if (name(g)) groups.get(key).marks[name(g)] = at;
    });
    s.bases.forEach((list, g) => list.forEach((at, cls) => {
      const key = `${s.kind}:${s.lookup}:${cls}`;
      if (at && groups.has(key) && name(g)) groups.get(key).bases[name(g)] = at;
    }));
  });
  const classes = [...groups.values()].filter(c => Object.keys(c.marks).length && Object.keys(c.bases).length);
  return classes.map((c, i) => ({ ...newAnchorClass(`${c.kind === 'base' ? 'Font' : 'Font mark-on-mark'} ${i + 1}`, c.kind), marks: c.marks, bases: c.bases }));
};

// ---------------------------------------------------------------------------
// Editing
// ---------------------------------------------------------------------------

const withClass = (p, id, fn) => ({ ...p, anchors: (p.anchors || []).map(c => (c.id === id ? fn(c) : c)) });
export const addAnchorClass = (p, cls) => ({ ...p, anchors: [...(p.anchors || []), cls] });
export const removeAnchorClass = (p, id) => ({ ...p, anchors: (p.anchors || []).filter(c => c.id !== id) });
export const renameAnchorClass = (p, id, name) => withClass(p, id, c => ({ ...c, name }));
/** Set (or with `at` null, remove) the anchor of glyphs in a group, as 'marks' or 'bases'. */
export const setAnchors = (p, id, role, entries, { auto = false } = {}) => withClass(p, id, c => {
  const next = { ...c[role] };
  entries.forEach(([name, at]) => { if (at) next[name] = [round(at[0]), round(at[1])]; else delete next[name]; });
  // in a group that follows the outlines, a point set by hand stays where it was put
  const own = c.auto && !auto ? { own: { ...(c.own || {}), [role]: [...new Set([...(c.own?.[role] || []), ...entries.map(([n]) => n)])] } } : {};
  return { ...c, [role]: next, ...own };
});

/**
 * The same place on many bases: `ref` is a base whose anchor is set; each other base gets its
 * anchor at the same distance from its ink (centre for x; top for marks above the x-height, the
 * bottom otherwise), so a mark sits the same way on narrow and wide letters.
 */
export const spreadAnchor = (p, id, refName, names, inkOf) => {
  const c = (p.anchors || []).find(x => x.id === id);
  const at = c?.bases[refName];
  const ref = inkOf(refName);
  if (!at || !ref) return p;
  const above = at[1] > (ref.yMin + ref.yMax) / 2;
  const dx = at[0] - (ref.xMin + ref.xMax) / 2;
  const dy = above ? at[1] - ref.yMax : at[1] - ref.yMin;
  const entries = names.filter(n => n !== refName).map(n => {
    const b = inkOf(n);
    if (!b) return null;
    return [n, [(b.xMin + b.xMax) / 2 + dx, (above ? b.yMax : b.yMin) + dy]];
  }).filter(Boolean);
  return setAnchors(p, id, 'bases', entries);
};

/** How far the letters of a font lean, across for each unit up. */
export const leanOf = (p) => { const deg = sourceOf(p).settings?.slant ?? -(p.post?.italicAngle || 0); return Math.abs(deg) >= 1 ? Math.tan((deg * Math.PI) / 180) : 0; };
const stood = new WeakMap(); // outline → stood upright
const standing = (cs, tan) => { if (!tan) return cs; const had = stood.get(cs); if (had?.tan === tan) return had.made; const made = cs.map(c => c.map(q => ({ ...q, x: q.x - tan * q.y }))); stood.set(cs, { tan, made }); return made; };
/**
 * Every anchor of a group placed from the outlines: marks above attach at the bottom centre of
 * their ink to the top centre of each letter (a small gap between), marks below the other way
 * round, a dagesh to the middle of the letter. In a font that leans the places are worked out on the letters and marks
 * stood upright, and lean with them: so they are where those of the upright font went when it was slanted. Glyphs not drawn yet get the centre of their width at the cap height or the baseline.
 * @param {(name: string) => ({xMin, yMin, xMax, yMax}|null)} inkOf
 */
export const autoPlaceAnchors = (p, id, inked, { only = null, side = null } = {}) => {
  const c = (p.anchors || []).find(x => x.id === id);
  if (!c) return p;
  const gid = new Map(); p.glyphs.forEach((g, i) => { if (!g.removed && !gid.has(g.name)) gid.set(g.name, i); });
  const tan = leanOf(p); const drawn = (n) => standing(resolveContours(p, gid.get(n)), tan);
  const marks = Object.keys(c.marks);
  const sides = marks.map(n => (gid.has(n) ? markSide(p, gid.get(n)) : 'above'));
  const inkOf = !tan ? inked : (n) => (gid.has(n) ? exactBounds(drawn(n)) : null);
  const inside = (side || c.auto?.side) === 'inside';
  const below = side ? side === 'below' : sides.filter(x => x === 'below').length > sides.length / 2;
  const gap = Math.round(p.upm * 0.02);
  const top = p.os2?.sCapHeight || Math.round(p.upm * 0.7);
  const wide = (b) => (b ? b.xMax - b.xMin : 0); const shin = p.glyphs.find(g => !g.removed && g.unicodes.includes(0x05E9));
  const spot = c.auto?.place; const how = spot && spotWays(p, c, marks.map(n => (gid.has(n) ? drawn(n) : [])).find(cs => cs.length));
  const accents = c.auto && !inside && c.auto.scripts.some(id => EUROPE.includes(id)) && accentPlaces(p, c, below, gid, marks);
  const place = (n, role) => { if (accents && inkOf(n)) return [n, accents(n, role)]; const [, [x, y]] = upright(n, role); return [n, [x + tan * y, y]]; };
  const upright = (n, role) => {
    const b = inkOf(n);
    const g = p.glyphs[gid.get(n)];
    if (inside) {
      if (!b) return [n, [Math.round((g?.advance || 0) / 2), role === 'bases' ? Math.round(top / 2) : 0]];
      const left = role === 'bases' && g.unicodes.some(cp => DAGESH_LEFT.has(cp));
      return [n, [Math.round(left ? b.xMin - gap - Math.max(...marks.map(m => wide(inkOf(m)))) / 2 : (b.xMin + b.xMax) / 2), Math.round((b.yMin + b.yMax) / 2)]];
    }
    if (!b) return [n, [Math.round((g?.advance || 0) / 2), role === 'bases' ? (below ? 0 : top) : 0]];
    if (spot) return [n, role === 'marks' ? holdOf(spot, drawn(n)) : seatOf(spot, drawn(n), how)];
    let x = Math.round((b.xMin + b.xMax) / 2);
    // the shin dot stands over the right arm of its letter, the sin dot over the left one
    const arm = role === 'marks' && shin ? (g.unicodes.includes(0x05C1) ? 1 : g.unicodes.includes(0x05C2) ? -1 : 0) : 0;
    if (arm) x -= Math.round((arm * Math.max(0, wide(inkOf(shin.name)) - wide(b))) / 2);
    // a letter offers its top (or bottom); a mark hangs from its bottom (or sits from its top)
    if (role === 'bases') return [n, [x, below ? Math.round(b.yMin - gap) : Math.round(b.yMax + gap)]];
    return [n, [x, below ? Math.round(b.yMax) : Math.round(b.yMin)]];
  };
  const names = (role) => Object.keys(c[role]).filter(n => (!only || only.has(n)) && !(only || side ? c.own?.[role]?.includes(n) : false));
  let q = setAnchors(p, id, 'marks', names('marks').map(n => place(n, 'marks')), { auto: true });
  q = setAnchors(q, id, 'bases', names('bases').map(n => place(n, 'bases')), { auto: true });
  return q;
};

/** The outlines of a font's glyphs, each put together once for all the groups, and its characters. */
const drawings = new WeakMap();
const drawnOnce = (p) => {
  if (!drawings.has(p.glyphs)) { const codes = new Map(); p.glyphs.forEach((g, i) => { if (!g.removed) g.unicodes.forEach(cp => { if (!codes.has(cp)) codes.set(cp, i); }); }); drawings.set(p.glyphs, { codes, outlines: new Map() }); }
  return drawings.get(p.glyphs);
};
/** The points of Latin, Greek and Cyrillic letters and marks, by the rule that builds accented letters from parts: a typed á looks like a built one. */
const accentPlaces = (p, c, below, gid, marks) => {
  const at = c.auto.place || (below ? 'below' : 'above'); const onMark = c.kind === 'mark'; const { codes, outlines } = drawnOnce(p);
  const drawn = (n) => { const i = gid.get(n); if (!outlines.has(i)) outlines.set(i, resolveContours(p, i)); return outlines.get(i); };
  // a letter's point is where a usual mark meets it: an acute, a dot below, else the first that is drawn
  const has = marks.filter(n => gid.has(n) && drawn(n).length); const usual = has.find(n => p.glyphs[gid.get(n)].unicodes.some(cp => cp === 0x301 || cp === 0x323)) || has[0]; const [u, y] = [p.upm * 0.05, below ? -p.upm * 0.15 : (p.os2?.sxHeight || p.upm * 0.5) + p.upm * 0.05];
  const mark = usual ? drawn(usual) : [[[-u, y], [-u, y + 2 * u], [u, y + 2 * u], [u, y]].map(([px, py]) => ({ x: px, y: py, on: true }))]; const hold = onMark ? null : accentHold(p, mark, at);
  return (n, role) => {
    if (role === 'marks') return accentHold(p, drawn(n), at, { onMark });
    if (onMark) return accentOnMark(p, drawn(n), at);
    const i = gid.get(n); const whole = drawn(n); const by = (letter) => spotFor(p, { whole, letter, advance: p.glyphs[i].advance, mark, at });
    const s = by(letterOf(p, i, whole, codes)) || by(whole) || { dx: 0, dy: 0 }; /* (the letter it is built from is not drawn, or no longer: the place goes by what is there) */ return [hold[0] + s.dx, hold[1] + s.dy];
  };
};

/** What the place of a reph, ra-phala or raised chandrabindu goes by besides the letter. */
const spotWays = (p, c, mark) => ({ gap: Math.round(p.upm * 0.02), upm: p.upm, mark, leans: c.auto.scripts[0] !== 'Beng', arch: c.auto.place === 'high' ? archThere(p, c.auto.scripts[0]) : null });
const archThere = (p, id) => { const arch = archBefore(p, id); return arch && { ...arch, contours: standing(arch.contours, leanOf(p)) }; };
/**
 * How far a mark with the box `ink` moves when it is set on a letter with the box `on`, by the groups that hold both, or
 * null when none does. Points that follow the outlines are worked out from the ink; one placed by hand
 * keeps its place against the ink of the glyph it belongs to. In a font that leans, `on` and `ink` are of outlines stood upright.
 * @param {string[]} letters  names of the letter: the first that a group holds counts
 * @param {{ on: object, ink: object, drawn?: () => object[], mark?: object[] }} o  `drawn`, `mark`: their outlines, for the marks that go by more than a box
 */
export const markMove = (p, letters, mark, { on, ink, drawn = null, mark: outline = null }) => {
  const groups = (p.anchors || []).filter(c => c.kind !== 'mark' && c.marks?.[mark]);
  const letter = letters.find(n => groups.some(c => c.bases?.[n])); const c = groups.filter(x => x.bases?.[letter]).pop(); if (!c) return null;
  const gap = Math.round(p.upm * 0.02); const mid = (b) => (b.xMin + b.xMax) / 2; const tan = leanOf(p); const inkOf = tan ? uprightInk(p, tan) : inkByName(p); const un = ([x, y]) => [x - tan * y, y]; const by = c.auto && c.auto.side !== 'inside';
  const at = un(c.bases[letter]); const own = inkOf(letter); const below = by ? c.auto.side === 'below' : !!own && at[1] < (own.yMin + own.yMax) / 2;
  const to = (by && !c.own?.bases?.includes(letter)) || !own ? [mid(on), below ? on.yMin - gap : on.yMax + gap] : [mid(on) + at[0] - mid(own), below ? on.yMin + at[1] - own.yMin : on.yMax + at[1] - own.yMax];
  const from = by && !c.own?.marks?.includes(mark) ? [mid(ink), below ? ink.yMax : ink.yMin] : un(c.marks[mark]);
  if (by && c.auto.place && drawn && outline) {
    const host = drawn(); if (!c.own?.bases?.includes(letter)) { const at = seatOf(c.auto.place, host, spotWays(p, c, outline)); to[0] = at[0]; to[1] = at[1]; }
    if (!c.own?.marks?.includes(mark)) { const at = holdOf(c.auto.place, outline); from[0] = at[0]; from[1] = at[1]; }
  }
  return { dx: to[0] - from[0], dy: to[1] - from[1] };
};

/** Where the points set by hand in a group would be if they followed the outlines of `p`: { marks, bases }. */
const workedOut = (p, c) => autoPlaceAnchors({ ...p, anchors: [{ ...c, own: undefined }] }, c.id, inkByName(p), { only: new Set(ROLES.flatMap(role => c.own?.[role] || [])), side: c.auto.side }).anchors[0];
const ROLES = ['marks', 'bases'];
/** The points set by hand in a group, each as far from the place the outlines give it: role → name → [x, y]. */
const byHand = (p, c) => {
  if (!ROLES.some(role => c.own?.[role]?.length)) return null; const from = workedOut(p, c);
  return Object.fromEntries(ROLES.map(role => [role, new Map((c.own[role] || []).filter(n => c[role][n] && from[role][n]).map(n => [n, [c[role][n][0] - from[role][n][0], c[role][n][1] - from[role][n][1]]]))]));
};
/** A group with these points moved off the places the outlines of `p` give them. */
const withHand = (p, c, hand) => {
  const own = Object.fromEntries(ROLES.map(role => [role, [...hand[role].keys()].filter(n => c[role][n])])); if (!own.marks.length && !own.bases.length) return c; const from = workedOut(p, { ...c, own });
  return { ...c, own: Object.fromEntries(ROLES.map(role => [role, [...new Set([...(c.own?.[role] || []), ...own[role]])]])), ...Object.fromEntries(ROLES.map(role => [role, { ...c[role], ...Object.fromEntries(own[role].map((n) => { const [x, y] = hand[role].get(n); return [n, [round(from[role][n][0] + x), round(from[role][n][1] + y)]]; })) }])) };
};
/** The groups of a project with the places that follow the outlines worked out on the drawings of `mp`, the same project as another master draws it. One moved by hand is moved as far there. */
export const placesThere = (p, mp) => (p.anchors || []).filter(c => c.auto).reduce((q, c) => { const hand = byHand(p, c); const there = autoPlaceAnchors(q, c.id, inkByName(mp), { side: c.auto.side }); return hand ? withClass(there, c.id, x => withHand(mp, x, hand)) : there; }, { ...mp, anchors: p.anchors }).anchors;
const uprightInk = (p, tan) => (n) => { const i = p.glyphs.findIndex(g => !g.removed && g.name === n); return i < 0 ? null : exactBounds(standing(resolveContours(p, i), tan)); };
const inkByName = (p) => { const at = new Map(); p.glyphs.forEach((g, i) => { if (!g.removed && !at.has(g.name)) at.set(g.name, i); }); return (n) => (at.has(n) ? inkBounds(p, at.get(n)) : null); };
const EUROPE = ['Latn', 'Grek', 'Cyrl'];

/**
 * Places for every mark of the given scripts, in one go: marks above and below the letters (their
 * joining forms and conjuncts too), and marks on top of other marks, so two never print over each
 * other. The groups are `auto`: their points come from the outlines and follow them as they are
 * drawn, except the points moved by hand. Running it again adds what is new. After a change (`since`
 * is the project before it) a group that is not there is only made for marks that are new: one
 * removed by hand stays away.
 * Marks that touch their letter (ogonek, cedilla, horn) have groups of their own (accentSpots.js).
 * In Bangla the reph, the ra-phala and the chandrabindu after ি have groups of their own (signSpots.js), with the
 * glyphs they need. `there()`: the project as the other masters draw it, for the parts of those glyphs.
 * @returns {{ project, marks: number, bases: number }}
 */
export const placeMarks = (p, ids, { since = null, there = () => [], setThere = null } = {}) => {
  const was = p;
  let q = ids.includes('Beng') ? withSignForms(p, since, there, setThere) : p; p = q; const inkOf = inkByName(p); let marks = 0; let bases = 0;
  // the accents that Latin, Greek and Cyrillic share go in one set of groups
  const placed = new Set((p.anchors || []).filter(c => c.id.startsWith('auto-European-')).flatMap(c => c.auto?.scripts || []));
  const europe = ids.some(id => EUROPE.includes(id)) ? EUROPE.filter(id => ids.includes(id) || placed.has(id)) : [];
  const sets = [...(europe.length ? [{ key: 'European', ids: europe }] : []), ...ids.filter(id => !EUROPE.includes(id)).map(id => ({ key: SCRIPT_BY_ID[id]?.name || id, ids: [id] }))];
  /** A group with these marks on these letters, its points worked out; what was set by hand in it is kept. */
  const put = (id, group, names, on) => {
    // marks that were in a group with others until now take along what was moved by hand there, their own points and those of the letters
    const { kind, auto } = group; const fresh = !(q.anchors || []).some(c => c.id === id); const from = fresh && auto.place && q.anchors?.find(c => c.auto && !c.auto.place && c.kind === kind && c.auto.side === auto.side && names.every(n => c.marks[n] || c.own?.marks?.includes(n)) && c.auto.scripts.some(s => auto.scripts.includes(s))); const hand = from && byHand(q, from);
    if (fresh) q = addAnchorClass(q, { id, marks: {}, bases: {}, ...group });
    const old = q.anchors.find(c => c.id === id); // one taken out by hand (it has no point, yet it was set) stays out
    const keep = (role, l) => Object.fromEntries(l.filter(n => old[role][n] || !old.own?.[role]?.includes(n)).map(n => [n, old[role][n] || [0, 0]]));
    const own = old.own && { own: { marks: (old.own.marks || []).filter(n => names.includes(n)), bases: (old.own.bases || []).filter(n => on.includes(n)) } };
    q = withClass(q, id, c => ({ ...c, auto: { ...c.auto, scripts: group.auto.scripts }, ...own, marks: keep('marks', names), bases: keep('bases', on) }));
    q = autoPlaceAnchors(q, id, inkOf, { side: group.auto.side }); if (hand) q = withClass(q, id, c => withHand(q, c, hand));
  };
  sets.forEach(({ key, ids: list }) => {
    const found = list.map(id => scriptMarksAndBases(q, id));
    const all = (what) => [...new Set(found.flatMap(f => f[what]))];
    // the dotted circle and the kashida carry marks too
    const letters = all('bases'); p.glyphs.forEach((g) => { if (!g.removed && (g.unicodes.includes(0x25CC) || (g.unicodes.includes(0x0640) && list.includes('Arab'))) && !letters.includes(g.name)) letters.push(g.name); });
    let counted = false; let before = null;
    const had = (side) => { before ||= list.map(id => scriptMarksAndBases(since, id)); return before.some(f => f[side].length) && before.some(f => f.bases.length); };
    // the marks with a place of their own; in a project from before there were such places they stay with the others until the places are worked out again
    const latin = key === 'European'; const sidesOf = latin ? ACCENT_SPOTS : SPOTS[list[0]]; const marksOf = (o) => (latin ? accentMarks(o) : sidesOf ? spotMarks(o, list[0]) : {}); const spots = marksOf(q); const then = since ? marksOf(since) : {}; const apart = new Set();
    Object.entries(spots).forEach(([spot, names]) => {
      const id = `auto-${key}-${spot}-base`; const has = (q.anchors || []).some(c => c.id === id); if (!names.length || !letters.length || (since && !has && then[spot].length && had(sidesOf[spot]))) return;
      names.forEach(n => apart.add(n)); marks += names.length; if (!counted) { bases += letters.length; counted = true; }
      put(id, { name: `${key}: ${SPOT_NAMES[spot]}`, kind: 'base', auto: { scripts: list, side: sidesOf[spot], place: spot } }, names, letters);
    });
    ['above', 'below', 'inside'].forEach((side) => {
      const names = all(side).filter(n => !apart.has(n)); const under = all(side).filter(n => !latin || !apart.has(n)); // (a sign goes on a ra-phala as on any mark, an accent over the o of ơ and not on its horn)
      if (!names.length || !letters.length) return;
      marks += names.length; if (!counted) { bases += letters.length; counted = true; }
      [['base', letters], ...(side === 'inside' ? [] : [['mark', under]])].forEach(([kind, on]) => {
        const id = `auto-${key}-${side}-${kind}`;
        // (a dagesh used to be among the marks above)
        if (since && !(q.anchors || []).some(c => c.id === id) && had(side) && !(side === 'inside' && (p.anchors || []).some(c => c.auto && names.some(n => c.marks[n])))) return;
        put(id, { name: `${key}: ${side}${kind === 'mark' ? ', on other marks' : ''}`, kind, auto: { scripts: list, side } }, names, on);
      });
    });
  });
  // every place as it was: the same project, so that no undo step is made
  const same = Object.keys(q).every(k => q[k] === was[k] || (k === 'anchors' && JSON.stringify(q[k]) === JSON.stringify(was[k])));
  return { project: same ? was : q, marks, bases };
};

/** The glyphs the places of Bangla marks need, made or brought up to date. After a change (`since`) they are only made for signs that are new. */
const withSignForms = (p, since, there, setThere) => {
  const has = (q, spots) => spots.some(s => spotMarks(q, 'Beng')[s].length); const add = !since || !has(since, ['reph']) || !scriptMarksAndBases(since, 'Beng').above.length;
  if (!add && !(p.anchors || []).some(c => c.auto?.place) && !p.glyphs.some(g => g.meta?.madeAs !== undefined && /\.reph$/.test(g.name))) return p;
  return signForms(p, { add, letters: scriptMarksAndBases(p, 'Beng').bases, make: addNamed, there, setThere });
};

/** The scripts of a font that have both letters and marks to place on them. */
export const scriptsWithMarks = (p) => {
  const letters = new Set(); const marks = new Set();
  p.glyphs.forEach((g) => { if (g.removed) return; g.unicodes.forEach((cp) => { const ch = String.fromCodePoint(cp); const id = scriptOf(cp); if (/[\p{Mn}\p{Me}]/u.test(ch)) marks.add(id); else if (/\p{L}/u.test(ch)) letters.add(id); }); });
  return [...letters].filter(id => SCRIPT_BY_ID[id] && (marks.has(id) || (EUROPE.includes(id) && (marks.has('Zinh') || marks.has('Zyyy')))));
};

/** After a change: the points of groups that follow the outlines move with the glyphs that changed. */
export const followMarks = (prev, next, others = {}) => {
  const autos = (next.anchors || []).filter(c => c.auto);
  if (!prev || prev.glyphs === next.glyphs || !autos.length) return next;
  const changed = new Set(); const names = new Set(); let more = prev.glyphs.length !== next.glyphs.length;
  next.glyphs.forEach((g, i) => { const was = prev.glyphs[i]; if (was === g) return; if (!was || was.name !== g.name || was.removed !== g.removed || was.unicodes !== g.unicodes) more = true; if (!was || was.contours !== g.contours || was.components !== g.components || was.advance !== g.advance) { changed.add(i); names.add(g.name); } });
  // the reph after an arch stands elsewhere in another master once its signs are drawn there
  const signs = autos.some(c => c.auto.place) ? spotSigns(next) : new Set(); const hooks = signs.size ? new Set([...signs, ...spotMarks(next, 'Beng').reph]) : signs;
  if (others.there && hooks.size && next.glyphs.some((g, i) => hooks.has(g.name) && prev.glyphs[i]?.meta?.masters !== g.meta?.masters)) next = withSignForms(next, prev, others.there, others.setThere);
  if (!changed.size && !more) return next;
  for (let pass = 0; pass < 4; pass++) { const n = changed.size; next.glyphs.forEach((g, i) => { if (!changed.has(i) && g.components?.some(c => changed.has(c.glyph))) { changed.add(i); names.add(g.name); } }); if (changed.size === n) break; }
  // a new glyph, or a mark that may now sit on the other side: work the groups out afresh
  if (more || [...signs].some(n => names.has(n)) || autos.some(c => Object.keys(c.marks).some(n => names.has(n)))) return placeMarks(next, [...new Set(autos.flatMap(c => c.auto.scripts))], { since: prev, ...others }).project;
  const inkOf = inkByName(next); const how = (c) => ({ only: names, side: c.auto.side }); const then = leanOf(next) ? inkByName(prev) : null;
  return autos.reduce((q, c) => {
    if (!Object.keys(c.bases).some(n => names.has(n))) return q; const now = autoPlaceAnchors(q, c.id, inkOf, how(c)); if (!then) return now;
    // in an Italic the places came slanted with the outlines, or from an older rule: they move by what the change moves them, or they would part from those of the other letters
    const was = autoPlaceAnchors({ ...prev, anchors: [c] }, c.id, then, how(c)).anchors[0]; const set = now.anchors.find(x => x.id === c.id).bases;
    return withClass(now, c.id, x => ({ ...x, bases: Object.fromEntries(Object.entries(set).map(([n, at]) => [n, names.has(n) && at !== c.bases[n] && was.bases[n] && c.bases[n] ? at.map((v, k) => v + c.bases[n][k] - was.bases[n][k]) : at])) }));
  }, next);
};

/** Work out the marks' places on glyphs that are about to be put in the font: they are remembered by outline, so that followMarks has little left to do then. */
export const placesAhead = (p, gids) => { const names = new Set(gids.map(i => p.glyphs[i]?.name)); const inkOf = inkByName(p); (p.anchors || []).filter(c => c.auto).forEach(c => autoPlaceAnchors(p, c.id, inkOf, { only: names, side: c.auto.side })); };

// vowel signs written before the letter they are typed after, and the viramas of scripts whose reph stands on the sign after the letter (र्टी)
const BEFORE_LETTER = new Set([0x093F, 0x094E, 0x09BF, 0x09C7, 0x09C8, 0x0A3F, 0x0ABF, 0x0B47, 0x0BC6, 0x0BC7, 0x0BC8, 0x0D46, 0x0D47, 0x0D48]); const LATE_REPH = new Set([0x094D, 0x0ACD]);
/** From a font's own GSUB, as rules by name: the ligatures of the features that join letters of a cluster, and one sign put in another's place after certain glyphs (abvs). */
const ownJoins = (p) => {
  const gsub = p.raw?.GSUB; if (!gsub) return []; const out = []; const name = (g) => p.glyphs[g]?.name;
  try {
    const L = readLayout(gsub, 'GSUB'); const v = new DataView(gsub.buffer, gsub.byteOffset, gsub.byteLength); const u16 = (q) => v.getUint16(q); const done = new Set();
    L.features.filter(f => ['akhn', 'rphf', 'blwf'].includes(f.tag)).forEach(f => f.lookups.forEach((li) => {
      if (done.has(`${f.tag} ${li}`) || L.lookups[li]?.type !== 4) return; done.add(`${f.tag} ${li}`);
      L.lookups[li].subtables.forEach(s => readCoverage(gsub, s + u16(s + 2)).forEach((g, i) => {
        const set = s + u16(s + 6 + i * 2);
        for (let k = 0; k < u16(set); k++) { const lig = set + u16(set + 2 + k * 2); out.push({ kind: 'sub', feature: f.tag, input: [name(g), ...Array.from({ length: u16(lig + 2) - 1 }, (_, j) => name(u16(lig + 4 + j * 2)))], output: name(u16(lig)) }); }
      }));
    }));
    L.features.filter(f => f.tag === 'abvs').flatMap(f => f.lookups).filter((li, i, l) => l.indexOf(li) === i && L.lookups[li]?.type === 6).forEach(li => L.lookups[li].subtables.forEach((s) => {
      if (u16(s) !== 3) return; let at = s + 2; const list = () => { const n = u16(at); const l = Array.from({ length: n }, (_, i) => readCoverage(gsub, s + u16(at + 2 + i * 2))); at += 2 + n * 2; return l; };
      const back = list().reverse(); const input = list(); const ahead = list(); if (input.length !== 1 || ahead.length || u16(at) !== 1) return; const to = L.lookups[u16(at + 4)]; if (to?.type !== 1) return;
      input[0].forEach((g) => { for (const x of to.subtables) { const i = readCoverage(gsub, x + u16(x + 2)).indexOf(g); if (i < 0) continue; out.push({ kind: 'ctx', feature: 'abvs', backtrack: back.map(l => l.map(name)), input: [[name(g)]], lookahead: [], output: name(u16(x) === 1 ? (g + u16(x + 4)) & 0xFFFF : u16(x + 6 + i * 2)) }); break; } });
    }));
  } catch { /* a damaged table: the letters alone are looked at */ }
  return out;
};

/**
 * How far marks reach once they stand on letters and on each other, in the words of a font's
 * scripts that go highest and lowest (ปิ๊, རྒྱུ, နှုတ်). A glyph's own box says nothing about that.
 * Worked out from the anchors as a shaper would, a letter and its marks at a time: those of the project, or for an opened font its own.
 * @param {(gid: number) => ({ yMin, yMax }|null)} inkOf
 * @returns {{ gid: number, yMin: number, yMax: number }[]}  each mark where it stood furthest out
 */
export const markReach = (p, inkOf) => {
  const made = (p.anchors || []).filter(c => Object.keys(c.marks || {}).length); const classes = made.length || !p.raw?.GPOS ? made : anchorsOf(p); if (!classes.length) return []; const rules = [...(made.length ? [] : ownJoins(p)), ...(p.rules || [])];
  const byName = new Map(); const byCp = new Map(); const ids = new Set();
  p.glyphs.forEach((g, i) => { if (g.removed) return; if (!byName.has(g.name)) byName.set(g.name, i); g.unicodes.forEach((cp) => { if (!byCp.has(cp)) byCp.set(cp, i); if (/\p{L}/u.test(String.fromCodePoint(cp))) ids.add(scriptOf(cp)); }); });
  // a conjunct is one letter to the marks on it; of its rule's glyphs only the characters are looked at
  const joined = new Map(); rules.forEach((r) => { if (r.kind !== 'sub' || r.feature !== 'akhn' || !byName.has(r.output)) return; const cps = r.input.map(n => p.glyphs[byName.get(n)]?.unicodes[0]); if (cps.length > 2 && !cps.includes(undefined)) joined.set(cps.join(), [byName.get(r.output), cps.length]); });
  const form = (feature, k) => new Map(rules.flatMap(x => (x.kind === 'sub' && x.feature === feature && x.input.length === 2 && byName.has(x.output) ? [[x.input[k], byName.get(x.output)]] : []))); const [lows, rephs] = [form('blwf', 1), form('rphf', 0)];
  // over the arch of ি stands a chandrabindu of its own
  const high = new Map(rules.flatMap(x => (x.kind === 'ctx' && x.feature === 'abvs' && x.input?.length === 1 && x.input[0].length === 1 && typeof x.output === 'string' && x.backtrack?.length === 2 && byName.has(x.output) ? [[x.input[0][0], { after: new Set(x.backtrack[0]), gid: byName.get(x.output) }]] : []))); let sign = null;
  const out = new Map();
  // which letter is the deepest with a ra-phala and an u, or the tallest with a reph, is up to the drawing: every one is tried
  const tried = (id) => {
    const { virama } = SCRIPT_BY_ID[id]; if (!(virama >= 0x0900 && virama < 0x0B80)) return []; const [ra, i, u, uu, ri, moon] = [0x30, 0x3F, 0x41, 0x42, 0x43, 0x01].map(x => (virama & ~0x7F) + x);
    const signs = [u, uu, ri]; const own = [...joined.keys()].map(k => k.split(',').map(Number)).filter(l => scriptOf(l[0]) === id);
    return [...consonantsOf(id).flatMap(c => [[ra, virama, c, i, moon], ...signs.map(s => [c, s]), [c, virama, ra, u], [c, virama, ra, uu]]), ...own.flatMap(l => signs.map(s => [...l, s]))].filter(l => l.every(c => byCp.has(c)));
  };
  [...ids].filter(id => SCRIPT_BY_ID[id]).flatMap(id => [...extremeWords(id).map(w => [...w].map(ch => ch.codePointAt(0))), ...tried(id)].map(w => [w, SCRIPT_BY_ID[id].virama])).forEach(([cps, virama]) => {
    let base = null; let on = {}; sign = null; let reph; // side → the mark placed last there
    const place = (gid) => {
      const { name } = p.glyphs[gid]; const own = classes.filter(c => c.marks[name]);
      const first = own.filter(c => c.kind !== 'mark' && c.bases[base]).pop(); const side = (first || own[0]).auto?.side || (markSide(p, gid) === 'below' ? 'below' : 'above');
      const before = on[side]; const next = before && own.filter(c => c.kind === 'mark' && c.bases[before.name]).pop();
      const y = next ? before.y + next.bases[before.name][1] - next.marks[name][1] : first ? first.bases[base][1] - first.marks[name][1] : 0;
      on[side] = { name, y }; const b = inkOf(gid); if (!b) return;
      const had = out.get(gid); out.set(gid, { gid, yMin: Math.min(had?.yMin ?? Infinity, b.yMin + y), yMax: Math.max(had?.yMax ?? -Infinity, b.yMax + y) });
    };
    const isMark = (gid) => classes.some(c => c.marks[p.glyphs[gid].name]);
    for (let i = 0; i < cps.length; i++) {
      let gid = byCp.get(cps[i]); if (gid === undefined) { base = null; on = {}; continue; }
      // a letter written below by the shaper, and a vowel sign that stands beside instead
      if (cps[i] === virama && byCp.has(cps[i + 1])) { const { name: from } = p.glyphs[byCp.get(cps[i + 1])]; const low = byName.get(`${from}.below`) ?? lows.get(from); i++; if (low === undefined) continue; gid = low; }
      if (BEFORE_LETTER.has(cps[i])) { sign = p.glyphs[gid].name; continue; } // (the marks go on the letter it is typed after)
      let hidden = 0; for (let n = Math.min(7, cps.length - i); n > 2 && !hidden; n--) { const had = joined.get(cps.slice(i, i + n).join()); if (had && inkOf(had[0])) { [gid] = had; hidden = n - 1; } }
      if (hidden) i += hidden;
      const { name } = p.glyphs[gid]; const hook = cps[i + 1] === virama && cps[i + 2] !== undefined ? byName.get(`${name}.reph`) ?? rephs.get(name) : undefined;
      if (hook !== undefined && isMark(hook)) { reph = hook; i++; continue; }
      if (!isMark(gid)) { base = name; on = {}; if (reph !== undefined && !(LATE_REPH.has(virama) && cps.slice(i + 1).some(cp => cp !== cps[i] && !BEFORE_LETTER.has(cp) && /\p{Mc}/u.test(String.fromCodePoint(cp))))) { place(reph); reph = undefined; } continue; }
      const up = high.get(name); if (!(on.below && byName.has(`${name}.tall`))) place(up?.after.has(sign) ? up.gid : gid);
    }
  });
  return [...out.values()];
};

// ---------------------------------------------------------------------------
// Building the lookups
// ---------------------------------------------------------------------------

const writeCoverage = (w, gids) => { w.u16(1).u16(gids.length); gids.forEach(g => w.u16(g)); };

/**
 * MarkBasePos (type 4) or MarkMarkPos (type 6) format 1 with one mark class.
 * @param {Map<number, number[]>} marks  mark gid → anchor
 * @param {Map<number, number[]>} bases  base gid → anchor
 */
export const markAttachSubtable = (marks, bases) => {
  const m = [...marks.keys()].sort((a, b) => a - b);
  const b = [...bases.keys()].sort((x, y) => x - y);
  const w = new Writer(256 + (m.length + b.length) * 12);
  w.u16(1).u16(0).u16(0).u16(1).u16(0).u16(0);
  w.setU16(2, w.pos); writeCoverage(w, m);
  w.setU16(4, w.pos); writeCoverage(w, b);
  // MarkArray: records, then the anchors
  const ma = w.pos; w.setU16(8, ma);
  w.u16(m.length);
  const mRec = m.map(() => { w.u16(0); const at = w.pos; w.u16(0); return at; });
  m.forEach((g, i) => { w.setU16(mRec[i], w.pos - ma); const [x, y] = marks.get(g); w.u16(1).i16(x).i16(y); });
  const ba = w.pos; w.setU16(10, ba);
  w.u16(b.length);
  const bRec = b.map(() => { const at = w.pos; w.u16(0); return at; });
  b.forEach((g, i) => { w.setU16(bRec[i], w.pos - ba); const [x, y] = bases.get(g); w.u16(1).i16(x).i16(y); });
  if (w.pos > 0xFFFF) throw new Error('Too many anchors in one group (the lookup is over 64 KB).');
  return w.toBytes();
};

/**
 * MarkLigPos (type 5) format 1 with one mark class: a place for each letter of a ligature.
 * @param {Map<number, number[]>} marks  mark gid → anchor
 * @param {Map<number, number[][]>} ligs  ligature gid → an anchor for each of its letters, first letter first
 */
const markLigSubtable = (marks, ligs) => {
  const m = [...marks.keys()].sort((a, b) => a - b); const l = [...ligs.keys()].sort((a, b) => a - b);
  const w = new Writer(256 + m.length * 12 + l.length * 40);
  w.u16(1).u16(0).u16(0).u16(1).u16(0).u16(0);
  w.setU16(2, w.pos); writeCoverage(w, m);
  w.setU16(4, w.pos); writeCoverage(w, l);
  const slots = (n) => Array.from({ length: n }, () => { const at = w.pos; w.u16(0); return at; });
  const anchor = ([x, y]) => w.u16(1).i16(x).i16(y);
  const ma = w.pos; w.setU16(8, ma); w.u16(m.length);
  const mRec = m.map(() => { w.u16(0); return slots(1)[0]; });
  m.forEach((g, i) => { w.setU16(mRec[i], w.pos - ma); anchor(marks.get(g)); });
  const la = w.pos; w.setU16(10, la); w.u16(l.length); const lRec = slots(l.length);
  l.forEach((g, i) => {
    const at = w.pos; w.setU16(lRec[i], at - la); const places = ligs.get(g); w.u16(places.length); const rec = slots(places.length);
    places.forEach((a, k) => { w.setU16(rec[k], w.pos - at); anchor(a); });
  });
  if (w.pos > 0xFFFF) throw new Error('Too many anchors in one group (the lookup is over 64 KB).');
  return w.toBytes();
};
/**
 * The places of a ligature's letters that came with a source (top_1, top_2…), first letter first, or
 * null when it has none. They move along with the ligature's one place in the group (its last letter's).
 */
export const ligPlaces = (c, name) => {
  const list = c.ligs?.[name]; const at = c.bases?.[name]; const last = list?.findLast(Boolean); if (!last || !at) return null;
  return list.map((a) => { const [x, y] = a || last; return [x + at[0] - last[0], y + at[1] - last[1]]; });
};
/**
 * The ligatures whose letters keep their own marks (لَا): name → { by, parts }. `by`: how far each
 * letter's place lies from the ligature's one anchor, side by side over its ink in the direction of
 * the script. `parts`: the letters it is still put together from, in reading order, or null.
 */
const spreadLigatures = (p, at) => {
  const joined = joinsPastMarks(p); const out = new Map();
  (p.rules || []).forEach((r) => {
    if (out.has(r.output) || !at.has(r.output) || !joined(r)) return;
    const b = inkBounds(p, at.get(r.output)); const n = r.input.length; const step = (b ? b.xMax - b.xMin : p.glyphs[at.get(r.output)].advance) / n;
    const rtl = SCRIPT_BY_ID[scriptOfName(r.input[0])]?.dir === 'rtl' || r.input[0].split('.').slice(0, 1).some(root => p.glyphs[at.get(root)]?.unicodes.some(cp => SCRIPT_BY_ID[scriptOf(cp)]?.dir === 'rtl'));
    const g = p.glyphs[at.get(r.output)]; const parts = g.components?.length === n && !g.contours?.length ? r.input.map(x => g.components.find(c => p.glyphs[c.glyph]?.name === x)) : [];
    out.set(r.output, { by: r.input.map((_, i) => Math.round(step * ((n - 1) / 2 - i) * (rtl ? 1 : -1))), parts: parts.length && new Set(parts).size === n && parts.every(Boolean) ? parts : null });
  });
  return out;
};

/**
 * Lookups and features for a project's anchor groups.
 * @returns {{ lookups: { type: number, subtables: Uint8Array[] }[], features: { tag: string, lookups: number[] }[], problems: { id: string, message: string }[], marks: Set<number>, bases: Set<number> }}
 */
export const buildAnchorLookups = (p, classes = p.anchors || [], lookupStart = 0) => {
  const at = new Map(); p.glyphs.forEach((g, i) => { if (!g.removed && !at.has(g.name)) at.set(g.name, i); });
  const lookups = []; const problems = []; const byFeature = new Map();
  const allMarks = new Set(); const allBases = new Set(); const spread = classes.length ? spreadLigatures(p, at) : new Map();
  classes.forEach(c => {
    const marks = new Map(); const bases = new Map(); const missing = [];
    Object.entries(c.marks || {}).forEach(([n, a]) => (at.has(n) ? marks.set(at.get(n), a) : missing.push(n)));
    Object.entries(c.bases || {}).forEach(([n, a]) => (at.has(n) ? bases.set(at.get(n), a) : missing.push(n)));
    if (missing.length) problems.push({ id: c.id, message: `Not in the font: ${missing.slice(0, 8).join(', ')}${missing.length > 8 ? '…' : ''}` });
    // a mark can't be its own base in mark-to-mark
    if (c.kind === 'mark') [...marks.keys()].forEach(g => { if (bases.has(g) && marks.size === 1) bases.delete(g); });
    if (!marks.size || !bases.size) return;
    if (c.kind === 'base') bases.forEach((_, g) => allBases.add(g));
    marks.forEach((_, g) => allMarks.add(g));
    const put = (type, subtable) => { const index = lookupStart + lookups.length; lookups.push({ type, subtables: [subtable] }); (ANCHOR_FEATURES[c.kind] || ANCHOR_FEATURES.base).forEach(f => (byFeature.get(f) || byFeature.set(f, []).get(f)).push(index)); };
    // a ligature holds the marks of each letter in a place of its own: the one its source gave, where the
    // letter it is put together from has it (unless it was moved by hand), or over the letter's part of the ink
    const ligs = new Map(); if (c.kind === 'base') [...bases].forEach(([g, [x, y]]) => {
      const { name } = p.glyphs[g]; const own = ligPlaces(c, name); const lig = spread.get(name); if (!own && !lig) return;
      const parts = !own && c.auto && !c.own?.bases?.includes(name) && lig.parts?.every(q => c.bases[p.glyphs[q.glyph].name]) ? lig.parts : null;
      ligs.set(g, own || (parts ? parts.map((q) => { const [ax, ay] = c.bases[p.glyphs[q.glyph].name]; return [q.a * ax + q.c * ay + q.dx, q.b * ax + q.d * ay + q.dy].map(Math.round); }) : lig.by.map(d => [x + d, y])));
      bases.delete(g);
    });
    if (bases.size) put(c.kind === 'mark' ? 6 : 4, markAttachSubtable(marks, bases));
    if (ligs.size) put(5, markLigSubtable(marks, ligs));
  });
  const features = [...byFeature].map(([tag, idx]) => ({ tag, lookups: idx }));
  return { lookups, features, problems, marks: allMarks, bases: allBases };
};

// ---------------------------------------------------------------------------
// Glyph classes (GDEF): shapers attach only glyphs they know are marks
// ---------------------------------------------------------------------------

const isMarkChar = (cp) => /[\p{Mn}\p{Me}]/u.test(String.fromCodePoint(cp));

const classDefBytes = (map) => {
  const gids = [...map.keys()].filter(g => map.get(g)).sort((x, y) => x - y);
  const ranges = [];
  gids.forEach(g => { const c = map.get(g); const r = ranges[ranges.length - 1]; if (r && r.end === g - 1 && r.c === c) r.end = g; else ranges.push({ start: g, end: g, c }); });
  const w = new Writer(8 + ranges.length * 6);
  w.u16(2).u16(ranges.length); ranges.forEach(r => w.u16(r.start).u16(r.end).u16(r.c));
  return w.toBytes();
};

/**
 * GDEF with the anchor groups' marks classed as marks and their bases as bases (glyphs the font
 * already classes keep their class, except a glyph used as a mark). Everything else in the table
 * is kept: the new class list goes at its end. With no GDEF, one is made with every glyph classed
 * from its character, as shapers do for a font without one.
 * @returns {Uint8Array|null} the new table, or null to keep the old one
 */
export const gdefWithMarks = (p, gdef, marks, bases) => {
  if (!marks.size) return null;
  if (!gdef) {
    const map = charClasses(p);
    marks.forEach(g => map.set(g, 3));
    bases.forEach(g => { if (!map.has(g)) map.set(g, 1); });
    const cd = classDefBytes(map);
    const w = new Writer(12 + cd.length);
    w.u16(1).u16(0).u16(12).u16(0).u16(0).u16(0).bytes(cd);
    return w.toBytes();
  }
  const v = new DataView(gdef.buffer, gdef.byteOffset, gdef.byteLength);
  const classes = v.getUint16(4) ? readClassDef(gdef, v.getUint16(4)) : charClasses(p);
  let changed = false;
  marks.forEach(g => { if (classes.get(g) !== 3) { classes.set(g, 3); changed = true; } });
  bases.forEach(g => { if (!classes.has(g)) { classes.set(g, 1); changed = true; } });
  if (!changed) return null;
  const cd = classDefBytes(classes);
  const start = gdef.length + (gdef.length % 2);
  if (start > 0xFFFF) return null; // the class list must be within a 16-bit offset
  const out = new Uint8Array(start + cd.length);
  out.set(gdef); out.set(cd, start);
  new DataView(out.buffer).setUint16(4, start);
  return out;
};

/** Glyph ids the font classes as marks (GDEF), or by their characters when it has no GDEF. */
export const markGlyphs = (p) => {
  const out = new Set();
  if (p.raw.GDEF) readGdef(p.raw.GDEF).glyphClasses.forEach((c, g) => { if (c === 3) out.add(g); });
  else p.glyphs.forEach((g, i) => { if (g.unicodes.some(isMarkChar)) out.add(i); });
  return out;
};
