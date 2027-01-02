import React, { useEffect } from 'react';
import { X, Download, Loader2, FileArchive, ImageIcon, Shapes, FileCode, SlidersHorizontal, ChevronRight } from 'lucide-react';
import { Segmented, DialogPanel } from './UIComponents';

/** One full-width download choice: what it saves and how many glyphs. */
const Choice = ({ label, hint, count, onClick, disabled, primary }) => (
  <button
    type="button" onClick={onClick} disabled={disabled || count === 0}
    className={primary
      ? 'w-full flex items-center gap-3 px-3.5 py-3 rounded-xl bg-brand-600 text-onpress active:scale-[0.99] disabled:opacity-40'
      : 'w-full flex items-center gap-3 px-3.5 py-3 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-100 active:bg-gray-50 dark:active:bg-gray-700 disabled:opacity-40'}
  >
    <Download size={18} className="shrink-0" />
    <span className="flex-1 min-w-0 text-left">
      <span className="block text-sm font-semibold">{label}</span>
      {hint && <span className={primary ? 'block text-[11px] text-brand-100' : 'block text-[11px] text-gray-500 dark:text-gray-400'}>{hint}</span>}
    </span>
    <span className={primary ? 'text-xs font-semibold bg-white/20 px-2 py-0.5 rounded-full' : 'text-xs font-semibold bg-gray-100 dark:bg-gray-700 px-2 py-0.5 rounded-full'}>{count.toLocaleString()}</span>
  </button>
);

const Tool = ({ icon, label, onClick, disabled }) => {
  const Icon = icon;
  return (
    <button type="button" onClick={onClick} disabled={disabled} className="disabled:opacity-40 disabled:pointer-events-none flex flex-col items-center justify-center gap-1 py-2.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-[11px] font-medium text-gray-700 dark:text-gray-200 active:bg-gray-50 dark:active:bg-gray-700">
      <Icon size={18} className="text-brand-600 dark:text-brand-400" />{label}
    </button>
  );
};

/**
 * Small screens: every way to download, in one sheet that slides up from the bottom.
 * Desktop keeps its header buttons; this sheet only adds a phone-friendly entry point.
 */
const DownloadSheet = ({
  isOpen, onClose, isProcessing, exportFormat, setExportFormat, pngScale, setPngScale, sizeLabel,
  counts, onDownload, onSubset, onSprite, onIconPack, onCss, onMoreOptions,
}) => {
  useEffect(() => {
    if (!isOpen) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;
  const run = (fn) => () => { onClose(); fn(); };
  const wantPng = exportFormat === 'png' || exportFormat === 'both';

  return (
    <div className="fixed inset-0 z-[70] flex flex-col justify-end" role="dialog" aria-modal="true" aria-label="Download">
      <div className="absolute inset-0 bg-gray-950/50 backdrop-blur-[1px] animate-fade-in" onClick={onClose} aria-hidden="true" />
      <DialogPanel className="sheet-panel relative max-h-[85dvh] overflow-y-auto custom-scrollbar bg-white dark:bg-gray-900 rounded-t-2xl shadow-2xl border-t border-gray-200 dark:border-gray-800 animate-pop">
        <div className="sticky top-0 z-10 bg-white/95 dark:bg-gray-900/95 backdrop-blur px-4 pt-2 pb-3 border-b border-gray-100 dark:border-gray-800">
          <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-gray-300 dark:bg-gray-700" aria-hidden="true" />
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-gray-900 dark:text-white">Download</h2>
            <button type="button" onClick={onClose} className="p-2 -mr-2 rounded-lg text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800" title="Close" autoFocus><X size={18} /></button>
          </div>
        </div>

        <div className="p-4 space-y-4">
          <div className="space-y-2">
            <Segmented ariaLabel="Download format" value={exportFormat} onChange={setExportFormat} options={[{ value: 'svg', label: 'SVG' }, { value: 'png', label: 'PNG' }, { value: 'both', label: 'SVG + PNG' }]} />
            {wantPng && (
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-gray-500 dark:text-gray-400 whitespace-nowrap">PNG scale</span>
                <div className="flex-1"><Segmented ariaLabel="PNG scale" size="xs" value={pngScale} onChange={setPngScale} options={[1, 2, 3, 4, 8].map(v => ({ value: v, label: `${v}x` }))} /></div>
              </div>
            )}
            <p className="text-[11px] text-gray-500 dark:text-gray-400">{sizeLabel}</p>
          </div>

          <div className="space-y-2">
            {counts.selection > 0 && <Choice primary label="Selected glyphs" count={counts.selection} onClick={run(() => onDownload('selection'))} disabled={isProcessing} />}
            {counts.results !== null && <Choice primary={counts.selection === 0} label="Search results" count={counts.results} onClick={run(() => onDownload('results'))} disabled={isProcessing} />}
            <Choice primary={counts.selection === 0 && counts.results === null} label={counts.hidden ? 'All glyphs with a character' : 'All glyphs'} hint={counts.hidden ? `One ZIP file. ${counts.hidden.toLocaleString()} without a character are left out (Unicode only is on)` : 'One ZIP file'} count={counts.all} onClick={run(() => onDownload('all'))} disabled={isProcessing} />
            <Choice label="This page" hint={counts.pageLabel} count={counts.page} onClick={run(() => onDownload('view'))} disabled={isProcessing} />
            {counts.errors > 0 && <Choice label="Clipping glyphs" hint="Glyphs cut off by the canvas" count={counts.errors} onClick={run(() => onDownload('errors'))} disabled={isProcessing} />}
            {isProcessing && <p className="flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400"><Loader2 size={14} className="animate-spin" /> An export is already running…</p>}
          </div>

          <div className="space-y-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">Font files &amp; packs</h3>
            <div className="grid grid-cols-4 gap-2">
              <Tool icon={FileArchive} label="Subset" onClick={run(onSubset)} disabled={isProcessing} />
              <Tool icon={ImageIcon} label="Sprite" onClick={run(onSprite)} disabled={isProcessing} />
              <Tool icon={Shapes} label="Icon pack" onClick={run(onIconPack)} disabled={isProcessing} />
              <Tool icon={FileCode} label="CSS snippet" onClick={run(onCss)} disabled={isProcessing} />
            </div>
          </div>

          <button type="button" onClick={run(onMoreOptions)} className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl text-sm text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800">
            <SlidersHorizontal size={16} /> <span className="flex-1 text-left">File names, folders &amp; more options</span> <ChevronRight size={16} />
          </button>
        </div>
      </DialogPanel>
    </div>
  );
};

export default DownloadSheet;
