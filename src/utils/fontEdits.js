// Per-glyph adjustments and clipping fixes, kept on this device for each remembered font, so a
// reload brings them back with the font. Fonts are matched by file name, size and format (the
// same key the font store uses). Everything read back is checked, so a damaged or outdated entry
// is dropped instead of breaking the app.
import { DEFAULT_SETTINGS, getDefaultCoords, applyPositioning } from './utils';

export const FONT_EDITS_KEY = 'glyphscopex.fontEdits.v1';
export const MAX_FONTS_KEPT = 30;
const MAX_GLYPH_INDEX = 1 << 20;

/** The key a font's edits are kept under: the same as the font store's key (utils/fontStore). */
export const fontEditsKey = (f) => `${f.fileName}|${f.fileSize}|${f.sourceFormat || ''}`;

const isIndex = (n) => Number.isInteger(n) && n >= 0 && n < MAX_GLYPH_INDEX;
const okValue = (def, v) => typeof v === typeof def && (typeof v !== 'number' || Number.isFinite(v));

/** One glyph's adjustments: only known settings of the right type, and the place it was moved from. */
export const cleanGlyphOverride = (raw) => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out = {};
  for (const [key, def] of Object.entries(DEFAULT_SETTINGS)) {
    if (key in raw && okValue(def, raw[key])) out[key] = raw[key];
  }
  if (raw.dragFrom && typeof raw.dragFrom === 'object' && !Array.isArray(raw.dragFrom)) {
    const from = {};
    ['translateX', 'translateY'].forEach(k => { if (typeof raw.dragFrom[k] === 'number' && Number.isFinite(raw.dragFrom[k])) from[k] = raw.dragFrom[k]; });
    out.dragFrom = from;
  }
  return Object.keys(out).length ? out : null;
};

/** A font's adjustments (glyph index → settings), checked. */
export const cleanOverrides = (raw) => {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw)) {
    const i = Number(k);
    if (!isIndex(i) || String(i) !== k) continue;
    const o = cleanGlyphOverride(v);
    if (o) out[i] = o;
  }
  return out;
};

/** A font's clipping fixes: glyph indices, checked and without repeats. */
export const cleanHistory = (raw) => (Array.isArray(raw) ? [...new Set(raw.filter(isIndex))] : []);

/** Variable-font axis positions: 4-letter axis tag → number. */
export const cleanVariations = (raw) => {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [tag, v] of Object.entries(raw)) {
    if (typeof tag === 'string' && tag.length === 4 && typeof v === 'number' && Number.isFinite(v)) out[tag] = v;
  }
  return out;
};

/** Everything stored: font key → { overrides, history, removed, variations, positioning } (positioning: the shared glyph positioning the overrides were saved under; removed: glyph indices taken out of the working set; variations: the chosen axis positions). */
export const loadFontEdits = (storage = globalThis.localStorage) => {
  const out = new Map();
  try {
    const parsed = JSON.parse(storage?.getItem(FONT_EDITS_KEY) || 'null');
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return out;
    for (const [key, entry] of Object.entries(parsed)) {
      if (!entry || typeof entry !== 'object') continue;
      const overrides = cleanOverrides(entry.o);
      const history = cleanHistory(entry.h);
      const removed = cleanHistory(entry.r);
      const variations = cleanVariations(entry.v);
      // The glyph positioning the moves were saved under, so they can be converted if it has changed since
      const positioning = typeof entry.p === 'string' ? entry.p : undefined;
      if (Object.keys(overrides).length || history.length || removed.length || Object.keys(variations).length) out.set(key, { overrides, history, removed, variations, positioning });
    }
  } catch { /* nothing usable stored */ }
  return out;
};

/**
 * Store the adjustments and fixes of the given fonts (in order, at most MAX_FONTS_KEPT), replacing
 * what was stored. Fonts with nothing to keep are left out. Returns false when it could not be saved.
 */
export const saveFontEdits = (entries, storage = globalThis.localStorage) => {
  const data = {};
  let count = 0;
  for (const { key, overrides, history, removed, variations, positioning } of entries) {
    if (count >= MAX_FONTS_KEPT) break;
    const o = overrides && Object.keys(overrides).length ? overrides : undefined;
    const h = history && history.length ? [...history] : undefined;
    const r = removed && removed.length ? [...removed] : undefined;
    const v = variations && Object.keys(variations).length ? { ...variations } : undefined;
    if (!o && !h && !r && !v) continue;
    data[key] = { ...(o ? { o } : {}), ...(o && positioning ? { p: positioning } : {}), ...(h ? { h } : {}), ...(r ? { r } : {}), ...(v ? { v } : {}) };
    count += 1;
  }
  try {
    if (count === 0) storage?.removeItem(FONT_EDITS_KEY);
    else storage?.setItem(FONT_EDITS_KEY, JSON.stringify(data));
    return true;
  } catch { return false; }
};

/** Forget every stored adjustment (fonts are no longer remembered). */
export const clearFontEdits = (storage = globalThis.localStorage) => {
  try { storage?.removeItem(FONT_EDITS_KEY); } catch { /* storage unavailable */ }
};

/**
 * The stored edits of these fonts, ready to apply. Glyphs removed last time are taken out of each
 * font here (they can be put back); the rest is returned as [font id, value] pairs. `positioning` is the
 * shared glyph positioning in use now.
 */
export const takeStoredEdits = (fonts, edits, positioning) => {
  const overrides = [];
  const fixes = [];
  const axes = [];
  fonts.forEach((f) => {
    const e = edits.get(fontEditsKey(f));
    if (!e) return;
    // The axis positions last chosen, for axes this font still has
    const known = new Map((f.fontObj?.tables?.fvar?.axes || []).map(a => [a.tag, a]));
    const coords = Object.fromEntries(Object.entries(e.variations || {}).filter(([tag]) => known.has(tag))
      .map(([tag, v]) => [tag, Math.min(known.get(tag).maxValue, Math.max(known.get(tag).minValue, v))]));
    if (Object.keys(coords).length) axes.push([f.id, { ...getDefaultCoords(f.fontObj), ...coords }]);
    if (Object.keys(e.overrides).length) {
      // Moves saved under another shared positioning are shifted to match the current one
      const kept = e.positioning && positioning && e.positioning !== positioning
        ? applyPositioning({ global: { positioning: e.positioning, translateY: 0 }, overrides: e.overrides, mode: positioning }).overrides
        : e.overrides;
      overrides.push([f.id, kept]);
    }
    if (e.history.length) fixes.push([f.id, new Set(e.history)]);
    if (e.removed.length) {
      const gone = new Set(e.removed);
      f.removed = f.glyphs.filter(g => gone.has(g.index));
      f.glyphs = f.glyphs.filter(g => !gone.has(g.index));
    }
  });
  return { overrides, fixes, axes };
};
