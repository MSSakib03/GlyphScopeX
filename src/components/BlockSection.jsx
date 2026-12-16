import React, { useMemo } from 'react';
import { ChevronDown, ChevronUp, AlertTriangle, Trash2, CheckSquare, Square, Download } from 'lucide-react';
import { cn, formatRange } from '../utils/utils';
import { Button } from './UIComponents';
import GlyphCard from './GlyphCard';

/**
 * A (possibly partial, when a large block is split across pages) Unicode block.
 * Block-level actions (select / delete / download) always act on the whole block.
 */
const BlockSection = ({
  block, fullBlock, isCollapsed, onToggleCollapse, errorIndices, selectedIndices,
  onSelectBlock, onDeleteBlock, onDownloadBlock, getSettingsForGlyph, hasOwnPosition, getComparisonGlyph,
  onSelectGlyph, onUpdatePosition, onDragEnd, onInspect, showGuidelines, focusedGlyphIndex, exportOptions,
}) => {
  const wholeBlock = fullBlock || block;
  const hasError = useMemo(() => block.glyphs.some(g => errorIndices.has(g.index)), [block.glyphs, errorIndices]);
  const isAllSelected = wholeBlock.glyphs.length > 0 && wholeBlock.glyphs.every(g => selectedIndices.has(g.index));

  return (
    <section className={cn("mb-4 sm:mb-6 border rounded-xl sm:rounded-2xl shadow-sm transition-colors", hasError ? "border-red-200 dark:border-red-900/70 bg-red-50/40 dark:bg-red-950/10" : "border-gray-200/80 dark:border-gray-800 bg-white/80 dark:bg-gray-900/50")}>
      <div className={cn("sticky -top-3 sm:-top-4 lg:-top-6 z-20 flex items-center justify-between gap-2 px-3 sm:px-4 py-1.5 cursor-pointer backdrop-blur rounded-t-xl sm:rounded-t-2xl transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500", isCollapsed && "rounded-b-xl sm:rounded-b-2xl", hasError ? "bg-red-50/90 dark:bg-red-950/60" : "bg-white/90 dark:bg-gray-900/90 hover:bg-gray-50/90 dark:hover:bg-gray-800/90")}
        onClick={onToggleCollapse} role="button" tabIndex={0} aria-expanded={!isCollapsed}
        onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onToggleCollapse(); } }}>
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <span className="text-gray-500 dark:text-gray-400">{isCollapsed ? <ChevronDown size={18} /> : <ChevronUp size={18} />}</span>
          <div className="min-w-0 sm:flex sm:items-baseline sm:gap-3">
            <h3 className={cn("font-semibold leading-5 flex items-center gap-2 truncate min-w-0", hasError ? "text-red-600 dark:text-red-400" : "text-gray-900 dark:text-gray-100")}>{block.name}{hasError && <AlertTriangle size={14} className="shrink-0" />}</h3>
            <span className="block sm:inline text-[11px] leading-4 text-gray-500 dark:text-gray-400 tabular-nums whitespace-nowrap">
              {formatRange(wholeBlock.start, wholeBlock.end)} · {block.isPartial ? `${block.count} of ${wholeBlock.count}` : block.count} glyphs
            </span>
          </div>
        </div>
        <div className="flex items-center gap-0.5 sm:gap-1 shrink-0" onClick={e => e.stopPropagation()}>
          <Button variant="ghost" size="icon" onClick={() => onDeleteBlock(wholeBlock)} className="sm:p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30" title="Delete Block"><Trash2 size={16} /></Button>
          <Button variant="ghost" size="icon" className="sm:p-1.5" onClick={() => onSelectBlock(wholeBlock, !isAllSelected)} title={isAllSelected ? "Deselect Block" : "Select Block"}>{isAllSelected ? <CheckSquare size={18} className="text-brand-600 dark:text-brand-400" /> : <Square size={18} className="text-gray-500 dark:text-gray-400" />}</Button>
          <Button variant="ghost" size="icon" className="sm:p-1.5" onClick={() => onDownloadBlock(wholeBlock)} title="Download Block"><Download size={16} /></Button>
        </div>
      </div>

      {!isCollapsed && (
        <div className="p-2 sm:p-4 pt-1 glyph-grid" role="list" aria-label={`${block.name} glyphs`}>
          {block.glyphs.map(g => (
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
              isFocused={focusedGlyphIndex === g.index}
              exportOptions={exportOptions}
            />
          ))}
        </div>
      )}
    </section>
  );
};

export default BlockSection;
