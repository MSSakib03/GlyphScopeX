// The same changes to many fonts at once (a family, usually): fix what Check finds, give every
// font the same line spacing, names, vendor, version, licence and embedding, remove overlaps,
// add or remove hinting. Each step returns a new project, so a font can be shown before and after.

import { checkProject, inkReach } from './health';
import { setVerticalMetrics, setNames, setOS2, setHead, renameFamily } from './edits';
import { styleName, resolveContours } from './project';
import { getName, uniqueName } from './tables/name';
import { flatDeltas } from './gvar';
import { exactBounds } from './outline';
import { FS } from './tables/os2';

const recommended = (p, opts) => checkProject(p, opts).filter(i => i.severity !== 'info' && i.fixes?.length);
/** Every recommended fix Check offers, one after the other, each worked out on the font as it is by then: one can solve another, or bring one up (new characters want their Unicode range). */
export const fixAllProblems = (p, opts) => {
  const done = new Set(); let q = p;
  for (;;) {
    const next = recommended(q, opts).find(i => !done.has(i.id)); if (!next) return q;
    done.add(next.id); q = next.fixes[0].apply(q);
  }
};

/** How much a region of a variable font counts at a place on its axes (all from -1 to 1). */
const scalarAt = (t, loc) => t.peak.reduce((s, peak, i) => {
  if (!peak || !s) return s;
  const v = loc[i]; const lo = t.start ? t.start[i] : Math.min(peak, 0); const hi = t.end ? t.end[i] : Math.max(peak, 0);
  if (v === peak) return s;
  return v <= lo || v >= hi ? 0 : s * (v < peak ? (v - lo) / (peak - lo) : (hi - v) / (hi - peak));
}, 1);

/** The top and bottom of a variable font's ink at the ends of its axes and at every master between them. */
const variableExtent = (p) => {
  let top = 0; let bottom = 0;
  const n = p.gvarInfo.axisCount; const cache = new Map();
  let ends = [[]]; for (let i = 0; i < Math.min(n, 3); i++) ends = ends.flatMap(e => [-1, 0, 1].map(v => [...e, v]));
  ends = ends.map(e => [...e, ...new Array(n - e.length).fill(0)]);
  p.glyphs.forEach((g, gid) => {
    if (g.removed) return;
    const { tuples } = flatDeltas(p, gid);
    if (!tuples.size) return;
    const list = [...tuples.values()]; const contours = resolveContours(p, gid, 0, cache);
    const places = new Map([...ends, ...list.map(t => t.peak)].map(l => [l.join(), l]));
    places.forEach((loc) => {
      const on = list.map(t => [scalarAt(t, loc), t]).filter(([s]) => s);
      if (!on.length) return;
      let i = 0;
      const moved = contours.map(c => c.map(pt => { const q = { ...pt }; on.forEach(([s, t]) => { q.x += s * t.x[i]; q.y += s * t.y[i]; }); i++; return q; }));
      if (!moved.some(c => c.some(pt => pt.y > top || pt.y < bottom))) return;
      const b = exactBounds(moved);
      top = Math.max(top, b.yMax); bottom = Math.min(bottom, b.yMin);
    });
  });
  return { top, bottom };
};

/** The tallest and deepest ink across fonts (font units of each font scaled to the first one's em); every style of a variable font counts, and marks where they stand on their letters. */
export const familyExtent = (projects) => {
  let top = 0; let bottom = 0;
  projects.forEach(p => {
    const k = projects[0].upm / p.upm;
    const r = inkReach(p); if (r) { top = Math.max(top, r.yMax * k); bottom = Math.min(bottom, r.yMin * k); }
    if (p.gvarInfo) { const v = variableExtent(p); top = Math.max(top, v.top * k); bottom = Math.min(bottom, v.bottom * k); }
  });
  return { top: Math.ceil(top), bottom: Math.floor(bottom) };
};

/**
 * One set of line spacing for every font: Windows, Mac and typo values agree, so the line is the
 * same height in every app and no glyph of any font is cut.
 * @param {{ top: number, bottom: number, lineGap?: number }} m  in units of an em of `upm`
 */
export const sameLineSpacing = (p, { top, bottom, lineGap = 0 }, upm) => {
  const k = p.upm / upm;
  const asc = Math.round(top * k); const desc = Math.round(bottom * k); const gap = Math.round(lineGap * k);
  return setVerticalMetrics(p, {
    ascender: asc, descender: desc, lineGap: gap,
    sTypoAscender: asc, sTypoDescender: desc, sTypoLineGap: gap,
    usWinAscent: Math.max(0, asc), usWinDescent: Math.max(0, -desc),
    fsSelection: p.os2.fsSelection | FS.USE_TYPO_METRICS,
  });
};

/** Embedding permissions (OS/2 fsType). */
export const EMBEDDING = [
  { value: 0, label: 'Installable: may be installed and embedded anywhere' },
  { value: 8, label: 'Editable: embedded in documents that can be edited' },
  { value: 4, label: 'Preview and print: embedded read-only' },
  { value: 2, label: 'Restricted: not to be embedded' },
];

/** Name records a batch can set, by name ID. */
export const BATCH_NAMES = [
  { id: 0, label: 'Copyright' },
  { id: 8, label: 'Manufacturer' },
  { id: 9, label: 'Designer' },
  { id: 11, label: 'Vendor website' },
  { id: 13, label: 'Licence' },
  { id: 14, label: 'Licence website' },
];

/**
 * Apply a batch's changes to one project. Hinting, overlaps and formats are done when building
 * the files (they need modules loaded on demand), so they are not here.
 * @param {object} p
 * @param {object} ops  { fixProblems, spacing: {top, bottom, lineGap, upm}|null, family, vendor, version, names: {id: text}, fsType }
 * @returns {{ project, changes: string[] }}
 */
export const applyBatch = (p, ops) => {
  let q = p; const changes = [];
  if (ops.fixProblems) { const had = recommended(q); q = fixAllProblems(q); const left = new Set(recommended(q).map(i => i.id)); const n = had.filter(i => !left.has(i.id)).length; if (n) changes.push(`fixed ${n} problem${n === 1 ? '' : 's'}`); }
  if (ops.spacing) { q = sameLineSpacing(q, ops.spacing, ops.spacing.upm || p.upm); changes.push('line spacing'); }
  // the unique name holds the version and the vendor, so it is written after both
  const unique = getName(q.names, 3) === uniqueName(q, getName(q.names, 6));
  if (ops.vendor?.trim()) { q = setOS2(q, { achVendID: ops.vendor.trim().slice(0, 4).padEnd(4, ' ') }); changes.push('vendor'); }
  if (ops.version !== undefined && ops.version !== '' && Number.isFinite(Number(ops.version))) {
    const v = Math.max(0, Number(ops.version));
    q = setNames(setHead(q, { fontRevision: v }), { 5: `Version ${v.toFixed(3)}` });
    changes.push('version');
  }
  if (ops.family?.trim()) { q = renameFamily(q, ops.family.trim(), styleName(q)); changes.unshift('family name'); } else if (unique) q = setNames(q, { 3: uniqueName(q, getName(q.names, 6)) });
  const names = Object.entries(ops.names || {}).filter(([, v]) => v?.trim());
  if (names.length) { q = setNames(q, Object.fromEntries(names.map(([k, v]) => [k, v.trim()]))); changes.push('names'); }
  if (ops.fsType !== null && ops.fsType !== undefined && ops.fsType !== '') { q = setOS2(q, { fsType: (q.os2.fsType & ~0xE) | Number(ops.fsType) }); changes.push('embedding'); }
  return { project: q, changes };
};
