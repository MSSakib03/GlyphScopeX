// Source data: what a font editor keeps about a font that a font file has no place for.
//
// FontLab and FontForge edit a "source" (guides, kerning groups, metric links, notes, flags,
// background layers…) and build the font from it. Here the project stays the model, and that
// extra data rides along: font-wide parts in `p.design` (`p.source` already names the outline format), per-glyph parts in `glyph.meta`.
// It is saved with the project inside the private GSXr table (version 3) and never goes into a
// downloaded font.

/** A fresh, empty source block. */
export const emptySource = () => ({
  version: 3,
  guides: [],          // font guides: { id, x?, y?, angle?, name, locked, color }
  groups: {},          // OpenType classes and kerning groups: { name: [glyph names] }; kerning groups start with @kern1. / @kern2. (UFO style)
  notes: '',           // shown when the project opens if it starts with "!!!"
  fontlog: '',
  settings: {},        // { curveTension, cornerRadius, inkTrap, snap… }
  lib: {},             // free key/values, kept through UFO
  textHistory: [],     // edit-view texts, newest first
  kerning: {},         // { 'left|right': value }, names or @groups; see kerning.js
});

/** Per-glyph fields, all optional. */
export const META_KEYS = ['built', 'flag', 'tags', 'note', 'noExport', 'metrics', 'kern', 'recipe', 'background', 'guides', 'locked', 'gdef', 'carets', 'masters', 'selections', 'colorLayers', 'image', 'conjunct', 'guide', 'live', 'curs', 'headed', 'madeAs', 'paints'];

/** Keep only known, non-empty fields. */
export const cleanMeta = (m) => {
  if (!m || typeof m !== 'object') return null;
  const out = {};
  META_KEYS.forEach((k) => {
    const v = m[k];
    if (v === undefined || v === null || v === '' || v === false) return;
    if (Array.isArray(v) && !v.length) return;
    if (typeof v === 'object' && !Array.isArray(v) && !Object.values(v).some(x => x !== undefined && x !== null && x !== '')) return;
    out[k] = v;
  });
  return Object.keys(out).length ? out : null;
};

export const sourceOf = (p) => p.design || emptySource();
export const metaOf = (g) => g?.meta || {};

/** Is there anything worth saving? */
export const hasSourceData = (p) => {
  const s = p.design;
  const font = s && (s.guides?.length || Object.keys(s.groups || {}).length || Object.keys(s.kerning || {}).length || s.notes || s.fontlog || Object.keys(s.settings || {}).length || Object.keys(s.lib || {}).length || s.textHistory?.length || s.masters?.length || s.palettes?.length);
  return !!(font || p.glyphs.some(g => cleanMeta(g.meta)));
};

/** The JSON stored in GSXr (rules and anchors as before, plus source and glyph meta by name). */
export const encodeSourceData = (p) => {
  const meta = {};
  p.glyphs.forEach((g) => { const m = cleanMeta(g.meta); if (m && !g.removed) meta[g.name] = m; });
  return { design: p.design ? { ...emptySource(), ...p.design, version: 3 } : undefined, meta: Object.keys(meta).length ? meta : undefined };
};

/** Put stored source data back on a freshly opened project. */
export const applySourceData = (p, data) => {
  if (!data || (!data.design && !data.meta)) return p;
  const meta = data.meta || {};
  return {
    ...p,
    design: data.design ? { ...emptySource(), ...data.design } : p.design,
    glyphs: p.glyphs.map(g => (meta[g.name] ? { ...g, meta: { ...meta[g.name] } } : g)),
  };
};

// ---------------------------------------------------------------------------
// Edits
// ---------------------------------------------------------------------------

const withGlyph = (p, gid, g) => { const glyphs = p.glyphs.slice(); glyphs[gid] = g; return { ...p, glyphs }; };

/** Change some meta fields of glyphs (undefined or '' removes a field). */
export const setMeta = (p, gids, patch) => {
  const glyphs = p.glyphs.slice();
  gids.forEach((gid) => {
    const g = glyphs[gid];
    if (!g) return;
    const next = cleanMeta({ ...(g.meta || {}), ...patch });
    glyphs[gid] = { ...g, meta: next || undefined };
  });
  return { ...p, glyphs };
};

export const setSource = (p, patch) => ({ ...p, design: { ...sourceOf(p), ...patch } });

/** Add or replace a font-wide group (class). Kerning groups: `@kern1.A` left side, `@kern2.A` right side. */
export const setGroup = (p, name, members) => {
  const groups = { ...sourceOf(p).groups };
  if (!members?.length) delete groups[name]; else groups[name] = [...new Set(members)];
  return setSource(p, { groups });
};

/** Remember an edit-view text (newest first, no repeats, 30 at most). */
export const pushTextHistory = (p, text) => {
  const t = (text || '').trim();
  if (!t) return p;
  const h = sourceOf(p).textHistory || [];
  if (h[0] === t) return p;
  return setSource(p, { textHistory: [t, ...h.filter(x => x !== t)].slice(0, 30) });
};

/** Update names inside source data when a glyph is renamed. */
export const renameInSource = (p, oldName, newName) => {
  if (!oldName || !newName || oldName === newName) return p;
  const swap = (n) => (n === oldName ? newName : n);
  const s = p.design;
  const groups = s ? Object.fromEntries(Object.entries(s.groups || {}).map(([k, v]) => [k, v.map(swap)])) : null;
  const kerning = s?.kerning ? Object.fromEntries(Object.entries(s.kerning).map(([k, v]) => [k.split('|').map(swap).join('|'), v])) : undefined;
  const ref = new RegExp(`(^|[^\\w.])${oldName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w.])`, 'g');
  const fixExpr = (e) => (typeof e === 'string' ? e.replace(ref, `$1${newName}`) : e);
  const glyphs = p.glyphs.map((g) => {
    const m = g.meta;
    if (!m) return g;
    const metrics = m.metrics ? Object.fromEntries(Object.entries(m.metrics).map(([k, v]) => [k, fixExpr(v)])) : m.metrics;
    const recipe = fixExpr(m.recipe);
    const colorLayers = m.colorLayers?.some(l => l.glyph === oldName) ? m.colorLayers.map(l => (l.glyph === oldName ? { ...l, glyph: newName } : l)) : m.colorLayers;
    const paints = m.paints?.[oldName] ? Object.fromEntries(Object.entries(m.paints).map(([k, v]) => [swap(k), v])) : m.paints;
    const own = (v) => (v === `glyph:${oldName}` ? `glyph:${newName}` : v);
    const live = m.live && JSON.stringify(m.live).includes(oldName) ? m.live.map(it => ({ ...it, ...(it.part ? { part: swap(it.part) } : {}), ...(it.brush?.motif ? { brush: { ...it.brush, motif: own(it.brush.motif) } } : {}), ...(it.ends ? { ends: it.ends.map(e => ({ ...e, end: own(e.end) })) } : {}) })) : m.live;
    const conjunct = m.conjunct?.parts?.some(x => x.glyph === oldName) ? { ...m.conjunct, parts: m.conjunct.parts.map(x => (x.glyph === oldName ? { ...x, glyph: newName } : x)) } : m.conjunct;
    const built = m.built && [m.built.base, m.built.mark, m.built.ref].includes(oldName) ? { ...m.built, base: swap(m.built.base), ...(m.built.mark ? { mark: swap(m.built.mark) } : {}), ...(m.built.ref ? { ref: swap(m.built.ref) } : {}) } : m.built;
    if (built === m.built && metrics === m.metrics && recipe === m.recipe && colorLayers === m.colorLayers && conjunct === m.conjunct && live === m.live && paints === m.paints) return g;
    return { ...g, meta: { ...m, metrics, recipe, ...(colorLayers ? { colorLayers } : {}), ...(conjunct ? { conjunct } : {}), ...(live ? { live } : {}), ...(built ? { built } : {}), ...(paints ? { paints } : {}) } };
  });
  return { ...p, glyphs, ...(s ? { design: { ...s, groups, ...(kerning ? { kerning } : {}) } } : {}) };
};

/** Kerning group of a glyph on one side ('left' = the glyph is on the left of the pair). */
export const kernGroupOf = (p, name, side) => {
  const prefix = side === 'left' ? '@kern1.' : '@kern2.';
  const groups = sourceOf(p).groups || {};
  const hit = Object.keys(groups).find(k => k.startsWith(prefix) && groups[k].includes(name));
  return hit ? hit.slice(prefix.length) : '';
};

/** Put a glyph in a kerning group on one side (taking it out of any other group on that side). '' removes it. */
export const setKernGroup = (p, name, side, group) => {
  const prefix = side === 'left' ? '@kern1.' : '@kern2.';
  const groups = { ...sourceOf(p).groups };
  Object.keys(groups).forEach((k) => {
    if (!k.startsWith(prefix)) return;
    const rest = groups[k].filter(n => n !== name);
    if (rest.length) groups[k] = rest; else delete groups[k];
  });
  const g = (group || '').trim().replace(/^@/, '');
  if (g) groups[prefix + g] = [...(groups[prefix + g] || []), name];
  return setSource(p, { groups });
};

export { withGlyph };
