import React, { useState, useMemo, useRef, useLayoutEffect } from 'react';
import {
  PanelLeftClose, PanelLeftOpen, Upload, FileType, X, Download, Layers,
  Baseline, Maximize, MoveHorizontal, MoveVertical, Palette,
  FileSignature, Grid, LayoutGrid, Eye, Trash2, CheckSquare, Square,
  Focus, ArrowUpDown, SplitSquareHorizontal, Ruler, TextCursorInput, FileArchive, ImageIcon,
  FileCode, Scaling, Info, Sliders, MousePointerClick, Wrench, Move, RotateCcw, Package, Sparkles, FolderTree, FileText, Shapes, Columns2, Printer,
  ChevronDown, Type, Archive, SlidersHorizontal, GitCompare
} from 'lucide-react';
import { SIDEBAR_WIDTH_DEFAULT, SIDEBAR_WIDTH_MIN, SIDEBAR_WIDTH_MAX, SIDEBAR_WIDTH_STEP, clampSidebarWidth } from '../utils/sidebarWidth';
import {
  cn, PRESETS, formatRange, isHexColor, getFontName, getVariationAxes, getNamedInstances, coordsToKey, getDefaultCoords,
  FILENAME_TOKENS, FILENAME_PRESETS, buildGlyphFileName, fileIndexWidth,
  pngScaleFor,
  hasUnicode, sanitizeFileName,
  positionOffset, plural,
} from '../utils/utils';
import { Button, SliderControl, AppLogo, Section, Segmented, DraftNumberInput } from './UIComponents';

const FONT_ACCEPT = '.ttf,.otf,.woff,.woff2,.ttc,.otc';

const ColorInput = ({ value, fallback = '#000000', onChange, onCommit, className, label = 'Pick a colour' }) => (
  <input
    type="color"
    aria-label={label}
    value={isHexColor(value) ? value.toLowerCase() : fallback}
    onChange={(e) => onChange(e.target.value)}
    onBlur={onCommit}
    className={className}
  />
);

/**
 * Text input that keeps what is being typed to itself and passes on only valid values,
 * so a half-typed "#ff" or an empty number never reaches the settings or the exports.
 */
const DraftInput = ({ value, parse, onChange, onCommit, ...rest }) => {
  const [draft, setDraft] = useState(null);
  return (
    <input
      {...rest}
      value={draft ?? value}
      onChange={(e) => {
        setDraft(e.target.value);
        const parsed = parse(e.target.value);
        if (parsed !== null) onChange(parsed);
      }}
      onBlur={() => { setDraft(null); onCommit?.(); }}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
    />
  );
};

/** "#abc", "aabbcc", "#AABBCC" → "#AABBCC"; anything else → null */
const parseHex = (raw) => {
  let hex = String(raw).trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(hex)) hex = hex.split('').map(c => c + c).join('');
  return /^[0-9a-f]{6}$/i.test(hex) ? `#${hex.toUpperCase()}` : null;
};

const parseCanvasSize = (raw) => {
  const n = Math.round(Number(raw));
  return String(raw).trim() !== '' && Number.isFinite(n) && n >= 1 ? Math.min(4096, n) : null;
};

const ToolButton = ({ onClick, icon, label, title, disabled = false, active, className = '' }) => {
  const Icon = icon;
  return (
    <button type="button" onClick={onClick} title={disabled ? `${title} (open a font first)` : title} disabled={disabled} aria-pressed={active} className={cn("tool-btn min-w-0 border rounded-lg transition-colors text-gray-700 dark:text-gray-200 bg-white dark:bg-gray-800/60 border-gray-200 dark:border-gray-700 enabled:hover:border-brand-300 enabled:hover:text-brand-700 dark:enabled:hover:border-brand-700 dark:enabled:hover:text-brand-300 disabled:opacity-45 disabled:cursor-not-allowed", active && "border-brand-400 text-brand-700 bg-brand-50 dark:border-brand-600 dark:text-brand-300 dark:bg-brand-950/40", className)}>
      <Icon size={14} className="shrink-0" /> <span className="max-w-full text-[11px] leading-tight font-semibold truncate">{label}</span>
    </button>
  );
};

/** Text input with clickable tokens that are inserted at the cursor. */
const PatternInput = ({ value, onChange, placeholder }) => {
  const ref = useRef(null);
  const insert = (token) => {
    const el = ref.current;
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    const next = value.slice(0, start) + token + value.slice(end);
    onChange(next);
    requestAnimationFrame(() => { if (el) { el.focus(); el.setSelectionRange(start + token.length, start + token.length); } });
  };
  return (
    <div className="space-y-1.5">
      <input ref={ref} type="text" value={value} onChange={(e) => onChange(e.target.value)} className={cn(inputCls, "tabular-nums")} placeholder={placeholder} spellCheck={false} />
      <div className="flex flex-wrap gap-1">
        {FILENAME_TOKENS.map(t => (
          <button type="button" key={t.token} onClick={() => insert(t.token)} title={t.help} className="tabular-nums text-[10px] bg-gray-100 dark:bg-gray-800 hover:bg-brand-100 hover:text-brand-700 dark:hover:bg-brand-900/40 dark:hover:text-brand-300 text-gray-500 dark:text-gray-400 px-1.5 py-0.5 rounded transition-colors">{t.token}</button>
        ))}
      </div>
    </div>
  );
};

/** The sidebar's three tabs: what the font holds, how each glyph is drawn, and what goes out */
const SIDEBAR_TABS = [
  { id: 'font', label: 'Font', icon: FileType, hint: 'Fonts, variable axes and Unicode blocks' },
  { id: 'glyph', label: 'Glyph', icon: Palette, hint: 'Canvas, position and look of the glyphs' },
  { id: 'export', label: 'Export', icon: Download, hint: 'Tools, download format and file names' },
];

/** The Type Tester's own tabs: how the text looks, and what goes out */
const TESTER_TABS = [
  { id: 'customize', label: 'Customize', icon: SlidersHorizontal, hint: 'Text, canvas and OpenType features' },
  { id: 'export', label: 'Export', icon: Download, hint: 'PNG and SVG downloads' },
];

/** The Compare page's own tabs: which fonts, how they are shown, and the downloads */
const COMPARE_TABS = [
  { id: 'fonts', label: 'Fonts', icon: FileType, hint: 'The two fonts to compare, and their instances' },
  { id: 'settings', label: 'Settings', icon: SlidersHorizontal, hint: 'Sample text, layout, size matching and guides' },
  { id: 'export', label: 'Export', icon: Download, hint: 'Reports, text images and missing characters' },
];

const TabBar = ({ tabs = SIDEBAR_TABS, label = 'Sidebar', idPrefix = 'sb-tab-', tab, onChange, badges = {} }) => {
  const refs = useRef({});
  const onKeyDown = (e) => {
    const i = tabs.findIndex(t => t.id === tab);
    const last = tabs.length - 1;
    const next = { ArrowRight: i === last ? 0 : i + 1, ArrowLeft: i === 0 ? last : i - 1, Home: 0, End: last }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    const id = tabs[next].id;
    onChange(id);
    refs.current[id]?.focus();
  };
  return (
    <div role="tablist" aria-label={label} onKeyDown={onKeyDown} className="flex gap-1 p-1 mx-3 my-2 bg-gray-100 dark:bg-gray-800 rounded-lg shrink-0">
      {tabs.map(({ id, label, icon, hint }) => {
        const Icon = icon;
        const active = id === tab;
        return (
          <button
            key={id} ref={(el) => { refs.current[id] = el; }} type="button" role="tab" id={`${idPrefix}${id}`}
            aria-selected={active} aria-controls="sb-panel" tabIndex={active ? 0 : -1} title={hint} aria-label={badges[id] ? `${label} (${badges[id]})` : undefined} onClick={() => onChange(id)}
            className={cn("flex-1 min-w-0 min-h-9 sm:min-h-8 flex items-center justify-center gap-1.5 rounded-md text-xs font-semibold transition-colors",
              active ? "bg-white dark:bg-gray-700 shadow-sm text-brand-700 dark:text-brand-300" : "text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200")}
          >
            {/* The count sits on the icon so it never squeezes the tab's name */}
            <span className="relative shrink-0 flex">
              <Icon size={14} />
              {badges[id] ? <span className="absolute -top-2 left-2.5 min-w-3.5 h-3.5 px-0.5 rounded-full bg-brand-600 text-white text-[9px] leading-[14px] text-center tabular-nums ring-2 ring-gray-100 dark:ring-gray-800">{badges[id]}</span> : null}
            </span>
            <span className="truncate">{label}</span>
          </button>
        );
      })}
    </div>
  );
};

/** Options that are needed now and then: folded away until asked for (the choice is remembered) */
const MoreOptions = ({ id, label, note, children }) => {
  const storageKey = `glyphscopex-more-${id}`;
  const [open, setOpen] = useState(() => {
    try { return localStorage.getItem(storageKey) === '1'; } catch { return false; }
  });
  const toggle = () => setOpen(o => {
    try { localStorage.setItem(storageKey, o ? '0' : '1'); } catch { /* storage unavailable */ }
    return !o;
  });
  return (
    <div className="space-y-3">
      <button type="button" onClick={toggle} aria-expanded={open} className="w-full flex items-center gap-1.5 py-0.5 text-[11px] font-semibold text-gray-500 dark:text-gray-400 hover:text-brand-700 dark:hover:text-brand-300">
        <ChevronDown size={13} className={cn("transition-transform shrink-0", !open && "-rotate-90")} />
        <span>{label}</span>
        {note && <span className="ml-auto px-1.5 rounded-full bg-brand-50 dark:bg-brand-950/40 text-brand-700 dark:text-brand-300 font-medium">{note}</span>}
      </button>
      {open && children}
    </div>
  );
};

const FieldLabel = ({ children }) => <div className="text-[11px] font-medium text-gray-500 dark:text-gray-400">{children}</div>;

const inputCls = "w-full px-2 py-1.5 text-xs bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg focus:outline-none focus:border-brand-400 focus:ring-2 focus:ring-brand-500/20";

const Sidebar = ({
  isSidebarOpen, setIsSidebarOpen,
  fontList, activeFontIndex, switchFont, removeFont, handleFileUpload,
  font, exportFormat, setExportFormat, pngScale, setPngScale, preset,
  currentSettings, globalSettings, selectionCount, ownSettingsCount = 0, onUseSharedSettings, updateSettings, commitSettingChange, performAutoFit,
  filenamePattern, setFilenamePattern, ligaturePattern, setLigaturePattern, filterMode, handleModeSwitch,
  blocks, activeBlock, onViewBlock, errorIndices, onDownloadBlock, onDeleteBlock, blocksMatching = false, selectedIndices, onSelectBlock,
  compareFontIndex, setCompareFontIndex,
  showGuidelines, setShowGuidelines,
  handleTypeTester, handleSubsetExport, handleSpriteExport, handleCSSExport, handleIconPack, handleKerning, handleSpecimen,
  handleAutoCanvasResize,
  variationCoords, instanceName, onVariationChange, onExportInstance, onExportAllInstances, isProcessing,
  zipLayout, setZipLayout, includeManifest, setIncludeManifest, sampleGlyph, sampleUnencoded, exportFontName, blockNameOf,
  exportOptions, setExportOptions, colorInfo, rememberFonts, setRememberFonts,
  sidebarTab, setSidebarTab, sidebarWidth = SIDEBAR_WIDTH_DEFAULT, setSidebarWidth,
  testerOpen = false, compareOpen = false, compareTab = 'fonts', setCompareTab, compareSlotRef, handleCompare, activeView, onHome, testerSlotRef, testerExportSlotRef, testerTab = 'customize', setTesterTab,
}) => {
  const [showMetadata, setShowMetadata] = useState(false);
  const [blockQuery, setBlockQuery] = useState('');
  const scrollRef = useRef(null);
  // Each tab keeps its own scroll position
  const scrollPos = useRef({});
  // The Type Tester and the Compare page have their own tabs; the scroll positions are kept apart
  const pageOpen = testerOpen || compareOpen;
  const tab = testerOpen ? `tester-${testerTab}` : compareOpen ? `compare-${compareTab}` : sidebarTab;
  const setTab = (id) => { if (testerOpen) setTesterTab?.(id); else if (compareOpen) setCompareTab?.(id); else setSidebarTab(id); };
  const switchTab = (id) => {
    if (scrollRef.current) scrollPos.current[tab] = scrollRef.current.scrollTop;
    setTab(id);
  };
  useLayoutEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollPos.current[tab] || 0;
  }, [tab]);
  const openAt = (id) => { setTab(id); setIsSidebarOpen(true); };
  const railTabs = testerOpen ? TESTER_TABS : compareOpen ? COMPARE_TABS : SIDEBAR_TABS;

  // Drag the right edge to make the sidebar wider or narrower (wider screens only).
  // While dragging only the CSS variable changes; the width is saved when the drag ends.
  const asideRef = useRef(null);
  const [resizing, setResizing] = useState(false);
  const startResize = (e) => {
    if (e.button !== 0 || !setSidebarWidth) return;
    e.preventDefault();
    const handle = e.currentTarget;
    const startX = e.clientX;
    const startW = asideRef.current ? asideRef.current.getBoundingClientRect().width : sidebarWidth;
    let w = startW;
    try { handle.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
    setResizing(true);
    const prevCursor = document.body.style.cursor;
    const prevSelect = document.body.style.userSelect;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    const move = (ev) => {
      w = clampSidebarWidth(startW + ev.clientX - startX);
      if (asideRef.current) asideRef.current.style.setProperty('--sb-w', `${w}px`);
    };
    const end = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', end);
      handle.removeEventListener('pointercancel', end);
      document.body.style.cursor = prevCursor;
      document.body.style.userSelect = prevSelect;
      setResizing(false);
      setSidebarWidth(w);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
  };
  const resizeKey = (e) => {
    if (!setSidebarWidth) return;
    const step = e.shiftKey ? SIDEBAR_WIDTH_STEP * 4 : SIDEBAR_WIDTH_STEP;
    const next = { ArrowLeft: sidebarWidth - step, ArrowRight: sidebarWidth + step, Home: SIDEBAR_WIDTH_MIN, End: SIDEBAR_WIDTH_MAX }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    setSidebarWidth(clampSidebarWidth(next));
  };
  const shownBlocks = useMemo(() => {
    const q = blockQuery.trim().toLowerCase();
    if (!q) return blocks;
    return blocks.filter(b => b.name.toLowerCase().includes(q) || formatRange(b.start, b.end).toLowerCase().includes(q));
  }, [blocks, blockQuery]);

  const variableAxes = useMemo(() => getVariationAxes(font), [font]);
  const namedInstances = useMemo(() => getNamedInstances(font), [font]);
  const currentCoordsKey = coordsToKey(variationCoords);
  const isDefaultInstance = variableAxes.length > 0 && currentCoordsKey === coordsToKey(getDefaultCoords(font));

  const bgUpper = String(currentSettings.backgroundColor || '').toUpperCase();
  const isCustomBg = !['TRANSPARENT', '#FFFFFF', '#000000'].includes(bgUpper);
  const set = (key, value) => updateSettings({ [key]: value });
  const setAndCommit = (patch) => updateSettings(patch, true);

  const setCanvasDimension = (key, value) => {
    set(key, value);
  };
  const moved = currentSettings.translateX !== 0 || currentSettings.translateY !== positionOffset(currentSettings.positioning)
    || currentSettings.rotate % 360 !== 0 || currentSettings.flipH || currentSettings.flipV;
  const outputOn = [exportOptions.trim, exportOptions.currentColor, exportOptions.optimize, includeManifest, zipLayout === 'blocks'].filter(Boolean).length;

  if (!isSidebarOpen) {
    return (
      <aside className="hidden md:flex w-[60px] bg-white/90 dark:bg-gray-900/90 backdrop-blur border-r border-gray-200 dark:border-gray-800 flex-col items-center py-3 gap-2 shrink-0 z-20">
        <AppLogo compact onHome={onHome} />
        <div className="w-6 border-t border-gray-200 dark:border-gray-800 my-1" aria-hidden="true" />
        <Button variant="ghost" size="icon" onClick={() => setIsSidebarOpen(true)} title="Expand sidebar"><PanelLeftOpen size={20} /></Button>
        <label className="p-2 rounded-lg text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 cursor-pointer relative has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-500" title="Add fonts">
          <Upload size={18} /><input type="file" className="sr-only" accept={FONT_ACCEPT} multiple onChange={handleFileUpload} />
        </label>
        <div className="w-6 border-t border-gray-200 dark:border-gray-800 my-1" aria-hidden="true" />
            {railTabs.map(({ id, label, icon, hint }) => {
              const Icon = icon;
              return <Button key={id} variant="ghost" size="icon" onClick={() => openAt(id)} title={`${label}: ${hint}`} aria-label={`Open the ${label} tab`}><Icon size={18} /></Button>;
            })}
        <div className="w-6 border-t border-gray-200 dark:border-gray-800 my-1" aria-hidden="true" />
        {pageOpen ? (
          <Button variant="ghost" size="icon" onClick={testerOpen ? handleTypeTester : handleCompare} title={`Back to glyphs (${testerOpen ? 'T' : 'C'})`} aria-label="Back to glyphs"><LayoutGrid size={18} /></Button>
        ) : (
          <>
            <Button variant="ghost" size="icon" onClick={handleTypeTester} title="Type Tester (T)"><TextCursorInput size={18} /></Button>
            <Button variant="ghost" size="icon" onClick={handleCompare} title="Compare fonts (C)"><GitCompare size={18} /></Button>
          </>
        )}
      </aside>
    );
  }

  return (
    <aside ref={asideRef} data-sidebar tabIndex={-1} style={{ '--sb-w': `${sidebarWidth}px` }} className="outline-none w-80 md:w-[var(--sb-w)] max-w-[88vw] md:max-w-[50vw] h-full bg-white/95 dark:bg-gray-900/95 backdrop-blur border-r border-gray-200 dark:border-gray-800 flex flex-col shrink-0 fixed md:relative inset-y-0 left-0 z-50 md:z-20 shadow-2xl md:shadow-sm">
      {setSidebarWidth && (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Sidebar width"
          aria-valuemin={SIDEBAR_WIDTH_MIN}
          aria-valuemax={SIDEBAR_WIDTH_MAX}
          aria-valuenow={sidebarWidth}
          tabIndex={0}
          title="Drag to resize · double-click to reset"
          onPointerDown={startResize}
          onDoubleClick={() => setSidebarWidth(SIDEBAR_WIDTH_DEFAULT)}
          onKeyDown={resizeKey}
          className="hidden md:block absolute inset-y-0 -right-1.5 w-3 z-30 cursor-col-resize touch-none group focus-visible:outline-none"
        >
          <span aria-hidden="true" className={cn("absolute inset-y-0 left-1/2 -translate-x-1/2 w-0.5 rounded-full transition-colors group-hover:bg-brand-400 group-focus-visible:bg-brand-500 dark:group-hover:bg-brand-600 dark:group-focus-visible:bg-brand-500", resizing ? "bg-brand-500" : "bg-transparent")} />
        </div>
      )}
      <div className="h-14 md:h-16 flex items-center border-b border-gray-100 dark:border-gray-800 px-4 justify-between shrink-0">
        <AppLogo onHome={onHome} />
        <Button variant="ghost" size="icon" onClick={() => setIsSidebarOpen(false)} title="Collapse sidebar"><PanelLeftClose size={20} /></Button>
      </div>

      {testerOpen
        ? <TabBar tabs={TESTER_TABS} label="Type Tester" idPrefix="sb-tab-tester-" tab={testerTab} onChange={switchTab} />
        : compareOpen
        ? <TabBar tabs={COMPARE_TABS} label="Compare fonts" idPrefix="sb-tab-compare-" tab={compareTab} onChange={switchTab} />
        : <TabBar tab={sidebarTab} onChange={switchTab} badges={{ font: fontList.length > 1 ? fontList.length : null, glyph: selectionCount > 0 ? (selectionCount > 99 ? '99+' : selectionCount) : null }} />}

      <div ref={scrollRef} id="sb-panel" role="tabpanel" aria-labelledby={`sb-tab-${tab}`} className="flex-1 overflow-y-auto overscroll-contain custom-scrollbar">
        {testerOpen && (
          <>
            {!font && <p className="px-4 pt-6 pb-2 text-xs text-center text-gray-500 dark:text-gray-400">Open a font to try it here.</p>}
            <div className={cn("flex justify-center", font ? "px-3 pt-2" : "px-4 pb-4")}>
              <label className="text-[11px] font-semibold text-brand-600 dark:text-brand-400 cursor-pointer hover:bg-brand-50 dark:hover:bg-brand-900/30 rounded-md px-2 py-1 flex items-center gap-1 relative has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-500"><Upload size={11} /> {font ? 'Add fonts' : 'Open fonts'}<input type="file" className="sr-only" accept={FONT_ACCEPT} multiple onChange={handleFileUpload} /></label>
            </div>
            {/* The Type Tester puts its own settings and download options here */}
            {testerTab === 'export' ? <div key="tester-export" ref={testerExportSlotRef} /> : <div key="tester-customize" ref={testerSlotRef} />}
          </>
        )}
        {compareOpen && (
          <>
            <div className="flex justify-center px-3 pt-2">
              <label className="text-[11px] font-semibold text-brand-600 dark:text-brand-400 cursor-pointer hover:bg-brand-50 dark:hover:bg-brand-900/30 rounded-md px-2 py-1 flex items-center gap-1 relative has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-500"><Upload size={11} /> {font ? 'Add fonts' : 'Open fonts'}<input type="file" className="sr-only" accept={FONT_ACCEPT} multiple onChange={handleFileUpload} /></label>
            </div>
            {/* The Compare page puts this tab's settings here */}
            <div key={`compare-${compareTab}`} ref={compareSlotRef} />
          </>
        )}

        {!pageOpen && tab === 'font' && (
          <>
          {/* ---------------- Fonts ---------------- */}
          <Section
            id="fonts" title="Fonts" icon={FileType} badge={fontList.length || null}
            action={fontList.length > 0 && (
              <label className="text-[11px] font-semibold text-brand-600 dark:text-brand-400 cursor-pointer hover:bg-brand-50 dark:hover:bg-brand-900/30 rounded-md px-2 py-1 flex items-center gap-1 relative has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-500"><Upload size={11} /> Add fonts<input type="file" className="sr-only" accept={FONT_ACCEPT} multiple onChange={handleFileUpload} /></label>
            )}
          >
            {fontList.length === 0 ? (
              <label className="border-2 border-dashed border-gray-200 dark:border-gray-700 rounded-xl p-5 flex flex-col items-center justify-center cursor-pointer hover:border-brand-400 hover:bg-brand-50/50 dark:hover:bg-brand-900/20 transition-all relative has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-500">
                <Upload className="text-brand-500 dark:text-brand-400 mb-2" size={20} />
                <span className="text-xs font-semibold text-gray-600 dark:text-gray-300">Open fonts</span>
                <p className="text-[10px] text-gray-500 dark:text-gray-400 mt-1 text-center">TTF, OTF, WOFF, WOFF2, TTC · static or variable</p>
                <input type="file" className="sr-only" accept={FONT_ACCEPT} multiple onChange={handleFileUpload} />
              </label>
            ) : (
              <div className="space-y-1.5">
                {fontList.map((f, idx) => {
                  const isActive = activeFontIndex === idx;
                  const meta = Object.fromEntries(['fullName', 'version', 'designer', 'license', 'copyright'].map(k => [k, getFontName(f.fontObj, k)]));
                  const isVar = getVariationAxes(f.fontObj).length > 0;
                  return (
                    <div key={f.id} onClick={() => switchFont(idx)}
                      className={cn("group flex flex-col p-2 rounded-xl border cursor-pointer transition-all", isActive ? "bg-brand-50 border-brand-200 dark:bg-brand-950/40 dark:border-brand-800 shadow-sm" : "bg-white border-gray-100 dark:bg-gray-800/50 dark:border-gray-800 hover:border-brand-200 dark:hover:border-brand-900")}>
                      <div className="flex items-center gap-2">
                        {/* A real button for the keyboard; the Info and Remove buttons sit beside it, not inside it */}
                        <button type="button" onClick={(e) => { e.stopPropagation(); switchFont(idx); }} aria-current={isActive ? 'true' : undefined} aria-label={`${f.name}${isActive ? ' (active font)' : ''}`} className="flex-1 min-w-0 flex items-center gap-2 text-left rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500">
                        <div className={cn("w-8 h-8 rounded-lg flex items-center justify-center text-sm font-semibold shrink-0", isActive ? "bg-brand-600 text-white" : "bg-gray-100 dark:bg-gray-700 text-gray-500 dark:text-gray-300")}>Aa</div>
                        <div className="flex-1 min-w-0">
                          <div className={cn("text-xs font-semibold truncate", isActive ? "text-brand-900 dark:text-brand-100" : "text-gray-700 dark:text-gray-300")} title={f.fileName}>{f.name}</div>
                          <div className="text-[10px] text-gray-500 dark:text-gray-400 flex items-center gap-1.5">
                            <span>{f.glyphs.length.toLocaleString()}{f.glyphs.length !== f.originalCount ? ` / ${f.originalCount.toLocaleString()}` : ''} glyphs</span>
                            {isVar && <span className="px-1 rounded bg-brand-100 dark:bg-brand-900/50 text-brand-600 dark:text-brand-300 font-semibold">VAR</span>}
                          </div>
                        </div>
                        </button>
                        {isActive && (
                          <button type="button" onClick={(e) => { e.stopPropagation(); setShowMetadata(!showMetadata); }} className={cn("p-1 max-sm:p-1.5 rounded-md hover:bg-brand-100 dark:hover:bg-brand-900/50 text-brand-400", showMetadata && "text-brand-700 bg-brand-100 dark:text-brand-300 dark:bg-brand-900/50")} title="Font info" aria-label="Font info" aria-expanded={showMetadata}><Info size={13} /></button>
                        )}
                        <button type="button" onClick={(e) => { e.stopPropagation(); removeFont(idx); }} className="hover-reveal p-1 max-sm:p-1.5 hover:bg-red-100 dark:hover:bg-red-900/50 text-red-400 rounded-md" title="Remove font" aria-label={`Remove ${f.name}`}><X size={13} /></button>
                      </div>

                      {isActive && showMetadata && (
                        <div className="mt-2 pt-2 border-t border-brand-100 dark:border-brand-900 text-[10px] space-y-1 text-gray-500 dark:text-gray-400 tabular-nums">
                          {meta.fullName && <div><span className="font-semibold">Name:</span> {meta.fullName}</div>}
                          {meta.version && <div><span className="font-semibold">Ver:</span> {meta.version}</div>}
                          {meta.designer && <div><span className="font-semibold">By:</span> {meta.designer}</div>}
                          <div><span className="font-semibold">UPM:</span> {f.fontObj.unitsPerEm.toLocaleString()} · <span className="font-semibold">Glyphs:</span> {f.originalCount.toLocaleString()}</div>
                          {meta.license && <div className="opacity-70 whitespace-normal break-words line-clamp-3" title={meta.license}><span className="font-semibold">License:</span> {meta.license}</div>}
                          {meta.copyright && <div className="opacity-70 whitespace-normal break-words" title={meta.copyright}>© {meta.copyright}</div>}
                        </div>
                      )}
                    </div>
                  );
                })}
                {fontList.length > 1 && (
                  <div className="pt-2 space-y-2">
                    <label className="text-[11px] font-medium text-gray-500 dark:text-gray-400 flex items-center gap-1.5"><SplitSquareHorizontal size={12} /> Overlay a font</label>
                    <select aria-label="Overlay a font" value={compareFontIndex === null ? -1 : compareFontIndex} onChange={(e) => setCompareFontIndex(e.target.value === '-1' ? null : Number(e.target.value))} className={inputCls}>
                      <option value="-1">— None —</option>
                      {fontList.map((f, idx) => (idx !== activeFontIndex && (<option key={f.id} value={idx}>{f.name}</option>)))}
                    </select>
                    {compareFontIndex !== null && (
                      <div className="space-y-2 p-2 bg-gray-50 dark:bg-gray-800/60 rounded-lg border border-gray-100 dark:border-gray-700">
                        <div className="flex items-center gap-2"><span className="text-[11px] text-gray-500 dark:text-gray-400 flex-1">Overlay colour</span><ColorInput value={(globalSettings || currentSettings).comparisonColor} fallback="#ff0000" onChange={(v) => set('comparisonColor', v)} onCommit={commitSettingChange} className="h-6 w-8 border-none rounded cursor-pointer bg-transparent" /></div>
                        <SliderControl label="Overlay opacity" value={(globalSettings || currentSettings).comparisonOpacity} min={0.1} max={1} typedMax={1} step={0.1} onChange={(v) => set('comparisonOpacity', v)} onAfterChange={commitSettingChange} />
                      </div>
                    )}
                  </div>
                )}
                <label className="flex items-center gap-2 pt-2 text-[11px] text-gray-500 dark:text-gray-400 cursor-pointer select-none" title="The fonts, their per-glyph adjustments and clipping fixes are stored in this browser only and are never uploaded">
                  <input type="checkbox" checked={rememberFonts} onChange={(e) => setRememberFonts(e.target.checked)} className="rounded text-brand-600 dark:text-brand-400 focus:ring-brand-500" />
                  Keep these fonts and their edits after closing (this device only)
                </label>
              </div>
            )}
          </Section>

          {/* ---------------- Variable font ---------------- */}
          {variableAxes.length > 0 && variationCoords && (
            <Section
              id="variable" title="Variable font" icon={Sparkles} accent
              action={!isDefaultInstance && (
                <button type="button" onClick={() => onVariationChange(getDefaultCoords(font))} className="text-[11px] font-semibold text-gray-500 dark:text-gray-400 hover:text-brand-600 rounded-md px-2 py-1 hover:bg-gray-100 dark:hover:bg-gray-800 flex items-center gap-1" title="Back to the default instance"><RotateCcw size={11} /> Default</button>
              )}
            >
              {namedInstances.length > 0 && (
                <div className="space-y-1.5">
                  <FieldLabel>Named instances</FieldLabel>
                  <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto custom-scrollbar pr-1">
                    {namedInstances.map(inst => {
                      const active = coordsToKey(inst.coordinates) === currentCoordsKey;
                      return (
                        <button
                          type="button" key={inst.index}
                          onClick={() => onVariationChange(inst.coordinates)}
                          title={Object.entries(inst.coordinates).map(([k, v]) => `${k} ${v}`).join(' · ')}
                          className={cn("px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-all",
                            active ? "bg-brand-600 border-brand-600 text-white" : "bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:border-brand-300 hover:text-brand-700 dark:hover:text-brand-300")}
                        >
                          {inst.name}
                        </button>
                      );
                    })}
                    {instanceName === 'Custom' && (
                      <span className="px-2.5 py-1 rounded-lg text-[11px] font-medium border border-dashed border-brand-400 text-brand-600 dark:text-brand-300">Custom</span>
                    )}
                  </div>
                </div>
              )}

              <div className="space-y-3 bg-gray-50 dark:bg-gray-800/50 p-3 rounded-xl border border-gray-100 dark:border-gray-800">
                {variableAxes.map((axis) => {
                  const range = axis.maxValue - axis.minValue;
                  const step = range > 50 ? 1 : range > 5 ? 0.1 : 0.01;
                  return (
                    <SliderControl
                      key={axis.tag}
                      ariaLabel={`${axis.name?.en || axis.tag} (${axis.tag})`}
                      label={<span>{axis.name?.en || axis.tag} <span className="tabular-nums text-gray-500 dark:text-gray-400">{axis.tag}</span></span>}
                      value={variationCoords[axis.tag] ?? axis.defaultValue}
                      min={axis.minValue} max={axis.maxValue} typedMax={axis.maxValue} step={step}
                      onChange={(v) => onVariationChange({ ...variationCoords, [axis.tag]: Math.min(axis.maxValue, Math.max(axis.minValue, v)) })}
                    />
                  );
                })}
              </div>
              <p className="text-[10px] text-gray-500 dark:text-gray-400 leading-relaxed">Glyph previews, PNG/SVG exports, sprites and subsets use this instance. So does the Type Tester.</p>
              <div className="grid grid-cols-2 gap-2">
                <Button variant="outline" size="xs" onClick={onExportInstance} disabled={isProcessing} title="Save the current instance as a static font (features kept)"><Download size={12} /> This instance</Button>
                <Button variant="outline" size="xs" onClick={onExportAllInstances} disabled={isProcessing || namedInstances.length === 0} title={namedInstances.length > 1 ? 'Save every named instance as a static font (ZIP)' : 'Save the named instance as a static font'}><Package size={12} /> {namedInstances.length === 1 ? 'Named instance' : `All ${namedInstances.length || ''}`}{namedInstances.length > 1 ? ' (.zip)' : ''}</Button>
              </div>
            </Section>
          )}

          {/* ---------------- Blocks ---------------- */}
          {font && (
            <Section id="blocks" title="Unicode blocks" icon={Grid} badge={blocks.length}>
              <Segmented value={filterMode} onChange={handleModeSwitch} options={[{ value: 'unicode', label: 'Unicode only', icon: Grid }, { value: 'all', label: 'All glyphs', icon: LayoutGrid }]} />
              {blocks.length > 12 && (
                <input type="search" value={blockQuery} onChange={(e) => setBlockQuery(e.target.value)} placeholder="Find a block…" aria-label="Find a block" className={inputCls} />
              )}
              <div className="space-y-1">
                {shownBlocks.length === 0 && <p className="text-[11px] text-gray-500 dark:text-gray-400 px-2 py-1">No block matches “{blockQuery}”.</p>}
                {shownBlocks.map((block) => {
                  const isAllSelected = block.glyphs.every(g => selectedIndices.has(g.index));
                  const blockHasError = block.glyphs.some(g => errorIndices.has(g.index));
                  const isActive = activeBlock === block;
                  return (
                    <div key={block.name} className={cn("group relative rounded-lg border px-2 py-1.5 transition-colors", isActive ? "bg-brand-50 border-brand-200 dark:bg-brand-950/40 dark:border-brand-800" : "border-transparent hover:bg-gray-50 dark:hover:bg-gray-800/60")}>
                      <div className="flex items-center gap-2">
                        <button type="button" onClick={() => onViewBlock(block)} className="flex-1 min-w-0 text-left" title={`View only “${block.name}”`}>
                          <div className={cn("text-xs font-medium truncate", blockHasError ? "text-red-600 dark:text-red-400" : "text-gray-700 dark:text-gray-200")}>{block.name}</div>
                          <div className="text-[10px] tabular-nums text-gray-500 dark:text-gray-400">{formatRange(block.start, block.end)}</div>
                        </button>
                        <span className="text-[10px] font-semibold bg-gray-100 dark:bg-gray-800 px-1.5 py-0.5 rounded-full text-gray-500 dark:text-gray-400">{block.count.toLocaleString()}</span>
                        {/* With a mouse: a floating toolbar shown on hover, so the list never changes height
                            under the pointer. On touch screens: small buttons at the end of the row (see index.css) */}
                        <div className="block-row-actions items-center gap-0.5">
                          <button type="button" onClick={() => onViewBlock(block)} title="View only this block" className="block-row-view p-1 hover:bg-brand-100 dark:hover:bg-brand-900/50 rounded text-brand-600 dark:text-brand-400"><Eye size={13} /></button>
                          <button type="button" onClick={() => onSelectBlock(block, !isAllSelected)} title={blocksMatching ? (isAllSelected ? "Deselect the matching glyphs" : "Select the matching glyphs") : (isAllSelected ? "Deselect block" : "Select block")} className={cn("p-1 rounded", isAllSelected ? "text-brand-600 dark:text-brand-400 hover:bg-brand-100 dark:hover:bg-brand-900/50" : "text-gray-400 hover:text-gray-600 hover:bg-gray-100 dark:hover:text-gray-200 dark:hover:bg-gray-700")}>
                            {isAllSelected ? <CheckSquare size={13} /> : <Square size={13} />}
                          </button>
                          <div className="ml-auto flex items-center gap-0.5">
                            <button type="button" onClick={() => onDownloadBlock(block)} title={blocksMatching ? `Download the ${plural(block.count, 'matching glyph')}` : "Download block"} className="p-1 hover:bg-gray-100 dark:hover:bg-gray-800 rounded text-gray-500 hover:text-brand-600 dark:hover:text-brand-300"><Download size={13} /></button>
                            <button type="button" onClick={() => onDeleteBlock(block)} title={blocksMatching ? `Remove the ${plural(block.count, 'matching glyph')}` : "Remove block"} className="p-1 hover:bg-red-100 dark:hover:bg-red-900/50 rounded text-red-500"><Trash2 size={13} /></button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </Section>
          )}
          {variableAxes.length === 0 && font?.tables?.fvar && <div className="p-4 text-[10px] text-gray-500 dark:text-gray-400 flex items-center gap-1"><Sliders size={11} /> Variation tables could not be read.</div>}
          </>
        )}

        {!pageOpen && tab === 'glyph' && (
          <>
            <div className="px-4 pt-3">
              <div className="grid grid-cols-2 gap-2">
                {[{ onClick: handleTypeTester, icon: TextCursorInput, label: 'Type Tester', title: 'Live Type Tester (T)' }, { onClick: handleCompare, icon: GitCompare, label: 'Compare', title: 'Compare fonts side by side (C)' }].map(({ onClick, icon, label, title }) => {
                  const Icon = icon;
                  return (
                  <button key={label} type="button" onClick={onClick} className="min-w-0 min-h-9 flex items-center justify-center gap-1.5 px-2 py-1.5 border rounded-lg font-semibold text-sm whitespace-nowrap transition-colors bg-brand-50 text-brand-700 border-brand-200 hover:bg-brand-100 hover:border-brand-300 dark:bg-brand-950/40 dark:text-brand-300 dark:border-brand-800 dark:hover:bg-brand-900/50 dark:hover:border-brand-700" title={title}>
                    <Icon size={16} className="shrink-0" /> <span className="truncate">{label}</span>
                  </button>
                  );
                })}
              </div>
            </div>
          {selectionCount > 0 && (
            <div className="mx-4 mt-3 flex items-center gap-2 text-[11px] text-brand-700 dark:text-brand-300 bg-brand-50 dark:bg-brand-950/40 border border-brand-100 dark:border-brand-900 rounded-lg p-2">
              <MousePointerClick size={14} className="shrink-0" />
              <span>Changes below apply only to the <b>{selectionCount.toLocaleString()}</b> selected glyph{selectionCount > 1 ? 's' : ''}.</span>
            </div>
          )}
          {ownSettingsCount > 0 && onUseSharedSettings && (
            <div className="mx-4 mt-2 flex items-center gap-2 text-[11px] text-gray-600 dark:text-gray-300 bg-gray-50 dark:bg-gray-800/60 border border-gray-200 dark:border-gray-700 rounded-lg p-2">
              <span className="flex-1 min-w-0">
                {selectionCount > 0
                  ? `${ownSettingsCount === selectionCount ? (selectionCount === 1 ? 'It has' : 'They have') : `${ownSettingsCount.toLocaleString()} of them ${ownSettingsCount === 1 ? 'has' : 'have'}`} settings of ${ownSettingsCount === 1 ? 'its' : 'their'} own.`
                  : `${plural(ownSettingsCount, 'glyph')} ${ownSettingsCount === 1 ? 'keeps' : 'keep'} some settings of ${ownSettingsCount === 1 ? 'its' : 'their'} own (a move, a fit or a fix), which changes here don't reach.`}
              </span>
              <button type="button" onClick={onUseSharedSettings} className="shrink-0 font-semibold text-brand-700 dark:text-brand-300 hover:underline" title={`Clear the own settings of ${selectionCount > 0 ? 'the selected glyphs' : 'every glyph in the list'}, moves and clipping fixes included (Undo brings them back)`}>Use shared</button>
            </div>
          )}

          {/* ---------------- Canvas ---------------- */}
          <Section id="canvas" title="Canvas" icon={Layers}>
            <select aria-label="Canvas preset" value={preset} onChange={(e) => { const key = e.target.value; if (key !== 'custom') setAndCommit({ canvasWidth: PRESETS[key].w, canvasHeight: PRESETS[key].h }); }} className={inputCls}>
              {Object.entries(PRESETS).map(([key, val]) => (<option key={key} value={key}>{val.label}</option>))}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1"><FieldLabel>Width</FieldLabel><DraftInput aria-label="Width" type="number" min={1} max={4096} value={currentSettings.canvasWidth} parse={parseCanvasSize} onChange={(v) => setCanvasDimension('canvasWidth', v)} onCommit={commitSettingChange} className={inputCls} /></div>
              <div className="space-y-1"><FieldLabel>Height</FieldLabel><DraftInput aria-label="Height" type="number" min={1} max={4096} value={currentSettings.canvasHeight} parse={parseCanvasSize} onChange={(v) => setCanvasDimension('canvasHeight', v)} onCommit={commitSettingChange} className={inputCls} /></div>
            </div>
            <div className="space-y-1.5">
              <FieldLabel><span className="flex items-center gap-1"><Scaling size={11} /> Auto adjust</span></FieldLabel>
              <div className="grid grid-cols-2 gap-2">
                <Button variant="outline" size="xs" onClick={() => handleAutoCanvasResize('max')} disabled={!font} title={font ? 'Grow the canvas so the largest glyph fits' : 'Open a font first'}>Max size</Button>
                <Button variant="outline" size="xs" onClick={() => handleAutoCanvasResize('metrics')} disabled={!font} title={font ? 'Make the canvas tall enough for the ascender and descender' : 'Open a font first'}>Font metrics</Button>
              </div>
            </div>
          </Section>

          {/* ---------------- Position ---------------- */}
          <Section id="adjust" title="Position & transform" icon={Move}>
            <button type="button" role="switch" aria-checked={!!showGuidelines} onClick={() => setShowGuidelines(!showGuidelines)} className={cn("w-full flex items-center justify-between px-2.5 py-2 rounded-lg border text-xs font-medium transition-all", showGuidelines ? "bg-brand-50 border-brand-200 text-brand-700 dark:bg-brand-950/40 dark:border-brand-800 dark:text-brand-300" : "bg-white border-gray-200 text-gray-600 dark:bg-gray-800 dark:border-gray-700 dark:text-gray-300")}>
              <span className="flex items-center gap-2"><Ruler size={14} /> Show font metrics</span>
              <span className={cn("w-8 h-4 rounded-full relative transition-colors", showGuidelines ? "bg-brand-500" : "bg-gray-300 dark:bg-gray-600")}>
                <span className={cn("absolute top-0.5 left-0.5 w-3 h-3 bg-white rounded-full transition-transform shadow", showGuidelines && "translate-x-4")}></span>
              </span>
            </button>
            <Segmented
              value={currentSettings.positioning}
              // Each glyph's Move Y follows the new mode's default only where it still holds the old one (see updateSettings)
              onChange={(v) => setAndCommit({ positioning: v })}
              options={[{ value: 'baseline', label: 'Base', icon: Baseline }, { value: 'center', label: 'Center', icon: Focus }, { value: 'metrics', label: 'Metrics', icon: ArrowUpDown }]}
            />
            <Button variant="outline" size="sm" onClick={performAutoFit} disabled={!font} className="w-full text-brand-600 dark:text-brand-300 border-brand-200 dark:border-brand-800 hover:bg-brand-50 dark:hover:bg-brand-950/40" title={!font ? 'Open a font first' : selectedIndices.size > 0 ? "Scale and centre each selected glyph to fill its canvas" : "Scale and centre each glyph on this page to fill its canvas"}><Maximize size={14} /> Auto fit &amp; center</Button>
            <SliderControl label="Scale" value={currentSettings.scale} min={0.1} max={5} typedMin={0.01} typedMax={50} step={0.05} unit="x" onChange={(v) => set('scale', v)} onAfterChange={commitSettingChange} />
            <SliderControl label="Padding" value={currentSettings.padding} min={0} max={60} typedMax={95} step={1} unit="%" onChange={(v) => set('padding', v)} onAfterChange={commitSettingChange} />
            <MoreOptions id="transform" label="Move, rotate & flip" note={moved ? 'In use' : null}>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1"><FieldLabel>Move X</FieldLabel><DraftNumberInput aria-label="Move X" value={currentSettings.translateX} onChange={(v) => set('translateX', v)} onCommit={commitSettingChange} className={inputCls} /></div>
                <div className="space-y-1"><FieldLabel>Move Y</FieldLabel><DraftNumberInput aria-label="Move Y" value={currentSettings.translateY} onChange={(v) => set('translateY', v)} onCommit={commitSettingChange} className={inputCls} /></div>
              </div>
              <SliderControl label="Rotate" value={currentSettings.rotate} min={0} max={360} typedMin={-360} typedMax={360} step={1} unit="°" onChange={(v) => set('rotate', v)} onAfterChange={commitSettingChange} />
              <div className="grid grid-cols-2 gap-2">
                <Button variant="outline" size="sm" onClick={() => setAndCommit({ flipH: !currentSettings.flipH })} className={currentSettings.flipH ? "bg-brand-50 border-brand-300 text-brand-700 dark:bg-brand-950/40 dark:text-brand-300 dark:border-brand-800" : ""} title="Flip horizontal" aria-pressed={!!currentSettings.flipH}><MoveHorizontal size={14} /> Flip H</Button>
                <Button variant="outline" size="sm" onClick={() => setAndCommit({ flipV: !currentSettings.flipV })} className={currentSettings.flipV ? "bg-brand-50 border-brand-300 text-brand-700 dark:bg-brand-950/40 dark:text-brand-300 dark:border-brand-800" : ""} title="Flip vertical" aria-pressed={!!currentSettings.flipV}><MoveVertical size={14} /> Flip V</Button>
              </div>
            </MoreOptions>
          </Section>

          {/* ---------------- Appearance ---------------- */}
          <Section id="appearance" title="Appearance" icon={Palette}>
            <Segmented value={currentSettings.renderMode} onChange={(v) => setAndCommit({ renderMode: v })} options={[{ value: 'fill', label: 'Fill' }, { value: 'outline', label: 'Outline' }, { value: 'negative', label: 'Negative' }]} />
            {colorInfo && (
              <div className="space-y-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/40 p-2">
                <label className="flex items-center gap-2 text-[11px] text-gray-700 dark:text-gray-200 cursor-pointer select-none">
                  <input type="checkbox" checked={currentSettings.colorLayers !== false} onChange={(e) => setAndCommit({ colorLayers: e.target.checked })} className="rounded text-brand-600 focus:ring-brand-500" />
                  Colour layers <span className="text-gray-500 dark:text-gray-400">({colorInfo.glyphCount.toLocaleString()} colour glyphs, COLR)</span>
                </label>
                {currentSettings.colorLayers !== false && colorInfo.palettes.length > 0 && (
                  <div className="space-y-1">
                    <FieldLabel>Palette</FieldLabel>
                    <div className="flex flex-wrap gap-1.5">
                      {colorInfo.palettes.map((pal, i) => (
                        <button key={i} type="button" onClick={() => setAndCommit({ palette: i })} title={`Palette ${i + 1}`}
                          className={cn('flex rounded-md overflow-hidden border-2 h-5', (currentSettings.palette || 0) === i ? 'border-brand-500' : 'border-transparent hover:border-gray-300 dark:hover:border-gray-600')}>
                          {pal.slice(0, 8).map((c, k) => <span key={k} className="w-2.5 h-full" style={{ background: c }} />)}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <div className="text-[10px] text-gray-500 dark:text-gray-400">Colour glyphs keep their own colours in Fill mode; layers with no palette colour use the glyph colour.</div>
              </div>
            )}
            <SliderControl label="Stroke width" value={currentSettings.strokeWidth} min={0} max={5} typedMax={50} step={0.05} unit="" onChange={(v) => set('strokeWidth', v)} onAfterChange={commitSettingChange} />
            {currentSettings.strokeWidth < 1 && currentSettings.renderMode === 'fill' && currentSettings.backgroundColor === 'transparent' && (
              <div className="text-[10px] text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/30 border border-amber-100 dark:border-amber-900 rounded-lg p-1.5">Thinning (&lt; 1) needs a solid background colour.</div>
            )}
            <div className="space-y-1">
              <FieldLabel>Glyph colour</FieldLabel>
              <div className="flex items-center gap-2 px-1.5 py-1 border border-gray-200 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-800">
                <ColorInput value={currentSettings.color} onChange={(v) => set('color', v)} onCommit={commitSettingChange} className="h-6 w-8 border-none rounded cursor-pointer bg-transparent" />
                <DraftInput type="text" aria-label="Glyph colour (hex)" value={currentSettings.color} parse={parseHex} onChange={(v) => set('color', v)} onCommit={commitSettingChange} className="flex-1 min-w-0 bg-transparent text-xs tabular-nums focus:outline-none uppercase" />
              </div>
            </div>
            <div className="space-y-1">
              <FieldLabel>Background</FieldLabel>
              <div className="flex items-center gap-1.5">
                <button type="button" aria-pressed={bgUpper === 'TRANSPARENT'} onClick={() => setAndCommit({ backgroundColor: 'transparent' })} className={cn("h-7 w-7 rounded-lg border overflow-hidden", bgUpper === 'TRANSPARENT' ? "border-brand-500 ring-2 ring-brand-500/30" : "border-gray-200 dark:border-gray-700")} title="Transparent"><div className="w-full h-full" style={{ backgroundImage: 'radial-gradient(#bbb 1px, transparent 1px)', backgroundSize: '4px 4px' }}></div></button>
                <button type="button" aria-pressed={bgUpper === '#FFFFFF'} onClick={() => setAndCommit({ backgroundColor: '#FFFFFF' })} className={cn("h-7 w-7 rounded-lg border bg-white", bgUpper === '#FFFFFF' ? "border-brand-500 ring-2 ring-brand-500/30" : "border-gray-200 dark:border-gray-700")} title="White"></button>
                <button type="button" aria-pressed={bgUpper === '#000000'} onClick={() => setAndCommit({ backgroundColor: '#000000' })} className={cn("h-7 w-7 rounded-lg border bg-black", bgUpper === '#000000' ? "border-brand-500 ring-2 ring-brand-500/30" : "border-gray-600")} title="Black"></button>
                <div className={cn("flex-1 min-w-0 flex items-center gap-1 px-1 py-0.5 border rounded-lg bg-white dark:bg-gray-800", isCustomBg ? "border-brand-500" : "border-gray-200 dark:border-gray-700")}>
                  <ColorInput value={currentSettings.backgroundColor} fallback="#ffffff" onChange={(v) => set('backgroundColor', v)} onCommit={commitSettingChange} className="h-6 w-7 border-none rounded cursor-pointer bg-transparent shrink-0" />
                  <DraftInput type="text" aria-label="Background colour (hex)" value={currentSettings.backgroundColor === 'transparent' ? '' : currentSettings.backgroundColor} placeholder="HEX" parse={(raw) => (String(raw).trim() === '' ? 'transparent' : parseHex(raw))} onChange={(v) => set('backgroundColor', v)} onCommit={commitSettingChange} className="flex-1 min-w-0 bg-transparent text-[11px] tabular-nums focus:outline-none uppercase" />
                </div>
              </div>
            </div>
          </Section>

          </>
        )}

        {!pageOpen && tab === 'export' && (
          <>
          {/* ---------------- Tools ---------------- */}
          {(
            <Section id="tools" title="Tools" icon={Wrench}>
              <div className="tool-grid grid grid-cols-3 gap-1.5">
                <div className="col-span-3 grid grid-cols-2 gap-1.5">
                  <ToolButton onClick={handleTypeTester} icon={TextCursorInput} label="Type Tester" title="Type Tester: try a font on your own text (T)" className="!flex-row !gap-1.5 text-brand-700 dark:text-brand-300 border-brand-200 dark:border-brand-800 bg-brand-50 dark:bg-brand-950/40" />
                  <ToolButton onClick={handleCompare} icon={GitCompare} label="Compare" title="Compare fonts: text, glyphs, coverage, features and metrics (C)" className="!flex-row !gap-1.5 text-brand-700 dark:text-brand-300 border-brand-200 dark:border-brand-800 bg-brand-50 dark:bg-brand-950/40" />
                </div>
                <ToolButton onClick={handleSubsetExport} disabled={!font} icon={FileArchive} label="Subset" title="Subset font: keep only the characters you need (TTF / WOFF2 / WOFF)" />
                <ToolButton onClick={handleCSSExport} disabled={!font} icon={FileCode} label="CSS snippet" title="Get the @font-face CSS for this font" />
                <ToolButton onClick={handleSpriteExport} disabled={!font} icon={ImageIcon} label="Sprite" title="Generate sprite sheet" />
                <ToolButton onClick={handleIconPack} disabled={!font} icon={Shapes} label="Icon pack" title="Icon pack: SVGs, <symbol> sprite, React components, CSS classes and a demo page. Uses the selection, else the search results, else every glyph" />
                <ToolButton onClick={handleKerning} disabled={!font} active={activeView === 'kerning'} icon={Columns2} label="Kerning" title="Kerning pairs viewer (K)" />
                <ToolButton onClick={handleSpecimen} disabled={!font} active={activeView === 'specimen'} icon={Printer} label="Specimen" title="Printable type specimen (save as PDF)" />
              </div>
            </Section>
          )}

          {/* ---------------- Download ---------------- */}
          {(
            <Section id="format" title="Download format" icon={Download}>
              <div className="space-y-2">
                <Segmented value={exportFormat} onChange={setExportFormat} options={[{ value: 'svg', label: 'SVG' }, { value: 'png', label: 'PNG' }, { value: 'both', label: 'SVG + PNG' }]} />
                {(exportFormat === 'png' || exportFormat === 'both') && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-gray-500 dark:text-gray-400 whitespace-nowrap">PNG scale</span>
                    <div className="w-44"><Segmented size="xs" value={pngScale} onChange={setPngScale} options={[1, 2, 3, 4, 8].map(v => ({ value: v, label: `${v}x` }))} /></div>
                  </div>
                )}
                {(exportFormat === 'png' || exportFormat === 'both') && (() => {
                    const w = currentSettings.canvasWidth, h = currentSettings.canvasHeight;
                    const used = pngScaleFor(w, h, pngScale);
                    const capped = used < pngScale - 1e-9;
                    return (
                      <p className={cn("text-[10px]", capped ? "text-amber-700 dark:text-amber-300" : "text-gray-500 dark:text-gray-400")}>
                        PNG size: {Math.round(w * used)} × {Math.round(h * used)} px{exportOptions.trim ? ' before trimming to the ink' : ''}{capped ? ' (made smaller: browsers cannot draw a bigger image)' : ''}
                      </p>
                    );
                })()}
              </div>

            </Section>
          )}

          {/* ---------------- File names ---------------- */}
          {(
            <Section id="filenames" title="File names" icon={Type}>
              <div className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <FieldLabel>Glyphs with Unicode</FieldLabel>
                  {/* A compact label on the right; the native list opens from the invisible select over it */}
                  <span className="relative ml-auto shrink-0 inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-brand-600 dark:text-brand-400 hover:bg-brand-50 dark:hover:bg-brand-900/30 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-500">
                    Presets <ChevronDown size={12} aria-hidden="true" />
                    <select
                      value="" aria-label="File name presets"
                      onChange={(e) => { const p = FILENAME_PRESETS[Number(e.target.value)]; if (p) { setFilenamePattern(p.unicode); setLigaturePattern(p.other); } }}
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                    >
                      <option value="" disabled>Choose a preset…</option>
                      {FILENAME_PRESETS.map((p, i) => <option key={p.label} value={i}>{p.label}</option>)}
                    </select>
                  </span>
                </div>
                <PatternInput value={filenamePattern} onChange={setFilenamePattern} placeholder="U+{hex}" />
                {filterMode === 'all' && (
                  <div className="space-y-1 pt-1">
                    <FieldLabel>Glyphs without Unicode (ligatures, alternates)</FieldLabel>
                    <PatternInput value={ligaturePattern} onChange={setLigaturePattern} placeholder="{glyph}" />
                  </div>
                )}
                {(sampleGlyph || sampleUnencoded) && (
                  <div className="text-[10px] text-gray-500 dark:text-gray-400 bg-gray-50 dark:bg-gray-800/60 border border-gray-100 dark:border-gray-800 rounded-lg px-2 py-1.5 tabular-nums break-all space-y-0.5" title="Example file names, as they appear in the ZIP">
                    {[
                      sampleGlyph && hasUnicode(sampleGlyph) ? [sampleGlyph, filenamePattern] : null,
                      filterMode === 'all' && sampleUnencoded ? [sampleUnencoded, ligaturePattern] : null,
                    ].filter(Boolean).flatMap(([g, pattern]) => {
                      const dir = zipLayout === 'blocks' ? `${sanitizeFileName(blockNameOf(g))}/` : '';
                      const name = buildGlyphFileName(pattern, g, { fontName: exportFontName, blockName: blockNameOf(g), indexWidth: fileIndexWidth(font) });
                      return exportFormat === 'both' ? [`${dir}svg/${name}.svg`, `${dir}png/${name}.png`] : [`${dir}${name}.${exportFormat === 'png' ? 'png' : 'svg'}`];
                    }).map(path => <div key={path}><FileText size={10} className="inline mr-1 -mt-0.5" />{path}</div>)}
                  </div>
                )}
              </div>

            </Section>
          )}

          {/* ---------------- ZIP & SVG output (rarely changed) ---------------- */}
          {(
            <Section id="output" title="ZIP & SVG output" icon={Archive} defaultOpen={false} badge={outputOn ? `${outputOn} on` : null}>
              <div className="space-y-1.5">
                <FieldLabel>ZIP layout</FieldLabel>
                <Segmented size="xs" value={zipLayout} onChange={setZipLayout} options={[{ value: 'flat', label: 'One folder' }, { value: 'blocks', label: 'Folder per block', icon: FolderTree }]} />
                <label className="flex items-center gap-2 text-[11px] text-gray-600 dark:text-gray-300 cursor-pointer select-none pt-1">
                  <input type="checkbox" checked={includeManifest} onChange={(e) => setIncludeManifest(e.target.checked)} className="rounded text-brand-600 dark:text-brand-400 focus:ring-brand-500" />
                  Include manifest (CSV + JSON list of files)
                </label>
              </div>

              <div className="space-y-1.5">
                <FieldLabel>Output</FieldLabel>
                {[
                  ['trim', 'Trim to ink', 'Canvas fits each glyph tightly (sizes differ per glyph)'],
                  ['currentColor', 'Use currentColor', 'SVG colour follows CSS: ideal for icons'],
                  ['optimize', 'Optimized SVG', 'Leaner markup: drop default attributes'],
                ].map(([key, label, help]) => (
                  <label key={key} className="flex items-start gap-2 text-[11px] text-gray-600 dark:text-gray-300 cursor-pointer select-none" title={help}>
                    <input type="checkbox" checked={!!exportOptions[key]} onChange={(e) => setExportOptions(o => ({ ...o, [key]: e.target.checked }))} className="mt-0.5 rounded text-brand-600 dark:text-brand-400 focus:ring-brand-500" />
                    <span>{label}<span className="block text-[10px] text-gray-500 dark:text-gray-400">{help}</span></span>
                  </label>
                ))}
                <div className="grid grid-cols-2 gap-2 pt-1">
                  {exportOptions.trim && (
                    <label className="text-[10px] text-gray-500 dark:text-gray-400">Trim padding (px)
                      <input type="number" min={0} max={200} value={exportOptions.trimPadding} onChange={(e) => setExportOptions(o => ({ ...o, trimPadding: Math.min(200, Math.max(0, Math.round(Number(e.target.value)) || 0)) }))} className="mt-0.5 w-full text-xs px-2 py-1 rounded-md bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700" />
                    </label>
                  )}
                  <label className="text-[10px] text-gray-500 dark:text-gray-400">SVG precision
                    <select aria-label="SVG precision" value={exportOptions.precision} onChange={(e) => setExportOptions(o => ({ ...o, precision: Number(e.target.value) }))} className="mt-0.5 w-full text-xs px-2 py-1 rounded-md bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700">
                      {[0, 1, 2, 3, 4].map(v => <option key={v} value={v}>{v} decimal{v === 1 ? '' : 's'}</option>)}
                    </select>
                  </label>
                </div>
              </div>
            </Section>
          )}
          </>
        )}
      </div>
    </aside>
  );
};

export default Sidebar;
