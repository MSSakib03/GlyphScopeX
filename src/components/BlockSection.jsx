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
  onSelectBlock, onDeleteBlock, onDownloadBlock, getSettingsForGlyph, getComparisonGlyph,
  onSelectGlyph, onUpdatePosition, onDragEnd, showGuidelines, focusedGlyphIndex,
}) => {
  const wholeBlock = fullBlock || block;
  const hasError = useMemo(() => block.glyphs.some(g => errorIndices.has(g.index)), [block.glyphs, errorIndices]);
  const isAllSelected = wholeBlock.glyphs.length > 0 && wholeBlock.glyphs.every(g => selectedIndices.has(g.index));

  return (
    <div className={cn("mb-8 border rounded-xl overflow-hidden shadow-sm transition-colors", hasError ? "border-red-200 dark:border-red-900 bg-red-50/50 dark:bg-red-900/10" : "border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800/50")}>
      <div className="flex items-center justify-between p-4 cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-700/50 transition-colors" onClick={onToggleCollapse}>
        <div className="flex items-center gap-3">
          {isCollapsed ? <ChevronDown size={18} /> : <ChevronUp size={18} />}
          <div>
            <h3 className={cn("font-bold flex items-center gap-2", hasError ? "text-red-600 dark:text-red-400" : "text-gray-800 dark:text-gray-200")}>{block.name}{hasError && <AlertTriangle size={14} className="animate-pulse" />}</h3>
            <span className="text-xs text-gray-500 font-mono">
              {formatRange(wholeBlock.start, wholeBlock.end)} • {block.isPartial ? `${block.count} of ${wholeBlock.count}` : block.count} Glyphs
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2" onClick={e => e.stopPropagation()}>
          <Button variant="ghost" size="icon" onClick={() => onDeleteBlock(wholeBlock)} className="text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30" title="Delete Block"><Trash2 size={16} /></Button>
          <Button variant="ghost" size="icon" onClick={() => onSelectBlock(wholeBlock, !isAllSelected)} title={isAllSelected ? "Deselect Block" : "Select Block"}>{isAllSelected ? <CheckSquare size={18} className="text-violet-600" /> : <Square size={18} className="text-gray-400" />}</Button>
          <Button variant="ghost" size="icon" onClick={() => onDownloadBlock(wholeBlock)} title="Download Block"><Download size={16} /></Button>
        </div>
      </div>

      {!isCollapsed && (
        <div className="p-4 grid gap-4 grid-cols-[repeat(auto-fill,minmax(120px,1fr))]">
          {block.glyphs.map(g => (
            <GlyphCard
              key={g.index}
              g={g}
              comparisonG={getComparisonGlyph(g)}
              settings={getSettingsForGlyph(g.index)}
              isSelected={selectedIndices.has(g.index)}
              isError={errorIndices.has(g.index)}
              onSelect={onSelectGlyph}
              onUpdatePosition={onUpdatePosition}
              onDragEnd={onDragEnd}
              showGuidelines={showGuidelines}
              isFocused={focusedGlyphIndex === g.index}
            />
          ))}
        </div>
      )}
    </div>
  );
};

export default BlockSection;
