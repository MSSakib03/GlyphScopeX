// Glyph names written in a line of text: spacing links ("o+10", "=(n+o-cy)/2") and recipes ("= a + acute").
// A name can have a hyphen in it, so where it ends is told by the names the font has.

/** The parts of a formula and where each starts. `known(name)` tells n-o the glyph from n minus o. */
export const formulaParts = (s, known) => {
  const out = [];
  const re = /\s*(\d+(?:\.\d+)?|"[^"]*"|'[^']*'|[A-Za-z_.][\w.-]*(?:\([^)]*\))?|\||[-+*/(),]|[^\s\d"'()+\-*/|,]+)/gy;
  let m;
  let pos = 0;
  while (pos < s.length) {
    re.lastIndex = pos;
    m = re.exec(s);
    if (!m) throw new Error(`Can't read "${s.slice(pos)}"`);
    if (m[1] === undefined) break;
    let t = m[1]; const at = re.lastIndex - t.length;
    // "-" can be in a name: the longest name the font has, or else it is a minus
    if (/^[A-Za-z_.][\w.-]*$/.test(t) && t.includes('-') && !known(t)) {
      const cuts = [...t.matchAll(/-/g)].map(x => x.index).reverse();
      t = t.slice(0, cuts.find(c => known(t.slice(0, c))) ?? cuts[cuts.length - 1]);
    }
    out.push({ t, at });
    pos = at + t.length;
    if (/^\s*$/.test(s.slice(pos))) break;
  }
  return out;
};
/** A link that is no formula: [all, glyph or "|", operator, number], or null. */
export const linkParts = (t) => t.match(/^(\||.+?)\s*(?:([-+*/])\s*(\d+(?:\.\d+)?))?$/u);
/** lsb("H"), l(n), w(): [all, function, glyph], or null for any other part of a formula. */
export const linkCall = (t) => t.match(/^(lsb|rsb|width|l|r|w)\((.*)\)$/);

const bare = (ref) => ref.replace(/^["']|["']$/g, '');
/** A spacing link with one glyph called something else; what can't be read stays as it is. */
export const renameInLink = (text, from, to, known) => {
  const s = text.trim(); const is = (n) => known(n) && n !== to; const swap = (ref, write) => (bare(ref) === from ? (/^["']/.test(ref) ? `${ref[0]}${to}${ref[0]}` : write(to)) : ref);
  const alone = (n) => { try { const l = formulaParts(n, x => x === n || is(x)); return l.length === 1 && l[0].t === n && !/^\d/.test(n); } catch { return false; } };
  if (!s.startsWith('=')) {
    const m = linkParts(s); if (!m || m[1] === '|') return text;
    const ref = swap(m[1], n => (linkParts(n)?.[2] || /^[=|]/.test(n) ? `"${n}"` : n)); return ref === m[1] ? text : ref + s.slice(m[1].length);
  }
  let out = '='; let end = 0; const body = s.slice(1); let parts; try { parts = formulaParts(body, is); } catch { return text; }
  parts.forEach(({ t, at }) => {
    const fn = linkCall(t); const now = fn ? (bare(fn[2].trim()) === from ? `${fn[1]}(${swap(fn[2].trim(), n => n)})` : t) : swap(t, n => (alone(n) ? n : `"${n}"`));
    out += body.slice(end, at) + now; end = at + t.length;
  });
  out += body.slice(end); return out === s ? text : out;
};
/** The same in a recipe: its parts stand between spaces, + and &, each with its place after an @. */
export const renameInRecipe = (text, from, to) => {
  const [, head, body, tail] = /^(\s*=?)([^]*?)(\s*(?:\^\s*-?\d+\s*)?)$/.exec(text);
  return head + body.replace(/[^\s+&]+/g, (part) => { const [, name, place] = /^(.*?)(@-?\d+,-?\d+)?$/.exec(part); return name === from ? to + (place || '') : part; }) + tail;
};
