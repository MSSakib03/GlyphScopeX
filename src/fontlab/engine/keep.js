import { inOneGo, inPieces } from './pieces';

/**
 * `fn(project, …)` that gives its last answer again while nothing it goes by has changed: each of
 * `looks` is asked about every glyph, (glyph, project) → a value to compare. In a font of many
 * thousand glyphs that is far quicker than working the answer out after every change.
 * `fn` may be a generator: `kept.ahead(project, …)` then works the answer out in pieces before it is asked for.
 */
export const keptWhile = (looks, fn) => {
  let was = null; // { values, rest, out }
  const isKept = (values, rest) => !!was && was.values.length === values.length && was.rest.length === rest.length && rest.every((x, i) => x === was.rest[i]) && values.every((v, i) => v === was.values[i]);
  const kept = (p, ...rest) => {
    const n = p.glyphs.length; const k = looks.length;
    let same = !!was && was.values.length === n * k && was.rest.length === rest.length && rest.every((x, i) => x === was.rest[i]);
    const values = new Array(n * k);
    for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) { const v = looks[j](p.glyphs[i], p); values[i * k + j] = v; if (same && v !== was.values[i * k + j]) same = false; }
    if (!same) { const out = fn(p, ...rest); was = { values, rest, out: typeof out?.next === 'function' ? inOneGo(out) : out }; }
    return was.out;
  };
  const all = function* (p, rest) {
    const values = []; let i = 0;
    for (const g of p.glyphs) { for (const look of looks) values.push(look(g, p)); if (++i % 128 === 0) yield; }
    if (isKept(values, rest)) return;
    const out = fn(p, ...rest); was = { values, rest, out: typeof out?.next === 'function' ? yield* out : out };
  };
  kept.ahead = (p, ...rest) => inPieces(all(p, rest));
  return kept;
};
