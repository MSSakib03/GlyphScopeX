// Kerning groups made for the designer (FontLab's auto classes): accented letters kern like the
// letter they are built on, so À Á Â … join A's groups on both sides.

import { setKernGroup, kernGroupOf } from './source';

const baseLetter = (cp) => {
  const ch = String.fromCodePoint(cp);
  const nfd = ch.normalize('NFD');
  if (nfd === ch || [...nfd].length < 2) return null;
  const b = nfd.codePointAt(0);
  return /\p{L}/u.test(String.fromCodePoint(b)) ? b : null;
};

/**
 * Groups for every letter that has accented forms in the font. A glyph already in a group on a
 * side keeps it.
 * @returns {{ project, groups: number, glyphs: number }}
 */
export const groupAccented = (p) => {
  const byCp = new Map();
  p.glyphs.forEach((g, i) => { if (!g.removed) g.unicodes.forEach(cp => { if (!byCp.has(cp)) byCp.set(cp, i); }); });
  const families = new Map(); // base name → [names]
  p.glyphs.forEach((g) => {
    if (g.removed) return;
    const b = g.unicodes.map(baseLetter).find(x => x !== null);
    if (b === undefined || !byCp.has(b)) return;
    const base = p.glyphs[byCp.get(b)].name;
    (families.get(base) || families.set(base, [base]).get(base)).push(g.name);
  });
  let out = p; let glyphs = 0;
  families.forEach((names, base) => {
    ['left', 'right'].forEach((side) => {
      const ch = String.fromCodePoint(p.glyphs.find(g => g.name === base).unicodes[0]);
      const group = kernGroupOf(out, base, side) || (/^[A-Za-z]$/.test(ch) ? ch : base);
      names.forEach((n) => { if (!kernGroupOf(out, n, side)) { out = setKernGroup(out, n, side, group); glyphs++; } });
    });
  });
  return { project: out, groups: families.size, glyphs };
};
