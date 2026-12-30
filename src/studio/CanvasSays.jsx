// The canvas for those who hear the screen: a line nobody sees, read out when a step is made on it (canvasWords.js).

import React, { useEffect, useRef, useState } from 'react';
import { useT } from '../fontlab/i18n';
import { canvasWords, letterWords } from './canvasWords';

const WAIT = 350; // ms: a tool taken with a key and the points it lets go of are one sentence

const CanvasSays = ({ letter, shapes, points, tool, chosen, past, future, last, next, at, nextAt, of }) => {
  const t = useT(); const now = { letter, shapes, points, tool, chosen, past, future, last, next, at, nextAt, of };
  const [says, setSays] = useState(''); const was = useRef(null);
  useEffect(() => {
    if (!was.current) { was.current = now; return undefined; }
    const id = setTimeout(() => {
      const line = canvasWords(was.current, now, t); was.current = now;
      if (line) setSays(s => (s === line ? `${line}\u00a0` : line)); // (the same words twice are read twice)
    }, WAIT);
    return () => clearTimeout(id);
  }); // (after every change: what is said is worked out from what was said before)
  return (
    <div className="sr-only">
      <p id="canvas-now">{letterWords(now, t)}</p>
      <p role="status" aria-live="polite" data-canvas-says>{says}</p>
    </div>
  );
};

export default CanvasSays;
