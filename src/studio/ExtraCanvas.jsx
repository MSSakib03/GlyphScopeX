// Push, Line and arc, and Bricks on the canvas: what they show over the letter and what a drag with them does. The window
// for a letter (TextTab.jsx) hands every press, move and lift on to `handRef.current`: { down(L, e), move(L, e), up(), cancel() },
// with L = { gx, gy: the place in the letter, touch }. While a drag lasts only the drawing on the screen changes
// (inkDraft.js); the letter is changed once, when the hand lifts, so one Undo takes it back.

import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { liveStore, useLive } from './liveStore';
import { inkDraft } from './inkDraft';
import { contoursToPath } from '../fontlab/engine/outline';
import { pusher } from '../fontlab/engine/pushShape';
import { arcPoints, bowAt, bowPoint, caughtBow, cleanBow, levelled, quarterBow } from '../fontlab/engine/lineArc';
import { brickShape, cellAt, cellsBetween, layCells, paintCells } from '../fontlab/engine/bricks';
import { shapesOf } from '../fontlab/engine/live';
import { shapes } from '../fontlab/engine/shapeWorker';
import { addArc, arcPiece, arcsOf, bricksOf, cellsOf, changeArc, lineWidth, pushOf, putCells } from './extraTools';

const inked = 'fill-gray-800/70 dark:fill-gray-200/70';

/** The ring of the Push tool at the pointer; a finger shows it only while it pushes. */
const PushRing = ({ pointer, busy, r }) => { const c = useLive(pointer); const on = useLive(busy); return !c || (c.touch && !on) ? null : <circle data-push-ring cx={c.sx} cy={c.sy} r={r} fill="none" className="stroke-brand-600 dark:stroke-brand-300" strokeWidth={on ? 2 : 1.25} />; };

/** The brick that a press would lay, pale in its cell; nothing under a finger. */
const BrickGhost = ({ pointer, busy, cells, at, shape, rub }) => {
  const c = useLive(pointer); const on = useLive(busy); if (!c || c.touch || on) return null; const [cx, cy] = cellAt(cells, at.gx(c.sx), at.gy(c.sy)); const x = at.X(cells.x + cx * cells.size); const y = at.Y(cells.y + (cy + 1) * cells.size); const k = cells.size * at.s;
  return <g data-brick-ghost={`${cx},${cy}`}><rect x={x} y={y} width={k} height={k} fill="none" className={rub ? 'stroke-rose-600' : 'stroke-brand-600 dark:stroke-brand-300'} strokeWidth={1.5} />{!rub && shape && <path d={contoursToPath(shape, 3)} transform={`matrix(${k},0,0,${-k},${x},${y + k})`} className="fill-brand-500/40" />}</g>;
};

/** `X`, `Y`: units of the letter → px; `gx`, `gy`: px → units; `size`: of the canvas; `pointer`: where the pointer is. */
const ExtraCanvas = ({ x, handRef, pointer, X, Y, gx, gy, size, touch }) => {
  const { tool, g, own, s, tab } = x; const [ink] = useState(inkDraft); const [busy] = useState(() => liveStore(false, Object.is)); const now = useRef(null);
  const [arc, setArc] = useState(null); const painted = useRef(null); const asking = useRef(null); // the line under way: { a, b, bow, id? }
  const arcs = tool === 'arc' ? arcsOf(x) : [];
  const held = arcs.find(q => q.id === x.pick) || null; const { cells, live } = tool === 'bricks' ? cellsOf(x) : { cells: null, live: null };
  // the line in hand is the chosen shape too: Delete takes it out, and the other tools go on with it
  const heldNow = held?.idx.join(); useEffect(() => { if (heldNow !== undefined) x.setPointSel(new Set(heldNow.split(',').flatMap(ci => g.contours[ci].map((_, pi) => `${ci}:${pi}`)))); }, [heldNow, x.pick, g]); // eslint-disable-line react-hooks/exhaustive-deps
  const whole = (made) => { const by = new Map(own.map((c, i) => [c, made[i]])); return g.contours.map(c => by.get(c) || c); };
  /** The band of the line under way, painted away from the page: the last one asked for is the one that is shown. */
  const paint = (q, of) => {
    asking.current = { q, of }; if (painted.current?.working) return; painted.current = { ...(painted.current || {}), working: true };
    const next = () => { const job = asking.current; asking.current = null; if (!job) { painted.current = { ...painted.current, working: false }; return; } shapes.paint(arcPiece(x, job.q, job.of), shapesOf(x.project), { key: 'arc' }).then((made) => { if (now.current?.kind === 'arc' && now.current.band) now.current.band.setAttribute('d', contoursToPath(made, 1)); }, () => {}).then(next); }; next();
  };
  const band = useRef(null); useLayoutEffect(() => { if (now.current?.kind === 'arc') now.current.band = band.current; });
  const showArc = (q, of) => { setArc(q); if (Math.hypot(q.b.x - q.a.x, q.b.y - q.a.y) > 1) paint(q, of); };
  const end = () => { now.current = null; busy.set(false); setArc(null); };

  const down = {
    push: (L) => { if (!own.length) return false; const p = pushOf(x); if (x.pointSel.size) x.setPointSel(new Set()); now.current = { kind: 'push', p: pusher(own, { x: L.gx, y: L.gy }, { radius: p.size / 2, strength: p.strength, bend: p.bend }) }; return true; },
    arc: (L, e) => {
      const reach = (L.touch ? 22 : 10) / s; const far = (p) => Math.hypot(p.x - L.gx, p.y - L.gy);
      if (held) { const grips = [['a', held.a], ['b', held.b], ['bow', bowPoint(held.a, held.b, held.bow)]].map(([k, p]) => [k, far(p)]).sort((p, q) => p[1] - q[1]); if (grips[0][1] <= reach) { now.current = { kind: 'arc', part: grips[0][0], from: held, id: held.id, last: held }; showArc({ a: held.a, b: held.b, bow: held.bow, id: held.id }, held.item); return true; } }
      const a = x.snapPoint(L.gx, L.gy); now.current = { kind: 'arc', part: 'new', a, start: L, alt: e.altKey }; return true;
    },
    bricks: (L, e) => {
      const at = cellAt(cells, L.gx, L.gy); const brick = tab.brick || 'square'; const turn = tab.brickTurn || 0; const there = cells.list.find(c => c[0] === at[0] && c[1] === at[1]); const next = paintCells(cells, [at], brick, turn);
      const rub = tab.brickRub || e.altKey; // (a press on a brick like the one in hand takes it away, unless the hand moves on: `tap`)
      const d = { kind: 'bricks', at, rub, tap: !rub && !!there && next === cells, brick, turn, cells: rub ? paintCells(cells, [at], null) : next }; now.current = d; showCells(d); return true;
    },
  };
  const showCells = (d) => { const lay = layCells(own, live, d.cells, bricksOf(x)).contours; const mine = new Set(own); ink.show([...g.contours.filter(c => !mine.has(c)), ...lay]); };
  const move = (L, e) => {
    const d = now.current; if (!d) return; const free = e.ctrlKey || e.metaKey;
    if (d.kind === 'push') { d.p.to(L.gx, L.gy); if (d.p.moved()) ink.show(whole(d.p.to(L.gx, L.gy))); return; }
    if (d.kind === 'bricks') { const to = cellAt(d.cells, L.gx, L.gy); if (to[0] === d.at[0] && to[1] === d.at[1]) return; d.tap = false; const next = paintCells(d.cells, cellsBetween(d.at, to), d.rub ? null : d.brick, d.turn); d.at = to; if (next !== d.cells) { d.cells = next; showCells(d); } return; }
    const put = (from) => { let p = x.snapPoint(L.gx, L.gy); if (e.shiftKey) p = levelled(from, { x: L.gx, y: L.gy }); return { x: Math.round(p.x), y: Math.round(p.y) }; };
    if (d.part === 'new') { const b = put(d.a); d.last = { a: d.a, b, bow: tab.arcShape === 'arc' ? quarterBow(d.a, b) * (tab.arcFlip ? -1 : 1) : 0 }; showArc(d.last, null); return; }
    const f = d.from; const share = f.bow / (Math.hypot(f.b.x - f.a.x, f.b.y - f.a.y) || 1); const span = (a, b) => cleanBow(a, b, share * Math.hypot(b.x - a.x, b.y - a.y)); // (an end that is moved keeps the form of the arc)
    if (d.part === 'bow') { const bow = cleanBow(f.a, f.b, bowAt(f.a, f.b, { x: L.gx, y: L.gy })); d.last = { a: f.a, b: f.b, bow: free ? bow : caughtBow(f.a, f.b, bow, 7 / s) }; } else if (d.part === 'a') { const a = put(f.b); d.last = { a, b: f.b, bow: span(a, f.b) }; } else { const b = put(f.a); d.last = { a: f.a, b, bow: span(f.a, b) }; }
    d.moved = true; showArc({ ...d.last, id: d.id }, f.item);
  };
  const up = () => {
    const d = now.current; if (!d) return;
    if (d.kind === 'push') { end(); ink.back(); if (d.p.moved()) x.commitByHand(g.contours, whole(d.p.done()), 'Pushed the outline'); return; }
    if (d.kind === 'bricks') { end(); ink.back(); if (d.tap) { putCells(x, paintCells(cells, [d.at], null), 'Took bricks away'); return; } if (d.cells !== cells) putCells(x, d.cells, d.rub ? 'Took bricks away' : 'Laid bricks'); return; }
    const long = d.last && Math.hypot(d.last.b.x - d.last.a.x, d.last.b.y - d.last.a.y) * s > 4;
    // a press that draws nothing: the line under it is taken in hand
    if (d.part === 'new' && !long) { end(); const p = { x: d.start.gx, y: d.start.gy }; const hit = arcs.map((q) => ({ q, far: Math.min(...arcPoints(q.a, q.b, q.bow).flatMap((u, i, l) => { if (!i) return []; const o = l[i - 1]; const ex = u.x - o.x; const ey = u.y - o.y; const t = Math.max(0, Math.min(1, ((p.x - o.x) * ex + (p.y - o.y) * ey) / (ex * ex + ey * ey || 1))); return [Math.hypot(o.x + ex * t - p.x, o.y + ey * t - p.y)]; })) - q.item.size / 2 })).filter(h => h.far <= (d.start.touch ? 12 : 5) / s).sort((p1, q1) => p1.far - q1.far)[0]; x.setPick(hit?.q.id || null); return; }
    if (d.part !== 'new' && !d.moved) { end(); return; }
    if (d.part === 'new') { now.current = null; busy.set(false); addArc(x, d.last, () => setArc(null)); return; } // (the draft stays until the ink is there)
    now.current = null; busy.set(false); if (!long) { setArc(null); return; }
    changeArc(x, d.id, { arc: d.last }, 'Changed a line').catch(err => console.error(err)).then(() => setArc(null));
  };
  const cancel = () => { end(); ink.back(); };
  useLayoutEffect(() => { handRef.current = { down: (L, e) => { cancel(); const ok = down[tool](L, e); if (ok) busy.set(true); return ok; }, move, up, cancel }; });
  useEffect(() => () => ink.back(), [ink, tool]); useLayoutEffect(() => () => { handRef.current = null; }, [handRef]);

  if (tool === 'push') return <PushRing pointer={pointer} busy={busy} r={(pushOf(x).size / 2) * s} />;
  if (tool === 'bricks') {
    const k = cells.size * s; const brick = tab.brick || 'square'; const own1 = brickShape(brick, bricksOf(x)); const turned = own1?.map(c => c.map((p) => { let { x: u, y: v } = p; for (let i = 0; i < (tab.brickTurn || 0); i++) [u, v] = [1 - v, u]; return { ...p, x: u, y: v }; }));
    return <>
      {k >= 5 && <><defs><pattern id="gsx-cells" width={k} height={k} patternUnits="userSpaceOnUse" x={X(cells.x)} y={Y(cells.y)}><path d={`M${k} 0H0V${k}`} fill="none" className="stroke-gray-500/50 dark:stroke-gray-400/50" strokeWidth={1} /></pattern></defs><rect data-cell-grid width={size.w} height={size.h} fill="url(#gsx-cells)" /></>}
      <BrickGhost pointer={pointer} busy={busy} cells={cells} at={{ X, Y, gx, gy, s }} shape={turned} rub={!!tab.brickRub} />
    </>;
  }
  const shown = arc || held; if (!shown) return null; const pts = arcPoints(shown.a, shown.b, shown.bow); const top = bowPoint(shown.a, shown.b, shown.bow); const R = touch ? 9 : 6;
  return (
    <g data-arc-hand={`${Math.round(shown.a.x)},${Math.round(shown.a.y)} ${Math.round(shown.b.x)},${Math.round(shown.b.y)} ${Math.round(shown.bow * 10) / 10}`}>
      {arc && <path ref={band} data-arc-band data-width={held && arc.id ? held.item.size : lineWidth(x)} transform={`matrix(${s},0,0,${-s},${X(0)},${Y(0)})`} className={inked} />}
      <polyline points={pts.map(p => `${X(p.x)},${Y(p.y)}`).join(' ')} fill="none" className="stroke-brand-600 dark:stroke-brand-300" strokeWidth={1.5} />
      {[['a', shown.a], ['b', shown.b]].map(([k, p]) => <circle key={k} data-arc-grip={k} cx={X(p.x)} cy={Y(p.y)} r={R} className="fill-white stroke-brand-600" strokeWidth={2} />)}
      <rect data-arc-grip="bow" x={X(top.x) - R} y={Y(top.y) - R} width={2 * R} height={2 * R} transform={`rotate(45 ${X(top.x)} ${Y(top.y)})`} className="fill-white stroke-violet-600" strokeWidth={2} />
    </g>
  );
};

export default ExtraCanvas;
