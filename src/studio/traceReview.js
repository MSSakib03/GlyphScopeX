// A sheet of letters under review. The tracing engine (engine/traceSheet.js) finds the shapes on the page and
// gives each the letter it takes it for; here is what the writer does with that answer before anything goes
// into the font: join two shapes that are one letter (the dot of an i, a part of a Bangla letter that stands
// by itself), cut one shape that is two letters, type another letter over a box, leave a box out, move a
// row's baseline. The changes are kept apart from the engine's answer (`edits`), so the answer can be made
// again (another text, another threshold) and the changes that still fit are laid over it once more.
// Plain values in, plain values out: nothing of the page.

import { SCRIPT_BY_ID, scriptOf, mainScriptOf, consonantsOf } from '../fontlab/engine/scripts';
import { pageScale } from '../fontlab/engine/pictureFit';

const median = (list) => { if (!list.length) return 0; const s = [...list].sort((a, b) => a - b); return s[s.length >> 1]; };
const chr = (cp) => String.fromCodePoint(cp);

// --- the text ------------------------------------------------------------------------------------------

// Letters with a dot below that Unicode keeps apart when it composes (য়, ड़ ...): typed in two parts, they are one letter.
const KEPT_APART = new Map([0x958, 0x959, 0x95A, 0x95B, 0x95C, 0x95D, 0x95E, 0x95F, 0x9DC, 0x9DD, 0x9DF, 0xA33, 0xA36, 0xA59, 0xA5A, 0xA5B, 0xA5E, 0xB5C, 0xB5D].map((cp) => { const ch = chr(cp); return [ch.normalize('NFD'), ch]; }));
const UNSEEN = /^(?:\p{Cc}|\p{Cf}|[\u2028\u2029]|[\uFE00-\uFE0F])$/u; // controls, joiners, marks of direction, variation selectors
const BREAK = /[\n\r\u2028\u2029]/u;

/** A font's letters that are written as a letter and its marks: the decomposed form → the one character. */
export const wholeOf = (project) => {
  const whole = new Map();
  project.glyphs.forEach((g) => { if (!g.removed) g.unicodes.forEach((cp) => { const ch = chr(cp); const apart = ch.normalize('NFD'); if (apart !== ch) whole.set(apart, ch); }); });
  return whole;
};

/**
 * What was typed for a sheet, as the list the engine takes: one string for each letter, ' ' between words and
 * '\n' between lines. A letter typed with its mark (e and ´, য and ়) is the one character it stands for; where
 * there is none the mark counts by itself, and `loose` says so. A mark typed after a space stands by itself.
 * @returns {{ list: string[], letters: string[], lines: number, loose: boolean }}
 */
export const sheetText = (text, whole = null) => {
  const list = []; let loose = false;
  const put = (ch) => { if (!UNSEEN.test(ch)) list.push(ch); };
  (String(text ?? '').match(/\P{M}\p{M}*|\p{M}/gu) || []).forEach((group) => {
    const chars = [...group];
    if (!chars[0].trim()) { list.push(BREAK.test(chars[0]) ? '\n' : ' '); chars.slice(1).forEach(put); return; }
    const apart = group.normalize('NFD'); const one = whole?.get(apart) ?? KEPT_APART.get(apart) ?? group.normalize('NFC');
    if ([...one].length === 1) { put(one); return; }
    const shown = chars.filter(ch => !UNSEEN.test(ch));
    if (shown.length > 1) loose = true;
    shown.forEach(put);
  });
  const letters = list.filter(ch => ch.trim());
  let lines = 0; let open = false; list.forEach((ch) => { if (ch === '\n') open = false; else if (ch.trim() && !open) { open = true; lines++; } });
  return { list, letters, lines, loose };
};

// --- quick texts for the box "What is written on the sheet?" -----------------------------------------------

const CASED = { Latn: [['A', 'Z'], ['a', 'z']], Grek: [['Α', 'Ω'], ['α', 'ω']], Cyrl: [['А', 'Я'], ['а', 'я']] };
const ZERO = { Beng: '০', Deva: '०', Arab: '٠', Guru: '੦', Gujr: '૦', Orya: '୦', Taml: '௦', Telu: '౦', Knda: '೦', Mlym: '൦', Thai: '๐', Laoo: '໐', Khmr: '០', Mymr: '၀', Tibt: '༠' };
const span = (a, b) => { const out = []; for (let cp = a.codePointAt(0); cp <= b.codePointAt(0); cp++) { const ch = chr(cp); if (/[\p{L}\p{N}]/u.test(ch)) out.push(ch); } return out; };
const shortName = (id) => (SCRIPT_BY_ID[id]?.name || id).replace(/\s*\(.*\)\s*$/, '');
const inRanges = (ranges) => (ranges || []).flatMap(([a, b]) => Array.from({ length: b - a + 1 }, (_, i) => a + i));

/**
 * Texts to fill the box with in one tap, from the scripts the font is for: capitals, small letters and figures
 * for Latin, Greek and Cyrillic; consonants, vowels with their signs, and figures for a script that has them
 * (Bangla, Devanagari ...); else the letters of that script the font has. Each letter stands apart, so a sign
 * is not laid on the letter before it.
 * @returns {{ id: string, label: string, text: string }[]}
 */
export const sheetPresets = (project) => {
  const count = new Map();
  project.glyphs.forEach((g) => { if (g.removed) return; g.unicodes.forEach((cp) => { const id = scriptOf(cp); if (SCRIPT_BY_ID[id] && /\p{L}/u.test(chr(cp))) count.set(id, (count.get(id) || 0) + 1); }); });
  const main = mainScriptOf(project);
  const ids = [...new Set([main, ...[...count.entries()].sort((a, b) => b[1] - a[1]).map(e => e[0]), 'Latn'])].filter(id => SCRIPT_BY_ID[id]).slice(0, 3);
  if (!ids.includes('Latn')) ids[ids.length - 1] = 'Latn';
  const out = []; const add = (id, label, letters) => { if (letters.length) out.push({ id, label, text: letters.join(' ') }); };
  ids.forEach((id) => {
    const s = SCRIPT_BY_ID[id]; const name = shortName(id);
    if (CASED[id]) CASED[id].forEach(([a, b]) => add(`${id}-${a}`, `${a}–${b}`, span(a, b)));
    else if (s.consonants || s.vowels) {
      add(`${id}-consonants`, `${name} consonants`, consonantsOf(id).map(chr));
      const vowels = inRanges(s.vowels).filter(cp => /\p{L}/u.test(chr(cp))).map(chr);
      // the signs: the marks of the script's own block, the joining sign (hasanta) left out: it is not written by itself
      const first = (s.consonants || s.vowels)[0][0]; const block = first - (first % 0x80);
      const signs = Array.from({ length: 0x80 }, (_, i) => block + i).filter(cp => cp !== s.virama && scriptOf(cp) === id && /\p{M}/u.test(chr(cp))).map(chr);
      add(`${id}-vowels`, `${name} vowels and signs`, [...vowels, ...signs]);
    } else add(`${id}-letters`, `${name} letters`, [...new Set(project.glyphs.flatMap(g => (g.removed ? [] : g.unicodes.filter(cp => scriptOf(cp) === id && /\p{L}/u.test(chr(cp))))))].sort((a, b) => a - b).slice(0, 120).map(chr));
    if (ZERO[id]) { const z = ZERO[id].codePointAt(0); add(`${id}-digits`, `${ZERO[id]}–${chr(z + 9)}`, Array.from({ length: 10 }, (_, i) => chr(z + i))); }
  });
  add('digits', '0–9', span('0', '9'));
  return out;
};

// --- the review ------------------------------------------------------------------------------------------

/** No changes by hand. */
export const NO_EDITS = Object.freeze({ merges: [], splits: {}, out: [], typed: {}, bases: {} });
/** A shape's name among the shapes of one answer: its box. */
export const boxKey = (b) => `${b.x0},${b.y0},${b.x1},${b.y1}`;
const partKey = (key, k) => `${key}#${k}`;
const boxOfKey = (key) => key.split('#')[0];

/** The ink of a box between two columns of the page: its own box, and whether the cut at `xa` goes through ink. */
const partRect = (b, xa, xb) => {
  const c = b.cut; const whole = { x0: xa, y0: b.y0, x1: xb, y1: b.y1 };
  if (!c?.mask) return whole;
  let x0 = xb; let x1 = xa; let y0 = b.y1; let y1 = b.y0;
  const from = Math.max(0, xa - c.x); const to = Math.min(c.width, xb - c.x);
  for (let y = 0; y < c.height; y++) { const r = y * c.width; for (let x = from; x < to; x++) if (c.mask[r + x]) { const px = x + c.x; const py = y + c.y; if (px < x0) x0 = px; if (px >= x1) x1 = px + 1; if (py < y0) y0 = py; if (py >= y1) y1 = py + 1; } }
  return x1 > x0 ? { x0, y0, x1, y1 } : whole;
};
const inkAt = (b, x) => {
  const c = b.cut; if (!c?.mask) return true;
  const cx = x - c.x; if (cx < 1 || cx >= c.width) return false;
  for (let y = 0; y < c.height; y++) if (c.mask[y * c.width + cx] && c.mask[y * c.width + cx - 1]) return true;
  return false;
};

/**
 * Where a shape is best cut in two: the column with the least ink, not far from the middle. From the shape's own
 * cut-out mask (the answer's `cut`); the middle without one.
 */
export const splitPlace = (box, xa = box.x0, xb = box.x1) => {
  const c = box.cut; const mid = Math.round((xa + xb) / 2); const wide = xb - xa;
  if (!c?.mask || wide < 6) return mid;
  let best = mid; let least = Infinity;
  for (let x = xa + Math.max(2, Math.round(wide * 0.15)); x <= xb - Math.max(2, Math.round(wide * 0.15)); x++) {
    const cx = x - c.x; if (cx < 0 || cx >= c.width) continue;
    let ink = 0; for (let y = 0; y < c.height; y++) if (c.mask[y * c.width + cx]) ink++;
    const cost = ink / Math.max(1, c.height) + 0.35 * Math.abs(x - mid) / wide;
    if (cost < least) { least = cost; best = x; }
  }
  return best;
};

/** The shapes of an answer as the pieces the writer's changes work on: a whole box, or its parts where it was cut by hand. */
const atomsOf = (sheet, edits) => {
  const atoms = [];
  sheet.boxes.forEach((b, bi) => {
    const key = boxKey(b); const side = (v) => (Number.isFinite(v) ? v : 0);
    const cuts = [...new Set(edits.splits?.[key] || [])].filter(x => x > b.x0 + 1 && x < b.x1 - 1).sort((p, q) => p - q);
    const common = { box: bi, row: b.row, base: b.base ?? b.y1 };
    if (!cuts.length) { atoms.push({ ...common, key, part: -1, x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1, from: null, to: null, letter: b.letter ?? null, at: b.letter ? b.at : -1, confidence: b.confidence ?? 0, note: b.note || null, left: side(b.left), right: side(b.right), parts: b.parts || 1 }); return; }
    const edges = [b.x0, ...cuts, b.x1]; const n = edges.length - 1; const inner = Math.min(side(b.left), side(b.right));
    const first = sheet.rtl ? n - 1 : 0; // the part read first keeps the box's letter
    const made = [];
    for (let k = 0; k < n; k++) {
      const r = partRect(b, edges[k], edges[k + 1]);
      made.push({ ...common, key: partKey(key, k), part: k, ...r, from: edges[k], to: edges[k + 1], letter: k === first ? b.letter ?? null : null, at: k === first && b.letter ? b.at : -1, confidence: k === first ? Math.min(b.confidence ?? 0, 0.5) : 0, note: k === first && b.letter ? 'cut by hand' : 'extra',
        left: k === 0 ? side(b.left) : inkAt(b, edges[k]) ? 0 : inner, right: k === n - 1 ? side(b.right) : inkAt(b, edges[k + 1]) ? 0 : inner, parts: 1 });
    }
    atoms.push(...(sheet.rtl ? made.reverse() : made));
  });
  return atoms;
};

/** The letters of the text behind an answer, in the order they were typed, each with the run it belongs to (its row, when rows and lines pair). */
const textLetters = (sheet) => {
  const run = (row) => (sheet.byLine ? row : 0);
  const all = [...sheet.boxes.filter(b => b.letter && b.at >= 0).map(b => ({ letter: b.letter, at: b.at, run: run(b.row) })), ...(sheet.missing || []).map(m => ({ letter: m.letter, at: m.at, run: run(m.row) }))];
  return all.sort((a, b) => a.at - b.at);
};

/**
 * The answer with the writer's changes laid over it.
 * @param {object} sheet  what the `letters` job gives (boxes, rows, missing, byLine, rtl)
 * @param {object} edits  { merges: [[key, ...]], splits: { boxKey: [x, ...] }, out: [key], typed: { key: letter }, bases: { row: dy } }
 * @returns {{ items: object[], missing: { letter, at }[], rows: object[], counts: { letters, found, place, extra, out } }}
 *   items, in reading order: { key, index, atoms, x0, y0, x1, y1, row, base, left, right, letter, at, confidence, low,
 *   note, out, typed, merged, split, twice }. `place`: how many letters would go into the font now.
 */
export const reviewOf = (sheet, given = NO_EDITS) => {
  const edits = sheet.columns ? { ...given, merges: [], splits: {} } : given; // (columns and squares have joins and cuts of their own, made before: withColumnOps. Those made while the sheet was read in rows are not for them)
  const atoms = atomsOf(sheet, edits); const byKey = new Map(atoms.map(a => [a.key, a]));
  const groups = (edits.merges || []).map(g => g.filter(k => byKey.has(k))).filter(g => g.length > 1);
  const groupOf = new Map(); groups.forEach((g, gi) => g.forEach(k => groupOf.set(k, gi)));
  const run = (row) => (sheet.byLine ? row : 0);
  const itemOf = (list) => {
    const main = list.reduce((p, q) => (q.y1 - q.y0 > p.y1 - p.y0 ? q : p)); const lettered = list.find(a => a.letter) || null;
    const byX = [...list].sort((p, q) => p.x0 - q.x0); const last = list.reduce((p, q) => (q.x1 > p.x1 ? q : p));
    const key = list.length === 1 ? list[0].key : list.map(a => a.key).sort().join('+');
    const merged = list.length > 1; const split = list.some(a => a.part >= 0);
    return { key, atoms: list, x0: byX[0].x0, y0: Math.min(...list.map(a => a.y0)), x1: last.x1, y1: Math.max(...list.map(a => a.y1)), row: main.row, run: run((lettered || main).row),
      base: main.base + (edits.bases?.[main.row] || 0), left: byX[0].left, right: last.right, letter: lettered?.letter ?? null, at: lettered ? lettered.at : -1,
      confidence: lettered ? (merged ? Math.min(lettered.confidence, 0.5) : lettered.confidence) : 0, note: merged ? 'joined by hand' : list[0].note, merged, split,
      out: (edits.out || []).includes(key) || list[0].note === 'left out', typed: false, twice: false };
  };
  const items = []; const made = new Set();
  atoms.forEach((a) => { const gi = groupOf.get(a.key); if (gi === undefined) items.push(itemOf([a])); else if (!made.has(gi)) { made.add(gi); items.push(itemOf(groups[gi].map(k => byKey.get(k)))); } });
  const letters = textLetters(sheet);
  // a run the writer changed (joined, cut, left out) that now has as many shapes as letters: they pair in order
  const touched = new Set(items.filter(it => it.merged || it.split || it.out).map(it => it.run));
  touched.forEach((r) => {
    const live = items.filter(it => it.run === r && !it.out); const mine = letters.filter(l => l.run === r);
    if (live.length !== mine.length) return;
    live.forEach((it, i) => { it.letter = mine[i].letter; it.at = mine[i].at; it.confidence = 1; if (it.note === 'extra') it.note = null; });
  });
  items.forEach((it, index) => {
    it.index = index;
    if (it.out) { it.letter = null; it.at = -1; it.confidence = 0; it.note = 'left out'; return; }
    const typed = edits.typed?.[it.key];
    if (typed) { it.letter = typed; it.typed = true; it.confidence = 1; if (it.note === 'extra') it.note = null; } else if (!it.letter && !it.note) it.note = 'extra';
  });
  const used = new Set(items.filter(it => !it.out && it.at >= 0).map(it => it.at));
  const missing = letters.filter(l => !used.has(l.at)).map(l => ({ letter: l.letter, at: l.at }));
  // a letter typed on a box by hand is not missing
  items.forEach((it) => { if (!it.typed) return; const k = missing.findIndex(m => m.letter === it.letter); if (k >= 0) missing.splice(k, 1); });
  const seen = new Set();
  items.forEach((it) => { if (!it.letter) return; if (seen.has(it.letter)) it.twice = true; else seen.add(it.letter); it.low = !it.typed && it.confidence < 0.6; });
  const rows = (sheet.rows || []).map(r => ({ ...r, moved: edits.bases?.[r.index] || 0 }));
  return { items, missing, rows, counts: { letters: letters.length, found: letters.length - missing.length, place: seen.size, extra: items.filter(it => !it.out && !it.letter).length, out: items.filter(it => it.out).length } };
};

/** The count line under the page: "38 of 40 letters found. 2 missing: q z". `ok`: nothing is missing and no shape is without a letter. */
export const countLine = (review) => {
  const { letters, found, extra } = review.counts; const miss = review.missing;
  let text = `${found} of ${letters} ${letters === 1 ? 'letter' : 'letters'} found`;
  if (miss.length) text += `: ${miss.length} missing: ${miss.slice(0, 12).map(m => m.letter).join(' ')}${miss.length > 12 ? ' …' : ''}`;
  text += '.';
  if (extra) text += ` ${extra} ${extra === 1 ? 'shape has' : 'shapes have'} no letter.`;
  const twice = review.items.filter(it => it.twice).length;
  if (twice) text += ` ${twice} ${twice === 1 ? 'letter is' : 'letters are'} on the sheet again: the first is used.`;
  return { text, ok: !miss.length && !extra && !twice };
};

/**
 * Whether the page is the sheet it is said to be, before anybody goes through its boxes (T17).
 * @returns {string|null}  why it does not look like it, in plain words; null when it does
 */
export const sheetVerdict = (review, sheet) => {
  const { letters, found } = review.counts; const shapes = sheet.boxes.length; if (!letters) return null;
  if (!shapes) return 'No letters were found on this picture: it is empty, too pale, or the ink and paper are told apart wrongly.';
  if (shapes < letters * 0.4 && letters - shapes > 3) return `Only ${shapes} ${shapes === 1 ? 'shape was' : 'shapes were'} found for the ${letters} letters typed: the letters may run together, or part of the page is missing.`;
  if (shapes > letters * 3 && shapes - letters > 12) return `${shapes} shapes were found for the ${letters} letters typed: this may be another page, or the paper has marks that are read as ink.`;
  if (letters >= 8 && found < letters * 0.5) return `Only ${found} of the ${letters} letters typed fit the shapes on the page: check that the letters are typed in the order they stand, row by row.`;
  return null;
};

/**
 * The writer's own joins and cuts laid over what the older way found, before the letters are given out: in columns and
 * squares every later letter moves up or down by them.
 * @param {{ join?: string[], cut?: string, at?: number, axis?: 'x'|'y' }[]} ops  names are boxKey of the boxes as they stand when the op is made
 * @param {boolean} rtl  rows are read from the right: of a box cut in two the right part comes first
 */
export const withColumnOps = (seg, ops = [], rtl = false) => ops.reduce((s, op) => ({ ...s, lines: s.lines.map((line) => {
  if (op.join) {
    const mine = line.boxes.filter(b => op.join.includes(boxKey(b))); if (mine.length < 2) return line;
    const one = { x0: Math.min(...mine.map(b => b.x0)), y0: Math.min(...mine.map(b => b.y0)), x1: Math.max(...mine.map(b => b.x1)), y1: Math.max(...mine.map(b => b.y1)), ids: mine.every(b => b.ids) ? [...new Set(mine.flatMap(b => b.ids))] : undefined };
    return { ...line, boxes: line.boxes.flatMap(b => (b === mine[0] ? [one] : mine.includes(b) ? [] : [b])) };
  }
  const at = line.boxes.findIndex(b => boxKey(b) === op.cut); if (at < 0) return line; const b = line.boxes[at]; const parts = op.axis === 'y' ? [{ ...b, y1: op.at }, { ...b, y0: op.at }] : [{ ...b, x1: op.at }, { ...b, x0: op.at }]; if (rtl && op.axis === 'x') parts.reverse();
  return { ...line, boxes: [...line.boxes.slice(0, at), ...parts, ...line.boxes.slice(at + 1)] };
}) }), seg);
/** Where a box of a column (axis 'y') or a square row (axis 'x') is best cut in two: the thinnest line across it, not far from the middle. null: too small to cut. */
export const columnCut = (seg, box, axis, mask, w) => {
  const [lo, hi, a, b] = axis === 'y' ? [box.y0, box.y1, box.x0, box.x1] : [box.x0, box.x1, box.y0, box.y1]; const long = hi - lo; if (long < 8) return null; const own = box.ids && seg.labels ? new Set(box.ids) : null;
  let best = null; let least = Infinity;
  for (let k = lo + Math.round(long * 0.2); k <= hi - Math.round(long * 0.2); k++) { let ink = 0; for (let j = a; j < b; j++) { const i = axis === 'y' ? k * w + j : j * w + k; if (mask[i] && (!own || own.has(seg.labels[i]))) ink++; } const cost = ink / (b - a) + (0.35 * Math.abs(k - (lo + hi) / 2)) / long; if (cost < least) { least = cost; best = k; } }
  return best;
};
/**
 * The answer of the older way of cutting a sheet (imageTrace.js: columns read downwards, square characters in
 * parts) in the shape the review takes: the shapes get the letters in reading order, the ones left out get none.
 * `columns` says so: joins and cuts are laid over `seg` before (withColumnOps), not over the answer.
 * @param seg      what segmentSheet gives: { lines: [{ boxes, baseline, vertical }] }
 * @param letters  the letters typed, in order
 * @param out      the names (boxKey) of the shapes left out
 */
export const columnSheet = (seg, letters, out = []) => {
  const gone = new Set(out); const boxes = []; let at = 0;
  seg.lines.forEach((line, row) => line.boxes.forEach((b) => {
    const left = gone.has(boxKey(b)); const letter = !left && at < letters.length ? letters[at] : null;
    boxes.push({ x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1, index: boxes.length, row, line, source: b, base: line.baseline ?? b.y1, letter, at: letter ? at : -1, confidence: letter ? 1 : 0, note: left || letter ? null : 'extra' /* (that it was left out by hand, and can be taken in again, the review says from the same list) */, left: 0, right: 0, parts: 1 });
    if (letter) at++;
  }));
  const missing = letters.slice(at).map((letter, i) => ({ letter, at: at + i, row: -1, before: -1 }));
  // (a row of squares has a baseline to move; a column has none)
  const rows = seg.lines.flatMap((line, index) => (line.vertical || line.baseline === null || line.baseline === undefined || !line.boxes.length ? [] : [{ index, x0: Math.min(...line.boxes.map(b => b.x0)), x1: Math.max(...line.boxes.map(b => b.x1)), y0: line.top, y1: line.bottom, base: { a: line.baseline, b: 0 } }]));
  return { boxes, rows, missing, extra: boxes.filter(b => b.note === 'extra').map(b => b.index), fits: !missing.length && boxes.every(b => b.note !== 'extra'), say: null, byLine: false, rtl: false, columns: true, counts: { shapes: boxes.length, letters: letters.length, rows: seg.lines.length, lines: 1 } };
};

/** The one letter typed over a box: the last one typed, a letter with its mark as the font's one character for them. */
export const typedLetter = (value, whole = null) => {
  const groups = String(value ?? '').match(/\P{M}\p{M}*|\p{M}/gu) || []; const last = groups.filter(x => x.trim()).pop(); if (!last) return '';
  const one = whole?.get(last.normalize('NFD')) ?? KEPT_APART.get(last.normalize('NFD')) ?? last.normalize('NFC');
  return [...one].length === 1 ? one : [...last].pop();
};

// --- the writer's changes ----------------------------------------------------------------------------------

const clean = (e) => ({ merges: (e.merges || []).filter(g => g.length > 1), splits: e.splits || {}, out: e.out || [], typed: e.typed || {}, bases: e.bases || {} });
/** Every name in the changes that `fn` gives another name (null: it is let go). */
const rename = (edits, fn) => {
  const to = (k) => { const n = fn(k); return n === undefined ? k : n; };
  const itemKey = (key) => { const parts = key.split('+').map(to); return parts.includes(null) ? null : parts.length === 1 ? parts[0] : parts.sort().join('+'); };
  const typed = {}; Object.entries(edits.typed).forEach(([k, v]) => { const n = itemKey(k); if (n) typed[n] = v; });
  return clean({ ...edits, merges: edits.merges.map(g => g.map(to).filter(Boolean)), out: edits.out.map(itemKey).filter(Boolean), typed });
};
const without = (obj, keys) => Object.fromEntries(Object.entries(obj).filter(([k]) => !keys.includes(k)));

/** Type another letter over a box; an empty one takes the proposal back. */
export const retypeItem = (edits, review, index, letter) => {
  const it = review.items[index]; if (!it) return edits;
  const e = clean(edits); const ch = [...String(letter ?? '').trim()].slice(-1)[0] || '';
  return { ...e, typed: ch ? { ...e.typed, [it.key]: ch } : without(e.typed, [it.key]) };
};

/** Leave a box out (a blot, a letter struck through), or take it back. */
export const leaveOutItem = (edits, review, index, out = null) => {
  const it = review.items[index]; if (!it) return edits;
  const e = clean(edits); const now = out ?? !e.out.includes(it.key);
  return { ...e, out: now ? [...new Set([...e.out, it.key])] : e.out.filter(k => k !== it.key) };
};

/**
 * Two boxes are one letter: `from` is laid onto `onto`, which keeps its letter. Two parts of one shape that was
 * cut by hand, side by side, become one again: the cut between them goes.
 */
export const mergeItems = (edits, review, from, onto) => {
  const a = review.items[from]; const b = review.items[onto]; if (!a || !b || a === b) return edits;
  let e = clean(edits);
  const pa = a.atoms[0]; const pb = b.atoms[0];
  if (a.atoms.length === 1 && b.atoms.length === 1 && pa.part >= 0 && pb.part >= 0 && pa.box === pb.box && Math.abs(pa.part - pb.part) === 1) {
    const key = boxOfKey(pa.key); const lo = Math.min(pa.part, pb.part); const cuts = [...(e.splits[key] || [])].sort((p, q) => p - q); cuts.splice(lo, 1);
    const typed = e.typed[b.key] ?? e.typed[a.key];
    e = rename({ ...e, typed: without(e.typed, [a.key, b.key]), out: e.out.filter(k => k !== a.key && k !== b.key), splits: cuts.length ? { ...e.splits, [key]: cuts } : without(e.splits, [key]) }, (k) => {
      if (boxOfKey(k) !== key || !k.includes('#')) return undefined;
      const n = Number(k.split('#')[1]); const to = n > lo ? n - 1 : n;
      return cuts.length ? partKey(key, to) : key;
    });
    const now = cuts.length ? partKey(key, lo) : key;
    return typed ? { ...e, typed: { ...e.typed, [now]: typed } } : e;
  }
  const keys = [...b.atoms.map(x => x.key), ...a.atoms.map(x => x.key)];
  const typed = e.typed[b.key] ?? e.typed[a.key]; const key = [...keys].sort().join('+');
  e = { ...e, merges: [...e.merges.filter(g => !g.some(k => keys.includes(k))), keys], out: e.out.filter(k => k !== a.key && k !== b.key), typed: without(e.typed, [a.key, b.key]) };
  return typed ? { ...e, typed: { ...e.typed, [key]: typed } } : e;
};

/**
 * One box is two letters: cut it at column `x` of the page (where it has the least ink, when not given). A box
 * that was joined by hand is not cut: it is put back first.
 */
export const splitItem = (edits, sheet, review, index, x = null) => {
  const it = review.items[index]; if (!it || it.atoms.length !== 1) return edits;
  const atom = it.atoms[0]; const box = sheet.boxes[atom.box]; const key = boxKey(box);
  const at = Math.round(x ?? splitPlace(box, atom.from ?? box.x0, atom.to ?? box.x1));
  if (!(at > atom.x0 + 1 && at < atom.x1 - 1)) return edits;
  let e = clean(edits); const cuts = [...(e.splits[key] || [])].sort((p, q) => p - q);
  if (cuts.includes(at)) return edits;
  if (atom.part < 0) {
    // the part read first takes what was said of the whole box
    const first = partKey(key, sheet.rtl ? 1 : 0);
    e = rename({ ...e, out: e.out.filter(k => k !== key) }, k => (k === key ? first : undefined));
  } else e = rename({ ...e, out: e.out.filter(k => k !== atom.key) }, (k) => { if (boxOfKey(k) !== key || !k.includes('#')) return undefined; const n = Number(k.split('#')[1]); return n > atom.part || (sheet.rtl && n === atom.part) ? partKey(key, n + 1) : k; }); // (read from the right, the right one of the two is read first)
  return { ...e, splits: { ...e.splits, [key]: [...cuts, at].sort((p, q) => p - q) } };
};

/** A box as the engine found it: what was joined is apart again, what was cut is whole, its typed letter and "left out" are gone. */
export const putBackItem = (edits, review, index) => {
  const it = review.items[index]; if (!it) return edits;
  let e = clean(edits); const keys = it.atoms.map(a => a.key);
  e = { ...e, merges: e.merges.filter(g => !g.some(k => keys.includes(k))), out: e.out.filter(k => k !== it.key), typed: without(e.typed, [it.key]) };
  const cutBoxes = [...new Set(it.atoms.filter(a => a.part >= 0).map(a => boxOfKey(a.key)))];
  if (cutBoxes.length) e = rename({ ...e, splits: without(e.splits, cutBoxes) }, k => (k.includes('#') && cutBoxes.includes(boxOfKey(k)) ? null : undefined));
  return e;
};

/** Whether a box carries a change by hand that "Put back" would undo. */
export const isChanged = (it) => !!it && (it.merged || it.split || it.typed || (it.out && it.atoms[0].note !== 'left out'));

/** Move a row's baseline `dy` pixels down from where the engine put it (0: back). */
export const moveBase = (edits, row, dy) => { const e = clean(edits); const v = Math.round(dy * 10) / 10; return { ...e, bases: v ? { ...e.bases, [row]: v } : without(e.bases, [String(row)]) }; };

/** The changes that still fit a new answer: joins whose boxes are all there, cuts of boxes that are there, and so on. */
export const keepEdits = (edits, sheet) => {
  const e = clean(edits); const have = new Set(sheet.boxes.map(boxKey)); const ok = (k) => have.has(boxOfKey(k));
  const typed = {}; Object.entries(e.typed).forEach(([k, v]) => { if (k.split('+').every(ok)) typed[k] = v; });
  const rows = new Set((sheet.rows || []).map(r => String(r.index)));
  return { merges: e.merges.filter(g => g.every(ok)), splits: Object.fromEntries(Object.entries(e.splits).filter(([k]) => have.has(k))), out: e.out.filter(k => k.split('+').every(ok)), typed, bases: Object.fromEntries(Object.entries(e.bases).filter(([k]) => rows.has(k))) };
};

// --- into the font -----------------------------------------------------------------------------------------

/**
 * Font units for a pixel of the page: the letters say how large the page must be for each to reach its usual
 * height (pictureFit.js), and the middle answer is used for all; without a letter whose height is known, a row
 * is as tall as the font's line.
 */
export const sheetScale = (project, review) => {
  const known = pageScale(project, review.items.filter(it => it.letter && !it.out).map(it => ({ cp: it.letter.codePointAt(0), box: it, baseline: it.base })));
  if (known) return known;
  const asc = project.hhea?.ascender ?? Math.round(project.upm * 0.8); const desc = project.hhea?.descender ?? -Math.round(project.upm * 0.2);
  return (asc - desc) / Math.max(1, median(review.rows.map(r => r.y1 - r.y0)) || median(review.items.map(it => it.y1 - it.y0)) || 1);
};

/**
 * The parts of shapes cut by hand have no outline in the engine's answer: what the `outline` job needs to trace
 * each, from the shape's own cut-out mask. `prep`: the prepared picture (its grey gives an edge finer than a pixel).
 * @returns {{ key: string, args: object }[]}
 */
export const partJobs = (review, traced, prep = null, { smooth = 1, takes = false } = {}) => {
  const jobs = [];
  review.items.forEach((it) => {
    if (it.out || !it.letter || (it.twice && !takes)) return;
    it.atoms.forEach((a) => {
      if (a.part < 0) return;
      const box = traced.boxes[a.box]; const c = box?.cut; if (!c?.mask || !box.scale) return;
      const mask = new Uint8Array(c.width * c.height); const grey = prep?.grey ? new Uint8Array(c.width * c.height).fill(255) : null;
      const from = a.from - c.x; const to = a.to - c.x;
      for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
        const i = y * c.width + x; const own = c.mask[i] && x >= from && x < to; if (own) mask[i] = 1;
        if (grey) { const px = x + c.x; const py = y + c.y; if (px >= 0 && py >= 0 && px < prep.width && py < prep.height) { const j = py * prep.width + px; grey[i] = prep.mask[j] && !own ? 255 : prep.grey[j]; } }
      }
      const s = box.scale;
      jobs.push({ key: a.key, args: { mask, grey, width: c.width, height: c.height, level: prep?.level ?? 128, smooth, place: { x: (box.left - (box.x0 - c.x)) * s, y: (box.base - (c.y + c.height)) * s, width: c.width * s, height: c.height * s } } });
    });
  });
  return jobs;
};

/**
 * The letters to put into the font, from the review and the engine's traced answer (the same boxes, now with
 * `contours`, `scale`): each stands on its baseline with its left bearing from the origin.
 * @param {Map<string, object[][]>} parts  the outlines of the parts cut by hand (see partJobs), by key
 * @returns {{ letters: { letter, cp, key, contours, lsb, rsb, touch }[], skipped: { letter: string|null, why: string }[] }}
 *   takes: letters that are on the sheet again are traced too, marked `take`;  why: 'twice' (the letter is on the sheet already), 'empty' (nothing could be traced in the box), 'no letter', 'left out'
 */
export const lettersToPlace = (review, traced, parts = new Map(), { takes = false } = {}) => {
  const letters = []; const skipped = [];
  review.items.forEach((it) => {
    if (it.out) { skipped.push({ letter: null, why: 'left out' }); return; }
    if (!it.letter) { skipped.push({ letter: null, why: 'no letter' }); return; }
    if (it.twice && !takes) { skipped.push({ letter: it.letter, why: 'twice' }); return; }
    const contours = []; let scale = 0;
    it.atoms.forEach((a) => {
      const box = traced.boxes[a.box]; const s = box?.scale; if (!s) return; scale = s;
      const own = a.part < 0 ? box.contours : parts.get(a.key);
      // from the box's own place (its left bearing from the origin, on its own baseline) to the letter's
      const dx = ((box.x0 - box.left) - (it.x0 - it.left)) * s; const dy = (it.base - box.base) * s;
      (own || []).forEach(c => contours.push(c.map(p => ({ ...p, x: Math.round(p.x + dx), y: Math.round(p.y + dy) }))));
    });
    if (!contours.length) { skipped.push({ letter: it.letter, why: 'empty' }); return; }
    // a side with no room at all was cut out of a joined word: it must touch its neighbour
    letters.push({ letter: it.letter, cp: it.letter.codePointAt(0), key: it.key, contours, lsb: Math.round(it.left * scale), rsb: Math.round(it.right * scale), touch: [it.left === 0, it.right === 0], ...(it.twice && { take: true }) });
  });
  return { letters, skipped };
};

/** What was placed and what was not, for the toast: "38 letters placed. Left out: q z (not found on the sheet)." */
export const placedSay = (placed, review, skipped = [], takes = 0) => {
  let text = `${placed} ${placed === 1 ? 'letter' : 'letters'} placed.${takes ? ` ${takes} other ${takes === 1 ? 'drawing is' : 'drawings are'} kept as versions of ${takes === 1 ? 'its letter' : 'their letters'} (Glyph menu, Versions).` : ''}`;
  const miss = review.missing.map(m => m.letter);
  if (miss.length) text += ` Not found on the sheet: ${miss.slice(0, 10).join(' ')}${miss.length > 10 ? ' …' : ''}.`;
  const count = (why) => skipped.filter(s => s.why === why);
  const none = count('no letter').length; const out = count('left out').length; const empty = count('empty'); const twice = count('twice');
  const left = [];
  if (none) left.push(`${none} ${none === 1 ? 'shape' : 'shapes'} without a letter`);
  if (out) left.push(`${out} left out`);
  if (twice.length) left.push(`${twice.map(s => s.letter).slice(0, 6).join(' ')} written twice`);
  if (empty.length) left.push(`${empty.map(s => s.letter).slice(0, 6).join(' ')} too faint to trace`);
  if (left.length) text += ` Skipped: ${left.join('; ')}.`;
  return text;
};
