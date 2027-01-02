import { SCRIPTS, SCRIPT_BY_ID } from '../fontlab/engine/scripts';
import React, { useState, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AlignLeft, AlignCenter, AlignRight, Layers, CheckSquare, Square, SlidersHorizontal, MousePointer2, SplinePointer, Type, GripVertical, Download, ChevronUp, ChevronDown, RotateCcw, BarChart3, AlertTriangle, Sparkles, Frame, Archive, TextCursorInput, FolderOpen } from 'lucide-react';
import { saveAs } from 'file-saver';
import toast from 'react-hot-toast';
import { Button, SliderControl, Segmented, Section, ClampedNumberInput } from './UIComponents';
import { capAndXHeight, getVariationAxes, getDefaultCoords, getNamedInstances, isVariableFont, isDefaultCoords, PANGRAMS, escapeXml, arrayBufferToBase64, fontFormatFromBuffer, sanitizeFileName, isHexColor, pathToD, isLightColor, axisStep, axisValue, getVariedGlyph, readColorFont, splitHexAlpha } from '../utils/utils';
import { breath } from '../fontlab/engine/pieces';
import { NOTDEF_FAMILY, notdefFont, loadNotdefFace } from '../utils/notdefFont';
import { faceId, registeredFaces, instanceFaces, dropInstance, forgetClosedFonts, cacheFor, cached } from '../utils/testerFaces';
import { isJoinedText, isRtlParagraph } from '../utils/scriptRuns';
import { fontSample, startWith } from '../utils/specimen';
import { glyphIdOf } from '../utils/codepoints';
import { safeCanvasScale, wrapLines, loadTesterPrefs, saveTesterPrefs, TESTER_DEFAULTS, featureString, featureCss, featureOn, isColorFont, featureLabel, isShapingFeature, isToggleableFeature, applyCase, plainText, spacedFeatures, spacedMarkup, spacedPieces, missingChars, parseSizes, unusedSizes, rowBaselines, TESTER_LANGUAGES, colorNote, hasFlatColors, cssCoords, charactersSet, spacedTextX } from '../utils/typeTester';

// Each at least 3:1 on the white ground and on the ink of the dark theme: pure blue could not be read there
const AUTO_COLORS = ['#EF4444', '#3B82F6', '#16A34A', '#EA580C', '#A855F7', '#0D9488', '#EC4899', '#A16207'];
const getAutoColor = (index) => AUTO_COLORS[index % AUTO_COLORS.length];

/** CSS checkerboard used behind the canvases (no external image needed, works offline). */
const checker = (c) => ({
  backgroundImage: `linear-gradient(45deg, ${c} 25%, transparent 25%), linear-gradient(-45deg, ${c} 25%, transparent 25%), linear-gradient(45deg, transparent 75%, ${c} 75%), linear-gradient(-45deg, transparent 75%, ${c} 75%)`,
  backgroundSize: '16px 16px',
  backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0px',
});
const CHECKER_LIGHT = checker('rgba(0,0,0,0.05)');
const CHECKER_DARK = checker('rgba(255,255,255,0.06)');

const familyFor = (f) => `gsx-tt-${faceId(f)}`;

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
  const shown = instanceFaces.get(faceId(f))?.shown || null;
  // An export must not use a copy made for other axis values
  return exact && shown && shown.key !== coordsKey(coords) ? null : shown;
};
const ensureInstanceFace = (f, coords) => {
  const key = coordsKey(coords);
  let e = instanceFaces.get(faceId(f));
  if (!e) { e = { shown: null, pending: null }; instanceFaces.set(faceId(f), e); }
  if (e.pending?.key === key) return e.pending.promise;
  if (e.shown?.key === key) { e.pending = null; return Promise.resolve(); }
  const pending = { key };
  e.pending = pending;
  pending.promise = (async () => {
    const { subsetFont } = await import('../utils/hb');
    const unicodes = Object.keys(f.fontObj?.tables?.cmap?.glyphIndexMap || {}).map(Number);
    const glyphIds = Array.from({ length: f.fontObj?.numGlyphs || 0 }, (_, i) => i);
    const data = await subsetFont(f.buffer, { unicodes, glyphIds, pin: coords });
    const family = `gsx-tt-${faceId(f)}-i${++instanceCount}`;
    const face = new FontFace(family, data);
    await face.load();
    if (instanceFaces.get(faceId(f)) !== e || e.pending !== pending) return; // replaced or removed meanwhile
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

/**
 * CSS `font` shorthand for a font at its selected instance (weight + nearest width keyword). Characters it
 * lacks show as boxes, as they do in the fonts drawn from outlines, not in a font of this computer.
 */
const cssFontFor = (f, chosen, fontSize, exact = false) => {
  const instance = readyInstance(f, chosen, exact);
  if (instance) return `${fontSize}px "${instance.family}", "${NOTDEF_FAMILY}"`;
  const parts = [];
  const coords = cssCoords(f.fontObj, chosen);
  if (coords && axisOf(f, 'wght') && coords.wght !== undefined) parts.push(Math.round(Math.max(1, Math.min(1000, coords.wght))));
  if (coords && axisOf(f, 'wdth') && coords.wdth !== undefined) {
    const nearest = STRETCH_KEYWORDS.reduce((best, k) => (Math.abs(k[0] - coords.wdth) < Math.abs(best[0] - coords.wdth) ? k : best));
    if (nearest[1] !== 'normal') parts.push(nearest[1]);
  }
  parts.push(`${fontSize}px "${familyFor(f)}", "${NOTDEF_FAMILY}"`);
  return parts.join(' ');
};

const ensureFontFace = async (f) => {
  if (registeredFaces.has(faceId(f))) return registeredFaces.get(faceId(f));
  const promise = (async () => {
    // Use the original file bytes so that OpenType features (GSUB/GPOS) are kept:
    // this is required for correct shaping of complex scripts such as Bengali.
    const face = new FontFace(familyFor(f), f.buffer.slice(0), faceDescriptors(f));
    await face.load();
    document.fonts.add(face);
    return face;
  })();
  registeredFaces.set(faceId(f), promise);
  try {
    return await promise;
  } catch (e) {
    registeredFaces.delete(faceId(f));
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


const canvasLetterSpacing = typeof CanvasRenderingContext2D !== 'undefined' && 'letterSpacing' in CanvasRenderingContext2D.prototype;
const setCanvasSpacing = (ctx, px) => { if (canvasLetterSpacing) ctx.letterSpacing = `${px}px`; };
const canvasWordSpacing = typeof CanvasRenderingContext2D !== 'undefined' && 'wordSpacing' in CanvasRenderingContext2D.prototype;
const canvasLang = typeof CanvasRenderingContext2D !== 'undefined' && 'lang' in CanvasRenderingContext2D.prototype;
/** The browser's own text drawing (no HarfBuzz): word spacing and language where the browser has them. */
const setCanvasWords = (ctx, px, lang) => {
  if (canvasWordSpacing) ctx.wordSpacing = `${px}px`;
  if (canvasLang) ctx.lang = lang || 'inherit';
};

// Space at the left of a waterfall for the size of each row
const LABEL_GUTTER = 48;
/** The longest text that is kept. */
const MAX_TEXT = 20000;
const LABEL_FONT = '11px "IBM Plex Sans", system-ui, sans-serif';
const formatSize = (n) => `${Math.round(n * 10) / 10}px`;

/** Vertical metrics in em: ascent and descent (positive) from hhea, x-height and cap height from OS/2 (or measured). */
const vMetrics = (f) => {
  const font = f?.fontObj;
  const upm = font?.unitsPerEm || 1000;
  const { capHeight, xHeight } = capAndXHeight(font);
  return {
    ascent: font?.ascender > 0 ? font.ascender / upm : 0.8,
    descent: font?.descender <= 0 ? -font.descender / upm : 0.2,
    xHeight: xHeight > 0 ? xHeight / upm : null,
    capHeight: capHeight > 0 ? capHeight / upm : null,
  };
};

// Keep the tester's text & options when it is re-mounted (fonts added/removed); also saved between visits
let savedState = null;
// Each font's layer colour, opacity, place in the stack and whether it is shown, by font id,
// so that adding or removing a font keeps the others as they were
const layerMemory = { styles: {}, hidden: new Set(), order: [] };

/**
 * Outline a line of text without HarfBuzz (it couldn't load). opentype.js shapes the text with GSUB, which
 * throws for lookup types it does not implement yet; fall back to plain cmap + advance layout.
 */
const textToPath = (font, text, fontSize, x, baselineY, align, coords) => {
  const place = (advance) => (align === 'center' ? x - advance / 2 : align === 'right' ? x - advance : x);
  try {
    if (coords) throw new Error('a variable font set to a style'); // its own interpolation is wrong for many glyphs
    const advance = font.getAdvanceWidth(text, fontSize);
    return { d: pathToD(font.getPath(text, place(advance), baselineY, fontSize)) };
  } catch (e) {
    console.warn('Shaped outline failed, using unshaped layout:', e?.message);
    const scale = fontSize / font.unitsPerEm;
    const glyphs = Array.from(text).filter(ch => !/\p{Default_Ignorable_Code_Point}/u.test(ch)).map(ch => getVariedGlyph(font, font.glyphs.get(glyphIdOf(font, ch.codePointAt(0))), coords));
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

// In a right-to-left line, start is the right edge
const textAnchorFor = (align, rtl = false) => (align === 'center' ? 'middle' : (align === 'right') !== rtl ? 'end' : 'start');

/**
 * Note: the parent re-mounts this component (via `key`) whenever the set of loaded
 * fonts changes, so per-font state can safely be initialised from props.
 */
const TypeTester = ({ fontList, mainFont = null, darkMode, variations = {}, onVariationChange, settingsSlot = null, exportSlot = null, onShowSettings, onOpenFonts }) => {
  const [allFormat, setAllFormat] = useState('png');
  const [zipping, setZipping] = useState(false);
  const coordsOf = (f) => (f ? variations[f.id] || null : null);
  const [initial] = useState(() => startWith(savedState || loadTesterPrefs(), mainFont));
  const [text, setWholeText] = useState(initial.text);
  const [textCut, setTextCut] = useState(false); // the text just typed or pasted was longer than is kept
  const setText = (v) => { setTextCut(v.length > MAX_TEXT); setWholeText(v.slice(0, MAX_TEXT)); };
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
  // Extra space after each word, in % of the font size; the language the text is set in
  const [wordSpacing, setWordSpacing] = useState(initial.wordSpacing);
  const [language, setLanguage] = useState(initial.language);
  // Background colour of the canvases (null = white, or black behind light text)
  const [bgColor, setBgColor] = useState(initial.bgColor);
  // OpenType features the user turned on or off: { tag: 0 | 1 }; the rest stay at the default
  const [features, setFeatures] = useState(initial.features);
  const [textCase, setTextCase] = useState(initial.textCase);
  const [waterfallSizes, setWaterfallSizes] = useState(initial.waterfallSizes);
  const [waterfallLabels, setWaterfallLabels] = useState(initial.waterfallLabels);
  const [showGuides, setShowGuides] = useState(initial.showGuides);
  const [showShapingFeatures, setShowShapingFeatures] = useState(false);
  const [selectedFonts, setSelectedFonts] = useState(() => new Set(fontList.map((_, i) => i).filter(i => !layerMemory.hidden.has(fontList[i].id))));
  const [fontStyles, setFontStyles] = useState(() => {
    // A new font gets a colour that no remembered layer uses, so two layers never look the same
    const used = new Set(fontList.map(f => layerMemory.styles[f.id]?.color?.toLowerCase()).filter(Boolean));
    return Object.fromEntries(fontList.map((f, i) => {
      if (layerMemory.styles[f.id]) return [i, layerMemory.styles[f.id]];
      const color = AUTO_COLORS.find(c => !used.has(c.toLowerCase())) || getAutoColor(i);
      used.add(color.toLowerCase());
      return [i, { color, opacity: 0.7 }];
    }));
  });
  const [layerOrder, setLayerOrder] = useState(() => {
    const indexOf = new Map(fontList.map((f, i) => [f.id, i]));
    const kept = layerMemory.order.filter(id => indexOf.has(id)).map(id => indexOf.get(id));
    return [...kept, ...fontList.map((_, i) => i).filter(i => !kept.includes(i))];
  });
  const [fitPreview, setFitPreview] = useState(initial.fitPreview);
  // Width a preview canvas can take on the page, for the "Page width" canvas size
  const pageRef = useRef(null);
  const [pageW, setPageW] = useState(0);
  useLayoutEffect(() => {
    const el = pageRef.current;
    if (!el) return undefined;
    // The card's border and padding (p-3) take 26px
    const measure = () => setPageW(Math.max(160, Math.floor(el.clientWidth - 26)));
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // The text box grows with its text (up to its max height), so one line takes one line
  const textRef = useRef(null);
  useLayoutEffect(() => {
    const el = textRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [text, pageW]);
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
    savedState = { text, pangramKey, fontSize, lineHeight, align, padH, padV, fitMode, manualCanvasW, manualCanvasH, textColor, viewMode, exportTransparent, svgExportType, pngScale, letterSpacing, wordSpacing, language, bgColor, features, textCase, waterfallSizes, waterfallLabels, showGuides, fitPreview };
    const t = setTimeout(() => saveTesterPrefs(savedState), 400);
    return () => clearTimeout(t);
  }, [text, pangramKey, fontSize, lineHeight, align, padH, padV, fitMode, manualCanvasW, manualCanvasH, textColor, viewMode, exportTransparent, svgExportType, pngScale, letterSpacing, wordSpacing, language, bgColor, features, textCase, waterfallSizes, waterfallLabels, showGuides, fitPreview]);

  // The last change is also saved when the tester or the tab closes before the pause is over
  useEffect(() => {
    const save = () => saveTesterPrefs(savedState);
    window.addEventListener('pagehide', save);
    return () => { window.removeEventListener('pagehide', save); save(); };
  }, []);

  useEffect(() => {
    fontList.forEach((f, i) => {
      if (fontStyles[i]) layerMemory.styles[f.id] = fontStyles[i];
      if (selectedFonts.has(i)) layerMemory.hidden.delete(f.id); else layerMemory.hidden.add(f.id);
    });
    layerMemory.order = layerOrder.map(i => fontList[i]?.id).filter(Boolean);
  }, [fontList, fontStyles, selectedFonts, layerOrder]);

  // Puts every setting to the values in d, together with which fonts show, their styles and their order
  const applySettings = (d, fonts) => {
    setText(d.text); setPangramKey(d.pangramKey); setFontSize(d.fontSize); setLineHeight(d.lineHeight); setAlign(d.align);
    setPadH(d.padH); setPadV(d.padV); setFitMode(d.fitMode); setManualCanvasW(d.manualCanvasW); setManualCanvasH(d.manualCanvasH);
    setTextColor(d.textColor); setViewMode(d.viewMode); setExportTransparent(d.exportTransparent); setSvgExportType(d.svgExportType); setPngScale(d.pngScale);
    setLetterSpacing(d.letterSpacing); setWordSpacing(d.wordSpacing); setLanguage(d.language); setBgColor(d.bgColor); setFeatures(d.features || {}); setTextCase(d.textCase); setWaterfallSizes(d.waterfallSizes); setWaterfallLabels(d.waterfallLabels); setShowGuides(d.showGuides); setFitPreview(!!d.fitPreview);
    setSelectedFonts(fonts.selected); setFontStyles(fonts.styles); setLayerOrder(fonts.order);
  };

  const resetSettings = () => {
    const before = { text, pangramKey, fontSize, lineHeight, align, padH, padV, fitMode, manualCanvasW, manualCanvasH, textColor, viewMode, exportTransparent, svgExportType, pngScale, letterSpacing, wordSpacing, language, bgColor, features, textCase, waterfallSizes, waterfallLabels, showGuides, fitPreview };
    const beforeFonts = { selected: selectedFonts, styles: fontStyles, order: layerOrder };
    const moved = onVariationChange ? fontList.filter(f => !isDefaultCoords(f.fontObj, variations[f.id])) : [];
    const fresh = startWith(TESTER_DEFAULTS, mainFont);
    const freshFonts = {
      selected: new Set(fontList.map((_, i) => i)),
      styles: Object.fromEntries(fontList.map((_, i) => [i, { color: getAutoColor(i), opacity: 0.7 }])),
      order: fontList.map((_, i) => i),
    };
    // Pressed twice: nothing is left to reset, and the Undo of the first press stays
    const plain = (all, fonts) => JSON.stringify([Object.keys(before).map(k => all[k]), [...fonts.selected].sort(), fonts.styles, fonts.order]);
    if (!moved.length && plain(before, beforeFonts) === plain(fresh, freshFonts)) return;
    applySettings(fresh, freshFonts);
    moved.forEach(f => onVariationChange(f.id, getDefaultCoords(f.fontObj)));
    toast((t) => (
      <span className="flex items-center gap-3">
        Type Tester settings reset.
        <button type="button" className="font-semibold text-brand-600 dark:text-brand-400 hover:underline" onClick={() => {
          toast.dismiss(t.id);
          applySettings(before, beforeFonts);
          moved.forEach(f => onVariationChange(f.id, variations[f.id]));
        }}>Undo</button>
      </span>
    ), { id: 'tester-reset', duration: 10000 });
  };
  // Adding or closing a font, or leaving the tester, starts a new tester: its Undo would do nothing, so take it away
  useEffect(() => () => toast.dismiss('tester-reset'), []);

  const [refused, setRefused] = useState([]); // fonts the browser won't take
  // Register all fonts with the browser
  useEffect(() => {
    let cancelled = false;
    forgetClosedFonts(fontList.map(faceId));
    Promise.allSettled([...fontList.map(ensureFontFace), loadNotdefFace()]).then(results => {
      if (cancelled) return;
      const failed = fontList.filter((_, i) => results[i].status === 'rejected');
      failed.forEach((f) => console.warn(`The browser refuses ${f.name}`, results[fontList.indexOf(f)].reason));
      setRefused(failed);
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
    loadShaper().then(async (api) => {
      // each font is made ready by itself: all at once they would hold the page up
      for (const f of fontList) { await breath(); if (cancelled) return; try { api.mod.fontFeatures(api.hb, f.buffer); } catch { /* said below */ } }
      await breath(); if (!cancelled) setShaper(api);
    }).catch((e) => {
      console.warn('HarfBuzz could not load; the Type Tester uses the browser to draw text', e);
      if (!cancelled) setShaperFailed(true);
    });
    return () => { cancelled = true; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- (a font opened later is read when it is shown)
  const isReady = isFontsReady && (!!shaper || shaperFailed);
  // Colour fonts are drawn by the browser, which shows their colours
  const colorFonts = useMemo(() => new Set(fontList.filter(f => isColorFont(f.buffer)).map(f => f.id)), [fontList]);
  const drawnByBrowser = (f) => shaperFailed || colorFonts.has(f.id);
  // A font the browser refuses is missed only where the browser draws: HarfBuzz reads more of the old ones
  useEffect(() => { refused.filter(f => shaperFailed || colorFonts.has(f.id)).forEach(f => toast.error(`Type Tester could not load "${f.name}".`, { id: `tester-refused-${f.id}` })); }, [refused, shaperFailed, colorFonts]);

  // Static copies for instances the canvas can't show by itself (see ensureInstanceFace).
  // Only needed where the browser draws (no HarfBuzz, or a colour font): HarfBuzz draws every axis itself.
  const [instanceTick, setInstanceTick] = useState(0);
  useEffect(() => {
    let cancelled = false;
    // Wait until a slider stops for a moment: each copy re-builds the whole font
    const t = setTimeout(() => {
      fontList.forEach(f => {
        const coords = variations[f.id] || null;
        if (!needsInstance(coords) || !(shaperFailed || colorFonts.has(f.id))) { dropInstance(faceId(f)); return; }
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
      if (!isToggleableFeature(tag)) return;
      const e = byTag.get(tag) || { tag, name: null, count: 0 };
      e.count += 1;
      if (!e.name && name) e.name = name;
      byTag.set(tag, e);
    }));
    return [...byTag.values()].sort((x, y) => x.tag.localeCompare(y.tag));
  }, [fontList, fontFeatureMap]);
  // Back at the font's default, a feature is no longer counted as changed
  const toggleFeature = (tag) => setFeatures(prev => {
    const next = { ...prev, [tag]: featureOn(tag, prev) ? 0 : 1 };
    if (!!next[tag] === featureOn(tag, {})) delete next[tag];
    return next;
  });

  const shownText = applyCase(plainText(text), textCase, language);
  const joinedOnly = useMemo(() => isJoinedText(shownText), [shownText]);
  const isWaterfall = viewMode === 'waterfall';
  const waterfallList = useMemo(() => { const l = parseSizes(waterfallSizes); return l.length ? l : [fontSize]; }, [waterfallSizes, fontSize]);
  const gutter = isWaterfall && waterfallLabels ? LABEL_GUTTER : 0;
  const spacingPx = (size) => (size * letterSpacing) / 100;
  const wordPx = (size) => (size * wordSpacing) / 100;
  const wrapping = fitMode === 'wrap' || fitMode === 'page';
  const wrapW = fitMode === 'page' ? (pageW || manualCanvasW) : manualCanvasW;
  // On a canvas of a set width, the padding always leaves some room for the text
  const sidePad = wrapping || fitMode === 'none' ? Math.min(padH, Math.max(0, (wrapW - gutter) / 2 - 20)) : padH;

  /** A line placed by HarfBuzz, whatever draws the font on the page. */
  const shapedLine = (f, str, size, rtl) => {
    const coords = coordsOf(f);
    const ls = spacingPx(size);
    const ws = wordPx(size);
    const own = featsFor(f);
    const feats = spacedFeatures(own, ls);
    const key = `${coords ? coordsKey(coords) : ''}|${feats}|${ls}|${ws}|${language}|${size}|${rtl}|${str}`;
    return cached(cacheFor(faceId(f)).lines, key, () => shaper.mod.layoutLine(shaper.hb, f.buffer, str, { fontSize: size, coords, features: feats, joinedFeatures: own, letterSpacing: ls, wordSpacing: ws, language, rtl }), 4000);
  };

  /** A line placed at one size: { width, glyphs } (glyphs is null when the browser draws it). */
  const layoutOf = (f, str, size, exact = false, rtl = undefined) => {
    const coords = coordsOf(f);
    if (shaper && !drawnByBrowser(f)) return shapedLine(f, str, size, rtl);
    const ctx = getMeasureCtx();
    ctx.font = cssFontFor(f, coords, size, exact);
    setCanvasWords(ctx, wordPx(size), language);
    const pieces = spacedPieces(str, rtl, spacingPx(size));
    // The canvas adds spacing after the last character too
    const w = pieces.reduce((sum, p) => { setCanvasSpacing(ctx, p.ls); return sum + ctx.measureText(p.text).width; }, 0) - (canvasLetterSpacing && str ? pieces.at(-1).ls : 0);
    return { width: Math.max(0, w), glyphs: null };
  };

  /** The rows a font draws: each line of the text at the font size, or at every waterfall size. */
  const rowsFor = (f, exact = false) => {
    const sizes = isWaterfall ? waterfallList : [fontSize];
    // A waterfall shows the text on one line at each size
    const source = isWaterfall ? shownText.replace(/\s*\r?\n\s*/g, ' ') : shownText;
    const room = wrapping ? Math.max(1, wrapW - sidePad * 2 - gutter) : 0;
    const makeRows = () => {
      const rows = [];
      sizes.forEach((size) => {
        let k = 0;
        // Every line keeps its paragraph's direction, also a wrapped line that starts with a Latin word
        splitLines(source).forEach((para) => {
          const rtl = isRtlParagraph(para);
          const lines = wrapping ? wrapLines(para, room, (str) => layoutOf(f, str, size, exact, rtl).width) : [para];
          lines.forEach((t) => { rows.push({ text: t, size, rtl, label: isWaterfall && waterfallLabels && k === 0 ? formatSize(size) : null }); k++; });
        });
      });
      return rows;
    };
    // Wrapping a long text takes thousands of measurements, so the rows are kept. What the browser
    // measures can change once a face has loaded, so those rows are not.
    if (!shaper || drawnByBrowser(f)) return makeRows();
    const coords = coordsOf(f);
    const key = JSON.stringify([coords ? coordsKey(coords) : '', featsFor(f), letterSpacing, wordSpacing, language, sizes, room, gutter, isWaterfall, source]);
    return cached(cacheFor(faceId(f)).rows, key, makeRows, 4);
  };

  /** Rows, their baselines and the size of the block with padding. */
  const blockFor = (f, exact = false) => {
    const rows = rowsFor(f, exact);
    const { baselines, height } = rowBaselines(rows.map(r => r.size), lineHeight, vMetrics(f));
    let widest = 0;
    rows.forEach((r) => { if (r.text) widest = Math.max(widest, layoutOf(f, r.text, r.size, exact, r.rtl).width); });
    return {
      rows, baselines, blockH: height,
      w: Math.max(1, Math.ceil(widest + gutter + sidePad * 2)),
      h: Math.max(1, Math.ceil(height + padV * 2)),
    };
  };
  const measureFont = (f, exact = false) => { const b = blockFor(f, exact); return { w: b.w, h: b.h }; };

  /**
   * Where each layer's text block starts in a canvas h tall. Layers share their first baseline, so an
   * overlay compares the fonts line on line even when their ascent or their line breaks differ.
   */
  const stackOf = (blocks) => {
    const live = blocks.filter(Boolean);
    const ref = live.length ? Math.max(...live.map(b => b.baselines[0] ?? 0)) : 0;
    const below = live.length ? Math.max(...live.map(b => b.blockH - (b.baselines[0] ?? 0))) : 0;
    return { ref, height: ref + below };
  };
  const layerTops = (blocks, h) => {
    const { ref, height } = stackOf(blocks);
    const top0 = (h - height) / 2;
    return blocks.map(b => (b ? top0 + ref - (b.baselines[0] ?? 0) : 0));
  };

  // Shared canvas size for "Fit largest" and "Wrap" (largest of the selected fonts)
  const measureFit = (exact = false) => {
    if (!isReady || fontList.length === 0) return { w: wrapW, h: manualCanvasH };
    const indices = selectedFonts.size === 0 ? fontList.map((_, i) => i) : Array.from(selectedFonts);
    let w = 1, h = 1;
    indices.forEach(i => {
      const dims = measureFont(fontList[i], exact);
      w = Math.max(w, dims.w);
      h = Math.max(h, dims.h);
    });
    // Overlay layers share a baseline, so their stack can be taller than any one of them
    if (viewMode === 'overlay') h = Math.max(h, Math.ceil(stackOf(indices.map(i => blockFor(fontList[i], exact))).height + padV * 2));
    return { w: wrapping ? wrapW : w, h };
  };
  // Re-measured on every render: shaped lines are cached, so this stays quick.
  // instanceTick re-renders once a static instance has loaded (cssFontFor then names it).
  void instanceTick;
  const fitSize = measureFit();

  const effectiveFitMode = viewMode === 'overlay' && fitMode === 'separate' ? 'together' : fitMode;
  const sharedW = effectiveFitMode === 'none' ? manualCanvasW : fitSize.w;
  const sharedH = effectiveFitMode === 'none' ? manualCanvasH : fitSize.h;

  const sizeFor = (f, exact = false) => (effectiveFitMode === 'separate' ? measureFont(f, exact) : { w: sharedW, h: sharedH });

  // A file with a see-through background gets black text when no colour was chosen, not the dark theme's white
  const layersFor = (canvasId, forFile = false) => (canvasId === 'overlay'
    ? layerOrder.filter(i => selectedFonts.has(i)).map(i => ({ f: fontList[i], color: (fontStyles[i] || {}).color || '#000000', opacity: (fontStyles[i] || {}).opacity ?? 1 }))
    : [{ f: fontList[Number(canvasId.split('-')[1])], color: forFile && exportTransparent && !textColor ? '#000000' : effectiveTextColor, opacity: 1 }]);

  /** Whether a font drawn on this canvas lacks some of the text's characters. */
  const lacksChars = (canvasId) => layersFor(canvasId).some(l => missingByFont[l.f?.id]?.length);

  /** Background when it isn't transparent: the chosen colour, else white, or black when every layer's text is light (white text in dark mode). */
  const backgroundFor = (layers) => bgColor || (layers.length && layers.every(l => isLightColor(l.color)) ? '#000000' : '#FFFFFF');

  /** Where a line of the given width starts in a canvas w wide. */
  const startX = (width, w) => {
    const left = sidePad + gutter;
    const right = w - sidePad;
    if (align === 'right') return right - width;
    if (align === 'center') return (left + right) / 2 - width / 2;
    return left;
  };

  const glyphPath = (f, coords, id) => cached(cacheFor(faceId(f)).paths, `${coords ? coordsKey(coords) : ''}|${id}`, () => {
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
    const blocks = layers.map(({ f }) => (f ? blockFor(f, exact) : null));
    const tops = layerTops(blocks, h);
    layers.forEach(({ f, color, opacity }, layerIndex) => {
      if (!f) return;
      const coords = coordsOf(f);
      const { rows, baselines } = blocks[layerIndex];
      const top = tops[layerIndex];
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
          ctx.fillText(row.label, sidePad, y);
          ctx.restore();
        }
        if (!row.text) return;
        const layout = layoutOf(f, row.text, row.size, exact, row.rtl);
        const x0 = startX(layout.width, w);
        if (layout.glyphs) {
          const k = row.size / upm;
          // One fill for the whole row, so joins and overlaps (Arabic, Bengali, tight spacing) don't come out darker
          // (only when see-through: one fill also cancels where outlines of opposite direction overlap)
          const rowPath = opacity < 1 && typeof DOMMatrix !== 'undefined' && typeof Path2D !== 'undefined' && Path2D.prototype.addPath ? new Path2D() : null;
          layout.glyphs.forEach((g) => {
            const path = glyphPath(f, coords, g.id);
            if (!path) return;
            if (rowPath) { rowPath.addPath(path, new DOMMatrix([k, 0, 0, k, x0 + g.x, y + g.y])); return; }
            ctx.setTransform(scale * k, 0, 0, scale * k, scale * (x0 + g.x), scale * (y + g.y));
            ctx.fill(path);
          });
          ctx.setTransform(scale, 0, 0, scale, 0, 0);
          if (rowPath) ctx.fill(rowPath);
        } else {
          ctx.font = cssFontFor(f, coords, row.size, exact);
          setCanvasWords(ctx, wordPx(row.size), language);
          ctx.textAlign = 'left';
          ctx.textBaseline = 'alphabetic';
          let x = x0;
          spacedPieces(row.text, row.rtl, spacingPx(row.size)).forEach((p, _, all) => {
            setCanvasSpacing(ctx, p.ls);
            ctx.direction = p.rtl ? 'rtl' : 'ltr';
            ctx.fillText(p.text, x, y);
            if (all.length > 1) x += ctx.measureText(p.text).width;
          });
          ctx.direction = 'ltr';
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
  // (HarfBuzz can build some from others, such as ǎ from a and a caron)
  const missingByFont = Object.fromEntries(fontList.map((f) => {
    const map = f.fontObj?.tables?.cmap?.glyphIndexMap;
    const built = (ch) => !!shaper && !drawnByBrowser(f) && cached(cacheFor(faceId(f)).chars, ch, () => { const { glyphs } = shaper.mod.layoutLine(shaper.hb, f.buffer, ch, { fontSize: 100 }); return glyphs.length > 0 && glyphs.every(g => g.id !== 0); }, Infinity);
    return [f.id, map ? missingChars(shownText, ch => glyphIdOf(f.fontObj, ch.codePointAt(0)) > 0 || built(ch)) : []];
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
    if (draggedItem === null) return; // a font file: the page takes it
    e.preventDefault();
    e.stopPropagation();
    if (draggedItem === index) return;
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

  const svgNoteRef = useRef(''); // what the last outlined SVG had to leave out
  const UNSHAPED_NOTE = 'The text shaper could not load, so the outlines leave out spacing, feature choices and colours.';
  const NO_PICTURES_NOTE = 'The pictures of this colour font are not made of plain colour layers (they are bitmaps, SVG or gradients), so they are left out of the outlines or show in one colour.';
  const FLAT_NOTE = 'This font has shaded colours (gradients) and a flat version of them: the outlines are in the flat one.';
  /** Outlines of a line of a colour font: its layers in their colours, the rest in the text colour. */
  const colourLine = (f, coords, layout, { size, x, y, fill }) => {
    const colour = readColorFont(f.fontObj);
    const out = [];
    layout.glyphs.forEach((g) => {
      const at = (id) => shaper.mod.glyphPathData(shaper.hb, f.buffer, id, { fontSize: size, coords, ox: x + g.x, oy: y + g.y });
      const layers = colour?.layers.get(g.id);
      if (!layers) { const d = at(g.id); if (d) out.push(`<path d="${d}" ${fill}/>`); return; }
      layers.forEach((l) => {
        const own = l.paletteIndex === 0xFFFF ? null : colour.palettes[0]?.[l.paletteIndex];
        const { color, opacity } = own ? splitHexAlpha(own) : {};
        const d = at(l.glyph.index);
        if (d) out.push(`<path d="${d}" ${own ? `fill="${escapeXml(color)}"${opacity < 1 ? ` fill-opacity="${opacity}"` : ''}` : fill}/>`);
      });
    });
    return out.join('');
  };
  /** The font cut down to the characters set, for a file that carries it; the whole font when that fails. */
  const fontForText = async (f, texts) => {
    try {
      const { subsetFont } = await import('../utils/hb');
      return await subsetFont(f.buffer, { unicodes: charactersSet(texts) });
    } catch (e) { console.warn('The whole font goes into the SVG', e); return f.buffer; }
  };
  const buildSvg = async (canvasId) => {
    const { w, h } = canvasSize(canvasId);
    const outline = svgExportType === 'outline';
    svgNoteRef.current = '';
    let body = '';
    let css = '';
    const layers = layersFor(canvasId, true);
    const blocks = layers.map(({ f }) => (f ? blockFor(f) : null));
    const tops = layerTops(blocks, h);
    for (const [layerIndex, { f, color, opacity }] of layers.entries()) {
      if (!f) continue;
      const coords = coordsOf(f);
      const { rows, baselines } = blocks[layerIndex];
      const top = tops[layerIndex];
      const fill = `fill="${escapeXml(color)}" fill-opacity="${opacity}"`;
      rows.forEach((row, i) => {
        if (row.label) {
          const y = top + baselines[i];
          body += `<text x="${sidePad}" y="${y}" font-family="IBM Plex Sans, system-ui, sans-serif" font-size="11px" fill="${escapeXml(color)}" fill-opacity="${opacity * 0.55}">${escapeXml(row.label)}</text>`;
        }
      });
      if (outline) {
        // Outlines honour every variation axis, feature choice and the letter spacing
        const parts = [];
        rows.forEach((row, i) => {
          if (!row.text) return;
          const y = top + baselines[i];
          if (shaper) {
            const layout = shapedLine(f, row.text, row.size, row.rtl);
            const x0 = startX(layout.width, w);
            if (!colorFonts.has(f.id)) { parts.push(shaper.mod.linePathData(shaper.hb, f.buffer, layout, { fontSize: row.size, coords, x: x0, baselineY: y })); return; }
            if (!f.color) svgNoteRef.current = NO_PICTURES_NOTE; else if (hasFlatColors(f)) svgNoteRef.current = FLAT_NOTE;
            const group = colourLine(f, coords, layout, { size: row.size, x: x0, y, fill });
            body += opacity < 1 ? `<g opacity="${opacity}">${group.replaceAll(fill, `fill="${escapeXml(color)}"`)}</g>` : group;
          } else {
            // HarfBuzz didn't load: opentype.js outlines, with its own shaping and width, and no feature
            // choices, spacing or colours
            svgNoteRef.current = UNSHAPED_NOTE;
            const left = sidePad + gutter;
            const right = w - sidePad;
            const anchor = align === 'center' ? (left + right) / 2 : align === 'right' ? right : left;
            parts.push(textToPath(f.fontObj, row.text, row.size, anchor, y, align, coords).d);
          }
        });
        if (parts.length) body += `<path d="${parts.join('')}" ${fill}/>`;
      } else {
        const at = cssCoords(f.fontObj, coords);
        const family = familyFor(f);
        const data = await fontForText(f, rows.map(r => r.text));
        const format = fontFormatFromBuffer(data);
        const desc = faceDescriptors(f);
        const descCss = `${desc.weight ? `font-weight:${desc.weight};` : ''}${desc.stretch ? `font-stretch:${desc.stretch};` : ''}`;
        css += `@font-face{font-family:'${family}';src:url('data:${format.mime};base64,${arrayBufferToBase64(data)}') format('${format.css}');${descCss}}`;
        rows.forEach((row, i) => {
          if (!row.text) return;
          const y = top + baselines[i];
          const { ls, body: words, after } = spacedMarkup(row.text, row.rtl, spacingPx(row.size));
          const ws = wordPx(row.size);
          const featCss = featureCss(features, featureSets[f.id] || new Set(), !!ls);
          const style = [
            at ? `font-variation-settings:${Object.entries(at).map(([k, v]) => `'${k}' ${v}`).join(',')}` : '',
            featCss ? `font-feature-settings:${featCss}` : '',
            ls ? `letter-spacing:${+ls.toFixed(3)}px` : '',
            ws ? `word-spacing:${+ws.toFixed(3)}px` : '',
          ].filter(Boolean).join(';');
          const x = spacedTextX(align, sidePad + gutter, w - sidePad, after);
          body += `<text${style ? ` style="${escapeXml(style)}"` : ''} x="${+x.toFixed(2)}" y="${+y.toFixed(2)}" font-family="'${family}', '${NOTDEF_FAMILY}'" font-size="${row.size}px" ${fill} text-anchor="${textAnchorFor(align, row.rtl)}"${row.rtl ? ' direction="rtl"' : ''}${language ? ` xml:lang="${escapeXml(language)}"` : ''} xml:space="preserve">${words}</text>`;
        });
      }
    }

    if (css && lacksChars(canvasId)) css += `@font-face{font-family:'${NOTDEF_FAMILY}';src:url('data:font/otf;base64,${arrayBufferToBase64(notdefFont())}') format('opentype');}`;
    const defs = css ? `<defs><style>${css}</style></defs>` : '';
    const bg = exportTransparent ? '' : `<rect width="100%" height="100%" fill="${backgroundFor(layers)}"/>`;
    return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg">${defs}${bg}${body}</svg>`;
  };

  const fileLabel = (f) => {
    if (!f) return 'Overlay';
    const coords = coordsOf(f);
    return coords ? `${f.name} ${Object.entries(coords).map(([k, v]) => `${k}${+v.toFixed(2)}`).join(' ')}` : f.name;
  };

  // Makes the PNG of one canvas, at the chosen scale or the largest one the browser can make
  const makePng = async (canvasId) => {
    const layers = layersFor(canvasId, true);
    // Without HarfBuzz, the PNG must show the exact instance, not one still being made
    await Promise.allSettled(layers.filter(l => l.f && drawnByBrowser(l.f) && needsInstance(coordsOf(l.f))).map(l => ensureInstanceFace(l.f, coordsOf(l.f))));
    // Measured now, with the instance that is drawn (the preview may still show the one before)
    const listFont = canvasId === 'overlay' ? null : fontList[Number(canvasId.split('-')[1])];
    const { w, h } = effectiveFitMode === 'none' ? { w: manualCanvasW, h: manualCanvasH }
      : effectiveFitMode === 'separate' && listFont ? sizeFor(listFont, true) : measureFit(true);
    // Browsers can't make an image past a certain size: use the largest scale that works
    const scale = safeCanvasScale(w, h, pngScale);
    const shown = Math.round(scale * 100) / 100;
    const off = document.createElement('canvas');
    paint(off, w, h, layers, scale, true);
    const blob = await new Promise(resolve => off.toBlob(resolve, 'image/png'));
    return { blob, shown };
  };

  const handleDownload = async (canvasId, label, format) => {
    if (!canvasRefs.current[canvasId]) return;
    const safeName = sanitizeFileName(`${label} - type test`);
    if (format === 'png') {
      try {
        const { blob, shown } = await makePng(canvasId);
        if (!blob) { toast.error('Could not create the PNG (image too large?). Try a smaller scale.'); return; }
        if (shown < pngScale) toast(`The image is too large for ${pngScale}x, so it is saved at ${shown}x.`);
        saveAs(blob, `${safeName}${shown !== 1 ? ` @${shown}x` : ''}.png`);
      } catch (e) {
        console.error(e);
        toast.error('PNG export failed. Try a smaller scale.');
      }
      return;
    }
    try {
      const svg = await buildSvg(canvasId);
      saveAs(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), `${safeName}${svgExportType === 'outline' ? ' (outlines)' : ''}.svg`);
      if (svgExportType === 'outline' && svgNoteRef.current) toast(svgNoteRef.current, { duration: 6000 });
    } catch (e) {
      console.error(e);
      toast.error('SVG export failed.');
    }
  };

  // Every canvas on the page (each shown font, or the overlay) in one ZIP file
  const shownCanvases = () => (viewMode === 'overlay'
    ? (selectedFonts.size > 0 ? [['overlay', 'Overlay comparison']] : [])
    : fontList.map((f, idx) => [`list-${idx}`, `${fileLabel(f)}${isWaterfall ? ' waterfall' : ''}`]).filter(([id], idx) => selectedFonts.has(idx) && canvasRefs.current[id]));
  const handleDownloadAll = async () => {
    const items = shownCanvases();
    if (items.length === 0 || zipping) return;
    setZipping(true);
    const busy = toast.loading('Making the ZIP file…');
    try {
      const { default: JSZip } = await import('jszip');
      const zip = new JSZip();
      const used = new Set();
      const unique = (name) => { let n = name; let i = 2; while (used.has(n.toLowerCase())) n = name.replace(/(\.[a-z]+)$/i, ` (${i++})$1`); used.add(n.toLowerCase()); return n; };
      let smaller = false;
      let note = '';
      for (const [id, label] of items) {
        const safeName = sanitizeFileName(`${label} - type test`);
        if (allFormat !== 'svg') {
          const { blob, shown } = await makePng(id);
          if (!blob) throw new Error('png');
          if (shown < pngScale) smaller = true;
          zip.file(unique(`${safeName}${shown !== 1 ? ` @${shown}x` : ''}.png`), blob);
        }
        if (allFormat !== 'png') {
          zip.file(unique(`${safeName}${svgExportType === 'outline' ? ' (outlines)' : ''}.svg`), await buildSvg(id));
          if (svgExportType === 'outline') note ||= svgNoteRef.current;
        }
      }
      const blob = await zip.generateAsync({ type: 'blob' });
      saveAs(blob, `${sanitizeFileName(viewMode === 'overlay' ? 'Overlay comparison' : fontList.length === 1 ? fileLabel(fontList[0]) : 'Fonts')} - type test.zip`);
      toast.success(`Saved ${items.length === 1 ? 'the canvas' : `${items.length} canvases`} in one ZIP file.`, { id: busy });
      if (smaller) toast('Some images were too large for the chosen scale, so they are saved smaller.');
      if (note) toast(note, { duration: 6000 });
    } catch (e) {
      console.error(e);
      toast.error('Could not make the ZIP file. Try a smaller PNG scale.', { id: busy });
    } finally {
      setZipping(false);
    }
  };

  const segBtn = (active) => active ? 'bg-white dark:bg-gray-700 shadow-sm text-brand-700 dark:text-brand-300' : 'text-gray-600 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200';
  const fieldLabel = 'text-xs font-medium text-gray-600 dark:text-gray-300';
  const sectionLabel = 'text-[11px] font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide';
  const fieldCls = 'w-full px-2 py-1.5 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg text-xs text-gray-800 dark:text-gray-100 outline-none focus:border-brand-400 disabled:opacity-50';
  const checkRow = 'flex items-center gap-2 cursor-pointer text-xs text-gray-600 dark:text-gray-300';
  const checkCls = 'rounded text-brand-600 dark:text-brand-400 focus:ring-brand-500';
  // Only choices that differ from the default and that a loaded font has
  const changedFeatures = allFeatures.filter(({ tag }) => features[tag] !== undefined && !!features[tag] !== featureOn(tag, {})).length;
  const canvasStyle = fitPreview ? { maxWidth: '100%', height: 'auto' } : undefined;
  const wrapsToPage = effectiveFitMode === 'page';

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
          className={`max-w-full flex items-center gap-1.5 px-2 py-1 rounded-md border text-[11px] transition-colors ${on ? 'bg-brand-50 border-brand-200 text-brand-800 dark:bg-brand-900/30 dark:border-brand-700 dark:text-brand-200' : 'bg-white border-gray-200 text-gray-500 hover:border-gray-300 dark:bg-gray-800 dark:border-gray-700 dark:text-gray-400'}`}>
          <span className="font-semibold">{tag}</span>
          {label !== tag && <span className="truncate">{label}</span>}
          {partly && <span className="text-[9px] opacity-70">{count}/{fontList.length}</span>}
        </button>
      );
    };
    const optional = allFeatures.filter(x => !isShapingFeature(x.tag));
    const shaping = allFeatures.filter(x => isShapingFeature(x.tag));
    return (
      <div className="space-y-2">
        {fontList.some(f => colorFonts.has(f.id)) && <p className="text-[11px] text-amber-700 dark:text-amber-300">Colour fonts are drawn by the browser, so these choices show for them only in SVG downloads.</p>}
        {optional.length > 0 ? <div className="flex flex-wrap gap-1.5">{optional.map(chip)}</div> : <p className="text-xs text-gray-500 dark:text-gray-400">No optional features: only the ones the script needs.</p>}
        {shaping.length > 0 && (
          <div>
            <button type="button" onClick={() => setShowShapingFeatures(v => !v)} aria-expanded={showShapingFeatures} className="flex items-center gap-1 text-[11px] text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200">
              <ChevronDown size={12} className={`transition-transform ${showShapingFeatures ? 'rotate-180' : ''}`} /> Script shaping ({shaping.length}), for checking the font
            </button>
            {showShapingFeatures && <div className="flex flex-wrap gap-1.5 mt-2">{shaping.map(chip)}</div>}
          </div>
        )}
      </div>
    );
  })();

  // The settings live in the sidebar, like the glyph settings, so the page keeps its room for the text
  const variableFonts = fontList.filter(f => isVariableFont(f.fontObj));

  const settingsPanel = (
    <>
      <Section id="tt-text" title="Text" icon={Type} dense>
        {isWaterfall ? (
          <div className="space-y-1.5">
            <label htmlFor="tt-sizes" className={fieldLabel}>Sizes (px)</label>
            <input id="tt-sizes" type="text" inputMode="decimal" value={waterfallSizes} onChange={(e) => setWaterfallSizes(e.target.value)} placeholder="12, 16, 24, 32, 48, 72" className={fieldCls} title="Separate with commas, up to 20 sizes" />
            {unusedSizes(waterfallSizes) > 0 && <p className="text-[11px] text-amber-700 dark:text-amber-300">Only numbers from 1 to 2000 are used, and the first 20 of them.</p>}
            <label className={checkRow}><input type="checkbox" checked={waterfallLabels} onChange={(e) => setWaterfallLabels(e.target.checked)} className={checkCls} /> Show each size</label>
          </div>
        ) : (
          <SliderControl label="Size" value={fontSize} min={8} max={300} typedMin={1} typedMax={2000} step={1} onChange={setFontSize} unit="px" />
        )}
        <SliderControl label="Line height" value={lineHeight} min={0.8} max={3} typedMin={0.1} typedMax={10} step={0.05} onChange={setLineHeight} unit="×" />
        <SliderControl label="Letter spacing" value={letterSpacing} min={-20} max={100} typedMin={-100} typedMax={500} step={1} onChange={setLetterSpacing} unit="%" />
        {joinedOnly && <p className="text-[11px] text-gray-500 dark:text-gray-400">Letter spacing is not used here: the letters of this script join, and a gap would tear its words apart.</p>}
        <SliderControl label="Word spacing" value={wordSpacing} min={-20} max={200} typedMin={-100} typedMax={1000} step={1} onChange={setWordSpacing} unit="%" />
        <div className="space-y-1.5">
          <span className={fieldLabel}>Alignment</span>
          <Segmented size="xs" ariaLabel="Alignment" value={align} onChange={setAlign} options={[
            { value: 'left', label: 'Left', icon: AlignLeft, title: 'Align left' },
            { value: 'center', label: 'Centre', icon: AlignCenter, title: 'Align to the centre' },
            { value: 'right', label: 'Right', icon: AlignRight, title: 'Align right' },
          ]} />
        </div>
        <div className="space-y-1.5">
          <span className={fieldLabel}>Case</span>
          <Segmented size="xs" ariaLabel="Case" value={textCase} onChange={setTextCase} options={[
            { value: 'none', label: 'Aa', title: 'As typed' },
            { value: 'upper', label: 'AB', title: 'All capitals' },
            { value: 'lower', label: 'ab', title: 'All lowercase' },
            { value: 'title', label: 'Ab Cd', title: 'Capital at the start of each word' },
          ]} />
        </div>
        <label className="flex items-center justify-between gap-3" title="The font's forms for this language (for example Serbian Cyrillic, Turkish i, Assamese or Bangla)">
          <span className={fieldLabel}>Language</span>
          <select value={language} onChange={(e) => setLanguage(e.target.value)} className="min-w-0 max-w-[60%] text-xs h-7 pl-2 pr-6 rounded-md bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 outline-none cursor-pointer">
            {TESTER_LANGUAGES.map(([tag, name]) => <option key={tag} value={tag}>{name}</option>)}
          </select>
        </label>
        {viewMode !== 'overlay' && (
          <div className="flex items-center justify-between gap-2">
            <span className={fieldLabel}>Colour</span>
            <div className="flex items-center gap-2">
              {textColor && <button type="button" onClick={() => setTextColor(null)} className="text-[11px] text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200" title="Black in the light theme, white in the dark one">Auto</button>}
              <input type="color" aria-label="Text colour" value={isHexColor(effectiveTextColor) ? effectiveTextColor.toLowerCase() : '#000000'} onChange={(e) => setTextColor(e.target.value)} className="h-7 w-10 rounded-md cursor-pointer border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-0.5" />
            </div>
          </div>
        )}
      </Section>

      <Section id="tt-canvas" title="Canvas" icon={Frame}>
        <div className="space-y-1.5">
          <span className={fieldLabel}>Size</span>
          <div className="grid grid-cols-2 gap-1 bg-gray-100 dark:bg-gray-800 p-0.5 rounded-lg [&>*:last-child:nth-child(odd)]:col-span-2" role="group" aria-label="Canvas size">
            {[
              ['page', 'Page width', 'As wide as the page; long lines wrap'],
              ['together', 'Fit largest', 'Fit the text of the largest selected font; every canvas the same size'],
              ...(viewMode !== 'overlay' ? [['separate', 'Fit each', "Fit each font's text on its own"]] : []),
              ['wrap', 'Set width', 'Set the width; long lines wrap and the height fits'],
              ['none', 'Manual', 'Set the width and height yourself'],
            ].map(([value, label, title]) => (
              <button key={value} type="button" aria-pressed={effectiveFitMode === value} title={title} onClick={() => setFitMode(value)} className={`px-2 py-1 text-[11px] font-medium rounded-md ${segBtn(effectiveFitMode === value)}`}>{label}</button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1"><span className={fieldLabel}>Width</span>
            <ClampedNumberInput min={1} max={16000} disabled={effectiveFitMode !== 'none' && effectiveFitMode !== 'wrap'} value={effectiveFitMode === 'none' || effectiveFitMode === 'wrap' ? manualCanvasW : (effectiveFitMode === 'separate' ? '' : fitSize.w)} onChange={setManualCanvasW} className={fieldCls} placeholder="Auto" aria-label="Canvas width" />
          </label>
          <label className="space-y-1"><span className={fieldLabel}>Height</span>
            <ClampedNumberInput min={1} max={16000} disabled={effectiveFitMode !== 'none'} value={effectiveFitMode === 'none' ? manualCanvasH : (effectiveFitMode === 'separate' ? '' : fitSize.h)} onChange={setManualCanvasH} className={fieldCls} placeholder="Auto" aria-label="Canvas height" />
          </label>
        </div>
        <SliderControl label="Side padding" value={padH} min={0} max={200} typedMax={2000} step={5} onChange={setPadH} unit="px" />
        <SliderControl label="Top & bottom padding" value={padV} min={0} max={200} typedMax={2000} step={5} onChange={setPadV} unit="px" />
        <div className="flex items-center justify-between gap-2">
          <span className={fieldLabel}>Background</span>
          <div className="flex items-center gap-2">
            <Segmented size="xs" ariaLabel="Background" value={exportTransparent ? 'none' : 'colour'} onChange={(v) => setExportTransparent(v === 'none')} options={[
              { value: 'none', label: 'None', title: 'Transparent, in the preview and in downloads' },
              { value: 'colour', label: 'Colour', title: 'A solid background, in the preview and in downloads' },
            ]} />
            {!exportTransparent && (
              <input type="color" aria-label="Background colour" value={(bgColor || backgroundFor(layersFor(viewMode === 'overlay' ? 'overlay' : 'list-0'))).toLowerCase()} onChange={(e) => setBgColor(e.target.value)} className="h-7 w-10 rounded-md cursor-pointer border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-0.5" />
            )}
          </div>
        </div>
        {!exportTransparent && bgColor && (
          <button type="button" onClick={() => setBgColor(null)} className="-mt-2 ml-auto block text-[11px] text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200" title="White, or black behind light text">Automatic background</button>
        )}
        <label className={checkRow} title="Ascender, cap height, x-height, baseline and descender. They show in the preview only, not in downloads.">
          <input type="checkbox" checked={showGuides} onChange={(e) => setShowGuides(e.target.checked)} className={checkCls} /> Metric lines (preview only)
        </label>
        {!wrapsToPage && (
          <label className={checkRow} title="Shrink wide previews to the width of the page instead of scrolling sideways">
            <input type="checkbox" checked={fitPreview} onChange={(e) => setFitPreview(e.target.checked)} className={checkCls} /> Shrink wide previews to the page
          </label>
        )}
      </Section>

      {variableFonts.length > 0 && onVariationChange && (
        <Section id="tt-axes" title="Variable axes" icon={SlidersHorizontal} dense>
          {variableFonts.map(f => {
            const axes = getVariationAxes(f.fontObj);
            const coords = variations[f.id] || getDefaultCoords(f.fontObj);
            const named = getNamedInstances(f.fontObj);
            const current = named.find(n => Object.entries(n.coordinates).every(([k, v]) => Math.abs((coords[k] ?? v) - v) < 1e-6));
            return (
              <div key={f.id} className="space-y-2">
                {variableFonts.length > 1 && <div className="text-[11px] font-semibold text-gray-700 dark:text-gray-200 truncate" title={f.name}>{f.name}</div>}
                {named.length > 0 && (
                  <select aria-label={`${f.name} instance`} value={current ? current.index : ''} onChange={(e) => { const n = named.find(x => String(x.index) === e.target.value); if (n) onVariationChange(f.id, { ...getDefaultCoords(f.fontObj), ...n.coordinates }); }} className="w-full text-xs h-7 pl-2 pr-6 rounded-md bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 focus:outline-none focus:ring-2 focus:ring-brand-500">
                    {!current && <option value="">Custom</option>}
                    {named.map(n => <option key={n.index} value={n.index}>{n.name}</option>)}
                  </select>
                )}
                {axes.map(axis => {
                  return (
                    <SliderControl key={axis.tag}
                      ariaLabel={`${f.name} ${axis.name?.en || axis.tag} (${axis.tag})`}
                      label={<span>{axis.name?.en || axis.tag} <span className="tabular-nums text-gray-500 dark:text-gray-400">{axis.tag}</span></span>}
                      value={coords[axis.tag] ?? axis.defaultValue}
                      min={axis.minValue} max={axis.maxValue} step={axisStep(axis)}
                      onChange={(v) => onVariationChange(f.id, { ...coords, [axis.tag]: axisValue(axis, v) })} />
                  );
                })}
              </div>
            );
          })}
        </Section>
      )}

      <Section id="tt-otf" title="OpenType features" icon={Sparkles} defaultOpen={false} badge={changedFeatures > 0 ? changedFeatures : null}
        action={changedFeatures > 0 ? <button type="button" onClick={() => setFeatures({})} title="Back to each font's own defaults" className="flex items-center gap-1 text-[11px] px-1.5 py-0.5 rounded text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800"><RotateCcw size={11} /> Defaults</button> : null}>
        {featureChips}
      </Section>

    </>
  );

  // Download options live in the Type Tester's own Export tab
  // Counted from what is shown, not from the canvases, which exist only after this render
  const canvasCount = !isReady ? 0 : viewMode === 'overlay' ? (selectedFonts.size > 0 ? 1 : 0) : fontList.filter((_, idx) => selectedFonts.has(idx)).length;
  const exportPanel = (
    <>
      <Section id="tt-export" title="File format" icon={Download}>
        <div className="space-y-1.5">
          <span className={fieldLabel}>PNG scale</span>
          <Segmented size="xs" ariaLabel="PNG scale" value={pngScale} onChange={setPngScale} options={[1, 2, 3, 4, 8].map(v => ({ value: v, label: `${v}x` }))} />
        </div>
        <div className="space-y-1.5">
          <span className={fieldLabel}>SVG as</span>
          <Segmented size="xs" ariaLabel="SVG type" value={svgExportType} onChange={setSvgExportType} options={[
            { value: 'text', label: 'Text', icon: Type, title: 'Live text with the font embedded' },
            { value: 'outline', label: 'Outlines', icon: SplinePointer, title: 'Outlines: the sample text needs no font (size labels stay as text)' },
          ]} />
          {svgExportType === 'outline' && (shaperFailed || fontList.some(f => colorFonts.has(f.id) && colorNote(f))) && <p className="text-[11px] text-amber-700 dark:text-amber-400 leading-relaxed">{shaperFailed ? UNSHAPED_NOTE : fontList.some(f => colorFonts.has(f.id) && !f.color) ? NO_PICTURES_NOTE : FLAT_NOTE}</p>}
        </div>
      </Section>

      <Section id="tt-all" title="Download all" icon={Archive}>
        <div className="space-y-1.5">
          <span className={fieldLabel}>Files</span>
          <Segmented size="xs" ariaLabel="Download format" value={allFormat} onChange={setAllFormat} options={[{ value: 'png', label: 'PNG' }, { value: 'svg', label: 'SVG' }, { value: 'both', label: 'SVG + PNG' }]} />
        </div>
        <Button className="w-full" onClick={handleDownloadAll} disabled={canvasCount === 0 || zipping}>
          <Archive size={14} /> {zipping ? 'Making the ZIP…' : canvasCount > 0 ? `Download ${canvasCount === 1 ? 'the canvas' : `${canvasCount} canvases`} as ZIP` : 'Nothing to download yet'}
        </Button>
      </Section>
    </>
  );

  const canvasText = shownText.length > 300 ? `${shownText.slice(0, 300)}…` : shownText;

  return (
    <div ref={pageRef} className="space-y-4 pb-24">
      {settingsSlot && createPortal(settingsPanel, settingsSlot)}
      {exportSlot && createPortal(exportPanel, exportSlot)}

      <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm focus-within:border-brand-300 dark:focus-within:border-brand-700 transition-colors">
        <textarea
          ref={textRef}
          id="tt-text"
          aria-label="Text to test"
          dir="auto"
          rows={1}
          value={text}
          onChange={(e) => { setText(e.target.value); setPangramKey('custom'); }}
          className="block w-full px-4 pt-3 pb-2 bg-transparent outline-none text-base sm:text-lg leading-snug text-gray-900 dark:text-gray-100 resize-none overflow-y-auto custom-scrollbar max-h-64 rounded-t-xl"
          placeholder="Type here to test fonts… (Enter = new line)"
        />
        {textCut && <p role="status" className="px-4 pb-2 text-[11px] text-amber-700 dark:text-amber-300">Only the first {MAX_TEXT.toLocaleString()} characters are kept.</p>}
        <div className="flex items-center gap-2 flex-wrap px-3 py-2 border-t border-gray-100 dark:border-gray-800">
          <select
            aria-label="Sample text"
            value={pangramKey === 'font' && !fontList.length ? 'custom' : pangramKey}
            onChange={(e) => { const k = e.target.value; setPangramKey(k); const sample = k === 'font' ? fontSample((mainFont || fontList[0]).fontObj) : PANGRAMS[k] || SCRIPT_BY_ID[k.replace(/^script:/, '')]?.sample; if (sample) setText(sample); }}
            className="text-xs h-8 pl-2 pr-7 rounded-lg bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 outline-none cursor-pointer"
          >
            <option value="custom" disabled>Your text</option>
            {fontList.length > 0 && <option value="font">The font’s own script</option>}
            <option value="english">English pangram</option>
            <option value="bengali">Bangla (Bengali) pangram</option>
            <option value="bengali_complex">Bengali script conjuncts</option>
            <option value="numbers">Numbers</option>
            <option value="symbols">Symbols</option>
            <optgroup label="Other scripts">
              {SCRIPTS.filter(sc => sc.sample && sc.id !== 'Beng').map(sc => <option key={sc.id} value={`script:${sc.id}`}>{sc.name}</option>)}
            </optgroup>
          </select>
          <button type="button" onClick={resetSettings} title="Put the text and every setting back to the defaults" className="h-8 flex items-center gap-1 text-xs px-2 rounded-lg text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 hover:text-gray-700 dark:hover:text-gray-200"><RotateCcw size={12} /> Reset</button>
          <div className="w-full min-[560px]:w-auto min-[560px]:ml-auto flex items-center gap-2">
            <div className="flex-1 min-[560px]:flex-none flex bg-gray-100 dark:bg-gray-800 p-0.5 rounded-lg" role="group" aria-label="View">
              {[['list', 'List', AlignLeft, 'Each font on its own'], ['overlay', 'Overlay', Layers, 'Fonts on top of each other'], ['waterfall', 'Waterfall', BarChart3, 'The text at several sizes']].map(([value, label, icon, title]) => {
                const ViewIcon = icon;
                return <button key={value} type="button" title={title} aria-pressed={viewMode === value} onClick={() => setViewMode(value)} className={`h-7 flex-1 min-[560px]:flex-none flex items-center justify-center gap-1.5 px-2 rounded-md text-xs font-medium ${segBtn(viewMode === value)}`}><ViewIcon size={13} /> <span className="hidden min-[360px]:inline">{label}</span></button>;
              })}
            </div>
            {!settingsSlot && !exportSlot && onShowSettings && (
              <button type="button" onClick={onShowSettings} title="Size, spacing, features, canvas and download options" className="h-8 flex items-center gap-1.5 px-2.5 rounded-lg text-xs font-medium border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700">
                <SlidersHorizontal size={13} /> Settings{changedFeatures > 0 && <span className="min-w-[1.1rem] px-1 rounded-full bg-brand-600 text-onpress text-[10px] leading-4 text-center">{changedFeatures}</span>}
              </button>
            )}
          </div>
        </div>
      </div>

      {fontList.length === 0 ? (
        <label className="mt-4 flex flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-gray-300 dark:border-gray-700 hover:border-brand-400 dark:hover:border-brand-600 bg-white/70 dark:bg-gray-900/60 px-4 py-10 text-center cursor-pointer has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-500">
          <TextCursorInput size={28} className="text-brand-600 dark:text-brand-400" />
          <span className="text-base font-semibold text-gray-900 dark:text-white">Open a font to see your text in it</span>
          <span className="text-xs text-gray-500 dark:text-gray-400">Type or pick a sample above and set it up in the side panel; every open font shows here, one under another or on top of each other.</span>
          <span className="mt-2 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-brand-600 text-onpress text-sm font-semibold hover:bg-press/85"><FolderOpen size={16} /> Open fonts</span>
          {onOpenFonts && <input type="file" className="sr-only" accept=".ttf,.otf,.woff,.woff2,.ttc,.otc" multiple onChange={onOpenFonts} />}
        </label>
      ) : !isReady && <div className="text-center py-10 text-gray-500 dark:text-gray-400 animate-pulse">Loading fonts…</div>}

      {isReady && viewMode !== 'overlay' && fontList.map((f, idx) => (
        <div key={f.id} className={`border rounded-xl overflow-hidden ${selectedFonts.has(idx) ? 'border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900' : 'border-gray-100 dark:border-gray-800 bg-gray-50 dark:bg-gray-900 opacity-60'}`}>
          <div className="px-3 py-1.5 border-b border-gray-100 dark:border-gray-800 flex justify-between items-center flex-wrap gap-x-3 gap-y-1">
            <button type="button" className="tap-more flex items-center gap-2 min-w-0 flex-1 text-left" onClick={() => toggleFontSelection(idx)} aria-pressed={selectedFonts.has(idx)} title={selectedFonts.has(idx) ? 'Hide this font' : 'Show this font'}>
              <span className={selectedFonts.has(idx) ? "text-brand-600 dark:text-brand-400" : "text-gray-300 hover:text-gray-500 dark:text-gray-600 dark:hover:text-gray-400"}>
                {selectedFonts.has(idx) ? <CheckSquare size={16} /> : <Square size={16} />}
              </span>
              <span className="font-semibold text-sm text-gray-800 dark:text-gray-200 select-none truncate">{f.name}</span>
              {coordsOf(f) && <span className="text-[10px] tabular-nums text-brand-600 dark:text-brand-300 bg-brand-50 dark:bg-brand-950/40 px-1.5 py-0.5 rounded">{Object.entries(coordsOf(f)).map(([k, v]) => `${k} ${+v.toFixed(2)}`).join(' · ')}</span>}
            </button>
            {missingByFont[f.id]?.length > 0 && (
              <span className="order-last basis-full sm:basis-auto sm:order-none flex items-center gap-1 min-w-0 text-[11px] text-amber-700 dark:text-amber-300" title={`Not in this font: ${missingByFont[f.id].join(' ')}`}>
                <AlertTriangle size={12} className="shrink-0" />
                <span className="truncate">{missingByFont[f.id].length} missing: {missingByFont[f.id].slice(0, 12).join(' ')}{missingByFont[f.id].length > 12 ? ' …' : ''}</span>
              </span>
            )}
            <div className="flex gap-1.5">
              <Button variant="outline" size="xs" disabled={!selectedFonts.has(idx)} onClick={() => handleDownload(`list-${idx}`, `${fileLabel(f)}${isWaterfall ? ' waterfall' : ''}`, 'png')} title={`Download PNG (${pngScale}x)`}><Download size={12} /> PNG</Button>
              <Button variant="outline" size="xs" disabled={!selectedFonts.has(idx)} onClick={() => handleDownload(`list-${idx}`, `${fileLabel(f)}${isWaterfall ? ' waterfall' : ''}`, 'svg')} title="Download SVG"><Download size={12} /> SVG</Button>
            </div>
          </div>
          {/* A hidden font keeps only its title row, so it can be shown again */}
          <div className={`p-3 overflow-auto custom-scrollbar ${selectedFonts.has(idx) ? '' : 'hidden'}`} style={darkMode ? CHECKER_DARK : CHECKER_LIGHT}>
            <canvas ref={el => { canvasRefs.current[`list-${idx}`] = el; }} role="img" aria-label={`${f.name}: ${canvasText}`} className="block mx-auto outline outline-1 outline-dashed outline-gray-200 dark:outline-gray-600 bg-transparent" style={canvasStyle} />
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
              {fontList.length > 1 && <span className="text-[10px] text-gray-500 dark:text-gray-400 text-right">Drag to reorder; the top one is drawn on top</span>}
            </div>
            <div className="flex flex-col gap-1 max-h-44 overflow-y-auto pr-1 custom-scrollbar">
              {[...layerOrder].reverse().map((originalIndex) => {
                const f = fontList[originalIndex];
                const isSelected = selectedFonts.has(originalIndex);
                const style = fontStyles[originalIndex] || { color: '#000000', opacity: 1 };
                return (
                  <div
                    key={f.id}
                    draggable={fontList.length > 1 && !sliderHeld ? 'true' : 'false'}
                    onDragStart={(e) => handleLayerDragStart(e, originalIndex)}
                    onDragOver={(e) => handleLayerDragOver(e, originalIndex)}
                    onDrop={(e) => { if (draggedItem !== null) { e.preventDefault(); e.stopPropagation(); } }}
                    onDragEnd={() => setDraggedItem(null)}
                    className={`group flex items-center gap-2 sm:gap-3 px-2 py-1 rounded-lg border transition-all ${fontList.length > 1 ? 'cursor-move' : ''} select-none ${isSelected ? 'bg-gray-50 dark:bg-gray-950 border-gray-200 dark:border-gray-700' : 'bg-transparent border-transparent opacity-60 hover:opacity-100'} ${draggedItem === originalIndex ? 'opacity-50 ring-2 ring-brand-400' : ''}`}
                  >
                    {fontList.length > 1 && <GripVertical size={14} className="hidden sm:block shrink-0 text-gray-300 dark:text-gray-600 cursor-grab active:cursor-grabbing" />}
                    {fontList.length > 1 && <span className="hover-reveal flex flex-col max-sm:flex-row shrink-0">
                      <button type="button" onClick={() => moveLayer(originalIndex, 1)} disabled={layerOrder.indexOf(originalIndex) === layerOrder.length - 1} className="p-0.5 max-sm:p-1.5 rounded text-gray-500 hover:text-brand-600 dark:hover:text-brand-300 disabled:opacity-30" aria-label={`Move ${f.name} up`} title="Move up"><ChevronUp size={12} className="max-sm:w-5 max-sm:h-5" /></button>
                      <button type="button" onClick={() => moveLayer(originalIndex, -1)} disabled={layerOrder.indexOf(originalIndex) === 0} className="p-0.5 max-sm:p-1.5 rounded text-gray-500 hover:text-brand-600 dark:hover:text-brand-300 disabled:opacity-30" aria-label={`Move ${f.name} down`} title="Move down"><ChevronDown size={12} className="max-sm:w-5 max-sm:h-5" /></button>
                    </span>}
                    <input type="checkbox" aria-label={`Show ${f.name}`} checked={isSelected} onChange={() => toggleFontSelection(originalIndex)} className="shrink-0 h-4 w-4 cursor-pointer" />
                    <span className="text-xs font-semibold flex-1 min-w-0 truncate" title={f.name}>{f.name}
                      {isSelected && missingByFont[f.id]?.length > 0 && <span className="ml-2 font-normal text-[11px] text-amber-700 dark:text-amber-300" title={`Not in this font: ${missingByFont[f.id].join(' ')}`}><AlertTriangle size={11} className="inline -mt-0.5" /> {missingByFont[f.id].length} missing: {missingByFont[f.id].slice(0, 12).join(' ')}{missingByFont[f.id].length > 12 ? ' …' : ''}</span>}
                    </span>
                    <div className={`flex items-center gap-3 justify-end transition-opacity ${isSelected ? 'opacity-100' : 'opacity-20 pointer-events-none'}`}>
                      <div className="w-5 h-5 max-sm:w-8 max-sm:h-8 rounded-full overflow-hidden border border-gray-200 dark:border-gray-700 cursor-pointer relative">
                        <input type="color" aria-label={`${f.name} colour`} value={style.color.toLowerCase()} onChange={(e) => updateFontStyle(originalIndex, 'color', e.target.value)} className="absolute -top-2 -left-2 w-10 h-10 p-0 border-0 opacity-0 cursor-pointer" />
                        <div className="w-full h-full" style={{ backgroundColor: style.color }} />
                      </div>
                      <div className="w-20 flex items-center gap-1">
                        <SlidersHorizontal size={10} className="text-gray-500 dark:text-gray-400" />
                        <input type="range" aria-label={`${f.name} opacity`} min="0" max="1" step="0.1" value={style.opacity} onChange={(e) => updateFontStyle(originalIndex, 'opacity', parseFloat(e.target.value))} onPointerDown={() => setSliderHeld(true)} className="range-input" />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
          <div className="p-3 overflow-auto custom-scrollbar min-h-[160px]" style={darkMode ? CHECKER_DARK : CHECKER_LIGHT}>
            {selectedFonts.size > 0 ? (
              <canvas ref={el => { canvasRefs.current.overlay = el; }} role="img" aria-label={`${fontList.filter((_, i) => selectedFonts.has(i)).map(f => f.name).join(', ')}, on top of each other: ${canvasText}`} className="block mx-auto outline outline-1 outline-dashed outline-brand-300 bg-transparent" style={canvasStyle} />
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
