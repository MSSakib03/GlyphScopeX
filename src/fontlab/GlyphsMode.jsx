import React, { useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { Search, X, CheckSquare, Square, Plus, Copy, Trash2, PenTool, FileUp, FolderUp, Ligature, LayoutGrid, List, StickyNote, EyeOff, Puzzle, Link2, SlidersHorizontal, Check, Hammer, Wand2 } from 'lucide-react';
import BuildGlyphs from '../editor/BuildGlyphs';
import { Button, Segmented } from '../components/UIComponents';
import { cn, plural } from '../utils/utils';
import { glyphBounds, inkBounds } from './engine/project';
import { charOf, glyphPath, hex, verticalFrame, fieldCls, labelCls, panelCls } from './labUtils';
import { addGlyph, clearGlyphs, duplicateGlyphs } from './engine/edits';
import { importSvgSet, planLigatures, makeLigatures, COMMON_BANGLA_CONJUNCTS, COMMON_LATIN_LIGATURES } from './engine/ligature';
import GlyphEditor from './GlyphEditor';
import { FLAGS } from '../editor/editorUtils';
import { isLink } from './engine/metricsExpr';
import { SEARCH_WORDS, matches } from '../editor/glyphSearch';

/** What the caption under each glyph shows. */
const CAPTIONS = [
  { value: 'char', label: 'Character' }, { value: 'name', label: 'Name' }, { value: 'code', label: 'Code point' },
  { value: 'width', label: 'Width' }, { value: 'sides', label: 'Left · right' },
];
const captionOf = (project, gid, mode) => {
  const g = project.glyphs[gid];
  if (mode === 'name') return g.name;
  if (mode === 'code') return g.unicodes.length ? hex(g.unicodes[0]).slice(2) : '—';
  if (mode === 'width') return String(g.advance);
  if (mode === 'sides') { const b = glyphBounds(project, gid); return b ? `${Math.round(b.xMin)} · ${Math.round(g.advance - b.xMax)}` : `0 · ${g.advance}`; }
  return null;
};


const PAGE = 300;
const uploadCls = 'inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 shadow-sm cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-700 relative has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-500';
const SVG_NAMES = 'Each file goes to the glyph its name stands for: A.svg, ক.svg, U+0995.svg, uni0995.svg or 0995.svg for a character, ক্ষ.svg for a conjunct or ligature (made with its rule), or a glyph name. Characters the font lacks are added.';

/** One glyph drawn in font units, with the baseline, its advance and the Windows limits. */
export const GlyphCell = React.memo(({ project, gid, frame, size, selected, flagged, onPointer, onDoubleClick, caption = 'char' }) => {
  const g = project.glyphs[gid];
  const b = glyphBounds(project, gid);
  const left = Math.min(0, b ? b.xMin : 0);
  const right = Math.max(g.advance, b ? b.xMax : 0, project.upm * 0.25);
  const pad = project.upm * 0.06;
  const w = right - left + 2 * pad;
  const h = frame.top - frame.bottom + 2 * pad;
  const winTop = project.os2.usWinAscent; const winBottom = -project.os2.usWinDescent;
  const ink = inkBounds(project, gid);
  const cut = ink && (ink.yMax > winTop + 1 || ink.yMin < winBottom - 1);
  const label = charOf(g);
  const meta = g.meta || {};
  const flagName = meta.flag ? FLAGS.find(f => f.value === meta.flag)?.label || 'Flagged' : '';
  const capText = captionOf(project, gid, caption);
  const linked = meta.metrics && Object.values(meta.metrics).some(isLink);
  return (
    <button
      type="button" data-gid={gid} onClick={onPointer} onDoubleClick={onDoubleClick} aria-pressed={selected}
      title={`${g.name}${g.unicodes.length ? ` · ${g.unicodes.map(hex).join(', ')}` : ''} · width ${g.advance}${flagName ? ` · ${flagName} flag` : ''}${meta.tags?.length ? ` · tags: ${meta.tags.join(', ')}` : ''}${meta.note ? ` · note: ${meta.note}` : ''}${meta.noExport ? ' · not in downloads' : ''}`}
      className={cn('group relative rounded-xl border bg-white dark:bg-gray-900 overflow-hidden text-left transition-shadow focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
        selected ? 'border-brand-500 ring-2 ring-brand-500/30' : cut || flagged ? 'border-red-300 dark:border-red-900' : 'border-gray-200 dark:border-gray-800 hover:border-gray-300 dark:hover:border-gray-700')}
      style={{ height: size + 22 }}
    >
      <svg viewBox={`${left - pad} ${-frame.top - pad} ${w} ${h}`} width="100%" height={size} className="block" aria-hidden="true" preserveAspectRatio="xMidYMid meet">
        <rect x={0} y={-frame.top - pad} width={Math.max(1, g.advance)} height={h} className="fill-gray-50 dark:fill-gray-800/50" />
        <line x1={left - pad} x2={right + pad} y1={0} y2={0} className="stroke-gray-300 dark:stroke-gray-600" strokeWidth={w / 160} />
        <line x1={left - pad} x2={right + pad} y1={-winTop} y2={-winTop} className="stroke-red-400/60" strokeWidth={w / 200} strokeDasharray={`${w / 40} ${w / 60}`} />
        <line x1={left - pad} x2={right + pad} y1={-winBottom} y2={-winBottom} className="stroke-red-400/60" strokeWidth={w / 200} strokeDasharray={`${w / 40} ${w / 60}`} />
        <path d={glyphPath(project, gid)} transform="scale(1 -1)" className={cut ? 'fill-red-600 dark:fill-red-400' : 'fill-gray-900 dark:fill-gray-100'} />
      </svg>
      {/* an empty glyph shows its character faintly, as a guide to draw it */}
      {!b && label && !/\s/.test(label) && <span aria-hidden="true" className="absolute inset-x-0 top-0 flex items-center justify-center text-gray-300 dark:text-gray-600 pointer-events-none select-none" style={{ height: size, fontSize: size * 0.45 }}>{label}</span>}
      {meta.flag && <span aria-hidden="true" className="absolute left-0 top-0 bottom-0 w-1" style={{ background: meta.flag }} />}
      {(meta.note || meta.noExport || g.components?.length > 0 || linked) && (
        <span className="absolute top-1 right-1 flex items-center gap-0.5 text-gray-400 dark:text-gray-500" aria-hidden="true">
          {g.components?.length > 0 && <Puzzle size={10} />}{linked && <Link2 size={10} />}{meta.note && <StickyNote size={10} />}{meta.noExport && <EyeOff size={10} className="text-red-400" />}
        </span>
      )}
      <div className="absolute bottom-0 inset-x-0 h-[22px] px-1.5 flex items-center justify-between gap-1 border-t border-gray-100 dark:border-gray-800 text-[10px] text-gray-500 dark:text-gray-400" style={meta.flag ? { background: `${meta.flag}1f` } : undefined}>
        <span className={cn('truncate', capText !== null && 'tabular-nums')}>{capText !== null ? capText : label ? <span className="text-gray-800 dark:text-gray-200">{label}</span> : g.name}</span>
        {g.edited && <span className="w-1.5 h-1.5 rounded-full bg-brand-500 shrink-0" title="Changed" />}
      </div>
    </button>
  );
});
GlyphCell.displayName = 'GlyphCell';

/** Kinds of glyph for the quick filter row, with counts (FontLab's and Glyphs' sidebar categories). */
const KINDS = [
  { value: 'letters', label: 'Letters', test: (g) => g.unicodes.some(cp => /\p{L}/u.test(String.fromCodePoint(cp))) },
  { value: 'marks', label: 'Signs and marks', test: (g) => g.unicodes.some(cp => /\p{M}/u.test(String.fromCodePoint(cp))) },
  { value: 'numbers', label: 'Numbers', test: (g) => g.unicodes.some(cp => /\p{N}/u.test(String.fromCodePoint(cp))) },
  { value: 'punct', label: 'Punctuation and symbols', test: (g) => g.unicodes.some(cp => /[\p{P}\p{S}\p{Z}]/u.test(String.fromCodePoint(cp))) },
  { value: 'unencoded', label: 'Ligatures and other forms', test: (g, i) => i > 0 && !g.unicodes.length },
];

/** The project's glyphs: pick some, then change them from the sidebar's Glyph tab. */
const GlyphsMode = ({ project, apply, selection, setSelection, flagged, filter, setFilter, onShowTools, onActions, edited, editing, setEditing, closeEditor, refOptions, refId, setRefId, refProject, family, loadFont }) => {
  const [adding, setAdding] = useState(false);
  const [ligating, setLigating] = useState(false);
  const [building, setBuilding] = useState(false);
  const [query, setQuery] = useState('');
  const [size, setSize] = useState(88);
  const [kind, setKind] = useState('all');
  const [caption, setCaption] = useState(() => { try { return localStorage.getItem('gsx.lab.caption') || 'char'; } catch { return 'char'; } });
  const [layout, setLayout] = useState(() => { try { return localStorage.getItem('gsx.lab.layout') || 'grid'; } catch { return 'grid'; } });
  const [showWords, setShowWords] = useState(false);
  const pickCaption = (v) => { setCaption(v); try { localStorage.setItem('gsx.lab.caption', v); } catch { /* private mode */ } };
  const pickLayout = (v) => { setLayout(v); try { localStorage.setItem('gsx.lab.layout', v); } catch { /* private mode */ } };
  const kindCounts = useMemo(() => {
    const live = project.glyphs.map((g, i) => [g, i]).filter(([g]) => !g.removed);
    return Object.fromEntries(KINDS.map(k => { const of = live.filter(([g, i]) => k.test(g, i)); return [k.value, { n: of.length, empty: of.filter(([g]) => !g.contours?.length && !g.components?.length).length }]; }));
  }, [project]);
  const [shown, setShown] = useState(PAGE);
  const lastRef = useRef(null);
  const frame = useMemo(() => verticalFrame(project), [project]);
  const list = useMemo(() => {
    let ids = project.glyphs.map((_, i) => i).filter(i => !project.glyphs[i].removed);
    if (filter.type === 'issue') ids = ids.filter(i => filter.ids?.includes(i));
    if (filter.type === 'edited') ids = ids.filter(i => project.glyphs[i].edited);
    // The glyphs that were selected when the filter was turned on: picking among them keeps them all in view
    if (filter.type === 'selected') { const keep = new Set(filter.ids || [...selection]); ids = ids.filter(i => keep.has(i)); }
    if (kind !== 'all') { const k = KINDS.find(x => x.value === kind); if (k) ids = ids.filter(i => k.test(project.glyphs[i], i)); }
    if (query.trim()) ids = ids.filter(i => matches(project, i, query));
    return ids;
  }, [project, filter, query, selection, kind]);

  const onPointer = (e) => {
    const gid = Number(e.currentTarget.dataset.gid);
    // A tap on a touch screen adds or removes the glyph, as in the main grid (there is no Ctrl key)
    const touch = e.nativeEvent?.pointerType === 'touch' || e.nativeEvent?.pointerType === 'pen';
    const add = e.ctrlKey || e.metaKey || touch;
    const next = new Set(add || e.shiftKey ? selection : []);
    if (e.shiftKey && lastRef.current !== null) {
      const a = list.indexOf(lastRef.current); const b = list.indexOf(gid);
      if (a >= 0 && b >= 0) for (let k = Math.min(a, b); k <= Math.max(a, b); k++) next.add(list[k]);
    } else if (add && next.has(gid)) next.delete(gid);
    else next.add(gid);
    lastRef.current = gid;
    setSelection(next);
  };
  const flaggedSet = useMemo(() => new Set(flagged || []), [flagged]);
  const filterOptions = [
    { value: 'all', label: 'All' },
    ...(filter.type === 'issue' ? [{ value: 'issue', label: filter.label || 'From a check' }] : []),
    { value: 'edited', label: `Changed${edited ? ` (${edited})` : ''}` },
    { value: 'selected', label: 'Selected' },
  ];

  if (editing !== null && project.glyphs[editing]) {
    const order = list.includes(editing) ? list : project.glyphs.map((_, i) => i);
    const step = (d) => { const at = order.indexOf(editing); const next = order[(at + d + order.length) % order.length]; if (next !== undefined) setEditing(next); };
    const refEntry = refOptions.find(o => o.id === refId);
    return <GlyphEditor key={editing} project={project} gid={editing} apply={apply} onClose={closeEditor} onStep={step} refProject={refProject} refName={refEntry?.name || ''} refOptions={refOptions} refId={refId} setRefId={setRefId} family={family} loadFont={loadFont} />;
  }

  const ids = [...selection].filter(i => project.glyphs[i]);
  const importSvgs = async (picked) => {
    const files = picked.filter(f => /\.svg$/i.test(f.name) || f.type === 'image/svg+xml');
    if (!files.length) { toast.error('No SVG files there.'); return; }
    const entries = await Promise.all(files.map(async f => ({ name: f.name, text: await f.text() })));
    const res = importSvgSet(project, entries);
    if (res.done) apply(() => res.project, `Imported ${plural(res.done, 'SVG drawing')}`);
    if (res.skipped.length) toast.error(`Nothing to draw in ${res.skipped.slice(0, 5).join(', ')}${res.skipped.length > 5 ? ` and ${res.skipped.length - 5} more` : ''}.`);
    if (res.done) toast.success(`Imported ${plural(res.done, 'drawing')}, placed by file name${res.added ? `; ${plural(res.added, 'new glyph')} added` : ''}.`);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-1.5">
        <Button variant="secondary" size="sm" onClick={() => setAdding(a => !a)} aria-expanded={adding}><Plus size={14} /> Add glyphs</Button>
        <Button variant="secondary" size="sm" onClick={() => setLigating(a => !a)} aria-expanded={ligating} title="Make conjuncts and ligatures from the letters they join, with their rules"><Ligature size={14} /> New ligatures</Button>
        {onActions && <Button variant="secondary" size="sm" onClick={onActions} title="Effects and clean-ups for the selected glyphs or the whole font: bolder, outline, shadow, round corners, remove overlaps…"><Wand2 size={14} /> Actions</Button>}
        <Button variant="secondary" size="sm" onClick={() => setBuilding(a => !a)} aria-expanded={building} title="Accented letters from a letter and an accent, glyphs from their recipes, and copies turned into components"><Hammer size={14} /> Build glyphs</Button>
        <label className={uploadCls} title={SVG_NAMES}>
          <FileUp size={14} /> Import SVGs<input type="file" accept=".svg,image/svg+xml" multiple className="sr-only" onChange={(e) => { importSvgs([...e.target.files]); e.target.value = ''; }} />
        </label>
        <label className={uploadCls} title={`A whole folder of SVGs. ${SVG_NAMES}`}>
          <FolderUp size={14} /> <span className="hidden sm:inline">SVG folder</span><input type="file" aria-label="Import a folder of SVG files" webkitdirectory="" directory="" multiple className="sr-only" onChange={(e) => { importSvgs([...e.target.files]); e.target.value = ''; }} />
        </label>
        {ids.length === 1 && <Button variant="secondary" size="sm" onClick={() => setEditing(ids[0])}><PenTool size={14} /> Edit outline</Button>}
        {ids.length > 0 && <Button variant="secondary" size="sm" onClick={() => apply((p) => duplicateGlyphs(p, ids), `Copied ${plural(ids.length, 'glyph')}`)}><Copy size={14} /> Duplicate</Button>}
        {ids.length > 0 && <Button variant="danger" size="sm" disabled={ids.includes(0)} title={ids.includes(0) ? 'The .notdef glyph has to stay' : 'Take these glyphs out of the font (undo brings them back)'} onClick={() => { apply((p) => clearGlyphs(p, ids), `Removed ${plural(ids.length, 'glyph')}`); setSelection(new Set()); toast(`Removed ${plural(ids.length, 'glyph')}. Undo brings ${ids.length === 1 ? 'it' : 'them'} back.`); }}><Trash2 size={14} /> Remove</Button>}
      </div>
      {building && <BuildGlyphs project={project} apply={apply} family={family} onClose={() => setBuilding(false)} onDone={(gids) => { setBuilding(false); if (gids.length) { setSelection(new Set(gids)); setFilter({ type: 'selected', ids: gids }); } }} />}
      {ligating && <LigaturePanel project={project} apply={apply} onDone={(gids) => { setLigating(false); if (gids.length === 1) setEditing(gids[0]); else if (gids.length) { setSelection(new Set(gids)); setFilter({ type: 'selected', ids: gids }); } }} />}
      {adding && <AddGlyphs project={project} apply={apply} onDone={(gids) => { setAdding(false); if (gids.length) { setSelection(new Set(gids)); setFilter({ type: 'selected', ids: gids }); } }} />}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[180px]">
          <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <input value={query} onChange={(e) => { setQuery(e.target.value); setShown(PAGE); }} placeholder="Find by character, U+0995, name, *.ss01, is:empty, tag:done…" aria-label="Find glyphs" className={cn(fieldCls, 'pl-8 pr-14 py-2 text-sm')} />
          <span className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
            {query && <button type="button" onClick={() => setQuery('')} className="p-1 text-gray-400 hover:text-gray-700 dark:text-gray-500 dark:hover:text-gray-200" aria-label="Clear search"><X size={14} /></button>}
            <button type="button" onClick={() => setShowWords(v => !v)} aria-expanded={showWords} className={cn('p-1 rounded', showWords ? 'text-brand-600 dark:text-brand-300' : 'text-gray-400 hover:text-gray-700 dark:hover:text-gray-200')} title="Search words: empty, flagged, tags, width…" aria-label="Search words"><SlidersHorizontal size={14} /></button>
          </span>
        </div>
        <div className="w-full sm:w-auto sm:min-w-[260px]"><Segmented value={filter.type} onChange={(v) => { setFilter(v === 'issue' ? filter : v === 'selected' ? { type: v, ids: [...selection] } : { type: v }); setShown(PAGE); }} options={filterOptions} /></div>
      </div>
      {showWords && (
        <div className={cn(panelCls, 'p-2 flex flex-wrap gap-1')}>
          {SEARCH_WORDS.map(([w, help]) => (
            <button key={w} type="button" title={help} onClick={() => { setQuery(q => `${q.trim()} ${w}`.trim()); setShown(PAGE); }} className="rounded-md border border-gray-200 dark:border-gray-700 px-1.5 py-0.5 text-[11px] text-gray-700 dark:text-gray-200 hover:border-brand-300 dark:hover:border-brand-700"><code>{w}</code> <span className="text-gray-400">{help}</span></button>
          ))}
        </div>
      )}
      <div className="flex gap-1 overflow-x-auto no-scrollbar -mx-1 px-1" role="group" aria-label="Kinds of glyph">
        {[{ value: 'all', label: 'All' }, ...KINDS].map(k => { const c = kindCounts[k.value]; if (k.value !== 'all' && !c?.n) return null; const complete = c && c.n && !c.empty; return (
          <button key={k.value} type="button" aria-pressed={kind === k.value} onClick={() => { setKind(k.value); setShown(PAGE); }} title={c ? `${c.n - c.empty} of ${c.n} drawn` : undefined}
            className={cn('shrink-0 rounded-full border px-2.5 py-1 text-[11px] flex items-center gap-1 tabular-nums', kind === k.value ? 'border-brand-400 bg-brand-50 text-brand-700 dark:border-brand-700 dark:bg-brand-900/40 dark:text-brand-200' : 'border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:border-gray-300')}>
            {k.label}{c && <span className="text-gray-400">{c.empty ? `${c.n - c.empty}/${c.n}` : c.n}</span>}{complete ? <Check size={11} className="text-emerald-500" aria-label="all drawn" /> : null}
          </button>
        ); })}
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
        <span>{plural(list.length, 'glyph')}{selection.size ? ` · ${selection.size} selected` : ''}</span>
        <Button variant="ghost" size="xs" onClick={() => setSelection(new Set(list))} disabled={!list.length}><CheckSquare size={13} /> Select all shown</Button>
        {selection.size > 0 && <Button variant="ghost" size="xs" onClick={() => setSelection(new Set())}><Square size={13} /> Clear</Button>}
        {selection.size > 0 && onShowTools && <Button variant="secondary" size="xs" onClick={onShowTools}>Change {selection.size === 1 ? 'this glyph' : 'these glyphs'}</Button>}
        <span className="ml-auto flex items-center gap-2">
          <label className="flex items-center gap-1">Caption <select value={caption} onChange={(e) => pickCaption(e.target.value)} className="text-xs rounded-md border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 py-0.5 pl-1 pr-6" aria-label="What shows under each glyph">{CAPTIONS.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}</select></label>
          {layout === 'grid' && <label className="hidden sm:flex items-center gap-1.5">Size <input type="range" min={56} max={200} step={8} value={size} onChange={(e) => setSize(Number(e.target.value))} aria-label="Glyph size" className="w-20 accent-brand-600" /></label>}
          <span className="flex rounded-md border border-gray-200 dark:border-gray-700 overflow-hidden" role="group" aria-label="Show as">
            <button type="button" aria-pressed={layout === 'grid'} onClick={() => pickLayout('grid')} className={cn('p-1', layout === 'grid' ? 'bg-brand-50 text-brand-700 dark:bg-brand-900/40 dark:text-brand-200' : 'hover:bg-gray-100 dark:hover:bg-gray-800')} title="Glyph cells" aria-label="Glyph cells"><LayoutGrid size={14} /></button>
            <button type="button" aria-pressed={layout === 'list'} onClick={() => pickLayout('list')} className={cn('p-1', layout === 'list' ? 'bg-brand-50 text-brand-700 dark:bg-brand-900/40 dark:text-brand-200' : 'hover:bg-gray-100 dark:hover:bg-gray-800')} title="A table you can sort" aria-label="Table"><List size={14} /></button>
          </span>
        </span>
      </div>
      {list.length === 0 ? (
        <p className="py-16 text-center text-sm text-gray-500 dark:text-gray-400">No glyphs match.</p>
      ) : layout === 'list' ? (
        <GlyphTable project={project} list={list.slice(0, shown)} selection={selection} onPointer={onPointer} onOpen={setEditing} />
      ) : (
        <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${size}px, 1fr))` }}>
          {list.slice(0, shown).map(gid => (
            <GlyphCell key={gid} project={project} gid={gid} frame={frame} size={size} selected={selection.has(gid)} flagged={flaggedSet.has(gid)} onPointer={onPointer} onDoubleClick={() => setEditing(gid)} caption={caption} />
          ))}
        </div>
      )}
      {list.length > shown && <div className="text-center"><Button variant="secondary" size="sm" onClick={() => setShown(s => s + PAGE)}>Show {Math.min(PAGE, list.length - shown)} more</Button></div>}
    </div>
  );
};

/** The glyphs as a table, sortable by any column (FontLab's list view, FontForge has none). */
const COLS = [
  { key: 'char', label: '', sort: (g) => g.unicodes[0] ?? 1e9 },
  { key: 'name', label: 'Name', sort: (g) => g.name },
  { key: 'code', label: 'Code', sort: (g) => g.unicodes[0] ?? 1e9 },
  { key: 'width', label: 'Width', sort: (g) => g.advance, num: true },
  { key: 'l', label: 'Left', num: true },
  { key: 'r', label: 'Right', num: true },
  { key: 'info', label: 'Flag, tags, note' },
];
const GlyphTable = ({ project, list, selection, onPointer, onOpen }) => {
  const [sort, setSort] = useState({ key: null, dir: 1 });
  const rows = useMemo(() => {
    const r = list.map(gid => { const g = project.glyphs[gid]; const b = glyphBounds(project, gid); return { gid, g, l: b ? Math.round(b.xMin) : 0, r: b ? Math.round(g.advance - b.xMax) : g.advance }; });
    if (!sort.key) return r;
    const col = COLS.find(c => c.key === sort.key);
    const val = (x) => (col.sort ? col.sort(x.g) : x[sort.key]);
    return r.slice().sort((a, b) => { const va = val(a); const vb = val(b); return (va < vb ? -1 : va > vb ? 1 : 0) * sort.dir; });
  }, [project, list, sort]);
  return (
    <div className={cn(panelCls, 'overflow-x-auto')}>
      <table className="w-full text-xs">
        <thead className="text-[11px] text-gray-500 dark:text-gray-400 text-left">
          <tr>{COLS.map(c => (
            <th key={c.key} className={cn('px-2 py-1.5 font-medium', c.num && 'text-right')} aria-sort={sort.key === c.key ? (sort.dir > 0 ? 'ascending' : 'descending') : 'none'}>
              {c.label && (c.sort || c.num) ? <button type="button" onClick={() => setSort(s => (s.key === c.key ? { key: c.key, dir: -s.dir } : { key: c.key, dir: 1 }))} className="hover:text-gray-900 dark:hover:text-white">{c.label}{sort.key === c.key ? (sort.dir > 0 ? ' ↑' : ' ↓') : ''}</button> : c.label}
            </th>
          ))}</tr>
        </thead>
        <tbody>
          {rows.map(({ gid, g, l, r }) => (
            <tr key={gid} data-gid={gid} onClick={onPointer} onDoubleClick={() => onOpen(gid)} aria-selected={selection.has(gid)} className={cn('border-t border-gray-100 dark:border-gray-800 cursor-default', selection.has(gid) ? 'bg-brand-50 dark:bg-brand-900/30' : 'hover:bg-gray-50 dark:hover:bg-gray-800/50')}>
              <td className="px-2 py-1 w-8 text-base text-gray-900 dark:text-gray-100">{charOf(g)}</td>
              <td className="px-2 py-1 font-mono truncate max-w-[12rem]">{g.name}</td>
              <td className="px-2 py-1 tabular-nums text-gray-500">{g.unicodes.map(cp => hex(cp).slice(2)).join(' ')}</td>
              <td className="px-2 py-1 tabular-nums text-right">{g.advance}</td>
              <td className="px-2 py-1 tabular-nums text-right">{l}</td>
              <td className="px-2 py-1 tabular-nums text-right">{r}</td>
              <td className="px-2 py-1 text-gray-500 truncate max-w-[14rem]">{g.meta?.flag && <span className="inline-block w-2 h-2 rounded-full mr-1 align-middle" style={{ background: g.meta.flag }} />}{(g.meta?.tags || []).join(', ')}{g.meta?.note ? ` · ${g.meta.note}` : ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

/** Make conjuncts and ligatures from typed sequences: a glyph started from its letters, and its rule. */
const LigaturePanel = ({ project, apply, onDone }) => {
  const [text, setText] = useState('');
  const [fromParts, setFromParts] = useState(true);
  const [addMissing, setAddMissing] = useState(true);
  const plan = useMemo(() => planLigatures(project, text), [project, text]);
  const missing = [...new Set(plan.flatMap(x => x.missing))];
  const ready = plan.filter(x => !x.exists && (!x.missing.length || addMissing));
  const make = () => {
    const before = project.glyphs.length;
    let count = 0;
    apply((p) => {
      let q = p;
      if (addMissing) missing.forEach(ch => { if (!q.glyphs.some(g => !g.removed && g.unicodes.includes(ch.codePointAt(0)))) q = addGlyph(q, { unicodes: [ch.codePointAt(0)] }); });
      const made = makeLigatures(q, planLigatures(q, text), { fromParts });
      count = made.gids.length;
      return made.project;
    }, `Made ${plural(ready.length, 'ligature')}`);
    // the new glyphs come after the missing letters (if any were added)
    const added = (addMissing ? missing.length : 0);
    onDone(Array.from({ length: ready.length }, (_, k) => before + added + k));
    toast.success(`Made ${plural(count || ready.length, 'glyph')} with ${ready.length === 1 ? 'its rule' : 'their rules'}. Draw ${ready.length === 1 ? 'it' : 'them'} in the editor; the rules are in Rules.`);
  };
  return (
    <div className={cn(panelCls, 'p-3 space-y-2')}>
      <div>
        <h3 className="text-sm font-semibold text-gray-900 dark:text-white">New conjuncts and ligatures</h3>
        <p className="text-xs text-gray-500 dark:text-gray-400">Type what each one joins, with spaces between them: ক্ষ ন্ত র্ক for Bangla, क्ष न्त for Hindi, fi ffl for English. Each gets a glyph and the rule that puts it in place of the letters; the kind of rule is worked out from the letters.</p>
      </div>
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} placeholder="ক্ষ ন্ত স্ত্র fi" className={cn(fieldCls, 'text-base')} aria-label="Conjuncts and ligatures to make" />
      <div className="flex flex-wrap gap-1.5">
        <Button variant="ghost" size="xs" onClick={() => setText(t => `${t.trim()} ${COMMON_BANGLA_CONJUNCTS}`.trim())}>+ Common Bangla conjuncts</Button>
        <Button variant="ghost" size="xs" onClick={() => setText(t => `${t.trim()} ${COMMON_LATIN_LIGATURES}`.trim())}>+ fi fl ff ffi ffl</Button>
      </div>
      {plan.length > 0 && (
        <div className="flex flex-wrap gap-1 max-h-40 overflow-y-auto">
          {plan.map(x => (
            <span key={x.text} title={x.exists ? 'Already in the font' : x.missing.length ? `Not in the font yet: ${x.missing.join(' ')}` : `${x.label} (${x.feature}) · ${x.name}`} className={cn('rounded-md border px-1.5 py-0.5 text-xs', x.exists ? 'border-gray-200 dark:border-gray-700 text-gray-400 line-through' : x.missing.length ? 'border-amber-300 dark:border-amber-800 text-amber-700 dark:text-amber-300' : 'border-gray-200 dark:border-gray-700 text-gray-800 dark:text-gray-100')}>
              {x.text} <span className="text-[10px] text-gray-400">{x.label}</span>
            </span>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-700 dark:text-gray-200">
        <label className="flex items-center gap-1.5"><input type="checkbox" className="rounded text-brand-600" checked={fromParts} onChange={(e) => setFromParts(e.target.checked)} /> Start each drawing from its letters</label>
        {missing.length > 0 && <label className="flex items-center gap-1.5"><input type="checkbox" className="rounded text-brand-600" checked={addMissing} onChange={(e) => setAddMissing(e.target.checked)} /> Add the missing letters too ({missing.join(' ')})</label>}
      </div>
      <Button size="sm" disabled={!ready.length} onClick={make}><Ligature size={14} /> Make {ready.length || ''}</Button>
    </div>
  );
};

const AddGlyphs = ({ project, apply, onDone }) => {
  const [chars, setChars] = useState('');
  const [name, setName] = useState('');
  const have = new Set(project.glyphs.flatMap(g => g.unicodes));
  const cps = [...new Set([...chars].map(ch => ch.codePointAt(0)).filter(cp => !/\s/.test(String.fromCodePoint(cp))))];
  const fresh = cps.filter(cp => !have.has(cp));
  const add = () => {
    const before = project.glyphs.length;
    apply((p) => {
      let q = fresh.reduce((acc, cp) => addGlyph(acc, { unicodes: [cp] }), p);
      if (name.trim()) q = addGlyph(q, { name: name.trim().replace(/\s+/g, '_') });
      return q;
    }, `Added ${plural(fresh.length + (name.trim() ? 1 : 0), 'glyph')}`);
    onDone(Array.from({ length: fresh.length + (name.trim() ? 1 : 0) }, (_, k) => before + k));
  };
  return (
    <div className={cn(panelCls, 'p-3 space-y-2')}>
      <div className="grid sm:grid-cols-2 gap-2">
        <label className="block"><span className={labelCls}>Characters to add (type or paste)</span><input value={chars} onChange={(e) => setChars(e.target.value)} placeholder="ৎ ৳ ₹" className={cn(fieldCls, 'mt-0.5 text-sm')} /></label>
        <label className="block"><span className={labelCls}>Or a glyph with no character (for ligatures and alternates)</span><input value={name} onChange={(e) => setName(e.target.value)} placeholder="ka_ssa" className={cn(fieldCls, 'mt-0.5 text-sm')} /></label>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-[11px] text-gray-500 dark:text-gray-400">
        <Button size="sm" disabled={!fresh.length && !name.trim()} onClick={add}><Plus size={14} /> Add {fresh.length + (name.trim() ? 1 : 0) || ''}</Button>
        {cps.length > fresh.length && <span>{plural(cps.length - fresh.length, 'character')} already in the font.</span>}
        <span>New glyphs start empty: draw them, import an SVG, or copy them from another font.</span>
      </div>
    </div>
  );
};

export default GlyphsMode;
