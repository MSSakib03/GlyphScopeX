import React, { useMemo } from 'react';
import { ChevronDown, ChevronUp, AlertTriangle, Trash2, CheckSquare, Square, Download } from 'lucide-react';
import { cn, formatRange, plural } from '../utils/utils';
import { Button } from './UIComponents';
import GlyphCard from './GlyphCard';

/**
 * A (possibly partial, when a large block is split across pages) Unicode block.
 * Block-level actions (select / delete / download) always act on the whole block.
 */
const BlockSection = ({
  block, fullBlock, isCollapsed, onToggleCollapse, errorIndices, selectedIndices,
  onSelectBlock, onDeleteBlock, onDownloadBlock, matching = false, getSettingsForGlyph, hasOwnPosition, getComparisonGlyph,
  onSelectGlyph, onUpdatePosition, onDragEnd, onInspect, onFocusGlyph, showGuidelines, focusedGlyphIndex, tabStopIndex, exportOptions, first = false, most = Infinity,
}) => {
  const wholeBlock = fullBlock || block;
  const hasError = useMemo(() => block.glyphs.some(g => errorIndices.has(g.index)), [block.glyphs, errorIndices]);
  const isAllSelected = wholeBlock.glyphs.length > 0 && wholeBlock.glyphs.every(g => selectedIndices.has(g.index));

  return (
    <section className={cn("mb-4 sm:mb-6 border rounded-xl sm:rounded-2xl shadow-sm transition-colors", hasError ? "border-red-200 dark:border-red-900/70 bg-red-50/40 dark:bg-red-950/10" : "border-gray-200/80 dark:border-gray-800 bg-white/80 dark:bg-gray-900/50")}>
      <div className={cn("sticky -top-3 sm:-top-4 lg:-top-6 z-20 flex items-center justify-between gap-2 px-3 sm:px-4 py-1.5 backdrop-blur rounded-t-xl sm:rounded-t-2xl transition-colors", isCollapsed && "rounded-b-xl sm:rounded-b-2xl", hasError ? "bg-red-50/90 dark:bg-red-950/60" : "bg-white/90 dark:bg-gray-900/90 hover:bg-gray-50/90 dark:hover:bg-gray-800/90")}>
        {/* The title is the fold button; the block actions sit beside it, not inside it */}
        <button type="button" onClick={onToggleCollapse} aria-expanded={!isCollapsed} className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1 self-stretch text-left rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500">
          <span className="text-gray-500 dark:text-gray-400">{isCollapsed ? <ChevronDown size={18} /> : <ChevronUp size={18} />}</span>
          <span className="min-w-0 sm:flex sm:items-baseline sm:gap-3">
            <span className={cn("font-semibold leading-5 flex items-center gap-2 truncate min-w-0", hasError ? "text-red-600 dark:text-red-400" : "text-gray-900 dark:text-gray-100")}>{block.name}{hasError && <AlertTriangle size={14} className="shrink-0" />}</span>
            <span className="block sm:inline text-[11px] leading-4 text-gray-500 dark:text-gray-400 tabular-nums whitespace-nowrap">
              {formatRange(wholeBlock.start, wholeBlock.end)} · {block.isPartial ? `${block.count.toLocaleString()} of ${wholeBlock.count.toLocaleString()} glyphs` : `${block.count.toLocaleString()} glyph${block.count === 1 ? '' : 's'}`}
            </span>
          </span>
        </button>
        <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
          <Button variant="ghost" size="icon" onClick={() => onDeleteBlock(wholeBlock)} className="sm:p-1.5 hover:text-red-600 hover:bg-red-50 dark:hover:text-red-400 dark:hover:bg-red-900/30" title={matching ? `Remove the ${plural(wholeBlock.count, 'matching glyph')}` : "Remove block"}><Trash2 size={16} /></Button>
          <Button variant="ghost" size="icon" className="sm:p-1.5" onClick={() => onSelectBlock(wholeBlock, !isAllSelected)} title={matching ? (isAllSelected ? "Deselect the matching glyphs" : "Select the matching glyphs") : (isAllSelected ? "Deselect block" : "Select block")}>{isAllSelected ? <CheckSquare size={18} className="text-brand-600 dark:text-brand-400" /> : <Square size={18} className="text-gray-500 dark:text-gray-400" />}</Button>
          <Button variant="ghost" size="icon" className="sm:p-1.5" onClick={() => onDownloadBlock(wholeBlock)} title={matching ? `Download the ${plural(wholeBlock.count, 'matching glyph')}` : "Download block"}><Download size={16} /></Button>
        </div>
      </div>

      {!isCollapsed && (
        <div className="p-2 sm:p-4 pt-1 glyph-grid" role="list" aria-label={`${block.name} glyphs`}>
          {(block.glyphs.length > most ? block.glyphs.slice(0, most) : block.glyphs).map((g, i) => (
            <GlyphCard
              key={g.index}
              g={g}
              comparisonG={getComparisonGlyph(g)}
              settings={getSettingsForGlyph(g.index)}
              ownPosition={hasOwnPosition(g.index)}
              isSelected={selectedIndices.has(g.index)}
              isError={errorIndices.has(g.index)}
              onSelect={onSelectGlyph}
              onUpdatePosition={onUpdatePosition}
              onDragEnd={onDragEnd}
              onInspect={onInspect}
              showGuidelines={showGuidelines}
              onFocusGlyph={onFocusGlyph}
              isFocused={focusedGlyphIndex === g.index}
              isTabStop={tabStopIndex === g.index}
              exportOptions={exportOptions}
              early={first && i < 36}
            />
          ))}
        </div>
      )}
    </section>
  );
};

export default BlockSection;
