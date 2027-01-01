// The conjunct builder. The letters a conjunct is made of stay on screen as large cards above the
// drawing; below, each letter is a coloured part to drag, resize, turn and cut. The conjunct is a
// real glyph with its rule, and is made again whenever one of its letters is redrawn.

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, PenTool, ImagePlus, FlipHorizontal2, FlipVertical2, Link2, Link2Off, Wand2, RotateCcw, Search, Equal, ChevronLeft, ChevronRight, ArrowLeftRight, Hand } from 'lucide-react';
import toast from 'react-hot-toast';
import { Button } from '../components/UIComponents';
import { cn, plural } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import { featureGaps } from '../fontlab/engine/gaps';
import { inPieces } from '../fontlab/engine/pieces';
import { afterPaint } from './useWorked';
import { charOf, verticalFrame } from '../fontlab/labUtils';
import { contoursToPath, exactBounds } from '../fontlab/engine/outline';
import { setMeta, sourceOf } from '../fontlab/engine/source';
import { COMMON_BANGLA_CONJUNCTS } from '../fontlab/engine/ligature';
import { clusterScriptsOf, clusterList, everydayClusters, testConjuncts } from '../fontlab/engine/conjuncts';
import { PRESETS, buildConjunct, composeConjunct, composing, conjunctGlyph, draftConjuncts, ensureConjunct, inShape, lettersOf, makeConjuncts, makingConjuncts, newConjunct, partOutline, readConjunct, resolveConjunct } from '../fontlab/engine/conjunctBuilder';
import { AS_BEFORE, setConjunctStyle, showsSign, whyNoSign } from '../fontlab/engine/conjunctStyle';
import { conjunctCounts, inTextOrder, perCent, shareOfFirst, shareWritten } from '../fontlab/engine/conjunctOrder';
import { conjunctsToMake, runTool } from './scriptTools';
import { cutAt } from './cutAt';
import NumberField from './NumberField';
import { GlyphThumb } from './FontTab';
import { Panel, IconBtn } from './ui';
import { fieldCls, labelCls } from './styles';

const COLORS = ['#2563eb', '#ea580c', '#059669', '#9333ea', '#db2777'];
const colorOf = (i) => COLORS[i % COLORS.length];
const isDrawn = (g) => !!(g?.contours?.length || g?.components?.length);
const HANDLES = [['nw', 0, 1], ['n', 0.5, 1], ['ne', 1, 1], ['e', 1, 0.5], ['se', 1, 0], ['s', 0.5, 0], ['sw', 0, 0], ['w', 0, 0.5]];
const r = Math.round;
/** A conjunct in each of the usual shapes, for the pictures to choose from. */
const waysOf = (p, conj) => PRESETS.map(pr => ({ ...inShape(p, conj, pr.id), join: false }));
const NOTHING = { outlines: [], made: null };
const NO_CROP = { t: 0, r: 0, b: 0, l: 0 };

/** How far the font is with the conjuncts of running text, and what the first of the list come to. */
const InText = ({ script, shaped }) => {
  const t = useT(); const c = conjunctCounts(script.id); const now = shaped.size ? shareWritten(script.id, x => shaped.get(x)?.status === 'ok') : null; const first = Math.min(50, c.order.length);
  return (
    <div data-in-text={script.id} className="px-2 pb-2 text-[11px] leading-snug text-gray-600 dark:text-gray-300 space-y-1">
      {now !== null && <><p className="font-medium text-gray-800 dark:text-gray-100">{t('This font joins {n}% of the conjuncts in running text', { n: perCent(now) })}</p>
        <span className="block h-1.5 rounded-full bg-gray-200 dark:bg-gray-700 overflow-hidden"><span className="block h-full bg-emerald-500" style={{ width: `${now * 100}%` }} /></span></>}
      <p>{t(script.id === 'Beng' ? 'Most needed first. With reph, ra-phala and ya-phala, the first {n} cover {k}%.' : 'Most needed first. With the reph, the first {n} cover {k}%.', { n: first, k: perCent(shareOfFirst(script.id, first)) })}</p>
      <p className="text-gray-500 dark:text-gray-400">{t('Counted in')} <a href={c.url} target="_blank" rel="noreferrer" className="underline">{c.source}</a>, {c.date.slice(0, 4)}, {c.licence}</p>
    </div>
  );
};

const ConjunctTab = ({ project, apply, buffer, text, setText, onOpenGlyph, onFiles }) => {
  const t = useT();
  const signGaps = useMemo(() => featureGaps(project).filter(g => g.sign), [project]);
  const frame = useMemo(() => verticalFrame(project), [project]);
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState(0); // the part being changed
  const [draft, setDraft] = useState(null); // the conjunct while a part is dragged
  const [lock, setLock] = useState(true);
  const [over, setOver] = useState(null);

  // ---- the list ------------------------------------------------------------
  const scripts = useMemo(() => clusterScriptsOf(project), [project]);
  const listed = useMemo(() => {
    const everyday = scripts.flatMap((sc) => { if (sc.id === 'Beng') return inTextOrder(sc.id, COMMON_BANGLA_CONJUNCTS.split(/\s+/)); const l = everydayClusters(sc.id); return l.length ? inTextOrder(sc.id, l) : clusterList(project, sc.id).slice(0, 200); });
    // (those the person made and nobody counted stand in front; the others keep their place in the order of running text)
    const there = new Set(everyday); const own = project.glyphs.filter(g => !g.removed && g.meta?.conjunct && !there.has(g.meta.conjunct.text)).map(g => g.meta.conjunct.text);
    return [...new Set([...own, ...everyday])];
  }, [project, scripts]);
  // how the font itself sets them, for fonts that came with their own conjuncts
  const [shaped, setShaped] = useState(() => new Map());
  // the script whose text was counted: that of the conjunct being worked on, else the first of the font
  const counted = [...new Set([...(text ? scripts.filter(sc => text.includes(String.fromCodePoint(sc.virama))) : []), ...scripts])].find(sc => conjunctCounts(sc.id));
  useEffect(() => {
    if (!buffer) return undefined;
    let live = true;
    const id = setTimeout(async () => {
      try {
        const hb = await (await import('../utils/hb')).getHarfBuzz();
        const res = testConjuncts(hb, buffer, project, [...new Set([...listed, ...scripts.flatMap(sc => conjunctCounts(sc.id)?.all.map(([x]) => x) || []), ...(text ? [text] : [])])]);
        if (live) setShaped(new Map(res.map(x => [x.text, x])));
      } catch { /* the list works from the font's rules alone */ }
    }, 300);
    return () => { live = false; clearTimeout(id); };
  }, [buffer, text, listed.join(' ')]); // eslint-disable-line react-hooks/exhaustive-deps
  const glyphFor = (tx) => {
    const own = conjunctGlyph(project, tx);
    if (own >= 0) return own;
    const seen = shaped.get(tx);
    return seen?.joined && seen.glyphs.length === 1 ? project.glyphs.findIndex(g => !g.removed && g.name === seen.glyphs[0]) : -1;
  };
  const drafts = useMemo(() => new Set(draftConjuncts(project).map(d => d.gid)), [project]);
  const typed = readConjunct(query);
  const shownList = typed ? listed.filter(tx => tx.includes(typed) || lettersOf(typed).every(ch => tx.includes(ch))) : listed;
  const canAdd = typed && lettersOf(typed).length > 1 && !listed.includes(typed);

  // ---- the conjunct --------------------------------------------------------
  const active = text || listed[0] || '';
  const gid = active ? glyphFor(active) : -1;
  const g = gid >= 0 ? project.glyphs[gid] : null;
  const saved = g?.meta?.conjunct || null;
  const fresh = useMemo(() => (active ? newConjunct(project, active) : null), [project, active]);
  const conj = draft || saved || fresh;
  // drawn by hand, or came with the font: shown as it is until the user asks to build it
  const byHand = !!g && isDrawn(g) && (!saved || saved.live === false);
  const solved = useMemo(() => (conj ? resolveConjunct(project, conj) : { items: [], missing: [] }), [project, conj]);
  // cutting and joining the letters takes a fifth of a second the first time: done in pieces when a conjunct is opened (what is
  // worked out is kept with the letters), and at once from then on, as a part is dragged
  const want = !!conj && !byHand && !solved.missing.length; const [readyFor, setReadyFor] = useState(null); const sure = readyFor === active; const wantRef = useRef(null);
  useEffect(() => { wantRef.current = want ? { conj, solved } : null; });
  useEffect(() => {
    if (sure || !want) return undefined; let off = false;
    afterPaint().then(() => (off || !wantRef.current ? null : inPieces(composing(project, [wantRef.current.conj, ...waysOf(project, wantRef.current.conj)], wantRef.current.solved.items), { stop: () => off }))).then(() => { if (!off) setReadyFor(active); });
    return () => { off = true; };
  }, [sure, want, active, project]);
  const now = useMemo(() => (sure && want ? { outlines: solved.items.map(it => partOutline(it)), made: composeConjunct(project, conj) } : null), [sure, want, project, conj, solved]);
  const [last, setLast] = useState(null); if (now && now !== last) setLast(now);
  const ways = useMemo(() => (sure && want ? waysOf(project, conj).map(x => composeConjunct(project, x)) : []), [sure, want, project, conj]);
  const { outlines, made } = now || (want && last) || NOTHING; // (until the new one is ready the one before it stays)
  const at = Math.min(picked, Math.max(0, solved.items.length - 1));
  const part = solved.items[at]?.part || null;
  useEffect(() => { setPicked(0); setDraft(null); }, [active]);
  const absent = active && !fresh ? lettersOf(active).filter(ch => !project.glyphs.some(x => !x.removed && x.unicodes.includes(ch.codePointAt(0)))) : [];

  const save = (next, label, opts) => {
    setDraft(null);
    let lack = null;
    apply((p) => {
      const res = ensureConjunct(p, active, shaped.get(active));
      lack = res.gid < 0 ? res.missing : null;
      return lack ? p : buildConjunct(res.project, res.gid, next);
    }, label, opts);
    setTimeout(() => { if (lack) toast.error(t('The font has no {n}. Add it first.', { n: lack.join(' ') })); }, 0);
  };
  /** The parts as they stand, ready to be placed by hand. (What was cut by itself says so in its crop, and goes on following the letter.) */
  const handParts = () => solved.items.map(it => ({ ...it.part, crop: { ...NO_CROP, ...it.part.crop } }));
  const patchPart = (patch, label) => { if (!part) return; save({ ...conj, live: true, auto: false, parts: handParts().map((q, i) => (i === at ? { ...q, ...patch } : q)) }, label); };
  const patchAll = (patch, label) => save({ ...conj, live: true, ...patch }, label);

  const drawByHand = () => { apply((p) => setMeta(p, [gid], { conjunct: { ...p.glyphs[gid].meta.conjunct, live: false } }), `Drawing ${active} by hand`); onOpenGlyph(gid); };
  /** Other masters where this one was drawn by hand, and so left alone. */
  const handIn = Object.entries(saved?.masters || {}).filter(([, m]) => m.hand).map(([n]) => n);
  const relink = () => patchAll({ masters: Object.fromEntries(Object.entries(conj.masters).filter(([, m]) => !m.hand)) }, `Built ${active} from its letters in ${handIn.join(', ')}`);

  const makeAll = async () => { let need; try { need = await conjunctsToMake(project, listed); } catch { toast.error(t('The font could not be tried out. Check the connection and try again.')); return; } const o = { shaped: need.shaped }; const made = await inPieces(makingConjuncts(project, need.texts, o)); runTool(apply, p => (p === project ? made : makeConjuncts(p, need.texts, o)), 'Made the conjuncts in the list', (res) => {
    if (!res.gids.length) { toast(t(res.missing.length ? 'Add these letters first: {n}' : 'Every conjunct in the list is there already.', { n: res.missing.join(' ') })); return; }
    toast.success(`${plural(res.gids.length, 'conjunct')} made.${res.waiting ? ` ${t(res.waiting === 1 ? '{n} fills in once its letters are drawn.' : '{n} fill in once their letters are drawn.', { n: res.waiting })}` : ''}`);
  }); };

  // ---- the canvas ----------------------------------------------------------
  const svgRef = useRef(null);
  const drag = useRef(null);
  const bounds = useMemo(() => outlines.map(exactBounds), [outlines]);
  const all = useMemo(() => exactBounds(outlines.flat()), [outlines]);
  const [held, setHeld] = useState(null); // the view stays put during a drag
  const fit = useMemo(() => {
    const b = all || { xMin: 0, xMax: project.upm * 0.7, yMin: 0, yMax: frame.top };
    const top = Math.max(frame.top, b.yMax) + project.upm * 0.12; const bottom = Math.min(frame.bottom, b.yMin) - project.upm * 0.06;
    const pad = project.upm * 0.35;
    return { x: b.xMin - pad, y: -top, w: b.xMax - b.xMin + 2 * pad, h: top - bottom };
  }, [all, frame, project.upm]);
  const vb = held || fit;
  const canvas = !byHand && !!made;
  const [px, setPx] = useState({ w: 600, h: 400 });
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(() => setPx({ w: el.clientWidth || 600, h: el.clientHeight || 400 }));
    ro.observe(el);
    // a finger on a part or a handle moves it, anywhere else it scrolls the page (Safari asks here, not in the style of the part)
    const hold = (e) => { if (e.target.closest?.('[data-hold]')) e.preventDefault(); };
    el.addEventListener('touchstart', hold, { passive: false });
    return () => { drag.current = null; ro.disconnect(); el.removeEventListener('touchstart', hold); };
  }, [canvas]);
  const unit = Math.max(vb.w / px.w, vb.h / px.h); // font units per pixel
  const toFont = (e) => { const m = svgRef.current.getScreenCTM().inverse(); const q = new DOMPoint(e.clientX, e.clientY).matrixTransform(m); return { x: q.x, y: -q.y }; };

  const begin = (e, kind, i, handle) => {
    if (e.button !== 0 || !now || drag.current) return; // (a palm or a second finger does not take the part that is being dragged)
    e.stopPropagation(); e.preventDefault();
    svgRef.current.setPointerCapture?.(e.pointerId);
    svgRef.current.focus?.();
    setPicked(i); setHeld(vb);
    drag.current = { id: e.pointerId, kind, i, handle, from: toFont(e), parts: handParts(), box: bounds[i], item: solved.items[i] };
  };
  const onMove = (e) => {
    const d = drag.current;
    if (d?.id !== e.pointerId) return;
    const q = toFont(e); const was = d.parts[d.i];
    let next;
    if (d.kind === 'move') {
      let dx = q.x - d.from.x; let dy = q.y - d.from.y;
      if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
      next = { ...was, x: r(was.x + dx), y: r(was.y + dy) };
    } else if (d.kind === 'turn') {
      let deg = ((Math.atan2(q.y - was.y, q.x - was.x) - Math.atan2(d.from.y - was.y, d.from.x - was.x)) * 180) / Math.PI;
      if (e.shiftKey) deg = Math.round(deg / 15) * 15;
      next = { ...was, rot: r((((was.rot || 0) + deg + 540) % 360) - 180) };
    } else {
      const [, hx, hy] = HANDLES.find(h => h[0] === d.handle);
      const b = d.box; const w = Math.max(1, b.xMax - b.xMin); const h = Math.max(1, b.yMax - b.yMin);
      let kx = hx === 0.5 ? 1 : (hx ? q.x - b.xMin : b.xMax - q.x) / w;
      let ky = hy === 0.5 ? 1 : (hy ? q.y - b.yMin : b.yMax - q.y) / h;
      const corner = hx !== 0.5 && hy !== 0.5;
      if ((corner && !e.shiftKey) || (was.rot || 0) % 180) { const k = corner ? Math.max(kx, ky) : hx === 0.5 ? ky : kx; kx = k; ky = k; }
      kx = Math.max(0.05, kx); ky = Math.max(0.05, ky);
      next = { ...was, sx: +(was.sx * kx).toFixed(4), sy: +(was.sy * ky).toFixed(4) };
      // the side across from the handle stays where it is
      const now = exactBounds(partOutline({ ...d.item, part: next }));
      if (now) next = { ...next, x: r(next.x + (hx ? b.xMin - now.xMin : b.xMax - now.xMax)), y: r(next.y + (hy ? b.yMin - now.yMin : b.yMax - now.yMax)) };
    }
    // (kept with the drag too: the pointer can be lifted before the last move is drawn)
    d.next = { ...conj, live: true, auto: false, parts: d.parts.map((x, i) => (i === d.i ? next : x)) }; setDraft(d.next);
  };
  const onUp = (e) => {
    const d = drag.current; if (d?.id !== e.pointerId) return; drag.current = null; setHeld(null);
    if (d.next) save(d.next, { move: 'Moved a part', turn: 'Turned a part', size: 'Resized a part' }[d.kind]);
  };
  const onKey = (e) => {
    const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
    if (!by || !part || byHand) return;
    e.preventDefault(); e.stopPropagation();
    const k = e.shiftKey ? 10 : 1;
    patchPart({ x: part.x + by[0] * k, y: part.y + by[1] * k }, 'Nudged a part');
  };

  useEffect(() => { if (!text && active) setText(active); }, [text, active]); // eslint-disable-line react-hooks/exhaustive-deps
  const step = (d) => { const i = listed.indexOf(active); const n = listed[i < 0 ? (d > 0 ? 0 : listed.length - 1) : (i + d + listed.length) % listed.length]; if (n) setText(n); };
  const headline = sourceOf(project).settings?.headline;
  const lines = [[0, 'Baseline'], ...(headline ? [[headline, 'Headline']] : []), [project.hhea.ascender, 'Ascender'], [project.hhea.descender, 'Descender']];
  const names = useMemo(() => project.glyphs.filter(x => !x.removed).map(x => x.name), [project]);

  if (!scripts.length && !listed.length && !text) {
    return <p className="h-full flex items-center justify-center p-8 text-center text-sm text-gray-500 dark:text-gray-400">{t('This font has no letters that join through a virama, so it needs no conjuncts.')}</p>;
  }

  const signWhy = whyNoSign(project, gid);
  /** One letter of the conjunct, always in sight. */
  const card = (it, i) => {
    const gl = it.gid !== null ? project.glyphs[it.gid] : null;
    const name = gl ? charOf(gl) || gl.name : it.part.glyph;
    const on = i === at && !byHand;
    return (
      <div key={i} className={cn('relative flex flex-col w-40 rounded-xl border-2 bg-white dark:bg-gray-900 overflow-hidden', over === i ? 'ring-4 ring-brand-300' : '')} style={{ borderColor: on ? colorOf(i) : undefined }}
        onDragOver={(e) => { if (gl && [...(e.dataTransfer?.items || [])].some(x => x.kind === 'file')) { e.preventDefault(); e.stopPropagation(); setOver(i); } }}
        onDragLeave={() => setOver(null)}
        onDrop={(e) => { const f = [...(e.dataTransfer?.files || [])].filter(x => /^image\//.test(x.type)); setOver(null); if (f.length && gl) { e.preventDefault(); e.stopPropagation(); onFiles(f.slice(0, 1), it.gid); } }}>
        <button type="button" disabled={byHand} onClick={() => setPicked(i)} aria-pressed={byHand ? undefined : on} aria-label={name} title={byHand ? t('This conjunct is drawn by hand, so its parts have no settings') : t('Change this part')} className="h-24 flex items-center justify-center p-1.5" style={{ color: colorOf(i) }}>
          {gl && isDrawn(gl) ? <GlyphThumb project={project} gid={it.gid} frame={frame} className="w-full h-full" /> : <span className="text-5xl opacity-25">{name}</span>}
        </button>
        <div className="flex items-center gap-0.5 px-1.5 h-8 border-t border-gray-100 dark:border-gray-800 bg-gray-50 dark:bg-gray-950/50">
          <span className="flex-1 min-w-0 truncate text-xs font-medium text-gray-700 dark:text-gray-200">{name}{gl && !isDrawn(gl) && <span className="ml-1 text-amber-700 dark:text-amber-400 font-normal">{t('not drawn')}</span>}</span>
          <IconBtn icon={PenTool} label="Draw this letter" disabled={!gl} onClick={() => onOpenGlyph(it.gid)} className="w-7 h-7" size={14} />
          <IconBtn icon={ImagePlus} label="Upload a picture of this letter" disabled={!gl} onClick={() => onFiles(null, it.gid)} className="w-7 h-7" size={14} />
        </div>
      </div>
    );
  };

  return (
    <div className="touch-40 h-full flex min-h-0 max-md:flex-wrap max-md:content-start max-md:overflow-y-auto">
      {/* the conjuncts */}
      <aside className="w-[200px] shrink-0 flex flex-col border-r border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900 max-md:w-full max-md:border-r-0 max-md:border-b" aria-label={t('Conjuncts')}>
        <div className="p-2 space-y-1.5">
          <div className="relative">
            <Search size={13} className="absolute left-2 top-1/2 -translate-y-1/2 text-gray-500 dark:text-gray-400" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && typed) { setText(canAdd || listed.includes(typed) ? typed : shownList[0] || typed); setQuery(''); } }}
              placeholder={t('Find or add: ক ত')} aria-label={t('Find or add a conjunct')} className={cn(fieldCls, 'pl-7 py-1.5 text-sm')} />
          </div>
          {canAdd && <button type="button" onClick={() => { setText(typed); setQuery(''); }} className="w-full flex items-center gap-1.5 px-2 py-1.5 rounded-md bg-brand-600 text-white text-xs font-medium"><Plus size={13} /> {t('Build {n}', { n: typed })}</button>}
          {/* (what is built here acts in text only once the sign it is typed with is drawn: gaps.js) */}
          {signGaps.map(g => (
            <p key={g.id} data-gap={g.id} role="status" className="rounded-md border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 px-2 py-1.5 text-[11px] leading-snug text-amber-900 dark:text-amber-200">
              {g.what}: {g.why}. {g.draw.length > 0 && <button type="button" className="underline font-medium" onClick={() => onOpenGlyph(g.draw[0])}>Draw {g.sign}</button>}
            </p>
          ))}
        </div>
        {counted && !query && <InText script={counted} shaped={shaped} />}
        <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar grid grid-cols-3 content-start max-md:flex max-md:flex-none max-md:overflow-x-auto max-md:overflow-y-hidden">
          {shownList.slice(0, 400).map((tx) => {
            const id = glyphFor(tx); const gl = id >= 0 ? project.glyphs[id] : null; const drawn = isDrawn(gl); const rough = drawn && drafts.has(id);
            const on = tx === active; const seen = shaped.get(tx); const byForms = !gl && seen?.status === 'ok' && seen.glyphs.length > 1; const how = byForms ? t('In the font, from the forms of its letters') : rough ? t('In the font as a draft, better drawn by hand') : drawn ? t('In the font') : gl ? t('Waiting for its letters') : t('Not made yet');
            return (
              <button key={tx} type="button" onClick={() => setText(tx)} aria-pressed={on} aria-label={`${tx}: ${how}`} title={how}
                className={cn('relative h-14 max-md:w-14 max-md:shrink-0 flex items-center justify-center border-r border-b border-gray-200 dark:border-gray-800', on ? 'bg-brand-600 text-white dark:bg-brand-600' : 'bg-white dark:bg-gray-950 hover:bg-brand-50 dark:hover:bg-gray-800 text-gray-900 dark:text-gray-100')}>
                {drawn ? <GlyphThumb project={project} gid={id} frame={frame} className="w-11 h-11" /> : <span className={cn('text-lg', on ? 'text-white/80' : 'text-gray-500 dark:text-gray-400')}>{tx}</span>}
                <span className={cn('absolute top-1 right-1 w-1.5 h-1.5 rounded-full', byForms || (drawn && !rough) ? 'bg-emerald-500' : gl ? 'bg-amber-400' : 'bg-gray-300 dark:bg-gray-700')} />
              </button>
            );
          })}
        </div>
        <div className="p-2 border-t border-gray-200 dark:border-gray-800">
          <Button size="sm" onClick={makeAll} className="w-full"><Wand2 size={14} /> {t('Make them all')}</Button>
        </div>
      </aside>

      <div className="flex-1 min-w-0 flex flex-col max-md:basis-full max-md:h-[460px]">
        {/* the letters it is made of */}
        <div className="flex items-center gap-2 px-3 py-2.5 overflow-x-auto border-b border-gray-200 dark:border-gray-800 bg-gray-50/70 dark:bg-gray-900/60">
          <IconBtn icon={ChevronLeft} label="Previous conjunct" onClick={() => step(-1)} />
          {solved.items.map((it, i) => <React.Fragment key={i}>{i > 0 && <Plus size={18} className="shrink-0 text-gray-500 dark:text-gray-400" />}<div className="shrink-0">{card(it, i)}</div></React.Fragment>)}
          {!!solved.items.length && <Equal size={18} className="shrink-0 text-gray-500 dark:text-gray-400" />}
          <div className="shrink-0 w-32 h-32 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 flex flex-col items-center justify-center text-gray-900 dark:text-gray-100">
            <span className="flex-1 min-h-0 flex items-center p-1">{g && isDrawn(g) ? <GlyphThumb project={project} gid={gid} frame={frame} className="w-24 h-24" /> : <span className="text-4xl text-gray-300 dark:text-gray-700">{active}</span>}</span>
            <span className="text-[11px] text-gray-500 dark:text-gray-400 pb-1">{active}</span>
          </div>
          <IconBtn icon={ChevronRight} label="Next conjunct" onClick={() => step(1)} />
        </div>

        <div className="relative flex-1 min-h-0 bg-white dark:bg-gray-950">
          {absent.length > 0 && <p className="absolute inset-0 flex items-center justify-center text-sm text-gray-500 dark:text-gray-400">{t('The font has no {n}. Add it first.', { n: absent.join(' ') })}</p>}
          {!absent.length && !byHand && solved.missing.length > 0 && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-6 text-center">
              <p className="text-base font-medium text-gray-800 dark:text-gray-100">{t('Draw its letters first')}</p>
              <p className="text-sm text-gray-500 dark:text-gray-400 max-w-md">{t('Draw each letter above or upload its picture; the conjunct then builds itself from them.')}</p>
              {!g && fresh && <Button size="sm" variant="secondary" onClick={() => save(fresh, `Added ${active}`)}><Plus size={14} /> {t('Add it now, fill it in later')}</Button>}
            </div>
          )}
          {byHand && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 p-6">
              <GlyphThumb project={project} gid={gid} frame={frame} className="h-1/2 max-w-full text-gray-900 dark:text-gray-100" />
              <p className="text-sm text-gray-500 dark:text-gray-400 text-center">{t('This conjunct is drawn by hand, so it does not follow its letters.')}</p>
              <div className="flex flex-wrap justify-center gap-2">
                <Button size="sm" variant="secondary" onClick={() => onOpenGlyph(gid)}><PenTool size={14} /> {t('Change the drawing')}</Button>
                {fresh && !solved.missing.length && <Button size="sm" onClick={() => save({ ...(saved || fresh), live: true }, `Built ${active} from its letters`)}><Wand2 size={14} /> {t('Build it from its letters')}</Button>}
              </div>
            </div>
          )}
          {canvas && (
            <>
              <svg ref={svgRef} tabIndex={0} viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`} className="w-full h-full block touch-pan-y select-none focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-500" onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onKeyDown={onKey} aria-label={t('The conjunct: drag its parts')}>
                {lines.map(([y, label]) => (
                  <g key={label}>
                    <line x1={vb.x - 5000} x2={vb.x + vb.w + 5000} y1={-y} y2={-y} className={label === 'Headline' ? 'stroke-amber-400' : 'stroke-gray-200 dark:stroke-gray-800'} strokeWidth={unit} strokeDasharray={y ? `${4 * unit} ${4 * unit}` : undefined} />
                    <text x={vb.x + 6 * unit} y={-y - 3 * unit} fontSize={10 * unit} className="fill-gray-500 dark:fill-gray-400">{t(label)}</text>
                  </g>
                ))}
                {all && [all.xMin - made.lsb, all.xMin - made.lsb + made.advance].map((x, i) => <line key={i} x1={x} x2={x} y1={-frame.top} y2={-frame.bottom} className="stroke-brand-400" strokeWidth={unit} />)}
                {outlines.map((cs, i) => (
                  <path key={i} d={contoursToPath(cs, 1)} transform="scale(1,-1)" fill={colorOf(i)} fillOpacity={i === at ? 0.75 : 0.5} stroke={colorOf(i)} strokeWidth={unit} data-hold="" style={{ cursor: 'move', touchAction: 'none' }} onPointerDown={(e) => begin(e, 'move', i)} />
                ))}
                {bounds[at] && (() => {
                  const b = bounds[at]; const cx = (b.xMin + b.xMax) / 2; const turned = (part.rot || 0) % 180 !== 0;
                  return (
                    <g stroke={colorOf(at)} strokeWidth={1.3 * unit}>
                      <rect x={b.xMin} y={-b.yMax} width={b.xMax - b.xMin} height={b.yMax - b.yMin} fill="none" strokeDasharray={`${3 * unit} ${3 * unit}`} pointerEvents="none" />
                      <line x1={cx} x2={cx} y1={-b.yMax} y2={-b.yMax - 22 * unit} />
                      <circle cx={cx} cy={-b.yMax - 24 * unit} r={5.5 * unit} fill="#fff" data-hold="" style={{ cursor: 'grab', touchAction: 'none' }} onPointerDown={(e) => begin(e, 'turn', at)}><title>{t('Turn (Shift for 15° steps)')}</title></circle>
                      {HANDLES.filter(h => !turned || h[0].length === 2).map(([id, hx, hy]) => (
                        <rect key={id} x={b.xMin + (b.xMax - b.xMin) * hx - 5 * unit} y={-(b.yMin + (b.yMax - b.yMin) * hy) - 5 * unit} width={10 * unit} height={10 * unit} fill="#fff" data-hold="" style={{ touchAction: 'none', cursor: { n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize', ne: 'nesw-resize', sw: 'nesw-resize', nw: 'nwse-resize', se: 'nwse-resize' }[id] }} onPointerDown={(e) => begin(e, 'size', at, id)} />
                      ))}
                    </g>
                  );
                })()}
              </svg>
              <p className="absolute left-1/2 -translate-x-1/2 bottom-2 flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-gray-900/75 text-white text-[11px] pointer-events-none whitespace-nowrap max-lg:hidden"><Hand size={12} /> {t('Drag a part to move it, its corners to resize it, the round handle to turn it. Arrow keys nudge.')}</p>
              {!saved && <Button size="sm" onClick={() => save(fresh, `Built ${active}`)} className="absolute top-3 right-3 shadow"><Plus size={14} /> {t('Add {n} to the font', { n: active })}</Button>}
            </>
          )}
        </div>
      </div>

      {/* how it is put together: only for one that is built from its letters */}
      {!byHand && conj && !solved.missing.length && <aside className="w-[270px] shrink-0 border-l border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 overflow-y-auto custom-scrollbar max-md:w-full max-md:border-l-0 max-md:border-t" aria-label={t('Conjunct settings')}>
          <>
            {drafts.has(gid) && (
              <div className="m-3 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-2.5 text-xs text-gray-700 dark:text-gray-200 space-y-2" role="note">
                <p>{t('A draft, better drawn by hand: this conjunct has a shape of its own that letters put together do not give.')}</p>
                <div className="flex flex-wrap gap-1.5">
                  <Button size="xs" variant="secondary" onClick={drawByHand}><PenTool size={12} /> {t('Draw it by hand')}</Button>
                  <Button size="xs" variant="secondary" onClick={() => patchAll({ ok: true }, `Kept ${active} as it is`)}>{t('It is right like this')}</Button>
                </div>
              </div>
            )}
            <Panel id="cj-shape" title="Shape">
              <div className="grid grid-cols-3 gap-1.5">
                {PRESETS.map((pr, k) => {
                  const on = conj.auto !== false && conj.preset === pr.id;
                  const res = ways[k];
                  const b = res && exactBounds(res.contours);
                  return (
                    <button key={pr.id} type="button" onClick={() => patchAll({ auto: true, preset: pr.id }, `Shape: ${pr.label}`)} aria-pressed={on} title={t(pr.label)}
                      className={cn('rounded-lg border p-1 text-gray-800 dark:text-gray-100', on ? 'border-brand-500 ring-2 ring-brand-500/25' : 'border-gray-200 dark:border-gray-700 hover:border-brand-300')}>
                      {b && <svg viewBox={`${b.xMin} ${-b.yMax} ${Math.max(1, b.xMax - b.xMin)} ${Math.max(1, b.yMax - b.yMin)}`} className="w-full h-11"><path d={contoursToPath(res.contours, 0)} transform="scale(1,-1)" fill="currentColor" /></svg>}{!b && !sure && <span className="block h-11" />}
                      <span className="block mt-0.5 text-[11px] leading-tight text-gray-500 dark:text-gray-400">{t(pr.label)}</span>
                    </button>
                  );
                })}
              </div>
              <label className={cn('mt-2 flex items-center gap-2 min-h-8 [@media(pointer:coarse)]:min-h-10 text-xs text-gray-700 dark:text-gray-200', signWhy && 'opacity-60')} title={signWhy ? t(signWhy === 'fixed' ? 'Reph and the small signs of ra and ya stay in their places' : 'Only for a conjunct that is in the font by a rule of its own') : undefined}><input type="checkbox" disabled={!!signWhy} checked={showsSign(project.glyphs[gid])} onChange={(e) => { const on = e.target.checked; apply(p => setConjunctStyle(p, on ? 'visible' : AS_BEFORE, [gid]).project, on ? `${active} is written with its sign` : `${active} is one shape again`); }} className="rounded text-brand-600 accent-brand-600" /> Write it as separate letters with the sign to be seen</label>
            </Panel>
            <Panel id="cj-part" title="Part" actions={<IconBtn icon={lock ? Link2 : Link2Off} label={lock ? 'Keep proportions: on' : 'Keep proportions: off'} active={lock} onClick={() => setLock(l => !l)} className="w-6 h-6" size={13} />}>
              <div className="flex gap-1 mb-2">
                {solved.items.map((it, i) => <button key={i} type="button" onClick={() => setPicked(i)} aria-pressed={i === at} className={cn('flex-1 h-8 rounded-md border-2 text-base', i === at ? '' : 'border-transparent bg-gray-100 dark:bg-gray-800')} style={{ color: colorOf(i), borderColor: i === at ? colorOf(i) : undefined }}>{charOf(project.glyphs[it.gid]) || i + 1}</button>)}
              </div>
              {part && (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-2 gap-2">
                    <NumberField label="Width %" value={part.sx * 100} min={5} max={400} onChange={(v) => patchPart(lock ? { sx: v / 100, sy: part.sy * (v / 100 / part.sx) } : { sx: v / 100 }, 'Resized a part')} />
                    <NumberField label="Height %" value={part.sy * 100} min={5} max={400} onChange={(v) => patchPart(lock ? { sy: v / 100, sx: part.sx * (v / 100 / part.sy) } : { sy: v / 100 }, 'Resized a part')} />
                    <NumberField label="X" value={part.x} onChange={(v) => patchPart({ x: v }, 'Moved a part')} />
                    <NumberField label="Y" value={part.y} onChange={(v) => patchPart({ y: v }, 'Moved a part')} />
                    <NumberField label="Turn" suffix="°" value={part.rot || 0} min={-180} max={180} onChange={(v) => patchPart({ rot: v }, 'Turned a part')} />
                    <div className="flex items-end gap-1">
                      <IconBtn icon={FlipHorizontal2} label="Flip across" active={part.flipX} onClick={() => patchPart({ flipX: !part.flipX }, 'Flipped a part')} />
                      <IconBtn icon={FlipVertical2} label="Flip up and down" active={part.flipY} onClick={() => patchPart({ flipY: !part.flipY }, 'Flipped a part')} />
                    </div>
                  </div>
                  <div>
                    <span className={labelCls}>{t('Cut away')}</span>
                    {[['t', 'Top'], ['b', 'Bottom'], ['l', 'Left'], ['r', 'Right']].map(([k, label]) => (
                      <label key={k} className="flex items-center gap-2 text-[11px] text-gray-500 dark:text-gray-400 h-6"><span className="w-12">{t(label)}</span>
                        <input type="range" min={0} max={80} value={r((part.crop?.[k] || 0) * 100)} onChange={(e) => setDraft({ ...conj, live: true, auto: false, parts: handParts().map((q, i) => (i === at ? { ...q, crop: { ...q.crop, [k]: cutAt(q.crop, k, Number(e.target.value)), ...((k === 't' || k === 'r') && { auto: undefined }) } } : q)) })}
                          onPointerUp={() => { if (draft) save(draft, 'Cut a part'); }} onKeyUp={() => { if (draft) save(draft, 'Cut a part'); }} onBlur={() => { if (draft) save(draft, 'Cut a part'); }} className="flex-1 accent-brand-600" />
                        <span className="w-8 text-right tabular-nums">{r((part.crop?.[k] || 0) * 100)}%</span></label>
                    ))}
                  </div>
                  <label className="block"><span className={labelCls}>{t('Glyph used for this part')}</span>
                    <input key={`${active}${at}${part.glyph}`} list="cj-glyphs" defaultValue={part.glyph} onBlur={(e) => { const n = e.target.value.trim(); if (n === part.glyph) return; if (!names.includes(n)) { toast.error(t('No glyph is called {n}.', { n })); e.target.value = part.glyph; return; } patchAll({ parts: conj.parts.map((q, i) => (i === at ? { ...q, glyph: n } : q)) }, 'Changed a part'); }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} className={cn(fieldCls, 'mt-0.5')} />
                    <datalist id="cj-glyphs">{names.slice(0, 3000).map(n => <option key={n} value={n} />)}</datalist></label>
                  {solved.items.length > 1 && <button type="button" onClick={() => { const ps = conj.auto === false ? handParts() : conj.parts.slice(); const j = (at + 1) % ps.length; [ps[at], ps[j]] = [ps[j], ps[at]]; patchAll({ parts: ps }, 'Swapped the parts'); }} className="flex items-center gap-1.5 text-xs text-brand-700 dark:text-brand-300 hover:underline"><ArrowLeftRight size={13} /> {t('Swap the parts')}</button>}
                </div>
              )}
            </Panel>
            <Panel id="cj-glyph" title="Conjunct">
              <div className="space-y-2.5">
                {made && (
                  <div className="grid grid-cols-2 gap-2">
                    <NumberField label="Left side" value={made.lsb} onChange={(v) => patchAll({ lsb: v }, 'Side bearing')} />
                    <NumberField label="Right side" value={made.rsb} onChange={(v) => patchAll({ rsb: v }, 'Side bearing')} />
                  </div>
                )}
                <label className="flex items-center gap-2 text-xs text-gray-700 dark:text-gray-200"><input type="checkbox" checked={conj.join !== false} onChange={(e) => patchAll({ join: e.target.checked }, 'Joining the parts')} className="rounded accent-brand-600" />{t('Join the parts into one shape')}</label>
                <label className="flex items-center gap-2 text-xs text-gray-700 dark:text-gray-200" title={t('A letter made smaller also gets thinner strokes; this thickens them again')}><input type="checkbox" checked={!!conj.weight} onChange={(e) => patchAll({ weight: e.target.checked }, 'Stroke thickness')} className="rounded accent-brand-600" />{t('Keep the strokes as thick as the letters’')}</label>
                <p className="flex items-start gap-1.5 text-[11px] text-gray-500 dark:text-gray-400"><Link2 size={13} className="shrink-0 mt-px" /> {t('Follows its letters: redraw one and this conjunct is made again.')}</p>
                {handIn.length > 0 && <p className="text-[11px] text-gray-500 dark:text-gray-400">{t('Drawn by hand in {n}, where it stays as it is.', { n: handIn.join(', ') })} <button type="button" onClick={relink} className="text-brand-700 dark:text-brand-300 hover:underline">{t('Build it from its letters there too')}</button></p>}
                <div className="flex flex-wrap gap-1.5">
                  <Button size="xs" variant="secondary" onClick={() => patchAll({ auto: true, preset: fresh?.preset || 'stack', lsb: null, rsb: null, parts: fresh?.parts || conj.parts }, 'Reset the conjunct')}><RotateCcw size={12} /> {t('Start over')}</Button>
                  {g && isDrawn(g) && <Button size="xs" variant="secondary" onClick={drawByHand}><PenTool size={12} /> {t('Draw it by hand')}</Button>}
                </div>
              </div>
            </Panel>
          </>
      </aside>}
    </div>
  );
};

export default ConjunctTab;
