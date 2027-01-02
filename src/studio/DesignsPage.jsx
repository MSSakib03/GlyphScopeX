// Designs: looks for the whole font. One group for every script, then one for each script the font
// has letters of. Each card shows what the design does to the font's own letters, has its controls,
// and can be put on the whole font and taken back alone ("As drawn").

import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { ArrowRight, Check, Dices, Search, Undo2 } from 'lucide-react';
import { cn, plural } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import { Button } from '../components/UIComponents';
import { drawnOf } from '../fontlab/engine/headStyle';
import { mainScriptOf } from '../fontlab/engine/scripts';
import { controlLetters, hasScriptGuides, kindOf, linesOf, metricsIn, profileOf, withScriptGuides, withoutScriptGuides } from '../fontlab/engine/scriptProfiles';
import { DESIGN_BY_ID, cleanSettings, defaultsOf, designGroupsByType, designMaker, designedCount, designsCount, designsOn, drawnBefore, dropAllDesigns, dropDesign, guidesOfDesign, noteDesign, noteNone, previewDesignBy, putBy, puttingDesigns, scriptsOfDesign, showsDesign, useDesign as putDesign, withDesigns } from '../fontlab/engine/designs';
import { fieldCls } from './styles';
import { usualPenText } from './brushList';
import { Row } from './pageBits';
import { runTool } from './scriptTools';
import DesignLine from './DesignLine';
import { surprise, surpriseText } from './surprise';
import StopsNote from './StopsNote';
import { stopsWith, useStops } from './stopsVarying';
import { breath, inPieces } from '../fontlab/engine/pieces';
import { lateDesigns } from '../fontlab/engine/lateDesigns';
import { mastersOf } from '../fontlab/engine/masters';
import { shapes } from '../fontlab/engine/shapeWorker';
import { sampleFor } from './proofTexts';
import { lacksIn, wordsHolding } from './wordBank';
import { waysHere } from './waysHere';

const HOW = { guided: 'Guided setting', make: 'Makes glyphs', link: 'On its own page', pen: 'Letters drawn with the brush' };
const NONE = {};
const tall = 'min-h-[40px] lg:min-h-[32px]'; // a finger needs 40 px; a mouse does with less

// Pictures are worked out one at a time between frames, so that the page never stops.
const queue = []; let running = false;
const work = async () => { for (let job = queue.shift(); job; job = queue.shift()) { try { await job(); } catch { /* that picture stays as drawn */ } await breath(); } running = false; };
const later = (job) => { queue.push(job); if (!running) { running = true; breath().then(work); } return () => { const i = queue.indexOf(job); if (i >= 0) queue.splice(i, 1); }; };

/** Whether a card is on screen (or near it): pictures of cards far down the page wait. */
const useSeen = () => { const ref = useRef(null); const [seen, setSeen] = useState(typeof IntersectionObserver === 'undefined'); useEffect(() => { if (seen || !ref.current) return undefined; const io = new IntersectionObserver((es) => { if (es.some(e => e.isIntersecting)) setSeen(true); }, { rootMargin: '300px' }); io.observe(ref.current); return () => io.disconnect(); }, [seen]); return [ref, seen]; };

/** Up to `most` drawn letters of a script that a design can show, the script's key letters first. */
const lettersFor = (bare, id, script, most = 5) => {
  const first = new Map(controlLetters(script).map((c, i) => [c.codePointAt(0), i])); const got = [];
  bare.glyphs.forEach((g, gid) => { if (gid && !g.removed && g.contours?.length && showsDesign(bare, g, id, script)) got.push({ g, gid, rank: Math.min(...g.unicodes.map(cp => first.get(cp) ?? 99), 99) }); });
  return got.sort((a, b) => a.rank - b.rank || a.gid - b.gid).slice(0, most);
};

const Lines = ({ lines, upm, width }) => lines.map((l, i) => <g key={i}><line x1={-upm * 0.08} x2={width} y1={-l.y} y2={-l.y} className="stroke-brand-500" strokeWidth={upm * 0.006} strokeDasharray={`${upm * 0.03} ${upm * 0.02}`} /></g>);

const Picture = ({ project, bare, design, script, settings, ready, on }) => {
  const t = useT(); const [ref, seen] = useSeen(); const letters = useMemo(() => lettersFor(bare, design.id, script || mainScriptOf(project)), [bare, design.id, script, project]);
  const [made, setMade] = useState(null); const key = JSON.stringify(settings); const draws = design.how === 'outline' || design.how === 'pen';
  useEffect(() => {
    if (!seen || !ready || !draws || !letters.length) return undefined; let stop = () => {}; const halt = new AbortController();
    const wait = setTimeout(() => { stop = later(async () => { const items = letters.map(({ g, gid }) => ({ contours: g.contours, advance: g.advance, g, gid, script })); const out = await previewDesignBy(shapes.run, bare, items, design.id, settings, { signal: halt.signal, key: 'designs' }); if (!out || halt.signal.aborted) return; const changed = out.filter((x, i) => x.contours !== items[i].contours); setMade({ key, items: (changed.length ? changed : out).slice(0, 3), none: !changed.length }); }); }, made ? 140 : 0);
    return () => { halt.abort(); clearTimeout(wait); stop(); };
  }, [seen, ready, draws, letters, key]); // eslint-disable-line react-hooks/exhaustive-deps
  const guides = useMemo(() => (design.how === 'guided' ? guidesOfDesign(project, design.id, settings, script) : []), [design, project, settings, script]);
  const shown = draws && made ? made.items : letters.slice(0, 3).map(({ g }) => ({ contours: g.contours, advance: g.advance })); const width = shown.reduce((s, x) => s + x.advance, 0);
  if (design.how === 'link' || design.how === 'make') return null;
  return (
    <div ref={ref} className="rounded-md bg-gray-50 dark:bg-gray-950 border border-gray-100 dark:border-gray-800 h-28 flex items-center justify-center overflow-hidden relative" data-picture={made && !made.none ? 'made' : 'drawn'}>
      {shown.length ? (
        <div className={cn('relative h-full', on ? 'text-brand-700 dark:text-brand-300' : 'text-gray-900 dark:text-gray-100')}>
          <Row items={shown} upm={project.upm} className="h-full w-auto max-w-full" />
          {guides.length > 0 && <svg viewBox={`${-project.upm * 0.08} ${-project.upm * 0.95} ${width + project.upm * 0.16} ${project.upm * 1.3}`} className="absolute inset-0 h-full w-full" aria-hidden="true"><Lines lines={guides} upm={project.upm} width={width + project.upm * 0.08} /></svg>}
        </div>
      ) : <p className="px-3 text-center text-[11px] leading-snug text-gray-500 dark:text-gray-400">{design.how === 'pen' ? t('Draw a letter with the brush to see this.') : <>{t('Draw one of these to see it:')} <span className="text-base text-gray-800 dark:text-gray-200" lang={script || undefined}>{(design.letters ? [...design.letters] : controlLetters(script || mainScriptOf(project))).slice(0, 5).join(' ')}</span></>}</p>}
      {draws && shown.length > 0 && made?.none && <span className="absolute bottom-1 right-2 text-[11px] text-gray-500 dark:text-gray-400">{t('These letters have nothing for it to change')}</span>}
    </div>
  );
};

/** Several of a choice at once: the languages whose own shapes are made. One stays ticked; "As drawn" takes them all back. `gives`: what each would give in this font. */
const Ticks = ({ c, value, onChange, gives }) => {
  const t = useT(); const ids = c.options.map(o => o[0]).filter(x => x !== 'all'); const now = value === 'all' ? ids : value.split('+'); const all = now.length === ids.length; const put = (list) => { if (list.length) onChange(list.length === ids.length ? 'all' : ids.filter(x => list.includes(x)).join('+')); };
  const row = cn('flex items-center gap-2 text-xs text-gray-800 dark:text-gray-200 cursor-pointer', tall); const box1 = 'h-4 w-4 shrink-0 accent-brand-600';
  return <div role="group" aria-label={t(c.label)} data-which>{c.options.map(([id, label]) => { const what = gives?.[id]; return id === 'all' ? <label key={id} className={row}><input type="checkbox" className={box1} checked={all} ref={(e) => { if (e) e.indeterminate = !all && now.length > 0; }} onChange={() => put(all ? [ids.find(x => gives?.[x]) || ids[0]] : ids)} />{t(label)}</label>
    : <label key={id} className={row}><input type="checkbox" className={box1} checked={now.includes(id)} onChange={() => put(now.includes(id) ? now.filter(x => x !== id) : [...now, id])} /><span className="flex-1 min-w-0">{t(label)}</span><bdi className={cn('shrink-0', what ? 'text-sm' : 'text-gray-500 dark:text-gray-400')}>{what || t('nothing to change here')}</bdi></label>; })}</div>;
};

/** `usual`: the value the control starts from; for the angle of a pen that is the script's own. */
const Control = ({ c, value, usual, onChange, gives = null }) => {
  const t = useT(); const id = useId();
  if (c.many) return <Ticks c={c} value={value} onChange={onChange} gives={gives} />;
  if (c.kind === 'choice') return <label className="flex items-center gap-2 text-xs text-gray-600 dark:text-gray-300"><span className="w-28 sm:w-32 shrink-0">{t(c.label)}</span><select value={value} onChange={e => onChange(e.target.value)} className={cn(fieldCls, tall, 'flex-1 min-w-0')}>{c.options.map(([id, label]) => <option key={id} value={id}>{t(label)}</option>)}</select></label>;
  const unit = c.unit === '°' ? '°' : c.unit?.startsWith('%') ? '%' : '';
  const far = !!c.safe && (value < c.safe[0] || value > c.safe[1]); const at = (v) => `${((v - c.min) / (c.max - c.min)) * 100}%`;
  return (
    <div className="flex items-center gap-2 text-xs text-gray-600 dark:text-gray-300" title={c.unit && c.unit.length > 1 ? t(c.unit) : undefined}><label htmlFor={id} className="w-28 sm:w-32 shrink-0">{t(c.label)}{c.approx && <span className="text-gray-400" title={t('A usual value, not a rule: set it by eye')}> ≈</span>}</label>
      <span className="relative flex-1 min-w-0 flex items-center"><input id={id} type="range" min={c.min} max={c.max} step={c.step || 1} value={value} onChange={e => onChange(Number(e.target.value))} aria-valuetext={`${value}${unit}${far ? ', past the usual range' : ''}`} className={cn('w-full min-w-0', tall, far ? 'accent-red-600' : 'accent-brand-600')} />
        {c.safe && <span aria-hidden="true" data-safe className="absolute left-0 right-0 bottom-0 h-1 rounded-full overflow-hidden bg-emerald-600/40 pointer-events-none"><span className="absolute inset-y-0 left-0 bg-red-500/80" style={{ width: at(c.safe[0]) }} /><span className="absolute inset-y-0 right-0 bg-red-500/80" style={{ left: at(c.safe[1]) }} /></span>}</span>
      <span className={cn('w-10 tabular-nums text-right', far && 'font-semibold text-red-700 dark:text-red-400')}>{value}{unit}</span>
      <button type="button" aria-label={`${t(c.label)}: ${t('back to the usual value')}`} title={t('Back to the usual value')} disabled={value === usual} onClick={() => onChange(usual)} className={cn('shrink-0 w-7 [@media(pointer:coarse)]:w-10 inline-flex items-center justify-center rounded text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white disabled:opacity-0', tall)}><Undo2 size={13} /></button></div>
  );
};

const DesignCard = ({ design, script, project, bare, ready, usual, settings, setSettings, now, busy, onUse, onDrop, onPage, pageName, stops = null, mainName = '', onNear = null, gives = null }) => {
  const t = useT(); const on = !!now; const same = on && JSON.stringify(cleanSettings(design, now)) === JSON.stringify(settings); const presets = design.presets?.[script] || (script ? null : design.presets?.[mainScriptOf(project)]) || [];
  const set = (patch) => setSettings(design.id, { ...settings, ...patch }); const controls = (design.controls || []).filter(c => !c.when || c.when(settings)); const mine = busy?.id === design.id;
  return (
    <section data-design={design.id} data-on={on ? 'yes' : 'no'} onPointerEnter={onNear} onPointerDown={onNear} onFocus={onNear} className={cn('rounded-lg border bg-white dark:bg-gray-900 p-3 space-y-2.5 flex flex-col', on ? 'border-brand-400 dark:border-brand-600 ring-1 ring-brand-500/20' : 'border-gray-200 dark:border-gray-800')}>
      <div>
        <div className="flex items-start gap-2"><h3 className="flex-1 min-w-0 text-sm font-semibold text-gray-900 dark:text-white">{t(design.name)}</h3>{on && <span className="shrink-0 inline-flex items-center gap-0.5 rounded-full bg-brand-50 dark:bg-brand-950/60 text-brand-700 dark:text-brand-300 px-1.5 py-0.5 text-[11px] font-medium"><Check size={10} /> {t('On')}</span>}</div>
        <p className="mt-0.5 text-xs leading-relaxed text-gray-600 dark:text-gray-400">{t(design.about)}</p>
        {HOW[design.how] && <p className="mt-1 text-[11px] uppercase tracking-wide text-gray-500 dark:text-gray-400">{t(HOW[design.how])}</p>}
      </div>
      <Picture project={project} bare={bare} design={design} script={script} settings={settings} ready={ready} on={on} />
      {controls.length > 0 && <div className="space-y-1.5">{controls.map(c => <Control key={c.key} c={c} value={settings[c.key]} usual={usual[c.key]} gives={gives} onChange={v => set({ [c.key]: v })} />)}{controls.some(c => c.safe && (settings[c.key] < c.safe[0] || settings[c.key] > c.safe[1])) && <p role="status" className="text-[11px] text-red-700 dark:text-red-400">{t('Past the usual range: strokes can break or fill up. Look at the words above, and at the whole font, before you keep it.')}</p>}</div>}
      {presets.length > 0 && <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('Ready settings')}>{presets.map(([name, s]) => <button key={name} type="button" onClick={() => set(s)} className={cn('rounded-full border border-gray-200 dark:border-gray-700 px-2.5 text-[11px] text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800', tall)}>{t(name)}</button>)}</div>}
      <div className="mt-auto pt-1 flex flex-wrap items-center gap-2">
        {design.how === 'link' ? <Button size="sm" variant="secondary" className={tall} onClick={() => onPage(design.page)}>{t('Open')} {t(pageName)} <ArrowRight size={13} /></Button> : <>
          <Button size="sm" className={tall} disabled={!!busy || (same && design.how !== 'make') || (!ready && design.how !== 'guided')} onClick={() => onUse(design, settings)}>{design.how === 'guided' ? (on ? t('Change the setting') : t('Use this setting')) : design.how === 'make' ? t(same ? 'Make the forms again' : 'Make the forms') : on ? t('Change it in the whole font') : t('Use it in the whole font')}</Button>
          <Button size="sm" variant="secondary" className={tall} disabled={!!busy || !on} onClick={() => onDrop(design)}><Undo2 size={13} /> {t('As drawn')}</Button>
        </>}
        {mine && <span className="text-[11px] tabular-nums text-gray-500 dark:text-gray-400" role="status">{Math.round(busy.part * 100)}%</span>}
      </div>
      <StopsNote got={stops} main={mainName} />
    </section>
  );
};

/** What the tool knows of a script: its usual pen, its lines by name (which can be laid as guides) and the letters to draw first. */
const ScriptLine = ({ project, id, apply }) => {
  const t = useT(); const profile = profileOf(id, kindOf(project, id)); const lines = linesOf(profile, metricsIn(project, null, id), project.upm); const laid = hasScriptGuides(project, id);
  const toggle = () => runTool(apply, p => ({ project: laid ? withoutScriptGuides(p) : withScriptGuides(p, id) }), laid ? 'Removed the script’s lines' : 'Laid the script’s lines as guides', () => toast.success(laid ? t('Guides removed.') : `${plural(lines.length - 1, 'guide')} laid`, { id: 'design' }));
  return <p className="flex-1 min-w-0 text-[11px] leading-relaxed text-gray-500 dark:text-gray-400" data-script-line={id}>{t('Usual pen:')} {usualPenText(profile.pen)}. {t('Lines:')} {lines.map(l => `${l.name}${l.approx ? ' ≈' : ''}`).join(', ')}. {t('Draw first:')} <span className="text-gray-800 dark:text-gray-200" lang={id}>{controlLetters(id).slice(0, 6).join(' ')}</span>. <button type="button" onClick={toggle} className={cn('underline text-brand-700 dark:text-brand-300 hover:no-underline', tall)}>{laid ? t('Remove the guides') : t('Lay these lines as guides')}</button></p>;
};

const DesignsPage = ({ project, apply, ready, pages, onPage, buffer = null }) => {
  const t = useT(); const [find, setFind] = useState(''); const [chosen, setChosen] = useState({}); const [busy, setBusy] = useState(null); const live = useRef(true); const gone = useRef(null); useEffect(() => { live.current = true; gone.current = new AbortController(); return () => { gone.current.abort(); live.current = false; }; }, []);
  const bare = useMemo(() => drawnBefore(drawnOf(project)), [project]); const groups = useMemo(() => designGroupsByType(project), [project]); const main = mainScriptOf(project); const pen = useMemo(() => profileOf(main, kindOf(project, main)).pen, [project, main]);
  const on = project.design?.settings?.designs || NONE; const count = useMemo(() => designedCount(project), [project]); const active = designsCount(project);
  // forms of single languages: what each would give here, and ticked from the beginning those of the languages the font is for
  const { gives, asked } = useMemo(() => waysHere(project), [project]);
  const all = useMemo(() => Object.fromEntries(Object.values(DESIGN_BY_ID).map(d => [d.id, chosen[d.id] || (on[d.id] ? cleanSettings(d, on[d.id], pen) : { ...defaultsOf(d, pen), ...(asked[d.id] && { which: asked[d.id] }) })])), [chosen, on, pen, asked]); const settingsOf = (d) => all[d.id]; const setSettings = (id, s) => { setChosen(c => ({ ...c, [id]: cleanSettings(DESIGN_BY_ID[id], s, pen) })); if (['outline', 'pen'].includes(DESIGN_BY_ID[id].how)) setTrial({ ids: [id] }); };
  // the words at the top show the design that was touched last, over those that are on; "Surprise me" lays two or three at once
  const [trial, setTrial] = useState(null); const [turn, setTurn] = useState(1); const [typed, setTyped] = useState(null); const tried = trial ? trial.ids.filter(id => JSON.stringify(on[id] && cleanSettings(DESIGN_BY_ID[id], on[id], pen)) !== JSON.stringify(all[id])).map(id => ({ id, settings: all[id] })) : [];
  // in a font with masters: the letters that would no longer vary are counted for the card the hand is at, else for what is tried at the top
  const [near, setNear] = useState(null); const nearList = near && ['outline', 'pen'].includes(DESIGN_BY_ID[near].how) && JSON.stringify(on[near] && cleanSettings(DESIGN_BY_ID[near], on[near], pen)) !== JSON.stringify(all[near]) ? [{ id: near, settings: all[near] }] : []; const stopsOf = useStops(project, nearList.length ? nearList : tried, { ready, busy: !!busy }); const mainName = useMemo(() => mastersOf(project).mainName, [project]);
  const usual = useMemo(() => { const words = sampleFor(project).words.filter(w => !lacksIn(project, w)); if (words.length > 1) return words.slice(0, 3).join(' '); const own = controlLetters(main).flatMap((c) => { const w = wordsHolding(project, c, { most: 1 }); return [...w.start, ...w.middle].filter(x => !lacksIn(project, x)); }); if (own.length) return [...new Set(own)].slice(0, 3).join(' '); return bare.glyphs.filter((g, i) => i && !g.removed && g.contours?.length && g.unicodes.some(c => /\p{L}/u.test(String.fromCodePoint(c)))).slice(0, 7).map(g => String.fromCodePoint(g.unicodes[0])).join(''); }, [project, main, bare]);
  const roll = () => { const n = (turn * 7919 + 13) % 100003; const got = surprise(project, n); if (!got.length) return; setTurn(x => x + 1); setChosen(c => ({ ...c, ...Object.fromEntries(got.map(x => [x.id, x.settings])) })); setTrial({ ids: got.map(x => x.id), chance: true }); };
  const useAll = () => { const list = tried; const next = list.reduce((q, x) => noteDesign(q, x.id, x.settings), project); inSteps('all', next, (p, made) => withDesigns(list.reduce((q, x) => noteDesign(q, x.id, x.settings), p), null, made), `Designs: ${surpriseText(list)}`, (r, stops) => { setTrial(null); said(r, stops); }, list); };
  const forget = () => { setChosen((c) => { const n = { ...c }; trial.ids.forEach((id) => { delete n[id]; }); return n; }); setTrial(null); };
  const pageOf = (id) => pages.find(p => p.id === id);

  // Outline designs are worked out a few letters at a time, then put on the font in one step that can be undone.
  const press = useRef(0);
  const inSteps = async (id, next, finish, label, done, list = null) => { // (`list`: the designs that are put on)
    const mine = ++press.current; let known = list && stopsOf(list)?.gids; setBusy({ id, part: 0 }); await new Promise(ok => setTimeout(ok, 30));
    try {
      const start = project; const d = drawnOf(next); const put = designMaker(d, designsOn(next)); const ids = d.glyphs.flatMap((g, i) => (i && !g.removed && (g.contours?.length || g.meta?.designed) ? [i] : []));
      const made = await putBy(shapes.run, put, ids, { signal: gone.current.signal, onStep: part => setBusy({ id, part }) }); if (!made || !live.current) return;
      // what the conjuncts and the headline style make of a hollow letter takes long: the worker makes it first (lateDesigns.js), and it is there when the step is made
      if (lateDesigns(next)) { const gids = await stopsWith(start, next, made, { stop: () => !live.current, run: shapes.run, all: true }); if (!live.current) return; if (list) known = gids; }
      // with a headline style on every letter gets it again: in pieces, beforehand
      const whole = d === next ? null : await inPieces(puttingDesigns(next, made), { stop: () => !live.current, run: shapes.run }); if (!live.current) return;
      // letters changed meanwhile are worked out again from what they are now
      runTool(apply, p => (whole && p === start ? whole : finish(p, new Map([...made].filter(([k]) => p.glyphs[k] === start.glyphs[k])))), label, (r) => {
        done(r, known || []); if (!list || known || !r.changed) return; // (put on before the looking was through: said after it)
        stopsWith(start, next, made, { stop: () => !live.current || press.current !== mine, run: shapes.run }).then((gids) => { if (gids?.length && live.current && press.current === mine) toast(stopsText(gids.length), { id: 'design-stops', duration: 8000 }); }).catch(err => console.error(err));
      });
    } catch { toast.error(t('That design could not be made.'), { id: 'design' }); } finally { if (live.current) setBusy(null); }
  };
  const stopsText = (n) => `${plural(n, 'letter')} no longer ${n === 1 ? 'varies' : 'vary'} between the masters`;
  const said = (r, stops = []) => (r.changed ? toast.success(`${plural(r.changed, 'glyph')} changed${stops.length ? `. ${stopsText(stops.length)}` : ''}`, { id: 'design', ...(stops.length && { duration: 8000 }) }) : toast(t('It is on, but there is nothing for it to change in the letters drawn so far.'), { id: 'design', duration: 6000 }));
  // designs that redraw outlines (the guided settings and the made forms change no letter)
  const outlineOn = Object.keys(on).some(id => ['outline', 'pen'].includes(DESIGN_BY_ID[id]?.how));
  // serifs are put on first, and stroke ends are shaped after them: then it is the serif that is flared or gets the ball
  const endsHideSerifs = !!on.serifs && !!on.ends && on.ends.shape !== 'flat';
  const onUse = (d, s) => {
    if (d.how === 'guided') { runTool(apply, p => putDesign(p, d.id, s), `Design: ${d.name}`, () => { const n = guidesOfDesign(project, d.id, s).length; toast.success(n ? `Setting noted, ${plural(n, 'guide')} laid` : t('Setting noted.'), { id: 'design' }); }); return; }
    if (d.how === 'make') { runTool(apply, p => putDesign(p, d.id, s), `Design: ${d.name}`, r => (r.made ? toast.success(`${plural(r.made, 'form')} ready to draw`, { id: 'design' }) : toast(t('The font has none of those letters, or the forms are already there.'), { id: 'design' }))); return; }
    inSteps(d.id, noteDesign(project, d.id, s), (p, made) => putDesign(p, d.id, s, made), `Design: ${d.name}`, said, [{ id: d.id, settings: s }]);
  };
  const onDrop = (d) => {
    setChosen((c) => { const next = { ...c }; delete next[d.id]; return next; });
    if (d.how !== 'outline' && d.how !== 'pen') { runTool(apply, p => dropDesign(p, d.id), `As drawn: ${d.name}`, () => toast.success(t('Taken back.'), { id: 'design' })); return; }
    inSteps(d.id, noteDesign(project, d.id, null), (p, made) => dropDesign(p, d.id, made), `As drawn: ${d.name}`, r => toast.success(`${plural(r.changed, 'glyph')} as drawn`, { id: 'design' }));
  };
  const dropAll = () => { setChosen({}); inSteps('all', noteNone(project), (p, made) => dropAllDesigns(p, made), 'As drawn: every design', r => toast.success(`${plural(r.changed, 'glyph')} as drawn`, { id: 'design' })); };
  const again = () => inSteps('all', project, (p, made) => withDesigns(p, null, made), 'Designs put on again', said);

  const words = find.trim().toLowerCase().split(/\s+/).filter(Boolean); const hit = (d, g) => !words.length || words.every(w => `${d.name} ${d.about} ${scriptsOfDesign(d)} ${g.name} ${HOW[d.how] || ''}`.toLowerCase().includes(w));
  const shown = groups.map(g => ({ ...g, designs: g.designs.filter(d => hit(d, g) && (d.how !== 'link' || pageOf(d.page))) })).filter(g => g.designs.length);
  return (
    <div className="space-y-4" data-page="designs">
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative flex-1 min-w-[12rem] max-w-md"><Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" aria-hidden="true" /><input type="search" value={find} onChange={e => setFind(e.target.value)} placeholder={t('Find a design: serif, dots, loop, Arabic…')} aria-label={t('Find a design')} className={cn(fieldCls, tall, 'pl-8')} /></label>
        <span className="text-xs text-gray-600 dark:text-gray-400" role="status">{active ? `${plural(active, 'design')} on${outlineOn ? (count.shown ? ` · ${plural(count.shown, 'letter')} changed by them` : ` · ${t('no letter is changed by them yet')}`) : ''}` : t('No design is on: the font is as you drew it.')}</span>
        {active > 0 && <Button size="sm" variant="secondary" className={tall} disabled={!!busy} onClick={dropAll}><Undo2 size={13} /> {t('Everything as drawn')}</Button>}
        {busy?.id === 'all' && <span className="text-[11px] tabular-nums text-gray-500 dark:text-gray-400" role="status">{Math.round(busy.part * 100)}%</span>}
      </div>
      {usual && <div className="sticky -top-4 z-10 -mx-1 px-1 py-2 bg-white dark:bg-gray-950 space-y-1.5" data-design-try>
        <DesignLine project={project} buffer={buffer} ready={ready} trial={tried} text={(typed ?? usual) || usual} className="h-24 sm:h-28" />
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" className={tall} disabled={!ready || !!busy} onClick={roll}><Dices size={14} /> {t(trial?.chance ? 'Surprise me again' : 'Surprise me')}</Button>
          {tried.length > 0 && <><Button size="sm" className={tall} disabled={!!busy} onClick={useAll}>{t('Use this in the whole font')}</Button><Button size="sm" variant="ghost" className={tall} disabled={!!busy} onClick={forget}>{t('Forget it')}</Button></>}
          <span role="status" className="flex-1 min-w-[10rem] text-xs text-gray-700 dark:text-gray-200">{tried.length ? <><span className="font-medium">{surpriseText(tried)}</span>: {t('shown here only, not in the font yet')}</> : active ? t('Your words with the designs that are on. Move any slider to try one here first.') : t('Your words as drawn. Move any slider below to try a design here first.')}</span>
          <input value={typed ?? usual} onChange={e => setTyped(e.target.value)} dir="auto" spellCheck={false} aria-label={t('Words to try designs on')} className={cn(fieldCls, tall, '!w-44 max-sm:!w-full')} />
        </div>
        <StopsNote got={stopsOf(tried)} main={mainName} />
      </div>}
      {endsHideSerifs && <p className="rounded-md border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-xs text-amber-900 dark:text-amber-200" data-ends-serifs>{t('Stroke ends and Serifs are both on. The serifs are put on first, and Stroke ends then shapes the serifs, not the stems: use one of the two, or set Stroke ends to Flat.')}</p>}
      {count.stale > 0 && <div className="flex flex-wrap items-center gap-2 rounded-md border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-xs text-amber-900 dark:text-amber-200"><span className="flex-1 min-w-[12rem]">{plural(count.stale, 'letter')} {t('drawn on since the designs were put on: they show what you drew.')}</span><Button size="sm" variant="secondary" className={tall} disabled={!!busy} onClick={again}>{t('Put the designs on them')}</Button></div>}
      {shown.map(g => (
        <section key={g.id} aria-label={t(g.name)} data-group={g.id}>
          <div className="mb-2 flex flex-wrap items-baseline gap-x-3"><h2 className="text-sm font-semibold text-gray-900 dark:text-white">{t(g.name)}</h2>{g.script && <ScriptLine project={project} id={g.script} apply={apply} />}</div>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,340px),1fr))] gap-3">{g.designs.map(d => <DesignCard key={d.id} design={d} script={g.script} project={project} bare={bare} ready={ready} usual={defaultsOf(d, pen)} gives={d.how === 'make' ? gives : null} settings={settingsOf(d)} setSettings={setSettings} now={on[d.id]} busy={busy} stops={near === d.id ? stopsOf(nearList) : null} mainName={mainName} onNear={() => setNear(d.id)} onUse={onUse} onDrop={onDrop} onPage={onPage} pageName={pageOf(d.page)?.label || ''} />)}</div>
        </section>
      ))}
      {!shown.length && <p className="text-sm text-gray-600 dark:text-gray-400">{t('No design matches that. Try another word, or a script’s name.')}</p>}
      <p className="text-[11px] leading-relaxed text-gray-500 dark:text-gray-400">{t('Designs work on the letters you drew and keep your drawing: “As drawn” brings it back. A letter you draw on afterwards shows your drawing again. Letters built from other letters follow them.')}</p>
    </div>
  );
};
export default DesignsPage;
