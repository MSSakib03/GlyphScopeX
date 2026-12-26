// Designs: looks for the whole font. One group for every script, then one for each script the font
// has letters of. Each card shows what the design does to the font's own letters, has its controls,
// and can be put on the whole font and taken back alone ("As drawn").

import React, { useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { ArrowRight, Check, Search, Undo2 } from 'lucide-react';
import { cn, plural } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import { Button } from '../components/UIComponents';
import { drawnOf } from '../fontlab/engine/headStyle';
import { mainScriptOf } from '../fontlab/engine/scripts';
import { controlLetters, hasScriptGuides, kindOf, linesOf, metricsIn, profileOf, withScriptGuides, withoutScriptGuides } from '../fontlab/engine/scriptProfiles';
import { DESIGN_BY_ID, cleanSettings, defaultsOf, designGroups, designMaker, designedCount, designsCount, designsOn, drawnBefore, dropAllDesigns, dropDesign, guidesOfDesign, noteDesign, previewDesign, scriptsOfDesign, showsDesign, useDesign as putDesign, withDesigns } from '../fontlab/engine/designs';
import { fieldCls } from './styles';
import { usualPenText } from './brushList';
import { Row } from './pageBits';
import { runTool } from './scriptTools';

const HOW = { guided: 'Guided setting', make: 'Makes glyphs', link: 'On its own page', pen: 'Letters drawn with the brush' };
const NONE = {};
const tall = 'min-h-[40px] lg:min-h-[32px]'; // a finger needs 40 px; a mouse does with less

// Pictures are worked out one at a time between frames, so that the page never stops.
const queue = []; let running = false;
const work = () => { const job = queue.shift(); if (!job) { running = false; return; } try { job(); } catch { /* that picture stays as drawn */ } setTimeout(work, 0); };
const later = (job) => { queue.push(job); if (!running) { running = true; setTimeout(work, 0); } return () => { const i = queue.indexOf(job); if (i >= 0) queue.splice(i, 1); }; };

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
    if (!seen || !ready || !draws || !letters.length) return undefined; let stop = () => {};
    const wait = setTimeout(() => { stop = later(() => { const items = letters.map(({ g, gid }) => ({ contours: g.contours, advance: g.advance, g, gid, script })); const out = previewDesign(bare, items, design.id, settings); const changed = out.filter((x, i) => x.contours !== items[i].contours); setMade({ key, items: (changed.length ? changed : out).slice(0, 3), none: !changed.length }); }); }, made ? 140 : 0);
    return () => { clearTimeout(wait); stop(); };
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
      ) : <p className="px-3 text-center text-[11px] leading-snug text-gray-500 dark:text-gray-400">{design.how === 'pen' ? t('Draw a letter with the brush to see this.') : <>{t('Draw one of these to see it:')} <span className="text-base text-gray-800 dark:text-gray-200" lang={script || undefined}>{controlLetters(script || mainScriptOf(project)).slice(0, 5).join(' ')}</span></>}</p>}
      {draws && shown.length > 0 && made?.none && <span className="absolute bottom-1 right-2 text-[10px] text-gray-500 dark:text-gray-400">{t('These letters have nothing for it to change')}</span>}
    </div>
  );
};

const Control = ({ c, value, onChange }) => {
  const t = useT();
  if (c.kind === 'choice') return <label className="flex items-center gap-2 text-xs text-gray-600 dark:text-gray-300"><span className="w-28 sm:w-32 shrink-0">{t(c.label)}</span><select value={value} onChange={e => onChange(e.target.value)} className={cn(fieldCls, tall, 'flex-1 min-w-0')}>{c.options.map(([id, label]) => <option key={id} value={id}>{t(label)}</option>)}</select></label>;
  const unit = c.unit === '°' ? '°' : c.unit?.startsWith('%') ? '%' : '';
  return <label className="flex items-center gap-2 text-xs text-gray-600 dark:text-gray-300" title={c.unit && c.unit.length > 1 ? t(c.unit) : undefined}><span className="w-28 sm:w-32 shrink-0">{t(c.label)}{c.approx && <span className="text-gray-400" title={t('A usual value, not a rule: set it by eye')}> ≈</span>}</span><input type="range" min={c.min} max={c.max} step={c.step || 1} value={value} onChange={e => onChange(Number(e.target.value))} className={cn('flex-1 min-w-0 accent-brand-600', tall)} /><span className="w-11 tabular-nums text-right">{value}{unit}</span></label>;
};

const DesignCard = ({ design, script, project, bare, ready, settings, setSettings, now, busy, onUse, onDrop, onPage, pageName }) => {
  const t = useT(); const on = !!now; const same = on && JSON.stringify(cleanSettings(design, now)) === JSON.stringify(settings); const presets = design.presets?.[script] || (script ? null : design.presets?.[mainScriptOf(project)]) || [];
  const set = (patch) => setSettings(design.id, { ...settings, ...patch }); const controls = (design.controls || []).filter(c => !c.when || c.when(settings)); const mine = busy?.id === design.id;
  return (
    <section data-design={design.id} data-on={on ? 'yes' : 'no'} className={cn('rounded-lg border bg-white dark:bg-gray-900 p-3 space-y-2.5 flex flex-col', on ? 'border-brand-400 dark:border-brand-600 ring-1 ring-brand-500/20' : 'border-gray-200 dark:border-gray-800')}>
      <div>
        <div className="flex items-start gap-2"><h3 className="flex-1 min-w-0 text-sm font-semibold text-gray-900 dark:text-white">{t(design.name)}</h3>{on && <span className="shrink-0 inline-flex items-center gap-0.5 rounded-full bg-brand-50 dark:bg-brand-950/60 text-brand-700 dark:text-brand-300 px-1.5 py-0.5 text-[10px] font-medium"><Check size={10} /> {t('On')}</span>}</div>
        <p className="mt-0.5 text-xs leading-relaxed text-gray-600 dark:text-gray-400">{t(design.about)}</p>
        {HOW[design.how] && <p className="mt-1 text-[10px] uppercase tracking-wide text-gray-500 dark:text-gray-500">{t(HOW[design.how])}</p>}
      </div>
      <Picture project={project} bare={bare} design={design} script={script} settings={settings} ready={ready} on={on} />
      {controls.length > 0 && <div className="space-y-1.5">{controls.map(c => <Control key={c.key} c={c} value={settings[c.key]} onChange={v => set({ [c.key]: v })} />)}</div>}
      {presets.length > 0 && <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('Ready settings')}>{presets.map(([name, s]) => <button key={name} type="button" onClick={() => set(s)} className={cn('rounded-full border border-gray-200 dark:border-gray-700 px-2.5 text-[11px] text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800', tall)}>{t(name)}</button>)}</div>}
      <div className="mt-auto pt-1 flex flex-wrap items-center gap-2">
        {design.how === 'link' ? <Button size="sm" variant="secondary" className={tall} onClick={() => onPage(design.page)}>{t('Open')} {t(pageName)} <ArrowRight size={13} /></Button> : <>
          <Button size="sm" className={tall} disabled={!!busy || same || (!ready && design.how !== 'guided')} onClick={() => onUse(design, settings)}>{design.how === 'guided' ? (on ? t('Change the setting') : t('Use this setting')) : design.how === 'make' ? t('Make the forms') : on ? t('Change it in the whole font') : t('Use it in the whole font')}</Button>
          <Button size="sm" variant="secondary" className={tall} disabled={!!busy || !on} onClick={() => onDrop(design)}><Undo2 size={13} /> {t('As drawn')}</Button>
        </>}
        {mine && <span className="text-[11px] tabular-nums text-gray-500 dark:text-gray-400" role="status">{Math.round(busy.part * 100)}%</span>}
      </div>
    </section>
  );
};

/** What the tool knows of a script: its usual pen, its lines by name (which can be laid as guides) and the letters to draw first. */
const ScriptLine = ({ project, id, apply }) => {
  const t = useT(); const profile = profileOf(id, kindOf(project, id)); const lines = linesOf(profile, id === mainScriptOf(project) ? metricsIn(project) : null, project.upm); const laid = hasScriptGuides(project, id);
  const toggle = () => runTool(apply, p => ({ project: laid ? withoutScriptGuides(p) : withScriptGuides(p, id) }), laid ? 'Removed the script’s lines' : 'Laid the script’s lines as guides', () => toast.success(laid ? t('Guides removed.') : `${plural(lines.length - 1, 'guide')} laid`, { id: 'design' }));
  return <p className="flex-1 min-w-0 text-[11px] leading-relaxed text-gray-500 dark:text-gray-400" data-script-line={id}>{t('Usual pen:')} {usualPenText(profile.pen)}. {t('Lines:')} {lines.map(l => `${l.name}${l.approx ? ' ≈' : ''}`).join(', ')}. {t('Draw first:')} <span className="text-gray-800 dark:text-gray-200" lang={id}>{controlLetters(id).slice(0, 6).join(' ')}</span>. <button type="button" onClick={toggle} className={cn('underline text-brand-700 dark:text-brand-300 hover:no-underline', tall)}>{laid ? t('Remove the guides') : t('Lay these lines as guides')}</button></p>;
};

const DesignsPage = ({ project, apply, ready, pages, onPage }) => {
  const t = useT(); const [find, setFind] = useState(''); const [chosen, setChosen] = useState({}); const [busy, setBusy] = useState(null); const live = useRef(true); useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  const bare = useMemo(() => drawnBefore(drawnOf(project)), [project]); const groups = useMemo(() => designGroups(project), [project]); const main = mainScriptOf(project); const pen = useMemo(() => profileOf(main, kindOf(project, main)).pen, [project, main]);
  const on = project.design?.settings?.designs || NONE; const count = useMemo(() => designedCount(project), [project]); const active = designsCount(project);
  const all = useMemo(() => Object.fromEntries(Object.values(DESIGN_BY_ID).map(d => [d.id, chosen[d.id] || (on[d.id] ? cleanSettings(d, on[d.id], pen) : defaultsOf(d, pen))])), [chosen, on, pen]); const settingsOf = (d) => all[d.id]; const setSettings = (id, s) => setChosen(c => ({ ...c, [id]: cleanSettings(DESIGN_BY_ID[id], s, pen) }));
  const pageOf = (id) => pages.find(p => p.id === id);

  // Outline designs are worked out a few letters at a time, then put on the font in one step that can be undone.
  const inSteps = async (id, next, finish, label, done) => {
    setBusy({ id, part: 0 }); await new Promise(ok => setTimeout(ok, 30));
    try {
      const start = project; const d = drawnOf(next); const put = designMaker(d, designsOn(next)); const made = new Map(); const ids = d.glyphs.flatMap((g, i) => (i && !g.removed && (g.contours?.length || g.meta?.designed) ? [i] : []));
      for (let i = 0, step = 3; i < ids.length;) {
        const from = Date.now(); const part = ids.slice(i, i + step); const got = new Map(put(part)); part.forEach(k => made.set(k, got.get(k) || null)); i += part.length;
        const took = Date.now() - from; step = Math.max(1, Math.min(120, Math.round(step * (took < 20 ? 2 : took > 60 ? 0.5 : 1))));
        setBusy({ id, part: i / ids.length }); await new Promise(ok => setTimeout(ok)); if (!live.current) return;
      }
      // letters changed meanwhile are worked out again from what they are now
      runTool(apply, p => finish(p, new Map([...made].filter(([k]) => p.glyphs[k] === start.glyphs[k]))), label, done);
    } catch { toast.error(t('That design could not be made.'), { id: 'design' }); } finally { if (live.current) setBusy(null); }
  };
  const said = (r) => (r.changed ? toast.success(`${plural(r.changed, 'glyph')} changed`, { id: 'design' }) : toast(t('It is on, but there is nothing for it to change in the letters drawn so far.'), { id: 'design', duration: 6000 }));
  // designs that redraw outlines (the guided settings and the made forms change no letter)
  const outlineOn = Object.keys(on).some(id => ['outline', 'pen'].includes(DESIGN_BY_ID[id]?.how));
  // stroke ends are shaped before serifs are looked for: an end that is no longer flat gets no serif
  const endsHideSerifs = !!on.serifs && !!on.ends && on.ends.shape !== 'flat';
  const onUse = (d, s) => {
    if (d.how === 'guided') { runTool(apply, p => putDesign(p, d.id, s), `Design: ${d.name}`, () => { const n = guidesOfDesign(project, d.id, s).length; toast.success(n ? `Setting noted, ${plural(n, 'guide')} laid` : t('Setting noted.'), { id: 'design' }); }); return; }
    if (d.how === 'make') { runTool(apply, p => putDesign(p, d.id, s), `Design: ${d.name}`, r => (r.made ? toast.success(`${plural(r.made, 'form')} ready to draw`, { id: 'design' }) : toast(t('The font has none of those letters, or the forms are already there.'), { id: 'design' }))); return; }
    inSteps(d.id, noteDesign(project, d.id, s), (p, made) => putDesign(p, d.id, s, made), `Design: ${d.name}`, said);
  };
  const onDrop = (d) => {
    setChosen((c) => { const next = { ...c }; delete next[d.id]; return next; });
    if (d.how !== 'outline' && d.how !== 'pen') { runTool(apply, p => dropDesign(p, d.id), `As drawn: ${d.name}`, () => toast.success(t('Taken back.'), { id: 'design' })); return; }
    inSteps(d.id, noteDesign(project, d.id, null), (p, made) => dropDesign(p, d.id, made), `As drawn: ${d.name}`, r => toast.success(`${plural(r.changed, 'glyph')} as drawn`, { id: 'design' }));
  };
  const dropAll = () => { setChosen({}); let q = project; Object.keys(on).forEach((id) => { q = noteDesign(q, id, null); }); inSteps('all', q, (p, made) => dropAllDesigns(p, made), 'As drawn: every design', r => toast.success(`${plural(r.changed, 'glyph')} as drawn`, { id: 'design' })); };
  const again = () => inSteps('all', project, (p, made) => withDesigns(p, null, made), 'Designs put on again', said);

  const words = find.trim().toLowerCase().split(/\s+/).filter(Boolean); const hit = (d, g) => !words.length || words.every(w => `${d.name} ${d.about} ${scriptsOfDesign(d)} ${g.name} ${HOW[d.how] || ''}`.toLowerCase().includes(w));
  const shown = groups.map(g => ({ ...g, designs: g.designs.filter(d => hit(d, g) && (d.how !== 'link' || pageOf(d.page))) })).filter(g => g.designs.length);
  return (
    <div className="space-y-4" data-page="designs">
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative flex-1 min-w-[12rem] max-w-md"><Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" aria-hidden="true" /><input type="search" value={find} onChange={e => setFind(e.target.value)} placeholder={t('Find a design: serif, dots, loop, Arabic…')} aria-label={t('Find a design')} className={cn(fieldCls, tall, 'pl-8')} /></label>
        <span className="text-xs text-gray-600 dark:text-gray-400" role="status">{active ? `${plural(active, 'design')} on${outlineOn ? (count.shown ? ` · ${plural(count.shown, 'letter')} changed by them` : ` · ${t('no letter is changed by them yet')}`) : ''}` : t('No design is on: the font is as you drew it.')}</span>
        {active > 0 && <Button size="sm" variant="secondary" className={tall} disabled={!!busy} onClick={dropAll}><Undo2 size={13} /> {t('Everything as drawn')}</Button>}
        {busy?.id === 'all' && <span className="text-[11px] tabular-nums text-gray-500" role="status">{Math.round(busy.part * 100)}%</span>}
      </div>
      {endsHideSerifs && <p className="rounded-md border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-xs text-amber-900 dark:text-amber-200" data-ends-serifs>{t('Stroke ends and Serifs are both on. The ends are shaped first, and a stem that no longer ends flat gets no serif: use one of the two, or set Stroke ends to Flat.')}</p>}
      {count.stale > 0 && <div className="flex flex-wrap items-center gap-2 rounded-md border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-xs text-amber-900 dark:text-amber-200"><span className="flex-1 min-w-[12rem]">{plural(count.stale, 'letter')} {t('drawn on since the designs were put on: they show what you drew.')}</span><Button size="sm" variant="secondary" className={tall} disabled={!!busy} onClick={again}>{t('Put the designs on them')}</Button></div>}
      {shown.map(g => (
        <section key={g.id} aria-label={t(g.name)} data-group={g.id}>
          <div className="mb-2 flex flex-wrap items-baseline gap-x-3"><h2 className="text-sm font-semibold text-gray-900 dark:text-white">{t(g.name)}</h2>{g.script && <ScriptLine project={project} id={g.script} apply={apply} />}</div>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,340px),1fr))] gap-3">{g.designs.map(d => <DesignCard key={d.id} design={d} script={g.script} project={project} bare={bare} ready={ready} settings={settingsOf(d)} setSettings={setSettings} now={on[d.id]} busy={busy} onUse={onUse} onDrop={onDrop} onPage={onPage} pageName={pageOf(d.page)?.label || ''} />)}</div>
        </section>
      ))}
      {!shown.length && <p className="text-sm text-gray-600 dark:text-gray-400">{t('No design matches that. Try another word, or a script’s name.')}</p>}
      <p className="text-[11px] leading-relaxed text-gray-500 dark:text-gray-400">{t('Designs work on the letters you drew and keep your drawing: “As drawn” brings it back. A letter you draw on afterwards shows your drawing again. Letters built from other letters follow them.')}</p>
    </div>
  );
};
export default DesignsPage;
