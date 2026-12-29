// Where an accent goes on a letter, from the ink of both: above, below, hung on the foot (ogonek), under and
// touching (cedilla), at the shoulder (horn), at the right (the caron of ď). One rule for letters built from
// parts (families.js, recipes.js) and for the anchors of typed marks (anchors.js), so á looks the same made
// either way. Eight Windows text fonts have their own accents 1 to 2 % of the em from here on average.

import { exactBounds } from './outline';
import { inkSpans as spansOf, perOutline } from './stems';
import { resolveContours } from './project';
import { sourceOf } from './source';
import { DAGESH_LEFT } from './scripts';

const r = Math.round;
const inkSpans = (cs, axis, at) => spansOf(cs, axis, at, 10);
export const markStyle = (p) => ({ gap: 0.5, between: 0.15, ...(sourceOf(p).settings?.marks || {}) });

// ---------------------------------------------------------------------------
// Which place, by the characters
// ---------------------------------------------------------------------------

/** The Hebrew dot in the letter. */
export const DAGESH = 0x05BC;
/** The dot under Indic letters: it stands beside the foot of a stem (র, য়), under the ink that is over it. */
export const NUKTA = new Set([0x093C, 0x09BC, 0x0A3C, 0x0ABC, 0x0B3C, 0x110BA]);
// Which side of the letter a mark goes on when it isn't drawn yet. Indic blocks share one layout
// (ISCII), so the below signs sit at the same offsets in each block.
const INDIC_BELOW = [0x3C, 0x41, 0x42, 0x43, 0x44, 0x4D, 0x62, 0x63];
// where a block differs from that: the viramas of the south stand above, some signs of single scripts below
const INDIC_ABOVE_TOO = new Set([0x0BCD, 0x0C4D, 0x0CCD, 0x0D3C, 0x0D4D]); const INDIC_BELOW_TOO = new Set([0x0952, 0x0956, 0x0957, 0x0A51, 0x0A75, 0x0C56, 0x0DD4, 0x0DD6]);
const BELOW_SETS = [
  [0x0316, 0x0319], [0x031C, 0x0333], [0x0339, 0x033C], [0x0345, 0x0345], [0x0347, 0x0349], [0x034D, 0x034E], [0x0353, 0x0356], [0x0359, 0x035A], [0x035C, 0x035C], [0x035F, 0x035F], [0x0362, 0x0362], // combining marks
  [0x1AB5, 0x1ABA], [0x1ABD, 0x1ABD], [0x1ABF, 0x1AC0], [0x1AC3, 0x1AC4], [0x1ACA, 0x1ACA], [0x1DC2, 0x1DC2], [0x1DCA, 0x1DCA], [0x1DCF, 0x1DD0], [0x1DF9, 0x1DF9], [0x1DFC, 0x1DFD], [0x1DFF, 0x1DFF], [0x20E8, 0x20E8], [0x20EC, 0x20EF], [0xFE27, 0xFE2D],
  [0x1CD5, 0x1CD9], [0x1CDC, 0x1CDF], [0x1CED, 0x1CED], // Vedic
  [0x0591, 0x0591], [0x0596, 0x0596], [0x059B, 0x059B], [0x05A2, 0x05A7], [0x05AA, 0x05AA], [0x05B0, 0x05B8], [0x05BB, 0x05BB], [0x05BD, 0x05BD], [0x05C5, 0x05C5], [0x05C7, 0x05C7], // Hebrew
  [0x061A, 0x061A], [0x064D, 0x064D], [0x0650, 0x0650], [0x0655, 0x0656], [0x065C, 0x065C], [0x065F, 0x065F], [0x06E3, 0x06E3], [0x06EA, 0x06EA], [0x06ED, 0x06ED], [0x0899, 0x089B], [0x08CF, 0x08D3], [0x08E3, 0x08E3], [0x08E6, 0x08E6], [0x08E9, 0x08E9], [0x08ED, 0x08EF], [0x08F6, 0x08F6], [0x08F9, 0x08FA], [0x10EFD, 0x10EFF], // Arabic
  [0x0731, 0x0731], [0x0734, 0x0734], [0x0737, 0x0739], [0x073B, 0x073C], [0x073E, 0x073E], [0x0742, 0x0742], [0x0744, 0x0744], [0x0746, 0x0746], [0x0748, 0x0748], // Syriac
  [0x07A8, 0x07A9], [0x07F2, 0x07F2], [0x07FD, 0x07FD], [0x0859, 0x085B], [0x10A0D, 0x10A0D], [0x10A3A, 0x10A3A], [0x10AE6, 0x10AE6], [0x10F46, 0x10F47], [0x10F4B, 0x10F4B], [0x10F4D, 0x10F50], [0x10F83, 0x10F83], [0x10F85, 0x10F85], // Thaana, N'Ko, Mandaic, Kharoshthi, Manichaean, Sogdian, Old Uyghur
  [0x0E38, 0x0E3A], [0x0EB8, 0x0EBA], [0x0EBC, 0x0EBC], // Thai, Lao
  [0x0F18, 0x0F19], [0x0F35, 0x0F35], [0x0F37, 0x0F37], [0x0F71, 0x0F71], [0x0F74, 0x0F75], [0x0F84, 0x0F84], [0x0F8D, 0x0FBC], [0x0FC6, 0x0FC6], // Tibetan, with its subjoined letters
  [0x102F, 0x1030], [0x1037, 0x1037], [0x103D, 0x103E], [0x1058, 0x1059], [0x105E, 0x1060], [0x1082, 0x1082], [0x108D, 0x108D], // Myanmar
  [0x1713, 0x1714], [0x1733, 0x1734], [0x1753, 0x1753], [0x1773, 0x1773], [0x17BB, 0x17BD], [0x1922, 0x1922], [0x193B, 0x193B], [0x1A18, 0x1A18], // Philippine scripts, Khmer, Limbu, Buginese
  [0x1A56, 0x1A56], [0x1A5B, 0x1A5E], [0x1A69, 0x1A6A], [0x1A6C, 0x1A6C], [0x1A7F, 0x1A7F], // Tai Tham
  [0x1B38, 0x1B3A], [0x1B6C, 0x1B6C], [0x1BA2, 0x1BA3], [0x1BA5, 0x1BA5], [0x1BAC, 0x1BAD], [0x1C37, 0x1C37], [0xA9B8, 0xA9B9], [0xA9BD, 0xA9BD], [0xAA2D, 0xAA2D], [0xAA32, 0xAA32], [0xAA35, 0xAA36], [0xAAB4, 0xAAB4], [0xABE8, 0xABE8], [0xABED, 0xABED], // Balinese, Sundanese, Lepcha, Javanese, Cham, Tai Viet, Meetei
  [0xA825, 0xA825], [0xA82C, 0xA82C], [0xA8C4, 0xA8C4], [0xA92B, 0xA92D], // Syloti Nagri, Saurashtra, Kayah Li
  [0x1103C, 0x11041], [0x110B3, 0x110B4], [0x110B9, 0x110BA], [0x1112A, 0x1112B], [0x11131, 0x11132], [0x111B6, 0x111BB], [0x111CA, 0x111CA], [0x1122F, 0x1122F], [0x112E3, 0x112E4], [0x1133C, 0x1133C], [0x11438, 0x1143D], [0x11442, 0x11442], [0x11446, 0x11446], [0x114B3, 0x114B8], [0x114C2, 0x114C3], [0x115B2, 0x115B5], [0x115BF, 0x115C0],
  [0x11633, 0x11638], [0x1163F, 0x1163F], [0x116B0, 0x116B1], [0x116B7, 0x116B7], [0x11724, 0x11725], [0x1182F, 0x11832], [0x11839, 0x1183A], [0x11F36, 0x11F3A], [0x1E4EE, 0x1E4EE], // Brahmi, Kaithi, Chakma, Sharada, Khojki, Khudawadi, Grantha, Newa, Tirhuta, Siddham, Modi, Takri, Ahom, Dogra, Kawi, Nag Mundari
];
/** Whether a combining mark stands under its letter. */
export const isBelow = (cp) => NUKTA.has(cp) || INDIC_BELOW_TOO.has(cp) || (cp >= 0x0900 && cp <= 0x0DFF && INDIC_BELOW.includes(cp & 0x7F) && !INDIC_ABOVE_TOO.has(cp)) || BELOW_SETS.some(([a, b]) => cp >= a && cp <= b);
/** Whether a combining mark lies over its letter (the stroke of o̸) or goes round it (the ring of a⃝): its middle is the letter's. */
export const isOver = (cp) => (cp >= 0x0334 && cp <= 0x0338) || cp === 0x20D2 || cp === 0x20D3 || (cp >= 0x20D8 && cp <= 0x20DA) || cp === 0x20E5 || cp === 0x20E6 || cp === 0x20EA || cp === 0x20EB || /\p{Me}/u.test(String.fromCodePoint(cp));
const GREEK_CAPITAL = new Set([0x391, 0x395, 0x397, 0x399, 0x39F, 0x3A1, 0x3A5, 0x3A9]);
/** Where a mark goes on a letter. */
export const placeOf = (base, mark) => {
  if (mark === 0x3099 || mark === 0x309A) return 'corner';
  if (mark === DAGESH) return DAGESH_LEFT.has(base) ? 'left' : 'in';
  if (isOver(mark)) return 'in';
  if (mark === 0x05C1 || mark === 0x05C2) return mark === 0x05C1 ? 'shin' : 'sin'; // the dots over the right and the left arm of ש
  if (mark === 0x031B) return 'horn';
  // a cedilla and an ogonek touch their letter; a comma stands free of it
  if (mark === 0x0328) return 'foot';
  if (mark === 0x0327) return 'touch';
  if (mark === 0x2019) return 'right';
  if (GREEK_CAPITAL.has(base) && [0x300, 0x301, 0x313, 0x314].includes(mark)) return 'before';
  if (/\p{Mc}/u.test(String.fromCodePoint(mark))) return 'side';
  return isBelow(mark) ? 'below' : 'above';
};
/** Vowel signs that stand before the letter they are typed after (ি in কি). */
export const LEFT_SIGNS = new Set([0x093F, 0x094E, 0x09BF, 0x09C7, 0x09C8, 0x0A3F, 0x0ABF, 0x0B47, 0x0BC6, 0x0BC7, 0x0BC8, 0x0D46, 0x0D47, 0x0D48, 0x0DD9, 0x0DDB, 0x0F3F, 0x1031, 0x1084, 0x17C1, 0x17C2, 0x17C3, 0x1A19, 0x1B3E, 0x1B3F, 0x1BA6, 0xA9BA, 0xA9BB, 0xAA2F, 0xAA30, 0xAAEB, 0xAAEE]);
/** Whether a combining mark leaves the space over its letter free, so that i and j keep their dot. */
export const staysAbove = (cp) => !isBelow(cp) && !isOver(cp) && ![0x31B, 0x327, 0x328].includes(cp);
/** The mark that is drawn when it is not the one Unicode takes the letter apart into: Latvian and Livonian letters have a comma below, ģ a turned one above, and ď ľ Ľ ť an apostrophe at the right. */
const COMMA = new Set([0x122, 0x136, 0x137, 0x13B, 0x13C, 0x145, 0x146, 0x156, 0x157, 0x1E10, 0x1E11]);
const APOSTROPHE = new Set([0x10F, 0x13D, 0x13E, 0x165]);
export const drawnMark = (cp, mark) => (cp === 0x123 && mark === 0x327 ? 0x312 : COMMA.has(cp) && mark === 0x327 ? 0x326 : APOSTROPHE.has(cp) && mark === 0x30C ? 0x2019 : mark);
/** Characters with a width of their own that can stand in for a combining mark the font lacks. */
export const SPACING = { 0x300: 0x60, 0x301: 0xB4, 0x302: 0x2C6, 0x303: 0x2DC, 0x304: 0xAF, 0x306: 0x2D8, 0x307: 0x2D9, 0x308: 0xA8, 0x30A: 0x2DA, 0x30B: 0x2DD, 0x30C: 0x2C7, 0x327: 0xB8, 0x328: 0x2DB, 0x326: 0x2C, 0x312: 0x2018, 0x3099: 0x309B, 0x309A: 0x309C };

/** Marks that touch their letter, each with a place of its own, and the side they are on. */
export const ACCENT_SPOTS = { foot: 'below', touch: 'below', horn: 'above' };
/** The glyphs of a font that go in those places, by name. */
export const accentMarks = (p) => { const of = (cp) => p.glyphs.filter(g => !g.removed && g.unicodes[0] === cp).map(g => g.name); return { foot: of(0x328), touch: of(0x327), horn: of(0x31B) }; };

// ---------------------------------------------------------------------------
// The letter alone
// ---------------------------------------------------------------------------

/** Contours without stray points, which some fonts keep for their anchors. */
const inkOnly = perOutline((cs) => { const ink = cs.filter(c => c.length > 2); return ink.length && ink.length < cs.length ? ink : cs; });
const boxOf = perOutline(exactBounds);
const moved = (cs, dx, dy) => (dx || dy ? cs.map(c => c.map(q => ({ ...q, x: q.x + dx, y: q.y + dy }))) : cs);
/** The letter under the marks of a glyph (the o of ơ), as it stands in the glyph: built from parts, or drawn whole beside a letter of the font. */
export const letterOf = (p, gid, whole = resolveContours(p, gid), codes = null) => {
  const g = p.glyphs[gid]; const [c] = g.components || [];
  if (g.components?.length > 1 && !g.contours?.length && (g.meta?.built || g.meta?.recipe) && c.a === 1 && c.d === 1 && !c.b && !c.c) return moved(letterOf(p, c.glyph, undefined, codes), c.dx, c.dy);
  const cp = g.unicodes[0]; const first = cp === undefined ? undefined : String.fromCodePoint(cp).normalize('NFD').codePointAt(0); if (first === undefined || first === cp) return whole;
  const at = codes ? codes.get(first) ?? -1 : p.glyphs.findIndex(x => !x.removed && x.unicodes.includes(first)); if (at < 0 || at === gid) return whole;
  const plain = resolveContours(p, at); const [a, b] = [boxOf(inkOnly(plain)), boxOf(inkOnly(whole))]; const near = p.upm * 0.03;
  return a && b && Math.abs(a.xMin - b.xMin) < near && (Math.abs(a.yMin - b.yMin) < near || Math.abs(a.yMax - b.yMax) < near) ? plain : whole;
};

// ---------------------------------------------------------------------------
// The place
// ---------------------------------------------------------------------------

const leant = new WeakMap(); // glyphs → whether they show designs
/** How far the design Lean has the drawings lean, across for each unit up (the font itself still says it is upright). */
export const designLean = (p) => { const angle = sourceOf(p).settings?.designs?.slant?.angle; if (!angle) return 0; if (!leant.has(p.glyphs)) leant.set(p.glyphs, p.glyphs.some(g => g.meta?.designed?.base)); return leant.get(p.glyphs) ? Math.tan((angle * Math.PI) / 180) : 0; };
const lines = new WeakMap();
/** The heights a mark is drawn against, and how far the letters lean (units across for each unit up). */
const linesOf = (p) => {
  if (lines.has(p)) return lines.get(p);
  const topOf = (cp) => { const i = p.glyphs.findIndex(g => !g.removed && g.unicodes.includes(cp)); return i < 0 ? undefined : boxOf(inkOnly(resolveContours(p, i)))?.yMax; };
  // the drawing counts when it is not what the font says
  const height = (said, cp, share) => { const own = topOf(cp); return said > 0 && (own === undefined || Math.abs(own - said) < p.upm * 0.03) ? said : own > 0 ? own : p.upm * share; };
  const out = { xh: height(p.os2?.sxHeight, 0x78, 0.5), cap: height(p.os2?.sCapHeight, 0x48, 0.7), lean: Math.tan(((p.leans ?? (-p.post?.italicAngle || 0)) * Math.PI) / 180) + designLean(p) };
  lines.set(p, out); return out;
};
const leaning = perOutline(() => new Map());
const upright = (cs, lean) => { if (!lean) return cs; const had = leaning(cs); if (!had.has(lean)) had.set(lean, cs.map(c => c.map(q => ({ ...q, x: q.x - q.y * lean })))); return had.get(lean); };
/** The middle of the ink between two heights, or null. */
const middleOf = (cs, from, to) => {
  let lo = Infinity; let hi = -Infinity;
  for (let i = 0; i < 12; i++) { const row = inkSpans(cs, 'x', from + ((to - from) * (i + 0.5)) / 12); if (row.length) { lo = Math.min(lo, row[0][0]); hi = Math.max(hi, row[row.length - 1][1]); } }
  return lo < hi ? (lo + hi) / 2 : null;
};
/** Between the middle of a shape and the middle of the part of it that is nearest: of J the stem counts more than the hook, of ´ the foot more than the tip. */
const middles = perOutline(() => new Map());
const nearMiddle = (cs, b, top, share) => {
  const had = middles(cs); const key = top ? share : -share; if (had.has(key)) return had.get(key); const h = (b.yMax - b.yMin) * share; const mid = (b.xMin + b.xMax) / 2;
  const x = (mid + (middleOf(cs, ...(top ? [b.yMax - h, b.yMax] : [b.yMin, b.yMin + h])) ?? mid)) / 2; had.set(key, x); return x;
};

/** How far a mark was drawn from the x-height or the capitals (or the baseline): it keeps that distance on every letter. */
const gapOf = (p, mb, up) => {
  const { xh, cap } = linesOf(p); const own = (up ? [mb.yMin - xh, mb.yMin - cap] : [-mb.yMax]).find(d => d >= p.upm * 0.03 && d <= p.upm * 0.135);
  return Math.max(p.upm * 0.01, (own ?? p.upm * 0.05) + p.upm * 0.1 * (markStyle(p).gap - 0.5));
};
const lapOf = (p, mb) => (mb.yMax >= p.upm * 0.005 && mb.yMax <= p.upm * 0.1 ? 0 : mb.yMax - p.upm * 0.01); // drawn hanging from the baseline, a cedilla stays there

/** The point of a mark that meets the letter: [x, y]. Any mark of the same place set by it stands as `spotFor` sets it. */
export const accentHold = (p, contours, at, { onMark = false } = {}) => {
  const cs = inkOnly(contours); const mb = boxOf(cs); const { lean } = linesOf(p); const G = p.upm * 0.02;
  if (at === 'foot') return [r(mb.xMax), r(lapOf(p, mb))];
  if (at === 'touch') return [r((mb.xMin + mb.xMax) / 2), r(lapOf(p, mb))];
  if (at === 'horn') return [r(mb.xMin), r(mb.yMin)];
  const up = at === 'above'; const u = upright(cs, lean); const x = nearMiddle(u, boxOf(u), !up, 0.25);
  const y = onMark ? (up ? mb.yMin : mb.yMax) : up ? mb.yMin - gapOf(p, mb, true) + G : mb.yMax + gapOf(p, mb, false) - G;
  return [r(x + y * lean), r(y)];
};
/** Where the next mark meets a mark: [x, y]. */
export const accentOnMark = (p, contours, at) => { const [cs, up] = [inkOnly(contours), at === 'above']; const b = boxOf(cs); const { lean } = linesOf(p); const y = up ? b.yMax + p.upm * 0.04 : b.yMin - p.upm * 0.04; return [r((b.xMin + b.xMax) / 2 + (y - (b.yMin + b.yMax) / 2) * lean), r(y)]; };

/** From a mark at the right of the letter, pushed left until the ink is `clear` away in the rows both have: how far it moves. */
const slideIn = (letter, mark, mb, dy, clear, xMax) => {
  let dx = -Infinity; const n = 16; const h = mb.yMax - mb.yMin;
  for (let i = 0; i < n; i++) { const y = mb.yMin + (h * (i + 0.5)) / n; const m = inkSpans(mark, 'x', y)[0]; if (!m) continue;
    (clear > 0 ? [-clear, 0, clear] : [0]).forEach((off) => { const l = inkSpans(letter, 'x', y + dy + off); if (l.length) dx = Math.max(dx, l[l.length - 1][1] + clear - m[0]); }); }
  return Number.isFinite(dx) ? dx : xMax + clear - mb.xMin;
};

/**
 * How far a mark moves to stand on its letter, and the width the letter then needs.
 * @param {{ whole: object[], letter: object[], advance: number, mark: object[], at: string }} o  `whole`: the letter with the marks it has; `letter`: without them
 * @returns {{ dx: number, dy: number, by: number, advance: number }|null}  `by`: how far the letter itself moves aside
 */
export const spotFor = (p, { whole, letter = whole, advance, mark, at }) => {
  const [all, cs, m] = [whole, letter, mark].map(inkOnly); const [ab, bb, mb] = [all, cs, m].map(boxOf); if (!ab || !bb || !mb) return null;
  const em = p.upm; const { xh, cap, lean } = linesOf(p); const w = mb.xMax - mb.xMin; const h = mb.yMax - mb.yMin; const mid = (mb.xMin + mb.xMax) / 2; const midY = (mb.yMin + mb.yMax) / 2;
  const clear = em * 0.1 * markStyle(p).gap; const out = (dx, dy, more = {}) => ({ dx: r(dx), dy: r(dy), by: 0, advance, ...more });
  // round letters pass the lines a little: their accents stand level with those of flat ones
  const level = (y, ...on) => on.find(l => Math.abs(y - l) <= em * 0.02) ?? y;
  const wider = (dx) => ({ advance: Math.max(advance, r(mb.xMax + dx)) });
  if (at === 'side') return out(advance, 0);
  if (at === 'in') return out((bb.xMin + bb.xMax) / 2 - mid, (bb.yMin + bb.yMax) / 2 - midY);
  if (at === 'corner') return out(advance - em * 0.03 - mb.xMax, Math.max(ab.yMax, em * 0.8) - mb.yMax);
  if (at === 'left') return out(ab.xMin - clear - w / 2 - mid, (ab.yMin + ab.yMax) / 2 - midY);
  if (at === 'before') { // the letter makes room at its left for the mark, less where it leans away from it
    const y = ab.yMax - h / 2; const xs = inkSpans(all, 'x', y); const by = Math.max(0, r(w + clear - (xs.length ? xs[0][0] - ab.xMin : 0)));
    return { dx: r(ab.xMin + w / 2 - mid), dy: r(y - midY), by, advance: advance + by };
  }
  if (at === 'horn') { // at the shoulder, drawn against the x-height or in its middle there, and grown into the letter
    let dy = mb.yMin < xh && mb.yMax > xh ? level(bb.yMax, xh, cap) - xh : bb.yMax - midY; const at0 = () => slideIn(cs, m, mb, dy, -em * 0.02, bb.xMax); let dx = at0();
    // on a round letter it comes down to where it meets the side, not the top
    let side = -Infinity; for (let i = 0; i < 12; i++) { const row = inkSpans(cs, 'x', bb.yMax - ((bb.yMax - bb.yMin) * (i + 0.5)) / 24); if (row.length) side = Math.max(side, row[row.length - 1][1]); }
    const [x0, y0] = [dx, dy]; for (let i = 0; i < 20 && dx + mb.xMin < side - w * 0.5; i++) { dy -= em * 0.01; dx = at0(); }
    if (dx + mb.xMin < side - w * 0.5) [dx, dy] = [x0, y0];
    return out(dx, dy, wider(dx));
  }
  if (at === 'right') { const dy = mb.yMax > Math.max(xh, bb.yMax - em * 0.03) ? 0 : bb.yMax - mb.yMax; const dx = slideIn(cs, m, mb, dy, em * 0.04, bb.xMax); return out(dx, dy, wider(dx)); }
  if (at === 'foot' || at === 'touch') {
    const row = inkSpans(cs, 'x', bb.yMin + em * 0.02); const dy = level(bb.yMin, 0) - lapOf(p, mb); if (!row.length) return out((bb.xMin + bb.xMax) / 2 - mid, dy);
    if (at === 'foot') return out(row[row.length - 1][1] - mb.xMax, dy); // hangs from the right foot
    // under the middle, or under the foot next to it where the letter is open there
    const x = nearMiddle(cs, bb, false, 0.5); const far = ([a, b]) => Math.max(0, a - x, x - b); const foot = row.reduce((a, b) => (far(b) < far(a) - 1 ? b : a)); return out((far(foot) ? (foot[0] + foot[1]) / 2 : x) - mid, dy);
  }
  if (at === 'shin' || at === 'sin') { const [u, v] = [cs, m].map(x => boxOf(upright(x, lean))); const dy = level(bb.yMax, xh, cap) + gapOf(p, mb, true) - mb.yMin; return out((at === 'shin' ? u.xMax - v.xMax : u.xMin - v.xMin) + dy * lean, dy); }
  const up = at === 'above'; const ul = upright(cs, lean); const um = upright(m, lean); const ulb = boxOf(ul); const umb = boxOf(um);
  const x = nearMiddle(ul, ulb, up, 0.5); const hold = nearMiddle(um, umb, !up, 0.25); const place = (y) => out(x - hold + (y - (up ? mb.yMin : mb.yMax)) * lean, y - (up ? mb.yMin : mb.yMax));
  // on a mark that is there already
  if (whole !== letter) {
    const edge = up ? bb.yMax : bb.yMin; let far = edge; const ua = upright(all, lean);
    for (let i = 0; i <= 12; i++) { const col = inkSpans(ua, 'y', x - hold + umb.xMin + ((umb.xMax - umb.xMin) * i) / 12); if (col.length) far = up ? Math.max(far, col[col.length - 1][1]) : Math.min(far, col[0][0]); }
    if (Math.abs(far - edge) > em * 0.02) return place(up ? far + clear * 0.8 : far - clear * 0.8);
  }
  if (up) return place(level(bb.yMax, xh, cap) + gapOf(p, mb, true));
  const gap = gapOf(p, mb, false);
  if (bb.yMin < -em * 0.1) { // beside a tail, where there is room for it over the rest of the letter (ỵ)
    let right = -Infinity; for (let i = 0; i <= 8; i++) { const row = inkSpans(cs, 'x', -gap - h + (h * i) / 8); if (row.length) right = Math.max(right, row[row.length - 1][1]); }
    const dx = right + em * 0.04 - mb.xMin; if (Number.isFinite(right) && mb.xMax + dx <= bb.xMax) return out(dx, -gap - mb.yMax);
  }
  return place(level(bb.yMin, 0) - gap);
};
