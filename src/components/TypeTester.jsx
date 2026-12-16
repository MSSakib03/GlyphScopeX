import React, { useState, useEffect, useMemo, useRef } from 'react';
import { AlignLeft, AlignCenter, AlignRight, Layers, CheckSquare, Square, SlidersHorizontal, MousePointer2, SplinePointer, Type, GripVertical, Download, ChevronUp, ChevronDown, RotateCcw, Settings2, BarChart3, AlertTriangle, Sparkles } from 'lucide-react';
import { saveAs } from 'file-saver';
import toast from 'react-hot-toast';
import { Button, CompactSlider, ClampedNumberInput } from './UIComponents';
import { PANGRAMS, escapeXml, arrayBufferToBase64, fontFormatFromBuffer, sanitizeFileName, isHexColor, pathToD, isLightColor } from '../utils/utils';
import { registeredFaces, instanceFaces, dropInstance, forgetClosedFonts } from '../utils/testerFaces';
import { safeCanvasScale, wrapLines, loadTesterPrefs, saveTesterPrefs, TESTER_DEFAULTS, featureString, featureCss, featureOn, isColorFont, featureLabel, isShapingFeature, applyCase, missingChars, parseSizes, rowBaselines } from '../utils/typeTester';

const AUTO_COLORS = ['#FF0000', '#0000FF', '#008000', '#FFA500', '#800080', '#008080', '#FF00FF', '#A52A2A'];
const getAutoColor = (index) => AUTO_COLORS[index % AUTO_COLORS.length];

/** CSS checkerboard used behind the canvases (no external image needed, works offline). */
const CHECKER_STYLE = {
  backgroundImage: 'linear-gradient(45deg, rgba(0,0,0,0.05) 25%, transparent 25%), linear-gradient(-45deg, rgba(0,0,0,0.05) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(0,0,0,0.05) 75%), linear-gradient(-45deg, transparent 75%, rgba(0,0,0,0.05) 75%)',
  backgroundSize: '16px 16px',
  backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0px',
};

const familyFor = (f) => `gsx-tt-${f.id}`;

const axisOf = (f, tag) => f.fontObj?.tables?.fvar?.axes?.find(a => a.tag === tag);

/** Variable fonts: declare the weight / width ranges so the browser applies those axes. */
const faceDescriptors = (f) => {
  const d = {};
  const wght = axisOf(f, 'wght');
  const wdth = axisOf(f, 'wdth');
  if (wght) d.weight = `${Math.max(1, wght.minValue)} ${Math.min(1000, wght.maxValue)}`;
  if (wdth) d.stretch = `${wdth.minValue}% ${wdth.maxValue}%`;
  return d;
};

const STRETCH_KEYWORDS = [[50, 'ultra-condensed'], [62.5, 'extra-condensed'], [75, 'condensed'], [87.5, 'semi-condensed'], [100, 'normal'], [112.5, 'semi-expanded'], [125, 'expanded'], [150, 'extra-expanded'], [200, 'ultra-expanded']];

// Canvas text can only set the weight and a width keyword. For any other axis (opsz, slnt,
// GRAD, custom axes) or a width between keywords, the preview uses a static copy of the font
// made at the chosen instance, so the preview and PNG match the SVG export.
let instanceCount = 0;
const coordsKey = (coords) => Object.keys(coords).sort().map(k => `${k}=${coords[k]}`).join(',');
const needsInstance = (coords) => !!coords && Object.entries(coords).some(([tag, v]) => tag !== 'wght' && !(tag === 'wdth' && STRETCH_KEYWORDS.some(k => k[0] === v)));
/** The static copy to draw with; while a newer one is being made, the last one stays (closer than none). */
const readyInstance = (f, coords, exact = false) => {
  if (!needsInstance(coords)) return null;
  const shown = instanceFaces.get(f.id)?.shown || null;
  // An export must not use a copy made for other axis values
  return exact && shown && shown.key !== coordsKey(coords) ? null : shown;
};
const ensureInstanceFace = (f, coords) => {
  const key = coordsKey(coords);
  let e = instanceFaces.get(f.id);
  if (!e) { e = { shown: null, pending: null }; instanceFaces.set(f.id, e); }
  if (e.pending?.key === key) return e.pending.promise;
  if (e.shown?.key === key) { e.pending = null; return Promise.resolve(); }
  const pending = { key };
  e.pending = pending;
  pending.promise = (async () => {
    const { subsetFont } = await import('../utils/hb');
    const unicodes = Object.keys(f.fontObj?.tables?.cmap?.glyphIndexMap || {}).map(Number);
    const glyphIds = Array.from({ length: f.fontObj?.numGlyphs || 0 }, (_, i) => i);
    const data = await subsetFont(f.buffer, { unicodes, glyphIds, pin: coords });
    const family = `gsx-tt-${f.id}-i${++instanceCount}`;
    const face = new FontFace(family, data);
    await face.load();
    if (instanceFaces.get(f.id) !== e || e.pending !== pending) return; // replaced or removed meanwhile
    document.fonts.add(face);
    if (e.shown) document.fonts.delete(e.shown.face);
    e.shown = { key, family, face };
    e.pending = null;
  })();
  pending.promise.catch(() => {
    if (e.pending !== pending) return;
    e.pending = null;
    // Don't keep showing a copy made for other axis values: the weight/width approximation is closer to the truth
    if (e.shown && e.shown.key !== key) { document.fonts.delete(e.shown.face); e.shown = null; }
  });
  return pending.promise;
};

/** CSS `font` shorthand for a font at its selected instance (weight + nearest width keyword). */
const cssFontFor = (f, coords, fontSize, exact = false) => {
  const instance = readyInstance(f, coords, exact);
  if (instance) return `${fontSize}px "${instance.family}"`;
  const parts = [];
  if (coords && axisOf(f, 'wght') && coords.wght !== undefined) parts.push(Math.round(Math.max(1, Math.min(1000, coords.wght))));
  if (coords && axisOf(f, 'wdth') && coords.wdth !== undefined) {
    const nearest = STRETCH_KEYWORDS.reduce((best, k) => (Math.abs(k[0] - coords.wdth) < Math.abs(best[0] - coords.wdth) ? k : best));
    if (nearest[1] !== 'normal') parts.push(nearest[1]);
  }
  parts.push(`${fontSize}px "${familyFor(f)}"`);
  return parts.join(' ');
};

const ensureFontFace = async (f) => {
  if (registeredFaces.has(f.id)) return registeredFaces.get(f.id);
  const promise = (async () => {
    // Use the original file bytes so that OpenType features (GSUB/GPOS) are kept:
    // this is required for correct shaping of complex scripts such as Bengali.
    const face = new FontFace(familyFor(f), f.buffer.slice(0), faceDescriptors(f));
    await face.load();
    document.fonts.add(face);
    return face;
  })();
  registeredFaces.set(f.id, promise);
  try {
    return await promise;
  } catch (e) {
    registeredFaces.delete(f.id);
    throw e;
  }
};

let measureCtx = null;
const getMeasureCtx = () => {
  if (!measureCtx) measureCtx = document.createElement('canvas').getContext('2d');
  return measureCtx;
};
const splitLines = (text) => String(text).split(/\r?\n/);

// HarfBuzz shapes and places every line, so OpenType features, letter spacing and every
// variation axis show exactly; the preview draws the glyph outlines. If HarfBuzz can't load,
// the browser's own text drawing is used instead (no feature choices then).
let shaperApi = null;
let shaperLoad = null;
const loadShaper = () => {
  if (!shaperLoad) {
    shaperLoad = import('../utils/hb')
      .then(async (mod) => { shaperApi = { mod, hb: await mod.getHarfBuzz() }; return shaperApi; })
      .catch((e) => { shaperLoad = null; throw e; });
  }
  return shaperLoad;
};

const layoutCache = new Map(); // font, instance, features, spacing, size, text → placed glyphs
const pathCache = new Map();   // font, instance, glyph → Path2D in font units
const cached = (map, key, make, limit) => {
  if (map.has(key)) return map.get(key);
  const value = make();
  if (map.size >= limit) map.clear();
  map.set(key, value);
  return value;
};

const canvasLetterSpacing = typeof CanvasRenderingContext2D !== 'undefined' && 'letterSpacing' in CanvasRenderingContext2D.prototype;
const setCanvasSpacing = (ctx, px) => { if (canvasLetterSpacing) ctx.letterSpacing = `${px}px`; };

// Space at the left of a waterfall for the size of each row
const LABEL_GUTTER = 48;
const LABEL_FONT = '11px "IBM Plex Sans", system-ui, sans-serif';
const formatSize = (n) => `${Math.round(n * 10) / 10}px`;

/** Vertical metrics in em: ascent and descent (positive) from hhea, x-height and cap height from OS/2. */
const vMetrics = (f) => {
  const font = f?.fontObj;
  const upm = font?.unitsPerEm || 1000;
  const os2 = font?.tables?.os2;
  return {
    ascent: font?.ascender > 0 ? font.ascender / upm : 0.8,
    descent: font?.descender <= 0 ? -font.descender / upm : 0.2,
    xHeight: os2?.sxHeight > 0 ? os2.sxHeight / upm : null,
    capHeight: os2?.sCapHeight > 0 ? os2.sCapHeight / upm : null,
  };
};

// Keep the tester's text & options when it is re-mounted (fonts added/removed); also saved between visits
let savedState = null;
// Each font's layer colour, opacity, place in the stack and whether it is shown, by font id,
// so that adding or removing a font keeps the others as they were
const layerMemory = { styles: {}, hidden: new Set(), order: [] };

/**
 * Outline a line of text. opentype.js shapes the text with GSUB, which throws for
 * lookup types it does not implement yet; fall back to plain cmap + advance layout.
 */
const textToPath = (font, text, fontSize, x, baselineY, align, coords) => {
  const opts = coords ? { variation: coords } : undefined;
  const place = (advance) => (align === 'center' ? x - advance / 2 : align === 'right' ? x - advance : x);
  try {
    const advance = font.getAdvanceWidth(text, fontSize, opts);
    return { d: pathToD(font.getPath(text, place(advance), baselineY, fontSize, opts)) };
  } catch (e) {
    console.warn('Shaped outline failed, using unshaped layout:', e?.message);
    const scale = fontSize / font.unitsPerEm;
    const glyphs = Array.from(text).map(ch => {
      const g = font.charToGlyph(ch);
      return coords && font.variation ? font.variation.getTransform(g, coords) : g;
    });
    const advance = glyphs.reduce((sum, g) => sum + (g.advanceWidth || 0) * scale, 0);
    let cursor = place(advance);
    const d = glyphs.map(g => {
      const part = pathToD(g.getPath(cursor, baselineY, fontSize));
      cursor += (g.advanceWidth || 0) * scale;
      return part;
    }).join('');
    return { d };
  }
};

const textAnchorFor = (align) => (align === 'center' ? 'middle' : align === 'right' ? 'end' : 'start');

/**
 * Note: the parent re-mounts this component (via `key`) whenever the set of loaded
 * fonts changes, so per-font state can safely be initialised from props.
 */
const TypeTester = ({ fontList, darkMode, variations = {} }) => {
  const coordsOf = (f) => (f ? variations[f.id] || null : null);
  const [initial] = useState(() => savedState || loadTesterPrefs());
  const [text, setText] = useState(initial.text);
  const [pangramKey, setPangramKey] = useState(initial.pangramKey);
  const [fontSize, setFontSize] = useState(initial.fontSize);
  const [lineHeight, setLineHeight] = useState(initial.lineHeight);
  const [align, setAlign] = useState(initial.align);
  const [padH, setPadH] = useState(initial.padH);
  const [padV, setPadV] = useState(initial.padV);
  const [fitMode, setFitMode] = useState(initial.fitMode);
  const [manualCanvasW, setManualCanvasW] = useState(initial.manualCanvasW);
  const [manualCanvasH, setManualCanvasH] = useState(initial.manualCanvasH);
  // null = follow the theme (black on light, white on dark) until the user picks a colour
  const [textColor, setTextColor] = useState(initial.textColor);
  const effectiveTextColor = textColor ?? (darkMode ? '#FFFFFF' : '#000000');
  const [viewMode, setViewMode] = useState(initial.viewMode);
  const [exportTransparent, setExportTransparent] = useState(initial.exportTransparent);
  const [svgExportType, setSvgExportType] = useState(initial.svgExportType);
  const [pngScale, setPngScale] = useState(initial.pngScale);
  // Letter spacing in % of the font size, as in design apps
  const [letterSpacing, setLetterSpacing] = useState(initial.letterSpacing);
  // OpenType features the user turned on or off: { tag: 0 | 1 }; the rest stay at the default
  const [features, setFeatures] = useState(initial.features);
  const [textCase, setTextCase] = useState(initial.textCase);
  const [waterfallSizes, setWaterfallSizes] = useState(initial.waterfallSizes);
  const [waterfallLabels, setWaterfallLabels] = useState(initial.waterfallLabels);
  const [showGuides, setShowGuides] = useState(initial.showGuides);
  const [showShapingFeatures, setShowShapingFeatures] = useState(false);
  const [selectedFonts, setSelectedFonts] = useState(() => new Set(fontList.map((_, i) => i).filter(i => !layerMemory.hidden.has(fontList[i].id))));
  const [fontStyles, setFontStyles] = useState(() => Object.fromEntries(fontList.map((f, i) => [i, layerMemory.styles[f.id] || { color: getAutoColor(i), opacity: 0.7 }])));
  const [layerOrder, setLayerOrder] = useState(() => {
    const indexOf = new Map(fontList.map((f, i) => [f.id, i]));
    const kept = layerMemory.order.filter(id => indexOf.has(id)).map(id => indexOf.get(id));
    return [...kept, ...fontList.map((_, i) => i).filter(i => !kept.includes(i))];
  });
  // On phones the settings fold away under the text box, so the preview is in view while typing
  const [showSettings, setShowSettings] = useState(() => typeof window === 'undefined' || !window.matchMedia?.('(max-width: 767px)').matches);
  // The open toolbar panel: 'features', 'canvas' or none
  const [panel, setPanel] = useState(null);
  const [fitPreview, setFitPreview] = useState(false);
  const [draggedItem, setDraggedItem] = useState(null);
  // While a slider in a layer row is held, the row must not start a drag (Firefox would drag the row)
  const [sliderHeld, setSliderHeld] = useState(false);
  useEffect(() => {
    if (!sliderHeld) return undefined;
    const release = () => setSliderHeld(false);
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
    return () => { window.removeEventListener('pointerup', release); window.removeEventListener('pointercancel', release); };
  }, [sliderHeld]);
  const [isFontsReady, setIsFontsReady] = useState(false);
  const canvasRefs = useRef({});

  useEffect(() => {
    savedState = { text, pangramKey, fontSize, lineHeight, align, padH, padV, fitMode, manualCanvasW, manualCanvasH, textColor, viewMode, exportTransparent, svgExportType, pngScale, letterSpacing, features, textCase, waterfallSizes, waterfallLabels, showGuides };
    const t = setTimeout(() => saveTesterPrefs(savedState), 400);
    return () => clearTimeout(t);
  }, [text, pangramKey, fontSize, lineHeight, align, padH, padV, fitMode, manualCanvasW, manualCanvasH, textColor, viewMode, exportTransparent, svgExportType, pngScale, letterSpacing, features, textCase, waterfallSizes, waterfallLabels, showGuides]);

  useEffect(() => {
    fontList.forEach((f, i) => {
      if (fontStyles[i]) layerMemory.styles[f.id] = fontStyles[i];
      if (selectedFonts.has(i)) layerMemory.hidden.delete(f.id); else layerMemory.hidden.add(f.id);
    });
    layerMemory.order = layerOrder.map(i => fontList[i]?.id).filter(Boolean);
  }, [fontList, fontStyles, selectedFonts, layerOrder]);

  const resetSettings = () => {
    const d = TESTER_DEFAULTS;
    setText(d.text); setPangramKey(d.pangramKey); setFontSize(d.fontSize); setLineHeight(d.lineHeight); setAlign(d.align);
    setPadH(d.padH); setPadV(d.padV); setFitMode(d.fitMode); setManualCanvasW(d.manualCanvasW); setManualCanvasH(d.manualCanvasH);
    setTextColor(d.textColor); setViewMode(d.viewMode); setExportTransparent(d.exportTransparent); setSvgExportType(d.svgExportType); setPngScale(d.pngScale);
    setLetterSpacing(d.letterSpacing); setFeatures({}); setTextCase(d.textCase); setWaterfallSizes(d.waterfallSizes); setWaterfallLabels(d.waterfallLabels); setShowGuides(d.showGuides);
    setSelectedFonts(new Set(fontList.map((_, i) => i)));
    setFontStyles(Object.fromEntries(fontList.map((_, i) => [i, { color: getAutoColor(i), opacity: 0.7 }])));
    setLayerOrder(fontList.map((_, i) => i));
  };

  // Register all fonts with the browser
  useEffect(() => {
    let cancelled = false;
    forgetClosedFonts(fontList.map(f => f.id));
    Promise.allSettled(fontList.map(ensureFontFace)).then(results => {
      if (cancelled) return;
      results.forEach((r, i) => {
        if (r.status === 'rejected') {
          console.error(`Failed to load ${fontList[i].name}`, r.reason);
          toast.error(`Type Tester could not load "${fontList[i].name}".`);
        }
      });
      setIsFontsReady(true);
    });
    return () => { cancelled = true; };
  }, [fontList]);

  // HarfBuzz for shaping and drawing (see loadShaper)
  const [shaper, setShaper] = useState(shaperApi);
  const [shaperFailed, setShaperFailed] = useState(false);
  useEffect(() => {
    if (shaperApi) return undefined;
    let cancelled = false;
    loadShaper().then((api) => { if (!cancelled) setShaper(api); }).catch((e) => {
      console.warn('HarfBuzz could not load; the Type Tester uses the browser to draw text', e);
      if (!cancelled) setShaperFailed(true);
    });
    return () => { cancelled = true; };
  }, []);
  const isReady = isFontsReady && (!!shaper || shaperFailed);
  // Colour fonts are drawn by the browser, which shows their colours
  const colorFonts = useMemo(() => new Set(fontList.filter(f => isColorFont(f.buffer)).map(f => f.id)), [fontList]);
  const drawnByBrowser = (f) => shaperFailed || colorFonts.has(f.id);

  // Static copies for instances the canvas can't show by itself (see ensureInstanceFace).
  // Only needed where the browser draws (no HarfBuzz, or a colour font): HarfBuzz draws every axis itself.
  const [instanceTick, setInstanceTick] = useState(0);
  useEffect(() => {
    let cancelled = false;
    // Wait until a slider stops for a moment: each copy re-builds the whole font
    const t = setTimeout(() => {
      fontList.forEach(f => {
        const coords = variations[f.id] || null;
        if (!needsInstance(coords) || !(shaperFailed || colorFonts.has(f.id))) { dropInstance(f.id); return; }
        ensureInstanceFace(f, coords)
          .then(() => { if (!cancelled) setInstanceTick(n => n + 1); })
          .catch(e => {
            console.warn('Could not make the instance for the preview', e);
            // The old copy may have been dropped: draw again with the approximation
            if (!cancelled) setInstanceTick(n => n + 1);
          });
      });
    }, 250);
    return () => { cancelled = true; clearTimeout(t); };
  }, [fontList, variations, shaperFailed, colorFonts]);

  // The OpenType features in each font (and the name a font gives its stylistic sets)
  const fontFeatureMap = useMemo(() => {
    if (!shaper) return {};
    const out = {};
    fontList.forEach((f) => {
      try { out[f.id] = shaper.mod.fontFeatures(shaper.hb, f.buffer); } catch (e) { console.warn('Could not read the features of', f.name, e); out[f.id] = []; }
    });
    return out;
  }, [shaper, fontList]);
  const featureSets = useMemo(() => Object.fromEntries(Object.entries(fontFeatureMap).map(([id, list]) => [id, new Set(list.map(x => x.tag))])), [fontFeatureMap]);
  /** HarfBuzz feature string for a font: only what the user changed and the font has. */
  const featsFor = (f) => featureString(features, featureSets[f.id] || new Set());
  // Every feature in the loaded fonts, with how many fonts have it
  const allFeatures = useMemo(() => {
    const byTag = new Map();
    fontList.forEach((f) => (fontFeatureMap[f.id] || []).forEach(({ tag, name }) => {
      const e = byTag.get(tag) || { tag, name: null, count: 0 };
      e.count += 1;
      if (!e.name && name) e.name = name;
      byTag.set(tag, e);
    }));
    return [...byTag.values()].sort((x, y) => x.tag.localeCompare(y.tag));
  }, [fontList, fontFeatureMap]);
  const toggleFeature = (tag) => setFeatures(prev => ({ ...prev, [tag]: featureOn(tag, prev) ? 0 : 1 }));

  const shownText = applyCase(text, textCase);
  const isWaterfall = viewMode === 'waterfall';
  const waterfallList = useMemo(() => { const l = parseSizes(waterfallSizes); return l.length ? l : [fontSize]; }, [waterfallSizes, fontSize]);
  const gutter = isWaterfall && waterfallLabels ? LABEL_GUTTER : 0;
  const spacingPx = (size) => (size * letterSpacing) / 100;
  const wrapping = fitMode === 'wrap';

  /** A line placed at one size: { width, glyphs } (glyphs is null when the browser draws it). */
  const layoutOf = (f, str, size, exact = false) => {
    const coords = coordsOf(f);
    if (shaper && !drawnByBrowser(f)) {
      const feats = featsFor(f);
      const ls = spacingPx(size);
      const key = `${f.id}|${coords ? coordsKey(coords) : ''}|${feats}|${ls}|${size}|${str}`;
      return cached(layoutCache, key, () => shaper.mod.layoutLine(shaper.hb, f.buffer, str, { fontSize: size, coords, features: feats, letterSpacing: ls }), 4000);
    }
    const ctx = getMeasureCtx();
    ctx.font = cssFontFor(f, coords, size, exact);
    setCanvasSpacing(ctx, spacingPx(size));
    // The canvas adds spacing after the last character too
    const w = ctx.measureText(str).width - (canvasLetterSpacing && str ? spacingPx(size) : 0);
    return { width: Math.max(0, w), glyphs: null };
  };

  /** The rows a font draws: each line of the text at the font size, or at every waterfall size. */
  const rowsFor = (f, exact = false) => {
    const sizes = isWaterfall ? waterfallList : [fontSize];
    // A waterfall shows the text on one line at each size
    const source = isWaterfall ? shownText.replace(/\s*\r?\n\s*/g, ' ') : shownText;
    const rows = [];
    sizes.forEach((size) => {
      const lines = wrapping
        ? wrapLines(source, manualCanvasW - padH * 2 - gutter, (str) => layoutOf(f, str, size, exact).width)
        : splitLines(source);
      lines.forEach((t, k) => rows.push({ text: t, size, label: isWaterfall && waterfallLabels && k === 0 ? formatSize(size) : null }));
    });
    return rows;
  };

  /** Rows, their baselines and the size of the block with padding. */
  const blockFor = (f, exact = false) => {
    const rows = rowsFor(f, exact);
    const { baselines, height } = rowBaselines(rows.map(r => r.size), lineHeight, vMetrics(f));
    let widest = 0;
    rows.forEach((r) => { if (r.text) widest = Math.max(widest, layoutOf(f, r.text, r.size, exact).width); });
    return {
      rows, baselines, blockH: height,
      w: Math.max(1, Math.ceil(widest + gutter + padH * 2)),
      h: Math.max(1, Math.ceil(height + padV * 2)),
    };
  };
  const measureFont = (f, exact = false) => { const b = blockFor(f, exact); return { w: b.w, h: b.h }; };

  // Shared canvas size for "Fit largest" and "Wrap" (largest of the selected fonts)
  const measureFit = (exact = false) => {
    if (!isReady || fontList.length === 0) return { w: manualCanvasW, h: manualCanvasH };
    const indices = selectedFonts.size === 0 ? fontList.map((_, i) => i) : Array.from(selectedFonts);
    let w = 1, h = 1;
    indices.forEach(i => {
      const dims = measureFont(fontList[i], exact);
      w = Math.max(w, dims.w);
      h = Math.max(h, dims.h);
    });
    return { w: wrapping ? manualCanvasW : w, h };
  };
  // Re-measured on every render: shaped lines are cached, so this stays quick.
  // instanceTick re-renders once a static instance has loaded (cssFontFor then names it).
  void instanceTick;
  const fitSize = measureFit();

  const effectiveFitMode = viewMode === 'overlay' && fitMode === 'separate' ? 'together' : fitMode;
  const sharedW = effectiveFitMode === 'none' ? manualCanvasW : fitSize.w;
  const sharedH = effectiveFitMode === 'none' ? manualCanvasH : fitSize.h;

  const sizeFor = (f, exact = false) => (effectiveFitMode === 'separate' ? measureFont(f, exact) : { w: sharedW, h: sharedH });

  const layersFor = (canvasId) => (canvasId === 'overlay'
    ? layerOrder.filter(i => selectedFonts.has(i)).map(i => ({ f: fontList[i], color: (fontStyles[i] || {}).color || '#000000', opacity: (fontStyles[i] || {}).opacity ?? 1 }))
    : [{ f: fontList[Number(canvasId.split('-')[1])], color: effectiveTextColor, opacity: 1 }]);

  /** Background when it isn't transparent: white, or black when every layer's text is light (white text in dark mode). */
  const backgroundFor = (layers) => (layers.length && layers.every(l => isLightColor(l.color)) ? '#000000' : '#FFFFFF');

  /** Where a line of the given width starts in a canvas w wide. */
  const startX = (width, w) => {
    const left = padH + gutter;
    const right = w - padH;
    if (align === 'right') return right - width;
    if (align === 'center') return (left + right) / 2 - width / 2;
    return left;
  };

  const glyphPath = (f, coords, id) => cached(pathCache, `${f.id}|${coords ? coordsKey(coords) : ''}|${id}`, () => {
    const d = shaper.mod.glyphPathData(shaper.hb, f.buffer, id, { fontSize: f.fontObj?.unitsPerEm || 1000, coords });
    return d ? new Path2D(d) : null;
  }, 20000);

  /** Metric lines of a font at one row (preview only): ascender, cap height, x-height, baseline, descender. */
  const drawGuides = (ctx, f, size, y, w) => {
    const m = vMetrics(f);
    const lines = [[-m.ascent, false], [m.capHeight === null ? null : -m.capHeight, false], [m.xHeight === null ? null : -m.xHeight, false], [0, true], [m.descent, false]];
    ctx.save();
    ctx.globalAlpha = 1;
    ctx.lineWidth = 1;
    lines.forEach(([v, isBaseline]) => {
      if (v === null) return;
      const yy = Math.round(y + v * size) + 0.5;
      ctx.strokeStyle = isBaseline ? 'rgba(220, 38, 38, 0.55)' : 'rgba(37, 99, 235, 0.3)';
      ctx.beginPath();
      ctx.moveTo(0, yy);
      ctx.lineTo(w, yy);
      ctx.stroke();
    });
    ctx.restore();
  };

  /** Paint text layers into a canvas of w × h CSS pixels at the given pixel scale. */
  const paint = (canvas, w, h, layers, scale, exact = false, guides = false) => {
    const pw = Math.max(1, Math.round(w * scale));
    const ph = Math.max(1, Math.round(h * scale));
    if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (!exportTransparent) { ctx.fillStyle = backgroundFor(layers); ctx.fillRect(0, 0, w, h); }
    layers.forEach(({ f, color, opacity }, layerIndex) => {
      if (!f) return;
      const coords = coordsOf(f);
      const { rows, baselines, blockH } = blockFor(f, exact);
      const top = (h - blockH) / 2;
      const upm = f.fontObj?.unitsPerEm || 1000;
      ctx.save();
      ctx.globalAlpha = opacity;
      ctx.fillStyle = color;
      rows.forEach((row, i) => {
        const y = top + baselines[i];
        if (guides && layerIndex === 0) drawGuides(ctx, f, row.size, y, w);
        if (row.label) {
          ctx.save();
          ctx.globalAlpha = opacity * 0.55;
          ctx.font = LABEL_FONT;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'alphabetic';
          ctx.fillText(row.label, padH, y);
          ctx.restore();
        }
        if (!row.text) return;
        const layout = layoutOf(f, row.text, row.size, exact);
        const x0 = startX(layout.width, w);
        if (layout.glyphs) {
          const k = row.size / upm;
          layout.glyphs.forEach((g) => {
            const path = glyphPath(f, coords, g.id);
            if (!path) return;
            ctx.setTransform(scale * k, 0, 0, scale * k, scale * (x0 + g.x), scale * (y + g.y));
            ctx.fill(path);
          });
          ctx.setTransform(scale, 0, 0, scale, 0, 0);
        } else {
          ctx.font = cssFontFor(f, coords, row.size, exact);
          setCanvasSpacing(ctx, spacingPx(row.size));
          ctx.textAlign = 'left';
          ctx.textBaseline = 'alphabetic';
          ctx.fillText(row.text, x0, y);
        }
      });
      ctx.restore();
    });
  };

  // Draw the previews (at device pixel ratio, so they stay sharp on HiDPI screens)
  useEffect(() => {
    if (!isReady) return undefined;
    const raf = requestAnimationFrame(() => {
      const dpr = Math.min(3, window.devicePixelRatio || 1);
      const show = (canvas, w, h, layers) => {
        // A canvas too big for the browser comes out blank (iPhone: above 16.7 million pixels)
        paint(canvas, w, h, layers, safeCanvasScale(w, h, dpr), false, showGuides);
        canvas.style.width = `${w}px`;
        canvas.dataset.w = String(w);
        canvas.dataset.h = String(h);
      };
      if (viewMode !== 'overlay') {
        fontList.forEach((f, i) => {
          const canvas = canvasRefs.current[`list-${i}`];
          if (!canvas) return;
          const dims = sizeFor(f);
          show(canvas, dims.w, dims.h, layersFor(`list-${i}`));
        });
      } else {
        const canvas = canvasRefs.current.overlay;
        if (canvas) show(canvas, sharedW, sharedH, layersFor('overlay'));
      }
    });
    return () => cancelAnimationFrame(raf);
  });

  // Characters of the text that each font has no glyph for
  const missingByFont = Object.fromEntries(fontList.map((f) => {
    const map = f.fontObj?.tables?.cmap?.glyphIndexMap;
    return [f.id, map ? missingChars(shownText, ch => map[ch.codePointAt(0)] > 0) : []];
  }));

  const updateFontStyle = (index, key, value) => {
    setFontStyles(prev => ({ ...prev, [index]: { ...(prev[index] || { color: getAutoColor(index), opacity: 0.7 }), [key]: value } }));
  };

  const handleLayerDragStart = (e, index) => {
    setDraggedItem(index);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(index));
  };

  const handleLayerDragOver = (e, index) => {
    e.preventDefault();
    e.stopPropagation();
    if (draggedItem === null || draggedItem === index) return;
    setLayerOrder(prev => {
      const next = prev.filter(i => i !== draggedItem);
      next.splice(prev.indexOf(index), 0, draggedItem);
      return next;
    });
  };

  /** Move a layer one step up (dir 1) or down (dir -1) in the stack: works without drag & drop (touch, keyboard). */
  const moveLayer = (index, dir) => {
    setLayerOrder(prev => {
      const from = prev.indexOf(index);
      const to = from + dir;
      if (from === -1 || to < 0 || to >= prev.length) return prev;
      const next = [...prev];
      [next[from], next[to]] = [next[to], next[from]];
      return next;
    });
  };

  const toggleFontSelection = (index) => {
    setSelectedFonts(prev => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index); else next.add(index);
      return next;
    });
  };

  const canvasSize = (canvasId) => {
    const canvas = canvasRefs.current[canvasId];
    return { w: Number(canvas?.dataset.w) || 1, h: Number(canvas?.dataset.h) || 1 };
  };

  const buildSvg = async (canvasId) => {
    const { w, h } = canvasSize(canvasId);
    const outline = svgExportType === 'outline';
    let body = '';
    let css = '';
    const layers = layersFor(canvasId);
    for (const { f, color, opacity } of layers) {
      if (!f) continue;
      const coords = coordsOf(f);
      const { rows, baselines, blockH } = blockFor(f);
      const top = (h - blockH) / 2;
      const fill = `fill="${escapeXml(color)}" fill-opacity="${opacity}"`;
      rows.forEach((row, i) => {
        if (row.label) {
          const y = top + baselines[i];
          body += `<text x="${padH}" y="${y}" font-family="IBM Plex Sans, system-ui, sans-serif" font-size="11px" fill="${escapeXml(color)}" fill-opacity="${opacity * 0.55}">${escapeXml(row.label)}</text>`;
        }
      });
      if (outline) {
        // Outlines honour every variation axis, feature choice and the letter spacing
        const parts = [];
        rows.forEach((row, i) => {
          if (!row.text) return;
          const y = top + baselines[i];
          const layout = layoutOf(f, row.text, row.size);
          const x0 = startX(layout.width, w);
          if (layout.glyphs) {
            parts.push(shaper.mod.linePathData(shaper.hb, f.buffer, layout, { fontSize: row.size, coords, x: x0, baselineY: y }));
          } else {
            // No HarfBuzz: opentype.js outlines (its own shaping, no feature choices or spacing)
            parts.push(textToPath(f.fontObj, row.text, row.size, x0, y, 'left', coords).d);
          }
        });
        body += `<path d="${parts.join('')}" ${fill}/>`;
      } else {
        const family = familyFor(f);
        const format = fontFormatFromBuffer(f.buffer);
        const desc = faceDescriptors(f);
        const descCss = `${desc.weight ? `font-weight:${desc.weight};` : ''}${desc.stretch ? `font-stretch:${desc.stretch};` : ''}`;
        css += `@font-face{font-family:'${family}';src:url('data:${format.mime};base64,${arrayBufferToBase64(f.buffer)}') format('${format.css}');${descCss}}`;
        const featCss = featureCss(features, featureSets[f.id] || new Set());
        rows.forEach((row, i) => {
          if (!row.text) return;
          const y = top + baselines[i];
          const ls = spacingPx(row.size);
          const style = [
            coords ? `font-variation-settings:${Object.entries(coords).map(([k, v]) => `'${k}' ${v}`).join(',')}` : '',
            featCss ? `font-feature-settings:${featCss}` : '',
            ls ? `letter-spacing:${+ls.toFixed(3)}px` : '',
          ].filter(Boolean).join(';');
          // CSS letter spacing also follows the last character: move centred and right-aligned text to match the preview
          const left = padH + gutter;
          const right = w - padH;
          const x = align === 'center' ? (left + right) / 2 + ls / 2 : align === 'right' ? right + ls : left;
          body += `<text${style ? ` style="${escapeXml(style)}"` : ''} x="${+x.toFixed(2)}" y="${+y.toFixed(2)}" font-family="'${family}'" font-size="${row.size}px" ${fill} text-anchor="${textAnchorFor(align)}" xml:space="preserve">${escapeXml(row.text)}</text>`;
        });
      }
    }

    const defs = css ? `<defs><style>${css}</style></defs>` : '';
    const bg = exportTransparent ? '' : `<rect width="100%" height="100%" fill="${backgroundFor(layers)}"/>`;
    return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg">${defs}${bg}${body}</svg>`;
  };

  const fileLabel = (f) => {
    if (!f) return 'Overlay';
    const coords = coordsOf(f);
    return coords ? `${f.name} ${Object.entries(coords).map(([k, v]) => `${k}${Math.round(v)}`).join(' ')}` : f.name;
  };

  const handleDownload = async (canvasId, label, format) => {
    if (!canvasRefs.current[canvasId]) return;
    const safeName = sanitizeFileName(`${label} - type test`);
    if (format === 'png') {
      const layers = layersFor(canvasId);
      // Without HarfBuzz, the PNG must show the exact instance, not one still being made
      await Promise.allSettled(layers.filter(l => l.f && drawnByBrowser(l.f) && needsInstance(coordsOf(l.f))).map(l => ensureInstanceFace(l.f, coordsOf(l.f))));
      // Measured now, with the instance that is drawn (the preview may still show the one before)
      const listFont = canvasId === 'overlay' ? null : fontList[Number(canvasId.split('-')[1])];
      const { w, h } = effectiveFitMode === 'none' ? { w: manualCanvasW, h: manualCanvasH }
        : effectiveFitMode === 'separate' && listFont ? sizeFor(listFont, true) : measureFit(true);
      // Browsers can't make an image past a certain size: use the largest scale that works
      const scale = safeCanvasScale(w, h, pngScale);
      const shown = Math.round(scale * 100) / 100;
      if (scale < pngScale) toast(`The image is too large for ${pngScale}x, so it is saved at ${shown}x.`);
      const off = document.createElement('canvas');
      paint(off, w, h, layers, scale, true);
      off.toBlob(blob => {
        if (blob) saveAs(blob, `${safeName}${shown !== 1 ? ` @${shown}x` : ''}.png`);
        else toast.error('Could not create the PNG (image too large?). Try a smaller scale.');
      }, 'image/png');
      return;
    }
    try {
      const svg = await buildSvg(canvasId);
      saveAs(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), `${safeName}${svgExportType === 'outline' ? ' (outlines)' : ''}.svg`);
    } catch (e) {
      console.error(e);
      toast.error('SVG export failed.');
    }
  };

  const segBtn = (active) => active ? 'bg-white dark:bg-gray-700 shadow-sm text-brand-700 dark:text-brand-300' : 'text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200';
  const panelBtn = (open) => `flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${open ? 'bg-brand-50 border-brand-200 text-brand-700 dark:bg-brand-900/30 dark:border-brand-700 dark:text-brand-300' : 'bg-white border-gray-200 text-gray-600 hover:bg-gray-50 dark:bg-gray-800 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-700'}`;
  const sectionLabel = 'text-[11px] font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide';
  const fieldCls = 'w-full px-2 py-1.5 bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-md text-sm text-gray-800 dark:text-gray-100 outline-none focus:border-brand-400 disabled:opacity-60';
  const changedFeatures = Object.keys(features).length;
  const togglePanel = (name) => setPanel(p => (p === name ? null : name));
  // Preview: real size with sideways scrolling, or shrunk to the width of the page
  const canvasStyle = fitPreview ? { maxWidth: '100%', height: 'auto' } : undefined;

  const featureChips = (() => {
    if (shaperFailed) return <p className="text-xs text-gray-500 dark:text-gray-400">The text shaper could not load, so the preview uses the browser's default features and they can't be changed here.</p>;
    if (!shaper) return <p className="text-xs text-gray-500 dark:text-gray-400 animate-pulse">Reading the fonts' features…</p>;
    if (allFeatures.length === 0) return <p className="text-xs text-gray-500 dark:text-gray-400">{fontList.length > 1 ? 'These fonts have' : 'This font has'} no OpenType features.</p>;
    const chip = ({ tag, name, count }) => {
      const on = featureOn(tag, features);
      const label = featureLabel(tag, name);
      const partly = fontList.length > 1 && count < fontList.length;
      return (
        <button key={tag} type="button" aria-pressed={on} onClick={() => toggleFeature(tag)}
          title={`${label}${partly ? ` (in ${count} of ${fontList.length} fonts)` : ''}: ${on ? 'on' : 'off'}`}
          className={`max-w-full flex items-center gap-1.5 px-2 py-1 rounded-md border text-[11px] ${on ? 'bg-brand-50 border-brand-200 text-brand-800 dark:bg-brand-900/30 dark:border-brand-700 dark:text-brand-200' : 'bg-white border-gray-200 text-gray-500 dark:bg-gray-800 dark:border-gray-700 dark:text-gray-400'}`}>
          <span className="font-semibold">{tag}</span>
          {label !== tag && <span className="truncate max-w-[9rem]">{label}</span>}
          {partly && <span className="text-[9px] opacity-70">{count}/{fontList.length}</span>}
        </button>
      );
    };
    const optional = allFeatures.filter(x => !isShapingFeature(x.tag));
    const shaping = allFeatures.filter(x => isShapingFeature(x.tag));
    return (
      <div className="space-y-2">
        {optional.length > 0 ? <div className="flex flex-wrap gap-1.5">{optional.map(chip)}</div> : <p className="text-xs text-gray-500 dark:text-gray-400">No optional features: only the ones the script needs.</p>}
        {shaping.length > 0 && (
          <div>
            <button type="button" onClick={() => setShowShapingFeatures(v => !v)} aria-expanded={showShapingFeatures} className="flex items-center gap-1 text-[11px] text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200">
              <ChevronDown size={12} className={`transition-transform ${showShapingFeatures ? 'rotate-180' : ''}`} /> Script shaping features ({shaping.length}): for checking the font
            </button>
            {showShapingFeatures && <div className="flex flex-wrap gap-1.5 mt-2">{shaping.map(chip)}</div>}
          </div>
        )}
      </div>
    );
  })();

  return (
    <div className="space-y-4 pb-24">
      {/* Toolbar: the text, then one row of the controls used most; the rest opens below on demand */}
      <div className="md:sticky md:top-0 z-20 bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm">
        <div className="p-2.5 sm:p-3 flex flex-col sm:flex-row gap-2">
          <textarea
            id="tt-text"
            aria-label="Text to test"
            rows={2}
            value={text}
            onChange={(e) => { setText(e.target.value); setPangramKey('custom'); }}
            className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-gray-50 dark:bg-gray-950 border border-gray-200 dark:border-gray-700 focus:ring-2 focus:ring-brand-500/30 focus:border-brand-400 outline-none text-base leading-snug resize-y min-h-[44px] max-h-48"
            placeholder="Type here to test fonts… (Enter = new line)"
          />
          <div className="flex sm:flex-col gap-2 shrink-0">
            <select
              aria-label="Sample text"
              value={pangramKey}
              onChange={(e) => { setPangramKey(e.target.value); if (PANGRAMS[e.target.value]) setText(PANGRAMS[e.target.value]); }}
              className="flex-1 sm:flex-none text-xs px-2 py-1.5 rounded-lg bg-gray-50 dark:bg-gray-950 border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 outline-none cursor-pointer"
            >
              <option value="custom" disabled>Your text</option>
              <option value="english">English pangram</option>
              <option value="bengali">Bengali pangram</option>
              <option value="bengali_complex">Bengali conjuncts</option>
              <option value="numbers">Numbers</option>
              <option value="symbols">Symbols</option>
            </select>
            <button type="button" onClick={resetSettings} title="Put the text and every setting back to the defaults" className="flex items-center justify-center gap-1 text-xs px-2 py-1.5 rounded-lg text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 hover:text-gray-700 dark:hover:text-gray-200"><RotateCcw size={12} /> Reset</button>
          </div>
        </div>

        <button type="button" onClick={() => setShowSettings(v => !v)} aria-expanded={showSettings} aria-controls="tt-controls" className="md:hidden w-full flex items-center justify-between gap-2 px-3 py-2 border-t border-gray-100 dark:border-gray-800 text-xs font-semibold text-gray-600 dark:text-gray-300">
          <span className="flex items-center gap-2"><SlidersHorizontal size={14} /> Controls</span>
          <ChevronDown size={14} className={`transition-transform ${showSettings ? 'rotate-180' : ''}`} />
        </button>

        <div id="tt-controls" className={`${showSettings ? 'flex' : 'hidden'} md:flex flex-wrap items-center gap-x-4 gap-y-2 px-2.5 sm:px-3 py-2 border-t border-gray-100 dark:border-gray-800`}>
          <div className="flex bg-gray-100 dark:bg-gray-800 p-0.5 rounded-lg" role="group" aria-label="View">
            {[['list', 'List', AlignLeft, 'Each font on its own'], ['overlay', 'Overlay', Layers, 'Fonts on top of each other'], ['waterfall', 'Waterfall', BarChart3, 'The text at several sizes']].map(([value, label, icon, title]) => {
              const ViewIcon = icon;
              return <button key={value} type="button" title={title} aria-pressed={viewMode === value} onClick={() => setViewMode(value)} className={`flex items-center gap-1.5 px-2 py-1 rounded-md text-xs font-medium ${segBtn(viewMode === value)}`}><ViewIcon size={13} /> {label}</button>;
            })}
          </div>

          {isWaterfall ? (
            <label className="flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400" title="Separate with commas, up to 20 sizes">
              Sizes
              <input type="text" inputMode="decimal" aria-label="Waterfall sizes (px)" value={waterfallSizes} onChange={(e) => setWaterfallSizes(e.target.value)} placeholder="12, 16, 24, 32, 48, 72" className="w-40 px-2 py-1 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-md text-xs text-gray-800 dark:text-gray-100 outline-none focus:border-brand-400" />
            </label>
          ) : (
            <CompactSlider label="Size" value={fontSize} min={8} max={300} typedMin={1} typedMax={2000} step={1} onChange={setFontSize} unit="px" />
          )}
          <CompactSlider label="Line" title="Line height" value={lineHeight} min={0.8} max={3} typedMin={0.1} typedMax={10} step={0.05} onChange={setLineHeight} unit="×" sliderClass="w-16 sm:w-20" />
          <CompactSlider label="Spacing" title="Letter spacing" value={letterSpacing} min={-20} max={100} typedMin={-100} typedMax={500} step={1} onChange={setLetterSpacing} unit="%" sliderClass="w-16 sm:w-20" />

          <div className="flex bg-gray-100 dark:bg-gray-800 p-0.5 rounded-lg" role="group" aria-label="Alignment">
            {[['left', 'Align left', AlignLeft], ['center', 'Align center', AlignCenter], ['right', 'Align right', AlignRight]].map(([value, title, icon]) => {
              const AlignIcon = icon;
              return <button key={value} type="button" title={title} aria-label={title} aria-pressed={align === value} onClick={() => setAlign(value)} className={`p-1 rounded-md ${segBtn(align === value)}`}><AlignIcon size={14} /></button>;
            })}
          </div>

          <div className="flex bg-gray-100 dark:bg-gray-800 p-0.5 rounded-lg" role="group" aria-label="Case">
            {[['none', 'As typed', 'Aa'], ['upper', 'All capitals', 'AB'], ['lower', 'All lowercase', 'ab'], ['title', 'Capital at the start of each word', 'Ab Cd']].map(([value, title, label]) => (
              <button key={value} type="button" title={title} aria-label={title} aria-pressed={textCase === value} onClick={() => setTextCase(value)} className={`px-1.5 py-1 text-[11px] rounded-md ${segBtn(textCase === value)}`}>{label}</button>
            ))}
          </div>

          {viewMode !== 'overlay' && (
            <label className="flex items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400 cursor-pointer" title="Text colour">
              <input type="color" aria-label="Text colour" value={isHexColor(effectiveTextColor) ? effectiveTextColor.toLowerCase() : '#000000'} onChange={(e) => setTextColor(e.target.value)} className="h-6 w-6 rounded cursor-pointer border border-gray-200 dark:border-gray-700 bg-transparent p-0" />
              Colour
            </label>
          )}

          <div className="flex items-center gap-1.5 md:ml-auto">
            <button type="button" onClick={() => togglePanel('features')} aria-expanded={panel === 'features'} aria-controls="tt-panel" className={panelBtn(panel === 'features')} title="Turn OpenType features (ligatures, stylistic sets…) on or off">
              <Sparkles size={13} /> Features{changedFeatures > 0 && <span className="ml-0.5 min-w-[1.1rem] px-1 rounded-full bg-brand-600 text-white text-[10px] leading-4 text-center">{changedFeatures}</span>}
            </button>
            <button type="button" onClick={() => togglePanel('canvas')} aria-expanded={panel === 'canvas'} aria-controls="tt-panel" className={panelBtn(panel === 'canvas')} title="Canvas size, padding, guides and export options">
              <Settings2 size={13} /> Canvas &amp; export
            </button>
          </div>
        </div>

        {panel && (
          <div id="tt-panel" className={`${showSettings ? 'block' : 'hidden'} md:block border-t border-gray-100 dark:border-gray-800 px-2.5 sm:px-3 py-3 max-h-[50vh] overflow-y-auto custom-scrollbar`}>
            {panel === 'features' && (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className={sectionLabel}>OpenType features</span>
                  {changedFeatures > 0 && (
                    <button type="button" onClick={() => setFeatures({})} className="flex items-center gap-1 text-[11px] px-1.5 py-0.5 rounded text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800"><RotateCcw size={11} /> Font defaults</button>
                  )}
                </div>
                {featureChips}
              </div>
            )}

            {panel === 'canvas' && (
              <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2 xl:grid-cols-3">
                <div className="space-y-2">
                  <div className={sectionLabel}>Canvas size</div>
                  <div className="flex flex-wrap bg-gray-100 dark:bg-gray-800 rounded-lg p-0.5 w-fit" role="group" aria-label="Canvas size">
                    <button type="button" aria-pressed={effectiveFitMode === 'together'} title="Fit the text of the largest selected font; every canvas the same size" onClick={() => setFitMode('together')} className={`px-2 py-1 text-[11px] rounded-md ${segBtn(effectiveFitMode === 'together')}`}>Fit largest</button>
                    {viewMode !== 'overlay' && (
                      <button type="button" aria-pressed={effectiveFitMode === 'separate'} title="Fit each font's text on its own" onClick={() => setFitMode('separate')} className={`px-2 py-1 text-[11px] rounded-md ${segBtn(effectiveFitMode === 'separate')}`}>Fit each</button>
                    )}
                    <button type="button" aria-pressed={effectiveFitMode === 'wrap'} title="Set the width; long lines wrap and the height fits" onClick={() => setFitMode('wrap')} className={`px-2 py-1 text-[11px] rounded-md ${segBtn(effectiveFitMode === 'wrap')}`}>Wrap</button>
                    <button type="button" aria-pressed={effectiveFitMode === 'none'} title="Set the width and height yourself" onClick={() => setFitMode('none')} className={`px-2 py-1 text-[11px] rounded-md ${segBtn(effectiveFitMode === 'none')}`}>Manual</button>
                  </div>
                  <div className="flex gap-2">
                    <label className="flex-1 min-w-0 text-[11px] text-gray-500 dark:text-gray-400">Width
                      <ClampedNumberInput min={1} max={16000} disabled={effectiveFitMode !== 'none' && effectiveFitMode !== 'wrap'} value={effectiveFitMode === 'none' || effectiveFitMode === 'wrap' ? manualCanvasW : (effectiveFitMode === 'together' ? fitSize.w : '')} onChange={setManualCanvasW} className={`mt-0.5 ${fieldCls}`} placeholder="Auto" aria-label="Canvas width" />
                    </label>
                    <label className="flex-1 min-w-0 text-[11px] text-gray-500 dark:text-gray-400">Height
                      <ClampedNumberInput min={1} max={16000} disabled={effectiveFitMode !== 'none'} value={effectiveFitMode === 'none' ? manualCanvasH : (effectiveFitMode === 'separate' ? '' : fitSize.h)} onChange={setManualCanvasH} className={`mt-0.5 ${fieldCls}`} placeholder="Auto" aria-label="Canvas height" />
                    </label>
                  </div>
                </div>

                <div className="space-y-3">
                  <div className={sectionLabel}>Padding &amp; guides</div>
                  <CompactSlider label="Sides" title="Side padding" value={padH} min={0} max={200} typedMax={2000} step={5} onChange={setPadH} unit="px" sliderClass="flex-1 min-w-[4rem]" />
                  <CompactSlider label="Top & bottom" value={padV} min={0} max={200} typedMax={2000} step={5} onChange={setPadV} unit="px" sliderClass="flex-1 min-w-[4rem]" />
                  <label className="flex items-center gap-2 cursor-pointer text-xs text-gray-600 dark:text-gray-400" title="Ascender, cap height, x-height, baseline and descender. They show in the preview only, not in downloads.">
                    <input type="checkbox" checked={showGuides} onChange={(e) => setShowGuides(e.target.checked)} className="rounded text-brand-600 dark:text-brand-400 focus:ring-brand-500" />
                    Metric lines (preview only)
                  </label>
                  {isWaterfall && (
                    <label className="flex items-center gap-2 cursor-pointer text-xs text-gray-600 dark:text-gray-400">
                      <input type="checkbox" checked={waterfallLabels} onChange={(e) => setWaterfallLabels(e.target.checked)} className="rounded text-brand-600 dark:text-brand-400 focus:ring-brand-500" />
                      Size labels in the waterfall
                    </label>
                  )}
                  <label className="flex items-center gap-2 cursor-pointer text-xs text-gray-600 dark:text-gray-400" title="Shrink wide previews to the width of the page instead of scrolling sideways">
                    <input type="checkbox" checked={fitPreview} onChange={(e) => setFitPreview(e.target.checked)} className="rounded text-brand-600 dark:text-brand-400 focus:ring-brand-500" />
                    Shrink preview to fit the page
                  </label>
                </div>

                <div className="space-y-2">
                  <div className={sectionLabel}>Export</div>
                  <label className="flex items-center gap-2 cursor-pointer text-xs text-gray-600 dark:text-gray-400">
                    <input type="checkbox" checked={exportTransparent} onChange={(e) => setExportTransparent(e.target.checked)} className="rounded text-brand-600 dark:text-brand-400 focus:ring-brand-500" />
                    Transparent background
                  </label>
                  <div className="flex items-center gap-3 flex-wrap">
                    <label className="flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
                      PNG scale
                      <select aria-label="PNG scale" value={pngScale} onChange={(e) => setPngScale(Number(e.target.value))} className="text-xs px-1.5 py-1 rounded-md bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700">
                        {[1, 2, 3, 4].map(v => <option key={v} value={v}>{v}x</option>)}
                      </select>
                    </label>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-gray-500 dark:text-gray-400">SVG as</span>
                      <div className="flex bg-gray-100 dark:bg-gray-800 p-0.5 rounded-lg" role="group" aria-label="SVG as">
                        <button type="button" aria-pressed={svgExportType === 'text'} title="Live text with the font embedded" onClick={() => setSvgExportType('text')} className={`px-2 py-1 rounded-md text-[11px] flex gap-1 items-center ${segBtn(svgExportType === 'text')}`}><Type size={12} /> Text</button>
                        <button type="button" aria-pressed={svgExportType === 'outline'} title="Outlines: needs no font" onClick={() => setSvgExportType('outline')} className={`px-2 py-1 rounded-md text-[11px] flex gap-1 items-center ${segBtn(svgExportType === 'outline')}`}><SplinePointer size={12} /> Path</button>
                      </div>
                    </div>
                  </div>
                  {svgExportType === 'outline' && (
                    <p className="text-[11px] text-gray-500 dark:text-gray-400">Outlines are shaped with HarfBuzz, so conjuncts, ligatures, marks and kerning come out exactly as in the preview. The SVG needs no font.</p>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {!isReady && <div className="text-center py-10 text-gray-500 dark:text-gray-400 animate-pulse">Loading fonts...</div>}

      {isReady && viewMode !== 'overlay' && fontList.map((f, idx) => (
        <div key={f.id} className={`border rounded-xl overflow-hidden ${selectedFonts.has(idx) ? 'border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900' : 'border-gray-100 dark:border-gray-800 bg-gray-50 dark:bg-gray-900 opacity-60'}`}>
          <div className="px-3 py-1.5 border-b border-gray-100 dark:border-gray-800 flex justify-between items-center flex-wrap gap-x-3 gap-y-1">
            <button type="button" className="flex items-center gap-2 min-w-0 flex-1 text-left" onClick={() => toggleFontSelection(idx)} title={selectedFonts.has(idx) ? 'Hide this font' : 'Show this font'}>
              <span className={selectedFonts.has(idx) ? "text-brand-600 dark:text-brand-400" : "text-gray-300 hover:text-gray-500"}>
                {selectedFonts.has(idx) ? <CheckSquare size={16} /> : <Square size={16} />}
              </span>
              <span className="font-semibold text-sm text-gray-800 dark:text-gray-200 select-none truncate">{f.name}</span>
              {coordsOf(f) && <span className="text-[10px] tabular-nums text-brand-600 dark:text-brand-300 bg-brand-50 dark:bg-brand-950/40 px-1.5 py-0.5 rounded">{Object.entries(coordsOf(f)).map(([k, v]) => `${k} ${Math.round(v)}`).join(' · ')}</span>}
            </button>
            {missingByFont[f.id]?.length > 0 && (
              <span className="order-last basis-full sm:basis-auto sm:order-none flex items-center gap-1 min-w-0 text-[11px] text-amber-700 dark:text-amber-300" title={`Not in this font: ${missingByFont[f.id].join(' ')}`}>
                <AlertTriangle size={12} className="shrink-0" />
                <span className="truncate">{missingByFont[f.id].length} missing: {missingByFont[f.id].slice(0, 12).join(' ')}{missingByFont[f.id].length > 12 ? ' …' : ''}</span>
              </span>
            )}
            <div className="flex gap-1.5">
              <Button variant="outline" size="xs" onClick={() => handleDownload(`list-${idx}`, `${fileLabel(f)}${isWaterfall ? ' waterfall' : ''}`, 'png')} title={`Download PNG (${pngScale}x)`}><Download size={12} /> PNG</Button>
              <Button variant="outline" size="xs" onClick={() => handleDownload(`list-${idx}`, `${fileLabel(f)}${isWaterfall ? ' waterfall' : ''}`, 'svg')} title="Download SVG"><Download size={12} /> SVG</Button>
            </div>
          </div>
          <div className="p-3 overflow-auto custom-scrollbar" style={CHECKER_STYLE}>
            <canvas ref={el => { canvasRefs.current[`list-${idx}`] = el; }} className="block mx-auto border border-dashed border-gray-200 dark:border-gray-600 bg-transparent" style={canvasStyle} />
          </div>
        </div>
      ))}

      {isReady && viewMode === 'overlay' && (
        <div className="border border-gray-200 dark:border-gray-800 rounded-xl overflow-hidden bg-white dark:bg-gray-900">
          <div className="px-3 py-1.5 border-b border-gray-100 dark:border-gray-800 flex justify-between items-center gap-2">
            <div className="flex items-center gap-2 text-gray-800 dark:text-gray-200 font-semibold text-sm"><Layers size={15} className="text-brand-600 dark:text-brand-400" /> Overlay</div>
            <div className="flex gap-1.5">
              <Button variant="outline" size="xs" onClick={() => handleDownload('overlay', 'Overlay comparison', 'png')} disabled={selectedFonts.size === 0} title={`Download PNG (${pngScale}x)`}><Download size={12} /> PNG</Button>
              <Button variant="outline" size="xs" onClick={() => handleDownload('overlay', 'Overlay comparison', 'svg')} disabled={selectedFonts.size === 0} title="Download SVG"><Download size={12} /> SVG</Button>
            </div>
          </div>
          <div className="px-3 py-2 border-b border-gray-100 dark:border-gray-800">
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <span className={sectionLabel}>Layers</span>
              <span className="text-[10px] text-gray-500 dark:text-gray-400 text-right">Drag or use the arrows to reorder (top of list = top layer)</span>
            </div>
            <div className="flex flex-col gap-1 max-h-44 overflow-y-auto pr-1 custom-scrollbar">
              {[...layerOrder].reverse().map((originalIndex) => {
                const f = fontList[originalIndex];
                const isSelected = selectedFonts.has(originalIndex);
                const style = fontStyles[originalIndex] || { color: '#000000', opacity: 1 };
                return (
                  <div
                    key={f.id}
                    draggable={sliderHeld ? 'false' : 'true'}
                    onDragStart={(e) => handleLayerDragStart(e, originalIndex)}
                    onDragOver={(e) => handleLayerDragOver(e, originalIndex)}
                    onDrop={(e) => { e.preventDefault(); e.stopPropagation(); }}
                    onDragEnd={() => setDraggedItem(null)}
                    className={`group flex items-center gap-2 sm:gap-3 px-2 py-1 rounded-lg border transition-all cursor-move select-none ${isSelected ? 'bg-gray-50 dark:bg-gray-950 border-gray-200 dark:border-gray-700' : 'bg-transparent border-transparent opacity-60 hover:opacity-100'} ${draggedItem === originalIndex ? 'opacity-50 ring-2 ring-brand-400' : ''}`}
                  >
                    <GripVertical size={14} className="hidden sm:block shrink-0 text-gray-300 cursor-grab active:cursor-grabbing" />
                    <span className="hover-reveal flex flex-col shrink-0">
                      <button type="button" onClick={() => moveLayer(originalIndex, 1)} disabled={layerOrder.indexOf(originalIndex) === layerOrder.length - 1} className="p-0.5 rounded text-gray-500 hover:text-brand-600 dark:hover:text-brand-300 disabled:opacity-30" aria-label={`Move ${f.name} up`} title="Move up"><ChevronUp size={12} /></button>
                      <button type="button" onClick={() => moveLayer(originalIndex, -1)} disabled={layerOrder.indexOf(originalIndex) === 0} className="p-0.5 rounded text-gray-500 hover:text-brand-600 dark:hover:text-brand-300 disabled:opacity-30" aria-label={`Move ${f.name} down`} title="Move down"><ChevronDown size={12} /></button>
                    </span>
                    <input type="checkbox" aria-label={`Show ${f.name}`} checked={isSelected} onChange={() => toggleFontSelection(originalIndex)} className="shrink-0 rounded text-brand-600 dark:text-brand-400 h-4 w-4" />
                    <span className="text-xs font-semibold flex-1 min-w-0 truncate" title={f.name}>{f.name}</span>
                    <div className={`flex items-center gap-3 justify-end transition-opacity ${isSelected ? 'opacity-100' : 'opacity-20 pointer-events-none'}`}>
                      <div className="w-5 h-5 rounded-full overflow-hidden border border-gray-200 dark:border-gray-700 cursor-pointer relative">
                        <input type="color" aria-label={`${f.name} colour`} value={style.color.toLowerCase()} onChange={(e) => updateFontStyle(originalIndex, 'color', e.target.value)} className="absolute -top-2 -left-2 w-10 h-10 p-0 border-0 opacity-0 cursor-pointer" />
                        <div className="w-full h-full" style={{ backgroundColor: style.color }} />
                      </div>
                      <div className="w-20 flex items-center gap-1">
                        <SlidersHorizontal size={10} className="text-gray-500 dark:text-gray-400" />
                        <input type="range" aria-label={`${f.name} opacity`} min="0" max="1" step="0.1" value={style.opacity} onChange={(e) => updateFontStyle(originalIndex, 'opacity', parseFloat(e.target.value))} onPointerDown={() => setSliderHeld(true)} className="w-full h-1 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-brand-500" />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          <div className="p-3 overflow-auto custom-scrollbar min-h-[160px]" style={CHECKER_STYLE}>
            {selectedFonts.size > 0 ? (
              <canvas ref={el => { canvasRefs.current.overlay = el; }} className="block mx-auto border border-dashed border-brand-300 bg-transparent" style={canvasStyle} />
            ) : (
              <div className="flex flex-col items-center justify-center text-gray-500 dark:text-gray-400 py-10"><MousePointer2 size={40} className="mb-2 opacity-50" /><p>Select fonts to overlay</p></div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default TypeTester;
