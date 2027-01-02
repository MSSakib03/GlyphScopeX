import React, { useState } from 'react';
import { Upload, FileType, X, Info, ChevronDown } from 'lucide-react';
import { cn, fontVersion, getFontName, getVariationAxes, plural } from '../utils/utils';

import FontsHere from '../desktop/FontsHere';

const FONT_ACCEPT = '.ttf,.otf,.woff,.woff2,.ttc,.otc';

/**
 * The open fonts: pick the active one, add or remove fonts. Opened from the main menu on wider
 * screens, at the top of the side panel on phones (where it folds to one line).
 */
const FontList = ({ fontList, activeFontIndex, switchFont, removeFont, handleFileUpload, rememberFonts, setRememberFonts, foldable = true, className = '' }) => {
  const [folded, setFolded] = useState(false);
  const [info, setInfo] = useState(false);
  const active = fontList[activeFontIndex] || null;
  const upload = (label) => (
    <label className="text-[11px] font-semibold text-brand-600 dark:text-brand-400 cursor-pointer hover:bg-brand-50 dark:hover:bg-brand-900/30 rounded-md px-2 py-1 flex items-center gap-1 relative has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-500"><Upload size={11} /> {label}<input type="file" className="sr-only" accept={FONT_ACCEPT} multiple onChange={handleFileUpload} /></label>
  );
  return (
    <div className={cn('shrink-0 px-3 pt-2.5 pb-2 space-y-1.5', className)} role="region" aria-label="Open fonts">
      <div className="flex items-center gap-1">
        <button type="button" onClick={() => setFolded(f => !f)} aria-expanded={!folded} disabled={!fontList.length || !foldable} className="flex-1 min-w-0 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200 text-left rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500">
          <FileType size={13} /> Fonts{fontList.length > 0 && <span className="px-1.5 rounded-full bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 text-[10px] normal-case tracking-normal">{fontList.length}</span>}
          {fontList.length > 0 && foldable && <ChevronDown size={13} className={cn('ml-auto transition-transform', folded && '-rotate-90')} />}
        </button>
        <FontsHere onFiles={handleFileUpload} label="Installed" className="bg-transparent dark:bg-transparent rounded-md px-2 py-1 gap-1 text-[11px]" />
        {upload(fontList.length ? 'Add' : 'Open fonts')}
      </div>
      {fontList.length === 0 ? (
        <label className="flex flex-col items-center gap-1.5 rounded-xl border-2 border-dashed border-gray-300 dark:border-gray-700 hover:border-brand-400 dark:hover:border-brand-600 px-3 py-4 text-center cursor-pointer has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-500">
          <Upload size={18} className="text-brand-600 dark:text-brand-400" />
          <span className="text-xs font-semibold text-gray-800 dark:text-gray-100">Open fonts</span>
          <span className="text-[11px] text-gray-500 dark:text-gray-400">TTF, OTF, WOFF, WOFF2 and TTC, static or variable. Every part of the app works with the fonts you open here.</span>
          <input type="file" className="sr-only" accept={FONT_ACCEPT} multiple onChange={handleFileUpload} />
        </label>
      ) : folded ? (
        active && <div className="text-xs font-semibold text-gray-800 dark:text-gray-100 truncate" title={active.fileName}>{active.name}</div>
      ) : (
        <div className={cn('space-y-1 overflow-y-auto custom-scrollbar -mx-1 px-1', foldable ? 'max-h-[28vh]' : 'max-h-[60vh]')}>
          {fontList.map((f, idx) => {
            const isActive = activeFontIndex === idx;
            const isVar = getVariationAxes(f.fontObj).length > 0;
            const meta = isActive && info ? { ...Object.fromEntries(['fullName', 'designer', 'license', 'copyright'].map(k => [k, getFontName(f.fontObj, k)])), version: fontVersion(f.fontObj) } : null;
            return (
              <div key={f.id} className={cn('group rounded-lg border transition-colors', isActive ? 'bg-brand-50 border-brand-200 dark:bg-brand-950/40 dark:border-brand-800' : 'bg-white border-gray-100 dark:bg-gray-800/50 dark:border-gray-800 hover:border-brand-200 dark:hover:border-brand-900')}>
                <div className="flex items-center gap-1.5 p-1">
                  <button type="button" onClick={() => switchFont(idx)} aria-current={isActive ? 'true' : undefined} aria-label={`${f.name}${isActive ? ' (active font)' : ''}`} className="flex-1 min-w-0 flex items-center gap-2 text-left rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500">
                    <span className={cn('w-7 h-7 rounded-md flex items-center justify-center text-[11px] font-semibold shrink-0', isActive ? 'bg-brand-600 text-onpress' : 'bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300')}>Aa</span>
                    <span className="flex-1 min-w-0">
                      <span className={cn('block text-xs font-semibold truncate', isActive ? 'text-brand-900 dark:text-brand-100' : 'text-gray-700 dark:text-gray-300')} title={f.fileName}>{f.name}</span>
                      <span className="block text-[10px] text-gray-500 dark:text-gray-400">{f.glyphs.length !== f.originalCount ? `${f.glyphs.length.toLocaleString()} / ` : ''}{plural(f.originalCount, 'glyph')}{isVar ? ' · variable' : ''}</span>
                    </span>
                  </button>
                  {isActive && <button type="button" onClick={() => setInfo(v => !v)} className={cn('p-1 max-sm:p-1.5 rounded-md hover:bg-brand-100 dark:hover:bg-brand-900/50 text-brand-400', info && 'text-brand-700 bg-brand-100 dark:text-brand-300 dark:bg-brand-900/50')} title="Font info" aria-label="Font info" aria-expanded={info}><Info size={13} /></button>}
                  <button type="button" onClick={() => removeFont(idx)} className="hover-reveal p-1 max-sm:p-1.5 hover:bg-red-100 dark:hover:bg-red-900/50 text-red-400 rounded-md" title="Remove font" aria-label={`Remove ${f.name}`}><X size={13} /></button>
                </div>
                {meta && (
                  <div className="mx-2 mb-2 pt-2 border-t border-brand-100 dark:border-brand-900 text-[10px] space-y-1 text-gray-500 dark:text-gray-400 tabular-nums">
                    {meta.fullName && <div><span className="font-semibold">Name:</span> {meta.fullName}</div>}
                    {meta.version && <div><span className="font-semibold">Ver:</span> {meta.version}</div>}
                    {meta.designer && <div><span className="font-semibold">By:</span> {meta.designer}</div>}
                    <div><span className="font-semibold">UPM:</span> {f.fontObj.unitsPerEm.toLocaleString()} · <span className="font-semibold">Glyphs:</span> {f.originalCount.toLocaleString()}</div>
                    {meta.license && <div className="opacity-70 whitespace-normal break-words line-clamp-3" title={meta.license}><span className="font-semibold">Licence:</span> {meta.license}</div>}
                    {meta.copyright && <div className="opacity-70 whitespace-normal break-words" title={meta.copyright}>{/©|\(c\)|copyright/i.test(meta.copyright) ? '' : '© '}{meta.copyright}</div>}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
      {setRememberFonts && fontList.length > 0 && !folded && (
        <label className="flex items-start gap-2 pt-1.5 text-[11px] text-gray-500 dark:text-gray-400 cursor-pointer select-none" title="The fonts, their per-glyph adjustments and clipping fixes are stored in this browser only and are never uploaded">
          <input type="checkbox" checked={!!rememberFonts} onChange={(e) => setRememberFonts(e.target.checked)} className="mt-0.5 rounded text-brand-600 dark:text-brand-400 focus:ring-brand-500" />
          Keep these fonts and their edits after closing (this device only)
        </label>
      )}
    </div>
  );
};

export default FontList;
