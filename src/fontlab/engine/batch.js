// The same changes to many fonts at once (a family, usually): fix what Check finds, give every
// font the same line spacing, names, vendor, version, licence and embedding, remove overlaps,
// add or remove hinting. Each step returns a new project, so a font can be shown before and after.

import { checkProject } from './health';
import { setVerticalMetrics, setNames, setOS2, setHead, renameFamily } from './edits';
import { allBounds } from './health';
import { styleName } from './project';
import { FS } from './tables/os2';

/** Every recommended fix Check offers, applied in turn (each one checked again on the changed font). */
export const fixAllProblems = (p) => {
  const recommended = checkProject(p).filter(i => i.severity !== 'info' && i.fixes?.length);
  return recommended.reduce((acc, issue) => {
    const now = checkProject(acc).find(x => x.id === issue.id);
    return now?.fixes?.[0] ? now.fixes[0].apply(acc) : acc;
  }, p);
};

/** The tallest and deepest ink across fonts (font units of each font scaled to the first one's em). */
export const familyExtent = (projects) => {
  let top = 0; let bottom = 0;
  projects.forEach(p => {
    const k = projects[0].upm / p.upm;
    allBounds(p).forEach(b => { if (!b) return; top = Math.max(top, b.yMax * k); bottom = Math.min(bottom, b.yMin * k); });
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
  if (ops.fixProblems) { const before = checkProject(q).filter(i => i.severity !== 'info' && i.fixes?.length).length; q = fixAllProblems(q); if (before) changes.push(`fixed ${before} problem${before === 1 ? '' : 's'}`); }
  if (ops.spacing) { q = sameLineSpacing(q, ops.spacing, ops.spacing.upm || p.upm); changes.push('line spacing'); }
  if (ops.family?.trim()) { q = renameFamily(q, ops.family.trim(), styleName(q)); changes.push('family name'); }
  if (ops.vendor?.trim()) { q = setOS2(q, { achVendID: ops.vendor.trim().slice(0, 4).padEnd(4, ' ') }); changes.push('vendor'); }
  if (ops.version !== undefined && ops.version !== '' && Number.isFinite(Number(ops.version))) {
    const v = Math.max(0, Number(ops.version));
    q = setNames(setHead(q, { fontRevision: v }), { 5: `Version ${v.toFixed(3)}` });
    changes.push('version');
  }
  const names = Object.entries(ops.names || {}).filter(([, v]) => v?.trim());
  if (names.length) { q = setNames(q, Object.fromEntries(names.map(([k, v]) => [k, v.trim()]))); changes.push('names'); }
  if (ops.fsType !== null && ops.fsType !== undefined && ops.fsType !== '') { q = setOS2(q, { fsType: Number(ops.fsType) }); changes.push('embedding'); }
  return { project: q, changes };
};
