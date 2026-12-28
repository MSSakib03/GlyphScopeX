// Rulers along the top and left of the drawing window, in font units of the current glyph (as in
// FontLab and Illustrator). Drag out of a ruler to make a guide: from the top for a horizontal
// one, from the left for a vertical one. The pointer's place shows on both rulers.

import React, { useLayoutEffect, useRef, useState } from 'react';
import { useT } from '../fontlab/i18n';
import { useLive } from './liveStore';

const RULER = 18; // px

const STEPS = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000, 10000];
const stepFor = (s) => STEPS.find(st => st * s >= 46) || STEPS[STEPS.length - 1];

const Ticks = ({ horizontal, length, s, origin, zero }) => {
  // origin: screen position of font 0 along this ruler; zero: font units added (the glyph's place)
  const step = stepFor(s);
  const minor = step / (step % 5 === 0 ? 5 : 2);
  const toFont = (px) => (horizontal ? (px - origin) / s : (origin - px) / s) - zero;
  const a = toFont(0); const b = toFont(length);
  const lo = Math.floor(Math.min(a, b) / minor) * minor; const hi = Math.max(a, b);
  const out = [];
  for (let v = lo, n = 0; v <= hi && n < 600; v += minor, n++) {
    const px = horizontal ? origin + (v + zero) * s : origin - (v + zero) * s;
    const major = Math.abs(v / step - Math.round(v / step)) < 1e-6;
    const len = major ? RULER - 4 : 4;
    out.push(horizontal
      ? <line key={v} x1={px} x2={px} y1={RULER} y2={RULER - len} className="stroke-gray-400 dark:stroke-gray-600" strokeWidth={1} />
      : <line key={v} y1={px} y2={px} x1={RULER} x2={RULER - len} className="stroke-gray-400 dark:stroke-gray-600" strokeWidth={1} />);
    if (major) {
      const label = Math.round(v);
      out.push(horizontal
        ? <text key={`t${v}`} x={px + 2} y={9} className="fill-gray-500 dark:fill-gray-400 text-[8.5px] tabular-nums">{label}</text>
        : <text key={`t${v}`} x={9} y={px - 2} transform={`rotate(-90 9 ${px - 2})`} className="fill-gray-500 dark:fill-gray-400 text-[8.5px] tabular-nums">{label}</text>);
    }
  }
  return out;
};

/**
 * @param view   { s, ox, oy } screen = ox + x·s, oy − y·s
 * @param size   { w, h } of the canvas
 * @param at     { x, y } where the current glyph sits (font units), or null
 * @param cursor a store (liveStore.js) of the pointer in screen px, { sx, sy } or null: only its two marks follow it
 * @param onGuide ({ x } | { y }) → void, in the glyph's units
 */
// The pointer's place on a ruler, painted on a small canvas of its own: anything else that moves here (a line of the ruler,
// a sheet carried along) makes the browser sort all the layers of the page anew at every move, on a slow computer half of what a stroke costs.
const Mark = ({ cursor, across, long }) => {
  const sheet = useRef(null);
  useLayoutEffect(() => {
    const el = sheet.current; const g = el?.getContext?.('2d'); if (!g) return undefined;
    const k = window.devicePixelRatio || 1; el.width = Math.round((across ? long : RULER) * k); el.height = Math.round((across ? RULER : long) * k); let was = null;
    const put = () => {
      const c = cursor.get(); const at = c ? Math.round((across ? c.sx : c.sy) * k) : null; if (at === was) return; const thick = Math.max(1, Math.round(k));
      const bar = (from, wide) => (across ? [from, 0, wide, el.height] : [0, from, el.width, wide]);
      if (was !== null) g.clearRect(...bar(was - 1, thick + 2)); if (at !== null) { g.fillStyle = getComputedStyle(el).color; g.fillRect(...bar(at, thick)); } was = at;
    };
    put(); return cursor.subscribe(put);
  }, [cursor, across, long]);
  return <canvas ref={sheet} data-ruler-mark aria-hidden="true" className="absolute top-0 left-0 pointer-events-none text-brand-500" style={across ? { width: long, height: RULER } : { width: RULER, height: long }} />;
};

const still = { get: () => null, subscribe: () => () => {} };
const Rulers = ({ view: drawn, moving = still, size, at, cursor, chosen = null, onGuide }) => {
  const t = useT(); const view = useLive(moving) || drawn; // (while the page is carried along only the rulers are drawn again)
  const [drag, setDrag] = useState(null); // { axis: 'x'|'y', px }
  const { s, ox, oy } = view;
  const zx = at?.x || 0; const zy = at?.y || 0;
  const start = (axis) => (e) => {
    if (e.button !== 0 || !onGuide) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const rect = e.currentTarget.parentElement.getBoundingClientRect();
    setDrag({ axis, px: axis === 'y' ? e.clientY - rect.top : e.clientX - rect.left });
  };
  const move = (e) => {
    if (!drag) return;
    const rect = e.currentTarget.parentElement.getBoundingClientRect();
    setDrag(d => ({ ...d, px: d.axis === 'y' ? e.clientY - rect.top : e.clientX - rect.left }));
  };
  const end = () => {
    if (!drag) return;
    const d = drag; setDrag(null);
    if (d.px <= RULER || d.px > (d.axis === 'y' ? size.h : size.w)) return; // dropped back on the ruler, or out of sight
    if (d.axis === 'y') onGuide({ y: Math.round((oy - d.px) / s - zy) });
    else onGuide({ x: Math.round((d.px - ox) / s - zx) });
  };
  const preview = drag && drag.px > RULER ? (drag.axis === 'y' ? Math.round((oy - drag.px) / s - zy) : Math.round((drag.px - ox) / s - zx)) : null;
  const bar = 'absolute bg-gray-50/95 dark:bg-gray-900/95 border-gray-200 dark:border-gray-800 select-none';
  return (
    <>
      <svg width={size.w} height={RULER} className={`${bar} top-0 left-0 border-b cursor-s-resize`} style={{ touchAction: 'none' }}
        onPointerDown={start('y')} onPointerMove={move} onPointerUp={end} onPointerCancel={() => setDrag(null)} aria-label={t('Ruler: drag down for a guide')}>
        <title>{t('Ruler: drag down for a guide')}</title>
        {chosen && <rect data-ruler-shade x={ox + (zx + chosen.xMin) * s} width={Math.max(1, (chosen.xMax - chosen.xMin) * s)} y={0} height={RULER} className="fill-brand-500/20 dark:fill-brand-400/30" />}
        <Ticks horizontal length={size.w} s={s} origin={ox} zero={zx} />
      </svg>
      <svg width={RULER} height={size.h} className={`${bar} top-0 left-0 border-r cursor-e-resize`} style={{ touchAction: 'none' }}
        onPointerDown={start('x')} onPointerMove={move} onPointerUp={end} onPointerCancel={() => setDrag(null)} aria-label={t('Ruler: drag right for a guide')}>
        <title>{t('Ruler: drag right for a guide')}</title>
        {chosen && <rect data-ruler-shade y={oy - (zy + chosen.yMax) * s} height={Math.max(1, (chosen.yMax - chosen.yMin) * s)} x={0} width={RULER} className="fill-brand-500/20 dark:fill-brand-400/30" />}
        <Ticks length={size.h} s={s} origin={oy} zero={zy} />
      </svg>
      <Mark cursor={cursor} across long={size.w} /><Mark cursor={cursor} long={size.h} />
      <div className={`${bar} top-0 left-0 border-r border-b`} style={{ width: RULER, height: RULER }} />
      {drag && drag.px > RULER && (
        <svg width={size.w} height={size.h} className="absolute inset-0 pointer-events-none">
          {drag.axis === 'y'
            ? <line x1={0} x2={size.w} y1={drag.px} y2={drag.px} className="stroke-cyan-500" strokeWidth={1} />
            : <line y1={0} y2={size.h} x1={drag.px} x2={drag.px} className="stroke-cyan-500" strokeWidth={1} />}
          <text x={drag.axis === 'y' ? RULER + 6 : drag.px + 6} y={drag.axis === 'y' ? drag.px - 4 : RULER + 14} className="fill-cyan-600 text-[11px] font-semibold tabular-nums">{drag.axis === 'y' ? `y ${preview}` : `x ${preview}`}</text>
        </svg>
      )}
    </>
  );
};

export default Rulers;
