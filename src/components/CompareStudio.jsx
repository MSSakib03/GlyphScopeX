import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  GitCompare, Copy, ArrowLeftRight, LayoutDashboard, Type, Grid3x3, Layers, Ruler, Search, X,
  Download, FileText, FileJson, Image as ImageIcon, Columns2, Rows3, SquareStack, Upload, SlidersHorizontal, Info, ChevronLeft, ChevronRight, ArrowRight,
} from 'lucide-react';
import { saveAs } from 'file-saver';
import toast from 'react-hot-toast';
import { Button, SliderControl, Segmented, Section, DialogPanel } from './UIComponents';
import PaginationControls from './PaginationControls';
import { cn, tabKeys, sanitizeFileName, pathToD, getNamedInstances, isVariableFont, getInstanceName, getDefaultCoords, isDefaultCoords, coordsToKey, positionLabel, drawnBy, wholeGlyph, plural, escapeXml, isStaleChunkError, withMinus, formatBytes } from '../utils/utils';
import { featureLabel, plainText, safeCanvasScale } from '../utils/typeTester';
import { isRtlParagraph } from '../utils/scriptRuns';
import { getHarfBuzz, layoutLine, linePathData } from '../utils/hb';
import {
  codepointsOf, featuresOf, scriptNamesOf, splitSets, signedPercent, missingInLine, widestRatio, verticalMetrics, guideLines, roomFor, matchScales, glyphMeasures, glyphForCodepoint,
  widthDifferences, averageWidthRatio, coverageByBlock, fontFacts, metricRows, compareReportCsv, compareReportJson,
  loadComparePrefs, saveComparePrefs, COMPARE_DEFAULTS, COMPARE_SAMPLES, keyDifferences, sharedSample, inBlock,
} from '../utils/compare';
import { ownSample } from '../utils/specimen';
import { glyphIdOf, typedAs } from '../utils/codepoints';
import { typedCodes } from '../utils/glyphSearch';

// A combining mark on its own sits on a dotted circle; controls and spaces read as nothing
const shownChar = (cp) => {
  const ch = String.fromCodePoint(cp);
  if (/\p{M}/u.test(ch)) return `\u25CC${ch}`;
  if (/[\p{C}\p{Z}]/u.test(ch)) return '\u2423';
  return ch;
};
// One colour per font: on screen through the theme's text colours, in downloads as fixed colours
const TONES = [
  { text: 'text-brand-600 dark:text-brand-400', chip: 'bg-brand-50 text-brand-700 border-brand-200 dark:bg-brand-950/40 dark:text-brand-300 dark:border-brand-900', hex: '#14233a', label: 'A' },
  { text: 'text-amber-700 dark:text-amber-400', chip: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900', hex: '#d97706', label: 'B' },
  { text: 'text-rose-600 dark:text-rose-400', chip: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-900', hex: '#e11d48', label: 'C' },
  { text: 'text-teal-700 dark:text-teal-400', chip: 'bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/40 dark:text-teal-300 dark:border-teal-900', hex: '#0d9488', label: 'D' },
  { text: 'text-violet-600 dark:text-violet-400', chip: 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/40 dark:text-violet-300 dark:border-violet-900', hex: '#7c3aed', label: 'E' },
  { text: 'text-lime-700 dark:text-lime-400', chip: 'bg-lime-50 text-lime-700 border-lime-200 dark:bg-lime-950/40 dark:text-lime-300 dark:border-lime-900', hex: '#4d7c0f', label: 'F' },
];
const tone = (i) => TONES[i % TONES.length];
const letter = (i) => (i < 26 ? String.fromCharCode(65 + i) : String(i + 1));

const MODES = [
  { value: 'overview', label: 'Summary', icon: LayoutDashboard, title: 'Names, numbers and features side by side' },
  { value: 'text', label: 'Text', icon: Type, title: 'The same text set in each font' },
  { value: 'glyphs', label: 'Glyphs', icon: Grid3x3, title: 'Every character drawn in both fonts' },
  { value: 'coverage', label: 'Coverage', icon: Layers, title: 'Characters by Unicode block' },
  { value: 'metrics', label: 'Metrics', icon: Ruler, title: 'Vertical metrics drawn to scale' },
];
const GLYPHS_PER_PAGE = 120;
const MAX_LINES = 50;
const MAX_TEXT = 2000;
const hex = (cp) => `U+${cp.toString(16).toUpperCase().padStart(4, '0')}`;
const fmt = (v) => (v === undefined || v === null || v === '' ? '–' : withMinus(typeof v === 'number' ? v.toLocaleString() : String(v)));
const fieldLabel = 'text-[11px] font-medium text-gray-500 dark:text-gray-400';
const fieldCls = 'w-full text-xs px-2 py-1.5 rounded-lg bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:border-brand-400 focus:ring-2 focus:ring-brand-500/20';
const checkRow = 'flex items-center gap-2 text-xs text-gray-700 dark:text-gray-300 cursor-pointer select-none';
const checkCls = 'rounded text-brand-600 dark:text-brand-400 focus:ring-brand-500';
const panelCls = 'rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900';

/** Copy characters to the clipboard, with a toast saying how many. */
const copyChars = async (cps, what) => {
  try {
    await navigator.clipboard.writeText(cps.map(c => String.fromCodePoint(c)).join(''));
    toast.success(`${plural(cps.length, 'character')} ${what} copied.`);
  } catch { toast.error('Could not access the clipboard.'); }
};

/** SVG path data of a glyph with its origin at (x, y), drawn at `size` px per em. */
const glyphD = (font, glyph, x, y, size) => {
  if (!glyph) return '';
  try { return pathToD(glyph.getPath(x, y, size), 1); } catch { return ''; }
};

/** A placed line with the colour layers in place of the glyphs that have no outline but those. */
const inked = (f, layout) => (f.fontObj.tables?.colr ? { ...layout, glyphs: layout.glyphs.flatMap(g => drawnBy(f.fontObj, g.id).map(id => ({ ...g, id }))) } : layout);

/** Tags A and B each have, as chips in three groups. */
/** The place on the Summary a difference speaks of. */
const placeId = (at) => `cmp-at-${at.toLowerCase().replace(/\W+/g, '-')}`;
const placeCls = 'scroll-mt-24 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-brand-500/60';
const TagDiff = ({ title, a, b, names, explain, at }) => {
  const parts = splitSets(a, b);
  const groups = [[`Only ${names[0]}`, parts.onlyA, tone(0).chip], [`Only ${names[1]}`, parts.onlyB, tone(1).chip], ['Both', parts.both, 'bg-gray-50 text-gray-600 border-gray-200 dark:bg-gray-800/60 dark:text-gray-300 dark:border-gray-700']];
  return (
    <div id={placeId(at)} tabIndex={-1} role="group" aria-label={title} className={cn(panelCls, placeCls, 'p-4 space-y-2.5')}>
      <h3 className="text-sm font-semibold text-gray-900 dark:text-white">{title}</h3>
      {groups.map(([label, tags, cls]) => (
        <div key={label}>
          <div className="text-[11px] text-gray-500 dark:text-gray-400 mb-1">{label} ({tags.length})</div>
          <div className="flex flex-wrap gap-1">
            {tags.length ? tags.map(t => <span key={t} title={explain?.(t)} className={cn('tabular-nums text-[11px] px-2 py-0.5 rounded-full border', cls)}>{t}</span>) : <span className="text-[11px] text-gray-500 dark:text-gray-400">none</span>}
          </div>
        </div>
      ))}
    </div>
  );
};

const Stat = ({ label, value, className, onClick, title }) => {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag type={onClick ? 'button' : undefined} onClick={onClick} title={title} className={cn('rounded-2xl border px-4 py-3 text-left', onClick && 'hover:shadow-sm transition-shadow', className)}>
      <div className="text-2xl font-semibold tabular-nums">{typeof value === 'number' ? value.toLocaleString() : value}</div>
      <div className="text-xs mt-0.5 opacity-90">{label}</div>
    </Tag>
  );
};

/**
 * The Compare page: two fonts (or every open font, for text) side by side. Its settings and
 * downloads go into the sidebar's Compare tabs (`slot`), like the Type Tester's.
 */
const CompareStudio = ({ initialPair = null, fontList, variations = {}, onVariationChange, unicodeBlocks, slot = null, tab = 'settings', sidebarOpen = false, onClose, onOpenFonts, onShowSettings }) => {
  // With the sidebar open its Compare tabs hold the settings, so the page doesn't repeat them
  const inline = !(sidebarOpen && slot);
  const [prefs, setPrefs] = useState(loadComparePrefs);
  const set = (patch) => setPrefs(p => ({ ...p, ...patch }));
  useEffect(() => { saveComparePrefs(prefs); }, [prefs]);
  const { mode, size, lineHeight, layout, match, guides, opacity, allFonts, glyphView, cellSize, glyphFilter, onlyDiffBlocks, blockOrder, fit } = prefs;
  const [factsDiffOnly, setFactsDiffOnly] = useState(false);
  const [licenceOpen, setLicenceOpen] = useState(false);
  const [textCut, setTextCut] = useState(false); // the text just typed or pasted was longer than is kept
  const setText = (v) => { setTextCut(v.length > MAX_TEXT); set({ text: v.slice(0, MAX_TEXT) }); };

  const [aId, setAId] = useState(fontList[0]?.id ?? null);
  const [bId, setBId] = useState(fontList[1]?.id ?? null);
  // Another page (the Font Lab) asked to compare two particular fonts
  useEffect(() => {
    if (!initialPair) return;
    setAId(initialPair.a);
    setBId(initialPair.b);
  }, [initialPair]);
  // A font closed while this page is open: fall back to fonts still open, never the same one twice
  const a = fontList.find(f => f.id === aId) || fontList[0] || null;
  const b = fontList.find(f => f.id === bId && f.id !== a?.id) || fontList.find(f => f.id !== a?.id) || null;
  // Nothing typed yet, and neither font can write the usual text: a sample of their own script
  const text = useMemo(() => {
    const usual = prefs.text === COMPARE_DEFAULTS.text; const [ownA, ownB] = usual && a && b ? [a, b].map(f => ownSample(f.fontObj, prefs.text)) : [];
    return ownA && ownB ? ownA : prefs.text;
  }, [prefs.text, a, b]);
  const coordsOf = (f) => (f && isVariableFont(f.fontObj) ? variations[f.id] || null : null);
  /** The style a variable font is set to, where it isn't its default. */
  const styleOf = (f) => { const c = coordsOf(f); return c && !isDefaultCoords(f.fontObj, c) ? getInstanceName(f.fontObj, c) || positionLabel(c) : ''; };
  const nameOf = (f) => [f.name, styleOf(f)].filter(Boolean).join(' · ');
  const pickA = (id) => { if (id === b?.id) setBId(a?.id); setAId(id); };
  const pickB = (id) => { if (id === a?.id) setAId(b?.id); setBId(id); };
  const swap = () => { setAId(b?.id); setBId(a?.id); };

  // ---------------------------------------------------------------------------
  // What the two fonts have
  // ---------------------------------------------------------------------------
  const data = useMemo(() => {
    if (!a || !b) return null;
    const ca = codepointsOf(a.fontObj);
    const cb = codepointsOf(b.fontObj);
    const both = [...ca].filter(c => cb.has(c)).sort((x, y) => x - y);
    const onlyA = [...ca].filter(c => !cb.has(c)).sort((x, y) => x - y);
    const onlyB = [...cb].filter(c => !ca.has(c)).sort((x, y) => x - y);
    return {
      ca, cb, both, onlyA, onlyB,
      rows: coverageByBlock(ca, cb, unicodeBlocks),
      features: [featuresOf(a.fontObj), featuresOf(b.fontObj)],
      scripts: [scriptNamesOf(a.fontObj), scriptNamesOf(b.fontObj)],
      facts: [fontFacts(a), fontFacts(b)],
      metrics: [verticalMetrics(a.fontObj), verticalMetrics(b.fontObj)],
    };
  }, [a, b, unicodeBlocks]);
  // Widths at the style each font is set to
  const coordsA = coordsOf(a); const coordsB = coordsOf(b);
  const widthRatio = useMemo(() => {
    if (!data) return null;
    // Basic Latin and Latin-1 letters say most about how wide one font sets against the other
    const letters = data.both.filter(cp => cp < 0x250 && /\p{L}/u.test(String.fromCodePoint(cp)));
    return averageWidthRatio(widthDifferences(a.fontObj, b.fontObj, letters, [coordsA, coordsB]));
  }, [data, a, b, coordsA, coordsB]);

  // ---------------------------------------------------------------------------
  // Text: shaped with HarfBuzz, so the outlines, baselines and widths are exact
  // ---------------------------------------------------------------------------
  const textFonts = useMemo(() => {
    if (!a || !b) return [];
    return allFonts ? [a, b, ...fontList.filter(f => f !== a && f !== b)] : [a, b];
  }, [allFonts, a, b, fontList]);
  const [shaped, setShaped] = useState(null);
  const allLines = useMemo(() => plainText(text).split('\n'), [text]);
  const lines = useMemo(() => allLines.slice(0, MAX_LINES), [allLines]);
  useEffect(() => {
    // Set in the Text view, and also while the Export tab is open, so the text downloads work from there
    if ((mode !== 'text' && tab !== 'export') || textFonts.length < 2) return undefined;
    let cancelled = false;
    getHarfBuzz().then((hb) => {
      if (cancelled) return;
      const scales = matchScales(textFonts.map(f => f.fontObj), match);
      const out = textFonts.map((f, i) => {
        const fontSize = size * scales[i];
        const coords = coordsOf(f);
        const m = verticalMetrics(f.fontObj);
        const k = fontSize / m.upm;
        let rows;
        try {
          rows = lines.map(line => {
            const lay = layoutLine(hb, f.buffer, line, { fontSize, coords });
            return { width: lay.width, layout: lay, rtl: isRtlParagraph(line), missing: missingInLine(line, lay, ch => glyphIdOf(f.fontObj, ch.codePointAt(0)) > 0) };
          });
        } catch (err) {
          console.error('Could not shape the text', err);
          rows = null;
        }
        return {
          f, i, fontSize, coords, rows,
          lines: { ascender: m.ascender * k, descender: m.descender * k, xHeight: (m.xHeight || 0) * k, capHeight: (m.capHeight || 0) * k },
        };
      });
      // Every font gets the same line pitch, so lines of different fonts stay on the same baselines
      const pitch = size * lineHeight;
      const top = Math.max(...out.map(o => o.lines.ascender), size * 0.8);
      const bottom = Math.max(...out.map(o => -o.lines.descender), size * 0.2);
      out.forEach(o => {
        o.width = o.rows ? Math.max(0, ...o.rows.map(r => r.width)) : 0;
        o.missing = o.rows ? [...new Set(o.rows.flatMap(r => r.missing))] : [];
      });
      // Only lines both fonts can set are compared: a row of missing-glyph boxes has a width too
      out.forEach((o) => { o.against = o.i > 0 && o.rows && out[0].rows ? widestRatio(out[0].rows, o.rows) : null; });
      out.forEach(o => {
        // Right-to-left lines start at the right edge: of the font's own block, or of the shared one when overlaid
        const edge = layout === 'overlay' ? Math.max(...out.map(x => x.width)) : o.width;
        o.d = o.rows ? o.rows.map((r, li) => linePathData(hb, o.f.buffer, inked(o.f, r.layout), { fontSize: o.fontSize, coords: o.coords, x: r.rtl ? edge - r.width : 0, baselineY: top + li * pitch })).join('') : '';
      });
      const height = top + (lines.length - 1) * pitch + bottom;
      // Letters can reach out of their line (Ễ, the start of ি): shown whole, by the same room for every font
      const widest = Math.max(...out.map(o => o.width));
      setShaped({ out, pitch, top, height, room: roomFor(out.map(o => ({ d: o.d, width: layout === 'overlay' ? widest : o.width })), height) });
    }).catch((err) => { console.error(err); if (!cancelled && !isStaleChunkError(err)) toast.error('The text could not be shaped.'); });
    return () => { cancelled = true; };
  }, [mode, tab, textFonts, lines, size, lineHeight, match, layout, variations]); // eslint-disable-line react-hooks/exhaustive-deps

  /** An SVG of shaped text: one font, or several on top of each other. */
  const textSvg = (items) => {
    if (!shaped) return null;
    const { room } = shaped;
    const w = Math.ceil(Math.max(...items.map(o => o.width), 10) + room.left + room.right);
    const h = Math.ceil(shaped.height + room.top + room.bottom);
    const overlay = items.length > 1;
    const body = (
      <>
        {guides && items.map(o => lines.map((_, li) => guideLines(o.lines).map(([name, v]) => {
          const y = room.top + shaped.top + li * shaped.pitch - v;
          return <line key={`${o.i}-${li}-${name}`} x1={0} x2={w} y1={y} y2={y} stroke="currentColor" className={tone(o.i).text} strokeOpacity={name === 'baseline' ? 0.55 : 0.3} strokeDasharray={name === 'baseline' ? undefined : '4 4'} strokeWidth={1} vectorEffect="non-scaling-stroke"><title>{name}</title></line>;
        })))}
        {items.map(o => (
          <path key={o.i} d={o.d} transform={`translate(${room.left} ${room.top})`} fill="currentColor" className={tone(o.i).text} fillOpacity={overlay ? opacity : 1} />
        ))}
      </>
    );
    // Fitted: the widest font fills the panel and every other font is drawn at that same scale
    const widest = Math.ceil(Math.max(...shaped.out.map(o => o.width), 10) + room.left + room.right);
    const sizing = fit ? { style: { width: `min(${w}px, ${(w / widest) * 100}%)`, height: 'auto' } } : { width: w, height: h };
    return <svg {...sizing} viewBox={`0 0 ${w} ${h}`} className="block" role="img" aria-label={`The text set in ${items.map(o => nameOf(o.f)).join(' and ')}`}>{body}</svg>;
  };

  // ---------------------------------------------------------------------------
  // Glyphs: every character, drawn in both fonts
  // ---------------------------------------------------------------------------
  const [glyphQuery, setGlyphQuery] = useState('');
  const [glyphBlock, setGlyphBlock] = useState('');
  const [glyphPage, setGlyphPage] = useState(1);
  const [detailCp, setDetailCp] = useState(null);
  const [seenCp, setSeenCp] = useState(null); // the character looked at last: the Export tab offers its drawing once the dialog is closed
  const openDetail = (cp) => { setDetailCp(cp); setSeenCp(cp); };
  /** Open the Glyphs view on a filter (and a block), without what an earlier search left. */
  const showGlyphs = (filter, block = '') => { set({ mode: 'glyphs', glyphFilter: filter }); setGlyphBlock(block); setGlyphQuery(''); setGlyphPage(1); };
  // How far apart the advance widths of every shared character are
  const widths = useMemo(() => (mode === 'glyphs' && data ? new Map(widthDifferences(a.fontObj, b.fontObj, data.both, [coordsA, coordsB]).map(r => [r.cp, r.diff])) : null), [mode, data, a, b, coordsA, coordsB]);
  const widthDiffers = (cp) => Math.abs(widths?.get(cp) ?? 0) > 20; // more than 2% of the em
  const glyphList = useMemo(() => {
    if (!data || mode !== 'glyphs') return [];
    let list = glyphFilter === 'onlyA' ? data.onlyA : glyphFilter === 'onlyB' ? data.onlyB : glyphFilter === 'all' ? [...data.both, ...data.onlyA, ...data.onlyB].sort((x, y) => x - y) : data.both;
    if (glyphBlock) {
      const bl = data.rows.find(r => r.name === glyphBlock);
      if (bl) list = inBlock(list, bl, unicodeBlocks);
    }
    const q = glyphQuery.trim();
    if (q) {
      const hexQ = q.replace(/^(u\+|0x)/i, '');
      const chars = typedCodes(q, list);
      const inSymbols = (cp) => (a.fontObj.symbolMap && data.ca.has(cp)) || (b.fontObj.symbolMap && data.cb.has(cp)); // A finds U+F041 there
      list = list.filter(cp => chars.has(cp) || (inSymbols(cp) && chars.has(typedAs(cp))) || (/^[0-9a-f]{2,6}$/i.test(hexQ) && cp.toString(16).toUpperCase().padStart(4, '0').includes(hexQ.toUpperCase())));
    }
    if (glyphFilter === 'different') {
      // Biggest difference first
      list = list.filter(widthDiffers).sort((x, y) => Math.abs(widths.get(y)) - Math.abs(widths.get(x)));
    }
    return list;
  }, [data, mode, glyphFilter, glyphBlock, glyphQuery, widths, unicodeBlocks]); // eslint-disable-line react-hooks/exhaustive-deps
  // How many shared characters have different advance widths, for the filter's count
  const differentCount = widths ? data.both.filter(widthDiffers).length : null;
  const glyphPages = Math.max(1, Math.ceil(glyphList.length / GLYPHS_PER_PAGE));
  const page = Math.min(glyphPage, glyphPages);
  const pageCps = glyphList.slice((page - 1) * GLYPHS_PER_PAGE, page * GLYPHS_PER_PAGE);
  const pageDiffs = glyphFilter === 'different' ? widths : null;
  const glyphScales = useMemo(() => (a && b ? matchScales([a.fontObj, b.fontObj], match) : [1, 1]), [a, b, match]);
  const glyphOf = (f, cp) => { const g = glyphForCodepoint(f.fontObj, cp); return g ? wholeGlyph(f.fontObj, g, coordsOf(f)) : null; };

  /** One character in both fonts, as SVG content in a box `box` units square (baseline at 72%). */
  const glyphPair = (cp, box, { side = glyphView === 'side' } = {}) => {
    const ga = glyphOf(a, cp);
    const gb = glyphOf(b, cp);
    const em = box * 0.62;
    const base = box * 0.72;
    const draw = (f, g, i, cx) => {
      if (!g) return null;
      const s = em * glyphScales[i];
      const adv = (g.advanceWidth || 0) * s / f.fontObj.unitsPerEm;
      const d = glyphD(f.fontObj, g, cx - adv / 2, base, s);
      // Overlaid: A is filled, B is an outline on top, so both shapes stay readable
      return side || i === 0
        ? <path d={d} fill="currentColor" className={tone(i).text} fillOpacity={side ? 1 : opacity} />
        : <path d={d} fill="none" stroke="currentColor" className={tone(i).text} strokeWidth={1.25} vectorEffect="non-scaling-stroke" />;
    };
    return (
      <>
        <line x1={0} x2={box} y1={base} y2={base} stroke="currentColor" className="text-gray-300 dark:text-gray-700" strokeWidth={1} vectorEffect="non-scaling-stroke" />
        <g key="a">{draw(a, ga, 0, side ? box * 0.27 : box / 2)}</g>
        <g key="b">{draw(b, gb, 1, side ? box * 0.73 : box / 2)}</g>
      </>
    );
  };

  // ---------------------------------------------------------------------------
  // Downloads
  // ---------------------------------------------------------------------------
  const baseName = a && b ? sanitizeFileName(`${nameOf(a)} vs ${nameOf(b)}`.replace(/ · /g, ' ')) : 'Font comparison';
  const svgDoc = (w, h, inner) => `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${inner}</svg>`;
  const exportTextSvg = async (asPng) => {
    if (!shaped) { toast('The text is still being set. Try again in a moment.'); return; }
    const items = layout === 'overlay' ? shaped.out : null;
    const { room } = shaped;
    const blocks = items ? [items] : shaped.out.map(o => [o]);
    const parts = blocks.map(group => {
      const w = Math.ceil(Math.max(...group.map(o => o.width), 10) + room.left + room.right);
      const h = Math.ceil(shaped.height + room.top + room.bottom);
      const lineSvg = guides ? group.flatMap(o => lines.flatMap((_, li) => guideLines(o.lines).map(([name, v]) => {
        const y = (room.top + shaped.top + li * shaped.pitch - v).toFixed(1);
        return `<line x1="0" x2="${w}" y1="${y}" y2="${y}" stroke="${tone(o.i).hex}" stroke-opacity="${name === 'baseline' ? 0.55 : 0.3}"${name === 'baseline' ? '' : ' stroke-dasharray="4 4"'}/>`;
      }))).join('') : '';
      const paths = group.map(o => `<path d="${o.d}" transform="translate(${room.left} ${room.top})" fill="${tone(o.i).hex}"${group.length > 1 ? ` fill-opacity="${opacity}"` : ''}/>`).join('');
      const label = group.length === 1 ? `<text x="${room.left}" y="${h + 14}" font-family="sans-serif" font-size="12" fill="#6b7280">${escapeXml(nameOf(group[0].f))}</text>` : '';
      return { w, h: h + (group.length === 1 ? 22 : 0), body: lineSvg + paths + label };
    });
    // Fonts one under another (side by side would be too wide to read in a file)
    const W = Math.max(...parts.map(p => p.w));
    let y = 0;
    const inner = parts.map(p => { const g = `<g transform="translate(0 ${y})">${p.body}</g>`; y += p.h + 8; return g; }).join('');
    const svg = svgDoc(W, y, `<rect width="100%" height="100%" fill="#ffffff"/>${inner}`);
    if (!asPng) { saveAs(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), `${baseName} - text.svg`); return; }
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
    try {
      const img = new Image();
      await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = url; });
      const scale = safeCanvasScale(W, y, 2);
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(W * scale); canvas.height = Math.round(y * scale);
      const ctx = canvas.getContext('2d');
      ctx.scale(scale, scale);
      ctx.drawImage(img, 0, 0);
      canvas.toBlob((blob) => { if (blob) saveAs(blob, `${baseName} - text.png`); else toast.error('The PNG could not be made.'); }, 'image/png');
    } catch { toast.error('The PNG could not be made.'); }
    finally { URL.revokeObjectURL(url); }
  };
  const exportGlyphSvg = (cp) => {
    const box = 400;
    const em = box * 0.62;
    const base = box * 0.72;
    const dFor = (f, i) => {
      const g = glyphOf(f, cp);
      if (!g) return '';
      const s = em * glyphScales[i];
      const adv = (g.advanceWidth || 0) * s / f.fontObj.unitsPerEm;
      return glyphD(f.fontObj, g, box / 2 - adv / 2, base, s);
    };
    const inner = `<rect width="100%" height="100%" fill="#ffffff"/><line x1="0" x2="${box}" y1="${base}" y2="${base}" stroke="#9ca3af"/>`
      + `<path d="${dFor(a, 0)}" fill="${tone(0).hex}" fill-opacity="${opacity}"/><path d="${dFor(b, 1)}" fill="none" stroke="${tone(1).hex}" stroke-width="2"/>`
      + `<text x="8" y="18" font-family="sans-serif" font-size="13" fill="${tone(0).hex}">${escapeXml(nameOf(a))}</text><text x="8" y="36" font-family="sans-serif" font-size="13" fill="${tone(1).hex}">${escapeXml(nameOf(b))}</text>`;
    saveAs(new Blob([svgDoc(box, box, inner)], { type: 'image/svg+xml;charset=utf-8' }), `${baseName} - ${hex(cp)}.svg`);
  };
  const exportReport = (kind) => {
    if (!a || !b) return;
    const entries = allFonts ? textFonts : [a, b];
    if (kind === 'csv') saveAs(new Blob([`\uFEFF${compareReportCsv(entries, unicodeBlocks)}`], { type: 'text/csv;charset=utf-8' }), `${baseName} - report.csv`);
    else saveAs(new Blob([compareReportJson(entries, unicodeBlocks)], { type: 'application/json' }), `${baseName} - report.json`);
  };
  const exportMissing = (which) => {
    const cps = which === 'A' ? data.onlyA : data.onlyB;
    const f = which === 'A' ? a : b;
    const other = which === 'A' ? b : a;
    if (!cps.length) { toast(`${other.name} has every character ${f.name} has.`); return; }
    const body = cps.map(cp => `${hex(cp)}\t${String.fromCodePoint(cp)}`).join('\n');
    saveAs(new Blob([`Characters in ${f.name} that ${other.name} lacks (${cps.length})\n\n${body}\n`], { type: 'text/plain;charset=utf-8' }), sanitizeFileName(`Only in ${f.name}`) + '.txt');
  };

  // ---------------------------------------------------------------------------
  // Sidebar panels
  // ---------------------------------------------------------------------------
  const instancePicker = (f, i) => {
    if (!f || !isVariableFont(f.fontObj)) return null;
    const named = getNamedInstances(f.fontObj);
    if (!named.length) return <p className="text-[10px] text-gray-500 dark:text-gray-400">Variable font: Custom instance. Set its axes in the Font tab.</p>;
    // by number: two instances of a font can have one name
    const key = coordsToKey(variations[f.id] || getDefaultCoords(f.fontObj)); const current = named.find(n => coordsToKey(n.coordinates) === key);
    return (
      <select aria-label={`Instance of ${letter(i)}`} value={current ? current.index : ''} onChange={(e) => { const n = named.find(x => String(x.index) === e.target.value); if (n) onVariationChange?.(f.id, n.coordinates); }} className={fieldCls}>
        {!current && <option value="" disabled>Custom instance</option>}
        {named.map(n => <option key={n.index} value={n.index}>{n.name}</option>)}
      </select>
    );
  };
  // Controls used both on the page (above the view they change) and in the sidebar
  const layoutControl = (
    <Segmented size="xs" ariaLabel="Layout" value={layout} onChange={(v) => set({ layout: v })} options={[
      { value: 'stacked', label: 'Stacked', icon: Rows3, title: 'One font under another' },
      { value: 'side', label: 'Side', icon: Columns2, title: 'Side by side' },
      { value: 'overlay', label: 'Overlay', icon: SquareStack, title: 'On top of each other' },
    ]} />
  );
  const matchControl = (
    <Segmented size="xs" ariaLabel="Match by" value={match} onChange={(v) => set({ match: v })} options={[
      { value: 'em', label: 'Em', title: 'The same font size' },
      { value: 'x', label: 'x-height', title: 'Scale B so its x-height matches A' },
      { value: 'cap', label: 'Cap height', title: 'Scale B so its cap height matches A' },
    ]} />
  );
  const glyphViewControl = (
    <Segmented size="xs" ariaLabel="Glyph view" value={glyphView} onChange={(v) => set({ glyphView: v })} options={[
      { value: 'overlay', label: 'Overlaid', icon: SquareStack, title: 'A filled, B as an outline on top' },
      { value: 'side', label: 'Side by side', icon: Columns2, title: 'A on the left, B on the right' },
    ]} />
  );
  const orderControl = (
    <Segmented size="xs" ariaLabel="Block order" value={blockOrder} onChange={(v) => set({ blockOrder: v })} options={[
      { value: 'unicode', label: 'Unicode', title: 'Blocks in Unicode order' },
      { value: 'gap', label: 'Biggest gap', title: 'Blocks with the most characters missing from one font first' },
    ]} />
  );
  const guidesToggle = <label className={checkRow} title="Baseline, x-height, cap height, ascender and descender"><input type="checkbox" className={checkCls} checked={guides} onChange={(e) => set({ guides: e.target.checked })} /> Guide lines</label>;
  const fitToggle = <label className={checkRow} title="Scale the text down so the widest line fits, keeping every font at the same scale"><input type="checkbox" className={checkCls} checked={fit} onChange={(e) => set({ fit: e.target.checked })} /> Fit to width</label>;
  const allFontsToggle = fontList.length > 2 && <label className={checkRow} title="Set the text in every open font, not only A and B"><input type="checkbox" className={checkCls} checked={allFonts} onChange={(e) => set({ allFonts: e.target.checked })} /> Every open font ({fontList.length})</label>;
  const sizeSlider = <SliderControl label="Size" value={size} min={12} max={240} step={1} onChange={(v) => set({ size: v })} unit="px" />;
  const lineHeightSlider = <SliderControl label="Line height" value={lineHeight} min={0.8} max={3} step={0.05} onChange={(v) => set({ lineHeight: v })} unit="×" />;
  const opacitySlider = <SliderControl label="Overlay opacity" value={Math.round(opacity * 100)} min={10} max={100} step={5} onChange={(v) => set({ opacity: v / 100 })} unit="%" />;
  const cellSlider = <SliderControl label="Box size" value={cellSize} min={64} max={200} step={8} onChange={(v) => set({ cellSize: v })} unit="px" />;
  const field = (label, control) => <div className="space-y-1.5 min-w-0"><span className={cn(fieldLabel, 'block')}>{label}</span>{control}</div>;
  const sampleChips = (
    <div className="flex flex-wrap gap-1">
      {COMPARE_SAMPLES.map(s => <button key={s.label} type="button" aria-pressed={text === s.text} onClick={() => { setTextCut(false); set({ text: s.text, mode: 'text' }); }} className={cn('text-[11px] px-2 py-0.5 rounded-full border', text === s.text ? 'bg-brand-600 text-onpress border-brand-600' : 'border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:border-brand-300 hover:text-brand-700 dark:hover:border-brand-700 dark:hover:text-brand-300')}>{s.label}</button>)}
    </div>
  );

  // A and B are picked above the comparison; the open fonts are listed at the top of the panel.
  // Only what is particular to comparing stays here: the instance of each and the text scope.
  const instancePickers = [a, b].map((f, i) => (f ? { f, i, el: instancePicker(f, i) } : null)).filter(x => x && x.el);
  const fontsPanel = (instancePickers.length > 0 || fontList.length > 2) ? (
    <Section id="cmp-fonts" title="A and B" icon={GitCompare} dense>
      {instancePickers.map(({ f, i, el }) => <div key={f.id} className="space-y-1">{field(`Instance of ${letter(i)}`, el)}</div>)}
      {fontList.length > 2 && <label className={checkRow} title="Set the text, and fill the report, in every open font, not only A and B"><input type="checkbox" className={checkCls} checked={allFonts} onChange={(e) => set({ allFonts: e.target.checked })} /> Text and report: every open font</label>}
    </Section>
  ) : null;
  const modeLabel = MODES.find(m => m.value === mode)?.label || 'Summary';
  const settingsPanel = (
    <Section id={`cmp-set-${mode}`} title={`${modeLabel} settings`} icon={SlidersHorizontal} dense>
      {mode === 'text' && (
        <>
          <div className="space-y-1.5">
            <label htmlFor="cmp-sample" className={fieldLabel}>Sample text</label>
            <textarea id="cmp-sample" dir="auto" value={text} onChange={(e) => setText(e.target.value)} rows={3} className={cn(fieldCls, 'resize-y')} />
            {sampleChips}
          </div>
          {sizeSlider}
          {lineHeightSlider}
          {field('Layout', layoutControl)}
          {field('Match the size by', matchControl)}
          {guidesToggle}
          {fitToggle}
          {layout === 'overlay' && opacitySlider}
        </>
      )}
      {mode === 'glyphs' && (
        <>
          {field('Drawn', glyphViewControl)}
          {cellSlider}
          {field('Match the size by', matchControl)}
          {glyphView === 'overlay' && opacitySlider}
        </>
      )}
      {mode === 'metrics' && field('Match the size by', matchControl)}
      {mode === 'coverage' && (
        <>
          {field('Order', orderControl)}
          <label className={checkRow}><input type="checkbox" className={checkCls} checked={onlyDiffBlocks} onChange={(e) => set({ onlyDiffBlocks: e.target.checked })} /> Only blocks that differ</label>
        </>
      )}
      {mode === 'overview' && (
        <>
          {field('Match the size by', matchControl)}
          <label className={checkRow}><input type="checkbox" className={checkCls} checked={factsDiffOnly} onChange={(e) => setFactsDiffOnly(e.target.checked)} /> Only rows that differ</label>
        </>
      )}
    </Section>
  );
  const exportPanel = (
    <Section id="cmp-export" title="Downloads" icon={Download} dense>
      {!data ? <p className="text-xs text-gray-500 dark:text-gray-400">Open two fonts to download a comparison.</p> : (
        <div className="space-y-1.5">
          <Button variant="secondary" size="sm" className="w-full justify-start" onClick={() => exportReport('csv')}><FileText size={14} /> Report (.csv): metrics and coverage</Button>
          <Button variant="secondary" size="sm" className="w-full justify-start" onClick={() => exportReport('json')}><FileJson size={14} /> Report (.json)</Button>
          <Button variant="secondary" size="sm" className="w-full justify-start" onClick={() => exportTextSvg(false)}><ImageIcon size={14} /> Text comparison (.svg)</Button>
          <Button variant="secondary" size="sm" className="w-full justify-start" onClick={() => exportTextSvg(true)}><ImageIcon size={14} /> Text comparison (.png)</Button>
          <Button variant="secondary" size="sm" className="w-full justify-start" onClick={() => exportMissing('A')}><FileText size={14} /> <span className="truncate">Only in {a.name} (.txt)</span></Button>
          <Button variant="secondary" size="sm" className="w-full justify-start" onClick={() => exportMissing('B')}><FileText size={14} /> <span className="truncate">Only in {b.name} (.txt)</span></Button>
          {(data.ca.has(seenCp) || data.cb.has(seenCp)) && <Button variant="secondary" size="sm" className="w-full justify-start" onClick={() => exportGlyphSvg(seenCp)}><ImageIcon size={14} /> {hex(seenCp)} overlaid (.svg)</Button>}
        </div>
      )}
    </Section>
  );
  const sidebarPanel = tab === 'export' ? exportPanel : <>{fontsPanel}{settingsPanel}</>;

  // ---------------------------------------------------------------------------
  // Page
  // ---------------------------------------------------------------------------
  const empty = fontList.length < 2;
  const names = a && b ? [nameOf(a), nameOf(b)] : ['A', 'B'];

  const fontChip = (f, pick, i) => (
    <div className={cn('flex items-center gap-2 max-sm:gap-1 min-w-0 flex-1 rounded-xl border pl-2.5 max-sm:pl-2 pr-1 max-sm:pr-0.5 py-1', tone(i).chip)}>
      <span className="text-xs font-bold shrink-0" aria-hidden="true">{letter(i)}</span>
      <select aria-label={`Font ${letter(i)}`} value={f?.id ?? ''} onChange={(e) => pick(fontList.find(x => String(x.id) === e.target.value)?.id)} className="flex-1 min-w-0 w-full truncate bg-transparent text-sm max-sm:text-[13px] font-semibold py-1 pr-6 max-sm:pr-0 rounded-md border-0 focus:outline-none focus:ring-2 focus:ring-brand-500/30 cursor-pointer [&>option]:text-gray-900 dark:[&>option]:text-gray-100 dark:[&>option]:bg-gray-900" title={f?.fileName}>
        {fontList.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
      </select>
    </div>
  );
  const header = (
    <div className="space-y-2">
      <div className="flex items-center gap-1.5 sm:gap-2">
        {fontChip(a, pickA, 0)}
        <Button variant="outline" size="icon" onClick={swap} title="Swap A and B" aria-label="Swap A and B" className="shrink-0"><ArrowLeftRight size={16} /></Button>
        {fontChip(b, pickB, 1)}
        {inline && onShowSettings && <Button variant="outline" size="icon" onClick={onShowSettings} title="Fonts, settings and downloads" aria-label="Fonts, settings and downloads" className="shrink-0"><SlidersHorizontal size={16} /></Button>}
      </div>
      {inline && (instancePicker(a, 0) || instancePicker(b, 1)) && (
        <div className="grid grid-cols-2 gap-2 sm:pr-12">{[instancePicker(a, 0), instancePicker(b, 1)].map((el, i) => <div key={i} className="min-w-0">{el}</div>)}</div>
      )}
    </div>
  );

  // A word both fonts can draw, set at the same scale, for a first look at how they differ
  const specimen = data && (() => {
    const word = sharedSample(data.both);
    if (!word) return null;
    const em = 64;
    const rows = [a, b].map((f, i) => {
      const s = em * glyphScales[i];
      const m = data.metrics[i];
      let x = 0;
      const d = Array.from(word).map(ch => {
        const g = glyphOf(f, ch.codePointAt(0));
        if (!g) return '';
        const out = glyphD(f.fontObj, g, x, 0, s);
        x += (g.advanceWidth || 0) * s / m.upm;
        return out;
      }).join('');
      return { f, i, d, w: x, top: Math.max(m.ascender || 0, m.capHeight || 0) * s / m.upm, bottom: Math.abs(Math.min(m.descender || 0, 0)) * s / m.upm };
    });
    const W = Math.ceil(Math.max(...rows.map(r => r.w), 10)) + 4;
    const top = Math.max(...rows.map(r => r.top), em * 0.75);
    const H = Math.ceil(top + Math.max(...rows.map(r => r.bottom), em * 0.2)) + 4;
    const baseline = <line x1={0} x2={W} y1={top + 2} y2={top + 2} stroke="currentColor" className="text-gray-200 dark:text-gray-800" vectorEffect="non-scaling-stroke" />;
    return (
      <div className={cn(panelCls, 'h-full flex flex-col divide-y divide-gray-100 dark:divide-gray-800')}>
        {rows.map(r => (
          <div key={r.i} className="px-4 py-3 overflow-hidden">
            <div className={cn('text-[11px] font-semibold mb-1 truncate', tone(r.i).text)}>{letter(r.i)} · {names[r.i]}</div>
            <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="block max-w-full h-auto" role="img" aria-label={`${word} in ${names[r.i]}`}>
              {baseline}
              <path d={r.d} transform={`translate(2 ${top + 2})`} fill="currentColor" className={tone(r.i).text} />
            </svg>
          </div>
        ))}
        <div className="px-4 py-3 overflow-hidden flex-1 flex flex-col justify-center">
          <div className="text-[11px] font-semibold mb-1 text-gray-500 dark:text-gray-400">Overlaid on one baseline</div>
          <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="block max-w-full h-auto" role="img" aria-label={`${word} in both fonts, one over the other`}>
            {baseline}
            <path d={rows[0].d} transform={`translate(2 ${top + 2})`} fill="currentColor" fillOpacity={0.35} className={tone(0).text} />
            <path d={rows[1].d} transform={`translate(2 ${top + 2})`} fill="none" stroke="currentColor" strokeWidth={1.25} vectorEffect="non-scaling-stroke" className={tone(1).text} />
          </svg>
        </div>
      </div>
    );
  })();
  const differences = data ? keyDifferences({
    names, onlyA: data.onlyA.length, onlyB: data.onlyB.length, widthRatio,
    metrics: data.metrics, features: data.features, scripts: data.scripts, axes: data.facts.map(x => x.axes),
  }) : [];
  // The cards above already give the character counts and the width change
  const notes = differences.filter(item => !['onlyA', 'onlyB', 'sameChars', 'width'].includes(item.id));
  const goTo = (item) => { if (item.at) { const e = document.getElementById(placeId(item.at)); e?.focus({ preventScroll: true }); e?.scrollIntoView({ block: 'center' }); } else if (item.mode === 'glyphs') showGlyphs(item.filter || 'all'); else set({ mode: item.mode }); };

  const factRows = !data ? [] : [
    ['Family', ...data.facts.map(x => x.family)],
    ['Style', ...data.facts.map((x, i) => styleOf([a, b][i]) || x.style)],
    ['Version', ...data.facts.map(x => x.version)],
    ['Designer', ...data.facts.map(x => x.designer || x.manufacturer)],
    ['Format', ...data.facts.map(x => `${x.format} · ${x.outlines} outlines`)],
    ['File size', ...data.facts.map(x => (x.fileSize ? formatBytes(x.fileSize) : '–'))],
    ['Glyphs', ...data.facts.map(x => x.glyphs)],
    ['Characters', data.ca.size, data.cb.size],
    ['Units per em', ...data.metrics.map(m => m.upm)],
    ['x-height (per 1000)', ...data.metrics.map(m => (m.xHeight ? Math.round(m.xHeight * 1000 / m.upm) : '–'))],
    ['Cap height (per 1000)', ...data.metrics.map(m => (m.capHeight ? Math.round(m.capHeight * 1000 / m.upm) : '–'))],
    ['Weight class', ...data.metrics.map(m => m.weightClass)],
    ['Italic angle', ...data.metrics.map(m => m.italicAngle)],
    ['Variable axes', ...data.facts.map(x => x.axes.join(', ') || '–')],
    ['Named instances', ...data.facts.map(x => x.instances || '–')],
    ['Licence', ...data.facts.map(x => x.license)],
  ].filter(([, va, vb]) => !factsDiffOnly || String(va) !== String(vb));
  const overview = data && (
    <div className="space-y-5">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="Characters in both" value={data.both.length} className="border-gray-200 dark:border-gray-800 text-gray-800 dark:text-gray-100 bg-white dark:bg-gray-900" onClick={() => showGlyphs('both')} title="Show them" />
        <Stat label={`Only in ${a.name}`} value={data.onlyA.length} className="border-brand-200 dark:border-brand-900 bg-brand-50/60 dark:bg-brand-950/30 text-brand-800 dark:text-brand-200" onClick={() => showGlyphs('onlyA')} title="Show them" />
        <Stat label={`Only in ${b.name}`} value={data.onlyB.length} className="border-amber-200 dark:border-amber-900 bg-amber-50/60 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200" onClick={() => showGlyphs('onlyB')} title="Show them" />
        <Stat
          label={widthRatio ? `${names[1]} against ${names[0]}, shared Latin letters` : 'No shared Latin letters to measure'}
          value={widthRatio ? `${signedPercent(widthRatio)} width` : '–'}
          className="border-gray-200 dark:border-gray-800 text-gray-800 dark:text-gray-100 bg-white dark:bg-gray-900"
          onClick={widthRatio ? () => showGlyphs('different') : undefined} title="Show the characters whose widths differ most"
        />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-3">
        {specimen && <div className={cn('min-w-0', notes.length ? 'lg:col-span-3' : 'lg:col-span-5')}>{specimen}</div>}
        {notes.length > 0 && <div className={cn(panelCls, specimen ? 'lg:col-span-2' : 'lg:col-span-5', 'p-4 space-y-2')}>
          <h3 className="text-sm font-semibold text-gray-900 dark:text-white">What differs</h3>
          <ul className="space-y-1">
            {notes.map(item => (
              <li key={item.id}>
                <button type="button" onClick={() => goTo(item)} className="group w-full flex items-start gap-2 text-left text-xs text-gray-700 dark:text-gray-300 rounded-lg px-1.5 py-1 -mx-1.5 hover:bg-gray-50 dark:hover:bg-gray-800/60" title={item.at ? 'Show it further down this page' : `Open ${MODES.find(m => m.value === item.mode)?.label}`}>
                  <span className={cn('mt-1 w-2 h-2 rounded-full shrink-0', item.side === 0 ? 'bg-brand-600 dark:bg-brand-400' : item.side === 1 ? 'bg-amber-500' : 'bg-gray-400')} aria-hidden="true" />
                  <span className="flex-1 min-w-0">{item.text}</span>
                  <ArrowRight size={12} className="mt-0.5 shrink-0 opacity-0 group-hover:opacity-60 group-focus-visible:opacity-60" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </div>}
      </div>
      <div className={cn(panelCls, 'overflow-x-auto')}>
        <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-gray-100 dark:border-gray-800">
          <h3 className="text-sm font-semibold text-gray-900 dark:text-white">Details</h3>
          {inline && <label className={checkRow}><input type="checkbox" className={checkCls} checked={factsDiffOnly} onChange={(e) => setFactsDiffOnly(e.target.checked)} /> Only rows that differ</label>}
        </div>
        <table className="w-full min-w-[22rem] table-fixed text-xs">
          <thead className="bg-gray-50 dark:bg-gray-800/60 text-left">
            <tr><th className="px-3 py-2 font-medium text-gray-500 dark:text-gray-400 w-28 sm:w-36"><span className="sr-only">Property</span></th>{[a, b].map((f, i) => <th key={f.id} className={cn('px-3 py-2 font-semibold', tone(i).text)}>{letter(i)} · {names[i]}</th>)}</tr>
          </thead>
          <tbody>
            {!factRows.length && <tr><td colSpan={3} className="px-3 py-6 text-center text-gray-500 dark:text-gray-400">Nothing differs.</td></tr>}
            {factRows.map(([label, va, vb]) => {
              const differs = String(va) !== String(vb);
              return (
                <tr key={label} id={placeId(label)} tabIndex={-1} className={cn('border-t border-gray-100 dark:border-gray-800 align-top', placeCls)}>
                  <td className="px-3 py-1.5 text-gray-500 dark:text-gray-400">{label}</td>
                  {[va, vb].map((v, i) => <td key={i} className={cn('px-3 py-1.5 tabular-nums break-words align-top', differs ? 'font-semibold text-gray-900 dark:text-white' : 'text-gray-600 dark:text-gray-400')}>{label === 'Licence' && String(v || '').length > 120 ? <button type="button" onClick={() => setLicenceOpen(o => !o)} aria-expanded={licenceOpen} className="text-left w-full"><span className={cn('block font-normal', licenceOpen ? 'max-h-64 overflow-y-auto pr-1' : 'line-clamp-3')}>{fmt(v)}</span><span className="mt-0.5 block text-[11px] font-medium text-brand-700 dark:text-brand-300">{licenceOpen ? 'Show less' : 'Show all'}</span></button> : fmt(v)}</td>)}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <TagDiff at="features" title="OpenType features" a={data.features[0]} b={data.features[1]} names={names} explain={(t) => (featureLabel(t) !== t ? featureLabel(t) : undefined)} />
        <TagDiff at="scripts" title="Scripts" a={data.scripts[0]} b={data.scripts[1]} names={names} />
      </div>
    </div>
  );

  const textView = (
    <div className="space-y-3">
      {inline && <div className={cn(panelCls, 'p-3 space-y-3')}>
        <div className="space-y-1.5">
          <textarea aria-label="Sample text" dir="auto" value={text} onChange={(e) => setText(e.target.value)} rows={2} className={cn(fieldCls, 'text-sm resize-y')} />
          {sampleChips}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-x-4 gap-y-3 items-end">
          {sizeSlider}
          {field('Layout', layoutControl)}
          {field('Match the size by', matchControl)}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pb-1">{guidesToggle}{fitToggle}{allFontsToggle}</div>
        </div>
      </div>}
      {!shaped ? <div className="py-16 text-center text-sm text-gray-500 dark:text-gray-400">Setting the text…</div> : (
        <>
          {layout === 'overlay' ? (
            <div className={cn(panelCls, 'p-3 overflow-x-auto')}>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] mb-2">{shaped.out.map(o => <span key={o.i} className={cn('font-semibold', tone(o.i).text)}>{letter(o.i)} · {nameOf(o.f)}{o.missing.length > 0 && <span className="font-normal text-amber-700 dark:text-amber-300" title={`Not in this font: ${o.missing.join(' ')}`}> ({o.missing.length} missing)</span>}</span>)}</div>
              {textSvg(shaped.out)}
            </div>
          ) : (
            <div className={cn(layout === 'side' ? 'grid gap-3' : 'space-y-3')} style={layout === 'side' ? { gridTemplateColumns: `repeat(${Math.min(shaped.out.length, 3)}, minmax(0, 1fr))` } : undefined}>
              {shaped.out.map(o => (
                <div key={o.i} className={cn(panelCls, 'p-3 overflow-x-auto')}>
                  <div className="flex items-center justify-between gap-2 text-[11px] mb-1">
                    <span className={cn('font-semibold truncate', tone(o.i).text)}>{letter(o.i)} · {nameOf(o.f)}</span>
                    {o.missing.length > 0 && <span className="mr-auto min-w-0 truncate text-amber-700 dark:text-amber-300" title={`Not in this font: ${o.missing.join(' ')}`}>{o.missing.length} missing: {o.missing.slice(0, 12).join(' ')}{o.missing.length > 12 ? ' …' : ''}</span>}
                    <span className="tabular-nums text-gray-500 dark:text-gray-400 shrink-0" title="Width of the widest line, and the font size used">{Math.round(o.width).toLocaleString()} px{o.against ? ` (${signedPercent(o.against.ratio)}${o.against.all ? '' : ' where both have the text'})` : ''}{Math.abs(o.fontSize - size) > 0.05 ? ` · ${o.fontSize.toFixed(1)} px` : ''}</span>
                  </div>
                  {o.rows ? textSvg([o]) : <p className="text-xs text-red-600 dark:text-red-400 py-4">This font's text could not be set.</p>}
                </div>
              ))}
            </div>
          )}
          {layout !== 'overlay' && <p className="text-[11px] text-gray-500 dark:text-gray-400 flex items-start gap-1.5"><Info size={12} className="shrink-0 mt-0.5" /> The width is that of the widest line, compared with {names[0]}.{shaped.out.some(o => o.missing.length) ? ' Lines with characters a font lacks are left out of the comparison.' : ''}</p>}
          {(textCut || allLines.length > MAX_LINES) && <p role="status" className="text-[11px] text-amber-700 dark:text-amber-300 flex items-start gap-1.5"><Info size={12} className="shrink-0 mt-0.5" /> {[textCut && `Only the first ${MAX_TEXT.toLocaleString()} characters of the text are used.`, allLines.length > MAX_LINES && `Only the first ${MAX_LINES} lines are set.`].filter(Boolean).join(' ')}</p>}
        </>
      )}
    </div>
  );

  const detail = detailCp !== null && (() => {
    const ga = glyphOf(a, detailCp);
    const gb = glyphOf(b, detailCp);
    const ma = ga ? glyphMeasures(a.fontObj, ga) : null;
    const mb = gb ? glyphMeasures(b.fontObj, gb) : null;
    // Step through the characters the Glyphs view lists, in its order
    const at = glyphList.indexOf(detailCp);
    const step = (dir) => { const next = glyphList[at + dir]; if (next !== undefined) { openDetail(next); setGlyphPage(Math.floor((at + dir) / GLYPHS_PER_PAGE) + 1); } };
    const rows = [['Advance width', 'advance'], ['Left side bearing', 'lsb'], ['Right side bearing', 'rsb'], ['Ink width', 'width'], ['Ink height', 'height'], ['Top', 'top'], ['Bottom', 'bottom'], ['Contours', 'contours'], ['Points', 'points']];
    return (
      <div className="fixed inset-0 z-[70] bg-gray-950/40 backdrop-blur-[1px] flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={() => setDetailCp(null)} role="presentation">
        <DialogPanel role="dialog" aria-modal="true" aria-label={`${hex(detailCp)} in both fonts`} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setDetailCp(null); } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); step(e.key === 'ArrowLeft' ? -1 : 1); } }} className="w-full sm:max-w-2xl max-h-[92vh] overflow-y-auto bg-white dark:bg-gray-900 rounded-t-2xl sm:rounded-2xl shadow-2xl p-4 sm:p-5 space-y-4 animate-pop">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-xs tabular-nums text-gray-500 dark:text-gray-400">{hex(detailCp)}</div>
              <h3 className="text-lg font-semibold text-gray-900 dark:text-white">{shownChar(detailCp)}</h3>
            </div>
            <div className="flex items-center gap-1">
              {at >= 0 && glyphList.length > 1 && <>
                <Button variant="ghost" size="icon" onClick={() => step(-1)} disabled={at <= 0} title="Previous character (←)" aria-label="Previous character"><ChevronLeft size={18} /></Button>
                <span className="text-[11px] tabular-nums text-gray-500 dark:text-gray-400">{(at + 1).toLocaleString()} / {glyphList.length.toLocaleString()}</span>
                <Button variant="ghost" size="icon" onClick={() => step(1)} disabled={at >= glyphList.length - 1} title="Next character (→)" aria-label="Next character"><ChevronRight size={18} /></Button>
              </>}
              <Button variant="ghost" size="sm" onClick={() => exportGlyphSvg(detailCp)} title="Download the overlay as SVG"><Download size={14} /> SVG</Button>
              <Button variant="ghost" size="icon" onClick={() => setDetailCp(null)} title="Close (Esc)" autoFocus><X size={18} /></Button>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <svg viewBox="0 0 300 300" className={cn(panelCls, 'w-full aspect-square')} role="img" aria-label="Both glyphs overlaid">{glyphPair(detailCp, 300, { side: false })}</svg>
            <svg viewBox="0 0 300 300" className={cn(panelCls, 'w-full aspect-square')} role="img" aria-label="Both glyphs side by side">{glyphPair(detailCp, 300, { side: true })}</svg>
          </div>
          <table className="w-full text-xs">
            <thead><tr className="text-left"><th className="py-1 font-medium text-gray-500 dark:text-gray-400">Per 1000 units</th><th className={cn('py-1 font-semibold', tone(0).text)}>{names[0]}</th><th className={cn('py-1 font-semibold', tone(1).text)}>{names[1]}</th><th className="py-1 font-medium text-gray-500 dark:text-gray-400">B − A</th></tr></thead>
            <tbody>
              {rows.map(([label, key]) => {
                const va = ma?.[key]; const vb = mb?.[key];
                const diff = typeof va === 'number' && typeof vb === 'number' ? vb - va : null;
                return (
                  <tr key={key} className="border-t border-gray-100 dark:border-gray-800">
                    <td className="py-1.5 text-gray-500 dark:text-gray-400">{label}</td>
                    <td className="py-1.5 tabular-nums">{ma ? fmt(va) : 'missing'}</td>
                    <td className="py-1.5 tabular-nums">{mb ? fmt(vb) : 'missing'}</td>
                    <td className={cn('py-1.5 tabular-nums', diff ? 'font-semibold text-gray-900 dark:text-white' : 'text-gray-500 dark:text-gray-400')}>{diff === null ? '–' : diff > 0 ? `+${diff}` : withMinus(diff)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </DialogPanel>
      </div>
    );
  })();

  const glyphsView = data && (
    <div className="space-y-3">
      <div className={cn(panelCls, 'p-3 space-y-3')}>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[10rem] max-w-xs">
          <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <input type="text" aria-label="Find characters" placeholder="Characters or hex…" value={glyphQuery} onChange={(e) => { setGlyphQuery(e.target.value); setGlyphPage(1); }} className={cn(fieldCls, 'pl-8 text-sm')} />
        </div>
        <select aria-label="Unicode block" value={glyphBlock} onChange={(e) => { setGlyphBlock(e.target.value); setGlyphPage(1); }} className={cn(fieldCls, 'w-auto max-w-[14rem]')}>
          <option value="">All blocks</option>
          {data.rows.map(r => <option key={r.name} value={r.name}>{r.name}</option>)}
        </select>
        <div className="flex flex-wrap gap-1" role="group" aria-label="Which characters">
          {[['all', 'All', data.ca.size + data.onlyB.length], ['both', 'In both', data.both.length], ['different', 'Different widths', differentCount], ['onlyA', `Only ${letter(0)}`, data.onlyA.length], ['onlyB', `Only ${letter(1)}`, data.onlyB.length]].map(([v, label, n]) => (
            <button key={v} type="button" aria-pressed={glyphFilter === v} onClick={() => { set({ glyphFilter: v }); setGlyphPage(1); }} className={cn('px-2.5 py-1 rounded-full text-[11px] font-medium border whitespace-nowrap', glyphFilter === v ? 'bg-brand-600 text-onpress border-brand-600' : 'border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800')}>{label}{n !== null ? ` · ${n.toLocaleString()}` : ''}</button>
          ))}
        </div>
      </div>
      {inline && <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-3 sm:gap-x-4 gap-y-3 items-end">
        {field('Drawn', glyphViewControl)}
        {field('Match the size by', matchControl)}
        <div className="max-sm:col-span-2">{cellSlider}</div>
      </div>}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-gray-500 dark:text-gray-400">
        <span className={cn('font-semibold', tone(0).text)}>{glyphView === 'side' ? 'Left' : 'Filled'}: {names[0]}</span>
        <span className={cn('font-semibold', tone(1).text)}>{glyphView === 'side' ? 'Right' : 'Outline'}: {names[1]}</span>
        <span>{plural(glyphList.length, 'character')}{glyphFilter === 'different' ? ' whose widths differ by more than 2% of the em, biggest first' : ''}</span>
        <span className="ml-auto max-sm:hidden">Click a character for its measurements</span>
      </div>
      {glyphList.length === 0 ? (
        <div className="py-16 text-center text-sm text-gray-500 dark:text-gray-400">No characters match.</div>
      ) : (
        <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${cellSize}px, 1fr))` }}>
          {pageCps.map(cp => {
            const inA = data.ca.has(cp); const inB = data.cb.has(cp);
            const diff = pageDiffs?.get(cp);
            return (
              <button key={cp} type="button" onClick={() => openDetail(cp)} className={cn(panelCls, 'group p-1 text-left hover:border-brand-300 dark:hover:border-brand-700 hover:shadow-sm transition')} title={`${hex(cp)}${!inA ? `: not in ${a.name}` : !inB ? `: not in ${b.name}` : ''}`}>
                <svg viewBox="0 0 100 100" className="w-full aspect-square" aria-hidden="true">{glyphPair(cp, 100)}</svg>
                <div className="flex items-center justify-between gap-1 px-1 pb-0.5 text-[10px] tabular-nums text-gray-500 dark:text-gray-400">
                  <span className="truncate">{hex(cp)}</span>
                  {(!inA || !inB) && <span className={cn('font-semibold', !inA ? tone(1).text : tone(0).text)}>{!inA ? 'B' : 'A'} only</span>}
                  {typeof diff === 'number' && <span className={cn('font-semibold', diff > 0 ? tone(1).text : tone(0).text)} title={`${b.name}'s advance width minus ${a.name}'s, per 1000 units`}>{diff > 0 ? `+${diff}` : withMinus(diff)}</span>}
                </div>
              </button>
            );
          })}
        </div>
      )}
      {glyphPages > 1 && <PaginationControls currentPage={page} totalPages={glyphPages} setCurrentPage={setGlyphPage} />}
    </div>
  );

  const coverageView = data && (() => {
    const shown = onlyDiffBlocks ? data.rows.filter(r => r.onlyA.length || r.onlyB.length) : data.rows;
    const gap = (r) => r.onlyA.length + r.onlyB.length;
    const rows = blockOrder === 'gap' ? [...shown].sort((x, y) => gap(y) - gap(x)) : shown;
    const openBlock = (name) => showGlyphs('all', name);
    const bar = (n, total, i) => (
      <div>
        <div className="tabular-nums">{n.toLocaleString()}{total ? <span className="text-gray-500 dark:text-gray-400"> / {total.toLocaleString()}</span> : ''}</div>
        {total > 0 && <div className="mt-1 h-1.5 rounded-full bg-gray-100 dark:bg-gray-800 overflow-hidden"><div className={cn('h-full rounded-full', i ? 'bg-amber-500' : 'bg-brand-600 dark:bg-brand-400')} style={{ width: `${Math.min(100, (n / total) * 100)}%` }} /></div>}
      </div>
    );
    const missing = (cps, what) => (cps.length > 0 ? (
      <button type="button" onClick={() => copyChars(cps, what)} className="group text-left" title="Copy these characters">
        <span dir="ltr" className="text-gray-900 dark:text-gray-100 text-sm break-all">{cps.slice(0, 24).map(c => <span key={c} className="inline-block min-w-[1.1em] text-center">{shownChar(c)}</span>)}{cps.length > 24 ? ' …' : ''}</span>
        <span className="ml-1 text-[10px] text-gray-500 dark:text-gray-400 group-hover:text-brand-600 whitespace-nowrap"><Copy size={10} className="inline -mt-0.5" /> {cps.length.toLocaleString()}</span>
      </button>
    ) : <span className="text-gray-300 dark:text-gray-600">–</span>);
    const emptyNote = unicodeBlocks?.length ? 'Both fonts cover exactly the same characters.' : 'The Unicode block list could not be loaded, so coverage by block is not shown.';
    return (
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-gray-500 dark:text-gray-400">{plural(rows.length, 'block')}</span>
          {inline && <div className="flex flex-wrap items-center gap-x-4 gap-y-2"><div className="w-44">{orderControl}</div><label className={checkRow}><input type="checkbox" className={checkCls} checked={onlyDiffBlocks} onChange={(e) => set({ onlyDiffBlocks: e.target.checked })} /> Only blocks that differ</label></div>}
        </div>
        {/* Wide screens: one table. Phones: one card per block */}
        <div className={cn(panelCls, 'overflow-x-auto max-lg:hidden')}>
          <table className="w-full text-xs">
            <thead className="bg-gray-50 dark:bg-gray-800/60 text-gray-500 dark:text-gray-400 text-left">
              <tr><th className="px-3 py-2 font-medium">Block</th><th className={cn('px-3 py-2 font-medium w-36 truncate', tone(0).text)}>{a.name}</th><th className={cn('px-3 py-2 font-medium w-36 truncate', tone(1).text)}>{b.name}</th><th className="px-3 py-2 font-medium">Missing from {letter(1)}</th><th className="px-3 py-2 font-medium">Missing from {letter(0)}</th></tr>
            </thead>
            <tbody>
              {!rows.length ? <tr><td colSpan={5} className="px-3 py-6 text-center text-gray-500 dark:text-gray-400">{emptyNote}</td></tr> : rows.map(r => (
                <tr key={r.name} className="border-t border-gray-100 dark:border-gray-800 align-top">
                  <td className="px-3 py-2"><button type="button" onClick={() => openBlock(r.name)} className="text-left text-gray-800 dark:text-gray-200 hover:text-brand-600 dark:hover:text-brand-400 hover:underline">{r.name}</button></td>
                  <td className="px-3 py-2">{bar(r.a, r.size, 0)}</td>
                  <td className="px-3 py-2">{bar(r.b, r.size, 1)}</td>
                  <td className="px-3 py-2">{missing(r.onlyA, `missing from ${b.name}`)}</td>
                  <td className="px-3 py-2">{missing(r.onlyB, `missing from ${a.name}`)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="lg:hidden space-y-2">
          {!rows.length ? <p className="py-6 text-center text-xs text-gray-500 dark:text-gray-400">{emptyNote}</p> : rows.map(r => (
            <div key={r.name} className={cn(panelCls, 'p-3 space-y-2 text-xs')}>
              <button type="button" onClick={() => openBlock(r.name)} className="font-medium text-left text-gray-800 dark:text-gray-200 hover:text-brand-600 dark:hover:text-brand-400">{r.name}</button>
              <div className="grid grid-cols-2 gap-3">
                <div><div className={cn('text-[10px] font-semibold mb-0.5', tone(0).text)}>{letter(0)}</div>{bar(r.a, r.size, 0)}</div>
                <div><div className={cn('text-[10px] font-semibold mb-0.5', tone(1).text)}>{letter(1)}</div>{bar(r.b, r.size, 1)}</div>
              </div>
              {r.onlyA.length > 0 && <div><div className="text-[10px] text-gray-500 dark:text-gray-400">Missing from {letter(1)}</div>{missing(r.onlyA, `missing from ${b.name}`)}</div>}
              {r.onlyB.length > 0 && <div><div className="text-[10px] text-gray-500 dark:text-gray-400">Missing from {letter(0)}</div>{missing(r.onlyB, `missing from ${a.name}`)}</div>}
            </div>
          ))}
        </div>
      </div>
    );
  })();

  const metricsView = data && (() => {
    const em = 170;
    const sample = [...'Hxgp'].every(ch => data.ca.has(ch.codePointAt(0)) && data.cb.has(ch.codePointAt(0))) ? 'Hxgp' : sharedSample(data.both, 4);
    const left = 8;
    const k = [0, 1].map(i => em * glyphScales[i] / data.metrics[i].upm);
    // One scale and one baseline for both, so the drawings can be compared line for line
    const top = Math.max(...data.metrics.map((m, i) => Math.max(m.ascender || 0, m.capHeight || 0) * k[i]));
    const bottom = Math.max(...data.metrics.map((m, i) => Math.abs(Math.min(m.descender || 0, 0)) * k[i]));
    const base = 18 + top;
    const H = Math.ceil(base + bottom + 18);
    const panels = [a, b].map((f, i) => {
      const m = data.metrics[i];
      let x = left + 8;
      const glyphs = Array.from(sample).map(ch => {
        const g = glyphOf(f, ch.codePointAt(0));
        if (!g) return null;
        const d = glyphD(f.fontObj, g, x, base, em * glyphScales[i]);
        x += (g.advanceWidth || 0) * k[i];
        return d;
      }).filter(Boolean).join('');
      const marks = [['Ascender', m.ascender], ['Cap height', m.capHeight], ['x-height', m.xHeight], ['Baseline', 0], ['Descender', m.descender]]
        .filter(([name, v]) => typeof v === 'number' && (name === 'Baseline' || v !== 0)).map(([name, v]) => ({ name, v, y: base - v * k[i] }));
      // Labels a little apart, even where two lines nearly meet (on a phone the drawing shrinks, the labels don't)
      const sorted = [...marks].sort((p, q) => p.y - q.y);
      sorted.forEach((mk, j) => { mk.ly = j ? Math.max(mk.y, sorted[j - 1].ly + 17) : mk.y; });
      return { f, i, glyphs, marks, w: Math.max(x + 16, 220) };
    });
    const W = Math.max(...panels.map(p => p.w));
    // Values in font units, compared per 1000 units of each font's em so different em sizes still line up
    const UNIT_ROWS = new Set(['Ascender', 'Descender', 'Line gap', 'Typo ascender', 'Typo descender', 'Typo line gap', 'Win ascent', 'Win descent', 'x-height', 'Cap height', 'Underline position', 'Underline thickness', 'Average width']);
    const delta = (label, va, vb) => {
      const na = Number(va); const nb = Number(vb);
      if (va === '' || vb === '' || va == null || vb == null || !Number.isFinite(na) || !Number.isFinite(nb) || label === 'Units per em') return null;
      const d = UNIT_ROWS.has(label) ? nb * 1000 / data.metrics[1].upm - na * 1000 / data.metrics[0].upm : nb - na;
      const r = Math.round(d * 10) / 10;
      if (!r) return null;
      return `${r > 0 ? '+' : '−'}${Math.abs(r).toLocaleString()}`;
    };
    return (
      <div className="space-y-4">
        {inline && <div className="flex flex-wrap items-center justify-end gap-2"><span className={fieldLabel}>Match the size by</span><div className="w-full sm:w-64">{matchControl}</div></div>}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {panels.map(p => (
            <div key={p.i} className={cn(panelCls, 'p-3')}>
              <div className={cn('text-[11px] font-semibold mb-1 truncate', tone(p.i).text)}>{letter(p.i)} · {names[p.i]}</div>
              <div className="flex">
                {/* The names stand beside the drawing, not in it: they keep their size when it shrinks */}
                <div className="relative w-[5.5rem] shrink-0 text-[10px] leading-none text-gray-600 dark:text-gray-300" aria-hidden="true">
                  {p.marks.map(({ name, v, ly }) => <span key={name} className="absolute left-0 -translate-y-1/2 whitespace-nowrap" style={{ top: `${(ly / H) * 100}%` }}>{name} <span className="tabular-nums text-gray-500 dark:text-gray-400">{withMinus(v)}</span></span>)}
                </div>
                <svg viewBox={`0 0 ${W} ${H}`} className="block flex-1 min-w-0 h-auto" role="img" aria-label={`${names[p.i]} vertical metrics: ${p.marks.map(({ name, v }) => `${name} ${withMinus(v)}`).join(', ')}`}>
                  {p.marks.map(({ name, y }) => (
                    <line key={name} x1={0} x2={W} y1={y} y2={y} stroke="currentColor" className={name === 'Baseline' ? 'text-gray-400 dark:text-gray-500' : 'text-gray-300 dark:text-gray-700'} strokeDasharray={name === 'Baseline' ? undefined : '4 4'} vectorEffect="non-scaling-stroke" />
                  ))}
                  <path d={p.glyphs} fill="currentColor" className={tone(p.i).text} />
                </svg>
              </div>
            </div>
          ))}
          <div className={cn(panelCls, 'p-3 lg:col-span-2')}>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mb-1 text-[11px] font-semibold">
              <span className="text-gray-500 dark:text-gray-400">Both on one baseline</span>
              <span className={tone(0).text}>Filled and solid lines: {names[0]}</span>
              <span className={tone(1).text}>Outline and dashed lines: {names[1]}</span>
            </div>
            <svg viewBox={`0 0 ${W} ${H}`} className="block w-full max-w-3xl mx-auto h-auto" role="img" aria-label={`${a.name} and ${b.name} vertical metrics, one over the other`}>
              {panels.map(p => p.marks.filter(mk => mk.name !== 'Baseline').map(({ name, y }) => (
                <line key={`${p.i}-${name}`} x1={0} x2={W} y1={y} y2={y} stroke="currentColor" strokeDasharray={p.i ? '5 4' : undefined} className={tone(p.i).text} strokeOpacity={0.7} vectorEffect="non-scaling-stroke"><title>{`${name}: ${p.f.name}`}</title></line>
              )))}
              <line x1={0} x2={W} y1={base} y2={base} stroke="currentColor" className="text-gray-400 dark:text-gray-500" vectorEffect="non-scaling-stroke" />
              <path d={panels[0].glyphs} fill="currentColor" fillOpacity={0.3} className={tone(0).text} />
              <path d={panels[1].glyphs} fill="none" stroke="currentColor" strokeWidth={1.5} vectorEffect="non-scaling-stroke" className={tone(1).text} />
            </svg>
          </div>
        </div>
        <div className={cn(panelCls, 'overflow-x-auto')}>
          <table className="w-full sm:min-w-[32rem] text-xs">
            <thead className="bg-gray-50 dark:bg-gray-800/60 text-left"><tr><th className="px-3 py-2 font-medium text-gray-500 dark:text-gray-400"><span className="sr-only">Metric</span></th>{[a, b].map((f, i) => <th key={f.id} className={cn('px-3 py-2 font-semibold', tone(i).text)}>{names[i]}</th>)}<th className="px-3 py-2 font-medium text-gray-500 dark:text-gray-400" title="B minus A. Lengths are per 1000 units of each font's em, so fonts with different em sizes compare fairly">B − A</th></tr></thead>
            <tbody>
              {metricRows([a, b]).filter(([label]) => !['Family', 'Style', 'Version', 'Format', 'Glyphs', 'Characters', 'Variable axes', 'Named instances'].includes(label)).map(([label, va, vb]) => {
                const dl = delta(label, va, vb);
                return (
                  <tr key={label} className="border-t border-gray-100 dark:border-gray-800">
                    <td className="px-3 py-1.5 text-gray-500 dark:text-gray-400">{label}</td>
                    {[va, vb].map((v, i) => <td key={i} className={cn('px-3 py-1.5 tabular-nums', String(va) !== String(vb) ? 'font-semibold text-gray-900 dark:text-white' : 'text-gray-600 dark:text-gray-400')}>{fmt(v)}</td>)}
                    <td className={cn('px-2 sm:px-3 py-1.5 tabular-nums whitespace-nowrap', dl ? 'text-gray-800 dark:text-gray-200' : 'text-gray-500 dark:text-gray-400')}>{dl ? <>{dl}{UNIT_ROWS.has(label) && <span className="text-[10px] text-gray-500 dark:text-gray-400"> /1000</span>}</> : '–'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  })();

  return (
    <div className="pb-32 max-w-6xl mx-auto space-y-5 animate-fade-in">
      {slot && createPortal(<div key={`cmp-${tab}`}>{sidebarPanel}</div>, slot)}
      {empty ? (
        <div className="max-w-xl mx-auto py-20 text-center space-y-3">
          <GitCompare size={32} className="mx-auto text-gray-500 dark:text-gray-400" />
          <h2 className="text-lg font-semibold text-gray-900 dark:text-white">{fontList.length ? 'Open one more font to compare' : 'Open two fonts to compare them'}</h2>
          <p className="text-sm text-gray-500 dark:text-gray-400">See the characters, features, scripts and metrics that differ, the same text set in each, and every glyph drawn on top of its counterpart.</p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-brand-600 text-onpress text-sm font-semibold hover:bg-press/85 cursor-pointer relative has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-500"><Upload size={16} /> Open fonts<input type="file" className="sr-only" accept=".ttf,.otf,.woff,.woff2,.ttc,.otc" multiple onChange={onOpenFonts} /></label>
            <Button variant="outline" size="md" onClick={onClose}>Back to glyphs</Button>
          </div>
        </div>
      ) : (
        <>
          {header}
          <div className="sticky -top-3 sm:-top-4 lg:-top-6 z-20 py-2 -my-2 bg-paper">
            <div role="tablist" aria-label="Comparison views" onKeyDown={tabKeys} className="flex bg-gray-100 dark:bg-gray-800 p-0.5 rounded-lg">
              {MODES.map(({ value: v, label, icon, title }) => { const Icon = icon; return (
                <button key={v} type="button" role="tab" id={`cmp-tab-${v}`} aria-controls="cmp-panel" aria-selected={mode === v} tabIndex={mode === v ? 0 : -1} onClick={() => set({ mode: v })} title={title} className={cn('flex-1 min-w-0 rounded-md flex items-center justify-center gap-1.5 px-1 py-1.5 text-[11px] sm:text-xs font-medium transition-all', mode === v ? 'bg-white dark:bg-gray-700 shadow-sm text-brand-600 dark:text-brand-300' : 'text-gray-600 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200')}>
                  <Icon size={13} className="shrink-0 max-[420px]:hidden" /><span className="truncate">{label}</span>
                </button>
              ); })}
            </div>
          </div>
          <div id="cmp-panel" role="tabpanel" aria-labelledby={`cmp-tab-${mode}`}>
            {mode === 'overview' && overview}
            {mode === 'text' && textView}
            {mode === 'glyphs' && glyphsView}
            {mode === 'coverage' && coverageView}
            {mode === 'metrics' && metricsView}
          </div>
          {detail}
        </>
      )}
    </div>
  );
};

export default CompareStudio;
