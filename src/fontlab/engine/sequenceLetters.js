// Letters with marks that Unicode has no code for: ɛ̃, m̀, ọ́. They are typed as a letter and its marks. In a font whose marks have places
// (anchors.js) they come right by themselves; who wants to draw one, or needs it where marks are not placed, gets it as a glyph of
// its own, put together from the letter and the marks, and a rule (ccmp) that puts it in their place.

import { addNamed } from './joining';
import { buildFromRecipe } from './recipes';
import { resolveContours } from './project';
import { staysAbove } from './accentSpots';

const isMark = (ch) => /\p{M}/u.test(ch);
/** A letter and its marks as a shaper has them in a font with these characters: put together only where the font has the whole. */
const inFont = (parts, has) => {
  const out = [];
  parts.forEach((ch) => { const last = out.findLastIndex(c => !isMark(c)); const blocked = out.slice(last + 1).length > 0; const whole = last >= 0 && isMark(ch) ? (out[last] + ch).normalize('NFC') : ''; if (!blocked && [...whole].length === 1 && has(whole)) out[last] = whole; else out.push(ch); });
  return out;
};
/**
 * What a text holds of such letters: [{ text, parts }], each once, in Unicode's order of marks. Letters with a code of their own,
 * and marks with no letter before them, are left out.
 */
export const sequencesIn = (text) => {
  const out = new Map(); const nfc = (text || '').normalize('NFC');
  for (const [s] of nfc.matchAll(/\p{L}\p{M}+/gu)) if (!out.has(s)) out.set(s, { text: s, parts: [...s] });
  return [...out.values()];
};
/**
 * Make a glyph for each letter with marks in the text, with its rule. One that is there stays as it is.
 * @param {string} text the letters, with anything between them
 * @returns {{ project, made: { text, gid }[], missing: string[] }} missing: the letters and marks to draw first
 */
export const makeSequenceLetters = (p, text) => {
  let q = p; const made = []; const missing = new Set(); const rules = [];
  const at = new Map(); p.glyphs.forEach((g, i) => { if (!g.removed) g.unicodes.forEach((cp) => { if (!at.has(cp)) at.set(cp, i); }); }); const gidOf = (ch) => at.get(ch.codePointAt(0)); const has = (ch) => gidOf(ch) !== undefined; const named = (ch) => p.glyphs[gidOf(ch)].name;
  const ruled = new Map((p.rules || []).filter(r => r.kind === 'sub' && r.feature === 'ccmp' && !r.lang && !(r.outputs?.length > 1)).map(r => [r.input.join(' '), r.output])); const live = new Map(p.glyphs.flatMap((g, i) => (g.removed ? [] : [[g.name, i]])));
  sequencesIn(text).forEach(({ text: s, parts }) => {
    const apart = [...s.normalize('NFD')]; const now = inFont(apart, has); const lacks = now.filter(ch => !has(ch)); if (lacks.length) { lacks.forEach(ch => missing.add(ch)); return; } if (now.length < 2) return;
    const undrawn = now.filter(ch => !resolveContours(p, gidOf(ch)).length); if (undrawn.length) { undrawn.forEach(ch => missing.add(ch)); return; }
    // the letter as a shaper has it, and as it will have it once ọ is in the font
    const spellings = [now, parts].filter(l => l.every(has)).map(l => l.map(named)); const key = spellings[0].join(' '); if (ruled.has(key) && live.has(ruled.get(key))) return;
    const name = spellings[0].join('_'); let gid = live.get(name);
    if (gid === undefined) {
      // i and j lose their dot under a mark that stands over them
      const dotless = { i: 'ı', j: 'ȷ' }[now[0]]; const base = dotless && has(dotless) && resolveContours(p, gidOf(dotless)).length && now.slice(1).some(ch => staysAbove(ch.codePointAt(0))) ? dotless : now[0];
      const fresh = addNamed(q, { name, advance: p.glyphs[gidOf(now[0])].advance }); const res = buildFromRecipe(fresh.project, fresh.gid, `= ${[base, ...now.slice(1)].map(named).join(' + ')}`); if (res.error) return; q = res.project; gid = fresh.gid; live.set(name, gid);
    }
    spellings.forEach((input) => { const k = input.join(' '); if (!ruled.has(k)) { rules.push({ kind: 'sub', feature: 'ccmp', input, output: name }); ruled.set(k, name); } }); made.push({ text: s, gid });
  });
  if (!rules.length && q === p) return { project: p, made, missing: [...missing] };
  // the longer ones are looked for first: ɛ̣̃ before ɛ̣
  const mine = [...rules].sort((a, b) => b.input.length - a.input.length); const old = q.rules || []; const first = old.findIndex(r => r.kind === 'sub' && r.feature === 'ccmp'); const list = first < 0 ? [...old, ...mine] : [...old.slice(0, first), ...mine, ...old.slice(first)];
  return { project: { ...q, rules: list }, made, missing: [...missing] };
};
