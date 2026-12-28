// The corners of the letter that were cut, rounded or given an ink trap (cornerMarks.js), on the canvas: a dotted line from
// where the corner was to a small round grip. Pulled, it makes that one corner larger or smaller; pushed home, sharp again.

import React, { useMemo, useRef } from 'react';
import { useT } from '../fontlab/i18n';
import { CORNERS } from '../fontlab/engine/corners';
import { LEAST, cornerMarks, resizeCorner } from '../fontlab/engine/cornerMarks';

const NEAR = 20; // px: a grip is never closer to its corner, so the points there can still be taken

/** `X`, `Y`: font units → px; `scale`: px in one unit; `apply`: changes the project; `way`: a move of the pointer as the page has it (viewTurn.js). */
const CornerGhosts = ({ glyph, gid, apply, X, Y, scale, size, way = (x, y) => ({ x, y }) }) => {
  const t = useT(); const marks = useMemo(() => cornerMarks(glyph), [glyph]); const drag = useRef(null); const frame = useRef(0);
  if (!marks.length || marks.length > 60) return null;
  const set = (m, v, first) => apply(p => resizeCorner(p, gid, m.id, m.i, v), 'Changed a corner', { merge: !first });
  const down = (m) => (e) => {
    if (e.button > 0) return; e.stopPropagation(); e.preventDefault(); e.currentTarget.focus({ preventScroll: true }); try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* simulated pointers have none */ }
    drag.current = { m, x: e.clientX, y: e.clientY, size: Math.min(m.size, m.far), sent: m.size, first: true };
  };
  const move = (e) => {
    const d = drag.current; if (!d) return; e.stopPropagation(); const { m } = d; const by = way(e.clientX - d.x, e.clientY - d.y); const along = (by.x * m.dir.x - by.y * m.dir.y) / scale;
    d.want = Math.round(Math.max(0, Math.min(m.far, d.size + (along * 100) / m.unit))); if (frame.current) return;
    frame.current = requestAnimationFrame(() => { frame.current = 0; const now = drag.current; if (!now) return; const v = Math.max(LEAST, now.want); if (v !== now.sent) { set(now.m, v, now.first); now.sent = v; now.first = false; } }); // (it goes only when it is let go: a pull back brings it back)
  };
  const up = (e) => { const d = drag.current; if (!d) return; e.stopPropagation(); drag.current = null; cancelAnimationFrame(frame.current); frame.current = 0; if (d.want !== undefined && d.want !== d.sent) set(d.m, d.want, d.first); };
  const key = (m) => (e) => {
    const by = { ArrowUp: 5, ArrowRight: 5, ArrowDown: -5, ArrowLeft: -5 }[e.key]; const gone = e.key === 'Delete' || e.key === 'Backspace'; if (!by && !gone) return;
    e.preventDefault(); e.stopPropagation(); set(m, gone ? 0 : Math.max(LEAST, Math.min(m.far, Math.min(m.size, m.far) + by * (e.shiftKey ? 5 : 1))), gone);
  };
  return (
    <>
      <svg width={size.w} height={size.h} className="absolute left-0 top-0 pointer-events-none overflow-visible" aria-hidden="true">
        {marks.map((m) => { const x = X(m.corner.x); const y = Y(m.corner.y); const d = Math.max(NEAR, (Math.min(m.size, m.far) * m.unit * scale) / 100); return <g key={`${m.id}:${m.i}`} className="stroke-brand-500 dark:stroke-brand-300"><line x1={x} y1={y} x2={x + m.dir.x * d} y2={y - m.dir.y * d} strokeDasharray="2 3" /><path d={`M${x - 3},${y}H${x + 3}M${x},${y - 3}V${y + 3}`} /></g>; })}
      </svg>
      {marks.map((m) => {
        const d = Math.max(NEAR, (Math.min(m.size, m.far) * m.unit * scale) / 100); const name = t(CORNERS.find(c => c.id === m.end)?.name || 'Corner');
        return (
          <button key={`${m.id}:${m.i}`} type="button" data-corner-grip={m.i} aria-label={t('{name}, {n} per cent', { name, n: Math.round(m.size) })} title={t('{name}: pull to make this one corner larger or smaller, push it home to have it sharp again', { name })}
            onPointerDown={down(m)} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={key(m)}
            className="absolute z-10 w-6 h-6 -ml-3 -mt-3 [@media(pointer:coarse)]:w-10 [@media(pointer:coarse)]:h-10 [@media(pointer:coarse)]:-ml-5 [@media(pointer:coarse)]:-mt-5 flex items-center justify-center rounded-full cursor-grab touch-none focus-visible:outline-none group"
            style={{ left: X(m.corner.x) + m.dir.x * d, top: Y(m.corner.y) - m.dir.y * d }}>
            <span className="w-2.5 h-2.5 rounded-full border-2 border-brand-600 dark:border-brand-300 bg-white dark:bg-gray-900 group-hover:bg-brand-200 group-focus-visible:ring-2 group-focus-visible:ring-brand-400" />
          </button>
        );
      })}
    </>
  );
};
export default CornerGhosts;
