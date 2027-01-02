// Joining scripts (Arabic, Syriac, N'Ko, Mongolian, Adlam, Mandaic): every letter that joins
// gets its positional forms (.init, .medi, .fina) as glyphs and the rules that pick them. The
// shaper chooses the feature for each position; the font only has to say what each form is.
// Joining types follow Unicode's ArabicShaping.txt: D joins on both sides, R only to the letter
// before it (it never starts a join), U does not join.

import { putGlyph as addNamed, replaceGlyphs } from './edits';
import { resolveContours } from './project';
import { exactBounds, correctDirections } from './outline';
import { lineHits } from './contourOps';
import { combine } from './pathops';
import { scriptOf, SCRIPT_BY_ID } from './scripts';
import { laidInMasters, masterDrawnOut, mastersOf, sameShape, setMasterGlyph } from './masters';
import { matchContours } from './matchmaker';
import { carry } from './carry';
import { strokeWeight } from './stems';
import { shapeMark } from './counts';
import { COPY_PLACES, formOf, ownLigature } from './ownForms';
import { toolUnderDesigns } from './designs';

/** Add a glyph under a name. One that was removed comes back in its own slot, so the rules and parts that name it work again. */
export { addNamed };
/** The font's substitutions: "feature|what is replaced" → the name of the glyph that is put there (which may have been removed since). */
export const ruleOutputs = (p) => new Map((p.rules || []).filter(r => r.kind === 'sub').map(r => [`${r.feature}|${r.input.join(' ')}`, r.output]));
/** Whether a glyph is put together from another one, at any depth. */
export const madeFrom = (p, gid, part, depth = 0) => gid === part || (depth < 16 && !!p.glyphs[gid]?.components?.some(c => madeFrom(p, c.glyph, part, depth + 1)));
/** Whether a letter is set to the left of the one before it (Mongolian and Phags-pa, written downwards, are laid out left to right). */
export const runsLeft = (cp) => SCRIPT_BY_ID[scriptOf(cp)]?.dir === 'rtl';

const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const set = (...parts) => new Set(parts.flat());

// Right-joining letters (the rest of each script's letters are dual-joining unless listed as U)
const RIGHT = set(
  // Arabic
  [0x0622, 0x0623, 0x0624, 0x0625, 0x0627, 0x0629, 0x062F, 0x0630, 0x0631, 0x0632, 0x0648, 0x0671, 0x0672, 0x0673, 0x0675, 0x0676, 0x0677],
  range(0x0688, 0x0699), [0x06C0], range(0x06C3, 0x06CB), [0x06CD, 0x06CF, 0x06D2, 0x06D3, 0x06D5, 0x06EE, 0x06EF, 0x0759, 0x075A, 0x075B, 0x076B, 0x076C, 0x0771, 0x0773, 0x0774, 0x0778, 0x0779],
  range(0x08AA, 0x08AC), [0x08AE, 0x08B1, 0x08B2, 0x08B9, 0x0870, 0x0871, 0x0872, 0x0873, 0x0874, 0x0875, 0x0876, 0x0877, 0x0878, 0x0879, 0x087A, 0x087B, 0x087C, 0x087D, 0x087E, 0x087F, 0x0880, 0x0881, 0x0882],
  // Syriac
  [0x0710, 0x0715, 0x0716, 0x0717, 0x0718, 0x0719, 0x071E, 0x0728, 0x072A, 0x072C, 0x072F, 0x074D],
  // Mandaic
  [0x0840, 0x0846, 0x0847, 0x0849, 0x0854, 0x0856, 0x0857, 0x0858],
  // Arabic and Syriac additions
  [0x088E, 0x10EC2, 0x0867, 0x0869, 0x086A],
  // Manichaean, Psalter Pahlavi, Hanifi Rohingya, Sogdian, Old Uyghur, Chorasmian
  [0x10AC5, 0x10AC7, 0x10AC9, 0x10ACA], range(0x10ACE, 0x10AD2), [0x10ADD, 0x10AE1, 0x10AE4],
  [0x10B81, 0x10B83, 0x10B84, 0x10B85, 0x10B89, 0x10B8C, 0x10B8E, 0x10B8F, 0x10B91], [0x10D22, 0x10F33, 0x10F74, 0x10F75],
  range(0x10FB4, 0x10FB6), [0x10FB9, 0x10FBA, 0x10FBD, 0x10FC2, 0x10FC3],
);
// Letters that join only to the one after them
const LEFT = set([0xA872, 0x10ACD, 0x10AD7, 0x10D00]);
// Join_Causing: they make their neighbours join but have no forms of their own (tatweel, lajanyalan, the long kasras, nirugu, ZWJ)
const CAUSING = set([0x0640, 0x07FA, 0x0883, 0x0884, 0x0885, 0x180A, 0x200D]);
const NONE = set([...CAUSING], [0x0621, 0x0674, 0x0887, 0x08AD, 0x0861, 0x0866, 0x10EC5, 0x10AC6, 0x10ACB, 0x10ACC, 0x10AE2, 0x10AE3, 0x10FB1, 0x10FB7, 0x10FC0], range(0x1880, 0x1886));
// Letters of each joining script that join at all
const JOINING = [
  [0x0620, 0x064A], [0x066E, 0x06D5], [0x06EE, 0x06FF], [0x0750, 0x077F], [0x0870, 0x088F], [0x08A0, 0x08C8], [0x10EC2, 0x10EC7], // Arabic
  [0x0710, 0x072F], [0x074D, 0x074F], [0x0860, 0x086A], // Syriac
  [0x07CA, 0x07EA], // N'Ko
  [0x0840, 0x0858], // Mandaic
  [0x1820, 0x1878], [0x1880, 0x18AA], // Mongolian
  [0x1E900, 0x1E943], // Adlam
  [0xA840, 0xA872], // Phags-pa
  [0x10AC0, 0x10AE4], [0x10B80, 0x10B91], [0x10D00, 0x10D23], [0x10F30, 0x10F44], [0x10F70, 0x10F81], [0x10FB0, 0x10FC4], // Manichaean, Psalter Pahlavi, Hanifi Rohingya, Sogdian, Old Uyghur, Chorasmian
];

/** Joining type of a code point: 'D' (both sides), 'R' (only the letter before it), 'L' (only the letter after it), or 'U' (does not join). */
export const joiningType = (cp) => {
  if (NONE.has(cp)) return 'U';
  if (!JOINING.some(([a, b]) => cp >= a && cp <= b)) return 'U';
  if (!/\p{L}/u.test(String.fromCodePoint(cp))) return 'U';
  return RIGHT.has(cp) ? 'R' : LEFT.has(cp) ? 'L' : 'D';
};

/** The forms a letter needs: a dual-joining one init, medi and fina; a right-joining one fina. */
export const formsOf = (cp) => ({ D: ['init', 'medi', 'fina'], R: ['fina'], L: ['init'], U: [] }[joiningType(cp)]);

/** Whether a font has letters of a joining script. */
export const hasJoiningLetters = (p) => p.glyphs.some(g => !g.removed && g.unicodes.some(cp => joiningType(cp) !== 'U'));

/**
 * Add the missing positional forms of every joining letter in the font (or of the given code
 * points), each starting as a copy of its letter (a component, ready to redraw), with its rule.
 * A form that an opened font puts in by its own rules is there, whatever its name.
 * @returns {{ project, added: number, rules: number }}
 */
export const makeJoiningForms = (p, cps = null) => laidInMasters(p, q => formsAdded(q, cps));
const formsAdded = (p, cps) => {
  let q = p; let added = 0; let rules = 0;
  const byName = new Map(p.glyphs.flatMap((g, i) => (g.removed ? [] : [[g.name, i]])));
  const ruled = new Set((p.rules || []).filter(r => r.kind === 'sub').map(r => `${r.feature}:${r.input[0]}`));
  const letters = [];
  p.glyphs.forEach((g, gid) => { if (!g.removed && g.unicodes.length) g.unicodes.forEach(cp => { if ((!cps || cps.includes(cp)) && joiningType(cp) !== 'U') letters.push([cp, gid]); }); });
  const newRules = [];
  letters.forEach(([cp, gid]) => {
    const base = q.glyphs[gid];
    formsOf(cp).forEach((form) => {
      const name = `${base.name}.${form}`; const there = formOf(p, gid, form); if (there !== undefined && p.glyphs[there].name !== name) return;
      let fid = byName.get(name);
      if (fid === undefined) {
        ({ project: q, gid: fid } = addNamed(q, { name, advance: base.advance, components: [{ glyph: gid, a: 1, b: 0, c: 0, d: 1, dx: 0, dy: 0 }] }));
        byName.set(name, fid); added++;
      }
      if (!ruled.has(`${form}:${base.name}`)) { newRules.push({ kind: 'sub', feature: form, input: [base.name], output: q.glyphs[fid].name }); ruled.add(`${form}:${base.name}`); rules++; }
    });
  });
  if (newRules.length) q = { ...q, rules: [...(q.rules || []), ...newRules] };
  if (!cps) { const res = lamAlefAdded(q); q = res.project; added += res.added; rules += res.rules; }
  return { project: q, added, rules };
};

/** The lookup flag of ligatures of joined letters: vowel marks between the letters are stepped over (لَا). */
export const IGNORE_MARKS = 8;
const isMarkChar = (cp) => /[\p{Mn}\p{Me}]/u.test(String.fromCodePoint(cp));
/**
 * Tells the rules that put one glyph in the place of several joined letters whatever marks stand
 * between: those with the flag, and required ligatures made before rules had one.
 */
export const joinsPastMarks = (p) => {
  const byName = new Map(); p.glyphs.forEach((g) => { if (!g.removed && !byName.has(g.name)) byName.set(g.name, g); });
  // a form is known by the letter whose rule makes it, by its name, or by the code in its name when the letter got another
  const madeFrom = new Map(); (p.rules || []).forEach((r) => { if (r.kind === 'sub' && r.input.length === 1 && /^(isol|init|medi|med2|fina|fin2|fin3)$/.test(r.feature) && !madeFrom.has(r.output)) madeFrom.set(r.output, [].concat(r.input[0])[0]); });
  const codes = (n) => { const root = n.split('.')[0]; const g = [n, madeFrom.get(n), root].map(x => byName.get(x)).find(x => x?.unicodes.length); if (g) return g.unicodes; const hex = /^(?:uni|u)([0-9A-F]{4,6})$/i.exec(root); return hex ? [parseInt(hex[1], 16)] : []; };
  const letter = (n) => { const cps = codes(n); return cps.some(isJoiningScript) && !cps.some(isMarkChar); };
  return (r) => r.kind === 'sub' && r.input.length > 1 && !(r.outputs?.length > 1) && (r.flag === undefined ? r.feature === 'rlig' : !!(r.flag & IGNORE_MARKS)) && r.input.every(letter);
};

const PLAIN_LAM = 0x0644; const ALEFS = [0x0627, 0x0622, 0x0623, 0x0625, 0x0671, 0x0672, 0x0673, 0x0675, 0x0773, 0x0774];
// lams of other languages (Kurdish ڵ) and the alefs they stand before
const LAMS = [PLAIN_LAM, 0x06B5, 0x06B6, 0x06B7, 0x06B8, 0x076A, 0x08A6]; const FEW_ALEFS = ALEFS.slice(0, 4);
/**
 * Lam and alef are always written as one shape. The shaper picks the joining forms first, so the
 * rules replace those: lam's first form + alef's last → the pair, lam's middle form → the pair
 * joined to the letter before it. The new glyphs start as the two letters side by side.
 */
export const makeLamAlef = (p) => laidInMasters(p, lamAlefAdded);
const lamAlefAdded = (p) => {
  const byCp = new Map(); const byName = new Map();
  p.glyphs.forEach((g, i) => { if (g.removed) return; if (!byName.has(g.name)) byName.set(g.name, i); g.unicodes.forEach(cp => { if (!byCp.has(cp)) byCp.set(cp, i); }); });
  let q = p; let added = 0; const rules = [];
  const ruled = ruleOutputs(p);
  LAMS.forEach(one => (one === PLAIN_LAM ? ALEFS : FEW_ALEFS).forEach((cp) => {
    const l0 = byCp.get(one); const a0 = byCp.get(cp); if (l0 === undefined || a0 === undefined) return; const [lam, alef] = [p.glyphs[l0].name, p.glyphs[a0].name];
    const [first, middle, last] = [formOf(p, l0, 'init'), formOf(p, l0, 'medi'), formOf(p, a0, 'fina')]; if (first === undefined || middle === undefined || last === undefined) return;
    [[first, ''], [middle, '.fina']].forEach(([form, suffix]) => {
      if (ownLigature(p, [form, last])) return; // (the font writes them as one already)
      const input = [p.glyphs[form].name, p.glyphs[last].name]; const had = ruled.get(`rlig|${input.join(' ')}`); const name = had || `${lam}_${alef}${suffix}`;
      if (had && byName.has(had)) return;
      if (!byName.has(name)) {
        const [l, a] = input.map(n => byName.get(n)); const part = (glyph, dx) => ({ glyph, a: 1, b: 0, c: 0, d: 1, dx, dy: 0 });
        const wide = q.glyphs[a].advance; // written right to left: alef stands at the left
        const made = addNamed(q, { name, advance: wide + q.glyphs[l].advance, components: [part(a, 0), part(l, wide)] });
        q = made.project; byName.set(name, made.gid); added++;
      }
      if (!had) rules.push({ kind: 'sub', feature: 'rlig', flag: IGNORE_MARKS, input, output: name });
    });
  }));
  if (rules.length) q = { ...q, rules: [...(q.rules || []), ...rules] };
  return { project: q, added, rules: rules.length };
};

/**
 * How a glyph that is still made of its letters is laid out, by how wide they are: (gid → width) → { advance, dx }. A copy that waits for
 * its drawing (uni0628.init, uni0995.half) goes by its letter, a ligature (لا) has its letters side by side. Null for any other glyph.
 */
const layoutOf = (p, g, made) => {
  const cs = g.components || []; if (g.removed || g.contours?.length || g.meta?.built || !cs.length || cs.some(c => c.b || c.c || !p.glyphs[c.glyph])) return null;
  if (cs.length === 1) { const base = p.glyphs[cs[0].glyph].name; if (!g.name.startsWith(`${base}.`)) return null; const [x, w] = COPY_PLACES[g.name.slice(g.name.lastIndexOf('.') + 1)] || [0, 1]; return (wide) => ({ advance: Math.round(wide(cs[0].glyph) * w), dx: [Math.round(wide(cs[0].glyph) * x)] }); }
  const input = made().get(g.name); if (!input || cs.length !== input.length || cs.some(c => (c.a ?? 1) !== 1 || (c.d ?? 1) !== 1 || c.dy)) return null;
  if (cs.map(c => p.glyphs[c.glyph].name).sort().join() !== [...input].sort().join() || !input.some(n => /\.(init|medi|fina)$/.test(n))) return null;
  return (wide) => { let x = 0; const dx = cs.map((c) => { const at = x; x += wide(c.glyph); return at; }); return { advance: x, dx }; };
};
const byRules = (p) => { let made = null; return () => (made ||= new Map((p.rules || []).flatMap(r => (r.kind === 'sub' && r.input.length > 1 && typeof r.output === 'string' ? [[r.output, r.input]] : [])))); };
const widthsIn = (p, name) => (gid) => (name && p.glyphs[gid]?.meta?.masters?.[name]?.advance) ?? p.glyphs[gid]?.advance;
const laidAlike = (a, b) => a.advance === b.advance && a.dx.every((x, i) => Math.abs(x - b.dx[i]) < 0.5);
/** The masters that draw letters of their own (one that only adjusts gets the rest from those around it). */
const drawingMasters = (p) => mastersOf(p).masters.filter(m => !m.adjust).map(m => m.name);
/** A glyph of parts laid out like this in another master. */
const laidThere = (g, name, { advance, dx }) => ({ ...g, meta: { ...g.meta, masters: { ...g.meta?.masters, [name]: { ...g.meta?.masters?.[name], contours: [], advance, parts: g.components.map((c, i) => ({ dx: dx[i], dy: c.dy || 0 })) } } } });
/**
 * After a change: what is still a copy of a letter, and ligatures still made of their letters side by side (لا), are laid out again
 * when one of the letters gets another width, in the master where it did. One whose parts were moved by hand, or that is drawn, stays.
 */
export const followJoined = (prev, next) => {
  if (!prev || prev.glyphs === next.glyphs) return next;
  const names = [null, ...drawingMasters(next)]; const now = names.map(n => widthsIn(next, n)); const then = names.map(n => widthsIn(prev, n));
  const wide = new Set(next.glyphs.flatMap((g, i) => { const was = prev.glyphs[i]; return was && was !== g && names.some((n, k) => (n ? was.meta?.masters?.[n] !== g.meta?.masters?.[n] || was.advance !== g.advance : was.advance !== g.advance) && then[k](i) !== now[k](i)) ? [i] : []; })); if (!wide.size) return next;
  const made = byRules(next); const empty = () => Math.round(next.upm * 0.55); /* (the width of a letter not drawn yet) */ let q = next;
  [false, true].forEach((ligatures) => {
    const changes = new Map();
    next.glyphs.forEach((g, gid) => {
      const cs = g.components; if (!cs?.length || (cs.length > 1) !== ligatures || !cs.some(c => wide.has(c.glyph))) return; const lay = layoutOf(next, g, made); if (!lay) return;
      const main = { advance: g.advance, dx: cs.map(c => c.dx) }; let to = g;
      names.forEach((n, k) => {
        const own = n && g.meta?.masters?.[n]; if (own && (own.contours.length || own.other)) return; const seen = own ? { advance: own.advance, dx: cs.map((c, i) => own.parts?.[i]?.dx ?? c.dx) } : main;
        if (!laidAlike(seen, lay(then[k])) && !(ligatures && laidAlike(seen, lay(empty)))) return; const laid = lay(widthsIn(q, n));
        if (!n) { if (!laidAlike(laid, main)) to = { ...to, advance: laid.advance, components: cs.map((c, i) => ({ ...c, dx: laid.dx[i] })) }; } else if (own ? !laidAlike(laid, seen) : !laidAlike(laid, { advance: to.advance, dx: to.components.map(c => c.dx) })) to = laidThere(to, n, laid);
      });
      if (to !== g) { changes.set(gid, to); wide.add(gid); }
    });
    if (changes.size) q = replaceGlyphs(q, changes);
  });
  return q;
};

/** Test words for a joining letter: alone, first, middle and last, joined with the tatweel or ZWJ. */
export const joiningSamples = (cp) => {
  const ch = String.fromCodePoint(cp);
  const zwj = '\u200D';
  const t = joiningType(cp);
  if (t === 'D') return { isol: ch, init: ch + zwj, medi: zwj + ch + zwj, fina: zwj + ch };
  if (t === 'R') return { isol: ch, fina: zwj + ch };
  if (t === 'L') return { isol: ch, init: ch + zwj };
  return { isol: ch };
};

export const isJoiningScript = (cp) => ['arabic', 'mongolian'].includes(SCRIPT_BY_ID[scriptOf(cp)]?.model);

/** How many shapes stand apart in an outline: contours that lie in no other's box. */
const looseIn = (cs) => { const l = cs.map(c => exactBounds([c])).filter(Boolean); return l.filter((a, i) => !l.some((z, k) => k !== i && z.xMin <= a.xMin && z.xMax >= a.xMax && z.yMin <= a.yMin && z.yMax >= a.yMax)).length; };

/**
 * Beginnings for the joining forms of letters, worked out from what is drawn, so that they are
 * bent into shape rather than drawn from nothing: the last form is the letter with a stroke to
 * the letter before it (at its right); the first form keeps the right part of the letter and runs
 * on to the left; the middle form is the first with the stroke at its right too. Forms that have
 * a drawing already stay. Scripts laid left to right get the same the other way round. The shape
 * tools (loadPathOps) must be ready. A master that draws the letter its own way gets forms from that drawing, with a stroke as much heavier.
 * @param {{ height, thick, keep }} join the joining stroke: its middle and thickness in units; how much of the letter its first form keeps (0–1)
 * @returns {{ project, made: number }}
 */
export const startForms = (p, cps, o) => toolUnderDesigns(p, d => formsStarted(d, cps, o));
const formsStarted = (p, cps, { height, thick, keep = 0.5 }) => {
  let q = makeJoiningForms(p, cps).project; let made = 0; const r = Math.round;
  const byName = new Map(q.glyphs.flatMap((g, i) => (g.removed ? [] : [[g.name, i]]))); const box = (x0, x1, a, b) => [[{ x: r(x0), y: a, on: true }, { x: r(x0), y: b, on: true }, { x: r(x1), y: b, on: true }, { x: r(x1), y: a, on: true }]];
  // where the ink begins at the height of the join, seen from one side
  const edge = (cs, right, thick) => { const xs = lineHits(cs, { x: -1e4, y: height + 0.17 }, { x: 1e4, y: height + 0.17 }).map(h => h.x); const b = exactBounds(cs); return xs.length ? (right ? Math.max(...xs) : Math.min(...xs)) : right ? b.xMax - thick : b.xMin + thick; };
  const move = (cs, dx) => cs.map(c => c.map(pt => ({ ...pt, x: pt.x + r(dx) })));
  /** The forms of one drawing: each its outline, its width and the `pieces` it was put together from. */
  const begun = (whole, advance, thick) => {
    const reach = thick * 0.9; const [y0, y1] = [r(height - thick / 2), r(height + thick / 2)]; const stroke = (x0, x1) => box(x0, x1, y0, y1); const b = exactBounds(whole);
    const toRight = ({ contours, pieces }) => { const x = edge(contours, true, thick); const end = Math.max(exactBounds(contours).xMax, x + reach); const s = stroke(x - Math.min(thick * 0.5, 30), end); return { contours: combine(contours, s, 'union'), pieces: [...pieces, s], advance: end }; };
    let cut = b.xMax - (b.xMax - b.xMin) * keep; let half = box(cut, b.xMax + 9, -1e4, 1e4);
    // a letter with arms one over the other (ع ح) falls into loose slices when it is cut upright: its first form is its head, what stands above the line
    if (looseIn(combine(whole, half, 'intersect')) > looseIn(whole) && b.yMin < y0) { cut = b.xMin; half = box(cut, b.xMax + 9, y0, 1e4); }
    const part = move(combine(whole, half, 'intersect'), reach - cut);
    const s = part.length ? stroke(0, Math.max(reach + thick * 0.4, edge(part, false, thick) + thick * 0.4)) : null; const first = s && { contours: combine(part, s, 'union'), pieces: [move(whole, reach - cut), move(half, reach - cut), s] };
    return { fina: toRight({ contours: whole, pieces: [whole] }), init: first && { ...first, advance: exactBounds(first.contours).xMax + advance - b.xMax }, medi: first && toRight(first) };
  };
  const { masters } = mastersOf(p);
  cps.forEach((cp) => {
    const gid = p.glyphs.findIndex(g => !g.removed && g.unicodes.includes(cp)); const drawn = gid >= 0 ? resolveContours(p, gid) : []; if (!drawn.length) return;
    const flip = (cs, w) => (runsLeft(cp) ? cs : cs.map(c => c.map(pt => ({ ...pt, x: w - pt.x })))); const { advance } = p.glyphs[gid];
    const name = p.glyphs[gid].name; const free = (form) => { const i = formOf(p, gid, form) ?? byName.get(`${name}.${form}`); const g = i !== undefined && q.glyphs[i]; return g && !g.contours?.length && !g.meta?.built && g.components?.length === 1 && g.components[0].glyph === gid ? i : null; };
    const list = ['fina', 'init', 'medi'].flatMap((form) => { const i = free(form); return i === null ? [] : [[form, i]]; }); if (!list.length) return;
    const shaped = (x) => correctDirections(flip(x.contours, r(x.advance))); const forms = begun(flip(drawn, advance), advance, thick);
    const there = masters.flatMap(({ name: n }) => { const own = masterDrawnOut(p, gid, n); if (!own?.contours.length) return []; const k = strokeWeight(own.contours) / (strokeWeight(drawn) || 1); return [{ n, forms: begun(flip(own.contours, own.advance), own.advance, thick * (k > 0 ? Math.max(0.4, Math.min(2.5, k)) : 1)) }]; });
    list.forEach(([form, i]) => {
      const x = forms[form]; if (!x) return; const contours = shaped(x); const had = q.glyphs[i].meta?.masters; q = replaceGlyphs(q, new Map([[i, { ...q.glyphs[i], contours, components: [], advance: r(x.advance), edited: true, meta: { ...q.glyphs[i].meta, begun: shapeMark(contours) } }]])); made++; // (begun for the person, not yet drawn by them: counts.js)
      there.forEach(({ n, forms: own }) => {
        const y = own[form]; if (!y || had?.[n]?.contours?.length) return; let cs = shaped(y);
        // the same points as in the main master, so that the form varies: as they came, else carried over piece by piece
        if (!sameShape(cs, contours)) { const fit = matchContours(contours, cs)?.contours; const at = x.pieces.every((c, k) => sameShape(c, y.pieces[k])) && shaped({ contours: carry(x.contours, x.pieces.map((from, k) => ({ from, to: y.pieces[k] }))), advance: y.advance }); cs = fit && sameShape(fit, contours) ? fit : at && sameShape(at, contours) ? at : cs; }
        q = setMasterGlyph(q, i, n, { contours: cs, advance: r(y.advance) });
      });
    });
  });
  return { project: q, made };
};

/** How a character joins what stands beside it: a letter's type, 'C' (makes its neighbours join) or 'T' (a mark, looked through, as is the nasal sign of Adlam, a letter by its class). */
const joinsAs = (cp) => (CAUSING.has(cp) ? 'C' : cp === 0x1E94B || /[\p{Mn}\p{Me}]/u.test(String.fromCodePoint(cp)) ? 'T' : joiningType(cp));
/**
 * A ligature of joined letters (لمح, الله). The shaper has picked each letter's joining form by the
 * time ligatures are looked for, so the rules name those forms: one glyph for the ligature at the
 * start of a join, one for after a joining letter, and, when its last letter joins on, those too.
 * @returns {{ project, gids: number[], missing: string[] }}
 */
export const joinedLigature = (p, text, o) => laidInMasters(p, q => ligatureAdded(q, text, o));
const ligatureAdded = (p, text, { feature = 'liga' } = {}) => {
  const cps = [...text].map(ch => ch.codePointAt(0)); const gidOf = (q, cp) => q.glyphs.findIndex(g => !g.removed && g.unicodes.includes(cp));
  const missing = [...text].filter(ch => gidOf(p, ch.codePointAt(0)) < 0); if (missing.length || cps.length < 2) return { project: p, gids: [], missing };
  let q = makeJoiningForms(p, cps).project; const types = cps.map(joinsAs); const gids = []; const rules = []; const formed = q; const letters = cps.map(cp => gidOf(q, cp)); const names = letters.map(i => q.glyphs[i].name);
  const live = new Map(q.glyphs.flatMap((g, i) => (g.removed ? [] : [[g.name, i]]))); const ruled = new Map((q.rules || []).filter(x => x.kind === 'sub').map(x => [x.input.join(' '), x.output]));
  const solid = types.flatMap((k, i) => (k === 'T' ? [] : [i])); const first = solid[0]; const last = solid[solid.length - 1]; const onward = (k) => 'DLC'.includes(k); const back = (k) => 'DRC'.includes(k);
  const before = ['D', 'R'].includes(types[first]) ? [false, true] : [false]; const after = ['D', 'L'].includes(types[last]) ? [false, true] : [false];
  before.forEach(pre => after.forEach((post) => {
    const forms = cps.map((_, i) => {
      if (!'DRL'.includes(types[i])) return ''; const k = solid.indexOf(i);
      const from = back(types[i]) && (i === first ? pre : onward(types[solid[k - 1]])); const on = onward(types[i]) && (i === last ? post : back(types[solid[k + 1]]));
      return from && on ? '.medi' : from ? '.fina' : on ? '.init' : '';
    });
    const input = names.map((n, i) => (forms[i] ? q.glyphs[formOf(formed, letters[i], forms[i].slice(1))]?.name ?? n + forms[i] : n)); const had = ruled.get(input.join(' ')); if (had && live.has(had)) return;
    const ids = input.map(n => live.get(n) ?? -1); if (ids.some(i => i < 0) || ownLigature(formed, ids)) return;
    let x = 0; const components = (runsLeft(cps[first]) ? [...ids].reverse() : ids).map((glyph) => { const c = { glyph, a: 1, b: 0, c: 0, d: 1, dx: x, dy: 0 }; x += q.glyphs[glyph].advance; return c; });
    const made = addNamed(q, { name: had || `${names.join('_')}${pre && post ? '.medi' : pre ? '.fina' : post ? '.init' : ''}`, advance: x, components }); q = made.project; gids.push(made.gid);
    if (!had) rules.push({ kind: 'sub', feature, ...(!types.includes('T') && { flag: IGNORE_MARKS }), input, output: q.glyphs[made.gid].name });
  }));
  // longer ligatures are looked for before shorter ones that they begin with
  return { project: rules.length ? { ...q, rules: [...rules, ...(q.rules || [])].sort((a, b) => (a.kind === 'sub' && b.kind === 'sub' && a.feature === feature && b.feature === feature ? b.input.length - a.input.length : 0)) } : q, gids, missing: [] };
};
