// Joining scripts (Arabic, Syriac, N'Ko, Mongolian, Adlam, Mandaic): every letter that joins
// gets its positional forms (.init, .medi, .fina) as glyphs and the rules that pick them. The
// shaper chooses the feature for each position; the font only has to say what each form is.
// Joining types follow Unicode's ArabicShaping.txt: D joins on both sides, R only to the letter
// before it (it never starts a join), U does not join.

import { addGlyph } from './edits';
import { scriptOf } from './scripts';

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
  [0x0841, 0x0846, 0x0847, 0x0849, 0x084B, 0x0855, 0x0857],
);
const NONE = set([0x0621, 0x0674, 0x0640], range(0x0860, 0x086A));
// Letters of each joining script that join at all
const JOINING = [
  [0x0620, 0x064A], [0x066E, 0x06D5], [0x06EE, 0x06FF], [0x0750, 0x077F], [0x0870, 0x088E], [0x08A0, 0x08C8], // Arabic
  [0x0710, 0x072F], [0x074D, 0x074F], // Syriac
  [0x07CA, 0x07EA], // N'Ko
  [0x0840, 0x0858], // Mandaic
  [0x1820, 0x1878], [0x1880, 0x18AA], // Mongolian
  [0x1E900, 0x1E943], // Adlam
];

/** Joining type of a code point: 'D' (both sides), 'R' (right only), or 'U' (does not join). */
export const joiningType = (cp) => {
  if (NONE.has(cp)) return 'U';
  if (!JOINING.some(([a, b]) => cp >= a && cp <= b)) return 'U';
  if (!/\p{L}/u.test(String.fromCodePoint(cp))) return 'U';
  return RIGHT.has(cp) ? 'R' : 'D';
};

/** The forms a letter needs: a dual-joining one init, medi and fina; a right-joining one fina. */
export const formsOf = (cp) => ({ D: ['init', 'medi', 'fina'], R: ['fina'], U: [] }[joiningType(cp)]);

/** Whether a font has letters of a joining script. */
export const hasJoiningLetters = (p) => p.glyphs.some(g => !g.removed && g.unicodes.some(cp => joiningType(cp) !== 'U'));

/**
 * Add the missing positional forms of every joining letter in the font (or of the given code
 * points), each starting as a copy of its letter (a component, ready to redraw), with its rule.
 * @returns {{ project, added: number, rules: number }}
 */
export const makeJoiningForms = (p, cps = null) => {
  let q = p; let added = 0; let rules = 0;
  const byName = new Map(p.glyphs.map((g, i) => [g.name, i]));
  const ruled = new Set((p.rules || []).filter(r => r.kind === 'sub').map(r => `${r.feature}:${r.input[0]}`));
  const letters = [];
  p.glyphs.forEach((g, gid) => { if (!g.removed && g.unicodes.length) g.unicodes.forEach(cp => { if ((!cps || cps.includes(cp)) && joiningType(cp) !== 'U') letters.push([cp, gid]); }); });
  const newRules = [];
  letters.forEach(([cp, gid]) => {
    const base = q.glyphs[gid];
    formsOf(cp).forEach((form) => {
      const name = `${base.name}.${form}`;
      let fid = byName.get(name);
      if (fid === undefined) {
        q = addGlyph(q, { name, advance: base.advance, components: [{ glyph: gid, a: 1, b: 0, c: 0, d: 1, dx: 0, dy: 0 }] });
        fid = q.glyphs.length - 1; byName.set(name, fid); added++;
      }
      if (!ruled.has(`${form}:${base.name}`)) { newRules.push({ kind: 'sub', feature: form, input: [base.name], output: q.glyphs[fid].name }); ruled.add(`${form}:${base.name}`); rules++; }
    });
  });
  if (newRules.length) q = { ...q, rules: [...(q.rules || []), ...newRules] };
  return { project: q, added, rules };
};

/** Test words for a joining letter: alone, first, middle and last, joined with the tatweel or ZWJ. */
export const joiningSamples = (cp) => {
  const ch = String.fromCodePoint(cp);
  const zwj = '\u200D';
  const t = joiningType(cp);
  if (t === 'D') return { isol: ch, init: ch + zwj, medi: zwj + ch + zwj, fina: zwj + ch };
  if (t === 'R') return { isol: ch, fina: zwj + ch };
  return { isol: ch };
};

export const isJoiningScript = (cp) => ['Arab', 'Syrc', 'Nkoo', 'Mand', 'Mong', 'Adlm'].includes(scriptOf(cp));
