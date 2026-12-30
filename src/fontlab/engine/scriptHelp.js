// Help for scripts that need more than their letters drawn.
//
// Thai and Lao: marks stand over the right-hand stem of a letter, not over its middle; over a letter with a tall
// stroke (ป ฝ ฟ ฬ) they step to the left of it; under a letter with a tail (ฎ ฏ) they go lower; and the two letters
// with a loose foot (ญ ฐ) lose it when a vowel comes below. The places are proposed from the lines of the script's
// profile (the top of the letters, the baseline) and from the ink; the footless forms are drafts made for you.
//
// Chinese characters and kana: guides for the square, its middle and the smaller square the ink keeps to, and how
// many strokes a character is written with (kana and the 214 radicals by their own tables, a character put together
// from parts by its parts), beside how many were drawn.

import { SCRIPT_BY_ID, scriptKey, scriptOf } from './scripts';
import { linesOf, metricsIn, profileIn } from './scriptProfiles';
import { resolveContours } from './project';
import { boundsOfContours, exactBounds } from './outline';
import { leanOf, placeMarks, setAnchors, scriptMarksAndBases } from './anchors';
import { addNamed } from './joining';
import { drawnInMasters } from './generators';
import { underDesigns } from './designs';
import { shapeMark, stillBegun } from './counts';
import { sourceOf, setMeta, setSource } from './source';

const r = Math.round;
const gidsByName = (p) => { const m = new Map(); p.glyphs.forEach((g, i) => { if (!g.removed && !m.has(g.name)) m.set(g.name, i); }); return m; };
const byCode = (p, cp) => p.glyphs.findIndex(g => !g.removed && g.unicodes.includes(cp));

// --- Thai and Lao ---------------------------------------------------------------------------------

/** The scripts whose marks stand over the right stem. */
export const STEM_MARK_SCRIPTS = ['Thai', 'Laoo'];
/** Letters with a loose foot under the baseline, which goes when a vowel stands below: [letter, …]. */
export const FOOT_LETTERS = { Thai: [0x0E0D, 0x0E10], Laoo: [] };
/** The marks that stand below, by script. */
const BELOW = { Thai: [0x0E38, 0x0E39, 0x0E3A], Laoo: [0x0EB8, 0x0EB9, 0x0EBC] };
export const FOOTLESS = 'less';

/** The ink of an outline that lies between two heights: its box, or null. */
const inkBetween = (cs, lo, hi) => { let x0 = Infinity; let x1 = -Infinity; cs.forEach(c => c.forEach((q) => { if (q.y >= lo && q.y <= hi) { if (q.x < x0) x0 = q.x; if (q.x > x1) x1 = q.x; } })); return Number.isFinite(x0) ? { xMin: x0, xMax: x1 } : null; };

/**
 * How one letter carries its marks, read from its ink and the script's lines.
 * @param {object[]} cs  the letter's outline  @param {{ body: number, top: number, bottom: number, gap: number }} lines
 * @returns {{ above: number[], below: number[], tall: boolean, deep: boolean } | null}
 */
export const stemPlaces = (cs, { body, top, bottom, gap }) => {
  const b = boundsOfContours(cs); if (!b) return null;
  const rise = Math.max(1, top - body); const fall = Math.max(1, -bottom);
  // a tall stroke: ink well over the top of the letters; a tail: ink well under the baseline
  const tall = b.yMax > body + rise * 0.22; const deep = b.yMin < -fall * 0.22;
  const over = tall ? inkBetween(cs, body + rise * 0.12, Infinity) : null;
  // the tall stroke is at the right of these letters: the marks stop short of it
  const right = over && over.xMin > (b.xMin + b.xMax) / 2 ? over.xMin - gap : b.xMax;
  return { above: [r(right), r(body + gap)], below: [r(b.xMax), r((deep ? b.yMin : 0) - gap)], tall: !!over && right < b.xMax, deep };
};
/** Where a mark holds on: the lower right corner of its ink when it stands above, the upper right when below. */
export const stemHold = (cs, side) => { const b = boundsOfContours(cs); return b ? [r(b.xMax), r(side === 'below' ? b.yMax : b.yMin)] : null; };

/** What a font says to `stemPlaces`: the script's lines, and how far its letters lean (`tan`). */
const stemWays = (p, id) => { const lines = linesOf(profileIn(p, id), metricsIn(p), p.upm); const y = (name, or) => lines.find(l => l.id === name)?.y ?? or; return { body: y('body', p.upm * 0.5), top: y('tone', p.upm * 0.9), bottom: y('below', -p.upm * 0.25), gap: r(p.upm * 0.03), tan: leanOf(p) }; };
// (letters that lean are looked at stood upright, and the place leans with them)
const upright = (cs, tan) => (tan ? cs.map(c => c.map(q => ({ ...q, x: q.x - tan * q.y }))) : cs); const leant = (at, tan) => at && [r(at[0] + tan * at[1]), at[1]];
const placesOf = (cs, ways) => { const s = stemPlaces(upright(cs, ways.tan), ways); return s && { ...s, above: leant(s.above, ways.tan), below: leant(s.below, ways.tan) }; };
const holdOf = (cs, side, ways) => leant(stemHold(upright(cs, ways.tan), side), ways.tan);
/** Where the proposal puts the points of a group that are its own, by the drawings of `p` (the font as one of its masters draws it): { marks, bases }. */
export const stemPoints = (p, c) => {
  const ways = stemWays(p, c.auto.scripts[0]); const { side } = c.auto; const at = gidsByName(p); const put = (role, fn) => Object.fromEntries(Object.keys(c.stem?.[role] || {}).flatMap((n) => { const cs = at.has(n) ? resolveContours(p, at.get(n)) : []; const to = cs.length && fn(cs); return to ? [[n, to]] : []; }));
  return { bases: put('bases', cs => placesOf(cs, ways)?.[side]), marks: put('marks', cs => holdOf(cs, side, ways)) };
};

/** A letter without what it has under the baseline as shapes of their own (the foot of ญ and ฐ): its outline, or null when nothing is loose there. */
export const withoutFoot = (cs) => { const kept = cs.filter((c) => { const b = exactBounds([c]); return !b || b.yMax > 0; }); return kept.length && kept.length < cs.length ? kept : null; };

/** A font with the form of a letter without its foot, in every master; the font itself when nothing is loose there. */
const footlessForm = (p, gid, name) => {
  const bare = withoutFoot(resolveContours(p, gid)); if (!bare) return p; const made = addNamed(p, { name, advance: p.glyphs[gid].advance, contours: bare.map(c => c.map(pt => ({ ...pt }))) }); const q = setMeta(made.project, [made.gid], { begun: shapeMark(made.project.glyphs[made.gid].contours) });
  return drawnInMasters(p)(q, made.gid, gid, (mp) => { const contours = withoutFoot(resolveContours(mp, gid)); return contours && { contours, advance: mp.glyphs[gid].advance }; });
};

/** Points set in a group by the proposal, and remembered as its own: `stem`, role → name → where it was put. */
const withStem = (p, id, role, entries) => { const q = setAnchors(p, id, role, entries); return { ...q, anchors: q.anchors.map(c => (c.id === id ? { ...c, stem: { ...c.stem, [role]: { ...c.stem?.[role], ...Object.fromEntries(entries.map(([n]) => [n, c[role][n]])) } } } : c)) }; };

/**
 * The places of Thai or Lao marks, proposed: the groups of marks above and below are made (or worked out again), the
 * points of letters and marks are set by the right stem, and the footless forms are made with their rule.
 * Points set by hand before are left alone. The points this sets count as set by hand afterwards: they do not jump
 * back to the middle when a letter is redrawn (work the proposal out again instead). `stem` in a group remembers which
 * they are; one that is moved by hand since is no longer among them (setAnchors).
 * @returns {{ project, letters: number, tall: string[], deep: string[], forms: string[], marks: number, why?: string }}
 */
export const proposeStemMarks = (p, id) => {
  const none = { project: p, letters: 0, tall: [], deep: [], forms: [], marks: 0 };
  if (!STEM_MARK_SCRIPTS.includes(id)) return { ...none, why: 'script' };
  const found = scriptMarksAndBases(p, id); if (!found.bases.length || !(found.above.length + found.below.length)) return { ...none, why: 'nothing' };
  let q = placeMarks(p, [id]).project; const key = scriptKey(id); const at = gidsByName(q);
  const ways = stemWays(q, id);
  const drawn = (n) => (at.has(n) ? resolveContours(q, at.get(n)) : []);
  const char = (n) => { const cp = q.glyphs[at.get(n)]?.unicodes[0]; return cp ? String.fromCodePoint(cp) : n; };
  const tall = []; const deep = []; let letters = 0; let marks = 0;
  ['above', 'below'].forEach((side) => {
    const c = (q.anchors || []).find(x => x.id === `auto-${key}-${side}-base`); if (!c) return;
    const moved = (role) => new Set((c.own?.[role] || []).filter(n => !c.stem?.[role]?.[n])); const hand = moved('bases'); const handMarks = moved('marks');
    const bases = []; Object.keys(c.bases).forEach((n) => {
      if (hand.has(n)) return; const cs = drawn(n); if (!cs.length) return; const s = placesOf(cs, ways); if (!s) return;
      bases.push([n, s[side]]); if (side === 'above') { letters++; if (s.tall) tall.push(char(n)); } else if (s.deep) deep.push(char(n));
    });
    const holds = []; Object.keys(c.marks).forEach((n) => { if (handMarks.has(n)) return; const h = holdOf(drawn(n), side, ways); if (h) { holds.push([n, h]); marks++; } });
    q = withStem(withStem(q, c.id, 'bases', bases), c.id, 'marks', holds);
  });
  // the footless forms, with the rule that uses them before a vowel below
  const forms = []; const below = BELOW[id].map(cp => q.glyphs[byCode(q, cp)]?.name).filter(Boolean);
  FOOT_LETTERS[id].forEach((cp) => {
    const gid = byCode(q, cp); if (gid < 0 || !below.length) return; const g = q.glyphs[gid]; const name = `${g.name}.${FOOTLESS}`;
    const had = q.glyphs.findIndex(x => !x.removed && x.name === name);
    if (had < 0) { const fresh = underDesigns(q, d => footlessForm(d, gid, name)).project; if (!fresh.glyphs.some(x => !x.removed && x.name === name)) return; q = fresh; forms.push(String.fromCodePoint(cp)); }
    const rule = { kind: 'ctx', feature: 'ccmp', backtrack: [], input: [[g.name]], lookahead: [below], output: name };
    if (!(q.rules || []).some(x => x.kind === 'ctx' && x.feature === 'ccmp' && x.output === name)) q = { ...q, rules: [...(q.rules || []), rule] };
    // the form carries marks as its letter does
    const fresh = gidsByName(q); (q.anchors || []).filter(c => c.kind !== 'mark' && c.bases[g.name] && !c.bases[name]).forEach((c) => { const cs = resolveContours(q, fresh.get(name)); const s = placesOf(cs, ways); const side = c.auto?.side === 'below' ? 'below' : 'above'; if (s) q = withStem(q, c.id, 'bases', [[name, s[side]]]); });
  });
  return { project: q, letters, tall, deep, forms, marks };
};
/** The footless forms of a font that are still as they were made: [{ gid, name, char }] (drafts, to look at before the font goes out). */
export const footlessDrafts = (p) => p.glyphs.flatMap((g, gid) => (!g.removed && g.name.endsWith(`.${FOOTLESS}`) && stillBegun(g) ? [{ gid, name: g.name, char: (() => { const from = p.glyphs.find(x => !x.removed && x.name === g.name.slice(0, -FOOTLESS.length - 1)); return from?.unicodes[0] ? String.fromCodePoint(from.unicodes[0]) : g.name; })() }] : []));

// --- Chinese characters and kana ----------------------------------------------------------------------

/** The scripts written in a square. */
export const SQUARE_SCRIPTS = ['Hani', 'Hira', 'Kana', 'Bopo'];
const SQUARE = 'square';
/** The square of a font: the em box, its middle, and the smaller square the ink keeps to (the "character face", as the drawing screen shows it). */
export const squareOf = (p) => { const u = p.upm; return { top: r(u * 0.88), bottom: r(-u * 0.12), cx: r(u / 2), cy: r(u * 0.38), half: r(u * 0.455) }; };
/**
 * The upright guides of the square, for glyphs as wide as it: the middle and the two sides of the smaller square.
 * (The level ones, the middle and the top and bottom of the ink, are lines the drawing screen shows in such a font already.)
 * @returns {object[]} font guides { x, label, of }
 */
export const squareGuides = (p) => { const q = squareOf(p); return [{ x: q.cx, label: 'Middle of the square' }, { x: q.cx - q.half, label: 'Left of the ink' }, { x: q.cx + q.half, label: 'Right of the ink' }].map(g => ({ ...g, of: SQUARE })); };
const fontGuides = (p) => sourceOf(p).settings?.guides || [];
export const hasSquareGuides = (p) => fontGuides(p).some(g => g?.of === SQUARE);
/** The font with the upright guides of the square laid down (once), or taken away. */
export const withSquareGuides = (p, on = true) => { const d = sourceOf(p); const rest = fontGuides(p).filter(g => g?.of !== SQUARE); return setSource(p, { settings: { ...d.settings, guides: on ? [...rest, ...squareGuides(p)] : rest } }); };
/**
 * How far the ink of a glyph is from the middle of the square and whether it leaves the smaller square. The square
 * stands in the middle of the glyph's own width.
 * @returns {{ dx: number, dy: number, out: boolean } | null} dx, dy: the middle of the ink minus the middle of the square
 */
export const squareFit = (p, gid) => {
  const b = boundsOfContours(resolveContours(p, gid)); if (!b) return null; const g = p.glyphs[gid]; const q = squareOf(p);
  const cx = (g.advance || p.upm) / 2; const slack = p.upm * 0.01;
  return { dx: r((b.xMin + b.xMax) / 2 - cx), dy: r((b.yMin + b.yMax) / 2 - q.cy), out: b.xMin < cx - q.half - slack || b.xMax > cx + q.half + slack || b.yMin < q.cy - q.half - slack || b.yMax > q.cy + q.half + slack };
};

// Strokes of the kana as they are taught: each letter with its number. Voiced letters add the two strokes of their
// marks, half-voiced ones the ring; small letters are written as their large ones.
const KANA_TABLE = 'あ3い2う2え2お3か3き4く1け3こ2さ3し1す2せ3そ1た4ち2つ1て1と2な4に3ぬ2ね2の1は3ひ1ふ4へ1ほ4ま3み2む3め2も3や3ゆ2よ2ら2り2る1れ2ろ1わ2ゐ1ゑ1を3ん1'
  + 'ア2イ2ウ3エ3オ3カ2キ3ク2ケ3コ2サ3シ3ス2セ2ソ2タ3チ3ツ3テ3ト2ナ2ニ2ヌ2ネ4ノ1ハ2ヒ2フ1ヘ1ホ4マ2ミ3ム2メ2モ3ヤ2ユ2ヨ3ラ2リ2ル2レ1ロ3ワ2ヰ4ヱ3ヲ3ン2';
const KANA = new Map(); for (let i = 0; i < KANA_TABLE.length; i += 2) KANA.set(KANA_TABLE.codePointAt(i), +KANA_TABLE[i + 1]);
const SMALL = 'ぁあぃいぅうぇえぉおっつゃやゅゆょよゎわゕかゖけァアィイゥウェエォオッツャヤュユョヨヮワヵカヶケ'; const LARGE = new Map(); for (let i = 0; i < SMALL.length; i += 2) LARGE.set(SMALL.codePointAt(i), SMALL.codePointAt(i + 1));
const kanaStrokes = (cp) => { const [base, mark] = [...String.fromCodePoint(LARGE.get(cp) || cp).normalize('NFD')].map(c => c.codePointAt(0)); const n = KANA.get(base); return n ? n + (mark === 0x3099 ? 2 : mark === 0x309A ? 1 : 0) : null; };
// The 214 radicals stand in the order of their strokes: the first radical of each count (1 stroke from the 1st, 2 from the 7th, …)
const RADICAL_STARTS = [1, 7, 30, 61, 95, 118, 147, 167, 176, 187, 195, 201, 205, 209, 211, 212, 214];
const RADICALS = new Map(); for (let i = 0; i < 214; i++) { const ch = String.fromCodePoint(0x2F00 + i).normalize('NFKC'); let n = 0; while (n < RADICAL_STARTS.length && RADICAL_STARTS[n] <= i + 1) n++; if (!RADICALS.has(ch.codePointAt(0))) RADICALS.set(ch.codePointAt(0), n); RADICALS.set(0x2F00 + i, n); }
/**
 * How many strokes a character is written with, when that is known here: kana and the 214 radicals from their
 * tables, a character the font puts together from parts (its glyph is made of other glyphs) as the sum of its parts.
 * (Nothing is said of Korean letters: their strokes are counted in more than one way.)
 * @returns {{ n: number, by: 'kana' | 'radical' | 'parts' } | null}
 */
export const strokesOf = (p, gid, depth = 0) => {
  const g = p.glyphs[gid]; if (!g || g.removed) return null;
  for (const cp of g.unicodes) { const k = kanaStrokes(cp); if (k) return { n: k, by: 'kana' }; if (RADICALS.has(cp)) return { n: RADICALS.get(cp), by: 'radical' }; }
  if (g.components?.length && depth < 6) { let n = 0; for (const c of g.components) { const s = strokesOf(p, c.glyph, depth + 1); if (!s) return null; n += s.n; } return { n, by: 'parts' }; }
  return null;
};
/** How many strokes were drawn with the brush or pencil in a glyph (0 when it was not drawn stroke by stroke). */
export const strokesDrawn = (g) => (g?.meta?.live || []).flatMap(x => x.items || [x]).filter(x => (x.kind || x.item?.kind) === 'stroke').length;
/**
 * The characters of the square scripts in a font, each with the strokes it is written with (when known), the strokes
 * drawn, and how it sits in the square: [{ gid, char, want, by, drawn, fit }], those that want a look first.
 */
export const squareReport = (p) => {
  const rows = []; p.glyphs.forEach((g, gid) => {
    if (g.removed || !g.unicodes.length || !(g.contours?.length || g.components?.length)) return; const cp = g.unicodes[0]; const id = scriptOf(cp); if (!SQUARE_SCRIPTS.includes(id)) return;
    const s = strokesOf(p, gid); const drawn = strokesDrawn(g); const fit = squareFit(p, gid);
    rows.push({ gid, char: String.fromCodePoint(cp), want: s?.n ?? null, by: s?.by ?? null, drawn, fit, off: !!(s && drawn && !g.components?.length && drawn !== s.n) });
  });
  const far = (x) => (x.fit ? Math.hypot(x.fit.dx, x.fit.dy) : 0);
  return rows.sort((a, b) => (b.off - a.off) || ((b.fit?.out ? 1 : 0) - (a.fit?.out ? 1 : 0)) || far(b) - far(a));
};
