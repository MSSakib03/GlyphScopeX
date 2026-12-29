// Versions of a glyph: named states of one letter ("Before the new bowl") kept with the project, to look at
// beside what the letter is now and to go back to. A version holds what the letter is drawn from: its outline,
// width and parts, and with them its layers, live strokes, other masters and the notes of designs and headline
// styles, so going back gives the letter exactly as it stood. Outlines are kept as short text (see `pack`):
// a version of an ordinary letter is a few hundred bytes in the saved project.
//
// glyph.meta.versions = [{ id, name, at, advance, contours, components?, meta? }], the oldest first.

import { designedBase, withDesigns } from './designs';
import { drawnOf } from './headStyle';
import { madeFrom } from './joining';
import { masterDrawnOut } from './masters';
import { drawnOut } from './project';

const r = Math.round;
/** What goes with the drawing of a glyph, and so with a version of it. */
export const VERSION_KEYS = ['layers', 'live', 'masters', 'designed', 'headed', 'madeAs'];
/** How many versions a glyph keeps: the oldest goes when one more is kept. */
export const MAX_VERSIONS = 12;
/** …and how many of those that were kept by themselves; how long the text of one may be, and of all of them in the font (characters). */
export const MAX_AUTO = 3; export const AUTO_ONE = 24000; export const AUTO_ALL = 400000;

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
// (a part as it stands: what a font file says of it beside that is another thing once the project was saved and opened)
const partsOf = (s) => (s.components?.length ? s.components.map(c => [c.glyph, c.dx, c.dy, c.a ?? 1, c.b || 0, c.c || 0, c.d ?? 1, c.match || null]) : null);
const sameState = (a, b) => JSON.stringify([a.advance, a.contours, partsOf(a), a.meta || null]) === JSON.stringify([b.advance, b.contours, partsOf(b), b.meta || null]);

/** The versions kept of a glyph, the newest first: [{ id, name, at, advance, contours, components, masters }] with the outlines as points. */
export const versionsOf = (g) => (g?.meta?.versions || []).map(v => ({ id: v.id, name: v.name, at: v.at, auto: !!v.auto, advance: v.advance, contours: unsqueeze(v.contours), components: v.components || [], masters: v.meta?.masters ? unsqueeze(v.meta.masters) : null })).reverse();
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
  const list = [...had, v]; const own = list.filter(x => !x.auto); const gone = own.length > MAX_VERSIONS ? own[0] : null; if (gone) list.splice(list.indexOf(gone), 1);
  return { project: withVersions(p, gid, list), id: v.id, ...(gone && { dropped: gone.name }) };
};
/** Give a version another name. */
export const renameVersion = (p, gid, id, name) => { const clean = String(name || '').trim().slice(0, 60); const had = p.glyphs[gid]?.meta?.versions || []; if (!clean || !had.some(v => v.id === id && v.name !== clean)) return p; return withVersions(p, gid, had.map(v => (v.id === id ? { ...Object.fromEntries(Object.entries(v).filter(([k]) => k !== 'auto')), name: clean } : v) /* (named, it is kept as any other) */)); };
/** Take a version away (the glyph stays as it is). */
export const dropVersion = (p, gid, id) => { const had = p.glyphs[gid]?.meta?.versions || []; if (!had.some(v => v.id === id)) return p; return withVersions(p, gid, had.filter(v => v.id !== id)); };
/** The font with a glyph as a version has it, as it stood then. */
const asKept = (p, gid, id) => {
  const g = p.glyphs[gid]; const v = (g?.meta?.versions || []).find(x => x.id === id); if (!v) return p;
  const meta = { ...(g.meta || {}) }; VERSION_KEYS.forEach((k) => { delete meta[k]; }); Object.assign(meta, unsqueeze(v.meta || {}));
  // parts that are no longer in the font can't come back, nor one that is built from this very letter by now
  const had = v.components || []; const stays = had.map(c => !!p.glyphs[c.glyph] && !p.glyphs[c.glyph].removed && !madeFrom(p, c.glyph, gid)); const components = had.filter((_, i) => stays[i]).map(c => ({ ...c }));
  if (components.length < had.length && meta.masters) meta.masters = Object.fromEntries(Object.entries(meta.masters).map(([name, m]) => [name, m.parts?.length === had.length ? { ...m, parts: m.parts.filter((_, i) => stays[i]) } : m]));
  const glyphs = p.glyphs.slice(); glyphs[gid] = { ...g, contours: unsqueeze(v.contours), advance: v.advance, components, edited: true, instructions: null, vars: null, meta };
  return { ...p, glyphs };
};
/**
 * The glyph as a version has it: outline, width, parts, layers, strokes and masters. Everything else (its name, its
 * sides' links, anchors, the versions themselves) stays. One change, so one step back undoes it. A version that shows
 * designs shows those that are on now, made from its drawing: one that was taken back meanwhile could not be taken off it.
 */
export const restoreVersion = (p, gid, id) => {
  const q = asKept(p, gid, id); if (q === p || !q.glyphs[gid].meta?.designed) return q;
  const g = drawnOf(q).glyphs[gid]; return g.components?.length || designedBase(g) ? withDesigns(q, [gid]).project : q;
};
/** What the font shows of a version, or with no `id` of the glyph as it is: its layers together, its parts as they are drawn now. `master`: there, where it has something of its own. */
export const versionDrawing = (p, gid, id = null, master = null) => { const q = id === null ? p : asKept(p, gid, id); return (master && masterDrawnOut(q, gid, master)) || { contours: drawnOut(q, gid).contours, advance: q.glyphs[gid].advance }; };
/** How a version differs from the glyph as it is: { points, contours, advance } (each: version minus now). */
export const versionDiff = (g, v) => { const n = (cs) => cs.reduce((s, c) => s + c.length, 0); return { points: n(v.contours) - n(g.contours || []), contours: v.contours.length - (g.contours || []).length, advance: v.advance - g.advance }; };

// --- kept by themselves --------------------------------------------------------------------------------------

const sizeOf = (v) => (typeof v.size === 'number' ? v.size : JSON.stringify([v.contours, v.components || null, v.meta || null]).length);
/**
 * The state a letter was in when work on it began (`was`: the glyph as it stood then), kept by itself once it was changed. Few
 * and small: MAX_AUTO of a letter, the oldest makes room; a very large drawing is not kept; when all of them in the font grow past
 * AUTO_ALL the oldest go. What was kept under a name is never touched. The same project when there is nothing to keep.
 */
export const keepAuto = (p, gid, was, { now = Date.now() } = {}) => {
  const g = p.glyphs[gid]; if (!g || g.removed || !was || (!was.contours?.length && !was.components?.length)) return p;
  const state = stateOf(was); if (sameState(state, stateOf(g))) return p; // (nothing was changed after all)
  const had = g.meta?.versions || []; if (had.some(v => sameState(v, state))) return p;
  const size = sizeOf(state); if (size > AUTO_ONE) return p;
  const ids = new Set(had.map(v => v.id)); let k = had.length + 1; while (ids.has(`v${k}`)) k++;
  const list = [...had, { id: `v${k}`, name: 'Before you went on', auto: true, at: r(now), ...state }]; const autos = list.filter(v => v.auto);
  let q = withVersions(p, gid, autos.length > MAX_AUTO ? list.filter(v => v !== autos[0]) : list);
  const all = q.glyphs.flatMap((x, i) => (x.removed ? [] : (x.meta?.versions || []).filter(v => v.auto).map(v => ({ i, id: v.id, at: v.at, size: sizeOf(v) })))); let sum = all.reduce((s, v) => s + v.size, 0);
  if (sum > AUTO_ALL) all.sort((a, b) => a.at - b.at).some((v) => { if (v.i === gid && v.at === r(now)) return false; q = dropVersion(q, v.i, v.id); sum -= v.size; return sum <= AUTO_ALL; });
  return q;
};
