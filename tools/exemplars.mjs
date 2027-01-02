// Reads the lists of letters of Unicode CLDR (and of SIL, which keeps to the same form).

/** Read a CLDR UnicodeSet like "[a b {ch} d-f \u0301]" into single characters and sequences. */
export const parseSet = (src) => {
  const chars = new Set(); const seqs = new Set();
  if (!src) return { chars, seqs };
  let s = src.trim();
  if (s.startsWith('[') && s.endsWith(']')) s = s.slice(1, -1);
  const toks = []; // [kind, value]
  for (let i = 0; i < s.length;) {
    const c = s[i];
    if (c === ' ') { i++; continue; }
    if (c === '{') { const j = s.indexOf('}', i); toks.push(['seq', unescape(s.slice(i + 1, j))]); i = j + 1; continue; }
    if (c === '-' ) { toks.push(['dash']); i++; continue; }
    if (c === '\\') {
      if (s[i + 1] === 'u' && /^[0-9a-fA-F]{4}/.test(s.slice(i + 2))) { toks.push(['ch', String.fromCodePoint(parseInt(s.slice(i + 2, i + 6), 16))]); i += 6; continue; }
      if (s[i + 1] === 'U') { toks.push(['ch', String.fromCodePoint(parseInt(s.slice(i + 2, i + 10), 16))]); i += 10; continue; }
      if (s[i + 1] === 'x' && s[i + 2] === '{') { const j = s.indexOf('}', i); toks.push(['ch', String.fromCodePoint(parseInt(s.slice(i + 3, j), 16))]); i = j + 1; continue; }
      const cp = s.codePointAt(i + 1); toks.push(['ch', String.fromCodePoint(cp)]); i += 1 + (cp > 0xFFFF ? 2 : 1); continue;
    }
    const cp = s.codePointAt(i); toks.push(['ch', String.fromCodePoint(cp)]); i += cp > 0xFFFF ? 2 : 1;
  }
  for (let k = 0; k < toks.length; k++) {
    const [kind, v] = toks[k];
    if (kind === 'ch' && toks[k + 1]?.[0] === 'dash' && toks[k + 2]?.[0] === 'ch') {
      const a = v.codePointAt(0), b = toks[k + 2][1].codePointAt(0);
      for (let cp = a; cp <= b; cp++) chars.add(String.fromCodePoint(cp));
      k += 2; continue;
    }
    if (kind === 'ch') chars.add(v);
    else if (kind === 'seq') { if ([...v].length === 1) chars.add(v); else seqs.add(v); }
  }
  return { chars, seqs };
};
function unescape(t) { return t.replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/\\(.)/g, '$1'); }
/** Characters in the order of their codes, as one string. */
export const join = (set) => [...set].sort((a, b) => a.codePointAt(0) - b.codePointAt(0)).join('');
