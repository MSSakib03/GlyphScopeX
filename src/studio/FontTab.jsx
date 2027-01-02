// The Font tab: every glyph of the font in a grid (or a list), with a sidebar of groups and
// counts, a search box with filter words, and the glyphs the font still lacks shown as grey ghosts.

import { ask } from './ask';
import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Search, PanelLeft, LayoutGrid, List, Plus, X, Puzzle, SlidersHorizontal, ListChecks } from 'lucide-react';
import { useGridPinch } from './gridPinch';
import { cn, plural } from '../utils/utils';
import { glyphPath, verticalFrame, charOf, hex } from '../fontlab/labUtils';
import { colorDrawing } from '../fontlab/engine/color';
import ColorPaths from './ColorPaths';
import { matches, matchingChars, oneCode, searchRank, SEARCH_WORDS } from '../editor/glyphSearch';
import { isNameQuery } from '../editor/charNames';
import { glyphOutlineProblems } from '../fontlab/engine/outlineChecks';
import { inkBounds } from '../fontlab/engine/project';
import { FLAGS } from '../editor/editorUtils';
import { examplesOf } from './glyphWords';
import { drawnState } from '../fontlab/engine/counts';
import { needsDrawing, sectionOf, sectionInfo, scriptOf, targetChars, nameForChar } from './glyphSets';
import { mainScriptOf, scriptName } from '../fontlab/engine/scripts';
import { GROUP_NAMES } from './fontGroups';
import { IconBtn, Popover } from './ui';
import { useT } from '../fontlab/i18n';
import { blockCoverage, blockByName, blockRangeLabel } from '../fontlab/engine/unicodeBlocks';
import { fieldCls } from './styles';
import { pagesFor, scriptOfGroup } from './scriptTools';
import { typingIn } from './commands';
import { arrowStep, useLater } from './windowed';
import { whenIdle } from './useProjectDoc';
import { dialogOpen, onlyClicked } from './tools';
import PageWhat from './PageWhat';
import Stand from './Stand';
import { useStands } from './uprightText';

const CAPTIONS = [
  { value: 'char', label: 'Character' }, { value: 'name', label: 'Name' }, { value: 'unicode', label: 'Code point' },
  { value: 'width', label: 'Width' }, { value: 'sides', label: 'Side bearings' },
];

/** A glyph drawn small, in font units scaled into its cell. */
export const GlyphThumb = ({ project, gid, frame, className, fill = 'currentColor' }) => {
  const g = project.glyphs[gid];
  const h = frame.top - frame.bottom;
  const w = Math.max(g.advance, h * 0.6);
  const colors = g.meta?.colorLayers ? colorDrawing(project, gid) : null; const stands = useStands('', g); const turn = `${stands ? 'rotate(90) ' : ''}scale(1,-1)`;
  return (
    <svg viewBox={stands ? `${frame.bottom} ${g.advance / 2 - w / 2} ${h} ${w}` : `${g.advance / 2 - w / 2} ${-frame.top} ${w} ${h}`} data-stands={stands || undefined} className={className} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
      {colors ? <ColorPaths project={project} layers={colors} transform={turn} /> : <path d={glyphPath(project, gid)} transform={turn} fill={fill} />}
    </svg>
  );
};

const captionOf = (project, item, kind) => {
  if (item.ghost) return kind === 'name' ? nameForChar(item.cp) : kind === 'unicode' ? hex(item.cp) : String.fromCodePoint(item.cp);
  const g = project.glyphs[item.gid];
  if (kind === 'name') return g.name;
  if (kind === 'unicode') return g.unicodes[0] !== undefined ? hex(g.unicodes[0]) : '—';
  if (kind === 'width') return String(g.advance);
  if (kind === 'sides') { const b = inkBounds(project, item.gid); return b ? `${Math.round(b.xMin)}  ${Math.round(g.advance - b.xMax)}` : '—'; }
  return charOf(g) || g.name;
};

const SidebarRow = ({ label, count, total, title, active, onClick, swatch, indent = false }) => (
  <button type="button" onClick={onClick} aria-pressed={active} title={title}
    className={cn('w-full flex items-center gap-2 pr-2 py-1 rounded-md text-left text-sm', indent ? 'pl-5' : 'pl-2', active ? 'bg-brand-100 text-brand-900 dark:bg-brand-800 dark:text-white' : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800')}>
    {swatch && <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: swatch }} />}
    <span className="flex-1 truncate">{label}</span>
    {count !== undefined && <span className={cn('text-[11px] tabular-nums whitespace-nowrap', active ? 'text-brand-900 dark:text-white' : total !== undefined && count >= total ? 'text-ink font-semibold' : 'text-gray-500 dark:text-gray-400')}>{count.toLocaleString()}{total !== undefined ? `/${total.toLocaleString()}` : ''}</span>}
  </button>
);

const NONE = new Set();
/**
 * The glyphs whose outlines have something to tidy: null until all were looked at. A font of many thousand glyphs
 * takes long, so it is done in short stretches; what was found is kept for each glyph, so after an edit it is quick.
 */
const useToTidy = (glyphs) => {
  const [found, setFound] = useState(null);
  useEffect(() => {
    let i = 0; let stop = null; const out = new Set();
    const look = () => {
      const end = performance.now() + 10;
      for (; i < glyphs.length; i++) {
        if (performance.now() > end) { stop = whenIdle(look); return; }
        const g = glyphs[i]; if (!g.removed && g.contours?.length && glyphOutlineProblems(g).length) out.add(i);
      }
      setFound(was => (was?.size === out.size && [...out].every(x => was.has(x)) ? was : out));
    };
    stop = whenIdle(look);
    return () => stop?.();
  }, [glyphs]);
  return found;
};

/** How far down each view of the table was. */
const scrolled = new Map();

const FontTab = ({ project, tab, setTab, sel, setSel, current, onOpen, onAddGlyphs, onAddChars, order, madeHere = false, onScriptTools, onListed, takeShown = null, onSay }) => {
  const tr = useT(); const searchEg = useMemo(() => examplesOf(project).pair[0], [project]);
  const frame = useMemo(() => verticalFrame(project), [project]);
  const typed = tab.query || ''; const q = useDeferredValue(typed); // the letter typed shows first, then what it finds
  const cell = tab.cell || 72;
  const caption = tab.caption || 'char';
  const view = tab.view || 'grid';
  const sidebar = tab.sidebar !== false;
  const set = (patch) => setTab(patch);

  // every glyph with its kind, once per project
  const info = useMemo(() => project.glyphs.map((g, gid) => (g.removed ? null : {
    gid, section: sectionOf(g), script: scriptOf(g),
    waits: gid > 0 && needsDrawing(g, project), state: drawnState(project, gid),
    empty: !g.contours?.length && !g.components?.length,
    composite: !!g.components?.length,
  })), [project]);
  const tidy = useToTidy(project.glyphs); const problems = tidy || NONE;
  // characters the font aims for but doesn't have yet
  const ghosts = useMemo(() => {
    const want = targetChars(project.design?.targets);
    if (!want.length) return [];
    const haveCps = new Set(project.glyphs.filter(g => !g.removed).flatMap(g => g.unicodes));
    return want.filter(cp => !haveCps.has(cp)).sort((a, b) => a - b);
  }, [project]);

  // the Unicode blocks the font has characters in, with what each still lacks
  const blocks = useMemo(() => blockCoverage(project), [project]);

  const groups = useMemo(() => {
    const main = mainScriptOf(project);
    const live = info.filter(Boolean);
    const count = (f) => live.filter(f).length; const tally = (key) => { const n = new Map(); live.forEach((i) => { const k = key(i); n.set(k, (n.get(k) || 0) + 1); }); return n; };
    const byScript = tally(i => i.script); const bySection = tally(i => i.section); const byFlag = tally(i => project.glyphs[i.gid].meta?.flag);
    const scripts = [...byScript.keys()].sort((a, b) => (a === 'No character') - (b === 'No character') || a.localeCompare(b));
    const tags = [...new Set(project.glyphs.flatMap(g => (g.removed ? [] : g.meta?.tags || [])))].sort();
    return {
      main: [
        { id: 'all', label: GROUP_NAMES.all, count: live.length },
        { id: 'empty', label: GROUP_NAMES.empty, count: count(i => i.waits) },
        ...(madeHere ? [{ id: 'hand', label: GROUP_NAMES.hand, count: count(i => i.state === 'hand') }, { id: 'made', label: GROUP_NAMES.made, count: count(i => i.state === 'made') }] : []),
        ...(ghosts.length ? [{ id: 'missing', label: GROUP_NAMES.missing, count: ghosts.length }] : []),
        ...(madeHere ? [] : [{ id: 'changed', label: GROUP_NAMES.changed, count: count(i => project.glyphs[i.gid].edited) }]), // every glyph of a font made here is new
        { id: 'components', label: GROUP_NAMES.components, count: count(i => i.composite) },
        { id: 'problems', label: GROUP_NAMES.problems, count: tidy?.size },
      ],
      scripts: scripts.map(s => ({ id: `script:${s}`, label: s, count: byScript.get(s) })),
      sections: [...bySection.keys()].map(id => ({ id: `section:${id}`, ...sectionInfo(id, main), count: bySection.get(id) })).sort((x, y) => x.order - y.order),
      tags: tags.map(t => ({ id: `tag:${t}`, label: t, count: count(i => (project.glyphs[i.gid].meta?.tags || []).includes(t)) })),
      flags: FLAGS.map(f => ({ id: `flag:${f.value}`, label: f.label, swatch: f.value, count: byFlag.get(f.value) || 0 })).filter(f => f.count),
      blocks: blocks.map(r => ({ id: `block:${r.block.name}`, label: r.block.name, count: r.have, total: r.total, title: blockRangeLabel(r.block) })),
    };
  }, [info, project, tidy, ghosts, blocks, madeHere]);
  // a group that is gone (the last missing character was added, the last flag taken away) leaves all glyphs, not an empty table
  const group = tab.group && Object.values(groups).some(rows => rows.some(r => r.id === tab.group)) ? tab.group : 'all';
  const activeBlock = group.startsWith('block:') ? blockByName(group.slice(6)) : null;
  // a script or one of its blocks brings the tools made for it
  const toolScript = useMemo(() => scriptOfGroup(group, blockByName), [group]);
  const scriptPages = useMemo(() => (toolScript && onScriptTools ? pagesFor(project, toolScript) : []), [toolScript, project, onScriptTools]);
  const blockMissing = useMemo(() => (activeBlock ? blocks.find(r => r.block === activeBlock)?.missing || [] : []), [activeBlock, blocks]);
  const addBlockMissing = async () => {
    if (!blockMissing.length) return;
    if (blockMissing.length > 3000 && !await ask({ title: tr('Add {n} glyphs?', { n: blockMissing.length.toLocaleString() }), text: tr('That is a lot: the font gets bigger and slower to work with.'), yes: tr('Add them') })) return;
    onAddChars(blockMissing);
  };

  const items = useMemo(() => {
    if (group === 'missing') return matchingChars(ghosts, q, nameForChar).map(cp => ({ ghost: true, cp, key: `c${cp}` }));
    const inGroup = (i) => {
      if (group === 'all') return true;
      if (group === 'empty') return i.waits;
      if (group === 'hand' || group === 'made') return i.state === group;
      if (group === 'changed') return !!project.glyphs[i.gid].edited;
      if (group === 'components') return i.composite;
      if (group === 'problems') return problems.has(i.gid);
      const [k, v] = [group.slice(0, group.indexOf(':')), group.slice(group.indexOf(':') + 1)];
      if (k === 'script') return i.script === v;
      if (k === 'section') return i.section === v;
      if (k === 'tag') return (project.glyphs[i.gid].meta?.tags || []).includes(v);
      if (k === 'flag') return project.glyphs[i.gid].meta?.flag === v;
      if (k === 'block') return !!activeBlock && project.glyphs[i.gid].unicodes.some(cp => cp >= activeBlock.start && cp <= activeBlock.end);
      return true;
    };
    const list = (tab.sort === 'font' ? info : order.map(gid => info[gid])).filter(i => i && inGroup(i) && matches(project, i.gid, q)).map(i => ({ gid: i.gid, key: `g${i.gid}`, section: i.section }));
    if (tab.sort === 'unicode') list.sort((a, b) => (project.glyphs[a.gid].unicodes[0] ?? 1e9) - (project.glyphs[b.gid].unicodes[0] ?? 1e9));
    else if (tab.sort === 'name') list.sort((a, b) => project.glyphs[a.gid].name.localeCompare(project.glyphs[b.gid].name));
    else if (tab.sort === 'width') list.sort((a, b) => project.glyphs[a.gid].advance - project.glyphs[b.gid].advance);
    else if (isNameQuery(q.trim())) { const rank = new Map(list.map(x => [x.gid, searchRank(project, x.gid, q)])); list.sort((a, b) => rank.get(a.gid) - rank.get(b.gid)); } // the acute itself before the letters that carry one
    else if (/^[0-9a-f]{4,6}$/i.test(q.trim())) { const cp = parseInt(q, 16); list.sort((a, b) => project.glyphs[b.gid].unicodes.includes(cp) - project.glyphs[a.gid].unicodes.includes(cp)); } // 0995 is that character before it is these figures
    // ghosts of missing characters at the end of "All glyphs"
    if (group === 'all' && !q.trim() && ghosts.length) list.push(...ghosts.map(cp => ({ ghost: true, cp, key: `c${cp}` })));
    // a Unicode block: its glyphs, then the characters of the block the font lacks, as ghosts
    if (activeBlock && !q.trim() && blockMissing.length) list.push(...blockMissing.map(cp => ({ ghost: true, cp, key: `c${cp}` })));
    return list;
  }, [info, group, q, project, problems, ghosts, tab.sort, activeBlock, blockMissing, order]);

  // one character looked for that no glyph has
  const lacks = useMemo(() => {
    const s = q.trim(); const hex = /^(?:u\+|0x)([0-9a-f]{1,6})$/i.exec(s); const cp = hex ? parseInt(hex[1], 16) : oneCode(project, s);
    return cp === null || cp < 0x20 || cp > 0x10FFFF || (cp >= 0xD800 && cp <= 0xDFFF) || project.glyphs.some(x => !x.removed && x.unicodes.includes(cp)) ? null : cp;
  }, [q, project]);
  // Select all takes what is listed here, not what the group or the search hides
  useEffect(() => { onListed?.(items.filter(it => !it.ghost).map(it => it.gid)); }, [items, onListed]);
  const there = useMemo(() => items.filter(it => !it.ghost).length, [items]);
  const count = group === 'missing' ? `${items.length.toLocaleString()} missing` : `${plural(there, 'glyph')}${items.length > there ? ` · ${(items.length - there).toLocaleString()} missing` : ''}`;
  // what a search or a group leaves is said aloud, once the typing pauses
  const searched = useRef(`${group}|${q}`);
  useEffect(() => { const now = `${group}|${q}`; if (searched.current === now) return undefined; const t = setTimeout(() => { searched.current = now; onSay?.(items.length ? count : tr('No glyph matches.')); }, 600); return () => clearTimeout(t); }, [group, q, count]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------------------------------------------------------------------------
  // Virtual grid: only the rows in view are drawn
  // ---------------------------------------------------------------------------
  const scrollRef = useRef(null); useGridPinch(scrollRef, cell, v => set({ cell: v }), onOpen, view === 'grid');
  const scrollKey = `${project.id || project.glyphs.length}|${group}|${tab.query || ''}|${view}`;
  const [box, setBox] = useState({ w: 800, h: 600, top: 0 });
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(() => setBox(b => ({ ...b, w: el.clientWidth, h: el.clientHeight, known: true })));
    ro.observe(el);
    return () => ro.disconnect();
  }, [view]);
  // each group and search is found where it was left (coming back from a letter too); a new one starts at the top
  useEffect(() => { const el = scrollRef.current; if (!el) return; el.scrollTop = scrolled.get(scrollKey) || 0; setBox(b => ({ ...b, top: el.scrollTop })); }, [scrollKey]);
  const gap = 6;
  const cellH = cell + 20;
  const cols = Math.max(1, Math.floor((box.w - 16 + gap) / (cell + gap)));
  const cellW = Math.floor((box.w - 16 + gap) / cols) - gap; // cells fill the row, so no gap is left at the right
  const rowH = view === 'grid' ? cellH + gap : 30;
  const rowCount = view === 'grid' ? Math.ceil(items.length / cols) : items.length;
  const first = Math.max(0, Math.floor(box.top / rowH) - 2);
  const later = useLater(); // (the first rows, then all that are in view: a page that opens is on screen sooner)
  const last = Math.min(rowCount, Math.ceil((box.top + box.h) / rowH) + 2, later ? rowCount : first + (view === 'grid' ? 3 : 8));

  const anchor = useRef(null); // the glyph a range starts from (its place in the list changes with the order and the search)
  const click = (e, idx) => {
    const it = items[idx];
    if (it.ghost) { onAddChars([it.cp]); return; }
    const gid = it.gid;
    scrollRef.current?.focus({ preventScroll: true }); // the arrow keys go on from here, also when the cell scrolls out of the page
    const from = anchor.current === null ? -1 : items.findIndex(x => !x.ghost && x.gid === anchor.current);
    if (e.shiftKey && from >= 0) {
      const [a, b] = [Math.min(from, idx), Math.max(from, idx)];
      setSel(new Set(items.slice(a, b + 1).filter(x => !x.ghost).map(x => x.gid)), gid);
      return;
    }
    anchor.current = gid;
    if (e.ctrlKey || e.metaKey || many) { const s = new Set(sel); const had = s.delete(gid); if (!had) s.add(gid); setSel(s, had ? null : gid); return; }
    setSel(new Set([gid]), gid);
  };
  // a finger has no Ctrl key: a switch, or a glyph held down, makes each tap add one or take it away
  const [many, setMany] = useState(false);
  const hold = (e, idx) => { if (e.nativeEvent.pointerType !== 'touch') return; e.preventDefault(); const it = items[idx]; if (it.ghost || many) return; setMany(true); anchor.current = it.gid; setSel(new Set([...sel, it.gid]), it.gid); };
  const scrollToIndex = (n) => {
    const el = scrollRef.current;
    if (!el) return;
    const row = view === 'grid' ? Math.floor(n / cols) : n;
    const top = row * rowH;
    if (top < el.scrollTop) el.scrollTop = top;
    else if (top + rowH > el.scrollTop + el.clientHeight) el.scrollTop = top + rowH - el.clientHeight;
  };
  // keyboard: arrows move, Enter opens
  const onKey = (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
    const at = items.findIndex(it => !it.ghost && it.gid === current);
    const step = arrowStep(e, view === 'grid' ? cols : 1);
    if (step) {
      e.preventDefault();
      // nothing current: the first glyph; where only missing characters follow, one stays
      const n = at < 0 ? items.findIndex(it => !it.ghost) : Math.max(0, Math.min(items.length - 1, at + step));
      if (items[n] && !items[n].ghost) { setSel(new Set([items[n].gid]), items[n].gid); anchor.current = items[n].gid; scrollToIndex(n); }
      return;
    }
    // Enter opens from the grid; on a button (or a missing character) it presses that
    if (e.key === 'Enter') { if (current !== null && (e.target === scrollRef.current || e.target.closest?.('[data-glyph]'))) { e.preventDefault(); onOpen(current); } }
  };
  // a typed character jumps to its glyph, wherever on the page the focus is: before the tools, which are letters too
  const jump = useRef(null);
  const jumpTo = useRef(null); // a glyph to show once all are listed
  useEffect(() => { const gid = jumpTo.current; if (gid === null || q !== typed) return; jumpTo.current = null; const n = items.findIndex(it => it.gid === gid); if (n >= 0) scrollToIndex(n); }, [items]); // eslint-disable-line react-hooks/exhaustive-deps
  // a glyph chosen from elsewhere (the search of commands, “Show” in a list) comes into sight, once the table knows how wide it is
  useEffect(() => {
    if (!box.known || q !== typed) return; const gid = takeShown?.() ?? null; if (gid === null) return;
    const n = items.findIndex(it => it.gid === gid);
    if (n >= 0) scrollToIndex(n); else if (project.glyphs[gid] && (group !== 'all' || typed)) { jumpTo.current = gid; set({ group: 'all', query: '' }); }
  });
  useEffect(() => {
    jump.current = (e) => {
      if (e.defaultPrevented || [...e.key].length !== 1 || e.ctrlKey || e.metaKey || e.altKey || /[ ;=,.?]/.test(e.key) || typingIn(e) || dialogOpen() || e.target?.closest?.('[role="dialog"],[role="menu"]')) return; // (; = , . ? are commands)
      const cp = e.key.codePointAt(0); const has = (gid) => !project.glyphs[gid].removed && project.glyphs[gid].unicodes.includes(cp);
      const n = items.findIndex(it => !it.ghost && has(it.gid)); const gid = n >= 0 ? items[n].gid : project.glyphs.findIndex((_, i) => has(i));
      if (gid < 0) return; // the font has no such letter: the key may be a tool's
      e.preventDefault(); setSel(new Set([gid]), gid); anchor.current = gid;
      scrollRef.current?.focus({ preventScroll: true }); // the arrows and Enter go on from the glyph
      if (n >= 0) scrollToIndex(n); else { jumpTo.current = gid; set({ group: 'all', query: '' }); } // not among those listed: all of them are shown
    };
  });
  // the glyphs take the keyboard when the page opens and nothing else has it, or only the tab that was clicked
  useEffect(() => { const at = document.activeElement; if (!dialogOpen() && (!at || at === document.body || (onlyClicked(at) && at.getAttribute('role') === 'tab'))) scrollRef.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => { const on = (e) => jump.current(e); window.addEventListener('keydown', on); return () => window.removeEventListener('keydown', on); }, []);

  const sideGroup = (title, rows, indent = false) => (rows.length ? (
    <div className="mb-3" key={title || 'main'}>
      {title && <div className="px-2 mb-1 text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">{tr(title)}</div>}
      {rows.map(r => <SidebarRow key={r.id} {...r} label={tr(r.label)} indent={indent} active={group === r.id} onClick={() => set({ group: r.id })} />)}
    </div>
  ) : null);

  const selCount = sel.size;
  // The toolbar goes by its own width, not the window's: the panels beside it take much of the room.
  // Without room, how the glyphs show moves into one button, so searching and adding stay in reach.
  const roomy = box.w >= 720;
  const tight = box.w < 480; // a phone
  const captionSelect = (
    <select aria-label="Caption" title="What stands under each glyph" value={caption} onChange={(e) => set({ caption: e.target.value })} className={cn(fieldCls, roomy && 'w-28')}>
      {CAPTIONS.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
    </select>
  );
  const orderSelect = (
    <select aria-label="Order" title="The order of the glyphs" value={tab.sort || 'letters'} onChange={(e) => set({ sort: e.target.value })} className={cn(fieldCls, roomy && 'w-28')}>
      <option value="letters">Letters first</option><option value="font">Font order</option><option value="unicode">Code point</option><option value="name">Name</option><option value="width">Width</option>
    </select>
  );
  const viewButtons = (
    <>
      <IconBtn icon={LayoutGrid} label="Grid" active={view === 'grid'} onClick={() => set({ view: 'grid' })} />
      <IconBtn icon={List} label="List" active={view === 'list'} onClick={() => set({ view: 'list' })} />
    </>
  );
  const sizeSlider = <input type="range" min={48} max={160} step={8} value={cell} onChange={(e) => set({ cell: +e.target.value })} className={cn('range-input', roomy ? 'w-20' : 'w-full')} aria-label="Cell size" title="Cell size" />;
  return (
    <div className="h-full flex min-h-0">
      {sidebar && (
        <aside className="hidden md:block w-56 shrink-0 border-r border-gray-200 dark:border-gray-800 overflow-y-auto custom-scrollbar p-2 bg-paper" aria-label="Glyph groups">
          <PageWhat page="font" className="mb-1" />
          {sideGroup('', groups.main)}
          {sideGroup('Scripts', groups.scripts)}
          {sideGroup('Sections', groups.sections)}
          {sideGroup('Tags', groups.tags)}
          {sideGroup('Flags', groups.flags)}
          {sideGroup('Unicode blocks', groups.blocks)}
        </aside>
      )}
      <div className="flex-1 min-w-0 flex flex-col" onKeyDown={onKey}>
        <div className="flex items-center gap-1.5 px-2 py-1.5 border-b border-gray-200 dark:border-gray-800">
          <IconBtn icon={PanelLeft} label={sidebar ? 'Hide the groups' : 'Show the groups'} active={sidebar} onClick={() => set({ sidebar: !sidebar })} className="hidden md:inline-flex" />
          <select aria-label="Group" value={group} onChange={(e) => set({ group: e.target.value })} className={cn(fieldCls, 'md:hidden', tight ? 'w-32' : 'w-36')}>
            {[...groups.main, ...groups.scripts, ...groups.sections].map(r => <option key={r.id} value={r.id}>{r.label}{r.count === undefined ? '' : ` (${r.count})`}</option>)}
            {[['Tags', groups.tags], ['Flags', groups.flags]].map(([name, rows]) => rows.length > 0 && <optgroup key={name} label={tr(name)}>{rows.map(r => <option key={r.id} value={r.id}>{r.label} ({r.count})</option>)}</optgroup>)}
            {groups.blocks.length > 0 && <optgroup label={tr('Unicode blocks')}>{groups.blocks.map(r => <option key={r.id} value={r.id}>{r.label} ({r.count}/{r.total})</option>)}</optgroup>}
          </select>
          <div className="relative flex-1 min-w-0 max-w-md">
            <Search size={14} className="absolute left-2 top-1/2 -translate-y-1/2 text-gray-500 dark:text-gray-400" />
            <input value={typed} onChange={(e) => set({ query: e.target.value })} placeholder={tight ? tr('Search') : `Search: ${searchEg}, ${hex(searchEg.codePointAt(0))}, a name, *.ss01, is:empty…`} aria-label="Search glyphs" list="studio-search-words"
              className={cn(fieldCls, 'pl-7 text-ellipsis', typed ? 'pr-7' : 'pr-1')} />
            <datalist id="studio-search-words">{SEARCH_WORDS.map(([w, d]) => <option key={w} value={w}>{d}</option>)}</datalist>
            {typed && <button type="button" aria-label="Clear the search" onClick={() => set({ query: '' })} className="absolute right-1.5 top-1/2 -translate-y-1/2 p-0.5 text-gray-500 dark:text-gray-400 hover:text-gray-700"><X size={13} /></button>}
          </div>
          <span className={cn('text-[11px] text-gray-500 dark:text-gray-400 tabular-nums whitespace-nowrap', tight && 'hidden')}>{count}{selCount > 1 ? ` · ${selCount} selected` : selCount === 1 && !many ? <span className="hidden xl:inline"> · {tr('double-click a glyph to open it')}</span> : ''}</span>
          {activeBlock && blockMissing.length > 0 && (
            <button type="button" onClick={addBlockMissing} title={`${activeBlock.name} · ${blockRangeLabel(activeBlock)}`}
              className="shrink-0 inline-flex items-center gap-1 px-2 h-8 rounded-md border border-dashed border-brand-400 text-[11px] text-brand-700 dark:text-brand-300 hover:bg-brand-50 dark:hover:bg-gray-800 whitespace-nowrap">
              <Plus size={12} /> {tr('Add the {n} missing', { n: blockMissing.length.toLocaleString() })}
            </button>
          )}
          <div className="ml-auto flex items-center gap-1">
            {roomy ? <>{captionSelect}{orderSelect}{view === 'grid' && sizeSlider}</> : (
              <Popover align="right" className="w-56 p-3 space-y-3" button={({ open, toggle }) => <IconBtn icon={SlidersHorizontal} label="How the glyphs show: caption, order, size" active={open} aria-expanded={open} onClick={toggle} />}>
                {tight && <div className="flex gap-1">{viewButtons}</div>}
                <label className="block text-[11px] text-gray-500 dark:text-gray-400">Under each glyph{captionSelect}</label>
                <label className="block text-[11px] text-gray-500 dark:text-gray-400">Order{orderSelect}</label>
                {view === 'grid' && <label className="block text-[11px] text-gray-500 dark:text-gray-400">Size{sizeSlider}</label>}
              </Popover>
            )}
            {!tight && viewButtons}
            <IconBtn icon={ListChecks} label="Select several: each tap adds a glyph or takes it away" active={many} onClick={() => setMany(m => !m)} className="hidden [@media(pointer:coarse)]:inline-flex" />
            <IconBtn icon={Plus} label="Add glyphs" of="add-glyphs" keys="Alt+N" onClick={onAddGlyphs} />
          </div>
        </div>

        {(many || (tight && q.trim())) && <div className="flex items-center gap-2 px-3 min-h-7 border-b border-gray-200 dark:border-gray-800 text-[11px] text-gray-600 dark:text-gray-300 tabular-nums"><span className="flex-1">{[q.trim() && count, many && `${selCount} selected`].filter(Boolean).join(' · ')}</span>{many && <button type="button" onClick={() => setMany(false)} className="h-8 px-2 font-semibold text-brand-700 dark:text-brand-300">{tr('Done')}</button>}</div>}
        {scriptPages.length > 0 && <div className="flex items-center gap-1.5 px-2 py-1 border-b border-gray-200 dark:border-gray-800 overflow-x-auto" role="toolbar" aria-label={tr('Tools for {script}', { script: scriptName(toolScript) })}><span className="text-[11px] text-gray-500 dark:text-gray-400 whitespace-nowrap">{tr('Tools for {script}', { script: scriptName(toolScript) })}</span>{scriptPages.map(p => <button key={p.id} type="button" title={tr(p.hint)} onClick={() => onScriptTools(toolScript, p.id)} className="shrink-0 px-2 h-8 rounded-md border border-gray-200 dark:border-gray-700 text-[11px] text-brand-700 dark:text-brand-300 hover:border-brand-400 whitespace-nowrap">{tr(p.label)}</button>)}</div>}

        <div ref={scrollRef} data-stage tabIndex={0} role="listbox" aria-multiselectable="true" aria-activedescendant={current !== null ? `font-glyph-${current}` : undefined} aria-label="Glyphs" className="flex-1 min-h-0 overflow-y-auto custom-scrollbar focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-400" onScroll={(e) => { const t = e.currentTarget.scrollTop; scrolled.set(scrollKey, t); setBox(b => ({ ...b, top: t })); }}>
          {!items.length && <p className="p-10 text-center text-sm text-gray-500 dark:text-gray-400">{lacks === null ? tr('No glyph matches.') : <>{tr('{n} is not in the font.', { n: `${String.fromCodePoint(lacks)} U+${lacks.toString(16).toUpperCase().padStart(4, '0')}` })} {onAddChars && <button type="button" onClick={() => onAddChars([lacks])} className="font-semibold text-brand-600 dark:text-brand-400 hover:underline">{tr('Add it')}</button>}</>}</p>}
          <div role="presentation" style={{ height: rowCount * rowH + 16, position: 'relative' }}>
            {view === 'grid' ? Array.from({ length: Math.max(0, last - first) }, (_, k) => first + k).flatMap(row => items.slice(row * cols, row * cols + cols).map((it, c) => {
              const idx = row * cols + c;
              const g = it.ghost ? null : project.glyphs[it.gid];
              const selected = !it.ghost && sel.has(it.gid);
              const meta = g?.meta || {};
              const style = { position: 'absolute', left: 8 + c * (cellW + gap), top: 8 + row * rowH, width: cellW, height: cellH, contain: 'strict' };
              return (
                <button key={it.key} type="button" {...optionOf(it, selected)} style={style}
                  onClick={(e) => click(e, idx)} onDoubleClick={() => !it.ghost && !many && onOpen(it.gid)} onContextMenu={(e) => hold(e, idx)}
                  title={it.ghost ? `${String.fromCodePoint(it.cp)} ${hex(it.cp)}: missing. Click to add it.` : `${g.name}${g.unicodes[0] !== undefined ? ` · ${hex(g.unicodes[0])}` : ''} · width ${g.advance}\nDouble-click to open it${meta.note ? `\n${meta.note}` : ''}`}
                  className={cn('group flex flex-col rounded-lg border text-left overflow-hidden transition-colors',
                    it.ghost ? 'border-dashed border-gray-300 dark:border-gray-700 text-gray-300 dark:text-gray-700 hover:border-brand-400 hover:text-brand-400'
                      : selected ? 'border-brand-500 ring-2 ring-brand-500/30 bg-brand-50 dark:bg-brand-950/60 text-gray-900 dark:text-white'
                        : 'border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 hover:border-gray-400 dark:hover:border-gray-600')}>
                  {meta.flag && <span className="h-1 w-full shrink-0" style={{ background: meta.flag }} />}
                  <span className="relative flex-1 min-h-0 flex items-center justify-center p-1">
                    {it.ghost ? <span className="text-2xl leading-none">{String.fromCodePoint(it.cp)}</span>
                      : info[it.gid]?.empty ? <span className="leading-none text-gray-400 dark:text-gray-500" style={{ fontSize: Math.round(cell * 0.42) }}><Stand>{charOf(g) || g.meta?.conjunct?.text || ''}</Stand></span>
                        : <GlyphThumb project={project} gid={it.gid} frame={frame} className="w-full h-full" />}
                    {!it.ghost && infoMark(info[it.gid], g, problems.has(it.gid), madeHere)}
                  </span>
                  <span className={cn('h-5 shrink-0 px-1 text-[11px] leading-5 truncate text-center border-t', selected ? 'border-brand-200 dark:border-brand-800' : 'border-gray-100 dark:border-gray-800', it.ghost ? '' : 'text-gray-500 dark:text-gray-400')}><Stand className="leading-none">{captionOf(project, it, caption)}</Stand></span>
                </button>
              );
            })) : items.slice(first, last).map((it, k) => {
              const idx = first + k;
              const g = it.ghost ? null : project.glyphs[it.gid];
              const selected = !it.ghost && sel.has(it.gid);
              const b = g ? inkBounds(project, it.gid) : null;
              return (
                <button key={it.key} type="button" {...optionOf(it, selected)} onClick={(e) => click(e, idx)} onDoubleClick={() => !it.ghost && !many && onOpen(it.gid)} onContextMenu={(e) => hold(e, idx)}
                  style={{ position: 'absolute', left: 8, right: 8, top: 8 + idx * rowH, height: rowH - 2 }}
                  className={cn('flex items-center gap-3 px-2 rounded-md text-left text-xs', selected ? 'bg-brand-100 dark:bg-brand-900 text-gray-900 dark:text-white' : 'hover:bg-gray-50 dark:hover:bg-gray-900 text-gray-700 dark:text-gray-300', it.ghost && 'text-gray-500 dark:text-gray-400 italic')}>
                  <span className="w-6 h-6 shrink-0">{it.ghost ? String.fromCodePoint(it.cp) : info[it.gid]?.empty ? <span className="text-lg leading-6 text-gray-400 dark:text-gray-500">{charOf(g) || g.meta?.conjunct?.text || ''}</span> : <GlyphThumb project={project} gid={it.gid} frame={frame} className="w-6 h-6" />}</span>
                  <span className="w-40 truncate">{it.ghost ? `${nameForChar(it.cp)} (missing)` : g.name}</span>
                  <span className="w-20 tabular-nums text-gray-500 dark:text-gray-400">{it.ghost ? hex(it.cp) : g.unicodes[0] !== undefined ? hex(g.unicodes[0]) : '—'}</span>
                  {g && <><span className="w-14 tabular-nums">{g.advance}</span><span className="w-14 tabular-nums text-gray-500 dark:text-gray-400">{b ? Math.round(b.xMin) : '—'}</span><span className="w-14 tabular-nums text-gray-500 dark:text-gray-400">{b ? Math.round(g.advance - b.xMax) : '—'}</span></>}
                  <span className="flex-1 truncate text-gray-500 dark:text-gray-400">{g?.meta?.note || ''}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};

// a cell for a screen reader: the grid keeps the focus and names the current one; a missing character is reached with Tab
const optionOf = (it, selected) => (it.ghost ? { role: 'option', 'aria-selected': false } : { role: 'option', 'aria-selected': selected, id: `font-glyph-${it.gid}`, tabIndex: -1, 'data-glyph': it.gid });

// small marks in a cell's corner: built from parts, outline problem, changed
const infoMark = (i, g, problem, madeHere) => (
  <span className="absolute top-0.5 right-0.5 flex gap-0.5">
    {i?.composite && <Puzzle size={10} className="text-quiet" aria-label="Built from parts" />}
    {problem && <span className="w-1.5 h-1.5 rounded-full bg-gray-300 dark:bg-gray-600" title="The outline could be tidier: see “Outlines to tidy”" />}
    {g.edited && !madeHere && <span className="w-1.5 h-1.5 rounded-full bg-brand-500" title="Changed" />}
    {g.meta?.noExport && <span className="text-[11px] leading-none text-gray-500 dark:text-gray-400" title="Left out of downloads">⊘</span>}
  </span>
);

export default FontTab;
