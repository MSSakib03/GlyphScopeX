// Small helpers shared by the Font Lab views.

import { useEffect, useRef, useState } from 'react';
import { resolveContours, compiling } from './engine/project';
import { inPieces } from './engine/pieces';
import { forFont, readyForFont } from './engine/layerOps';
import { shownBesides, withNastaliq } from './engine/nastaliq';
import { contoursToPath } from './engine/outline';
import { afterGesture, calmBreath } from './gesture';

export const hex = (cp) => `U+${cp.toString(16).toUpperCase().padStart(4, '0')}`;

/** What a glyph shows as text: its character, or nothing for unencoded glyphs. */
export const charOf = (g) => {
  const cp = g.unicodes?.[0];
  if (cp === undefined) return '';
  const ch = String.fromCodePoint(cp);
  if (/\p{M}/u.test(ch)) return `\u25CC${ch}`;
  if (/[\p{C}\p{Z}]/u.test(ch)) return '';
  return ch;
};

/** Some glyphs as text, the first `most` of them. A number the font has no glyph for (undone since the list was made) shows nothing. */
export const lettersOf = (p, gids, most = 40) => gids.slice(0, most).map(i => (p.glyphs[i] ? charOf(p.glyphs[i]) : '')).filter(Boolean).join(' ') + (gids.length > most ? ' …' : '');

/** SVG path data of a glyph (font units, y up), memoised per glyph object. */
const pathCache = new WeakMap();
export const glyphPath = (p, gid) => {
  const g = p.glyphs[gid];
  if (!g) { const cs = shownBesides(p, gid)?.contours; return cs ? contoursToPath(cs, 0) : ''; } // (made for the font only)
  // (a glyph with layers is drawn as it goes into the font; that outline may come later, with the shape tools: kept by the outline)
  if (g.meta?.layers && !g.components?.length) { const cs = resolveContours(p, gid); let d = pathCache.get(cs); if (d === undefined) { d = contoursToPath(cs, 0); pathCache.set(cs, d); } return d; }
  // composites depend on other glyphs, so they aren't cached
  if (!g.components?.length && pathCache.has(g)) return pathCache.get(g);
  const d = contoursToPath(resolveContours(p, gid), 0);
  if (!g.components?.length) pathCache.set(g, d);
  return d;
};

/** Vertical frame for drawing glyphs: from the top of the tallest limit to the bottom of the lowest. */
export const verticalFrame = (p) => {
  const top = Math.max(p.hhea.ascender, p.os2.sTypoAscender || 0, p.os2.usWinAscent || 0, p.head.yMax || 0);
  const bottom = Math.min(p.hhea.descender, p.os2.sTypoDescender || 0, -(p.os2.usWinDescent || 0), p.head.yMin || 0);
  return { top, bottom };
};

// A big font that was opened and not changed is the file it came from: writing it again takes seconds and gives the same
const MANY = 3000; const files = new WeakMap();
/** Remember the file a project was just read from (only of a font with very many glyphs, read without a loss). */
export const keepFile = (project, buffer) => { if (project.glyphs.length > MANY && !project.unreadable?.length && !project.damagedTables?.length) files.set(project, buffer); };
export const fileOf = (project) => files.get(project) || null;
/** About how long such a project will take to write once it is changed (ms). */
export const writeMs = (project) => project.glyphs.length / 8;

/**
 * The font for the preview and the text tabs, set as the download will be: an opened font's own rules
 * no longer make glyphs that were deleted here. Glyph numbers are those of the project.
 */
export const shownFont = async (project, { stop } = {}) => {
  await readyForFont(project); project = withNastaliq(forFont(project)); // (the glyphs it gets besides its own stand after them)
  const buffer = await inPieces(compiling(project), { between: calmBreath, stop }); if (!buffer) return null;
  if (!project.raw?.GSUB || !project.glyphs.some((g, i) => g.removed && i)) return buffer;
  try {
    const { subsetFont } = await import('../utils/hb');
    const glyphIds = project.glyphs.flatMap((g, i) => (g.removed && i ? [] : [i]));
    const cut = await subsetFont(buffer, { unicodes: new Set(project.glyphs.flatMap(g => (g.removed ? [] : g.unicodes))), glyphIds, closure: false, split: false, keepIds: true });
    // only when every glyph kept its number
    const v = new DataView(cut); const at = Array.from({ length: v.getUint16(4) }, (_, i) => 12 + i * 16).find(q => v.getUint32(q) === 0x6D617870); // maxp
    return at !== undefined && v.getUint16(v.getUint32(at + 8) + 4) === glyphIds[glyphIds.length - 1] + 1 ? cut : buffer;
  } catch { return buffer; }
};

let faceCounter = 0;
let compileMs = 0; // how long the last compile took: a big font waits longer, so drawing stays smooth
/**
 * Compile the project in the background (after a short pause) and register it as a FontFace.
 * @returns {{ family: string|null, buffer: ArrayBuffer|null, error: string|null }}
 */
export const useCompiledFont = (project, delay = 250) => {
  const [state, setState] = useState({ family: null, buffer: null, error: null });
  const faceRef = useRef(null); const before = useRef(null); // the font in use and the one before it, which text may still be drawn with
  useEffect(() => {
    if (!project) return undefined;
    let cancelled = false; let calm = null;
    // (not while the hand draws: building takes the page for a moment, and the next stroke would stumble)
    const timer = setTimeout(() => { calm = afterGesture(async () => {
      try {
        const began = performance.now();
        let buffer = fileOf(project) || await shownFont(project, { stop: () => cancelled }); if (!buffer) return; // (changed again meanwhile)
        compileMs = fileOf(project) ? writeMs(project) : performance.now() - began;
        const family = `GSXLab${++faceCounter}`;
        let face = new FontFace(family, buffer);
        // the browser may refuse the file as it came, and take it written anew
        try { await face.load(); } catch (err) { if (!fileOf(project)) throw err; files.delete(project); buffer = await shownFont(project); face = new FontFace(family, buffer); await face.load(); }
        if (cancelled) return;
        // taken over when the hand rests: it draws the whole window again, and a stroke begun meanwhile would stumble over that
        calm = afterGesture(() => {
          if (cancelled) return;
          // (the font before last goes now, not by itself later: every change of the fonts lays the whole window out again)
          if (before.current) document.fonts.delete(before.current);
          document.fonts.add(face);
          before.current = faceRef.current;
          faceRef.current = face;
          setState({ family, buffer, error: null });
        });
      } catch (err) {
        if (!cancelled) setState(s => ({ ...s, error: err?.message || String(err) }));
      }
    }); }, Math.max(delay, Math.min(3000, compileMs * 3)));
    return () => { cancelled = true; clearTimeout(timer); calm?.(); };
  }, [project, delay]);
  useEffect(() => () => { [before.current, faceRef.current].forEach(f => f && document.fonts.delete(f)); }, []);
  return state;
};

/** A FontFace for fixed bytes (the original font). */
export const useFontFace = (buffer) => {
  const [family, setFamily] = useState(null);
  useEffect(() => {
    if (!buffer) { setFamily(null); return undefined; }
    let face = null; let cancelled = false;
    const name = `GSXLabOrig${++faceCounter}`;
    try {
      face = new FontFace(name, buffer.slice(0));
      face.load().then(() => { if (!cancelled) { document.fonts.add(face); setFamily(name); } }).catch(() => {});
    } catch { /* unreadable */ }
    return () => { cancelled = true; if (face) document.fonts.delete(face); };
  }, [buffer]);
  return family;
};

export const fieldCls = 'w-full text-xs px-2 py-1.5 rounded-lg bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:border-brand-400 focus:ring-2 focus:ring-brand-500/20';
export const labelCls = 'text-[11px] font-medium text-gray-500 dark:text-gray-400';
export const panelCls = 'rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900';
export const checkRow = 'flex items-center gap-2 text-xs text-gray-700 dark:text-gray-300 cursor-pointer select-none';
export const checkCls = 'rounded text-brand-600 dark:text-brand-400 focus:ring-brand-500';

/** What the new glyph of a rule is called when no name is typed: a_b for several letters, a.smcp for another form of one. */
export const ruleGlyphName = (names, feature, lang = '') => (names.length === 1 ? `${names[0]}.${feature}${feature === 'locl' ? lang : ''}` : names.join('_'));

/** What a person typed → glyph names: glyph names split by spaces, or characters. */
export const namesFrom = (project, text) => {
  const t = text.trim();
  if (!t) return { names: [], missing: [] };
  const byName = new Set(project.glyphs.filter(g => !g.removed).map(g => g.name));
  const byCp = new Map(); project.glyphs.forEach(g => { if (!g.removed) g.unicodes.forEach(cp => byCp.set(cp, g.name)); });
  const tokens = /\s/.test(t) ? t.split(/\s+/) : byName.has(t) ? [t] : [...t]; // one name alone (f_i, a.ss01) is that glyph
  const names = []; const missing = [];
  tokens.forEach(tok => {
    if (byName.has(tok)) names.push(tok);
    else if ([...tok].length === 1 && byCp.has(tok.codePointAt(0))) names.push(byCp.get(tok.codePointAt(0)));
    else { names.push(tok); missing.push(tok); }
  });
  return { names, missing };
};

