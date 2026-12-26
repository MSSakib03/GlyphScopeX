// Versions of a glyph: named states of one letter ("Before the new bowl") kept with the project, to look at
// beside what the letter is now and to go back to. A version holds what the letter is drawn from: its outline,
// width and parts, and with them its layers, live strokes, other masters and the notes of designs and headline
// styles, so going back gives the letter exactly as it stood. Outlines are kept as short text (see `pack`):
// a version of an ordinary letter is a few hundred bytes in the saved project.
//
// glyph.meta.versions = [{ id, name, at, advance, contours, components?, meta? }], the oldest first.

const r = Math.round;
/** What goes with the drawing of a glyph, and so with a version of it. */
export const VERSION_KEYS = ['layers', 'live', 'masters', 'designed', 'headed', 'madeAs'];
/** How many versions a glyph keeps: the oldest goes when one more is kept. */
export const MAX_VERSIONS = 12;

const PLAIN = new Set(['x', 'y', 'on', 'cubic', 'smooth']);
const isPoint = (q) => q && typeof q === 'object' && Number.isInteger(q.x) && Number.isInteger(q.y) && Object.keys(q).every(k => PLAIN.has(k)) && (q.on === true || q.on === false || q.on === undefined) && (q.cubic === undefined || typeof q.cubic === 'boolean') && (q.smooth === undefined || typeof q.smooth === 'boolean');
const isOutline = (v) => Array.isArray(v) && v.length > 0 && v.every(c => Array.isArray(c) && c.length > 0 && c.every(isPoint));
const num = (n) => n.toString(36);
/**
 * An outline as text: contours parted by "/", points by " ", each "dx,dy" from the point before in base 36, with a
 * mark after it for what it is (none: on the curve, ~: a smooth point, ?: a quadratic handle, !: a cubic handle; marks
 * and no letters, as every letter is a digit of a number in base 36).
 */
export const pack = (contours) => contours.map((c) => { let x = 0; let y = 0; return c.map((q) => { const s = `${num(q.x - x)},${num(q.y - y)}${q.on ? (q.smooth ? '~' : '') : q.cubic ? '!' : '?'}`; ({ x, y } = q); return s; }).join(' '); }).join('/');
export const unpack = (text) => (text ? text.split('/').map((c) => { let x = 0; let y = 0; return c.split(' ').map((s) => { const kind = /[~?!]$/.test(s) ? s.slice(-1) : ''; const [dx, dy] = (kind ? s.slice(0, -1) : s).split(','); x += parseInt(dx, 36); y += parseInt(dy, 36); return kind === '?' ? { x, y, on: false } : kind === '!' ? { x, y, on: false, cubic: true } : { x, y, on: true, ...(kind === '~' && { smooth: true }) }; }); }) : []);
/** Whether an outline comes back from text as it went in (whole numbers, and no point that says two things at once). */
const packable = (cs) => isOutline(cs) && cs.every(c => c.every(q => (q.on ? !q.cubic : !q.smooth)));

/** Anything kept with a version, with every outline inside it as text. */
const squeeze = (v) => {
  if (Array.isArray(v)) return packable(v) ? { $o: pack(v) } : v.map(squeeze);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, squeeze(x)]));
  return v;
};
const unsqueeze = (v) => {
  if (Array.isArray(v)) return v.map(unsqueeze);
  if (v && typeof v === 'object') { const keys = Object.keys(v); if (keys.length === 1 && keys[0] === '$o' && typeof v.$o === 'string') return unpack(v.$o); return Object.fromEntries(keys.map(k => [k, unsqueeze(v[k])])); }
  return v;
};

const stateOf = (g) => {
  const meta = {}; VERSION_KEYS.forEach((k) => { if (g.meta?.[k] !== undefined) meta[k] = g.meta[k]; });
  return { advance: g.advance, contours: squeeze(g.contours || []), ...(g.components?.length && { components: g.components.map(c => ({ ...c })) }), ...(Object.keys(meta).length && { meta: squeeze(meta) }) };
};
const sameState = (a, b) => JSON.stringify([a.advance, a.contours, a.components || null, a.meta || null]) === JSON.stringify([b.advance, b.contours, b.components || null, b.meta || null]);

/** The versions kept of a glyph, the newest first: [{ id, name, at, advance, contours, components, masters }] with the outlines as points. */
export const versionsOf = (g) => (g?.meta?.versions || []).map(v => ({ id: v.id, name: v.name, at: v.at, advance: v.advance, contours: unsqueeze(v.contours), components: v.components || [], masters: v.meta?.masters ? unsqueeze(v.meta.masters) : null })).reverse();
/** How many versions a glyph has. */
export const versionCount = (g) => g?.meta?.versions?.length || 0;
/** A name nobody gave: "Version 3". */
export const nextVersionName = (g) => { const had = new Set((g?.meta?.versions || []).map(v => v.name)); let n = versionCount(g) + 1; while (had.has(`Version ${n}`)) n++; return `Version ${n}`; };
/** Whether the glyph is now exactly as a version has it (the id of that version, or null). */
export const versionShown = (g) => { if (!versionCount(g)) return null; const now = stateOf(g); return [...g.meta.versions].reverse().find(v => sameState(v, now))?.id || null; };

const withVersions = (p, gid, list) => {
  const g = p.glyphs[gid]; const { versions: _, ...rest } = g.meta || {}; const meta = list.length ? { ...rest, versions: list } : rest;
  const glyphs = p.glyphs.slice(); glyphs[gid] = { ...g, meta: Object.keys(meta).length ? meta : undefined }; return { ...p, glyphs };
};
/**
 * Keep the glyph as it is now under a name.
 * @returns {{ project, id?: string, why?: 'empty' | 'same', dropped?: string }} `why`: nothing was kept (nothing is drawn, or
 *   the newest version is this very state); `dropped`: the name of the oldest version, which made room
 */
export const keepVersion = (p, gid, name, { now = Date.now() } = {}) => {
  const g = p.glyphs[gid]; if (!g || g.removed) return { project: p, why: 'empty' };
  if (!g.contours?.length && !g.components?.length) return { project: p, why: 'empty' };
  const had = g.meta?.versions || []; const state = stateOf(g); const last = had[had.length - 1];
  if (last && sameState(last, state)) return { project: p, why: 'same' };
  const ids = new Set(had.map(v => v.id)); let k = had.length + 1; while (ids.has(`v${k}`)) k++;
  const v = { id: `v${k}`, name: String(name || '').trim().slice(0, 60) || nextVersionName(g), at: r(now), ...state };
  const list = [...had, v]; const gone = list.length > MAX_VERSIONS ? list.shift() : null;
  return { project: withVersions(p, gid, list), id: v.id, ...(gone && { dropped: gone.name }) };
};
/** Give a version another name. */
export const renameVersion = (p, gid, id, name) => { const clean = String(name || '').trim().slice(0, 60); const had = p.glyphs[gid]?.meta?.versions || []; if (!clean || !had.some(v => v.id === id && v.name !== clean)) return p; return withVersions(p, gid, had.map(v => (v.id === id ? { ...v, name: clean } : v))); };
/** Take a version away (the glyph stays as it is). */
export const dropVersion = (p, gid, id) => { const had = p.glyphs[gid]?.meta?.versions || []; if (!had.some(v => v.id === id)) return p; return withVersions(p, gid, had.filter(v => v.id !== id)); };
/**
 * The glyph as a version has it: outline, width, parts, layers, strokes and masters. Everything else (its name, its
 * sides' links, anchors, the versions themselves) stays. One change, so one step back undoes it.
 */
export const restoreVersion = (p, gid, id) => {
  const g = p.glyphs[gid]; const v = (g?.meta?.versions || []).find(x => x.id === id); if (!v) return p;
  const meta = { ...(g.meta || {}) }; VERSION_KEYS.forEach((k) => { delete meta[k]; }); Object.assign(meta, unsqueeze(v.meta || {}));
  // parts that are no longer in the font can't come back
  const components = (v.components || []).filter(c => p.glyphs[c.glyph] && !p.glyphs[c.glyph].removed && c.glyph !== gid).map(c => ({ ...c }));
  const glyphs = p.glyphs.slice(); glyphs[gid] = { ...g, contours: unsqueeze(v.contours), advance: v.advance, components, edited: true, instructions: null, vars: null, meta };
  return { ...p, glyphs };
};
/** How a version differs from the glyph as it is: { points, contours, advance } (each: version minus now). */
export const versionDiff = (g, v) => { const n = (cs) => cs.reduce((s, c) => s + c.length, 0); return { points: n(v.contours) - n(g.contours || []), contours: v.contours.length - (g.contours || []).length, advance: v.advance - g.advance }; };
