/**
 * The kerning pairs that go with what was typed: "AV" (or a doubled pair such as "ff") is exactly that pair; a conjunct (ক্ষ),
 * a half form (র্) or a glyph name is one glyph; other text is the letters it holds.
 * @param {{ a: string, b: string }[]} pairs  each with the text of its two glyphs
 */
export const pairsWith = (pairs, typedText) => {
  const text = typedText.trim(); const typed = Array.from(text); const chars = new Set(typed.filter(c => c.trim()));
  if (!chars.size) return pairs;
  const two = typed.length === 2;
  if (two) { const [a, b] = typed; const list = pairs.filter(p => p.a === a && p.b === b); if (list.length) return list; }
  const whole = typed.length > 1 ? pairs.filter(p => p.a === text || p.b === text) : [];
  return whole.length || two ? whole : pairs.filter(p => chars.has(p.a) || chars.has(p.b));
};
