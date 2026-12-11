import React, { useState, useEffect, useLayoutEffect, useMemo, useCallback, useRef, useDeferredValue, lazy, Suspense } from 'react';
import {
  Upload, Moon, Sun, Download, ChevronLeft, X, Type, Trash2, AlertTriangle, Undo2, Redo2,
  RotateCcw, Loader2, Search, CheckSquare, FileImage, FileType, FileJson, Copy,
  Filter, Settings2, FolderOpen, Sparkles, Keyboard, Info, ZoomIn, BarChart3, Package, GitCompare
} from 'lucide-react';
import JSZip from 'jszip';
import { saveAs } from 'file-saver';
import toast, { Toaster } from 'react-hot-toast';

import Sidebar from './components/Sidebar';
import GlyphCard from './components/GlyphCard';
import BlockSection from './components/BlockSection';
import PaginationControls from './components/PaginationControls';
import TypeTester from './components/TypeTester';
import GlyphInspector from './components/GlyphInspector';
import FontOverview from './components/FontOverview';
const KerningView = lazy(() => import('./components/KerningView'));
const SpecimenView = lazy(() => import('./components/SpecimenView'));
const CompareView = lazy(() => import('./components/CompareView'));
import { buildGlyphSources, SOURCE_KINDS } from './utils/ligatures';
import { isWoff2 } from './utils/woff2';
import { Button, AppLogo, ConfirmationModal, ExportOptionsModal, CheckboxOption, ShortcutsModal } from './components/UIComponents';

import {
  cn, svgToPng, DEFAULT_SETTINGS, formatRange, hasUnicode, toHex,
  LARGE_BLOCK_THRESHOLD, LARGE_BLOCK_PAGE_SIZE, ERROR_VIEW_PAGE_SIZE, SUPPORTED_FONT_EXTENSIONS,
  createSubset, sfntToWoff, escapeXml, isWoff, woffToSfnt, isFontCollection, extractCollectionFaces, generateCSS, buildGlyphExport, renameSfnt, getEmbeddingPermissions, DEFAULT_EXPORT_OPTIONS, isGlyphClipping,
  computeSpriteLayout, getSpriteCells, readColorFont, parseFontBuffer, spriteKey, sanitizeFileName, getFontFamilyName,
  isVariableFont, getDefaultCoords, coordsToKey, keyToCoords, isDefaultCoords, getInstanceName,
  getNamedInstances, getVariedGlyph, createInstanceEntries, pathToD,
  buildGlyphFileName, loadPrefs, savePrefs, getFontName
} from './utils/utils';

const HISTORY_LIMIT = 50;
const CARD_SIZES = { xs: 88, sm: 112, md: 136, lg: 176, xl: 232 };
const CARD_SIZE_ORDER = Object.keys(CARD_SIZES);
const SCAN_BATCH = 2000;
const SCAN_DEBOUNCE_MS = 400;
const GLYPH_PARSE_BATCH = 500;

const yieldToBrowser = () => new Promise(resolve => setTimeout(resolve, 0));
const fileExtension = (name) => name.split('.').pop().toLowerCase();

const THEME_KEY = 'glyphscopex-theme';

/** Light by default; dark only when the user has switched to it. */
const readInitialDark = () => {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'dark' || saved === 'light') return saved === 'dark';
    const legacy = localStorage.getItem('glyphscopex-dark');
    if (legacy !== null) return legacy === '1';
  } catch { /* storage unavailable */ }
  return false;
};

/** Binary search in the (sorted, non-overlapping) Unicode block table. */
const findBlockIndex = (blocks, cp) => {
  let lo = 0, hi = blocks.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (cp < blocks[mid].start) hi = mid - 1;
    else if (cp > blocks[mid].end) lo = mid + 1;
    else return mid;
  }
  return -1;
};

/** Parse one font file into the app's font entry structure. */
const parseFontFile = async ({ buffer, fileName, fileSize, sourceFormat }, id, unicodeNames) => {
  const parsedFont = parseFontBuffer(buffer);
  const os2 = parsedFont.tables.os2;
  const fontMetrics = {
    ascender: parsedFont.ascender,
    descender: parsedFont.descender,
    unitsPerEm: parsedFont.unitsPerEm,
    capHeight: os2?.sCapHeight || undefined,
    xHeight: os2?.sxHeight || undefined,
  };

  // Which characters produce the unencoded glyphs (ligatures, conjuncts, alternates)
  let sources = new Map();
  try { sources = buildGlyphSources(parsedFont); } catch (e) { console.warn('GSUB analysis failed', e); }
  let color = null;
  try { color = readColorFont(parsedFont); } catch (e) { console.warn('COLR/CPAL read failed', e); }

  const glyphs = [];
  const total = parsedFont.glyphs.length;
  for (let start = 0; start < total; start += GLYPH_PARSE_BATCH) {
    const end = Math.min(start + GLYPH_PARSE_BATCH, total);
    for (let i = start; i < end; i++) {
      const glyph = parsedFont.glyphs.get(i);
      const unicode = glyph.unicode;
      const hexStr = unicode !== undefined ? toHex(unicode) : null;
      const source = hexStr ? null : sources.get(i);
      glyphs.push({
        ...(source ? { seq: source.seq, seqKind: source.kind, seqFeature: source.feature } : {}),
        index: i,
        glyph,
        unicode,
        name: glyph.name,
        unicodeName: (hexStr && unicodeNames[hexStr])
          || (source ? `${SOURCE_KINDS[source.kind]} ${source.seq}${source.feature ? ` (${source.feature})` : ''}` : null)
          || glyph.name || (hexStr ? 'Unnamed' : `Glyph ${i}`),
        hex: hexStr ? `U+${hexStr}` : 'No Unicode',
        fontMetrics,
        ...(color?.layers.has(i) ? { colorLayers: color.layers.get(i), palettes: color.palettes } : {}),
      });
    }
    if (end < total) await yieldToBrowser();
  }

  const family = getFontFamilyName(parsedFont, '');
  const style = getFontName(parsedFont, 'preferredSubfamily') || getFontName(parsedFont, 'fontSubfamily');
  const displayName = family ? `${family}${style && !/^regular$/i.test(style) ? ` ${style}` : ''}` : '';

  return {
    id,
    name: displayName || fileName.replace(/\.(ttf|otf|woff2?|ttc|otc)$/i, ''),
    fileName,
    fileSize,
    sourceFormat,
    color: color ? { palettes: color.palettes, glyphCount: color.layers.size } : null,
    fontObj: parsedFont,
    buffer,
    glyphs,
    originalCount: glyphs.length,
  };
};

export default function GlyphScopeX() {
  // Saved preferences (read once)
  const [prefs] = useState(loadPrefs);
  const pref = (key, fallback) => (prefs[key] !== undefined ? prefs[key] : fallback);
  const initialSettings = { ...DEFAULT_SETTINGS, ...(prefs.globalSettings || {}), translateX: 0, translateY: 0 };

  // --- Static data ---
  const [unicodeData, setUnicodeData] = useState(null); // { blocks, names }

  // --- Fonts ---
  const [fontList, setFontList] = useState([]);
  const [activeFontIndex, setActiveFontIndex] = useState(0);
  const [compareFontIndex, setCompareFontIndex] = useState(null);
  const [filterMode, setFilterMode] = useState(() => pref('filterMode', 'unicode'));
  const [isBusy, setIsBusy] = useState(false);
  const nextFontIdRef = useRef(1);
  const [variationsByFont, setVariationsByFont] = useState({}); // font id -> axis coordinates

  // --- View ---
  const [darkMode, setDarkMode] = useState(readInitialDark);
  const [isDragging, setIsDragging] = useState(false);
  const [viewMode, setViewMode] = useState('all'); // all | block | errors | tester | overview
  const [activeBlockName, setActiveBlockName] = useState(null);
  const [collapsedBlocks, setCollapsedBlocks] = useState(() => new Set());
  const [currentPage, setCurrentPage] = useState(1);
  const [isSidebarOpen, setIsSidebarOpen] = useState(() => pref('isSidebarOpen', true));
  const [showGuidelines, setShowGuidelines] = useState(() => pref('showGuidelines', false));
  const [cardSize, setCardSize] = useState(() => (CARD_SIZES[prefs.cardSize] ? prefs.cardSize : 'md'));
  const [inspectIndex, setInspectIndex] = useState(null);
  const [showShortcuts, setShowShortcuts] = useState(false);

  // --- Search ---
  const [searchInput, setSearchInput] = useState('');
  const searchTerm = useDeferredValue(searchInput);
  const [searchConfig, setSearchConfig] = useState(() => ({ unicode: true, character: true, name: false, ...(prefs.searchConfig || {}) }));
  const [isSearchMenuOpen, setIsSearchMenuOpen] = useState(false);
  const searchInputRef = useRef(null);
  const searchMenuRef = useRef(null);

  // --- Selection & focus ---
  const [selectedIndices, setSelectedIndices] = useState(() => new Set());
  const [lastSelectedIndex, setLastSelectedIndex] = useState(null);
  const [focusedGlyphIndex, setFocusedGlyphIndex] = useState(null);

  // --- Clipping scan ---
  const [errorIndices, setErrorIndices] = useState(() => new Set());
  const [isScanning, setIsScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState(0);
  const scanIdRef = useRef(0);

  // --- Export ---
  const [exportFormat, setExportFormat] = useState(() => pref('exportFormat', 'svg'));
  const [pngScale, setPngScale] = useState(() => pref('pngScale', 1));
  const [zipLayout, setZipLayout] = useState(() => pref('zipLayout', 'flat')); // flat | blocks
  const [includeManifest, setIncludeManifest] = useState(() => pref('includeManifest', false));
  const [isProcessing, setIsProcessing] = useState(false);
  const [preset, setPreset] = useState('custom');
  const [filenamePattern, setFilenamePattern] = useState(() => pref('filenamePattern', 'U+{hex}'));
  const [ligaturePattern, setLigaturePattern] = useState(() => pref('ligaturePattern', '{char}'));
  const [exportOptions, setExportOptions] = useState(() => ({ ...DEFAULT_EXPORT_OPTIONS, ...(prefs.exportOptions || {}) }));
  const [subsetModal, setSubsetModal] = useState({ isOpen: false, formats: { sfnt: true, woff: false, woff2: true }, source: 'selection', text: '', ranges: '', staticInstance: true, dropHinting: false });
  const [spriteModal, setSpriteModal] = useState(() => ({ isOpen: false, formats: { png: true, svg: true, json: true }, transparent: false, cell: 90, color: '#000000', ...(prefs.sprite || {}) }));
  const [cssModalOpen, setCssModalOpen] = useState(false);

  // --- Settings & history ---
  const [globalSettings, setGlobalSettings] = useState(initialSettings);
  const [overrides, setOverrides] = useState({});
  const [history, setHistory] = useState(() => ({ stack: [{ globalSettings: initialSettings, overrides: {} }], index: 0 }));

  // --- Floating selection toolbar ---
  const [floatingPos, setFloatingPos] = useState(null);
  const floatingDragRef = useRef(null);

  const [confirmState, setConfirmState] = useState({ isOpen: false, title: '', message: '', confirmText: 'Confirm', onConfirm: () => {}, isDangerous: false });
  const closeConfirm = useCallback(() => setConfirmState(prev => ({ ...prev, isOpen: false })), []);
  const isAnyModalOpen = confirmState.isOpen || subsetModal.isOpen || spriteModal.isOpen || cssModalOpen || showShortcuts;

  // ---------------------------------------------------------------------------
  // Effects: static data, theme, outside clicks
  // ---------------------------------------------------------------------------

  useEffect(() => {
    let cancelled = false;
    Promise.all([import('./blocks'), import('./unicodeNames')])
      .then(([blocksModule, namesModule]) => {
        if (!cancelled) setUnicodeData({ blocks: blocksModule.UNICODE_BLOCKS, names: namesModule.UNICODE_NAMES });
      })
      .catch((error) => {
        console.error('Failed to load unicode data:', error);
        if (!cancelled) {
          setUnicodeData({ blocks: [], names: {} });
          toast.error('Unicode block/name data could not be loaded.');
        }
      });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    document.documentElement.style.colorScheme = darkMode ? 'dark' : 'light';
  }, [darkMode]);
  useEffect(() => {
    try { localStorage.setItem(THEME_KEY, darkMode ? 'dark' : 'light'); } catch { /* storage unavailable */ }
  }, [darkMode]);

  // Persist preferences (debounced)
  useEffect(() => {
    const t = setTimeout(() => savePrefs({
      globalSettings: { ...globalSettings, translateX: 0, translateY: 0 },
      filterMode, isSidebarOpen, showGuidelines, cardSize, searchConfig,
      exportFormat, pngScale, zipLayout, includeManifest, filenamePattern, ligaturePattern, exportOptions,
      sprite: { formats: spriteModal.formats, transparent: spriteModal.transparent, cell: spriteModal.cell, color: spriteModal.color },
    }), 300);
    return () => clearTimeout(t);
  }, [globalSettings, filterMode, isSidebarOpen, showGuidelines, cardSize, searchConfig, exportFormat, pngScale, zipLayout, includeManifest, filenamePattern, ligaturePattern, exportOptions, spriteModal.formats, spriteModal.transparent, spriteModal.cell, spriteModal.color]);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (searchMenuRef.current && !searchMenuRef.current.contains(event.target)) setIsSearchMenuOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // ---------------------------------------------------------------------------
  // Derived data
  // ---------------------------------------------------------------------------

  const activeFont = fontList[activeFontIndex] || null;
  const font = activeFont?.fontObj || null;
  const isVariable = isVariableFont(font);

  // Variable fonts: the axis values chosen for each font (default instance if none)
  const coordsFor = useCallback((entry) => {
    if (!entry || !isVariableFont(entry.fontObj)) return null;
    return variationsByFont[entry.id] || getDefaultCoords(entry.fontObj);
  }, [variationsByFont]);
  const activeCoords = coordsFor(activeFont);
  const activeCoordsKey = coordsToKey(activeCoords);
  // Rendering many glyphs at a new instance is expensive: let slider updates stay responsive
  const renderCoordsKey = useDeferredValue(activeCoordsKey);
  const activeInstanceName = isVariable ? (getInstanceName(font, activeCoords) || 'Custom') : null;

  /** Glyph entries of a font at its selected variable-font instance. */
  const instanceGlyphs = useCallback((entry, key) => {
    const coords = keyToCoords(key);
    if (!coords || isDefaultCoords(entry.fontObj, coords)) return entry.glyphs;
    return createInstanceEntries(entry.glyphs, entry.fontObj, coords);
  }, []);

  const glyphs = useMemo(() => {
    if (!activeFont) return [];
    const all = instanceGlyphs(activeFont, renderCoordsKey);
    return filterMode === 'unicode' ? all.filter(hasUnicode) : all;
  }, [activeFont, filterMode, renderCoordsKey, instanceGlyphs]);

  const compareFont = compareFontIndex !== null ? fontList[compareFontIndex] : null;
  const compareCoordsKey = coordsToKey(coordsFor(compareFont));
  const comparisonMap = useMemo(() => {
    if (!compareFont) return null;
    const byUnicode = new Map();
    const byName = new Map();
    instanceGlyphs(compareFont, compareCoordsKey).forEach(g => {
      if (hasUnicode(g)) byUnicode.set(g.unicode, g);
      if (g.name) byName.set(g.name, g);
    });
    return { byUnicode, byName };
  }, [compareFont, compareCoordsKey, instanceGlyphs]);

  const getComparisonGlyph = useCallback((g) => {
    if (!comparisonMap) return null;
    return (hasUnicode(g) && comparisonMap.byUnicode.get(g.unicode)) || (g.name && comparisonMap.byName.get(g.name)) || null;
  }, [comparisonMap]);

  const filteredGlyphs = useMemo(() => {
    const term = searchTerm.trim();
    if (!term) return glyphs;
    const lower = term.toLowerCase();
    const codePoints = Array.from(term);
    const isSingleChar = codePoints.length === 1;
    const hexQuery = lower.replace(/^(u\+|0x|\\u)/, '');
    const isHexQuery = /^[0-9a-f]+$/.test(hexQuery);

    // Several hex values ("0041 0042, U+0995") or a code point range ("0041-005A")
    const hexTokens = lower.split(/[\s,;]+/).map(t => t.replace(/^(u\+|0x|\\u)/, '')).filter(Boolean);
    const rangeMatch = /^(?:u\+)?([0-9a-f]{1,6})\s*(?:-|–|\.\.)\s*(?:u\+)?([0-9a-f]{1,6})$/.exec(lower);
    if (searchConfig.unicode && rangeMatch) {
      const a = parseInt(rangeMatch[1], 16), b = parseInt(rangeMatch[2], 16);
      const [lo, hi] = a <= b ? [a, b] : [b, a];
      return glyphs.filter(g => hasUnicode(g) && g.unicode >= lo && g.unicode <= hi);
    }
    if (searchConfig.unicode && hexTokens.length > 1 && hexTokens.every(t => /^[0-9a-f]{2,6}$/.test(t))) {
      const wanted = new Set(hexTokens.map(t => parseInt(t, 16)));
      return glyphs.filter(g => hasUnicode(g) && wanted.has(g.unicode));
    }
    // Pasted text: show every character it contains ("Hello", "বাংলা")
    // Treat as hex when prefixed (U+, 0x), all digits, or 4+ hex digits; otherwise "cafe" etc. are words
    const looksLikeHex = isHexQuery && (/^(u\+|0x|\\u)/.test(lower) || /^[0-9]+$/.test(hexQuery) || hexQuery.length >= 4);
    const byCharacters = () => {
      const wanted = new Set(codePoints.filter(c => c.trim()).map(c => c.codePointAt(0)));
      // …plus the ligatures / conjuncts / variants that the text can produce ("ক্ষমা" → ক্ষ)
      return glyphs.filter(g => (hasUnicode(g) ? wanted.has(g.unicode) : !!g.seq && term.includes(g.seq)));
    };
    if (searchConfig.character && codePoints.length > 1 && !looksLikeHex && !(searchConfig.name && /^[a-z0-9 -]+$/i.test(term))) {
      return byCharacters();
    }

    const result = glyphs.filter(g => {
      // Smart character: a single typed character matches that character exactly
      if (searchConfig.character && isSingleChar && hasUnicode(g)) {
        const ch = String.fromCodePoint(g.unicode);
        if (ch === term || ch.toLowerCase() === lower) return true;
      }
      if (searchConfig.character && g.seq && g.seq === term) return true;
      if (searchConfig.unicode && isHexQuery && hasUnicode(g) && !(searchConfig.character && isSingleChar)) {
        if (toHex(g.unicode).toLowerCase().includes(hexQuery)) return true;
      }
      if (searchConfig.name) {
        if (g.name?.toLowerCase().includes(lower) || g.unicodeName?.toLowerCase().includes(lower)) return true;
      }
      return false;
    });
    // "cafe", "bad" … look like hex but are probably words: fall back to their characters
    if (result.length === 0 && searchConfig.character && codePoints.length > 1) return byCharacters();
    return result;
  }, [glyphs, searchTerm, searchConfig]);

  const blocks = useMemo(() => {
    if (!unicodeData) return [];
    const table = unicodeData.blocks;
    const buckets = new Map();
    const other = [];
    filteredGlyphs.forEach(g => {
      let bi = hasUnicode(g) ? findBlockIndex(table, g.unicode) : -1;
      // Ligatures / conjuncts go right after the block of their first character
      if (bi === -1 && g.seq) {
        const first = findBlockIndex(table, g.seq.codePointAt(0));
        if (first !== -1) bi = first + 0.5;
      }
      if (bi === -1) { other.push(g); return; }
      if (!buckets.has(bi)) buckets.set(bi, []);
      buckets.get(bi).push(g);
    });
    const result = Array.from(buckets.keys()).sort((a, b) => a - b).map(bi => {
      const glyphList = buckets.get(bi);
      if (!Number.isInteger(bi)) {
        const base = table[Math.floor(bi)];
        return { name: `${base.name} · Ligatures & forms`, start: null, end: null, count: glyphList.length, glyphs: glyphList };
      }
      return { ...table[bi], count: glyphList.length, glyphs: glyphList };
    });
    if (other.length > 0) {
      result.push({ name: filterMode === 'all' ? 'Other / Ligatures' : 'Other / Unassigned', start: null, end: null, count: other.length, glyphs: other });
    }
    return result;
  }, [filteredGlyphs, filterMode, unicodeData]);

  const blocksByName = useMemo(() => new Map(blocks.map(b => [b.name, b])), [blocks]);
  const activeBlock = activeBlockName ? blocksByName.get(activeBlockName) || null : null;

  const paginatedBlocks = useMemo(() => {
    const pages = [];
    let page = [];
    let count = 0;
    for (const block of blocks) {
      let offset = 0;
      while (offset < block.glyphs.length) {
        if (count >= LARGE_BLOCK_PAGE_SIZE) { pages.push(page); page = []; count = 0; }
        const take = Math.min(LARGE_BLOCK_PAGE_SIZE - count, block.glyphs.length - offset);
        const slice = block.glyphs.slice(offset, offset + take);
        const isPartial = slice.length !== block.glyphs.length;
        page.push({
          ...block,
          name: block.name + (isPartial ? (offset === 0 ? ' (Start)' : ' (Cont.)') : ''),
          blockName: block.name,
          glyphs: slice,
          count: slice.length,
          isPartial,
        });
        count += take;
        offset += take;
      }
    }
    if (page.length > 0) pages.push(page);
    return pages;
  }, [blocks]);

  const errorGlyphs = useMemo(() => glyphs.filter(g => errorIndices.has(g.index)), [glyphs, errorIndices]);

  const totalPages = useMemo(() => {
    if (viewMode === 'all') return paginatedBlocks.length;
    if (viewMode === 'block' && activeBlock && activeBlock.glyphs.length > LARGE_BLOCK_THRESHOLD) return Math.ceil(activeBlock.glyphs.length / LARGE_BLOCK_PAGE_SIZE);
    if (viewMode === 'errors' && errorGlyphs.length > ERROR_VIEW_PAGE_SIZE) return Math.ceil(errorGlyphs.length / ERROR_VIEW_PAGE_SIZE);
    return 1;
  }, [viewMode, paginatedBlocks, activeBlock, errorGlyphs]);

  const page = Math.min(Math.max(1, currentPage), Math.max(1, totalPages));

  const visibleGlyphs = useMemo(() => {
    if (!font) return [];
    if (viewMode === 'errors') {
      if (errorGlyphs.length > ERROR_VIEW_PAGE_SIZE) return errorGlyphs.slice((page - 1) * ERROR_VIEW_PAGE_SIZE, page * ERROR_VIEW_PAGE_SIZE);
      return errorGlyphs;
    }
    if (viewMode === 'block') {
      if (!activeBlock) return [];
      if (activeBlock.glyphs.length > LARGE_BLOCK_THRESHOLD) return activeBlock.glyphs.slice((page - 1) * LARGE_BLOCK_PAGE_SIZE, page * LARGE_BLOCK_PAGE_SIZE);
      return activeBlock.glyphs;
    }
    if (viewMode === 'all') return (paginatedBlocks[page - 1] || []).flatMap(b => b.glyphs);
    return [];
  }, [font, viewMode, errorGlyphs, activeBlock, paginatedBlocks, page]);

  const getSettingsForGlyph = useCallback((idx) => overrides[idx] || globalSettings, [overrides, globalSettings]);

  // Latest values for stable callbacks (used by memoised glyph cards and async code)
  const latestRef = useRef({});
  useLayoutEffect(() => {
    latestRef.current = { globalSettings, overrides, glyphs, visibleGlyphs, lastSelectedIndex };
  });

  // ---------------------------------------------------------------------------
  // History
  // ---------------------------------------------------------------------------

  const saveToHistory = useCallback((newGlobal, newOverrides) => {
    setHistory(h => {
      const current = h.stack[h.index];
      if (current && current.globalSettings === newGlobal && current.overrides === newOverrides) return h;
      const stack = [...h.stack.slice(0, h.index + 1), { globalSettings: newGlobal, overrides: newOverrides }].slice(-HISTORY_LIMIT);
      return { stack, index: stack.length - 1 };
    });
  }, []);

  const restoreHistory = (index) => {
    const entry = history.stack[index];
    if (!entry) return;
    setGlobalSettings(entry.globalSettings);
    setOverrides(entry.overrides);
    latestRef.current = { ...latestRef.current, globalSettings: entry.globalSettings, overrides: entry.overrides };
    setHistory(h => ({ ...h, index }));
  };
  const canUndo = history.index > 0;
  const canRedo = history.index < history.stack.length - 1;
  const handleUndo = () => { if (canUndo) restoreHistory(history.index - 1); };
  const handleRedo = () => { if (canRedo) restoreHistory(history.index + 1); };

  const commitSettingChange = useCallback(() => {
    const { globalSettings: g, overrides: o } = latestRef.current;
    saveToHistory(g, o);
  }, [saveToHistory]);

  const handleReset = () => {
    setConfirmState({
      isOpen: true, title: 'Reset Settings', message: 'Reset all glyph settings and per-glyph adjustments to their defaults?', confirmText: 'Reset', isDangerous: true,
      onConfirm: () => {
        setGlobalSettings(DEFAULT_SETTINGS);
        setOverrides({});
        setPreset('custom');
        saveToHistory(DEFAULT_SETTINGS, {});
        closeConfirm();
      }
    });
  };

  // ---------------------------------------------------------------------------
  // Settings
  // ---------------------------------------------------------------------------

  /** Apply a settings patch to the selection (as overrides) or globally. */
  const updateSettings = useCallback((patch, commit = false) => {
    const { globalSettings: g, overrides: o } = latestRef.current;
    let newGlobal = g;
    let newOverrides = o;
    if (selectedIndices.size > 0) {
      newOverrides = { ...o };
      selectedIndices.forEach(i => { newOverrides[i] = { ...(o[i] || g), ...patch }; });
      setOverrides(newOverrides);
    } else {
      newGlobal = { ...g, ...patch };
      setGlobalSettings(newGlobal);
    }
    latestRef.current = { ...latestRef.current, globalSettings: newGlobal, overrides: newOverrides };
    if (commit) saveToHistory(newGlobal, newOverrides);
  }, [selectedIndices, saveToHistory]);

  const handleUpdateGlyphPos = useCallback((idx, tx, ty) => {
    const { globalSettings: g, overrides: o, glyphs: currentGlyphs } = latestRef.current;
    const updated = { ...(o[idx] || g), translateX: tx, translateY: ty };
    const next = { ...o, [idx]: updated };
    latestRef.current = { ...latestRef.current, overrides: next };
    setOverrides(next);
    // Immediate clipping feedback for the dragged glyph (the full scan is debounced)
    const glyph = currentGlyphs.find(x => x.index === idx);
    if (glyph) {
      const clipping = isGlyphClipping(glyph, updated);
      setErrorIndices(prev => {
        if (prev.has(idx) === clipping) return prev;
        const n = new Set(prev);
        if (clipping) n.add(idx); else n.delete(idx);
        return n;
      });
    }
  }, []);

  const handleDragEnd = useCallback(() => commitSettingChange(), [commitSettingChange]);

  const performAutoFit = () => {
    const targets = selectedIndices.size > 0 ? glyphs.filter(g => selectedIndices.has(g.index)) : visibleGlyphs;
    if (targets.length === 0) return;
    const next = { ...overrides };
    targets.forEach(g => {
      if (!g.glyph.path || g.glyph.path.commands.length === 0) return;
      const b = g.glyph.getBoundingBox();
      const w = b.x2 - b.x1;
      const h = b.y2 - b.y1;
      if (w <= 0 || h <= 0) return;
      next[g.index] = { ...(next[g.index] || globalSettings), scale: g.fontMetrics.unitsPerEm / Math.max(w, h), translateX: 0, translateY: 0, positioning: 'center' };
    });
    setOverrides(next);
    saveToHistory(globalSettings, next);
    toast.success(`Auto-fitted ${targets.length} glyph${targets.length > 1 ? 's' : ''}.`);
  };

  const handleAutoCanvasResize = (mode) => {
    if (!font) return;
    const targets = selectedIndices.size > 0 ? glyphs.filter(g => selectedIndices.has(g.index)) : glyphs;
    if (targets.length === 0) return;

    let newWidth = 100;
    let newHeight = 100;
    if (mode === 'max') {
      let maxW = 0, maxH = 0;
      targets.forEach(g => {
        const b = g.glyph.getBoundingBox();
        if (Number.isFinite(b.x2 - b.x1)) maxW = Math.max(maxW, b.x2 - b.x1);
        if (Number.isFinite(b.y2 - b.y1)) maxH = Math.max(maxH, b.y2 - b.y1);
      });
      newWidth = Math.max(100, Math.ceil((maxW / font.unitsPerEm) * 100));
      newHeight = Math.max(100, Math.ceil((maxH / font.unitsPerEm) * 100));
    } else if (mode === 'metrics') {
      newHeight = Math.max(100, Math.ceil(((font.ascender - font.descender) / font.unitsPerEm) * 100));
    }

    setPreset('custom');
    updateSettings({ canvasWidth: newWidth, canvasHeight: newHeight }, true);
  };

  // ---------------------------------------------------------------------------
  // Clipping scan (debounced, chunked, cancellable)
  // ---------------------------------------------------------------------------

  useEffect(() => {
    if (!font || glyphs.length === 0) return undefined;
    const scanId = ++scanIdRef.current;
    let timer = setTimeout(() => {
      const found = new Set();
      let i = 0;
      const step = () => {
        if (scanIdRef.current !== scanId) return;
        const end = Math.min(i + SCAN_BATCH, glyphs.length);
        for (; i < end; i++) {
          const g = glyphs[i];
          if (isGlyphClipping(g, overrides[g.index] || globalSettings)) found.add(g.index);
        }
        if (i < glyphs.length) {
          setScanProgress(Math.round((i / glyphs.length) * 100));
          timer = setTimeout(step, 0);
        } else {
          setErrorIndices(found);
          setIsScanning(false);
        }
      };
      if (glyphs.length > SCAN_BATCH) { setIsScanning(true); setScanProgress(0); }
      step();
    }, SCAN_DEBOUNCE_MS);
    const scanRef = scanIdRef;
    return () => {
      clearTimeout(timer);
      if (scanRef.current === scanId) { scanRef.current++; setIsScanning(false); }
    };
  }, [font, glyphs, globalSettings, overrides]);

  // ---------------------------------------------------------------------------
  // Fonts: loading, switching, removing
  // ---------------------------------------------------------------------------

  const resetGlyphState = () => {
    setSelectedIndices(new Set());
    setLastSelectedIndex(null);
    setFocusedGlyphIndex(null);
    setErrorIndices(new Set());
    setActiveBlockName(null);
    setCurrentPage(1);
    setViewMode(v => (v === 'tester' ? v : 'all'));
  };

  const processFiles = async (fileList) => {
    if (!unicodeData) { toast('Still loading, please try again in a moment.'); return; }
    const files = Array.from(fileList || []);
    if (files.length === 0) return;

    setIsBusy(true);
    const newFonts = [];
    for (const file of files) {
      const ext = fileExtension(file.name);
      if (!SUPPORTED_FONT_EXTENSIONS.includes(ext)) { toast.error(`${file.name}: unsupported file type.`); continue; }
      if ([...fontList, ...newFonts].some(f => f.fileName === file.name && f.fileSize === file.size)) { toast(`${file.name} is already loaded.`, { icon: 'ℹ️' }); continue; }
      try {
        let buffer = await file.arrayBuffer();
        let sourceFormat = ext.toUpperCase();
        if (isWoff(buffer)) {
          buffer = await woffToSfnt(buffer);
        } else if (isWoff2(buffer)) {
          const { woff2ToSfnt } = await import('./utils/woff2');
          buffer = await woff2ToSfnt(buffer);
          sourceFormat = 'WOFF2';
        }
        if (isFontCollection(buffer)) {
          const faces = extractCollectionFaces(buffer);
          for (let i = 0; i < faces.length; i++) {
            try {
              newFonts.push(await parseFontFile({ buffer: faces[i], fileName: file.name, fileSize: file.size, sourceFormat: `${sourceFormat} ${i + 1}/${faces.length}` }, nextFontIdRef.current++, unicodeData.names));
            } catch (err) {
              console.error('Failed to parse face', i, err);
              toast.error(`${file.name}: face ${i + 1} could not be read.`);
            }
            await yieldToBrowser();
          }
          continue;
        }
        newFonts.push(await parseFontFile({ buffer, fileName: file.name, fileSize: file.size, sourceFormat }, nextFontIdRef.current++, unicodeData.names));
      } catch (err) {
        console.error('Failed to parse', file.name, err);
        toast.error(`Failed to load ${file.name}: ${err?.message || 'invalid font file'}`);
      }
      await yieldToBrowser();
    }

    if (newFonts.length > 0) {
      const wasEmpty = fontList.length === 0;
      setFontList(prev => [...prev, ...newFonts]);
      if (wasEmpty) {
        setActiveFontIndex(0);
        setOverrides({});
        saveToHistory(globalSettings, {});
        resetGlyphState();
        setSearchInput('');
      }
      toast.success(`Loaded ${newFonts.length} font${newFonts.length > 1 ? 's' : ''}.`);
    }
    setIsBusy(false);
  };

  const handleFileUpload = (e) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = ''; // allow re-selecting the same file
    processFiles(files);
  };

  const switchFont = (index) => {
    if (index === activeFontIndex) return;
    setActiveFontIndex(index);
    setCompareFontIndex(null);
    setOverrides({});
    saveToHistory(globalSettings, {});
    resetGlyphState();
  };

  const removeFont = (index) => {
    const remaining = fontList.filter((_, i) => i !== index);
    setFontList(remaining);

    if (index === activeFontIndex) {
      setActiveFontIndex(Math.max(0, Math.min(index, remaining.length - 1)));
      setOverrides({});
      saveToHistory(globalSettings, {});
      resetGlyphState();
      setCompareFontIndex(null);
    } else {
      const newActive = index < activeFontIndex ? activeFontIndex - 1 : activeFontIndex;
      setActiveFontIndex(newActive);
      if (compareFontIndex === index) setCompareFontIndex(null);
      else if (compareFontIndex !== null && compareFontIndex > index) setCompareFontIndex(compareFontIndex - 1);
    }
    if (remaining.length === 0) setViewMode('all');
  };

  const handleModeSwitch = (mode) => {
    if (mode === filterMode) return;
    setFilterMode(mode);
    setSelectedIndices(new Set());
    setActiveBlockName(null);
    setCurrentPage(1);
    if (viewMode === 'block') setViewMode('all');
  };

  // ---------------------------------------------------------------------------
  // Drag & drop of font files
  // ---------------------------------------------------------------------------

  const isFileDrag = (e) => Array.from(e.dataTransfer?.types || []).includes('Files');
  const handleDragOver = (e) => {
    if (!isFileDrag(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    if (!isDragging) setIsDragging(true);
  };
  const handleDragLeave = (e) => {
    if (!isFileDrag(e)) return;
    if (e.relatedTarget && e.currentTarget.contains(e.relatedTarget)) return;
    setIsDragging(false);
  };
  const handleDrop = (e) => {
    if (!isFileDrag(e)) return;
    e.preventDefault();
    setIsDragging(false);
    processFiles(e.dataTransfer.files);
  };

  // ---------------------------------------------------------------------------
  // Selection
  // ---------------------------------------------------------------------------

  const handleSelectGlyph = useCallback((idx, { shift = false, toggle = false } = {}) => {
    const { visibleGlyphs: visible, lastSelectedIndex: anchor } = latestRef.current;
    if (shift && anchor !== null) {
      const from = visible.findIndex(g => g.index === anchor);
      const to = visible.findIndex(g => g.index === idx);
      if (from !== -1 && to !== -1) {
        const [a, b] = from < to ? [from, to] : [to, from];
        setSelectedIndices(prev => {
          const n = new Set(prev);
          for (let i = a; i <= b; i++) n.add(visible[i].index);
          return n;
        });
        setFocusedGlyphIndex(idx);
        return;
      }
    }
    setSelectedIndices(prev => {
      if (toggle || shift) {
        const n = new Set(prev);
        if (n.has(idx)) n.delete(idx); else n.add(idx);
        return n;
      }
      if (prev.has(idx) && prev.size === 1) return new Set();
      return new Set([idx]);
    });
    setLastSelectedIndex(idx);
    setFocusedGlyphIndex(idx);
  }, []);

  const deselectAllGlyphs = useCallback(() => { setSelectedIndices(new Set()); setLastSelectedIndex(null); }, []);

  const selectBlock = useCallback((block, select) => {
    setSelectedIndices(prev => {
      const n = new Set(prev);
      block.glyphs.forEach(g => { if (select) n.add(g.index); else n.delete(g.index); });
      return n;
    });
  }, []);

  // ---------------------------------------------------------------------------
  // Deleting glyphs (removes them from the working set, the font file is untouched)
  // ---------------------------------------------------------------------------

  const executeDeleteGlyphs = (indices) => {
    setFontList(prev => prev.map((f, i) => (i === activeFontIndex ? { ...f, glyphs: f.glyphs.filter(g => !indices.has(g.index)) } : f)));
    setSelectedIndices(prev => new Set([...prev].filter(i => !indices.has(i))));
    setErrorIndices(prev => new Set([...prev].filter(i => !indices.has(i))));
    if (focusedGlyphIndex !== null && indices.has(focusedGlyphIndex)) setFocusedGlyphIndex(null);
    if (viewMode === 'block' && activeBlock && activeBlock.glyphs.every(g => indices.has(g.index))) {
      setViewMode('all');
      setActiveBlockName(null);
    }
  };

  const requestDeleteGlyphs = (indices) => {
    if (indices.size === 0) return;
    const set = new Set(indices);
    setConfirmState({
      isOpen: true, title: 'Remove Glyphs', confirmText: 'Remove', isDangerous: true,
      message: `Remove ${set.size} glyph${set.size > 1 ? 's' : ''} from the working set? (The original font file is not modified.)`,
      onConfirm: () => { executeDeleteGlyphs(set); closeConfirm(); }
    });
  };

  const requestDeleteBlock = (block) => {
    setConfirmState({
      isOpen: true, title: 'Remove Block', confirmText: 'Remove', isDangerous: true,
      message: `Remove all ${block.glyphs.length} glyphs of "${block.name}"${searchTerm ? ' matching the current search' : ''}?`,
      onConfirm: () => { executeDeleteGlyphs(new Set(block.glyphs.map(g => g.index))); closeConfirm(); }
    });
  };

  // ---------------------------------------------------------------------------
  // Glyph export (ZIP of SVG/PNG)
  // ---------------------------------------------------------------------------

  const blockNameOf = useCallback((g) => {
    if (unicodeData && !hasUnicode(g) && g.seq) {
      const fi = findBlockIndex(unicodeData.blocks, g.seq.codePointAt(0));
      if (fi !== -1) return `${unicodeData.blocks[fi].name} - Ligatures & forms`;
    }
    if (!unicodeData || !hasUnicode(g)) return filterMode === 'all' ? 'Other - Ligatures' : 'Other';
    const bi = findBlockIndex(unicodeData.blocks, g.unicode);
    return bi === -1 ? 'Other' : unicodeData.blocks[bi].name;
  }, [unicodeData, filterMode]);

  /** e.g. "Bahnschrift" or "Bahnschrift Bold Condensed" (variable instance) */
  const exportFontName = () => {
    const base = activeFont?.name || 'font';
    if (!isVariable || isDefaultCoords(font, activeCoords)) return base;
    return `${base} ${activeInstanceName === 'Custom' ? activeCoordsKey.replace(/=/g, '').replace(/,/g, ' ') : activeInstanceName}`;
  };

  const fileNameFor = (g, fontName) => buildGlyphFileName(
    (!hasUnicode(g) && filterMode === 'all') ? ligaturePattern : filenamePattern,
    g, { fontName, blockName: blockNameOf(g) },
  );

  /** Download a single glyph directly (no ZIP). */
  const downloadSingleGlyph = async (g, format) => {
    const settings = getSettingsForGlyph(g.index);
    const name = fileNameFor(g, exportFontName());
    const { svg, width, height } = buildGlyphExport(g, settings, exportOptions);
    try {
      if (format === 'svg' || format === 'both') saveAs(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), `${name}.svg`);
      if (format === 'png' || format === 'both') saveAs(await svgToPng(svg, width, height, pngScale), `${name}.png`);
    } catch (e) {
      console.error(e);
      toast.error('Could not create the image.');
    }
  };

  const handleDownload = async (scope, targetBlock = null) => {
    let targets;
    let label;
    if (scope === 'selection') { targets = glyphs.filter(g => selectedIndices.has(g.index)); label = 'selected'; }
    else if (scope === 'block' && targetBlock) { targets = targetBlock.glyphs; label = targetBlock.name; }
    else if (scope === 'errors') { targets = errorGlyphs; label = 'clipping'; }
    else if (scope === 'view') {
      targets = visibleGlyphs;
      label = viewMode === 'block' && activeBlock ? activeBlock.name : viewMode === 'errors' ? 'clipping' : `page ${page}`;
      if (totalPages > 1 && viewMode !== 'all') label += ` page ${page}`;
    } else if (scope === 'results') { targets = filteredGlyphs; label = 'search results'; }
    else { targets = glyphs; label = filterMode === 'all' ? 'all glyphs' : 'unicode'; }

    if (!targets || targets.length === 0) { toast.error('Nothing to export.'); return; }

    // One glyph: save it straight away instead of zipping it
    if (targets.length === 1) { await downloadSingleGlyph(targets[0], exportFormat); return; }

    setIsProcessing(true);
    const total = targets.length;
    const toastId = toast.loading(`Exporting ${total} glyphs… 0%`);
    try {
      const zip = new JSZip();
      const fontName = exportFontName();
      const rootName = sanitizeFileName(`${fontName} - ${label}`.replace(/\s+/g, ' '));
      const root = zip.folder(rootName);
      const wantSvg = exportFormat === 'svg' || exportFormat === 'both';
      const wantPng = exportFormat === 'png' || exportFormat === 'both';
      const usedNames = new Map();
      const manifest = [];

      for (let i = 0; i < total; i++) {
        const g = targets[i];
        const settings = getSettingsForGlyph(g.index);
        const { svg: svgString, width: outW, height: outH } = buildGlyphExport(g, settings, exportOptions);
        const block = blockNameOf(g);
        const dir = zipLayout === 'blocks' ? `${sanitizeFileName(block)}/` : '';
        let baseName = fileNameFor(g, fontName);
        // Case-insensitive file systems would merge "a.svg" and "A.svg"
        let key = (dir + baseName).toLowerCase();
        if (usedNames.has(key) && hasUnicode(g)) {
          // e.g. "a" next to "A": keep it readable by adding the code point
          baseName = `${baseName} (U+${toHex(g.unicode)})`;
          key = (dir + baseName).toLowerCase();
        }
        const seen = usedNames.get(key) || 0;
        usedNames.set(key, seen + 1);
        if (seen > 0) baseName = `${baseName}_${seen + 1}`;

        const files = [];
        if (wantSvg) {
          const path = `${dir}${exportFormat === 'both' ? 'svg/' : ''}${baseName}.svg`;
          root.file(path, svgString);
          files.push(path);
        }
        if (wantPng) {
          const path = `${dir}${exportFormat === 'both' ? 'png/' : ''}${baseName}.png`;
          try {
            root.file(path, await svgToPng(svgString, outW, outH, pngScale));
            files.push(path);
          } catch (e) {
            console.error(`Failed to convert ${baseName} to PNG`, e);
          }
        }
        if (includeManifest) {
          manifest.push({
            files, index: g.index,
            codepoint: hasUnicode(g) ? `U+${toHex(g.unicode)}` : null,
            character: hasUnicode(g) ? String.fromCodePoint(g.unicode) : null,
            unicodeName: hasUnicode(g) ? g.unicodeName : null,
            glyphName: g.name || null,
            block,
            width: settings.canvasWidth, height: settings.canvasHeight,
          });
        }
        if (i % 100 === 99) {
          toast.loading(`Exporting ${total} glyphs… ${Math.round(((i + 1) / total) * 100)}%`, { id: toastId });
          await yieldToBrowser();
        }
      }

      if (includeManifest) {
        root.file('manifest.json', JSON.stringify({
          font: activeFont?.name, fileName: activeFont?.fileName,
          instance: isVariable ? { name: activeInstanceName, coordinates: activeCoords } : null,
          exportedAt: new Date().toISOString(), count: manifest.length, glyphs: manifest,
        }, null, 2));
        const csvCell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
        const csv = ['file,index,codepoint,character,unicode_name,glyph_name,block']
          .concat(manifest.map(m => [m.files.join(' | '), m.index, m.codepoint, m.character, m.unicodeName, m.glyphName, m.block].map(csvCell).join(',')))
          .join('\r\n');
        root.file('manifest.csv', '\uFEFF' + csv); // BOM so Excel reads UTF-8 (Bengali etc.)
      }

      toast.loading('Compressing…', { id: toastId });
      const content = await zip.generateAsync({ type: 'blob', compression: wantSvg && !wantPng ? 'DEFLATE' : 'STORE' });
      saveAs(content, `${rootName}.zip`);
      toast.success(`Exported ${total} glyphs.`, { id: toastId });
    } catch (error) {
      console.error(error);
      toast.error('An error occurred during export.', { id: toastId });
    } finally {
      setIsProcessing(false);
    }
  };

  // ---------------------------------------------------------------------------
  // Subset font
  // ---------------------------------------------------------------------------

  const subsetTargetCount = selectedIndices.size > 0 ? selectedIndices.size : (activeFont?.glyphs.length || 0);

  /** Ask before an action the font's licence (OS/2 fsType) does not allow. */
  const withLicenseCheck = (action, kind, proceed) => {
    const perm = getEmbeddingPermissions(font);
    const problems = [];
    if (perm.restricted) problems.push('its licence restricts embedding (fsType: Restricted License)');
    if (kind === 'subset' && perm.noSubsetting) problems.push('it may not be subsetted (fsType: No subsetting)');
    if (perm.bitmapOnly) problems.push('it may only be embedded as bitmaps');
    if (problems.length === 0) { proceed(); return; }
    setConfirmState({
      isOpen: true, title: 'Font licence', confirmText: 'Continue anyway', isDangerous: true,
      message: `${activeFont.name}: ${problems.join('; ')}. ${action} may break the licence terms. Continue only if you have the rights to do this.`,
      onConfirm: () => { closeConfirm(); proceed(); },
    });
  };

  const handleSubsetClick = () => {
    if (!activeFont) return;
    const isModified = activeFont.glyphs.length < activeFont.originalCount;
    setSubsetModal(p => ({ ...p, isOpen: true, source: selectedIndices.size > 0 || isModified ? 'selection' : 'text' }));
  };

  /** Code points from typed text plus ranges such as "0980-09FF, U+0041". */
  const parseSubsetCodePoints = (text, ranges) => {
    const cps = new Set();
    Array.from(text || '').forEach(ch => { if (ch.trim()) cps.add(ch.codePointAt(0)); });
    (ranges || '').split(/[\s,;]+/).filter(Boolean).forEach(token => {
      const m = /^(?:u\+)?([0-9a-f]{1,6})(?:\s*(?:-|–|\.\.)\s*(?:u\+)?([0-9a-f]{1,6}))?$/i.exec(token);
      if (!m) return;
      const lo = parseInt(m[1], 16);
      const hi = m[2] ? parseInt(m[2], 16) : lo;
      for (let c = Math.min(lo, hi); c <= Math.max(lo, hi) && c - lo < 0x30000; c++) cps.add(c);
    });
    return cps;
  };

  const executeSubsetExport = async () => {
    const { formats, source, text, ranges, staticInstance, dropHinting } = subsetModal;
    setSubsetModal(p => ({ ...p, isOpen: false }));
    if (!formats.sfnt && !formats.woff && !formats.woff2) return;
    setIsProcessing(true);
    const toastId = toast.loading('Creating subset font…');
    try {
      const unicodes = new Set();
      const glyphIds = new Set();
      if (source === 'text') {
        parseSubsetCodePoints(text, ranges).forEach(c => unicodes.add(c));
      } else {
        const targets = selectedIndices.size > 0 ? activeFont.glyphs.filter(g => selectedIndices.has(g.index)) : activeFont.glyphs;
        targets.forEach(g => {
          glyphIds.add(g.index);
          const cps = g.glyph.unicodes?.length ? g.glyph.unicodes : (hasUnicode(g) ? [g.unicode] : []);
          cps.forEach(c => unicodes.add(c));
        });
      }
      if (unicodes.size === 0 && glyphIds.size === 0) throw new Error('Nothing to keep: add some characters or select glyphs.');

      const pin = isVariable && staticInstance ? activeCoords : null;
      let sfnt;
      let engine = 'HarfBuzz';
      try {
        const { subsetFont } = await import('./utils/hb');
        sfnt = await subsetFont(activeFont.buffer, { unicodes, glyphIds, pin, dropHinting });
        if (pin) sfnt = renameSfnt(sfnt, getFontFamilyName(font, 'Font'), activeInstanceName === 'Custom' ? activeCoordsKey.replace(/[=,]/g, ' ') : activeInstanceName);
      } catch (hbError) {
        // Fallback: outlines only (no layout features), but still a usable font
        console.warn('HarfBuzz subset failed, falling back to opentype.js', hbError);
        engine = 'basic';
        const indices = new Set(glyphIds);
        for (let i = 0; i < font.glyphs.length; i++) {
          const g = font.glyphs.get(i);
          if ((g.unicodes || []).some(c => unicodes.has(c))) indices.add(i);
        }
        sfnt = createSubset(font, indices, {
          getGlyph: (i) => getVariedGlyph(font, font.glyphs.get(i), activeCoords),
          styleName: activeInstanceName && activeInstanceName !== 'Custom' ? activeInstanceName : undefined,
        }).toArrayBuffer();
      }

      const isCff = new DataView(sfnt).getUint32(0) === 0x4F54544F; // "OTTO"
      const instanceSuffix = pin ? `-${(activeInstanceName === 'Custom' ? activeCoordsKey : activeInstanceName).replace(/[\s=,]+/g, '_')}` : '';
      const baseName = sanitizeFileName(`${getFontFamilyName(font, 'Font').replace(/\s+/g, '')}${instanceSuffix}-Subset`);
      if (formats.sfnt) saveAs(new Blob([sfnt], { type: isCff ? 'font/otf' : 'font/ttf' }), `${baseName}.${isCff ? 'otf' : 'ttf'}`);
      if (formats.woff) saveAs(new Blob([await sfntToWoff(sfnt)], { type: 'font/woff' }), `${baseName}.woff`);
      if (formats.woff2) {
        const { sfntToWoff2 } = await import('./utils/woff2');
        saveAs(new Blob([await sfntToWoff2(sfnt)], { type: 'font/woff2' }), `${baseName}.woff2`);
      }
      const kb = Math.round(sfnt.byteLength / 1024);
      const message = engine === 'HarfBuzz'
        ? `Subset created (${kb} KB). Shaping, ligatures and kerning are kept.`
        : `Subset created (${kb} KB) without layout features: the full-featured subsetter could not read this font.`;
      toast.success(message, { id: toastId, duration: 5000 });
    } catch (e) {
      console.error(e);
      toast.error(`Failed to create subset: ${e?.message || 'unknown error'}`, { id: toastId });
    } finally {
      setIsProcessing(false);
    }
  };

  // ---------------------------------------------------------------------------
  // Variable fonts: instance selection & static instance export
  // ---------------------------------------------------------------------------

  const setActiveVariation = (coords) => {
    if (!activeFont) return;
    setVariationsByFont(prev => ({ ...prev, [activeFont.id]: coords }));
  };

  const exportStaticInstances = async (scope) => {
    if (!isVariable || !activeFont) return;
    const familyName = getFontFamilyName(font, 'Font');
    const instances = scope === 'all'
      ? getNamedInstances(font)
      : [{ name: activeInstanceName === 'Custom' ? activeCoordsKey.replace(/[=,]/g, '_') : activeInstanceName, coordinates: activeCoords }];
    if (instances.length === 0) { toast.error('This font defines no named instances.'); return; }

    setIsProcessing(true);
    const toastId = toast.loading(`Creating ${instances.length} static font${instances.length > 1 ? 's' : ''}...`);
    try {
      const indices = new Set(activeFont.glyphs.map(g => g.index));
      const unicodes = new Set();
      activeFont.glyphs.forEach(g => (g.glyph.unicodes?.length ? g.glyph.unicodes : (hasUnicode(g) ? [g.unicode] : [])).forEach(c => unicodes.add(c)));
      let hb = null;
      try { hb = await import('./utils/hb'); } catch (e) { console.warn('HarfBuzz unavailable', e); }
      const files = [];
      for (const inst of instances) {
        await yieldToBrowser();
        const base = `${familyName.replace(/\s+/g, '')}-${inst.name.replace(/\s+/g, '')}`;
        let data = null;
        // HarfBuzz instancer: keeps hinting-free TrueType outlines plus all OpenType features
        if (hb) {
          try { data = renameSfnt(await hb.subsetFont(activeFont.buffer, { unicodes, glyphIds: indices, pin: inst.coordinates }), familyName, inst.name); }
          catch (e) { console.warn('HarfBuzz instancing failed, using basic export', e); }
        }
        if (!data) {
          data = createSubset(font, indices, {
            getGlyph: (i) => getVariedGlyph(font, font.glyphs.get(i), inst.coordinates),
            styleName: inst.name,
            familySuffix: '',
          }).toArrayBuffer();
        }
        const isCff = new DataView(data).getUint32(0) === 0x4F54544F;
        files.push({ name: sanitizeFileName(`${base}.${isCff ? 'otf' : 'ttf'}`), data });
      }
      if (files.length === 1) {
        saveAs(new Blob([files[0].data], { type: 'font/ttf' }), files[0].name);
      } else {
        const zip = new JSZip();
        files.forEach(f => zip.file(f.name, f.data));
        saveAs(await zip.generateAsync({ type: 'blob' }), `${sanitizeFileName(familyName.replace(/\s+/g, '_'))}_instances.zip`);
      }
      toast.success(`Exported ${files.length} static instance${files.length > 1 ? 's' : ''}.`, { id: toastId });
    } catch (e) {
      console.error(e);
      toast.error(`Instance export failed: ${e?.message || 'unknown error'}`, { id: toastId });
    } finally {
      setIsProcessing(false);
    }
  };

  // ---------------------------------------------------------------------------
  // Sprite sheet
  // ---------------------------------------------------------------------------

  const executeSpriteExport = async () => {
    const { formats, transparent, cell, color } = spriteModal;
    const fill = /^#[0-9a-f]{6}$/i.test(color) ? color : '#000000';
    setSpriteModal(p => ({ ...p, isOpen: false }));
    const targets = selectedIndices.size > 0 ? glyphs.filter(g => selectedIndices.has(g.index)) : glyphs;
    if (targets.length === 0) { toast.error('No glyphs to export.'); return; }
    if (!formats.png && !formats.svg && !formats.json) return;

    setIsProcessing(true);
    const toastId = toast.loading('Building sprite sheet...');
    try {
      await yieldToBrowser();
      const layout = computeSpriteLayout(targets.length, cell);
      if (layout.cell < cell) toast(`Cells reduced to ${layout.cell}px to stay within the 16000px image limit.`, { icon: 'ℹ️' });
      const cells = getSpriteCells(targets, layout);
      const baseName = sanitizeFileName(`${exportFontName()} sprite`);

      if (formats.json) {
        const meta = {
          meta: { font: getFontFamilyName(font), cellSize: layout.cell, columns: layout.cols, rows: layout.rows, width: layout.width, height: layout.height },
          frames: {},
        };
        cells.forEach(({ g, x, y }, i) => { meta.frames[spriteKey(g)] = { x, y, w: layout.cell, h: layout.cell, index: i, glyphIndex: g.index, char: hasUnicode(g) ? String.fromCodePoint(g.unicode) : null, name: g.name || null }; });
        saveAs(new Blob([JSON.stringify(meta, null, 2)], { type: 'application/json' }), `${baseName}.json`);
      }

      if (formats.svg) {
        let svg = `<svg width="${layout.width}" height="${layout.height}" viewBox="0 0 ${layout.width} ${layout.height}" xmlns="http://www.w3.org/2000/svg">`;
        if (!transparent) svg += '<rect width="100%" height="100%" fill="white"/>';
        svg += `<g fill="${fill}">`;
        cells.forEach(({ path }) => { if (path) svg += `<path d="${pathToD(path)}"/>`; });
        svg += '</g></svg>';
        saveAs(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), `${baseName}.svg`);
      }

      if (formats.png) {
        const canvas = document.createElement('canvas');
        canvas.width = layout.width;
        canvas.height = layout.height;
        const ctx = canvas.getContext('2d');
        if (!transparent) { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, layout.width, layout.height); }
        cells.forEach(({ path }) => { if (path) { path.fill = fill; path.draw(ctx); } });
        const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
        if (blob) saveAs(blob, `${baseName}.png`);
        else throw new Error('Image too large. Try selecting fewer glyphs.');
      }
      toast.success(`Sprite sheet with ${targets.length} glyphs created.`, { id: toastId });
    } catch (e) {
      console.error(e);
      toast.error(e?.message || 'Font too large or browser memory limit reached.', { id: toastId });
    } finally {
      setIsProcessing(false);
    }
  };

  // ---------------------------------------------------------------------------
  // CSS snippet
  // ---------------------------------------------------------------------------

  const cssFileBase = getFontFamilyName(font, 'font').replace(/\s+/g, '');
  const generatedCSS = useMemo(() => (font ? generateCSS(font, cssFileBase, isVariableFont(font) ? keyToCoords(activeCoordsKey) : null) : ''), [font, cssFileBase, activeCoordsKey]);
  const copyCSS = async () => {
    try { await navigator.clipboard.writeText(generatedCSS); toast.success('CSS copied to clipboard.'); }
    catch { toast.error('Could not access the clipboard.'); }
  };
  const executeCSSDownload = () => saveAs(new Blob([generatedCSS], { type: 'text/css;charset=utf-8' }), `${sanitizeFileName(cssFileBase)}.css`);

  /** Icon pack: SVGs, <symbol> sprite, React components, CSS classes + subset WOFF2, demo. */
  const exportIconPack = async () => {
    if (!activeFont) return;
    const pool = selectedIndices.size > 0 ? glyphs.filter(g => selectedIndices.has(g.index)) : (searchTerm ? filteredGlyphs : glyphs);
    const targets = pool.filter(g => g.glyph?.path?.commands?.length);
    if (targets.length === 0) { toast.error('No glyphs with outlines to export.'); return; }
    setIsProcessing(true);
    const toastId = toast.loading(`Building icon pack (${targets.length} icons)…`);
    try {
      await yieldToBrowser();
      let woff2 = null;
      const unicodes = new Set(targets.filter(hasUnicode).map(g => g.unicode));
      if (unicodes.size) {
        try {
          const [{ subsetFont }, { sfntToWoff2 }] = await Promise.all([import('./utils/hb'), import('./utils/woff2')]);
          woff2 = await sfntToWoff2(await subsetFont(activeFont.buffer, { unicodes, pin: isVariable ? activeCoords : null }));
        } catch (e) { console.warn('Icon font subset failed; CSS classes skipped', e); }
      }
      const { buildIconPack } = await import('./utils/iconPack');
      const fontName = exportFontName();
      const blob = await buildIconPack({
        glyphs: targets,
        getSettings: (g) => getSettingsForGlyph(g.index),
        fontName,
        family: `${getFontFamilyName(font, 'Icons')} Icons`,
        woff2,
        exportOptions,
      });
      saveAs(blob, `${sanitizeFileName(fontName)} icons.zip`);
      toast.success(`Icon pack with ${targets.length} icons downloaded.`, { id: toastId });
    } catch (e) {
      console.error(e);
      toast.error(`Icon pack failed: ${e?.message || 'unknown error'}`, { id: toastId });
    } finally {
      setIsProcessing(false);
    }
  };

  /** CSS + WOFF2 + WOFF + TTF in one ZIP, ready to drop into a website. */
  const downloadWebfontKit = async () => {
    if (!activeFont) return;
    setIsProcessing(true);
    const toastId = toast.loading('Building webfont kit…');
    try {
      const { sfntToWoff2 } = await import('./utils/woff2');
      const base = sanitizeFileName(cssFileBase);
      const sfnt = activeFont.buffer;
      const zip = new JSZip();
      const folder = zip.folder(`${base} webfont`);
      folder.file(`${base}.css`, generatedCSS);
      folder.file(`${base}.woff2`, await sfntToWoff2(sfnt));
      folder.file(`${base}.woff`, await sfntToWoff(sfnt));
      folder.file(`${base}.ttf`, sfnt);
      folder.file('demo.html', `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escapeXml(activeFont.name)}</title><link rel="stylesheet" href="${base}.css"></head><body style="font-family:'${getFontFamilyName(font, 'Font').replace(/'/g, '')}';font-size:40px;padding:40px">The quick brown fox jumps over the lazy dog<br>আমার সোনার বাংলা</body></html>`);
      saveAs(await zip.generateAsync({ type: 'blob' }), `${base} webfont.zip`);
      toast.success('Webfont kit downloaded.', { id: toastId });
    } catch (e) {
      console.error(e);
      toast.error(`Could not build the kit: ${e?.message || 'unknown error'}`, { id: toastId });
    } finally {
      setIsProcessing(false);
    }
  };

  // ---------------------------------------------------------------------------
  // Navigation helpers
  // ---------------------------------------------------------------------------

  const isToolView = ['tester', 'overview', 'kerning', 'specimen', 'compare'].includes(viewMode);
  const goToView = (mode) => { setViewMode(mode); setCurrentPage(1); setFocusedGlyphIndex(null); };
  const changeCardSize = (dir) => setCardSize(cur => CARD_SIZE_ORDER[Math.max(0, Math.min(CARD_SIZE_ORDER.length - 1, CARD_SIZE_ORDER.indexOf(cur) + dir))]);
  const handleInspect = useCallback((idx) => { setInspectIndex(idx); setFocusedGlyphIndex(idx); }, []);
  const viewBlock = (block) => { setActiveBlockName(block.name); goToView('block'); };
  const showAll = () => { setActiveBlockName(null); goToView('all'); };
  const handleSearchChange = (e) => { setSearchInput(e.target.value); setCurrentPage(1); };

  // ---------------------------------------------------------------------------
  // Keyboard shortcuts
  // ---------------------------------------------------------------------------

  const keyHandlerRef = useRef(null);
  useLayoutEffect(() => {
    keyHandlerRef.current = (e) => {
      const tag = e.target.tagName;
      const isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target.isContentEditable;
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      if (e.key === 'Escape') {
        if (isTyping) { e.target.blur(); return; }
        if (confirmState.isOpen) { closeConfirm(); return; }
        if (showShortcuts) { setShowShortcuts(false); return; }
        if (subsetModal.isOpen || spriteModal.isOpen || cssModalOpen) {
          setSubsetModal(p => ({ ...p, isOpen: false }));
          setSpriteModal(p => ({ ...p, isOpen: false }));
          setCssModalOpen(false);
          return;
        }
        if (inspectIndex !== null) { setInspectIndex(null); return; }
        deselectAllGlyphs();
        setFocusedGlyphIndex(null);
        return;
      }
      if (isTyping || isAnyModalOpen) return;

      if (e.key === '?' || (e.shiftKey && e.key === '/')) { e.preventDefault(); setShowShortcuts(true); return; }
      if (!mod && (e.key === '+' || e.key === '=')) { e.preventDefault(); changeCardSize(1); return; }
      if (!mod && (e.key === '-' || e.key === '_')) { e.preventDefault(); changeCardSize(-1); return; }
      if (!mod && key === 'g') { e.preventDefault(); setShowGuidelines(v => !v); return; }
      if (!mod && key === 't' && font) { e.preventDefault(); if (viewMode === 'tester') showAll(); else goToView('tester'); return; }
      if (!mod && key === 'o' && font) { e.preventDefault(); if (viewMode === 'overview') showAll(); else goToView('overview'); return; }
      if (!mod && key === 'c' && font) { e.preventDefault(); if (viewMode === 'compare') showAll(); else goToView('compare'); return; }
      if (!mod && key === 'k' && font) { e.preventDefault(); if (viewMode === 'kerning') showAll(); else goToView('kerning'); return; }
      if (!mod && key === 'b') { e.preventDefault(); setIsSidebarOpen(v => !v); return; }

      if (mod && key === 'z' && !e.shiftKey) { e.preventDefault(); handleUndo(); return; }
      if (mod && (key === 'y' || (key === 'z' && e.shiftKey))) { e.preventDefault(); handleRedo(); return; }
      if (mod && key === 'f') { e.preventDefault(); searchInputRef.current?.focus(); return; }
      if (isToolView || visibleGlyphs.length === 0) return;
      if (mod && key === 'a') { e.preventDefault(); setSelectedIndices(new Set(visibleGlyphs.map(g => g.index))); return; }

      const anchor = focusedGlyphIndex ?? lastSelectedIndex;
      const currentIndex = anchor !== null ? visibleGlyphs.findIndex(g => g.index === anchor) : -1;
      const columns = () => {
        const el = anchor !== null ? document.querySelector(`[data-glyph-index="${anchor}"]`) : null;
        const cols = el?.parentElement ? getComputedStyle(el.parentElement).gridTemplateColumns.split(' ').filter(Boolean).length : 0;
        return cols > 0 ? cols : 8;
      };
      const moveTo = (newIndex) => {
        const clamped = Math.max(0, Math.min(visibleGlyphs.length - 1, newIndex));
        const target = visibleGlyphs[clamped];
        setFocusedGlyphIndex(target.index);
        if (inspectIndex !== null) setInspectIndex(target.index);
        if (e.shiftKey) {
          setSelectedIndices(prev => new Set(prev).add(target.index));
        } else if (!mod) {
          setSelectedIndices(new Set([target.index]));
          setLastSelectedIndex(target.index);
        }
      };

      switch (e.key) {
        case 'ArrowRight': e.preventDefault(); moveTo(currentIndex === -1 ? 0 : currentIndex + 1); break;
        case 'ArrowLeft': e.preventDefault(); moveTo(currentIndex === -1 ? 0 : currentIndex - 1); break;
        case 'ArrowDown': e.preventDefault(); moveTo(currentIndex === -1 ? 0 : currentIndex + columns()); break;
        case 'ArrowUp': e.preventDefault(); moveTo(currentIndex === -1 ? 0 : currentIndex - columns()); break;
        case 'Home': e.preventDefault(); moveTo(0); break;
        case 'End': e.preventDefault(); moveTo(visibleGlyphs.length - 1); break;
        case 'Enter':
        case 'i':
        case 'I': {
          const idx = focusedGlyphIndex ?? (selectedIndices.size === 1 ? [...selectedIndices][0] : null);
          if (idx !== null) { e.preventDefault(); setInspectIndex(cur => (cur === idx ? null : idx)); }
          break;
        }
        case ' ':
          e.preventDefault();
          if (focusedGlyphIndex !== null) handleSelectGlyph(focusedGlyphIndex, { toggle: true });
          break;
        case 'Delete':
        case 'Backspace':
          if (selectedIndices.size > 0) requestDeleteGlyphs(selectedIndices);
          else if (focusedGlyphIndex !== null) requestDeleteGlyphs(new Set([focusedGlyphIndex]));
          break;
        default:
      }
    };
  });
  useEffect(() => {
    const listener = (e) => keyHandlerRef.current?.(e);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);

  // ---------------------------------------------------------------------------
  // Floating selection toolbar (draggable)
  // ---------------------------------------------------------------------------

  const handleFloatingPointerDown = (e) => {
    if (e.target.closest('button')) return;
    e.preventDefault();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const rect = el.getBoundingClientRect();
    const parentRect = el.offsetParent.getBoundingClientRect();
    floatingDragRef.current = { offsetX: e.clientX - rect.left, offsetY: e.clientY - rect.top };
    setFloatingPos({ x: rect.left - parentRect.left, y: rect.top - parentRect.top });
  };
  const handleFloatingPointerMove = (e) => {
    if (!floatingDragRef.current) return;
    const el = e.currentTarget;
    const parentRect = el.offsetParent.getBoundingClientRect();
    const x = e.clientX - parentRect.left - floatingDragRef.current.offsetX;
    const y = e.clientY - parentRect.top - floatingDragRef.current.offsetY;
    setFloatingPos({
      x: Math.max(0, Math.min(parentRect.width - el.offsetWidth, x)),
      y: Math.max(0, Math.min(parentRect.height - el.offsetHeight, y)),
    });
  };
  const handleFloatingPointerUp = (e) => {
    floatingDragRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
  };

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  if (!unicodeData) {
    return (
      <div className="h-screen flex flex-col items-center justify-center gap-5 app-backdrop text-gray-800 dark:text-gray-100 font-sans">
        <AppLogo />
        <div className="w-48 h-1 rounded-full bg-gray-200 dark:bg-gray-800 overflow-hidden"><div className="h-full w-1/3 rounded-full bg-violet-500 animate-loading-bar" /></div>
        <p className="text-xs text-gray-500">Loading Unicode data…</p>
      </div>
    );
  }

  const currentSettings = selectedIndices.size > 0 ? (overrides[selectedIndices.values().next().value] || globalSettings) : globalSettings;
  const testerKey = fontList.map(f => f.id).join('-');
  const inspectPos = inspectIndex !== null && !isToolView ? filteredGlyphs.findIndex(g => g.index === inspectIndex) : -1;
  const inspectGlyph = inspectPos !== -1 ? filteredGlyphs[inspectPos] : null;
  const inspectStep = (dir) => {
    const next = filteredGlyphs[inspectPos + dir];
    if (next) { setInspectIndex(next.index); setFocusedGlyphIndex(next.index); }
  };
  const isSearching = searchTerm.trim().length > 0;
  const toggleSelectOne = (idx) => setSelectedIndices(prev => { const n = new Set(prev); if (n.has(idx)) n.delete(idx); else n.add(idx); return n; });
  const copySelectedText = async () => {
    const text = glyphs.filter(g => selectedIndices.has(g.index) && hasUnicode(g)).map(g => String.fromCodePoint(g.unicode)).join('');
    if (!text) { toast.error('The selected glyphs have no Unicode characters.'); return; }
    try { await navigator.clipboard.writeText(text); toast.success(`Copied ${Array.from(text).length} characters.`); }
    catch { toast.error('Could not access the clipboard.'); }
  };

  const renderGlyphCard = (g) => (
    <GlyphCard
      key={g.index}
      g={g}
      comparisonG={getComparisonGlyph(g)}
      settings={getSettingsForGlyph(g.index)}
      isSelected={selectedIndices.has(g.index)}
      isError={errorIndices.has(g.index)}
      onSelect={handleSelectGlyph}
      onUpdatePosition={handleUpdateGlyphPos}
      onDragEnd={handleDragEnd}
      onInspect={handleInspect}
      showGuidelines={showGuidelines}
      isFocused={focusedGlyphIndex === g.index}
    />
  );

  return (
    <div onDragOver={handleDragOver} onDragLeave={handleDragLeave} onDrop={handleDrop} className="h-screen flex app-backdrop text-gray-800 dark:text-gray-100 font-sans relative overflow-hidden">
      <Toaster position="bottom-center" toastOptions={{ className: 'text-sm', style: { borderRadius: '12px', ...(darkMode ? { background: '#1f2937', color: '#f3f4f6', border: '1px solid #374151' } : {}) } }} />

      <ShortcutsModal isOpen={showShortcuts} onClose={() => setShowShortcuts(false)} />
      <ConfirmationModal isOpen={confirmState.isOpen} title={confirmState.title} message={confirmState.message} confirmText={confirmState.confirmText} onConfirm={confirmState.onConfirm} onCancel={closeConfirm} isDangerous={confirmState.isDangerous} />

      <ExportOptionsModal isOpen={cssModalOpen} title="Get CSS Snippet" onClose={() => setCssModalOpen(false)}>
        <div className="bg-gray-100 dark:bg-gray-800 p-4 rounded-lg font-mono text-xs overflow-x-auto relative">
          <button type="button" onClick={copyCSS} className="absolute top-2 right-2 p-1.5 bg-white dark:bg-gray-700 rounded shadow hover:text-violet-600 transition-colors" title="Copy"><Copy size={14} /></button>
          <pre className="text-gray-700 dark:text-gray-300 whitespace-pre-wrap">{generatedCSS}</pre>
        </div>
        <div className="text-xs text-gray-500">This snippet assumes the font files (<code>{cssFileBase}.woff2</code>, <code>.woff</code>, <code>.ttf</code>) are in the same directory as the CSS file. Remove the lines for formats you don't ship.</div>
        <div className="flex justify-end gap-2 flex-wrap">
          <Button onClick={executeCSSDownload} size="sm" variant="secondary"><Download size={14} /> .css only</Button>
          <Button onClick={() => withLicenseCheck('Making a webfont kit', 'webfont', downloadWebfontKit)} size="sm" disabled={isProcessing}><Package size={14} /> Webfont kit (CSS + WOFF2 + WOFF + TTF)</Button>
        </div>
      </ExportOptionsModal>

      <ExportOptionsModal isOpen={subsetModal.isOpen} title="Export Subset Font" onClose={() => setSubsetModal(p => ({ ...p, isOpen: false }))} onConfirm={() => withLicenseCheck('Subsetting', 'subset', executeSubsetExport)}
        confirmDisabled={(!subsetModal.formats.sfnt && !subsetModal.formats.woff && !subsetModal.formats.woff2) || (subsetModal.source === 'text' && !subsetModal.text.trim() && !subsetModal.ranges.trim())}>
        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-gray-100 dark:bg-gray-800">
          {[['selection', `Glyphs (${subsetTargetCount})`], ['text', 'Text & ranges']].map(([key, label]) => (
            <button key={key} type="button" onClick={() => setSubsetModal(p => ({ ...p, source: key }))} className={cn('py-1.5 rounded-lg text-sm font-medium transition', subsetModal.source === key ? 'bg-white dark:bg-gray-900 shadow-sm text-violet-700 dark:text-violet-300' : 'text-gray-500')}>{label}</button>
          ))}
        </div>
        {subsetModal.source === 'selection' ? (
          <p className="text-sm text-gray-600 dark:text-gray-400">Keeps the <span className="font-bold">{subsetTargetCount}</span> {selectedIndices.size > 0 ? 'selected' : 'remaining'} glyphs, plus any ligatures and alternate forms they need.</p>
        ) : (
          <div className="space-y-3">
            <label className="block text-xs font-semibold text-gray-500">Characters to keep (paste any text)
              <textarea value={subsetModal.text} onChange={(e) => setSubsetModal(p => ({ ...p, text: e.target.value }))} rows={3} placeholder="আমার সোনার বাংলা, ABC…" className="mt-1 w-full rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 p-2 text-sm text-gray-800 dark:text-gray-100 font-normal" />
            </label>
            <label className="block text-xs font-semibold text-gray-500">Unicode ranges
              <input value={subsetModal.ranges} onChange={(e) => setSubsetModal(p => ({ ...p, ranges: e.target.value }))} placeholder="0020-007E, 0980-09FF, U+2013" className="mt-1 w-full rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 px-2 py-1.5 text-sm font-mono text-gray-800 dark:text-gray-100" />
            </label>
            <div className="flex flex-wrap gap-1.5">
              {[['Basic Latin', '0020-007E'], ['Latin-1', '00A0-00FF'], ['Bengali', '0980-09FF'], ['Punctuation', '2000-206F'], ['Currency', '20A0-20CF']].map(([label, r]) => (
                <button key={label} type="button" onClick={() => setSubsetModal(p => ({ ...p, ranges: p.ranges.includes(r) ? p.ranges : [p.ranges.trim(), r].filter(Boolean).join(', ') }))} className="px-2 py-0.5 rounded-md text-[11px] bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-violet-100 dark:hover:bg-violet-900/40">+ {label}</button>
              ))}
            </div>
          </div>
        )}
        <label className="text-xs font-bold text-gray-500 uppercase block">Formats</label>
        <div className="grid grid-cols-3 gap-2">
          {[['sfnt', 'TTF / OTF'], ['woff2', 'WOFF2'], ['woff', 'WOFF']].map(([key, label]) => (
            <CheckboxOption key={key} checked={subsetModal.formats[key]} onChange={(v) => setSubsetModal(p => ({ ...p, formats: { ...p.formats, [key]: v } }))}><span className="flex-1 font-medium">{label}</span></CheckboxOption>
          ))}
        </div>
        {isVariable && (
          <CheckboxOption checked={subsetModal.staticInstance} onChange={(v) => setSubsetModal(p => ({ ...p, staticInstance: v }))}>
            <span className="flex-1"><span className="font-medium">Static instance: {activeInstanceName}</span><span className="block text-[11px] text-gray-400">Off: keep it a variable font with all axes</span></span>
          </CheckboxOption>
        )}
        <CheckboxOption checked={subsetModal.dropHinting} onChange={(v) => setSubsetModal(p => ({ ...p, dropHinting: v }))}><span className="flex-1"><span className="font-medium">Remove hinting</span><span className="block text-[11px] text-gray-400">Smaller files; fine for most web use</span></span></CheckboxOption>
        <p className="text-[11px] text-gray-400">Made with HarfBuzz: shaping rules, ligatures, kerning and font names are kept, so complex scripts such as Bengali keep working.</p>
      </ExportOptionsModal>

      <ExportOptionsModal isOpen={spriteModal.isOpen} title="Export Sprite Sheet" onClose={() => setSpriteModal(p => ({ ...p, isOpen: false }))} onConfirm={executeSpriteExport} confirmDisabled={!spriteModal.formats.png && !spriteModal.formats.svg && !spriteModal.formats.json}>
        <p className="text-sm text-gray-600 dark:text-gray-400">Generating a sprite from <span className="font-bold">{selectedIndices.size > 0 ? selectedIndices.size : `all ${glyphs.length}`}</span> glyphs.</p>
        <div className="grid grid-cols-2 gap-3">
          <label className="space-y-1 text-xs text-gray-500">
            <span>Cell size (px)</span>
            <input type="number" min={16} max={512} value={spriteModal.cell} onChange={(e) => setSpriteModal(p => ({ ...p, cell: Math.max(16, Math.min(512, Number(e.target.value) || 90)) }))} className="w-full px-2 py-1.5 text-sm bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg" />
          </label>
          <label className="space-y-1 text-xs text-gray-500">
            <span>Glyph colour</span>
            <span className="flex items-center gap-2 px-2 py-1 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg">
              <input type="color" value={spriteModal.color} onChange={(e) => setSpriteModal(p => ({ ...p, color: e.target.value }))} className="h-6 w-8 bg-transparent border-none cursor-pointer" />
              <span className="font-mono text-xs uppercase">{spriteModal.color}</span>
            </span>
          </label>
        </div>
        {(() => { const l = computeSpriteLayout(selectedIndices.size > 0 ? selectedIndices.size : glyphs.length, spriteModal.cell); return <p className="text-[11px] text-gray-400">Result: {l.cols} × {l.rows} cells of {l.cell}px → {l.width.toLocaleString()} × {l.height.toLocaleString()} px</p>; })()}
        <div className="grid grid-cols-3 gap-2">
          <CheckboxOption className="p-2 gap-2" checked={spriteModal.formats.png} onChange={(v) => setSpriteModal(p => ({ ...p, formats: { ...p.formats, png: v } }))}><FileImage size={16} /> PNG</CheckboxOption>
          <CheckboxOption className="p-2 gap-2" checked={spriteModal.formats.svg} onChange={(v) => setSpriteModal(p => ({ ...p, formats: { ...p.formats, svg: v } }))}><FileType size={16} /> SVG</CheckboxOption>
          <CheckboxOption className="p-2 gap-2" checked={spriteModal.formats.json} onChange={(v) => setSpriteModal(p => ({ ...p, formats: { ...p.formats, json: v } }))}><FileJson size={16} /> JSON</CheckboxOption>
        </div>
        {(spriteModal.formats.png || spriteModal.formats.svg) && (
          <label className="flex items-center gap-2 cursor-pointer pt-2 border-t border-gray-100 dark:border-gray-700">
            <input type="checkbox" checked={spriteModal.transparent} onChange={(e) => setSpriteModal(p => ({ ...p, transparent: e.target.checked }))} className="w-4 h-4 text-violet-600 rounded" />
            <span className="text-sm">Transparent background</span>
          </label>
        )}
      </ExportOptionsModal>

      {isBusy && (<div className="absolute inset-0 z-[60] bg-white/50 dark:bg-black/50 backdrop-blur-sm flex items-center justify-center"><div className="bg-white dark:bg-gray-800 p-4 rounded-xl shadow-xl flex items-center gap-3"><Loader2 className="animate-spin text-violet-600" size={24} /><span className="font-semibold text-gray-700 dark:text-gray-200">Loading Fonts...</span></div></div>)}
      {isDragging && (<div className="absolute inset-0 z-50 bg-violet-600/90 flex flex-col items-center justify-center text-white backdrop-blur-sm pointer-events-none"><Upload size={64} className="mb-4 animate-bounce" /><h2 className="text-3xl font-bold">Drop Fonts Here</h2><p className="text-violet-200 mt-2">TTF, OTF, WOFF, WOFF2 and TTC collections</p></div>)}

      {/* Small screens: the sidebar floats over the content; tap outside to close */}
      {isSidebarOpen && <div className="md:hidden fixed inset-0 z-40 bg-gray-950/40 backdrop-blur-[1px]" onClick={() => setIsSidebarOpen(false)} aria-hidden="true" />}
      <Sidebar
        isSidebarOpen={isSidebarOpen} setIsSidebarOpen={setIsSidebarOpen}
        fontList={fontList} activeFontIndex={activeFontIndex} switchFont={switchFont} removeFont={removeFont} handleFileUpload={handleFileUpload}
        font={font} exportFormat={exportFormat} setExportFormat={setExportFormat} pngScale={pngScale} setPngScale={setPngScale} preset={preset} setPreset={setPreset}
        currentSettings={currentSettings} selectionCount={selectedIndices.size} updateSettings={updateSettings} commitSettingChange={commitSettingChange} performAutoFit={performAutoFit}
        filenamePattern={filenamePattern} setFilenamePattern={setFilenamePattern} ligaturePattern={ligaturePattern} setLigaturePattern={setLigaturePattern}
        filterMode={filterMode} handleModeSwitch={handleModeSwitch}
        blocks={blocks} activeBlock={viewMode === 'block' ? activeBlock : null} onViewBlock={viewBlock}
        errorIndices={errorIndices} onDownloadBlock={(b) => handleDownload('block', b)} onDeleteBlock={requestDeleteBlock}
        selectedIndices={selectedIndices} onSelectBlock={selectBlock}
        compareFontIndex={compareFontIndex} setCompareFontIndex={setCompareFontIndex}
        showGuidelines={showGuidelines} setShowGuidelines={setShowGuidelines}
        handleTypeTester={() => goToView('tester')} handleSubsetExport={handleSubsetClick} handleSpriteExport={() => setSpriteModal(p => ({ ...p, isOpen: true }))} handleCSSExport={() => setCssModalOpen(true)}
        handleIconPack={() => withLicenseCheck('Making an icon pack', 'subset', exportIconPack)}
        handleKerning={() => goToView('kerning')}
        handleSpecimen={() => goToView('specimen')}
        handleAutoCanvasResize={handleAutoCanvasResize}
        variationCoords={activeCoords} instanceName={activeInstanceName} onVariationChange={setActiveVariation}
        onExportInstance={() => withLicenseCheck('Exporting an instance', 'instance', () => exportStaticInstances('current'))} onExportAllInstances={() => withLicenseCheck('Exporting instances', 'instance', () => exportStaticInstances('all'))}
        isProcessing={isProcessing}
        zipLayout={zipLayout} setZipLayout={setZipLayout} includeManifest={includeManifest} setIncludeManifest={setIncludeManifest}
        exportOptions={exportOptions} setExportOptions={setExportOptions}
        colorInfo={activeFont?.color || null}
        sampleGlyph={(visibleGlyphs.length ? visibleGlyphs : glyphs).find(g => hasUnicode(g) && /\p{L}/u.test(String.fromCodePoint(g.unicode))) || glyphs[0] || null} exportFontName={font ? exportFontName() : 'font'} blockNameOf={blockNameOf}
      />

      <main className="flex-1 flex flex-col h-screen overflow-hidden relative min-w-0">
        <header className="h-16 bg-white/85 dark:bg-gray-900/85 backdrop-blur border-b border-gray-200/80 dark:border-gray-800 flex items-center justify-between px-4 lg:px-6 shrink-0 z-30 gap-3">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            {!isSidebarOpen && <AppLogo compact />}
            <div className="relative max-w-md w-full min-w-[9rem] flex items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
                <input ref={searchInputRef} type="text" placeholder="Search glyphs…" value={searchInput} onChange={handleSearchChange} className="w-full pl-9 pr-16 py-2 bg-gray-100 dark:bg-gray-800/80 border border-transparent focus:border-violet-300 dark:focus:border-violet-700 rounded-xl text-sm focus:ring-4 focus:ring-violet-500/15 outline-none transition" />
                {searchInput ? (
                  <button type="button" onClick={() => { setSearchInput(''); setCurrentPage(1); }} className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-md text-gray-400 hover:text-gray-600 hover:bg-gray-200 dark:hover:bg-gray-700" title="Clear search"><X size={14} /></button>
                ) : (
                  <kbd className="hidden 2xl:block absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-mono text-gray-400 border border-gray-200 dark:border-gray-700 rounded px-1.5 py-0.5 bg-white dark:bg-gray-900">Ctrl F</kbd>
                )}
              </div>
              <div className="relative" ref={searchMenuRef}>
                <button type="button" onClick={() => setIsSearchMenuOpen(!isSearchMenuOpen)} className={cn("p-2 rounded-xl border transition-all", isSearchMenuOpen ? "bg-violet-100 text-violet-700 border-violet-200 dark:bg-violet-900/40 dark:text-violet-300 dark:border-violet-800" : "bg-gray-100 text-gray-500 border-transparent hover:bg-gray-200 dark:bg-gray-800/80 dark:text-gray-400 dark:hover:bg-gray-700")} title="Search filters"><Filter size={18} /></button>
                {isSearchMenuOpen && (
                  <div className="absolute right-0 top-full mt-2 w-56 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl shadow-xl p-3 z-50 animate-pop">
                    <h4 className="text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-2 flex items-center gap-2"><Settings2 size={12} /> Search by</h4>
                    <div className="space-y-1">
                      {[['unicode', 'Unicode / Hex', 'U+0041, 0041'], ['character', 'Smart character', 'A, অ, ©'], ['name', 'Glyph / Unicode name', 'latin capital']].map(([key, label, hint]) => (
                        <label key={key} className="flex items-center gap-2.5 text-sm cursor-pointer select-none rounded-lg px-2 py-1.5 hover:bg-gray-50 dark:hover:bg-gray-800">
                          <input type="checkbox" checked={searchConfig[key]} onChange={(e) => { setSearchConfig(p => ({ ...p, [key]: e.target.checked })); setCurrentPage(1); }} className="rounded text-violet-600 focus:ring-violet-500" />
                          <span className="flex-1 text-gray-700 dark:text-gray-300">{label}<span className="block text-[10px] text-gray-400 font-mono">{hint}</span></span>
                        </label>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
            {(viewMode === 'block' || viewMode === 'errors') && (<Button variant="secondary" size="sm" onClick={showAll}><ChevronLeft size={14} /> <span className="hidden md:inline">Back to all</span></Button>)}
            {isToolView && (<Button variant="secondary" size="sm" onClick={showAll}><ChevronLeft size={14} /> <span className="hidden md:inline">Back to glyphs</span></Button>)}
            {font && !isToolView && (<Button variant="ghost" size="sm" onClick={() => goToView('overview')} title="Font overview: coverage, languages, features (O)"><BarChart3 size={16} /><span className="hidden 2xl:inline">Overview</span></Button>)}
            {font && !isToolView && fontList.length > 1 && (<Button variant="ghost" size="sm" onClick={() => goToView('compare')} title="Compare two loaded fonts: coverage, features, metrics (C)"><GitCompare size={16} /><span className="hidden 2xl:inline">Compare</span></Button>)}
            {font && errorGlyphs.length > 0 && !isToolView && (
              <button type="button" onClick={() => (viewMode === 'errors' ? showAll() : goToView('errors'))} className={cn("flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border transition-colors whitespace-nowrap", viewMode === 'errors' ? "bg-red-600 text-white border-red-600" : "bg-red-50 text-red-600 border-red-200 hover:bg-red-100 dark:bg-red-950/40 dark:text-red-400 dark:border-red-900")} title="Show glyphs that are cut off by the canvas">
                <AlertTriangle size={14} /> {errorGlyphs.length}<span className="hidden lg:inline"> clipping</span>
              </button>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            <Button variant="ghost" size="icon" onClick={handleUndo} disabled={!canUndo} title="Undo (Ctrl+Z)"><Undo2 size={18} /></Button>
            <Button variant="ghost" size="icon" onClick={handleRedo} disabled={!canRedo} title="Redo (Ctrl+Y)"><Redo2 size={18} /></Button>
            <Button variant="ghost" size="icon" onClick={handleReset} title="Reset all settings" className="hidden sm:flex"><RotateCcw size={18} /></Button>
            <div className="w-px h-6 bg-gray-200 dark:bg-gray-700 mx-1" />
            <Button variant="ghost" size="icon" onClick={() => setShowShortcuts(true)} title="Keyboard shortcuts (?)" className="hidden xl:flex"><Keyboard size={18} /></Button>
            <Button variant="ghost" size="icon" onClick={() => setDarkMode(d => !d)} title={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}>
              {darkMode ? <Sun size={18} /> : <Moon size={18} />}
            </Button>
            {font && !isToolView && (
              <div className="flex items-center gap-2 pl-2 ml-1 border-l border-gray-200 dark:border-gray-700">
                <Button variant="secondary" size="sm" onClick={() => handleDownload('view')} disabled={isProcessing || visibleGlyphs.length === 0} title="Download the glyphs on this page">{isProcessing ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}<span className="hidden xl:inline">View</span></Button>
                {isSearching ? (
                  <Button variant="primary" size="sm" onClick={() => handleDownload('results')} disabled={isProcessing || filteredGlyphs.length === 0} title="Download every search result">{isProcessing ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}<span className="hidden sm:inline">Results ({filteredGlyphs.length})</span></Button>
                ) : (
                  <Button variant="primary" size="sm" onClick={() => handleDownload('all')} disabled={isProcessing || glyphs.length === 0} title={`Download all ${glyphs.length} glyphs`}>{isProcessing ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}<span className="hidden sm:inline">Download all</span></Button>
                )}
              </div>
            )}
          </div>
        </header>

        {font && !isToolView && (
          <div className="px-4 lg:px-8 py-2 border-b border-gray-200/70 dark:border-gray-800 bg-white/60 dark:bg-gray-900/40 flex items-center gap-2 flex-wrap text-xs text-gray-500 dark:text-gray-400 shrink-0">
            <span className="font-semibold text-gray-800 dark:text-gray-100 truncate max-w-[16rem]" title={activeFont.fileName}>{activeFont.name}</span>
            {isVariable && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-violet-100 text-violet-700 dark:bg-violet-900/40 dark:text-violet-300 font-medium" title={activeCoordsKey}><Sparkles size={11} /> {activeInstanceName}</span>
            )}
            <span className="text-gray-300 dark:text-gray-600">•</span>
            <span>{filteredGlyphs.length.toLocaleString()}{searchTerm ? ` of ${glyphs.length.toLocaleString()}` : ''} glyphs</span>
            <span className="text-gray-300 dark:text-gray-600">•</span>
            <span>{blocks.length} block{blocks.length !== 1 ? 's' : ''}</span>
            <span className="text-gray-300 dark:text-gray-600">•</span>
            <span>{filterMode === 'unicode' ? 'Unicode only' : 'All glyphs'}</span>
            {selectedIndices.size > 0 && (<><span className="text-gray-300 dark:text-gray-600">•</span><span className="text-violet-600 dark:text-violet-400 font-medium">{selectedIndices.size} selected</span></>)}
            <div className="ml-auto flex items-center gap-3">
              <span className="hidden lg:inline font-mono text-[11px]" title="Export format, PNG scale and canvas size">{exportFormat.toUpperCase()}{exportFormat !== 'svg' ? ` @${pngScale}x` : ''} · {exportOptions.trim ? 'trimmed to ink' : `${globalSettings.canvasWidth}×${globalSettings.canvasHeight}`}{exportOptions.currentColor ? ' · currentColor' : ''}</span>
              <label className="flex items-center gap-1.5" title="Card size (+ / −)">
                <ZoomIn size={13} />
                <input type="range" min={0} max={CARD_SIZE_ORDER.length - 1} step={1} value={CARD_SIZE_ORDER.indexOf(cardSize)} onChange={(e) => setCardSize(CARD_SIZE_ORDER[Number(e.target.value)])} className="range-input w-20" aria-label="Card size" />
              </label>
            </div>
          </div>
        )}

        {/* Re-mount the scroll area when the font changes so the scroll position resets */}
        <div className="flex-1 overflow-y-auto p-4 lg:p-6 relative custom-scrollbar" key={activeFont?.id ?? 'empty'} style={{ '--card-min': `${CARD_SIZES[cardSize]}px` }}>
          {!font ? (
            <div className="h-full flex items-center justify-center">
              <label className="group w-full max-w-xl cursor-pointer rounded-3xl border-2 border-dashed border-gray-300 dark:border-gray-700 hover:border-violet-400 dark:hover:border-violet-600 bg-white/70 dark:bg-gray-900/60 p-10 text-center transition-all hover:shadow-xl hover:shadow-violet-500/5">
                <div className="mx-auto w-16 h-16 rounded-2xl bg-gradient-to-br from-violet-500 to-indigo-600 text-white flex items-center justify-center shadow-lg shadow-violet-500/30 group-hover:scale-105 transition-transform"><Type size={32} /></div>
                <h2 className="mt-6 text-2xl font-bold text-gray-900 dark:text-white">Drop your fonts here</h2>
                <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">TTF, OTF, WOFF, WOFF2 and TTC/OTC collections — static or variable. Load several to compare them.</p>
                <span className="mt-6 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-violet-600 text-white text-sm font-semibold shadow-md shadow-violet-500/30 group-hover:bg-violet-700"><FolderOpen size={16} /> Browse files</span>
                <input type="file" className="hidden" accept=".ttf,.otf,.woff,.woff2,.ttc,.otc" multiple onChange={handleFileUpload} />
                <div className="mt-8 flex flex-wrap justify-center gap-2 text-[11px] text-gray-500 dark:text-gray-400">
                  {['SVG / PNG export', 'Variable font instances', 'Font subsetting', 'Sprite sheets', 'Webfont CSS', 'Type tester', '100% offline'].map(t => (
                    <span key={t} className="px-2.5 py-1 rounded-full bg-gray-100 dark:bg-gray-800">{t}</span>
                  ))}
                </div>
              </label>
            </div>
          ) : (
            <>
              {viewMode === 'overview' && activeFont && (
                <FontOverview
                  fontEntry={activeFont}
                  unicodeBlocks={unicodeData?.blocks}
                  onViewBlock={(name) => { setSearchInput(''); setActiveBlockName(name); goToView('block'); }}
                  onClose={showAll}
                />
              )}
              {['kerning', 'specimen', 'compare'].includes(viewMode) && activeFont && (
                <Suspense fallback={<div className="py-24 text-center text-sm text-gray-500">Loading…</div>}>
                  {viewMode === 'kerning' && <KerningView key={activeFont.id} fontEntry={activeFont} onClose={showAll} />}
                  {viewMode === 'specimen' && <SpecimenView key={activeFont.id} fontEntry={activeFont} onClose={showAll} />}
                  {viewMode === 'compare' && <CompareView key={activeFont.id} fontList={fontList} activeId={activeFont.id} unicodeBlocks={unicodeData?.blocks} onClose={showAll} />}
                </Suspense>
              )}
              {viewMode === 'tester' && <TypeTester key={testerKey} fontList={fontList} darkMode={darkMode} variations={variationsByFont} />}

              {(viewMode === 'block' || viewMode === 'errors') && (
                <div>
                  <div className="mb-6 flex items-center justify-between gap-4 flex-wrap">
                    <div className="flex items-center gap-4">
                      <h2 className="text-xl font-bold text-gray-800 dark:text-white flex items-center gap-2">
                        {viewMode === 'errors' ? <span className="text-red-500 flex items-center gap-2"><AlertTriangle /> Clipping Errors</span> : <span>{activeBlock?.name || activeBlockName}</span>}
                      </h2>
                      {viewMode === 'errors' && (
                        <div className="flex items-center gap-2 ml-4 border-l pl-4 border-gray-300 dark:border-gray-700">
                          <Button variant="ghost" size="xs" onClick={() => setSelectedIndices(prev => { const n = new Set(prev); visibleGlyphs.forEach(g => n.add(g.index)); return n; })} title="Select Page"><CheckSquare size={14} /> Select Page</Button>
                          <Button variant="ghost" size="xs" onClick={() => setSelectedIndices(prev => { const n = new Set(prev); errorGlyphs.forEach(g => n.add(g.index)); return n; })} title="Select All Errors"><CheckSquare size={14} /> Select All ({errorGlyphs.length})</Button>
                          <Button variant="ghost" size="xs" onClick={() => handleDownload('errors')} title="Download all clipping glyphs"><Download size={14} /> Download</Button>
                        </div>
                      )}
                    </div>
                    {totalPages > 1 && (<span className="bg-violet-100 text-violet-700 dark:bg-violet-900/30 dark:text-violet-300 px-2 py-0.5 rounded text-xs font-mono">Page {page} of {totalPages}</span>)}
                    {viewMode === 'block' && activeBlock && (<span className="text-sm text-gray-500 font-mono">{formatRange(activeBlock.start, activeBlock.end)} • {activeBlock.count} Glyphs</span>)}
                  </div>
                  {visibleGlyphs.length > 0 ? (
                    <div className="glyph-grid pb-32">{visibleGlyphs.map(renderGlyphCard)}</div>
                  ) : (
                    <div className="text-gray-500 text-center mt-20">{viewMode === 'errors' ? 'No clipping glyphs.' : 'This block has no glyphs matching the current search.'}</div>
                  )}
                </div>
              )}

              {viewMode === 'all' && (
                <div className="pb-32 min-h-full">
                  {(paginatedBlocks[page - 1] || []).map((block) => {
                    const collapseKey = `${block.name}-${block.glyphs[0]?.index}`;
                    return (
                      <BlockSection
                        key={collapseKey}
                        block={block}
                        fullBlock={blocksByName.get(block.blockName)}
                        isCollapsed={collapsedBlocks.has(collapseKey)}
                        onToggleCollapse={() => setCollapsedBlocks(prev => { const n = new Set(prev); if (n.has(collapseKey)) n.delete(collapseKey); else n.add(collapseKey); return n; })}
                        errorIndices={errorIndices}
                        selectedIndices={selectedIndices}
                        onSelectBlock={selectBlock}
                        onDeleteBlock={requestDeleteBlock}
                        onDownloadBlock={(b) => handleDownload('block', b)}
                        getSettingsForGlyph={getSettingsForGlyph}
                        getComparisonGlyph={getComparisonGlyph}
                        onSelectGlyph={handleSelectGlyph}
                        onUpdatePosition={handleUpdateGlyphPos}
                        onDragEnd={handleDragEnd}
                        onInspect={handleInspect}
                        showGuidelines={showGuidelines}
                        focusedGlyphIndex={focusedGlyphIndex}
                      />
                    );
                  })}
                  {paginatedBlocks.length === 0 && (
                    <div className="text-center mt-20 space-y-2">
                      <Search size={32} className="mx-auto text-gray-300 dark:text-gray-700" />
                      <p className="text-gray-500">{searchTerm ? `No glyphs match “${searchTerm}”.` : 'This font has no glyphs to show in this mode.'}</p>
                      {searchTerm && <p className="text-xs text-gray-400">Try a code point (U+0995), a range (0041-005A), pasted text, or enable name search in the filter menu.</p>}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {font && !isToolView && (<PaginationControls currentPage={page} setCurrentPage={(p) => setCurrentPage(typeof p === 'function' ? p(page) : p)} totalPages={totalPages} />)}

        {isScanning && (
          <div className="absolute bottom-20 right-6 z-40 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 px-4 py-3 rounded-xl shadow-xl flex items-center gap-3 border border-gray-200 dark:border-gray-700 w-56">
            <Loader2 className="animate-spin text-violet-500 shrink-0" size={18} />
            <div className="flex-1">
              <div className="text-xs font-semibold">Checking for clipping…</div>
              <div className="mt-1.5 h-1 rounded-full bg-gray-100 dark:bg-gray-800 overflow-hidden"><div className="h-full bg-violet-500 transition-all" style={{ width: `${scanProgress}%` }} /></div>
            </div>
          </div>
        )}

        {selectedIndices.size > 0 && !isToolView && (
          <div
            onPointerDown={handleFloatingPointerDown} onPointerMove={handleFloatingPointerMove} onPointerUp={handleFloatingPointerUp}
            style={floatingPos ? { left: floatingPos.x, top: floatingPos.y } : undefined}
            className={cn("absolute z-40 bg-white/95 dark:bg-gray-900/95 backdrop-blur text-gray-700 dark:text-gray-200 pl-2 pr-2 py-1.5 rounded-2xl shadow-2xl shadow-gray-900/10 flex items-center gap-1 border border-gray-200 dark:border-gray-700 cursor-move touch-none select-none animate-fade-in", !floatingPos && "bottom-20 left-1/2 -translate-x-1/2")}
            title="Drag to move"
          >
            <span className="flex items-center gap-2 pl-2 pr-3 text-sm font-semibold"><span className="min-w-[1.5rem] text-center bg-violet-600 text-white text-xs px-1.5 py-0.5 rounded-full">{selectedIndices.size}</span><span className="hidden sm:inline">selected</span></span>
            <span className="h-6 w-px bg-gray-200 dark:bg-gray-700" />
            <button type="button" onClick={() => handleDownload('selection')} disabled={isProcessing} className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-sm hover:bg-emerald-50 hover:text-emerald-700 dark:hover:bg-emerald-900/30 dark:hover:text-emerald-300 disabled:opacity-50" title="Download selected glyphs"><Download size={15} /><span className="hidden md:inline">Download</span></button>
            <button type="button" onClick={copySelectedText} className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-sm hover:bg-violet-50 hover:text-violet-700 dark:hover:bg-violet-900/30 dark:hover:text-violet-300" title="Copy the selected characters as text"><Copy size={15} /><span className="hidden md:inline">Copy text</span></button>
            {selectedIndices.size === 1 && (
              <button type="button" onClick={() => handleInspect([...selectedIndices][0])} className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-sm hover:bg-violet-50 hover:text-violet-700 dark:hover:bg-violet-900/30 dark:hover:text-violet-300" title="Inspect (Enter)"><Info size={15} /><span className="hidden md:inline">Inspect</span></button>
            )}
            <button type="button" onClick={() => requestDeleteGlyphs(selectedIndices)} className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-sm hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-900/30 dark:hover:text-red-400" title="Remove selected from the list (Delete)"><Trash2 size={15} /><span className="hidden md:inline">Remove</span></button>
            <span className="h-6 w-px bg-gray-200 dark:bg-gray-700" />
            <button type="button" onClick={deselectAllGlyphs} className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800" title="Clear selection (Esc)"><X size={15} /></button>
          </div>
        )}
      </main>

      {inspectGlyph && (
        <GlyphInspector
          g={inspectGlyph}
          settings={getSettingsForGlyph(inspectGlyph.index)}
          position={inspectPos}
          total={filteredGlyphs.length}
          isSelected={selectedIndices.has(inspectGlyph.index)}
          onClose={() => setInspectIndex(null)}
          onPrev={() => inspectStep(-1)}
          onNext={() => inspectStep(1)}
          onToggleSelect={() => toggleSelectOne(inspectGlyph.index)}
          onDownload={downloadSingleGlyph}
          exportOptions={exportOptions}
        />
      )}
    </div>
  );
}
