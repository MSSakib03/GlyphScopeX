import React, { useState, useEffect, useMemo, useRef } from 'react';
import { AlignLeft, AlignCenter, AlignRight, Layers, CheckSquare, Square, SlidersHorizontal, MousePointer2, SplinePointer, Type, GripVertical, Keyboard, Download, ChevronUp, ChevronDown, RotateCcw, Settings2 } from 'lucide-react';
import { saveAs } from 'file-saver';
import toast from 'react-hot-toast';
import { Button, SliderControl, ClampedNumberInput } from './UIComponents';
import { PANGRAMS, escapeXml, arrayBufferToBase64, fontFormatFromBuffer, sanitizeFileName, isHexColor, pathToD, isLightColor } from '../utils/utils';
import { registeredFaces, instanceFaces, dropInstance, forgetClosedFonts } from '../utils/testerFaces';
import { safeCanvasScale, wrapLines, loadTesterPrefs, saveTesterPrefs, TESTER_DEFAULTS } from '../utils/typeTester';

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

/** Size of a block of lines including padding. */
const measureLines = (cssFont, lines, fontSize, padH, padV, lineHeight = 1.3) => {
  const ctx = getMeasureCtx();
  ctx.font = cssFont;
  let width = 0;
  let ascent = 0;
  let descent = 0;
  lines.forEach(line => {
    const m = ctx.measureText(line || ' ');
    width = Math.max(width, m.width);
    ascent = Math.max(ascent, m.fontBoundingBoxAscent || m.actualBoundingBoxAscent || fontSize);
    descent = Math.max(descent, m.fontBoundingBoxDescent || m.actualBoundingBoxDescent || fontSize * 0.25);
  });
  return {
    w: Math.max(1, Math.ceil(width + padH * 2)),
    h: Math.max(1, Math.ceil((lines.length - 1) * fontSize * lineHeight + ascent + descent + padV * 2)),
  };
};

/** Vertical centre of each line, the block being centred in the canvas. */
const lineCenters = (count, h, fontSize, lineHeight) =>
  Array.from({ length: count }, (_, i) => h / 2 + (i - (count - 1) / 2) * fontSize * lineHeight);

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
  const [selectedFonts, setSelectedFonts] = useState(() => new Set(fontList.map((_, i) => i).filter(i => !layerMemory.hidden.has(fontList[i].id))));
  const [fontStyles, setFontStyles] = useState(() => Object.fromEntries(fontList.map((f, i) => [i, layerMemory.styles[f.id] || { color: getAutoColor(i), opacity: 0.7 }])));
  const [layerOrder, setLayerOrder] = useState(() => {
    const indexOf = new Map(fontList.map((f, i) => [f.id, i]));
    const kept = layerMemory.order.filter(id => indexOf.has(id)).map(id => indexOf.get(id));
    return [...kept, ...fontList.map((_, i) => i).filter(i => !kept.includes(i))];
  });
  // On phones the settings fold away under the text box, so the preview is in view while typing
  const [showSettings, setShowSettings] = useState(() => typeof window === 'undefined' || !window.matchMedia?.('(max-width: 767px)').matches);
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
    savedState = { text, pangramKey, fontSize, lineHeight, align, padH, padV, fitMode, manualCanvasW, manualCanvasH, textColor, viewMode, exportTransparent, svgExportType, pngScale };
    const t = setTimeout(() => saveTesterPrefs(savedState), 400);
    return () => clearTimeout(t);
  }, [text, pangramKey, fontSize, lineHeight, align, padH, padV, fitMode, manualCanvasW, manualCanvasH, textColor, viewMode, exportTransparent, svgExportType, pngScale]);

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

  // Static copies for instances the canvas can't show by itself (see ensureInstanceFace)
  const [instanceTick, setInstanceTick] = useState(0);
  useEffect(() => {
    let cancelled = false;
    // Wait until a slider stops for a moment: each copy re-builds the whole font
    const t = setTimeout(() => {
      fontList.forEach(f => {
        const coords = variations[f.id] || null;
        if (!needsInstance(coords)) { dropInstance(f.id); return; }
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
  }, [fontList, variations]);

  const wrapping = fitMode === 'wrap';
  /** The lines a font draws: as typed, or word-wrapped to the canvas width in Wrap mode. */
  const linesFor = (f, exact = false) => {
    if (!wrapping || !f) return splitLines(text);
    const ctx = getMeasureCtx();
    ctx.font = cssFontFor(f, variations[f.id], fontSize, exact);
    return wrapLines(text, manualCanvasW - padH * 2, (str) => ctx.measureText(str).width);
  };
  const measureFont = (f, exact = false) => measureLines(cssFontFor(f, variations[f.id], fontSize, exact), linesFor(f, exact), fontSize, padH, padV, lineHeight);

  // Shared canvas size for "Fit largest" and "Wrap" (largest of the selected fonts)
  const measureFit = (exact = false) => {
    if (!isFontsReady || fontList.length === 0) return { w: manualCanvasW, h: manualCanvasH };
    const indices = selectedFonts.size === 0 ? fontList.map((_, i) => i) : Array.from(selectedFonts);
    let w = 1, h = 1;
    indices.forEach(i => {
      const dims = measureFont(fontList[i], exact);
      w = Math.max(w, dims.w);
      h = Math.max(h, dims.h);
    });
    return { w: wrapping ? manualCanvasW : w, h };
  };
  // instanceTick: measure again once a static instance has loaded (cssFontFor then names it)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const fitSize = useMemo(() => measureFit(), [isFontsReady, fontList, selectedFonts, text, fontSize, padH, padV, lineHeight, manualCanvasW, manualCanvasH, variations, instanceTick, wrapping]);

  const effectiveFitMode = viewMode === 'overlay' && fitMode === 'separate' ? 'together' : fitMode;
  const sharedW = effectiveFitMode === 'none' ? manualCanvasW : fitSize.w;
  const sharedH = effectiveFitMode === 'none' ? manualCanvasH : fitSize.h;

  const sizeFor = (f, exact = false) => (effectiveFitMode === 'separate' ? measureFont(f, exact) : { w: sharedW, h: sharedH });

  const layersFor = (canvasId) => (canvasId === 'overlay'
    ? layerOrder.filter(i => selectedFonts.has(i)).map(i => ({ f: fontList[i], color: (fontStyles[i] || {}).color || '#000000', opacity: (fontStyles[i] || {}).opacity ?? 1 }))
    : [{ f: fontList[Number(canvasId.split('-')[1])], color: effectiveTextColor, opacity: 1 }]);

  /** Background when it isn't transparent: white, or black when every layer's text is light (white text in dark mode). */
  const backgroundFor = (layers) => (layers.length && layers.every(l => isLightColor(l.color)) ? '#000000' : '#FFFFFF');

  /** Paint text layers into a canvas of w × h CSS pixels at the given pixel scale. */
  const paint = (canvas, w, h, layers, scale, exact = false) => {
    const pw = Math.max(1, Math.round(w * scale));
    const ph = Math.max(1, Math.round(h * scale));
    if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (!exportTransparent) { ctx.fillStyle = backgroundFor(layers); ctx.fillRect(0, 0, w, h); }
    const x = align === 'center' ? w / 2 : align === 'right' ? w - padH : padH;
    layers.forEach(({ f, color, opacity }) => {
      if (!f) return;
      const lines = linesFor(f, exact);
      const ys = lineCenters(lines.length, h, fontSize, lineHeight);
      ctx.save();
      ctx.globalAlpha = opacity;
      ctx.font = cssFontFor(f, variations[f.id], fontSize, exact);
      ctx.fillStyle = color;
      ctx.textBaseline = 'middle';
      ctx.textAlign = align;
      lines.forEach((line, i) => ctx.fillText(line, x, ys[i]));
      ctx.restore();
    });
  };

  // Draw the previews (at device pixel ratio, so they stay sharp on HiDPI screens)
  useEffect(() => {
    if (!isFontsReady) return undefined;
    const raf = requestAnimationFrame(() => {
      const dpr = Math.min(3, window.devicePixelRatio || 1);
      const show = (canvas, w, h, layers) => {
        // A canvas too big for the browser comes out blank (iPhone: above 16.7 million pixels)
        paint(canvas, w, h, layers, safeCanvasScale(w, h, dpr));
        canvas.style.width = `${w}px`;
        canvas.dataset.w = String(w);
        canvas.dataset.h = String(h);
      };
      if (viewMode === 'list') {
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
    const x = align === 'center' ? w / 2 : align === 'right' ? w - padH : padH;

    let body = '';
    let css = '';
    let hb = null;
    if (svgExportType === 'outline') {
      try { hb = await import('../utils/hb'); } catch (e) { console.warn('HarfBuzz unavailable, using basic layout', e); }
    }
    const layers = layersFor(canvasId);
    for (const { f, color, opacity } of layers) {
      if (!f) continue;
      const family = familyFor(f);
      const lines = linesFor(f);
      const ys = lineCenters(lines.length, h, fontSize, lineHeight);
      if (svgExportType === 'outline') {
        const font = f.fontObj;
        const scale = fontSize / font.unitsPerEm;
        // Match the canvas' "middle" baseline: centre of the em box
        const shift = ((font.ascender + font.descender) / 2) * scale;
        // Outlines honour every variation axis of the selected instance
        const parts = [];
        for (let i = 0; i < lines.length; i++) {
          if (!lines[i]) continue;
          let d = null;
          // HarfBuzz: full shaping (conjuncts, reph, mark positioning, kerning)
          if (hb) {
            try { d = (await hb.shapeToPath(f.buffer, lines[i], { fontSize, x, baselineY: ys[i] + shift, align, coords: coordsOf(f) })).d; }
            catch (e) { console.warn('HarfBuzz shaping failed', e); }
          }
          parts.push(d ?? textToPath(font, lines[i], fontSize, x, ys[i] + shift, align, coordsOf(f)).d);
        }
        const d = parts.join('');
        body += `<path d="${d}" fill="${escapeXml(color)}" fill-opacity="${opacity}"/>`;
      } else {
        const format = fontFormatFromBuffer(f.buffer);
        const desc = faceDescriptors(f);
        const coords = coordsOf(f);
        const descCss = `${desc.weight ? `font-weight:${desc.weight};` : ''}${desc.stretch ? `font-stretch:${desc.stretch};` : ''}`;
        const varStyle = coords ? ` style="font-variation-settings:${escapeXml(Object.entries(coords).map(([k, v]) => `'${k}' ${v}`).join(','))}"` : '';
        css += `@font-face{font-family:'${family}';src:url('data:${format.mime};base64,${arrayBufferToBase64(f.buffer)}') format('${format.css}');${descCss}}`;
        lines.forEach((line, i) => {
          body += `<text${varStyle} x="${x}" y="${ys[i]}" font-family="'${family}'" font-size="${fontSize}px" fill="${escapeXml(color)}" fill-opacity="${opacity}" text-anchor="${textAnchorFor(align)}" dominant-baseline="central" xml:space="preserve">${escapeXml(line)}</text>`;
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
      // The PNG must show the exact instance, not one still being made
      await Promise.allSettled(layers.filter(l => l.f && needsInstance(coordsOf(l.f))).map(l => ensureInstanceFace(l.f, coordsOf(l.f))));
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

  const toggleBtn = (active) => active ? 'bg-white dark:bg-gray-700 shadow text-brand-700 dark:text-brand-300' : 'text-gray-600 dark:text-gray-300';

  return (
    <div className="p-0 sm:p-6 space-y-6 pb-32">
      <div className="bg-white dark:bg-gray-800 p-3 sm:p-5 rounded-2xl border border-gray-200 dark:border-gray-700 shadow-sm space-y-5">
        <div className="flex justify-between items-center gap-2 mb-2">
          <label htmlFor="tt-text" className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase flex items-center gap-1"><Keyboard size={12} /> Text</label>
          <div className="flex items-center gap-1.5">
          <button type="button" onClick={resetSettings} title="Put the text and every setting back to the defaults" className="flex items-center gap-1 text-xs px-2 py-1.5 rounded text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700 hover:text-gray-700 dark:hover:text-gray-200"><RotateCcw size={12} /> Reset</button>
          <select
            aria-label="Sample text"
            value={pangramKey}
            onChange={(e) => { setPangramKey(e.target.value); if (PANGRAMS[e.target.value]) setText(PANGRAMS[e.target.value]); }}
            className="text-xs p-1.5 rounded bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 outline-none cursor-pointer hover:bg-gray-100"
          >
            <option value="custom" disabled>Your text</option>
            <option value="english">English pangram</option>
            <option value="bengali">Bengali pangram</option>
            <option value="bengali_complex">Bengali conjuncts</option>
            <option value="numbers">Numbers</option>
            <option value="symbols">Symbols</option>
          </select>
          </div>
        </div>

        <textarea
          id="tt-text"
          value={text}
          onChange={(e) => { setText(e.target.value); setPangramKey('custom'); }}
          className="w-full p-4 rounded-xl bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 focus:ring-2 focus:ring-brand-500/30 focus:border-brand-400 outline-none text-xl min-h-[80px] resize-y font-sans"
          placeholder="Type here to test fonts… (Enter = new line)"
        />

        <button type="button" onClick={() => setShowSettings(v => !v)} aria-expanded={showSettings} aria-controls="tt-settings" className="md:hidden w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 text-sm font-semibold text-gray-700 dark:text-gray-200 bg-gray-50 dark:bg-gray-900">
          <span className="flex items-center gap-2"><Settings2 size={16} /> Size, canvas &amp; export</span>
          <ChevronDown size={16} className={`transition-transform ${showSettings ? 'rotate-180' : ''}`} />
        </button>

        <div id="tt-settings" className={`${showSettings ? 'block' : 'hidden'} md:block space-y-5`}>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-4 space-y-4 lg:border-r border-gray-100 dark:border-gray-700 lg:pr-4">
            <SliderControl label="Font size" value={fontSize} min={8} max={300} typedMin={1} typedMax={2000} step={1} onChange={setFontSize} unit="px" />
            <SliderControl label="Line height" value={lineHeight} min={0.8} max={3} typedMin={0.1} typedMax={10} step={0.05} onChange={setLineHeight} unit="×" />
            <div className="grid grid-cols-2 gap-2">
              <SliderControl label="Side padding" value={padH} min={0} max={200} typedMax={2000} step={5} onChange={setPadH} unit="px" />
              <SliderControl label="Top & bottom" value={padV} min={0} max={200} typedMax={2000} step={5} onChange={setPadV} unit="px" />
            </div>
          </div>

          <div className="lg:col-span-4 space-y-3 lg:border-r border-gray-100 dark:border-gray-700 lg:pr-4">
            <div className="flex justify-between items-center mb-1">
              <span className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase">Canvas size</span>
              <div className="flex flex-wrap justify-end bg-gray-100 dark:bg-gray-900 rounded p-0.5" role="group" aria-label="Canvas size">
                <button type="button" aria-pressed={effectiveFitMode === 'together'} title="Fit the text of the largest selected font; every canvas the same size" onClick={() => setFitMode('together')} className={`px-2 py-1 text-[10px] rounded ${toggleBtn(effectiveFitMode === 'together')}`}>Fit largest</button>
                {viewMode === 'list' && (
                  <button type="button" aria-pressed={effectiveFitMode === 'separate'} title="Fit each font's text on its own" onClick={() => setFitMode('separate')} className={`px-2 py-1 text-[10px] rounded ${toggleBtn(effectiveFitMode === 'separate')}`}>Fit each</button>
                )}
                <button type="button" aria-pressed={effectiveFitMode === 'wrap'} title="Set the width; long lines wrap and the height fits" onClick={() => setFitMode('wrap')} className={`px-2 py-1 text-[10px] rounded ${toggleBtn(effectiveFitMode === 'wrap')}`}>Wrap</button>
                <button type="button" aria-pressed={effectiveFitMode === 'none'} title="Set the width and height yourself" onClick={() => setFitMode('none')} className={`px-2 py-1 text-[10px] rounded ${toggleBtn(effectiveFitMode === 'none')}`}>Manual</button>
              </div>
            </div>

            <div className="flex gap-2">
              <label className="flex-1 min-w-0 text-[10px] text-gray-500 dark:text-gray-400">Width
                <ClampedNumberInput min={1} max={16000} disabled={effectiveFitMode !== 'none' && effectiveFitMode !== 'wrap'} value={effectiveFitMode === 'none' || effectiveFitMode === 'wrap' ? manualCanvasW : (effectiveFitMode === 'together' ? fitSize.w : '')} onChange={setManualCanvasW} className="mt-0.5 w-full p-2 bg-gray-50 dark:bg-gray-900 border dark:border-gray-700 rounded text-sm text-gray-800 dark:text-gray-100 disabled:opacity-60" placeholder="Auto" aria-label="Canvas width" />
              </label>
              <label className="flex-1 min-w-0 text-[10px] text-gray-500 dark:text-gray-400">Height
                <ClampedNumberInput min={1} max={16000} disabled={effectiveFitMode !== 'none'} value={effectiveFitMode === 'none' ? manualCanvasH : (effectiveFitMode === 'separate' ? '' : fitSize.h)} onChange={setManualCanvasH} className="mt-0.5 w-full p-2 bg-gray-50 dark:bg-gray-900 border dark:border-gray-700 rounded text-sm text-gray-800 dark:text-gray-100 disabled:opacity-60" placeholder="Auto" aria-label="Canvas height" />
              </label>
            </div>

            <div className="mt-4 pt-3 border-t border-dashed border-gray-100 dark:border-gray-800">
              <div className="mb-2"><span className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase">Export</span></div>
              <div className="flex justify-between items-center gap-2 flex-wrap">
                <label className="flex items-center gap-2 cursor-pointer text-xs text-gray-600 dark:text-gray-400">
                  <input type="checkbox" checked={exportTransparent} onChange={(e) => setExportTransparent(e.target.checked)} className="rounded text-brand-600 dark:text-brand-400 focus:ring-brand-500" />
                  Transparent background
                </label>
                <label className="flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
                  PNG scale
                  <select aria-label="PNG scale" value={pngScale} onChange={(e) => setPngScale(Number(e.target.value))} className="text-xs px-1.5 py-1 rounded bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-700">
                    {[1, 2, 3, 4].map(v => <option key={v} value={v}>{v}x</option>)}
                  </select>
                </label>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-gray-500 dark:text-gray-400">SVG as</span>
                  <div className="flex bg-gray-100 dark:bg-gray-900 p-0.5 rounded" role="group" aria-label="SVG as">
                    <button type="button" aria-pressed={svgExportType === 'text'} title="Live text with the font embedded" onClick={() => setSvgExportType('text')} className={`px-2 py-1 rounded text-[10px] flex gap-1 items-center ${svgExportType === 'text' ? 'bg-white dark:bg-gray-700 shadow text-brand-700 dark:text-brand-300' : 'text-gray-600 dark:text-gray-300'}`}><Type size={12} /> Text</button>
                    <button type="button" aria-pressed={svgExportType === 'outline'} title="Outlines: needs no font" onClick={() => setSvgExportType('outline')} className={`px-2 py-1 rounded text-[10px] flex gap-1 items-center ${svgExportType === 'outline' ? 'bg-white dark:bg-gray-700 shadow text-brand-700 dark:text-brand-300' : 'text-gray-600 dark:text-gray-300'}`}><SplinePointer size={12} /> Path</button>
                  </div>
                </div>
              </div>
              {svgExportType === 'outline' && (
                <div className="mt-2 flex items-start gap-1.5 text-[10px] text-gray-700 dark:text-gray-300 bg-gray-50 dark:bg-gray-900/20 p-1.5 rounded border border-gray-100 dark:border-gray-800">
                  <SplinePointer size={12} className="mt-0.5 shrink-0" />
                  <span>Outlines are shaped with HarfBuzz: conjuncts, ligatures, marks and kerning come out exactly as in the preview. The SVG needs no font.</span>
                </div>
              )}
            </div>
          </div>

          <div className="lg:col-span-4 space-y-3">
            <div className="flex justify-between items-center">
              <span className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase">Appearance</span>
              <div className="flex bg-gray-100 dark:bg-gray-900 p-0.5 rounded-lg" role="group" aria-label="Alignment">
                <button type="button" title="Align left" aria-label="Align left" aria-pressed={align === 'left'} onClick={() => setAlign('left')} className={`p-1 rounded ${align === 'left' ? 'bg-white dark:bg-gray-700 shadow text-brand-700 dark:text-brand-300' : 'text-gray-600 dark:text-gray-300'}`}><AlignLeft size={14} /></button>
                <button type="button" title="Align center" aria-label="Align center" aria-pressed={align === 'center'} onClick={() => setAlign('center')} className={`p-1 rounded ${align === 'center' ? 'bg-white dark:bg-gray-700 shadow text-brand-700 dark:text-brand-300' : 'text-gray-600 dark:text-gray-300'}`}><AlignCenter size={14} /></button>
                <button type="button" title="Align right" aria-label="Align right" aria-pressed={align === 'right'} onClick={() => setAlign('right')} className={`p-1 rounded ${align === 'right' ? 'bg-white dark:bg-gray-700 shadow text-brand-700 dark:text-brand-300' : 'text-gray-600 dark:text-gray-300'}`}><AlignRight size={14} /></button>
              </div>
            </div>

            {viewMode === 'list' && (
              <div className="flex items-center gap-2 bg-gray-50 dark:bg-gray-900 p-1.5 rounded-lg border border-gray-200 dark:border-gray-700">
                <input type="color" aria-label="Text colour" value={isHexColor(effectiveTextColor) ? effectiveTextColor.toLowerCase() : '#000000'} onChange={(e) => setTextColor(e.target.value)} className="h-6 w-6 rounded cursor-pointer border-none bg-transparent" />
                <span className="text-xs text-gray-500 dark:text-gray-400">Text colour</span>
              </div>
            )}

            <div className="flex gap-2 pt-1">
              <button type="button" aria-pressed={viewMode === 'list'} onClick={() => setViewMode('list')} className={`flex-1 flex justify-center items-center gap-2 py-1.5 rounded-lg text-xs font-bold border ${viewMode === 'list' ? 'bg-brand-50 border-brand-200 text-brand-700 dark:bg-brand-900/30 dark:border-brand-700 dark:text-brand-300' : 'bg-white border-gray-200 text-gray-500 dark:bg-gray-800 dark:border-gray-700'}`}><AlignLeft size={14} /> List</button>
              <button type="button" aria-pressed={viewMode === 'overlay'} onClick={() => setViewMode('overlay')} className={`flex-1 flex justify-center items-center gap-2 py-1.5 rounded-lg text-xs font-bold border ${viewMode === 'overlay' ? 'bg-brand-50 border-brand-200 text-brand-700 dark:bg-brand-900/30 dark:border-brand-700 dark:text-brand-300' : 'bg-white border-gray-200 text-gray-500 dark:bg-gray-800 dark:border-gray-700'}`}><Layers size={14} /> Overlay</button>
            </div>
          </div>
        </div>

        {viewMode === 'overlay' && (
          <div className="pt-4 border-t border-dashed border-gray-200 dark:border-gray-700">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[10px] font-bold text-gray-500 dark:text-gray-400 uppercase">Layers</span>
              <span className="text-[10px] text-gray-500 dark:text-gray-400 text-right">Drag or use the arrows to reorder (top of list = top layer)</span>
            </div>
            <div className="flex flex-col gap-2 max-h-52 overflow-y-auto pr-2 custom-scrollbar">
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
                    className={`group flex items-center gap-2 sm:gap-3 p-2 rounded-lg border transition-all cursor-move select-none ${isSelected ? 'bg-gray-50 dark:bg-gray-900 border-gray-200 dark:border-gray-700' : 'bg-transparent border-transparent opacity-60 hover:opacity-100'} ${draggedItem === originalIndex ? 'opacity-50 ring-2 ring-brand-400' : ''}`}
                  >
                    <GripVertical size={14} className="hidden sm:block shrink-0 text-gray-300 cursor-grab active:cursor-grabbing" />
                    <span className="hover-reveal flex flex-col shrink-0">
                      <button type="button" onClick={() => moveLayer(originalIndex, 1)} disabled={layerOrder.indexOf(originalIndex) === layerOrder.length - 1} className="p-0.5 rounded text-gray-500 hover:text-brand-600 dark:hover:text-brand-300 disabled:opacity-30" aria-label={`Move ${f.name} up`} title="Move up"><ChevronUp size={14} /></button>
                      <button type="button" onClick={() => moveLayer(originalIndex, -1)} disabled={layerOrder.indexOf(originalIndex) === 0} className="p-0.5 rounded text-gray-500 hover:text-brand-600 dark:hover:text-brand-300 disabled:opacity-30" aria-label={`Move ${f.name} down`} title="Move down"><ChevronDown size={14} /></button>
                    </span>
                    <input type="checkbox" aria-label={`Show ${f.name}`} checked={isSelected} onChange={() => toggleFontSelection(originalIndex)} className="shrink-0 rounded text-brand-600 dark:text-brand-400 h-4 w-4" />
                    <span className="text-xs font-bold w-20 sm:w-24 min-w-0 truncate" title={f.name}>{f.name}</span>
                    <div className={`flex items-center gap-3 flex-1 justify-end transition-opacity ${isSelected ? 'opacity-100' : 'opacity-20 pointer-events-none'}`}>
                      <div className="w-6 h-6 rounded-full overflow-hidden border border-gray-200 cursor-pointer relative">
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
        )}
        </div>
      </div>

      <div className="space-y-6">
        {!isFontsReady && <div className="text-center py-10 text-gray-500 dark:text-gray-400 animate-pulse">Loading fonts...</div>}

        {isFontsReady && viewMode === 'list' && fontList.map((f, idx) => (
          <div key={f.id} className={`border rounded-xl overflow-hidden shadow-sm ${selectedFonts.has(idx) ? 'border-brand-200 dark:border-brand-900 bg-white dark:bg-gray-800' : 'border-gray-100 dark:border-gray-800 bg-gray-50 dark:bg-gray-900 opacity-60'}`}>
            <div className="bg-gray-50 dark:bg-gray-900/50 px-3 sm:px-4 py-2 border-b border-gray-100 dark:border-gray-700 flex justify-between items-center flex-wrap gap-2">
              <button type="button" className="flex items-center gap-3 min-w-0 flex-1 text-left" onClick={() => toggleFontSelection(idx)}>
                <span className={selectedFonts.has(idx) ? "text-brand-600 dark:text-brand-400" : "text-gray-300 hover:text-gray-500"}>
                  {selectedFonts.has(idx) ? <CheckSquare size={18} /> : <Square size={18} />}
                </span>
                <span className="font-semibold text-sm text-gray-800 dark:text-gray-200 select-none truncate">{f.name}</span>
                {coordsOf(f) && <span className="text-[10px] font-mono text-brand-600 dark:text-brand-300 bg-brand-50 dark:bg-brand-950/40 px-1.5 py-0.5 rounded">{Object.entries(coordsOf(f)).map(([k, v]) => `${k} ${Math.round(v)}`).join(' · ')}</span>}
              </button>
              <div className="flex gap-2">
                <Button variant="outline" size="xs" onClick={() => handleDownload(`list-${idx}`, fileLabel(f), 'png')} title={`Download PNG (${pngScale}x)`}><Download size={12} /> PNG</Button>
                <Button variant="outline" size="xs" onClick={() => handleDownload(`list-${idx}`, fileLabel(f), 'svg')} title="Download SVG"><Download size={12} /> SVG</Button>
              </div>
            </div>
            <div className="p-4 overflow-auto flex justify-center" style={CHECKER_STYLE}>
              <canvas ref={el => { canvasRefs.current[`list-${idx}`] = el; }} className="border border-dashed border-gray-200 dark:border-gray-600 shadow-sm bg-transparent" style={{ maxWidth: '100%', height: 'auto' }} />
            </div>
          </div>
        ))}

        {isFontsReady && viewMode === 'overlay' && (
          <div className="border border-brand-200 dark:border-brand-900 rounded-xl overflow-hidden bg-white dark:bg-gray-800 shadow-md">
            <div className="bg-brand-50 dark:bg-brand-900/20 px-4 py-3 border-b border-brand-100 dark:border-brand-800 flex justify-between items-center">
              <div className="flex items-center gap-2 text-brand-700 dark:text-brand-300 font-bold text-sm"><Layers size={16} /> Overlay preview</div>
              <div className="flex gap-2">
                <Button variant="outline" size="xs" onClick={() => handleDownload('overlay', 'Overlay comparison', 'svg')} disabled={selectedFonts.size === 0}><Download size={12} /> SVG</Button>
                <Button variant="outline" size="xs" onClick={() => handleDownload('overlay', 'Overlay comparison', 'png')} disabled={selectedFonts.size === 0}><Download size={12} /> PNG</Button>
              </div>
            </div>
            <div className="p-3 sm:p-8 overflow-auto flex justify-center min-h-[200px] sm:min-h-[300px]" style={CHECKER_STYLE}>
              {selectedFonts.size > 0 ? (
                <canvas ref={el => { canvasRefs.current.overlay = el; }} className="border border-dashed border-brand-300 shadow-lg bg-transparent" style={{ maxWidth: '100%', height: 'auto', objectFit: 'contain' }} />
              ) : (
                <div className="flex flex-col items-center justify-center text-gray-500 dark:text-gray-400 h-full w-full py-10"><MousePointer2 size={48} className="mb-2 opacity-50" /><p>Select fonts to overlay</p></div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default TypeTester;
