import React, { useState, useEffect, useLayoutEffect, useMemo, useCallback, useRef, useDeferredValue, startTransition, Suspense } from 'react';
import {
  Upload, Moon, Sun, Download, ChevronLeft, X, Type, Trash2, AlertTriangle, Undo2, Redo2, RotateCcw, Loader2, Search, CheckSquare, Copy, Filter, Settings2, Sparkles, Keyboard, ZoomIn, ZoomOut, Package, Menu, FlaskConical, CheckCircle2, Minimize2, History, Move, Maximize2, FileDown, MonitorDown,
} from 'lucide-react';
import { saveAs } from 'file-saver';
import toast, { Toaster } from 'react-hot-toast';
import { desktop } from './desktop/desktop';
import ToastRoom from './ToastRoom';
import { messagePlace } from './studio/messagePlace';
import { useLive } from './studio/liveStore';
import { onInstallChange, installApp } from './pwa';

import Sidebar from './components/Sidebar';
import AppNav from './components/AppNav';
import StartPage from './components/StartPage';
import Home from './components/Home';
import { navOf, navItem } from './utils/nav';
import GlyphCard from './components/GlyphCard';
import BlockSection from './components/BlockSection';
import PaginationControls from './components/PaginationControls';
import { faceId, forgetClosedFonts } from './utils/testerFaces';
import { searchGlyphs } from './utils/glyphSearch';
import { isStep, originalFileName, overlayMap, overlayOf, renumbered, shortcutKey, uniqueNames, withoutFont } from './utils/viewer';
import { mappedCodes } from './utils/codepoints';
import { toCsv } from './utils/csv';
import GlyphInspector from './components/GlyphInspector';
import { colorNote } from './utils/typeTester';
import { watchPacking } from './utils/woff2';
import FontOverview from './components/FontOverview';
import { useStages } from './studio/useWorked';
import DownloadSheet from './components/DownloadSheet';
import { SubsetDialog, SpriteDialog } from './components/ExportDialogs';
import ViewErrorBoundary from './components/ViewErrorBoundary';
import { lazyPart } from './components/lazyPart';
import { partsLoading } from './utils/partLoad';
const TypeTester = lazyPart(() => import('./components/TypeTester'), { kind: 'view' });
const KerningView = lazyPart(() => import('./components/KerningView'), { kind: 'view' });
const SpecimenView = lazyPart(() => import('./components/SpecimenView'), { kind: 'view' });
const CompareStudio = lazyPart(() => import('./components/CompareStudio'), { kind: 'view' });
const Studio = lazyPart(() => import('./studio/Studio'), { kind: 'view' });
import { SOURCE_KINDS } from './utils/ligatures';
import { parseFontFile, decodeFontFile, yieldToBrowser, fileExtension, findBlockIndex } from './utils/fontLoader';
import { parseSubsetCodePoints, codepointsOfGlyphs, getLicenseProblems, buildSubset, isCffData } from './utils/fontBuild';
import { Button, AppLogo, ConfirmationModal, ExportOptionsModal, CheckboxOption, ShortcutsModal } from './components/UIComponents';
import { initialSidebarWidth } from './utils/sidebarWidth';
import { setThemeFavicon } from './utils/favicon';
import { startClipSession, advanceClipSession, addToClipHistory, earlierFixes, withoutIndices } from './utils/clipSession';
import { loadFontEdits, saveFontEdits, mergeFontEdits, clearFontEdits, fontEditsKey, olderEditsKey, takeStoredEdits } from './utils/fontEdits';
import { pageOfLocation, addressForPage, PAGES } from './utils/route';
import site from '../site/pages.json';
import { inPieces } from './fontlab/engine/pieces';

import {
  cn, svgToPng, DEFAULT_SETTINGS, formatRange, hasUnicode, toHex,
  LARGE_BLOCK_THRESHOLD, LARGE_BLOCK_PAGE_SIZE, ERROR_VIEW_PAGE_SIZE, SUPPORTED_FONT_EXTENSIONS,
  sfntToWoff, escapeXml, generateCSS, buildGlyphExport, DEFAULT_EXPORT_OPTIONS, isGlyphClipping, fitScale, moveInside,
  fillScale, onCanvas, roomyCanvas, turnedSize, matchGlyphs, fileNameWithEnd, getVariationAxes,
  computeSpriteLayout, getSpriteCells, spriteKey, sanitizeFileName, getFontFamilyName,
  MOD_KEY, isVariableFont, getDefaultCoords, coordsToKey, keyToCoords, isDefaultCoords, getInstanceName,
  getNamedInstances, createInstanceEntries, pathToD, sfntFileType, webfontFileBase, isDamagedGlyph, positionLabel,
  arrayBufferToBase64, cssQuoted,
  buildGlyphFileName, fileIndexWidth, dragGlyphPatch, resetGlyphPatch, isMovedOnItsOwn, loadPrefs, savePrefs, mergeSaved, PRESETS, plural,
  positionOffset, applyPositioning,
  tabKeys,
} from './utils/utils';

const HISTORY_LIMIT = 50;
// Card widths in px, smallest first. Saved as 'cardSizeV2' (the older 'cardSize' used a coarser scale)
const CARD_SIZES = { '2xs': 56, xs: 68, sm: 80, md: 96, lg: 112, xl: 136, '2xl': 176, '3xl': 232 };
const CARD_COMPACT_MAX = 80; // at this width and below the card hides the character name
const CARD_SIZE_ORDER = Object.keys(CARD_SIZES);
const SCAN_BATCH = 2000; // from this many glyphs on it says how far it is
const SCAN_SLICE_MS = 10;
const SCAN_DEBOUNCE_MS = 400;


const THEME_KEY = 'glyphscopex-theme';

/** Whether a glyph has something to draw (its outline, or the layers of a colour glyph). */
const hasOutline = (g) => !!(g?.colorLayers?.length || g?.glyph?.path?.commands?.length);

/** Phone-sized screen (below Tailwind's `md`), where the sidebar floats over the page. */
const isPhoneLayout = () => typeof window !== 'undefined' && !!window.matchMedia?.('(max-width: 767px)').matches;
// A sidebar field has the keyboard: a value being typed, or a slider or list moved with the keys
// (a slider that was clicked keeps the focus too, but a drag ends when the pointer is let go)
const editingSetting = (keyEdit = false) => {
  const el = typeof document !== 'undefined' ? document.activeElement : null;
  if (!el || !el.closest('aside')) return false;
  if (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && /^(number|text|search)$/.test(el.type))) return true;
  return keyEdit && (el.tagName === 'SELECT' || (el.tagName === 'INPUT' && el.type === 'range'));
};

/** Light by default; dark only when the user has switched to it (public/theme-init.js applies the same rule before the page is drawn). */
const readInitialDark = () => {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'dark' || saved === 'light') return saved === 'dark';
    const legacy = localStorage.getItem('glyphscopex-dark');
    if (legacy !== null) return legacy === '1';
  } catch { /* storage unavailable */ }
  return false;
};


// Settings that change where a glyph sits on its canvas (and so whether it is clipped)
// One shared empty set of overrides: the undo history compares states by identity
const TOOL_VIEWS = ['tester', 'overview', 'kerning', 'specimen', 'compare', 'lab'];
const NO_OVERRIDES = Object.freeze({});
// Files that hold a font project, not a font: the Studio opens them
const PROJECT_EXTENSIONS = ['gsx', 'glyphs', 'ufoz', 'zip'];
/** Whether two font files hold the same bytes. */
const sameBytes = (a, b) => {
  if (a === b) return true;
  if (a?.byteLength !== b?.byteLength) return false;
  const x = new Uint8Array(a), y = new Uint8Array(b);
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
  return true;
};
const FIXED_SECTION_LIMIT = 120; // cards a "Fixed" section shows before "Show all"
const FONT_WIDE_SETTINGS = ['comparisonColor', 'comparisonOpacity'];
const GEOMETRY_KEYS = ['scale', 'padding', 'translateX', 'translateY', 'rotate', 'flipH', 'flipV', 'positioning', 'canvasWidth', 'canvasHeight', 'strokeWidth', 'renderMode', 'backgroundColor', 'colorLayers'];

export default function GlyphScopeX() {
  // Saved preferences (read once)
  const messagesAt = useLive(messagePlace); const [prefs] = useState(loadPrefs);
  // A saved value counts only if it has the right type (and, where given, is one of the allowed values)
  const pref = (key, fallback, allowed) => {
    const v = prefs[key];
    if (v === undefined || typeof v !== typeof fallback || (typeof v === 'number' && !Number.isFinite(v))) return fallback;
    return allowed && !allowed.includes(v) ? fallback : v;
  };
  // Moves are not kept between visits, except the offset that Base positioning itself sets
  const savedSettings = mergeSaved(DEFAULT_SETTINGS, prefs.globalSettings);
  const initialSettings = { ...savedSettings, translateX: 0, translateY: positionOffset(savedSettings.positioning) };

  // --- Static data ---
  const [unicodeData, setUnicodeData] = useState(null); // { blocks, names }

  // --- Fonts ---
  const [fontList, setFontList] = useState([]);
  const [activeFontIndex, setActiveFontIndex] = useState(0);
  const [compareFontIndex, setCompareFontIndex] = useState(null);
  const [lastRemoval, setLastRemoval] = useState(null);
  const lastRemovalRef = useRef(null); // the same, for its message: a newer version of the font may come while that stands
  const [lastPutBack, setLastPutBack] = useState(null); // glyphs that Undo put back, so Redo can remove them again
  const [filterMode, setFilterMode] = useState(() => pref('filterMode', 'unicode', ['unicode', 'all']));
  const [isBusy, setIsBusy] = useState(false);
  const [rememberFonts, setRememberFonts] = useState(() => pref('rememberFonts', true));
  const [homeOpen, setHomeOpen] = useState(true); // the app opens on its first page each time, also when the fonts of last time come back
  const [openedByHand, setOpenedByHand] = useState(null); // { task }: a font the person has just opened, and what it was opened for
  const [fontsRestored, setFontsRestored] = useState(false); // stored fonts loaded (or nothing to load)
  const nextFontIdRef = useRef(1);
  const [variationsByFont, setVariationsByFont] = useState({}); // font id -> axis coordinates

  // --- View ---
  const [darkMode, setDarkMode] = useState(readInitialDark);
  const [isDragging, setIsDragging] = useState(false);
  // all | block | errors | tester | overview …; the Type Tester has its own address (utils/route)
  const [viewMode, setViewMode] = useState(() => (typeof window !== 'undefined' && pageOfLocation(window.location)) || 'all');
  const [compareTab, setCompareTab] = useState('settings');
  const [compareSlot, setCompareSlot] = useState(null);
  // The Font Lab's sidebar tabs (Project, Glyph, Export), where its tools go, and requests to it
  const [labRequest, setLabRequest] = useState(null);
  // The Studio's editor needs the room: 'editor' puts this window's header away (its own title bar
  // has the theme button), 'full' the main menu too
  const [editorChrome, setLabChrome] = useState(null);
  // Fonts the Compare page opens with (from the Font Lab's "Compare with the original")
  const [comparePair, setComparePair] = useState(null);
  // The Type Tester's sidebar tabs: Customize (text, canvas, features) and Export
  const [testerTab, setTesterTab] = useState('customize');
  const [activeBlockName, setActiveBlockName] = useState(null);
  const [collapsedBlocks, setCollapsedBlocks] = useState(() => new Set());
  const [currentPage, setCurrentPage] = useState(1);
  // On a phone the sidebar covers the page, so it starts closed there
  // (kept apart from the wide layout's choice, so turning a phone or narrowing the window never opens it)
  const [isPhone, setIsPhone] = useState(isPhoneLayout);
  const [isPanelOpen, setIsPanelOpen] = useState(() => pref('isSidebarOpen', true));
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const isSidebarOpen = isPhone ? isDrawerOpen : isPanelOpen;
  const setIsSidebarOpen = isPhone ? setIsDrawerOpen : setIsPanelOpen;
  useEffect(() => {
    const query = window.matchMedia?.('(max-width: 767px)');
    if (!query?.addEventListener) return undefined;
    const cross = () => { setIsPhone(query.matches); setIsDrawerOpen(false); };
    query.addEventListener('change', cross);
    return () => query.removeEventListener('change', cross);
  }, []);
  const [showGuidelines, setShowGuidelines] = useState(() => pref('showGuidelines', false));
  // Sidebar tab: Font (fonts, axes, blocks) · Glyph (canvas, position, look) · Export (tools, format, file names).
  // Every visit starts on Glyph; the chosen tab is kept while the app is open.
  const [sidebarTab, setSidebarTab] = useState('glyph');
  // Open sidebar width on wider screens; dragged by its right edge and saved
  const [sidebarWidth, setSidebarWidth] = useState(() => initialSidebarWidth(prefs.sidebarWidth));
  const [cardSize, setCardSize] = useState(() => (CARD_SIZES[prefs.cardSizeV2] ? prefs.cardSizeV2 : 'md'));
  const [inspectIndex, setInspectIndex] = useState(null);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [isDownloadSheetOpen, setIsDownloadSheetOpen] = useState(false);

  // --- Search ---
  const [searchInput, setSearchInput] = useState('');
  const searchTerm = useDeferredValue(searchInput);
  // Names are searched too since 'searchConfigV2'; the older setting had them off without anyone choosing that
  const [searchConfig, setSearchConfig] = useState(() => mergeSaved({ unicode: true, character: true, name: true }, prefs.searchConfigV2 || { ...prefs.searchConfig, name: true }));
  const [searchAsText, setSearchAsText] = useState(null); // a word whose letters are wanted, not the names it is in
  const [isSearchMenuOpen, setIsSearchMenuOpen] = useState(false);
  const searchInputRef = useRef(null);
  const searchMenuRef = useRef(null);

  // --- Selection & focus ---
  const [selectedIndices, setSelectedIndices] = useState(() => new Set());
  const [lastSelectedIndex, setLastSelectedIndex] = useState(null);
  const [focusedGlyphIndex, setFocusedGlyphIndex] = useState(null);
  const focusedGlyphIndexRef = useRef(null);
  useEffect(() => { focusedGlyphIndexRef.current = focusedGlyphIndex; });

  // --- Clipping scan ---
  const [errorIndices, setErrorIndices] = useState(() => new Set());
  const [isScanning, setIsScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState(0);
  const scanIdRef = useRef(0);
  // Clipping view: what was fixed during this visit, and every fix made per font (see utils/clipSession)
  const [clipSession, setClipSession] = useState(null);
  const [clipHistory, setClipHistory] = useState(() => new Map());
  // Where the Type Tester shows its settings and its download options: spots in its sidebar tabs
  const [testerSlot, setTesterSlot] = useState(null);
  const [testerExportSlot, setTesterExportSlot] = useState(null);
  const [showEarlierFixes, setShowEarlierFixes] = useState(false);
  const [showAllFixed, setShowAllFixed] = useState(false);

  // --- Export ---
  const [exportFormat, setExportFormat] = useState(() => pref('exportFormat', 'svg', ['svg', 'png', 'both']));
  const [pngScale, setPngScale] = useState(() => pref('pngScale', 1, [1, 2, 3, 4, 8]));
  const [zipLayout, setZipLayout] = useState(() => pref('zipLayout', 'flat', ['flat', 'blocks'])); // flat | blocks
  const [includeManifest, setIncludeManifest] = useState(() => pref('includeManifest', false));
  const [isProcessing, setIsProcessing] = useState(false);
  const [filenamePattern, setFilenamePattern] = useState(() => pref('filenamePattern', 'U+{hex}'));
  const [ligaturePattern, setLigaturePattern] = useState(() => pref('ligaturePattern', '{char}'));
  const [exportOptions, setExportOptions] = useState(() => mergeSaved(DEFAULT_EXPORT_OPTIONS, prefs.exportOptions));
  const [subsetModal, setSubsetModal] = useState(() => ({ isOpen: false, source: 'selection', text: '', ranges: '', ...mergeSaved({ formats: { sfnt: true, woff: false, woff2: true }, staticInstance: true, dropHinting: false }, prefs.subset) }));
  const [spriteModal, setSpriteModal] = useState(() => ({ ...mergeSaved({ formats: { png: true, svg: true, json: true }, transparent: false, cell: 90, color: '#000000' }, prefs.sprite), isOpen: false }));
  const [cssModalOpen, setCssModalOpen] = useState(false);

  // --- Settings & history ---
  const [globalSettings, setGlobalSettings] = useState(initialSettings);
  const [overrides, setOverrides] = useState(NO_OVERRIDES);
  const [history, setHistory] = useState(() => ({ stack: [{ globalSettings: initialSettings, overrides: NO_OVERRIDES }], index: 0 }));

  // --- Floating selection toolbar ---
  const [floatingPos, setFloatingPos] = useState(null);
  const floatingDragRef = useRef(null);

  // One export at a time: a ref so two quick taps can't both start before the state updates
  const processingRef = useRef(false);
  const beginProcessing = () => {
    if (processingRef.current) { toast('Please wait for the current export to finish.'); return false; }
    processingRef.current = true;
    setIsProcessing(true);
    return true;
  };
  const endProcessing = () => { processingRef.current = false; setIsProcessing(false); };
  // Making a WOFF2 of a large font takes a minute and more, here and in the Studio: say so, with a way out
  useEffect(() => watchPacking((p) => {
    if (!p) { toast.dismiss('woff2'); return; }
    toast.loading(p.stop ? (
      <span className="flex items-center gap-3">
        <span>Packing WOFF2…<span aria-hidden="true"> {p.seconds} s</span></span>
        <button type="button" className="font-semibold text-brand-600 dark:text-brand-400 hover:underline" onClick={p.stop}>Stop</button>
      </span>
    ) : 'Packing WOFF2… The page may stand still until it is done.', { id: 'woff2' });
  }), []);

  const [confirmState, setConfirmState] = useState({ isOpen: false, title: '', message: '', confirmText: 'Confirm', onConfirm: () => {}, isDangerous: false });
  const closeConfirm = useCallback(() => setConfirmState(prev => ({ ...prev, isOpen: false })), []);
  const isAnyModalOpen = confirmState.isOpen || subsetModal.isOpen || spriteModal.isOpen || cssModalOpen || showShortcuts || isDownloadSheetOpen;

  // ---------------------------------------------------------------------------
  // Effects: static data, theme, outside clicks
  // ---------------------------------------------------------------------------

  // The browser offers to install the app (it then opens in its own window and works offline)
  const [canInstall, setCanInstall] = useState(false);
  useEffect(() => onInstallChange(setCanInstall), []);

  // The site was updated while this page was open, so parts of the app that load on demand are gone:
  // offer one reload instead of a string of unrelated errors
  useEffect(() => {
    const onStale = () => !partsLoading() && toast((t) => ( // (a part of a page is asked for again, and says itself what is wrong)
      <span className="flex items-center gap-3">
        <span>A new version of GlyphScopeX is out. Reload to keep working.</span>
        <button type="button" onClick={() => { toast.dismiss(t.id); window.location.reload(); }} className="shrink-0 px-2.5 py-1 rounded-md bg-brand-600 text-onpress text-xs font-semibold hover:bg-press/85">Reload</button>
      </span>
    ), { id: 'new-version', duration: Infinity });
    window.addEventListener('vite:preloadError', onStale);
    return () => window.removeEventListener('vite:preloadError', onStale);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const load = () => Promise.all([import('./blocks'), import('./unicodeNames')])
      .then(async ([blocksModule, namesModule]) => {
        const names = await inPieces(namesModule.readNames());
        if (!cancelled) setUnicodeData({ blocks: blocksModule.UNICODE_BLOCKS, names });
      })
      .catch((error) => {
        console.error('Failed to load unicode data:', error);
        if (!cancelled) {
          setUnicodeData({ blocks: [], names: () => undefined });
          toast.error('Unicode block/name data could not be loaded.');
        }
      });
    // the names are a large file that only a font needs: the first page is drawn before it is fetched
    const timer = setTimeout(load, document.documentElement.classList.contains('been-here') ? 0 : 1500);
    return () => { cancelled = true; clearTimeout(timer); };
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    document.documentElement.style.colorScheme = darkMode ? 'dark' : 'light';
    setThemeFavicon(darkMode);
  }, [darkMode]);
  useEffect(() => {
    try { localStorage.setItem(THEME_KEY, darkMode ? 'dark' : 'light'); } catch { /* storage unavailable */ }
  }, [darkMode]);

  // Persist preferences (after a short pause, or at once when the page closes)
  useEffect(() => {
    let saved = false;
    const save = () => { if (saved) return; saved = true; savePrefs({
      globalSettings: { ...globalSettings, translateX: 0, translateY: 0 },
      filterMode, isSidebarOpen: isPanelOpen, sidebarWidth, showGuidelines, cardSizeV2: cardSize, searchConfigV2: searchConfig,
      exportFormat, pngScale, zipLayout, includeManifest, filenamePattern, ligaturePattern, exportOptions, rememberFonts,
      sprite: { formats: spriteModal.formats, transparent: spriteModal.transparent, cell: spriteModal.cell, color: spriteModal.color },
      subset: { formats: subsetModal.formats, staticInstance: subsetModal.staticInstance, dropHinting: subsetModal.dropHinting },
    }); };
    const t = setTimeout(save, 300);
    // A change made just before the page closes is saved too
    window.addEventListener('pagehide', save);
    return () => { clearTimeout(t); window.removeEventListener('pagehide', save); };
  }, [globalSettings, filterMode, isPanelOpen, sidebarWidth, showGuidelines, cardSize, searchConfig, exportFormat, pngScale, zipLayout, includeManifest, filenamePattern, ligaturePattern, exportOptions, rememberFonts, spriteModal.formats, spriteModal.transparent, spriteModal.cell, spriteModal.color, subsetModal.formats, subsetModal.staticInstance, subsetModal.dropHinting]);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (searchMenuRef.current && !searchMenuRef.current.contains(event.target)) setIsSearchMenuOpen(false);
    };
    document.addEventListener('pointerdown', handleClickOutside);
    return () => document.removeEventListener('pointerdown', handleClickOutside);
  }, []);

  // ---------------------------------------------------------------------------
  // Derived data
  // ---------------------------------------------------------------------------

  const activeFont = fontList[activeFontIndex] || null;
  const font = activeFont?.fontObj || null;
  // The phone download sheet only means anything while a font is loaded
  useEffect(() => { if (!font) setIsDownloadSheetOpen(false); }, [font]);
  const isVariable = isVariableFont(font);

  // Variable fonts: the axis values chosen for each font (default instance if none)
  const coordsFor = useCallback((entry) => {
    if (!entry || !isVariableFont(entry.fontObj)) return null;
    return variationsByFont[entry.id] || getDefaultCoords(entry.fontObj);
  }, [variationsByFont]);
  const activeCoords = coordsFor(activeFont);
  const activeCoordsKey = coordsToKey(activeCoords);
  // Rendering many glyphs at a new instance is expensive: let slider updates stay responsive
  // The deferred value names its font: right after a font switch it can still be the old
  // font's instance, which must never be applied to the new font
  // The first font brings the page around it, then its first glyphs; the rest of a page of glyphs comes after those, also on coming back from another page
  const stage = useStages(activeFont ? 2 : 0); const listed = viewMode === 'all' ? activeFont?.id ?? null : null; const wholePage = useDeferredValue(listed, null) === listed && stage > 1;
  const deferredInstance = useDeferredValue(`${activeFont?.id ?? ''}\n${activeCoordsKey}`);
  const [deferredFontId, deferredKey] = deferredInstance.split('\n');
  const renderCoordsKey = deferredFontId === String(activeFont?.id ?? '') ? deferredKey : activeCoordsKey;
  const activeInstanceName = isVariable ? (getInstanceName(font, activeCoords) || 'Custom') : null;
  // One name for a custom position everywhere (file names, subset and static instances): "wght650 wdth90"
  const instanceLabel = activeInstanceName === 'Custom' ? positionLabel(activeCoords) : activeInstanceName;
  // Shown beside the font's name where a page draws another style than the font's own
  const styleLabel = isVariable && !isDefaultCoords(font, activeCoords) ? instanceLabel : '';
  // Another one once a newer version of the font has taken its place: what was worked out for the old one is let go
  const activeFontKey = activeFont ? faceId(activeFont) : 'empty';

  /** Glyph entries of a font at its selected variable-font instance. */
  const instanceGlyphs = useCallback((entry, key) => {
    const coords = keyToCoords(key);
    if (!coords || !isVariableFont(entry.fontObj) || isDefaultCoords(entry.fontObj, coords)) return entry.glyphs;
    return createInstanceEntries(entry.glyphs, entry.fontObj, coords);
  }, []);

  const glyphs = useMemo(() => {
    if (!activeFont) return [];
    const all = instanceGlyphs(activeFont, renderCoordsKey);
    return filterMode === 'unicode' ? all.filter(hasUnicode) : all;
  }, [activeFont, filterMode, renderCoordsKey, instanceGlyphs]);

  // Ligatures, conjuncts and alternates have no character of their own: Unicode only leaves them out
  const hiddenGlyphs = useMemo(() => (activeFont && filterMode === 'unicode' ? activeFont.glyphs.filter(g => !hasUnicode(g)) : []), [activeFont, filterMode]);
  const hiddenConjuncts = useMemo(() => hiddenGlyphs.filter(g => g.seq && g.seqKind === 'ligature' && /[^\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]/u.test(g.seq)).length, [hiddenGlyphs]);

  const compareFont = compareFontIndex !== null ? fontList[compareFontIndex] : null;
  const compareCoordsKey = coordsToKey(coordsFor(compareFont));
  const comparisonMap = useMemo(() => {
    if (!compareFont) return null;
    return overlayMap(instanceGlyphs(compareFont, compareCoordsKey));
  }, [compareFont, compareCoordsKey, instanceGlyphs]);

  const getComparisonGlyph = useCallback((g) => overlayOf(comparisonMap, g), [comparisonMap]);

  const textMode = searchAsText !== null && searchAsText === searchTerm.trim();
  const searchResult = useMemo(() => searchGlyphs(glyphs, searchTerm, searchConfig, textMode, !!font?.symbolMap), [glyphs, searchTerm, searchConfig, textMode, font]);
  const filteredGlyphs = searchResult.glyphs;
  const hiddenMatches = useMemo(() => (searchTerm.trim() ? searchGlyphs(hiddenGlyphs, searchTerm, searchConfig, textMode, !!font?.symbolMap).glyphs.length : 0), [hiddenGlyphs, searchTerm, searchConfig, textMode, font]);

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
  // The glyphs in the order the grid shows them (by Unicode block)
  const screenOrder = useMemo(() => blocks.flatMap(b => b.glyphs), [blocks]);
  const activeBlock = activeBlockName ? blocksByName.get(activeBlockName) || null : null;

  const paginatedBlocks = useMemo(() => {
    const pages = [];
    let page = [];
    let count = 0;
    for (const block of blocks) {
      let offset = 0;
      let part = 0;
      while (offset < block.glyphs.length) {
        if (count >= LARGE_BLOCK_PAGE_SIZE) { pages.push(page); page = []; count = 0; }
        const take = Math.min(LARGE_BLOCK_PAGE_SIZE - count, block.glyphs.length - offset);
        const slice = block.glyphs.slice(offset, offset + take);
        const isPartial = slice.length !== block.glyphs.length;
        page.push({
          ...block,
          name: block.name + (isPartial ? (offset === 0 ? ' (Start)' : ' (Cont.)') : ''),
          blockName: block.name,
          // Each part folds on its own. Not keyed by its first glyph: a search or a removal would open it again
          foldKey: isPartial ? `${block.name} ${++part}` : block.name,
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

  // A glyph being dragged stays in the list it started in (clipping or fixed) until it is let go:
  // moving it to the other list mid-drag would take the card from under the pointer
  const [heldGlyph, setHeldGlyph] = useState(null);
  const errorGlyphs = useMemo(() => glyphs.filter(g => (heldGlyph?.index === g.index ? heldGlyph.clipping : errorIndices.has(g.index))), [glyphs, errorIndices, heldGlyph]);

  const totalPages = useMemo(() => {
    if (viewMode === 'all') return paginatedBlocks.length;
    if (viewMode === 'block' && activeBlock && activeBlock.glyphs.length > LARGE_BLOCK_THRESHOLD) return Math.ceil(activeBlock.glyphs.length / LARGE_BLOCK_PAGE_SIZE);
    if (viewMode === 'errors' && errorGlyphs.length > ERROR_VIEW_PAGE_SIZE) return Math.ceil(errorGlyphs.length / ERROR_VIEW_PAGE_SIZE);
    return 1;
  }, [viewMode, paginatedBlocks, activeBlock, errorGlyphs]);

  const page = Math.min(Math.max(1, currentPage), Math.max(1, totalPages));

  /** Glyphs in the order the page shows them; the ones it doesn't show now come last. */
  const inScreenOrder = (list) => {
    const place = new Map(screenOrder.map((g, i) => [g.index, i]));
    return [...list].sort((a, b) => (place.get(a.index) ?? Infinity) - (place.get(b.index) ?? Infinity) || a.index - b.index);
  };
  // What the sprite sheet and icon pack export: the selection, else the search results, else every glyph in the list
  const exportScope = selectedIndices.size > 0 ? 'selected' : (searchTerm.trim() ? 'matching' : 'all');
  const exportPool = exportScope === 'selected' ? glyphs.filter(g => selectedIndices.has(g.index)) : exportScope === 'matching' ? filteredGlyphs : glyphs; // (in screen order once it is exported)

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
    // Glyphs of a folded block aren't on screen, so the keys, Select all and "this page" skip them
    if (viewMode === 'all') return (paginatedBlocks[page - 1] || []).filter(b => !collapsedBlocks.has(b.foldKey)).flatMap(b => b.glyphs);
    return [];
  }, [font, viewMode, errorGlyphs, activeBlock, paginatedBlocks, page, collapsedBlocks]);

  // Overrides hold only what was changed for a glyph; everything else follows the global settings
  // Each merged object is kept while its patch and the global settings stay the same, so
  // the memoised cards of the other glyphs don't redraw while one glyph is dragged
  const mergedCacheRef = useRef(new WeakMap()); // patch → { global, merged }
  const glyphSettings = useMemo(() => {
    const out = {};
    Object.entries(overrides).forEach(([i, patch]) => {
      const hit = mergedCacheRef.current.get(patch);
      if (hit && hit.global === globalSettings) { out[i] = hit.merged; return; }
      const merged = { ...globalSettings, ...patch };
      mergedCacheRef.current.set(patch, { global: globalSettings, merged });
      out[i] = merged;
    });
    return out;
  }, [overrides, globalSettings]);
  const getSettingsForGlyph = useCallback((idx) => glyphSettings[idx] || globalSettings, [glyphSettings, globalSettings]);
  /** Whether a glyph was moved on its own (then its card offers Reset Position). */
  const hasOwnPosition = useCallback((idx) => isMovedOnItsOwn(overrides[idx], globalSettings), [overrides, globalSettings]);

  // Latest values for stable callbacks (used by memoised glyph cards and async code)
  const latestRef = useRef({});
  useLayoutEffect(() => {
    // (navGlyphs is set further down, after the loading screen has returned: read it only once data is in)
    latestRef.current = { globalSettings, overrides, glyphs, visibleGlyphs, navGlyphs: unicodeData ? navGlyphs : [], lastSelectedIndex, fontCount: fontList.length, activeFontIndex };
  });

  // ---------------------------------------------------------------------------
  // History
  // ---------------------------------------------------------------------------

  const saveToHistory = useCallback((newGlobal, newOverrides) => {
    setHistory(h => {
      const current = h.stack[h.index];
      // choosing what is on already is no step: it would throw away the steps that can be redone
      if (current && isStep(current, newGlobal, newOverrides)) return h;
      const stack = [...h.stack.slice(0, h.index + 1), { globalSettings: newGlobal, overrides: newOverrides }].slice(-HISTORY_LIMIT);
      return { stack, index: stack.length - 1 };
    });
  }, []);

  /** Start a fresh history (overrides are per glyph index, so they never carry over to another font). */
  const resetHistory = useCallback((newGlobal, startOverrides = NO_OVERRIDES) => {
    setHistory({ stack: [{ globalSettings: newGlobal, overrides: startOverrides }], index: 0 });
  }, []);

  // Each font keeps its own per-glyph adjustments while another font is shown (font id → overrides)
  const overridesByFontRef = useRef(new Map());
  // Bumped when those change while their fonts are hidden, so the edits kept on this device are saved again
  const [keptFontsVersion, setKeptFontsVersion] = useState(0);
  /** The shared positioning changed: the moves kept for the hidden fonts shift with it (see applyPositioning). */
  const shiftKeptFonts = (from, to) => {
    if (!from || !to || from === to) return;
    let changed = false;
    overridesByFontRef.current.forEach((kept, id) => {
      const shifted = applyPositioning({ global: { positioning: from, translateY: 0 }, overrides: kept, mode: to }).overrides;
      if (shifted !== kept) { overridesByFontRef.current.set(id, shifted); changed = true; }
    });
    if (changed) setKeptFontsVersion(v => v + 1);
  };

  const restoreHistory = (index, stack = history.stack) => {
    const entry = stack[index];
    if (!entry) return;
    shiftKeptFonts(latestRef.current.globalSettings?.positioning, entry.globalSettings.positioning);
    setGlobalSettings(entry.globalSettings);
    setOverrides(entry.overrides);
    latestRef.current = { ...latestRef.current, globalSettings: entry.globalSettings, overrides: entry.overrides };
    setHistory({ stack, index });
  };
  /** A change not yet in the history (a colour picker still open, a field still being typed in). */
  const pendingChange = () => {
    const cur = history.stack[history.index];
    return cur && !isStep(cur, globalSettings, overrides) ? { globalSettings, overrides } : null;
  };
  // The last removal of glyphs, while nothing else was changed after it
  const currentEntryRef = useRef(null);
  useEffect(() => { currentEntryRef.current = history.stack[history.index]; });
  const removalToUndo = lastRemoval && lastRemoval.fontId === activeFont?.id && lastRemoval.entry === history.stack[history.index] && !pendingChange()
    && activeFont.removed?.some(g => lastRemoval.back.has(g.index)) ? lastRemoval : null;
  const canUndo = history.index > 0 || !!pendingChange() || !!removalToUndo;
  // Only while the history is where the glyphs were put back (a later change is what Redo should bring back)
  const removalToRedo = lastPutBack && lastPutBack.fontId === activeFont?.id && lastPutBack.entry === history.stack[history.index] && !pendingChange()
    && activeFont.glyphs.some(g => lastPutBack.back.has(g.index)) ? lastPutBack : null;
  const canRedo = history.index < history.stack.length - 1 || !!removalToRedo;
  const handleUndo = () => {
    if (removalToUndo) {
      toast.dismiss(removalToUndo.toastId);
      putBackGlyphs(removalToUndo.fontId, removalToUndo.back);
      setLastRemoval(null);
      setLastPutBack(removalToUndo);
      toast.success(`Put back ${plural(removalToUndo.back.size, 'glyph')}.`);
      return;
    }
    const pending = pendingChange();
    if (pending) {
      // Undo that change first, and keep it so that redo can bring it back
      const stack = [...history.stack.slice(0, history.index + 1), pending].slice(-HISTORY_LIMIT);
      setLastPutBack(null); // that change came after the put-back glyphs, so Redo brings it back first
      restoreHistory(stack.length - 2, stack);
      return;
    }
    if (canUndo) restoreHistory(history.index - 1);
  };
  const handleRedo = () => {
    if (removalToRedo) {
      setLastPutBack(null);
      executeDeleteGlyphs(removalToRedo.back);
      return;
    }
    if (canRedo) restoreHistory(history.index + 1);
  };

  const commitSettingChange = useCallback(() => {
    const { globalSettings: g, overrides: o } = latestRef.current;
    saveToHistory(g, o);
  }, [saveToHistory]);

  const handleReset = () => {
    setConfirmState({
      isOpen: true, title: 'Reset settings', message: 'Reset the glyph settings (shared by all open fonts) and the per-glyph changes in this font to their defaults? Other open fonts keep their per-glyph changes. Undo brings these back until another font is shown.', confirmText: 'Reset', isDangerous: true,
      onConfirm: () => {
        shiftKeptFonts(globalSettings.positioning, DEFAULT_SETTINGS.positioning);
        setGlobalSettings(DEFAULT_SETTINGS);
        setOverrides(NO_OVERRIDES);
        saveToHistory(DEFAULT_SETTINGS, NO_OVERRIDES);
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
    // The overlay's colour and opacity belong to the whole font, never to the selected glyphs
    const fontWide = Object.keys(patch).filter(k => FONT_WIDE_SETTINGS.includes(k));
    if (fontWide.length) {
      newGlobal = { ...g, ...Object.fromEntries(fontWide.map(k => [k, patch[k]])) };
      setGlobalSettings(newGlobal);
      patch = Object.fromEntries(Object.entries(patch).filter(([k]) => !fontWide.includes(k)));
      if (Object.keys(patch).length === 0) {
        latestRef.current = { ...latestRef.current, globalSettings: newGlobal };
        if (commit) saveToHistory(newGlobal, o);
        return;
      }
    }
    // A new positioning keeps every move (see applyPositioning); the rest of the patch applies as usual
    if ('positioning' in patch && !('translateY' in patch)) {
      const moved = applyPositioning({ global: newGlobal, overrides: o, indices: selectedIndices.size > 0 ? [...selectedIndices] : null, mode: patch.positioning });
      const rest = Object.fromEntries(Object.entries(patch).filter(([k]) => k !== 'positioning'));
      newGlobal = moved.global;
      newOverrides = moved.overrides;
      // The shared positioning is every open font's: the moves kept for the other fonts shift with it
      if (selectedIndices.size === 0) shiftKeptFonts(g.positioning, patch.positioning);
      if (selectedIndices.size > 0) selectedIndices.forEach(i => { newOverrides[i] = { ...newOverrides[i], ...rest }; });
      else newGlobal = { ...newGlobal, ...rest };
      if (newGlobal !== g) setGlobalSettings(newGlobal);
      if (newOverrides !== o) setOverrides(newOverrides);
      latestRef.current = { ...latestRef.current, globalSettings: newGlobal, overrides: newOverrides };
      if (commit) saveToHistory(newGlobal, newOverrides);
      return;
    }
    if (selectedIndices.size > 0) {
      newOverrides = { ...o };
      // A move typed for the selection counts like a drag: Reset Position undoes it. The offset
      // that comes with a positioning is not a move, so Reset keeps it.
      const typedMove = ['translateX', 'translateY'].filter(k => k in patch);
      const isMove = typedMove.length > 0 && !('positioning' in patch);
      selectedIndices.forEach(i => {
        const prev = o[i] || {};
        const typed = typedMove;
        newOverrides[i] = { ...prev, ...patch };
        if (isMove) {
          if (!prev.dragFrom) newOverrides[i].dragFrom = { translateX: prev.translateX, translateY: prev.translateY };
        } else if (prev.dragFrom && typed.length) {
          newOverrides[i].dragFrom = { ...prev.dragFrom, ...Object.fromEntries(typed.map(k => [k, patch[k]])) };
        }
      });
      setOverrides(newOverrides);
    } else {
      newGlobal = { ...newGlobal, ...patch };
      setGlobalSettings(newGlobal);
    }
    latestRef.current = { ...latestRef.current, globalSettings: newGlobal, overrides: newOverrides };
    if (commit) saveToHistory(newGlobal, newOverrides);
  }, [selectedIndices, saveToHistory]);

  /** Move one glyph by dragging; tx = null undoes its drag (Reset Position). */
  const handleUpdateGlyphPos = useCallback((idx, tx, ty) => {
    const { globalSettings: g, overrides: o, glyphs: currentGlyphs } = latestRef.current;
    // tx = null: back to where the glyph was before it was dragged
    const patch = tx === null ? resetGlyphPatch(o[idx]) : dragGlyphPatch(o[idx], tx, ty);
    const next = { ...o };
    if (Object.keys(patch).length) next[idx] = patch; else delete next[idx];
    const updated = { ...g, ...patch };
    latestRef.current = { ...latestRef.current, overrides: next };
    setOverrides(next);
    if (pointerHeldRef.current) setHeldGlyph(h => h ?? { index: idx, clipping: errorIndicesRef.current.has(idx) });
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

  const handleDragEnd = useCallback(() => { setHeldGlyph(null); commitSettingChange(); }, [commitSettingChange]);

  const performAutoFit = () => {
    const targets = selectedIndices.size > 0 ? glyphs.filter(g => selectedIndices.has(g.index)) : visibleGlyphs;
    if (targets.length === 0) { toast('There are no glyphs showing here to fit.'); return; }
    const next = { ...overrides };
    let fitted = 0;
    targets.forEach(g => {
      if (!hasOutline(g)) return;
      const scale = fillScale(g, getSettingsForGlyph(g.index));
      if (scale === null) return;
      next[g.index] = { ...next[g.index], scale, translateX: 0, translateY: 0, positioning: 'center' };
      delete next[g.index].dragFrom; // centred now: nothing to reset
      fitted++;
    });
    if (fitted === 0) { toast('None of these glyphs have an outline to fit.'); return; }
    setOverrides(next);
    saveToHistory(globalSettings, next);
    toast.success(`Auto-fitted ${plural(fitted, 'glyph')}${selectedIndices.size > 0 ? '' : ' on this page'}.`);
  };

  const handleAutoCanvasResize = (mode) => {
    if (!font) return;
    const targets = selectedIndices.size > 0 ? glyphs.filter(g => selectedIndices.has(g.index)) : glyphs;
    if (targets.length === 0) return;

    // Work from the canvas in use: its shorter side sets the glyph size, so keep that side
    // and grow the canvas around it (a 512 x 512 canvas stays big)
    const st = selectedIndices.size > 0 ? getSettingsForGlyph(targets[0].index) : globalSettings;
    const base = Math.min(st.canvasWidth, st.canvasHeight);
    const pad = Math.max(0, Math.min(99, st.padding)) / 100;
    const emPx = base * (1 - pad) * st.scale; // one em on the canvas, in pixels
    const sizeFor = (units) => Math.min(4096, Math.max(base, Math.ceil((units / font.unitsPerEm) * emPx + base * pad)));

    let newWidth = st.canvasWidth;
    let newHeight = st.canvasHeight;
    if (mode === 'max') {
      let maxW = 0, maxH = 0;
      targets.forEach(g => {
        if (!hasOutline(g)) return;
        const { w, h } = turnedSize(g, getSettingsForGlyph(g.index));
        if (Number.isFinite(w)) maxW = Math.max(maxW, w);
        if (Number.isFinite(h)) maxH = Math.max(maxH, h);
      });
      if (maxW === 0 && maxH === 0) { toast('None of these glyphs have an outline to measure.'); return; }
      // …and room for where the glyphs sit, and for their strokes. Glyphs with a canvas of their own keep it.
      const shared = selectedIndices.size > 0 ? targets : targets.filter(g => !overrides[g.index] || !('canvasWidth' in overrides[g.index] || 'canvasHeight' in overrides[g.index]));
      const room = roomyCanvas(shared.map(g => ({ g, settings: getSettingsForGlyph(g.index) })), sizeFor(maxW), sizeFor(maxH));
      newWidth = room.width;
      newHeight = room.height;
    } else if (mode === 'metrics') {
      // Only the height changes: room for everything from the descender to the ascender
      newHeight = sizeFor(font.ascender - font.descender);
    }
    // Selected glyphs can each have a canvas of their own: all of them must already have this one
    const canvasOf = (i) => { const s = getSettingsForGlyph(i); return [s.canvasWidth, s.canvasHeight]; };
    const alreadyThere = ([w, h]) => w === newWidth && h === newHeight;
    if (selectedIndices.size > 0 ? targets.every(g => alreadyThere(canvasOf(g.index))) : alreadyThere([st.canvasWidth, st.canvasHeight])) { toast('The canvas already has room for this.'); return; }

    // The glyph size follows the canvas's shorter side: when that side grows too, scale down to match,
    // or the glyphs would grow with the canvas and clip again
    const grow = Math.min(newWidth, newHeight) / base;
    if (grow <= 1 && selectedIndices.size === 0) {
      updateSettings({ canvasWidth: newWidth, canvasHeight: newHeight }, true);
      toast.success(`Canvas set to ${newWidth} × ${newHeight}.`);
      return;
    }
    // Every glyph keeps its own scale, made smaller by how much its own canvas's shorter side grows
    const size = { canvasWidth: newWidth, canvasHeight: newHeight };
    let nextGlobal = globalSettings;
    const next = { ...overrides };
    let shrunk = grow > 1;
    if (selectedIndices.size > 0) {
      shrunk = false;
      targets.forEach(g => {
        const s = getSettingsForGlyph(g.index);
        const by = Math.min(newWidth, newHeight) / Math.min(s.canvasWidth, s.canvasHeight);
        // Only a glyph whose canvas grows gets a scale of its own; the rest keep following the shared one
        next[g.index] = { ...next[g.index], ...size, ...(by > 1 ? { scale: onCanvas(s, newWidth, newHeight).scale } : {}) };
        if (by > 1) shrunk = true;
      });
    } else {
      nextGlobal = { ...globalSettings, ...size, scale: onCanvas(globalSettings, newWidth, newHeight).scale };
      // A glyph with a scale of its own on the shared canvas grows with it too
      Object.entries(overrides).forEach(([i, o]) => {
        if (o && 'scale' in o && !('canvasWidth' in o) && !('canvasHeight' in o)) next[i] = { ...o, scale: onCanvas({ ...globalSettings, scale: o.scale }, newWidth, newHeight).scale };
      });
      setGlobalSettings(nextGlobal);
    }
    setOverrides(next);
    latestRef.current = { ...latestRef.current, globalSettings: nextGlobal, overrides: next };
    saveToHistory(nextGlobal, next);
    toast.success(`Canvas set to ${newWidth} × ${newHeight}${shrunk ? ', with the scale made smaller to keep the glyph size' : ''}.`);
  };

  // ---------------------------------------------------------------------------
  // Clipping scan (debounced, chunked, cancellable)
  // ---------------------------------------------------------------------------

  // Only the size, position and canvas of a glyph decide whether it is clipped, not its colours,
  // so a colour change doesn't start a new scan
  // (kept per settings object, which stays the same while a glyph isn't changed: with thousands of
  // adjusted glyphs, dragging one must not write them all out again)
  const geometryOfRef = useRef(new WeakMap());
  const geometryKey = useMemo(() => {
    const pick = (st) => {
      let key = geometryOfRef.current.get(st);
      if (key === undefined) { key = GEOMETRY_KEYS.map(k => st[k]).join(','); geometryOfRef.current.set(st, key); }
      return key;
    };
    return pick(globalSettings) + '|' + Object.entries(glyphSettings).map(([i, st]) => `${i}:${pick(st)}`).join(';');
  }, [globalSettings, glyphSettings]);
  const [damaged, setDamaged] = useState(0); // glyphs of the shown font whose outlines can't be read
  const damageTold = useRef(new WeakSet());
  const scanSettingsRef = useRef({ globalSettings, overrides });
  scanSettingsRef.current = { globalSettings, overrides };
  useEffect(() => {
    if (!font || glyphs.length === 0) return undefined;
    const { globalSettings, overrides } = scanSettingsRef.current;
    const scanId = ++scanIdRef.current;
    let timer = setTimeout(() => {
      const found = new Set();
      let i = 0;
      // Every outline has been read now, so the ones that can't be are known: say so once for each font
      const noteDamage = () => {
        const bad = glyphs.filter(isDamagedGlyph);
        setDamaged(bad.length);
        if (!bad.length || damageTold.current.has(font)) return;
        damageTold.current.add(font);
        toast(`${plural(bad.length, 'glyph')} of this font ${bad.length === 1 ? 'is' : 'are'} damaged in the file and shown empty: ${bad.slice(0, 8).map(g => (hasUnicode(g) && g.unicode > 32 ? String.fromCodePoint(g.unicode) : g.name || `glyph ${g.index}`)).join(' ')}${bad.length > 8 ? ' …' : ''}`, { icon: '⚠️', duration: 9000, id: 'damaged' });
      };
      let told = performance.now();
      const step = () => {
        if (scanIdRef.current !== scanId) return;
        const from = performance.now(); // a few milliseconds at a time: an outline that is not read yet is read here
        for (; i < glyphs.length && performance.now() - from < SCAN_SLICE_MS; i++) {
          const g = glyphs[i];
          if (isGlyphClipping(g, overrides[g.index] ? { ...globalSettings, ...overrides[g.index] } : globalSettings)) found.add(g.index);
        }
        if (i < glyphs.length) {
          if (performance.now() - told > 250) { told = performance.now(); setScanProgress(Math.round((i / glyphs.length) * 100)); }
          timer = setTimeout(step, 0);
        } else {
          setErrorIndices(found);
          setIsScanning(false);
          noteDamage();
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
  }, [font, glyphs, geometryKey]);

  // ---------------------------------------------------------------------------
  // Clipping view session
  // ---------------------------------------------------------------------------

  const activeFontId = activeFont?.id ?? null;
  const inClipView = viewMode === 'errors' && activeFontId !== null;
  const errorIndicesRef = useRef(errorIndices);
  errorIndicesRef.current = errorIndices;
  const selectedRef = useRef(selectedIndices);
  selectedRef.current = selectedIndices;

  // Each visit to the view starts a new session; earlier fixes stay hidden until asked for
  useEffect(() => {
    setClipSession(inClipView ? startClipSession(activeFontId, errorIndicesRef.current) : null);
    setShowEarlierFixes(false);
    setShowAllFixed(false);
  }, [inClipView, activeFontId, activeFontKey]);

  // A glyph that stops clipping leaves the selection, so the next change only touches the ones
  // still cut off. While a slider or a glyph is held that waits until it is let go: emptying the
  // selection mid-drag would turn the rest of the drag into a change for every glyph.
  // The same while a setting's field has the keyboard (a typed value, arrow-key nudges).
  const pointerHeldRef = useRef(false);
  const keyEditRef = useRef(false);
  const pendingDeselectRef = useRef([]);
  const deselectFixed = useCallback((indices, checkNow = false) => {
    let done = indices.filter(i => selectedRef.current.has(i));
    if (checkNow) {
      // Let go: check against the settings as they are now (the scan may not have run yet)
      const { globalSettings: g, overrides: o, glyphs: list } = latestRef.current;
      const byIndex = new Map((list || []).map(x => [x.index, x]));
      done = done.filter(i => {
        const glyph = byIndex.get(i);
        return glyph && !isGlyphClipping(glyph, o[i] ? { ...g, ...o[i] } : g);
      });
    }
    if (done.length === 0) return;
    setSelectedIndices(prev => withoutIndices(prev, done));
    // Not followed down to "Fixed this time": the page stays on the glyphs still to fix
    setFocusedGlyphIndex(f => (done.includes(f) ? null : f));
    setLastSelectedIndex(l => (done.includes(l) ? null : l));
    if (errorIndicesRef.current.size > 0) toast(`${plural(done.length, 'fixed glyph')} moved down to "Fixed this time" and deselected.`, { id: 'clip-fixed', icon: '✓' });
  }, []);
  useEffect(() => {
    const flush = () => {
      const pending = pendingDeselectRef.current;
      if (pending.length === 0) return;
      pendingDeselectRef.current = [];
      deselectFixed(pending, true);
    };
    const down = () => { pointerHeldRef.current = true; keyEditRef.current = false; };
    const up = () => { pointerHeldRef.current = false; setHeldGlyph(null); if (!editingSetting()) flush(); };
    const key = (e) => { if (e.key !== 'Tab' && e.target?.closest?.('aside')) keyEditRef.current = true; };
    // Typing a value or nudging with the arrow keys: wait until the field is left
    const left = () => { if (!pointerHeldRef.current) setTimeout(() => { if (!editingSetting(keyEditRef.current)) { keyEditRef.current = false; flush(); } }, 0); };
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('pointerup', up, true);
    // Leaving the window mid-drag may never send the pointerup
    const blur = () => { if (pointerHeldRef.current) up(); };
    window.addEventListener('blur', blur);
    window.addEventListener('pointercancel', up, true);
    // The button came up where no pointerup reached us (a context menu, another window)
    const move = (e) => { if (pointerHeldRef.current && e.pointerType !== 'touch' && e.buttons === 0) up(); };
    window.addEventListener('pointermove', move, true);
    window.addEventListener('focusout', left, true);
    window.addEventListener('keydown', key, true);
    return () => {
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('blur', blur);
      window.removeEventListener('pointercancel', up, true);
      window.removeEventListener('pointermove', move, true);
      window.removeEventListener('focusout', left, true);
    };
  }, [deselectFixed]);

  // Follow each scan: newly fixed glyphs move down, glyphs that clip again move back up
  useEffect(() => {
    if (!clipSession || clipSession.fontId !== activeFontId || heldGlyph) return; // after the drag
    const { session: advanced, newlyFixed: changed } = advanceClipSession(clipSession, errorIndices);
    if (advanced === clipSession) return;
    // A deleted glyph stops clipping too, but it wasn't fixed (and must not show as fixed if put back)
    const alive = new Set((latestRef.current.glyphs || []).map(g => g.index));
    const removed = new Set(changed.filter(i => !alive.has(i)));
    const session = removed.size ? { ...advanced, fixed: advanced.fixed.filter(i => !removed.has(i)) } : advanced;
    setClipSession(session);
    const newlyFixed = changed.filter(i => alive.has(i));
    if (newlyFixed.length === 0) return;
    setClipHistory(h => addToClipHistory(h, session.fontId, newlyFixed));
    if (errorIndices.size === 0) toast.success('All clipping glyphs are fixed.', { id: 'clip-all-fixed' });
    if (pointerHeldRef.current || editingSetting(keyEditRef.current)) pendingDeselectRef.current = [...pendingDeselectRef.current, ...newlyFixed];
    else deselectFixed(newlyFixed);
  }, [clipSession, errorIndices, activeFontId, deselectFixed, heldGlyph]);

  /** Shrink clipping glyphs (the selected ones, or all) just enough to fit; position stays. */
  // Fix the clipping glyphs (the selected ones, or all) in one step: shrink them to fit, or move them
  // back inside at their size. Undo brings them back.
  const fixClipping = (kind) => {
    const pool = glyphs.filter(g => errorIndices.has(g.index));
    const chosen = pool.filter(g => selectedIndices.has(g.index));
    if (selectedIndices.size > 0 && chosen.length === 0) { toast('None of the selected glyphs is cut off. Clear the selection to fix all the clipping glyphs.'); return; }
    const targets = chosen.length > 0 ? chosen : pool;
    if (targets.length === 0) return;
    const next = { ...overrides };
    let fixed = 0;
    let stuck = 0;
    targets.forEach(g => {
      const st = getSettingsForGlyph(g.index);
      if (kind === 'shrink') {
        const scale = fitScale(g, st);
        if (scale === null) { stuck++; return; }
        if (scale === st.scale) return;
        next[g.index] = { ...next[g.index], scale };
      } else {
        const move = moveInside(g, st);
        if (move === null) { stuck++; return; }
        if (move.translateX === st.translateX && move.translateY === st.translateY) return;
        next[g.index] = { ...next[g.index], ...move };
      }
      fixed++;
    });
    if (fixed > 0) {
      setOverrides(next);
      saveToHistory(globalSettings, next);
    }
    const done = kind === 'shrink' ? `Shrank ${plural(fixed, 'glyph')}` : `Moved ${plural(fixed, 'glyph')} inside`;
    if (stuck > 0) {
      const why = kind === 'shrink'
        ? `${stuck} still won't fit at any size: move ${stuck > 1 ? 'them' : 'it'} or enlarge the canvas.`
        : `${stuck} ${stuck > 1 ? 'are' : 'is'} too big for the canvas to fit by moving: try Shrink to fit.`;
      toast(`${fixed > 0 ? `${done}. ` : ''}${why}`, { icon: '⚠️', duration: 6000 });
    } else if (fixed > 0) {
      toast.success(`${done}${kind === 'shrink' ? ' to fit' : ''}.`);
    }
  };

  // ---------------------------------------------------------------------------
  // Fonts: loading, switching, removing
  // ---------------------------------------------------------------------------

  const resetGlyphState = () => {
    setSelectedIndices(new Set());
    setLastSelectedIndex(null);
    setFocusedGlyphIndex(null);
    setInspectIndex(null);
    setHeldGlyph(null);
    setErrorIndices(new Set());
    setDamaged(0);
    setActiveBlockName(null);
    setCurrentPage(1);
    setCollapsedBlocks(new Set()); // block names repeat across fonts; a fold belongs to the font it was made in
    // Tool views (overview, kerning, specimen, compare, tester) follow the new font; glyph filters start over
    setViewMode(v => (TOOL_VIEWS.includes(v) ? v : 'all'));
  };

  // The open fonts as of now; set at once when fonts are added, so a load that ran meanwhile sees them
  const fontListRef = useRef(fontList);
  fontListRef.current = fontList;
  // Overlapping loads (a drop while fonts are still loading) each keep the overlay up until all are done
  const busyCountRef = useRef(0);
  const startBusy = () => { busyCountRef.current += 1; setIsBusy(true); };
  const endBusy = () => { busyCountRef.current = Math.max(0, busyCountRef.current - 1); if (busyCountRef.current === 0) setIsBusy(false); };
  // Loads run one after another, so each one sees the fonts the one before added
  const loadQueueRef = useRef(Promise.resolve());
  // Files dropped on the loading screen, opened once the Unicode data is in
  const earlyDropRef = useRef([]);
  const [earlyDrop, setEarlyDrop] = useState(0);
  useEffect(() => {
    if (!unicodeData || earlyDropRef.current.length === 0) return;
    const files = earlyDropRef.current;
    earlyDropRef.current = [];
    setEarlyDrop(0);
    processFiles(files);
  }, [unicodeData]); // eslint-disable-line react-hooks/exhaustive-deps
  const processFiles = (fileList, task = null) => { // (`task`: what they are opened for, see doTask)
    const files = Array.from(fileList || []);
    if (!unicodeData) { toast('Still loading, please try again in a moment.'); return Promise.resolve(); }
    if (files.length === 0) return Promise.resolve();
    startBusy();
    const run = loadQueueRef.current.then(() => loadFiles(files, task))
      .catch((err) => { console.error(err); toast.error(`Could not open ${files.length === 1 ? files[0].name : 'the fonts'}: ${err?.message || err}`); }).finally(endBusy);
    loadQueueRef.current = run;
    return run;
  };
  // Edits kept on this device for fonts the user closed here: forgotten, as the remove dialog says
  const closedEditKeysRef = useRef(new Set());
  const syncedEditsRef = useRef(new Map()); // font id → its edits as this tab last read or wrote them (another tab may store its own since)
  /** Bring back a font's stored adjustments, clipping fixes, removed glyphs and axis positions. */
  const applyStoredEdits = (fonts, edits) => {
    fonts.forEach(f => syncedEditsRef.current.set(f.id, edits.get(fontEditsKey(f)) || {}));
    const { overrides: kept, fixes, axes } = takeStoredEdits(fonts, edits, latestRef.current.globalSettings?.positioning);
    fonts.map(olderEditsKey).filter(Boolean).forEach(key => closedEditKeysRef.current.add(key)); // from now on kept under the new key
    kept.forEach(([id, o]) => overridesByFontRef.current.set(id, o));
    if (fixes.length) setClipHistory(h => { const next = new Map(h); fixes.forEach(([id, set]) => next.set(id, set)); return next; });
    // (positions kept by an older version carry rounding noise: 10.5000076 for 10.5)
    const tidy = (coords) => Object.fromEntries(Object.entries(coords).map(([tag, v]) => [tag, Math.round(v * 10000) / 10000]));
    if (axes.length) setVariationsByFont(v => ({ ...v, ...Object.fromEntries(axes.map(([id, coords]) => [id, tidy(coords)])) }));
  };
  const openIndexOf = (f) => fontListRef.current.findIndex(o => o.fileName === f.fileName && o.fileSize === f.fileSize && o.sourceFormat === f.sourceFormat && !o.projectId);
  /**
   * A newer version of an open font takes its place and its id, so the pages that chose this font (Compare,
   * the Type Tester's layers, Join two fonts…) keep it. What was set for the font (adjustments, removed
   * glyphs, clipping fixes, axis positions, the selection) follows the glyphs to their new numbers.
   */
  const replaceFont = (at, entry) => {
    const old = fontListRef.current[at];
    entry.id = old.id;
    entry.rev = (old.rev || 0) + 1;
    syncedEditsRef.current.delete(old.id); // its glyphs have other numbers now
    if (fontEditsKey(entry) !== fontEditsKey(old)) closedEditKeysRef.current.add(fontEditsKey(old)); // (a build of another size) nothing opens the old one any more
    const to = matchGlyphs([...old.glyphs, ...(old.removed || [])], entry.glyphs);
    const moved = (indices) => renumbered(indices, to);
    if (lastRemovalRef.current?.fontId === old.id) lastRemovalRef.current = { ...lastRemovalRef.current, back: moved(lastRemovalRef.current.back) };
    const movedOne = (i) => (i === null ? null : to.get(i) ?? null);
    const gone = moved((old.removed || []).map(g => g.index));
    if (gone.size) {
      entry.removed = entry.glyphs.filter(g => gone.has(g.index));
      entry.glyphs = entry.glyphs.filter(g => !gone.has(g.index));
    }
    const isActive = at === latestRef.current.activeFontIndex;
    const kept = (isActive ? latestRef.current.overrides : overridesByFontRef.current.get(old.id)) || {};
    const nextKept = Object.fromEntries(Object.entries(kept).filter(([i]) => to.has(Number(i))).map(([i, o]) => [to.get(Number(i)), o]));
    const nextOverrides = Object.keys(nextKept).length ? nextKept : NO_OVERRIDES;
    overridesByFontRef.current.delete(old.id);
    if (nextOverrides !== NO_OVERRIDES) overridesByFontRef.current.set(entry.id, nextOverrides);
    setClipHistory(h => {
      if (!h.has(old.id)) return h;
      const next = new Map(h);
      next.set(entry.id, moved(h.get(old.id)));
      return next;
    });
    const axes = getVariationAxes(entry.fontObj);
    setVariationsByFont(v => {
      if (!v[old.id]) return v;
      const { [old.id]: coords, ...rest } = v;
      if (!axes.length) return rest;
      return { ...rest, [entry.id]: Object.fromEntries(axes.map(a => [a.tag, Math.min(a.maxValue, Math.max(a.minValue, coords[a.tag] ?? a.defaultValue))])) };
    });
    fontListRef.current = fontListRef.current.map((f, i) => (i === at ? entry : f));
    setFontList(fontListRef.current);
    if (!isActive) return;
    setOverrides(nextOverrides);
    latestRef.current = { ...latestRef.current, overrides: nextOverrides };
    resetHistory(latestRef.current.globalSettings, nextOverrides);
    setSelectedIndices(moved);
    setLastSelectedIndex(movedOne);
    setFocusedGlyphIndex(movedOne);
    setInspectIndex(movedOne);
    setHeldGlyph(null);
    setErrorIndices(moved); // until the new outlines have been checked
  };
  const loadFiles = async (files, task) => {
    const newFonts = [];
    let alreadyOpen = null; // the id of a chosen font that is open already
    for (const file of files) {
      const ext = fileExtension(file.name);
      if (PROJECT_EXTENSIONS.includes(ext)) {
        toast((t) => (
          <span className="flex items-center gap-3">
            <span>{file.name} is not a font file. Font projects (.gsx, .glyphs, UFO in a ZIP) are opened in the Studio.</span>
            <button type="button" onClick={() => { toast.dismiss(t.id); goToView('lab'); }} className="shrink-0 px-2.5 py-1 rounded-md bg-brand-600 text-onpress text-xs font-semibold hover:bg-press/85">Go to the Studio</button>
          </span>
        ), { id: 'project-file', duration: 9000 });
        continue;
      }
      if (!SUPPORTED_FONT_EXTENSIONS.includes(ext)) { toast.error(`${file.name} is not a font. Open TTF, OTF, WOFF, WOFF2 or TTC files.`, { duration: 6000 }); continue; }
      // Checked per face, so one face closed from a collection can be opened again. The bytes decide:
      // a font exported again with only points moved often keeps its name and size
      const isLoaded = ({ sourceFormat, buffer }) => {
        const key = { fileName: file.name, fileSize: file.size, sourceFormat };
        return newFonts.some(f => f.fileName === file.name && f.fileSize === file.size && f.sourceFormat === sourceFormat)
          || sameBytes(fontListRef.current[openIndexOf(key)]?.buffer, buffer);
      };
      try {
        const faces = await decodeFontFile(await file.arrayBuffer(), ext);
        if (faces.length === 0) throw new Error('the collection holds no fonts');
        if (faces.every(isLoaded)) {
          alreadyOpen ??= fontListRef.current[openIndexOf({ fileName: file.name, fileSize: file.size, sourceFormat: faces[0].sourceFormat })]?.id ?? null;
          toast(`${file.name} is already open.`, { icon: 'ℹ️' });
          continue;
        }
        for (let i = 0; i < faces.length; i++) {
          if (isLoaded(faces[i])) continue;
          try {
            newFonts.push(await parseFontFile({ ...faces[i], fileName: file.name, fileSize: file.size }, nextFontIdRef.current++, unicodeData.names));
          } catch (err) {
            if (faces.length === 1) throw err;
            console.error('Failed to parse face', i, err);
            toast.error(`${file.name}: face ${i + 1} could not be read.`);
          }
          await yieldToBrowser();
        }
        continue;
      } catch (err) {
        console.error('Failed to parse', file.name, err);
        // A TypeError or RangeError comes from inside the font parser and means nothing to the user
        const reason = err instanceof TypeError || err instanceof RangeError || !err?.message ? 'the file is damaged or a required table is missing' : err.message;
        toast.error(`Failed to load ${file.name}: ${reason}`);
      }
      await yieldToBrowser();
    }

    // The fonts restored from last time may have arrived while these were being read
    const fresh = newFonts.filter(f => openIndexOf(f) < 0);
    const newer = newFonts.filter(f => openIndexOf(f) >= 0 && !sameBytes(fontListRef.current[openIndexOf(f)].buffer, f.buffer));
    const already = newFonts.length - fresh.length - newer.length;
    // What was opened by hand is what the person wants to see: the first new font, else a changed one, else the one open already
    const newerId = newer.length ? fontListRef.current[openIndexOf(newer[0])].id : null;
    const show = () => {
      const wanted = fresh.length ? fresh[0].id : newerId ?? alreadyOpen; const at = fontListRef.current.findIndex(f => f.id === wanted);
      if (fresh.length) setSearchInput(''); // what was looked for in the last font would hide most of this one
      if (at >= 0) { showFont(at); if (!task) setHomeOpen(false); setOpenedByHand({ task }); }
    };
    if (already > 0) toast(`${already === 1 ? 'A font was' : 'Some fonts were'} already open.`, { icon: 'ℹ️' });
    newer.forEach(f => replaceFont(openIndexOf(f), f));
    if (newer.length) toast.success(newer.length === 1 ? `${newer[0].fileName} was changed since it was opened: the new version is shown.` : `${newer.length} open fonts were replaced by their new versions.`);
    newFonts.length = 0;
    newFonts.push(...fresh);
    if (newFonts.length > 0) {
      const wasEmpty = fontListRef.current.length === 0;
      // A font opened again by hand gets the edits kept for it on this device
      newFonts.forEach(f => closedEditKeysRef.current.delete(fontEditsKey(f)));
      if (rememberFonts) applyStoredEdits(newFonts, loadFontEdits());
      fontListRef.current = [...fontListRef.current, ...newFonts];
      setFontList(prev => [...prev, ...newFonts]);
      if (wasEmpty) {
        const first = overridesByFontRef.current.get(newFonts[0].id) || NO_OVERRIDES;
        setActiveFontIndex(0);
        setOverrides(first);
        latestRef.current = { ...latestRef.current, overrides: first };
        resetHistory(latestRef.current.globalSettings, first);
        resetGlyphState();
      }
      toast.success(newFonts.length === 1 ? `Opened ${newFonts[0].name}.` : `Opened ${newFonts.length} fonts. ${newFonts[0].name} is shown.`);
    }
    show();
  };

  const lastLabFontRef = useRef(null);
  const [testerFontId, setTesterFontId] = useState(null); // the font the Studio opened the Type Tester for
  /**
   * A font built by the Font Lab joins the open fonts; a newer build of the same project
   * takes the place of the older one. Resolves with the new entry's id.
   */
  const addLabFont = async ({ buffer, fileName, projectId, name }) => {
    if (!unicodeData) throw new Error('still loading');
    const entry = await parseFontFile({ buffer, fileName, fileSize: buffer.byteLength, sourceFormat: 'ttf' }, nextFontIdRef.current++, unicodeData.names);
    entry.projectId = projectId;
    if (name) entry.name = name;
    const prev = fontListRef.current;
    const at = projectId ? prev.findIndex(f => f.projectId === projectId) : -1;
    if (at >= 0) { replaceFont(at, entry); lastLabFontRef.current = entry.id; return entry.id; }
    lastLabFontRef.current = entry.id;
    const next = [...prev, entry];
    fontListRef.current = next;
    setFontList(next);
    if (prev.length === 0) { setActiveFontIndex(0); resetHistory(latestRef.current.globalSettings, NO_OVERRIDES); resetGlyphState(); }
    return entry.id;
  };
  /** Compare a Lab font with the font it came from (opened again from the project if it was closed). */
  const compareLabFont = async ({ editedId, originalBuffer, originalName, sourceKey }) => {
    // (by its bytes: the open font of that name can be a newer version, which is not what the project began with)
    let original = fontListRef.current.find(f => !f.projectId && sameBytes(f.buffer, originalBuffer));
    if (!original && originalBuffer) {
      // The size and format of the file it was opened from, so that file counts as open and its kept edits match
      const [, size, format] = /\|(\d+)\|([^|]*)$/.exec(sourceKey || '') || [];
      const file = { fileName: originalName || 'original.ttf', fileSize: Number(size) || originalBuffer.byteLength, sourceFormat: format || 'ttf' };
      const fileName = originalFileName(file.fileName, name => openIndexOf({ ...file, fileName: name }) >= 0);
      original = await parseFontFile({ ...file, fileName, buffer: originalBuffer.slice(0) }, nextFontIdRef.current++, unicodeData.names);
      if (fileName !== file.fileName) original.name += ' (original)'; // the newer one has the same name
      closedEditKeysRef.current.delete(fontEditsKey(original));
      if (rememberFonts) applyStoredEdits([original], loadFontEdits());
      fontListRef.current = [...fontListRef.current, original];
      setFontList(fontListRef.current);
    }
    if (original) setComparePair({ a: original.id, b: editedId, at: Date.now() });
    goToView('compare');
  };

  // The pair asked for is only for that visit: coming back later, Compare shows its own choice
  useEffect(() => { if (viewMode !== 'compare') setComparePair(null); if (viewMode !== 'tester') setTesterFontId(null); }, [viewMode]);

  // A removed font's Type Tester faces are let go at once, even when the Type Tester is closed
  useEffect(() => { forgetClosedFonts(fontList.map(faceId)); }, [fontList]);

  // Fonts kept on this device: restore once at start-up, then keep the store in step
  const storeModuleRef = useRef(null); // the font store code, once loaded (needed at once when the page closes)
  const keepStoreRef = useRef(true); // false after a failed restore, until the user opens a font
  useEffect(() => {
    if (!unicodeData || fontsRestored) return;
    if (!rememberFonts) { setFontsRestored(true); return; }
    let cancelled = false;
    let setBusy = false;
    (async () => {
      try {
        const storeModule = await import('./utils/fontStore');
        storeModuleRef.current = storeModule;
        const { loadStoredFonts } = storeModule;
        const { fonts: stored, activeKey } = await loadStoredFonts();
        if (cancelled || stored.length === 0) return;
        if (pageOfLocation(window.location)) { startBusy(); setBusy = true; } // (the first page can be used meanwhile)
        const restored = [];
        const unreadable = [];
        for (const rec of stored) {
          try {
            const f = await parseFontFile({ buffer: rec.buffer, fileName: rec.fileName, fileSize: rec.fileSize, sourceFormat: rec.sourceFormat }, nextFontIdRef.current++, unicodeData.names);
            if (rec.projectId) f.projectId = rec.projectId; // built in the Studio: still that project's font
            restored.push(f);
          } catch (err) { console.warn('Stored font could not be read', rec.fileName, err); unreadable.push(rec.fileName); }
          await yieldToBrowser();
        }
        // A font dropped meanwhile (also on the loading screen) is what the user wants to see: let it open
        // first, so the remembered fonts join after it rather than taking its place
        await loadQueueRef.current;
        if (cancelled) return;
        if (unreadable.length) toast.error(`Could not reopen ${unreadable.join(', ')} from last time.`);
        if (restored.length === 0) { keepStoreRef.current = unreadable.length === 0; return; }
        const { fontKey } = await import('./utils/fontStore');
        // Each remembered font's own adjustments and clipping fixes come back with it
        const edits = loadFontEdits();
        const bringBackEdits = (fonts) => applyStoredEdits(fonts, edits);
        if (fontListRef.current.length > 0) {
          // Fonts opened while these were loading stay first; the remembered ones join after them
          const opened = new Set(fontListRef.current.map(fontKey));
          const builtAgain = new Set(fontListRef.current.map(f => f.projectId).filter(Boolean));
          const extra = restored.filter(f => !opened.has(fontKey(f)) && !builtAgain.has(f.projectId));
          bringBackEdits(extra);
          if (extra.length) { fontListRef.current = [...fontListRef.current, ...extra]; setFontList(prev => [...prev, ...extra]); }
          return;
        }
        bringBackEdits(restored);
        const activeIndex = Math.max(0, restored.findIndex(f => fontKey(f) === activeKey));
        const activeOverrides = overridesByFontRef.current.get(restored[activeIndex].id) || NO_OVERRIDES;
        fontListRef.current = restored;
        setFontList(restored);
        setActiveFontIndex(activeIndex);
        if (activeOverrides !== NO_OVERRIDES) {
          setOverrides(activeOverrides);
          latestRef.current = { ...latestRef.current, overrides: activeOverrides };
          resetHistory(latestRef.current.globalSettings, activeOverrides);
        }
      } catch (err) {
        console.warn('Could not restore fonts', err);
        // Keep what is stored: don't let the empty font list replace it
        keepStoreRef.current = false;
      } finally {
        // Always lift the busy overlay this run put up, even when it was cancelled
        if (setBusy) endBusy();
        if (!cancelled) setFontsRestored(true);
      }
    })();
    return () => { cancelled = true; };
  }, [unicodeData, fontsRestored, rememberFonts, resetHistory]);

  useEffect(() => {
    if (!fontsRestored) return undefined;
    // After a failed restore, wait until the user opens a font before writing over the store
    if (!keepStoreRef.current && rememberFonts && fontList.length === 0) return undefined;
    keepStoreRef.current = true;
    let started = false;
    let finished = false; // the page-close save is still needed while this one runs
    const save = async () => {
      if (started) return;
      started = true;
      try {
        const store = await import('./utils/fontStore');
        storeModuleRef.current = store;
        if (!rememberFonts) { await store.clearStoredFonts(); finished = true; return; }
        const active = fontList[activeFontIndex];
        await store.syncStoredFonts(fontList, active ? store.fontKey(active) : null);
        finished = true;
      } catch (err) {
        console.warn('Could not save fonts on this device', err);
        if (err?.name === 'StoreFullError') toast.error(`${err.message}. They will need to be opened again next time.`, { id: 'store-full' });
      }
    };
    const t = setTimeout(save, 600);
    // Closing or reloading the page right after a change still saves it (nothing can be waited for then)
    const saveNow = () => {
      if (finished || !storeModuleRef.current) return;
      finished = true;
      if (!rememberFonts) { storeModuleRef.current.clearStoredFontsNow(); return; }
      const active = fontList[activeFontIndex];
      storeModuleRef.current.saveStoredFontsNow(fontList, active ? storeModuleRef.current.fontKey(active) : null);
    };
    window.addEventListener('pagehide', saveNow);
    return () => { clearTimeout(t); window.removeEventListener('pagehide', saveNow); };
  }, [fontList, activeFontIndex, rememberFonts, fontsRestored]);

  // Each open font's per-glyph adjustments and clipping fixes are kept with it on this device
  const editsFullRef = useRef(false); // said once that they no longer fit
  useEffect(() => {
    if (!fontsRestored) return undefined;
    if (!rememberFonts) { clearFontEdits(); syncedEditsRef.current.clear(); return undefined; }
    // After a failed restore, keep what is stored until the user opens a font
    if (!keepStoreRef.current && fontList.length === 0) return undefined;
    let done = false;
    const save = () => {
      if (done) return;
      done = true;
      const activeId = fontList[activeFontIndex]?.id;
      const open = fontList.map(f => ({
        id: f.id,
        key: fontEditsKey(f),
        overrides: f.id === activeId ? overrides : overridesByFontRef.current.get(f.id),
        history: [...(clipHistory.get(f.id) || [])],
        removed: (f.removed || []).map(g => g.index),
        variations: isDefaultCoords(f.fontObj, variationsByFont[f.id]) ? undefined : variationsByFont[f.id],
        positioning: globalSettings.positioning,
      }));
      // Keep the edits of remembered fonts that aren't open (too big to store, or not readable this time)
      const openKeys = new Set(open.map(e => e.key));
      const stored = loadFontEdits();
      const others = [...stored].filter(([key]) => !openKeys.has(key) && !closedEditKeysRef.current.has(key)).map(([key, e]) => ({ key, ...e }));
      // A second tab may have the same fonts open: only what was changed in this one is written over
      const merged = open.map(e => ({ ...mergeFontEdits(e, syncedEditsRef.current.get(e.id), stored.get(e.key)), key: e.key }));
      const saved = saveFontEdits([...merged, ...others]);
      if (saved) { open.forEach(e => syncedEditsRef.current.set(e.id, e)); closedEditKeysRef.current.clear(); }
      const some = merged.some(e => Object.keys(e.overrides || {}).length || e.history?.length || e.removed?.length || e.variations);
      if (!saved && some && !editsFullRef.current) toast.error('Your latest glyph changes can’t be kept on this device: there is no room left, or the browser doesn’t allow it. They will be gone after a reload.', { id: 'edits-full', duration: 8000 });
      editsFullRef.current = !saved && some;
    };
    const t = setTimeout(save, 500);
    window.addEventListener('pagehide', save);
    return () => { clearTimeout(t); window.removeEventListener('pagehide', save); };
  }, [fontList, activeFontIndex, overrides, clipHistory, variationsByFont, rememberFonts, fontsRestored, keptFontsVersion, globalSettings.positioning]);

  /** Open fonts from a file field's event, or from a plain list of files (the Studio's start page). */
  const handleFileUpload = (e, task = null) => {
    if (!e?.target) { processFiles(e, task); return; }
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = ''; // allow re-selecting the same file
    e.target.blur(); // so the arrow keys go back to the glyph grid
    processFiles(files, task);
  };

  /** Make a font the one shown; the one before keeps its own adjustments. (Read from the refs: a load that took a while calls this too.) */
  const showFont = (index) => {
    const { activeFontIndex: at, overrides: current, globalSettings: shared } = latestRef.current;
    if (index === at) return;
    const kept = overridesByFontRef.current;
    const leaving = fontListRef.current[at];
    if (leaving) {
      if (Object.keys(current).length) kept.set(leaving.id, current); else kept.delete(leaving.id);
    }
    const restored = kept.get(fontListRef.current[index]?.id) || NO_OVERRIDES;
    setActiveFontIndex(index);
    // Keep the overlay font, unless it is the font now being shown
    setCompareFontIndex(ci => (ci === index ? null : ci));
    setOverrides(restored);
    latestRef.current = { ...latestRef.current, activeFontIndex: index, overrides: restored };
    resetHistory(shared, restored);
    resetGlyphState();
  };
  const switchFont = (index) => { closeSidebarOnPhone(); showFont(index); };

  /** (By its id and read from the refs: a font may have been opened while the question about this one stood.) */
  const removeFont = (id) => {
    const open = fontListRef.current;
    const at = latestRef.current.activeFontIndex;
    const left = withoutFont(open, at, id);
    if (!left) return;
    const { fonts: remaining, index, active } = left;
    closedEditKeysRef.current.add(fontEditsKey(open[index]));
    if (lastRemovalRef.current?.fontId === id) toast.dismiss('glyphs-removed');
    overridesByFontRef.current.delete(id);
    fontListRef.current = remaining;
    setFontList(remaining);
    setActiveFontIndex(active);
    latestRef.current = { ...latestRef.current, activeFontIndex: active };
    if (index === at) {
      const restored = overridesByFontRef.current.get(remaining[active]?.id) || NO_OVERRIDES;
      setOverrides(restored);
      latestRef.current = { ...latestRef.current, overrides: restored };
      resetHistory(latestRef.current.globalSettings, restored);
      resetGlyphState();
    }
    // The overlay font stays when it is still open and isn't the font now shown
    setCompareFontIndex(left.moved);
    if (remaining.length === 0) setViewMode(v => (v in PAGES ? v : 'all'));
  };

  /** Remove a font, asking first when it holds glyph changes that would be lost. */
  const requestRemoveFont = (index) => {
    const f = fontList[index];
    if (!f) return;
    const edits = index === activeFontIndex ? overrides : overridesByFontRef.current.get(f.id);
    const changed = Object.keys(edits || {}).length;
    const removedCount = f.removed?.length || 0;
    const fixCount = clipHistory.get(f.id)?.size || 0;
    if (changed === 0 && removedCount === 0 && fixCount === 0) { removeFont(f.id); return; }
    const parts = [
      changed > 0 && `your changes to ${plural(changed, 'glyph')}`,
      removedCount > 0 && `the list of ${plural(removedCount, 'removed glyph')}`,
      fixCount > 0 && `the record of ${plural(fixCount, 'clipping fix', 'clipping fixes')}`,
    ].filter(Boolean);
    const lost = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0];
    setConfirmState({
      isOpen: true, title: 'Remove font', confirmText: 'Remove', isDangerous: true,
      message: `Remove "${f.name || f.fileName}"? ${lost.charAt(0).toUpperCase() + lost.slice(1)} in this font will be lost. (The font file itself is not modified.)`,
      onConfirm: () => { removeFont(f.id); closeConfirm(); }
    });
  };

  const handleModeSwitch = (mode) => {
    if (mode === filterMode) return;
    setFilterMode(mode);
    setSelectedIndices(new Set());
    setInspectIndex(null);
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
  // A file drag cancelled with Esc, or dropped outside the page, sends no drop here
  useEffect(() => {
    if (!isDragging) return undefined;
    const reset = () => setIsDragging(false);
    // Leaving the window reports the pointer at 0,0
    const leftWindow = (e) => { if (!e.relatedTarget && e.clientX <= 0 && e.clientY <= 0) reset(); };
    window.addEventListener('dragend', reset);
    window.addEventListener('drop', reset);
    document.addEventListener('dragleave', leftWindow);
    return () => {
      window.removeEventListener('dragend', reset);
      window.removeEventListener('drop', reset);
      document.removeEventListener('dragleave', leftWindow);
    };
  }, [isDragging]);
  const handleDragLeave = (e) => {
    if (!isFileDrag(e)) return;
    if (e.relatedTarget && e.currentTarget.contains(e.relatedTarget)) return;
    // Safari never fills in relatedTarget: only hide the overlay once the pointer has left the window
    if (!e.relatedTarget && (e.clientX > 0 || e.clientY > 0)) {
      const r = e.currentTarget.getBoundingClientRect();
      if (e.clientX > r.left && e.clientX < r.right && e.clientY > r.top && e.clientY < r.bottom) return;
    }
    setIsDragging(false);
  };
  const handleDrop = (e) => {
    if (!isFileDrag(e)) return;
    setIsDragging(false);
    if (e.defaultPrevented) return; // a drop area inside the page has taken the files
    e.preventDefault();
    processFiles(e.dataTransfer.files);
  };

  // ---------------------------------------------------------------------------
  // Selection
  // ---------------------------------------------------------------------------

  const handleSelectGlyph = useCallback((idx, { shift = false, toggle = false } = {}) => {
    // Shift+click spans what the keys walk through (in the Clipping view, the fixed cards too)
    const { navGlyphs: visible = [], lastSelectedIndex: anchor } = latestRef.current;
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
      // Shift+click with no anchor on screen (it was removed, or is on another page) starts a range here
      if (shift) return new Set(prev).add(idx);
      if (toggle) {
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

  /** Put every removed glyph of the active font back in the working set. */
  const restoreRemovedGlyphs = () => {
    const count = activeFont?.removed?.length || 0;
    if (!count) return;
    setFontList(prev => prev.map((f, i) => (i === activeFontIndex
      ? { ...f, glyphs: [...f.glyphs, ...(f.removed || [])].sort((a, b) => a.index - b.index), removed: [] }
      : f)));
    toast.dismiss('glyphs-removed'); // its Undo has nothing left to put back
    toast.success(`Put back ${plural(count, 'glyph')}.`);
  };

  const putBackGlyphs = (fontId, back) => setFontList(prev => prev.map(f => (f.id === fontId
    ? { ...f, glyphs: [...f.glyphs, ...(f.removed || []).filter(g => back.has(g.index))].sort((a, b) => a.index - b.index), removed: (f.removed || []).filter(g => !back.has(g.index)) }
    : f)));

  const executeDeleteGlyphs = (indices) => {
    const taken = activeFont ? activeFont.glyphs.filter(g => indices.has(g.index)) : [];
    if (taken.length === 0) return;
    setFontList(prev => prev.map((f, i) => (i === activeFontIndex
      ? { ...f, glyphs: f.glyphs.filter(g => !indices.has(g.index)), removed: [...(f.removed || []), ...f.glyphs.filter(g => indices.has(g.index))] }
      : f)));
    const back = new Set(taken.map(g => g.index));
    const fontId = activeFont.id;
    // Ctrl+Z puts these back first, before older setting changes
    const entry = history.stack[history.index];
    const removal = { fontId, back, entry, toastId: 'glyphs-removed' };
    lastRemovalRef.current = removal;
    setLastRemoval(removal);
    setLastPutBack(null);
    toast((t) => (
      <span className="flex items-center gap-3">
        Removed {plural(taken.length, 'glyph')}.
        <button type="button" className="font-semibold text-brand-600 dark:text-brand-400 hover:underline" onClick={() => {
          toast.dismiss(t.id);
          const now = lastRemovalRef.current.back; // (the numbers its glyphs have now)
          putBackGlyphs(fontId, now);
          setLastRemoval(null);
          setLastPutBack({ fontId, back: now, entry: currentEntryRef.current });
        }}>Undo</button>
      </span>
    ), { id: 'glyphs-removed', duration: 10000 });
    setSelectedIndices(prev => new Set([...prev].filter(i => !indices.has(i))));
    setErrorIndices(prev => new Set([...prev].filter(i => !indices.has(i))));
    if (focusedGlyphIndex !== null && indices.has(focusedGlyphIndex)) setFocusedGlyphIndex(null);
    if (lastSelectedIndex !== null && indices.has(lastSelectedIndex)) setLastSelectedIndex(null);
    if (inspectIndex !== null && indices.has(inspectIndex)) setInspectIndex(null);
    if (viewMode === 'block' && activeBlock && activeBlock.glyphs.every(g => indices.has(g.index))) {
      setViewMode('all');
      setActiveBlockName(null);
    }
  };

  // Removing only hides glyphs from the working set, and both Undo and the
  // "removed · Restore" link bring them back, so no confirmation is needed.
  const requestDeleteGlyphs = (indices) => {
    if (indices.size === 0) return;
    executeDeleteGlyphs(new Set(indices));
  };

  const requestDeleteBlock = (block) => {
    executeDeleteGlyphs(new Set(block.glyphs.map(g => g.index)));
  };

  // ---------------------------------------------------------------------------
  // Glyph export (ZIP of SVG/PNG)
  // ---------------------------------------------------------------------------

  const blockNameOf = useCallback((g) => {
    if (unicodeData && !hasUnicode(g) && g.seq) {
      const fi = findBlockIndex(unicodeData.blocks, g.seq.codePointAt(0));
      if (fi !== -1) return `${unicodeData.blocks[fi].name} · Ligatures & forms`;
    }
    // The grid's "Other / …" heading, with "/" (a folder separator) written as "-"
    const other = filterMode === 'all' ? 'Other - Ligatures' : 'Other - Unassigned';
    if (!unicodeData || !hasUnicode(g)) return other;
    const bi = findBlockIndex(unicodeData.blocks, g.unicode);
    return bi === -1 ? other : unicodeData.blocks[bi].name;
  }, [unicodeData, filterMode]);

  /** e.g. "Bahnschrift" or "Bahnschrift Bold Condensed" (variable instance) */
  const exportFontName = () => {
    const base = activeFont?.name || 'font';
    if (!isVariable || isDefaultCoords(font, activeCoords)) return base;
    return `${base} ${instanceLabel}`;
  };

  const fileNameFor = (g, fontName) => buildGlyphFileName(
    (!hasUnicode(g) && filterMode === 'all') ? ligaturePattern : filenamePattern,
    g, { fontName, blockName: blockNameOf(g), indexWidth: fileIndexWidth(font) },
  );

  /** Download a single glyph directly (no ZIP). */
  const downloadSingleGlyph = async (g, format) => {
    const settings = getSettingsForGlyph(g.index);
    try {
      const name = fileNameFor(g, exportFontName());
      const { svg, rasterSvg, width, height } = buildGlyphExport(g, settings, exportOptions);
      if (format === 'svg' || format === 'both') saveAs(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), `${name}.svg`);
      if (format === 'png' || format === 'both') saveAs(await svgToPng(rasterSvg, width, height, pngScale), `${name}.png`);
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
    targets = inScreenOrder(targets);
    // An outline that can't be read would only make an empty picture
    const sound = targets.filter(g => { hasOutline(g); return !isDamagedGlyph(g); });
    const lost = targets.length - sound.length;
    if (!sound.length) { toast.error(`${lost === 1 ? 'This glyph is' : 'These glyphs are'} damaged in the font file, so there is nothing to export.`); return; }
    targets = sound;
    const leftOut = [
      lost && `${plural(lost, 'damaged glyph')} ${lost === 1 ? 'was' : 'were'} left out.`,
      scope === 'all' && hiddenGlyphs.length && `The ${plural(hiddenGlyphs.length, 'glyph')} without a character (ligatures, conjuncts, alternates) ${hiddenGlyphs.length === 1 ? 'is' : 'are'} not in it, as Unicode only is on: choose All glyphs to have them too.`,
    ].filter(Boolean).join(' ');

    // One glyph: save it straight away instead of zipping it (unless the ZIP's options are wanted:
    // two files, a manifest or block folders)
    if (targets.length === 1 && exportFormat !== 'both' && !includeManifest && zipLayout === 'flat') { await downloadSingleGlyph(targets[0], exportFormat); if (leftOut) toast(leftOut, { icon: 'ℹ️', duration: 9000 }); return; }

    if (!beginProcessing()) return;
    const total = targets.length;
    const toastId = toast.loading(`Exporting ${plural(total, 'glyph')}… 0%`);
    try {
      const zip = new (await import('jszip')).default();
      const fontName = exportFontName();
      const rootName = sanitizeFileName(`${fontName} - ${label}`.replace(/\s+/g, ' '));
      const root = zip.folder(rootName);
      const wantSvg = exportFormat === 'svg' || exportFormat === 'both';
      const wantPng = exportFormat === 'png' || exportFormat === 'both';
      // Case-insensitive file systems would merge "a.svg" and "A.svg" (and macOS also "é" written two ways)
      const names = uniqueNames((path) => path.normalize('NFC').toUpperCase().toLowerCase());
      const manifest = [];
      let pngFailures = 0;

      for (let i = 0; i < total; i++) {
        const g = targets[i];
        const settings = getSettingsForGlyph(g.index);
        const { svg: svgString, rasterSvg, width: outW, height: outH } = buildGlyphExport(g, settings, exportOptions);
        const block = blockNameOf(g);
        const dir = zipLayout === 'blocks' ? `${sanitizeFileName(block)}/` : '';
        let baseName = fileNameFor(g, fontName);
        // e.g. "a" next to "A": keep it readable by adding the code point
        if (names.has(dir + baseName) && hasUnicode(g)) baseName = `${baseName} (U+${toHex(g.unicode)})`;
        baseName = names.take(dir + baseName).slice(dir.length);

        const files = [];
        if (wantSvg) {
          const path = `${dir}${exportFormat === 'both' ? 'svg/' : ''}${baseName}.svg`;
          root.file(path, svgString);
          files.push(path);
        }
        if (wantPng) {
          const path = `${dir}${exportFormat === 'both' ? 'png/' : ''}${baseName}.png`;
          try {
            root.file(path, await svgToPng(rasterSvg, outW, outH, pngScale));
            files.push(path);
          } catch (e) {
            console.error(`Failed to convert ${baseName} to PNG`, e);
            pngFailures++;
          }
        }
        if (includeManifest) {
          manifest.push({
            files, index: g.index,
            codepoint: hasUnicode(g) ? `U+${toHex(g.unicode)}` : null,
            ...(g.alts?.length ? { alsoMappedFrom: g.alts.map(c => `U+${toHex(c)}`) } : {}),
            character: hasUnicode(g) ? String.fromCodePoint(g.unicode) : null,
            unicodeName: hasUnicode(g) ? g.unicodeName : null,
            glyphName: g.name || null,
            block,
            width: outW, height: outH,
          });
        }
        if (i % 100 === 99) {
          toast.loading(`Exporting ${plural(total, 'glyph')}… ${Math.round(((i + 1) / total) * 100)}%`, { id: toastId });
          await yieldToBrowser();
        }
      }

      if (includeManifest) {
        root.file('manifest.json', JSON.stringify({
          font: activeFont?.name, fileName: activeFont?.fileName,
          instance: isVariable ? { name: activeInstanceName, coordinates: activeCoords } : null,
          exportedAt: new Date().toISOString(), count: manifest.length, glyphs: manifest,
        }, null, 2));

        const csv = ['file,index,codepoint,character,unicode_name,glyph_name,block']
          .concat(toCsv(manifest.map(m => [m.files.join(' | '), m.index, m.codepoint, m.character, m.unicodeName, m.glyphName, m.block]), { always: true, end: '\r\n' }))
          .join('\r\n');
        root.file('manifest.csv', '\uFEFF' + csv); // BOM so Excel reads UTF-8 (Bengali etc.)
      }

      toast.loading('Compressing…', { id: toastId });
      const content = await zip.generateAsync({ type: 'blob', compression: wantSvg && !wantPng ? 'DEFLATE' : 'STORE' });
      saveAs(content, `${rootName}.zip`);
      if (pngFailures > 0) toast.error(`Exported ${plural(total, 'glyph')}, but ${pngFailures.toLocaleString()} could not be turned into PNG${wantSvg ? ' (their SVGs are in the ZIP)' : ''}.${leftOut ? ` ${leftOut}` : ''}`, { id: toastId, duration: 6000 });
      else toast.success(`Exported ${plural(total, 'glyph')}.${leftOut ? ` ${leftOut}` : ''}`, { id: toastId, duration: leftOut ? 9000 : 4000 });
    } catch (error) {
      console.error(error);
      toast.error('An error occurred during export.', { id: toastId });
    } finally {
      endProcessing();
    }
  };

  // ---------------------------------------------------------------------------
  // Subset font
  // ---------------------------------------------------------------------------

  // Like the sprite sheet and icon pack: the selection, else the search results, else the whole working set
  const subsetTargets = exportScope === 'all' ? (activeFont?.glyphs || []) : exportPool;
  const subsetTargetCount = subsetTargets.length;

  /** Ask before an action the font's licence (OS/2 fsType) does not allow. */
  const withLicenseCheck = (action, kind, proceed) => {
    const problems = getLicenseProblems(font, kind);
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
    // Typed characters open on their tab; otherwise the glyphs tab, so Export works at once
    setSubsetModal(p => ({ ...p, isOpen: true, source: selectedIndices.size > 0 || exportScope === 'matching' || isModified || !(p.text.trim() || p.ranges.trim()) ? 'selection' : 'text' }));
  };

  // Every character the open font has, for the subset dialog
  const fontCodes = useMemo(() => {
    if (!subsetModal.isOpen || !activeFont) return new Set();
    const mapped = mappedCodes(font);
    return mapped.size ? mapped : codepointsOfGlyphs(activeFont.glyphs);
  }, [subsetModal.isOpen, activeFont, font]);
  const executeSubsetExport = async () => {
    const { formats, source, text, ranges, staticInstance, dropHinting } = subsetModal;
    setSubsetModal(p => ({ ...p, isOpen: false }));
    if (!formats.sfnt && !formats.woff && !formats.woff2) return;
    if (!beginProcessing()) return;
    const toastId = toast.loading('Creating subset font…');
    try {
      let unicodes;
      const glyphIds = new Set();
      let missing = []; // typed characters the font doesn't have
      if (source === 'text') {
        // Ranges cover everything the font maps, also glyphs taken out of the list (typed text isn't filtered either)
        const available = fontCodes;
        unicodes = parseSubsetCodePoints(text, ranges, available, font.symbolMap);
        if (unicodes.size && ![...unicodes].some(c => available.has(c))) throw new Error('this font has none of these characters.');
        missing = [...unicodes].filter(c => !available.has(c)).map(c => String.fromCodePoint(c)).filter(ch => !/\p{Default_Ignorable_Code_Point}/u.test(ch))
          .map(ch => (/[\p{L}\p{N}\p{P}\p{S}]/u.test(ch) ? ch : `U+${toHex(ch.codePointAt(0))}`));
      } else {
        const targets = subsetTargets;
        targets.forEach(g => glyphIds.add(g.index));
        unicodes = codepointsOfGlyphs(targets);
      }
      if (unicodes.size === 0 && glyphIds.size === 0) throw new Error('Nothing to keep: add some characters or select glyphs.');

      const pin = isVariable && staticInstance ? activeCoords : null;
      const { sfnt, engine } = await buildSubset({
        buffer: activeFont.buffer, font, unicodes, glyphIds, pin, dropHinting,
        names: { family: getFontFamilyName(font, 'Font'), style: instanceLabel },
        fallback: { coords: activeCoords, styleName: activeInstanceName && activeInstanceName !== 'Custom' ? activeInstanceName : undefined },
      });

      const isCff = isCffData(sfnt);
      const instanceSuffix = pin ? `-${instanceLabel.replace(/\s+/g, '_')}` : '';
      const baseName = sanitizeFileName(`${pin ? getFontFamilyName(font, 'Font').replace(/\s+/g, '') : webfontFileBase(font)}${instanceSuffix}-Subset`);
      // The size of each file saved, so the toast matches what lands in Downloads
      const sizes = [];
      const kbOf = (bytes) => `${Math.max(1, Math.round(bytes / 1024)).toLocaleString()} KB`;
      if (formats.sfnt) { saveAs(new Blob([sfnt], { type: isCff ? 'font/otf' : 'font/ttf' }), `${baseName}.${isCff ? 'otf' : 'ttf'}`); sizes.push(`${isCff ? 'OTF' : 'TTF'} ${kbOf(sfnt.byteLength)}`); }
      if (formats.woff) { const woff = await sfntToWoff(sfnt); saveAs(new Blob([woff], { type: 'font/woff' }), `${baseName}.woff`); sizes.push(`WOFF ${kbOf(woff.byteLength)}`); }
      if (formats.woff2) {
        const { sfntToWoff2 } = await import('./utils/woff2');
        const woff2 = await sfntToWoff2(sfnt);
        saveAs(new Blob([woff2], { type: 'font/woff2' }), `${baseName}.woff2`);
        sizes.push(`WOFF2 ${kbOf(woff2.byteLength)}`);
      }
      const kb = sizes.join(', ');
      const message = engine === 'HarfBuzz'
        ? `Subset created (${kb}). Shaping, ligatures and kerning are kept.`
        : `Subset created (${kb}) without layout features${isVariable && !pin ? ' or variable axes (it keeps the instance shown now)' : ''}: the full-featured subsetter could not read this font.`;
      const left = missing.length ? ` Not in this font: ${missing.slice(0, 12).join(' ')}${missing.length > 12 ? ` and ${missing.length - 12} more` : ''}.` : '';
      toast.success(message + left, { id: toastId, duration: left ? 8000 : 5000 });
    } catch (e) {
      if (e?.name === 'AbortError') { toast(`Stopped. ${formats.sfnt || formats.woff ? 'Only the WOFF2 file is missing.' : 'Nothing was downloaded.'}`, { id: toastId }); return; }
      console.error(e);
      toast.error(`Failed to create subset: ${e?.message || 'unknown error'}`, { id: toastId });
    } finally {
      endProcessing();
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
      : [{ name: instanceLabel, coordinates: activeCoords }];
    if (instances.length === 0) { toast.error('This font defines no named instances.'); return; }

    if (!beginProcessing()) return;
    const toastId = toast.loading(`Creating ${plural(instances.length, 'static font')}…`);
    try {
      const glyphIds = new Set(activeFont.glyphs.map(g => g.index));
      const unicodes = codepointsOfGlyphs(activeFont.glyphs);
      const files = [];
      for (const inst of instances) {
        await yieldToBrowser();
        const base = `${familyName.replace(/\s+/g, '')}-${inst.name.replace(/\s+/g, activeInstanceName === 'Custom' && inst.name === instanceLabel ? '_' : '')}`;
        // HarfBuzz instancer: keeps all OpenType features; opentype.js fallback otherwise
        const { sfnt: data, engine } = await buildSubset({
          buffer: activeFont.buffer, font, unicodes, glyphIds, pin: inst.coordinates,
          names: { family: familyName, style: inst.name },
          fallback: { coords: inst.coordinates, styleName: inst.name, familySuffix: '' },
        });
        const isCff = isCffData(data);
        const ext = isCff ? 'otf' : 'ttf';
        let name = fileNameWithEnd(base, `.${ext}`);
        // Two instances can share a name; keep both files in the ZIP
        for (let n = 2; files.some(f => f.name === name); n++) name = fileNameWithEnd(base, ` (${n}).${ext}`);
        files.push({ name, data, plain: engine !== 'HarfBuzz' });
      }
      if (files.length === 1) {
        saveAs(new Blob([files[0].data], { type: isCffData(files[0].data) ? 'font/otf' : 'font/ttf' }), files[0].name);
      } else {
        const zip = new (await import('jszip')).default();
        files.forEach(f => zip.file(f.name, f.data));
        saveAs(await zip.generateAsync({ type: 'blob' }), `${sanitizeFileName(familyName.replace(/\s+/g, '_'))}_instances.zip`);
      }
      // Glyphs taken out of the list are left out of the files, like a subset: say so
      const left = activeFont.removed?.length || 0;
      const plain = files.some(f => f.plain) ? ' Without layout features: the full-featured subsetter could not read this font.' : '';
      toast.success(`Exported ${plural(files.length, 'static instance')}.${plain}${left ? ` The ${plural(left, 'removed glyph')} ${left > 1 ? 'are' : 'is'} left out.` : ''}`, { id: toastId, duration: left || plain ? 6000 : 4000 });
    } catch (e) {
      console.error(e);
      toast.error(`Instance export failed: ${e?.message || 'unknown error'}`, { id: toastId });
    } finally {
      endProcessing();
    }
  };

  // ---------------------------------------------------------------------------
  // Sprite sheet
  // ---------------------------------------------------------------------------

  const executeSpriteExport = async () => {
    const { formats, transparent, cell, color } = spriteModal;
    const fill = /^#[0-9a-f]{6}$/i.test(color) ? color : '#000000';
    setSpriteModal(p => ({ ...p, isOpen: false }));
    const targets = inScreenOrder(exportPool);
    if (targets.length === 0) { toast.error('No glyphs to export.'); return; }
    if (!formats.png && !formats.svg && !formats.json) return;

    if (!beginProcessing()) return;
    const toastId = toast.loading('Building sprite sheet…');
    try {
      await yieldToBrowser();
      const layout = computeSpriteLayout(targets.length, cell);
      if (layout.cell < cell) toast(`Cells reduced to ${layout.cell}px to stay within the 16000px image limit.`, { icon: 'ℹ️' });
      // Colour glyphs keep their layers and palette; everything else about a glyph's settings stays out of a sprite
      const cells = getSpriteCells(targets, layout, (g) => ({ ...getSettingsForGlyph(g.index), renderMode: 'fill' }));
      const baseName = sanitizeFileName(`${exportFontName()} sprite`);

      // Draw the PNG first, so that its memory is free again before the other files are built
      let pngBlob = null;
      let pngError = null;
      if (formats.png) {
        const canvas = document.createElement('canvas');
        try {
          // Browsers refuse or crash on larger canvases (phones much earlier than computers)
          const phone = window.matchMedia?.('(hover: none) and (pointer: coarse)').matches;
          const maxArea = phone ? 16_777_216 : 268_435_456;
          canvas.width = layout.width;
          canvas.height = layout.height;
          const ctx = layout.width * layout.height <= maxArea ? canvas.getContext('2d') : null;
          if (ctx) {
            if (!transparent) { ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, layout.width, layout.height); }
            const draw = (path, color, opacity = 1) => { ctx.globalAlpha = opacity; path.fill = color; path.draw(ctx); ctx.globalAlpha = 1; };
            cells.forEach(({ path, layers }) => { if (layers) layers.forEach(l => draw(l.path, l.color || fill, l.opacity)); else if (path) draw(path, fill); });
            pngBlob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
          }
        } catch (e) {
          console.error(e);
        } finally {
          canvas.width = 0; canvas.height = 0;
        }
        if (!pngBlob) pngError = 'The sprite sheet is too large for a PNG in this browser. Try fewer glyphs or a smaller cell size.';
      }
      if (pngError && !formats.json && !formats.svg) throw new Error(pngError);

      if (formats.json) {
        const meta = {
          meta: { font: getFontFamilyName(font), cellSize: layout.cell, columns: layout.cols, rows: layout.rows, width: layout.width, height: layout.height },
          frames: Object.create(null), // (a glyph can have any name, also one that every object knows)
        };
        // Two glyphs can share a name: each still gets a frame of its own
        const frameKey = (g) => (Object.hasOwn(meta.frames, spriteKey(g)) ? `${spriteKey(g)}_${g.index}` : spriteKey(g));
        cells.forEach(({ g, x, y }, i) => { meta.frames[frameKey(g)] = { x, y, w: layout.cell, h: layout.cell, index: i, glyphIndex: g.index, char: hasUnicode(g) ? String.fromCodePoint(g.unicode) : null, name: g.name || null }; });
        saveAs(new Blob([JSON.stringify(meta, null, 2)], { type: 'application/json' }), `${baseName}.json`);
      }

      if (formats.svg) {
        let svg = `<svg width="${layout.width}" height="${layout.height}" viewBox="0 0 ${layout.width} ${layout.height}" xmlns="http://www.w3.org/2000/svg">`;
        if (!transparent) svg += '<rect width="100%" height="100%" fill="white"/>';
        svg += `<g fill="${fill}">`;
        cells.forEach(({ path, layers }) => {
          if (layers) svg += layers.map(l => `<path d="${pathToD(l.path)}"${l.color ? ` fill="${escapeXml(l.color)}"` : ''}${l.opacity < 1 ? ` fill-opacity="${l.opacity}"` : ''}/>`).join('');
          else if (path) svg += `<path d="${pathToD(path)}"/>`;
        });
        svg += '</g></svg>';
        saveAs(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), `${baseName}.svg`);
      }

      if (pngBlob) saveAs(pngBlob, `${baseName}.png`);
      if (pngError) toast.error(`${pngError} The ${[formats.svg && 'SVG', formats.json && 'JSON'].filter(Boolean).join(' and ')} ${formats.svg && formats.json ? 'were' : 'was'} saved.`, { id: toastId, duration: 6000 });
      else toast.success(`Sprite sheet with ${plural(targets.length, 'glyph')} created.`, { id: toastId });
    } catch (e) {
      console.error(e);
      toast.error(e?.message || 'Font too large or browser memory limit reached.', { id: toastId });
    } finally {
      endProcessing();
    }
  };

  // ---------------------------------------------------------------------------
  // CSS snippet
  // ---------------------------------------------------------------------------

  const cssFileBase = webfontFileBase(font);
  const sfntType = sfntFileType(font);
  const generatedCSS = useMemo(() => (font ? generateCSS(font, cssFileBase, isVariableFont(font) ? keyToCoords(activeCoordsKey) : null) : ''), [font, cssFileBase, activeCoordsKey]);
  const copyCSS = async () => {
    try { await navigator.clipboard.writeText(generatedCSS); toast.success('CSS copied to clipboard.'); }
    catch { toast.error('Could not access the clipboard.'); }
  };
  const executeCSSDownload = () => saveAs(new Blob([generatedCSS], { type: 'text/css;charset=utf-8' }), `${cssFileBase}.css`);

  /** Icon pack: SVGs, <symbol> sprite, React components, CSS classes + subset WOFF2, demo. */
  const exportIconPack = async () => {
    if (!activeFont) return;
    const targets = inScreenOrder(exportPool).filter(hasOutline);
    if (targets.length === 0) { toast.error('No glyphs with outlines to export.'); return; }
    if (!beginProcessing()) return;
    const toastId = toast.loading(`Building icon pack (${plural(targets.length, 'icon')})…`);
    try {
      await yieldToBrowser();
      let woff2 = null;
      const unicodes = new Set(targets.filter(hasUnicode).map(g => g.unicode));
      if (unicodes.size) {
        try {
          const [{ subsetFont }, { sfntToWoff2 }] = await Promise.all([import('./utils/hb'), import('./utils/woff2')]);
          woff2 = await sfntToWoff2(await subsetFont(activeFont.buffer, { unicodes, pin: isVariable ? activeCoords : null }));
        } catch (e) { if (e?.name === 'AbortError') throw e; console.warn('Icon font subset failed; CSS classes skipped', e); }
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
      const from = exportScope === 'selected' ? ' (the selected glyphs)' : exportScope === 'matching' ? ' (the search results)' : hiddenGlyphs.length ? ` (the ${hiddenGlyphs.length.toLocaleString()} without a character are left out, as Unicode only is on)` : '';
      toast.success(`Icon pack with ${plural(targets.length, 'icon')}${from} downloaded.${woff2 ? '' : ' CSS classes were skipped: the icons have no Unicode characters or the font could not be packed.'}`, { id: toastId, duration: woff2 ? 4000 : 6000 });
    } catch (e) {
      if (e?.name === 'AbortError') { toast('Stopped. Nothing was downloaded.', { id: toastId }); return; }
      console.error(e);
      toast.error(`Icon pack failed: ${e?.message || 'unknown error'}`, { id: toastId });
    } finally {
      endProcessing();
    }
  };

  /** CSS + WOFF2 + WOFF + TTF in one ZIP, ready to drop into a website. */
  const downloadWebfontKit = async () => {
    if (!activeFont) return;
    if (!beginProcessing()) return;
    const toastId = toast.loading('Building webfont kit…');
    try {
      const [{ sfntToWoff2 }, { sampleTexts }, { NOTDEF_FAMILY, notdefFont }] = await Promise.all([import('./utils/woff2'), import('./utils/specimen'), import('./utils/notdefFont')]);
      const base = cssFileBase;
      const sfnt = activeFont.buffer;
      const zip = new (await import('jszip')).default();
      const folder = zip.folder(`${base} webfont`);
      folder.file(`${base}.css`, generatedCSS);
      folder.file(`${base}.woff2`, await sfntToWoff2(sfnt));
      folder.file(`${base}.woff`, await sfntToWoff(sfnt));
      folder.file(`${base}.${sfntType.ext}`, sfnt);
      // The CSS's own class, so the demo shows the instance the CSS picks
      const demoClass = generatedCSS.match(/^\.(font-[a-z0-9-]+) \{/m)?.[1] || '';
      // The font's own scripts, and a box for what it lacks, never a letter of another font
      const samples = sampleTexts(font).slice(0, 4).map(s => `<p${s.rtl ? ' dir="rtl"' : ''}>${escapeXml(s.text)}</p>`).join('\n');
      const family = cssQuoted(getFontFamilyName(font, 'CustomFont'));
      folder.file('demo.html', `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escapeXml(activeFont.name)}</title><link rel="stylesheet" href="${escapeXml(encodeURIComponent(`${base}.css`))}">
<style>@font-face { font-family: '${NOTDEF_FAMILY}'; src: url(data:font/otf;base64,${arrayBufferToBase64(notdefFont())}); }
body p { font-family: '${family}', '${NOTDEF_FAMILY}'; margin: 0 0 24px; }</style></head>
<body class="${escapeXml(demoClass)}" style="font-size:40px;padding:40px">
${samples}
</body></html>`);
      saveAs(await zip.generateAsync({ type: 'blob' }), `${base} webfont.zip`);
      toast.success('Webfont kit downloaded.', { id: toastId });
    } catch (e) {
      if (e?.name === 'AbortError') { toast('Stopped. Nothing was downloaded.', { id: toastId }); return; }
      console.error(e);
      toast.error(`Could not build the kit: ${e?.message || 'unknown error'}`, { id: toastId });
    } finally {
      endProcessing();
    }
  };

  // ---------------------------------------------------------------------------
  // Navigation helpers
  // ---------------------------------------------------------------------------

  const isToolView = TOOL_VIEWS.includes(viewMode);
  const labChrome = viewMode === 'lab' ? editorChrome || 'full' : editorChrome; // (before the canvas the Studio is a window of its own)
  const atHome = (homeOpen || !font) && navOf(viewMode) === 'glyphs'; // the first page: it has a bar of its own, and no rail
  // On a phone the sidebar floats over the page: close it once something has been picked in it
  const closeSidebarOnPhone = () => setIsDrawerOpen(false);
  const closeDownloadSheet = useCallback(() => setIsDownloadSheetOpen(false), []);
  // A new page, view or block starts at its top
  const contentScrollRef = useRef(null);
  // A new page opens at its top, unless the keys or the inspector moved onto a glyph there
  useEffect(() => {
    const el = focusedGlyphIndexRef.current !== null ? contentScrollRef.current?.querySelector?.(`[data-glyph-index="${focusedGlyphIndexRef.current}"]`) : null;
    if (el) el.scrollIntoView({ block: 'nearest' });
    else contentScrollRef.current?.scrollTo?.({ top: 0 });
  }, [currentPage, viewMode, activeBlockName]);
  const goToView = (mode) => {
    if (!isToolView && TOOL_VIEWS.includes(mode)) focusBeforeToolRef.current = document.activeElement;
    closeSidebarOnPhone(); startTransition(() => { setHomeOpen(false); setViewMode(mode); setCurrentPage(1); setFocusedGlyphIndex(null); setInspectIndex(null); });
  };

  // Keyboard focus follows the view: into a tool view, the inspector or the phone sidebar when it
  // opens (the button that opened it may be gone), and back where it was when it closes
  const inspectByKeyRef = useRef(false);
  // Turning the page with an arrow key takes the focused card away: the focus goes to the card reached
  const refocusCardRef = useRef(false);
  const noteCardFocus = () => { refocusCardRef.current = !!document.activeElement?.closest?.('[data-glyph-index]'); };
  useEffect(() => {
    if (!refocusCardRef.current) return;
    refocusCardRef.current = false;
    document.querySelector(`[data-glyph-index="${focusedGlyphIndex}"]`)?.focus({ preventScroll: true });
  }, [focusedGlyphIndex]);
  const focusBeforeToolRef = useRef(null);
  const focusPrevRef = useRef({ tool: isToolView, inspect: inspectIndex, sidebar: isSidebarOpen });
  useEffect(() => {
    const prev = focusPrevRef.current;
    focusPrevRef.current = { tool: isToolView, inspect: inspectIndex, sidebar: isSidebarOpen };
    const lost = () => !document.activeElement || document.activeElement === document.body;
    const focusSoon = (find) => {
      let tries = 0;
      const attempt = () => {
        if (!lost()) return;
        const el = find();
        if (el) { if (el.tabIndex < 0 && !el.hasAttribute('tabindex')) el.tabIndex = -1; el.focus({ preventScroll: true }); } else if (tries++ < 20) setTimeout(attempt, 50);
      };
      attempt();
    };
    if (prev.tool !== isToolView) {
      if (isToolView) focusSoon(() => mainRef.current?.querySelector('h2'));
      else if (lost()) {
        // Not the search box on a phone: focusing it would bring up the on-screen keyboard
        const back = focusBeforeToolRef.current;
        (back?.isConnected ? back : isPhoneLayout() ? document.querySelector('[data-menu-button]') : searchInputRef.current)?.focus({ preventScroll: true });
      }
    }
    const byKey = inspectByKeyRef.current;
    inspectByKeyRef.current = false;
    if (prev.inspect === null && inspectIndex !== null && (byKey || window.matchMedia?.('(max-width: 1023px)').matches)) {
      // Into the panel: opened with a key it comes after the whole grid, and below lg it covers the page
      const panel = document.querySelector('aside[aria-label="Glyph inspector"]');
      const to = byKey ? panel : panel?.querySelector('button[title^="Close"]');
      if (to && !to.contains(document.activeElement)) setTimeout(() => to.focus({ preventScroll: true }), 0);
    } else if (prev.inspect !== null && inspectIndex === null && lost()) {
      const card = document.querySelector(`[data-glyph-index="${prev.inspect}"]`);
      if (card) { if (!card.hasAttribute('tabindex')) card.tabIndex = -1; card.focus({ preventScroll: true }); }
    }
    if (prev.sidebar !== isSidebarOpen && isPhoneLayout()) {
      if (isSidebarOpen) {
        // Into the drawer, also from a button that is still on the page behind it
        const aside = document.querySelector('aside[data-sidebar]');
        if (aside && !aside.contains(document.activeElement)) aside.focus({ preventScroll: true });
      } else if (!(prev.tool !== isToolView && isToolView) && (lost() || !document.activeElement?.isConnected)) {
        document.querySelector('[data-menu-button]')?.focus({ preventScroll: true });
      }
    }
  }, [isToolView, inspectIndex, isSidebarOpen]);

  // The address follows the pages that have one (/typetester, /overview…), and Back and Forward
  // move in and out of them
  // The first page and the glyphs share the address '/': the entry says which of the two it is
  const pageView = viewMode in PAGES ? viewMode : null; const shownHome = atHome; const inPlaceRef = useRef(true); // at the start and after Back the entry is put right, not followed by a new one
  useEffect(() => {
    const inPlace = inPlaceRef.current; inPlaceRef.current = false;
    const samePage = pageOfLocation(window.location) === pageView;
    if (samePage && (pageView || window.history.state?.home === shownHome)) return;
    const state = pageView ? null : { home: shownHome };
    try {
      if (samePage && inPlace) window.history.replaceState({ ...window.history.state, ...state }, '');
      else window.history.pushState(state, '', addressForPage(window.location, pageView));
    } catch { /* address can't change here */ }
  }, [pageView, shownHome]);
  useEffect(() => {
    const onPop = () => {
      const p = pageOfLocation(window.location);
      const home = window.history.state?.home; inPlaceRef.current = true;
      if (!p && home !== undefined) { setHomeOpen(home); setInspectIndex(null); }
      // a dialog belongs to the page it was opened on
      setConfirmState(c => ({ ...c, isOpen: false })); setSubsetModal(m => ({ ...m, isOpen: false })); setSpriteModal(m => ({ ...m, isOpen: false })); setCssModalOpen(false); setIsDownloadSheetOpen(false); setShowShortcuts(false);
      setViewMode(v => (p || (v in PAGES ? 'all' : v)));
    };
    window.addEventListener('popstate', onPop);
    window.addEventListener('hashchange', onPop);
    return () => { window.removeEventListener('popstate', onPop); window.removeEventListener('hashchange', onPop); };
  }, []);
  useEffect(() => {
    document.title = { overview: 'Overview – GlyphScopeX', kerning: 'Kerning – GlyphScopeX', specimen: 'Specimen – GlyphScopeX' }[pageView] || site.app[pageView || 'home'].title;
  }, [pageView]);
  const changeCardSize = (dir) => setCardSize(cur => CARD_SIZE_ORDER[Math.max(0, Math.min(CARD_SIZE_ORDER.length - 1, CARD_SIZE_ORDER.indexOf(cur) + dir))]);
  const handleInspect = useCallback((idx) => { setInspectIndex(idx); setFocusedGlyphIndex(idx); }, []);
  const viewBlock = (block) => { setActiveBlockName(block.name); goToView('block'); };
  // The main menu: one place per item; the glyph views all belong to Glyphs
  const place = navOf(viewMode);
  // The side panel only shows where it has something to hold: the glyph settings, the Type Tester's
  // settings (even before a font is open), Compare's once two fonts are open, and an open Lab
  // project. Overview, the Lab's start page and Create font fill the window instead (on phones the
  // panel there holds just the open fonts), and so does the start page before any font is open.
  const hasPanel = place === 'tester' || (place === 'glyphs' && !atHome) || (place === 'compare' && fontList.length > 1);
  const goToPlace = (id) => {
    if (id === 'lab') { if (viewMode !== 'lab') goToView('lab'); return; }
    if (id === 'glyphs') { if (atHome || viewMode !== 'all') { setActiveBlockName(null); goToView('all'); } return; }
    if (id === 'overview') { if (navOf(viewMode) !== 'overview') goToView('overview'); return; }
    if (viewMode !== id) goToView(id);
  };
  // The desktop app: projects opened by a double click go to the Studio, and the automatic backup looks now and then whether one is due
  const openOwnRef = useRef(null);
  useEffect(() => { openOwnRef.current = (files) => { setLabRequest(r => ({ files: [...(r?.files || []), ...files] })); if (viewMode !== 'lab') goToView('lab'); }; });
  useEffect(() => {
    const d = desktop(); if (!d) return undefined;
    const take = async () => {
      const got = await d.opened.take().catch((err) => { console.error(err); return []; });
      got.filter(f => f.error).forEach(f => toast.error(`${f.name} could not be opened: ${f.error.message}`));
      const files = got.filter(f => !f.error).map(f => Object.assign(new File([f.bytes], f.name, { lastModified: f.stamp?.modified }), { place: f.place, stamp: f.stamp })); if (files.length) openOwnRef.current(files);
    };
    take(); const deaf = d.opened.on(take); let stop = () => {}; let gone = false;
    import('./desktop/autoBackup').then((m) => { if (!gone) stop = m.startAutoBackup({ onFault: (words) => toast.error(`The automatic backup was not made whole: ${words}. The Studio’s first page has its settings.`, { id: 'auto-backup', duration: 12000 }) }); }).catch(err => console.error(err));
    return () => { gone = true; deaf(); stop(); };
  }, []);
  const goHome = () => { closeSidebarOnPhone(); setInspectIndex(null); startTransition(() => { setHomeOpen(true); setViewMode('all'); }); };
  // what was asked for on the first page: done at once with the font that is open, else as soon as the one asked for is
  const doTask = (task) => {
    if (task === 'save' || task === 'web') setHomeOpen(false); // (the others go to a page of their own, in one step: Back leads here again)
    if (task === 'save') { setSidebarTab('export'); if (window.innerWidth < 768) setIsDownloadSheetOpen(true); else setIsSidebarOpen(true); } else if (task === 'web') setCssModalOpen(true); else goToPlace(task);
  };
  useEffect(() => { if (openedByHand?.task) doTask(openedByHand.task); }, [openedByHand]); // eslint-disable-line react-hooks/exhaustive-deps
  const openLabScreen = (screen) => { setLabRequest({ screen }); goToView('lab'); };
  const editActiveInLab = (mode = 'check') => { if (!activeFont) { goToView('lab'); return; } setLabRequest({ fontId: activeFont.id, mode }); goToView('lab'); };
  const showAll = () => { startTransition(() => setActiveBlockName(null)); goToView('all'); };
  // Searching from a tool view (overview, kerning…) goes back to the glyphs, where the results are
  // In the Clipping view, which ignores the search, typing goes back to all glyphs so the results show
  const handleSearchChange = (e) => { setSearchInput(e.target.value); setCurrentPage(1); setFocusedGlyphIndex(null); if (isToolView || (viewMode === 'errors' && e.target.value.trim())) showAll(); };

  // ---------------------------------------------------------------------------
  // Keyboard shortcuts
  // ---------------------------------------------------------------------------

  const keyHandlerRef = useRef(null);
  useLayoutEffect(() => {
    keyHandlerRef.current = (e) => {
      // A control that handled the key itself (sidebar tabs, the width handle) keeps it.
      // Nothing to do on the loading screen (the values below are set only once the data is in).
      // Alt with a key belongs to the browser (Alt+← is Back) and to the Studio.
      if (e.defaultPrevented || !unicodeData || e.altKey) return;
      const tag = e.target.tagName;
      // Sliders, checkboxes, colour pickers and buttons don't take typed text, so shortcuts still work there
      const NON_TEXT_INPUTS = ['range', 'checkbox', 'radio', 'color', 'button', 'submit', 'reset', 'file', 'image'];
      const isTyping = (tag === 'INPUT' && !NON_TEXT_INPUTS.includes((e.target.type || '').toLowerCase()))
        || tag === 'TEXTAREA' || tag === 'SELECT' || e.target.isContentEditable;
      // On sliders, checkboxes and the like, arrows, Space, Enter and Delete belong to the control itself
      const onControl = (tag === 'INPUT' && !isTyping) || !!e.target.closest?.('[role="tablist"], [role="tab"], [role="separator"], [role="menu"]');
      const mod = e.ctrlKey || e.metaKey;
      const key = shortcutKey(e);

      if (e.key === 'Escape') {
        // Inside a dialog, Escape closes the dialog; elsewhere it just leaves the field
        if (isTyping && !e.target.closest?.('[role="dialog"]')) { e.target.blur(); return; }
        if (isSearchMenuOpen) { if (searchMenuRef.current?.contains(document.activeElement)) searchMenuRef.current.querySelector('button').focus(); setIsSearchMenuOpen(false); return; }
        if (confirmState.isOpen) { closeConfirm(); return; }
        if (showShortcuts) { setShowShortcuts(false); return; }
        if (isDownloadSheetOpen) { setIsDownloadSheetOpen(false); return; }
        if (subsetModal.isOpen || spriteModal.isOpen || cssModalOpen) {
          setSubsetModal(p => ({ ...p, isOpen: false }));
          setSpriteModal(p => ({ ...p, isOpen: false }));
          setCssModalOpen(false);
          return;
        }
        if (inspectIndex !== null) { setInspectIndex(null); if (inspectGlyph) return; }
        if (isSidebarOpen && isPhoneLayout()) { setIsSidebarOpen(false); return; }
        // The glyph grid isn't showing in tool views, so don't silently drop a selection there.
        // Overview, Kerning and Specimen close, as the shortcut list says; the Type Tester, Compare
        // and the Studio hold work of their own and stay
        if (atHome) return;
        if (isToolView) { if (['overview', 'kerning', 'specimen'].includes(viewMode)) showAll(); return; }
        deselectAllGlyphs();
        setFocusedGlyphIndex(null);
        return;
      }
      if (isTyping || isAnyModalOpen) return;
      // Enter / Space on a focused button or link must activate it, not act on the glyph grid
      if ((e.key === 'Enter' || e.key === ' ') && e.target.closest?.('button, a[href], summary, [role="button"], [role="link"]')) return;

      if (e.key === '?' || (e.shiftKey && e.key === '/')) { if (viewMode === 'lab' && document.getElementById('studio-view')) return; /* (an open project has a list of its own: KeysDialog.jsx) */ e.preventDefault(); setShowShortcuts(true); return; }
      // in the Studio single letters are its tools: C or L must not throw one out of a drawing
      if (!mod && viewMode === 'lab' && key.length === 1) return;
      // Card size and guides belong to the glyph grid, which tool views hide
      if (!mod && !isToolView && !atHome && (e.key === '+' || e.key === '=')) { e.preventDefault(); changeCardSize(1); return; }
      if (!mod && !isToolView && !atHome && (e.key === '-' || e.key === '_')) { e.preventDefault(); changeCardSize(-1); return; }
      if (!mod && !isToolView && !atHome && key === 'g') { e.preventDefault(); setShowGuidelines(v => !v); return; }
      if (!mod && key === 't') { e.preventDefault(); if (viewMode === 'tester') showAll(); else goToView('tester'); return; }
      if (!mod && key === 'o' && font) { e.preventDefault(); if (viewMode === 'overview') showAll(); else goToView('overview'); return; }
      if (!mod && key === 'c') { e.preventDefault(); if (viewMode === 'compare') showAll(); else goToView('compare'); return; }
      if (!mod && key === 'l') { e.preventDefault(); goToView('lab'); return; } // (the Studio keeps its letters, above)
      if (!mod && key === 'k' && font) { e.preventDefault(); if (viewMode === 'kerning') showAll(); else goToView('kerning'); return; }
      if (!mod && key === 'b') { e.preventDefault(); if (hasPanel || isPhoneLayout()) setIsSidebarOpen(v => !v); return; }

      // Undo and redo change glyph settings, which tool views don't show. There the keys are left alone:
      // the Studio has an undo of its own, and takes only a key nobody has claimed
      if (mod && (key === 'z' || key === 'y')) {
        if (isToolView || atHome) return;
        e.preventDefault();
        if (key === 'z' && !e.shiftKey) handleUndo(); else handleRedo();
        return;
      }
      if (mod && key === 'f' && searchInputRef.current) { e.preventDefault(); searchInputRef.current.focus(); return; }
      if (isToolView || atHome || navGlyphs.length === 0) return;
      if (onControl && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown', ' ', 'Enter', 'Delete', 'Backspace'].includes(e.key)) return;
      // Not the browser's select-all either: with only fixed cards on screen it would select the page text
      if (mod && key === 'a') {
        e.preventDefault();
        if (visibleGlyphs.length) setSelectedIndices(new Set(visibleGlyphs.map(g => g.index)));
        else toast('No clipping glyphs on this page to select.', { id: 'select-all-empty' });
        return;
      }

      // With the inspector open, ← / → step through the inspected glyphs (as its buttons do)
      if (inspectGlyph && !e.shiftKey && !mod && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        e.preventDefault();
        inspectStep(e.key === 'ArrowLeft' ? -1 : 1);
        return;
      }

      const anchor = focusedGlyphIndex ?? lastSelectedIndex;
      const currentIndex = anchor !== null ? navGlyphs.findIndex(g => g.index === anchor) : -1;
      const columns = () => {
        const el = anchor !== null ? document.querySelector(`[data-glyph-index="${anchor}"]`) : null;
        const cols = el?.parentElement ? getComputedStyle(el.parentElement).gridTemplateColumns.split(' ').filter(Boolean).length : 0;
        return cols > 0 ? cols : 8;
      };
      // The grids of a page, top to bottom (each block in the All view starts a new grid)
      const pageGrids = (p) => {
        if (viewMode === 'all') return (paginatedBlocks[p - 1] || []).filter(b => !collapsedBlocks.has(b.foldKey)).map(b => b.glyphs).filter(l => l.length);
        if (viewMode === 'block') return [(activeBlock?.glyphs || []).slice((p - 1) * LARGE_BLOCK_PAGE_SIZE, p * LARGE_BLOCK_PAGE_SIZE)].filter(l => l.length);
        if (viewMode === 'errors') return [errorGlyphs.slice((p - 1) * ERROR_VIEW_PAGE_SIZE, p * ERROR_VIEW_PAGE_SIZE)].filter(l => l.length);
        return [];
      };
      // ↑/↓ keep the column, also into the next grid (each block in the All view, and the Clipping view's
      // fixed sections, start on a new row) and onto the next or previous page
      const verticalStep = (from, dir, cols) => {
        const sections = [...(viewMode === 'all' ? pageGrids(page).map(l => l.length) : [visibleGlyphs.length]), ...fixedSections.map(l => l.length)].filter(n => n > 0);
        let start = 0;
        let s = 0;
        while (s < sections.length - 1 && from >= start + sections[s]) { start += sections[s]; s++; }
        const pos = from - start;
        const col = pos % cols;
        const next = pos + dir * cols;
        if (next >= 0 && next < (sections[s] ?? 0)) return { index: from + dir * cols, col };
        // A short last row below: go to its last glyph before leaving the grid
        if (dir > 0 && Math.floor(pos / cols) < Math.floor((sections[s] - 1) / cols)) return { index: start + sections[s] - 1, col };
        if (dir > 0 && s < sections.length - 1) return { index: start + sections[s] + Math.min(col, sections[s + 1] - 1), col };
        if (dir < 0 && s > 0) {
          const len = sections[s - 1];
          return { index: start - len + Math.min(Math.floor((len - 1) / cols) * cols + col, len - 1), col };
        }
        return { index: from + dir * cols, col };
      };
      // Off the top or bottom of the page: the same column on the next or previous page
      const turnPageVertically = (dir, col, cols) => {
        if (e.shiftKey || currentIndex < 0) return false;
        const p = page + dir;
        if (p < 1 || p > totalPages) return false;
        const grids = pageGrids(p);
        if (grids.length === 0) return false;
        const grid = dir > 0 ? grids[0] : grids[grids.length - 1];
        const target = dir > 0 ? grid[Math.min(col, grid.length - 1)] : grid[Math.min(Math.floor((grid.length - 1) / cols) * cols + col, grid.length - 1)];
        noteCardFocus();
        setCurrentPage(p);
        setFocusedGlyphIndex(target.index);
        if (inspectGlyph) setInspectIndex(target.index);
        if (!mod) { setSelectedIndices(new Set([target.index])); setLastSelectedIndex(target.index); }
        return true;
      };
      const moveVertically = (dir) => {
        if (currentIndex === -1) { moveTo(0); return; }
        const cols = columns();
        const { index, col } = verticalStep(currentIndex, dir, cols);
        if ((index < 0 || index >= navGlyphs.length) && turnPageVertically(dir, col, cols)) return;
        moveTo(index);
      };
      // Past the first or last glyph of a page, the arrows carry on to the next or previous page
      const turnPage = (newIndex) => {
        if (e.shiftKey || currentIndex < 0 || (newIndex >= 0 && newIndex < navGlyphs.length)) return false;
        const at = navOrder.findIndex(g => g.index === navGlyphs[currentIndex].index);
        const next = at < 0 ? null : navOrder[Math.max(0, Math.min(navOrder.length - 1, at + newIndex - currentIndex))];
        const p = next ? pageOf(next.index) : null;
        if (!next || p === null || p === page) return false;
        noteCardFocus();
        setCurrentPage(p);
        setFocusedGlyphIndex(next.index);
        if (inspectGlyph) setInspectIndex(next.index);
        if (!mod) { setSelectedIndices(new Set([next.index])); setLastSelectedIndex(next.index); }
        return true;
      };
      const moveTo = (newIndex) => {
        if (turnPage(newIndex)) return;
        const clamped = Math.max(0, Math.min(navGlyphs.length - 1, newIndex));
        const target = navGlyphs[clamped];
        setFocusedGlyphIndex(target.index);
        if (inspectGlyph) setInspectIndex(target.index);
        if (e.shiftKey) {
          // From the anchor to the glyph reached, like Shift+click; going back shrinks it
          const from = lastSelectedIndex ?? anchor ?? target.index;
          const a = navGlyphs.findIndex(g => g.index === from);
          const span = (x, y) => navGlyphs.slice(Math.min(x, y), Math.max(x, y) + 1).map(g => g.index);
          const range = a < 0 ? [target.index] : span(a, clamped);
          // Only the previous Shift range is replaced; other selected glyphs stay
          const old = a >= 0 && currentIndex >= 0 ? span(a, currentIndex) : [];
          setSelectedIndices(prev => { const n = new Set(prev); old.forEach(i => n.delete(i)); range.forEach(i => n.add(i)); return n; });
          if (lastSelectedIndex === null) setLastSelectedIndex(from);
        } else if (!mod) {
          setSelectedIndices(new Set([target.index]));
          setLastSelectedIndex(target.index);
        }
      };

      switch (key === 'i' ? key : e.key) {
        case 'ArrowRight': e.preventDefault(); moveTo(currentIndex === -1 ? 0 : currentIndex + 1); break;
        case 'ArrowLeft': e.preventDefault(); moveTo(currentIndex === -1 ? 0 : currentIndex - 1); break;
        case 'ArrowDown': e.preventDefault(); moveVertically(1); break;
        case 'ArrowUp': e.preventDefault(); moveVertically(-1); break;
        case 'Home': e.preventDefault(); moveTo(0); break;
        case 'End': e.preventDefault(); moveTo(navGlyphs.length - 1); break;
        case 'Enter':
        case 'i': {
          if (mod) break; // Ctrl/Cmd+I belongs to the browser
          const idx = focusedGlyphIndex ?? (selectedIndices.size === 1 ? [...selectedIndices][0] : null);
          if (idx !== null) { e.preventDefault(); inspectByKeyRef.current = true; setInspectIndex(cur => (cur === idx ? null : idx)); }
          break;
        }
        case ' ':
          if (focusedGlyphIndex !== null) { e.preventDefault(); handleSelectGlyph(focusedGlyphIndex, { toggle: true }); }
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

  // A dragged toolbar position only holds for the layout it was dragged in: start over at the
  // default spot when the selection ends or the sidebar opens or closes.
  const hasSelection = selectedIndices.size > 0;
  useEffect(() => { if (!hasSelection) setFloatingPos(null); }, [hasSelection]);
  useEffect(() => { setFloatingPos(null); }, [isSidebarOpen, sidebarWidth]);
  const floatingElRef = useRef(null);
  // Keep a dragged toolbar inside the page when the window gets smaller (or a phone rotates),
  // and when it grows wider (one selected glyph adds an Inspect button)
  const clampFloatingPos = useCallback(() => setFloatingPos(pos => {
    const el = floatingElRef.current;
    if (!pos || !el?.offsetParent) return pos;
    const parentRect = el.offsetParent.getBoundingClientRect();
    const x = Math.max(0, Math.min(parentRect.width - el.offsetWidth, pos.x));
    const y = Math.max(0, Math.min(parentRect.height - el.offsetHeight, pos.y));
    return x === pos.x && y === pos.y ? pos : { x, y };
  }), []);
  useEffect(() => {
    window.addEventListener('resize', clampFloatingPos);
    return () => window.removeEventListener('resize', clampFloatingPos);
  }, [clampFloatingPos]);
  useLayoutEffect(() => { clampFloatingPos(); }, [selectedIndices.size, clampFloatingPos]);
  // The content area also narrows without a window resize (sidebar or inspector opening), so
  // watch it: keep the toolbar inside it, and drop the button labels when it is narrow
  const mainRef = useRef(null);
  const [barLabels, setBarLabels] = useState(false);
  useEffect(() => {
    const el = mainRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(([entry]) => { setBarLabels(entry.contentRect.width >= 640); clampFloatingPos(); });
    ro.observe(el);
    return () => ro.disconnect();
  }, [clampFloatingPos, unicodeData]); // <main> only exists once the Unicode data has loaded
  // A tap that selects a glyph must not also land on the toolbar that appears under the finger
  // (a mouse or pen click can't, so there the toolbar works at once)
  const [barReady, setBarReady] = useState(false);
  const lastPointerRef = useRef('mouse');
  useEffect(() => {
    const note = (e) => { lastPointerRef.current = e.pointerType; };
    window.addEventListener('pointerdown', note, true);
    return () => window.removeEventListener('pointerdown', note, true);
  }, []);
  useEffect(() => {
    if (!hasSelection) { setBarReady(false); return undefined; }
    if (lastPointerRef.current !== 'touch') { setBarReady(true); return undefined; }
    const t = setTimeout(() => setBarReady(true), 400);
    return () => clearTimeout(t);
  }, [hasSelection]);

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
      <div
        className="h-screen flex flex-col items-center justify-center gap-5 app-backdrop text-gray-800 dark:text-gray-100 font-sans"
        // A font dropped this early opens once the data is in (instead of the browser opening the file)
        onDragOver={(e) => { if (isFileDrag(e)) e.preventDefault(); }}
        onDrop={(e) => { if (!isFileDrag(e)) return; e.preventDefault(); const same = (a, b) => a.name === b.name && a.size === b.size && a.lastModified === b.lastModified; earlyDropRef.current = [...earlyDropRef.current, ...Array.from(e.dataTransfer.files || []).filter(f => !earlyDropRef.current.some(o => same(o, f)))]; setEarlyDrop(earlyDropRef.current.length); }}
      >
        <AppLogo />
        <div className="w-48 h-1 rounded-full bg-gray-200 dark:bg-gray-800 overflow-hidden"><div className="h-full w-1/3 rounded-full bg-brand-500 animate-loading-bar" /></div>
        <p className="text-xs text-gray-500 dark:text-gray-400">Opening…</p>
        {earlyDrop > 0 && <p className="text-xs text-gray-600 dark:text-gray-300">{earlyDrop === 1 ? 'Your font opens' : `Your ${earlyDrop} files open`} as soon as this has loaded.</p>}
      </div>
    );
  }

  const currentSettings = selectedIndices.size > 0 ? getSettingsForGlyph(selectedIndices.values().next().value) : globalSettings;
  // The canvas preset shown is the one that matches the canvas size (so undo and selection keep it right)
  const preset = Object.keys(PRESETS).find(k => k !== 'custom' && PRESETS[k].w === currentSettings.canvasWidth && PRESETS[k].h === currentSettings.canvasHeight) || 'custom';
  const testerKey = fontList.map(faceId).join('_');
  // The inspector steps through the glyphs in the order on screen (the clipping list ignores the search)
  // A glyph that isn't in that list (a selection left out by the search, or not clipping) still opens
  const holds = (list) => inspectIndex !== null && list.some(g => g.index === inspectIndex);
  // Folded blocks are skipped, as the arrow keys in the grid skip them
  const openOrder = collapsedBlocks.size ? paginatedBlocks.flat().filter(b => !collapsedBlocks.has(b.foldKey)).flatMap(b => b.glyphs) : screenOrder;
  const glyphByIndex = new Map();
  if (viewMode === 'errors') glyphs.forEach(g => glyphByIndex.set(g.index, g));
  const fixedThisTime = viewMode === 'errors' && clipSession ? [...clipSession.fixed].reverse().map(i => glyphByIndex.get(i)).filter(Boolean) : [];
  // A held glyph counts in the list it started in (see heldGlyph)
  const listClipping = heldGlyph && heldGlyph.clipping !== errorIndices.has(heldGlyph.index)
    ? (() => { const n = new Set(errorIndices); if (heldGlyph.clipping) n.add(heldGlyph.index); else n.delete(heldGlyph.index); return n; })() : errorIndices;
  const earlierSet = viewMode === 'errors' && activeFontId !== null ? new Set(earlierFixes(clipHistory, activeFontId, clipSession, listClipping)) : new Set();
  const fixedEarlier = earlierSet.size > 0 ? glyphs.filter(g => earlierSet.has(g.index)) : [];
  // In the Clipping view the fixed cards below the grid can be reached with the keys and the inspector too
  // (only the ones on screen: a long section shows its first cards until "Show all")
  const capFixed = (list) => (showAllFixed ? list : list.slice(0, FIXED_SECTION_LIMIT));
  const fixedSections = viewMode === 'errors' ? [capFixed(fixedThisTime), showEarlierFixes ? capFixed(fixedEarlier) : []].filter(l => l.length) : [];
  const fixedShown = fixedSections.flat();
  const navGlyphs = fixedShown.length ? [...visibleGlyphs, ...fixedShown] : visibleGlyphs;
  // The one card Tab stops at: the highlighted one, else the first
  const tabStopIndex = focusedGlyphIndex !== null && navGlyphs.some(g => g.index === focusedGlyphIndex) ? focusedGlyphIndex : navGlyphs[0]?.index;
  // The order the arrow keys walk through, across pages
  const navOrder = viewMode === 'errors' ? [...errorGlyphs, ...fixedShown] : viewMode === 'block' ? activeBlock?.glyphs || [] : openOrder;
  const inspectList = [
    navOrder,
    screenOrder,
  ].find(holds) || glyphs;
  const inspectPos = inspectIndex !== null && !isToolView ? inspectList.findIndex(g => g.index === inspectIndex) : -1;
  const inspectGlyph = inspectPos !== -1 ? inspectList[inspectPos] : null;
  // The size of the cards: in the row over the glyphs, and in the menu of the search while the inspector takes that row's room
  const cardSizer = (extra) => (
    <div className={cn('flex items-center gap-0.5', extra)} role="group" aria-label="Card size">
      <button type="button" onClick={() => changeCardSize(-1)} disabled={CARD_SIZE_ORDER.indexOf(cardSize) === 0} className="tap-more p-1 rounded-md hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-gray-800 dark:hover:text-gray-200 disabled:opacity-40 disabled:pointer-events-none" title="Smaller cards (−)" aria-label="Smaller cards"><ZoomOut size={14} /></button>
      <input type="range" min={0} max={CARD_SIZE_ORDER.length - 1} step={1} value={CARD_SIZE_ORDER.indexOf(cardSize)} onChange={(e) => setCardSize(CARD_SIZE_ORDER[Number(e.target.value)])} className="range-input w-20 sm:w-24 mx-1" aria-label="Card size" title="Card size (+ / −)" />
      <button type="button" onClick={() => changeCardSize(1)} disabled={CARD_SIZE_ORDER.indexOf(cardSize) === CARD_SIZE_ORDER.length - 1} className="tap-more p-1 rounded-md hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-gray-800 dark:hover:text-gray-200 disabled:opacity-40 disabled:pointer-events-none" title="Bigger cards (+)" aria-label="Bigger cards"><ZoomIn size={14} /></button>
    </div>
  );
  // The page that shows a glyph, so stepping in the inspector turns the grid's page with it
  const pageOf = (glyphIndex) => {
    if (viewMode === 'errors') {
      const i = errorGlyphs.findIndex(g => g.index === glyphIndex);
      return i === -1 || errorGlyphs.length <= ERROR_VIEW_PAGE_SIZE ? null : Math.floor(i / ERROR_VIEW_PAGE_SIZE) + 1;
    }
    if (viewMode === 'block') {
      const list = activeBlock?.glyphs || [];
      const i = list.findIndex(g => g.index === glyphIndex);
      return i === -1 || list.length <= LARGE_BLOCK_THRESHOLD ? null : Math.floor(i / LARGE_BLOCK_PAGE_SIZE) + 1;
    }
    if (viewMode === 'all') {
      const p = paginatedBlocks.findIndex(bs => bs.some(b => b.glyphs.some(g => g.index === glyphIndex)));
      return p === -1 ? null : p + 1;
    }
    return null;
  };
  const inspectStep = (dir) => {
    const next = inspectList[inspectPos + dir];
    if (!next) return;
    setInspectIndex(next.index);
    setFocusedGlyphIndex(next.index);
    const p = pageOf(next.index);
    if (p !== null && p !== page) setCurrentPage(p);
  };
  const isSearching = searchTerm.trim().length > 0;
  const toggleSelectOne = (idx) => setSelectedIndices(prev => { const n = new Set(prev); if (n.has(idx)) n.delete(idx); else n.add(idx); return n; });
  const copySelectedText = async () => {
    // On-screen order first, then selected glyphs that the search hides now
    const shown = screenOrder.filter(g => selectedIndices.has(g.index));
    const shownIds = new Set(shown.map(g => g.index));
    const hidden = glyphs.filter(g => selectedIndices.has(g.index) && !shownIds.has(g.index));
    // A ligature or conjunct gives the characters that make it, as its card shows
    const text = [...shown, ...hidden].map(g => (hasUnicode(g) ? String.fromCodePoint(g.unicode) : g.seq || '')).join('');
    if (!text) { toast.error('The selected glyphs have no Unicode characters.'); return; }
    try { await navigator.clipboard.writeText(text); toast.success(`Copied ${plural(Array.from(text).length, 'character')}.`); }
    catch { toast.error('Could not access the clipboard.'); }
  };

  // Clipping view: fixed this visit (newest first), and earlier fixes in this font when asked for
  // Only fixes of glyphs still in the list, as the Clipping view shows them
  const selectGlyphList = (list) => setSelectedIndices(prev => { const n = new Set(prev); list.forEach(g => n.add(g.index)); return n; });
  const renderFixedSection = (title, hint, list, key) => {
    const shown = showAllFixed ? list : list.slice(0, FIXED_SECTION_LIMIT);
    return (
      <section key={key} className="mt-8 pt-5 border-t border-gray-200 dark:border-gray-800" aria-label={title}>
        <div className="mb-3 flex items-center flex-wrap gap-x-3 gap-y-1.5">
          <h3 className="text-base font-semibold text-gray-700 dark:text-gray-200 flex items-center gap-2"><CheckCircle2 size={16} className="text-brand-600 dark:text-brand-400" /> {title} ({list.length.toLocaleString()})</h3>
          <Button variant="ghost" size="xs" onClick={() => selectGlyphList(list)} title="Add these glyphs to the selection"><CheckSquare size={14} /> Select these</Button>
          <span className="w-full text-xs text-gray-500 dark:text-gray-400">{hint}</span>
        </div>
        <div className="glyph-grid" role="list" aria-label={title}>{shown.map(renderGlyphCard)}</div>
        {shown.length < list.length && (
          <div className="mt-3 text-center"><Button variant="secondary" size="sm" onClick={() => setShowAllFixed(true)}>Show all {list.length.toLocaleString()}</Button></div>
        )}
      </section>
    );
  };

  const renderGlyphCard = (g, i) => (
    <GlyphCard
      key={g.index}
      g={g}
      comparisonG={getComparisonGlyph(g)}
      settings={getSettingsForGlyph(g.index)}
      ownPosition={hasOwnPosition(g.index)}
      isSelected={selectedIndices.has(g.index)}
      isError={errorIndices.has(g.index)}
      onSelect={handleSelectGlyph}
      onUpdatePosition={handleUpdateGlyphPos}
      onDragEnd={handleDragEnd}
      onInspect={handleInspect}
      onFocusGlyph={setFocusedGlyphIndex}
      showGuidelines={showGuidelines}
      isFocused={focusedGlyphIndex === g.index}
      isTabStop={tabStopIndex === g.index}
      exportOptions={exportOptions}
      early={i < 60}
    />
  );

  return (
    <div onDragOver={handleDragOver} onDragLeave={handleDragLeave} onDrop={handleDrop} className="app-shell flex flex-col app-backdrop text-gray-800 dark:text-gray-100 font-sans relative overflow-hidden">
      {/* Screen readers: keyboard navigation moves a highlight, not DOM focus, so announce it */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {(() => {
          if (focusedGlyphIndex === null) return '';
          const g = glyphs.find(x => x.index === focusedGlyphIndex);
          if (!g) return '';
          const pos = navGlyphs.findIndex(x => x.index === g.index);
          return `${g.seq || (g.unicode !== undefined ? String.fromCodePoint(g.unicode) : '')} ${g.hex}, ${g.unicodeName}${pos >= 0 ? `, ${(pos + 1).toLocaleString()} of ${navGlyphs.length.toLocaleString()}` : ''}${selectedIndices.has(g.index) ? ', selected' : ''}`;
        })()}
      </div>
      <ToastRoom /><Toaster position={messagesAt === 'top' ? 'top-center' : 'bottom-right'} containerClassName={messagesAt === 'line' ? 'app-toasts !hidden' : 'app-toasts'} containerStyle={{ ...(messagesAt === 'top' && { top: 98 }), bottom: `max(var(--toast-over, 0px), calc(var(--toast-lift, 0px) + ${hasSelection && !isToolView ? (isPhone && totalPages > 1 ? 184 : 136) : 64}px))` /* (a screen with bars of its own at the bottom lifts the toasts over them by setting --toast-lift) */ }} toastOptions={{ className: 'text-sm', success: { iconTheme: { primary: 'rgb(var(--ink))', secondary: 'rgb(var(--paper))' } }, style: { borderRadius: '8px', background: 'rgb(var(--paper))', color: 'rgb(var(--ink))', border: '1px solid rgb(var(--edge))' } }} />

      <ShortcutsModal isOpen={showShortcuts} onClose={() => setShowShortcuts(false)} />

      <ExportOptionsModal isOpen={cssModalOpen} title="CSS snippet" onClose={() => setCssModalOpen(false)}>
        <div className="bg-gray-100 dark:bg-gray-800 p-4 rounded-lg tabular-nums text-xs overflow-x-auto relative">
          <button type="button" onClick={copyCSS} className="absolute top-2 right-2 p-1.5 bg-white dark:bg-gray-700 rounded shadow hover:text-brand-600 dark:hover:text-brand-300 transition-colors" title="Copy"><Copy size={14} /></button>
          <pre className="text-gray-700 dark:text-gray-300 whitespace-pre-wrap">{generatedCSS}</pre>
        </div>
        <div className="text-xs text-gray-500 dark:text-gray-400">This snippet assumes the font files (<code>{cssFileBase}.woff2</code>, <code>.woff</code>, <code>.{sfntType.ext}</code>) are in the same directory as the CSS file. Remove the lines for formats you don't ship.</div>
        <div className="flex justify-end gap-2 flex-wrap">
          <Button onClick={executeCSSDownload} size="sm" variant="secondary"><Download size={14} /> .css only</Button>
          <Button onClick={() => withLicenseCheck('Making a webfont kit', 'webfont', downloadWebfontKit)} size="sm" disabled={isProcessing} className="whitespace-normal text-left"><Package size={14} className="shrink-0" /> Webfont kit (CSS + WOFF2 + WOFF + {sfntType.ext.toUpperCase()})</Button>
        </div>
      </ExportOptionsModal>

      <SubsetDialog state={subsetModal} setState={setSubsetModal} onConfirm={() => withLicenseCheck('Subsetting', 'subset', executeSubsetExport)}
        targetCount={subsetTargetCount} available={fontCodes} symbolMap={!!font?.symbolMap} scope={exportScope === 'all' ? (activeFont && activeFont.glyphs.length < activeFont.originalCount ? 'remaining' : 'all') : exportScope} isVariable={isVariable} instanceName={instanceLabel} />

      <SpriteDialog state={spriteModal} setState={setSpriteModal} onConfirm={executeSpriteExport} glyphCount={exportPool.length} scope={exportScope} hiddenCount={hiddenGlyphs.length} hasColour={!!activeFont?.color} />

      {/* After the dialogs so a licence warning opened from one of them shows on top */}
      <ConfirmationModal isOpen={confirmState.isOpen} title={confirmState.title} message={confirmState.message} confirmText={confirmState.confirmText} onConfirm={confirmState.onConfirm} onCancel={closeConfirm} isDangerous={confirmState.isDangerous} />

      <div role="status" className="sr-only">{isBusy ? 'Loading fonts…' : ''}</div>
      {isBusy && (<div aria-hidden="true" className="absolute inset-0 z-[60] bg-white/50 dark:bg-black/50 backdrop-blur-sm flex items-center justify-center"><div className="bg-white dark:bg-gray-800 p-4 rounded-xl shadow-xl flex items-center gap-3"><Loader2 className="animate-spin text-brand-600 dark:text-brand-400" size={24} /><span className="font-semibold text-gray-700 dark:text-gray-200">Loading fonts…</span></div></div>)}
      {isDragging && (<div className="absolute inset-0 z-50 bg-press/90 flex flex-col items-center justify-center text-onpress backdrop-blur-sm pointer-events-none"><Upload size={64} className="mb-4 animate-bounce" /><h2 className="text-3xl font-semibold">Drop fonts here</h2><p className="text-onpress/80 mt-2">TTF, OTF, WOFF, WOFF2 and TTC collections</p></div>)}

            {!labChrome && !atHome && <header className="min-h-14 sm:min-h-16 py-2 bg-white/85 dark:bg-gray-900/85 backdrop-blur border-b border-gray-200/80 dark:border-gray-800 flex flex-wrap items-center justify-between pl-2 pr-3 sm:pr-4 lg:pr-6 md:pl-0 shrink-0 z-30 gap-x-2 sm:gap-x-3 gap-y-2">
          {/* On phones this group is "display: contents", so the search box can take its own row.
              Wider, it never shrinks below its content: when the sidebar and the inspector leave
              little room, its buttons and then the buttons on the right move to a second row
              instead of being cut off. */}
          <div className="contents sm:flex sm:flex-wrap items-center gap-x-3 gap-y-2 flex-1 sm:min-w-min">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <Button data-menu-button variant="ghost" size="icon" onClick={() => setIsSidebarOpen(true)} title={!hasPanel ? 'Show the open fonts' : pageView ? 'Open the side panel: fonts, settings and export' : 'Open the side panel: fonts, settings, export, blocks'} aria-label={!hasPanel ? 'Show the open fonts' : 'Open the side panel'} className="md:hidden"><Menu size={20} /></Button>
              {/* The logo sits above the main menu's rail; the name of the place you are in always shows */}
              <span className="shrink-0 md:pl-5 lg:pl-4"><span className="lg:hidden"><AppLogo compact onHome={goHome} /></span><span className="hidden lg:block"><AppLogo onHome={goHome} /></span></span>
              <span className="hidden sm:block w-px h-7 bg-gray-200 dark:bg-gray-700" aria-hidden="true" />
              {(() => { const it = navItem(place); const Icon = it.icon; return (
                <h1 className="flex items-center gap-2 text-sm font-semibold text-gray-800 dark:text-gray-100 min-w-0 shrink-0"><Icon size={16} className="shrink-0 text-brand-600 dark:text-brand-400" /><span className="truncate">{it.title}</span></h1>
              ); })()}
            </div>
            {/* Glyph search only where there are glyphs to find */}
            {!pageView && font && (
            <div className="relative order-last basis-full sm:order-none sm:basis-36 sm:grow max-w-none sm:max-w-md w-full sm:w-auto sm:min-w-[9rem] flex items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 dark:text-gray-400" size={16} />
                <input ref={searchInputRef} type="text" aria-label="Search glyphs" placeholder="Search glyphs…" value={searchInput} onChange={handleSearchChange} className="w-full pl-9 pr-9 2xl:pr-16 py-2 bg-gray-100 dark:bg-gray-800/80 border border-transparent focus:border-brand-300 dark:focus:border-brand-700 rounded-xl text-sm focus:ring-4 focus:ring-brand-500/15 outline-none transition" />
                {searchInput ? (
                  <button type="button" onClick={() => { setSearchInput(''); setCurrentPage(1); searchInputRef.current?.focus(); }} className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-md text-gray-500 dark:text-gray-400 hover:text-gray-600 hover:bg-gray-200 dark:hover:text-gray-200 dark:hover:bg-gray-700" title="Clear search"><X size={14} /></button>
                ) : (
                  <kbd className="hidden 2xl:block absolute right-2 top-1/2 -translate-y-1/2 text-[10px] tabular-nums text-gray-500 dark:text-gray-400 border border-gray-200 dark:border-gray-700 rounded px-1.5 py-0.5 bg-white dark:bg-gray-900">{MOD_KEY} F</kbd>
                )}
              </div>
              <div className="relative" ref={searchMenuRef}>
                <button type="button" aria-haspopup="true" aria-expanded={isSearchMenuOpen} aria-label="Search options" onClick={() => setIsSearchMenuOpen(!isSearchMenuOpen)} className={cn("p-2 rounded-xl border transition-all", isSearchMenuOpen ? "bg-brand-100 text-brand-700 border-brand-200 dark:bg-brand-900/40 dark:text-brand-300 dark:border-brand-800" : "bg-gray-100 text-gray-600 border-transparent hover:bg-gray-200 dark:bg-gray-800/80 dark:text-gray-400 dark:hover:bg-gray-700")} title={inspectGlyph ? 'Search filters and card size' : 'Search filters'}><Filter size={18} /></button>
                {isSearchMenuOpen && (
                  <div className="absolute right-0 top-full mt-2 w-56 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl shadow-xl p-3 z-50 animate-pop">
                    <h4 className="text-[11px] font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-2 flex items-center gap-2"><Settings2 size={12} /> Search by</h4>
                    <div className="space-y-1">
                      {[['unicode', 'Unicode / Hex', 'U+0041, 0041'], ['character', 'Smart character', 'A, অ, ©'], ['name', 'Glyph / Unicode name', 'latin capital']].map(([key, label, hint]) => (
                        <label key={key} className="flex items-center gap-2.5 text-sm cursor-pointer select-none rounded-lg px-2 py-1.5 hover:bg-gray-50 dark:hover:bg-gray-800">
                          <input type="checkbox" checked={searchConfig[key]} onChange={(e) => { setSearchConfig(p => ({ ...p, [key]: e.target.checked })); setCurrentPage(1); }} className="rounded text-brand-600 dark:text-brand-400 focus:ring-brand-500" />
                          <span className="flex-1 text-gray-700 dark:text-gray-300">{label}<span className="block text-[10px] text-gray-500 dark:text-gray-400 tabular-nums">{hint}</span></span>
                        </label>
                      ))}
                    </div>
                    {inspectGlyph && <div className="hidden lg:max-2xl:block mt-3 pt-3 border-t border-gray-200 dark:border-gray-800">
                      <h4 className="text-[11px] font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-2">Card size</h4>
                      {cardSizer('-ml-1')}
                    </div>}
                  </div>
                )}
              </div>
            </div>
            )}
            {(viewMode === 'block' || viewMode === 'errors') && (<Button variant="secondary" size="sm" onClick={showAll} title="Back to glyphs"><ChevronLeft size={14} /> <span className="hidden md:inline">Back to glyphs</span></Button>)}
            {place === 'overview' && font && (
              <div role="tablist" aria-label="Overview pages" onKeyDown={tabKeys} className="flex bg-gray-100 dark:bg-gray-800 p-0.5 rounded-lg">
                {[['overview', 'Summary'], ['kerning', 'Kerning'], ['specimen', 'Specimen']].map(([id, label]) => (
                  <button key={id} type="button" role="tab" aria-selected={viewMode === id} tabIndex={viewMode === id ? 0 : -1} onClick={() => { if (viewMode !== id) goToView(id); }} className={cn('px-2.5 py-1 rounded-md text-xs font-medium', viewMode === id ? 'bg-white dark:bg-gray-700 shadow-sm text-gray-900 dark:text-white' : 'text-gray-600 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200')}>{label}</button>
                ))}
              </div>
            )}
            {font && errorGlyphs.length > 0 && !isToolView && (
              <button type="button" onClick={() => (viewMode === 'errors' ? showAll() : goToView('errors'))} className={cn("flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors whitespace-nowrap", viewMode === 'errors' ? "bg-red-600 text-white border-red-600" : "bg-red-50 text-red-700 border-red-200 hover:bg-red-100 dark:bg-red-950/40 dark:text-red-400 dark:border-red-900 dark:hover:bg-red-900/50")} title="Show glyphs that are cut off by the canvas" aria-label={plural(errorGlyphs.length, 'clipping glyph')}>
                <AlertTriangle size={14} /> {errorGlyphs.length.toLocaleString()}<span className="hidden lg:inline"> clipping</span>
              </button>
            )}
          </div>
          <div className="flex items-center gap-1 sm:gap-1.5 ml-auto">
            {/* Undo, redo and reset change glyph settings, which the tool views don't show */}
            {!isToolView && font && (
              <>
                <Button variant="ghost" size="icon" onClick={handleUndo} disabled={!canUndo} title={`Undo (${MOD_KEY}+Z)`}><Undo2 size={18} /></Button>
                <Button variant="ghost" size="icon" onClick={handleRedo} disabled={!canRedo} title={`Redo (${MOD_KEY}+Y)`}><Redo2 size={18} /></Button>
                <Button variant="ghost" size="icon" onClick={handleReset} disabled={!font || (Object.keys(overrides).length === 0 && Object.keys(DEFAULT_SETTINGS).every(k => globalSettings[k] === DEFAULT_SETTINGS[k]))} title="Reset the glyph settings and this font's per-glyph changes"><RotateCcw size={18} /></Button>
                <div className="hidden md:block w-px h-6 bg-gray-200 dark:bg-gray-700 mx-1" />
              </>
            )}
            {font && !isToolView && <Button variant="ghost" size="sm" onClick={() => editActiveInLab('check')} title="Change this font in the Studio: glyphs, spacing, kerning, features, names" className="text-brand-700 dark:text-brand-300"><FlaskConical size={16} /><span className="hidden lg:inline">Edit in Studio</span></Button>}
            {canInstall && <Button variant="ghost" size="icon" onClick={() => installApp()} title="Install GlyphScopeX as an app: its own window, and it works offline" aria-label="Install GlyphScopeX as an app"><MonitorDown size={18} /></Button>}
            <Button variant="ghost" size="icon" onClick={() => setDarkMode(d => !d)} title={darkMode ? 'Switch to light theme' : 'Switch to dark theme'} aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}>
              {darkMode ? <Sun size={18} /> : <Moon size={18} />}
            </Button>
            {font && !isToolView && !atHome && (
              <div className="flex items-center gap-2 sm:pl-2 sm:ml-1 sm:border-l border-gray-200 dark:border-gray-700">
                {/* Small screens: one button that opens every download choice */}
                <Button variant="primary" size="sm" onClick={() => setIsDownloadSheetOpen(true)} disabled={glyphs.length === 0} title="Download" className="md:hidden">{isProcessing ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}<span className="max-[359px]:hidden">Download</span></Button>
                <Button variant="secondary" size="sm" onClick={() => handleDownload('view')} disabled={isProcessing || visibleGlyphs.length === 0} title="Download the glyphs on this page" className="hidden md:flex">{isProcessing ? <Loader2 size={14} className="animate-spin" /> : <FileDown size={14} />}<span className="hidden xl:inline">This page</span></Button>
                {isSearching ? (
                  <Button variant="primary" size="sm" onClick={() => handleDownload('results')} disabled={isProcessing || filteredGlyphs.length === 0} title="Download every search result" className="hidden md:flex">{isProcessing ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}<span className="hidden sm:inline">Results ({filteredGlyphs.length.toLocaleString()})</span></Button>
                ) : (
                  <Button variant="primary" size="sm" onClick={() => handleDownload('all')} disabled={isProcessing || glyphs.length === 0} title={hiddenGlyphs.length ? `Download the ${glyphs.length.toLocaleString()} glyphs with a character. ${hiddenGlyphs.length.toLocaleString()} without one are left out: Unicode only is on` : `Download all ${glyphs.length.toLocaleString()} glyphs`} className="hidden md:flex">{isProcessing ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}<span className="hidden sm:inline">Download all</span></Button>
                )}
              </div>
            )}
          </div>
        </header>}

      <div className="flex-1 min-h-0 flex relative">
      {labChrome !== 'full' && !atHome && <AppNav current={place} onGo={goToPlace} hasFont={!!font}
        panelOpen={isSidebarOpen} hasPanel={hasPanel} onTogglePanel={() => setIsSidebarOpen(o => !o)} onShortcuts={() => setShowShortcuts(true)}
        fonts={{ fontList, activeFontIndex, switchFont, removeFont: requestRemoveFont, handleFileUpload, rememberFonts, setRememberFonts }} />}
      {/* Small screens: the sidebar floats over the content; tap outside to close */}
      {isSidebarOpen && <div className="md:hidden fixed inset-0 z-[45] bg-gray-950/40 backdrop-blur-[1px]" onClick={() => setIsSidebarOpen(false)} aria-hidden="true" />}
      <Sidebar
        isSidebarOpen={isSidebarOpen} floats={isPhone} fontsOnly={!hasPanel} setIsSidebarOpen={setIsSidebarOpen} sidebarTab={sidebarTab} setSidebarTab={setSidebarTab} sidebarWidth={sidebarWidth} setSidebarWidth={setSidebarWidth}
        fontList={fontList} activeFontIndex={activeFontIndex} switchFont={switchFont} removeFont={requestRemoveFont} handleFileUpload={handleFileUpload}
        font={font} exportFormat={exportFormat} setExportFormat={setExportFormat} pngScale={pngScale} setPngScale={setPngScale} preset={preset}
        currentSettings={currentSettings} globalSettings={globalSettings} selectionCount={selectedIndices.size} updateSettings={updateSettings} commitSettingChange={commitSettingChange} performAutoFit={performAutoFit}
        filenamePattern={filenamePattern} setFilenamePattern={setFilenamePattern} ligaturePattern={ligaturePattern} setLigaturePattern={setLigaturePattern}
        filterMode={filterMode} handleModeSwitch={handleModeSwitch}
        blocks={blocks} activeBlock={viewMode === 'block' ? activeBlock : null} onViewBlock={viewBlock}
        errorIndices={errorIndices} onDownloadBlock={(b) => handleDownload('block', b)} onDeleteBlock={requestDeleteBlock} blocksMatching={!!searchTerm.trim()}
        selectedIndices={selectedIndices} onSelectBlock={selectBlock}
        compareFontIndex={compareFontIndex} setCompareFontIndex={setCompareFontIndex}
        showGuidelines={showGuidelines} setShowGuidelines={setShowGuidelines}
        onHome={goHome}
        handleLab={() => editActiveInLab()} handleTypeTester={() => (viewMode === 'tester' ? showAll() : goToView('tester'))} testerOpen={viewMode === 'tester'} compareOpen={viewMode === 'compare'} compareTab={compareTab} setCompareTab={setCompareTab} compareSlotRef={setCompareSlot} handleCompare={() => (viewMode === 'compare' ? showAll() : goToView('compare'))} activeView={viewMode} testerSlotRef={setTesterSlot} testerExportSlotRef={setTesterExportSlot} testerTab={testerTab} setTesterTab={setTesterTab} handleSubsetExport={handleSubsetClick} handleSpriteExport={() => setSpriteModal(p => ({ ...p, isOpen: true }))} handleCSSExport={() => setCssModalOpen(true)}
        handleIconPack={() => withLicenseCheck('Making an icon pack', 'subset', exportIconPack)}
        handleKerning={() => (viewMode === 'kerning' ? showAll() : goToView('kerning'))}
        handleSpecimen={() => (viewMode === 'specimen' ? showAll() : goToView('specimen'))}
        handleAutoCanvasResize={handleAutoCanvasResize}
        variationCoords={activeCoords} instanceName={activeInstanceName} onVariationChange={setActiveVariation}
        onExportInstance={() => withLicenseCheck('Exporting an instance', 'instance', () => exportStaticInstances('current'))} onExportAllInstances={() => withLicenseCheck('Exporting instances', 'instance', () => exportStaticInstances('all'))}
        isProcessing={isProcessing}
        zipLayout={zipLayout} setZipLayout={setZipLayout} includeManifest={includeManifest} setIncludeManifest={setIncludeManifest}
        exportOptions={exportOptions} setExportOptions={setExportOptions}
        rememberFonts={rememberFonts} setRememberFonts={setRememberFonts}
        colorInfo={activeFont?.color || null} colorsNote={colorNote(activeFont)}
        sampleGlyph={(visibleGlyphs.length ? visibleGlyphs : glyphs).find(g => hasUnicode(g) && /\p{L}/u.test(String.fromCodePoint(g.unicode))) || glyphs[0] || null} sampleUnencoded={(visibleGlyphs.length ? visibleGlyphs : glyphs).find(g => !hasUnicode(g) && g.index > 0) || [...glyphs, ...hiddenGlyphs].find(g => !hasUnicode(g) && g.seq) || [...glyphs, ...hiddenGlyphs].find(g => !hasUnicode(g) && g.index > 0) || null} exportFontName={font ? exportFontName() : 'font'} blockNameOf={blockNameOf}
      />

      <main ref={mainRef} className={cn('flex-1 flex flex-col h-full overflow-hidden relative min-w-0', labChrome !== 'full' && !atHome && 'pb-[calc(4rem+max(0.25rem,env(safe-area-inset-bottom)))] md:pb-0')}>

        {font && !isToolView && !atHome && (
          <div className="px-3 sm:px-4 lg:px-8 py-2 border-b border-gray-200/70 dark:border-gray-800 bg-white/60 dark:bg-gray-900/40 flex items-center gap-x-2 gap-y-1 flex-wrap text-xs text-gray-500 dark:text-gray-400 shrink-0">
            <span className="font-semibold text-gray-800 dark:text-gray-100 truncate max-w-[10rem] sm:max-w-[16rem]" title={activeFont.fileName}>{activeFont.name}</span>
            {isVariable && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-brand-100 text-brand-700 dark:bg-brand-900/40 dark:text-brand-300 font-medium" title={activeCoordsKey}><Sparkles size={11} /> {activeInstanceName}</span>
            )}
            <span className="text-gray-300 dark:text-gray-600">•</span>
            <span>{searchTerm ? `${filteredGlyphs.length.toLocaleString()} of ` : ''}{plural(glyphs.length, 'glyph')}</span>
            <span className="text-gray-300 dark:text-gray-600">•</span>
            <span>{plural(blocks.length, 'block')}</span>
            <span className="text-gray-300 dark:text-gray-600">•</span>
            {hiddenGlyphs.length > 0
              ? <button type="button" onClick={() => handleModeSwitch('all')} className="tap-more hover:text-brand-600 dark:hover:text-brand-400 underline decoration-dotted underline-offset-2" title="Show every glyph, also ligatures, conjuncts and alternates, which have no character of their own">Unicode only, {hiddenGlyphs.length.toLocaleString()} hidden</button>
              : filterMode === 'all' && activeFont.glyphs.some(g => !hasUnicode(g))
              ? <button type="button" onClick={() => handleModeSwitch('unicode')} className="tap-more hover:text-brand-600 dark:hover:text-brand-400 underline decoration-dotted underline-offset-2" title="Show only the glyphs with a character">All glyphs</button>
              : <span>All glyphs</span>}
            {damaged > 0 && (<><span className="text-gray-300 dark:text-gray-600">•</span><span className="text-red-600 dark:text-red-400 font-medium" title="Their outlines can't be read from the font file, so they are shown empty and left out of downloads">{damaged.toLocaleString()} damaged</span></>)}
            {selectedIndices.size > 0 && (<><span className="text-gray-300 dark:text-gray-600">•</span><span className="text-brand-600 dark:text-brand-400 font-medium">{selectedIndices.size.toLocaleString()} selected</span></>)}
            {activeFont.removed?.length > 0 && (<><span className="text-gray-300 dark:text-gray-600">•</span><button type="button" onClick={restoreRemovedGlyphs} className="tap-more hover:text-brand-600 dark:hover:text-brand-400 underline decoration-dotted underline-offset-2" title="Put the removed glyphs back">{activeFont.removed.length.toLocaleString()} removed · Restore</button></>)}
            <div className="ml-auto flex items-center gap-3">
              <span className="hidden lg:inline tabular-nums text-[11px]" title="Export format, PNG scale and canvas size">{exportFormat === 'both' ? 'SVG + PNG' : exportFormat.toUpperCase()}{exportFormat !== 'svg' ? ` @${pngScale}x` : ''} · {exportOptions.trim ? 'trimmed to ink' : `${globalSettings.canvasWidth}×${globalSettings.canvasHeight}`}{exportOptions.currentColor ? ' · currentColor' : ''}</span>
              {cardSizer(inspectGlyph && 'lg:max-2xl:hidden')}
            </div>
          </div>
        )}

        {/* Re-mount the scroll area when the font changes so the scroll position resets (not on the pages that show
            every open font: Compare would forget its pair) */}
        {atHome && (() => { const first = { fonts: fontList.map(f => ({ id: f.id, name: f.name })), shown: font ? activeFontIndex : -1, onFont: (i) => { showFont(i); goToPlace('glyphs'); }, onTask: doTask, onOpenFonts: handleFileUpload, onGo: goToPlace, onLab: openLabScreen, onProject: (projectId) => { setLabRequest({ projectId }); goToView('lab'); }, darkMode, onToggleDark: () => setDarkMode(d => !d), onInstall: canInstall ? () => installApp() : null }; return <Home {...first} />; })()}
        <div ref={contentScrollRef} className={atHome ? 'hidden' : viewMode === 'lab' ? 'flex-1 min-h-0 relative overflow-hidden' : `flex-1 overflow-y-auto p-3 sm:p-4 lg:p-6 relative custom-scrollbar ${CARD_SIZES[cardSize] <= CARD_COMPACT_MAX ? 'cards-compact' : ''}`} key={['lab', 'compare', 'tester'].includes(viewMode) ? viewMode : activeFontKey} style={{ '--card-min': `${CARD_SIZES[cardSize]}px` }}>
          {atHome ? null : !font && viewMode !== 'lab' && viewMode !== 'tester' ? (
            <StartPage view={viewMode} onOpenFonts={handleFileUpload} />
          ) : (
            <>
              {viewMode === 'overview' && activeFont && (
                <FontOverview
                  key={activeFontKey}
                  fontEntry={activeFont}
                  coords={activeCoords}
                  styleLabel={styleLabel}
                  unicodeBlocks={unicodeData?.blocks}
                  onViewBlock={(name, start, end) => {
                    // A block reached only through a glyph's other code points has no grid block: search its range
                    if (!blocks.some(b => b.name === name) && start !== undefined && glyphs.some(g => g.alts?.some(c => c >= start && c <= end))) {
                      setSearchConfig(c => (c.unicode ? c : { ...c, unicode: true }));
                      setSearchInput(`U+${toHex(start)}-U+${toHex(end)}`); setActiveBlockName(null); goToView('all'); return;
                    }
                    setSearchInput(''); setActiveBlockName(name); goToView('block');
                  }}
                />
              )}
              {['kerning', 'specimen'].includes(viewMode) && activeFont && (
                <ViewErrorBoundary key={`${viewMode}-${activeFontKey}`} onClose={showAll}>
                <Suspense fallback={<div className="py-24 text-center text-sm text-gray-500 dark:text-gray-400">Loading…</div>}>
                  {viewMode === 'kerning' && <KerningView key={activeFontKey} fontEntry={activeFont} coords={activeCoords} styleLabel={styleLabel} />}
                  {viewMode === 'specimen' && <SpecimenView key={activeFontKey} fontEntry={activeFont} coords={activeCoords} styleLabel={styleLabel} />}
                </Suspense>
                </ViewErrorBoundary>
              )}
              {viewMode === 'compare' && (
                <ViewErrorBoundary key="compare" onClose={showAll}>
                  <Suspense fallback={<div className="py-24 text-center text-sm text-gray-500 dark:text-gray-400">Loading…</div>}>
                    <CompareStudio initialPair={comparePair} fontList={fontList} variations={variationsByFont} onVariationChange={(id, coords) => setVariationsByFont(prev => ({ ...prev, [id]: coords }))} unicodeBlocks={unicodeData?.blocks} slot={compareSlot} tab={compareTab} sidebarOpen={isSidebarOpen} onClose={showAll} onOpenFonts={handleFileUpload} onShowSettings={() => setIsSidebarOpen(true)} />
                  </Suspense>
                </ViewErrorBoundary>
              )}
              {viewMode === 'lab' && (
                <ViewErrorBoundary key="lab" onClose={showAll}>
                  <Suspense fallback={<div className="py-24 text-center text-sm text-gray-500 dark:text-gray-400">Loading…</div>}>
                    <Studio onLeave={goHome} fontList={fontList} activeFontId={fontList[activeFontIndex]?.id ?? null} onOpenFonts={handleFileUpload} onAddFont={addLabFont} onCompare={compareLabFont} onTester={() => { setTesterFontId(lastLabFontRef.current); goToView('tester'); }} request={labRequest} onRequestDone={() => setLabRequest(null)} onChrome={setLabChrome} darkMode={darkMode} onToggleDark={() => setDarkMode(d => !d)} />
                  </Suspense>
                </ViewErrorBoundary>
              )}
              {viewMode === 'tester' && <ViewErrorBoundary key={`tester-${testerKey}`} onClose={showAll}><Suspense fallback={<div className="py-24 text-center text-sm text-gray-500 dark:text-gray-400">Loading…</div>}><TypeTester key={testerKey} fontList={fontList} mainFont={fontList.find(f => f.id === testerFontId) || activeFont || null} darkMode={darkMode} variations={variationsByFont} onVariationChange={(id, coords) => setVariationsByFont(prev => ({ ...prev, [id]: coords }))} settingsSlot={testerSlot} exportSlot={testerExportSlot} onOpenFonts={handleFileUpload} onShowSettings={() => { setTesterTab('customize'); setIsSidebarOpen(true); }} /></Suspense></ViewErrorBoundary>}

              {(viewMode === 'block' || viewMode === 'errors') && (
                <div>
                  <div className="mb-4 sm:mb-6 flex items-center justify-between gap-x-4 gap-y-2 flex-wrap">
                    <div className="flex items-center flex-wrap gap-x-4 gap-y-2">
                      <h2 className="text-xl font-semibold text-gray-800 dark:text-white flex items-center gap-2">
                        {viewMode === 'errors' ? <span className="flex items-center gap-2"><AlertTriangle size={20} className="text-red-500 shrink-0" /> Clipping errors</span> : <span>{activeBlock?.name || activeBlockName}</span>}
                      </h2>
                      {viewMode === 'errors' && errorGlyphs.length > 0 && (
                        <div className="flex items-center flex-wrap gap-2 sm:ml-4 sm:border-l sm:pl-4 border-gray-300 dark:border-gray-700">
                          {totalPages > 1 && <Button variant="ghost" size="xs" onClick={() => setSelectedIndices(prev => { const n = new Set(prev); visibleGlyphs.forEach(g => n.add(g.index)); return n; })} title="Select every glyph on this page"><CheckSquare size={14} /> Select page</Button>}
                          <Button variant="ghost" size="xs" onClick={() => setSelectedIndices(prev => { const n = new Set(prev); errorGlyphs.forEach(g => n.add(g.index)); return n; })} title="Select every clipping glyph"><CheckSquare size={14} /> Select all ({errorGlyphs.length.toLocaleString()})</Button>
                          <Button variant="ghost" size="xs" onClick={() => fixClipping('move')} disabled={errorGlyphs.length === 0} title="Move the clipping glyphs (the selected ones, or all) just inside the canvas, keeping their size. Undo brings them back."><Move size={14} /> Move inside</Button>
                          <Button variant="ghost" size="xs" onClick={() => fixClipping('shrink')} disabled={errorGlyphs.length === 0} title="Make the clipping glyphs (the selected ones, or all) just small enough to fit, keeping their position. Undo brings them back."><Minimize2 size={14} /> Shrink to fit</Button>
                          <Button variant="ghost" size="xs" onClick={() => handleDownload('errors')} disabled={isProcessing || errorGlyphs.length === 0} title="Download all clipping glyphs"><Download size={14} /> Download</Button>
                        </div>
                      )}
                    </div>
                    {totalPages > 1 && (<span className="bg-brand-100 text-brand-700 dark:bg-brand-900/30 dark:text-brand-300 px-2 py-0.5 rounded text-xs tabular-nums">Page {page} of {totalPages}</span>)}
                    {viewMode === 'block' && activeBlock && (<span className="text-sm text-gray-500 dark:text-gray-400 tabular-nums">{formatRange(activeBlock.start, activeBlock.end)} • {plural(activeBlock.count, 'glyph')}</span>)}
                  </div>
                  {viewMode === 'errors' ? (
                    <div className="pb-32">
                      {visibleGlyphs.length > 0 ? (
                        <div className="glyph-grid" role="list" aria-label="Clipping glyphs">{visibleGlyphs.map(renderGlyphCard)}</div>
                      ) : fixedThisTime.length > 0 ? (
                        <div className="text-center mt-10 text-sm font-medium text-gray-600 dark:text-gray-300 flex items-center justify-center gap-2"><CheckCircle2 size={18} className="text-brand-600 dark:text-brand-400" /> All clipping glyphs are fixed.</div>
                      ) : (
                        <div className="text-gray-500 dark:text-gray-400 text-center mt-20">No clipping glyphs.</div>
                      )}
                      {fixedThisTime.length > 0 && renderFixedSection('Fixed this time', 'These stopped clipping while you were here, and are no longer selected. One that clips again goes back up.', fixedThisTime, 'fixed-now')}
                      {(fixedEarlier.length > 0 || showEarlierFixes) && (
                        <div className="mt-6">
                          <Button variant="ghost" size="sm" onClick={() => setShowEarlierFixes(v => !v)} aria-expanded={showEarlierFixes} title="Glyphs in this font whose clipping was fixed on an earlier visit, as they look now">
                            <History size={14} /> {showEarlierFixes ? 'Hide earlier fixes' : `Show earlier fixes (${fixedEarlier.length.toLocaleString()})`}
                          </Button>
                          {showEarlierFixes && fixedEarlier.length > 0 && renderFixedSection('Fixed earlier', 'Fixed on an earlier visit in this font, shown as they look now.', fixedEarlier, 'fixed-earlier')}
                        </div>
                      )}
                    </div>
                  ) : visibleGlyphs.length > 0 ? (
                    <div className="glyph-grid pb-32" role="list" aria-label="Glyphs">{visibleGlyphs.map(renderGlyphCard)}</div>
                  ) : (
                    <div className="text-gray-500 dark:text-gray-400 text-center mt-20">{searchTerm ? 'This block has no glyphs matching the current search.' : 'This block has no glyphs left in the working set.'}</div>
                  )}
                </div>
              )}

              {viewMode === 'all' && (
                <div className="pb-32 min-h-full">
                  {searchResult.named && (
                    <p className="mb-3 text-xs text-gray-600 dark:text-gray-300">
                      {searchAsText === searchTerm.trim() ? <>Showing the letters of “{searchTerm.trim()}”. </> : <>Showing the glyphs with “{searchTerm.trim()}” in their name. </>}
                      <button type="button" className="font-semibold text-brand-600 dark:text-brand-400 hover:underline" onClick={() => { setSearchAsText(searchAsText === searchTerm.trim() ? null : searchTerm.trim()); setCurrentPage(1); }}>{searchAsText === searchTerm.trim() ? 'Search names instead' : 'Show its letters instead'}</button>
                    </p>
                  )}
                  {(isSearching ? hiddenMatches > 0 : hiddenConjuncts > 0) && (
                    <p className="mb-3 text-xs text-gray-600 dark:text-gray-300">
                      {isSearching ? `${plural(hiddenMatches, 'more match', 'more matches')} among the glyphs without a character of their own.` : `${plural(hiddenConjuncts, 'ligature or conjunct is', 'ligatures and conjuncts are')} hidden, also from Download all: Unicode only is on.`}{' '}
                      <button type="button" className="tap-more font-semibold text-brand-600 dark:text-brand-400 hover:underline" onClick={() => handleModeSwitch('all')}>Show all glyphs</button>
                    </p>
                  )}
                  {(paginatedBlocks[page - 1] || []).slice(0, wholePage ? undefined : 1).map((block, nth) => {
                    const collapseKey = block.foldKey;
                    return (
                      <BlockSection
                        key={collapseKey}
                        first={nth === 0}
                        most={wholePage ? Infinity : stage ? 36 : 0}
                        block={block}
                        fullBlock={blocksByName.get(block.blockName)}
                        isCollapsed={collapsedBlocks.has(collapseKey)}
                        onToggleCollapse={() => setCollapsedBlocks(prev => { const n = new Set(prev); if (n.has(collapseKey)) n.delete(collapseKey); else n.add(collapseKey); return n; })}
                        errorIndices={errorIndices}
                        selectedIndices={selectedIndices}
                        onSelectBlock={selectBlock}
                        onDeleteBlock={requestDeleteBlock}
                        onDownloadBlock={(b) => handleDownload('block', b)}
                        matching={!!searchTerm.trim()}
                        getSettingsForGlyph={getSettingsForGlyph}
                        hasOwnPosition={hasOwnPosition}
                        getComparisonGlyph={getComparisonGlyph}
                        onSelectGlyph={handleSelectGlyph}
                        onUpdatePosition={handleUpdateGlyphPos}
                        onDragEnd={handleDragEnd}
                        onInspect={handleInspect}
                        onFocusGlyph={setFocusedGlyphIndex}
                        showGuidelines={showGuidelines}
                        focusedGlyphIndex={focusedGlyphIndex}
                        tabStopIndex={tabStopIndex}
                        exportOptions={exportOptions}
                      />
                    );
                  })}
                  {paginatedBlocks.length === 0 && (
                    <div className="text-center mt-20 space-y-2">
                      <Search size={32} className="mx-auto text-gray-300 dark:text-gray-700" />
                      <p className="text-gray-500 dark:text-gray-400">{searchTerm ? `No glyphs match “${searchTerm}”.` : 'This font has no glyphs to show in this mode.'}</p>
                      {searchTerm && (!searchConfig.unicode && !searchConfig.character && !searchConfig.name
                        ? <p className="text-xs text-amber-700 dark:text-amber-300">Every search type is switched off in the filter menu, so nothing can match. Turn one back on.</p>
                        : <p className="text-xs text-gray-500 dark:text-gray-400">Try a code point (U+0995), a range (0041-005A), pasted text{searchConfig.name ? ' or a glyph name (hyphen, letter ka)' : ', or turn on name search in the filter menu'}.</p>)}
                      {!searchTerm && filterMode === 'unicode' && activeFont.glyphs.length > 0 && (<>
                        <p className="text-xs text-gray-500 dark:text-gray-400">Unicode only is on, and the {plural(activeFont.glyphs.length, 'glyph')} in this font {activeFont.glyphs.length === 1 ? 'has' : 'have'} no Unicode characters.</p>
                        <Button variant="secondary" size="sm" className="mx-auto" onClick={() => handleModeSwitch('all')}>Show all glyphs</Button>
                      </>)}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {font && !isToolView && (<PaginationControls currentPage={page} setCurrentPage={(p) => { setCurrentPage(typeof p === 'function' ? p(page) : p); setFocusedGlyphIndex(null); }} totalPages={totalPages} />)}

        {isScanning && (
          <div className={cn("absolute right-3 sm:right-6 z-40 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 px-4 py-3 rounded-xl shadow-xl flex items-center gap-3 border border-gray-200 dark:border-gray-700 w-56", hasSelection && !isToolView ? "bottom-48 md:bottom-36" : "bottom-32 md:bottom-20")}>
            <Loader2 className="animate-spin text-brand-500 shrink-0" size={18} />
            <div className="flex-1">
              <div className="text-xs font-semibold">Checking for clipping…</div>
              <div className="mt-1.5 h-1 rounded-full bg-gray-100 dark:bg-gray-800 overflow-hidden"><div className="h-full bg-brand-500 transition-all" style={{ width: `${scanProgress}%` }} /></div>
            </div>
          </div>
        )}

        {selectedIndices.size > 0 && !isToolView && !atHome && (
          <div
            ref={floatingElRef}
            onPointerDown={handleFloatingPointerDown} onPointerMove={handleFloatingPointerMove} onPointerUp={handleFloatingPointerUp} onPointerCancel={handleFloatingPointerUp}
            style={floatingPos ? { left: floatingPos.x, top: floatingPos.y } : undefined}
            className={cn("absolute z-40 bg-white/95 dark:bg-gray-900/95 backdrop-blur text-gray-700 dark:text-gray-200 pl-2 pr-2 py-1.5 rounded-2xl shadow-2xl shadow-gray-900/10 flex items-center gap-1 border border-gray-200 dark:border-gray-700 cursor-move touch-none select-none animate-fade-in max-w-[calc(100%-1rem)]", !floatingPos && "left-1/2 -translate-x-1/2", !floatingPos && (totalPages > 1 ? "bottom-32 md:bottom-20" : "bottom-20"), !barReady && "pointer-events-none")}
            title="Drag to move"
          >
            <span className="flex items-center gap-2 pl-2 pr-3 text-sm font-semibold"><span className="min-w-[1.5rem] text-center bg-brand-600 text-onpress text-xs px-1.5 py-0.5 rounded-full">{selectedIndices.size.toLocaleString()}</span><span className="hidden sm:inline">selected</span></span>
            <span className="h-6 w-px bg-gray-200 dark:bg-gray-700" />
            <button type="button" onClick={() => handleDownload('selection')} disabled={isProcessing} className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-sm whitespace-nowrap shrink-0 hover:bg-brand-50 hover:text-brand-700 dark:hover:bg-brand-900/30 dark:hover:text-brand-300 disabled:opacity-50" title="Download selected glyphs"><Download size={15} />{barLabels && <span className="hidden md:inline">Download</span>}</button>
            <button type="button" onClick={copySelectedText} className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-sm whitespace-nowrap shrink-0 hover:bg-brand-50 hover:text-brand-700 dark:hover:bg-brand-900/30 dark:hover:text-brand-300" title="Copy the selected characters as text"><Type size={15} />{barLabels && <span className="hidden md:inline">Copy text</span>}</button>
            {selectedIndices.size === 1 && (
              <button type="button" onClick={() => handleInspect([...selectedIndices][0])} className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-sm whitespace-nowrap shrink-0 hover:bg-brand-50 hover:text-brand-700 dark:hover:bg-brand-900/30 dark:hover:text-brand-300" title="Inspect (Enter)"><Maximize2 size={15} />{barLabels && <span className="hidden md:inline">Inspect</span>}</button>
            )}
            <button type="button" onClick={() => requestDeleteGlyphs(selectedIndices)} className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-sm whitespace-nowrap shrink-0 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-900/30 dark:hover:text-red-400" title="Remove selected from the list (Delete)"><Trash2 size={15} />{barLabels && <span className="hidden md:inline">Remove</span>}</button>
            <span className="h-6 w-px bg-gray-200 dark:bg-gray-700" />
            <button type="button" onClick={deselectAllGlyphs} className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800" title="Clear selection (Esc)"><X size={15} /></button>
          </div>
        )}
      </main>

      <DownloadSheet
        isOpen={isDownloadSheetOpen && !!font}
        onClose={closeDownloadSheet}
        isProcessing={isProcessing}
        exportFormat={exportFormat} setExportFormat={setExportFormat} pngScale={pngScale} setPngScale={setPngScale}
        sizeLabel={`${exportFormat === 'svg' ? 'SVG' : exportFormat === 'png' ? `PNG at ${pngScale}x` : `SVG + PNG at ${pngScale}x`} · ${exportOptions.trim ? 'trimmed to the ink' : `${globalSettings.canvasWidth} × ${globalSettings.canvasHeight} canvas${Object.values(overrides).some(o => o.canvasWidth !== undefined || o.canvasHeight !== undefined) ? ', or a glyph’s own size' : ''}`}`}
        counts={{
          all: glyphs.length, hidden: hiddenGlyphs.length, page: visibleGlyphs.length, selection: selectedIndices.size, errors: errorGlyphs.length,
          results: isSearching ? filteredGlyphs.length : null,
          pageLabel: totalPages > 1 ? `Page ${page} of ${totalPages}` : null,
        }}
        onDownload={handleDownload}
        onSubset={handleSubsetClick}
        onSprite={() => setSpriteModal(p => ({ ...p, isOpen: true }))}
        onIconPack={() => withLicenseCheck('Making an icon pack', 'subset', exportIconPack)}
        onCss={() => setCssModalOpen(true)}
        onMoreOptions={() => { setSidebarTab('export'); setIsSidebarOpen(true); }}
      />

      {/* Below lg the inspector floats over the page: tap outside to close it */}
      {inspectGlyph && <div className="lg:hidden fixed inset-0 z-40 bg-gray-950/40 backdrop-blur-[1px]" onClick={() => setInspectIndex(null)} aria-hidden="true" />}
      {inspectGlyph && (
        <GlyphInspector
          g={inspectGlyph}
          settings={getSettingsForGlyph(inspectGlyph.index)}
          position={inspectPos}
          total={inspectList.length}
          isSelected={selectedIndices.has(inspectGlyph.index)}
          onClose={() => setInspectIndex(null)}
          onPrev={() => inspectStep(-1)}
          onNext={() => inspectStep(1)}
          onToggleSelect={() => toggleSelectOne(inspectGlyph.index)}
          onDownload={downloadSingleGlyph}
          exportOptions={exportOptions}
          onEditInLab={activeFont ? () => { setLabRequest({ fontId: activeFont.id, glyphs: [inspectGlyph.index], mode: 'glyphs' }); setInspectIndex(null); goToView('lab'); } : undefined}
        />
      )}
      </div>
    </div>
  );
}
