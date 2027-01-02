// A font of 256 places for programs that know no Unicode, made from a Unicode font by the table a person brings (ansiTable.js).
// What stands at a code is found by setting it with the font's own rules: ক্ষ gives the conjunct the font has, and a sign is
// taken from the letters it is written on, with the place it has there. The project is only read.

import { layoutLine } from '../../utils/hb';
import { resolveContours } from './project';
import { isBlank } from './newFont';
import { SCRIPT_BY_ID, consonantsOf, scriptOf } from './scripts';
import { codeWarning, unicodeOfCode } from './ansiTable';

const CIRCLE = 0x25CC; const TRIES = 36;
const middle = (list) => [...list].sort((a, b) => a - b)[list.length >> 1];
const shows = (c) => `“${c}”`;
const cps = (s) => Array.from(s, c => c.codePointAt(0));

/**
 * Everything about one font that the codes are looked up in. `buffer` is the font as it would be downloaded, `p` the project read
 * back from it: no variations, all outlines quadratic.
 */
export const ansiFont = (hb, buffer, p) => {
  const map = new Map(); const byName = new Map(); p.glyphs.forEach((g, i) => { g.unicodes.forEach(c => { if (!map.has(c)) map.set(c, i); }); if (!byName.has(g.name)) byName.set(g.name, i); });
  const cache = new Map(); const outlines = new Map();
  const contours = (gid) => { if (!outlines.has(gid)) outlines.set(gid, resolveContours(p, gid, 0, cache).filter(c => c.length)); return outlines.get(gid); };
  return { hb, buffer, p, map, byName, contours };
};

/** A text as the font sets it: [{ gid, x, y }] with y up, and the whole width. */
const setText = ({ hb, buffer, p, contours }, text, features = '') => {
  const { width, glyphs } = layoutLine(hb, buffer, text, { fontSize: p.upm, features }); const all = glyphs.map(g => ({ gid: g.id, x: Math.round(g.x), y: Math.round(-g.y) }));
  // (joiners and the like leave the glyph of a space, without width; what a real space takes up is in the whole width)
  const parts = all.filter(g => g.gid === 0 || contours(g.gid).length || (p.glyphs[g.gid]?.advance && !p.glyphs[g.gid].unicodes.some(isBlank))); return { parts: parts.length ? parts : all.slice(0, 1), width: Math.round(width) };
};

/** Letters that a sign is tried on: those of its script the font has, or Latin ones. */
const carriersFor = (font, text) => {
  const own = cps(text).map(c => scriptOf(c)).find(id => SCRIPT_BY_ID[id]?.consonants || SCRIPT_BY_ID[id]?.sample);
  let list = own ? consonantsOf(own).filter(c => font.map.has(c)) : [];
  if (own && !list.length) list = [...font.map.keys()].filter(c => scriptOf(c) === own && /\p{Lo}|\p{L}/u.test(String.fromCodePoint(c)) && c < 0xFB00).sort((a, b) => a - b);
  if (!list.length) list = cps('nxzsuaeiobcdhkmprtv').filter(c => font.map.has(c));
  return [...list.slice(0, TRIES), ...(font.map.has(CIRCLE) ? [CIRCLE] : [])];
};
/**
 * What `text` is beside a letter: it is set with each of them, the letter's own glyph is taken away, and what most letters
 * leave counts. Its place is the middle one of theirs, measured from where the pen stands: after the letter for what comes
 * after it or hangs on it, before it for what comes before.
 * @returns {{ parts, advance, side: 'after'|'before'|'both', letters: number } | null}
 */
const besideLetters = (font, text, { after = true, circle = true } = {}) => {
  const votes = new Map();
  for (const cp of carriersFor(font, text)) {
    const own = font.map.get(cp); const c = String.fromCodePoint(cp); if (cp === CIRCLE && (votes.size || !circle)) continue; // (only where no letter does)
    const { parts, width } = setText(font, after ? c + text : text + c, 'kern=0'); const at = parts.findIndex(g => g.gid === own);
    if (at < 0 || parts.length < 2 || parts.some((g, i) => i !== at && (g.gid === own || g.gid === 0))) continue;
    const before = parts.slice(0, at); const behind = parts.slice(at + 1); const side = before.length && behind.length ? 'both' : before.length ? 'before' : 'after'; const rest = [...before, ...behind];
    const pen = side === 'before' ? 0 : parts[at].x + Math.round(font.p.glyphs[own].advance); const key = `${side} ${rest.map(g => g.gid).join(' ')}`;
    const kept = votes.get(key) || { side, gids: rest.map(g => g.gid), places: [], widths: [] }; if (!votes.has(key)) votes.set(key, kept);
    kept.places.push(rest.map(g => [g.x - pen, g.y])); kept.widths.push(side === 'before' ? parts[at].x : width - pen);
  }
  const best = [...votes.values()].sort((a, b) => b.places.length - a.places.length)[0]; if (!best) return null;
  return { side: best.side, letters: best.places.length, advance: Math.max(0, middle(best.widths)), parts: best.gids.map((gid, i) => ({ gid, x: middle(best.places.map(q => q[i][0])), y: middle(best.places.map(q => q[i][1])) })) };
};

const nameOf = (font, gid) => font.p.glyphs[gid]?.name || `glyph ${gid}`;
const namesOf = (font, parts) => parts.map(g => nameOf(font, g.gid)).join(' + ');
const named = (font, name) => { const gid = font.byName.get(name) ?? font.byName.get(name.replace(/[^\x21-\x7E]|[[\](){}<>/%]/g, '').slice(0, 63)); return gid > 0 ? gid : undefined; };

/** One line of the table in this font: { parts, advance, how } or { why } when it can't be had. */
export const standsFor = (font, { text, glyph }) => {
  const { p, map, contours } = font; const one = (gid, how) => ({ parts: [{ gid, x: 0, y: 0 }], advance: Math.round(p.glyphs[gid].advance), how });
  const empty = (g) => !contours(g.gid).length && !p.glyphs[g.gid].unicodes.some(isBlank);
  const drawn = (got) => { const gone = got.parts.find(empty); return gone && !(!glyph && [...text].every(c => isBlank(c.codePointAt(0)))) ? { why: `${nameOf(font, gone.gid)} has no drawing yet`, missing: true } : got; };
  const byName = (name) => { const gid = named(font, name); return gid === undefined ? null : drawn(one(gid, `the glyph ${nameOf(font, gid)}`)); };
  if (glyph) { const got = byName(glyph.replace(/^\/(?=.)/, '')); if (got) return got; if (!text) return { why: `the font has no glyph called “${glyph}”`, missing: true }; }
  if (/^\/[^\s/]{1,}$/.test(text)) return byName(text.slice(1)) || { why: `the font has no glyph called “${text.slice(1)}”`, missing: true };
  if (/^[A-Za-z_][\w.-]+$/.test(text)) {
    const got = byName(text); if (got) return got; const u = /^(?:uni([0-9A-F]{4})|u([0-9A-F]{4,6}))$/.exec(text); const cp = u && parseInt(u[1] || u[2], 16); if (u && map.has(cp)) return drawn(one(map.get(cp), `the glyph ${nameOf(font, map.get(cp))}`));
    if (u || text.length > 3 || !/^[A-Za-z]+$/.test(text)) return { why: `the font has no glyph called “${text}”`, missing: true };
  }
  // ◌ before a sign only shows that it is one
  const bare = text.length > 1 && text.codePointAt(0) === CIRCLE ? text.slice(1) : text;
  if (/^\p{M}/u.test(bare)) {
    const got = besideLetters(font, bare); if (got?.side === 'both') return { why: `${shows(bare)} stands on both sides of its letter, which one code can’t do: give each half a code of its own (${namesOf(font, got.parts)})`, missing: true };
    if (got) { const moved = got.parts.some(g => g.x || g.y); const told = got.parts.length > 1 ? namesOf(font, got.parts) : nameOf(font, got.parts[0].gid); return drawn({ parts: got.parts, advance: got.advance, how: `${told}, ${got.side === 'before' ? 'to be typed before its letter' : moved ? 'placed as it stands on most letters' : 'as it stands after a letter'}` }); }
  }
  const virama = SCRIPT_BY_ID[scriptOf(bare.codePointAt(0))]?.virama; const last = cps(bare).pop();
  if (virama && last === virama && bare.length > 1) {
    // a letter with the joining sign: the form it takes before another letter (half form, reph), if the font has one
    const got = besideLetters(font, bare, { after: false, circle: false }); const gid = got?.parts.length === 1 && got.parts[0].gid;
    if (gid && !p.glyphs[gid].unicodes.length) return drawn({ parts: got.parts, advance: got.advance, how: `${nameOf(font, gid)}, the form before another letter${got.side === 'after' ? ', placed as it stands on most letters and typed after it' : ''}` });
  }
  const { parts, width } = setText(font, bare); if (!parts.length) return { why: `${shows(bare)} gives nothing in this font`, missing: true };
  if (parts.some(g => g.gid === 0)) { const lacks = [...new Set(bare.normalize('NFC'))].filter(c => !map.has(c.codePointAt(0)) && !/\p{Cf}/u.test(c)); return { why: `the font has no ${(lacks.length ? lacks : [bare]).join(' ')}${lacks.length && bare.length > 1 && lacks.join('') !== bare ? `, which ${shows(bare)} needs` : ''}`, missing: true }; }
  const only = parts.length === 1 && parts[0]; if (only && !only.x && !only.y && width === Math.round(p.glyphs[only.gid].advance)) return drawn(one(only.gid, `the glyph ${nameOf(font, only.gid)}`));
  return drawn({ parts, advance: Math.max(0, width), how: only ? `${nameOf(font, only.gid)}, as the font places it` : `one glyph put together from ${namesOf(font, parts)}` });
};

/**
 * All 256 places. A generator (pieces.js): a table of signs takes some thousand settings of text.
 * @returns {{ places: Map<number, { code, line, state: 'ready'|'missing', text, parts?, advance?, how?, warning?, again: number[] }>, problems: { line, why }[] }}
 */
export const placing = function* (font, rows) {
  const places = new Map(); const problems = [];
  for (const row of rows) {
    const got = standsFor(font, row); const base = { code: row.code, line: row.line, text: row.text || row.glyph, again: row.again || [] };
    if (got.why) { problems.push({ line: row.line, why: `code ${row.code}: ${got.why}` }); places.set(row.code, { ...base, state: 'missing', how: got.why }); }
    else places.set(row.code, { ...base, state: 'ready', ...got, warning: codeWarning(row.code) });
    yield;
  }
  // a font without a space can't be typed with
  const space = font.map.get(32); if (space) [32, 160].forEach((code) => { if (!places.has(code)) places.set(code, { code, line: 0, text: ' ', again: [], state: 'ready', parts: [{ gid: space, x: 0, y: 0 }], advance: Math.round(font.p.glyphs[space].advance), how: 'the space of your font, as the table says nothing of this code' }); });
  return { places, problems };
};

const KEEP = ['cvt ', 'fpgm', 'prep', 'gasp'];
/** The small font as a project of its own: .notdef and a glyph for each place; the same glyph at two codes is there once. */
export const ansiProject = (font, places) => {
  const { p, contours } = font; const made = new Map(); const glyphs = [{ ...p.glyphs[0], unicodes: [], contours: contours(0), components: [], instructions: p.glyphs[0].components?.length ? null : p.glyphs[0].instructions, edited: false }]; const names = new Set(['.notdef']); const at = new Map();
  [...places.values()].filter(x => x.state === 'ready').sort((a, b) => a.code - b.code).forEach(({ code, parts, advance }) => {
    const key = `${advance} ${parts.map(g => `${g.gid},${g.x},${g.y}`).join(' ')}`; let gid = made.get(key);
    if (gid === undefined) {
      const first = p.glyphs[parts[0].gid]; const asIs = parts.length === 1 && !parts[0].x && !parts[0].y; const whole = asIs && advance === Math.round(first.advance) && !first.components?.length;
      const base = asIs ? first.name : `code${code}`; let name = base; for (let k = 2; names.has(name); k++) name = `${base}.${k}`; names.add(name);
      glyphs.push({ name, unicodes: [], advance, components: [], overlap: first.overlap, instructions: whole ? first.instructions : null, vars: null, edited: false,
        contours: asIs ? contours(parts[0].gid) : parts.flatMap(g => contours(g.gid).map(c => c.map(q => ({ ...q, x: q.x + g.x, y: q.y + g.y })))) });
      gid = glyphs.length - 1; made.set(key, gid);
    }
    at.set(code, gid); glyphs[gid] = { ...glyphs[gid], unicodes: [...glyphs[gid].unicodes, unicodeOfCode(code)] };
  });
  const raw = Object.fromEntries(Object.entries(p.raw).filter(([t]) => KEEP.includes(t)));
  // the western code page (bit 0) and Latin letters, and no other: by these old programs choose which fonts they offer
  const os2 = { ...p.os2, xAvgCharWidth: 0, ulUnicodeRange: [3, 0, 0, 0], ulCodePageRange: [1, 0], usDefaultChar: 0, usBreakChar: 32, usMaxContext: 1 };
  return { project: { ...p, glyphs, raw, os2, originalGlyphCount: glyphs.length, cmapOptions: {}, rules: [], anchors: [] }, at };
};
