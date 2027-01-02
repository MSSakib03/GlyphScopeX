// The Studio's editor window, laid out as FontLab's: menus, the toolbar across the top, the font
// map at the left, the canvas in the middle with the preview under it, panels at the right.

import { buildHangul, missingJamo } from '../fontlab/engine/hangul';
import { noPanelOn, panelsAtStart } from './viewStart';
import { makeVerticalForms } from '../fontlab/engine/vertical';
import { placeMarks, placingMarks, scriptsWithMarks } from '../fontlab/engine/anchors';
import React, { startTransition, Suspense, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ChevronDown, ChevronUp, History, House, Undo2, Redo2, Download, Play, AlertTriangle, CheckCircle2, X, Plus, PenTool, Grid3x3, Type, ListChecks, Sun, Moon, Replace, Columns2, FileText, Combine, Bold, Sparkles, Shapes } from 'lucide-react';
import toast from 'react-hot-toast';
import { lazyPart } from '../components/lazyPart';
import { focusStage, menuKeys, useLow, useMenuFocus, useNarrow } from './useDismiss';
import { useDesk } from './useDesk';
import { stepIn } from './glyphStatus';
import { sidesByHand, sidesSaid } from '../fontlab/engine/sidesAfterStroke';
import { glyphWord } from './glyphWords';
import { MOST, activate, closeIn, closeOthers, currentOf, cycle, isGlyphTab, keepIn, moveTab, openIn, packTabs, pin, restoreTabs, setCurrentIn, undoGate, TABS_PREF } from './glyphTabs';
import { cn, plural, tabKeys } from '../utils/utils';
import { familyName, hasInk, inkBounds, partsFirst, resolveContours } from '../fontlab/engine/project';
import { setOutline, duplicateGlyphs, decompose, putGlyph, setSpacing } from '../fontlab/engine/edits';
import { reverseContour } from '../fontlab/engine/outline';
import { turnInMasters, wrongWay } from '../fontlab/engine/tidyMasters';
import { setMeta } from '../fontlab/engine/source';
import { checking, measureAhead } from '../fontlab/engine/health';
import { addExtrema, addInflections, setStartPoint, roundPoints, cleanUp, balance, alignPoints, distributePoints, sortContours, addIntersections } from '../fontlab/engine/contourOps';
import { loadPathOps, pathOpsReady, removeOverlapsIn, combineContours } from '../fontlab/engine/pathops';
import { isLink, resolveMetrics } from '../fontlab/engine/metricsExpr';
import { autoSides } from '../fontlab/engine/autoSides';
import { strokesOf } from '../fontlab/engine/live';
import { contoursOfSelection, parseKey, getCopied, setCopied } from '../fontlab/editorOps';
import { joinShapes, removePoints, roundness, setKindOf, smoothCurves, splitBetween, tidyOutline } from './pointEdits';
import { hasMasters, mastersOf, nameNow, masterAsProject, masterProjects } from '../fontlab/engine/masters';
import { buildableCharacters, buildFromRecipe, detectComposites, lacksOfAccents, toComponents, waitingAccents } from '../fontlab/engine/recipes';
import { useT } from '../fontlab/i18n';
import { SCRIPT_BY_ID, mainScriptOf, spacingText } from '../fontlab/engine/scripts';
import { scriptOfGroup, commandOffered, pictureNameFor, staying } from './scriptTools';
import { countDrawn, drawnText } from '../fontlab/engine/counts';
import { blockByName } from '../fontlab/engine/unicodeBlocks';
import { useCompiledFont, verticalFrame, charOf } from '../fontlab/labUtils';
import { getPref, setPref } from '../fontlab/labPrefs';
import { useKeySet, withOwnKeys } from './keySet';
import { guideUrl } from '../utils/nav';
import { clusterScriptsOf } from '../fontlab/engine/conjuncts';
import { conjunctGlyph } from '../fontlab/engine/conjunctBuilder';
import { buildFontFile, defaultFileStem } from '../fontlab/labExport';
import { AIDS, nextTidy, readAids } from '../fontlab/engine/aids';
import { middleOfInk } from '../fontlab/engine/mirror';
import { proposedAsDrawn } from './beneathDesigns';
import { MENUS, RUN_COMMAND, commandForKey, canRun, enterTaken, typingIn, copyGlyphs, pasteGlyphs, pasteContours, pointsLeft, copiedFor, builtFrom, deleteGlyphs, editShown, mayJoin, conjunctLine, joinInMasters, pickAgain, rebuildEarly, sameOutline, emptyGlyph, clearBackground, takeBack } from './commands';
import { MenuBar, IconBtn, Popover, CommandList, FoldedMenus } from './ui';
import { whenIdle } from './useProjectDoc';
import { afterPaint, useStages } from './useWorked';
import { afterGesture, calmBreath } from '../fontlab/gesture';
import { inPieces } from '../fontlab/engine/pieces';
import { exportNote, keepExportNote, lastExport, withExportNote } from '../fontlab/engine/sinceExport';
import { liveStore, sameFlat, useLiveSlow, useSteady } from './liveStore';
import { lifts } from './lifts';
import CommandPalette from './CommandPalette';
import FontTab from './FontTab';
import TextTab from './TextTab';
import Inspector from './Inspector';
import ProgressTab from './ProgressTab';
import KerningTab from './KerningTab';
import AddGlyphsDialog from './AddGlyphsDialog';
import { withTyped } from './noCode';
import ExportDialog from './ExportDialog';
import { shareOut } from '../components/shareOut';
import { useOwnFile } from './useOwnFile';
import { useUfoFolder } from './useUfoFolder';
import { canShareFile } from '../utils/shareFile';
import { linkNukta, targetChars, glyphListForCps, letterOrder } from './glyphSets';
import { hasDrawing, isBlank } from '../fontlab/engine/drawn';
import { shownAdvance } from './ghost';
import { handsOf } from '../fontlab/engine/fontTypes';
import TraceSheetDialog from './TraceSheetDialog';
import { fitPasted } from './toolHelpers';
import StudioToolbar, { PhoneStrip, ToolSheet } from './StudioToolbar';
import { TOOLS, LINE_TOOLS, keysForCanvas, onlyClicked } from './tools';
import { GridHold, VIEW_AIDS, aidOn } from './viewAids';
import { gridCellOf, gridHolds } from '../fontlab/engine/viewAids';
import { keepAuto } from '../fontlab/engine/versions';
import { HANDS, pillOn, readHands } from './hands';
import TouchTips from './TouchTips';
import OneMessage from './OneMessage';
import StatusMessage from './StatusMessage';
import SideDock from './SideDock';
import { openPanel } from './folded';
import Held from './Held';
import AreaShell, { AreaSwitch, ScriptPick } from './AreaShell';
import { AREAS, PAGE_TYPES, TYPES_IN, areaOf, drawTab, isPage, movedPage, pageName, settleAreas } from './areas';
import { groupName } from './fontGroups';
import HeldHint from './HeldHint';
import QuietWord from './QuietWord';
import CanvasSays from './CanvasSays';
import VersionsPanel from './VersionsPanel';
import { showSide } from './sidePanel';
import FontMapPanel from './FontMapPanel';
import PreviewPanel from './PreviewPanel';
import Stand from './Stand';
import { Upright } from './uprightText';
import { standsUpright } from './viewTurn';
import KeysDialog from './KeysDialog';
import { ask } from './ask';
import PhoneWords from './PhoneWords';
import RefCard from './RefCard';
import { openRefCard } from './refPicture';
import LikeHint from './LikeHint';
import FollowNote from './FollowNote';
import PartsNote from './PartsNote';
import { beginForms, formsText, lettersWithoutForms } from './formsOffer';
import { MastersPanel } from './ElementsPanel';
import LayersPanel from './LayersPanel';
import { layersOf, addLayer, onGlyph } from '../fontlab/engine/layers';
import { editLayer, keysIn, layerInHand, oneLayer, outlineBehind, outlineEdit, pickSet, pictureInHand, whyNot } from './layerEdit';
import ConjunctTab from './ConjunctTab';
import PicturesDialog from './PicturesDialog';
import { afterTrace } from './traceFlow';
import HelpPanel from './HelpPanel';
import { EndsPanel, StretchPanel, WritingGuidesPanel } from './LivePanel';
import { drawGroups, nextToDraw } from './drawingOrder';
import { startBrush } from '../fontlab/engine/brushes';
import { beginWith, noteBrush, openKit } from './kitHand';
import { BEGIN_DRAWING } from './basicsStart';
import { brushForScripts } from './brushList';
import { trail, useTrail, useBackCloses } from './trail';
import { askExplain } from './helpList';
import { startTour } from './tour';
const ImportDrawing = lazyPart(() => import('./ImportDrawing'), { kind: 'window' });
const HandsDialog = lazyPart(() => import('./HandsDialog'), { kind: 'window' });
const FontVersions = lazyPart(() => import('./FontVersions'), { kind: 'window' });
const SinceExportDialog = lazyPart(() => import('./SinceExport'), { kind: 'window' });
const ActionsDialog = lazyPart(() => import('./ActionsDialog'), { kind: 'window' });
const ScriptDialog = lazyPart(() => import('./ScriptDialog'), { kind: 'window' });
const GenerateDialog = lazyPart(() => import('./GenerateDialog'), { kind: 'window' });

// Pages from the earlier Font Lab that still do their job inside Studio tabs
const InfoTab = lazyPart(() => import('./InfoTab'));
const DesignTab = lazyPart(() => import('./DesignTab'));
const FormsTab = lazyPart(() => import('./FormsTab'));
const StylesTab = lazyPart(() => import('./StylesTab'));
const FeaturesTab = lazyPart(() => import('./FeaturesTab'));
const CheckMode = lazyPart(() => import('../fontlab/CheckMode'));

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
// pages of the Info and Features tabs that the search finds by name
const FOUND_PAGES = [
  ['info', 'names', 'Names and licence'], ['info', 'type', 'Type of design (serif, sans, Naskh, Mincho…)'], ['info', 'scripts', 'Scripts and guides'], ['info', 'metrics', 'Line spacing'], ['info', 'measures', 'Measures'], ['info', 'class', 'Classification'], ['info', 'colors', 'Colours and palettes'], ['info', 'notes', 'Notes'], ['info', 'axes', 'Axes of a variable font'],
  ['features', 'rules', 'Rules'], ['features', 'code', 'Feature code'], ['features', 'classes', 'Classes'], ['features', 'marks', 'Marks'], ['features', 'gdef', 'Glyph classes and ligature carets'], ['features', 'trace', 'Shaping trace'], ['features', 'conjuncts', 'Shaping test'],
];
// how the window looks is kept in this browser; which tabs are open and the tool in hand belong to one sitting
const VIEW_PREF = 'gsx-studio-view';
// what the aids were called in the menu before: the command list still finds them by these
const VIEW_WORDS = { ghost: ['Pale letter to draw over'], fill: ['Fill the outline'], points: ['Show points'], metrics: ['Show metric lines'], kerning: ['Show kerning values'], rulers: ['Rulers at the window’s edge'], color: ['Show colour layers', 'Color layers'], thick: ['Thickness in colour'], stems: ['Stem thickness under the pointer'] };
const keptView = () => { const v = getPref(VIEW_PREF, null); return v && typeof v === 'object' ? v : {}; };
const startView = () => {
  const v = keptView(); const [w, h] = typeof window === 'undefined' ? [1400, 900] : [window.innerWidth, window.innerHeight];
  return {
    toolNames: v.toolNames, snap: v.snap ?? true, aids: readAids(v.aids), hands: readHands(v.hands), ...panelsAtStart(v, w, h, !!globalThis.matchMedia?.('(hover: none) and (pointer: coarse)').matches),
    display: { fill: true, points: true, metrics: true, kerning: true, ...(v.display && typeof v.display === 'object' ? v.display : null) },
  };
};
// accents that are characters of their own, for letters built from parts
const ACCENTS = [0xB4, 0x2C6, 0xA8, 0x2DC, 0xAF, 0x2D8, 0x2D9, 0x2DA, 0x2DD, 0x2C7, 0xB8, 0x2DB];
const defaultText = (p) => spacingText(mainScriptOf(p), p);
let tabSeq = 1;

const Loading = () => <div className="p-10 text-center text-sm text-gray-500 dark:text-gray-400">Loading…</div>;
const NO_TOOLS = {};
// steps that set the room beside a letter by hand, and the step that proposes it
const BY_HAND = /^(Spacing of |Left side of |Right side of |Width of |Moved .+ in its width$|Spaced \d|Centred)/; const SIDES_LABEL = 'Side bearings set for ';
/** Where the pointer is on the canvas, in the status line: the only thing drawn again when it moves. */
const Coords = ({ at }) => { const c = useLiveSlow(at); return c ? <span data-coords className="hidden sm:block shrink-0 whitespace-nowrap overflow-hidden w-28 [contain:strict] h-4 leading-4 tabular-nums will-change-transform">x {c.x} · y {c.y}</span> : null; };

/** The step buttons at the top: back, forward, and where one has been. */
const Steps = ({ spacing = false }) => {
  const t = useT(); const { behind, ahead } = useTrail();
  return (
    <div className="flex items-center mr-1">
      <IconBtn icon={ArrowLeft} name="Back" label={behind ? `Back to ${behind}` : behind === '' ? 'Close what is open' : 'Back'} keys={spacing ? undefined : 'Alt+←' /* there it moves the letter */} disabled={behind === null} onClick={() => trail.back()} />
      <IconBtn icon={ArrowRight} label={ahead ? `Forward to ${ahead}` : 'Forward'} keys={spacing ? undefined : 'Alt+→'} disabled={ahead === null} onClick={() => trail.forward()} className="max-[359px]:hidden [@media(pointer:coarse)]:max-sm:hidden md:max-[1100px]:!hidden" /* (a phone: Back is enough; the bar stays one row with 40 px buttons) */ />
      <Popover menu={t('Where I have been')} button={({ toggle, aria }) => <IconBtn icon={ChevronDown} label="Where I have been" {...aria} onClick={toggle} className="w-6 max-[1100px]:!hidden" size={13} />} className="w-56 max-h-80 overflow-y-auto">
        {({ close }) => <div className="p-1"><p className="px-2 py-1 text-[11px] text-gray-500 dark:text-gray-400">{t('Where I have been')}</p>{trail.list().slice(-25).reverse().map(x => <button key={x.i} type="button" role="menuitem" aria-current={x.now ? 'step' : undefined} onClick={() => { close(); trail.jump(x.i); }} className={cn('block w-full truncate rounded-md px-2 py-1.5 text-left text-xs', x.now ? 'bg-brand-50 dark:bg-brand-900/40 font-medium text-brand-700 dark:text-brand-300' : 'text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800')}>{x.label}</button>)}</div>}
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
  const { doc, apply: applyDoc, docRef, undo: undoNow, redo: redoNow, jump: jumpNow, saved, saveError, retrySave, revert, selectionRef, uiRef, resumedUi } = docApi;
  // what still waits for the shape tools or a file when another project is opened is not for that one
  // A letter that was empty and is drawn now is given its side bearings when it is left (sidesAfterStroke.js): it does not keep the
  // width of the pale letter it was drawn over. Sides set by hand are marked, and are never proposed again.
  const fresh = useRef(new Set());
  const { seat } = doc; const apply = useCallback((fn, label, opts) => {
    if (docRef?.current?.seat !== seat) return false;
    if (opts?.record === false || typeof fn !== 'function') return applyDoc(fn, label, opts);
    const hand = BY_HAND.test(label || ''); const own = (label || '').startsWith(SIDES_LABEL);
    return applyDoc((p) => {
      const n = opts?.beneath ? editShown(p, null, fn, true).project : fn(p); if (!n || n === p || own || n.glyphs === p.glyphs) return n;
      const changed = []; for (let i = 0; i < n.glyphs.length; i++) if (n.glyphs[i] !== p.glyphs[i]) changed.push(i);
      if (hand) { changed.forEach(i => fresh.current.delete(i)); return sidesByHand(n, changed); }
      const bare = (x) => !x || (!x.contours?.length && !x.components?.length);
      changed.forEach((i) => { if (bare(p.glyphs[i]) && n.glyphs[i]?.contours?.length) fresh.current.add(i); });
      return n;
    }, label, opts);
  }, [applyDoc, docRef, seat]);
  // A font file was made of `p`: how the font was then is noted (no step of its own), so that the next one can say what is different. The note stays with this project
  const onExported = useCallback(async (p, file) => { try { const note = await inPieces(exportNote(p, { file })); apply(q => withExportNote(q, note), 'Exported', { record: false }); } catch (err) { console.error(err); } }, [apply]);
  const { openProjectObject } = docApi; const openMade = useCallback((p, o) => openProjectObject(withExportNote(p, null), o), [openProjectObject]);
  // A stroke that was let go a moment ago may still be on its way to the letter (its outline is made away from the page): Undo, Redo
  // and a jump in the history wait for it, so they take back that stroke and not what was there before it
  const undo = useCallback(() => lifts.after(undoNow), [undoNow]); const redo = useCallback(() => lifts.after(redoNow), [redoNow]); const jump = useCallback((i) => lifts.after(() => jumpNow(i)), [jumpNow]);
  const project = doc.project;
  const docKey = doc.key || doc.id;

  // ---------------------------------------------------------------------------
  // Window state (kept when leaving the Studio and coming back)
  // ---------------------------------------------------------------------------
  const [ui, setUi] = useState(() => {
    if (resumedUi) return resumedUi;
    const first = {
      tabs: [...FIXED_TABS, { id: 'text1', type: 'text', text: defaultText(project), mode: 'draw' }],
      active: !doc.original && drawGroups(project).every(q => !q.done) ? 'progress' : 'font', // nothing drawn: start with what to draw
      lastTools: {}, current: null, tool: 'points', ...startView(),
      brushFirst: !doc.original && drawGroups(project).every(q => !q.done), // a font begun here with nothing drawn yet: it starts with the pen of its script, if it has one
    };
    // the tabs that were open when this project was left, on this device: the letters with their views, the lines of text (glyphTabs.js)
    const back = startWith || openAt ? null : restoreTabs(getPref(TABS_PREF, null)?.[docKey], { glyphs: project.glyphs, fixed: FIXED_TABS, pages: PAGE_TYPES, tools: TOOLS.map(x => x.id) });
    return back ? { ...first, ...back } : first;
  });
  uiRef.current = ui;
  // every script with a profile has a pen of its own (and a hand of it may have another). A new font starts with that pen; in any other it only stands in where no brush was ever chosen (the brush a user chose last is left as it is)
  useState(() => { const own = brushForScripts(project.design?.settings?.scripts, handsOf(project)); startBrush(ui.brushFirst ? own : null, own); openKit(docKey, ui.brushFirst); return own; });
  const madeHere = !doc.original; // a font begun in the Studio, not opened from a file
  const patchUi = useCallback((patch) => setUi(u => settleAreas(u, { ...u, ...(typeof patch === 'function' ? patch(u) : patch) })), []);
  const setAids = useCallback((patch) => patchUi(u => ({ aids: { ...(u.aids || AIDS), ...patch }, ...(patch.gridSnap ? { display: { ...u.display, grid: true } } : {}) })), [patchUi]); // (what the drawing keeps to is shown)
  const gridHold = useMemo(() => ({ snap: gridHolds(ui.aids, ui.display), cell: gridCellOf(ui.aids, project.upm), own: ui.aids?.gridCell > 0, set: setAids }), [ui.aids, ui.display, project.upm, setAids]);
  const setHands = useCallback((patch) => patchUi(u => ({ hands: { ...(u.hands || HANDS), ...patch } })), [patchUi]); const hands = ui.hands || HANDS;
  const [gridPicked, setGridSelState] = useState(() => new Set(ui.current !== null ? [ui.current] : []));
  const [pointSel, setPointSel] = useState(() => new Set());
  const narrow = useNarrow(1100); const low = useLow(480); // low: no room for a preview or a status line, whatever was chosen for higher windows
  const [toolSlot, setToolSlot] = useState(null); // the place of the tool's settings in the right panel: the drawing tab fills it
  const desk = useDesk(); const [statusSlot, setStatusSlot] = useState(null); // on a desk the glyph's name, sides and steps are in the status line: the drawing tab puts them into this place (glyphStatus.js)
  const [sideTall, setSideTall] = useState(false); // on a phone: the panels over the whole view
  const phone = useNarrow(768); const tiny = useNarrow(640); const docked = !tiny && !low; // tiny: the status line has nothing to say on pages without a glyph
  const viewNow = useMemo(() => JSON.stringify({ toolNames: ui.toolNames, snap: ui.snap, aids: ui.aids, hands: ui.hands, preview: ui.preview, display: ui.display, ...(phone ? { sheet: ui.inspector } : narrow ? {} : { map: ui.map, inspector: ui.inspector }) }), [ui.toolNames, ui.snap, ui.aids, ui.hands, ui.preview, ui.display, ui.map, ui.inspector, narrow, phone]); // (a narrow window shows one side panel at a time: that is no choice)
  const viewWas = useRef(null);
  useEffect(() => { const was = viewWas.current; viewWas.current = { narrow, phone, viewNow }; if (was && was.narrow === narrow && was.phone === phone && was.viewNow !== viewNow) setPref(VIEW_PREF, { ...keptView(), ...JSON.parse(viewNow) }); }, [narrow, phone, viewNow]);
  // the panels beside the letter on a desk are no wish for the sheet over it on a phone: each keeps its own state when the window goes from one to the other
  const sideWas = useRef({ phone, desk: false }); useEffect(() => { const w = sideWas.current; if (w.phone === phone) return; w.phone = phone; patchUi((u) => { if (!phone) return { inspector: w.desk }; w.desk = u.inspector; return { inspector: !!keptView().sheet }; }); }, [phone, patchUi]);
  // the open tabs are written down for this project, on this device, a moment after they change and when the page is left (glyphTabs.js)
  const keepTabs = useRef(null); const chosen = ui.current;
  useEffect(() => {
    const write = () => { clearTimeout(keepTabs.current); keepTabs.current = null; const now = uiRef.current; const p = docRef?.current?.project; if (now && p && docRef.current.seat === seat) setPref(TABS_PREF, keepIn(getPref(TABS_PREF, null), docKey, packTabs(now, p.glyphs))); };
    clearTimeout(keepTabs.current); keepTabs.current = setTimeout(write, 500);
    const leave = () => { if (keepTabs.current !== null) write(); };
    window.addEventListener('pagehide', leave); document.addEventListener('visibilitychange', leave);
    return () => { window.removeEventListener('pagehide', leave); document.removeEventListener('visibilitychange', leave); };
  }, [ui.tabs, ui.active, chosen, ui.tool, docKey, docRef, uiRef, seat]);
  useEffect(() => () => { if (keepTabs.current !== null) { clearTimeout(keepTabs.current); const now = uiRef.current; const p = docRef?.current?.project; if (now && p && docRef.current.seat === seat) setPref(TABS_PREF, keepIn(getPref(TABS_PREF, null), docKey, packTabs(now, p.glyphs))); } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [palette, setPaletteAt] = useState(null); // null, or when it was asked for: asked for from its own list (Search the help…) it opens anew
  const setPalette = useCallback((on) => setPaletteAt(on ? performance.now() : null), []);
  const [problemsAt, setProblemsOpen] = useState(false); // false; true: just opened; then the id of the tab it was opened over
  const stage = useStages(2); // 0 the frame, 1 the page, 2 the panels and the preview: each is on screen before the next is made
  const [dialog, setDialog] = useState(startWith === 'sheet' ? 'trace-sheet' : null); // 'add' | 'export' | 'trace-sheet'
  const tracing = false; // (a picture is traced in its dialog now)
  const [pictures, setPictures] = useState(() => (startWith === 'pictures' ? { files: [], gid: null } : null)); // the Letters from pictures dialog
  const [zoom, setZoom] = useState(null); const zoomNow = useRef(zoom); zoomNow.current = zoom;
  const [zoomTo, setZoomTo] = useState(null);
  const [focusText, setFocusText] = useState(0); const [said, setSaid] = useState(''); // for screen readers: what a search found, the letter one stepped to
  const [fits] = useState(() => new Map()); // the view each text tab was fitted to: it holds until a letter is opened or Fit is asked for (TextTab)
  const [coords] = useState(() => liveStore(null)); // where the pointer is on the canvas: only the status line hears of it (liveStore.js)
  const [lastId, setLastId] = useState(null); // the command Repeat runs again, on the glyph that is open then
  // an undo can take away glyphs that were selected
  const gridSel = useMemo(() => { const live = [...gridPicked].filter(i => project.glyphs[i] && !project.glyphs[i].removed); return live.length === gridPicked.size ? gridPicked : new Set(live); }, [gridPicked, project.glyphs]);
  const toShow = useRef(null); const takeShown = useCallback(() => { const gid = toShow.current; toShow.current = null; return gid; }, []); // a glyph the Font tab has still to bring into sight (FontTab.jsx)
  const listedRef = useRef([]); const onListed = useCallback((gids) => { listedRef.current = gids; }, []); // the glyphs the Font tab shows
  const placed = useRef(null);
  // the letter in view: a glyph tab shows its own letter, every other page the one chosen last (glyphTabs.js)
  const inFront = currentOf(ui); const current = inFront !== null && inFront !== undefined && project.glyphs[inFront] && !project.glyphs[inFront].removed ? inFront : null;
  const tab = ui.tabs.find(t => t.id === ui.active) || ui.tabs[1];
  // the problems belong to the view they were opened over: they close when another tab is shown, where they would cover half of it
  const problemsFor = tab.type === 'text' ? `${tab.id}:${current}` : tab.id; // (another letter in the same tab is another view)
  if (problemsAt === true) setProblemsOpen(problemsFor); else if (problemsAt && problemsAt !== problemsFor) setProblemsOpen(false);
  const problemsOpen = !!problemsAt && (problemsAt === true || problemsAt === problemsFor);
  const onFontTab = tab.type === 'font';
  // A pan or a zoom changes nothing but a tab's `view`: the commands, the menus and the panels beside the canvas are not made again for it
  const calm = useRef({ ui, tab });
  if (!sameFlat(calm.current.tab, tab, 'view')) calm.current = { ...calm.current, tab };
  if (!(sameFlat(calm.current.ui, ui, 'tabs') && calm.current.ui.tabs.length === ui.tabs.length && ui.tabs.every((t, i) => sameFlat(calm.current.ui.tabs[i], t, 'view')))) calm.current = { ...calm.current, ui };
  const calmTab = calm.current.tab; const calmUi = calm.current.ui;
  const setCurrent = useCallback((gid) => patchUi(u => setCurrentIn(u, gid)), [patchUi]);
  const setGridSel = (s, gid = null) => { setGridSelState(s); if (gid !== null) setCurrent(gid); };
  const setTab = useCallback((id, patch) => patchUi(u => ({ tabs: u.tabs.map(t => (t.id === id ? { ...t, ...patch } : t)) })), [patchUi]);
  // undo brings back the point selection it was made with
  const selNow = useMemo(() => ({ current, points: [...pointSel] }), [current, pointSel]); selectionRef.current = selNow;
  const restored = useRef(doc.restore); // one used before the editor opened (coming back to the Studio) is over
  const keepPoints = useRef(null); // the glyph an undo goes to with its points
  useEffect(() => {
    if (!doc.restore || doc.restore === restored.current) return;
    restored.current = doc.restore;
    const to = doc.restore.current;
    // (a step of another letter: that letter's tab comes to the front, or it opens beside; a kept tab never changes its letter)
    if (to !== undefined && to !== null && to !== current) { keepPoints.current = to; if (isGlyphTab(tab) && project.glyphs[to] && !project.glyphs[to].removed) showGlyph(to, { stay: true }); else setCurrent(to); }
    setPointSel(new Set(doc.restore.points || []));
  }, [doc.restore]); // eslint-disable-line react-hooks/exhaustive-deps
  // a new letter that is left gets its side bearings (once; never one whose sides were set by hand)
  // a letter that is changed keeps the state one began from, by itself (versions.js `keepAuto`): when it is left, and every ten minutes of work on it
  const began = useRef(null);
  useEffect(() => {
    began.current = current !== null && docRef.current ? { gid: current, g: docRef.current.project.glyphs[current] } : null;
    const look = () => { const b = began.current; const now = b && docRef.current && docRef.current.seat === seat ? docRef.current.project.glyphs[b.gid] : null; if (!now || now.removed || now.name !== b.g?.name || (now.contours === b.g.contours && now.components === b.g.components)) return; began.current = { gid: b.gid, g: now }; apply((p) => keepAuto(p, b.gid, b.g), 'Kept a version', { record: false }); };
    // …and when the page is left: before the project is written, which happens at the same moment (useProjectDoc.js)
    const away = () => { if (document.visibilityState === 'hidden') look(); };
    const t = setInterval(look, 600000); document.addEventListener('visibilitychange', away); window.addEventListener('pagehide', look); return () => { clearInterval(t); document.removeEventListener('visibilitychange', away); window.removeEventListener('pagehide', look); look(); };
  }, [current, seat]); // eslint-disable-line react-hooks/exhaustive-deps
  const leftFrom = useRef(current);
  useEffect(() => {
    const was = leftFrom.current; leftFrom.current = current;
    if (was === null || was === current || !fresh.current.has(was)) return;
    fresh.current.delete(was); let said = null; let before = null;
    // (the step belongs to the letter that was left: Undo says so, and goes there)
    const word = glyphWord(project, project.glyphs[was]) || 'the new letter';
    const there = (fn, label) => { const sel = selectionRef.current; selectionRef.current = { current: was, points: [] }; try { return apply(fn, label); } finally { selectionRef.current = sel; } };
    there((p) => { const got = proposedAsDrawn(p, [was]); said = got.changed.length ? got.proposals[was] : null; before = p.glyphs[was]; return got.project; }, `${SIDES_LABEL}${word}`);
    // (the message stays while one draws on in the next letter: its Undo takes back this step, not the newest one)
    const now = docRef.current; const made = now?.past[now.past.length - 1]; const after = now?.project.glyphs[was];
    const back = () => lifts.after(() => {
      const d = docRef.current; if (d?.seat !== seat) return; const top = d.past[d.past.length - 1]; if (top && top.at === made.at && top.label === made.label) { undoNow(); return; }
      if (!there(p => takeBack(p, was, before, after), `Took back the side bearings of ${word}`)) toast(tr('{g} is no longer as it was then: its sides stay as they are.', { g: shownName(d.project.glyphs[was]) }), { id: 'sides-set' });
    });
    // a letter that joins has other forms in a word: they can begin from it now
    const bare = lettersWithoutForms(project, [was])[0];
    if (bare) toast((tt) => <span className="flex items-center gap-3"><span>{`${bare.ch} joins in a word: its ${formsText(bare.forms)} can begin from it.`}</span><button type="button" className="shrink-0 min-h-10 font-semibold text-brand-600 hover:underline" onClick={() => { toast.dismiss(tt.id); loadPathOps().then(() => apply(p => beginForms(p, [bare]).project, `Began the forms of ${bare.ch}`)).catch(() => toast.error('The shape tools could not load.')); }}>{tr('Begin them')}</button></span>, { id: 'forms-offer', duration: 10000 });
    // (what was done, against which letter it was measured, and the way back: the letter may have moved in its width)
    if (said) { const line = `${shownName(project.glyphs[was])}: ${tr(sidesSaid(project, was, said))}`; toast((tt) => <span className="flex items-center gap-3">{line}<button type="button" className="font-semibold text-brand-600 hover:underline" onClick={() => { toast.dismiss(tt.id); back(); }}>{tr('Undo')}</button></span>, { id: 'sides-set', duration: 6000 }); }
  }, [current]); // eslint-disable-line react-hooks/exhaustive-deps
  // points of another glyph, or of a page one left, are not selected
  useEffect(() => { const back = keepPoints.current; keepPoints.current = null; if (back !== null && back === current) return; setPointSel(s => (s.size ? new Set() : s)); }, [current, tab.id]);

  // the shape tools cut and join the parts of conjuncts; those built before they came are built again
  useEffect(() => {
    if (pathOpsReady()) return;
    const at = project; loadPathOps().then(() => { setShapesAt(n => n + 1); apply((p) => rebuildEarly(p, at), 'Built conjuncts', { record: false }); }).catch(() => {}); // (and layers that are cut out or kept are drawn as they go into the font)
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [, setShapesAt] = useState(0);

  const compiled = useCompiledFont(project);
  // The master drawn in text tabs: its outlines and widths are shown and edited there; changes to
  // anything else (kerning, groups) go to the project as usual
  const masterInfo = useMemo(() => mastersOf(project), [project]);
  const master = masterInfo.masters.some(m => m.name === ui.master) ? ui.master : null;
  // the master in view stays in view when it gets another name: one would go on drawing in the main one
  const masterNames = useRef(null);
  useEffect(() => { const names = masterInfo.masters.map(m => m.name); const before = masterNames.current; masterNames.current = names; const now = before && ui.master ? nameNow(before, names, ui.master) : null; if (now && now !== ui.master) patchUi({ master: now }); }, [masterInfo]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = useMemo(() => (master ? masterAsProject(project, master) : project), [project, master]); const readShown = useDeferredValue(shown); // (what is only read, the font map and the words, follows in a piece of work of its own: the letter in hand comes first)
  const masterCompiled = useCompiledFont(master ? shown : null); // compiled only when a master is shown
  const shownCompiled = master ? masterCompiled : compiled;
  const applyShown = useCallback((fn, label, opts) => {
    if (!master) return apply(fn, label, opts);
    let left = [];
    const done = apply((p) => { const res = editShown(p, master, fn, opts?.beneath); left = res.left; return res.project; }, `${label} (${master})`, opts?.beneath ? { ...opts, beneath: false } : opts);
    if (left.length) toast(`${plural(left.length, 'glyph')} built from parts left as ${left.length === 1 ? 'it was' : 'they were'}: every master shares the parts. Show ${masterInfo.mainName} to change them.`, { id: 'master-parts', duration: 6000 });
    return done;
  }, [apply, master, masterInfo.mainName]);
  // Layers (layers.js): the layer in hand of each letter, which takes what is drawn, and its picture in hand. Not saved
  const [picks, setPicks] = useState({});
  const layerPick = current !== null ? picks[current]?.ink ?? null : null; const picPick = current !== null ? picks[current]?.pic ?? null : null;
  const pickLayer = useCallback((gid, patch) => setPicks(m => ({ ...m, [gid]: { ...m[gid], ...patch } })), []);
  const inView = current !== null ? shown.glyphs[current] : null; // the letter as the master in view draws it
  const hand = useMemo(() => layerInHand(inView, layerPick), [inView, layerPick]);
  // points that an outline no longer has are not selected: it was emptied, an older version was put back, a script or an action ran over it
  useEffect(() => {
    if (keepPoints.current !== null) return; // (an undo on its way to another letter: these are the points there)
    const own = inView?.contours || []; setPointSel(s => pointsLeft(own, s));
  }, [inView?.contours]);
  const plainNow = !inView || oneLayer(inView, hand) || !!inView.components?.length; // one ink layer: the letter is changed as it always was
  const stepName = (label) => (master ? `${label} (${master})` : label);
  /** Say why a layer takes no change; true when it does not. */
  const refuseLayer = (l = hand) => { const why = whyNot(l); if (why) toast(tr(why), { id: 'layer-closed' }); return !!why; };
  /** Add contours to the layer in hand of the letter in view. Gives where they begin in the letter's list, -1 when nothing was added, -2 when they went into a sketch. */
  const addShapes = (cs, label) => {
    if (current === null || !cs.length || refuseLayer()) return -1;
    if (plainNow) { const n0 = inView.contours.length; return applyShown((p) => setOutline(p, current, { contours: [...p.glyphs[current].contours, ...cs] }), label) ? n0 : -1; }
    const at = hand.kind === 'ink' ? hand.end : -2;
    return apply((p) => editLayer(p, current, hand.id, own => [...own, ...cs], { master }), stepName(label)) ? at : -1;
  };
  // the checks look at every glyph: they wait for a pause (and for the hand to rest), and only what is about to be exported is checked at once
  const [checked, setChecked] = useState({ project: null, issues: [] }); const checkMs = useRef(0);
  const exporting = dialog === 'export';
  useEffect(() => {
    if (checked.project === project) return undefined;
    let stop = null; let off = false;
    const check = async () => { const from = performance.now(); const found = await inPieces(checking(project, { madeHere }), { between: exporting ? undefined : calmBreath, stop: () => off }); if (!found) return; checkMs.current = performance.now() - from; setChecked({ project, issues: found }); };
    if (exporting) { afterPaint().then(() => { if (!off) check(); }); return () => { off = true; }; } // (asked for now)
    const look = (at) => { stop = afterGesture(() => { stop = whenIdle(() => { const next = measureAhead(project, at); if (next >= 0) { look(next); return; } check(); }); }); };
    const t = setTimeout(() => look(0), checked.project ? Math.min(4000, Math.max(350, checkMs.current * 3)) : 0);
    return () => { off = true; clearTimeout(t); stop?.(); };
  }, [project, madeHere, checked.project, exporting]);
  const { issues } = checked;
  // counted and named as in the list that opens
  const grave = issues.filter(i => i.severity === 'error').length; const warnings = issues.filter(i => i.severity === 'warning').length; const problemCount = grave || warnings;
  const problemText = [grave && plural(grave, 'problem'), warnings && plural(warnings, 'warning')].filter(Boolean).join(', ') || (checked.project ? 'No problems' : 'Checking…');

  // the tab that opens comes into sight in the strip
  const dragged = useRef(null); const [dragOver, setDragOver] = useState(null); const [tabMenu, setTabMenu] = useState(null); // a tab being dragged to another place; the menu of a letter's tab
  const strip = useRef(null);
  useEffect(() => { let off = false; afterPaint().then(() => { if (!off) strip.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }); return () => { off = true; }; }, [tab.id]); // (once it is laid out: asked before, the page would be laid out twice)
  // scripts and the tools that make glyphs work on the font itself, whichever master is shown
  const sayMain = () => { if (master) toast(`This changes ${masterInfo.mainName}, not ${master}.`, { id: 'main-master', duration: 5000 }); };

  // Full canvas: only the menus, the tools and the letter
  const full = !!ui.full && tab.type === 'text';
  useEffect(() => { if (ui.full && !full) patchUi({ full: false }); }, [ui.full, full, patchUi]); // it is for this drawing, not for the next one opened from another page
  // on a phone on its side the main menu makes room for the letter: it is back on the other tabs, at the start page, and upright
  // on a phone the app's own navigation makes room while a letter is drawn: the tools stand there instead, with the way out (PhoneStrip)
  const strip1 = tiny && tab.type === 'text' && !full;
  const bare = full || ((tiny || (low && phone)) && tab.type === 'text');
  const [toolSheet, setToolSheet] = useState(false); const closeSheet = useCallback(() => setToolSheet(false), []); const openSheet = useCallback((part) => setToolSheet(part === 'pages' ? 'pages' : 'tools'), []); // (which part of the sheet stands first)
  useEffect(() => { onChrome?.(bare ? 'full' : 'editor'); }, [bare]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => onChrome?.(null), []); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------------------------------------------------------------------------
  // Tabs
  // ---------------------------------------------------------------------------
  const openTab = (asked, how = {}) => {
    const [type, given] = movedPage(asked, how);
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
  // (only the tabs of Draw are open and closed: the pages of the other areas lie behind them)
  const draws = (u) => ({ ...u, tabs: u.tabs.filter(t => !isPage(t)) }); const withPages = (u, res) => (res.tabs ? { ...res, tabs: [...res.tabs, ...u.tabs.filter(isPage)] } : res);
  const area = areaOf(tab.type);
  const goArea = (id) => { if (id === area) return; if (id === 'draw') { patchUi(u => activate(u, drawTab(u))); return; } openTab((ui.lastIn || {})[id] || TYPES_IN[id][0]); };
  const closeTab = (id) => patchUi(u => withPages(u, closeIn(draws(u), id, FIXED_TABS.map(f => f.id))));
  const showTab = (id) => patchUi(u => activate(u, id));
  // the glyphs in the order the grids show them, and the letter to begin with
  const groups = useMemo(() => drawGroups(project), [project]);
  const order = useMemo(() => letterOrder(project), [project]);
  const firstUp = useMemo(() => nextToDraw(groups), [groups]);
  const drawOrder = useMemo(() => groups.flatMap(q => q.glyphs.map(x => x.gid)), [groups]); // the order of Progress: the arrows of the glyph bar and the keys , and . go through it, as "Next" does
  const startGid = () => current ?? firstUp?.gid ?? order[0] ?? 0;
  /** Open a glyph for drawing: in the text tab, with its neighbours. */
  // the neighbours a letter was lent for spacing go when it is drawn on
  const alone = (t) => (t.lent || (t.glyphWindow && t.text === defaultText(project)) ? { mode: 'draw', text: '/?', lent: false } : { mode: 'draw' });
  // FontLab's Glyph window: the glyph on its own, large, in a tab. Several letters can be open at once (glyphTabs.js):
  // `how.fresh` (or true): a tab of its own that is kept; without it the letter goes into the tab in front when that is only a look
  const showGlyph = (gid, how = null) => {
    const fresh = how === true || how?.fresh === true; const stock = defaultText(project); let shut = null;
    patchUi((u) => { const { closed, ...patch } = openIn(u, gid, { fresh, stay: how?.stay === true, id: `glyph${++tabSeq}${Date.now().toString(36)}`, stock, fixed: FIXED_TABS.length }); shut = closed; return patch; });
    setTimeout(() => { const g0 = shut !== null && shut !== undefined ? docRef?.current?.project.glyphs[shut] : null; if (g0) toast(tr('{n} letters are open at most: the tab of {g} was closed.', { n: MOST, g: shownName(g0) }), { id: 'tabs-most' }); });
  };
  const [partsNote, setPartsNote] = useState(null); // what the last "Add accented letters from parts" built and left
  const openGlyph = (gid, how = null) => { setGridSelState(new Set([gid])); showGlyph(gid, how); };
  const openConjunct = (text) => patchUi(u => {
    const has = u.tabs.find(t => t.type === 'conjunct');
    return has ? { active: has.id, tabs: u.tabs.map(t => (t === has && text ? { ...t, text } : t)) } : { active: 'conjunct', tabs: [...u.tabs, { id: 'conjunct', type: 'conjunct', text }] };
  });
  /** Take a drawing tool: it works on the canvas, so the glyph opens when another view is up. */
  const pickTool = (id) => {
    const group = TOOLS.find(t => t.id === id)?.group;
    patchUi(u => ({ tool: id, ...(u.tool !== id ? { toolBefore: u.tool } : {}), lastTools: { ...(u.lastTools || {}), [group]: id } }));
    if (tab.type !== 'text') openGlyph(startGid()); else pickMode('draw');
  };
  // a font that was just made begins with what its style is drawn with: the tool of its kit where that is not a brush (Pixel: the squares)
  const begins = useRef(null); begins.current = () => { const k = beginWith(project, project.glyphs[current ?? startGid()]); if (!k?.tool) return; pickTool(k.tool); if (tab.type === 'text') setTab(tab.id, k.set); };
  useEffect(() => { const on = () => begins.current(); window.addEventListener(BEGIN_DRAWING, on); return () => window.removeEventListener(BEGIN_DRAWING, on); }, []);
  /** The text tab to go to from another page: the one used last. */
  const lineTab = () => { const all = ui.tabs.filter(t => t.type === 'text' && !t.glyphWindow); return all.find(t => t.id === ui.lastText) || all[all.length - 1]; };
  /** Draw, side bearings or kerning. A glyph alone gets neighbours to space it against. */
  const pickMode = (mode) => {
    const line = (t) => {
      if (mode === 'draw') { const next = alone(t); return next.text ? { ...t, ...next, view: null, activeIdx: undefined } : { ...t, mode }; }
      return (t.text || '').trim() === '/?' ? { ...t, mode, text: defaultText(project), lent: true, view: null, activeIdx: undefined } : { ...t, mode };
    };
    if (mode !== 'draw') patchUi(u => ({ lastTools: { ...(u.lastTools || {}), line: mode } }));
    if (tab.type === 'text') { patchUi(u => ({ tabs: u.tabs.map(t => (t.id === tab.id ? line(t) : t)) })); return; }
    const to = lineTab();
    if (!to) { const id = `text${++tabSeq}${Date.now().toString(36)}`; patchUi(u => ({ tabs: [...u.tabs, { id, type: 'text', text: defaultText(project), mode }], active: id, current: u.current ?? startGid() })); } else patchUi(u => ({ active: to.id, current: u.current ?? startGid(), tabs: u.tabs.map(t => (t.id === to.id ? line(t) : t)) }));
  };
  useEffect(() => { if (tab.type === 'text' && ui.lastText !== tab.id) patchUi({ lastText: tab.id }); }, [tab.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // the rest of the app asked for a glyph ("Edit in Studio" in the glyph viewer)
  // … or for a page (the card of the Basics)
  useEffect(() => { if (openAt?.type) openTab(openAt.type, openAt.page ? { page: openAt.page } : {}); else if (openAt && project.glyphs[openAt.gid]) openGlyph(openAt.gid); }, [openAt]); // eslint-disable-line react-hooks/exhaustive-deps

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
  const upNext = useMemo(() => { const up = g && (g.contours?.length || g.components?.length) ? nextToDraw(groups, current) : null; return up && { ...up, step: stepIn(drawOrder, order, current, 1) === up.gid }; }, [groups, g, current, drawOrder, order]); // (`step`: the arrow would go to the same letter, so one button is enough)
  // a narrow window (or a page zoomed in) keeps room for the drawing: one side panel at a time
  const mapShown = ui.map !== false && !(narrow && ui.inspector);
  // in Full canvas asking for a panel brings the window back, with that panel
  const togglePanel = (id) => patchUi(u => { const on = full && id !== 'help' ? true : id === 'map' ? !mapShown : !u[id]; return { [id]: on, ...(full && id !== 'help' ? { full: false } : {}), ...(id === 'map' && on && narrow ? { inspector: false } : {}) }; });
  const problemsBeside = !phone && !full && !!ui.inspector && ['font', 'text'].includes(tab.type); // the problems lie over the panel at the right: the preview keeps its room
  // why a panel has no use on this page (its button and its key say so)
  const noPanel = useMemo(() => noPanelOn(tab.type, { low, phone, tiny, problems: problemsOpen && !problemsBeside }), [tab.type, low, phone, tiny, problemsOpen, problemsBeside]);
  // some of the outline commands also say how much they changed: { contours, added }. `none`: what to say when nothing had to change
  const editContours = (fn, label, { none = 'Nothing to change.', moved = false } = {}) => {
    if (current === null) return;
    let was = null; let now = null; let closed = null;
    const make = (cur) => { const made = fn(cur); const next = Array.isArray(made) ? made : made?.contours; if (!next || sameOutline(next, cur)) return null; was = cur; now = next; return next; };
    if (plainNow && refuseLayer()) return;
    // a letter with layers: each layer takes its own part of the new outline (layerEdit.js)
    const done = plainNow ? applyShown((p) => { const next = make(p.glyphs[current].contours); return next ? setOutline(p, current, { contours: next }) : p; }, label)
      : apply((p) => outlineEdit(p, current, make, { master, hand: layerPick, refused: (l) => { closed = l; } }), stepName(label));
    if (closed) { refuseLayer(closed); return; }
    if (!done) { if (!now) toast(none, { id: 'cmd-why' }); return; }
    if (moved && selectionRef.current.current === current) setPointSel(s => pickAgain(was, now, s)); // the points have other numbers now
  };
  const drawing = tab.type === 'text' && (tab.mode || 'draw') === 'draw'; // points are on screen only here
  const keysOrAll = () => (drawing && pointSel.size ? pointSel : null);
  const keyNow = useRef(null); const overlapAsked = useRef(null); const heardRun = useRef(null); // (heardRun: a command run by its id from a message, as the page is by then)
  const canvasDo = useRef(null); // what the canvas does for a command: { simplify, slide } (TextTab.jsx)
  const pickedContours = () => [...new Set([...pointSel].map(k => parseKey(k)[0]))];
  const withPathOps = async (fn) => {
    if (!pathOpsReady()) toast.loading(tr('Loading the shape tools…'), { id: 'shape-tools' });
    try { await loadPathOps(); } catch (err) { toast.error(`The shape tools could not load: ${err?.message || err}`, { id: 'shape-tools' }); return; }
    toast.dismiss('shape-tools'); fn();
  };
  // the glyphs a command works on: those one can see, so none on the other pages
  const targets = () => (onFontTab ? [...gridSel] : tab.type === 'text' && current !== null ? [current] : []);
  // the Font tab shows the main master, a text tab the one picked: what is seen is what is changed
  const seen = tab.type === 'text' ? shown : project; const applySeen = tab.type === 'text' ? applyShown : apply;
  // letters as SVG: what is seen of them (letterSvg.js)
  const showsInk = (gid) => { const x = seen.glyphs[gid]; return !!x && (hasInk(seen, x) || !!x.meta?.colorLayers?.length); };
  const svgWhen = () => { const ids = targets(); return !ids.length ? (onFontTab ? 'Select glyphs' : noGlyph) : ids.some(showsInk) ? true : 'Nothing is drawn yet'; };
  const svgOpts = { stands: (gid) => ui.display.upright !== false && standsUpright('', seen.glyphs[gid]) };
  const inRow = (ids) => (ids.length > 1 ? order.filter(gid => ids.includes(gid)) : ids); // (as the font table has them)
  const copyAsSvg = async (picked) => {
    const ids = inRow(picked); const one = ids.length === 1 && seen.glyphs[ids[0]]; const m = import('./letterSvg');
    try { await (await m).copySvg(m.then(x => x.makeSvg(seen, ids, svgOpts))); toast.success(`Copied ${one ? glyphWord(project, one) || one.name : plural(ids.filter(showsInk).length, 'letter')} as SVG.`, { id: 'copy' }); }
    catch (err) { console.error(err); toast.error(err?.code === 'empty' ? 'Nothing is drawn yet.' : 'Copying is not allowed here. Use File › Download as SVG.', { id: 'copy' }); }
  };
  const saveSvg = async (picked) => {
    const ids = inRow(picked);
    try {
      const [{ svgDownload }, { saveAs }] = await Promise.all([import('./letterSvg'), import('file-saver')]); const res = await svgDownload(seen, ids, { ...svgOpts, stem: defaultFileStem(project) });
      if (!res) { toast.error('Nothing is drawn yet.', { id: 'copy' }); return; }
      saveAs(res.blob, res.fileName); if (res.count > 1 || ids.length > 1) toast.success(`${plural(res.count, 'letter')} in the ZIP${res.count < ids.length ? `; ${ids.length - res.count} without a drawing left out` : ''}.`, { id: 'copy' });
    } catch (err) { console.error(err); toast.error(`The file could not be made: ${err?.message || err}`, { id: 'copy' }); }
  };
  // a deleted letter comes back in its own place, with the kerning and rules it had
  const addListed = (list, noCode = []) => apply((p) => linkNukta(withTyped(p, list, noCode)), !list.length ? `Added ${noCode.map(x => x.text).join(' ')}` : list.length === 1 && !noCode.length ? `Added ${list[0].name}` : `Added ${plural(list.length + noCode.length, 'glyph')}`);
  const addChars = (cps) => { const list = glyphListForCps(cps, project); if (list.length) addListed(list); };
  // Pictures of letters (dropped, pasted or picked): the dialog traces them into their glyphs.
  // With `gid` the picture is of that glyph; without, each file goes to the letter it is named after
  const openPictures = (files, gid = null) => setPictures({ files: files || [], gid: gid !== null && (files || []).length < 2 ? gid : null });
  // the picture in hand (else the top one that is shown) goes to the tracing dialog for one letter
  const tracePictureNow = () => { const img = current !== null ? pictureInHand(project.glyphs[current], picPick) : null; if (img?.src) setPictures({ files: [], gid: current, trace: img }); };
  // pasting a picture (a screenshot, a copied scan) into a text tab places it behind the glyph; anything
  // else pastes what was copied in the Studio (copying here takes the clipboard, so the newest copy counts)
  const pasteSoon = useRef(null);
  useEffect(() => {
    const onPaste = (e) => {
      if (typingIn(e) || dialog || pictures || palette !== null) return;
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

  // The font has one history. Undo asked for on a drawing whose last step is in another letter says so first and does nothing;
  // asked once more it takes the step back and shows that letter (glyphTabs.js `undoGate`). The same for Redo
  const asked = useRef(null);
  const stepHere = (step, go, word, did) => {
    const gate = undoGate(step, { current, drawing: tab.type === 'text', asked: asked.current?.at > Date.now() - 8000 ? asked.current.step : null });
    const there = step ? project.glyphs[step.sel?.current] : null; const name = there && !there.removed ? shownName(there) : null;
    if (gate === 'say' && name) { asked.current = { step, at: Date.now() }; toast(tr(word === 'Undo' ? 'The last step was made in another letter, {g}: “{what}”. Undo once more to take it back there.' : 'The step to redo is in another letter, {g}: “{what}”. Redo once more to make it there.', { g: name, what: step.label }), { id: 'undo-there', duration: 7000 }); return; }
    asked.current = null; if (gate === 'go' && name) toast(tr('{did} in {g}: {what}', { did, g: name, what: step.label }), { id: 'undo-there', duration: 5000 });
    go();
  };
  const openHands = useCallback(() => setDialog('hands'), []);
  const undoHere = () => stepHere(doc.past[doc.past.length - 1], undo, 'Undo', 'Undone'); const redoHere = () => stepHere(doc.future[0], redo, 'Redo', 'Redone');
  const history = { undo: doc.past[doc.past.length - 1]?.label || '', redo: doc.future[0]?.label || '', onUndo: undoHere, onRedo: redoHere }; // (for the fingers on the canvas)
  const noGlyph = 'Open a glyph first';
  const capsScript = ['Latn', 'Grek', 'Cyrl'].includes(mainScriptOf(project)) || project.glyphs.some(x => !x.removed && x.unicodes?.[0] === 0x41 && x.contours?.length); // (accents from parts and small caps belong to these)
  const drawOnly = () => (tab.type !== 'text' ? 'Works in a text tab' : !g ? noGlyph : g.components?.length ? 'This glyph is built from parts: decompose it first' : true);
  const needPoints = (n = 1) => () => { const d = drawOnly(); if (d !== true) return d; if (!drawing) return 'Works in Draw mode, where the points are'; return pointSel.size >= n ? true : n === 1 ? 'Select points first' : `Select at least ${n} points`; };
  const needContour = () => { const d = drawOnly(); if (d !== true) return d; return g.contours.length ? true : 'The glyph has no contours yet'; };

  // the other styles of a variable font go by the order of the points, so it can't change in a glyph that varies
  const varies = (gid) => !!project.glyphs[gid]?.vars && !(master && tab.type === 'text');
  const inOrder = (when) => () => { const d = when(); return d === true && varies(current) ? 'This glyph varies: its points must keep their order' : d; };
  /** Go to the next or previous glyph. A line of the person's own stays as it is: the glyph opens beside it. */
  const stepTo = (by) => {
    const n = stepIn(drawOrder, order, current, by); if (n === undefined) return;
    if (tab.type === 'text' && (isGlyphTab(tab) || !(tab.text || '').includes('/?'))) { openGlyph(n); return; } // (a kept tab keeps its letter: the next one opens beside it)
    setCurrent(n); setGridSelState(new Set([n]));
    if (tab.type === 'text') setTab(tab.id, { activeIdx: undefined });
  };

  // ---------------------------------------------------------------------------
  // Commands (one list for menus, palette and keys)
  // ---------------------------------------------------------------------------
  const ctx = useMemo(() => ({ project, current, pointSel, gridSel, tab: calmTab }), [project, current, pointSel, gridSel, calmTab]);
  const whole = () => docApi.latest?.() || doc; // (Ctrl+S is pressed in a field too, before what was typed there is in the project)
  const ownFile = useOwnFile(doc.id); const ufoFolder = useUfoFolder(doc.id);
  const keySet = useKeySet(); const commands = useMemo(() => {
    const C = [];
    const add = (menu, list) => list.forEach(c => C.push(c === '-' ? { sep: true, menu } : { ...c, menu, menuLabel: MENUS.find(m => m.id === menu)?.label }));
    const last = () => C.find(c => c.id === lastId);
    add('file', [
      { id: 'home', label: 'All projects', run: onHome },
      { id: 'import-drawing-file', label: 'Import SVG or PDF into the letter…', hint: 'Shapes drawn in another program', when: () => (g && !g.components?.length ? true : g ? 'This glyph is built of other letters' : 'Open a letter first'), run: () => setDialog('import-drawing') },
      { id: 'export', label: 'Export font…', keys: 'Ctrl+E', hint: 'TTF, OTF, WOFF2, web kit, UFO', run: () => startTransition(() => setDialog('export')) },
      { id: 'save-gsx', label: 'Download the project (.gsx)', hint: 'Keep it elsewhere or open it on another computer', run: () => import('./gsxFile').then(m => m.downloadGsx(doc)).catch(e => toast.error(`The project could not be downloaded: ${e?.message || e}`)) },
      ...(ownFile.can ? [
        { id: 'save-file', label: ownFile.file ? `Save to ${ownFile.file.name}` : 'Save to a file…', names: ['Save', 'Save as', 'Save to a file'], keys: 'Ctrl+S', hint: ownFile.file ? `The project goes into the same file again. Last saved there: ${new Date(ownFile.file.at).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}` : 'Choose a .gsx file once; from then on the project is saved into it, with no new copy each time', run: () => ownFile.save(whole()), noRepeat: true },
        ...(ownFile.file ? [{ id: 'save-file-other', label: 'Save to another file…', hint: 'From then on the project is saved there', run: () => ownFile.save(whole(), true), noRepeat: true }] : []),
      ] : []),
      ...(ufoFolder.can ? [{ id: 'ufo-folder', label: ufoFolder.folder ? `Update the UFO folder “${ufoFolder.folder.name}”` : 'Write as a UFO folder…', names: ['Git', 'GitHub', 'UFO', 'Source files'], hint: 'One file for each letter, only what changed is written: for Git', run: () => ufoFolder.write(whole()), noRepeat: true }] : []),
      ...(canShareFile('project.gsx', 'application/json') ? [{ id: 'share-gsx', label: 'Share the project (.gsx)…', names: ['Send', 'WhatsApp', 'Drive'], hint: 'Send it to another app or person from this device', run: () => import('./gsxFile').then(m => m.gsxOf(doc)).then(made => shareOut(made)).catch(e => toast.error(`The project could not be shared: ${e?.message || e}`)) }] : []),
      { id: 'save-svg', label: targets().length > 1 ? 'Download the letters as SVG' : 'Download as SVG', hint: targets().length > 1 ? 'A file for each selected letter, in one ZIP' : 'The letter as you see it, for a drawing program or a web page', when: svgWhen, run: () => saveSvg(targets()) },
      { id: 'use', label: 'Open with the other fonts', hint: 'Use the font in the Glyphs, Overview and Tester', run: async () => { try { await handOff(); toast.success('The edited font is open with your other fonts.'); } catch (e) { toast.error(`Could not open it: ${e?.message || e}`); } } },
      { id: 'tester', label: 'Try in the Type Tester', run: async () => { try { await handOff(); onTester(); } catch (e) { toast.error(`${e?.message || e}`); } } },
      { id: 'compare', label: 'Compare with the original', when: () => (doc.original ? true : 'This font was made here: there is no original'), run: async () => { try { const id = await handOff(); onCompare({ editedId: id, originalBuffer: doc.original, originalName: doc.sourceName, sourceKey: doc.sourceKey }); } catch (e) { toast.error(`${e?.message || e}`); } } },
      { id: 'font-versions', label: 'Versions of the font…', names: ['Snapshot', 'Compare versions', 'Save a version'], hint: 'Keep the whole font under a name, see which letters are different now, and go back', run: () => setDialog('versions') },
      { id: 'since-export', label: 'Changed since the last export…', names: ['What changed', 'Release notes', 'Font log', 'Diff'], hint: 'Which letters, spacing and rules are different from the file you made last', when: () => (lastExport(project) ? true : 'No font file has been made from this project yet'), run: () => setDialog('since') },
      { id: 'revert', label: 'Start over from the original', when: () => (doc.original ? true : 'This font was made here: there is no original'), run: async () => { if (await ask({ title: 'Go back to the original font?', text: 'The changes made in this project go. Undo brings them back.', yes: 'Go back', danger: true })) revert(); } },
    ]);
    add('edit', [
      { id: 'undo', label: doc.past.length ? `Undo ${doc.past[doc.past.length - 1].label}` : 'Undo', keys: 'Ctrl+Z', when: () => (doc.past.length ? true : 'Nothing to undo'), run: undoHere, noRepeat: true },
      { id: 'redo', label: doc.future.length ? `Redo ${doc.future[0].label}` : 'Redo', keys: ['Ctrl+Shift+Z', 'Ctrl+Y'], when: () => (doc.future.length ? true : 'Nothing to redo'), run: redoHere, noRepeat: true },
      { id: 'repeat', label: last() ? `Repeat: ${last().label}` : 'Repeat the last command', keys: 'Ctrl+Alt+R', when: () => (last() ? canRun(last(), ctx) : 'No command yet'), run: () => last()?.run(ctx), noRepeat: true },
      { id: 'copy', label: 'Copy', keys: 'Ctrl+C', when: () => (targets().length ? true : onFontTab ? 'Select glyphs' : noGlyph), run: () => {
        // the computer's clipboard gets the letters as text, so a picture copied earlier is not pasted instead
        navigator.clipboard?.writeText(targets().map(i => shownName(project.glyphs[i])).join(' ')).catch(() => {});
        if (onFontTab) { setCopied(copyGlyphs(project, [...gridSel], docKey)); toast(`Copied ${plural(gridSel.size, 'glyph')}`, { id: 'copy' }); return; }
        const own = shown.glyphs[current].contours;
        const cs = drawing && pointSel.size && !g.components?.length ? contoursOfSelection(own, pointSel).map(i => own[i]) : resolveContours(shown, current);
        if (!cs.length) { toast('The glyph has no contours yet', { id: 'copy' }); return; }
        setCopied({ kind: 'contours', contours: cs, upm: project.upm, from: `${docKey}:${current}` }); toast(`Copied ${plural(cs.length, 'contour')}`, { id: 'copy' });
      }, noRepeat: true },
      { id: 'copy-svg', label: 'Copy as SVG', hint: 'The letter as you see it, to paste into Illustrator, Inkscape, Figma or a web page', when: svgWhen, run: () => copyAsSvg(targets()) },
      { id: 'cut', label: 'Cut', keys: 'Ctrl+X', hint: 'The chosen shapes go to the clipboard; Paste puts them back in the same place, here or in another letter', when: () => (onFontTab ? 'Works on shapes while drawing a letter' : !g ? noGlyph : drawing && pointSel.size && !g.components?.length ? true : 'Select a shape first'), run: () => {
        const own = shown.glyphs[current].contours; const those = contoursOfSelection(own, pointSel); if (!those.length) return; const gone = new Set(those.map(i => own[i]));
        navigator.clipboard?.writeText(shownName(g)).catch(() => {}); setCopied({ kind: 'contours', contours: those.map(i => own[i]), upm: project.upm, from: `${docKey}:${current}` });
        editContours(cs => cs.filter(c => !gone.has(c)), `Cut ${plural(those.length, 'shape')}`); setPointSel(new Set());
      }, noRepeat: true },
      { id: 'paste', label: 'Paste', keys: 'Ctrl+V', when: () => (!getCopied() ? 'Copy something first' : targets().length ? true : onFontTab ? 'Select glyphs' : noGlyph), run: () => {
        const c = getCopied();
        if (!c) return;
        if (c.kind === 'glyphs') {
          const to = targets();
          if (!to.length) return;
          applySeen((p) => pasteGlyphs(p, to, c, { doc: docKey, flat: !onFontTab && !!master }), `Pasted into ${plural(to.length, 'glyph')}`);
          if (c.doc !== docKey && masterInfo.masters.length && (onFontTab || !master)) toast(`Pasted into ${masterInfo.mainName} only: the other masters have no drawing of ${to.length === 1 ? 'it' : 'them'} yet.`, { id: 'paste-masters', duration: 6000 });
          return;
        }
        if (current === null) return;
        let n0 = 0; let done; const put = c.from === `${docKey}:${current}` ? c : fitPasted(project, current, c); // (in the letter it came from: the very same place. In another, what would land beside the letter, or in another size, is brought in)
        if (put.moved || put.scaled) toast(put.scaled ? 'The shape was far from the size of a letter: it is fitted to this one.' : 'The shape stood outside this letter: it is brought in.', { id: 'paste-fit' });
        if (plainNow) { if (refuseLayer()) return; done = applySeen((p) => { const res = pasteContours(p, current, put); n0 = res.from; return res.project; }, 'Pasted contours'); } else { n0 = addShapes(copiedFor(project, put), 'Pasted contours'); done = n0 !== -1; } // (into the layer in hand)
        if (done && drawing && n0 >= 0) setPointSel(new Set(c.contours.flatMap((cc, i) => cc.map((_, pi) => `${n0 + i}:${pi}`))));
      }, noRepeat: true },
      { id: 'delete', label: onFontTab ? 'Delete glyphs' : 'Delete points', keys: ['Delete', 'Backspace'], when: () => (onFontTab ? (gridSel.size ? true : 'Select glyphs') : drawing && pointSel.size ? true : 'Select points'), run: async () => {
        if (onFontTab) {
          const ids = [...gridSel].filter(i => i > 0);
          if (!ids.length) { toast('.notdef can’t be deleted: every font needs it for characters it lacks.', { id: 'cmd-why' }); return; }
          const users = builtFrom(project, ids).length;
          if (!await ask({ title: `Delete ${plural(ids.length, 'glyph')}?`, text: `${users ? `${plural(users, 'glyph')} built from ${ids.length === 1 ? 'it' : 'them'} will keep ${users === 1 ? 'its' : 'their'} shape, as contours. ` : ''}Undo brings ${ids.length === 1 ? 'it' : 'them'} back.`, yes: 'Delete', danger: true })) return;
          apply((p) => deleteGlyphs(p, ids), `Deleted ${plural(ids.length, 'glyph')}`);
          setGridSelState(new Set());
          return;
        }
        // the points go, the curve stays: the two stretches beside a point become one that runs as they did
        editContours(cs => removePoints(cs, pointSel).contours, 'Deleted points', { none: 'These points hold the shape: a shape keeps two points, one of straight lines three.' }); setPointSel(new Set());
      } },
      { id: 'deselect', label: 'Deselect', keys: 'Ctrl+Shift+A', when: () => ((onFontTab ? gridSel.size : pointSel.size) ? true : 'Nothing is selected'), run: () => { if (onFontTab) setGridSelState(new Set()); else setPointSel(new Set()); }, noRepeat: true },
      { id: 'select-all', label: 'Select all', keys: 'Ctrl+A', when: () => (onFontTab ? true : !g || tab.type !== 'text' ? noGlyph : drawing ? true : 'Works in Draw mode'), run: () => { if (onFontTab) setGridSelState(new Set(listedRef.current)); else setPointSel(keysIn(shown.glyphs[current].contours, pickSet(shown.glyphs[current]))); }, noRepeat: true },
    ]);
    add('glyph', [
      { id: 'add-glyphs', label: 'Add glyphs…', keys: 'Alt+N', hint: 'Characters, code points, names', run: () => setDialog('add') },
      { id: 'duplicate', label: 'Duplicate', keys: 'Ctrl+D', when: () => (targets().length ? true : 'Select a glyph'), hint: 'The selected shapes of a drawing, else the glyph', run: () => {
        if (drawing && pointSel.size && !g.components?.length) {
          const own = shown.glyphs[current].contours; const cs = contoursOfSelection(own, pointSel).map(i => own[i].map(q => ({ ...q, x: q.x + 20, y: q.y + 20 })));
          const at = addShapes(cs, `Copied ${plural(cs.length, 'shape')}`); // (into the layer in hand)
          if (at !== -1) setPointSel(new Set(at < 0 ? [] : cs.flatMap((c, i) => c.map((_, pi) => `${at + i}:${pi}`))));
          return;
        }
        const ids = targets(); const at = project.glyphs.length;
        if (!apply((p) => duplicateGlyphs(p, ids), `Duplicated ${plural(ids.length, 'glyph')}`)) return;
        const made = docApi.docRef?.current?.project.glyphs[at]?.name;
        if (made) toast((tt) => <span className="flex items-center gap-3">{ids.length === 1 ? `Copied ${project.glyphs[ids[0]].name} to a new glyph, ${made}.` : `Copied ${plural(ids.length, 'glyph')} to new glyphs, ${made} and on.`}<button type="button" className="font-semibold text-brand-600 dark:text-brand-400 hover:underline" onClick={() => { toast.dismiss(tt.id); openLater.current(at, made); }}>Open it</button></span>, { id: 'duplicated', duration: 6000 });
      } },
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
      { id: 'build-accents', label: 'Add accented letters from parts…', hint: 'À Á Â … built from the letters and accents the font has', when: () => (capsScript ? true : 'For Latin, Greek and Cyrillic fonts'), run: () => {
        const list = buildableCharacters(project); const waiting = waitingAccents(project, list); const wait = waiting.map(cp => String.fromCodePoint(cp)); const waits = wait.length ? `${plural(wait.length, 'accented letter')} of the font still ${wait.length === 1 ? 'waits' : 'wait'} for a letter or an accent to be drawn: ${wait.slice(0, 8).join(' ')}${wait.length > 8 ? ' …' : ''}` : '';
        const note = (made, failed = []) => { const waits = [...lacksOfAccents(project, waiting).map(w => (w.lacks.length ? w : { ...w, why: 'its parts could not be put together' })), ...failed]; setPartsNote(made.length || waits.length ? { id: project.id, made, waits } : null); };
        if (!list.length) {
          note([]);
          const has = (cps) => project.glyphs.filter(x => !x.removed && x.unicodes.some(cps));
          const accents = has(cp => ACCENTS.includes(cp) || (cp >= 0x300 && cp <= 0x36F));
          if (!has(cp => cp < 0x80 && /[a-z]/i.test(String.fromCodePoint(cp))).length || accents.some(isDone)) { toast(waits ? `Nothing more can be built yet. ${waits}` : 'Every accented letter the font could build is there already.', { duration: 6000 }); return; }
          if (accents.length) { toast(`Draw an accent first: ${accents.slice(0, 6).map(x => charOf(x) || x.name).join(' ')}. The letters with it can be built then.`, { duration: 6000 }); return; }
          toast((tt) => <span className="flex items-center gap-3">The font has no accents yet. Add ´ ˆ ¨ ˜ and the others, draw one, and the letters with it can be built.<button type="button" className="shrink-0 font-semibold text-brand-600 dark:text-brand-400 hover:underline" onClick={() => { toast.dismiss(tt.id); addChars(ACCENTS); }}>Add them</button></span>, { id: 'no-accents', duration: 10000 });
          return;
        }
        const make = (p) => list.reduce((acc, { cp, recipe, gid: at }) => { const { project: q, gid } = at === undefined ? putGlyph(acc.p, { unicodes: [cp] }) : { project: acc.p, gid: at }; const res = buildFromRecipe(setMeta(q, [gid], { recipe }), gid, recipe, { linked: true }); return res.error ? { ...acc, failed: [...acc.failed, { cp, ...(at === undefined ? {} : { gid: at }), lacks: [], why: res.error }] } : { ...acc, p: res.project, made: [...acc.made, { cp, gid }] }; }, { p, failed: [], made: [] });
        const { p: next, failed, made } = make(project); const n = made.length; note(made, failed);
        if (n) { apply(() => next, `Added ${plural(n, 'accented letter')}`); const was = list.filter(x => x.gid !== undefined).length; toast.success(`${plural(n, 'accented letter')} built from parts${was && was < n ? `; ${was} of them ${was === 1 ? 'was' : 'were'} in the font and empty` : ''}.`); }
        if (failed.length) toast.error(`Could not be built: ${failed.map(x => String.fromCodePoint(x.cp)).join(' ')}`);
      } },
      { id: 'build-recipes', label: 'Rebuild from recipes', hint: 'The selected glyphs that have a recipe', when: () => (targets().some(i => project.glyphs[i].meta?.recipe) ? true : 'No selected glyph has a recipe'), run: () => {
        const all = targets().filter(i => project.glyphs[i].meta?.recipe);
        // among several, one drawn by hand since is left alone; picked by itself it is meant
        const ids = all.length > 1 ? all.filter(i => !project.glyphs[i].contours?.length) : all; const kept = all.length - ids.length;
        if (kept) toast(`${plural(kept, 'glyph')} drawn by hand ${kept === 1 ? 'was' : 'were'} left alone. Select one by itself to build it again.`, { id: 'recipes-kept', duration: 6000 });
        if (!ids.length) return;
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
      { id: 'next-glyph', label: 'Next glyph', hint: 'In the order of Progress; a glyph that is not in it, in the order of the font', keys: ['.', 'Ctrl+]'], when: () => (current !== null ? true : noGlyph), run: () => stepTo(1) },
      { id: 'prev-glyph', label: 'Previous glyph', keys: [',', 'Ctrl+['], when: () => (current !== null ? true : noGlyph), run: () => stepTo(-1) },
      { id: 'remove-overlap', label: 'Remove overlap', keys: 'Ctrl+Shift+O', when: () => (targets().length ? mayJoin(project) : noGlyph), run: () => {
        const ids = targets(); const lives = ids.reduce((n, i) => n + strokesOf(project.glyphs[i]).length, 0);
        // what would be lost, or many letters at once: said before, with the number. A second press within a few seconds goes on
        const now = Date.now(); if ((lives > 1 || ids.length > 1) && !(overlapAsked.current?.key === ids.join() && now - overlapAsked.current.at < 8000)) {
          overlapAsked.current = { key: ids.join(), at: now }; const again = () => { toast.dismiss('overlap-ask'); overlapAsked.current = { key: ids.join(), at: Date.now() }; heardRun.current?.('remove-overlap'); };
          toast(<span className="flex items-center gap-3"><span>{ids.length > 1 ? `${plural(ids.length, 'letter')} will change` : 'The strokes become one outline'}{lives ? `; ${plural(lives, 'stroke')} can then no longer be bent or given another brush.` : '.'}</span><button type="button" data-overlap-go onClick={again} className="shrink-0 min-h-7 max-md:min-h-10 font-semibold text-brand-600 dark:text-brand-300 hover:underline">Remove overlap</button></span>, { id: 'overlap-ask', duration: 8000 });
          return;
        }
        overlapAsked.current = null; toast.dismiss('overlap-ask');
        withPathOps(() => {
          // on the project as it is by then: one can have drawn on while the tools were loading
          let res = null; let was = null;
          const done = apply((p) => { was = p; res = hasMasters(p) ? joinInMasters(p, ids) : removeOverlapsIn(p, ids); return res.changed.length ? res.project : p; }, 'Removed overlaps');
          if (!res) return;
          if (res.left?.length) toast(`${plural(res.left.length, 'glyph')} left as drawn: joined, ${res.left.length === 1 ? 'its' : 'their'} masters would no longer fit each other.`, { id: 'overlap', duration: 6000 });
          if (!res.changed.length) { if (!res.left?.length) toast(ids.every(i => was.glyphs[i].components?.length) ? 'Built from parts: decompose first to join the parts.' : 'No contours overlap.', { id: 'overlap' }); return; }
          const own = (p) => (master ? masterAsProject(p, master) : p).glyphs[current].contours;
          if (done && drawing && res.changed.includes(current) && selectionRef.current.current === current) setPointSel(s => pickAgain(own(was), own(res.project), s));
        });
      } },
      { id: 'directions', label: 'Correct contour directions', when: () => (targets().length ? true : noGlyph), run: () => {
        const wrong = targets().filter(i => wrongWay(seen.glyphs[i]).length);
        const fixed = wrong.filter(i => !varies(i));
        if (fixed.length) { apply((p) => turnInMasters(p, fixed, { asked: true, shown: seen !== project && master ? master : null }), 'Corrected directions'); if (drawing) setPointSel(s => { const g = shown.glyphs[current]; const bad = new Set(wrongWay(g)); return pickAgain(g.contours, g.contours.map((c, i) => (bad.has(i) ? reverseContour(c) : c)), s); }); }
        if (wrong.length > fixed.length) toast(`${plural(wrong.length - fixed.length, 'glyph')} left as drawn: in a glyph that varies the points must keep their order.`, { id: 'directions' });
        else if (!wrong.length) toast('The directions are right already.', { id: 'directions' });
      } },
      { id: 'to-background', label: 'Copy outline to the background', hint: 'A layer to trace or compare against', when: () => (!g ? noGlyph : g.contours.length || g.components?.length ? true : 'This glyph is empty'), run: () => {
        let res = null; apply((p) => onGlyph(p, current, (x) => { res = outlineBehind(x, resolveContours(master && tab.type === 'text' ? masterAsProject(p, master) : p, current)); return res.glyph; }), 'Copied to the background');
        if (res?.name) toast(tr(res.had ? 'This outline is in the layer {n} already.' : 'Copied to the layer {n}.', { n: res.name }), { id: 'to-background' });
      } }, // (a sketch that holds a drawing stays: layerEdit.js)
      { id: 'show-layers', label: 'Layers of this glyph', when: () => (g && tab.type === 'text' ? true : noGlyph), run: () => { showSide('layers'); patchUi({ inspector: true, full: false }); }, noRepeat: true },
      { id: 'sketch-hand', label: hand?.kind === 'sketch' ? 'Draw in the font again' : 'Draw into a sketch', names: ['Sketch pencil'], hint: 'What you draw then stays a sketch, never in the font', checked: hand?.kind === 'sketch', when: () => (g && drawing ? true : noGlyph), run: () => {
        if (hand?.kind === 'sketch') { const ink = layersOf(inView).filter(l => l.kind === 'ink' && !l.hide && !l.lock).pop(); if (ink) pickLayer(current, { ink: ink.id }); setPointSel(new Set()); return; }
        const free = (x) => layersOf(x).filter(l => l.kind === 'sketch' && !l.hide && !l.lock).pop(); let id = free(inView)?.id;
        if (!id) apply((p) => onGlyph(p, current, (x) => { const n = addLayer(x, { kind: 'sketch' }); id = free(n)?.id; return n; }), 'Added a sketch layer');
        if (id) { pickLayer(current, { ink: id }); setPointSel(new Set()); }
      }, noRepeat: true },
      { id: 'versions', label: 'Versions of this glyph…', hint: 'Keep the letter as it is under a name, compare, go back', when: () => (g && tab.type === 'text' ? true : noGlyph), run: () => { showSide('history'); patchUi({ inspector: true, full: false }); setTimeout(() => window.dispatchEvent(new CustomEvent('gsx:versions')), 60); }, noRepeat: true },
      { id: 'place-image', label: 'Place a picture to trace…', hint: 'A scan, photo or sketch behind the glyph (or drop or paste it)', when: () => (g ? true : noGlyph), run: () => openPictures([], current) },
      { id: 'import-drawing', label: 'Import SVG or PDF…', names: ['Drawing from Illustrator, Inkscape or Affinity', 'Paste SVG'], hint: 'Shapes drawn in another program, put into this letter', when: () => (g && !g.components?.length ? true : g ? 'This glyph is built of other letters' : noGlyph), run: () => setDialog('import-drawing') },
      { id: 'ref-card', label: 'Reference picture beside the letter', names: ['Reference card', 'Picture to look at'], hint: 'A card with a picture to look at while you draw; it can be laid pale under the letter', run: () => openRefCard() },
      { id: 'pictures', label: 'Letters from pictures…', keys: 'Alt+U', hint: `Photos of letters drawn on paper, one in each; named ${pictureNameFor(project)} they find their glyphs`, run: () => openPictures([]) },
      { id: 'conjuncts', label: 'Build conjuncts from letters…', keys: 'Alt+J', hint: 'Both letters on screen: place, resize and cut them', when: () => (hasClusters ? true : 'No letters that join through a virama'), run: () => openConjunct(g?.meta?.conjunct?.text) },
      { id: 'trace-image', label: 'Trace the picture', hint: 'Its dark parts become contours', when: () => (pictureInHand(g, picPick)?.src ? true : 'Place a picture first'), run: () => tracePictureNow() },
      { id: 'actions', label: 'Actions and effects…', keys: 'Ctrl+Alt+A', hint: 'Bolder, lighter, slant, round corners, stroke… on many glyphs at once', run: () => setDialog('actions') },
      { id: 'script', label: 'Run a script…', keys: 'Ctrl+Alt+J', hint: 'JavaScript over the whole font, one undo step', run: () => { sayMain(); setDialog('script'); } },
      { id: 'generate', label: 'Generate small caps and figures…', hint: 'Scaled copies that keep the stem weight', when: () => (capsScript ? true : 'For Latin, Greek and Cyrillic fonts'), run: () => { sayMain(); setDialog('generate'); } },
      { id: 'trace-sheet', label: 'Trace a sheet of letters…', hint: 'A scan of many letters: each becomes its glyph', run: () => { sayMain(); setDialog('trace-sheet'); } },
      { id: 'empty-glyph', label: 'Empty this glyph', names: ['Clear the drawing', 'Erase all', 'Start the letter again', 'Delete the drawing'], hint: 'Takes the drawing of this letter away, to begin it again. Sketches and the picture behind it stay; Undo brings it back', when: () => (!g || tab.type !== 'text' ? noGlyph : g.contours.length || g.components?.length || inView?.contours.length ? true : 'This glyph is empty'), run: () => {
        let kept = 0; setPointSel(new Set());
        apply((p) => { const res = emptyGlyph(p, current); kept = res.kept; return res.project; }, `Emptied ${glyphWord(project, g) || g.name}`);
        toast(tr(kept ? 'Emptied. A locked or hidden layer kept its drawing.' : 'The glyph is empty. Undo brings the drawing back.'), { id: 'empty-glyph' });
      } },
      { id: 'clear-background', label: 'Clear the background', when: () => { const sk = g ? layersOf(g).filter(l => l.kind === 'sketch' && l.contours.length) : []; return !sk.length ? 'The background is empty' : sk.some(l => !l.lock) ? true : 'The background is locked'; }, run: () => apply((p) => onGlyph(p, current, clearBackground), 'Cleared the background') },
    ]);
    add('contour', [
      { id: 'corner', label: 'Make corner points', when: needPoints(), run: () => editContours(cs => setKindOf(cs, pointSel, false), 'Made corners', { moved: true }) },
      { id: 'smooth', label: 'Make smooth points', keys: 'Shift+S', when: needPoints(), run: () => editContours(cs => setKindOf(cs, pointSel, true), 'Made smooth points', { moved: true }) },
      { id: 'extremes', label: 'Add points at extremes', when: needContour, run: () => editContours(cs => addExtrema(cs, keysOrAll()), 'Added extremes', { moved: true, none: 'Nothing to add: the extremes have points already.' }) },
      { id: 'inflections', label: 'Add points at inflections', when: needContour, run: () => editContours(cs => addInflections(cs, keysOrAll()), 'Added inflections', { moved: true, none: 'Nothing to add: no curve bends both ways without a point there.' }) },
      { id: 'crossings', label: 'Add points where contours cross', when: needContour, run: () => editContours(cs => addIntersections(cs), 'Added points at crossings', { moved: true, none: 'No contours cross.' }) },
      { id: 'cleanup', label: 'Remove needless points', hint: 'Simplify', when: needContour, run: () => editContours(cs => cleanUp(cs), 'Removed needless points', { moved: true, none: 'Every point is needed.' }) },
      { id: 'simplify', label: 'Simplify…', hint: 'Fewer points, with the count as you go', when: needContour, run: () => { if (canvasDo.current?.simplify() === false) toast('Nothing to simplify here.', { id: 'cmd-why' }); }, noRepeat: true },
      { id: 'tidy', label: 'Tidy the curves', hint: 'Needless points go, nearly level handles are made level, extremes get points', when: needContour, run: () => { let res = null; editContours(cs => { res = tidyOutline(cs, keysOrAll(), { tolerance: Math.max(1, project.upm / 700), set: pickSet(shown.glyphs[current]) }); if (res.contours !== cs) canvasDo.current?.flash?.(cs); return res.contours; }, 'Tidied the curves', { moved: true, none: 'The curves are tidy already.' }); if (res && (res.before !== res.after || res.moved)) toast.success([`${res.before} → ${res.after} points`, res.removed ? `${res.removed} taken away` : '', res.added ? `${res.added} added at extremes` : '', res.moved ? `${res.moved} set level or upright` : ''].filter(Boolean).join(', '), { id: 'tidied' }); } },
      { id: 'harmonize', label: 'Harmonise curves', names: ['Harmonize', 'Smooth the curves'], hint: 'Handles set so that the curve bends evenly through its smooth points', when: needContour, run: () => editContours(cs => smoothCurves(cs, keysOrAll(), { most: Math.max(4, project.upm / 100), set: pickSet(shown.glyphs[current]) }).contours, 'Harmonised the curves', { none: 'The curves are even already.' }) },
      { id: 'rounder', label: 'Rounder curves', hint: 'A step towards a circle’s arc', when: needContour, run: () => editContours(cs => roundness(cs, keysOrAll(), -1, { set: pickSet(shown.glyphs[current]) }).contours, 'Made the curves rounder', { none: 'No curve here can be made rounder.' }) },
      { id: 'squarer', label: 'Squarer curves', hint: 'A step towards the corner the handles point at', when: needContour, run: () => editContours(cs => roundness(cs, keysOrAll(), 1, { set: pickSet(shown.glyphs[current]) }).contours, 'Made the curves squarer', { none: 'No curve here can be made squarer.' }) },
      { id: 'split', label: 'Split the shape between two points', names: ['Break', 'Cut'], hint: 'Two points of one shape: it becomes two', when: needPoints(2), run: () => { let got = null; editContours(cs => { got = splitBetween(cs, pointSel); return got?.contours || cs; }, 'Split a shape', { moved: true, none: 'Select two points of one shape that are not neighbours on a straight line.' }); if (got) setPointSel(new Set()); } },
      { id: 'join-shapes', label: 'Join two shapes at the chosen points', names: ['Bridge', 'Connect'], hint: 'Two neighbouring points on each of two shapes', when: needPoints(4), run: () => { let got = null; editContours(cs => { got = joinShapes(cs, pointSel); return got?.contours || cs; }, 'Joined two shapes', { moved: true, none: 'Select two neighbouring points on each of two shapes: the stretches between them are joined.' }); if (got) setPointSel(new Set()); } },
      { id: 'balance', label: 'Balance handles', when: needContour, run: () => editContours(cs => balance(cs, keysOrAll()), 'Balanced handles', { none: 'The handles are balanced already.' }) },
      { id: 'start', label: 'Set start point', when: inOrder(needPoints()), run: () => editContours(cs => setStartPoint(cs, pointSel), 'Set the start point', { moved: true, none: 'The contour starts there already.' }) },
      { id: 'reverse', label: 'Reverse contour direction', when: inOrder(needContour), run: () => { const pick = keysOrAll() ? pickedContours() : shown.glyphs[current].contours.map((_, i) => i); editContours(cs => cs.map((c, i) => (pick.includes(i) ? reverseContour(c) : c)), 'Reversed', { moved: true }); } },
      { id: 'sort', label: 'Sort contours', when: inOrder(needContour), run: () => editContours(cs => sortContours(cs), 'Sorted contours', { moved: true, none: 'The contours are in order already.' }) },
      { id: 'round', label: 'Round to whole units', when: needContour, run: () => editContours(cs => roundPoints(cs), 'Rounded points', { none: 'The points are on whole units already.' }) },
      '-',
      { id: 'align-left', label: 'Align points: left', when: needPoints(2), run: () => editContours(cs => alignPoints(cs, pointSel, 'left'), 'Aligned') },
      { id: 'align-right', label: 'Align points: right', when: needPoints(2), run: () => editContours(cs => alignPoints(cs, pointSel, 'right'), 'Aligned') },
      { id: 'align-top', label: 'Align points: top', when: needPoints(2), run: () => editContours(cs => alignPoints(cs, pointSel, 'top'), 'Aligned') },
      { id: 'align-bottom', label: 'Align points: bottom', when: needPoints(2), run: () => editContours(cs => alignPoints(cs, pointSel, 'bottom'), 'Aligned') },
      { id: 'distribute', label: 'Space points evenly', when: needPoints(3), run: () => editContours(cs => distributePoints(cs, pointSel), 'Spaced points') },
      '-',
      ...[['union', 'Join shapes', 'Joined shapes'], ['difference', 'Cut the front shape out', 'Cut a shape out'], ['intersect', 'Keep where they overlap', 'Kept the overlap'], ['xor', 'Keep where they don’t overlap', 'Kept what doesn’t overlap']].map(([op, label, did]) => ({ // (the words of the option bar, and its order: the shape in front is the one that cuts)
        id: `bool-${op}`, label, when: () => { const d = needPoints()(); if (d !== true) return d; return pickedContours().length >= (op === 'union' ? 1 : 2) ? true : 'Select points on two or more contours'; },
        run: () => { const pick = pickedContours().sort((a, b) => a - b); withPathOps(() => editContours(cs => combineContours(cs, pick, op) || cs, tr(did), { moved: true })); },
      })),
      { heading: 'Tools' },
      { id: 'tool-before', label: 'Previous tool', names: ['Last tool', 'Back to the tool before'], keys: '`', hint: 'The tool you had in hand before this one; again to change back', when: () => (ui.toolBefore ? true : 'No other tool was in hand yet'), run: () => pickTool(ui.toolBefore), noRepeat: true },
      ...TOOLS.map(t => ({ id: `tool-${t.id}`, label: t.label, names: [t.name], keys: t.usual, checked: ui.tool === t.id, run: () => pickTool(t.id), noRepeat: true })),
    ]);
    add('metrics', [
      { id: 'mode-draw', label: 'Draw mode', keys: '1', checked: tab.mode === 'draw', run: () => pickMode('draw'), noRepeat: true },
      { id: 'mode-space', label: 'Metrics: side bearings and widths', keys: ['M', '2'], checked: tab.mode === 'space', run: () => pickMode('space'), noRepeat: true },
      { id: 'mode-kern', label: 'Kerning: the space of a pair', keys: ['K', '3'], checked: tab.mode === 'kern', run: () => pickMode('kern'), noRepeat: true },
      '-',
      { id: 'center', label: 'Centre in its width', keys: '=', when: () => (targets().length ? true : noGlyph), run: () => { const ids = targets(); const centred = (p) => partsFirst(p, ids).reduce((acc, i) => { const gl = acc.glyphs[i]; if ((!gl.contours.length && !gl.components?.length) || (ids.length > 1 && gl.advance <= 0)) return acc; /* a mark among them hangs on its letter */ const b = inkBounds(acc, i); /* the width stays as it is */ return b ? setSpacing(acc, i, { lsb: Math.round((gl.advance - (b.xMax - b.xMin)) / 2), advance: gl.advance }) : acc; }, p);
        if (centred(seen) !== seen) { applySeen(centred, 'Centred'); return; } const inked = ids.filter(i => hasInk(seen, seen.glyphs[i]));
        toast(!inked.length ? 'Draw the letter first.' : ids.length > 1 && inked.every(i => seen.glyphs[i].advance <= 0) ? 'These signs hang on their letters and have no width to stand in.' : inked.length > 1 ? 'They are centred already.' : 'It is centred already.', { id: 'space-ref' }); } },
      { id: 'autospace', label: 'Space automatically', keys: ';', hint: 'Side bearings worked out from the shapes; in Kerning, the pair', when: () => (targets().length ? true : noGlyph), run: () => {
        // Each glyph is spaced against a straight letter of its own script (n, н, ν, न, ক, ه…)
        const res = autoSides(seen, targets());
        if (res.changed.length) { applySeen((p) => autoSides(p, res.changed).project, `Spaced ${plural(res.changed.length, 'glyph')}`) === false && toast('Spaced like this already: nothing to change.', { id: 'space-ref' }); return; }
        if (res.missing.length) toast.error(`Draw ${res.missing.map(m => m.slice(0, 2).join(' or ')).join(', ')} first: spacing is measured against it.`);
        else if (res.refs.length) toast('The other letters are spaced to match this one, so set its two sides by hand.', { id: 'space-ref' });
        else toast(targets().some(i => hasInk(seen, seen.glyphs[i])) ? 'This sign hangs on its letter and has no sides of its own. Move it with its anchor.' : 'Draw the letter first.', { id: 'space-ref' });
      } },
      { id: 'links', label: 'Update spacing links', hint: 'Glyphs linked to others (n, o+10) follow them', run: () => {
        let res = null; const done = apply((p) => { res = resolveMetrics(p); return res.project; }, 'Updated spacing links'); if (!res) return;
        if (res.problems.length) toast.error(res.problems[0].message);
        if (done) toast.success(`${plural(staying(project, res.project, res.changed).length, 'glyph')} moved to where the spacing links say.`, { id: 'links' });
        else if (!res.problems.length) toast(project.glyphs.some(x => !x.removed && Object.values(x.meta?.metrics || {}).some(isLink)) ? 'Every linked glyph is up to date.' : 'No glyph has a spacing link yet. Type one, such as n or o+10, in the Left, Right or Width field of a glyph.', { id: 'links', duration: 6000 });
      } },
    ]);
    add('features', [
      { id: 'area-draw', label: 'Draw: back to the letters', names: ['Back to the drawing'], keys: 'Alt+0', when: () => (area === 'draw' ? 'You are drawing already' : true), run: () => goArea('draw') },
      { id: 'area-space', label: 'Space: pairs, sides, whole font, proof', names: ['Spacing', 'Proof'], run: () => goArea('space') },
      { id: 'tab-features', label: hasClusters ? 'Features: ligatures, marks, conjuncts' : 'Features', names: ['Features and conjuncts'], run: () => openTab('features') },
      { id: 'tab-kerning', label: 'Kerning: pairs, sides, collisions', run: () => openTab('kerning') },
      '-',
      { id: 'place-marks', label: 'Place the marks on every letter', hint: 'Accents, vowel signs, tone marks, harakat: above, below and on top of each other. They follow the letters as you draw; move one by hand and it stays.', run: async () => {
        const ids = scriptsWithMarks(project);
        if (!ids.length) { toast.error('The font has no marks with letters to sit on yet.'); return; }
        let res = await inPieces(placingMarks(project, ids));
        apply((p) => { if (p !== project) res = placeMarks(p, ids); return res.project; }, 'Placed the marks'); // (changed meanwhile: worked out again)
        toast.success(`${plural(res.marks, 'mark')} placed on ${plural(res.bases, 'letter')}.`);
      } },
      { id: 'vert-forms', label: 'Make vertical forms (Chinese, Japanese, Korean)', hint: '、。「」ー… turned or moved for vertical text, with their vert rules', run: () => {
        const res = makeVerticalForms(project);
        if (!res.rules) { toast.error('No East Asian punctuation, brackets or small kana without a vertical form.'); return; }
        apply(() => res.project, `Made ${plural(res.rules, 'vertical form')}`);
        toast.success(`${plural(res.rules, 'vertical form')}: ${res.added ? `${plural(res.added, 'new glyph')} (turned or moved copies to redraw)${res.rules > res.added ? ', the rest use the font’s presentation forms' : ''}` : 'the font’s presentation forms are used'}.`);
      } },
    ]);
    add('font', [
      { id: 'tab-progress', label: 'Progress', run: () => patchUi({ active: 'progress' }) },
      { id: 'tab-font', label: 'Font: every glyph', names: ['All glyphs'], keys: 'Alt+1', run: () => patchUi({ active: 'font' }) },
      { id: 'tab-forms', label: 'Forms: shapes, joins, ligatures', names: ['A letter from pieces', 'Make a letter from another', 'make h from n and l'], hint: 'Shared shapes, joining forms, conjunct forms, dots and marks on one shape, initial medial final, half and below forms, Hangul, Chinese characters from parts', run: () => openTab('forms') },
      { id: 'tab-design', label: 'Design: looks, joins, ornaments, poster', hint: 'Headline (once letters with one are drawn), natural writing, word starts and ends, sign widths, kashida, an optical check, expressive axes', run: () => openTab('design') },
      { id: 'tab-styles', label: 'Styles: Bold, Italic and other weights', hint: 'Make a family from this font: light, medium, semibold, bold, black, oblique', run: () => openTab('styles') },
      { id: 'tab-info', label: 'Info: names, line spacing, licence', names: ['Font info'], keys: 'Alt+I', run: () => openTab('info') },
      { id: 'tab-masters', label: 'Masters: weights and widths in one font', run: () => openTab('info', { page: 'masters' }) },
      ...FOUND_PAGES.filter(([, page]) => page !== 'axes' || project.raw?.fvar).map(([type, page, label]) => ({ id: `page-${type}-${page}`, label: `${type === 'info' ? 'Info' : 'Features'}: ${label}`, names: [label], unlisted: true, run: () => openTab(type, { page }) })),
      { id: 'problems', label: 'Problems', keys: 'Alt+P', run: () => setProblemsOpen(o => !o) },
    ]);
    add('view', [
      { id: 'new-text', label: 'New text tab', keys: 'Alt+T', run: () => newTextTab() },
      { id: 'focus-text', label: 'Text: type a line to draw in', keys: 'T', run: () => { const t = tab.type === 'text' ? tab : lineTab(); if (t) patchUi(u => ({ active: t.id, tabs: u.tabs.map(x => (x.id === t.id ? { ...x, showText: true } : x)) })); else newTextTab(); setFocusText(n => n + 1); }, noRepeat: true },
      { id: 'next-tab', label: 'Next tab', keys: ['Ctrl+Tab', 'Alt+PageDown'], when: () => (area === 'draw' ? true : 'The tabs are in Draw'), run: () => showTab(cycle(draws(ui), 1)), noRepeat: true },
      { id: 'prev-tab', label: 'Previous tab', keys: ['Ctrl+Shift+Tab', 'Alt+PageUp'], when: () => (area === 'draw' ? true : 'The tabs are in Draw'), run: () => showTab(cycle(draws(ui), -1)), noRepeat: true },
      { id: 'keep-tab', label: 'Keep this letter’s tab open', hint: 'A tab in italics is only a look: the next letter you open takes it. Drawing in it keeps it too.', checked: isGlyphTab(tab) && !!tab.pinned, when: () => (isGlyphTab(tab) ? (tab.pinned ? 'This tab is kept already' : true) : 'Works on the tab of a letter'), run: () => patchUi(u => pin(u, tab.id)), noRepeat: true },
      { id: 'own-tab', label: 'Open the glyph in a new tab', keys: 'Ctrl+Enter', when: () => (current !== null ? true : noGlyph), run: () => openGlyph(current, true), noRepeat: true },
      { id: 'close-others', label: 'Close the other letters’ tabs', when: () => (ui.tabs.filter(isGlyphTab).length > (isGlyphTab(tab) ? 1 : 0) ? true : 'No other letter is open'), run: () => patchUi(u => closeOthers(u, isGlyphTab(tab) ? tab.id : null)), noRepeat: true },
      { id: 'close-tab', label: 'Close this tab', keys: 'Alt+W', when: () => (area !== 'draw' ? 'The tabs are in Draw' : FIXED_TABS.some(f => f.id === tab.id) ? 'This tab stays open' : true), run: () => closeTab(tab.id) },
      '-',
      { id: 'fit', label: 'Fit in the window', keys: 'Ctrl+0', when: () => (tab.type === 'text' ? true : 'Works in a text tab'), run: () => setZoomTo({ z: 'fit' }) },
      { id: 'zoom-in', label: 'Zoom in', keys: ['Ctrl+=', 'Ctrl++'], when: () => (tab.type === 'text' ? true : 'Works in a text tab'), run: () => setZoomTo({ z: (zoomNow.current || 0.25) * 1.25 }), noRepeat: true },
      { id: 'zoom-out', label: 'Zoom out', keys: 'Ctrl+-', when: () => (tab.type === 'text' ? true : 'Works in a text tab'), run: () => setZoomTo({ z: (zoomNow.current || 0.25) / 1.25 }), noRepeat: true },
      { id: 'key-pointer', label: 'Draw with the keyboard', hint: 'A cross moved by the arrows: Shift goes far, Alt one unit; Space puts the tool down and lifts it, Enter clicks, Esc ends', keys: 'C', when: () => (tab.type === 'text' && (tab.mode || 'draw') === 'draw' ? true : 'Works while drawing a letter'), run: () => canvasDo.current?.keys(), noRepeat: true },
      { id: 'turn-right', label: 'Turn the canvas to the right', hint: 'By 15°. Or hold 4 and drag, or turn two fingers; only the view turns', when: () => (tab.type === 'text' ? true : 'Works while drawing a letter'), run: () => canvasDo.current?.turn(1) },
      { id: 'turn-left', label: 'Turn the canvas to the left', hint: 'By 15°', when: () => (tab.type === 'text' ? true : 'Works while drawing a letter'), run: () => canvasDo.current?.turn(-1) },
      { id: 'turn-back', label: 'Turn the canvas back', when: () => (tab.type === 'text' ? true : 'Works while drawing a letter'), run: () => canvasDo.current?.turn(0), noRepeat: true },
      { id: 'full', label: 'Full canvas: hide everything but the tools', keys: 'F', checked: full, when: () => (tab.type === 'text' ? true : 'Works while drawing a letter'), run: () => patchUi(u => ({ full: !u.full })), noRepeat: true },
      '-',
      { id: 'tool-names', label: 'Names under the tools', checked: ui.toolNames !== false, run: () => patchUi(u => ({ toolNames: u.toolNames === false })), noRepeat: true },
      { id: 'hands', label: 'Pen, fingers and hands…', names: ['Pen, fingers and hands'], hint: 'Taps of two and three fingers, whether a finger draws beside a pen, the button of the pen, left-handed, a pad to try your pen', run: () => setDialog('hands'), noRepeat: true },
      // (the aids of viewAids.js, by the same names as under View in the toolbar and beside the canvas)
      ...VIEW_AIDS.map(a => ({ id: `show-${a.key}`, label: a.name, names: VIEW_WORDS[a.key] || [], hint: a.about, checked: aidOn(a, ui.display, ui.tool), run: () => patchUi(u => ({ display: { ...u.display, [a.key]: !aidOn(a, u.display, u.tool) } })), noRepeat: true })),
      { id: 'show-pill', label: 'Buttons beside a selection', hint: 'Copy, flip, cut and delete next to what is chosen on the canvas', checked: pillOn(ui.display), run: () => patchUi(u => ({ display: { ...u.display, pill: !pillOn(u.display) } })), noRepeat: true },
      { id: 'snap', label: 'Snap to lines and points', keys: 'Alt+S', checked: ui.snap, run: () => patchUi(u => ({ snap: !u.snap })), noRepeat: true },
      { id: 'grid-snap', label: 'Snap to the grid', names: ['Grid', 'Pixel grid'], keys: 'Alt+G', hint: 'Points, handles and shapes keep to the crossings of the grid; the size of a cell is set where the grid is switched on', checked: gridHold.snap, run: () => { const gridSnap = !gridHold.snap; setAids({ gridSnap }); toast(gridSnap ? tr('Snapping to a grid of {n} units', { n: gridHold.cell }) : tr('The grid no longer holds'), { id: 'cmd-why' }); }, noRepeat: true },
      { id: 'aid-tidy', label: `Tidy shapes: ${(ui.aids || AIDS).tidy}`, names: ['Tidy shapes'], keys: 'Q', hint: 'Off, gentle, exact: strokes become true lines, arcs and circles', checked: (ui.aids || AIDS).tidy !== 'off', run: () => { const tidy = nextTidy((ui.aids || AIDS).tidy); setAids({ tidy }); toast(`Tidy shapes: ${tidy}`, { id: 'aid' }); }, noRepeat: true },
      { id: 'aid-rulers', label: 'Draw along the rulers', keys: 'Shift+R', checked: (ui.aids || AIDS).rulers, run: () => { const rulers = !(ui.aids || AIDS).rulers; setAids({ rulers }); toast(rulers ? 'Strokes follow the rulers' : 'The rulers are put away', { id: 'aid' }); }, noRepeat: true },
      { id: 'aid-mirror', label: 'Mirror drawing', keys: 'X', checked: !!g?.meta?.mirror, when: () => (tab.type === 'text' && g ? true : noGlyph), run: () => { const on = !g.meta?.mirror; applyShown((p) => { const it = p.glyphs[current]; return setMeta(p, [current], { mirror: on ? { x: middleOfInk(it.contours)?.x ?? Math.round(shownAdvance(p, it) / 2), y: null } : undefined }); }, on ? 'Set the mirror' : 'Took the mirror away'); }, noRepeat: true },
      { id: 'aid-steps', label: 'Lines in steps of 15°', hint: 'Every stroke of the brush is a straight line', checked: (ui.aids || AIDS).steps, run: () => setAids({ steps: !(ui.aids || AIDS).steps }), noRepeat: true },
      { id: 'map', label: 'Font map', keys: 'Alt+[', checked: mapShown && !full && !noPanel.map, when: () => (noPanel.map ? `No font map here: ${noPanel.map}` : true), run: () => togglePanel('map'), noRepeat: true },
      { id: 'preview', label: 'Preview', keys: 'Alt+V', checked: !!ui.preview && !full && !noPanel.preview, when: () => (noPanel.preview ? `No preview here: ${noPanel.preview}` : true), run: () => togglePanel('preview'), noRepeat: true },
      { id: 'inspector', label: 'Show the panels', keys: 'Alt+]', checked: ui.inspector && !full && !noPanel.inspector, when: () => (noPanel.inspector ? `No panels here: ${noPanel.inspector}` : true), run: () => togglePanel('inspector'), noRepeat: true },
      ...(onToggleDark ? [{ id: 'theme', label: darkMode ? 'Light theme' : 'Dark theme', hint: 'Light or dark colours', run: onToggleDark, noRepeat: true }] : []),
    ]);
    add('help', [
      { id: 'help', label: 'Help for this tool or page', keys: 'F1', checked: !!ui.help, run: () => togglePanel('help'), noRepeat: true },
      { id: 'help-search', label: 'Search the help…', hint: 'What every command, tool and page is for', run: () => { askExplain(); setPalette(true); }, noRepeat: true },
      { id: 'tour', label: 'Tour of the Studio', hint: 'Where things are, in a few steps', run: () => startTour(), noRepeat: true },
      { id: 'palette', label: 'Find a command or glyph', keys: 'Ctrl+K', run: () => setPalette(true), noRepeat: true },
      { id: 'shortcuts', label: 'Keyboard shortcuts', keys: '?', run: () => setDialog('keys'), noRepeat: true },
      { id: 'guides', label: 'Guides: how to do things, step by step', hint: 'Opens in a new tab', run: () => window.open(guideUrl(), '_blank', 'noopener'), noRepeat: true },
    ]);
    return C.filter(c => !c.id || commandOffered(project, c.id)).map(withOwnKeys); // a command made for one script is listed in fonts that have it
  }, [project, doc, current, pointSel, gridSel, calmTab, calmUi, lastId, onFontTab, g, mapShown, shown, master, full, noPanel, darkMode, narrow, keySet, ownFile.file, ownFile.can, ufoFolder.folder, ufoFolder.can]); // eslint-disable-line react-hooks/exhaustive-deps

  const runnable = commands.filter(c => !c.sep && !c.heading);
  const menuItems = useMemo(() => Object.fromEntries(MENUS.map(m => [m.id, commands.filter(c => c.menu === m.id && !c.unlisted)])), [commands]);
  const run = useCallback((c) => { const failed = (err) => { console.error(err); toast.error(`That didn’t work: ${err?.message || err}`); }; try { c.run(ctx)?.catch?.(failed); } catch (err) { failed(err); return; } if (!c.noRepeat) setLastId(c.id); }, [ctx]);
  useEffect(() => { heardRun.current = (id) => { const c = commands.find(x => x.id === id); if (c) run(c); }; });
  useEffect(() => { const on = (e) => heardRun.current?.(e.detail); window.addEventListener(RUN_COMMAND, on); return () => window.removeEventListener(RUN_COMMAND, on); }, []);

  // a tool's key held down lends the tool: letting go brings the last one back (a tap keeps it)
  const lent = useRef(null);
  useEffect(() => {
    const up = (e) => {
      const h = lent.current; if (!h || h.code !== e.code) return; lent.current = null;
      if (e.timeStamp - h.at <= 350 || tab.type !== 'text' || tab.id !== h.tab.id) return;
      if ((h.tab.mode || 'draw') === (tab.mode || 'draw')) { pickTool(h.back); return; }
      // another way of working was lent: the line comes back as it stood
      const { mode, text, lent: wasLent, view, activeIdx } = h.tab; patchUi({ tool: h.back }); setTab(tab.id, { mode, text, lent: wasLent, view, activeIdx });
    };
    const away = () => { lent.current = null; }; // (let go in another window: nobody hears of it, and the next tap of that key would be taken for it)
    window.addEventListener('keyup', up); window.addEventListener('blur', away);
    return () => { window.removeEventListener('keyup', up); window.removeEventListener('blur', away); };
  });

  // keys
  useEffect(() => {
    const onKey = (e) => {
      if (palette !== null || dialog || pictures || docApi.leaving || e.defaultPrevented) return; // (a page that used the key says so)
      if (e.key === ';' && ((tab.type === 'text' && tab.mode === 'kern') || tab.type === 'kerning')) return; // the pair is kerned there
      if (!typingIn(e) && e.altKey && !e.ctrlKey && !e.shiftKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); if (e.key === 'ArrowLeft') trail.back(); else trail.forward(); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette(true); return; }
      // text and font tabs handle arrows, Tab, Space, Esc and 1–3 themselves
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Tab', ' ', 'Escape'].includes(e.key) && !(e.ctrlKey || e.metaKey)) return;
      if (e.key === '?' && !typingIn(e)) { e.preventDefault(); setDialog('keys'); return; }
      if (e.key === '?' || (tab.type === 'text' && /^[123]$/.test(e.key) && !(e.ctrlKey || e.metaKey || e.altKey))) return;
      if (e.key === 'Enter' && enterTaken(e, onFontTab)) return;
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
      const line = { 'mode-space': 'space', 'mode-kern': 'kern' }[c.id]; const mode = tab.mode || 'draw';
      if (line || c.id.startsWith('tool-')) {
        if (e.repeat) return;
        if (tab.type === 'text' && (line ? line !== mode : mode !== 'draw' || c.id !== `tool-${ui.tool}`)) lent.current = { back: ui.tool, tab, code: e.code, at: e.timeStamp };
      }
      if (ok === true) run(c);
      else if (typeof ok === 'string') toast(ok, { id: 'cmd-why' });
    };
    keyNow.current = onKey;
  });
  // One listener for as long as the Studio is open: put on again at every drawing, it was missing for the key during which the page
  // was drawn (Ctrl+A then chose the text of the page). Each key puts it behind the canvas's own, which has the first word
  useEffect(() => {
    const own = (e) => keyNow.current?.(e); const last = () => { window.removeEventListener('keydown', own); window.addEventListener('keydown', own); };
    window.addEventListener('keydown', last, true); return () => { window.removeEventListener('keydown', last, true); window.removeEventListener('keydown', own); };
  }, []);

  // ---------------------------------------------------------------------------
  // Layout
  // ---------------------------------------------------------------------------
  const tabLabel = (t) => {
    if (t.type === 'text' && t.glyphWindow) { const own = project.glyphs[t.gid ?? current]; return own && !own.removed ? shownName(own) : tr('Glyph'); }
    if (t.type === 'text') {
      if (t.text === defaultText(project)) return tr('Spacing line'); // the line every font begins with has a name; a text of the user's own is its own title
      const s = (t.text || '').replace(/\/\?/g, () => (g ? (g.unicodes[0] !== undefined ? String.fromCodePoint(g.unicodes[0]) : shownName(g)) : '·'));
      return cut(s, 14) || 'Text';
    }
    return tr(FIXED_TABS.find(f => f.id === t.id)?.label || PAGE_TABS[t.type]?.label || t.type);
  };
  const tabIcon = (t) => (t.glyphWindow ? PenTool : t.type === 'text' ? Type : FIXED_TABS.find(f => f.id === t.id)?.icon || PAGE_TABS[t.type]?.icon || FileText);

  // ---------------------------------------------------------------------------
  // Back and Forward: each page, section and letter is a step
  // ---------------------------------------------------------------------------
  const hereLabel = [tabLabel(tab), tab.type === 'text' ? { space: 'Metrics', kern: 'Kerning' }[tab.mode] : tab.type === 'font' ? (tab.group && tab.group !== 'all' ? tr(groupName(tab.group, mainScriptOf(project))) : '') : tr(pageName(tab.type, tab.page))].filter(Boolean).join(' › ');
  const hereKey = [docKey, tab.id, tab.mode, tab.page, tab.type === 'font' ? tab.group || 'all' : '', tab.type === 'conjunct' ? tab.text : '', tab.glyphWindow ? current : ''].map(x => x ?? '').join('|');
  useEffect(() => {
    if (place && placed.current !== place.at) { // returning to a place: the tab may have been closed since
      placed.current = place.at; const { gid } = place;
      // a letter: its tab comes to the front, or it opens as any letter does
      if (place.tab?.glyphWindow && gid !== null && gid !== undefined && project.glyphs[gid] && !project.glyphs[gid].removed) { openGlyph(gid, { stay: ['space', 'kern'].includes(place.tab.mode) }); return; }
      const t = place.tab;
      if (t) { patchUi(u => ({ active: t.id, current: gid ?? u.current, tabs: u.tabs.some(x => x.id === t.id) ? u.tabs.map(x => (x.id === t.id ? { ...x, mode: t.mode, page: t.page, group: t.group, ...(t.type === 'conjunct' ? { text: t.text } : {}), ...(gid !== u.current ? { view: null, activeIdx: undefined } : {}) } : x)) : [...u.tabs, t] })); if (gid !== null && gid !== undefined) setGridSelState(s => (s.has(gid) ? s : new Set([gid]))); /* (several that were chosen stay chosen) */ return; }
    }
    const { id, type, mode, page, group, text, glyphWindow } = tab;
    trail.record({ key: hereKey, label: hereLabel, soft: !!glyphWindow, blank: type === 'conjunct' && !text, doc: docKey, tab: { id, type, mode, page, group, text, glyphWindow }, gid: current });
  }, [hereKey, hereLabel, place]); // eslint-disable-line react-hooks/exhaustive-deps
  useBackCloses(!!dialog, () => setDialog(null));
  useBackCloses(!!pictures, () => setPictures(null));
  useBackCloses(palette !== null, () => setPalette(false));
  useBackCloses(problemsOpen, () => setProblemsOpen(false));
  useBackCloses(full, () => patchUi({ full: false }));

  // a message can stay on screen while the window goes on: it opens the glyph as things are by then
  const openLater = useRef(null); useEffect(() => { openLater.current = (gid, name) => { if (project.glyphs[gid]?.name === name && !project.glyphs[gid].removed) openGlyph(gid); }; });

  const showGlyphs = (ids) => { patchUi({ active: 'font' }); setTab('font', { group: 'all', query: '' }); setGridSelState(new Set(ids)); if (ids[0] !== undefined) setCurrent(ids[0]); /* (Enter, the arrows and the panel at the right go by the first of them) */ toShow.current = ids[0] ?? null; };
  const gridSelNames = [...gridSel].map(i => project.glyphs[i]?.name).filter(Boolean);
  const statusLine = area === 'draw' && !low && (!full || (desk && tab.type === 'text')) && (!tiny || ['font', 'conjunct'].includes(tab.type) || (tab.type !== 'text' && masterInfo.masters.length > 0)); // (in Full canvas a desk keeps the thin line: the glyph's fields are in it)
  const deskBar = (desk || !phone) && statusLine && tab.type === 'text'; // (a tablet has it too, 40 px high for a finger: only a phone keeps the bar on the canvas)
  // what is drawn in a tab keeps the tab: it is no longer a look that the next letter takes over
  const drawn = (way) => (!isGlyphTab(tab) || tab.pinned ? way : (fn, label, opts) => { const done = way(fn, label, opts); if (done && opts?.record !== false) patchUi(u => pin(u, tab.id)); return done; });
  // (from one letter to another there is no waiting: the canvas is there already; an editor that opens shows its frame first)
  const drawsIn = tab.type === 'text' && (tab.mode || 'draw') === 'draw'; const spot = drawsIn ? 'canvas' : `${tab.type}:${tab.id}:${tab.page || ''}:${tab.mode || ''}`; const spotShown = useDeferredValue(spot); const live = stage > 0 && spotShown === spot;
  const follows = useDeferredValue(current) === current; // another letter is on the canvas first; the panels at the side and the words under it come after it, in small pieces
  let body = null;
  if (tab.type === 'font') {
    body = <FontTab project={project} tab={tab} setTab={(patch) => setTab(tab.id, patch)} sel={gridSel} setSel={setGridSel} current={current} onOpen={(gid) => openGlyph(gid, true)} onAddGlyphs={() => setDialog('add')} onAddChars={addChars} order={order} madeHere={madeHere} onListed={onListed} takeShown={takeShown} onSay={setSaid} onScriptTools={(script, page) => openTab('forms', { script, page })} />;
  } else if (tab.type === 'text') {
    body = (
      <TextTab key={tab.id} stemsOf={ui.tool === 'stem' || ui.tool === 'rect' ? shown : null} project={shown} apply={drawn(applyShown)} buffer={shownCompiled.buffer} current={current} setCurrent={(gid) => { setCurrent(gid); setGridSelState(new Set([gid])); }}
        tab={tab} setTab={(patch) => { noteBrush(tab, patch, project, project.glyphs[current]); setTab(tab.id, patch); }} tool={ui.tool}
        pointSel={pointSel} setPointSel={setPointSel} display={ui.display} snap={ui.snap} aids={ui.aids || AIDS} onAids={setAids} hands={hands} onHands={openHands} history={history} onStatus={coords.set} fits={fits} active={!dialog && !pictures && palette === null && !docApi.leaving}
        onDisplay={(k, v) => patchUi(u => ({ display: { ...u.display, [k]: v } }))} onPlaceImage={() => openPictures([], current)} onImageFile={(f) => openPictures([f], current)} onTrace={tracePictureNow} tracing={tracing}
        onTool={pickTool} onMode={pickMode} onSheet={() => setDialog('trace-sheet')} onConjunct={openConjunct} onOpenGlyph={openGlyph} onStep={(d) => commands.find(c => c.id === (d > 0 ? 'next-glyph' : 'prev-glyph'))?.run(ctx)} onOut={() => showTab('font')} onZoom={setZoom} zoomTo={zoomTo} focusText={focusText} onTextFocused={() => setFocusText(0)} base={project} upNext={upNext} endDrawing={docApi.endDrawing} canvasDo={canvasDo} onCommand={(id, ask = false) => { const c = commands.find(x => x.id === id); if (!c) return false; const ok = c.when ? c.when() : true; if (ask) return ok === true; if (ok === true) run(c); else if (typeof ok === 'string') toast(ok, { id: 'cmd-why' }); return ok === true; }} onSay={setSaid} onMarks={(mark) => openTab('features', { page: 'marks', mark })}
        docked={docked} toolSlot={toolSlot} onToolPanel={(group) => { showSide('tool'); patchUi({ inspector: true, full: false }); if (group) setTimeout(() => openPanel(`tool-${group}`), 60); }}
        layerPick={layerPick} picPick={picPick} applyMain={drawn(apply)} master={master} statusSlot={deskBar ? statusSlot || false : null} />
    );
  } else if (tab.type === 'conjunct') {
    body = <ConjunctTab project={project} apply={apply} buffer={compiled.buffer} text={tab.text} setText={(text) => setTab(tab.id, { text })} onOpenGlyph={openGlyph} onFiles={(files, gid) => openPictures(files, gid)} />;
  } else if (tab.type === 'progress') {
    body = <ProgressTab project={project} apply={apply} doc={doc} issues={issues} groups={groups} onGo={(where, arg) => {
      if (where === 'conjunct' && arg) openConjunct(arg);
      else if (where === 'font') { patchUi({ active: 'font' }); setTab('font', { group: arg || 'all', query: '' }); }
      else if (where === 'text') openGlyph(arg ?? startGid());
      else if (where === 'space') pickMode('space');
      else if (where === 'line') { const id = `text${++tabSeq}${Date.now().toString(36)}`; patchUi(u => ({ tabs: [...u.tabs, { id, type: 'text', text: arg.text, mode: arg.mode }], active: id, current: arg.gid ?? u.current })); }
      else if (where === 'export') setDialog('export');
      else if (where === 'problems') setProblemsOpen(true);
      else if (where === 'command') { const c = commands.find(x => x.id === arg); if (c) run(c); }
      else openTab(where);
    }} onAddChars={addChars} />;
  } else if (tab.type === 'kerning') {
    body = <KerningTab tab={tab} setTab={(patch) => setTab(tab.id, patch)} onSay={setSaid} project={project} apply={apply} onShowPair={(text) => newTextTab(text)} gridNames={[...gridSel].map(g => project.glyphs[g]?.name).filter(Boolean)} compiled={compiled} onOpenGlyph={(gid) => openGlyph(gid)} texts={ui.tabs.filter(t => t.type === 'text').map(t => t.text)} />;
  } else if (tab.type === 'features') {
    body = (
      <Suspense fallback={<Loading />}>
        <FeaturesTab project={project} apply={apply} compiled={compiled} tab={tab} setTab={(patch) => setTab(tab.id, patch)} fileBase={doc.name || 'features'}
          gridNames={[...gridSel].map(g => project.glyphs[g]?.name).filter(Boolean)} onEditGlyph={openGlyph} onConjunct={openConjunct} />
      </Suspense>
    );
  } else if (tab.type === 'forms') {
    body = <Suspense fallback={<Loading />}><FormsTab project={project} apply={apply} compiled={compiled} tab={tab} setTab={(patch) => setTab(tab.id, patch)} gridNames={gridSelNames} onOpenGlyph={openGlyph} onConjuncts={(text) => openConjunct(text)} onKashida={() => openTab('design', { page: 'kashida' })} onAnchors={() => { patchUi({ tool: 'anchor' }); openGlyph(current ?? Math.max(1, project.glyphs.findIndex(x => x.contours?.length))); }} /></Suspense>;
  } else if (tab.type === 'design') {
    body = <Suspense fallback={<Loading />}><DesignTab project={project} apply={apply} compiled={compiled} tab={tab} setTab={(patch) => setTab(tab.id, patch)} name={familyName(project)} gridNames={gridSelNames} onOpenGlyph={openGlyph} onShowGlyphs={showGlyphs} onOpenMasters={() => openTab('info', { page: 'masters' })} /></Suspense>;
  } else if (tab.type === 'styles') {
    body = <Suspense fallback={<Loading />}><StylesTab project={project} doc={doc} projects={docApi.projects} tab={tab} setTab={(patch) => setTab(tab.id, patch)} onOpenProject={openMade} onOpenSaved={docApi.openSaved} onExported={onExported} /></Suspense>;
  } else if (tab.type === 'info') {
    body = <Suspense fallback={<Loading />}><InfoTab project={project} apply={apply} compiled={compiled} tab={tab} onOpenProject={openMade} onShowGlyphs={showGlyphs} onAddFont={onAddFont} /></Suspense>;
  }

  // a font begun here counts its drawings; an opened one counts what was changed in it
  const conjunctShown = tab.type !== 'conjunct' || !tab.text ? '' : (() => { const x = project.glyphs[conjunctGlyph(project, tab.text)]; return x ? <><span className="text-gray-800 dark:text-gray-200">{tab.text}  {x.name}</span> · width {shownAdvance(project, x)}</> : tab.text; })();
  const isDone = (x) => hasDrawing(project, x);
  const tally = useMemo(() => {
    const live = project.glyphs.filter((x, i) => !x.removed && (!madeHere || !(i === 0 || isBlank(x, project)))); // the Studio makes .notdef, spaces and the dotted circle itself
    // (a reph that is still a small র is not drawn yet: Progress lists it)
    return madeHere ? drawnText(countDrawn(project)) : (() => { const n = live.filter(x => x.edited).length; return `${plural(live.length, 'glyph')}${n ? ` · ${n} changed` : ''}`; })();
  }, [project, madeHere]);
  // What the menus, the toolbar, the map, the preview and the inspector are given stays the same from one drawing of the window
  // to the next (`steady`: functions that call the newest of their name), so each is drawn again only for what it shows
  const steady = useSteady({
    area: goArea, run, display: (k, v) => patchUi(u => ({ display: { ...u.display, [k]: v } })), out: () => showTab('font'), tool: pickTool, mode: pickMode, text: () => commands.find(c => c.id === 'focus-text').run(ctx), conjuncts: () => openConjunct(g?.meta?.conjunct?.text),
    master: (name) => patchUi({ master: name }), flag: (flag) => { const ids = targets(); if (ids.length) apply((p) => setMeta(p, ids, { flag }), flag ? 'Flagged' : 'Removed flags'); },
    zoom: (z) => setZoomTo({ z }), search: () => setPalette(true), full: () => patchUi(u => ({ full: !u.full })), panel: togglePanel,
    // the font map: a click shows the letter (in the tab in front when that is only a look), a double click, Ctrl or middle click gives it a tab of its own
    pick: (gid) => (!isGlyphTab(tab) && (tab.text || '').includes('/?') ? (setCurrent(gid), setGridSelState(new Set([gid])), setTab(tab.id, { activeIdx: undefined, view: null })) : openGlyph(gid)),
    open: openGlyph, own: (gid) => openGlyph(gid, true), files: (files, gid) => openPictures(files, gid), add: () => setDialog('add'), draw: openGlyph, copySvg: (gid) => copyAsSvg([gid]), saveSvg: (gid) => saveSvg([gid]), empty: (gid) => { const it = project.glyphs[gid]; if (it) apply(p => emptyGlyph(p, gid).project, `Emptied ${glyphWord(project, it) || it.name}`); },
    previewText: (previewText) => patchUi({ previewText }), previewClose: () => patchUi({ preview: false }),
    marks: () => openTab('features', { page: 'marks' }), trace: tracePictureNow, photo: () => openPictures([], current), guides: (writing) => patchUi(u => ({ display: { ...u.display, writing } })), manage: () => openTab('info', { page: 'masters' }),
  });
  const mastersShown = useMemo(() => masterList.map(m => ({ ...m, on: (m.main && !master) || m.name === master })), [masterList, master]);
  const panelsOn = useMemo(() => ({ map: mapShown && !full, preview: !!ui.preview && !full, inspector: ui.inspector && !full, help: !!ui.help }), [mapShown, full, ui.preview, ui.inspector, ui.help]);
  const editPanels = useMemo(() => (!master && g ? <><EndsPanel project={project} apply={apply} current={current} pointSel={pointSel} gridSel={onFontTab ? gridSel : null} onFontTab={onFontTab} />{!onFontTab && <StretchPanel project={project} apply={apply} current={current} />}</> : master && !onFontTab && g ? <p className="px-3 py-2 text-[11px] text-gray-500 dark:text-gray-400">{tr('Strokes, ends and parts that can be changed later belong to {main}. What is drawn on {name} is plain contours.', { main: masterInfo.mainName, name: master })}</p> : null),
    [master, g, project, apply, current, pointSel, gridSel, onFontTab, masterInfo.mainName, tr]);
  const layerPanels = useMemo(() => (tab.type === 'text' && g ? <>
    <MastersPanel project={project} current={current} info={masterInfo} master={master} onMaster={steady.master} onManage={steady.manage} />
    <LayersPanel project={project} shown={shown} apply={apply} applyShown={applyShown} master={master} mainName={masterInfo.mainName} masters={masterInfo.masters} current={current} pointSel={pointSel} setPointSel={setPointSel} onOpenGlyph={steady.open}
      layerPick={layerPick} picPick={picPick} onPick={pickLayer} onTrace={steady.trace} onPhoto={steady.photo} />
  </> : null), [tab.type, g, project, current, masterInfo, master, shown, apply, applyShown, pointSel, steady, layerPick, picPick, pickLayer]);
  const sidePanels = useMemo(() => ({
    tool: docked ? <div ref={setToolSlot} data-tool-panel /> : null, // (filled by the drawing tab: ControlBar.jsx; on a phone More has it)
    layers: layerPanels, edit: editPanels,
    glyph: !master && g && !onFontTab ? <WritingGuidesPanel upm={project.upm} italic={project.post?.italicAngle} arabic={mainScriptOf(project) === 'Arab'} guides={ui.display.writing} onGuides={steady.guides} /> : null,
    history: <>
      {tab.type === 'text' && g && <VersionsPanel key={current} project={project} apply={apply} current={current} master={master} />}
      <div className="p-2 border-b border-gray-100 dark:border-gray-800"><button type="button" onClick={() => setDialog('versions')} className="w-full min-h-8 [@media(pointer:coarse)]:min-h-10 flex items-center gap-2 px-2 rounded-md text-left text-xs font-medium text-gray-800 dark:text-gray-100 hover:bg-gray-100 dark:hover:bg-gray-800"><History size={14} className="shrink-0 text-gray-500 dark:text-gray-400" /> Versions of the whole font…</button></div>
    </>,
  }), [layerPanels, editPanels, master, g, onFontTab, project, ui.display.writing, steady, tab.type, current, apply, docked]);
  return (
    <Upright value={ui.display.upright !== false}><GridHold value={gridHold}>
    <div className="h-full flex flex-col min-h-0 min-w-0 overflow-hidden bg-paper">
      <div className="sr-only" role="status">{said}</div>
      <TouchTips />
      <OneMessage on={tiny && tab.type === 'text' && (tab.mode || 'draw') === 'draw'} />
      {/* title bar */}
      <div data-title-row className="touch-40 flex items-center gap-x-1 max-sm:gap-x-0 px-1.5 py-1 min-h-11 border-b border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900">
        <IconBtn icon={House} name="Home" label="All projects" onClick={onHome} />
        <Steps spacing={tab.type === 'text' && ['space', 'kern'].includes(tab.mode)} />
        <div className="sm:w-[5rem] min-[1100px]:w-[6.5rem] min-[1560px]:w-[11rem] sm:shrink-0 max-sm:min-w-[2.5rem] max-sm:max-w-none max-sm:flex-1 max-sm:basis-10 mr-1">
          <div className="text-[13px] font-semibold text-gray-900 dark:text-white truncate" title={doc.name}>{doc.name}</div>
          <div className="text-[10px] text-gray-500 dark:text-gray-400 truncate" aria-live={saveError ? 'assertive' : 'off' /* (not at every stroke) */}>{saveError ? <><span className="text-red-600 dark:text-red-400 font-medium" title={saveError.message}>{tr('Not saved')}</span> · <button type="button" onClick={retrySave} className="underline text-brand-700 dark:text-brand-300">{tr('Try again')}</button></> : saved ? <><span className="min-[1560px]:hidden" title={tr('Saved on this device')}>{tr('Saved')}</span><span className="max-[1559px]:hidden">{tr('Saved on this device')}</span></> : tr('Saving…')}{compiled.error ? ' · preview failed' : ''}</div>
        </div>
        <MenuBar menuItems={menuItems} ctx={ctx} onRun={steady.run} />
        <div className="w-2 min-[1560px]:w-6 shrink-0 max-md:hidden" />
        <AreaSwitch area={area} onArea={steady.area} />
        <div className="flex-1 max-sm:hidden" />
        <IconBtn icon={Undo2} name="Undo" label={doc.past.length ? `Undo ${doc.past[doc.past.length - 1].label}` : 'Undo'} keys="Ctrl+Z" disabled={!doc.past.length} onClick={undoHere} />
        <IconBtn icon={Redo2} name="Redo" label={doc.future.length ? `Redo ${doc.future[0].label}` : 'Redo'} keys="Ctrl+Shift+Z" disabled={!doc.future.length} onClick={redoHere} />
        {onToggleDark && <IconBtn icon={darkMode ? Sun : Moon} label={darkMode ? 'Light theme' : 'Dark theme'} onClick={onToggleDark} className="max-[1100px]:!hidden" /> /* (there it is in the menu) */}
        <button type="button" onClick={() => setProblemsOpen(o => !o)} title={problemText} aria-expanded={problemsOpen} aria-label={problemText} className={cn('flex items-center gap-1 h-8 px-2 rounded-md text-xs font-medium', problemCount ? 'text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40' : 'text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800')}>
          {problemCount ? <AlertTriangle size={15} /> : <CheckCircle2 size={15} />}{problemCount > 0 && <span className="min-[1700px]:hidden">{problemCount}</span>}<span className="hidden min-[1700px]:inline whitespace-nowrap">{problemText}</span>
        </button>
        <button type="button" onClick={() => commands.find(c => c.id === 'tester')?.run(ctx)} title="Try the font in the Type Tester" className="hidden min-[1100px]:flex items-center gap-1 h-8 px-2 rounded-md text-xs font-medium whitespace-nowrap text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800"><Play size={14} /> <span className="max-[1560px]:hidden">{tr('Type Tester')}</span></button>
        <button type="button" onClick={() => startTransition(() => setDialog('export'))} title={tr('Export')} aria-label={tr('Export')} className="flex items-center gap-1.5 max-sm:gap-0.5 max-sm:flex-col max-sm:justify-center shrink-0 h-8 px-3 max-sm:px-1 rounded-md text-xs font-semibold bg-brand-600 text-onpress hover:bg-press/85"><Download size={14} className="sm:max-[860px]:hidden" /> <span className="max-sm:text-[9px] max-sm:leading-none">{tr('Export')}</span></button>
        <Popover align="right" button={({ toggle, aria }) => <IconBtn icon={MoreMenuIcon} name="Menu" label="Menu" {...aria} onClick={toggle} className="min-[1360px]:hidden" />} className="w-72 max-h-[70vh] overflow-y-auto">
          {({ close }) => <FoldedMenus menuItems={menuItems} ctx={ctx} onRun={run} onDone={close} />}
        </Popover>
      </div>

      {area === 'draw' && <StudioToolbar low={low} names={ui.toolNames !== false} tool={ui.tool} mode={tab.mode || 'draw'} inText={tab.type === 'text'} onTool={steady.tool} onMode={steady.mode} onText={steady.text}
        onConjuncts={hasClusters ? steady.conjuncts : null} conjunctsOn={tab.type === 'conjunct'} display={ui.display} onDisplay={steady.display} onSheet={openSheet}
        masters={mastersShown} frame={frame} current={current} onMaster={steady.master}
        flag={g?.meta?.flag} canFlag={targets().length > 0} onFlag={steady.flag}
        zoom={zoom} onZoom={steady.zoom} onSearch={steady.search}
        full={tab.type === 'text' ? full : null} onFull={steady.full} panels={panelsOn} why={noPanel} onPanel={steady.panel} />}

      {/* tabs */}
      {!full && area === 'draw' && <div className="touch-40 flex items-end gap-0.5 px-1.5 pt-1 border-b border-gray-200 dark:border-gray-800 bg-paper overflow-x-auto no-scrollbar" ref={strip} onWheel={(e) => { if (!e.deltaX && e.deltaY && e.currentTarget.scrollWidth > e.currentTarget.clientWidth) e.currentTarget.scrollLeft += e.deltaY; }} onKeyDown={(e) => { if (keysForCanvas(e.target)) return; tabKeys(e); if (e.defaultPrevented) e.stopPropagation(); }}>
        <span role="tablist" aria-label="Open views" aria-owns={ui.tabs.filter(t => !isPage(t)).map(t => `view-tab-${t.id}`).join(' ')} />{/* (the row holds other buttons too: the list has only the tabs) */}
        {ui.tabs.filter(t => !isPage(t)).map(t => {
          const Icon = tabIcon(t);
          const on = t.id === tab.id; const fixedTab = FIXED_TABS.some(f => f.id === t.id); const look = isGlyphTab(t) && !t.pinned; // (a look: the next letter opened takes this tab)
          return (
            <div key={t.id} data-tab={t.id} data-look={look ? '' : undefined} className={cn('group shrink-0 flex items-center rounded-t-md border border-b-0 text-xs', on ? 'bg-paper border-gray-200 dark:border-gray-700 shadow-[inset_0_2px_0_rgb(var(--ink))] text-ink' : 'border-transparent text-gray-600 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200', dragOver === t.id && 'ring-2 ring-inset ring-brand-400')}
              draggable={!fixedTab} onDragStart={(e) => { dragged.current = t.id; e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', tabLabel(t)); } catch { /* (some browsers allow no data here) */ } }}
              onDragOver={(e) => { if (dragged.current && !fixedTab && dragged.current !== t.id) { e.preventDefault(); if (dragOver !== t.id) setDragOver(t.id); } }} onDragLeave={() => { if (dragOver === t.id) setDragOver(null); }}
              onDrop={(e) => { const from = dragged.current; dragged.current = null; setDragOver(null); if (!from) return; e.preventDefault(); patchUi(u => ({ tabs: moveTab(u.tabs, from, t.id, FIXED_TABS.length) })); }} onDragEnd={() => { dragged.current = null; setDragOver(null); }}
              onAuxClick={(e) => { if (e.button === 1 && !fixedTab) { e.preventDefault(); closeTab(t.id); } }} onMouseDown={(e) => { if (e.button === 1) e.preventDefault(); /* (no scrolling by the middle button) */ }}
              onContextMenu={(e) => { if (!isGlyphTab(t)) return; e.preventDefault(); setTabMenu({ id: t.id, x: e.clientX, y: e.clientY }); }}>
              <button type="button" role="tab" id={`view-tab-${t.id}`} aria-selected={on} aria-controls="studio-view" tabIndex={on ? 0 : -1} onClick={(e) => { if (on && onlyClicked(e.currentTarget)) focusStage(); else showTab(t.id); }} onDoubleClick={() => { if (look) patchUi(u => pin(u, t.id)); }} title={look ? tr('Only a look: the next letter you open takes this tab. Draw in it, or double-click here, to keep it.') : undefined} className="flex items-center gap-1.5 pl-2.5 pr-1.5 h-7 max-w-[11rem]">
                <Icon size={13} className="shrink-0" /><span className={cn('truncate', look && 'italic')}>{t.glyphWindow ? <Stand className="leading-none">{tabLabel(t)}</Stand> : tabLabel(t)}</span>
              </button>
              {!FIXED_TABS.some(f => f.id === t.id) && <button type="button" aria-label={`Close ${tabLabel(t)}`} onClick={() => closeTab(t.id)} className="mr-0.5 w-6 h-6 shrink-0 flex items-center justify-center rounded opacity-50 group-hover:opacity-100 hover:bg-gray-200 dark:hover:bg-gray-800"><X size={12} /></button>}
            </div>
          );
        })}
        <IconBtn icon={Plus} label="New text tab" of="new-text" keys="Alt+T" onClick={() => newTextTab()} className="w-7 h-7 mb-0.5" size={14} />
      </div>}

      <div className={cn('flex-1 min-h-0 flex relative', phone && 'flex-col')}>
        {!full && mapShown && tab.type === 'text' && <FontMapPanel onCopySvg={steady.copySvg} onSaveSvg={steady.saveSvg} onEmpty={steady.empty} project={readShown} order={order} current={current} onPick={steady.pick} onOpen={steady.own} onFiles={steady.files} onAdd={steady.add} />}
        <div className="flex-1 min-w-0 min-h-0 flex flex-col">
          <main className="flex-1 min-w-0 min-h-0 bg-white dark:bg-gray-950"><div id="studio-view" role="tabpanel" aria-label={tabLabel(tab)} className="h-full">{area === 'draw' ? <Held live={live}>{body}</Held> : <AreaShell area={area} tab={tab} project={project} clusters={hasClusters} onPages={() => openSheet('pages')} onPart={(x) => openTab(x.type, x.page ? { page: x.page } : {})}
            head={tab.type === 'forms' ? <ScriptPick project={project} tab={tab} onPick={(script) => setTab(tab.id, { script })} /> : null}><Held live={live}>{body}</Held></AreaShell>}</div></main>
          {partsNote && partsNote.id === project.id && ['font', 'text'].includes(tab.type) && !full && <PartsNote note={partsNote} project={project} small={phone && tab.type === 'text'} onOpen={openGlyph} onClose={() => setPartsNote(null)} />}
          {tab.type === 'text' && <FollowNote project={project} current={current} />}
          {tab.type === 'text' && <LikeHint project={shown} apply={applyShown} current={current} />}
          {tab.type === 'text' && <RefCard project={project} apply={apply} current={current} />}
          {!full && !low && !strip1 /* (a phone gives the drawing the room; the words are read in the Tester and on the pages) */ && ui.preview && (!problemsOpen || problemsBeside) && ['font', 'text', 'conjunct'].includes(tab.type) && <Held live={follows}><PreviewPanel family={shownCompiled.family || compiled.family} text={ui.previewText} onText={steady.previewText} onClose={steady.previewClose} blank={!previewSample && ui.previewText === undefined} next={tab.type === 'text' ? null : firstUp} pale={tab.type === 'text' ? SCRIPT_BY_ID[mainScriptOf(project)]?.sample || '' : ''} onDraw={steady.draw} project={tab.type === 'text' ? readShown : null} gid={tab.type === 'text' ? current : null} onOpen={steady.open}
            fallback={tab.type === 'conjunct' && tab.text ? conjunctLine(tab.text) : previewSample} /></Held>}
        </div>
        {ui.help && <HelpPanel key={`${tab.type}${panelsOn.inspector}`} phone={phone} project={project} current={current} page={tab.type} tool={ui.tool} mode={tab.mode || 'draw'} onClose={() => patchUi({ help: false })} />}
        {/* the panels are a layer of their own, as the map is: else the browser paints them again with every move of the brush */}
        {!full && ui.inspector && !(phone && ui.help) && ['font', 'text'].includes(tab.type) && (
          <aside data-side-panel={phone ? (sideTall ? 'tall' : 'sheet') : 'side'} aria-label="Inspector" className={cn('will-change-[opacity] shrink-0 bg-white dark:bg-gray-900 flex flex-col', phone
            // on a phone the panels are a sheet under the letter, which keeps the room above it; "Taller" gives them the whole view, with the way back in the same place
            ? cn('z-30 border-t border-gray-200 dark:border-gray-800', sideTall ? 'absolute inset-0' : 'h-[44%] rounded-t-2xl shadow-[0_-6px_24px_rgba(0,0,0,0.18)]')
            : 'w-[272px] border-l border-gray-200 dark:border-gray-800')}>
            {phone && <div className="shrink-0 flex items-center h-11 pl-3 pr-0.5 border-b border-gray-100 dark:border-gray-800">
              <button type="button" onClick={() => setSideTall(v => !v)} aria-expanded={sideTall} aria-label={tr(sideTall ? 'Lower the panels: show the letter' : 'Make the panels taller')} className="flex-1 min-w-0 h-full flex items-center gap-2.5 text-left">
                <span aria-hidden className="w-9 h-1 rounded-full bg-gray-300 dark:bg-gray-600" /><span className="text-xs font-semibold text-gray-800 dark:text-gray-100">{tr('Panels')}</span>
                <span className="ml-auto flex items-center gap-1 h-8 px-2.5 rounded-full text-[11px] font-semibold text-brand-700 dark:text-brand-200 bg-brand-50 dark:bg-gray-800">{sideTall ? <ChevronDown size={14} /> : <ChevronUp size={14} />}{tr(sideTall ? 'Show the letter' : 'Taller')}</span>
              </button>
              <IconBtn icon={X} label="Close the panels" onClick={() => patchUi({ inspector: false })} className="w-10 h-10" size={18} />
            </div>}
            <div className="flex-1 min-h-0">{stage > 1 && <Held live={follows}><Inspector onMarks={steady.marks} firstUp={firstUp} doc={doc} apply={apply} shown={shown} applyShown={applyShown} undo={undo} redo={redo} jump={jump} current={current} pointSel={pointSel} setPointSel={setPointSel} gridSel={gridSel} onFontTab={onFontTab || tab.type === 'progress'} onOpenGlyph={steady.open}
              panels={sidePanels} /></Held>}</div>
          </aside>
        )}
      </div>

      {/* the problems: over the panel at the right, so the letter or the glyphs stay in sight; without one, a drawer at the foot */}
      {problemsOpen && <SideDock key={problemsBeside ? 'side' : 'foot'}>{(beside) => (
        <div role="region" aria-label="Problems" data-problems={beside ? 'side' : 'foot'} className={cn('bg-white dark:bg-gray-900 flex flex-col', beside ? 'flex-1 min-h-0' : 'h-[30vh] min-h-[200px] shrink-0 border-t border-gray-200 dark:border-gray-800')}>
          <div className="flex items-center gap-2 px-3 h-9 border-b border-gray-100 dark:border-gray-800">
            <AlertTriangle size={14} className="text-amber-700 dark:text-amber-400" /><span className="text-xs font-semibold text-gray-800 dark:text-gray-100">Problems</span>
            <div className="flex-1" /><IconBtn icon={X} label="Close" onClick={() => setProblemsOpen(false)} className="w-7 h-7" size={14} />
          </div>
          <div className="flex-1 overflow-y-auto custom-scrollbar p-3">
            <Suspense fallback={<Loading />}>
              <CheckMode project={project} apply={apply} onShowGlyphs={(ids) => { setProblemsOpen(false); /* (the glyphs asked for are shown: the list makes room for them) */ showGlyphs(ids); }} family={compiled.family} originalFamily={null} buffer={compiled.buffer} onEditGlyph={(...a) => { setProblemsOpen(false); openGlyph(...a); }} madeHere={madeHere} />
            </Suspense>
          </div>
        </div>
      )}</SideDock>}

      {drawing && g && !dialog && <CanvasSays letter={shownName(g)} shapes={(seen.glyphs[current] || g).contours.length} points={(seen.glyphs[current] || g).contours.reduce((n, c) => n + c.length, 0)} tool={TOOLS.find(x => x.id === ui.tool)?.name || ''} chosen={pointSel.size} past={doc.past.length} future={doc.future.length} last={doc.past[doc.past.length - 1]?.label || ''} next={doc.future[0]?.label || ''} at={doc.past[doc.past.length - 1]?.at} nextAt={doc.future[0]?.at} of={doc.past[doc.past.length - 1] || null} />}
      {/* status bar */}
      {strip1 && <PhoneWords advice={ui.display?.advice !== false && !master} project={shown} gid={current} family={shownCompiled.family || compiled.family} />}
      {strip1 && <PhoneStrip tool={ui.tool} mode={tab.mode || 'draw'} onTool={steady.tool} onOut={steady.out} onMore={openSheet} strip={hands.strip} left={hands.left} />}
      {toolSheet && <ToolSheet part={toolSheet} tool={ui.tool} mode={tab.mode || 'draw'} inText={tab.type === 'text'} onTool={steady.tool} onMode={steady.mode} onText={steady.text} onConjuncts={hasClusters ? steady.conjuncts : null} display={ui.display} onDisplay={steady.display} onClose={closeSheet} onHands={openHands}
        pages={[...(area === 'draw' ? [] : [{ id: 'draw', label: 'The letter', icon: PenTool }]), ...FIXED_TABS.map(f => ({ id: f.id, label: f.label, icon: f.icon || FileText, on: tab.id === f.id })), ...AREAS.filter(a => a.id !== 'draw').map(a => ({ id: a.id, label: a.name, icon: a.icon, on: area === a.id }))]}
        onPage={(id) => (FIXED_TABS.some(f => f.id === id) ? showTab(id) : id === area ? null : goArea(id))} />}
      {statusLine && <div data-status-line className={cn('[&:has([data-message])_[data-steps-aside=all]]:hidden max-lg:[&:has([data-message])_[data-steps-aside=narrow]:not(:focus-within)]:hidden flex items-center gap-3 px-3 border-t border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 text-[11px] text-gray-500 dark:text-gray-400 tabular-nums', deskBar ? 'touch-40 min-h-7' : 'h-6')}>
        {deskBar && g ? <span ref={setStatusSlot} className="flex items-center min-w-0" /> : tab.type === 'conjunct' ? <span className="truncate">{conjunctShown}</span> : !['font', 'text'].includes(tab.type) ? null : g ? <span className="truncate"><span className="text-gray-800 dark:text-gray-200">{charOf(g) ? `${charOf(g)}  ` : ''}{g.name}</span>{g.unicodes[0] !== undefined && ` · U+${g.unicodes[0].toString(16).toUpperCase().padStart(4, '0')}`} · width {shownAdvance(seen, seen.glyphs[current])}</span> : <span>No glyph open</span>}
        {pointSel.size > 0 && tab.type === 'text' && <span className="max-lg:hidden shrink-0 whitespace-nowrap">{plural(pointSel.size, 'point')} selected</span>}
        {onFontTab && gridSel.size > 1 && <span>{plural(gridSel.size, 'glyph')} selected</span>}
        <span className="flex-1" />
        {!phone && <StatusMessage on={!dialog} />}
        <span data-steps-aside="all" className="contents">{drawing && desk && deskBar && <HeldHint tool={ui.tool} rest={<QuietWord project={project} gid={current} on={ui.display?.advice !== false && !master} onShow={() => patchUi(u => ({ tool: 'points', display: { ...u.display, weak: true } }))} />} />}{tab.type === 'text' && desk && <Coords at={coords} />}</span>{/* (they make room for a message) */}
        {masterInfo.masters.length > 0 && (
          <select value={master || ''} onChange={(e) => patchUi({ master: e.target.value || null })} aria-label="Master shown in text tabs" title="The master you draw in text tabs"
            className="h-5 text-[11px] rounded border-0 bg-transparent text-brand-700 dark:text-brand-300 font-medium focus:ring-1 focus:ring-brand-400 py-0 pl-1 pr-5">
            <option value="">{masterInfo.mainName}</option>
            {masterInfo.masters.map(m => <option key={m.name} value={m.name}>{m.name}</option>)}
          </select>
        )}
        <span data-steps-aside="all" className={cn('hidden sm:inline shrink-0 whitespace-nowrap', deskBar && 'max-lg:!hidden')}>{tally}</span>
      </div>}

      {tabMenu && ui.tabs.some(t => t.id === tabMenu.id) && <TabMenu at={tabMenu} kept={!!ui.tabs.find(t => t.id === tabMenu.id).pinned} others={ui.tabs.filter(isGlyphTab).length > 1} onKeep={() => patchUi(u => pin(u, tabMenu.id))} onClose={() => closeTab(tabMenu.id)} onOthers={() => patchUi(u => closeOthers(u, tabMenu.id))} onDone={() => setTabMenu(null)} />}
      {palette !== null && <CommandPalette key={palette} commands={runnable} ctx={ctx} onRun={run} project={project} onGlyph={(gid) => { if (!onFontTab) { openGlyph(gid); return; } toShow.current = gid; setGridSelState(new Set([gid])); setCurrent(gid); }} onClose={() => setPalette(false)} />}
      {dialog === 'hands' && <Suspense fallback={null}><HandsDialog hands={hands} onHands={setHands} phone={tiny} onClose={() => setDialog(null)} /></Suspense>}
      {dialog === 'import-drawing' && current !== null && <Suspense fallback={null}><ImportDrawing project={seen} apply={applySeen} gid={current} onClose={() => setDialog(null)} /></Suspense>}
      {dialog === 'keys' && <KeysDialog commands={commands} onClose={() => setDialog(null)} />}
      {dialog === 'add' && <AddGlyphsDialog project={project} onClose={() => setDialog(null)} onAdd={addListed} />}
      {['actions', 'script', 'generate'].includes(dialog) && (
        <Suspense fallback={null}>
          {dialog === 'actions' && <ActionsDialog project={seen} whole={project} master={seen === project ? null : master} apply={applySeen} gids={targets()} onClose={() => setDialog(null)} />}
          {dialog === 'script' && <ScriptDialog project={project} apply={apply} selection={[...gridSel]} onClose={() => setDialog(null)} />}
          {dialog === 'generate' && <GenerateDialog project={project} apply={apply} onClose={() => setDialog(null)} />}
        </Suspense>
      )}
      {dialog === 'trace-sheet' && <TraceSheetDialog project={project} apply={apply} onOpenGlyph={(gid) => openGlyph(gid)} onClose={() => setDialog(null)} onLineUp={() => openTab('design', { page: 'wall' })} />}
      {pictures && (
        <PicturesDialog project={pictures.gid !== null ? seen : project} apply={pictures.gid !== null ? applySeen : apply} applyMeta={apply} files={pictures.files} gid={pictures.gid} trace={pictures.trace || null} main={project} master={tab.type === 'text' ? master : null} hand={layerPick} tab={tab} onClose={() => setPictures(null)}
          onDone={(gid, { traced, count }) => { setPictures(null); if (tab.type === 'conjunct') return; if (count > 1) { patchUi({ active: 'font' }); return; } if (traced) setPointSel(new Set()); patchUi(u => afterTrace(u, { traced, small: phone || low })); openGlyph(gid); }} />
      )}
      {dialog === 'versions' && <Suspense fallback={null}><FontVersions doc={doc} onClose={() => setDialog(null)} onOpen={(gid) => { setDialog(null); openGlyph(gid); }} restore={(p, label) => applyDoc(now => keepExportNote(now, { ...p, id: now.id }), label, { over: true })} /></Suspense>}
      {dialog === 'since' && <Suspense fallback={null}><SinceExportDialog project={project} apply={apply} onClose={() => setDialog(null)} /></Suspense>}
      {dialog === 'export' && <ExportDialog doc={doc} ufoFolder={ufoFolder} apply={apply} onExported={onExported} issues={checked.project === project ? issues : null} first={firstUp?.gid ?? null} onClose={() => setDialog(null)} onShowProblems={() => { setDialog(null); setProblemsOpen(true); }} onDraw={(gid) => { setDialog(null); openGlyph(gid); }} onStyles={() => { setDialog(null); openTab('styles'); }} onInfo={(page) => { setDialog(null); openTab('info', { page }); }} />}
    </div>
    </GridHold></Upright>
  );
};

/** What can be done with the tab of a letter (right-click on it). */
const TabMenu = ({ at, kept, others, onKeep, onClose, onOthers, onDone }) => {
  const tr = useT(); const ref = useRef(null); useMenuFocus(ref);
  useEffect(() => {
    const away = (e) => { if (!ref.current?.contains(e.target)) onDone(); }; const esc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); onDone(); document.getElementById(`view-tab-${at.id}`)?.focus(); } };
    window.addEventListener('pointerdown', away, true); window.addEventListener('keydown', esc, true);
    return () => { window.removeEventListener('pointerdown', away, true); window.removeEventListener('keydown', esc, true); };
  }, [onDone, at.id]);
  const row = 'block w-full px-3 py-1.5 text-left text-[13px] text-gray-700 dark:text-gray-200 hover:bg-brand-50 dark:hover:bg-gray-800 focus-visible:bg-brand-50 dark:focus-visible:bg-gray-800 disabled:opacity-40';
  return (
    <div ref={ref} role="menu" onKeyDown={menuKeys} aria-label={tr('This tab')} style={{ left: Math.min(at.x, window.innerWidth - 232), top: at.y }} className="fixed z-[70] w-56 py-1 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-xl">
      <button type="button" role="menuitem" disabled={kept} onClick={() => { onDone(); onKeep(); }} className={row}>{tr(kept ? 'This tab is kept' : 'Keep this tab open')}</button>
      <button type="button" role="menuitem" onClick={() => { onDone(); onClose(); }} className={row}>{tr('Close this tab')}</button>
      <button type="button" role="menuitem" disabled={!others} onClick={() => { onDone(); onOthers(); }} className={row}>{tr('Close the other letters’ tabs')}</button>
    </div>
  );
};

const MoreMenuIcon = (props) => <svg viewBox="0 0 24 24" width={props.size || 16} height={props.size || 16} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16" /></svg>;


export default StudioEditor;
