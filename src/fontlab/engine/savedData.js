// Reading the private table of a saved project (GSXr, JSON) that has been damaged: by a bad
// download, a failing disk, a merge in version control. What is whole is kept piece by piece, a
// rule, a kerning pair, the data of one glyph, and `lost` says what is not there any more.

import { MARK as PICTURE, withPictures } from './pictureStore';
import { META_KEYS } from './source';

const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/** The JSON value that begins at i: [value, end], or null when it is not whole. */
const valueAt = (s, i) => {
  let end = i;
  if (s[i] === '{' || s[i] === '[') {
    let depth = 0; let text = false;
    for (; end < s.length; end++) {
      const c = s[end];
      if (text) { if (c === '\\') end++; else if (c === '"') text = false; continue; }
      if (c === '"') text = true;
      else if (c === '{' || c === '[') depth++;
      else if ((c === '}' || c === ']') && !--depth) { end++; break; }
    }
  } else { const m = /(?:"(?:[^"\\]|\\.)*"|[-+.\w]+)/y; m.lastIndex = i; if (!m.exec(s)) return null; end = m.lastIndex; }
  try { return [JSON.parse(s.slice(i, end)), end]; } catch { return null; }
};
const follows = (s, end, close) => s[end] === ',' || s[end] === close;

/** The whole entries of the list that begins at `at`: { value, lost, end }. */
const readList = (s, at, ok) => {
  const value = []; let lost = 0; let i = at + 1;
  while (i < s.length && s[i] !== ']') {
    const got = valueAt(s, i);
    if (got && ok(got[0]) && follows(s, got[1], ']')) { value.push(got[0]); i = got[1]; if (s[i] === ',') i++; continue; }
    lost++;
    // on to the next one that is whole
    let next = -1; for (let j = s.indexOf(',{', i); j >= 0; j = s.indexOf(',{', j + 1)) { const n = valueAt(s, j + 1); if (n && ok(n[0]) && follows(s, n[1], ']')) { next = j + 1; break; } }
    if (next < 0) return { value, lost, end: s.length };
    i = next;
  }
  return { value, lost, end: i + 1 };
};

/** The same for an object. `ok(key, value, after)`: `after` damage only what surely belongs here counts; `inner`: values read entry by entry themselves. */
const readMap = (s, at, ok, inner = {}) => {
  const value = {}; const lost = []; let i = at + 1; let after = false;
  const entry = (from) => {
    const k = valueAt(s, from); if (!k || typeof k[0] !== 'string' || s[k[1]] !== ':') return null;
    const got = valueAt(s, k[1] + 1);
    return { key: k[0], start: k[1] + 1, got: got && follows(s, got[1], '}') && ok(k[0], got[0], after) ? got : null };
  };
  while (i < s.length && s[i] !== '}') {
    const e = entry(i);
    if (e?.got) { [value[e.key], i] = e.got; if (s[i] === ',') i++; continue; }
    lost.push(e?.key ?? ''); after = true;
    if (e && inner[e.key] && s[e.start] === '{') {
      const part = readMap(s, e.start, inner[e.key]); value[e.key] = part.value; i = part.end; if (s[i] === ',') i++;
      if (i < s.length) continue;
      i = e.start;
    }
    let next = -1; const keys = /,"(?:[^"\\]|\\.)*":/g; keys.lastIndex = i;
    for (let m = keys.exec(s); m; m = keys.exec(s)) { if (entry(m.index + 1)?.got) { next = m.index + 1; break; } keys.lastIndex = m.index + 1; }
    if (next < 0) return { value, lost, end: s.length };
    i = next;
  }
  return { value, lost, end: i + 1 };
};

const RULE_KINDS = new Set(['sub', 'alt', 'ctx', 'kern', 'cycle', 'edge', 'fit']);
const DESIGN_KEYS = new Set(['version', 'guides', 'groups', 'notes', 'fontlog', 'settings', 'lib', 'textHistory', 'kerning', 'kernOver', 'kernAdds', 'axes', 'masters', 'mainMaster', 'styles', 'targets', 'selections', 'palettes', 'paletteInfo', 'lookups', 'kernIn', 'exported']);
const STATE_KEYS = new Set(['n', 'names', 'removed', 'had', 'edited', 'outlines']);
const META = new Set(META_KEYS);
const byNumber = (k) => /^\d+$/.test(k);
const n = (count, one) => `${count} ${one}${count === 1 ? '' : 's'}`;

const mend = (s) => {
  const data = {}; const lost = [];
  if (/^\{"v":\d+,"opened":true/.test(s)) data.opened = true;
  // each part begins where encodeSaved puts it
  const marks = [['rules', '"rules":['], ['anchors', ',"anchors":['], ['design', ',"design":{'], ['meta', ',"meta":{'], ['state', ',"state":{"n":']];
  let from = 0; const at = marks.map(([key, mark]) => { const i = key === 'state' ? s.lastIndexOf(mark) : s.indexOf(mark, from); if (i < 0) return -1; from = i; return i + mark.indexOf(':') + 1; });
  const part = (k) => { if (at[k] < 0) return null; const next = at.slice(k + 1).find(i => i >= 0); return next === undefined ? s : s.slice(0, next - marks[at.indexOf(next)][1].indexOf(':') - 1); };
  const say = (words) => { lost.push(words); };
  if (at[0] >= 0) { const r = readList(part(0), at[0], v => isObject(v) && RULE_KINDS.has(v.kind)); data.rules = r.value; if (r.lost) say(`${n(r.lost, 'rule')} or more`); } else say('the rules');
  if (at[1] >= 0) { const r = readList(part(1), at[1], v => isObject(v) && isObject(v.marks || v.bases)); data.anchors = r.value; if (r.lost) say(n(r.lost, 'anchor group')); } else say('the anchors');
  if (at[2] >= 0) {
    const r = readMap(part(2), at[2], (k, v, after) => !after || DESIGN_KEYS.has(k), { kerning: (k, v) => typeof v === 'number' && k.includes('|'), kernIn: (k, v) => Array.isArray(v) && v.length === 2 && v.every(Number.isFinite) && k.split('|').length === 3, groups: (k, v) => Array.isArray(v), settings: () => true });
    data.design = r.value; r.lost.forEach(k => say(k === 'kerning' || k === 'kernIn' ? 'some kerning' : k === 'lookups' ? 'the lookups of your feature code' : k === 'groups' ? 'some glyph groups' : k ? `the font’s ${k}` : 'some of the font’s data'));
  }
  if (at[3] >= 0) { const r = readMap(part(3), at[3], (k, v, after) => isObject(v) && (!after || (!META.has(k) && Object.keys(v).every(x => META.has(x))))); data.meta = r.value; if (r.lost.length) say(`the notes and links of ${n(r.lost.length, 'glyph')} or more`); }
  if (at[4] >= 0) {
    const map = (k) => byNumber(k); const r = readMap(part(4), at[4], (k, v, after) => !after || STATE_KEYS.has(k), { names: map, had: map, outlines: map });
    data.state = r.value; if (r.lost.length) say('some glyph names, curves or which glyphs were deleted');
  }
  // the pictures the letters show stand by themselves, between the last two parts (pictureStore.js)
  const pics = s.lastIndexOf(',"pictures":{'); if (pics >= 0) { const r = readMap(at[4] >= 0 ? part(3) ?? s : s, pics + 12, (k, v) => typeof v === 'string' && v.startsWith('data:image')); data.pictures = r.value; if (r.lost.length) say(n(r.lost.length, 'picture')); } else if (s.includes(PICTURE)) { data.pictures = {}; say('the pictures behind letters'); }
  if (at.slice(2).every(i => i < 0)) say('the font’s data and notes');
  return { data, lost };
};

const seen = new WeakMap(); // the table is asked for its parts one by one
/**
 * What a saved project's private table holds.
 * @returns {{ data: { opened?, rules?, anchors?, design?, meta?, state? }, lost: string[] }}  `lost`: what could not be read, in words
 */
export const readSaved = (bytes) => {
  if (seen.has(bytes)) return seen.get(bytes);
  let text; let broken = false;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { text = new TextDecoder().decode(bytes); broken = true; }
  let out;
  try { const data = JSON.parse(text); out = { data: isObject(data) ? data : {}, lost: broken ? ['some names'] : [] }; } catch { out = mend(text); }
  out = { ...out, data: withPictures(out.data) }; seen.set(bytes, out); return out;
};
