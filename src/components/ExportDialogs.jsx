// Option dialogs for font subsetting and sprite sheets.

import { FileImage, FileType, FileJson } from 'lucide-react';
import { ExportOptionsModal, CheckboxOption, ClampedNumberInput } from './UIComponents';
import { cn, computeSpriteLayout, plural } from '../utils/utils';
import { badRangeTokens, parseSubsetCodePoints } from '../utils/fontBuild';

/** Codes typed where the characters go ("U+0020-007E") would keep only the letters they are written with. */
const looksLikeRanges = (text) => /u\+[0-9a-f]{2}|[0-9a-f]{4}\s*(-|–|\.\.)\s*[0-9a-f]{4}/i.test(text) && badRangeTokens(text).length === 0;

/** How many characters of the font (`available`: its code points) the typed text and ranges keep. */
const KeptCount = ({ state, available, symbolMap }) => {
  const kept = [...parseSubsetCodePoints(state.text, state.ranges, available, symbolMap)].filter(c => available.has(c)).length;
  return <p role="status" className="text-xs text-gray-600 dark:text-gray-300">Keeps {plural(kept, 'character')} of this font.</p>;
};

export const SubsetDialog = ({ state, setState, onConfirm, targetCount, available, symbolMap = false, scope, isVariable, instanceName }) => (
  <ExportOptionsModal isOpen={state.isOpen} title="Export subset font" onClose={() => setState(p => ({ ...p, isOpen: false }))} onConfirm={onConfirm}
    confirmDisabled={(!state.formats.sfnt && !state.formats.woff && !state.formats.woff2) || (state.source === 'text' && !state.text.trim() && !state.ranges.trim()) || (state.source === 'selection' && targetCount === 0)}>
    <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-gray-100 dark:bg-gray-800">
      {[['selection', `Glyphs (${targetCount.toLocaleString()})`], ['text', 'Text & ranges']].map(([key, label]) => (
        <button key={key} type="button" aria-pressed={state.source === key} onClick={() => setState(p => ({ ...p, source: key }))} className={cn('py-1.5 rounded-lg text-sm font-medium transition', state.source === key ? 'bg-white dark:bg-gray-900 shadow-sm text-brand-700 dark:text-brand-300' : 'text-gray-600 dark:text-gray-400')}>{label}</button>
      ))}
    </div>
    {state.source === 'selection' ? (
      <p className="text-sm text-gray-600 dark:text-gray-400">Keeps {scope === 'all' && targetCount !== 1 ? 'all ' : 'the '}<span className="font-semibold">{targetCount.toLocaleString()}</span> {scope === 'all' || scope === 'matching' ? '' : `${scope} `}glyph{targetCount === 1 ? '' : 's'}{scope === 'matching' ? ' that match the search' : scope === 'all' ? ' of the font' : ''}, plus any ligatures and alternate forms they need.</p>
    ) : (
      <div className="space-y-3">
        <label className="block text-xs font-semibold text-gray-500 dark:text-gray-400">Characters to keep (paste any text)
          <textarea dir="auto" value={state.text} onChange={(e) => setState(p => ({ ...p, text: e.target.value }))} rows={3} placeholder="আমার সোনার বাংলা, ABC…" className="mt-1 w-full rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 p-2 text-sm text-gray-800 dark:text-gray-100 font-normal" />
        </label>
        {looksLikeRanges(state.text) && (
          <p className="text-xs text-amber-700 dark:text-amber-300">These look like Unicode ranges. <button type="button" className="font-semibold underline" onClick={() => setState(p => ({ ...p, text: '', ranges: [p.ranges.trim(), p.text.trim()].filter(Boolean).join(', ') }))}>Move them to Unicode ranges</button></p>
        )}
        <label className="block text-xs font-semibold text-gray-500 dark:text-gray-400">Unicode ranges
          <input value={state.ranges} onChange={(e) => setState(p => ({ ...p, ranges: e.target.value }))} placeholder="0020-007E, 0980-09FF, U+2013" className="mt-1 w-full rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 px-2 py-1.5 text-sm tabular-nums text-gray-800 dark:text-gray-100" />
        </label>
        {badRangeTokens(state.ranges).length > 0 && <p className="text-xs text-amber-700 dark:text-amber-300">Not a range: {badRangeTokens(state.ranges).join(', ')}</p>}
        <div className="flex flex-wrap gap-1.5">
          {[['Basic Latin', '0020-007E'], ['Latin-1', '00A0-00FF'], ['Bangla (Bengali)', '0980-09FF'], ['Punctuation', '2000-206F'], ['Currency', '20A0-20CF']].map(([label, r]) => (
            <button key={label} type="button" onClick={() => setState(p => ({ ...p, ranges: p.ranges.includes(r) ? p.ranges : [p.ranges.trim(), r].filter(Boolean).join(', ') }))} className="px-2 py-0.5 rounded-md text-[11px] bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 hover:bg-brand-100 dark:hover:bg-brand-900/40">+ {label}</button>
          ))}
        </div>
        {(state.text.trim() || state.ranges.trim()) && <KeptCount state={state} available={available} symbolMap={symbolMap} />}
      </div>
    )}
    <label className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase block">Formats</label>
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
      {[['sfnt', 'TTF / OTF'], ['woff2', 'WOFF2'], ['woff', 'WOFF']].map(([key, label]) => (
        <CheckboxOption key={key} className="p-2.5 gap-2" checked={state.formats[key]} onChange={(v) => setState(p => ({ ...p, formats: { ...p.formats, [key]: v } }))}><span className="flex-1 font-medium">{label}</span></CheckboxOption>
      ))}
    </div>
    {isVariable && (
      <CheckboxOption checked={state.staticInstance} onChange={(v) => setState(p => ({ ...p, staticInstance: v }))}>
        <span className="flex-1"><span className="font-medium">Static instance: {instanceName}</span><span className="block text-[11px] text-gray-500 dark:text-gray-400">Off: keep it a variable font with all axes</span></span>
      </CheckboxOption>
    )}
    <CheckboxOption checked={state.dropHinting} onChange={(v) => setState(p => ({ ...p, dropHinting: v }))}><span className="flex-1"><span className="font-medium">Remove hinting</span><span className="block text-[11px] text-gray-500 dark:text-gray-400">Smaller files; fine for most web use</span></span></CheckboxOption>
    <p className="text-[11px] text-gray-500 dark:text-gray-400">Made with HarfBuzz: shaping rules, ligatures, kerning and font names are kept, so complex scripts such as Bangla keep working.</p>
  </ExportOptionsModal>
);

export const SpriteDialog = ({ state, setState, onConfirm, glyphCount, scope, hiddenCount = 0, hasColour = false }) => (
  <ExportOptionsModal isOpen={state.isOpen} title="Export sprite sheet" onClose={() => setState(p => ({ ...p, isOpen: false }))} onConfirm={onConfirm} confirmDisabled={glyphCount === 0 || (!state.formats.png && !state.formats.svg && !state.formats.json)}>
    <p className="text-sm text-gray-600 dark:text-gray-400">Makes a sprite sheet of <span className="font-semibold">{scope === 'all' ? `all ${glyphCount.toLocaleString()}` : glyphCount.toLocaleString()}</span> {scope === 'selected' ? 'selected ' : scope === 'matching' ? 'matching ' : ''}glyph{glyphCount === 1 ? '' : 's'}{scope === 'matching' ? ' (the search results)' : scope === 'all' && hiddenCount ? ` with a character. The ${hiddenCount.toLocaleString()} without one are left out, as Unicode only is on` : ''}.</p>
    <p className="text-[11px] text-gray-500 dark:text-gray-400">Each glyph is centred in its cell and drawn plain: its position, turn, stroke and outline settings are not used, and one too big for its cell is made smaller.{hasColour ? ' Colour glyphs keep their colours.' : ''}</p>
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <label className="space-y-1 text-xs text-gray-500 dark:text-gray-400">
        <span>Cell size (px)</span>
        <ClampedNumberInput min={16} max={512} value={state.cell} onChange={(v) => setState(p => ({ ...p, cell: v }))} className="w-full px-2 py-1.5 text-sm bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg" />
      </label>
      <label className="space-y-1 text-xs text-gray-500 dark:text-gray-400">
        <span>Glyph colour</span>
        <span className="flex items-center gap-2 px-2 py-1 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg">
          <input type="color" aria-label="Glyph colour" value={state.color} onChange={(e) => setState(p => ({ ...p, color: e.target.value }))} className="h-6 w-8 bg-transparent border-none cursor-pointer" />
          <span className="tabular-nums text-xs uppercase">{state.color}</span>
        </span>
      </label>
    </div>
    {(() => { const l = computeSpriteLayout(glyphCount, state.cell); return <p className="text-[11px] text-gray-500 dark:text-gray-400">Result: {l.cols.toLocaleString()} × {l.rows.toLocaleString()} cells of {l.cell}px → {l.width.toLocaleString()} × {l.height.toLocaleString()} px</p>; })()}
    <div className="grid grid-cols-3 gap-2">
      <CheckboxOption className="p-2 gap-2" checked={state.formats.png} onChange={(v) => setState(p => ({ ...p, formats: { ...p.formats, png: v } }))}><FileImage size={16} /> PNG</CheckboxOption>
      <CheckboxOption className="p-2 gap-2" checked={state.formats.svg} onChange={(v) => setState(p => ({ ...p, formats: { ...p.formats, svg: v } }))}><FileType size={16} /> SVG</CheckboxOption>
      <CheckboxOption className="p-2 gap-2" checked={state.formats.json} onChange={(v) => setState(p => ({ ...p, formats: { ...p.formats, json: v } }))}><FileJson size={16} /> JSON</CheckboxOption>
    </div>
    {(state.formats.png || state.formats.svg) && (
      <label className="flex items-center gap-2 cursor-pointer pt-2 border-t border-gray-100 dark:border-gray-700">
        <input type="checkbox" checked={state.transparent} onChange={(e) => setState(p => ({ ...p, transparent: e.target.checked }))} className="w-4 h-4 text-brand-600 dark:text-brand-400 rounded" />
        <span className="text-sm">Transparent background</span>
      </label>
    )}
  </ExportOptionsModal>
);
