// The canvases of the draft, over the scene: what a gesture shows while it lasts (draft.js paints them).

import React, { useEffect, useRef } from 'react';

// the tints of the draft, read from these (so that they are the theme's own, light and dark)
const TINTS = { brush: 'text-gray-900 dark:text-gray-100', ring: 'text-gray-700 dark:text-gray-200', eraser: 'text-red-500', pencil: 'text-brand-600', pick: 'text-brand-500', guide: 'text-pink-500' };

/** @param painter  a `draftPainter()`: it is given the canvases here and told their size whenever that changes */
const DraftLayer = ({ painter }) => {
  const box = useRef(null); const ink = useRef(null); const kept = useRef(null); const tail = useRef(null); const over = useRef(null);
  useEffect(() => {
    const el = box.current; if (!el) return undefined;
    painter.attach({ ink: ink.current, kept: kept.current, tail: tail.current, over: over.current, probes: [...el.querySelectorAll('[data-ink]')] });
    // as many canvas pixels as the screen has; a phone's three or four to one would be nine or sixteen times the work for nothing the eye sees in a line under way
    const fit = () => { const dpr = window.devicePixelRatio || 1; const small = window.innerWidth < 768 || !!window.matchMedia?.('(pointer: coarse)').matches; painter.resize(el.clientWidth, el.clientHeight, small ? Math.min(2, dpr) : dpr); };
    const ro = new ResizeObserver(fit); ro.observe(el); window.addEventListener('resize', fit); fit();
    return () => { ro.disconnect(); window.removeEventListener('resize', fit); painter.detach(); };
  }, [painter]);
  return (
    <div ref={box} className="absolute inset-0 pointer-events-none overflow-hidden" aria-hidden="true" data-draft>
      <div ref={ink} className="absolute inset-0"><canvas ref={kept} className="absolute left-0 top-0" /><canvas ref={tail} className="absolute left-0 top-0" /></div>
      <canvas ref={over} className="absolute left-0 top-0" />
      <span hidden>{Object.entries(TINTS).map(([k, cls]) => <i key={k} data-ink={k} className={cls} />)}</span>
    </div>
  );
};

export default DraftLayer;
