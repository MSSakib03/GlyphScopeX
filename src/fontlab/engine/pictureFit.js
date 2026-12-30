// Where a traced letter goes: a photo of a letter says nothing about its size, so the ink is
// scaled to where that letter usually sits (baseline to headline for ক, x-height for n, under
// the baseline for ু), and gets the side bearings its script uses.

import { sourceOf } from './source';
import { drawnMark, placeOf } from './accentSpots';

// Small letters of Latin, Greek and Cyrillic that go above the x-height and below the baseline; the others stand between the two
const TALL = new Set('bdfhijkltßþðđħłŧƀƃɓɗƙſβδζθλξбђћіјѣфѱ'); const LOW = new Set('gjpqyþŋƞɋβγζημξρφχψςруфјђҙ'); const TAIL = new Set('QДЦЩдцщџЏ');
// Signs of the Indic blocks by their place in the block (the blocks share their layout)
const INDIC_BELOW = new Set([0x3C, 0x41, 0x42, 0x43, 0x44, 0x4D, 0x62, 0x63]);
const INDIC_ABOVE = new Set([0x01, 0x02]);
const INDIC_TALL = new Set([0x3F, 0x40, 0x4C, 0x57]); // signs with a flourish above the headline
// the letters and signs whose flourish goes over the headline as that of ি does: ই উ ট ঠ ঐ, ई ओ ो, ਇ ਓ, એ ઓ, and the chillus of Malayalam
const INDIC_FLOURISH = new Set([0x904, 0x908, 0x90D, 0x90E, 0x910, 0x911, 0x912, 0x913, 0x914, 0x93B, 0x949, 0x94A, 0x94B, 0x94F, 0x950, 0x972, 0x973, 0x974, 0x975, 0x987, 0x988, 0x989, 0x98A, 0x990, 0x994, 0x99F, 0x9A0, 0x9C8,
  0xA07, 0xA08, 0xA09, 0xA0A, 0xA0F, 0xA10, 0xA13, 0xA14, 0xA73, 0xA74, 0xA8D, 0xA8F, 0xA90, 0xA91, 0xA93, 0xA94, 0xAC9, 0xACB, 0xAD0, 0xD54, 0xD55, 0xD56, 0xD7A, 0xD7B, 0xD7C, 0xD7D, 0xD7E, 0xD7F]);
const INDIC_LEVEL = new Set([0xBD7, 0xCCC, 0xD4C, 0xD57]); // as tall as a letter, where ৌ goes over it: ௗ ೌ ൌ ൗ
const INDIC_RINGS = new Set([0x982, 0xC01, 0xC02, 0xC82, 0xD02]); // an anusvara that stands on the baseline: Bangla, Telugu (its candrabindu too), Kannada, Malayalam
// …and the signs that do not stand where the others of their place do (as the fonts of these scripts have them)
const INDIC_OVER = new Set([0x93A, 0x945, 0x946, 0x947, 0x948, 0x900, 0x951, 0x953, 0x954, 0x955, 0x9FE, 0xA47, 0xA48, 0xA4B, 0xA4C, 0xA70, 0xA71, 0xAC5, 0xAC7, 0xAC8, 0xAFA, 0xAFB, 0xAFC, 0xAFD, 0xAFE, 0xAFF, 0xB3F, 0xB56, 0xBC0, 0xBCD, 0xC00, 0xC04, 0xD00, 0xD3B, 0xD3C, 0xD4D, 0xD4E]); // wholly above the letter: े ੈ ੱ ે ି ் ്
const INDIC_UNDER = new Set([0x952, 0x956, 0x957, 0xA51, 0xA75]); // wholly below it
const INDIC_CREST = new Set([0xC3F, 0xC40, 0xC46, 0xC47, 0xC4A, 0xC4B, 0xC4C, 0xC4D, 0xCBF, 0xCC6, 0xCCD]); // over the letter's shoulder: ి ె ్ ಿ ್
const INDIC_BESIDE = new Set([0xBC1, 0xBC2, 0xC41, 0xC42, 0xCC1, 0xCC2]); // on the line, beside the letter: ు ು
const INDIC_WHOLE = new Set([0xD41, 0xD42, 0xD43, 0xD44]); // beside it, with a tail below: ു
const HIGH = new Set(['"', "'", '*', '`', '^', '°', '‘', '’', '“', '”', '‛', '‟', '′', '″', 'ª', 'º'].map(ch => ch.codePointAt(0)));
const BENGALI_FLOURISH = 1.46; // how high such a flourish goes, as a share of the height of ক: the median of the 173 Bengali fonts measured (1.45 to 1.47 for each of the letters)
const isIndic = (cp) => cp >= 0x900 && cp < 0xD80;

/** The bottom and top (font units) a character's ink usually reaches. */
export const letterSpan = (p, cp) => {
  const asc = p.hhea?.ascender ?? p.upm * 0.8; const desc = p.hhea?.descender ?? -p.upm * 0.2;
  const cap = p.os2?.sCapHeight || asc * 0.85; const xh = p.os2?.sxHeight || cap * 0.7;
  const head = sourceOf(p).settings?.headline;
  if (cp === undefined || cp === null) return { bottom: 0, top: head || cap };
  if (isIndic(cp)) {
    const top = head || cap; const at = cp & 0x7F;
    if (INDIC_CREST.has(cp)) return { bottom: 0.6 * top, top: 1.13 * top };
    if (INDIC_BESIDE.has(cp)) return { bottom: 0, top };
    if (INDIC_WHOLE.has(cp)) return { bottom: desc * 0.85, top };
    if (INDIC_UNDER.has(cp) || (INDIC_BELOW.has(at) && !INDIC_OVER.has(cp))) return { bottom: desc * 0.85, top: -0.02 * p.upm };
    if (INDIC_OVER.has(cp) || (INDIC_ABOVE.has(at) && !INDIC_RINGS.has(cp))) return { bottom: top + 0.03 * p.upm, top: Math.max(asc, top + 0.2 * p.upm) };
    if ((INDIC_TALL.has(at) && !INDIC_LEVEL.has(cp)) || INDIC_FLOURISH.has(cp)) return { bottom: 0, top: cp >= 0x980 && cp < 0xA00 ? top * BENGALI_FLOURISH : Math.max(asc, top * 1.2) };
    return { bottom: 0, top };
  }
  const ch = String.fromCodePoint(cp);
  if (/[\p{Ll}\p{Lu}]/u.test(ch)) {
    // a letter with accents: the letter's own span, and room for each of them
    const [base, ...marks] = ch.normalize('NFD'); const at = marks.map(m => placeOf(base.codePointAt(0), drawnMark(cp, m.codePointAt(0)))); const above = at.filter(x => x === 'above').length; const below = at.some(x => x === 'below' || x === 'touch' || x === 'foot');
    const small = /\p{Ll}/u.test(base); const dotless = above > 0 && 'ijі'.includes(base);
    const top = !small || (TALL.has(base) && !dotless) ? cap : xh; const bottom = small && LOW.has(base) ? desc * 0.9 : TAIL.has(base) ? cap * (base === 'Q' ? -0.07 : -0.18) : 0;
    return { bottom: below ? Math.min(bottom, cap * -0.27) : bottom, top: top + above * cap * 0.23 };
  }
  if (HIGH.has(cp)) return { bottom: cap * (cp === 0x2A ? 0.55 : 0.65), top: cap };
  if (cp === 0x3A) return { bottom: 0, top: xh };
  if (cp === 0x2C || cp === 0x3B || cp === 0x201A || cp === 0x201E) return { bottom: desc * 0.4, top: cp === 0x3B ? xh : p.upm * 0.12 };
  if (cp === 0x2E) return { bottom: 0, top: p.upm * 0.12 };
  if (cp === 0x2D || cp === 0x2013 || cp === 0x2014) return { bottom: xh * 0.42, top: xh * 0.56 };
  if (cp >= 0x300 && cp < 0x370) return { bottom: cap * 1.05, top: cap * 1.25 };
  return { bottom: 0, top: cap };
};

/** Side bearings for a traced letter: none where a headline must join its neighbours. */
export const letterSides = (p, cp) => {
  const head = sourceOf(p).settings?.headline;
  if (cp !== undefined && cp !== null && isIndic(cp) && (head || (cp >= 0x900 && cp < 0xA80))) return 0;
  return Math.round(p.upm * 0.06);
};

/**
 * Where a picture goes so that its ink fills the letter's span. `box` is the ink in pixels.
 * @returns {{ x, y, w, h }} the picture's top-left corner and size in font units
 */
export const fitPicture = (p, cp, { width, height }, box) => {
  if (!box) return null;
  const { bottom, top } = letterSpan(p, cp);
  const k = Math.min((top - bottom) / Math.max(1, box.y1 - box.y0), (p.upm * 1.6) / Math.max(1, box.x1 - box.x0));
  return { x: Math.round(letterSides(p, cp) - box.x0 * k), y: Math.round(bottom + box.y1 * k), w: Math.max(1, Math.round(width * k)), h: Math.max(1, Math.round(height * k)) };
};

/**
 * Units per pixel for a page of letters: each letter says how large the page must be for it to
 * reach its usual height, and the middle answer is used for all, so they keep their proportions.
 * Only letters whose height is known (Latin and the Indic scripts) are asked; null without any.
 * @param {{ cp:number, box:{y0:number}, baseline:number|null }[]} items
 */
export const pageScale = (p, items) => {
  const asks = items.filter(it => it.baseline !== null && it.baseline - it.box.y0 > 2 && (isIndic(it.cp) || /[A-Za-z0-9]/.test(String.fromCodePoint(it.cp))))
    .map(it => ({ up: it.baseline - it.box.y0, ...letterSpan(p, it.cp) }))
    .filter(a => a.bottom <= 0 && a.top > 0).map(a => a.top / a.up).sort((a, b) => a - b);
  return asks.length ? asks[asks.length >> 1] : null;
};
