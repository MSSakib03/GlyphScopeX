/**
 * `fn(project, …)` that gives its last answer again while nothing it goes by has changed: each of
 * `looks` is asked about every glyph, (glyph, project) → a value to compare. In a font of many
 * thousand glyphs that is far quicker than working the answer out after every change.
 */
export const keptWhile = (looks, fn) => {
  let was = null; // { values, rest, out }
  return (p, ...rest) => {
    const n = p.glyphs.length; const k = looks.length;
    let same = !!was && was.values.length === n * k && was.rest.length === rest.length && rest.every((x, i) => x === was.rest[i]);
    const values = new Array(n * k);
    for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) { const v = looks[j](p.glyphs[i], p); values[i * k + j] = v; if (same && v !== was.values[i * k + j]) same = false; }
    if (!same) was = { values, rest, out: fn(p, ...rest) };
    return was.out;
  };
};
