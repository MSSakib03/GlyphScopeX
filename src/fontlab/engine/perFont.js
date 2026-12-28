// Answers about a whole font, kept as long as its glyphs are the same.

/** `fn(p, key)` for a font whose glyphs have not changed is worked out once (a list of glyphs is never changed in place; one that grows while a font is made is asked again). */
export const perFont = (fn) => { const kept = new WeakMap(); return (p, key = '') => { let m = kept.get(p.glyphs); if (!m || m.size !== p.glyphs.length) { m = { size: p.glyphs.length, by: new Map() }; kept.set(p.glyphs, m); } if (!m.by.has(key)) m.by.set(key, fn(p, key)); return m.by.get(key); }; };
