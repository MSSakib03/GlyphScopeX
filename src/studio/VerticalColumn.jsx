// Vertical text beside a text tab: the line set top to bottom in columns (right to left, as
// Chinese, Japanese and Korean are written; Mongolian columns run left to right), shaped by
// HarfBuzz from the compiled font, so vertical forms and vertical metrics show as apps show them.

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useT } from '../fontlab/i18n';
import { columnPieces } from './columnPieces';

/** `middle`: how high the middle of the line is over the baseline, in ems. */
const VerticalColumn = ({ buffer, text, features, current, onPick, upm, middle = 0, nameOf }) => {
  const tr = useT();
  const [hb, setHb] = useState(null);
  const [size, setSize] = useState(48);
  const ref = useRef(null);
  const [h, setH] = useState(400);
  useEffect(() => {
    let live = true;
    import('../utils/hb').then(async (m) => { const x = await m.getHarfBuzz(); if (live) setHb({ x, m }); }).catch(() => {});
    return () => { live = false; };
  }, []);
  useEffect(() => {
    const el = ref.current; if (!el) return undefined;
    const ro = new ResizeObserver(([e]) => setH(Math.max(120, e.contentRect.height)));
    ro.observe(el); return () => ro.disconnect();
  }, []);
  const plain = (text || '').trim();
  const mongolian = /[\p{Script=Mongolian}\p{Script=Phags_Pa}]/u.test(plain);
  const columns = useMemo(() => {
    if (!hb || !buffer || !plain) return [];
    try {
      const room = h - size; const cols = [];
      plain.split('\n').forEach((part) => {
        if (!part) { cols.push([]); return; }
        // break into columns that fit the height
        let col = []; let y = 0;
        columnPieces(hb.m, hb.x, buffer, part, { fontSize: size, features }).forEach((piece) => {
          if (col.length && (piece.turned ? y + piece.height > h - size * 0.2 : y > room)) { cols.push(col); col = []; y = 0; }
          piece.glyphs.forEach(g => col.push({ ...g, place: piece.turned ? `translate(${-middle * size} ${size * 0.1 + y}) rotate(90) translate(${g.x} ${g.y})` : `translate(${g.x} ${size * 0.1 + y + g.y})` }));
          y += piece.height;
        });
        if (col.length) cols.push(col);
      });
      return cols.map(c => c.map(g => ({ ...g, d: hb.m.glyphPathData(hb.x, buffer, g.id, { fontSize: size, ox: 0, oy: 0 }) })));
    } catch { return []; }
  }, [hb, buffer, plain, size, features, h, middle]);
  const colW = size * 1.25;
  const width = Math.max(colW, columns.length * colW);
  // the first column is the one at the right, unless they run left to right
  useEffect(() => { const el = ref.current; if (el) el.scrollLeft = mongolian ? 0 : el.scrollWidth; }, [width, mongolian]);
  return (
    <aside className="w-56 shrink-0 border-l border-gray-200 dark:border-gray-800 flex flex-col min-h-0 bg-white dark:bg-gray-950" aria-label={tr('Vertical text')}>
      <div className="flex items-center gap-2 px-2 py-1.5 border-b border-gray-200 dark:border-gray-800 text-[11px] text-gray-500 dark:text-gray-400">
        <span className="font-medium text-gray-700 dark:text-gray-200">{tr('Vertical')}</span>
        <input type="range" min={16} max={120} value={size} onChange={(e) => setSize(+e.target.value)} aria-label={tr('Size')} className="flex-1" />
        <span className="tabular-nums w-6 text-right">{size}</span>
      </div>
      <div ref={ref} className="flex-1 min-h-0 overflow-auto custom-scrollbar">
        {!plain ? <p className="p-3 text-xs text-gray-500 dark:text-gray-400">{tr('Type some text above.')}</p> : (
          <svg width={width} height={h} className="block" style={mongolian ? undefined : { marginLeft: 'auto' }}>
            {columns.map((c, ci) => {
              // CJK columns go right to left; Mongolian left to right
              const cx = mongolian ? colW * (ci + 0.5) : width - colW * (ci + 0.5);
              return (
                <g key={ci}>
                  <line x1={cx} x2={cx} y1={4} y2={h - 4} className="stroke-gray-100 dark:stroke-gray-800" />
                  {c.map((g, i) => (
                    <path key={i} d={g.d} transform={`translate(${cx} 0) ${g.place}`} role="button" tabIndex={0} aria-label={nameOf?.(g.id) || `${tr('Glyph')} ${g.id}`} aria-pressed={g.id === current} onClick={() => onPick?.(g.id)}
                      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick?.(g.id); } }}
                      className={g.id === current ? 'fill-brand-600 dark:fill-brand-400 cursor-pointer' : 'fill-gray-900 dark:fill-gray-100 hover:fill-brand-700 cursor-pointer'} />
                  ))}
                </g>
              );
            })}
          </svg>
        )}
      </div>
      <p className="px-2 py-1.5 border-t border-gray-200 dark:border-gray-800 text-[11px] text-gray-500 dark:text-gray-400">{tr(upm ? 'Set by HarfBuzz from the font as it is now: vert forms, vertical metrics and kerning down the line (vkrn) apply. Click a glyph to draw it.' : '')}</p>
    </aside>
  );
};

export default VerticalColumn;
