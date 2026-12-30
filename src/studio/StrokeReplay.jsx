// The strokes of a letter written again before one's eyes (X23): each stroke is uncovered along its own middle, in the order
// and the direction it was drawn. Whoever asked the system for less motion gets it stroke by stroke with a button.

import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Pause, Play, SkipForward } from 'lucide-react';
import { cn } from '../utils/utils';
import { contoursToPath } from '../fontlab/engine/outline';
import { livePieces, pieceNow } from '../fontlab/engine/live';
import { IconBtn } from './ui';

const lengthOf = (l) => l.reduce((s, [x, y], i) => (i ? s + Math.hypot(x - l[i - 1][0], y - l[i - 1][1]) : 0), 0);
/** When each stroke begins and how long it takes, in ms: a long one longer, a breath between two. */
const spansOf = (strokes, upm) => { let at = 0; return strokes.map((s) => { const long = Math.max(350, Math.min(1800, (s.len / upm) * 1100)); const from = at; at += long + 220; return { at: from, long }; }); };
const calm = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const big = 'max-md:w-10 max-md:h-10 [@media(pointer:coarse)]:w-10 [@media(pointer:coarse)]:h-10';

/** @param {{ g: object, frame: { top, bottom }, upm: number }} props */
const StrokeReplay = ({ g, frame, upm, className }) => {
  const id = `replay-${useId().replace(/\W/g, '')}`;
  const strokes = useMemo(() => livePieces(g).filter(q => q.item.kind === 'stroke').map((q) => { const it = pieceNow(q); return { line: it.line, len: lengthOf(it.line), size: it.size, d: contoursToPath(q.idx.map(i => g.contours[i]), 1) }; }).filter(s => s.len > 0), [g]);
  const rest = useMemo(() => { const taken = new Set(livePieces(g).filter(q => q.item.kind === 'stroke').flatMap(q => q.idx)); const cs = (g.contours || []).filter((_, i) => !taken.has(i)); return cs.length ? contoursToPath(cs, 1) : ''; }, [g]);
  const spans = useMemo(() => spansOf(strokes, upm), [strokes, upm]); const total = spans.length ? spans[spans.length - 1].at + spans[spans.length - 1].long : 0;
  const [t, setT] = useState(total); const [plays, setPlays] = useState(false); const from = useRef(0); const now = Math.min(t, total);
  useEffect(() => { if (!plays) return undefined; let raf = 0; const began = performance.now() - from.current; const tick = () => { const at = performance.now() - began; from.current = at; setT(at); if (at >= total) setPlays(false); else raf = requestAnimationFrame(tick); }; raf = requestAnimationFrame(tick); return () => cancelAnimationFrame(raf); }, [plays, total]);
  if (!strokes.length) return <p className="text-xs text-gray-600 dark:text-gray-300">This letter was not drawn with strokes of the Brush or Pencil, so there is no order to show.</p>;
  const share = (i) => Math.max(0, Math.min(1, (now - spans[i].at) / spans[i].long)); const at = strokes.findIndex((_, i) => share(i) < 0.999);
  const play = () => { if (plays) { setPlays(false); return; } if (now >= total) from.current = 0; else from.current = now; if (calm()) { next(); return; } setPlays(true); };
  const next = () => { setPlays(false); const i = Math.max(0, at); /* (all are written: from the first again) */ const to = spans[i].at + spans[i].long; from.current = to; setT(to); };
  const w = Math.max(g.advance, upm * 0.4); const pad = upm * 0.08; const h = frame.top - frame.bottom; const nowAt = at < 0 ? null : (() => { const s = strokes[at]; let left = s.len * share(at); for (let i = 1; i < s.line.length; i++) { const [a, b] = [s.line[i - 1], s.line[i]]; const d = Math.hypot(b[0] - a[0], b[1] - a[1]); if (left <= d) return [a[0] + ((b[0] - a[0]) * left) / (d || 1), a[1] + ((b[1] - a[1]) * left) / (d || 1)]; left -= d; } return s.line[s.line.length - 1]; })();
  return (
    <div className={className} data-replay data-at={at < 0 ? strokes.length : at}>
      <svg viewBox={`${-pad} ${-frame.top} ${w + 2 * pad} ${h}`} className="w-full h-48 rounded-md border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950" role="img" aria-label={`The letter in ${strokes.length === 1 ? 'one stroke' : `${strokes.length} strokes`}`}>
        <g transform="scale(1 -1)">
          <defs>{strokes.map((s, i) => <mask key={i} id={`${id}-${i}`} maskUnits="userSpaceOnUse" x={-upm} y={-upm * 2} width={upm * 5} height={upm * 5}><polyline points={s.line.map(([x, y]) => `${x},${y}`).join(' ')} fill="none" stroke="#fff" strokeWidth={s.size * 1.9} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={`${s.len} ${s.len * 2 + s.size * 4}`} strokeDashoffset={s.len * (1 - share(i))} opacity={share(i) > 0 ? 1 : 0} /></mask>)}</defs>
          <line x1={-pad} x2={w + pad} y1="0" y2="0" strokeWidth={upm / 250} className="stroke-gray-300 dark:stroke-gray-700" />
          {strokes.map((s, i) => <path key={`p${i}`} d={s.d} className="fill-gray-200 dark:fill-gray-800" />)}{rest && <path d={rest} className="fill-gray-200 dark:fill-gray-800" />}
          {strokes.map((s, i) => (share(i) >= 0.999 ? <path key={i} d={s.d} className="fill-gray-900 dark:fill-gray-100" /> : share(i) > 0 && <path key={i} d={s.d} mask={`url(#${id}-${i})`} className="fill-gray-900 dark:fill-gray-100" />))}{rest && at < 0 && <path d={rest} className="fill-gray-900 dark:fill-gray-100" />}
          {nowAt && now > 0 && <circle cx={nowAt[0]} cy={nowAt[1]} r={upm / 45} className="fill-orange-600" />}
        </g>
      </svg>
      <div className="mt-1.5 flex items-center gap-1"><IconBtn icon={plays ? Pause : Play} label={plays ? 'Stop' : 'Write it again'} onClick={play} className={big} /><IconBtn icon={SkipForward} label="Next stroke" onClick={next} className={big} /><span className={cn('text-xs text-gray-600 dark:text-gray-300 tabular-nums')} role="status">{at < 0 ? `${strokes.length} ${strokes.length === 1 ? 'stroke' : 'strokes'}` : `stroke ${at + 1} of ${strokes.length}`}</span></div>
    </div>
  );
};

export default StrokeReplay;
