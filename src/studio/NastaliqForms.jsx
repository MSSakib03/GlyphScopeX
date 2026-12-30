// Nastaliq on the Forms page: where each letter is entered and left, the forms before certain letters that are worth drawing,
// the dots, and the height of line that long words want (engine/nastaliq.js does the work, when the font is written).

import React, { useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { PenTool, RotateCcw } from 'lucide-react';
import { cn, plural } from '../utils/utils';
import { Button } from '../components/UIComponents';
import { contoursToPath, exactBounds } from '../fontlab/engine/outline';
import { hasInk, resolveContours } from '../fontlab/engine/project';
import { GROUPS, WORDS, addNearForm, addedBy, dotsLeft, joiningEnds, letterOfShape, moveEnd, nearGlyphName, nearWorth, openTips, tipsToOpen } from '../fontlab/engine/nastaliq';
import { lineOf, reachOf } from '../fontlab/engine/lineRoom';
import GlyphThumb from './GlyphThumb';
import LineRoom from './LineRoom';
import { Card } from './pageBits';
import { glyphWord } from './glyphWords';
import { shapeWords } from '../fontlab/engine/collisions';
import { glyphPath } from '../fontlab/labUtils';
import { runTool } from './scriptTools';

const ENDS = { entry: 'Entry', exit: 'Exit' }; const FORM = { init: 'first form', medi: 'middle form' };
const LONG = 'نستعلیق مستقبل مسلسل منتخب ٹیلیفون کمپنی تفصیلی جمہوریت بلوچستان سمجھنے پے چپے'.split(' ');
const ORDER = ['Draw the shapes without dots first (Shared shapes), then their first, middle and last forms. A first form is small; a last form is long and full.', 'Let a joining stroke leave at the left lower than it came in at the right: that drop is the step of the word. Do not lift the pen to a point there.', 'Try a word, then draw the forms before other letters from the top of the list. Each one serves every letter of its shape.'];

/** Words as the font sets them, however high they begin: a line of text would cut them off until the line is made higher. */
const Words = ({ project, buffer }) => {
  const [text, setText] = useState('نستعلیق پاکستان محبت کتاب'); const [hb, setHb] = useState(null); useEffect(() => { let on = true; import('../utils/hb').then(m => m.getHarfBuzz()).then((x) => { if (on) setHb(() => x); }).catch(() => { /* the field is still there to type in */ }); return () => { on = false; }; }, []);
  const set = useMemo(() => { if (!hb || !buffer || !text.trim()) return null; try { const [w] = shapeWords(hb, buffer, [text]); const far = reachOf(project, [w]); return far.top ? { w, top: far.top.y, bottom: Math.min(0, far.bottom.y) } : null; } catch { return null; } }, [hb, buffer, text]); // eslint-disable-line react-hooks/exhaustive-deps
  const pad = project.upm * 0.08; const line = lineOf(project);
  return (
    <div className="space-y-2">
      <input value={text} onChange={e => setText(e.target.value)} dir="rtl" lang="ur" spellCheck={false} aria-label="Words to try" className="w-full px-3 py-1.5 rounded-md border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950 text-base text-gray-950 dark:text-gray-50 focus:outline-none focus:ring-2 focus:ring-brand-500/30" />
      <div className="h-52 rounded-md border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950">{set ? (
        <svg viewBox={`${-pad} ${-set.top - pad} ${set.w.advance + pad * 2} ${set.top - set.bottom + pad * 2}`} preserveAspectRatio="xMaxYMid meet" className="w-full h-full" role="img" aria-label={text} data-words>
          <line x1={-pad} x2={set.w.advance + pad} y1="0" y2="0" className="stroke-brand-400/70" vectorEffect="non-scaling-stroke" />{set.top > line.top && <line x1={-pad} x2={set.w.advance + pad} y1={-line.top} y2={-line.top} strokeDasharray="6 5" className="stroke-amber-500" vectorEffect="non-scaling-stroke" />}
          {set.w.glyphs.map((g, i) => <path key={i} d={glyphPath(project, g.gid)} transform={`translate(${g.x} ${-g.y}) scale(1 -1)`} className="fill-gray-950 dark:fill-gray-50" />)}
        </svg>) : null}</div>
      {set && set.top > line.top && <p className="text-xs text-gray-600 dark:text-gray-300">Dashed: the top of the line now. What stands above it is cut off in many programs. See Room for long words, below.</p>}
    </div>
  );
};

/** A form with its entry and its exit to drag. */
const EndsStage = ({ project, apply, gid, onOpen }) => {
  const g = project.glyphs[gid]; const curs = g.meta?.curs || {}; const [d, draw] = useState(null); const now = useRef(null); const setD = (v) => { now.current = v; draw(v); }; /* (the pointer can be lifted before the last move is drawn; a palm or a second finger does not take the place that is being dragged) */ const svg = useRef(null); const cs = resolveContours(project, gid);
  const b = exactBounds(cs) || { xMin: 0, xMax: g.advance, yMin: 0, yMax: project.upm * 0.4 }; const pad = project.upm * 0.12; const x0 = b.xMin - pad; const w = b.xMax - b.xMin + pad * 2; const h = b.yMax - b.yMin + pad * 2; const dot = Math.max(w, h) / 34;
  const where = (e) => { const q = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.current.getScreenCTM().inverse()); return [Math.round(q.x), Math.round(-q.y)]; };
  const put = (role, to, opts) => apply(p => moveEnd(p, gid, role, to), to ? `Moved the ${role} of ${glyphWord(project, g)}` : `Put the ${role} back`, opts);
  const key = (role) => (e) => { const s = e.shiftKey ? 10 : 1; const by = { ArrowLeft: [-s, 0], ArrowRight: [s, 0], ArrowUp: [0, s], ArrowDown: [0, -s] }[e.key]; if (!by) return; e.preventDefault(); e.stopPropagation(); put(role, [curs[role][0] + by[0], curs[role][1] + by[1]], { merge: `curs${gid}${role}` }); };
  return (
    <div className="flex flex-wrap gap-4 items-start">
      <svg ref={svg} viewBox={`${x0} ${-b.yMax - pad} ${w} ${h}`} className="w-72 h-56 shrink-0 rounded-md border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 touch-none" role="group" aria-label={glyphWord(project, g)} data-ends>
        <g transform="scale(1,-1)">
          <line x1={x0} x2={x0 + w} y1={0} y2={0} className="stroke-gray-300 dark:stroke-gray-700" vectorEffect="non-scaling-stroke" />
          <path d={contoursToPath(cs, 1)} className="fill-gray-500 dark:fill-gray-400" />
          {['entry', 'exit'].map((role) => { const at = d?.role === role ? d.at : curs[role]; return at && (
            <g key={role} tabIndex={0} role="button" aria-label={`${ENDS[role]}: drag it, or move it with the arrow keys`} data-end={role} className="cursor-move focus:outline-none group"
              onPointerDown={(e) => { if (e.button || now.current) return; e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); setD({ id: e.pointerId, role, at, from: where(e), was: at }); }}
              onPointerMove={(e) => { const c = now.current; if (c?.id !== e.pointerId) return; const q = where(e); setD({ ...c, at: [c.was[0] + q[0] - c.from[0], c.was[1] + q[1] - c.from[1]] }); }}
              onPointerUp={(e) => { const c = now.current; if (c?.id !== e.pointerId) return; setD(null); if (c.at[0] !== c.was[0] || c.at[1] !== c.was[1]) put(role, c.at); }} onPointerCancel={(e) => { if (now.current?.id === e.pointerId) setD(null); }} onKeyDown={key(role)}>
              <circle cx={at[0]} cy={at[1]} r={dot * 2.4} fill="transparent" /><circle cx={at[0]} cy={at[1]} r={dot} strokeWidth={2} vectorEffect="non-scaling-stroke" className={cn('stroke-white dark:stroke-gray-950 group-focus-visible:stroke-gray-900 dark:group-focus-visible:stroke-white', role === 'entry' ? 'fill-emerald-600' : 'fill-red-600')} />
            </g>); })}
        </g>
      </svg>
      <div className="space-y-2 text-xs text-gray-600 dark:text-gray-300 min-w-0 flex-1 basis-56">
        <p className="text-sm font-semibold text-gray-900 dark:text-white">{glyphWord(project, g)}</p>
        <p>The exit of a letter (red) lies on the entry of the next (green). Drag them. <span className="for-keys">Arrow keys move them by 1, Shift by 10.</span></p>
        {Object.keys(ENDS).filter(k => curs[k]).map(k => <p key={k} className="flex flex-wrap items-center gap-x-2 tabular-nums"><span className={cn('w-2.5 h-2.5 rounded-full', k === 'entry' ? 'bg-emerald-600' : 'bg-red-600')} />{ENDS[k]}: {curs[k][0]}, {curs[k][1]}{curs.own?.includes(k) && <button type="button" onClick={() => put(k, null)} className="flex items-center gap-1 text-brand-700 dark:text-brand-300 hover:underline"><RotateCcw size={12} /> Back to the stroke</button>}</p>)}
        <Button size="sm" variant="ghost" onClick={() => onOpen(gid)}><PenTool size={13} /> Edit the drawing</Button>
      </div>
    </div>
  );
};

const NastaliqForms = ({ project, apply, buffer, fresh = false, onOpen, ready }) => {
  const [pick, setPick] = useState(null); const [all, setAll] = useState(false);
  const forms = useMemo(() => joiningEnds(project), [project]); const shown = pick !== null && forms.some(f => f.gid === pick) ? pick : forms[0]?.gid; const tips = useMemo(() => tipsToOpen(project), [project]);
  const worth = useMemo(() => { const at = new Map(project.glyphs.map((g, i) => [g.removed ? '' : g.name, i])); return nearWorth().map((x) => { const gid = at.get(nearGlyphName(project, x)); return { ...x, gid, drawn: gid !== undefined && hasInk(project, project.glyphs[gid]) }; }); }, [project]);
  const dots = useMemo(() => (forms.length ? { ...addedBy(project), left: dotsLeft(project) } : null), [project, forms]); const named = (n) => glyphWord(project, { name: n });
  const draw = (x) => { let gid = x.gid; if (gid === undefined) apply((p) => { const made = addNearForm(p, x); gid = made.gid; return made.project; }, `Added a form of ${String.fromCodePoint(x.shape)} ${GROUPS.find(g => g.id === x.group).name}`); if (gid !== undefined) onOpen(gid); };
  const drawn = worth.filter(x => x.drawn).length;
  return (
    <>
      <Card title="Words that step down" text="Each letter hangs on the one before it, where your pen left it, and the last one stands on the line. This happens by itself, here and in the font file.">
        <Words project={project} buffer={buffer} />
        {tips > 0 && <div className="flex flex-wrap items-center gap-2 text-xs text-gray-700 dark:text-gray-200" data-tips><span>{plural(tips, 'form')} {tips === 1 ? 'ends' : 'end'} in a tip, or with the pen turned, where the stroke should run on.</span><Button size="sm" disabled={!ready} onClick={() => runTool(apply, (p) => { const r = openTips(p); return { ...r, changed: r.count }; }, 'Let the strokes run on', r => r.changed && toast.success(`${plural(r.changed, 'form')} changed`, { id: 'forms' }))}>Let the strokes run on</Button></div>}
        <details className="text-xs text-gray-600 dark:text-gray-300"><summary className="cursor-pointer font-medium text-gray-800 dark:text-gray-100">In which order to draw</summary><ol className="mt-1 list-decimal pl-5 space-y-1">{ORDER.map(x => <li key={x}>{x}</li>)}</ol></details>
      </Card>
      <Card title="Where a letter is entered and left" text="Both places are taken from your stroke whenever you change it. One you move by hand stays where you put it.">
        {!forms.length ? <p className="text-xs text-gray-600 dark:text-gray-300">Draw a first or a last form (Joining forms), and its places appear here.</p> : <>
          <div className="flex flex-wrap gap-1 max-h-44 overflow-y-auto" role="group" aria-label="Forms">{forms.map(({ gid }) => <button key={gid} type="button" aria-pressed={gid === shown} title={glyphWord(project, project.glyphs[gid])} onClick={() => setPick(gid)} className={cn('w-14 rounded-md border bg-white dark:bg-gray-950', gid === shown ? 'border-brand-500 ring-1 ring-brand-500' : 'border-gray-200 dark:border-gray-700 hover:border-brand-400')}><GlyphThumb contours={resolveContours(project, gid)} advance={project.glyphs[gid].advance} guides={false} className="w-full h-10" label={glyphWord(project, project.glyphs[gid])} /></button>)}</div>
          <EndsStage key={shown} project={project} apply={apply} gid={shown} onOpen={onOpen} />
        </>}
      </Card>
      <Card title="Forms before certain letters" text="A tooth before ر or م has another shape than before ب. The most useful come first. Draw only the shape, without dots: the letters made from it get theirs in the font.">
        <p className="text-xs text-gray-600 dark:text-gray-300" role="status">{drawn} of {worth.length} drawn. A form that is not drawn is written with the ordinary one.</p>
        <ul className="divide-y divide-gray-100 dark:divide-gray-800" data-near>{(all ? worth : worth.slice(0, 10)).map(x => (
          <li key={`${x.shape} ${x.group} ${x.form}`} className="flex items-center gap-3 py-1.5 text-xs"><span lang="ur" dir="rtl" className="w-12 text-center text-2xl leading-tight text-gray-900 dark:text-gray-100">{x.form === 'medi' ? '\u200D' : ''}{letterOfShape(x)}</span>
            <span className="min-w-0 flex-1 text-gray-600 dark:text-gray-300"><span className="font-medium text-gray-900 dark:text-gray-100">{String.fromCodePoint(x.shape)} {GROUPS.find(g => g.id === x.group).name}, {FORM[x.form]}</span><br />In {x.words} of {WORDS.length} everyday words: <span lang="ur" dir="rtl">{x.like}</span></span>
            {x.drawn && <GlyphThumb contours={resolveContours(project, x.gid)} advance={project.glyphs[x.gid].advance} guides={false} className="w-14 h-10" label="Drawn" />}<Button size="sm" variant={x.drawn ? 'ghost' : 'outline'} onClick={() => draw(x)}>{x.drawn ? 'Edit' : 'Draw it'}</Button></li>))}</ul>
        {worth.length > 10 && <Button size="sm" variant="ghost" onClick={() => setAll(v => !v)}>{all ? 'Show the first ten' : `Show all ${worth.length}`}</Button>}
      </Card>
      {dots && <Card title="Dots" text="Where a dot would come too near another letter of the word or its dots, the font moves it away, and only there.">
        <p className="text-xs text-gray-800 dark:text-gray-100" role="status">{project.raw?.fvar ? 'In a variable font dots stay where you drew them.' : `${dots.twins ? `${plural(dots.twins, 'letter form')} with moved dots go into the font. ` : 'No dot has to move. '}${dots.left.length ? `In some words no step clears these, so give them more room${tipsToOpen(project) ? ', or let the strokes run on where they join (above)' : ''}:` : ''}`}</p>
        {dots.left.length > 0 && <ul className="flex flex-wrap gap-1.5 text-xs text-gray-700 dark:text-gray-200">{dots.left.slice(0, 12).map(x => <li key={`${x.a} ${x.b}`} className="rounded-md border border-gray-200 dark:border-gray-700 px-2 py-1">{named(x.a)}, then {named(x.b)}</li>)}{dots.left.length > 12 && <li className="px-2 py-1">and {dots.left.length - 12} more</li>}</ul>}
      </Card>}
      {forms.length > 0 && <LineRoom project={project} apply={apply} buffer={fresh ? buffer : null} words={[...LONG, ...WORDS]} title="Room for long words" text="A long word begins high above the line. The slope is not made flatter for it, since the letters would no longer meet; the line is made high enough instead." />}
    </>
  );
};

export default NastaliqForms;
