// The edit view's line of text, as in FontLab's Glyph window and Glyphs' edit view:
// plain text, /glyphname for any glyph, /? for the glyph being edited (as in Fontra),
// \uXXXX (four digits) or \u{X…} for a code point. Plain runs are shaped with HarfBuzz, so conjuncts and kerning show.

import { rightToLeftPairs } from '../fontlab/engine/layoutMerge';

const rtlOf = new WeakMap();
/**
 * Two neighbours on a line (items of layoutEditText, left and right) as the font stores a pair: in
 * reading order, so in right-to-left text the one on the right comes first.
 */
export const pairInOrder = (project, a, b) => {
  const { glyphs } = project;
  let rtl;
  if (a.run === b.run && a.cluster !== undefined && b.cluster !== undefined && a.cluster !== b.cluster) rtl = a.cluster > b.cluster;
  else { if (!rtlOf.has(glyphs)) rtlOf.set(glyphs, rightToLeftPairs(glyphs)); rtl = rtlOf.get(glyphs)(a.gid, b.gid); }
  return rtl ? [b.gid, a.gid] : [a.gid, b.gid];
};

/**
 * Split edit text into runs.
 * @returns {{ type: 'text', text: string } | { type: 'glyph', gid: number|null, name: string }}[]
 */
export const parseEditText = (text, names, current = null) => {
  const out = [];
  let buf = '';
  const flush = () => { if (buf) { out.push({ type: 'text', text: buf }); buf = ''; } };
  const s = String(text || '');
  for (let i = 0; i < s.length;) {
    const ch = s[i];
    if (ch === '/' && s[i + 1] === '?') { flush(); out.push({ type: 'glyph', gid: current, name: '?' }); i += 2; if (s[i] === ' ') i++; continue; }
    if (ch === '/' && /[A-Za-z0-9_.\-\u0980-\u09FF]/.test(s[i + 1] || '')) {
      const m = /^\/([^\s/]+)/u.exec(s.slice(i));
      flush();
      out.push({ type: 'glyph', gid: names.has(m[1]) ? names.get(m[1]) : null, name: m[1] });
      i += m[0].length;
      if (s[i] === ' ') i++; // a space ends the name
      continue;
    }
    if (ch === '\\' && s[i + 1] === 'u') {
      const m = /^\\u(?:([0-9a-fA-F]{4})|\{([0-9a-fA-F]{1,6})\})/.exec(s.slice(i));
      const cp = m ? parseInt(m[1] || m[2], 16) : -1;
      // what is no character stays as it was typed
      if (cp >= 0 && cp <= 0x10FFFF && !(cp >= 0xD800 && cp < 0xE000)) { buf += String.fromCodePoint(cp); i += m[0].length; continue; }
    }
    if (ch === '\\' && s[i + 1] === 'n') { flush(); out.push({ type: 'break' }); i += 2; continue; }
    buf += ch; i++;
  }
  flush();
  return out;
};

/** The runs as plain characters, for the column of vertical text: a named glyph is its own character, a break a new line. */
export const plainText = (runs, project) => runs.map((q) => {
  if (q.type === 'text') return q.text;
  if (q.type === 'break') return '\n';
  if (q.gid === null) return q.name === '?' ? '' : `/${q.name}`;
  const cp = project.glyphs[q.gid]?.unicodes[0]; return cp !== undefined ? String.fromCodePoint(cp) : '';
}).join('');

/**
 * Lay the runs out in font units. `layout(text)` shapes plain text and returns { glyphs: [{ id, x, y, cluster }], width };
 * `between(gid, gid)` is the kerning of a pair (in reading order) whose glyphs come from two runs.
 * @returns {{ items: { gid, x, y, advance, kern, line, textIndex }[], lines: number }}
 */
export const layoutEditText = (runs, project, layout, between = null) => {
  const items = [];
  let x = 0;
  let line = 0;
  // the pair where two runs meet (the glyph being edited and its neighbours) is kerned as well
  const meet = (gid) => { const a = items[items.length - 1]; const k = between && a && a.line === line ? between(...pairInOrder(project, a, { gid })) : 0; if (k) { a.kern += k; x += k; } };
  runs.forEach((r, ri) => {
    if (r.type === 'break') { line++; x = 0; return; }
    if (r.type === 'glyph') {
      if (r.gid === null || !project.glyphs[r.gid]) return;
      const adv = project.glyphs[r.gid].advance; meet(r.gid);
      items.push({ gid: r.gid, x, y: 0, advance: adv, kern: 0, line, run: ri });
      x += adv;
      return;
    }
    let shaped = null;
    try { shaped = layout ? layout(r.text) : null; } catch { shaped = null; }
    if (!shaped) {
      // no shaper yet: one glyph per character from the cmap
      const cmap = new Map();
      project.glyphs.forEach((g, i) => g.unicodes.forEach(cp => { if (!cmap.has(cp)) cmap.set(cp, i); }));
      [...r.text].forEach((ch, n) => {
        const gid = cmap.get(ch.codePointAt(0)) ?? 0;
        const adv = project.glyphs[gid]?.advance || 0; if (!n) meet(gid);
        items.push({ gid, x, y: 0, advance: adv, kern: 0, line, run: ri });
        x += adv;
      });
      return;
    }
    const gl = shaped.glyphs; if (gl.length) meet(gl[0].id);
    gl.forEach((g, i) => {
      const next = i < gl.length - 1 ? gl[i + 1].x : shaped.width;
      const hbAdv = next - g.x;
      const own = project.glyphs[g.id]?.advance ?? hbAdv;
      // HarfBuzz's advance includes kerning; the glyph's own advance doesn't
      items.push({ gid: g.id, x: x + g.x, y: g.y, advance: own, kern: Math.round(hbAdv - own), line, run: ri, cluster: g.cluster });
    });
    x += shaped.width;
  });
  return { items, lines: line + 1 };
};

/** Context strings for spacing and drawing, per script (FontLab's and Glyphs' spacing strings). */
export const TEXT_PRESETS = [
  { label: 'Current glyph between n and o', text: 'nn/?nn oo/?oo', script: 'latn' },
  { label: 'Current glyph between H and O', text: 'HH/?HH OO/?OO', script: 'latn' },
  { label: 'Bangla: between ক and ব', text: 'ক/?ক ব/?ব', script: 'beng' },
  { label: 'Bangla: with vowel signs', text: '/?া /?ি /?ী /?ু /?ে /?ো', script: 'beng' },
  { label: 'Bangla: conjunct test', text: 'ক্ষ ক্ত ন্ত স্ত ত্র দ্ধ ঙ্গ ঞ্চ ক্র প্র র্ক র্ম ক্য', script: 'beng' },
  { label: 'Bangla words', text: 'আমার সোনার বাংলা আমি তোমায় ভালোবাসি', script: 'beng' },
  { label: 'Latin pangram', text: 'The quick brown fox jumps over the lazy dog', script: 'latn' },
  { label: 'Spacing: lowercase', text: 'nnannbnncnndnnennfnngnnhnninnjnnknnlnnmnn', script: 'latn' },
  { label: 'Spacing: capitals', text: 'HHAHHBHHCHHDHHEHHFHHGHHIHHJHHKHHLHHMHH', script: 'latn' },
  { label: 'Kerning: common pairs', text: 'AV AT AY LT LV LY PA TA To Ta VA Va WA Wa YA Ya Yo', script: 'latn' },
];
