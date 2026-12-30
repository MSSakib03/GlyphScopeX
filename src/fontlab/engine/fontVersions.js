// Two states of one font side by side: which letters are drawn or spaced otherwise, which came and which went, and what else
// changed (kerning, features, names…). Letters are known by their names, as their numbers can change when a font is kept.

import { mastersOf, masterGlyph } from './masters';
import { resolveContours } from './project';
import { forFontAt } from './layerOps';
import { sourceOf } from './source';
import { getName } from './tables/name';

const r = Math.round;
const print = (cs) => cs.filter(c => c.length > 1).map(c => c.map(q => `${r(q.x)},${r(q.y)}${q.on ? '' : q.cubic ? 'c' : 'q'}`).join(' ')).join('|');
/** An outline as text; where a contour begins does not count. */
const outline = (cs) => print(cs.map((c) => { if (c.length < 2) return c; let k = 0; c.forEach((q, i) => { const b = c[k]; if (r(q.x) < r(b.x) || (r(q.x) === r(b.x) && (r(q.y) < r(b.y) || (r(q.y) === r(b.y) && q.on && !b.on)))) k = i; }); return [...c.slice(k), ...c.slice(0, k)]; }));
const steady = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().filter(n => x[n] !== undefined).map(n => [n, x[n]])) : x)) ?? '';
const filled = (o) => Object.fromEntries(Object.entries(o || {}).filter(([, v]) => v !== undefined));

/** A letter as the font shows it. */
export const shownGlyph = (p, gid) => ({ contours: resolveContours(forFontAt(p, gid), gid), advance: p.glyphs[gid].advance });
const colours = (g) => (g.meta?.colorLayers?.length ? steady(g.meta.colorLayers) : '');
/** Numbers a person sets for the font as a whole (those that are worked out from the letters are left out). */
const settings = (p) => [p.upm, p.post?.italicAngle, p.post?.underlinePosition, p.post?.underlineThickness, ...['usWeightClass', 'usWidthClass', 'fsType', 'fsSelection', 'sxHeight', 'sCapHeight', 'panose'].map(k => p.os2[k])];
/** What helps in drawing and is never in the font: going back brings the old ones, so a change of them is told too. */
const aids = (p) => { const s = sourceOf(p); return [s.guides || [], s.notes || '', s.fontlog || '', p.glyphs.flatMap((g) => { const m = g.meta; if (g.removed || !m) return []; const it = [m.note || '', m.guides || [], m.background || [], (m.layers || []).filter(l => l.kind === 'sketch').map(l => l.contours || [])]; return it.some(x => x.length) ? [[g.name, ...it]] : []; }).sort((u, v) => (u[0] < v[0] ? -1 : 1))]; };
const byName = (p) => { const m = new Map(); p.glyphs.forEach((g, i) => { if (!g.removed && !m.has(g.name)) m.set(g.name, i); }); return m; };

/**
 * @param now, then  two projects
 * @returns {Generator<number, { letters: { name, kind: 'changed'|'new'|'gone', now: number|null, then: number|null, what: string[] }[], other: string[] }>}
 *   gives the share done as it goes. `what`: 'drawing', 'width', 'code', 'colour', or 'in <master>'
 */
export const compareFonts = function* (now, then) {
  const [a, b] = [byName(now), byName(then)]; const letters = []; const total = a.size + b.size; let done = 0;
  const masters = mastersOf(now).masters.filter(m => mastersOf(then).masters.some(x => x.name === m.name)).map(m => m.name);
  for (const [name, i] of a) {
    const j = b.get(name); yield ++done / total;
    if (j === undefined) { letters.push({ name, kind: 'new', now: i, then: null, what: [] }); continue; }
    const [g, h] = [now.glyphs[i], then.glyphs[j]]; const what = []; const [x, y] = [shownGlyph(now, i), shownGlyph(then, j)];
    if (outline(x.contours) !== outline(y.contours)) what.push('drawing');
    if (r(g.advance) !== r(h.advance)) what.push('width');
    if ([...g.unicodes].sort().join() !== [...h.unicodes].sort().join()) what.push('code');
    if (colours(g) !== colours(h)) what.push('colour');
    masters.forEach((m) => { if (!g.meta?.masters?.[m] && !h.meta?.masters?.[m]) return; const [u, v] = [masterGlyph(now, i, m), masterGlyph(then, j, m)]; if ((u.own || v.own) && (r(u.advance) !== r(v.advance) || outline(u.contours) !== outline(v.contours) || steady(u.parts?.map(c => [r(c.dx), r(c.dy)])) !== steady(v.parts?.map(c => [r(c.dx), r(c.dy)])))) what.push(`in ${m}`); });
    if (what.length) letters.push({ name, kind: 'changed', now: i, then: j, what });
  }
  for (const [name, j] of b) { yield ++done / total; if (!a.has(name)) letters.push({ name, kind: 'gone', now: null, then: j, what: [] }); }
  const [s, t] = [sourceOf(now), sourceOf(then)]; const other = []; const differ = (word, u, v) => { if (steady(u) !== steady(v)) other.push(word); };
  const rules = (p, kern) => (p.rules || []).filter(x => (x.kind === 'kern') === kern); const names = (p) => p.names.map(n => [n.platformID, n.languageID, n.nameID, n.value]).filter(n => typeof n[3] === 'string').sort((u, v) => u[0] - v[0] || u[1] - v[1] || u[2] - v[2]);
  yield 1; differ('Kerning', [filled(s.kerning), filled(s.groups), filled(s.kernIn), rules(now, true)], [filled(t.kerning), filled(t.groups), filled(t.kernIn), rules(then, true)]);
  yield 1; differ('Features', [rules(now, false), s.lookups || []], [rules(then, false), t.lookups || []]); yield 1; differ('Marks', now.anchors || [], then.anchors || []);
  differ('Names and licence', [names(now), getName(now.names, 13)], [names(then), getName(then.names, 13)]);
  const line = (p) => [p.hhea.ascender, p.hhea.descender, p.hhea.lineGap, p.os2.sTypoAscender, p.os2.sTypoDescender, p.os2.sTypoLineGap, p.os2.usWinAscent, p.os2.usWinDescent]; differ('Line spacing', line(now), line(then));
  differ('Settings', settings(now), settings(then)); differ('Colours', s.palettes || [], t.palettes || []);
  // (a master that came from a font of its own has that font's kerning and mark places; its letters are told by their names, so a new name of one is no change here)
  const own = (p) => mastersOf(p).masters.filter(m => masters.includes(m.name)).map(m => [m.name, m.layout?.GPOS, m.layout?.since]).sort((u, v) => (u[0] < v[0] ? -1 : 1)); yield 1; differ('Kerning or marks of another master', own(now), own(then));
  yield 1; differ('Guides, sketches and notes', aids(now), aids(then));
  const place = (p) => [mastersOf(p).axes, mastersOf(p).all.map(m => [m.name, m.location, !!m.adjust])]; differ('Masters', place(now), place(then));
  return { letters, other };
};

/** The name offered for a version: "Version 3" after two. */
export const nextFontVersion = (list) => { const taken = new Set(list.map(v => v.name)); let k = 1; while (taken.has(`Version ${k}`)) k++; return `Version ${k}`; };
