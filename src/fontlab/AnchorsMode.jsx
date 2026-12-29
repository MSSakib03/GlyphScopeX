import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { Plus, Trash2, X, Copy, RotateCcw, Anchor, Download, Wand2 } from 'lucide-react';
import { Button, Segmented } from '../components/UIComponents';
import { cn, plural } from '../utils/utils';
import { inkBounds, glyphBounds } from './engine/project';
import { buildAnchorLookups, newAnchorClass, addAnchorClass, removeAnchorClass, renameAnchorClass, setAnchors, spreadAnchor, autoPlaceAnchors, letGoOfPoint, readFontAnchors, fontPlacement, anchorsFromFont, scriptMarksAndBases } from './engine/anchors';
import { scriptOf, SCRIPT_BY_ID, mainScriptOf } from './engine/scripts';
import { useLater, useSlices, useWindow } from '../studio/windowed';
import { charOf, glyphPath, verticalFrame, fieldCls, labelCls, panelCls, namesFrom } from './labUtils';

const chipCls = 'inline-flex items-center gap-1 pl-2 pr-1 py-0.5 min-h-6 rounded-full text-xs border transition-colors';
const label = (project, name) => { const g = project.glyphs.find(x => x.name === name); return (g && charOf(g)) || name; };
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
/** A function that stays the same one and always does what the newest drawing of the page says. */
const useEvent = (fn) => { const now = useRef(fn); useEffect(() => { now.current = fn; }); return useCallback((...a) => now.current(...a), []); };

/** Names typed or pasted into a field, added to a group with a click or Enter. */
const AddField = ({ project, placeholder, onAdd, ariaLabel }) => {
  const [text, setText] = useState('');
  const parsed = namesFrom(project, text);
  const go = () => {
    if (!parsed.names.length) return;
    if (parsed.missing.length) { toast.error(`Not in the font: ${parsed.missing.join(' ')}`); return; }
    onAdd([...new Set(parsed.names)]); setText('');
  };
  return (
    <div className="flex gap-1.5">
      <input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') go(); }} placeholder={placeholder} aria-label={ariaLabel} className={cn(fieldCls, 'text-sm')} />
      <Button size="sm" variant="secondary" onClick={go} disabled={!parsed.names.length}><Plus size={14} /> Add</Button>
    </div>
  );
};

/**
 * The marks or the letters of a group as chips. A group of a whole script has hundreds: the first sixty are drawn (and the
 * one in hand), the others when they are asked for, a slice at a time, so the page answers while they come.
 */
const Chips = memo(({ list, current, labels, family, onPick, onDrop }) => {
  const [all, setAll] = useState(false); const FIRST = 60;
  const n = useSlices(all ? list.length : Math.min(list.length, FIRST), FIRST); const far = !all && list.indexOf(current) >= n ? current : null;
  return (
    <div className="flex flex-wrap gap-1 max-h-32 overflow-y-auto custom-scrollbar">
      {[...list.slice(0, n), ...(far ? [far] : [])].map(name => (
        <span key={name} className={cn(chipCls, name === current ? 'border-brand-500 bg-brand-50 dark:bg-brand-500/15' : 'border-gray-200 dark:border-gray-700')}>
          <button type="button" onClick={() => onPick(name)} aria-pressed={name === current} className="min-w-6 text-center text-sm leading-6 text-gray-800 dark:text-gray-100" style={family ? { fontFamily: `"${family}", sans-serif` } : undefined} title={name}>{labels.get(name) || name}</button>
          <button type="button" onClick={() => onDrop(name)} aria-label={`Take ${name} out of the group`} className="w-6 h-6 inline-flex items-center justify-center rounded-full text-gray-500 dark:text-gray-400 hover:text-red-600 dark:hover:text-red-400"><X size={12} /></button>
        </span>
      ))}
      {n < list.length && (all
        ? <span className="self-center text-[11px] text-gray-500 dark:text-gray-400" role="status">{`${(list.length - n).toLocaleString()} more…`}</span>
        : <button type="button" onClick={() => setAll(true)} className="self-center px-2 h-8 [@media(pointer:coarse)]:h-10 rounded-full text-[11px] font-medium text-brand-700 dark:text-brand-300 hover:bg-brand-50 dark:hover:bg-gray-800">{`Show all ${list.length.toLocaleString()}`}</button>)}
    </div>
  );
});
Chips.displayName = 'Chips';

const TILE = 62; const GAP = 6; // a tile: the drawing (56), its padding and border; and the room between two
/**
 * The mark on every letter of the group, as small drawings to pick from. Only the rows in view are drawn: a group of
 * five hundred letters costs what twenty do.
 */
const Tile = memo(({ name, on, box, letter, mark, at, onPick }) => (
  <button type="button" onClick={() => onPick(name)} aria-pressed={on} title={name} aria-label={name}
    className={cn('rounded-lg border p-0.5 bg-white dark:bg-gray-900', on ? 'border-brand-500 ring-2 ring-brand-500/30' : 'border-gray-200 dark:border-gray-800 hover:border-brand-400')}>
    <svg viewBox={box} className="block w-full h-14" aria-hidden="true">
      <path d={letter} transform="scale(1 -1)" className="fill-gray-900 dark:fill-gray-100" />
      <path d={mark} transform={at} className="fill-brand-600 dark:fill-brand-400" />
    </svg>
  </button>
));
Tile.displayName = 'Tile';
const EveryLetter = memo(({ project, names, gidOf, bases, markAt, mGid, mBox, top, bottom, base, onPick }) => {
  const [el, setEl] = useState(null); const [width, setWidth] = useState(0);
  const cols = Math.max(1, Math.floor((width + GAP) / (TILE + GAP))); const rows = Math.ceil(names.length / cols);
  const { box, onScroll, show, from, to, before, after } = useWindow(rows, TILE + GAP, { over: 2 });
  useEffect(() => { if (!el) return undefined; const read = () => setWidth(el.clientWidth); const first = requestAnimationFrame(read); const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(read); ro?.observe(el); return () => { cancelAnimationFrame(first); ro?.disconnect(); }; }, [el]);
  // the letter in hand is in view, also when it was picked among the chips
  const at = names.indexOf(base); const row = at < 0 || !width ? -1 : Math.floor(at / cols);
  useEffect(() => { if (row >= 0) show(row); }, [row, show]);
  const drawn = useSlices((to - from) * cols, 2 * cols); // (two rows at once, the others of the rows in view right after)
  const mark = glyphPath(project, mGid); const ref = useCallback((node) => { setEl(node); box(node); }, [box]); // (one function, or the box would be let go and taken again at every drawing)
  return (
    <div ref={ref} onScroll={onScroll} className="mt-1 max-h-60 overflow-y-auto custom-scrollbar" data-every-letter>
      {width > 0 && <>
        <div style={{ height: before }} />
        <div className="grid" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gap: GAP }}>
          {names.slice(from * cols, to * cols).map((b, k) => {
            const g = gidOf.get(b); if (g === undefined || k >= drawn) return <span key={b} style={{ height: TILE }} />;
            const o = sub(bases[b], markAt); const bb = glyphBounds(project, g);
            const l = Math.min(0, bb?.xMin ?? 0, o[0] + (mBox?.xMin ?? 0)) - 40; const r = Math.max(project.glyphs[g].advance, bb?.xMax ?? 0, o[0] + (mBox?.xMax ?? 0)) + 40;
            return <Tile key={b} name={b} on={b === base} box={`${l} ${-top} ${r - l} ${top - bottom}`} letter={glyphPath(project, g)} mark={mark} at={`translate(${o[0]} ${-o[1]}) scale(1 -1)`} onPick={onPick} />;
          })}
        </div>
        <div style={{ height: Math.max(0, after - GAP) }} />
      </>}
    </div>
  );
});
EveryLetter.displayName = 'EveryLetter';

/**
 * The Marks view: where marks (কার-চিহ্ন, chandrabindu, hasanta, accents) sit on each letter.
 * Marks and letters go in groups; in a group every mark has one point and every letter one
 * point, and a mark is drawn with its point on the letter's. Dragging the mark moves the
 * letter's point.
 */
/** `start`: the letter and mark to open with, { base, mark } by glyph name. */
const AnchorsBody = ({ project, apply, family, start = null }) => {
  const classes = useMemo(() => project.anchors || [], [project.anchors]);
  const [classId, setClassId] = useState(() => (start && classes.findLast(c => c.marks?.[start.mark] && c.bases?.[start.base])?.id) || null);
  const cls = classes.find(c => c.id === classId) || classes[0] || null;
  const gidOf = useMemo(() => { const m = new Map(); project.glyphs.forEach((g, i) => { if (!g.removed && !m.has(g.name)) m.set(g.name, i); }); return m; }, [project.glyphs]);
  // a group keeps the points of deleted glyphs (they may come back); only what is there can be shown
  const inFont = (points) => Object.keys(points).filter(n => gidOf.has(n));
  const markNames = cls ? inFont(cls.marks) : [];
  const baseNames = cls ? inFont(cls.bases) : [];
  const [markSel, setMarkSel] = useState(start?.mark || null);
  const [baseSel, setBaseSel] = useState(start?.base || null);
  const mark = markNames.includes(markSel) ? markSel : markNames[0] || null;
  const base = baseNames.includes(baseSel) ? baseSel : baseNames[0] || null;
  const [newKind, setNewKind] = useState('base');
  const [sample, setSample] = useState('');

  const fontAnchors = useMemo(() => { try { return readFontAnchors(project.raw.GPOS); } catch { return []; } /* a damaged table has none */ }, [project.raw.GPOS]);
  const fontGroups = fontAnchors.length;
  // (what is wrong with a group is known from the groups alone: the font's other rules are not built for it)
  const anchorProblems = useMemo(() => buildAnchorLookups(project).problems, [project]);
  const problem = cls && anchorProblems.find(p => p.id === cls.id);
  const inkOf = (name) => (gidOf.has(name) ? inkBounds(project, gidOf.get(name)) : null);

  /** Where `m`'s origin goes on `b` before any of these points are set: the font's own placement, else after the letter. */
  const currentOrigin = (b, m) => {
    const fp = fontPlacement(fontAnchors, gidOf.get(b), gidOf.get(m));
    if (fp) return sub(fp.base, fp.mark);
    return [project.glyphs[gidOf.get(b)]?.advance || 0, 0];
  };

  const newGroup = (name, kind, marks = [], bases = []) => {
    const c = newAnchorClass(name, kind);
    apply(p => {
      let q = addAnchorClass(p, c);
      if (marks.length) q = addMarks(q, c, marks);
      if (bases.length) q = addBases(q, q.anchors.find(x => x.id === c.id), bases);
      return q;
    }, `Added the group “${name}”`);
    setClassId(c.id);
  };
  // A new mark keeps its present place on the group's first letter; a new letter keeps the present place of the group's first mark
  const addMarks = (p, c, names) => {
    const firstBase = inFont(c.bases)[0];
    const entries = names.filter(n => !c.marks[n]).map(n => {
      if (!firstBase) { const fp = fontAnchors.length ? fontPlacementAny(n, 'mark') : null; return [n, fp || [0, 0]]; }
      return [n, sub(c.bases[firstBase], currentOrigin(firstBase, n))];
    });
    return setAnchors(p, c.id, 'marks', entries);
  };
  const addBases = (p, c, names) => {
    const firstMark = inFont(c.marks)[0];
    const entries = names.filter(n => !c.bases[n]).map(n => [n, firstMark ? add(currentOrigin(n, firstMark), c.marks[firstMark]) : [project.glyphs[gidOf.get(n)]?.advance || 0, 0]]);
    return setAnchors(p, c.id, 'bases', entries);
  };
  const fontPlacementAny = (name, role) => {
    const g = gidOf.get(name);
    for (const s of fontAnchors) { if (role === 'mark' && s.marks.has(g)) return s.marks.get(g).at; }
    return null;
  };

  // Quick starts: a group of the above or below marks of each script the font has, with its letters
  const starts = useMemo(() => {
    const ids = [...new Set(project.glyphs.filter(g => !g.removed && g.unicodes.length).map(g => scriptOf(g.unicodes[0])))].filter(id => SCRIPT_BY_ID[id] && id !== 'Zsym');
    return ids.map(id => ({ id, name: SCRIPT_BY_ID[id].name, ...scriptMarksAndBases(project, id) })).filter(x => x.bases.length && (x.above.length || x.below.length));
  }, [project]);
  const startScript = (st, where) => newGroup(`${where === 'above' ? 'Above' : 'Below'} ${st.name} letters`, 'base', st[where], st.bases);
  const importFont = () => {
    const groups = anchorsFromFont(project);
    if (!groups.length) { toast.error('The font has no mark positions to bring in.'); return; }
    apply(p => groups.reduce((q, c) => addAnchorClass(q, c), p), `Brought in ${plural(groups.length, 'group')} from the font`);
    setClassId(groups[0].id);
  };

  // --- drawing ---------------------------------------------------------------------------
  const frame = useMemo(() => verticalFrame(project), [project]);
  const svgRef = useRef(null);
  const drag = useRef(null);
  const [live, setLive] = useState(null); // { at: base point, view } while dragging
  const baseAt = live?.at || (cls && base ? cls.bases[base] : null);
  const markAt = cls && mark ? cls.marks[mark] : null;
  const origin = baseAt && markAt ? sub(baseAt, markAt) : null;
  const bGid = gidOf.get(base); const mGid = gidOf.get(mark);
  const bBox = bGid !== undefined ? glyphBounds(project, bGid) : null;
  const mBox = mGid !== undefined ? glyphBounds(project, mGid) : null;
  // in a group that follows the outlines, a pair the font itself has no place for goes back to the place worked out
  const byOutlines = !!cls?.auto && !fontPlacement(fontAnchors, bGid, mGid);
  const left = Math.min(0, bBox?.xMin ?? 0, origin && mBox ? origin[0] + mBox.xMin : 0) - project.upm * 0.15;
  const right = Math.max(project.glyphs[bGid]?.advance || project.upm / 2, bBox?.xMax ?? 0, origin && mBox ? origin[0] + mBox.xMax : 0) + project.upm * 0.15;
  const top = Math.max(frame.top, origin && mBox ? origin[1] + mBox.yMax : 0) + project.upm * 0.05;
  const bottom = Math.min(frame.bottom, origin && mBox ? origin[1] + mBox.yMin : 0) - project.upm * 0.05;
  // the view stays put while the mark is dragged, so the pointer and the mark move together
  const view = live?.view || { left, right, top, bottom };
  const vw = view.right - view.left; const vh = view.top - view.bottom;
  const toFont = (e) => {
    const svg = svgRef.current; const pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
    const q = pt.matrixTransform(svg.getScreenCTM().inverse());
    return [q.x, -q.y];
  };
  const down = (e) => {
    if (!baseAt || !markAt) return;
    e.preventDefault();
    svgRef.current.setPointerCapture?.(e.pointerId);
    drag.current = { start: toFont(e), from: baseAt, view: { left, right, top, bottom } };
    setLive({ at: baseAt, view: drag.current.view });
  };
  const move = (e) => {
    if (!drag.current) return;
    const at = toFont(e);
    const next = add(drag.current.from, sub(at, drag.current.start)).map(Math.round);
    drag.current.last = next;
    setLive({ at: next, view: drag.current.view });
  };
  const up = () => {
    const d = drag.current; drag.current = null;
    if (d?.last && (d.last[0] !== d.from[0] || d.last[1] !== d.from[1])) apply(p => setAnchors(p, cls.id, 'bases', [[base, d.last]]), `Moved ${label(project, mark)} on ${label(project, base)}`);
    setLive(null);
  };
  const cancel = () => { drag.current = null; setLive(null); };
  const nudge = (e) => {
    const step = e.shiftKey ? 10 : 1;
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[e.key];
    if (!d || !baseAt) return;
    e.preventDefault();
    apply(p => setAnchors(p, cls.id, 'bases', [[base, add(p.anchors.find(c => c.id === cls.id)?.bases[base] || baseAt, d)]]), `Moved ${label(project, mark)} on ${label(project, base)}`, { merge: `nudge${cls.id}${base}` });
  };
  const setPoint = (role, name, axis, value) => {
    const cur = cls[role][name];
    const v = Math.round(Number(value));
    if (!Number.isFinite(v) || cur[axis] === v) return;
    apply(p => setAnchors(p, cls.id, role, [[name, axis ? [cur[0], v] : [v, cur[1]]]]), role === 'bases' ? `Moved the point on ${label(project, name)}` : `Moved the point of ${label(project, name)}`);
  };
  const stroke = vw / 300;
  // (kept from one drawing to the next, so the lists are drawn again only when they change)
  const labels = useMemo(() => { const m = new Map(); project.glyphs.forEach((g) => { if (!g.removed && !m.has(g.name)) m.set(g.name, charOf(g) || g.name); }); return m; }, [project.glyphs]);
  const clsId = cls?.id; const dropFrom = (role) => (n) => apply(p => setAnchors(p, clsId, role, [[n, null]]), `Took ${labels.get(n) || n} out of the group`);
  const dropMark = useEvent(dropFrom('marks')); const dropBase = useEvent(dropFrom('bases'));

  const text = sample || (cls && mark ? baseNames.slice(0, 8).map(b => { const bg = project.glyphs[gidOf.get(b)]; const mg = project.glyphs[gidOf.get(mark)]; return bg?.unicodes[0] && mg?.unicodes[0] ? String.fromCodePoint(bg.unicodes[0], mg.unicodes[0]) : ''; }).join(' ') : '');

  return (
    <div className="space-y-4">
      <div className={cn(panelCls, 'p-4 space-y-3')}>
        <div>
          <h3 className="text-sm font-semibold text-gray-900 dark:text-white flex items-center gap-1.5"><Anchor size={15} className="text-brand-600 dark:text-brand-400" /> Mark positions</h3>
          <p className="text-xs text-gray-500 dark:text-gray-400">Where vowel signs (◌ু ◌ূ ◌ৃ), chandrabindu (◌ঁ), hasanta (◌্) and accents sit on each letter. Put marks and letters in a group, then drag the mark to where it belongs. Your positions win over the font’s; letters and marks you leave out keep the font’s.</p>
        </div>
        <div className="flex flex-wrap gap-1.5 items-center" role="group" aria-label="Groups">
          {classes.map(c => (
            <button key={c.id} type="button" onClick={() => setClassId(c.id)} aria-pressed={cls?.id === c.id}
              className={cn(chipCls, 'pr-2', cls?.id === c.id ? 'border-brand-500 bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-200' : 'border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:border-brand-400')}>
              {c.name} <span className="text-gray-600 dark:text-gray-400">{Object.keys(c.marks).length}·{Object.keys(c.bases).length}</span>
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {starts.flatMap(st => ['below', 'above'].filter(w => st[w].length).map(w => (
            <Button key={`${st.id}-${w}`} size="sm" variant="outline" onClick={() => startScript(st, w)} title={`${plural(st[w].length, 'mark')} and ${plural(st.bases.length, 'letter')}`}>Start: {st.name} {w} ({st[w].slice(0, 3).map(n => { const g = project.glyphs[gidOf.get(n)]; return g?.unicodes?.[0] ? `◌${String.fromCodePoint(g.unicodes[0])}` : n; }).join(' ')})</Button>
          )))}
          {fontGroups > 0 && <Button size="sm" variant="outline" onClick={importFont} title="Copy the font's own mark positions here to change them"><Download size={14} /> Bring in the font’s positions</Button>}
        </div>
        <div className="flex flex-wrap gap-2 items-end">
          <div><span className={labelCls}>New empty group</span>
            <div className="mt-0.5"><Segmented ariaLabel="New empty group" value={newKind} onChange={setNewKind} options={[{ value: 'base', label: 'On letters' }, { value: 'mark', label: 'On marks' }]} /></div>
          </div>
          <Button size="sm" variant="secondary" onClick={() => newGroup(newKind === 'mark' ? `Marks on marks ${classes.length + 1}` : `Group ${classes.length + 1}`, newKind)}><Plus size={14} /> New group</Button>
        </div>
      </div>

      {cls && (
        <div className={cn(panelCls, 'p-4 space-y-3')}>
          <div className="flex items-center gap-2">
            <input key={`${cls.id} ${cls.name}`} defaultValue={cls.name} aria-label="Group name" onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== cls.name) apply(p => renameAnchorClass(p, cls.id, v), 'Renamed a group'); }} className={cn(fieldCls, 'text-sm font-medium max-w-xs')} />
            <span className="text-[11px] text-gray-500 dark:text-gray-400 flex-1 min-w-0 truncate max-sm:hidden">{cls.kind === 'mark' ? 'Marks on other marks' : 'Marks on letters'}</span><span className="flex-1 sm:hidden" />
            <Button variant="ghost" size="sm" onClick={() => { apply(p => removeAnchorClass(p, cls.id), `Removed the group “${cls.name}”`); setClassId(null); }}><Trash2 size={14} /> Remove group</Button>
          </div>
          {problem && <p className="text-[11px] text-amber-700 dark:text-amber-400">{problem.message}</p>}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {[['marks', 'Marks', markNames, mark, setMarkSel, 'ু ূ ৃ or glyph names'], ['bases', cls.kind === 'mark' ? 'Marks they sit on' : 'Letters', baseNames, base, setBaseSel, cls.kind === 'mark' ? 'ু ্' : 'ক খ গ or কখগ']].map(([role, title, list, current, pick, ph]) => (
              <div key={role} className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <span className={labelCls}>{title} ({list.length})</span>
                  {role === 'bases' && cls.kind === 'base' && (() => { const main = mainScriptOf(project); const st = starts.find(x => x.id === main) || starts[0]; return st ? <button type="button" className="text-[11px] text-brand-600 dark:text-brand-400 hover:underline" onClick={() => apply(p => addBases(p, cls, st.bases), `Added ${st.name} letters`)}>+ All {st.name} letters</button> : null; })()}
                </div>
                <Chips list={list} current={current} labels={labels} family={family} onPick={pick} onDrop={role === 'marks' ? dropMark : dropBase} />
                <AddField project={project} placeholder={ph} ariaLabel={`Add ${title.toLowerCase()}`} onAdd={(names) => apply(p => (role === 'marks' ? addMarks(p, cls, names) : addBases(p, cls, names)), `Added to “${cls.name}”`)} />
              </div>
            ))}
          </div>
        </div>
      )}

      {cls && mark && base && origin && (
        <div className={cn(panelCls, 'p-4 space-y-3')}>
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-sm font-semibold text-gray-900 dark:text-white flex-1 min-w-0 truncate">{label(project, mark)} on {label(project, base)}</h3>
            <Button size="sm" variant="outline" onClick={() => apply(p => autoPlaceAnchors(p, cls.id, inkOf), `Placed every point of “${cls.name}” from the outlines`)} title="Each mark’s point at the bottom (or top) centre of its ink, each letter’s at its top (or bottom) centre"><Wand2 size={14} /> Place all from the outlines</Button>
            <Button size="sm" variant="outline" onClick={() => apply(p => spreadAnchor(p, cls.id, base, baseNames, inkOf), `Used ${label(project, base)}'s place on every letter`)} title="Every other letter in the group gets its point at the same distance from its ink"><Copy size={14} /> Same place on every letter</Button>
            <Button size="sm" variant="ghost" onClick={() => apply(p => (byOutlines ? letGoOfPoint(p, cls.id, base) : setAnchors(p, cls.id, 'bases', [[base, add(currentOrigin(base, mark), markAt)]])), `Reset ${label(project, base)}`)} title={byOutlines ? 'Back to the place worked out from the outlines' : 'Back to where the font puts it'}><RotateCcw size={14} /> Reset</Button>
          </div>
          <div className="grid lg:grid-cols-[minmax(0,1fr)_14rem] gap-3">
            <svg ref={svgRef} viewBox={`${view.left} ${-view.top} ${vw} ${vh}`} className="w-full h-[min(52vh,420px)] touch-none select-none rounded-xl bg-gray-50 dark:bg-gray-950 border border-gray-100 dark:border-gray-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
              tabIndex={0} role="application" aria-label={`${label(project, mark)} on ${label(project, base)}. Drag the mark, or use the arrow keys (Shift for 10 units).`} onKeyDown={nudge}
              onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={cancel}>
              <line x1={view.left} x2={view.right} y1={0} y2={0} className="stroke-gray-300 dark:stroke-gray-700" strokeWidth={stroke} />
              <rect x={0} y={-view.top} width={Math.max(1, project.glyphs[bGid].advance)} height={vh} className="fill-gray-100/70 dark:fill-gray-800/40" />
              <path d={glyphPath(project, bGid)} transform="scale(1 -1)" className="fill-gray-900 dark:fill-gray-100" />
              <g transform={`translate(${origin[0]} ${-origin[1]})`} className="cursor-grab active:cursor-grabbing">
                <path d={glyphPath(project, mGid)} transform="scale(1 -1)" className="fill-brand-600 dark:fill-brand-400" />
              </g>
              <g className="pointer-events-none">
                <line x1={baseAt[0] - vw / 40} x2={baseAt[0] + vw / 40} y1={-baseAt[1]} y2={-baseAt[1]} className="stroke-sky-500" strokeWidth={stroke * 1.5} />
                <line x1={baseAt[0]} x2={baseAt[0]} y1={-baseAt[1] - vw / 40} y2={-baseAt[1] + vw / 40} className="stroke-sky-500" strokeWidth={stroke * 1.5} />
                <circle cx={baseAt[0]} cy={-baseAt[1]} r={vw / 90} className="fill-none stroke-amber-500" strokeWidth={stroke * 1.5} />
              </g>
            </svg>
            <div className="space-y-3 text-xs">
              {[['bases', base, `Point on ${label(project, base)}`, 'text-sky-700 dark:text-sky-400'], ['marks', mark, `Point on ${label(project, mark)} (all letters)`, 'text-amber-700 dark:text-amber-400']].map(([role, name, title, tint]) => (
                <div key={role}>
                  <span className={cn(labelCls, tint)}>{title}</span>
                  <div className="grid grid-cols-2 gap-1.5 mt-0.5">
                    {['X', 'Y'].map((ax, i) => (
                      <label key={ax} className="flex items-center gap-1"><span className="text-gray-500 dark:text-gray-400 w-3">{ax}</span>
                        <input key={`${role}${name}${cls[role][name]?.[i]}${role === 'bases' ? live?.at[i] ?? '' : ''}`} type="number" defaultValue={role === 'bases' && live ? live.at[i] : cls[role][name][i]} onBlur={(e) => { if (e.target.value.trim()) setPoint(role, name, i, e.target.value); else e.target.value = cls[role][name][i]; /* (emptied: the point stays) */ }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} className={fieldCls} aria-label={`${title}, ${ax}`} />
                      </label>
                    ))}
                  </div>
                </div>
              ))}
              <p className="text-[11px] text-gray-500 dark:text-gray-400">Drag the coloured mark<span className="for-keys">, or focus the drawing and use the arrow keys</span>. The blue cross is the letter’s point; the mark’s own point is kept on it.</p>
            </div>
          </div>
          {baseNames.length > 1 && (
            <div>
              <span className={labelCls}>{label(project, mark)} on every letter in the group: pick one to adjust</span>
              <EveryLetter project={project} names={baseNames} gidOf={gidOf} bases={cls.bases} markAt={markAt} mGid={mGid} mBox={mBox} top={top} bottom={bottom} base={base} onPick={setBaseSel} />
            </div>
          )}
        </div>
      )}

      {cls && (
        <div className={cn(panelCls, 'p-4 space-y-2')}>
          <h3 className="text-sm font-semibold text-gray-900 dark:text-white">Try it</h3>
          <input value={sample} onChange={(e) => setSample(e.target.value)} placeholder={text || 'Type letters with marks: কু गृ é بِ'} aria-label="Text to try" dir="auto" className={fieldCls} />
          {text && <div className="text-gray-900 dark:text-gray-100 break-words" style={{ fontFamily: family ? `"${family}"` : undefined, fontSize: 48, lineHeight: 1.6 }}>{text}</div>}
          <p className="text-[11px] text-gray-500 dark:text-gray-400">Shown with the font as it is now, your positions included.</p>
        </div>
      )}
    </div>
  );
};

/**
 * The page opens with its heading at once; the groups, the drawing and the lists come right after, in pieces between
 * which the page answers (they read the font's own mark positions and draw some hundred small things).
 */
const AnchorsMode = (props) => {
  const later = useLater();
  if (later) return <AnchorsBody {...props} />;
  return (
    <div className="space-y-4" aria-busy="true">
      <div className={cn(panelCls, 'p-4 space-y-3')}>
        <h3 className="text-sm font-semibold text-gray-900 dark:text-white flex items-center gap-1.5"><Anchor size={15} className="text-brand-600 dark:text-brand-400" /> Mark positions</h3>
        <p className="text-xs text-gray-500 dark:text-gray-400" role="status">Reading the groups…</p>
      </div>
    </div>
  );
};

export default AnchorsMode;
