// The Forms page: what a script needs beyond single letters. The tools at the left change with
// the script: a shape shared by several letters with its dots, joining forms, conjunct forms,
// Hangul syllables, Chinese characters from parts, vertical forms, ligatures, places for marks.

import { ask } from './ask';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { ArrowRight, PenTool, Plus, RotateCcw } from 'lucide-react';
import { cn, plural } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import { Button } from '../components/UIComponents';
import { loadPathOps } from '../fontlab/engine/pathops';
import { putGlyph } from '../fontlab/engine/edits';
import { contoursToPath, exactBounds } from '../fontlab/engine/outline';
import { hasInk, resolveContours } from '../fontlab/engine/project';
import { SCRIPT_BY_ID, scriptOf, scriptName, isConsonant } from '../fontlab/engine/scripts';
import { MARKS, ONE_MARK, buildLetters, buildOwn, dotKind, ensureMark, familiesOf, markStyle, moreLetters, nudgeMarks, setDot, setMarkStyle, shapeFromLetter, splitLetter } from '../fontlab/engine/families';
import { formsOf, joinedLigature, joiningSamples, joiningType, makeJoiningForms, makeLamAlef, startForms } from '../fontlab/engine/joining';
import { joinFor } from '../fontlab/engine/joins';
import { makeConjuncts } from '../fontlab/engine/conjunctBuilder';
import { everydayClusters, formState, formsInFont, leavesHalves, makeClusterForms, missingJoiners } from '../fontlab/engine/conjuncts';
import { makeLigatures, planLigatures } from '../fontlab/engine/ligature';
import { buildHangul, missingJamo } from '../fontlab/engine/hangul';
import { makeVerticalForms } from '../fontlab/engine/vertical';
import { LAYOUTS, composeCharacter, parseIds } from '../fontlab/engine/compose';
import { placeMarks, scriptsWithMarks } from '../fontlab/engine/anchors';
import { STEM_MARK_SCRIPTS, footlessDrafts, hasSquareGuides, proposeStemMarks, squareReport, withSquareGuides } from '../fontlab/engine/scriptHelp';
import ConjunctStyles from './ConjunctStyles';
import MakeFrom from './MakeFrom';
import CursiveForms from './CursiveForms';
import NeighbourGrid from './NeighbourGrid';
import BeginLetters from './BeginLetters';
import { parentOf } from './drawingOrder';
import { beginningOf } from '../fontlab/engine/beginFrom';
import { hasDrawing } from '../fontlab/engine/drawn';
import { LIGATURES, clusterKind, pagesFor, conjunctsToMake, runTool, scriptsInFont } from './scriptTools';
import { Card, Range, Sample } from './pageBits';
import KeptScroll from './KeptScroll';
import GlyphThumb from './GlyphThumb';
import { fieldCls, labelCls } from './styles';
import PageWhat from './PageWhat';

const ch = (cp) => String.fromCodePoint(cp);
const say = (text) => toast.success(text, { id: 'forms' });
const addChar = (cp, advance) => (p) => putGlyph(p, { unicodes: [cp], advance });
const chip = 'px-2 py-1 rounded-md border text-sm border-gray-200 dark:border-gray-700 text-gray-800 dark:text-gray-100 hover:border-brand-400';
const chipOn = 'border-brand-500 ring-1 ring-brand-500';
const isRtl = (id) => SCRIPT_BY_ID[id]?.dir === 'rtl';
/** Glyphs by character and by name. */
const useIndex = (project) => useMemo(() => { const cp = new Map(); const name = new Map(); project.glyphs.forEach((g, i) => { if (g.removed) return; if (!name.has(g.name)) name.set(g.name, i); g.unicodes.forEach(c => { if (!cp.has(c)) cp.set(c, i); }); }); return { cp, name }; }, [project]);

const STATE = { drawn: ['Drawn', 'border-gray-200 dark:border-gray-700'], parts: ['From parts', 'border-emerald-300 dark:border-emerald-800'], copy: ['A copy: draw it', 'border-amber-300 dark:border-amber-700 border-dashed'], empty: ['Not drawn', 'border-gray-300 dark:border-gray-700 border-dashed'] };
/** One glyph as a button. */
/** Whether drawings made by hand may be replaced: asked in the app's own window. */
const replaceDrawn = (t, chars) => ask({ title: t('Replace the drawing?'), text: t(chars.length === 1 ? '{n} is drawn by hand. Undo brings the drawing back.' : 'Drawn by hand: {n}. Undo brings the drawings back.', { n: chars.join(' ') }), yes: t('Replace'), danger: true });
const Cell = ({ project, gid, char, label, active, onClick, size = 'w-16' }) => {
  const t = useT(); const state = gid === undefined ? 'empty' : formState(project, gid); const g = project.glyphs[gid]; const [word, cls] = STATE[state];
  return (
    <button type="button" onClick={onClick} aria-pressed={active} title={`${g?.name || char}: ${t(word)}`} className={cn('shrink-0 rounded-md border bg-white dark:bg-gray-900 hover:border-brand-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40', size, cls, active && 'ring-2 ring-brand-500')}>
      <span className="block h-14 px-1 pt-1">{state === 'empty' ? <span className={cn('h-full flex items-center justify-center text-gray-300 dark:text-gray-600 overflow-hidden whitespace-nowrap', [...char].length > 4 ? 'text-xs' : 'text-2xl')}>{char}</span> : <GlyphThumb contours={resolveContours(project, gid)} advance={g.advance} guides={false} label={g.name} className={cn('w-full h-full', state === 'copy' && 'opacity-40')} />}</span>
      <span className="block px-1 pb-0.5 text-[11px] text-gray-500 dark:text-gray-400 truncate">{label ?? char}</span>
    </button>
  );
};
const Key = () => { const t = useT(); return <p className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-gray-500 dark:text-gray-400">{Object.values(STATE).map(([w, c]) => <span key={w} className="inline-flex items-center gap-1"><span className={cn('w-3 h-3 rounded-sm border', c)} />{t(w)}</span>)}</p>; };

// ---------------------------------------------------------------------------
// Shared shapes
// ---------------------------------------------------------------------------

/** A letter large, its marks to be dragged. */
const Stage = ({ project, apply, gid, onOpen, onPick, at, onRemake }) => {
  const t = useT(); const g = project.glyphs[gid]; const built = g.meta?.built; const [all, setAll] = useState(true); const [d, setD] = useState(null); const svg = useRef(null); const from = useRef(null);
  const parts = g.components || []; const placed = (c) => resolveContours(project, c.glyph).map(k => k.map(pt => ({ ...pt, x: pt.x + c.dx, y: pt.y + c.dy }))); const base = built ? (parts[0] ? placed(parts[0]) : []) : resolveContours(project, gid); const marks = built ? parts.slice(1).map(placed) : [];
  const b = exactBounds([...base, ...marks.flat()]) || { xMin: 0, xMax: g.advance, yMin: 0, yMax: project.upm }; const pad = project.upm * 0.22; const [x0, y0, w, h] = [Math.min(0, b.xMin) - pad, -b.yMax - pad, Math.max(g.advance, b.xMax) - Math.min(0, b.xMin) + pad * 2, b.yMax - b.yMin + pad * 2];
  const where = (e) => { const m = svg.current.getScreenCTM().inverse(); const q = new DOMPoint(e.clientX, e.clientY).matrixTransform(m); return { x: q.x, y: -q.y }; };
  const move = (x, y, opts) => apply(p => nudgeMarks(p, gid, x, y, { all }), all ? 'Moved marks on every letter of this shape' : 'Moved a mark', opts);
  const letGo = () => { from.current = null; setD(null); };
  const down = (e) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); from.current = where(e); setD({ x: 0, y: 0 }); };
  const drag = (e) => { if (!from.current) return; const q = where(e); setD({ x: Math.round(q.x - from.current.x), y: Math.round(q.y - from.current.y) }); };
  const up = (e) => { if (!from.current) return; const q = where(e); const by = { x: q.x - from.current.x, y: q.y - from.current.y }; letGo(); if (Math.hypot(by.x, by.y) > 1) move((built.dx || 0) + by.x, (built.dy || 0) + by.y); };
  const key = (e) => { const s = e.shiftKey ? 10 : 1; const by = { ArrowLeft: [-s, 0], ArrowRight: [s, 0], ArrowUp: [0, s], ArrowDown: [0, -s] }[e.key]; if (!by) return; e.preventDefault(); e.stopPropagation(); move((built.dx || 0) + by[0], (built.dy || 0) + by[1], { merge: `marks${gid}` }); };
  const letter = g.name.replace(/\.(init|medi|fina)$/, ''); const forms = [['', 'Alone'], ['.init', 'First'], ['.medi', 'Middle'], ['.fina', 'Last']].filter(([s]) => at.name.has(letter + s));
  return (
    <div className="flex flex-wrap gap-4 items-start">
      <svg ref={svg} viewBox={`${x0} ${y0} ${w} ${h}`} className="w-72 h-56 shrink-0 rounded-md border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 touch-none" role="group" aria-label={g.name}>
        <g transform="scale(1,-1)">
          <line x1={x0} x2={x0 + w} y1={0} y2={0} className="stroke-gray-300 dark:stroke-gray-700" vectorEffect="non-scaling-stroke" />{[0, g.advance].map(x => <line key={x} x1={x} x2={x} y1={-y0} y2={-y0 - h} className="stroke-gray-200 dark:stroke-gray-800" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />)}
          <path d={contoursToPath(base, 1)} className={built ? 'fill-gray-500 dark:fill-gray-400' : 'fill-gray-900 dark:fill-gray-100'} />
          {marks.length > 0 && <g transform={d ? `translate(${d.x},${d.y})` : undefined} tabIndex={0} role="button" aria-label={t('Drag the marks, or move them with the arrow keys')} onPointerDown={down} onPointerMove={drag} onPointerUp={up} onPointerCancel={letGo} onKeyDown={key} className="cursor-move focus:outline-none group">
            {marks.map((m, i) => <path key={i} d={contoursToPath(m, 1)} strokeWidth={12} vectorEffect="non-scaling-stroke" className="fill-brand-600 dark:fill-brand-400 stroke-transparent group-focus-visible:stroke-brand-300" />)}</g>}
        </g>
      </svg>
      <div className="space-y-2 text-xs text-gray-600 dark:text-gray-300 min-w-0 flex-1 basis-56">
        <p className="text-sm font-semibold text-gray-900 dark:text-white">{g.name}</p>
        {forms.length > 1 && <div className="flex flex-wrap gap-1">{forms.map(([s, l]) => <button key={s} type="button" aria-pressed={g.name === letter + s} onClick={() => onPick(at.name.get(letter + s))} className={cn('px-2 py-1 rounded-md', g.name === letter + s ? 'bg-brand-600 text-white' : 'bg-gray-100 dark:bg-gray-800 hover:bg-gray-200')}>{t(l)}</button>)}</div>}
        {marks.length > 0 ? <>
          <p>{t('Drag the blue marks to where they should sit.')} <span className="for-keys">{t('Arrow keys move them by 1, Shift by 10.')}</span></p>
          <label className="flex items-center gap-1.5"><input type="checkbox" checked={all} onChange={e => setAll(e.target.checked)} className="accent-brand-600" />{t('Move them on every letter of this shape')}</label>
          {(built.dx || built.dy) && <button type="button" onClick={() => move(0, 0)} className="flex items-center gap-1 text-brand-700 dark:text-brand-300 hover:underline"><RotateCcw size={12} /> {t('Put them back')}</button>}
        </> : <p>{built ? t('This form is the shape itself, without marks.') : t('This glyph is drawn by hand. It does not follow the shape.')}</p>}
        {!built && g.unicodes.length > 0 && <Button size="sm" onClick={() => onRemake(g.unicodes[0], g.name)}>{t('Make it from the shape instead')}</Button>}
        <Button size="sm" variant="ghost" onClick={() => onOpen(built ? parts[0].glyph : gid)}><PenTool size={13} /> {built ? t('Edit the shape') : t('Edit')}</Button>
      </div>
    </div>
  );
};

/** Letters of the script that can begin from a drawn one. */
const Begin = ({ project, apply, script, onOpen }) => {
  const chars = useMemo(() => project.glyphs.flatMap(g => (g.removed || !g.unicodes.length || hasDrawing(project, g) || !(scriptOf(g.unicodes[0]) === script || (script === 'Latn' && /[69]/.test(ch(g.unicodes[0])))) ? [] : [ch(g.unicodes[0])])), [project, script]);
  const any = chars.some(c => beginningOf(project, c, { parent: parentOf(c) })); if (!any) return null;
  return <Card title="Letters that can begin from one you drew" text="The beginning has the strokes and the weight of your own letter. It counts as made for you until you change it."><BeginLetters project={project} apply={apply} chars={chars} onOpen={onOpen} most={40} /></Card>;
};

const Shapes = ({ project, apply, script, family, onOpen }) => {
  const t = useT(); const at = useIndex(project); const rows = useMemo(() => familiesOf(project, script), [project, script]); const [pick, setPick] = useState(null); const [more, setMore] = useState(false); const [own, setOwn] = useState({ to: '', base: '', mark: '', n: 1, at: 'above' });
  const arab = script === 'Arab'; const style = markStyle(project); const dot = at.name.get(MARKS.dot.name); const dotDrawing = dot !== undefined ? resolveContours(project, dot) : []; const dotBox = exactBounds(dotDrawing); const shape = dotBox ? dotKind(dotDrawing) : 'diamond'; const dotSize = dotBox ? Math.round(dotBox.yMax - dotBox.yMin) : Math.round(project.upm * 0.1);
  const picked = pick !== null && project.glyphs[pick] && !project.glyphs[pick].removed ? pick : null; const extra = useMemo(() => (arab && more ? moreLetters(project) : []), [arab, more, project]);
  const letterGid = picked === null ? undefined : at.name.get(project.glyphs[picked].name.replace(/\.(init|medi|fina)$/, '')); const pickedRow = rows.find(f => f.letters.some(l => l.gid !== undefined && l.gid === letterGid))?.base; // beside its own shape
  const make = (cps, redo = false) => runTool(apply, p => buildLetters(p, cps, { redo }), 'Built letters from shared shapes', (r) => { if (r.waits.length) toast(`${r.built ? `${plural(r.built, 'glyph')} made. ` : ''}Draw first: ${r.waits.join(' ')}`, { id: 'forms', duration: 6000 }); else toast.success(`${plural(r.built, 'glyph')} made${r.kept.length ? `; ${r.kept.length} drawn by hand left alone` : ''}`, { id: 'forms' }); });
  const openChar = (cp) => { const gid = at.cp.get(cp); if (gid !== undefined) onOpen(gid); else runTool(apply, addChar(cp, Math.round(project.upm * 0.8)), `Added ${ch(cp)}`, r => onOpen(r.gid)); };
  const openMark = (k) => runTool(apply, p => ensureMark(p, k), `Added the ${MARKS[k].label.toLowerCase()}`, r => onOpen(r.gid));
  const used = arab ? Object.keys(MARKS).filter(k => rows.some(f => f.letters.some(l => l.how.mark === k || l.how.narrow?.mark === k || l.how.also?.mark === k))) : [];
  const goOwn = (redo = false) => runTool(apply, p => buildOwn(p, { ...own, redo }), `Built ${own.to}`, (r) => {
    if (r.drawn) { replaceDrawn(t, [own.to]).then((yes) => { if (yes) goOwn(true); }); } else if (r.error) toast.error(r.error, { id: 'forms' }); else { say(`${own.to} made`); setPick(r.gid); }
  });
  const allLetters = rows.flatMap(f => f.letters.map(l => l.cp)); const stage = () => <Stage key={picked} project={project} apply={apply} gid={picked} onOpen={onOpen} onPick={setPick} at={at} onRemake={(cp, name) => make([cp], new Set([name]))} />;
  return (
    <>
      <Card title={t('Draw a shape once, make many letters')} text={arab ? t('ب ت ث پ ٹ are one bowl with different dots. Draw the bowl (ٮ) and one dot; the letters are made from them, in every joining form. Redraw either and all of them follow.') : t('Letters with accents, dots or signs are made from the letter and the mark. Redraw either and all of them follow.')}>
        {rows.length > 0 && <div className="flex flex-wrap items-center gap-2"><Button size="sm" onClick={() => make(allLetters)}>{t('Make all the letters')} ({allLetters.length})</Button>{arab && <Button size="sm" variant="ghost" onClick={() => setMore(!more)}>{t('Letters of other languages')}</Button>}</div>}
        {extra.length > 0 && <div className="flex flex-wrap gap-1" dir="rtl">{extra.map(cp => <button key={cp} type="button" className={chip} title={t('Add this letter')} onClick={() => make([cp])}>{ch(cp)}</button>)}</div>}
        {arab && (
          <div className="flex flex-wrap items-start gap-4 pt-3 border-t border-gray-100 dark:border-gray-800">
            <div><p className={labelCls}>{t('Marks, each drawn once')}</p><div className="flex flex-wrap gap-1.5 mt-1">{used.map(k => <Cell key={k} project={project} gid={MARKS[k].name ? at.name.get(MARKS[k].name) : at.cp.get(MARKS[k].cp)} char={MARKS[k].char} label={t(MARKS[k].label)} size="w-20" onClick={() => openMark(k)} />)}</div></div>
            <div className="space-y-1.5"><p className={labelCls}>{t('Dot')}</p><div className="flex gap-1">{[['diamond', 'Diamond'], ['round', 'Round'], ['square', 'Square']].map(([id, l]) => <button key={id} type="button" aria-pressed={shape === id} onClick={() => apply(p => setDot(p, { shape: id, size: dotSize }), 'Changed the dot')} className={cn(chip, shape === id && chipOn)}>{t(l)}</button>)}</div>
              <Range label={t('Size of the dot')} value={dotSize} min={20} max={Math.round(project.upm * 0.25)} onChange={v => apply(p => setDot(p, { shape, size: v }), 'Changed the dot', { merge: 'dot' })} />
              <Range label={t('Distance from the letter')} value={Math.round(style.gap * 100)} min={0} max={200} suffix="%" onChange={v => apply(p => setMarkStyle(p, { gap: v / 100 }), 'Moved the marks', { merge: 'gap' })} />
              <Range label={t('Between the dots')} value={Math.round(style.between * 100)} min={-20} max={100} suffix="%" onChange={v => apply(p => setMarkStyle(p, { between: v / 100 }), 'Spaced the dots', { merge: 'between' })} /></div>
          </div>
        )}
      </Card>
      <Begin project={project} apply={apply} script={script} onOpen={onOpen} />
      {rows.length > 0 && <Card title={t('Shapes and their letters')}><Key />
        <ul className="divide-y divide-gray-100 dark:divide-gray-800">{rows.map((f) => {
          const whole = !f.drawn && f.letters.find(l => l.gid !== undefined && project.glyphs[l.gid].contours?.length && splitLetter(project.glyphs[l.gid].contours));
          return (
            <li key={f.base} className="py-2 flex flex-wrap items-center gap-2">
              <Cell project={project} gid={f.gid} char={ch(f.base)} label={f.drawn ? t('Shape') : t('Draw it')} size="w-20" onClick={() => openChar(f.base)} /><ArrowRight size={14} className="text-gray-500 dark:text-gray-400" />
              {f.letters.map(l => <Cell key={l.cp} project={project} gid={l.gid} char={ch(l.cp)} active={letterGid !== undefined && letterGid === l.gid} onClick={() => (letterGid !== undefined && letterGid === l.gid ? setPick(null) : l.gid !== undefined && hasInk(project, project.glyphs[l.gid]) ? setPick(l.gid) : make([l.cp]))} />)}
              {f.letters.length === 0 && <span className="text-xs text-gray-500 dark:text-gray-400">{t('Used in the first and middle forms of other letters')}</span>}
              {whole && <Button size="sm" variant="ghost" onClick={() => runTool(apply, p => shapeFromLetter(p, whole.cp), `Took the shape of ${ch(whole.cp)}`, () => say(`The shape is taken from ${ch(whole.cp)}`))}>{t('Take the shape from')} {ch(whole.cp)}</Button>}
              {f.drawn && f.letters.length > 0 && <Button size="sm" variant="ghost" onClick={() => make(f.letters.map(l => l.cp))}>{t('Make these')}</Button>}
              {pickedRow === f.base && <div className="w-full pt-2">{stage()}</div>}
            </li>
          );
        })}</ul>
      </Card>}
      <Card title={t('Your own combination')} text={t('Any letter from any two glyphs of the font. Type a character, or the name of a glyph.')}>
        <div className="flex flex-wrap items-end gap-2">
          {[['to', 'Letter to make'], ['base', 'Shape'], ['mark', 'Mark']].map(([k, l]) => <label key={k} className="block w-28"><span className={labelCls}>{t(l)}</span><input value={own[k]} onChange={e => setOwn({ ...own, [k]: e.target.value.trim() })} className={fieldCls} /></label>)}
          {!ONE_MARK.includes(own.at) && <label className="block w-16"><span className={labelCls}>{t('How many')}</span><select value={own.n} onChange={e => setOwn({ ...own, n: Number(e.target.value) })} className={fieldCls}>{[1, 2, 3, 4].map(n => <option key={n}>{n}</option>)}</select></label>}
          <label className="block w-28"><span className={labelCls}>{t('Where')}</span><select value={own.at} onChange={e => setOwn({ ...own, at: e.target.value })} className={fieldCls}>{[['above', 'Above'], ['below', 'Below'], ['in', 'Inside'], ['side', 'After it'], ['corner', 'Upper right'], ['on', 'As drawn']].map(([v, l]) => <option key={v} value={v}>{t(l)}</option>)}</select></label>
          <Button size="sm" disabled={!own.to || !own.base || !own.mark} onClick={() => goOwn()}><Plus size={13} /> {t('Make it')}</Button>
        </div>
        {picked !== null && pickedRow === undefined && stage()}
      </Card>
      <MakeFrom project={project} apply={apply} onOpen={onOpen} />
      {arab && <Sample project={project} family={family} start="بتثپٹ تثبیت پتنگ چشم گلاب" rtl />}
    </>
  );
};

// ---------------------------------------------------------------------------
// Joining forms
// ---------------------------------------------------------------------------

/** Whether a letter was drawn as it is, and not put together from a shape and its dots. */
const drawnItself = (g) => !!g?.contours?.length && !g.components?.length && !g.meta?.built;
const FORMS = [['isol', 'Alone'], ['init', 'First'], ['medi', 'Middle'], ['fina', 'Last']];
const Joining = ({ project, apply, script, family, buffer, onOpen, ready, gridNames }) => {
  const t = useT(); const at = useIndex(project); const inScript = useMemo(() => [...at.cp.keys()].filter(cp => joiningType(cp) !== 'U' && SCRIPT_BY_ID[script] && new RegExp(`\\p{Script=${script}}`, 'u').test(ch(cp))).sort((a, b) => a - b), [at, script]);
  const made = useMemo(() => { const s = new Set(); familiesOf(project, script).forEach(f => f.letters.forEach(l => s.add(l.cp))); return s; }, [project, script]); const [only, setOnly] = useState(true); const list = only && made.size ? inScript.filter(cp => !made.has(cp) || drawnItself(project.glyphs[at.cp.get(cp)])) : inScript; // (a ب that was drawn whole does not come from the shared dotless shape: its forms are begun from it)
  const usual = useMemo(() => joinFor(project, inScript.map(cp => at.cp.get(cp))), [inScript, at, project]);
  const [set, setSet] = useState({}); const thick = set.thick ?? usual.thick; const height = set.height ?? usual.height; const [keep, setKeep] = useState(50);
  const missing = inScript.reduce((n, cp) => n + formsOf(cp).filter(f => !at.name.has(`${project.glyphs[at.cp.get(cp)].name}.${f}`)).length, 0); const chosen = new Set(gridNames); const some = list.filter(cp => chosen.has(project.glyphs[at.cp.get(cp)].name));
  const begin = (cps) => runTool(apply, p => startForms(p, cps, { height, thick, keep: keep / 100 }), 'Began joining forms', r => (r.made ? toast.success(`${plural(r.made, 'form')} begun. Open each and bend it into shape.`, { id: 'forms' }) : toast('Nothing to begin: draw the letters first; forms already drawn stay.', { id: 'forms' })));
  const addMissing = () => runTool(apply, (p) => { const a = makeJoiningForms(p, inScript); const b = script === 'Arab' ? makeLamAlef(a.project) : { project: a.project, added: 0 }; return { project: b.project, added: a.added + b.added }; }, 'Made joining forms', r => say(`${plural(r.added, 'form')} added with their rules`));
  return (
    <>
      <Card title={t('A letter alone, first, in the middle and last')} text={t('The font picks the form from the letters beside it. Click a form to draw it. A pale one is only a copy of the letter that stands alone.')}>
        {missing > 0 && <Button size="sm" onClick={addMissing}>{t('Add the missing forms')} ({missing})</Button>}
        <div className="pt-3 border-t border-gray-100 dark:border-gray-800 space-y-2"><p className="text-xs text-gray-600 dark:text-gray-400">{t('Begin the forms from the letters you drew: a joining stroke at the right for the last and middle forms, the right part of the letter for the first. Then bend them into shape.')}</p>
          <Range label={t('Height of the join')} value={height} min={Math.round(-project.upm * 0.2)} max={Math.round(project.upm * 0.4)} onChange={v => setSet({ ...set, height: v })} /><Range label={t('Its thickness')} value={thick} min={10} max={Math.round(project.upm * 0.25)} onChange={v => setSet({ ...set, thick: v })} /><Range label={t('Kept in the first form')} value={keep} min={20} max={100} suffix="%" onChange={setKeep} />
          <Button size="sm" disabled={!ready} onClick={() => begin(some.length ? some : list)}>{some.length > 1 ? t('Begin the forms of the {n} selected letters', { n: some.length }) : some.length ? t('Begin the forms of the selected letter') : t('Begin the forms of all these letters')}</Button></div>
      </Card>
      <Card title={t('The forms')}><div className="flex flex-wrap items-center justify-between gap-2"><Key />{made.size > 0 && <label className="flex items-center gap-1.5 text-xs text-gray-600 dark:text-gray-300"><input type="checkbox" checked={only} onChange={e => setOnly(e.target.checked)} className="accent-brand-600" />{t('Only shapes to draw (the rest come from Shared shapes)')}</label>}</div>
        <table className="text-xs"><thead><tr className="text-gray-500 dark:text-gray-400 text-left"><th scope="col" className="font-medium pr-3 py-1">{t('Letter')}</th>{FORMS.map(([f, l]) => <th key={f} scope="col" className="font-medium pr-2">{t(l)}</th>)}<td /></tr></thead>
          <tbody>{list.map((cp) => { const gid = at.cp.get(cp); const name = project.glyphs[gid].name; const need = formsOf(cp); const like = joiningSamples(cp); return (
            <tr key={cp}><th scope="row" className="pr-3 text-2xl font-normal text-gray-700 dark:text-gray-200">{ch(cp)}</th>
              {FORMS.map(([f, l]) => { const id = f === 'isol' ? gid : at.name.get(`${name}.${f}`); return <td key={f} className="pr-2 py-1">{f === 'isol' || need.includes(f) ? <Cell project={project} gid={id} char={like[f] || ch(cp)} label={t(l)} size="w-20" onClick={() => (id !== undefined ? onOpen(id) : apply(p => makeJoiningForms(p, [cp]).project, `Made the forms of ${ch(cp)}`))} /> : <span className="text-gray-300 dark:text-gray-700" title={t('This letter does not join on')}>—</span>}</td>; })}
              <td><Button size="sm" variant="ghost" disabled={!ready || !hasInk(project, project.glyphs[gid])} onClick={() => begin([cp])}>{t('Begin the forms')}</Button></td></tr>
          ); })}</tbody></table>
      </Card>
      <NeighbourGrid key={`n${script}`} project={project} buffer={buffer} letters={inScript.filter(cp => hasInk(project, project.glyphs[at.cp.get(cp)])).map(ch)} onOpen={onOpen} />
      <Sample project={project} key={script} family={family} start={script === 'Arab' ? 'ببب ححح سسس ععع ههه ممم' : SCRIPT_BY_ID[script].sample} rtl={isRtl(script)} />
    </>
  );
};

// ---------------------------------------------------------------------------
// Conjunct forms, ligatures, marks
// ---------------------------------------------------------------------------

const CLUSTER_NAMES = { half: ['Half forms', 'The first letter, without its last stroke'], below: ['Below forms', 'The second letter, small, under the first'], reph: ['Reph', 'Ra before a letter, a hook above it'], post: ['After forms', 'Ya and others after a letter'], pre: ['Before forms', 'Ra that moves in front'], kinzi: ['Kinzi', 'A small sign over the next letter'], right: ['Right parts of vowel signs', 'Only the part after the letter: the part before it is written by itself'], tall: ['Tall vowel signs', 'A stroke at the right, where something stands below the letter'] };
const Clusters = ({ project, apply, script, family, buffer, onOpen, onConjuncts, ready }) => {
  const t = useT(); const at = useIndex(project); const kind = clusterKind(script); const groups = useMemo(() => { const out = {}; project.glyphs.forEach((g, i) => { if (g.removed) return; const m = /^(.*)\.(half|below|reph|post|pre|kinzi|right|tall)$/.exec(g.name); const b = m && project.glyphs[at.name.get(m[1])]; if (b?.unicodes.some(cp => isConsonant(script, cp) || (['right', 'tall'].includes(m[2]) && scriptOf(cp) === script))) (out[m[2]] = out[m[2]] || []).push({ gid: i, char: ch(b.unicodes[0]) }); }); return out; }, [project, script, at]);
  const everyday = useMemo(() => everydayClusters(script), [script]);
  // an opened font may have forms of its own: they are tried out, so that no second ones are made
  const [inFont, setInFont] = useState(null); const opened = !!project.raw?.GSUB && !!buffer;
  useEffect(() => { let on = true; setInFont(null); if (opened && kind !== 'visible') import('../utils/hb').then(m => m.getHarfBuzz()).then((hb) => { if (on) setInFont(formsInFont(hb, buffer, project, script)); }).catch(() => { /* none are left out */ }); return () => { on = false; }; }, [buffer, script]); // eslint-disable-line react-hooks/exhaustive-deps
  const forms = (p, essential) => makeClusterForms(missingJoiners(p, script).reduce((q, cp) => putGlyph(q, { unicodes: [cp], advance: 0 }).project, p), script, { essential, inFont });
  const more = kind === 'half' && leavesHalves(script); const count = useMemo(() => (kind === 'visible' ? [0, 0] : [forms(project, true).added, more ? forms(project, false).added : 0]), [project, script, inFont]); // eslint-disable-line react-hooks/exhaustive-deps
  const go = (essential) => runTool(apply, p => forms(p, essential), 'Made conjunct forms', r => say(r.added ? `${plural(r.added, 'form')} added with their rules${inFont?.size ? '; those the font makes itself were left out' : ''}` : 'Every form is there already'));
  const common = async () => {
    let need; try { need = await conjunctsToMake(project, everyday); } catch { toast.error(t('The font could not be tried out. Check the connection and try again.'), { id: 'forms' }); return; }
    runTool(apply, p => makeConjuncts(p, need.texts, { shaped: need.shaped }), 'Made everyday conjuncts', r => (r.gids.length ? say(`${plural(r.gids.length, 'conjunct')} made${r.waiting ? `; ${r.waiting} of them fill in once their letters are drawn` : ''}`) : toast('They are there already, or their letters are not in the font.', { id: 'forms' })));
  };
  return (
    <>
      <Card title={t('How {script} joins its consonants', { script: scriptName(script) })} text={kind === 'visible' ? t('Most pairs are written with a visible sign; only a few are one shape.') : t('With these forms any two consonants join, even those without a conjunct of their own. A form that is its letter made smaller begins as a copy; the others are empty, with the pale letter to draw over. Draw each once and every pair uses it.')}>
        <div className="flex flex-wrap gap-2">{kind !== 'visible' && <><Button size="sm" onClick={() => go(true)}>{more ? t('Make the forms needed most') : t('Make the forms')} ({count[0]})</Button>{more && <Button size="sm" variant="ghost" onClick={() => go(false)}>{t('Half forms of every letter too')} ({count[1]})</Button>}</>}</div>
      </Card>
      <Card title={t('Whole conjuncts')} text={t('A conjunct with a shape of its own is built from its letters: both stay on screen while you place them, and it follows when a letter is redrawn.')}>
        <div className="flex flex-wrap gap-1">{everyday.slice(0, 24).map(c => <button key={c} type="button" onClick={() => onConjuncts(c)} className={chip}>{c}</button>)}</div>
        <div className="flex flex-wrap gap-2"><Button size="sm" onClick={() => onConjuncts()}>{t('Open the conjunct builder')}</Button>{everyday.length > 0 && <Button size="sm" variant="ghost" disabled={!ready} onClick={common}>{t('Make the everyday ones')} ({everyday.length})</Button>}</div>
      </Card>
      <ConjunctStyles project={project} apply={apply} ready={ready} />
      {Object.entries(CLUSTER_NAMES).filter(([k]) => groups[k]).map(([k, [title, text]]) => <Card key={k} title={`${t(title)} (${groups[k].length})`} text={t(text)}><div className="flex flex-wrap gap-1.5">{groups[k].map(x => <Cell key={x.gid} project={project} gid={x.gid} char={x.char} onClick={() => onOpen(x.gid)} />)}</div></Card>)}
      <Sample project={project} key={script} family={family} start={everyday.slice(0, 8).join(' ') || SCRIPT_BY_ID[script].sample} />
    </>
  );
};

const Ligatures = ({ project, apply, script, family, onOpen }) => {
  const t = useT(); const at = useIndex(project); const [text, setText] = useState(''); const joins = ['arabic', 'mongolian'].includes(SCRIPT_BY_ID[script]?.model); const [always, setAlways] = useState(false);
  const has = (s) => [...s].every(c => at.cp.has(c.codePointAt(0))); const offered = (LIGATURES[script] || '').split(' ').filter(s => s && has(s));
  const rules = useMemo(() => (project.rules || []).filter(r => r.kind === 'sub' && r.input.length > 1 && ['liga', 'rlig', 'dlig', 'pres', 'clig'].includes(r.feature)).map(r => ({ r, gid: at.name.get(r.output), text: r.input.map((n) => { const c = project.glyphs[at.name.get(n.replace(/\.(isol|init|medi|fina)$/, ''))]?.unicodes[0]; return c ? ch(c) : '·'; }).join('') })).filter(x => x.gid !== undefined && [...x.text].some(c => scriptOf(c.codePointAt(0)) === script)), [project, at, script]);
  const make = (input) => {
    const words = input.split(/\s+/).filter(Boolean); const long = words.filter(w => [...w].length > 1);
    runTool(apply, (p) => { let n = 0; const lack = []; if (!joins) { const plan = planLigatures(p, input); const r = makeLigatures(p, plan); return { project: r.project, n: r.gids.length, halves: r.halves?.length || 0, lack: plan.flatMap(x => x.missing) }; }
      const project = long.reduce((q, w) => { if (/^ل[اأإآٱ]$/.test(w)) { const r = makeLamAlef(makeJoiningForms(q, [...w].map(c => c.codePointAt(0))).project); n += r.added; return r.project; } const r = joinedLigature(q, w, { feature: always ? 'rlig' : 'liga' }); n += r.gids.length; lack.push(...r.missing); return r.project; }, p); return { project, n, lack }; }, 'Made ligatures', ({ n, lack, halves = 0 }) => {
      const done = n ? `${plural(n, 'glyph')} made with their rules${halves ? `; ${plural(halves, 'half form')} of them ${halves === 1 ? 'was' : 'were'} added too, ready to draw` : ''}` : '';
      if (lack.length) toast.error(`${done ? `${done}. ` : ''}Not in the font: ${[...new Set(lack)].join(' ')}`, { id: 'forms' }); else if (n) say(done); else toast(long.length ? 'That ligature is there already.' : 'Type two letters or more for each ligature.', { id: 'forms' });
    });
  };
  return (
    <>
      <Card title={t('Several letters written as one')} text={joins ? t('Type the letters as they are written. The Studio makes the ligature for every place it can stand: alone, after a joining letter, and before one.') : t('Type the letters as they are written, with a space between ligatures. Each begins as its letters side by side.')}>
        <div className="flex gap-2 max-w-md"><input value={text} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && text.trim()) { make(text); setText(''); } }} dir={isRtl(script) ? 'rtl' : 'auto'} aria-label={t('Letters to join')} placeholder={(LIGATURES[script] || 'fi fl').split(' ').slice(0, 3).join(' ')} className={cn(fieldCls, 'text-base')} /><Button size="sm" disabled={!text.trim()} onClick={() => { make(text); setText(''); }}><Plus size={13} /> {t('Make')}</Button></div>
        {joins && <label className="flex items-center gap-1.5 text-xs text-gray-600 dark:text-gray-300"><input type="checkbox" checked={always} onChange={e => setAlways(e.target.checked)} className="accent-brand-600" />{t('Always used (a reader can’t turn it off)')}</label>}
        {offered.length > 0 && <div><p className={labelCls}>{t('Often used in {script}', { script: scriptName(script) })}</p><div className="flex flex-wrap gap-1 mt-1" dir={isRtl(script) ? 'rtl' : undefined}>{offered.map(s => <button key={s} type="button" onClick={() => make(s)} className={chip}>{s}</button>)}</div></div>}
      </Card>
      {rules.length > 0 && <Card title={`${t('In the font')} (${rules.length})`}><div className="flex flex-wrap gap-1.5">{rules.slice(0, 200).map(({ r, gid, text: letters }) => <Cell key={`${r.feature}${r.input.join()}`} project={project} gid={gid} char={letters} label={r.output} size="w-24" onClick={() => onOpen(gid)} />)}</div></Card>}
      <Sample project={project} key={script} family={family} start={offered.slice(0, 6).join(' ') || SCRIPT_BY_ID[script].sample} rtl={isRtl(script)} />
    </>
  );
};

/** Thai and Lao: marks by the right stem of the letter, and the forms without a foot. */
const StemMarks = ({ project, apply, script, onOpen }) => {
  const t = useT(); const drafts = useMemo(() => footlessDrafts(project), [project]); const [last, setLast] = useState(null);
  const go = () => runTool(apply, p => proposeStemMarks(p, script), 'Proposed the places of the marks', (r) => {
    if (r.why) { toast(t('Draw a letter and a mark of this script first.'), { id: 'forms' }); return; }
    setLast({ tall: r.tall, deep: r.deep, forms: r.forms }); say(`${plural(r.marks, 'mark')} set by the right stem of ${plural(r.letters, 'letter')}${r.forms.length ? `; ${plural(r.forms.length, 'form')} without a foot made for you` : ''}`);
  });
  return (
    <Card title={t('Marks by the right stem')} text={t('In this script a vowel or tone mark stands over the right-hand stem of its letter, not over the middle. This proposes those places from the top of the letters and the baseline: a letter with a tall stroke moves its marks to the left of the stroke, a letter with a tail takes marks below under the tail, and ญ and ฐ get a form without the foot for when a vowel stands below. Places you set by hand are kept.')}>
      <Button size="sm" onClick={go}>{t('Propose the places')}</Button>
      {last && <ul className="text-xs text-gray-600 dark:text-gray-300 space-y-0.5" data-stem-result>
        {last.tall.length > 0 && <li>{t('Marks moved left of a tall stroke')}: {last.tall.join(' ')}</li>}
        {last.deep.length > 0 && <li>{t('Marks below set under a tail')}: {last.deep.join(' ')}</li>}
        {!last.tall.length && !last.deep.length && <li>{t('No letter has a tall stroke or a tail the marks must avoid.')}</li>}
      </ul>}
      {drafts.length > 0 && <div><p className={labelCls}>{t('Made for you: look at each, and redraw where the letter needs it')} ({drafts.length})</p><div className="flex flex-wrap gap-1.5 mt-1">{drafts.map(d => <Cell key={d.gid} project={project} gid={d.gid} char={d.char} label={t('no foot')} size="w-20" onClick={() => onOpen(d.gid)} />)}</div></div>}
      <p className="text-xs text-gray-500 dark:text-gray-400">{t('These are proposals. Set a line of real words below and move what looks wrong with the Anchor tool.')}</p>
    </Card>
  );
};

/** Chinese characters and kana: the square to draw in, and the strokes. */
const Square = ({ project, apply, onOpen }) => {
  const t = useT(); const on = hasSquareGuides(project); const rows = useMemo(() => squareReport(project), [project]); const [all, setAll] = useState(false);
  const off = rows.filter(x => x.off); const out = rows.filter(x => x.fit?.out); const shown = all ? rows : rows.slice(0, 24); const why = { kana: 'as it is taught', radical: 'as a radical', parts: 'by its parts' };
  return (
    <>
      <Card title={t('The square')} text={t('Every character is drawn in the same square and balanced on its middle. The drawing screen shows the level lines already: the top and bottom of the square, the smaller square the ink keeps to, and the middle. These guides add the upright ones: the middle and the two sides of the smaller square, for glyphs as wide as the square.')}>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => runTool(apply, p => ({ project: withSquareGuides(p, true) }), 'Laid down the upright guides of the square', () => say('Upright guides of the square laid down: they show on every glyph'))} disabled={on}>{on ? t('The upright guides are laid down') : t('Lay down the upright guides')}</Button>
          {on && <Button size="sm" variant="ghost" onClick={() => runTool(apply, p => ({ project: withSquareGuides(p, false) }), 'Took away the upright guides of the square', () => say('Upright guides of the square taken away'))}>{t('Take them away')}</Button>}
        </div>
        {on && <p className="text-xs text-gray-500 dark:text-gray-400">{t('They are guides of the font: Font info lists them, and View can hide them.')}</p>}
      </Card>
      <Card title={t('Strokes and balance')} text={t('How many strokes each character is written with, where that is known here: kana, the 214 radicals, and characters put together from parts. A character drawn stroke by stroke with another number wants a look. So does ink that leaves the smaller square. Nothing here changes a drawing.')}>
        {rows.length === 0 ? <p className="text-xs text-gray-500 dark:text-gray-400">{t('Draw a character first.')}</p> : <>
          <p className="text-xs text-gray-600 dark:text-gray-300" data-square-sum>{plural(rows.length, 'character')} {t('drawn')}; {off.length ? `${off.length} ${t('with another number of strokes')}` : t('none with another number of strokes')}; {out.length ? `${out.length} ${t('out of the smaller square')}` : t('none out of the smaller square')}.</p>
          <div className="overflow-x-auto"><table className="text-xs w-full max-w-xl"><thead><tr className="text-left text-gray-500 dark:text-gray-400"><th className="py-1 pr-3 font-medium">{t('Character')}</th><th className="py-1 pr-3 font-medium">{t('Strokes')}</th><th className="py-1 pr-3 font-medium">{t('Drawn')}</th><th className="py-1 font-medium">{t('From the middle')}</th></tr></thead>
            <tbody>{shown.map(x => <tr key={x.gid} className="border-t border-gray-100 dark:border-gray-800">
              <td className="py-0.5 pr-3"><button type="button" onClick={() => onOpen(x.gid)} className="min-w-10 h-8 [@media(pointer:coarse)]:h-10 px-2 rounded-md text-lg text-gray-900 dark:text-white hover:bg-gray-100 dark:hover:bg-gray-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500" title={t('Open this character')}>{x.char}</button></td>
              <td className="py-0.5 pr-3 text-gray-700 dark:text-gray-200">{x.want === null ? <span className="text-gray-400 dark:text-gray-500">{t('not known here')}</span> : <>{x.want} <span className="text-gray-500 dark:text-gray-400">({t(why[x.by])})</span></>}</td>
              <td className={cn('py-0.5 pr-3', x.off ? 'text-amber-700 dark:text-amber-400 font-medium' : 'text-gray-700 dark:text-gray-200')}>{x.drawn || '–'}</td>
              <td className={cn('py-0.5', x.fit?.out ? 'text-amber-700 dark:text-amber-400' : 'text-gray-700 dark:text-gray-200')}>{x.fit ? `${x.fit.dx > 0 ? '→' : x.fit.dx < 0 ? '←' : ''}${Math.abs(x.fit.dx)} ${x.fit.dy > 0 ? '↑' : x.fit.dy < 0 ? '↓' : ''}${Math.abs(x.fit.dy)}${x.fit.out ? ` · ${t('out of the square')}` : ''}` : ''}</td>
            </tr>)}</tbody></table></div>
          {rows.length > shown.length && <Button size="sm" variant="ghost" onClick={() => setAll(true)}>{t('Show all {n}', { n: rows.length })}</Button>}
        </>}
      </Card>
    </>
  );
};

const Marks = ({ project, apply, script, family, onAnchors, onOpen }) => {
  const t = useT(); const can = scriptsWithMarks(project).includes(script); const any = (project.anchors || []).length > 0; const classes = (project.anchors || []).filter(c => c.auto?.scripts?.includes(script) && Object.keys(c.bases || {}).length);
  return (
    <>
    <Card title={t('Where vowel signs and accents sit')} text={t('Every letter gets a place above and below, and every mark a point that lands on it. Open a letter with the Anchor tool to move one.')}>
      <Button size="sm" disabled={!can} onClick={() => runTool(apply, p => placeMarks(p, [script]), 'Placed the marks', r => say(`${plural(r.marks, 'mark')} placed on ${plural(r.bases, 'letter')}`))}>{classes.length ? t('Work the places out again') : t('Work the places out')}</Button>
      {!can && <p className="text-xs text-gray-500 dark:text-gray-400">{t('Draw a letter and a mark of this script first.')}</p>}
      {classes.length > 0 && <ul className="text-xs text-gray-600 dark:text-gray-300 space-y-0.5">{classes.map(c => <li key={c.id}>{c.name}: {plural(Object.keys(c.bases).length, 'letter')}, {plural(Object.keys(c.marks || {}).length, 'mark')}</li>)}</ul>}
      {any && <Button size="sm" variant="ghost" onClick={onAnchors}>{t('Move them on a letter')}</Button>}
      <Sample project={project} key={script} family={family} start={{ Arab: 'بِسْمِ ٱللَّٰهِ', Latn: 'á ê ñ ö ṣ', Hebr: 'שָׁלוֹם', Thai: 'ที่ นี้ ปู่ ญู ฐุ', Laoo: 'ທີ່ ນີ້ ປູ່', Beng: 'কিঁ কুঁ র্কি', Deva: 'किं कु र्की' }[script] || SCRIPT_BY_ID[script].sample} rtl={isRtl(script)} />
    </Card>
    {STEM_MARK_SCRIPTS.includes(script) && can && <StemMarks project={project} apply={apply} script={script} onOpen={onOpen} />}
    </>
  );
};

// ---------------------------------------------------------------------------
// East Asia
// ---------------------------------------------------------------------------

const Syllables = ({ project, apply, family, onOpen }) => {
  const t = useT(); const at = useIndex(project); const miss = useMemo(() => missingJamo(project), [project]); const need = [...new Set([...miss.l, ...miss.v, ...miss.t])]; const [text, setText] = useState('한글 가나다라');
  const go = (cps) => runTool(apply, p => buildHangul(p, { cps }), 'Built Hangul syllables', (r) => {
    const waiting = r.skipped - r.drawn; const rest = [r.drawn ? `${plural(r.drawn, 'syllable')} drawn or adjusted by hand left alone` : '', waiting ? `not built until the jamo are drawn: ${waiting}` : ''].filter(Boolean).join('; ');
    if (r.built) say(`${plural(r.built, 'syllable')} built${rest ? `; ${rest}` : ''}`); else toast(waiting ? 'Draw the jamo of these syllables first.' : rest || 'Nothing to build.', { id: 'forms' });
  });
  const inFont = [...at.cp.keys()].filter(cp => cp >= 0xAC00 && cp <= 0xD7A3); const typed = [...new Set([...text].map(c => c.codePointAt(0)).filter(cp => cp >= 0xAC00 && cp <= 0xD7A3))];
  return (
    <Card title={t('Syllables from jamo')} text={t('Draw the 51 jamo; the Studio sets them into syllables, in the place and size each position asks for. Redraw a jamo and every syllable with it follows.')}>
      {need.length > 0 && <div><p className={labelCls}>{t('Still to draw')} ({need.length})</p><div className="flex flex-wrap gap-1 mt-1">{need.map(cp => <button key={cp} type="button" className={chip} onClick={() => { const gid = at.cp.get(cp); if (gid !== undefined) onOpen(gid); else runTool(apply, addChar(cp, project.upm), `Added ${ch(cp)}`, r => onOpen(r.gid)); }}>{ch(cp)}</button>)}</div></div>}
      <div className="flex gap-2 max-w-md"><input value={text} onChange={e => setText(e.target.value)} aria-label={t('Syllables to build')} dir="auto" className={cn(fieldCls, 'text-base')} /><Button size="sm" disabled={!typed.length} onClick={() => go(typed)}>{t('Build these')} ({typed.length})</Button></div>
      <div className="flex flex-wrap gap-2">{inFont.length > 0 && <Button size="sm" variant="ghost" onClick={() => go(inFont)}>{t('Those in the font')} ({inFont.length.toLocaleString()})</Button>}<Button size="sm" variant="ghost" disabled={need.length > 0} onClick={() => go(null)}>{t('All 11,172')}</Button></div>
      <Sample project={project} family={family} start="한글 가나다라" />
    </Card>
  );
};

const Compose = ({ project, apply, onOpen, family }) => {
  const t = useT(); const at = useIndex(project); const [char, setChar] = useState(''); const [layout, setLayout] = useState('⿰'); const [parts, setParts] = useState(''); const lay = LAYOUTS.find(l => l.id === layout); const [share, setShare] = useState(null); const [ids, setIds] = useState('');
  const n = lay.boxes(lay.share).length; const list = [...parts.replace(/\s/g, '')]; const k = share ?? Math.round(lay.share * 100); const gid = char ? at.cp.get(char.codePointAt(0)) : undefined;
  const replace = (chars) => replaceDrawn(t, chars);
  const go = (redo = false) => runTool(apply, p => composeCharacter(p, char, layout, list, { share: k / 100, redo }), `Built ${char}`, async (r) => { if (r.drawn) { if (await replace([char])) go(true); } else if (r.error) toast.error(r.error, { id: 'forms' }); else say(`${char} made`); });
  const many = (lines, redo = false) => runTool(apply, (p) => {
    let made = 0; const errs = []; const drawn = [];
    const project = lines.reduce((q, line) => {
      const d = parseIds(line); if (!d?.char) { errs.push(`${line}: ${/[⿰-⿻].*[⿰-⿻]/u.test(line) ? 'one arrangement on a line; make the inner part first' : 'not a description'}`); return q; }
      const r = composeCharacter(q, d.char, d.layout, d.parts, { redo }); if (r.drawn) drawn.push([d.char, line]); else if (r.error) errs.push(`${d.char}: ${r.error}`); else made++; return r.project;
    }, p);
    return { project, made, errs, drawn };
  }, 'Built characters from parts', async ({ made, errs, drawn }) => {
    if (made) say(`${plural(made, 'character')} made`); if (errs.length) toast.error(errs.slice(0, 4).join('\n'), { id: 'forms-err', duration: 7000 });
    if (drawn.length && await replace(drawn.map(x => x[0]))) many(drawn.map(x => x[1]), true);
  });
  return (
    <>
      <Card title={t('A character from simpler ones')} text={t('明 is 日 beside 月. Choose the arrangement and the parts; the character follows when a part is redrawn. Parts are scaled, so look at stroke weight afterwards.')}>
        <div className="flex flex-wrap gap-1">{LAYOUTS.map(l => <button key={l.id} type="button" aria-pressed={layout === l.id} title={t(l.label)} onClick={() => { setLayout(l.id); setShare(null); }} className={cn('p-1.5 rounded-md border', layout === l.id ? 'border-brand-500 ring-1 ring-brand-500' : 'border-gray-200 dark:border-gray-700')}><svg viewBox="0 0 20 20" className="w-7 h-7" aria-hidden="true">{l.boxes(l.share).map(([a, b, c, d], i) => <rect key={i} x={a * 18 + 1.5} y={(1 - d) * 18 + 1.5} width={(c - a) * 18 - 1} height={(d - b) * 18 - 1} className="fill-brand-500/15 stroke-brand-600" strokeWidth={0.8} />)}</svg></button>)}</div>
        <div className="flex flex-wrap items-end gap-2"><label className="block w-24"><span className={labelCls}>{t('Character')}</span><input value={char} onChange={e => setChar([...e.target.value.trim()].slice(-1).join(''))} className={cn(fieldCls, 'text-base')} placeholder="明" /></label><label className="block w-32"><span className={labelCls}>{t('Its {n} parts, in order', { n })}</span><input value={parts} onChange={e => setParts(e.target.value)} className={cn(fieldCls, 'text-base')} placeholder={n === 3 ? '木木木' : '日月'} /></label><Button size="sm" disabled={!char || list.length !== n} onClick={() => go()}><Plus size={13} /> {t('Make it')}</Button></div>
        <Range label={t('Room for the first part')} value={k} min={10} max={Math.round((lay.most ?? 0.7) * 100)} suffix="%" onChange={setShare} />
        {gid !== undefined && hasInk(project, project.glyphs[gid]) && <Cell project={project} gid={gid} char={char} size="w-28" onClick={() => onOpen(gid)} />}
      </Card>
      <Card title={t('Many at once')} text={t('One on a line, as Unicode describes them: 明=⿰日月')}><textarea value={ids} onChange={e => setIds(e.target.value)} rows={4} aria-label={t('Descriptions')} placeholder={'明=⿰日月\n林=⿰木木'} className={cn(fieldCls, 'text-base max-w-md')} /><div><Button size="sm" disabled={!ids.trim()} onClick={() => many(ids.split(/[\n,;]+/).map(x => x.trim()).filter(Boolean))}>{t('Make them')}</Button></div></Card>
      <Sample project={project} family={family} start="明林森" />
    </>
  );
};

const Vertical = ({ project, apply, onOpen }) => {
  const t = useT(); const at = useIndex(project); const charOf = (n) => { const c = project.glyphs[at.name.get(n)]?.unicodes[0]; return c ? ch(c) : n; }; const rules = (project.rules || []).filter(r => r.kind === 'sub' && r.feature === 'vert').map(r => ({ r, gid: project.glyphs.findIndex(g => g.name === r.output && !g.removed) })).filter(x => x.gid >= 0);
  return (
    <Card title={t('Forms for vertical lines')} text={t('Brackets and long marks turn, commas and small kana move to the upper right. Each begins as a turned or moved copy.')}>
      <Button size="sm" onClick={() => runTool(apply, makeVerticalForms, 'Made vertical forms', r => (r.rules ? say(`${plural(r.rules, 'vertical form')} made`) : toast('No punctuation, brackets or small kana without a vertical form.', { id: 'forms' })))}>{t('Make the vertical forms')}</Button>
      {rules.length > 0 && <div className="flex flex-wrap gap-1.5">{rules.map(({ r, gid }) => <Cell key={r.output} project={project} gid={gid} char={charOf(r.input[0])} label={charOf(r.input[0])} size="w-20" onClick={() => onOpen(gid)} />)}</div>}
    </Card>
  );
};

const VIEWS = { shapes: Shapes, joining: Joining, cursive: CursiveForms, clusters: Clusters, syllables: Syllables, compose: Compose, square: Square, vertical: Vertical, ligatures: Ligatures, marks: Marks };
const FormsTab = ({ project, apply, compiled, tab, setTab, gridNames = [], onOpenGlyph, onConjuncts, onAnchors }) => {
  const t = useT(); const [ready, setReady] = useState(false); useEffect(() => { let on = true; loadPathOps().then(() => on && setReady(true)).catch(() => toast.error('The shape tools could not load.')); return () => { on = false; }; }, []);
  const scripts = useMemo(() => scriptsInFont(project), [project]); const script = scripts.includes(tab.script) ? tab.script : scripts[0]; const pages = useMemo(() => pagesFor(project, script), [project, script]); const page = pages.some(p => p.id === tab.page) ? tab.page : pages[0]?.id; const View = VIEWS[page];
  if (!script) return <div className="p-6"><Card title={t('Add letters first')} text={t('The tools here depend on the script. Add a letter of it to the font.')} /></div>;
  const picker = <select value={script} onChange={e => setTab({ script: e.target.value })} aria-label={t('Script')} className={fieldCls}>{scripts.map(id => <option key={id} value={id}>{scriptName(id)}</option>)}</select>;
  return (
    <div className="touch-40 h-full flex min-h-0">
      <nav aria-label={t('Forms of the script')} className="w-48 shrink-0 border-r border-gray-200 dark:border-gray-800 p-2 space-y-0.5 overflow-y-auto bg-gray-50/60 dark:bg-gray-950/40 hidden sm:block"><PageWhat page="forms" className="mb-1" /><div className="pb-2">{picker}</div>
        {pages.map(p => <button key={p.id} type="button" onClick={() => setTab({ page: p.id })} aria-current={page === p.id ? 'page' : undefined} className={cn('w-full text-left px-2.5 py-1.5 rounded-md', page === p.id ? 'bg-white dark:bg-gray-900 shadow-sm border border-gray-200 dark:border-gray-800' : 'border border-transparent hover:bg-white/70 dark:hover:bg-gray-900/60')}><span className="block text-xs font-medium text-gray-800 dark:text-gray-100">{t(p.label)}</span><span className="block text-[11px] leading-snug text-gray-500 dark:text-gray-400">{t(p.hint)}</span></button>)}</nav>
      <KeptScroll key={page} id={`forms ${script} ${page}`} className="flex-1 min-w-0 overflow-y-auto custom-scrollbar p-4"><PageWhat page="forms" className="sm:hidden mb-1 -ml-2" /><div className="sm:hidden mb-3 space-y-2">{picker}<select value={page} onChange={e => setTab({ page: e.target.value })} aria-label={t('Forms of the script')} className={fieldCls}>{pages.map(p => <option key={p.id} value={p.id}>{t(p.label)}</option>)}</select></div>
        <div className="max-w-4xl 2xl:max-w-6xl space-y-4">{View && <View key={script + page} {...{ project, apply, script, ready, gridNames, onConjuncts, onAnchors }} family={compiled.family} buffer={compiled.buffer} onOpen={onOpenGlyph} />}</div></KeptScroll>
    </div>
  );
};
export default FormsTab;
