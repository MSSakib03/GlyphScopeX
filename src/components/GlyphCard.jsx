import React, { useState, useRef, useMemo, useEffect } from 'react';
import { Copy, Check, RotateCcw, Maximize2, AlertTriangle } from 'lucide-react';
import toast from 'react-hot-toast';
import { cn, computeGlyphLayout, getGlyphPaint, getGlyphTransform, generateGlyphSVG, isDamagedGlyph, isLightColor, clippedSides, screenToMove } from '../utils/utils';
import { useNear } from './nearView';

const DRAG_THRESHOLD = 3;
const SNAP_THRESHOLD = 2;
const DOUBLE_CLICK_MS = 500;

/**
 * One glyph preview. All callback props must be referentially stable
 * (the parent keeps them stable) so that React.memo can skip re-renders.
 */
// Where the red mark for each cut-off edge sits on the canvas
const CUT_MARK = {
  top: 'top-0 inset-x-1 h-[3px]',
  bottom: 'bottom-0 inset-x-1 h-[3px]',
  left: 'left-0 inset-y-1 w-[3px]',
  right: 'right-0 inset-y-1 w-[3px]',
};

const GlyphCard = React.memo(function GlyphCard({
  g, comparisonG, settings, ownPosition, isSelected, isError, isFocused, isTabStop = false, showGuidelines,
  onSelect, onUpdatePosition, onDragEnd, onInspect, onFocusGlyph, exportOptions, early = false,
}) {
  const cardRef = useRef(null);
  // (far from what is on screen a card is only its place: a page of a thousand opens at once)
  const near = useNear(cardRef, early) || isFocused;
  const [isDragging, setIsDragging] = useState(false);
  const [copied, setCopied] = useState(false);
  const [smartGuides, setSmartGuides] = useState({ x: false, y: false });
  const dragStartRef = useRef({ x: 0, y: 0, initialTx: 0, initialTy: 0, scale: 1 });
  const hasMovedRef = useRef(false);
  const lastClickRef = useRef(-Infinity);

  const layout = useMemo(() => (near ? computeGlyphLayout(g, settings) : null), [near, g, settings]);
  const damaged = near && !layout && isDamagedGlyph(g);
  // The canvas edges a clipping glyph is cut off at, marked in red on the card
  const cutSides = useMemo(() => (isError ? clippedSides(g, settings) : []), [isError, g, settings]);
  const comparisonD = useMemo(() => (near && comparisonG ? computeGlyphLayout(comparisonG, settings)?.d : null), [near, comparisonG, settings]);
  const paint = getGlyphPaint(settings);
  const transform = getGlyphTransform(settings);
  const cx = settings.canvasWidth / 2;
  const cy = settings.canvasHeight / 2;
  const far = Math.max(1000, 2 * settings.canvasWidth, 2 * settings.canvasHeight); // guide lines run past every edge

  const guides = useMemo(() => {
    if (!showGuidelines || !layout || !g.fontMetrics) return null;
    const { yPos, fontScale } = layout;
    const m = g.fontMetrics;
    return {
      baseline: yPos,
      ascender: yPos - (m.ascender * fontScale),
      descender: yPos - (m.descender * fontScale),
      capHeight: m.capHeight !== undefined ? yPos - (m.capHeight * fontScale) : undefined,
      xHeight: m.xHeight !== undefined ? yPos - (m.xHeight * fontScale) : undefined,
    };
  }, [showGuidelines, layout, g.fontMetrics]);

  useEffect(() => {
    if (!isFocused || !cardRef.current) return;
    // The arrow keys move the highlight; when the keyboard focus is in the grid it goes along
    const from = document.activeElement?.closest?.('[data-glyph-index]');
    if (from && from !== cardRef.current) cardRef.current.focus({ preventScroll: true });
    cardRef.current.scrollIntoView({ behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'nearest' });
  }, [isFocused]);

  useEffect(() => {
    if (!copied) return undefined;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);

  const handleCopy = async (e) => {
    e.stopPropagation();
    if (!layout) return;
    try {
      // Same SVG as the export (trim, precision, currentColor…)
      await navigator.clipboard.writeText(generateGlyphSVG(g, settings, exportOptions));
      setCopied(true);
    } catch {
      toast.error('Could not access the clipboard.');
    }
  };

  const handleResetPosition = (e) => {
    e.stopPropagation();
    onUpdatePosition(g.index, null, null); // back to the shared position
    onDragEnd();
  };

  const handlePointerDown = (e) => {
    if (e.button !== 0) return;
    // Touch: a tap selects, a swipe scrolls the page. Moving glyphs by dragging needs a
    // mouse or pen, otherwise the cards (which fill the screen) would block scrolling.
    if (e.pointerType === 'touch') {
      dragStartRef.current = { ...dragStartRef.current, x: e.clientX, y: e.clientY, touch: true };
      return;
    }
    e.preventDefault();
    // preventDefault keeps focus where it was: move it off a text field or slider, so the
    // keyboard shortcuts that follow act on the grid and not on that control
    const active = document.activeElement;
    if (active && active !== document.body && typeof active.blur === 'function') active.blur();
    // Convert screen pixels to canvas units so the glyph follows the cursor exactly
    // (the drawing keeps its shape inside the box, so the tighter side gives the scale)
    const box = e.currentTarget.querySelector('svg')?.getBoundingClientRect();
    const fit = box && box.width > 0 && box.height > 0 ? Math.max(settings.canvasWidth / box.width, settings.canvasHeight / box.height) : 0;
    dragStartRef.current = {
      x: e.clientX, y: e.clientY,
      initialTx: settings.translateX, initialTy: settings.translateY,
      scale: fit > 0 ? fit : 1,
    };
    hasMovedRef.current = false;
    setIsDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e) => {
    if (!isDragging) return;
    // The button came up somewhere we never heard about (another window, a blur): end the drag here
    if (e.pointerType !== 'touch' && e.buttons === 0) { finishPointer(e, true); return; }
    const start = dragStartRef.current;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (!hasMovedRef.current && Math.abs(dx) <= DRAG_THRESHOLD && Math.abs(dy) <= DRAG_THRESHOLD) return;
    hasMovedRef.current = true;

    if (layout) {
      setSmartGuides({
        x: Math.abs(layout.centerX - cx) < SNAP_THRESHOLD,
        y: Math.abs(layout.centerY - cy) < SNAP_THRESHOLD,
      });
    }
    // Follow the pointer on screen even when the glyph is rotated or flipped
    const move = screenToMove(dx * start.scale, dy * start.scale, settings);
    onUpdatePosition(g.index, Math.round(start.initialTx + move.dx), Math.round(start.initialTy + move.dy));
  };

  const finishPointer = (e, cancelled = false) => {
    if (dragStartRef.current.touch) {
      const start = dragStartRef.current;
      dragStartRef.current = { ...start, touch: false };
      const moved = Math.abs(e.clientX - start.x) > 10 || Math.abs(e.clientY - start.y) > 10;
      // No Ctrl or Shift on a phone: a tap adds or removes the glyph from the selection
      if (!cancelled && !moved) onSelect(g.index, { shift: false, toggle: true });
      return;
    }
    if (!isDragging) return;
    setIsDragging(false);
    setSmartGuides({ x: false, y: false });
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    if (hasMovedRef.current) onDragEnd();
    else if (!cancelled) {
      // The second click of a double-click inspects the glyph: it must not take its selection away again
      const second = e.timeStamp - lastClickRef.current < DOUBLE_CLICK_MS;
      lastClickRef.current = second ? -Infinity : e.timeStamp;
      if (!(second && isSelected)) onSelect(g.index, { shift: e.shiftKey, toggle: e.ctrlKey || e.metaKey });
    }
  };

  const spoken = g.unicodeName || g.name || g.hex;
  const hasManualOffset = ownPosition; // moved on its own, not only by the shared settings
  // Transparent canvas: preview on a surface that contrasts with the glyph colour
  // (dark glyphs on light, light glyphs on dark), whatever the app theme is.
  const glyphIsLight = isLightColor(settings.color);
  const bgStyle = settings.renderMode === 'negative'
    ? { backgroundColor: settings.color }
    : settings.backgroundColor === 'transparent'
      ? {
        backgroundColor: glyphIsLight ? 'rgb(var(--gray-900))' : '#ffffff',
        backgroundImage: `radial-gradient(${glyphIsLight ? 'rgb(var(--gray-700))' : '#e4e6ea'} 1px, transparent 1px)`,
        backgroundSize: '12px 12px',
      }
      : { backgroundColor: settings.backgroundColor };

  // The grid is one stop for Tab: the current card and its buttons; the arrow keys go on from there
  const tabIndex = isTabStop ? 0 : -1;

  return (
    <div
      ref={cardRef}
      data-glyph-index={g.index}
      data-selected={isSelected || undefined}
      role="listitem"
      tabIndex={tabIndex}
      onFocus={(e) => { if (e.target === e.currentTarget && !isFocused && e.currentTarget.matches(':focus-visible')) onFocusGlyph?.(g.index); }}
      aria-label={`${g.seq || (g.unicode !== undefined ? String.fromCodePoint(g.unicode) : '')} ${g.hex} ${g.unicodeName}${isSelected ? ', selected' : ''}${isError ? `, cut off${cutSides.length ? ` at the ${cutSides.length > 1 ? `${cutSides.slice(0, -1).join(', ')} and ${cutSides[cutSides.length - 1]}` : cutSides[0]}` : ''}` : ''}${layout || !near ? '' : damaged ? ', damaged in the font file' : ', blank'}`.trim()}
      className={cn("group outline-none bg-white dark:bg-gray-900 rounded-xl border overflow-hidden flex flex-col hover:shadow-lg hover:shadow-gray-900/5 relative isolate",
        isSelected ? "border-brand-500 ring-2 ring-brand-500/30" : (isError ? "border-red-400 bg-red-50 dark:bg-red-950/30 dark:border-red-800" : "border-gray-200/80 dark:border-gray-800 hover:border-brand-300 dark:hover:border-brand-800"),
        isFocused && "ring-2 ring-offset-2 ring-brand-500 z-10",
        near ? 'transition-[box-shadow,border-color]' : 'card-place'
      )}
    >
      {near && <>
      <div className="glyph-card-actions hover-reveal absolute top-1 right-1 sm:top-2 sm:right-2 z-20 flex flex-col gap-1">
        <button type="button" tabIndex={tabIndex} onClick={handleCopy} disabled={!layout} className="p-1.5 rounded-full bg-white/90 dark:bg-gray-900/90 shadow-sm border border-gray-200 dark:border-gray-700 text-gray-500 dark:text-gray-400 hover:text-brand-600 disabled:opacity-40" title="Copy SVG code" aria-label={`Copy the SVG code of ${spoken}`}>
          {copied ? <Check size={12} className="text-gray-700 dark:text-gray-200" /> : <Copy size={12} />}
        </button>
        {onInspect && (
          <button type="button" tabIndex={tabIndex} onClick={(e) => { e.stopPropagation(); onInspect(g.index); }} className="p-1.5 rounded-full bg-white/90 dark:bg-gray-900/90 shadow-sm border border-gray-200 dark:border-gray-700 text-gray-500 dark:text-gray-400 hover:text-brand-600" title="Inspect glyph (double-click / Enter)" aria-label={`Inspect ${spoken}`}>
            <Maximize2 size={12} />
          </button>
        )}
        {hasManualOffset && (
          <button type="button" tabIndex={tabIndex} onClick={handleResetPosition} className="p-1.5 rounded-full bg-white/90 dark:bg-gray-900/90 shadow-sm border border-gray-200 dark:border-gray-700 text-gray-500 dark:text-gray-400 hover:text-red-500" title="Reset position" aria-label={`Reset the position of ${spoken}`}>
            <RotateCcw size={12} />
          </button>
        )}
      </div>

      <div
        className={cn("glyph-drag-area relative flex-1 min-h-[44px] sm:min-h-[72px] p-1.5 sm:p-2 flex items-center justify-center", isDragging ? "cursor-grabbing" : "cursor-grab")}
        // A pen hovering over the card may drag it; a finger still scrolls (see index.css)
        onPointerEnter={(e) => { if (e.pointerType === 'pen') e.currentTarget.style.touchAction = 'none'; }}
        onPointerLeave={(e) => { if (e.pointerType === 'pen') e.currentTarget.style.touchAction = ''; }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={(e) => finishPointer(e)}
        onPointerCancel={(e) => finishPointer(e, true)}
        onLostPointerCapture={(e) => finishPointer(e, true)}
        onDoubleClick={() => onInspect?.(g.index)}
      >
        <div style={{
          // Narrower when the height limit applies, so the box keeps the canvas's shape (a tall canvas stays tall)
          width: `min(100%, calc(max(24px, calc(var(--card-min, 96px) * var(--card-scale, 1) - 16px)) * ${(settings.canvasWidth / settings.canvasHeight).toFixed(4)}))`,
          aspectRatio: `${settings.canvasWidth}/${settings.canvasHeight}`,
        }} className="relative flex items-center justify-center pointer-events-none">
          <div className="absolute inset-0 rounded-md border border-gray-100 dark:border-gray-700 overflow-hidden" style={bgStyle} />
          {cutSides.map(side => (
            <div key={side} aria-hidden="true" className={cn("absolute z-20 bg-red-500/80 rounded-full", CUT_MARK[side])} />
          ))}

          <svg aria-hidden="true" viewBox={`0 0 ${settings.canvasWidth} ${settings.canvasHeight}`} className="w-full h-full overflow-visible relative z-10">
            <g transform={transform}>
              {smartGuides.x && (<line x1={cx} y1={-far} x2={cx} y2={far} stroke="#ec4899" strokeWidth="1" strokeDasharray="4,2" vectorEffect="non-scaling-stroke" />)}
              {smartGuides.y && (<line x1={-far} y1={cy} x2={far} y2={cy} stroke="#ec4899" strokeWidth="1" strokeDasharray="4,2" vectorEffect="non-scaling-stroke" />)}
              {guides && (
                <g strokeWidth="0.5" className="opacity-60">
                  <line x1={-far} x2={far} y1={guides.ascender} y2={guides.ascender} stroke="#10b981" strokeDasharray="4,2" vectorEffect="non-scaling-stroke" />
                  {guides.capHeight !== undefined && (<line x1={-far} x2={far} y1={guides.capHeight} y2={guides.capHeight} stroke="#f97316" strokeDasharray="2,2" vectorEffect="non-scaling-stroke" />)}
                  {guides.xHeight !== undefined && (<line x1={-far} x2={far} y1={guides.xHeight} y2={guides.xHeight} stroke="#8b5cf6" strokeDasharray="2,2" vectorEffect="non-scaling-stroke" />)}
                  <line x1={-far} x2={far} y1={guides.baseline} y2={guides.baseline} stroke="#3b82f6" strokeWidth="0.8" vectorEffect="non-scaling-stroke" />
                  <line x1={-far} x2={far} y1={guides.descender} y2={guides.descender} stroke="#ef4444" strokeDasharray="4,2" vectorEffect="non-scaling-stroke" />
                </g>
              )}
              {layout?.layers
                ? layout.layers.map((l, i) => <path key={i} d={l.d} fill={l.color} fillOpacity={l.opacity} />)
                : layout
                ? (<path d={layout.d} fill={paint.fill} stroke={paint.stroke} strokeWidth={paint.strokeWidth} paintOrder={paint.paintOrder} strokeLinejoin="round" />)
                : null}
              {comparisonD && (<path d={comparisonD} fill={settings.comparisonColor} opacity={settings.comparisonOpacity} stroke="none" />)}
            </g>
          </svg>
          {/* Nothing to draw: a space and the like is blank on purpose; an outline that can't be read is not */}
          {!layout && !/^\p{Cc}$/u.test(g.unicode === undefined || g.unicode === null ? '' : String.fromCodePoint(g.unicode)) && (damaged
            ? <span className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-0.5 text-[9px] leading-none font-medium text-red-600" title="The outline of this glyph is damaged in the font file"><AlertTriangle size={14} />damaged</span>
            : <span className={cn('absolute inset-0 z-10 flex items-center justify-center text-[9px] leading-none', glyphIsLight ? 'text-white' : 'on-paper text-gray-500')}>blank</span>)}
        </div>
      </div>
      <div className="px-1.5 sm:px-2 py-1 sm:py-1.5 bg-gray-50/80 dark:bg-gray-800/50 border-t border-gray-100 dark:border-gray-800 text-center pointer-events-none flex flex-col justify-center min-h-[28px] sm:min-h-[40px]">
        {/* One line high: where the character doesn't fit beside the code it wraps out of sight, never the code */}
        <div className="pointer-events-auto text-[10px] font-semibold tabular-nums text-gray-600 dark:text-gray-300 leading-tight h-[1.25em] overflow-hidden flex flex-wrap justify-center gap-x-1" title={g.seq ? `${g.seq} (${g.seqKind})` : g.hex}><span className={cn('max-w-full truncate', g.seq && 'font-sans text-brand-600 dark:text-brand-300')}>{g.seq || g.hex}</span>{g.unicode !== undefined && g.unicode !== null && g.unicode > 32 && <span className="font-sans font-normal text-gray-500 dark:text-gray-400">{String.fromCodePoint(g.unicode)}</span>}</div>
        <div className="glyph-card-name pointer-events-auto hidden sm:block text-[9px] text-gray-500 dark:text-gray-400 truncate leading-tight mt-0.5" title={g.unicodeName}>{g.unicodeName}</div>
      </div>
      </>}
    </div>
  );
});

export default GlyphCard;
