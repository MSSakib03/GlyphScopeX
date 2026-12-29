// Pure helpers for the Actions, Script, Generate and Parts tools of the Studio (kept out of the
// .jsx files so they can be tested and so the components files export only components).

import { useEffect, useRef } from 'react';
import { boundsOfContours, correctDirections, exactBounds } from '../fontlab/engine/outline';
import { resolveContours } from '../fontlab/engine/project';
import { undrawnOutputs } from '../fontlab/engine/rules';
import { contoursOfSelection } from '../fontlab/editorOps';
import { setOutline, setGlyphProps } from '../fontlab/engine/edits';
import { isBlank } from './glyphSets';
import { letterSpan } from '../fontlab/engine/pictureFit';

/** Esc closes a dialog, wherever the focus is, unless something in it took the key (a number field putting its value back). */
export const useEscape = (close) => {
  const now = useRef(close); useEffect(() => { now.current = close; });
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !e.defaultPrevented && !e.isComposing) { e.preventDefault(); now.current(); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
};

/**
 * The characters typed for a sheet, one for each box. Invisible ones have no box. A letter typed
 * with its mark (e and ´, য and ়) is the one character it stands for; where there is none the mark
 * counts by itself, and `loose` says so.
 */
export const sheetLetters = (project, text) => {
  const whole = new Map(); // letter and marks → the character
  project.glyphs.forEach((g) => { if (!g.removed) g.unicodes.forEach((cp) => { const ch = String.fromCodePoint(cp); const apart = ch.normalize('NFD'); if (apart !== ch) whole.set(apart, ch); }); });
  let loose = false;
  const joined = text.replace(/\P{M}\p{M}+/gu, (s) => {
    if (/^\s/u.test(s)) return s;
    const one = whole.get(s.normalize('NFD')) ?? s.normalize('NFC');
    if ([...one].length === 1) return one;
    loose = true;
    return s;
  });
  return { letters: [...joined].filter(ch => ch.trim() && !isBlank({ unicodes: [ch.codePointAt(0)] })), loose };
};

/** Glyphs without a drawing that the project's rules put in the place of drawn ones (a ligature or conjunct still to draw). */
export const undrawnForms = (p) => {
  const names = undrawnOutputs(p);
  return p.glyphs.filter(g => !g.removed && names.has(g.name));
};

const live = (p) => p.glyphs.map((g, i) => (g.removed ? -1 : i)).filter(i => i >= 0);
const byCode = (p, cp) => p.glyphs.findIndex(g => !g.removed && g.unicodes.includes(cp));
const hasName = (p, n) => p.glyphs.some(g => !g.removed && g.name === n);

/** The glyphs makeSmallCaps would add (a.sc …): capitals A–Z that are drawn and have no small capital yet. */
export const plannedSmallCaps = (p) => {
  const out = [];
  for (let cp = 0x41; cp <= 0x5A; cp++) {
    const up = byCode(p, cp);
    if (up < 0 || !resolveContours(p, up).length) continue;
    const low = byCode(p, cp + 32);
    const name = `${low >= 0 ? p.glyphs[low].name : String.fromCharCode(cp + 32)}.sc`;
    if (!hasName(p, name) && !out.includes(name)) out.push(name);
  }
  return out;
};

/** The heights makeSmallCaps works from: capital height, x-height, and the small capitals' default height. */
export const smallCapHeights = (p) => {
  const top = (cp) => { const i = byCode(p, cp); const b = i >= 0 ? boundsOfContours(resolveContours(p, i)) : null; return b ? Math.round(b.yMax) : 0; };
  const cap = p.os2?.sCapHeight || top(0x48) || Math.round(p.upm * 0.7);
  const xh = p.os2?.sxHeight || top(0x78) || Math.round(p.upm * 0.5);
  return { cap, xh, height: Math.round(xh + (cap - xh) * 0.15) };
};

/** The glyphs makeFigures would add: superior (.sups) and inferior (.subs) copies of the drawn digits. */
export const plannedFigures = (p) => {
  const out = { sups: [], subs: [] };
  for (let i = 0; i < 10; i++) {
    const src = byCode(p, 0x30 + i);
    if (src < 0 || !resolveContours(p, src).length) continue;
    const base = p.glyphs[src].name;
    ['sups', 'subs'].forEach((k) => { if (!hasName(p, `${base}.${k}`)) out[k].push(`${base}.${k}`); });
  }
  return out;
};

/** The ids the Actions dialog works on: the given glyphs, or every glyph when none are given. */
export const targetGlyphs = (p, gids) => {
  const list = (gids ? [...gids] : []).filter(i => p.glyphs[i] && !p.glyphs[i].removed);
  return list.length ? list : live(p);
};

/** The contours of a glyph a selection of points touches (all of them when nothing is selected), as copies. */
export const pickedContours = (contours, pointSel) => {
  const sel = pointSel instanceof Set ? pointSel : new Set(pointSel || []);
  return contoursOfSelection(contours, sel).map(i => contours[i].map(pt => ({ ...pt })));
};

/** A viewBox for a glyph drawn with y up and flipped by `scale(1,-1)`, padded around its ink and advance. */
export const previewBox = (contours, advance = 0, pad = 40) => {
  const b = boundsOfContours(contours);
  const xMin = Math.min(0, b ? b.xMin : 0) - pad;
  const xMax = Math.max(advance || 0, b ? b.xMax : 0) + pad;
  const yMin = Math.min(0, b ? b.yMin : 0) - pad;
  const yMax = Math.max(b ? b.yMax : 0, 1) + pad;
  return `${xMin} ${-yMax} ${xMax - xMin} ${yMax - yMin}`;
};

/**
 * SVG contours (y down, any size) as glyph contours: flipped, sitting on the baseline, starting
 * at `left`. A drawing much taller or shorter than the font's capitals (or ascender) is scaled
 * to that height; one of a sensible size keeps its units.
 */
export const fitSvgToFont = (p, contours, { left = Math.round(p.upm * 0.06) } = {}) => {
  if (!contours?.length) return [];
  const up = contours.map(c => c.map(pt => ({ ...pt, y: -pt.y })));
  const b = boundsOfContours(up);
  if (!b) return [];
  const target = p.os2?.sCapHeight || p.hhea?.ascender || Math.round(p.upm * 0.7);
  const h = b.yMax - b.yMin;
  const k = h > 0 && (h > target * 1.5 || h < target / 4) ? target / h : 1;
  const placed = up.map(c => c.map(pt => ({ ...pt, x: Math.round((pt.x - b.xMin) * k + left), y: Math.round((pt.y - b.yMin) * k) })));
  return correctDirections(placed);
};

/**
 * The lines a brought drawing may span, for the person to choose from, the likely one first: what the letter it is for
 * usually fills (pictureFit.js letterSpan), then the font's other heights, then as it came. [{ id, name, bottom, top }]
 */
export const spansFor = (p, cp) => {
  const r = Math.round; const cap = p.os2?.sCapHeight || r(p.upm * 0.7); const xh = p.os2?.sxHeight || r(cap * 0.7); const head = p.design?.settings?.headline; const asc = p.hhea?.ascender || r(p.upm * 0.8); const desc = p.hhea?.descender || -r(p.upm * 0.2); const own = letterSpan(p, cp); const near = (a, b) => Math.abs(a - b) <= p.upm * 0.03;
  const all = [head && { id: 'head', name: 'Baseline to headline', bottom: 0, top: head }, { id: 'x', name: 'Baseline to the small letters', bottom: 0, top: xh }, { id: 'cap', name: 'Baseline to the capitals', bottom: 0, top: cap }, { id: 'asc', name: 'Baseline to the top line', bottom: 0, top: asc }, { id: 'tail', name: 'Below the line to the small letters', bottom: desc, top: head || xh }, { id: 'whole', name: 'The whole height', bottom: desc, top: asc }].filter(Boolean).filter((s, i, l) => l.findIndex(q => near(q.bottom, s.bottom) && near(q.top, s.top)) === i);
  const hit = all.find(s => near(s.bottom, own.bottom) && near(s.top, own.top)) || (cp !== undefined && cp !== null ? { id: 'own', name: `As ${String.fromCodePoint(cp)} usually stands`, bottom: r(own.bottom), top: r(own.top) } : all[0]);
  return [hit, ...all.filter(s => s !== hit)];
};
/** SVG contours (y down) as glyph contours that fill a span from line to line. */
export const fitSvgToSpan = (p, contours, { bottom, top }, { left = Math.round(p.upm * 0.06) } = {}) => {
  const up = (contours || []).map(c => c.map(pt => ({ ...pt, y: -pt.y }))); const b = boundsOfContours(up); if (!b || b.yMax <= b.yMin) return fitSvgToFont(p, contours, { left }); const k = Math.min((top - bottom) / (b.yMax - b.yMin), (p.upm * 2) / Math.max(1, b.xMax - b.xMin));
  return correctDirections(up.map(c => c.map(pt => ({ ...pt, x: Math.round((pt.x - b.xMin) * k + left), y: Math.round((pt.y - b.yMin) * k + bottom) }))));
};

/**
 * Add contours to a glyph, after the ones it has. A glyph that was empty gets a width that fits
 * the new drawing with the same space on the right as on the left.
 */
export const appendContours = (p, gid, contours) => {
  const g = p.glyphs[gid];
  if (!g || !contours?.length) return p;
  const wasEmpty = !g.contours.length && !g.components?.length;
  let q = setOutline(p, gid, { contours: [...g.contours, ...contours] });
  if (wasEmpty) {
    const b = boundsOfContours(contours);
    if (b) q = setGlyphProps(q, gid, { advance: Math.max(0, Math.round(b.xMax + Math.max(0, b.xMin))) });
  }
  return q;
};

/** Where a part goes in a glyph: at the left edge of its drawing (or a little in from 0 when empty), on the baseline. */
export const partOrigin = (p, gid) => {
  const b = gid === null || gid === undefined ? null : boundsOfContours(resolveContours(p, gid));
  return { dx: b ? Math.round(b.xMin) : Math.round(p.upm * 0.06), dy: 0 };
};

// ---- scripts --------------------------------------------------------------------------------

/** Example scripts for the Script dialog. Names are English (translated where shown). */
export const SCRIPT_SNIPPETS = [
  { name: 'List the glyphs with no outline', code: "const empty = font.glyphs().filter(g => g.empty);\nprint(empty.length, 'glyphs have no outline:');\nprint(empty.map(g => g.char || g.name).join(' '));" },
  { name: 'Make every glyph 20 units wider', code: "for (const g of font.glyphs()) {\n  if (g.empty) continue;\n  // 10 more on each side keeps the drawing in the middle\n  font.setSidebearings(g.name, g.lsb + 10, g.rsb + 10);\n}\nprint('done');" },
  { name: 'Same side bearings for the digits', code: "for (const d of '0123456789') {\n  if (font.glyph(d)) font.setSidebearings(d, 40, 40);\n}\nprint('done');" },
  { name: 'Flag the glyphs with no code point', code: "let n = 0;\nfor (const g of font.glyphs()) {\n  if (!g.unicodes.length && g.name !== '.notdef') { font.flag(g.name, '#ef4444'); n++; }\n}\nprint(n, 'glyphs flagged red');" },
  { name: 'Widths of the selected glyphs', code: "for (const n of selection) {\n  const g = font.glyph(n);\n  print(n, 'width', g.width, 'left', g.lsb, 'right', g.rsb);\n}" },
  { name: 'Make .ss01 copies of the selection', code: "for (const n of selection) {\n  const g = font.glyph(n);\n  const copy = font.addGlyph(n + '.ss01', { width: g.width });\n  font.setContours(copy, font.outline(n));\n  font.addRule('ss01', [n], copy);\n}" },
];

/** What a script can use (see engine/scriptApi.js). Descriptions are English (translated where shown). */
export const SCRIPT_API = [
  ['font.glyphs()', 'Every glyph: { id, name, char, unicodes, width, lsb, rsb, bounds, contours, components, empty, meta }'],
  ['font.glyph(name or character)', 'One glyph, or null'],
  ['font.names()', 'Every glyph name'],
  ['font.upm, font.count', 'Units per em, number of glyphs'],
  ['font.outline(name)', 'Its contours with components resolved: [[{ x, y, on }]]'],
  ['font.setWidth(name, w)', 'Set the advance width'],
  ['font.setSidebearings(name, left, right)', 'Set the side bearings (null keeps one)'],
  ['font.setContours(name, contours)', 'Replace the outline'],
  ['font.transform(name, { sx, sy, rotate, skewX, dx, dy })', 'Scale, rotate, slant or move'],
  ['font.rename(name, newName), font.setUnicodes(name, [codes])', 'Name and code points; a name can be used once'],
  ['font.addGlyph(name, { unicodes, width })', 'Add a glyph; returns its name'],
  ['font.build(name, "= A + acute")', 'Build from a recipe'],
  ['font.setKern(left, right, value)', 'A kerning pair'],
  ['font.addRule(feature, [glyphs], result)', 'A substitution rule'],
  ['font.note / flag / tag(name, …)', 'Note, colour flag, tags'],
  ['font.action(id, settings, names)', 'Run an action (ids: round, roughen, extrema, cleanup, harmonize, directions, roundpts, problems, slant, scale, width, xheight, sides)'],
  ['print(…)', 'Write to the output'],
  ['selection', 'Names of the selected glyphs'],
];

/** The script's result laid over the project: glyphs the script left alone (null, from the worker) keep their identity (and cached drawings); raw tables come from the original. */
export const mergeScriptResult = (orig, next) => ({
  ...next,
  raw: orig.raw,
  glyphs: next.glyphs.map((g, i) => (orig.glyphs[i] && (!g || JSON.stringify(orig.glyphs[i]) === JSON.stringify(g)) ? orig.glyphs[i] : g)),
});

/** Insert two spaces at the caret of a textarea's value (Tab in the code box). Returns { value, caret }. */
export const insertIndent = (value, start, end) => ({ value: `${value.slice(0, start)}  ${value.slice(end)}`, caret: start + 2 });

/**
 * Copied contours as they go into a letter (J12): in the units of this font, and where they can be seen. What would lie beside the
 * letter's width, above its lines or below them is brought in; what is far larger or smaller than a letter of this font is
 * scaled to it. Anything that lands in the letter keeps its place exactly.
 * @param {{ contours: object[][], upm?: number }} copied
 * @returns {{ contours: object[][], upm: number, moved: boolean, scaled: boolean }}  to be given on as if it had been copied like this
 */
export const fitPasted = (p, gid, copied) => {
  const k = p.upm / (copied.upm || p.upm); let cs = copied.contours.map(c => c.map(q => ({ ...q, x: q.x * k, y: q.y * k }))); const as = (moved, scaled) => ({ ...copied, upm: p.upm, contours: moved || scaled || k !== 1 ? cs.map(c => c.map(q => ({ ...q, x: Math.round(q.x), y: Math.round(q.y) }))) : copied.contours, moved, scaled });
  let b = exactBounds(cs); if (!b) return as(false, false); const g = p.glyphs[gid]; const top = Math.max(p.hhea.ascender, p.os2.sTypoAscender || 0); const low = Math.min(p.hhea.descender, p.os2.sTypoDescender || 0); const wide = Math.max(g?.advance || 0, p.upm * 0.4);
  const tall = b.yMax - b.yMin; const size = Math.max(tall, b.xMax - b.xMin); let scaled = false; const goal = p.os2.sCapHeight || p.upm * 0.7;
  if (size > p.upm * 2.5 || size < p.upm * 0.012) { const s = goal / size; cs = cs.map(c => c.map(q => ({ ...q, x: q.x * s, y: q.y * s }))); b = exactBounds(cs); scaled = true; }
  const into = (lo, hi, a, z) => (hi < a + (hi - lo) * 0.1 || lo > z - (hi - lo) * 0.1 ? (a + z) / 2 - (lo + hi) / 2 : 0); // (only what lies outside, or nearly)
  const dx = scaled ? p.upm * 0.06 - b.xMin : into(b.xMin, b.xMax, 0, wide); const dy = scaled ? -b.yMin : into(b.yMin, b.yMax, low, top); if (dx || dy) cs = cs.map(c => c.map(q => ({ ...q, x: q.x + dx, y: q.y + dy }))); return as(!!(dx || dy), scaled);
};
/** The line of a stroke drawn in a cell, timed from its first touch. A tap, with the little the hand slides in it, is one place: a dot. */
export const lineOfHand = (list, size) => { const [a] = list; return list.every(q => Math.hypot(q.x - a.x, q.y - a.y) < size * 0.15) ? [{ ...a, t: 0 }] : list.map(q => ({ ...q, t: q.t - a.t })); };
