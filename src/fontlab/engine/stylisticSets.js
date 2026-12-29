// Other shapes of a letter as sets with a name (F15): a second a or g, a plainer র, kept beside the usual one. A set is an
// OpenType feature, ss01 to ss20: whoever uses the font switches it on. The other shape is a glyph a.ss01 with a rule of its
// own; the set's name goes into the font, so that programs show "Single-storey a" and not "Set 1".

import { setMeta, setSource, sourceOf } from './source';
import { replaceGlyphs, clearGlyphs, putGlyph } from './edits';
import { hasDrawing } from './drawn';
import { SET_TAGS, isSetTag } from './setNames';
import { readLayoutSummary } from './layout';

const isSet = isSetTag;
export { SET_TAGS };
/** The sets of a font made here: [{ tag, name, items: [{ base, alt }] }] with glyph ids, in the order of their tags. */
export const setsOf = (p) => {
  const id = new Map(); p.glyphs.forEach((g, i) => { if (!g.removed && !id.has(g.name)) id.set(g.name, i); }); const names = sourceOf(p).settings?.setNames || {}; const by = new Map(Object.keys(names).filter(isSet).map(t => [t, []]));
  (p.rules || []).forEach((r) => { if (r.kind !== 'sub' || r.input?.length !== 1 || !isSet(r.feature)) return; const base = id.get(r.input[0]); const alt = id.get(r.output); if (base === undefined || alt === undefined) return; (by.get(r.feature) || by.set(r.feature, []).get(r.feature)).push({ base, alt }); });
  return [...by].sort((a, b) => a[0].localeCompare(b[0])).map(([tag, items]) => ({ tag, name: names[tag] || '', items }));
};
const ownTags = (p) => { try { return readLayoutSummary(p.raw?.GSUB).features.map(f => f.tag); } catch { return []; } }; // (damaged: the rules take its place)
/** The first set that neither the rules nor the font's own table use: another shape in a set the font has would switch on with that one, and take its name. */
export const freeSet = (p) => { const used = new Set([...setsOf(p).map(s => s.tag), ...(p.rules || []).map(r => r.feature), ...ownTags(p)]); return SET_TAGS.find(t => !used.has(t)) || null; };
/** Give a set a name (an empty one keeps the set without a name, null takes the empty set away). */
export const nameSet = (p, tag, name) => { const s = sourceOf(p).settings || {}; const names = { ...(s.setNames || {}) }; if (name === null) delete names[tag]; else names[tag] = String(name).slice(0, 80); return setSource(p, { settings: { ...s, setNames: Object.keys(names).length ? names : undefined } }); };

/** Begin another shape for letters: a copy of each in the set, with the rule. Those that have one there are left. @returns {{ project, made: number[] }} gids of the new shapes */
export const addToSet = (p, gids, tag) => {
  let q = p; const made = []; const has = new Set(setsOf(p).find(s => s.tag === tag)?.items.map(x => x.base) || []);
  gids.forEach((gid) => {
    const g = q.glyphs[gid]; if (!g || g.removed || has.has(gid) || !hasDrawing(q, g)) return; has.add(gid); const name = `${g.name}.${tag}`; const there = q.glyphs.findIndex(x => !x.removed && x.name === name); let alt = there;
    if (there < 0) { const live = g.meta?.live; const got = putGlyph(q, { name, advance: g.advance, contours: (g.contours || []).map(c => c.map(pt => ({ ...pt }))), components: (g.components || []).map(c => ({ ...c })) }); q = got.project; alt = got.gid; if (live) q = setMeta(q, [alt], { live }); }
    if (!(q.rules || []).some(r => r.kind === 'sub' && r.feature === tag && r.input?.length === 1 && r.input[0] === g.name)) q = { ...q, rules: [...(q.rules || []), { kind: 'sub', feature: tag, input: [g.name], output: name }] }; made.push(alt);
  });
  if (made.length && !(tag in (sourceOf(q).settings?.setNames || {}))) q = nameSet(q, tag, ''); return { project: q, made };
};
const DRAWING = ['live', 'layers', 'masters', 'headed', 'designed', 'versions', 'built', 'matra'];
/** The other shape becomes the usual one, and the usual one the other: their drawings change places, names and rules stay. */
export const swapShapes = (p, base, alt) => {
  const [a, b] = [p.glyphs[base], p.glyphs[alt]]; const take = (to, from) => ({ ...to, contours: from.contours, components: from.components, advance: from.advance, instructions: null, vars: from.vars || null, edited: true });
  const q = replaceGlyphs(p, new Map([[base, take(a, b)], [alt, take(b, a)]])); const meta = (g) => Object.fromEntries(DRAWING.map(k => [k, g.meta?.[k]])); return setMeta(setMeta(q, [base], meta(b)), [alt], meta(a));
};
/** Take another shape out of a set, with its rule and its glyph (which stays when any other rule names it). */
export const dropFromSet = (p, tag, alt) => { const name = p.glyphs[alt]?.name; const q = { ...p, rules: (p.rules || []).filter(r => !(r.feature === tag && r.kind === 'sub' && r.output === name)) }; const said = JSON.stringify(name); return (q.rules || []).some(r => JSON.stringify(r).includes(said)) ? q : clearGlyphs(q, [alt]); };
