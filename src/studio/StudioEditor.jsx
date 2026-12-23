// The Studio's editor window, laid out as FontLab's: menus, the toolbar across the top, the font
// map at the left, the canvas in the middle with the preview under it, panels at the right.

import { buildHangul, missingJamo } from '../fontlab/engine/hangul';
import { makeVerticalForms } from '../fontlab/engine/vertical';
import { placeMarks, scriptsWithMarks } from '../fontlab/engine/anchors';
import React, { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ChevronDown, House, Undo2, Redo2, Download, Play, AlertTriangle, CheckCircle2, X, Plus, PenTool, Grid3x3, Type, ListChecks, Sun, Moon, Replace, Columns2, FileText, Combine, Bold, Sparkles, Shapes } from 'lucide-react';
import toast from 'react-hot-toast';
import { useNarrow } from './useDismiss';
import { cn, plural, tabKeys } from '../utils/utils';
import { familyName, glyphBounds, hasInk, resolveContours } from '../fontlab/engine/project';
import { setOutline, duplicateGlyphs, decompose, addGlyph, setSpacing } from '../fontlab/engine/edits';
import { correctDirections, reverseContour } from '../fontlab/engine/outline';
import { setMeta } from '../fontlab/engine/source';
import { checkProject } from '../fontlab/engine/health';
import { addExtrema, addInflections, setStartPoint, roundPoints, cleanUp, harmonize, balance, alignPoints, distributePoints, sortContours, addIntersections } from '../fontlab/engine/contourOps';
import { setPointType } from '../fontlab/engine/drawTools';
import { loadPathOps, pathOpsReady, removeOverlapsIn, combineContours } from '../fontlab/engine/pathops';
import { resolveMetrics } from '../fontlab/engine/metricsExpr';
import { autoSides } from '../fontlab/engine/autoSides';
import { deletePoints, allKeys, contoursOfSelection, parseKey, getCopied, setCopied } from '../fontlab/editorOps';
import { mastersOf, masterAsProject, masterProjects } from '../fontlab/engine/masters';
import { buildableCharacters, buildFromRecipe, detectComposites, toComponents } from '../fontlab/engine/recipes';
import { useT } from '../fontlab/i18n';
import { SCRIPT_BY_ID, mainScriptOf, spacingText } from '../fontlab/engine/scripts';
import { scriptOfGroup } from './scriptTools';
import { blockByName } from '../fontlab/engine/unicodeBlocks';
import { useCompiledFont, verticalFrame, charOf } from '../fontlab/labUtils';
import { clusterScriptsOf } from '../fontlab/engine/conjuncts';
import { refreshConjuncts } from '../fontlab/engine/conjunctBuilder';
import { buildFontFile, defaultFileStem } from '../fontlab/labExport';
import { MENUS, commandForKey, canRun, typingIn, copyGlyphs, pasteGlyphs, pasteContours, builtFrom, deleteGlyphs, editMaster, conjunctLine } from './commands';
import { MenuBar, IconBtn, Popover, CommandList } from './ui';
import CommandPalette from './CommandPalette';
import FontTab from './FontTab';
import TextTab from './TextTab';
import Inspector from './Inspector';
import ProgressTab from './ProgressTab';
import KerningTab from './KerningTab';
import AddGlyphsDialog from './AddGlyphsDialog';
import ExportDialog from './ExportDialog';
import { targetChars, glyphListForCps, letterOrder, isBlank } from './glyphSets';
import { shownAdvance } from './ghost';
import { tracePicture } from './imageLayer';
import TraceSheetDialog from './TraceSheetDialog';
import StudioToolbar from './StudioToolbar';
import { TOOLS, LINE_TOOLS } from './tools';
import FontMapPanel from './FontMapPanel';
import PreviewPanel from './PreviewPanel';
import { MastersPanel, ElementsPanel } from './ElementsPanel';
import ConjunctTab from './ConjunctTab';
import PicturesDialog from './PicturesDialog';
import HelpPanel from './HelpPanel';
import { EndsPanel, StretchPanel, WritingGuidesPanel } from './LivePanel';
import { drawGroups, nextToDraw } from './drawingOrder';
import { trail, useTrail, useBackCloses } from './trail';
const ActionsDialog = lazy(() => import('./ActionsDialog'));
const ScriptDialog = lazy(() => import('./ScriptDialog'));
const GenerateDialog = lazy(() => import('./GenerateDialog'));

// Pages from the earlier Font Lab that still do their job inside Studio tabs
const InfoTab = lazy(() => import('./InfoTab'));
const DesignTab = lazy(() => import('./DesignTab'));
const FormsTab = lazy(() => import('./FormsTab'));
const StylesTab = lazy(() => import('./StylesTab'));
const FeaturesTab = lazy(() => import('./FeaturesTab'));
const CheckMode = lazy(() => import('../fontlab/CheckMode'));

const FIXED_TABS = [
  { id: 'progress', type: 'progress', label: 'Progress', icon: ListChecks },
  { id: 'font', type: 'font', label: 'Font', icon: Grid3x3 },
];
const PAGE_TABS = {
  conjunct: { label: 'Conjuncts', icon: Combine },
  forms: { label: 'Forms', icon: Shapes },
  features: { label: 'Features', icon: Replace },
  kerning: { label: 'Kerning', icon: Columns2 },
  design: { label: 'Design', icon: Sparkles },
  styles: { label: 'Styles', icon: Bold },
  info: { label: 'Info', icon: FileText },
};
const defaultText = (p) => spacingText(mainScriptOf(p));
let tabSeq = 1;

const Loading = () => <div className="p-10 text-center text-sm text-gray-500">Loading…</div>;

const titled = (s) => (s ? s[0].toUpperCase() + s.slice(1).replace(/-/g, ' ') : '');
/** The step buttons at the top: back, forward, and where one has been. */
const Steps = () => {
  const t = useT(); const { behind, ahead } = useTrail();
  return (
    <div className="flex items-center mr-1">
      <IconBtn icon={ArrowLeft} label={behind ? `Back to ${behind}` : behind === '' ? 'Close what is open' : 'Back'} keys="Alt+←" disabled={behind === null} onClick={() => trail.back()} />
      <IconBtn icon={ArrowRight} label={ahead ? `Forward to ${ahead}` : 'Forward'} keys="Alt+→" disabled={ahead === null} onClick={() => trail.forward()} />
      <Popover button={({ toggle }) => <IconBtn icon={ChevronDown} label="Where I have been" onClick={toggle} className="w-5 max-sm:hidden" size={13} />} className="w-56 max-h-80 overflow-y-auto">
        {({ close }) => <div className="p-1"><p className="px-2 py-1 text-[11px] text-gray-500">{t('Where I have been')}</p>{trail.list().slice(-25).reverse().map(x => <button key={x.i} type="button" aria-current={x.now ? 'step' : undefined} onClick={() => { close(); trail.jump(x.i); }} className={cn('block w-full truncate rounded-md px-2 py-1.5 text-left text-xs', x.now ? 'bg-brand-50 dark:bg-brand-900/40 font-medium text-brand-700 dark:text-brand-300' : 'text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800')}>{x.label}</button>)}</div>}
      </Popover>
    </div>
  );
};

/** Text cut to so many characters as a reader counts them (an emoji or a letter with its sign is one). */
const cut = (s, n) => { const cs = typeof Intl !== 'undefined' && Intl.Segmenter ? [...new Intl.Segmenter().segment(s)].map(x => x.segment) : [...s]; return cs.length > n ? `${cs.slice(0, n).join('')}…` : s; };
/** What a glyph is called on a tab: its character, its conjunct or its name. */
const shownName = (g) => charOf(g) || g.meta?.conjunct?.text || g.name;

const StudioEditor = ({ docApi, place = null, openAt = null, startWith = null, onHome, onAddFont, onTester, onCompare, onChrome, darkMode, onToggleDark }) => {
  const tr = useT();
  const { doc, apply, undo, redo, jump, saved, saveError, retrySave, revert, selectionRef, uiRef, resumedUi } = docApi;
  const project = doc.project;
  const docKey = doc.key || doc.id;

  // ---------------------------------------------------------------------------
  // Window state (kept when leaving the Studio and coming back)
  // ---------------------------------------------------------------------------
  const [ui, setUi] = useState(() => resumedUi || {
    tabs: [...FIXED_TABS, { id: 'text1', type: 'text', text: defaultText(project), mode: 'draw' }],
    active: !doc.original && drawGroups(project).every(q => !q.done) ? 'progress' : 'font', // nothing drawn: start with what to draw
    map: true, preview: typeof window === 'undefined' || window.innerHeight >= 700, lastTools: {},
    current: null, tool: 'points', inspector: typeof window === 'undefined' || window.innerWidth >= 768, // on phones it slides over the page, so it starts closed
    display: { fill: true, points: true, metrics: true, kerning: true }, snap: true,
  });
  uiRef.current = ui;
  const madeHere = !doc.original; // a font begun in the Studio, not opened from a file
  const patchUi = useCallback((patch) => setUi(u => ({ ...u, ...(typeof patch === 'function' ? patch(u) : patch) })), []);
  const [gridPicked, setGridSelState] = useState(() => new Set(ui.current !== null ? [ui.current] : []));
  const [pointSel, setPointSel] = useState(() => new Set());
  const narrow = useNarrow(1100);
  const [palette, setPalette] = useState(false);
  const [problemsOpen, setProblemsOpen] = useState(false);
  const [dialog, setDialog] = useState(startWith === 'sheet' ? 'trace-sheet' : null); // 'add' | 'export' | 'trace-sheet'
  const [tracing, setTracing] = useState(false);
  const [pictures, setPictures] = useState(() => (startWith === 'pictures' ? { files: [], gid: null } : null)); // the Letters from pictures dialog
  const [zoom, setZoom] = useState(null);
  const [zoomTo, setZoomTo] = useState(null);
  const [focusText, setFocusText] = useState(0);
  const [status, setStatus] = useState(null);
  const [lastId, setLastId] = useState(null); // the command Repeat runs again, on the glyph that is open then
  // an undo can take away glyphs that were selected
  const gridSel = useMemo(() => { const live = [...gridPicked].filter(i => project.glyphs[i] && !project.glyphs[i].removed); return live.length === gridPicked.size ? gridPicked : new Set(live); }, [gridPicked, project.glyphs]);
  const listedRef = useRef([]); const onListed = useCallback((gids) => { listedRef.current = gids; }, []); // the glyphs the Font tab shows
  const placed = useRef(null);
  const current = ui.current !== null && project.glyphs[ui.current] && !project.glyphs[ui.current].removed ? ui.current : null;
  const tab = ui.tabs.find(t => t.id === ui.active) || ui.tabs[1];
  const onFontTab = tab.type === 'font';
  const setCurrent = useCallback((gid) => patchUi({ current: gid }), [patchUi]);
  const setGridSel = (s, gid = null) => { setGridSelState(s); if (gid !== null) setCurrent(gid); };
  const setTab = useCallback((id, patch) => patchUi(u => ({ tabs: u.tabs.map(t => (t.id === id ? { ...t, ...patch } : t)) })), [patchUi]);
  // undo brings back the point selection it was made with
  selectionRef.current = { current, points: [...pointSel] };
  const restored = useRef(doc.restore); // one used before the editor opened (coming back to the Studio) is over
  const keepPoints = useRef(null); // the glyph an undo goes to with its points
  useEffect(() => {
    if (!doc.restore || doc.restore === restored.current) return;
    restored.current = doc.restore;
    const to = doc.restore.current;
    if (to !== undefined && to !== null && to !== current) { keepPoints.current = to; setCurrent(to); }
    setPointSel(new Set(doc.restore.points || []));
  }, [doc.restore]); // eslint-disable-line react-hooks/exhaustive-deps
  // points of another glyph, or of a page one left, are not selected
  useEffect(() => { const back = keepPoints.current; keepPoints.current = null; if (back !== null && back === current) return; setPointSel(s => (s.size ? new Set() : s)); }, [current, tab.id]);

  // the shape tools cut and join the parts of conjuncts; those made before they came are made again
  useEffect(() => {
    const early = !pathOpsReady(); const at = project;
    loadPathOps().then(() => { if (early) apply((p) => (p === at ? p : refreshConjuncts(p)), 'Built conjuncts', { record: false }); }).catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const compiled = useCompiledFont(project);
  // The master drawn in text tabs: its outlines and widths are shown and edited there; changes to
  // anything else (kerning, groups) go to the project as usual
  const masterInfo = useMemo(() => mastersOf(project), [project]);
  const master = masterInfo.masters.some(m => m.name === ui.master) ? ui.master : null;
  const shown = useMemo(() => (master ? masterAsProject(project, master) : project), [project, master]);
  const masterCompiled = useCompiledFont(master ? shown : null); // compiled only when a master is shown
  const shownCompiled = master ? masterCompiled : compiled;
  const applyShown = useCallback((fn, label, opts) => {
    if (!master) return apply(fn, label, opts);
    let left = [];
    const done = apply((p) => { const res = editMaster(p, master, fn); left = res.left; return res.project; }, `${label} (${master})`, opts);
    if (left.length) toast(`${plural(left.length, 'glyph')} built from parts left as ${left.length === 1 ? 'it was' : 'they were'}: every master shares the parts. Show ${masterInfo.mainName} to change them.`, { id: 'master-parts', duration: 6000 });
    return done;
  }, [apply, master, masterInfo.mainName]);
  const issues = useMemo(() => checkProject(project, { madeHere }), [project, madeHere]);
  const problemCount = issues.filter(i => i.severity !== 'info').length; // tips on tidier outlines are not problems

  // the tab that opens comes into sight in the strip
  const strip = useRef(null);
  useEffect(() => { strip.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [tab.id]);
  // scripts and the tools that make glyphs work on the font itself, whichever master is shown
  const sayMain = () => { if (master) toast(`This changes ${masterInfo.mainName}, not ${master}.`, { id: 'main-master', duration: 5000 }); };

  // Full canvas: only the menus, the tools and the letter
  const full = !!ui.full && tab.type === 'text';
  useEffect(() => { onChrome?.(full ? 'full' : 'editor'); }, [full]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => onChrome?.(null), []); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------------------------------------------------------------------------
  // Tabs
  // ---------------------------------------------------------------------------
  const openTab = (type, given = {}) => {
    // the Forms page opens on the script the font table shows
    const from = type === 'forms' && !given.script ? scriptOfGroup(ui.tabs.find(t => t.type === 'font')?.group, blockByName) : null;
    const patch = from ? { ...given, script: from } : given;
    const has = ui.tabs.find(t => t.type === type);
    if (has) { patchUi(u => ({ active: has.id, tabs: u.tabs.map(x => (x.id === has.id ? { ...x, ...patch } : x)) })); return; }
    const t = { id: type, type, ...patch };
    patchUi(u => ({ tabs: [...u.tabs, t], active: t.id }));
  };
  const newTextTab = (text) => {
    const id = `text${++tabSeq}${Date.now().toString(36)}`;
    patchUi(u => ({ tabs: [...u.tabs, { id, type: 'text', text: text ?? defaultText(project), mode: 'draw' }], active: id }));
  };
  const closeTab = (id) => patchUi(u => {
    const t = u.tabs.find(x => x.id === id);
    if (!t || FIXED_TABS.some(f => f.id === id)) return {};
    const tabs = u.tabs.filter(x => x.id !== id);
    const at = u.tabs.findIndex(x => x.id === id);
    return { tabs, active: u.active === id ? tabs[Math.max(0, at - 1)].id : u.active };
  });
  // the glyphs in the order the grids show them, and the letter to begin with
  const groups = useMemo(() => drawGroups(project), [project]);
  const order = useMemo(() => letterOrder(project), [project]);
  const firstUp = useMemo(() => nextToDraw(groups), [groups]);
  const startGid = () => current ?? firstUp?.gid ?? order[0] ?? 0;
  /** Open a glyph for drawing: in the text tab, with its neighbours. */
  // the neighbours a letter was lent for spacing go when it is drawn on
  const alone = (t) => (t.lent || (t.glyphWindow && t.text === defaultText(project)) ? { mode: 'draw', text: '/?', lent: false } : { mode: 'draw' });
  const openGlyph = (gid) => {
    setCurrent(gid);
    setGridSelState(new Set([gid]));
    // FontLab's Glyph window: the glyph on its own, large, in a tab that follows the current glyph
    // (Tab or the arrows in the line move on; text tabs keep the glyph in a line of text)
    const win = ui.tabs.find(t => t.glyphWindow);
    if (win) { patchUi(u => ({ active: win.id, lastText: win.id, tabs: u.tabs.map(t => (t.id === win.id ? { ...t, ...alone(t), activeIdx: undefined, view: null } : t)) })); return; }
    const id = `glyph${++tabSeq}${Date.now().toString(36)}`;
    patchUi(u => ({ tabs: [...u.tabs.slice(0, 2), { id, type: 'text', text: '/?', mode: 'draw', glyphWindow: true }, ...u.tabs.slice(2)], active: id, lastText: id }));
  };
  const openConjunct = (text) => patchUi(u => {
    const has = u.tabs.find(t => t.type === 'conjunct');
    return has ? { active: has.id, tabs: u.tabs.map(t => (t === has && text ? { ...t, text } : t)) } : { active: 'conjunct', tabs: [...u.tabs, { id: 'conjunct', type: 'conjunct', text }] };
  });
  /** Take a drawing tool: it works on the canvas, so the glyph opens when another view is up. */
  const pickTool = (id) => {
    const group = TOOLS.find(t => t.id === id)?.group;
    patchUi(u => ({ tool: id, lastTools: { ...(u.lastTools || {}), [group]: id } }));
    if (tab.type !== 'text') openGlyph(startGid()); else pickMode('draw');
  };
  /** Draw, side bearings or kerning. A glyph alone gets neighbours to space it against. */
  const pickMode = (mode) => {
    const line = (t) => {
      if (mode === 'draw') { const next = alone(t); return next.text ? { ...t, ...next, view: null, activeIdx: undefined } : { ...t, mode }; }
      return (t.text || '').trim() === '/?' ? { ...t, mode, text: defaultText(project), lent: true, view: null, activeIdx: undefined } : { ...t, mode };
    };
    if (mode !== 'draw') patchUi(u => ({ lastTools: { ...(u.lastTools || {}), line: mode } }));
    if (tab.type === 'text') { patchUi(u => ({ tabs: u.tabs.map(t => (t.id === tab.id ? line(t) : t)) })); return; }
    const to = ui.tabs.find(t => t.type === 'text' && !t.glyphWindow);
    if (!to) { const id = `text${++tabSeq}${Date.now().toString(36)}`; patchUi(u => ({ tabs: [...u.tabs, { id, type: 'text', text: defaultText(project), mode }], active: id, current: u.current ?? startGid() })); } else patchUi(u => ({ active: to.id, current: u.current ?? startGid(), tabs: u.tabs.map(t => (t.id === to.id ? line(t) : t)) }));
  };
  useEffect(() => { if (tab.type === 'text' && ui.lastText !== tab.id) patchUi({ lastText: tab.id }); }, [tab.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // the rest of the app asked for a glyph ("Edit in Studio" in the glyph viewer)
  useEffect(() => { if (openAt && project.glyphs[openAt.gid]) openGlyph(openAt.gid); }, [openAt]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------------------------------------------------------------------------
  // Editing helpers for commands
  // ---------------------------------------------------------------------------
  const g = current !== null ? project.glyphs[current] : null;
  const hasClusters = useMemo(() => clusterScriptsOf(project).length > 0, [project.glyphs]); // eslint-disable-line react-hooks/exhaustive-deps
  const frame = useMemo(() => verticalFrame(project), [project]);
  const masterList = useMemo(() => { const ps = masterInfo.masters.length ? masterProjects(project) : [project]; return masterInfo.all.map((m, i) => ({ name: m.name, main: m.main, project: ps[i] || project })); }, [project, masterInfo]);
  // the preview starts with the open glyph and letters that are drawn, so it is never blank
  const previewSample = useMemo(() => {
    const isDrawn = (x) => hasInk(project, x) && x.unicodes[0] > 0x20 && x.unicodes[0] !== 0x25CC;
    const all = project.glyphs.filter(isDrawn);
    const sample = SCRIPT_BY_ID[mainScriptOf(project)]?.sample || 'Hamburgefonstiv';
    const have = new Set(all.flatMap(x => x.unicodes));
    const words = sample.split(' ').filter(w => [...w].every(c => have.has(c.codePointAt(0)))); // the words that can be written
    if (words.length) return words.join(' ');
    const cur = g && isDrawn(g) ? [String.fromCodePoint(g.unicodes[0])] : [];
    return [...cur, ...all.filter(x => x !== g).slice(0, 14).map(x => String.fromCodePoint(x.unicodes[0]))].join(' ');
  }, [project, g]);
  // what to draw next: the rest of the letter's group, then the next group
  const upNext = useMemo(() => (g && (g.contours?.length || g.components?.length) ? nextToDraw(groups, current) : null), [groups, g, current]);
  // a narrow window (or a page zoomed in) keeps room for the drawing: one side panel at a time
  const mapShown = ui.map !== false && !(narrow && ui.inspector);
  const togglePanel = (id) => patchUi(u => (id === 'map' ? { map: !mapShown, ...(narrow && !mapShown ? { inspector: false } : {}) } : { [id]: !u[id] }));
  // some of the outline commands also say how much they changed: { contours, added }
  const editContours = (fn, label) => {
    if (current === null) return;
    applyShown((p) => { const cur = p.glyphs[current]; const made = fn(cur.contours); const next = Array.isArray(made) ? made : made?.contours; return next && next !== cur.contours ? setOutline(p, current, { contours: next }) : p; }, label);
  };
  const drawing = tab.type === 'text' && (tab.mode || 'draw') === 'draw'; // points are on screen only here
  const keysOrAll = () => (drawing && pointSel.size ? pointSel : null);
  const pickedContours = () => [...new Set([...pointSel].map(k => parseKey(k)[0]))];
  const withPathOps = (fn) => loadPathOps().then(fn).catch((err) => toast.error(`The shape tools could not load: ${err?.message || err}`));
  // the glyphs a command works on: those one can see, so none on the other pages
  const targets = () => (onFontTab ? [...gridSel] : tab.type === 'text' && current !== null ? [current] : []);
  // the Font tab shows the main master, a text tab the one picked: what is seen is what is changed
  const seen = tab.type === 'text' ? shown : project; const applySeen = tab.type === 'text' ? applyShown : apply;
  const addChars = (cps) => {
    const list = glyphListForCps(cps, project);
    if (!list.length) return;
    apply((p) => list.reduce((acc, it) => addGlyph(acc, { name: it.name, unicodes: it.unicodes }), p), list.length === 1 ? `Added ${list[0].name}` : `Added ${plural(list.length, 'glyph')}`);
  };
  // Pictures of letters (dropped, pasted or picked): the dialog traces them into their glyphs.
  // With `gid` the picture is of that glyph; without, each file goes to the letter it is named after
  const openPictures = (files, gid = null) => setPictures({ files: files || [], gid: gid !== null && (files || []).length < 2 ? gid : null });
  const tracePictureNow = async () => {
    const gid = current;
    const img = gid !== null ? project.glyphs[gid]?.meta?.image : null;
    if (!img) return;
    setTracing(true);
    try {
      const cs = await tracePicture(img, { threshold: tab.traceAuto === false ? (tab.traceThreshold ?? 128) : 'smart', invert: !!tab.traceInvert, smooth: tab.traceSmooth ?? 2, edge: !!tab.traceEdge });
      if (!cs.length) toast(tr('Nothing dark enough to trace. Try another threshold.'), { id: 'img' });
      else {
        const done = applyShown((p) => pasteContours(p, gid, { contours: cs }).project, 'Traced the picture');
        setPointSel(new Set());
        patchUi({ tool: 'points' });
        if (done) toast.success(`${tr('Traced')}: ${cs.length}`, { id: 'img' });
      }
    } catch (err) { toast.error(err?.message || String(err), { id: 'img' }); } finally { setTracing(false); }
  };
  // pasting a picture (a screenshot, a copied scan) into a text tab places it behind the glyph; anything
  // else pastes what was copied in the Studio (copying here takes the clipboard, so the newest copy counts)
  const pasteSoon = useRef(null);
  useEffect(() => {
    const onPaste = (e) => {
      if (typingIn(e) || dialog || pictures || palette) return;
      const wanted = pasteSoon.current !== null; clearTimeout(pasteSoon.current); pasteSoon.current = null;
      const item = tab.type !== 'text' ? null : [...(e.clipboardData?.items || [])].find(it => it.kind === 'file' && /^image\//.test(it.type));
      const f = item?.getAsFile();
      if (f) { e.preventDefault(); openPictures([f], current); return; }
      const c = wanted && commands.find(x => x.id === 'paste'); const ok = c ? canRun(c, ctx) : false;
      if (ok === true) { e.preventDefault(); run(c); } else if (typeof ok === 'string') toast(ok, { id: 'cmd-why' });
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  });

  const handOff = async () => {
    const buffer = await buildFontFile(project);
    return onAddFont({ buffer, fileName: `${defaultFileStem(project)}.ttf`, projectId: doc.id, name: `${familyName(project)} (edited)` });
  };

  const noGlyph = 'Open a glyph first';
  const drawOnly = () => (tab.type !== 'text' ? 'Works in a text tab' : !g ? noGlyph : g.components?.length ? 'This glyph is built from parts: decompose it first' : true);
  const needPoints = (n = 1) => () => { const d = drawOnly(); if (d !== true) return d; if (!drawing) return 'Works in Draw mode, where the points are'; return pointSel.size >= n ? true : n === 1 ? 'Select points first' : `Select at least ${n} points`; };
  const needContour = () => { const d = drawOnly(); if (d !== true) return d; return g.contours.length ? true : 'The glyph has no contours yet'; };

  // the other styles of a variable font go by the order of the points, so it can't change in a glyph that varies
  const varies = (gid) => !!project.glyphs[gid]?.vars && !(master && tab.type === 'text');
  const inOrder = (when) => () => { const d = when(); return d === true && varies(current) ? 'This glyph varies: its points must keep their order' : d; };
  /** Go to the next or previous glyph. A line of the person's own stays as it is: the glyph opens beside it. */
  const stepTo = (by) => {
    const n = order[order.indexOf(current) + by]; if (n === undefined) return;
    if (tab.type === 'text' && !(tab.text || '').includes('/?')) { openGlyph(n); return; }
    setCurrent(n); setGridSelState(new Set([n]));
    if (tab.type === 'text') setTab(tab.id, { activeIdx: undefined });
  };

  // ---------------------------------------------------------------------------
  // Commands (one list for menus, palette and keys)
  // ---------------------------------------------------------------------------
  const ctx = { project, current, pointSel, gridSel, tab };
  const commands = useMemo(() => {
    const C = [];
    const add = (menu, list) => list.forEach(c => C.push(c === '-' ? { sep: true, menu } : { ...c, menu, menuLabel: MENUS.find(m => m.id === menu)?.label }));
    const last = () => C.find(c => c.id === lastId);
    add('file', [
      { id: 'home', label: 'All projects', run: onHome },
      { id: 'export', label: 'Export font…', keys: 'Ctrl+E', hint: 'TTF, OTF, WOFF2, web kit, UFO', run: () => setDialog('export') },
      { id: 'save-gsx', label: 'Download the project (.gsx)', hint: 'Keep it elsewhere or open it on another computer', run: () => import('./gsxFile').then(m => m.downloadGsx(doc)).catch(e => toast.error(`The project could not be downloaded: ${e?.message || e}`)) },
      { id: 'use', label: 'Open with the other fonts', hint: 'Use the font in the Glyphs, Overview and Tester', run: async () => { try { await handOff(); toast.success('The edited font is open with your other fonts.'); } catch (e) { toast.error(`Could not open it: ${e?.message || e}`); } } },
      { id: 'tester', label: 'Try in the Type Tester', run: async () => { try { await handOff(); onTester(); } catch (e) { toast.error(`${e?.message || e}`); } } },
      { id: 'compare', label: 'Compare with the original', when: () => (doc.original ? true : 'This font was made here: there is no original'), run: async () => { try { const id = await handOff(); onCompare({ editedId: id, originalBuffer: doc.original, originalName: doc.sourceName, sourceKey: doc.sourceKey }); } catch (e) { toast.error(`${e?.message || e}`); } } },
      { id: 'revert', label: 'Start over from the original', when: () => (doc.original ? true : 'This font was made here: there is no original'), run: () => { if (window.confirm('Go back to the original font, without the changes made in this project? Undo brings them back.')) revert(); } },
    ]);
    add('edit', [
      { id: 'undo', label: doc.past.length ? `Undo ${doc.past[doc.past.length - 1].label}` : 'Undo', keys: 'Ctrl+Z', when: () => (doc.past.length ? true : 'Nothing to undo'), run: undo },
      { id: 'redo', label: doc.future.length ? `Redo ${doc.future[0].label}` : 'Redo', keys: ['Ctrl+Shift+Z', 'Ctrl+Y'], when: () => (doc.future.length ? true : 'Nothing to redo'), run: redo },
      { id: 'repeat', label: last() ? `Repeat: ${last().label}` : 'Repeat the last command', keys: 'Ctrl+Alt+R', when: () => (last() ? canRun(last(), ctx) : 'No command yet'), run: () => last()?.run(ctx), noRepeat: true },
      { id: 'copy', label: 'Copy', keys: 'Ctrl+C', when: () => (targets().length ? true : onFontTab ? 'Select glyphs' : noGlyph), run: () => {
        // the computer's clipboard gets the letters as text, so a picture copied earlier is not pasted instead
        navigator.clipboard?.writeText(targets().map(i => shownName(project.glyphs[i])).join(' ')).catch(() => {});
        if (onFontTab) { setCopied(copyGlyphs(project, [...gridSel], docKey)); toast(`Copied ${plural(gridSel.size, 'glyph')}`, { id: 'copy' }); return; }
        const own = shown.glyphs[current].contours;
        const cs = drawing && pointSel.size && !g.components?.length ? contoursOfSelection(own, pointSel).map(i => own[i]) : resolveContours(shown, current);
        if (!cs.length) { toast('The glyph has no contours yet', { id: 'copy' }); return; }
        setCopied({ kind: 'contours', contours: cs, upm: project.upm }); toast(`Copied ${plural(cs.length, 'contour')}`, { id: 'copy' });
      }, noRepeat: true },
      { id: 'paste', label: 'Paste', keys: 'Ctrl+V', when: () => (!getCopied() ? 'Copy something first' : targets().length ? true : onFontTab ? 'Select glyphs' : noGlyph), run: () => {
        const c = getCopied();
        if (!c) return;
        if (c.kind === 'glyphs') {
          const to = targets();
          if (!to.length) return;
          applySeen((p) => pasteGlyphs(p, to, c, { doc: docKey, flat: !onFontTab && !!master }), `Pasted into ${plural(to.length, 'glyph')}`);
          return;
        }
        if (current === null) return;
        let n0 = 0;
        const done = applySeen((p) => { const res = pasteContours(p, current, c); n0 = res.from; return res.project; }, 'Pasted contours');
        if (done && drawing) setPointSel(new Set(c.contours.flatMap((cc, i) => cc.map((_, pi) => `${n0 + i}:${pi}`))));
      }, noRepeat: true },
      { id: 'delete', label: onFontTab ? 'Delete glyphs' : 'Delete points', keys: ['Delete', 'Backspace'], when: () => (onFontTab ? (gridSel.size ? true : 'Select glyphs') : drawing && pointSel.size ? true : 'Select points'), run: () => {
        if (onFontTab) {
          const ids = [...gridSel].filter(i => i > 0);
          if (!ids.length) { toast('.notdef can’t be deleted: every font needs it for characters it lacks.', { id: 'cmd-why' }); return; }
          const users = builtFrom(project, ids).length;
          if (!window.confirm(`Delete ${plural(ids.length, 'glyph')}?${users ? ` ${plural(users, 'glyph')} built from ${ids.length === 1 ? 'it' : 'them'} will keep ${users === 1 ? 'its' : 'their'} shape, as contours.` : ''} You can undo this.`)) return;
          apply((p) => deleteGlyphs(p, ids), `Deleted ${plural(ids.length, 'glyph')}`);
          setGridSelState(new Set());
          return;
        }
        editContours(cs => deletePoints(cs, pointSel), 'Deleted points'); setPointSel(new Set());
      } },
      { id: 'select-all', label: 'Select all', keys: 'Ctrl+A', when: () => (onFontTab ? true : !g || tab.type !== 'text' ? noGlyph : drawing ? true : 'Works in Draw mode'), run: () => { if (onFontTab) setGridSelState(new Set(listedRef.current)); else setPointSel(allKeys(shown.glyphs[current].contours)); }, noRepeat: true },
    ]);
    add('glyph', [
      { id: 'add-glyphs', label: 'Add glyphs…', keys: 'Alt+N', hint: 'Characters, code points, names', run: () => setDialog('add') },
      { id: 'duplicate', label: 'Duplicate', keys: 'Ctrl+D', when: () => (targets().length ? true : 'Select a glyph'), run: () => { const ids = targets(); apply((p) => duplicateGlyphs(p, ids), `Duplicated ${plural(ids.length, 'glyph')}`); } },
      { id: 'build-hangul', label: 'Build Hangul syllables from jamo', hint: '가 각 … 힣 made of the initial, vowel and final the font has', run: () => {
        const miss = missingJamo(project);
        const need = [...miss.l, ...miss.v, ...miss.t];
        if (need.length) { toast.error(`Draw these jamo first: ${[...new Set(need)].map(cp => String.fromCodePoint(cp)).join(' ')}`); return; }
        // the syllables the font aims for or has, else all 11,172
        const aim = targetChars(project.design?.targets).filter(cp => cp >= 0xAC00 && cp <= 0xD7A3);
        const has = project.glyphs.flatMap(g => g.unicodes).filter(cp => cp >= 0xAC00 && cp <= 0xD7A3);
        const cps = [...new Set([...aim, ...has])];
        const res = buildHangul(project, { cps: cps.length ? cps : null });
        if (!res.built) { toast.error('Every syllable is drawn by hand already.'); return; }
        apply(() => res.project, `Built ${plural(res.built, 'Hangul syllable')}`);
        toast.success(`${plural(res.built, 'syllable')} built from jamo${res.skipped ? `; ${res.skipped} drawn by hand were left alone` : ''}. Redraw a jamo and every syllable with it follows.`);
      } },
      { id: 'build-accents', label: 'Add accented letters from parts…', hint: 'À Á Â … built from the letters and accents the font has', run: () => {
        const list = buildableCharacters(project);
        if (!list.length) { toast('Every accented letter the font could build is there already.'); return; }
        const make = (p) => list.reduce((acc, { cp, recipe }) => { const q = addGlyph(acc.p, { unicodes: [cp] }); const gid = q.glyphs.length - 1; const res = buildFromRecipe(setMeta(q, [gid], { recipe }), gid, recipe, { linked: true }); return res.error ? { ...acc, failed: [...acc.failed, String.fromCodePoint(cp)] } : { ...acc, p: res.project }; }, { p, failed: [] });
        const { p: next, failed } = make(project); const n = list.length - failed.length;
        if (n) { apply(() => next, `Added ${plural(n, 'accented letter')}`); toast.success(`${plural(n, 'accented letter')} built from parts.`); }
        if (failed.length) toast.error(`Could not be built: ${failed.join(' ')}`);
      } },
      { id: 'build-recipes', label: 'Rebuild from recipes', hint: 'The selected glyphs that have a recipe', when: () => (targets().some(i => project.glyphs[i].meta?.recipe) ? true : 'No selected glyph has a recipe'), run: () => {
        const ids = targets().filter(i => project.glyphs[i].meta?.recipe);
        const failed = [];
        const next = ids.reduce((acc, i) => { const res = buildFromRecipe(acc, i, acc.glyphs[i].meta.recipe, { linked: true }); if (!res.error) return res.project; failed.push(`${acc.glyphs[i].name}: ${res.error}`); return acc; }, project);
        if (failed.length < ids.length) apply(() => next, `Rebuilt ${plural(ids.length - failed.length, 'glyph')} from recipes`);
        if (failed.length) toast.error(`Not rebuilt: ${failed.slice(0, 3).join('; ')}${failed.length > 3 ? ` and ${failed.length - 3} more` : ''}`);
      } },
      { id: 'find-composites', label: 'Find glyphs made of copies', hint: 'Outlines that repeat other glyphs become parts', run: () => {
        const found = detectComposites(project);
        if (!found.length) { toast('No glyph is made of copies of others.'); return; }
        apply((p) => toComponents(p, found), `Made ${plural(found.length, 'glyph')} from parts`);
        toast.success(`${plural(found.length, 'glyph')} now built from parts.`);
      } },
      { id: 'decompose', label: 'Decompose parts', hint: 'Turn components into contours', when: () => (targets().some(i => project.glyphs[i].components?.length) ? true : 'No glyph built from parts is selected'), run: () => { const ids = targets().filter(i => project.glyphs[i].components?.length); apply((p) => ids.reduce((acc, i) => decompose(acc, i), p), 'Decomposed'); } },
      { id: 'open-glyph', label: 'Draw the glyph', keys: 'Enter', when: () => (onFontTab && current !== null ? true : 'Pick a glyph in the Font tab'), run: () => openGlyph(current) },
      { id: 'next-glyph', label: 'Next glyph in the font', keys: ['.', 'Ctrl+]'], when: () => (current !== null ? true : noGlyph), run: () => stepTo(1) },
      { id: 'prev-glyph', label: 'Previous glyph in the font', keys: [',', 'Ctrl+['], when: () => (current !== null ? true : noGlyph), run: () => stepTo(-1) },
      { id: 'remove-overlap', label: 'Remove overlap', keys: 'Ctrl+Shift+O', when: () => (targets().length ? true : noGlyph), run: () => {
        const ids = targets();
        withPathOps(() => {
          let res;
          try { res = removeOverlapsIn(seen, ids); } catch (err) { toast.error(err.message); return; }
          if (!res.changed.length) { toast(ids.every(i => project.glyphs[i].components?.length) ? 'Built from parts: decompose first to join the parts.' : 'No contours overlap.', { id: 'overlap' }); return; }
          applySeen((p) => removeOverlapsIn(p, res.changed).project, 'Removed overlaps');
        });
      } },
      { id: 'directions', label: 'Correct contour directions', when: () => (targets().length ? true : noGlyph), run: () => {
        const wrong = targets().filter(i => { const cs = seen.glyphs[i].contours; return correctDirections(cs) !== cs; });
        const fixed = wrong.filter(i => !varies(i));
        if (fixed.length) applySeen((p) => fixed.reduce((acc, i) => setOutline(acc, i, { contours: correctDirections(acc.glyphs[i].contours) }), p), 'Corrected directions');
        if (wrong.length > fixed.length) toast(`${plural(wrong.length - fixed.length, 'glyph')} left as drawn: in a glyph that varies the points must keep their order.`, { id: 'directions' });
        else if (!wrong.length) toast('The directions are right already.', { id: 'directions' });
      } },
      { id: 'to-background', label: 'Copy outline to the background', hint: 'A layer to trace or compare against', when: () => (g ? true : noGlyph), run: () => apply((p) => setMeta(p, [current], { background: resolveContours(master ? masterAsProject(p, master) : p, current) }), 'Copied to the background') },
      { id: 'place-image', label: 'Place a picture to trace…', hint: 'A scan, photo or sketch behind the glyph (or drop or paste it)', when: () => (g ? true : noGlyph), run: () => openPictures([], current) },
      { id: 'pictures', label: 'Letters from pictures…', keys: 'Alt+U', hint: 'Photos of letters drawn on paper, one in each; named ক.jpg they find their glyphs', run: () => openPictures([]) },
      { id: 'conjuncts', label: 'Build conjuncts from letters…', keys: 'Alt+J', hint: 'Both letters on screen: place, resize and cut them', when: () => (hasClusters ? true : 'No letters that join through a virama'), run: () => openConjunct(g?.meta?.conjunct?.text) },
      { id: 'trace-image', label: 'Trace the picture', hint: 'Its dark parts become contours', when: () => (g?.meta?.image ? true : 'Place a picture first'), run: () => tracePictureNow() },
      { id: 'actions', label: 'Actions and effects…', keys: 'Ctrl+Shift+A', hint: 'Bolder, lighter, slant, round corners, stroke… on many glyphs at once', run: () => setDialog('actions') },
      { id: 'script', label: 'Run a script…', keys: 'Ctrl+Alt+J', hint: 'JavaScript over the whole font, one undo step', run: () => { sayMain(); setDialog('script'); } },
      { id: 'generate', label: 'Generate small caps and figures…', hint: 'Scaled copies that keep the stem weight', run: () => { sayMain(); setDialog('generate'); } },
      { id: 'trace-sheet', label: 'Trace a sheet of letters…', hint: 'A scan of many letters: each becomes its glyph', run: () => { sayMain(); setDialog('trace-sheet'); } },
      { id: 'clear-background', label: 'Clear the background', when: () => (g?.meta?.background ? true : 'The background is empty'), run: () => apply((p) => setMeta(p, [current], { background: undefined }), 'Cleared the background') },
    ]);
    add('contour', [
      { heading: 'Tools' },
      ...TOOLS.map(t => ({ id: `tool-${t.id}`, label: t.label, keys: t.keys, checked: ui.tool === t.id, run: () => pickTool(t.id), noRepeat: true })),
      '-',
      { id: 'corner', label: 'Make corner points', when: needPoints(), run: () => editContours(cs => setPointType(cs, pointSel, false), 'Made corners') },
      { id: 'smooth', label: 'Make smooth points', keys: 'Shift+S', when: needPoints(), run: () => editContours(cs => setPointType(cs, pointSel, true), 'Made smooth points') },
      { id: 'extremes', label: 'Add points at extremes', when: needContour, run: () => editContours(cs => addExtrema(cs, keysOrAll()), 'Added extremes') },
      { id: 'inflections', label: 'Add points at inflections', when: needContour, run: () => editContours(cs => addInflections(cs, keysOrAll()), 'Added inflections') },
      { id: 'crossings', label: 'Add points where contours cross', when: needContour, run: () => editContours(cs => addIntersections(cs), 'Added points at crossings') },
      { id: 'cleanup', label: 'Remove needless points', hint: 'Simplify', when: needContour, run: () => editContours(cs => cleanUp(cs), 'Removed needless points') },
      { id: 'harmonize', label: 'Harmonize curves', hint: 'Smooth curvature through smooth points', when: needContour, run: () => editContours(cs => harmonize(cs, keysOrAll()), 'Harmonized') },
      { id: 'balance', label: 'Balance handles', when: needContour, run: () => editContours(cs => balance(cs, keysOrAll()), 'Balanced handles') },
      { id: 'start', label: 'Set start point', when: inOrder(needPoints()), run: () => editContours(cs => setStartPoint(cs, pointSel), 'Set the start point') },
      { id: 'reverse', label: 'Reverse contour direction', when: inOrder(needContour), run: () => { const pick = keysOrAll() ? pickedContours() : shown.glyphs[current].contours.map((_, i) => i); editContours(cs => cs.map((c, i) => (pick.includes(i) ? reverseContour(c) : c)), 'Reversed'); } },
      { id: 'sort', label: 'Sort contours', when: inOrder(needContour), run: () => editContours(cs => sortContours(cs), 'Sorted contours') },
      { id: 'round', label: 'Round to whole units', when: needContour, run: () => editContours(cs => roundPoints(cs), 'Rounded points') },
      '-',
      { id: 'align-left', label: 'Align points: left', when: needPoints(2), run: () => editContours(cs => alignPoints(cs, pointSel, 'left'), 'Aligned') },
      { id: 'align-right', label: 'Align points: right', when: needPoints(2), run: () => editContours(cs => alignPoints(cs, pointSel, 'right'), 'Aligned') },
      { id: 'align-top', label: 'Align points: top', when: needPoints(2), run: () => editContours(cs => alignPoints(cs, pointSel, 'top'), 'Aligned') },
      { id: 'align-bottom', label: 'Align points: bottom', when: needPoints(2), run: () => editContours(cs => alignPoints(cs, pointSel, 'bottom'), 'Aligned') },
      { id: 'distribute', label: 'Space points evenly', when: needPoints(3), run: () => editContours(cs => distributePoints(cs, pointSel), 'Spaced points') },
      '-',
      ...[['union', 'Join selected contours'], ['difference', 'Cut with the last selected contour'], ['intersect', 'Keep where contours overlap'], ['xor', 'Keep where they don’t overlap']].map(([op, label]) => ({
        id: `bool-${op}`, label, when: () => { const d = needPoints()(); if (d !== true) return d; return pickedContours().length >= (op === 'union' ? 1 : 2) ? true : 'Select points on two or more contours'; },
        run: () => { const pick = pickedContours(); withPathOps(() => editContours(cs => combineContours(cs, pick, op) || cs, label)); },
      })),
    ]);
    add('metrics', [
      { id: 'mode-draw', label: 'Draw mode', keys: '1', checked: tab.mode === 'draw', run: () => pickMode('draw'), noRepeat: true },
      { id: 'mode-space', label: 'Metrics: side bearings and widths', keys: ['M', '2'], checked: tab.mode === 'space', run: () => pickMode('space'), noRepeat: true },
      { id: 'mode-kern', label: 'Kerning: the space of a pair', keys: ['K', '3'], checked: tab.mode === 'kern', run: () => pickMode('kern'), noRepeat: true },
      '-',
      { id: 'center', label: 'Centre in its width', keys: '=', when: () => (targets().length ? true : noGlyph), run: () => { const ids = targets(); applySeen((p) => ids.reduce((acc, i) => { const gl = acc.glyphs[i]; if (!gl.contours.length && !gl.components?.length) return acc; const b = checkBounds(acc, i); if (!b) return acc; const side = Math.round((gl.advance - (b.xMax - b.xMin)) / 2); return setSpacing(acc, i, { lsb: side, rsb: gl.advance - (b.xMax - b.xMin) - side }); }, p), 'Centred'); } },
      { id: 'autospace', label: 'Space automatically', keys: ';', hint: 'Side bearings worked out from the shapes; in Kerning, the pair', when: () => (targets().length ? true : noGlyph), run: () => {
        // Each glyph is spaced against a straight letter of its own script (n, н, ν, न, ক, ه…)
        const res = autoSides(seen, targets());
        if (res.changed.length) { applySeen((p) => autoSides(p, res.changed).project, `Spaced ${plural(res.changed.length, 'glyph')}`); return; }
        if (res.missing.length) toast.error(`Draw ${res.missing.map(m => m.slice(0, 2).join(' or ')).join(', ')} first: spacing is measured against it.`);
        else if (res.refs.length) toast('The other letters are spaced to match this one, so set its two sides by hand.', { id: 'space-ref' });
        else toast('Draw the letter first.', { id: 'space-ref' });
      } },
      { id: 'links', label: 'Update spacing links', hint: 'Glyphs linked to others (n, o+10) follow them', run: () => apply((p) => { const res = resolveMetrics(p); if (res.problems.length) toast.error(res.problems[0].message); return res.project; }, 'Updated spacing links') },
    ]);
    add('features', [
      { id: 'tab-features', label: 'Features and conjuncts', run: () => openTab('features') },
      { id: 'tab-kerning', label: 'Kerning list', run: () => openTab('kerning') },
      '-',
      { id: 'place-marks', label: 'Place the marks on every letter', hint: 'Accents, vowel signs, tone marks, harakat: above, below and on top of each other. They follow the letters as you draw; move one by hand and it stays.', run: () => {
        const ids = scriptsWithMarks(project);
        if (!ids.length) { toast.error('The font has no marks with letters to sit on yet.'); return; }
        const res = placeMarks(project, ids);
        apply(() => res.project, 'Placed the marks');
        toast.success(`${plural(res.marks, 'mark')} placed on ${plural(res.bases, 'letter')}.`);
      } },
      { id: 'vert-forms', label: 'Make vertical forms (Chinese, Japanese, Korean)', hint: '、。「」ー… turned or moved for vertical text, with their vert rules', run: () => {
        const res = makeVerticalForms(project);
        if (!res.rules) { toast.error('No East Asian punctuation, brackets or small kana without a vertical form.'); return; }
        apply(() => res.project, `Made ${plural(res.rules, 'vertical form')}`);
        toast.success(`${plural(res.rules, 'vertical form')}: ${plural(res.added, 'new glyph')} (turned or moved copies to redraw), the rest use the font’s presentation forms.`);
      } },
    ]);
    add('font', [
      { id: 'tab-progress', label: 'Progress', run: () => patchUi({ active: 'progress' }) },
      { id: 'tab-font', label: 'All glyphs', keys: 'Alt+1', run: () => patchUi({ active: 'font' }) },
      { id: 'tab-forms', label: 'Forms: shapes, joins, ligatures', hint: 'Shared shapes, joining forms, conjunct forms, dots and marks on one shape, initial medial final, half and below forms, Hangul, Chinese characters from parts', run: () => openTab('forms') },
      { id: 'tab-design', label: 'Design: headline, forms, joins, ornaments, poster', hint: 'Natural writing, word starts and ends, sign widths, kashida, an optical check, expressive axes', run: () => openTab('design') },
      { id: 'tab-styles', label: 'Styles: Bold, Italic and other weights', hint: 'Make a family from this font: light, medium, semibold, bold, black, oblique', run: () => openTab('styles') },
      { id: 'tab-info', label: 'Font info: names, line spacing, licence', keys: 'Alt+I', run: () => openTab('info') },
      { id: 'problems', label: 'Problems', keys: 'Alt+P', run: () => setProblemsOpen(o => !o) },
    ]);
    add('view', [
      { id: 'new-text', label: 'New text tab', keys: 'Alt+T', run: () => newTextTab() },
      { id: 'focus-text', label: 'Text: type a line to draw in', keys: 'T', run: () => { if (tab.type !== 'text') newTextTab(); else setTab(tab.id, { showText: true }); setFocusText(n => n + 1); }, noRepeat: true },
      { id: 'close-tab', label: 'Close this tab', keys: 'Alt+W', when: () => (FIXED_TABS.some(f => f.id === tab.id) ? 'This tab stays open' : true), run: () => closeTab(tab.id) },
      '-',
      { id: 'fit', label: 'Fit in the window', keys: 'Ctrl+0', when: () => (tab.type === 'text' ? true : 'Works in a text tab'), run: () => setZoomTo({ z: 'fit' }) },
      { id: 'zoom-in', label: 'Zoom in', keys: ['Ctrl+=', 'Ctrl++'], when: () => (tab.type === 'text' ? true : 'Works in a text tab'), run: () => setZoomTo({ z: (zoom || 0.25) * 1.25 }), noRepeat: true },
      { id: 'zoom-out', label: 'Zoom out', keys: 'Ctrl+-', when: () => (tab.type === 'text' ? true : 'Works in a text tab'), run: () => setZoomTo({ z: (zoom || 0.25) / 1.25 }), noRepeat: true },
      { id: 'full', label: 'Full canvas: hide everything but the tools', keys: 'F', checked: full, when: () => (tab.type === 'text' ? true : 'Works while drawing a letter'), run: () => patchUi(u => ({ full: !u.full })), noRepeat: true },
      '-',
      { id: 'tool-names', label: 'Names under the tools', checked: ui.toolNames !== false, run: () => patchUi(u => ({ toolNames: u.toolNames === false })), noRepeat: true },
      { id: 'show-ghost', label: 'Pale letter to draw over', checked: ui.display.ghost !== false, run: () => patchUi(u => ({ display: { ...u.display, ghost: u.display.ghost === false } })), noRepeat: true },
      { id: 'show-fill', label: 'Fill the outline', checked: ui.display.fill, run: () => patchUi(u => ({ display: { ...u.display, fill: !u.display.fill } })), noRepeat: true },
      { id: 'show-points', label: 'Show points', checked: ui.display.points, run: () => patchUi(u => ({ display: { ...u.display, points: !u.display.points } })), noRepeat: true },
      { id: 'show-metrics', label: 'Show metric lines', checked: ui.display.metrics, run: () => patchUi(u => ({ display: { ...u.display, metrics: !u.display.metrics } })), noRepeat: true },
      { id: 'show-kerning', label: 'Show kerning values', checked: ui.display.kerning, run: () => patchUi(u => ({ display: { ...u.display, kerning: !u.display.kerning } })), noRepeat: true },
      { id: 'show-rulers', label: 'Rulers', checked: ui.display.rulers !== false, run: () => patchUi(u => ({ display: { ...u.display, rulers: u.display.rulers === false } })), noRepeat: true },
      { id: 'show-comb', label: 'Curvature comb', checked: !!ui.display.comb, run: () => patchUi(u => ({ display: { ...u.display, comb: !u.display.comb } })), noRepeat: true },
      { id: 'show-directions', label: 'Contour directions', checked: !!ui.display.directions, run: () => patchUi(u => ({ display: { ...u.display, directions: !u.display.directions } })), noRepeat: true },
      { id: 'show-inflections', label: 'Inflections', checked: !!ui.display.inflections, run: () => patchUi(u => ({ display: { ...u.display, inflections: !u.display.inflections } })), noRepeat: true },
      { id: 'show-grid', label: 'Grid', checked: !!ui.display.grid, run: () => patchUi(u => ({ display: { ...u.display, grid: !u.display.grid } })), noRepeat: true },
      { id: 'show-color', label: 'Show colour layers', checked: ui.display.color !== false, run: () => patchUi(u => ({ display: { ...u.display, color: u.display.color === false } })), noRepeat: true },
      { id: 'snap', label: 'Snap to lines and points', keys: 'Alt+S', checked: ui.snap, run: () => patchUi(u => ({ snap: !u.snap })), noRepeat: true },
      { id: 'map', label: 'Font map', keys: 'Alt+[', checked: mapShown, run: () => togglePanel('map'), noRepeat: true },
      { id: 'preview', label: 'Preview', keys: 'Alt+V', checked: !!ui.preview, run: () => togglePanel('preview'), noRepeat: true },
      { id: 'inspector', label: 'Show the panels', keys: 'Alt+]', checked: ui.inspector, run: () => patchUi(u => ({ inspector: !u.inspector })), noRepeat: true },
    ]);
    add('help', [
      { id: 'help', label: 'Help for this tool or page', keys: 'F1', checked: !!ui.help, run: () => togglePanel('help'), noRepeat: true },
      { id: 'palette', label: 'Find a command or glyph', keys: 'Ctrl+K', run: () => setPalette(true), noRepeat: true },
    ]);
    return C;
  }, [project, doc, current, pointSel, gridSel, tab, ui, lastId, onFontTab, g, zoom, mapShown, shown, master]); // eslint-disable-line react-hooks/exhaustive-deps

  const runnable = commands.filter(c => !c.sep && !c.heading);
  const menuItems = useMemo(() => Object.fromEntries(MENUS.map(m => [m.id, commands.filter(c => c.menu === m.id)])), [commands]);
  const run = (c) => { c.run(ctx); if (!c.noRepeat) setLastId(c.id); };

  // a tool's key held down lends the tool: letting go brings the last one back (a tap keeps it)
  const lent = useRef(null);
  useEffect(() => {
    const up = (e) => { const h = lent.current; if (!h || h.code !== e.code) return; lent.current = null; if (Date.now() - h.at > 350 && tab.type === 'text' && (tab.mode || 'draw') === 'draw') pickTool(h.back); };
    window.addEventListener('keyup', up);
    return () => window.removeEventListener('keyup', up);
  });

  // keys
  useEffect(() => {
    const onKey = (e) => {
      if (palette || dialog || pictures || docApi.leaving || e.defaultPrevented) return; // (a page that used the key says so)
      if (e.key === ';' && ((tab.type === 'text' && tab.mode === 'kern') || tab.type === 'kerning')) return; // the pair is kerned there
      if (!typingIn(e) && e.altKey && !e.ctrlKey && !e.shiftKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); if (e.key === 'ArrowLeft') trail.back(); else trail.forward(); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette(true); return; }
      // text and font tabs handle arrows, Tab, Space, Esc and 1–3 themselves
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Tab', ' ', 'Escape'].includes(e.key) && !(e.ctrlKey || e.metaKey)) return;
      if (/^[123]$/.test(e.key) && !(e.ctrlKey || e.metaKey || e.altKey)) return;
      if (e.key === 'Enter' && (!onFontTab || e.target.closest?.('button, a, summary'))) return; // there it presses the button
      const c = commandForKey(runnable, e);
      if (!c) return;
      if ((e.key === 'Delete' || e.key === 'Backspace') && !onFontTab && !pointSel.size) return;
      if (c.id === 'copy' && String(window.getSelection())) return; // text picked on the page
      const ok = canRun(c, ctx);
      if (c.id === 'paste') { // the paste event that follows may bring a picture; without one what was copied here is pasted
        clearTimeout(pasteSoon.current);
        pasteSoon.current = setTimeout(() => { pasteSoon.current = null; if (ok === true) run(c); }, 150);
        return;
      }
      e.preventDefault();
      if (c.id.startsWith('tool-')) {
        if (e.repeat) return;
        if (tab.type === 'text' && (tab.mode || 'draw') === 'draw' && c.id !== `tool-${ui.tool}`) lent.current = { back: ui.tool, code: e.code, at: Date.now() };
      }
      if (ok === true) run(c);
      else if (typeof ok === 'string') toast(ok, { id: 'cmd-why' });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // ---------------------------------------------------------------------------
  // Layout
  // ---------------------------------------------------------------------------
  const tabLabel = (t) => {
    if (t.type === 'text' && t.glyphWindow) return g ? shownName(g) : tr('Glyph');
    if (t.type === 'text') {
      const s = (t.text || '').replace(/\/\?/g, () => (g ? (g.unicodes[0] !== undefined ? String.fromCodePoint(g.unicodes[0]) : shownName(g)) : '·'));
      return cut(s, 14) || 'Text';
    }
    return tr(FIXED_TABS.find(f => f.id === t.id)?.label || PAGE_TABS[t.type]?.label || t.type);
  };
  const tabIcon = (t) => (t.glyphWindow ? PenTool : t.type === 'text' ? Type : FIXED_TABS.find(f => f.id === t.id)?.icon || PAGE_TABS[t.type]?.icon || FileText);

  // ---------------------------------------------------------------------------
  // Back and Forward: each page, section and letter is a step
  // ---------------------------------------------------------------------------
  const hereLabel = [tabLabel(tab), tab.type === 'text' ? { space: 'Metrics', kern: 'Kerning' }[tab.mode] : tab.type === 'font' ? (tab.group && tab.group !== 'all' ? titled(tab.group.replace(/^\w+:/, '')) : '') : titled(tab.page)].filter(Boolean).join(' › ');
  const hereKey = [docKey, tab.id, tab.mode, tab.page, tab.type === 'font' ? tab.group || 'all' : '', tab.type === 'conjunct' ? tab.text : '', tab.glyphWindow ? current : ''].map(x => x ?? '').join('|');
  useEffect(() => {
    if (place && placed.current !== place.at) { // returning to a place: the tab may have been closed since
      placed.current = place.at; const { gid } = place;
      // one glyph window follows the current glyph: the one that is open now takes the place of a closed one
      const win = place.tab?.glyphWindow ? ui.tabs.find(x => x.glyphWindow) : null; const t = win ? { ...place.tab, id: win.id } : place.tab;
      if (t) { patchUi(u => ({ active: t.id, current: gid ?? u.current, tabs: u.tabs.some(x => x.id === t.id) ? u.tabs.map(x => (x.id === t.id ? { ...x, mode: t.mode, page: t.page, group: t.group, ...(t.type === 'conjunct' ? { text: t.text } : {}), ...(gid !== u.current ? { view: null, activeIdx: undefined } : {}) } : x)) : [...u.tabs, t] })); if (gid !== null && gid !== undefined) setGridSelState(new Set([gid])); return; }
    }
    const { id, type, mode, page, group, text, glyphWindow } = tab;
    trail.record({ key: hereKey, label: hereLabel, soft: !!glyphWindow, doc: docKey, tab: { id, type, mode, page, group, text, glyphWindow }, gid: current });
  }, [hereKey, hereLabel, place]); // eslint-disable-line react-hooks/exhaustive-deps
  useBackCloses(!!dialog, () => setDialog(null));
  useBackCloses(!!pictures, () => setPictures(null));
  useBackCloses(palette, () => setPalette(false));
  useBackCloses(problemsOpen, () => setProblemsOpen(false));
  useBackCloses(full, () => patchUi({ full: false }));

  const showGlyphs = (ids) => { patchUi({ active: 'font' }); setTab('font', { group: 'all', query: '' }); setGridSelState(new Set(ids)); };
  const gridSelNames = [...gridSel].map(i => project.glyphs[i]?.name).filter(Boolean);
  let body = null;
  if (tab.type === 'font') {
    body = <FontTab project={project} tab={tab} setTab={(patch) => setTab(tab.id, patch)} sel={gridSel} setSel={setGridSel} current={current} onOpen={openGlyph} onAddGlyphs={() => setDialog('add')} onAddChars={addChars} order={order} madeHere={madeHere} onListed={onListed} onScriptTools={(script, page) => openTab('forms', { script, page })} />;
  } else if (tab.type === 'text') {
    body = (
      <TextTab key={tab.id} stemsOf={ui.tool === 'stem' || ui.tool === 'rect' ? shown : null} project={shown} apply={applyShown} buffer={shownCompiled.buffer} current={current} setCurrent={(gid) => { setCurrent(gid); setGridSelState(new Set([gid])); }}
        tab={tab} setTab={(patch) => setTab(tab.id, patch)} tool={ui.tool}
        pointSel={pointSel} setPointSel={setPointSel} display={ui.display} snap={ui.snap} onStatus={setStatus} active={!dialog && !pictures && !palette && !docApi.leaving}
        onDisplay={(k, v) => patchUi(u => ({ display: { ...u.display, [k]: v } }))} onPlaceImage={() => openPictures([], current)} onImageFile={(f) => openPictures([f], current)} onTrace={tracePictureNow} tracing={tracing}
        onTool={pickTool} onMode={pickMode} onSheet={() => setDialog('trace-sheet')} onConjunct={openConjunct} onOpenGlyph={openGlyph} onStep={(d) => commands.find(c => c.id === (d > 0 ? 'next-glyph' : 'prev-glyph'))?.run(ctx)} onZoom={setZoom} zoomTo={zoomTo} focusText={focusText} onTextFocused={() => setFocusText(0)} base={project} upNext={upNext} />
    );
  } else if (tab.type === 'conjunct') {
    body = <ConjunctTab project={project} apply={apply} buffer={compiled.buffer} text={tab.text} setText={(text) => setTab(tab.id, { text })} onOpenGlyph={openGlyph} onFiles={(files, gid) => openPictures(files, gid)} />;
  } else if (tab.type === 'progress') {
    body = <ProgressTab project={project} apply={apply} doc={doc} issues={issues} groups={groups} onGo={(where, arg) => {
      if (where === 'font') { patchUi({ active: 'font' }); setTab('font', { group: arg || 'all', query: '' }); }
      else if (where === 'text') openGlyph(arg ?? startGid());
      else if (where === 'space') pickMode('space');
      else if (where === 'line') { const id = `text${++tabSeq}${Date.now().toString(36)}`; patchUi(u => ({ tabs: [...u.tabs, { id, type: 'text', text: arg.text, mode: arg.mode }], active: id, current: arg.gid ?? u.current })); }
      else if (where === 'export') setDialog('export');
      else if (where === 'problems') setProblemsOpen(true);
      else if (where === 'command') { const c = commands.find(x => x.id === arg); if (c) run(c); }
      else openTab(where);
    }} onAddChars={addChars} />;
  } else if (tab.type === 'kerning') {
    body = <KerningTab project={project} apply={apply} onShowPair={(text) => newTextTab(text)} gridNames={[...gridSel].map(g => project.glyphs[g]?.name).filter(Boolean)} />;
  } else if (tab.type === 'features') {
    body = (
      <Suspense fallback={<Loading />}>
        <FeaturesTab project={project} apply={apply} compiled={compiled} tab={tab} setTab={(patch) => setTab(tab.id, patch)} fileBase={doc.name || 'features'}
          gridNames={[...gridSel].map(g => project.glyphs[g]?.name).filter(Boolean)} onEditGlyph={openGlyph} />
      </Suspense>
    );
  } else if (tab.type === 'forms') {
    body = <Suspense fallback={<Loading />}><FormsTab project={project} apply={apply} compiled={compiled} tab={tab} setTab={(patch) => setTab(tab.id, patch)} gridNames={gridSelNames} onOpenGlyph={openGlyph} onConjuncts={(text) => openConjunct(text)} onAnchors={() => { patchUi({ tool: 'anchor' }); openGlyph(current ?? Math.max(1, project.glyphs.findIndex(x => x.contours?.length))); }} /></Suspense>;
  } else if (tab.type === 'design') {
    body = <Suspense fallback={<Loading />}><DesignTab project={project} apply={apply} compiled={compiled} tab={tab} setTab={(patch) => setTab(tab.id, patch)} name={familyName(project)} gridNames={gridSelNames} onOpenGlyph={openGlyph} onShowGlyphs={showGlyphs} onOpenMasters={() => openTab('info', { page: 'masters' })} /></Suspense>;
  } else if (tab.type === 'styles') {
    body = <Suspense fallback={<Loading />}><StylesTab project={project} doc={doc} projects={docApi.projects} tab={tab} setTab={(patch) => setTab(tab.id, patch)} onOpenProject={docApi.openProjectObject} onOpenSaved={docApi.openSaved} /></Suspense>;
  } else if (tab.type === 'info') {
    body = <Suspense fallback={<Loading />}><InfoTab project={project} apply={apply} compiled={compiled} tab={tab} setTab={(patch) => setTab(tab.id, patch)} onOpenProject={docApi.openProjectObject} onShowGlyphs={showGlyphs} onAddFont={onAddFont} /></Suspense>;
  }

  // a font begun here counts its drawings; an opened one counts what was changed in it
  const live = project.glyphs.filter((x, i) => !x.removed && (!madeHere || !(i === 0 || isBlank(x)))); // the Studio makes .notdef, spaces and the dotted circle itself
  const isDone = (x) => hasInk(project, x);
  const tally = madeHere ? `${live.filter(isDone).length.toLocaleString()} of ${plural(live.length, 'glyph')} drawn` : (() => { const n = live.filter(x => x.edited).length; return `${plural(live.length, 'glyph')}${n ? ` · ${n} changed` : ''}`; })();
  return (
    <div className="h-full flex flex-col min-h-0 min-w-0 overflow-hidden bg-gray-50 dark:bg-gray-950">
      {/* title bar */}
      <div className="flex items-center gap-1 px-1.5 h-10 border-b border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900">
        <IconBtn icon={House} label="All projects" onClick={onHome} />
        <Steps />
        <div className="min-w-0 sm:min-w-[7rem] max-w-[14rem] max-sm:max-w-[7.5rem] mr-1">
          <div className="text-[13px] font-semibold text-gray-900 dark:text-white truncate" title={doc.name}>{doc.name}</div>
          <div className="text-[10px] text-gray-500 dark:text-gray-400 truncate" aria-live="polite">{saveError ? <><span className="text-red-600 dark:text-red-400 font-medium" title={saveError.message}>{tr('Not saved')}</span> · <button type="button" onClick={retrySave} className="underline text-brand-700 dark:text-brand-300">{tr('Try again')}</button></> : tr(saved ? 'Saved on this device' : 'Saving…')}{compiled.error ? ' · preview failed' : ''}</div>
        </div>
        <MenuBar menuItems={menuItems} ctx={ctx} onRun={run} />
        <div className="flex-1" />
        <IconBtn icon={Undo2} label={doc.past.length ? `Undo ${doc.past[doc.past.length - 1].label}` : 'Undo'} keys="Ctrl+Z" disabled={!doc.past.length} onClick={undo} />
        <IconBtn icon={Redo2} label={doc.future.length ? `Redo ${doc.future[0].label}` : 'Redo'} keys="Ctrl+Shift+Z" disabled={!doc.future.length} onClick={redo} />
        {onToggleDark && <IconBtn icon={darkMode ? Sun : Moon} label={darkMode ? 'Light theme' : 'Dark theme'} onClick={onToggleDark} className="max-sm:hidden" />}
        <button type="button" onClick={() => setProblemsOpen(o => !o)} title={problemCount ? 'Problems' : 'No problems'} aria-expanded={problemsOpen} aria-label={problemCount ? `${problemCount} problem${problemCount === 1 ? '' : 's'}` : 'No problems'} className={cn('flex items-center gap-1 h-8 px-2 rounded-md text-xs font-medium', problemCount ? 'text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40' : 'text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800')}>
          {problemCount ? <AlertTriangle size={15} /> : <CheckCircle2 size={15} />}{problemCount > 0 && <span>{problemCount}</span>}<span className="hidden xl:inline whitespace-nowrap">{problemCount ? '' : 'No '}problem{problemCount === 1 ? '' : 's'}</span>
        </button>
        <button type="button" onClick={() => commands.find(c => c.id === 'tester')?.run(ctx)} title="Try the font in the Type Tester" className="hidden md:flex items-center gap-1 h-8 px-2 rounded-md text-xs font-medium whitespace-nowrap text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800"><Play size={14} /> {tr('Type Tester')}</button>
        <button type="button" onClick={() => setDialog('export')} className="flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-semibold bg-brand-600 text-white hover:bg-brand-700"><Download size={14} /> <span className="hidden sm:inline">{tr('Export')}</span></button>
        <Popover align="right" button={({ toggle }) => <IconBtn icon={MoreMenuIcon} label="Menu" onClick={toggle} className="xl:hidden" />} className="w-72 max-h-[70vh] overflow-y-auto">
          {({ close }) => <CommandList items={MENUS.flatMap(m => (menuItems[m.id]?.length ? [{ heading: m.label }, ...menuItems[m.id]] : []))} ctx={ctx} onRun={run} onDone={close} />}
        </Popover>
      </div>

      <StudioToolbar names={ui.toolNames !== false} tool={ui.tool} mode={tab.mode || 'draw'} inText={tab.type === 'text'} onTool={pickTool} onMode={pickMode} onText={() => commands.find(c => c.id === 'focus-text').run(ctx)}
        onConjuncts={hasClusters ? () => openConjunct(g?.meta?.conjunct?.text) : null} conjunctsOn={tab.type === 'conjunct'} lastTools={ui.lastTools || {}}
        masters={masterList.map(m => ({ ...m, on: (m.main && !master) || m.name === master }))} frame={frame} current={current} onMaster={(name) => patchUi({ master: name })}
        flag={g?.meta?.flag} canFlag={targets().length > 0} onFlag={(flag) => { const ids = targets(); if (ids.length) apply((p) => setMeta(p, ids, { flag }), flag ? 'Flagged' : 'Removed flags'); }}
        zoom={zoom} onZoom={(z) => setZoomTo({ z })} onSearch={() => setPalette(true)}
        full={tab.type === 'text' ? full : null} onFull={() => patchUi(u => ({ full: !u.full }))} panels={{ map: mapShown, preview: !!ui.preview, inspector: ui.inspector, help: !!ui.help }} usable={{ map: tab.type === 'text', preview: ['font', 'text', 'conjunct'].includes(tab.type) && !problemsOpen, inspector: ['font', 'text'].includes(tab.type) }} onPanel={togglePanel} />

      {/* tabs */}
      {!full && <div className="flex items-end gap-0.5 px-1.5 pt-1 border-b border-gray-200 dark:border-gray-800 bg-gray-100/70 dark:bg-gray-900/60 overflow-x-auto no-scrollbar" ref={strip} role="tablist" aria-label="Open views" onKeyDown={(e) => { tabKeys(e); if (e.defaultPrevented) e.stopPropagation(); }}>
        {ui.tabs.map(t => {
          const Icon = tabIcon(t);
          const on = t.id === tab.id;
          return (
            <div key={t.id} className={cn('group flex items-center rounded-t-md border border-b-0 text-xs', on ? 'bg-white dark:bg-gray-950 border-gray-200 dark:border-gray-800 text-gray-900 dark:text-white' : 'border-transparent text-gray-500 hover:text-gray-800 dark:hover:text-gray-200')}>
              <button type="button" role="tab" aria-selected={on} aria-controls="studio-view" tabIndex={on ? 0 : -1} onClick={() => patchUi({ active: t.id })} className="flex items-center gap-1.5 pl-2.5 pr-1.5 h-8 max-w-[11rem]">
                <Icon size={13} className="shrink-0" /><span className="truncate">{tabLabel(t)}</span>
              </button>
              {!FIXED_TABS.some(f => f.id === t.id) && <button type="button" aria-label={`Close ${tabLabel(t)}`} onClick={() => closeTab(t.id)} className="mr-1 p-0.5 rounded opacity-50 group-hover:opacity-100 hover:bg-gray-200 dark:hover:bg-gray-800"><X size={12} /></button>}
            </div>
          );
        })}
        <IconBtn icon={Plus} label="New text tab" keys="Alt+T" onClick={() => newTextTab()} className="w-7 h-7 mb-0.5" size={14} />
        <div className="flex-1" />
        {Object.entries(PAGE_TABS).filter(([type]) => (type !== 'conjunct' || hasClusters) && !ui.tabs.some(t => t.type === type)).map(([type, p]) => (
          <button key={type} type="button" onClick={() => openTab(type)} className="hidden md:flex items-center gap-1 h-7 px-2 mb-0.5 rounded-md text-[11px] text-gray-500 hover:bg-white dark:hover:bg-gray-800 hover:text-gray-800 dark:hover:text-gray-200"><p.icon size={12} /> {tr(p.label)}</button>
        ))}
      </div>}

      <div className="flex-1 min-h-0 flex relative">
        {!full && mapShown && tab.type === 'text' && <FontMapPanel project={shown} order={order} current={current} onPick={(gid) => ((tab.text || '').includes('/?') ? (setCurrent(gid), setGridSelState(new Set([gid])), setTab(tab.id, { activeIdx: undefined, view: null })) : openGlyph(gid))} onOpen={openGlyph} onFiles={(files, gid) => openPictures(files, gid)} onAdd={() => setDialog('add')} />}
        <div className="flex-1 min-w-0 min-h-0 flex flex-col">
          <main className="flex-1 min-w-0 min-h-0 bg-white dark:bg-gray-950"><div id="studio-view" role="tabpanel" aria-label={tabLabel(tab)} className="h-full">{body}</div></main>
          {!full && ui.preview && !problemsOpen && ['font', 'text', 'conjunct'].includes(tab.type) && <PreviewPanel family={shownCompiled.family || compiled.family} text={ui.previewText} onText={(previewText) => patchUi({ previewText })} onClose={() => patchUi({ preview: false })} blank={!previewSample && ui.previewText === undefined} next={tab.type === 'text' ? null : firstUp} pale={tab.type === 'text' ? SCRIPT_BY_ID[mainScriptOf(project)]?.sample || '' : ''} onDraw={openGlyph}
            fallback={tab.type === 'conjunct' && tab.text ? conjunctLine(tab.text) : previewSample} />}
        </div>
        {ui.help && <HelpPanel page={tab.type} tool={ui.tool} mode={tab.mode || 'draw'} onClose={() => patchUi({ help: false })} />}
        {!full && ui.inspector && ['font', 'text'].includes(tab.type) && (
          <aside className="w-[272px] shrink-0 border-l border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 max-md:absolute max-md:right-0 max-md:inset-y-0 max-md:z-30 max-md:shadow-2xl" aria-label="Inspector">
            <Inspector firstUp={firstUp} doc={doc} apply={apply} undo={undo} redo={redo} jump={jump} current={current} pointSel={pointSel} setPointSel={setPointSel} gridSel={gridSel} onFontTab={onFontTab || tab.type === 'progress'} onOpenGlyph={openGlyph} onTrace={tracePictureNow}
              extraPanels={!master && g ? <><EndsPanel project={project} apply={apply} current={current} pointSel={pointSel} gridSel={onFontTab ? gridSel : null} onFontTab={onFontTab} />{!onFontTab && <><StretchPanel project={project} apply={apply} current={current} /><WritingGuidesPanel upm={project.upm} guides={ui.display.writing} onGuides={(writing) => patchUi(u => ({ display: { ...u.display, writing } }))} /></>}</> : master && !onFontTab && g ? <p className="px-3 py-2 text-[11px] text-gray-500 dark:text-gray-400">{tr('Strokes, ends and parts that can be changed later belong to {main}. What is drawn on {name} is plain contours.', { main: masterInfo.mainName, name: master })}</p> : null}
              topPanels={tab.type === 'text' && g ? <>
                <MastersPanel project={project} current={current} info={masterInfo} master={master} onMaster={(name) => patchUi({ master: name })} onManage={() => openTab('info', { page: 'masters' })} />
                <ElementsPanel project={shown} apply={applyShown} current={current} pointSel={pointSel} setPointSel={setPointSel} onOpenGlyph={openGlyph} />
              </> : null} />
          </aside>
        )}
      </div>

      {/* problems drawer */}
      {problemsOpen && (
        <div role="region" aria-label="Problems" className="h-[38vh] shrink-0 border-t border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 flex flex-col">
          <div className="flex items-center gap-2 px-3 h-9 border-b border-gray-100 dark:border-gray-800">
            <AlertTriangle size={14} className="text-amber-600" /><span className="text-xs font-semibold text-gray-800 dark:text-gray-100">Problems</span>
            <div className="flex-1" /><IconBtn icon={X} label="Close" onClick={() => setProblemsOpen(false)} className="w-7 h-7" size={14} />
          </div>
          <div className="flex-1 overflow-y-auto custom-scrollbar p-3">
            <Suspense fallback={<Loading />}>
              <CheckMode project={project} apply={apply} onShowGlyphs={(ids) => { patchUi({ active: 'font' }); setTab('font', { group: 'all', query: '' }); setGridSelState(new Set(ids)); if (ids[0] !== undefined) setCurrent(ids[0]); }} family={compiled.family} originalFamily={null} buffer={compiled.buffer} onEditGlyph={openGlyph} madeHere={madeHere} />
            </Suspense>
          </div>
        </div>
      )}

      {/* status bar */}
      {!full && <div className="flex items-center gap-3 px-3 h-6 border-t border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 text-[11px] text-gray-500 dark:text-gray-400 tabular-nums">
        {g ? <span className="truncate"><span className="text-gray-800 dark:text-gray-200">{charOf(g) ? `${charOf(g)}  ` : ''}{g.name}</span>{g.unicodes[0] !== undefined && ` · U+${g.unicodes[0].toString(16).toUpperCase().padStart(4, '0')}`} · width {shownAdvance(shown, shown.glyphs[current])}</span> : <span>No glyph open</span>}
        {pointSel.size > 0 && tab.type === 'text' && <span>{plural(pointSel.size, 'point')} selected</span>}
        {onFontTab && gridSel.size > 1 && <span>{plural(gridSel.size, 'glyph')} selected</span>}
        <span className="flex-1" />
        {tab.type === 'text' && status && <span className="hidden sm:inline">x {status.x} · y {status.y}</span>}
        {masterInfo.masters.length > 0 && (
          <select value={master || ''} onChange={(e) => patchUi({ master: e.target.value || null })} aria-label="Master shown in text tabs" title="The master you draw in text tabs"
            className="h-5 text-[11px] rounded border-0 bg-transparent text-brand-700 dark:text-brand-300 font-medium focus:ring-1 focus:ring-brand-400 py-0 pl-1 pr-5">
            <option value="">{masterInfo.mainName}</option>
            {masterInfo.masters.map(m => <option key={m.name} value={m.name}>{m.name}</option>)}
          </select>
        )}
        <span className="hidden sm:inline">{tally}</span>
      </div>}

      {palette && <CommandPalette commands={runnable} ctx={ctx} onRun={run} project={project} onGlyph={(gid) => (onFontTab ? (setGridSelState(new Set([gid])), setCurrent(gid)) : openGlyph(gid))} onClose={() => setPalette(false)} />}
      {dialog === 'add' && <AddGlyphsDialog project={project} onClose={() => setDialog(null)} onAdd={(list) => apply((p) => list.reduce((acc, it) => addGlyph(acc, { name: it.name, unicodes: it.unicodes }), p), list.length === 1 ? `Added ${list[0].name}` : `Added ${plural(list.length, 'glyph')}`)} />}
      {['actions', 'script', 'generate'].includes(dialog) && (
        <Suspense fallback={null}>
          {dialog === 'actions' && <ActionsDialog project={seen} apply={applySeen} gids={targets()} onClose={() => setDialog(null)} />}
          {dialog === 'script' && <ScriptDialog project={project} apply={apply} selection={[...gridSel]} onClose={() => setDialog(null)} />}
          {dialog === 'generate' && <GenerateDialog project={project} apply={apply} onClose={() => setDialog(null)} />}
        </Suspense>
      )}
      {dialog === 'trace-sheet' && <TraceSheetDialog project={project} apply={apply} onClose={() => setDialog(null)} />}
      {pictures && (
        <PicturesDialog project={pictures.gid !== null ? shown : project} apply={pictures.gid !== null ? applyShown : apply} applyMeta={apply} files={pictures.files} gid={pictures.gid} onClose={() => setPictures(null)}
          onDone={(gid, { traced, count }) => { setPictures(null); if (tab.type === 'conjunct') return; if (count > 1) { patchUi({ active: 'font' }); return; } patchUi({ tool: traced ? 'points' : 'image' }); openGlyph(gid); }} />
      )}
      {dialog === 'export' && <ExportDialog doc={doc} issues={issues} onClose={() => setDialog(null)} onShowProblems={() => { setDialog(null); setProblemsOpen(true); }} onStyles={() => { setDialog(null); openTab('styles'); }} />}
    </div>
  );
};

const MoreMenuIcon = (props) => <svg viewBox="0 0 24 24" width={props.size || 16} height={props.size || 16} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16" /></svg>;

const checkBounds = (p, gid) => glyphBounds(p, gid);

export default StudioEditor;
