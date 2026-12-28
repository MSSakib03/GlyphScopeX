// The pale letter as it lies on a canvas (ghost.js `paleOf`): text in the model's font. It
// comes in softly, never moves what is there, and takes no pointer. `y` is the baseline, `s` how many px a font unit is.

import React from 'react';

/** `outline`: only its edge, for lying over a drawing. */
const PaleLetter = ({ pale, x, y, s, outline = false }) => {
  if (pale?.state !== 'ready') return null; const strong = Math.max(0, Math.min(100, pale.strength ?? 15)) / 100;
  const own = { className: `pale-in pointer-events-none ${outline ? 'stroke-brand-500 dark:stroke-brand-400' : 'fill-brand-500 dark:fill-brand-400'}`, 'aria-hidden': true, 'data-pale': pale.model || 'device', ...(outline ? { fill: 'none', strokeOpacity: Math.min(1, strong * 4), strokeWidth: 1, vectorEffect: 'non-scaling-stroke' } : { fillOpacity: strong }) };
  const cut = (pale.cut || 0) * s; // (what stands before the glyph and is no part of it is cut off)
  return <text x={x - cut - (pale.shift || 0) * s} y={y} data-cut={cut || undefined} fontSize={pale.size * s} style={{ fontFamily: pale.family, ...(pale.cutTop && { clipPath: `inset(${pale.cutTop * s}px -999px -999px -999px)` }), ...(pale.cutLow && { clipPath: `inset(-999px -999px ${pale.cutLow * s}px -999px)` }), ...(cut && { clipPath: `inset(-999px -999px -999px ${cut}px)` }) }} direction={pale.rtl ? 'rtl' : undefined} textAnchor={pale.rtl ? 'end' : undefined} lang={pale.lang || undefined} xmlLang={pale.lang || undefined} {...own}>{pale.text}</text>;
};

export default PaleLetter;
