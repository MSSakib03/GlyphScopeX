import { typedCodes } from '../utils/glyphSearch';

/**
 * The kerning pairs that go with what was typed: "AV" (or a doubled pair such as "ff") is exactly that pair; a conjunct (ক্ষ),
 * a half form (র্) or a glyph name is one glyph, and with a letter beside it a pair again; other text is the letters it holds.
 * A letter typed as a base and its mark (ড + ়, as phones write ড়) is the font's one character for both.
 * @param {{ a: string, b: string }[]} pairs  each with the text of its two glyphs
 */
export const pairsWith = (pairs, typedText) => {
  const text = typedText.trim().normalize('NFD'); const typed = Array.from(typedText.trim());
  if (!typed.length) return pairs;
  const forms = new Map(); // (hundreds of thousands of pairs share a few hundred glyphs)
  const of = (t) => { let f = forms.get(t); if (f === undefined) forms.set(t, f = t.normalize('NFD')); return f; };
  if (typed.length > 1) {
    const exact = pairs.filter(({ a, b }) => { const x = of(a); const y = of(b); return x.length + y.length === text.length && text.startsWith(x) && text.endsWith(y); });
    if (typed.length === 2 && exact.length) return exact;
    const whole = pairs.filter(p => of(p.a) === text || of(p.b) === text);
    if (whole.length || typed.length === 2) return whole;
    if (exact.length) return exact;
  }
  const codes = typedCodes(typedText, /\p{M}/u.test(typedText) ? pairs.flatMap(({ a, b }) => [a, b]).filter(t => Array.from(t).length === 1).map(t => t.codePointAt(0)) : []);
  const chars = new Set([...codes].map(c => String.fromCodePoint(c)));
  return pairs.filter(p => chars.has(p.a) || chars.has(p.b));
};
