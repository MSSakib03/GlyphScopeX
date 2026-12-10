import React, { useState, useMemo } from 'react';
import {
  PanelLeftClose, PanelLeftOpen, Upload, FileType, X, Download, Layers,
  Baseline, Maximize, MoveHorizontal, MoveVertical, Palette,
  FileSignature, Grid, LayoutGrid, Eye, Trash2, CheckSquare, Square,
  Focus, ArrowUpDown, SplitSquareHorizontal, Ruler, Keyboard, FileArchive, ImageIcon,
  FileCode, Scaling, Info, Sliders, MousePointerClick
} from 'lucide-react';
import { cn, PRESETS, formatRange, isHexColor } from '../utils/utils';
import { Button, SliderControl, AppLogo } from './UIComponents';

const FONT_ACCEPT = '.ttf,.otf,.woff,.woff2';

const ColorInput = ({ value, fallback = '#000000', onChange, onCommit, className }) => (
  <input
    type="color"
    value={isHexColor(value) ? value.toLowerCase() : fallback}
    onChange={(e) => onChange(e.target.value)}
    onBlur={onCommit}
    className={className}
  />
);

const Sidebar = ({
  isSidebarOpen, setIsSidebarOpen,
  fontList, activeFontIndex, switchFont, removeFont, handleFileUpload,
  font, exportFormat, setExportFormat, pngScale, setPngScale, preset, setPreset,
  currentSettings, selectionCount, updateSettings, commitSettingChange, performAutoFit,
  filenamePattern, setFilenamePattern, ligaturePattern, setLigaturePattern, filterMode, handleModeSwitch,
  blocks, activeBlock, onViewBlock, errorIndices, onDownloadBlock, onDeleteBlock, selectedIndices, onSelectBlock,
  compareFontIndex, setCompareFontIndex,
  showGuidelines, setShowGuidelines,
  handleTypeTester, handleSubsetExport, handleSpriteExport, handleCSSExport,
  handleAutoCanvasResize
}) => {
  const [showMetadata, setShowMetadata] = useState(false);

  const variableAxes = useMemo(() => font?.tables?.fvar?.axes || [], [font]);
  const bgUpper = String(currentSettings.backgroundColor || '').toUpperCase();
  const isCustomBg = !['TRANSPARENT', '#FFFFFF', '#000000'].includes(bgUpper);
  const set = (key, value) => updateSettings({ [key]: value });
  const setAndCommit = (patch) => updateSettings(patch, true);

  const setCanvasDimension = (key, raw) => {
    const value = Math.max(1, Math.min(4096, Math.round(Number(raw) || 1)));
    setPreset('custom');
    set(key, value);
  };

  return (
    <aside className={cn("bg-white dark:bg-gray-900 border-r border-gray-200 dark:border-gray-800 flex flex-col shrink-0 z-20 shadow-xl overflow-hidden transition-all duration-300 ease-in-out", isSidebarOpen ? "w-80" : "w-[60px]")}>
      <div className={cn("h-16 flex items-center border-b border-gray-100 dark:border-gray-800 transition-all", isSidebarOpen ? "px-4 justify-between" : "justify-center px-0")}>
        {isSidebarOpen && <AppLogo />}
        <Button variant="ghost" size="icon" onClick={() => setIsSidebarOpen(!isSidebarOpen)} title={isSidebarOpen ? "Collapse Sidebar" : "Expand Sidebar"}>
          {isSidebarOpen ? <PanelLeftClose size={20} /> : <PanelLeftOpen size={20} />}
        </Button>
      </div>

      <div className={cn("flex-1 overflow-y-auto custom-scrollbar", !isSidebarOpen && "hidden")}>
        {/* Upload Section */}
        <div className="p-4 border-b border-gray-100 dark:border-gray-800">
          {fontList.length === 0 ? (
            <label className="border-2 border-dashed border-gray-200 dark:border-gray-700 rounded-xl p-4 flex flex-col items-center justify-center cursor-pointer hover:border-violet-400 hover:bg-violet-50 dark:hover:bg-violet-900/20 transition-all">
              <Upload className="text-gray-400 mb-2" size={20} />
              <span className="text-xs font-bold text-gray-500">Upload Fonts</span>
              <p className="text-[10px] text-gray-400 mt-1 text-center">TTF, OTF, WOFF</p>
              <input type="file" className="hidden" accept={FONT_ACCEPT} multiple onChange={handleFileUpload} />
            </label>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="text-xs font-bold text-gray-400 uppercase">Loaded Fonts</div>
                <label className="text-[10px] text-violet-600 cursor-pointer hover:underline flex items-center gap-1"><Upload size={10} /> Add More<input type="file" className="hidden" accept={FONT_ACCEPT} multiple onChange={handleFileUpload} /></label>
              </div>
              <div className="space-y-2">
                {fontList.map((f, idx) => {
                  const isActive = activeFontIndex === idx;
                  const names = f.fontObj?.names;
                  return (
                    <div key={f.id} onClick={() => switchFont(idx)} className={cn("group flex flex-col gap-1 p-2 rounded-lg border cursor-pointer transition-all", isActive ? "bg-violet-50 border-violet-200 dark:bg-violet-900/30 dark:border-violet-700" : "bg-white border-gray-100 dark:bg-gray-800 dark:border-gray-700 hover:border-violet-200")}>
                      <div className="flex items-center gap-2">
                        <div className={cn("p-1.5 rounded", isActive ? "bg-violet-200 dark:bg-violet-800 text-violet-700 dark:text-violet-200" : "bg-gray-100 dark:bg-gray-700 text-gray-500")}><FileType size={14} /></div>
                        <div className="flex-1 min-w-0">
                          <div className={cn("text-xs font-semibold truncate", isActive ? "text-violet-900 dark:text-violet-100" : "text-gray-700 dark:text-gray-300")} title={f.fileName}>{f.name}</div>
                          <div className="text-[10px] text-gray-400">{f.glyphs.length}{f.glyphs.length !== f.originalCount ? ` / ${f.originalCount}` : ''} Glyphs</div>
                        </div>
                        {isActive && (
                          <button type="button" onClick={(e) => { e.stopPropagation(); setShowMetadata(!showMetadata); }} className={cn("p-1 rounded hover:bg-violet-100 text-violet-400", showMetadata && "text-violet-700 bg-violet-100")} title="Font Info"><Info size={12} /></button>
                        )}
                        <button type="button" onClick={(e) => { e.stopPropagation(); removeFont(idx); }} className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 hover:bg-red-100 dark:hover:bg-red-900/50 text-red-400 rounded transition-all" title="Remove font"><X size={12} /></button>
                      </div>

                      {isActive && showMetadata && names && (
                        <div className="mt-2 pt-2 border-t border-violet-100 dark:border-violet-800 text-[10px] space-y-1 text-gray-500 font-mono bg-white/50 dark:bg-black/20 p-1.5 rounded">
                          {names.fullName?.en && <div><span className="font-bold">Name:</span> {names.fullName.en}</div>}
                          {names.version?.en && <div><span className="font-bold">Ver:</span> {names.version.en}</div>}
                          {names.designer?.en && <div><span className="font-bold">By:</span> {names.designer.en}</div>}
                          <div><span className="font-bold">UPM:</span> {f.fontObj.unitsPerEm} · <span className="font-bold">Glyphs:</span> {f.originalCount}</div>
                          {names.license?.en && <div className="opacity-70 whitespace-normal break-words line-clamp-3" title={names.license.en}><span className="font-bold">License:</span> {names.license.en}</div>}
                          {names.copyright?.en && <div className="opacity-70 whitespace-normal break-words" title={names.copyright.en}>© {names.copyright.en}</div>}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              {fontList.length > 1 && (
                <div className="pt-2 border-t border-dashed border-gray-200 dark:border-gray-700">
                  <label className="text-xs font-bold text-gray-400 uppercase flex items-center gap-2 mb-2"><SplitSquareHorizontal size={12} /> Compare With</label>
                  <select value={compareFontIndex === null ? -1 : compareFontIndex} onChange={(e) => setCompareFontIndex(e.target.value === '-1' ? null : Number(e.target.value))} className="w-full text-xs p-2 rounded bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 outline-none">
                    <option value="-1">-- None --</option>
                    {fontList.map((f, idx) => (idx !== activeFontIndex && (<option key={f.id} value={idx}>{f.name}</option>)))}
                  </select>
                  {compareFontIndex !== null && (
                    <div className="mt-2 space-y-2 p-2 bg-gray-50 dark:bg-gray-800 rounded border border-gray-100 dark:border-gray-700">
                      <div className="flex items-center gap-2"><span className="text-[10px] text-gray-500 w-16">Overlay Color</span><ColorInput value={currentSettings.comparisonColor} fallback="#ff0000" onChange={(v) => set('comparisonColor', v)} onCommit={commitSettingChange} className="h-5 w-5 border-none rounded cursor-pointer bg-transparent" /></div>
                      <SliderControl label="Overlay Opacity" value={currentSettings.comparisonOpacity} min={0.1} max={1} step={0.1} onChange={(v) => set('comparisonOpacity', v)} onAfterChange={commitSettingChange} />
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="p-4 space-y-6">
          {/* Variable font info */}
          {variableAxes.length > 0 && (
            <div className="space-y-2 pb-4 border-b border-gray-100 dark:border-gray-800">
              <label className="text-xs font-bold text-violet-600 uppercase flex items-center gap-2 bg-violet-50 dark:bg-violet-900/20 p-1.5 rounded"><Sliders size={12} /> Variable Font Axes</label>
              <div className="bg-gray-50 dark:bg-gray-800 p-2 rounded-lg border border-gray-100 dark:border-gray-700 text-[10px] font-mono text-gray-500 space-y-1">
                {variableAxes.map((axis) => (
                  <div key={axis.tag} className="flex justify-between gap-2">
                    <span className="font-bold truncate" title={axis.name?.en || axis.tag}>{axis.name?.en || axis.tag} <span className="opacity-60">({axis.tag})</span></span>
                    <span>{axis.minValue} – {axis.maxValue} <span className="opacity-60">(def {axis.defaultValue})</span></span>
                  </div>
                ))}
                <div className="text-[10px] text-gray-400 italic text-center pt-1 font-sans">Glyphs are shown at the default instance.</div>
              </div>
            </div>
          )}

          {/* Tools & Export */}
          {font && (
            <div className="space-y-3">
              <label className="text-xs font-bold text-gray-400 uppercase flex items-center gap-2">Tools &amp; Export</label>
              <button type="button" onClick={handleTypeTester} className="w-full flex items-center justify-center gap-2 p-3 bg-violet-50 dark:bg-violet-900/20 border border-violet-100 dark:border-violet-800 rounded-lg hover:bg-violet-100 transition-colors text-violet-700 dark:text-violet-300 font-bold text-sm shadow-sm" title="Live Type Tester">
                <Keyboard size={18} /> Type Tester
              </button>
              <div className="grid grid-cols-3 gap-2">
                <button type="button" onClick={handleSubsetExport} className="flex flex-col items-center justify-center gap-1 p-2 bg-blue-50 dark:bg-blue-900/20 border border-blue-100 dark:border-blue-800 rounded-lg hover:bg-blue-100 transition-colors text-blue-700 dark:text-blue-300" title="Export Subset Font (.otf / .woff)">
                  <FileArchive size={18} /> <span className="text-[10px] font-bold">Subset</span>
                </button>
                <button type="button" onClick={handleCSSExport} className="flex flex-col items-center justify-center gap-1 p-2 bg-pink-50 dark:bg-pink-900/20 border border-pink-100 dark:border-pink-800 rounded-lg hover:bg-pink-100 transition-colors text-pink-700 dark:text-pink-300" title="Get CSS Snippet">
                  <FileCode size={18} /> <span className="text-[10px] font-bold">Get CSS</span>
                </button>
                <button type="button" onClick={handleSpriteExport} className="flex flex-col items-center justify-center gap-1 p-2 bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-100 dark:border-emerald-800 rounded-lg hover:bg-emerald-100 transition-colors text-emerald-700 dark:text-emerald-300" title="Generate Sprite Sheet">
                  <ImageIcon size={18} /> <span className="text-[10px] font-bold">Sprite</span>
                </button>
              </div>
            </div>
          )}

          {/* Export Settings */}
          <div className="space-y-3">
            <label className="text-xs font-bold text-gray-400 uppercase flex items-center gap-2"><Download size={12} /> Glyph Export Settings</label>
            <div className="grid grid-cols-2 gap-2">
              <div className="col-span-2 grid grid-cols-3 gap-1 bg-gray-100 dark:bg-gray-800 p-1 rounded-lg">
                {['svg', 'png', 'both'].map(fmt => (
                  <button type="button" key={fmt} onClick={() => setExportFormat(fmt)} className={cn("px-2 py-1.5 text-xs font-medium rounded-md capitalize transition-all", exportFormat === fmt ? "bg-white dark:bg-gray-700 text-violet-600 shadow-sm" : "text-gray-500 hover:text-gray-800 dark:hover:text-gray-300")}>{fmt}</button>
                ))}
              </div>
              {(exportFormat === 'png' || exportFormat === 'both') && (
                <div className="col-span-2 flex items-center justify-between bg-gray-50 dark:bg-gray-800 p-2 rounded-lg border border-gray-100 dark:border-gray-700">
                  <span className="text-xs text-gray-500">PNG Size:</span>
                  <div className="flex gap-1">{[1, 2, 4].map(scale => (<button type="button" key={scale} onClick={() => setPngScale(scale)} className={cn("px-2 py-0.5 text-[10px] font-bold rounded border transition-colors", pngScale === scale ? "bg-violet-100 text-violet-700 border-violet-200" : "bg-white text-gray-500 border-gray-200 dark:bg-gray-700 dark:border-gray-600 dark:text-gray-300")}>{scale}x</button>))}</div>
                </div>
              )}
            </div>
          </div>

          {selectionCount > 0 && (
            <div className="flex items-center gap-2 text-[11px] text-violet-700 dark:text-violet-300 bg-violet-50 dark:bg-violet-900/20 border border-violet-100 dark:border-violet-800 rounded-lg p-2">
              <MousePointerClick size={14} className="shrink-0" />
              <span>Changes below apply only to the <b>{selectionCount}</b> selected glyph{selectionCount > 1 ? 's' : ''}.</span>
            </div>
          )}

          {/* Canvas */}
          <div className="space-y-3">
            <label className="text-xs font-bold text-gray-400 uppercase flex items-center gap-2"><Layers size={12} /> Canvas</label>
            <select value={preset} onChange={(e) => { const key = e.target.value; setPreset(key); if (key !== 'custom') setAndCommit({ canvasWidth: PRESETS[key].w, canvasHeight: PRESETS[key].h }); }} className="w-full p-2 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg text-xs outline-none">
              {Object.entries(PRESETS).map(([key, val]) => (<option key={key} value={key}>{val.label}</option>))}
            </select>

            <div className="pt-2 border-t border-dashed border-gray-200 dark:border-gray-700">
              <label className="text-[10px] font-bold text-gray-500 uppercase mb-2 flex items-center gap-1"><Scaling size={10} /> Auto Adjust</label>
              <div className="grid grid-cols-2 gap-2">
                <Button variant="outline" size="xs" onClick={() => handleAutoCanvasResize('max')} title="Adjust width & height based on maximum glyph size">Max Size</Button>
                <Button variant="outline" size="xs" onClick={() => handleAutoCanvasResize('metrics')} title="Adjust height based on Ascender/Descender">Font Metrics</Button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 mt-2">
              <div className="space-y-1"><label className="text-[10px] text-gray-500">W</label><input type="number" min={1} max={4096} value={currentSettings.canvasWidth} onChange={(e) => setCanvasDimension('canvasWidth', e.target.value)} onBlur={commitSettingChange} className="w-full p-1.5 text-xs bg-gray-50 dark:bg-gray-800 border dark:border-gray-700 rounded" /></div>
              <div className="space-y-1"><label className="text-[10px] text-gray-500">H</label><input type="number" min={1} max={4096} value={currentSettings.canvasHeight} onChange={(e) => setCanvasDimension('canvasHeight', e.target.value)} onBlur={commitSettingChange} className="w-full p-1.5 text-xs bg-gray-50 dark:bg-gray-800 border dark:border-gray-700 rounded" /></div>
            </div>
          </div>

          {/* Adjustments */}
          <div className="space-y-3">
            <label className="text-xs font-bold text-gray-400 uppercase">Adjustments</label>
            <button type="button" onClick={() => setShowGuidelines(!showGuidelines)} className={cn("w-full mb-2 flex items-center justify-between p-2 rounded-lg border text-xs font-medium transition-all", showGuidelines ? "bg-violet-50 border-violet-200 text-violet-700 dark:bg-violet-900/30 dark:border-violet-700" : "bg-white border-gray-200 text-gray-600 dark:bg-gray-800 dark:border-gray-700 dark:text-gray-300")}>
              <span className="flex items-center gap-2"><Ruler size={14} /> View Font Metrics</span>
              <span className={cn("w-8 h-4 rounded-full relative transition-colors", showGuidelines ? "bg-violet-500" : "bg-gray-300")}>
                <span className={cn("absolute top-0.5 left-0.5 w-3 h-3 bg-white rounded-full transition-transform", showGuidelines && "translate-x-4")}></span>
              </span>
            </button>
            <div className="flex bg-gray-100 dark:bg-gray-800 p-1 rounded-lg">
              <button type="button" onClick={() => setAndCommit({ positioning: 'baseline', translateY: 10 })} className={cn("flex-1 text-xs py-1 rounded flex items-center justify-center gap-1", currentSettings.positioning === 'baseline' ? "bg-white dark:bg-gray-700 shadow-sm text-violet-600" : "text-gray-500")}><Baseline size={14} /> Base</button>
              <button type="button" onClick={() => setAndCommit({ positioning: 'center', translateY: 0 })} className={cn("flex-1 text-xs py-1 rounded flex items-center justify-center gap-1", currentSettings.positioning === 'center' ? "bg-white dark:bg-gray-700 shadow-sm text-violet-600" : "text-gray-500")}><Focus size={14} /> Center</button>
              <button type="button" onClick={() => setAndCommit({ positioning: 'metrics', translateY: 0 })} className={cn("flex-1 text-xs py-1 rounded flex items-center justify-center gap-1", currentSettings.positioning === 'metrics' ? "bg-white dark:bg-gray-700 shadow-sm text-violet-600" : "text-gray-500")}><ArrowUpDown size={14} /> Metrics</button>
            </div>
            <Button variant="outline" size="sm" onClick={performAutoFit} className="w-full text-violet-600 border-violet-200 hover:bg-violet-50" title="Auto Fit & Center"><Maximize size={14} /> Auto Fit &amp; Center</Button>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1"><label className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Move X</label><input type="number" value={currentSettings.translateX} onChange={(e) => set('translateX', Number(e.target.value) || 0)} onBlur={commitSettingChange} className="w-full p-2 text-sm bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-500" /></div>
              <div className="space-y-1"><label className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Move Y</label><input type="number" value={currentSettings.translateY} onChange={(e) => set('translateY', Number(e.target.value) || 0)} onBlur={commitSettingChange} className="w-full p-2 text-sm bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-500" /></div>
            </div>
            <SliderControl label="Scale" value={currentSettings.scale} min={0.1} max={5} step={0.05} unit="x" onChange={(v) => set('scale', v)} onAfterChange={commitSettingChange} />
            <SliderControl label="Padding" value={currentSettings.padding} min={0} max={60} step={1} unit="%" onChange={(v) => set('padding', v)} onAfterChange={commitSettingChange} />
            <SliderControl label="Stroke Width" value={currentSettings.strokeWidth} min={0} max={5} step={0.05} unit="" onChange={(v) => set('strokeWidth', v)} onAfterChange={commitSettingChange} />
            {currentSettings.strokeWidth < 1 && currentSettings.renderMode === 'fill' && currentSettings.backgroundColor === 'transparent' && (
              <div className="text-[10px] text-amber-600 bg-amber-50 dark:bg-amber-900/20 border border-amber-100 dark:border-amber-800 rounded p-1.5">Thinning (&lt; 1) needs a solid background colour.</div>
            )}
            <div className="grid grid-cols-2 gap-2 mt-2">
              <Button variant="outline" size="sm" onClick={() => setAndCommit({ flipH: !currentSettings.flipH })} className={currentSettings.flipH ? "bg-violet-50 border-violet-200 text-violet-700" : ""} title="Flip Horizontal"><MoveHorizontal size={14} /> Flip H</Button>
              <Button variant="outline" size="sm" onClick={() => setAndCommit({ flipV: !currentSettings.flipV })} className={currentSettings.flipV ? "bg-violet-50 border-violet-200 text-violet-700" : ""} title="Flip Vertical"><MoveVertical size={14} /> Flip V</Button>
            </div>
            <SliderControl label="Rotate" value={currentSettings.rotate} min={0} max={360} step={1} unit="°" onChange={(v) => set('rotate', v)} onAfterChange={commitSettingChange} />

            <div className="space-y-2 pt-2 border-t border-gray-100 dark:border-gray-800">
              <label className="text-xs font-bold text-gray-400 uppercase flex items-center gap-2"><Palette size={12} /> Appearance</label>
              <div className="flex items-center gap-2 mb-2">
                <div className="w-20 text-[10px] text-gray-500 font-semibold">Style</div>
                <div className="flex-1 flex bg-gray-100 dark:bg-gray-800 p-0.5 rounded-lg">
                  {['fill', 'outline', 'negative'].map(mode => (<button type="button" key={mode} onClick={() => setAndCommit({ renderMode: mode })} className={cn("flex-1 text-[10px] py-1 rounded capitalize transition-all", currentSettings.renderMode === mode ? "bg-white dark:bg-gray-700 shadow-sm text-violet-600 font-bold" : "text-gray-500")}>{mode}</button>))}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <div className="w-20 text-[10px] text-gray-500 font-semibold">Fill Color</div>
                <div className="flex-1 flex items-center gap-2 p-1 border border-gray-200 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-800">
                  <ColorInput value={currentSettings.color} onChange={(v) => set('color', v)} onCommit={commitSettingChange} className="h-5 w-6 border-none rounded cursor-pointer bg-transparent" />
                  <input type="text" value={currentSettings.color} onChange={(e) => set('color', e.target.value)} onBlur={commitSettingChange} className="flex-1 bg-transparent text-xs font-mono focus:outline-none uppercase" />
                </div>
              </div>
              <div className="flex items-center gap-2">
                <div className="w-20 text-[10px] text-gray-500 font-semibold">Background</div>
                <div className="flex-1 flex items-center gap-1">
                  <button type="button" onClick={() => setAndCommit({ backgroundColor: 'transparent' })} className={cn("h-6 w-6 rounded border flex items-center justify-center text-[10px] overflow-hidden", currentSettings.backgroundColor === 'transparent' ? "border-violet-500 ring-1 ring-violet-500" : "border-gray-200")} title="Transparent"><div className="w-full h-full" style={{ backgroundImage: 'radial-gradient(#ccc 1px, transparent 1px)', backgroundSize: '4px 4px' }}></div></button>
                  <button type="button" onClick={() => setAndCommit({ backgroundColor: '#FFFFFF' })} className={cn("h-6 w-6 rounded border bg-white", bgUpper === '#FFFFFF' ? "border-violet-500 ring-1 ring-violet-500" : "border-gray-200")} title="White"></button>
                  <button type="button" onClick={() => setAndCommit({ backgroundColor: '#000000' })} className={cn("h-6 w-6 rounded border bg-black", bgUpper === '#000000' ? "border-violet-500 ring-1 ring-violet-500" : "border-gray-600")} title="Black"></button>
                  <div className={cn("w-28 flex items-center gap-1 p-1 border rounded-lg bg-white dark:bg-gray-800", isCustomBg ? "border-violet-500" : "border-gray-200 dark:border-gray-700")}>
                    <ColorInput value={currentSettings.backgroundColor} fallback="#ffffff" onChange={(v) => set('backgroundColor', v)} onCommit={commitSettingChange} className="h-6 w-6 border-none rounded cursor-pointer bg-transparent shrink-0" />
                    <input type="text" value={currentSettings.backgroundColor === 'transparent' ? '' : currentSettings.backgroundColor} placeholder="HEX" onChange={(e) => set('backgroundColor', e.target.value.trim() === '' ? 'transparent' : e.target.value)} onBlur={commitSettingChange} className="flex-1 min-w-0 bg-transparent text-[10px] font-mono focus:outline-none uppercase" />
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-gray-100 dark:border-gray-800">
              <label className="text-xs font-bold text-gray-400 uppercase flex items-center gap-2"><FileSignature size={12} /> Filename Pattern</label>
              <div className="space-y-1"><label className="text-[9px] text-gray-500">For Unicode Glyphs</label><div className="flex items-center gap-2 p-1 border border-gray-200 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-800"><input type="text" value={filenamePattern} onChange={(e) => setFilenamePattern(e.target.value)} className="flex-1 p-1 bg-transparent text-xs font-mono focus:outline-none" placeholder="U+{hex}" /></div></div>
              {filterMode === 'all' && (<div className="space-y-1"><label className="text-[9px] text-gray-500">For Ligatures/Non-Unicode</label><div className="flex items-center gap-2 p-1 border border-gray-200 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-800 border-l-4 border-l-violet-400"><input type="text" value={ligaturePattern} onChange={(e) => setLigaturePattern(e.target.value)} className="flex-1 p-1 bg-transparent text-xs font-mono focus:outline-none" placeholder="{name}" /></div></div>)}
              <div className="flex flex-wrap gap-1 text-[9px] text-gray-400">{['{fontName}', '{name}', '{hex}', '{index}'].map(t => (<span key={t} className="bg-gray-100 dark:bg-gray-800 px-1 rounded">{t}</span>))}</div>
            </div>
          </div>

          {/* Block List */}
          {font && (
            <div className="space-y-3 pt-4 border-t border-gray-100 dark:border-gray-800">
              <div className="flex bg-gray-100 dark:bg-gray-800 p-1 rounded-lg mb-2">
                <button type="button" onClick={() => handleModeSwitch('unicode')} className={cn("flex-1 text-xs py-1.5 rounded flex items-center justify-center gap-1.5 font-medium transition-all", filterMode === 'unicode' ? "bg-white dark:bg-gray-700 shadow-sm text-violet-600" : "text-gray-500")}><Grid size={12} /> Unicode Only</button>
                <button type="button" onClick={() => handleModeSwitch('all')} className={cn("flex-1 text-xs py-1.5 rounded flex items-center justify-center gap-1.5 font-medium transition-all", filterMode === 'all' ? "bg-white dark:bg-gray-700 shadow-sm text-violet-600" : "text-gray-500")}><LayoutGrid size={12} /> All (Ligatures)</button>
              </div>
              <label className="text-xs font-bold text-gray-400 uppercase flex items-center justify-between"><span>Detected Blocks</span><span className="bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 px-1.5 rounded text-[10px]">{blocks.length}</span></label>
              <div className="space-y-1">
                {blocks.map((block) => {
                  const isAllSelected = block.glyphs.every(g => selectedIndices.has(g.index));
                  const blockHasError = block.glyphs.some(g => errorIndices.has(g.index));
                  return (
                    <div key={block.name} className={cn("group flex flex-col p-2 rounded-lg border transition-all", activeBlock === block ? "bg-violet-50 border-violet-200 dark:bg-violet-900/20 dark:border-violet-800" : "bg-white border-transparent hover:border-gray-200 dark:bg-gray-800/50 dark:hover:border-gray-700")}>
                      <div className="flex justify-between items-start mb-1">
                        <div className="min-w-0"><div className={cn("text-xs font-semibold truncate max-w-[150px]", blockHasError ? "text-red-600 dark:text-red-400" : "text-gray-700 dark:text-gray-200")} title={block.name}>{block.name}</div><div className="text-[10px] font-mono text-gray-400">{formatRange(block.start, block.end)}</div></div>
                        <span className="text-[10px] font-bold bg-gray-100 dark:bg-gray-700 px-1.5 py-0.5 rounded text-gray-500">{block.count}</span>
                      </div>
                      <div className="flex items-center gap-1 mt-1 opacity-40 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                        <button type="button" onClick={() => onViewBlock(block)} title="View Only This Block" className="p-1 hover:bg-violet-100 dark:hover:bg-violet-800 rounded text-violet-600"><Eye size={14} /></button>
                        <button type="button" onClick={() => onSelectBlock(block, !isAllSelected)} title={isAllSelected ? "Deselect Block" : "Select Block"} className={cn("p-1 rounded transition-colors", isAllSelected ? "text-violet-600 hover:bg-violet-100 dark:hover:bg-violet-900" : "text-gray-400 hover:text-gray-600 hover:bg-gray-100 dark:hover:bg-gray-700")}>
                          {isAllSelected ? <CheckSquare size={14} /> : <Square size={14} />}
                        </button>
                        <div className="ml-auto flex items-center gap-1">
                          <button type="button" onClick={() => onDeleteBlock(block)} title="Delete Block" className="p-1 hover:bg-red-100 dark:hover:bg-red-900 rounded text-red-500"><Trash2 size={14} /></button>
                          <button type="button" onClick={() => onDownloadBlock(block)} title="Download Block" className="p-1 hover:bg-green-100 dark:hover:bg-green-900 rounded text-green-600"><Download size={14} /></button>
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
    </aside>
  );
};

export default Sidebar;
