// A page of cells, a page of Design (T30): what a printed template does, on the screen. Each cell shows the lines of the font
// and the letter pale; it is drawn right there with the brush in hand, and is in the font as soon as the pen is lifted.

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Eraser } from 'lucide-react';
import { cn, plural } from '../utils/utils';
import { Button } from '../components/UIComponents';
import { glyphPath, verticalFrame } from '../fontlab/labUtils';
import { brushOf, handOf, knowsBarrel } from '../fontlab/engine/brushes';
import { forBarrel, nibAngle } from './brushList';
import { addPiece, strokePiece } from '../fontlab/engine/live';
import { setOutline } from '../fontlab/engine/edits';
import { setMeta } from '../fontlab/engine/source';
import { hasInk } from '../fontlab/engine/project';
import { withProposedSides } from '../fontlab/engine/sidesAfterStroke';
import { Card } from './pageBits';
import { drawGroups } from './drawingOrder';
import { paleText } from './ghost';
import PaleLetter from './PaleLetter';
import { useModels } from '../fontlab/models';
import { ruleLines } from './practice';
import { lineOfHand } from './toolHelpers';

const finger = 'max-md:min-h-10 [@media(pointer:coarse)]:min-h-10';
const PER = 12;
const Cell = ({ angle, project, gid, ch, frame, lines, size, ready, inHand, onStroke, onClean, onOpen }) => {
  const g = project.glyphs[gid]; const upm = project.upm; const svg = useRef(null); const pts = useRef(null); const [now, setNow] = useState(null); const drawn = hasInk(project, g);
  // the cell takes its measure from the pale letter once its font is here, and keeps it while the letter gets its width
  useModels(); const pale = paleText(project, ch);
  const wide = pale?.box?.advance || upm * 0.6; const w0 = Math.max(upm * 1.05, wide + upm * 0.15); const x0 = (wide - w0) / 2; const h = frame.top - frame.bottom; // (the cell keeps its place while the letter gets its width)
  const place = (e) => { const m = svg.current.getScreenCTM().inverse(); return { x: e.clientX * m.a + m.e, y: -(e.clientY * m.d + m.f), t: e.timeStamp, ...handOf(e, angle) }; };
  const down = (e) => {
    // (a palm or a second finger does not take the place of the line that is being drawn; a pen does take that of a finger)
    if (e.button || !ready || g.components?.length || (pts.current && !(e.pointerType === 'pen' && !pts.current.pen))) return; e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); const q = place(e); pts.current = { id: e.pointerId, pen: e.pointerType === 'pen', list: [q] }; setNow([q]);
  };
  const move = (e) => { if (pts.current?.id !== e.pointerId) return; const all = e.nativeEvent.getCoalescedEvents?.() || []; pts.current.list.push(...(all.length ? all : [e]).map(place)); setNow([...pts.current.list]); };
  const up = (e) => { if (pts.current?.id !== e.pointerId) return; const { list } = pts.current; pts.current = null; setNow(null); onStroke(gid, lineOfHand(list, size)); };
  return (
    <div className="rounded-lg border border-gray-200 dark:border-gray-800 overflow-hidden bg-white dark:bg-gray-950">
      <svg ref={svg} data-cell={gid} viewBox={`${x0} ${-frame.top} ${w0} ${h}`} role="img" aria-label={drawn ? `${ch}: drawn` : `Draw ${ch} here`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={(e) => { if (pts.current?.id === e.pointerId) { pts.current = null; setNow(null); } }} style={{ aspectRatio: `${upm * 1.05} / ${h}` }} className="block w-full touch-none select-none cursor-crosshair">
        {lines.map(([y, strong]) => <line key={y} x1={x0} x2={x0 + w0} y1={-y} y2={-y} strokeWidth={upm / 200} className={strong ? 'stroke-sky-500' : 'stroke-sky-200 dark:stroke-sky-900'} />)}
        {(!drawn || inHand) && <PaleLetter pale={pale} x={0} y={0} s={1} />}
        {drawn && <path d={glyphPath(project, gid)} transform="scale(1 -1)" className="fill-gray-900 dark:fill-gray-100" />}
        {now && <polyline points={now.map(q => `${q.x},${-q.y}`).join(' ')} fill="none" strokeWidth={size * 0.8} strokeLinecap="round" strokeLinejoin="round" className="stroke-gray-600 dark:stroke-gray-300" />}
      </svg>
      <div className="flex items-center gap-1 px-1.5 border-t border-gray-100 dark:border-gray-800">
        <button type="button" onClick={() => onOpen(gid)} title="Open it in the drawing window" className={cn('flex-1 min-w-0 truncate text-left text-sm text-gray-700 dark:text-gray-200 hover:text-brand-700 h-8', 'max-md:h-10 [@media(pointer:coarse)]:h-10')}>{ch}</button>
        <button type="button" disabled={!drawn} onClick={() => onClean(gid)} aria-label={`Clean the cell of ${ch}`} title="Clean the cell" className="h-8 w-8 max-md:h-10 max-md:w-10 [@media(pointer:coarse)]:h-10 [@media(pointer:coarse)]:w-10 inline-flex items-center justify-center rounded text-gray-500 hover:text-red-600 disabled:opacity-0"><Eraser size={14} /></button>
      </div>
    </div>
  );
};

const CellsPage = ({ project, apply, ready, onOpen }) => {
  const waiting = useCallback((p) => drawGroups(p).flatMap(q => q.glyphs.filter(x => !x.drawn && !/\p{M}/u.test(x.ch) && !p.glyphs[x.gid].components?.length).map(x => ({ gid: x.gid, ch: x.ch }))), []);
  const [list, setList] = useState(() => waiting(project).slice(0, PER)); const left = useMemo(() => waiting(project).length, [project, waiting]);
  const frame = useMemo(() => { const f = verticalFrame(project); const pad = project.upm * 0.05; return { top: f.top + pad, bottom: f.bottom - pad }; }, [project]);
  const lines = useMemo(() => { const L = ruleLines(project); return [[L.top, false], [L.bottom, false], [L.body, false], [0, true]]; }, [project]);
  const [hand, setHand] = useState(null); // (the pale shape stays under a letter until the next is begun)
  const { brush, size } = brushOf({}, project.upm); const at = useRef(null); // the letter in hand: it gets its sides when the next one is begun, so that it does not move under the pen
  const sides = useCallback(() => { const gid = at.current; at.current = null; setHand(null); if (gid !== null) apply(p => (hasInk(p, p.glyphs[gid]) ? withProposedSides(p, [gid]).project : p), 'Set the sides of a letter', { merge: 'cells' }); }, [apply]);
  const later = useRef(sides); useEffect(() => { later.current = sides; }); useEffect(() => () => later.current(), []);
  const stroke = (gid, line) => {
    if (at.current !== null && at.current !== gid) sides();
    const item = strokePiece({ line, size, brush: forBarrel(brush, knowsBarrel()) });
    apply(p => addPiece(p, gid, item), `Drew ${list.find(x => x.gid === gid)?.ch || 'a stroke'}`); at.current = gid; setHand(gid);
  };
  const clean = (gid) => { if (at.current === gid) at.current = null; apply(p => setMeta(setOutline(p, gid, { contours: [] }), [gid], { live: undefined, sidesBy: undefined }), `Cleaned the cell of ${list.find(x => x.gid === gid)?.ch}`); };
  const next = () => { sides(); setList(waiting(project).slice(0, PER)); }; const done = list.filter(x => hasInk(project, project.glyphs[x.gid])).length;
  if (!list.length) return <Card title="A page of cells" text="Every letter of this font is drawn. Add characters on the Font page, and they come here." />;
  return (
    <Card title="A page of cells" text={`Like a printed template, on the screen: draw each letter over its pale shape${brush.name ? ` with the brush in hand (${brush.name})` : ''}. It is in the font as soon as you lift the pen, and gets its sides when you go on to the next.`}>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6 gap-2.5" data-cells>{list.map(x => <Cell angle={nibAngle(brush)} key={x.gid} project={project} gid={x.gid} ch={x.ch} frame={frame} lines={lines} size={size} ready={ready} inHand={hand === x.gid} onStroke={stroke} onClean={clean} onOpen={(gid) => { sides(); onOpen(gid); }} />)}</div>
      <div className="flex flex-wrap items-center gap-2"><Button size="sm" onClick={next} disabled={!done} className={finger}>Next page</Button><span role="status" className="text-xs text-gray-700 dark:text-gray-200">{done} of {list.length} on this page. {left ? `${plural(left, 'letter')} still to draw.` : 'Every letter is drawn.'}</span></div>
    </Card>
  );
};

export default CellsPage;
