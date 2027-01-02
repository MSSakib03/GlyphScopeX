// The options that float at the top of the drawing window (FontLab's Property bar):
// what it shows follows the tool and the selection — the selection's place and size, a point's
// type, joining and cutting shapes, aligning them, the settings of the tool in hand, and the
// picture to trace. View switches stand in a column at the right edge.

import { createPortal } from 'react-dom';
import React, { Suspense, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  GraduationCap,
  FlipHorizontal2, FlipVertical2, SquaresUnite, SquaresSubtract, SquaresIntersect, SquaresExclude,
  AlignHorizontalJustifyStart, AlignHorizontalJustifyCenter, AlignHorizontalJustifyEnd, AlignVerticalJustifyStart, AlignVerticalJustifyCenter, AlignVerticalJustifyEnd,
  AlignHorizontalDistributeCenter, AlignVerticalDistributeCenter, Spline, ImagePlus, ScanLine, Lock, Unlock, Eye, EyeOff, Trash2, Link2, Link2Off, MoveHorizontal, Undo2, Check, X, Pencil, Shapes, SlidersHorizontal, Layers,
} from 'lucide-react';
import { cn } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import NumberField from './NumberField';
import { Panel } from './ui';
import { ERASER_MODES, TOOLS, eraserMode, radioKeys } from './tools';
import RubOptions from './RubOptions';
import { rubShows } from './rubAway';
import { PEN_MODES } from './easyPenTool';
import { FORMS, SHAPE_BOOLS, formOf, squareness, squarerOf } from './shapeLive';
import { MoreGroups, Pick } from './ToolMore';
import { toolMore } from './toolParts';
import { aboutOf } from '../fontlab/engine/toolMore';
import { chosenOpacity, pictureShown } from './imageLayer';
import { DOT_NIBS, widthSpan } from './strokeWidth';
import { isRaw, setRaw } from '../fontlab/engine/aids';
import { penScript } from './brushList';
import { TAPERS, taperedBrush, taperOf } from '../fontlab/engine/strokeEnds';
import { keyText, showKeys } from './commands';
import { useKeySet } from './keySet';
import { IconBtn } from './ui';
import BarSlider, { WidthSlider } from './BarSlider';
import { steadyWord, widthRange } from './sliderScale';
import ViewList from './ViewList';
import { aidOn, stripAids, stripFit } from './viewAids';
import { TurnButton, TurnCard } from './TurnControl';
import { boundsOfKeys, mirroredKeys, transformPoints, transformShapes, movingSet, parseKey } from '../fontlab/editorOps';
import { makeMatrix } from '../fontlab/engine/outline';
import { setPointType } from '../fontlab/engine/drawTools';
import { combineContours, removeOverlaps } from '../fontlab/engine/pathops';
import { alignChosen, distributeShapes, pickedContours, keysOfContours } from '../fontlab/engine/canvasOps';
import { rememberBrush } from '../fontlab/engine/brushes';
import { brushInHand } from './kitHand';
import { KitPanel, KitRow } from './StyleKit';
import { kitForStroke, kitNow, kitTool } from './kitNow';
import { shapesOf } from '../fontlab/engine/live';
import { BrushButtons, BrushGroups, BrushPanel } from './BrushPanel';
import { LastStrokeToo, SmoothSlider, WakeStrokes } from './StrokeSets';
import { EXTRA, ExtraOptions, LearnHand } from './extraLazy';
import { still } from './still';
import { AidsButton, AidsPanel, AidsParts, Choice, RulerBar } from './AidsPanel';

const ORIGINS = [['tl', 'Top left'], ['tc', 'Top'], ['tr', 'Top right'], ['ml', 'Left'], ['mc', 'Centre'], ['mr', 'Right'], ['bl', 'Bottom left'], ['bc', 'Bottom'], ['br', 'Bottom right']];
const toolKeys = radioKeys(); const originKeys = radioKeys(3);
const originOf = (b, o) => ({ x: o[1] === 'l' ? b.xMin : o[1] === 'r' ? b.xMax : (b.xMin + b.xMax) / 2, y: o[0] === 't' ? b.yMax : o[0] === 'b' ? b.yMin : (b.yMin + b.yMax) / 2 });

const Sep = () => <span className="w-px h-5 bg-gray-200 dark:bg-gray-700 mx-1 shrink-0" />;
const Tick = still(({ on, onChange, label, title, ...data }) => <label {...data} title={title} className="flex items-start gap-2 text-[11px] leading-snug text-gray-700 dark:text-gray-200"><input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} className="mt-px accent-brand-600" /><span>{label}</span></label>);
const Num = (props) => <NumberField {...props} className="flex items-center gap-1 shrink-0" inputClassName="!mt-0 !py-0.5 w-[4.2rem]" />;
const Hint = ({ children }) => <span data-hint className="text-[11px] leading-tight text-gray-500 dark:text-gray-400 max-md:hidden">{typeof children === 'string' ? keyText(children) : children}</span>;

const TextBtn = ({ icon: Icon, children, className, ...rest }) => <button type="button" {...rest} className={cn('flex items-center gap-1 h-7 px-2 rounded-md text-[11px] font-medium text-brand-700 dark:text-brand-300 hover:bg-brand-50 dark:hover:bg-gray-800 disabled:opacity-40 shrink-0', className)}>{Icon && <Icon size={13} />}{children}</button>;
/** What can be done with a shape while the pen is drawing it. */
const Drawing = ({ n, hint, onBack, onClose, onStop, phone, more = null }) => {
  const t = useT();
  const ends = <><TextBtn icon={Check} onClick={onClose} disabled={n < 3} title={t('Enter, a double click, or a click on the first point')} className="bg-brand-600 !text-onpress hover:!bg-press/85">{t('Close')}</TextBtn>
    <TextBtn icon={X} onClick={onStop} title="Esc">{t('Stop')}</TextBtn></>;
  return (
    <>
      {phone && ends /* there are no keys there, so these stand in sight */}
      {more}
      <span className="text-[11px] tabular-nums text-gray-500 dark:text-gray-400 shrink-0">{t(n === 1 ? '1 point' : '{n} points', { n })}</span>
      <TextBtn icon={Undo2} onClick={onBack} title={`${t('Take the last point back')} (Backspace)`}>{t('Undo point')}</TextBtn>
      {!phone && ends}
      <Hint>{t(hint)}</Hint>
    </>
  );
};
/** The ways of the Pen side by side, and under them (beside them, where there is room) one line on the way chosen. */
const PenModes = ({ mode, onMode }) => {
  const t = useT(); const help = PEN_MODES.find(m => m[0] === mode)?.[2];
  return (
    <>
      <div className="flex bg-gray-100 dark:bg-gray-800 p-0.5 rounded-md shrink-0" role="radiogroup" aria-label={t('How the pen draws')} data-pen-modes onKeyDown={toolKeys}>
        {PEN_MODES.map(([id, label, says]) => <button key={id} type="button" role="radio" aria-checked={mode === id} tabIndex={mode === id ? 0 : -1} title={t(says)} onClick={() => onMode(id)} className={cn('h-6 px-2 rounded text-[11px] whitespace-nowrap', mode === id ? 'bg-white dark:bg-gray-950 text-brand-700 dark:text-brand-300 shadow-sm font-medium' : 'text-gray-600 dark:text-gray-300')}>{t(label)}</button>)}
      </div>
      <span data-pen-help className="text-[11px] leading-tight text-gray-500 dark:text-gray-400 max-sm:whitespace-nowrap max-sm:shrink-0">{keyText(t(help))}</span>
    </>
  );
};
/** The tools that share a button with the one in hand, side by side: one click to change over. */
const Siblings = ({ tool, onTool, but = null, brief = false }) => {
  const t = useT(); useKeySet();
  const group = TOOLS.find(x => x.id === tool)?.group; const list = TOOLS.filter(x => x.group === group && x.id !== but);
  if (list.length < 2 || !onTool) return null;
  return (
    <div className={cn('flex bg-gray-100 dark:bg-gray-800 p-0.5 rounded-md shrink-0 mr-1', group === 'paint' && 'lg:hidden')} role="radiogroup" aria-label={t('Tools like this')} onKeyDown={toolKeys}>
      {list.map(x => <button key={x.id} type="button" role="radio" aria-checked={x.id === tool} tabIndex={x.id === tool ? 0 : -1} onClick={() => onTool(x.id)} title={x.keys ? `${t(x.label)} (${showKeys(x.keys)})` : t(x.label)} aria-label={t(x.name)} className={cn('flex items-center gap-1 h-6 px-1.5 rounded text-[11px]', x.id === tool ? 'bg-white dark:bg-gray-950 shadow-sm font-semibold text-brand-700 dark:text-brand-300' : 'text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white')}><x.icon size={13} /><span className={cn(x.id !== tool && (brief ? 'hidden' : 'max-sm:hidden'))}>{t(x.name)}</span></button>)}
    </div>
  );
};

/** Nine points in a square. A button is larger than the dot it shows, without a gap to miss it in; `big` where there is room. */
const OriginPicker = ({ value, onChange, big = false }) => {
  const t = useT();
  return (
    <div className="grid grid-cols-3 rounded bg-gray-200 dark:bg-gray-700 shrink-0" role="radiogroup" aria-label={t('Reference point')} title={t('Reference point for place, size and turning')} onKeyDown={originKeys}>
      {ORIGINS.map(([o, name]) => <button key={o} type="button" role="radio" aria-checked={value === o} aria-label={t(name)} tabIndex={value === o ? 0 : -1} onClick={() => onChange(o)} className={cn('group/dot flex items-center justify-center', big ? 'w-5 h-5' : 'w-2.5 h-2.5')}><span className={cn('rounded-[1px]', big ? 'w-3 h-3' : 'w-[7px] h-[7px]', value === o ? 'bg-brand-600' : 'bg-white dark:bg-gray-500 group-hover/dot:bg-brand-200')} /></button>)}
    </div>
  );
};

const AIDS_BESIDE = stripAids();
/** A screen a finger works on: the options are one row of 40 px there as on a phone, with the rest under More. */
const TOUCH = typeof window !== 'undefined' && !!window.matchMedia?.('(hover: none) and (pointer: coarse)').matches;
/**
 * Every aid beside the canvas as an icon, always at its place; the pointer over one says its name (viewAids.js), and
 * what it reads (`thick`, `weak`). Drawn again only when one of these changes, not at every step of a pan or a zoom.
 */
const AidStrip = memo(({ leftHand = false, display, tool, two, high, thick, weak, onDisplay }) => {
  const t = useT(); const [everyday, checks] = AIDS_BESIDE; const readings = { thick, weak };
  const aidBtn = (a) => { const on = aidOn(a, display, tool); const name = `${t(a.name)}${on && readings[a.key] ? `: ${readings[a.key]}` : ''}`; const AidIcon = a.icon; return (
    <button key={a.key} type="button" data-aid={a.key} aria-pressed={on} aria-label={name} onClick={() => onDisplay(a.key, !on)} style={{ height: high }}
      className={cn('group/aid relative w-7 shrink-0 flex items-center justify-center rounded-md', on ? 'text-brand-700 dark:text-brand-300 bg-brand-50/60 dark:bg-gray-800 hover:bg-brand-50 dark:hover:bg-gray-700' : 'text-gray-400 dark:text-gray-500 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800')}>
      <AidIcon size={14} />
      <span aria-hidden className={cn('hidden [@media(hover:hover)]:group-hover/aid:block group-focus-visible/aid:block absolute', leftHand ? 'left-full ml-2' : 'right-full mr-2', 'px-2 py-1 rounded-md bg-gray-900 dark:bg-gray-100 text-white dark:text-gray-900 text-[11px] font-medium whitespace-nowrap pointer-events-none')}>{name}</span>
    </button>
  ); };
  return two
    ? <div className="grid grid-cols-2">{[...everyday, ...checks].map(aidBtn)}</div>
    : <>{everyday.map(aidBtn)}<span aria-hidden className="w-5 h-px my-0.5 bg-gray-200 dark:bg-gray-700" />{checks.map(aidBtn)}</>;
});
AidStrip.displayName = 'AidStrip';

/**
 * @param onEdit (fn: contours → contours | null, label, { pathOps? }) → void   edits the current glyph
 */
const ControlBar = ({ tool, tab, setTab, project, g, contours, pointSel, setPointSel, onEdit, picture = null, onPicture = () => {}, display, onDisplay, onPlaceImage, onTrace, tracing, stem, onTool, pen, pencil, eraser = null, lastLine = null, layer = null, onSketch = null, shape, rapid, strokes, phone = false, low = false, aids, onAids, axis, middle, onAxis, rulers, onUsual, onAgain, canAgain, onWays = null, leftHand = false, room = 800, readings = {}, docked = false, rowWide = 1000, rowSlot = null, toolSlot = null, onToolPanel = null, making = null, pageTurn = null, onLearn = null, extras = {} }) => {
  const t = useT();
  const toDisplay = useRef(onDisplay); useEffect(() => { toDisplay.current = onDisplay; });
  const setAid = useCallback((key, on) => toDisplay.current(key, on), []); // (the same one always, so that the strip rests while the view moves)
  // On a phone it is one row with what the tool needs most. What does not fit as a whole is not shown there (nothing ends in
  // half a word): "More" opens every option of the tool as a sheet at the foot of the canvas
  const [viewOpen, setViewOpen] = useState(false);
  useEffect(() => { if (!viewOpen) return undefined; const away = () => setViewOpen(false); const esc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); setViewOpen(false); } }; window.addEventListener('pointerdown', away); window.addEventListener('keydown', esc, true); return () => { window.removeEventListener('pointerdown', away); window.removeEventListener('keydown', esc, true); }; }, [viewOpen]);
  const rowRef = useRef(null); const oneRow = !docked; const fat = oneRow || TOUCH; // docked: the options are a strip over the canvas, the rest is the Tool tab of the right panel; else (a phone) one row in the same place, with a sheet
  const [more, setMore] = useState(false); const [sheetFor, setSheetFor] = useState(null); const all = oneRow && sheetFor === tool; const setAll = (on) => setSheetFor(on ? tool : null);
  const seeMore = () => {
    const el = rowRef.current; if (!el) return;
    let n = 0; const row = !all;
    [...el.children].flatMap(c => (c.hasAttribute('data-aids') ? [...c.children] : [c])).forEach((c) => { const cut = row && c.offsetLeft - el.offsetLeft + c.offsetWidth > el.clientWidth + 2; if (cut) n++; c.style.visibility = cut ? 'hidden' : ''; });
    setMore(row && n > 0);
  };
  useEffect(() => { const id = requestAnimationFrame(seeMore); return () => cancelAnimationFrame(id); }); // (once the row is laid out)
  useEffect(() => { if (!all) return undefined; const esc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); setSheetFor(null); } }; window.addEventListener('keydown', esc, true); return () => window.removeEventListener('keydown', esc, true); }, [all]);
  const [learning, setLearning] = useState(false);
  const [brushOpen, openBrush] = useState(null); const [aidsOpen, setAidsOpen] = useState(false);
  const keepPen = strokes?.keepPen && <label data-keep-pen className="flex items-center gap-1 text-[11px] text-gray-500 dark:text-gray-400 shrink-0" title={t('Sized strokes are painted again with the pen they had: the letter grows, its weight stays. Without it the strokes grow with the letter.')}><input type="checkbox" checked={tab.keepPen !== false} onChange={(e) => setTab({ keepPen: e.target.checked })} className="accent-brand-600" />{t(phone ? 'Keep the pen’s width' : 'Keep pen')}</label>;
  const keepDrawn = lastLine && <TextBtn icon={Undo2} data-keep-drawn onClick={lastLine.onKeep} title={t('The last line as your hand made it: nothing smoothed, straightened or tidied')}>{t('Keep as drawn')}</TextBtn>;
  // the layer in hand, where a letter has more than the one: what is drawn goes there
  const layerChip = layer && <button type="button" data-layer-chip onClick={layer.onOpen} title={t(layer.kind === 'sketch' ? 'What you draw goes into this sketch, not into the font. Click for the layers.' : 'What you draw goes into this layer. Click for the layers.')} className={cn('flex items-center gap-1 h-7 px-2 rounded-md text-[11px] font-medium shrink-0 max-w-[8rem]', layer.why ? 'bg-amber-100 text-amber-900 dark:bg-amber-900/50 dark:text-amber-100' : layer.kind === 'sketch' ? 'bg-brand-100 text-brand-700 dark:bg-brand-900/50 dark:text-brand-300' : 'bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-200')}>{layer.why ? <Lock size={12} className="shrink-0" /> : layer.pic || <Layers size={12} className="shrink-0" />}<span className="truncate">{layer.name}</span>{layer.pale < 100 && <span className="shrink-0 tabular-nums font-normal opacity-80" title={t('How strongly this layer shows')}>{layer.pale}%</span>}</button>;
  // what else only a held key would do
  const tick = (key, label, title) => <label data-tick={key} className="flex items-center gap-1 text-[11px] text-gray-600 dark:text-gray-300 shrink-0" title={title}><input type="checkbox" checked={!!tab[key]} onChange={(e) => setTab({ [key]: e.target.checked })} className="accent-brand-600" />{label}</label>;
  const fromMiddle = tick('fromMiddle', t('From the centre'), t('The drag begins at the middle of the shape, as with Alt held')); const smoothRapid = tick('rapidSmooth', t('Smooth points'), t('A click sets a smooth point, as with Alt held; Alt then sets a corner'));
  const squarer = (v, onChange) => <BarSlider data-squarer fat={fat || oneRow} label={t('Squarer')} name={t('Squarer round sides')} title={t('0: round as a circle. Higher: the round sides come nearer to the corners, as in a square letter')} min={0} max={100} value={v} says={v ? String(v) : t('Off')} onChange={onChange} />;
  const rapidRadius = <Num label={t('Corner radius')} value={tab.rapidRadius || 0} min={0} max={1000} onChange={v => setTab({ rapidRadius: v })} title={t('The corners between straight sides are rounded when the shape is closed')} />;
  // a sketch to draw into, and back: nothing of it goes into the font
  const intoSketch = onSketch && <label data-into-sketch className="flex items-center gap-1 text-[11px] text-gray-600 dark:text-gray-300 shrink-0" title={t('What you draw goes into a sketch layer: to look at and draw over, never in the font')}><input type="checkbox" checked={layer?.kind === 'sketch'} onChange={onSketch} className="accent-brand-600" />{t('Sketch')}</label>;
  const setBrushOpen = (v) => { if (docked) { onToolPanel?.(v === 'settings' ? 'nib' : 'brush'); return; } openBrush(v); setAidsOpen(false); setSheetFor(null); };
  const aidsHere = ['brush', 'pencil', 'eraser'].includes(tool);
  const aidsButton = !docked && aidsHere && aids && <AidsButton aids={aids} onAids={onAids} axis={axis} rulers={rulers.list.length} open={aidsOpen} phone={oneRow} onOpen={() => { openBrush(null); setSheetFor(null); setAidsOpen(o => !o); }} />;
  const glyphNames = useMemo(() => (brushOpen ? project.glyphs.filter(x => !x.removed && x.contours?.length).map(x => x.name) : []), [brushOpen, project.glyphs]);
  const shapeOf = useMemo(() => shapesOf(project), [project]);
  const drawnNames = useMemo(() => (docked && toolSlot ? project.glyphs.filter(x => !x.removed && x.contours?.length).map(x => x.name) : []), [docked, !toolSlot, project.glyphs]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!g) return null;
  const set = (patch) => setTab(patch);
  const { brush, size } = brushInHand(tab, project, g); const kit = kitNow({ project, g, tab, tool, brush, set, onTool, apply: onLearn, t }); const kitHere = kitTool(kit, tool); const again = tool === 'stroke' && strokes?.picked ? kitForStroke({ project, g, item: strokes.picked, onChange: strokes.onChange, t }) : null; const { most } = widthRange(project.upm);
  // (the Rotate and the Scale tool keep a place of their own: the numbers and the drag go about the same one)
  const turns = tool === 'rotate' || tool === 'scale'; const origin = turns ? aboutOf(tab) : tab.origin || 'bl'; const setOrigin = (v) => setTab(turns ? { turnAt: v } : { origin: v });
  const sel = pointSel.size ? pointSel : null;
  const box = sel ? boundsOfKeys(contours, sel) : null;
  const picked = sel ? pickedContours(sel) : [];
  const onePoint = sel && sel.size === 1 ? (() => { const [ci, pi] = parseKey([...sel][0]); const p = contours[ci]?.[pi]; return p ? { ci, pi, p } : null; })() : null;
  const keys = sel || new Set();
  const img = picture; // the picture layer in hand (layers.js)

  const moveTo = (axis, v) => {
    if (!box) return;
    const o = originOf(box, origin);
    const d = v - (axis === 'x' ? o.x : o.y);
    if (!d) return;
    onEdit(cs => transformPoints(cs, movingSet(cs, keys), makeMatrix(axis === 'x' ? { dx: d } : { dy: d })), t('Moved the selection'));
  };
  const sizeTo = (axis, v) => {
    if (!box || v <= 0) return;
    const now = axis === 'x' ? box.xMax - box.xMin : box.yMax - box.yMin;
    if (now < 1) return; // points in one line have no size to scale that way
    const k = v / now;
    const lock = tab.lockRatio !== false;
    const sx = axis === 'x' || lock ? k : 1; const sy = axis === 'y' || lock ? k : 1;
    const o = originOf(box, origin);
    const m = makeMatrix({ sx, sy, ox: o.x, oy: o.y }); onEdit(cs => transformPoints(cs, movingSet(cs, keys), m), t('Resized the selection'), { m });
  };
  const inPlace = turns ? origin : tab.origin || 'mc'; // (a turn and a flip leave the shape in its place, as in the menu of the canvas; they go about a point only once one was marked)
  const turn = (deg) => { if (!box || !deg) return; const o = originOf(box, inPlace); const m = makeMatrix({ rotate: deg, ox: o.x, oy: o.y }); onEdit(cs => transformPoints(cs, movingSet(cs, keys), m), t('Turned the selection'), { m, turn: deg }); };
  const slant = (deg) => { if (!box || !deg) return; const o = originOf(box, origin); onEdit(cs => transformPoints(cs, movingSet(cs, keys), makeMatrix({ skewX: deg, ox: o.x, oy: o.y })), t('Slanted the selection')); };
  const flip = (axis) => {
    if (!box) return;
    const o = originOf(box, inPlace);
    const m = makeMatrix(axis === 'x' ? { sx: -1, ox: o.x, oy: o.y } : { sy: -1, ox: o.x, oy: o.y });
    onEdit((cs) => { setPointSel(mirroredKeys(cs, keys, m)); return transformShapes(cs, movingSet(cs, keys), m); }, axis === 'x' ? t('Flipped across') : t('Flipped up and down'));
  };
  const pathfinder = (op, label) => {
    onEdit((cs) => {
      const next = combineContours(cs, picked.length ? picked : cs.map((_, i) => i), op);
      if (next) setPointSel(new Set());
      return next;
    }, label, { pathOps: true });
  };
  const align = (how) => {
    if (!sel) return;
    const { label, run } = alignChosen(project, g, contours, keys, how);
    onEdit(run, t(label));
  };

  // `left`: every option of the tool in one line (a phone's row and sheet). For the docked strip a tool may say what stands in it
  // (`main`, three to six things) and how the whole is parted into the folding groups of the Tool tab (`groups`)
  const tight = docked && rowWide < (toolSlot ? 760 : 840); const small = docked && fat && rowWide < 620; // (small: a tablet held upright, with the panel open)
  // a shape put down at a click, its size typed beforehand
  const byNumber = <>{tick('clickShape', t('A click sets one of this size'), t('A click puts the shape there, as wide and as high as these numbers say: its lower left corner at the click, or its middle with From the centre'))}{tab.clickShape && <span className="flex items-center gap-2"><Num label={t('W')} ariaLabel={t('Width')} value={tab.shapeW || 100} min={1} max={9999} onChange={v => set({ shapeW: v })} /><Num label={t('H')} ariaLabel={t('Height')} value={tab.shapeH || 100} min={1} max={9999} onChange={v => set({ shapeH: v })} /></span>}</>;
  let left = null; let main = null; let groups = null; const show = docked && !!toolSlot; // (the groups are made only while the Tool tab is open)
  const wrap = (x) => <div className="flex flex-wrap items-center gap-x-2 gap-y-2">{x}</div>; const list = (x) => <div className="space-y-2">{x}</div>;
  const aidGroups = show && aids && rulers ? <AidsParts panels tool={tool} aids={aids} onAids={onAids} axis={axis} middle={() => middle} onAxis={onAxis} rulers={rulers.list.length} lays={rulers.lay} onLay={rulers.onLay} onRulerTool={() => onTool('ruler')} onUsual={onUsual} onAgain={onAgain} canAgain={canAgain} /> : null;
  const check = (on, onChange, label, title, data = {}) => <Tick {...data} on={on} onChange={onChange} label={label} title={title} />;
  const evenNeat = aids && <>{check(!!aids.even, even => onAids({ even }), t('Keep curves even'), t('After each change by hand the curve bends alike on both sides of a smooth point'), { 'data-aid-even': '' })}{check(!!aids.neat, neat => onAids({ neat }), t('Keep the outline tidy'), t('After each change by hand needless points and tiny stretches go, and extremes get points; one Undo takes back both'), { 'data-aid-neat': '' })}</>;
  // the settings of the smaller tools (ToolMore.jsx): some in the row, the rest in the Tool tab, or in the sheet of a phone
  const extra = toolMore({ tool, tab, set, t, more: extras, narrow: oneRow, sheet: all, fat: fat || oneRow, chosen: !!box, where: <div className="flex items-center gap-3"><OriginPicker big value={origin} onChange={setOrigin} /><span className="text-[11px] leading-snug text-gray-600 dark:text-gray-300">{t('The place marked on the canvas stays where it is.')}</span></div> });
  const extraGroups = extra?.groups.length ? <MoreGroups list={extra.groups} panels={docked} wrap={docked ? wrap : null} /> : null; const under = !docked && extraGroups;
  if (['select', 'points', 'rotate', 'scale'].includes(tool) && onePoint && onePoint.p.on) {
    left = (
      <>
        <span className="text-[11px] font-semibold text-gray-700 dark:text-gray-200 shrink-0">{t('Point')}</span>
        <Num label="X" value={onePoint.p.x} onChange={v => onEdit(cs => transformPoints(cs, movingSet(cs, keys), makeMatrix({ dx: v - onePoint.p.x })), t('Moved a point'))} />
        <Num label="Y" value={onePoint.p.y} onChange={v => onEdit(cs => transformPoints(cs, movingSet(cs, keys), makeMatrix({ dy: v - onePoint.p.y })), t('Moved a point'))} />
        <Sep />
        <div className="flex bg-gray-100 dark:bg-gray-800 p-0.5 rounded-md shrink-0">
          {[[false, 'Corner'], [true, 'Smooth']].map(([sm, label]) => (
            <button key={label} type="button" aria-pressed={!!onePoint.p.smooth === sm} onClick={() => onEdit(cs => setPointType(cs, keys, sm), sm ? t('Made a smooth point') : t('Made a corner'))}
              className={cn('px-2 py-0.5 rounded text-[11px]', !!onePoint.p.smooth === sm ? 'bg-white dark:bg-gray-950 shadow-sm text-brand-700 dark:text-brand-300' : 'text-gray-500 dark:text-gray-400')}>{t(label)}</button>
          ))}
        </div>
      </>
    );
    if (show) groups = <>{evenNeat && <Panel id="tool-keep-so" title="After each change">{list(evenNeat)}</Panel>}</>;
  } else if (['select', 'points', 'rotate', 'scale'].includes(tool) && box) {
    const w = box.xMax - box.xMin; const h = box.yMax - box.yMin; const o = originOf(box, origin);
    left = (
      <>
        <Num label="X" value={o.x} onChange={v => moveTo('x', v)} />
        <Num label="Y" value={o.y} onChange={v => moveTo('y', v)} />
        <Num label="W" value={w} min={1} refuse={v => v < 1} onChange={v => sizeTo('x', v)} />
        <IconBtn icon={tab.lockRatio === false ? Link2Off : Link2} label={tab.lockRatio === false ? 'Keep proportions: off' : 'Keep proportions: on'} active={tab.lockRatio !== false} onClick={() => set({ lockRatio: tab.lockRatio === false })} className="w-6 h-6" size={13} />
        <Num label="H" value={h} min={1} refuse={v => v < 1} onChange={v => sizeTo('y', v)} />
        {keepPen || <Sep />}
        <Num label="↻" ariaLabel={t('Turn by degrees (anticlockwise)')} value={0} relative round={false} onChange={turn} title={t('Turn by degrees (anticlockwise)')} suffix="°" />
        <Num label="⫽" ariaLabel={t('Slant by degrees')} value={0} relative round={false} onChange={slant} title={t('Slant by degrees')} suffix="°" />
        <IconBtn icon={FlipHorizontal2} label="Flip across" onClick={() => flip('x')} className="w-7 h-7" size={15} />
        <IconBtn icon={FlipVertical2} label="Flip up and down" onClick={() => flip('y')} className="w-7 h-7" size={15} />
        <Sep />
        <IconBtn icon={AlignHorizontalJustifyStart} label="Align left" onClick={() => align('left')} className="w-7 h-7" size={15} />
        <IconBtn icon={AlignHorizontalJustifyCenter} label="Align centres across" onClick={() => align('hcentre')} className="w-7 h-7" size={15} />
        <IconBtn icon={AlignHorizontalJustifyEnd} label="Align right" onClick={() => align('right')} className="w-7 h-7" size={15} />
        <IconBtn icon={AlignVerticalJustifyStart} label="Align top" onClick={() => align('top')} className="w-7 h-7" size={15} />
        <IconBtn icon={AlignVerticalJustifyCenter} label="Align middles" onClick={() => align('vcentre')} className="w-7 h-7" size={15} />
        <IconBtn icon={AlignVerticalJustifyEnd} label="Align bottom" onClick={() => align('bottom')} className="w-7 h-7" size={15} />
        {picked.length >= 3 && <>
          <IconBtn icon={AlignHorizontalDistributeCenter} label="Equal gaps across" onClick={() => onEdit(cs => distributeShapes(cs, keysOfContours(cs, picked), 'x'), t('Spread shapes evenly'))} className="w-7 h-7" size={15} />
          <IconBtn icon={AlignVerticalDistributeCenter} label="Equal gaps up and down" onClick={() => onEdit(cs => distributeShapes(cs, keysOfContours(cs, picked), 'y'), t('Spread shapes evenly'))} className="w-7 h-7" size={15} />
        </>}
        <Sep />
        <IconBtn icon={SquaresUnite} label="Join shapes (union)" onClick={() => pathfinder('union', t('Joined shapes'))} className="w-7 h-7" size={15} />
        <IconBtn icon={SquaresSubtract} label="Cut the front shape out (subtract)" disabled={picked.length < 2} onClick={() => pathfinder('difference', t('Cut a shape out'))} className="w-7 h-7" size={15} />
        <IconBtn icon={SquaresIntersect} label="Keep where they overlap (intersect)" disabled={picked.length < 2} onClick={() => pathfinder('intersect', t('Kept the overlap'))} className="w-7 h-7" size={15} />
        <IconBtn icon={SquaresExclude} label="Keep where they don’t overlap (exclude)" disabled={picked.length < 2} onClick={() => pathfinder('xor', t('Kept what doesn’t overlap'))} className="w-7 h-7" size={15} />
        {turns && <><Sep />{extra?.row}{under}</>}
        {all && <OriginPicker value={origin} onChange={setOrigin} />}
      </>
    );
    if (docked) main = <>
        <Num label="X" value={o.x} onChange={v => moveTo('x', v)} />
        <Num label="Y" value={o.y} onChange={v => moveTo('y', v)} />
        <Num label="W" value={w} min={1} refuse={v => v < 1} onChange={v => sizeTo('x', v)} />
        <IconBtn icon={tab.lockRatio === false ? Link2Off : Link2} label={tab.lockRatio === false ? 'Keep proportions: off' : 'Keep proportions: on'} active={tab.lockRatio !== false} onClick={() => set({ lockRatio: tab.lockRatio === false })} className="w-6 h-6" size={13} />
        <Num label="H" value={h} min={1} refuse={v => v < 1} onChange={v => sizeTo('y', v)} />
        <Sep />
        <Num label="↻" ariaLabel={t('Turn by degrees (anticlockwise)')} value={0} relative round={false} onChange={turn} title={t('Turn by degrees (anticlockwise)')} suffix="°" />
        <Num label="⫽" ariaLabel={t('Slant by degrees')} value={0} relative round={false} onChange={slant} title={t('Slant by degrees')} suffix="°" />
        {!tight && <>
        <IconBtn icon={FlipHorizontal2} label="Flip across" onClick={() => flip('x')} className="w-7 h-7" size={15} />
        <IconBtn icon={FlipVertical2} label="Flip up and down" onClick={() => flip('y')} className="w-7 h-7" size={15} /></>}
      </>;
    if (show) groups = <>
      <Panel id="tool-size" title="Moved and sized from"><div className="flex items-center gap-3"><OriginPicker big value={origin} onChange={setOrigin} /><span className="text-[11px] leading-snug text-gray-600 dark:text-gray-300">{t('The point X and Y are read at, and that stays in place when you size or turn. A flip stays in place too, until you mark a point here.')}</span></div>{keepPen && <div className="mt-2">{keepPen}</div>}
        {tight && <div className="mt-2">{wrap(<><IconBtn icon={FlipHorizontal2} label="Flip across" onClick={() => flip('x')} className="w-8 h-8" size={15} /><IconBtn icon={FlipVertical2} label="Flip up and down" onClick={() => flip('y')} className="w-8 h-8" size={15} /></>)}</div>}</Panel>
      <Panel id="tool-align" title="Align">{wrap(<>
        <IconBtn icon={AlignHorizontalJustifyStart} label="Align left" onClick={() => align('left')} className="w-7 h-7" size={15} />
        <IconBtn icon={AlignHorizontalJustifyCenter} label="Align centres across" onClick={() => align('hcentre')} className="w-7 h-7" size={15} />
        <IconBtn icon={AlignHorizontalJustifyEnd} label="Align right" onClick={() => align('right')} className="w-7 h-7" size={15} />
        <IconBtn icon={AlignVerticalJustifyStart} label="Align top" onClick={() => align('top')} className="w-7 h-7" size={15} />
        <IconBtn icon={AlignVerticalJustifyCenter} label="Align middles" onClick={() => align('vcentre')} className="w-7 h-7" size={15} />
        <IconBtn icon={AlignVerticalJustifyEnd} label="Align bottom" onClick={() => align('bottom')} className="w-7 h-7" size={15} />
        {picked.length >= 3 && <>
          <IconBtn icon={AlignHorizontalDistributeCenter} label="Equal gaps across" onClick={() => onEdit(cs => distributeShapes(cs, keysOfContours(cs, picked), 'x'), t('Spread shapes evenly'))} className="w-7 h-7" size={15} />
          <IconBtn icon={AlignVerticalDistributeCenter} label="Equal gaps up and down" onClick={() => onEdit(cs => distributeShapes(cs, keysOfContours(cs, picked), 'y'), t('Spread shapes evenly'))} className="w-7 h-7" size={15} />
        </>}
      </>)}</Panel>
      <Panel id="tool-combine" title="Combine shapes">{wrap(<>
        <IconBtn icon={SquaresUnite} label="Join shapes (union)" onClick={() => pathfinder('union', t('Joined shapes'))} className="w-7 h-7" size={15} />
        <IconBtn icon={SquaresSubtract} label="Cut the front shape out (subtract)" disabled={picked.length < 2} onClick={() => pathfinder('difference', t('Cut a shape out'))} className="w-7 h-7" size={15} />
        <IconBtn icon={SquaresIntersect} label="Keep where they overlap (intersect)" disabled={picked.length < 2} onClick={() => pathfinder('intersect', t('Kept the overlap'))} className="w-7 h-7" size={15} />
        <IconBtn icon={SquaresExclude} label="Keep where they don’t overlap (exclude)" disabled={picked.length < 2} onClick={() => pathfinder('xor', t('Kept what doesn’t overlap'))} className="w-7 h-7" size={15} />
      </>)}</Panel>
      {turns && extra?.row && <Panel id="tool-turn" title="Turn">{wrap(extra.row)}</Panel>}{turns && extraGroups}
      {tool === 'points' && evenNeat && <Panel id="tool-keep-so" title="After each change">{list(evenNeat)}</Panel>}
    </>;
  } else if (tool === 'stem') {
    left = (
      <>
        {stem?.pick ? <Num label={t('Thickness')} value={Math.round(stem.pick.width)} min={1} max={2000} onChange={stem.onWidth} /> : <Hint>{t('Click a stroke to change its thickness or move it.')}</Hint>}
        {stem?.pick && stem.usual.length > 0 && <><span className="text-[11px] text-gray-500 dark:text-gray-400 shrink-0">{t('Used in the font')}</span>{stem.usual.map(q => <button key={q.w} type="button" onClick={() => stem.onWidth(q.w)} title={t(q.n === 1 ? 'In 1 glyph' : 'In {n} glyphs', { n: q.n })} className={cn('h-6 px-2 rounded-full border text-[11px] tabular-nums shrink-0', Math.abs(q.w - stem.pick.width) < 0.6 ? 'bg-brand-600 border-brand-600 text-onpress' : 'border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:border-brand-400')}>{q.w}</button>)}</>}
        <label className="flex items-center gap-1 text-[11px] text-gray-500 dark:text-gray-400 shrink-0" title={t('The width of the letter follows, so the white beside it stays')}><input type="checkbox" checked={tab.stemKeep !== false} onChange={(e) => set({ stemKeep: e.target.checked })} className="accent-brand-600" />{t('Keep the space beside it')}</label>
        {under}
      </>
    );
    if (show) groups = extraGroups;
  } else if (tool === 'pen') {
    // the way of the pen stands first and stays in sight while a shape is drawn; what ends the shape stands by the shape itself (PenBits.jsx)
    left = (
      <>
        <PenModes mode={pen.mode} onMode={pen.onMode} />
        {pen.drawing
          ? <><Sep /><span data-pen-count className="text-[11px] tabular-nums text-gray-500 dark:text-gray-400 shrink-0" title={t(pen.easy ? 'Drag a point to move it · click the curve for one more point · double-click a point: corner or smooth · Backspace: one point back' : 'Alt: bend one side only · Space: move the point · Backspace: one point back')}>{t(pen.points === 1 ? '1 point' : '{n} points', { n: pen.points })}</span></>
          : pen.canGoOn && <TextBtn icon={Pencil} onClick={pen.onGoOn} title={t('Take up the last shape where the pen left it')}>{t('Go on with the last shape')}</TextBtn>}
      </>
    );
    if (show && !pen.drawing && pen.canGoOn) groups = <Panel id="tool-pen" title="The last shape"><TextBtn icon={Pencil} onClick={pen.onGoOn} className="-ml-2" title={t('Take up the last shape where the pen left it')}>{t('Go on with the last shape')}</TextBtn></Panel>;
  }
  else if (tool === 'rapid') left = rapid?.points ? <Drawing more={smoothRapid} phone={phone} n={rapid.points} {...rapid} hint={phone ? 'Tap: corner · Tap the same point again: smooth' : 'Click: corner · Alt-click: smooth point'} /> : <>{smoothRapid}{rapidRadius}<Hint>{t(phone ? 'Tap corners; a second tap on a point makes it smooth.' : 'Click corners, Alt-click smooth points; the curves are worked out for you.')}</Hint></>;
  else if (tool === 'ruler') { left = rulers && <RulerBar key={rulers.pick || 'none'} {...rulers} upm={project.upm} aids={aids} onAids={onAids} phone={oneRow} />; if (docked && rulers) main = <RulerBar key={`b${rulers.pick || 'none'}`} brief {...rulers} upm={project.upm} aids={aids} onAids={onAids} />; if (show && rulers?.pick) groups = <Panel id="tool-ruler" title="The ruler in hand">{wrap(<RulerBar key={`r${rulers.pick}`} rest {...rulers} upm={project.upm} aids={aids} onAids={onAids} />)}</Panel>; }
  else if (tool === 'pencil') {
    const line = tab.pencilWay === 'line';
    left = (
      <>
        <BarSlider fat={fat} long label={t('Smooth')} says={t('True to hand')} spoken={String(tab.pencilTrue ?? 45)} name={t('Smooth or true to the hand')} title={t('How the hand’s line is fitted. Move it after a stroke: the last line is fitted again as you go.')} step={5} value={tab.pencilTrue ?? 45} data-pencil-true onChange={pencil.onTrue} onEnd={pencil.onTrueEnd} />
        {pencil.last && <span data-pencil-count className="text-[11px] tabular-nums text-gray-500 dark:text-gray-400 shrink-0" aria-live="polite">{t(pencil.last.nodes === 1 ? '1 point' : '{n} points', { n: pencil.last.nodes })}</span>}
        <Sep />
        <Choice label="What the pencil makes" value={line ? 'line' : 'shape'} onChange={v => set({ pencilWay: v })} options={[['shape', 'Shape', 'A closed shape, filled: the ends are joined'], ['line', 'Line', 'A line with the brush’s width; it closes when its ends meet']]} />
        <label className="flex items-center gap-1 text-[11px] text-gray-500 dark:text-gray-400 shrink-0" title={t('Rest the hand a moment while drawing: a corner is set there')}><input type="checkbox" checked={tab.pencilPause !== false} onChange={(e) => set({ pencilPause: e.target.checked })} className="accent-brand-600" />{t('A pause makes a corner')}</label>
        <label className="flex items-center gap-1 text-[11px] text-gray-500 dark:text-gray-400 shrink-0" title={t('A finger, a mouse and a slow hand shake more: their lines are smoothed more')}><input type="checkbox" checked={tab.pencilFollow !== false} onChange={(e) => set({ pencilFollow: e.target.checked })} className="accent-brand-600" />{t('Follow my hand')}</label>
        {intoSketch}
        {aidsButton}
        {keepDrawn}
        <Hint>{t('Shift: a straight stretch · begin and end on an outline: that piece is drawn anew')}</Hint>
      </>
    );
    if (docked) {
      const ways = <Choice label="What the pencil makes" value={line ? 'line' : 'shape'} onChange={v => set({ pencilWay: v })} options={[['shape', 'Shape', 'A closed shape, filled: the ends are joined'], ['line', 'Line', 'A line with the brush’s width; it closes when its ends meet']]} />;
      const fit = <BarSlider fat={fat} long label={t('Smooth')} says={t('True to hand')} spoken={String(tab.pencilTrue ?? 45)} name={t('Smooth or true to the hand')} title={t('How the hand’s line is fitted. Move it after a stroke: the last line is fitted again as you go.')} step={5} value={tab.pencilTrue ?? 45} data-pencil-true onChange={pencil.onTrue} onEnd={pencil.onTrueEnd} />;
      main = <>{layerChip}{ways}<Sep />{fit}{pencil.last && <span data-pencil-count className="text-[11px] tabular-nums text-gray-500 dark:text-gray-400 shrink-0" aria-live="polite">{t(pencil.last.nodes === 1 ? '1 point' : '{n} points', { n: pencil.last.nodes })}</span>}{keepDrawn}</>;
      if (show) groups = <><Panel id="tool-pencil" title="Your hand">{list(<>{check(tab.pencilPause !== false, v => set({ pencilPause: v }), t('A pause makes a corner'), t('Rest the hand a moment while drawing: a corner is set there'))}{check(tab.pencilFollow !== false, v => set({ pencilFollow: v }), t('Follow my hand'), t('A finger, a mouse and a slow hand shake more: their lines are smoothed more'))}{onSketch && check(layer?.kind === 'sketch', onSketch, t('Draw into a sketch'), t('What you draw goes into a sketch layer: to look at and draw over, never in the font'), { 'data-into-sketch': '' })}</>)}</Panel>{aidGroups}</>;
    }
  }
  else if (tool === 'brush') {
    left = (
      <>
        <BrushButtons brush={brush} shapeOf={shapeOf} open={brushOpen} onOpen={setBrushOpen} slim={oneRow} />
        {!oneRow && <Num label={t('Width')} value={size} min={2} max={most} onChange={v => set({ brush: v })} />}
        <WidthSlider fat={fat} value={size} upm={project.upm} name={t('Brush width')} title={t('Thinner or thicker: [ and ]')} onChange={v => set({ brush: v })} />
        {keepDrawn /* (it means the line just drawn: never behind More) */}
        {aidsButton}
        <BarSlider fat={fat} label={t('Steady')} min={0} max={10} value={tab.brushSteady ?? 3} says={t(steadyWord(tab.brushSteady ?? 3))} spoken={`${tab.brushSteady ?? 3}: ${t(steadyWord(tab.brushSteady ?? 3))}`} wide="w-16" data-steady onChange={v => set({ brushSteady: v })} title={t('How much of the hand’s shake is taken out')} />
        {(!aids || aids.tidy === 'off') && <label className="flex items-center gap-1 text-[11px] text-gray-500 dark:text-gray-400 shrink-0" title={t('A stroke that is almost straight becomes straight, and a level one meets the font’s lines')}><input type="checkbox" checked={tab.brushStraight !== false} onChange={(e) => set({ brushStraight: e.target.checked })} className="accent-brand-600" />{t(oneRow ? 'Straighten shaky lines' : 'Straighten')}</label>}
        <label data-brush-snap className="flex items-center gap-1 text-[11px] text-gray-500 dark:text-gray-400 shrink-0" title={t('A stroke that ends near another one is carried onto it. One that begins on the end of a stroke of the same brush and width goes on with it.')}><input type="checkbox" checked={!!tab.brushSnap} onChange={(e) => set({ brushSnap: e.target.checked })} className="accent-brand-600" />{t(oneRow ? 'Snap ends to strokes' : 'Snap ends')}</label>
        <label data-brush-add className="flex items-center gap-1 text-[11px] text-gray-500 dark:text-gray-400 shrink-0" title={t('A stroke joins the shape it touches, so painting builds one shape instead of separate strokes')}><input type="checkbox" checked={!!tab.brushAdd} onChange={(e) => set({ brushAdd: e.target.checked })} className="accent-brand-600" />{t('Paint to add')}</label>
        {intoSketch}
        {onLearn && <TextBtn icon={GraduationCap} data-learn-open onClick={() => setLearning(true)} title={t('Slant, weight and heights of the font, read from what you drew')}>{t('Learn from my letters…')}</TextBtn>}
        {strokes?.last && <LastStrokeToo on={tab.brushLast} short={!oneRow} onChange={v => set({ brushLast: v })} />}
        {strokes?.last && <TextBtn icon={MoveHorizontal} onClick={strokes.onAdjust} title={t('Change the last stroke: its widths along the line, its bends, its brush')}><span className={oneRow ? undefined : 'sr-only'}>{t('Adjust the stroke')}</span><span aria-hidden className={oneRow ? 'hidden' : undefined}>{t('Adjust')}</span></TextBtn>}
        {strokes?.joined && <TextBtn icon={Undo2} data-part-strokes onClick={strokes.onPart} title={t('The joined strokes stand by themselves again')}>{t('Take apart')}</TextBtn>}
        {contours.length > 1 && <button type="button" data-join-strokes onClick={() => (strokes?.joinable ? strokes.onJoin() : onEdit(cs => removeOverlaps(cs), t('Joined the strokes'), { pathOps: true, moved: true }))} title={t('Overlapping strokes become one shape. The Stroke tool still changes each of them, and Take apart undoes it.')} className="flex items-center gap-1 h-7 px-2 rounded-md text-[11px] font-medium text-brand-700 dark:text-brand-300 hover:bg-brand-50 dark:hover:bg-gray-800 shrink-0"><SquaresUnite size={13} /> {t('Join strokes')}</button>}
      </>
    );
    if (docked) {
      const steady = <BarSlider fat={fat} label={t('Steady')} min={0} max={10} value={tab.brushSteady ?? 3} says={t(steadyWord(tab.brushSteady ?? 3))} spoken={`${tab.brushSteady ?? 3}: ${t(steadyWord(tab.brushSteady ?? 3))}`} wide="w-14" data-steady onChange={v => set({ brushSteady: v })} title={t('How much of the hand’s shake is taken out')} />;
      const steadyShort = <BarSlider fat={fat} label={t('Steady')} min={0} max={10} value={tab.brushSteady ?? 3} says={fat ? t(steadyWord(tab.brushSteady ?? 3)) : ''} spoken={`${tab.brushSteady ?? 3}: ${t(steadyWord(tab.brushSteady ?? 3))}`} wide="w-16" data-steady-row onChange={v => set({ brushSteady: v })} title={`${t('How much of the hand’s shake is taken out')}: ${t(steadyWord(tab.brushSteady ?? 3))}`} />;
      const adjust = strokes?.last && <TextBtn icon={MoveHorizontal} data-adjust onClick={strokes.onAdjust} title={t('Change the last stroke: its widths along the line, its bends, its brush')}>{t('Adjust the stroke')}</TextBtn>;
      main = <>{layerChip}<BrushButtons roomy={false} slim={small} brush={brush} shapeOf={shapeOf} open={null} onOpen={setBrushOpen} />{!small && <Num label={t('Width')} value={size} min={2} max={most} onChange={v => set({ brush: v })} />}{(!tight || small) && <WidthSlider fat={fat} wide="w-20" value={size} upm={project.upm} name={t('Brush width')} title={t('Thinner or thicker: [ and ]')} onChange={v => set({ brush: v })} />}{!small && steadyShort}{keepDrawn}{adjust}</>;
      if (show) groups = <>
        <BrushGroups brush={brush} shapeOf={shapeOf} glyphNames={drawnNames} script={penScript(project.design?.settings?.scripts)} size={size} upm={project.upm} onChange={(b) => { set({ brushTip: b }); rememberBrush(b, size, project.upm); }} onAllJoins={strokes?.onAllJoins} project={project} gid={strokes?.gid} onUpdate={strokes?.onUpdate} />
        <Panel id="tool-hand" title="Your hand">{list(<>{onLearn && <TextBtn icon={GraduationCap} data-learn-open className="-ml-2" onClick={() => setLearning(true)} title={t('Slant, weight and heights of the font, read from what you drew')}>{t('Learn from my letters…')}</TextBtn>}{aids && check(isRaw(aids, tab), (on) => { const p = setRaw(on, aids, tab); onAids(p.aids); set(p.tab); }, t('Leave my lines as I draw them'), t('One switch for all of it: no steadying, straightening, tidying or corners at a pause. Switched off, your own settings come back.'), { 'data-raw-hand': '' })}{small && steady}{aids?.tidy === 'off' && check(tab.brushStraight !== false, v => set({ brushStraight: v }), t('Straighten shaky lines'), t('A stroke that is almost straight becomes straight, and a level one meets the font’s lines'))}{aids && check(aids.pause !== false, pause => onAids({ pause }), t('A pause makes a corner'), t('Rest a moment while drawing: a dot says when a corner was set'))}{aids && check(aids.follow !== false, follow => onAids({ follow }), t('Steady a slow hand more'), t('A finger, a mouse and a slow hand shake more: their lines are smoothed more'))}</>)}</Panel>
        <Panel id="tool-goes" title="Where a stroke goes">{list(<>{check(!!tab.brushSnap, v => set({ brushSnap: v }), t('Snap ends to strokes'), t('A stroke that ends near another one is carried onto it. One that begins on the end of a stroke of the same brush and width goes on with it.'), { 'data-brush-snap': '' })}{check(!!tab.brushAdd, v => set({ brushAdd: v }), t('Paint to add'), t('A stroke joins the shape it touches, so painting builds one shape instead of separate strokes'), { 'data-brush-add': '' })}{onSketch && check(layer?.kind === 'sketch', onSketch, t('Draw into a sketch'), t('What you draw goes into a sketch layer: to look at and draw over, never in the font'), { 'data-into-sketch': '' })}{strokes?.last && check(!!tab.brushLast, v => set({ brushLast: v }), t('Change the last stroke too'), t('The width, the steadiness and the brush you set here change the stroke you painted last, too'), { 'data-last-too': '' })}<div className="flex flex-wrap gap-1 -ml-2">{adjust}{strokes?.joined && <TextBtn icon={Undo2} data-part-strokes onClick={strokes.onPart} title={t('The joined strokes stand by themselves again')}>{t('Take apart')}</TextBtn>}{contours.length > 1 && <TextBtn icon={SquaresUnite} data-join-strokes onClick={() => (strokes?.joinable ? strokes.onJoin() : onEdit(cs => removeOverlaps(cs), t('Joined the strokes'), { pathOps: true, moved: true }))} title={t('Overlapping strokes become one shape. The Stroke tool still changes each of them, and Take apart undoes it.')}>{t('Join strokes')}</TextBtn>}</div></>)}</Panel>
        {aidGroups}
      </>;
    }
  } else if (tool === 'stroke') {
    const it = strokes?.picked; const doing = tab.strokeDo === 'thick' || tab.strokeDo === 'thin' ? tab.strokeDo : 'bend';
    const what = <Choice label="What a drag on a stroke does" value={doing} onChange={v => set({ strokeDo: v })} options={[['bend', 'Bend', 'Drag a stroke to move it, a dot to bend it'], ['thick', 'Thicken', 'Rub along a stroke to make it thicker there. Hold Alt to make it thinner.'], ['thin', 'Thin', 'Rub along a stroke to make it thinner there. Hold Alt to make it thicker.']]} />;
    const showWhat = it && strokes.handles && <div data-stroke-show className="flex items-center gap-2 text-[11px] text-gray-500 dark:text-gray-400">{t('Show')}<Choice label="What stands on the stroke" value={tab.strokeShow || 'both'} onChange={v => set({ strokeShow: v })} options={[['both', 'Both'], ['dots', 'Dots', 'Only the dots that bend the stroke'], ['nib', 'Nib', 'Only the bars that make it thicker or thinner']]} /></div>;
    const dotNibs = it && strokes.node && <div role="group" aria-label={t('The nib at this dot')} className="flex flex-wrap gap-1 -ml-2">{DOT_NIBS.map(([id, name, about]) => <TextBtn key={id} data-dot-nib={id} onClick={() => strokes.onDotNib(id)} title={t(about)}>{t(name)}</TextBtn>)}</div>;
    left = it ? (
      <>
        {what}
        <WakeStrokes count={strokes.asleep} onWake={strokes.onWake} />
        <BrushButtons brush={it.brush} shapeOf={shapeOf} open={brushOpen} onOpen={setBrushOpen} slim={oneRow} />
        {!oneRow && <Num label={t('Width')} value={it.size} min={2} max={Math.max(most, it.size)} onChange={v => strokes.onChange({ size: v })} />}
        {widthSpan(it).mixed && <span data-width-span className="text-[11px] tabular-nums text-gray-500 dark:text-gray-400 shrink-0" title={t('The stroke’s thinnest and thickest place: its width was set by hand along the line')}>{widthSpan(it).text}</span>}
        <WidthSlider fat={fat} value={it.size} upm={project.upm} name={t('Stroke width')} onChange={v => strokes.onChange({ size: v })} />
        <SmoothSlider item={it} items={strokes.list} upm={project.upm} all={!!tab.smoothAll} onAll={v => set({ smoothAll: v })} onChange={strokes.onSmooth} className={strokes.node && !oneRow ? 'hidden' /* (a dot in hand: its own fields stand here, and the bar stays low) */ : undefined} />
        <span data-stroke-ends role="group" aria-label={t('Ends')} className={cn('flex items-center shrink-0', strokes.node && !oneRow && '!hidden')}>
          <span className="text-[11px] text-gray-500 dark:text-gray-400 shrink-0 mr-1">{t('Ends')}</span>
          {TAPERS.map(p => <button key={p.id} type="button" data-taper={p.id} aria-pressed={taperOf(it.brush) === p.id} title={t(p.about)} onClick={() => strokes.onChange({ brush: taperedBrush(it.brush, p.id) })} className={cn('h-7 max-md:h-10 px-1.5 rounded-md text-[11px] font-medium shrink-0 whitespace-nowrap', taperOf(it.brush) === p.id ? 'bg-brand-600 text-onpress' : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800')}>{t(p.name)}</button>)}
        </span>
        {!docked && dotNibs}{!docked && showWhat}
        {strokes.handles && !strokes.node && tick('oneSide', t('One side'), t('A bar’s end moves its own side only, as with Alt held'))}
        {strokes.node && <span data-stroke-node role="group" aria-label={t('At the chosen dot')} className="-order-1 flex items-center gap-1.5 shrink-0 max-md:shrink max-md:min-w-0 max-md:flex-wrap pl-1.5 border-l border-gray-200 dark:border-gray-700"><span className="text-[11px] font-medium text-gray-600 dark:text-gray-300">{t('At this dot')}</span>
          <Num label={t('Width')} value={strokes.node.size} min={1} max={most} onChange={v => strokes.onNode({ size: v })} />
          <Num label="∠" ariaLabel={t('Angle of the nib here')} title={t('Angle of the nib here')} suffix="°" value={strokes.node.angle} min={-180} max={360} onChange={v => strokes.onNode({ angle: v })} />
          <Num label={t('Nib thickness')} suffix="%" value={strokes.node.thinness * 100} min={2} max={100} onChange={v => strokes.onNode({ thinness: v / 100 })} /></span>}
        {strokes.widths > 0 && <TextBtn icon={Undo2} onClick={strokes.onEven} title={t('Take away the widths set by hand along this stroke')}>{t('Even width')}</TextBtn>}
        <Sep />
        <span className="flex items-center gap-1.5 shrink-0">{/* (one group: they go to the next row together) */}
          <span className="text-[11px] text-gray-500 dark:text-gray-400 shrink-0">{t('Same for')}</span>
          <TextBtn onClick={() => strokes.onSpread('glyph')} disabled={strokes.here < 2} title={t('Give all {n} strokes of this letter the same brush and width', { n: strokes.here })}>{t('Letter')}{strokes.here > 1 && <span data-count="letter" className="tabular-nums font-normal">{strokes.here}</span>}</TextBtn>
          <TextBtn onClick={() => strokes.onSpread('font')} title={t('Give all {n} strokes in {m} letters the same brush and width', { n: strokes.inFont?.strokes || 0, m: strokes.inFont?.letters || 0 })}>{t('Font')}<span data-count="font" className="tabular-nums font-normal">{strokes.inFont?.strokes || 0}</span></TextBtn>
        </span>
        <TextBtn icon={Pencil} data-redo onClick={strokes.onRedo} title={t('Your next line with the brush takes this stroke’s place, with its brush and width')}>{t('Draw it again')}</TextBtn>
        <IconBtn icon={Trash2} label="Remove the stroke" keys="Delete" onClick={strokes.onRemove} className="w-7 h-7" size={14} />
        {strokes.handles && !strokes.node && <Hint>{t('Drag a dot on the line to bend it, a bar’s end to make it thicker or thinner there.')}</Hint>}
      </>
    ) : !strokes?.here && !strokes?.asleep && oneRow ? <span className="flex-1 min-w-0 text-[11px] leading-tight text-gray-600 dark:text-gray-300">{t('Nothing here to bend yet. What the Brush paints can be bent and widened with this tool.')}</span> : <>{strokes?.here ? what : null}{strokes?.here > 1 && !show && <SmoothSlider item={null} items={strokes.list} upm={project.upm} all onChange={strokes.onSmooth} />}<WakeStrokes count={strokes?.asleep} onWake={strokes?.onWake} /><Hint>{strokes?.here ? t(doing === 'bend' ? 'Click a stroke to bend it, or to change its width or brush.' : doing === 'thick' ? 'Rub along a stroke to make it thicker there. Hold Alt to make it thinner.' : 'Rub along a stroke to make it thinner there. Hold Alt to make it thicker.') : t('No live strokes in this letter. Paint with the Brush: strokes stay live until their outline is changed by hand.')}</Hint></>;
    if (show && !it && strokes?.here > 1) groups = <Panel id="tool-all-strokes" title="Every stroke of this letter">{list(<SmoothSlider item={null} items={strokes.list} upm={project.upm} all onChange={strokes.onSmooth} />)}</Panel>;
    if (docked && it) {
      const bin = <IconBtn icon={Trash2} label="Remove the stroke" keys="Delete" onClick={strokes.onRemove} className="w-7 h-7" size={14} />;
      main = <>{what}<Sep />{strokes.node ? <span data-stroke-node role="group" aria-label={t('At the chosen dot')} className="flex items-center gap-1.5 shrink-0"><span className="text-[11px] font-medium text-gray-600 dark:text-gray-300">{t('At this dot')}</span>
          <Num label={t('Width')} value={strokes.node.size} min={1} max={most} onChange={v => strokes.onNode({ size: v })} />
          <Num label="∠" ariaLabel={t('Angle of the nib here')} title={t('Angle of the nib here')} suffix="°" value={strokes.node.angle} min={-180} max={360} onChange={v => strokes.onNode({ angle: v })} />
          <Num label={t('Nib thickness')} suffix="%" value={strokes.node.thinness * 100} min={2} max={100} onChange={v => strokes.onNode({ thinness: v / 100 })} /></span> : <><BrushButtons brush={it.brush} shapeOf={shapeOf} open={null} onOpen={setBrushOpen} /><Num label={t('Width')} value={it.size} min={2} max={Math.max(most, it.size)} onChange={v => strokes.onChange({ size: v })} />{widthSpan(it).mixed && <span data-width-span className="text-[11px] tabular-nums text-gray-500 dark:text-gray-400 shrink-0" title={t('The stroke’s thinnest and thickest place: its width was set by hand along the line')}>{widthSpan(it).text}</span>}<WidthSlider fat={fat} value={it.size} upm={project.upm} name={t('Stroke width')} onChange={v => strokes.onChange({ size: v })} /></>}{bin}</>;
      if (show) groups = <>
        {strokes.node && <Panel id="tool-dot" title="The nib at this dot">{dotNibs}</Panel>}
        <Panel id="tool-stroke" title="This stroke">{list(<>
        {showWhat}
        <SmoothSlider item={it} items={strokes.list} upm={project.upm} all={!!tab.smoothAll} onAll={v => set({ smoothAll: v })} onChange={strokes.onSmooth} />
        <span data-stroke-ends role="group" aria-label={t('Ends')} className="flex flex-wrap items-center">
          <span className="text-[11px] text-gray-500 dark:text-gray-400 shrink-0 mr-1 w-full">{t('Ends')}</span>
          {TAPERS.map(p => <button key={p.id} type="button" data-taper={p.id} aria-pressed={taperOf(it.brush) === p.id} title={t(p.about)} onClick={() => strokes.onChange({ brush: taperedBrush(it.brush, p.id) })} className={cn('h-7 max-md:h-10 px-1.5 rounded-md text-[11px] font-medium shrink-0 whitespace-nowrap', taperOf(it.brush) === p.id ? 'bg-brand-600 text-onpress' : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800')}>{t(p.name)}</button>)}
        </span>
          {strokes.handles && check(!!tab.oneSide, v => set({ oneSide: v }), t('A bar’s end moves its own side only'), t('As with Alt held'))}
          <div className="flex flex-wrap gap-1 -ml-2"><WakeStrokes count={strokes.asleep} onWake={strokes.onWake} />{strokes.widths > 0 && <TextBtn icon={Undo2} onClick={strokes.onEven} title={t('Take away the widths set by hand along this stroke')}>{t('Even width')}</TextBtn>}
        <TextBtn icon={Pencil} data-redo onClick={strokes.onRedo} title={t('Your next line with the brush takes this stroke’s place, with its brush and width')}>{t('Draw it again')}</TextBtn>
</div></>)}</Panel>
        <Panel id="tool-same" title="Same for others">{wrap(<>
          <TextBtn onClick={() => strokes.onSpread('glyph')} disabled={strokes.here < 2} title={t('Give all {n} strokes of this letter the same brush and width', { n: strokes.here })}>{t('Letter')}{strokes.here > 1 && <span data-count="letter" className="tabular-nums font-normal">{strokes.here}</span>}</TextBtn>
          <TextBtn onClick={() => strokes.onSpread('font')} title={t('Give all {n} strokes in {m} letters the same brush and width', { n: strokes.inFont?.strokes || 0, m: strokes.inFont?.letters || 0 })}>{t('Font')}<span data-count="font" className="tabular-nums font-normal">{strokes.inFont?.strokes || 0}</span></TextBtn>
        </>)}<p className="mt-1 text-[11px] leading-snug text-gray-500 dark:text-gray-400">{t('Gives them the brush and the width of this stroke.')}</p></Panel>
        <BrushGroups brush={it.brush} shapeOf={shapeOf} glyphNames={drawnNames} size={it.size} upm={project.upm} onChange={(b) => strokes.onChange({ brush: b })} stroke={strokes.handles ? it : null} onNibs={(nibs) => strokes.onChange({ nibs })} onAllJoins={strokes.onAllJoins} />
      </>;
    }
  } else if (tool === 'eraser') {
    const mode = eraserMode(tab); const { wide } = rubShows(tab); const about = <Hint>{t(ERASER_MODES.find(m => m[0] === mode)[2])}</Hint>;
    const what = oneRow && !all ? <select data-eraser-what value={mode} onChange={(e) => set({ eraserMode: e.target.value })} aria-label={t('What the eraser takes away')} className="h-10 max-w-[9.5rem] shrink-0 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-2 text-[12px] font-medium text-gray-800 dark:text-gray-100">{ERASER_MODES.map(([id, name]) => <option key={id} value={id}>{t(name)}</option>)}</select>
      : <Choice label="What the eraser takes away" value={mode} options={ERASER_MODES} onChange={(v) => set({ eraserMode: v })} wraps={oneRow} />;
    const width = wide && (eraser?.fixed ? <BarSlider fat={fat} label={t('Width')} name={t('Eraser width on the screen')} min={8} max={96} value={eraser.px} says={`${eraser.px} px`} onChange={v => set({ eraserPx: v })} title={t('As wide on the screen at every zoom')} /> : <>
      {!oneRow && <Num label={t('Width')} value={tab.eraser || 40} min={4} max={most} onChange={v => set({ eraser: v })} />}
      <WidthSlider fat={fat} least={4} value={tab.eraser || 40} upm={project.upm} name={t('Eraser width')} title={t('Thinner or thicker: [ and ]')} onChange={v => set({ eraser: v })} /></>);
    left = <>{what}{width}<RubOptions tab={tab} set={set} fixed={eraser?.fixed} fat={fat} />{aidsButton}{about}</>;
    if (docked) main = <>{what}{!small && width}{about}</>;
    if (show) groups = <>{small && width && <Panel id="tool-eraser-width" title="Width">{wrap(width)}</Panel>}<RubOptions tab={tab} set={set} fixed={eraser?.fixed} parts />{aidGroups}</>;
  }
  else if ((tool === 'rect' || tool === 'ellipse' || tool === 'polygon') && shape?.picked) {
    // the shape in hand: its numbers, what it makes with the rest of the drawing, and the way out of being a shape
    const it = shape.picked; const names = { rect: it.r ? 'Rounded rectangle' : 'Rectangle', ellipse: 'Ellipse', ring: 'Ring', polygon: 'Polygon', star: 'Star', ...Object.fromEntries(FORMS.slice(1)) };
    const thickOf = (it.kind === 'arrow' || it.kind === 'cross') && <Num label={t('Thick')} value={Math.round(it.inner * 100)} min={5} max={95} suffix="%" onChange={v => shape.onChange({ inner: v / 100 })} />; const roundOf = (['ellipse', 'ring', 'half'].includes(it.kind) || (it.kind === 'rect' && it.r > 0)) && squarer(squarerOf(it.tension), (v) => shape.onChange({ tension: squareness(v) })); const hasRadius = ['rect', 'polygon', 'star', 'arrow', 'cross'].includes(it.kind);
    // (the next shape is chosen here too; the one in hand is let go then)
    const nextForm = tool === 'polygon' && <Pick t={t} label="The shape that is drawn next" value={formOf({ form: it.kind })} options={FORMS} onChange={(v) => { set({ form: v }); shape.onLeave?.(); }} narrow />;
    const boolIcons = { union: SquaresUnite, difference: SquaresSubtract, intersect: SquaresIntersect };
    left = (
      <>
        {nextForm}<span data-shape-name className={nextForm ? 'sr-only' : 'text-[11px] font-medium text-gray-700 dark:text-gray-200 shrink-0'}>{t(names[it.kind] || 'Shape')}</span>
        <Num label={t('W')} value={Math.round(it.w)} min={1} refuse={v => v < 1} max={20000} onChange={v => shape.onChange({ w: v })} title={t('Width')} />
        <Num label={t('H')} value={Math.round(it.h)} min={1} refuse={v => v < 1} max={20000} onChange={v => shape.onChange({ h: v })} title={t('Height')} />
        {it.kind === 'ring' && <Num label={t('Thickness')} value={Math.round(it.thickness)} min={1} max={Math.max(1, Math.floor(Math.min(it.w, it.h) / 2) - 1)} onChange={v => shape.onChange({ thickness: v })} />}
        {hasRadius && <Num label={t('Corner radius')} value={Math.round(it.r || 0)} min={0} max={Math.floor(Math.min(it.w, it.h) / 2)} onChange={v => shape.onChange({ r: v })} />}{thickOf}{roundOf}
        {(it.kind === 'polygon' || it.kind === 'star') && <Num label={t('Sides')} value={it.sides} min={3} max={64} onChange={v => shape.onChange({ sides: v })} />}
        {(it.kind === 'polygon' || it.kind === 'star') && <Num label={t('Inset')} value={it.kind === 'star' ? Math.round(it.inner * 100) : 0} min={0} max={95} suffix="%" title={t('How far in the inner corners of a star lie (0 for a polygon)')} onChange={v => shape.onChange(v > 0 ? { kind: 'star', inner: v / 100 } : { kind: 'polygon' })} />}
        <Num label={t('Turn')} value={it.turn > 180 ? it.turn - 360 : it.turn} round={false} min={-180} max={180} suffix="°" onChange={v => shape.onChange({ turn: v })} />
        {it.kind !== 'ring' && <Sep />}
        {it.kind !== 'ring' && SHAPE_BOOLS.map(([op, label, about]) => <TextBtn key={op} icon={boolIcons[op]} data-shape-bool={op} title={`${t(label)}: ${t(about)}`} onClick={() => shape.onBool(op, label)} onPointerEnter={(e) => { if (e.pointerType === 'mouse') shape.onBool(op, label, true); }} onPointerLeave={() => shape.onBool(null, '', true)} onFocus={() => shape.onBool(op, label, true)} onBlur={() => shape.onBool(null, '', true)} aria-label={t(label)}><span className={oneRow ? undefined : 'max-xl:sr-only'}>{t(label)}</span></TextBtn>)}
        <Sep />
        <TextBtn icon={Spline} data-shape-plain onClick={shape.onPlain} title={t('The shape becomes ordinary points; its numbers here go')}>{t('Make it plain points')}</TextBtn>
      </>
    );
    if (docked) main = <>
        {nextForm}<span data-shape-name className={nextForm ? 'sr-only' : 'text-[11px] font-medium text-gray-700 dark:text-gray-200 shrink-0'}>{t(names[it.kind] || 'Shape')}</span>
        <Num label={t('W')} value={Math.round(it.w)} min={1} refuse={v => v < 1} max={20000} onChange={v => shape.onChange({ w: v })} title={t('Width')} />
        <Num label={t('H')} value={Math.round(it.h)} min={1} refuse={v => v < 1} max={20000} onChange={v => shape.onChange({ h: v })} title={t('Height')} />
        <Num label={t('Turn')} value={it.turn > 180 ? it.turn - 360 : it.turn} round={false} min={-180} max={180} suffix="°" onChange={v => shape.onChange({ turn: v })} />
        {it.kind !== 'ring' && <Sep />}
        {it.kind !== 'ring' && SHAPE_BOOLS.map(([op, label, about]) => <TextBtn key={op} icon={boolIcons[op]} data-shape-bool={op} title={`${t(label)}: ${t(about)}`} onClick={() => shape.onBool(op, label)} onPointerEnter={(e) => { if (e.pointerType === 'mouse') shape.onBool(op, label, true); }} onPointerLeave={() => shape.onBool(null, '', true)} onFocus={() => shape.onBool(op, label, true)} onBlur={() => shape.onBool(null, '', true)} aria-label={t(label)}><span className="sr-only">{t(label)}</span></TextBtn>)}
      </>;
    if (show) groups = <>
      {it.kind !== 'drop' && <Panel id="tool-shape" title={names[it.kind] || 'Shape'}>{wrap(<>
        {it.kind === 'ring' && <Num label={t('Thickness')} value={Math.round(it.thickness)} min={1} max={Math.max(1, Math.floor(Math.min(it.w, it.h) / 2) - 1)} onChange={v => shape.onChange({ thickness: v })} />}
        {hasRadius && <Num label={t('Corner radius')} value={Math.round(it.r || 0)} min={0} max={Math.floor(Math.min(it.w, it.h) / 2)} onChange={v => shape.onChange({ r: v })} />}{thickOf}{roundOf}
        {(it.kind === 'polygon' || it.kind === 'star') && <Num label={t('Sides')} value={it.sides} min={3} max={64} onChange={v => shape.onChange({ sides: v })} />}
        {(it.kind === 'polygon' || it.kind === 'star') && <Num label={t('Inset')} value={it.kind === 'star' ? Math.round(it.inner * 100) : 0} min={0} max={95} suffix="%" title={t('How far in the inner corners of a star lie (0 for a polygon)')} onChange={v => shape.onChange(v > 0 ? { kind: 'star', inner: v / 100 } : { kind: 'polygon' })} />}
      </>)}</Panel>}
      <Panel id="tool-with" title="As ordinary points"><div className="flex flex-col items-start gap-0.5 -ml-2">
        <TextBtn icon={Spline} data-shape-plain onClick={shape.onPlain} title={t('The shape becomes ordinary points; its numbers here go')}>{t('Make it plain points')}</TextBtn>
      </div></Panel>
    </>;
  } else if (tool === 'rect') left = <>{!docked && byNumber}{fromMiddle}<Num label={t('Corner radius')} value={tab.radius || 0} min={0} max={2000} onChange={v => set({ radius: v })} title={t('A radius larger than half the shape gives a pill')} />{(tab.radius || 0) > 0 && squarer(tab.squarer || 0, (v) => set({ squarer: v }))}<Hint>{t(shape?.live ? 'Drag a rectangle; Shift for a square, Alt from the centre. Click a shape to change it again.' : 'Drag a rectangle; Shift for a square, Alt from the centre.')}</Hint></>;
  else if (tool === 'ellipse') left = <>{!docked && byNumber}{fromMiddle}<label data-ring className="flex items-center gap-1 text-[11px] text-gray-600 dark:text-gray-300 shrink-0" title={t('An ellipse with its hole, as an o has')}><input type="checkbox" checked={!!tab.ring} onChange={(e) => set({ ring: e.target.checked })} className="accent-brand-600" />{t('Ring')}</label>
    {tab.ring && <Num label={t('Thickness')} value={shape?.ringWide} min={1} max={2000} title={t('A tenth more than the usual stem, unless you set it: a round side as thick as a stem looks thinner')} onChange={v => set({ ringWide: v })} />}{squarer(tab.squarer || 0, (v) => set({ squarer: v }))}<Hint>{t(shape?.live ? 'Drag an ellipse; Shift for a circle, Alt from the centre. Click a shape to change it again.' : 'Drag an ellipse; Shift for a circle, Alt from the centre.')}</Hint></>;
  else if (tool === 'polygon') {
    const form = formOf(tab); const forms = <Pick t={t} label="The shape that is drawn" value={form} options={FORMS} onChange={(v) => set({ form: v })} narrow={oneRow && !all} wraps={oneRow} />;
    if (form !== 'polygon') left = <>{forms}{!docked && byNumber}{(form === 'arrow' || form === 'cross') && <><Num label={t('Thick')} value={tab.formThick || 30} min={5} max={95} suffix="%" onChange={v => set({ formThick: v })} title={t(form === 'arrow' ? 'The shaft, as a part of the height' : 'The arms, as a part of the shorter side')} /><Num label={t('Corner radius')} value={tab.polyRadius || 0} min={0} max={2000} onChange={v => set({ polyRadius: v })} /></>}{form === 'half' && squarer(tab.squarer || 0, (v) => set({ squarer: v }))}{fromMiddle}<Hint>{t(FORMS.find(f => f[0] === form)[2])}</Hint></>;
    else left = (
      <>
        {forms}
        {!docked && byNumber}
        <Num label={t('Sides')} value={tab.sides || 6} min={3} max={64} onChange={v => set({ sides: v })} />
        <Num label={t('Star')} value={tab.star || 0} min={0} max={95} suffix="%" title={t('Inner points, as a part of the size (0 for a polygon)')} onChange={v => set({ star: v })} />
        <Num label={t('Corner radius')} value={tab.polyRadius || 0} min={0} max={2000} onChange={v => set({ polyRadius: v })} />
        <Hint>{t(shape?.live ? 'Drag from the centre; Shift keeps it upright. Click a shape to change it again.' : 'Drag from the centre; Shift keeps it upright.')}</Hint>
      </>
    );
  } else if (tool === 'knife') { left = <>{extra.row}{under}<Hint>{t('Drag a line across the outline to cut it; Shift for 45° steps.')}</Hint></>; if (show) groups = extraGroups; }
  else if (tool === 'measure') { left = <>{extra.row}{under}<Hint>{t('Drag across stems to measure them.')}</Hint></>; if (show) groups = extraGroups; }
  else if (tool === 'warp') { left = <>{extra.row}{under}<Hint>{t('Drag the mesh nodes; select points first to bend only them')}</Hint></>; if (show) groups = extraGroups; }
  else if (tool === 'rotate') { left = <>{extra.row}{under}<Hint>{t('Drag around the marked place to turn the letter, or what you chose; Shift for 15° steps.')}</Hint></>; if (show) groups = extraGroups; }
  else if (tool === 'scale') { left = <>{keepPen}<IconBtn icon={tab.lockRatio === false ? Link2Off : Link2} label={tab.lockRatio === false ? 'Keep proportions: off' : 'Keep proportions: on'} active={tab.lockRatio !== false} onClick={() => set({ lockRatio: tab.lockRatio === false })} className="w-7 h-7" size={14} /><Hint>{t(tab.lockRatio === false ? 'Nothing is selected: a drag away from the marked place sizes the whole letter. Shift keeps its proportions.' : 'Nothing is selected: a drag away from the marked place sizes the whole letter. Shift lets width and height go their own ways.')}</Hint>{under}</>; if (show) groups = extraGroups; }
  else if (tool === 'anchor') left = <>{extra.row}<Hint>{t('Click to add an anchor (a place for marks); drag one to move it.')}</Hint></>;
  else if (EXTRA.includes(tool)) {
    const part = (which) => making && <Suspense fallback={null}><ExtraOptions x={making} part={which} fat={fat} /></Suspense>;
    left = part('row'); if (docked) main = part('strip'); if (show && making) groups = <Panel id="tool-extra" title="More">{wrap(part('tab'))}</Panel>;
  }
  else if (tool === 'image' || (img && !sel)) {
    left = img ? (
      <>
        <span className="text-[11px] font-semibold text-gray-700 dark:text-gray-200 shrink-0">{t('Picture')}</span>
        <label className="flex items-center gap-1 text-[11px] text-gray-500 dark:text-gray-400 shrink-0">{t('Opacity')}
          <input type="range" min={10} max={100} value={Math.round(pictureShown(img, !contours.length) * 100)} onChange={(e) => onPicture({ opacity: chosenOpacity(Number(e.target.value) / 100) }, t('Picture opacity'), true)} className="w-20 accent-brand-600" />
        </label>
        <IconBtn icon={img.lock ? Lock : Unlock} label={img.lock ? 'Unlock the picture' : 'Lock the picture'} active={!!img.lock} onClick={() => onPicture({ lock: !img.lock }, img.lock ? t('Unlocked the picture') : t('Locked the picture'))} className="w-7 h-7" size={14} />
        <IconBtn icon={img.hide ? EyeOff : Eye} label={img.hide ? 'Show the picture' : 'Hide the picture'} onClick={() => onPicture({ hide: !img.hide }, img.hide ? t('Showed the picture') : t('Hid the picture'))} className="w-7 h-7" size={14} />
        <Sep />
        <label className="flex items-center gap-1 text-[11px] text-gray-500 dark:text-gray-400 shrink-0" title={t('Darker than this counts as ink')}>
          <input type="checkbox" checked={tab.traceAuto !== false} onChange={(e) => set({ traceAuto: e.target.checked })} className="accent-brand-600" />{t('Auto threshold')}
        </label>
        {tab.traceAuto === false && <input type="range" min={10} max={245} value={tab.traceThreshold ?? 128} onChange={(e) => set({ traceThreshold: Number(e.target.value) })} aria-label={t('Threshold')} className="w-20 accent-brand-600" />}
        <Num label={t('Smooth')} value={tab.traceSmooth ?? 2} min={0} max={10} onChange={v => set({ traceSmooth: v })} title={t('How much the traced outline is smoothed')} />
        <label className="flex items-center gap-1 text-[11px] text-gray-500 dark:text-gray-400 shrink-0" title={t('Keep the rough edge of ink on paper instead of smoothing it')}><input type="checkbox" checked={!!tab.traceEdge} onChange={(e) => set({ traceEdge: e.target.checked })} className="accent-brand-600" />{t('Keep the ink’s edge')}</label>
        <label className="flex items-center gap-1 text-[11px] text-gray-500 dark:text-gray-400 shrink-0"><input type="checkbox" checked={!!tab.traceInvert} onChange={(e) => set({ traceInvert: e.target.checked })} className="accent-brand-600" />{t('Light ink')}</label>
        <button type="button" disabled={tracing} onClick={onTrace} className="flex items-center gap-1 h-7 px-2.5 rounded-md text-[11px] font-semibold bg-brand-600 text-onpress hover:bg-press/85 disabled:opacity-50 shrink-0"><ScanLine size={13} /> {tracing ? t('Tracing…') : t('Trace')}</button>
        <IconBtn icon={Trash2} label="Remove the picture" onClick={() => onPicture(null, t('Removed the picture'))} className="w-7 h-7" size={14} />
      </>
    ) : (
      <>
        <button type="button" onClick={onPlaceImage} className="flex items-center gap-1 h-7 px-2.5 rounded-md text-[11px] font-semibold bg-brand-600 text-onpress hover:bg-press/85 shrink-0"><ImagePlus size={13} /> {t('Place a picture…')}</button>
        <Hint>{t('Or drop or paste a picture (a scan, a photo, a sketch) on the glyph, then trace it.')}</Hint>
      </>
    );
    if (docked && img) main = <>
        <span className="text-[11px] font-semibold text-gray-700 dark:text-gray-200 shrink-0">{t('Picture')}</span>
        <label className="flex items-center gap-1 text-[11px] text-gray-500 dark:text-gray-400 shrink-0">{t('Opacity')}
          <input type="range" min={10} max={100} value={Math.round(pictureShown(img, !contours.length) * 100)} onChange={(e) => onPicture({ opacity: chosenOpacity(Number(e.target.value) / 100) }, t('Picture opacity'), true)} className="w-20 accent-brand-600" />
        </label>
        <IconBtn icon={img.lock ? Lock : Unlock} label={img.lock ? 'Unlock the picture' : 'Lock the picture'} active={!!img.lock} onClick={() => onPicture({ lock: !img.lock }, img.lock ? t('Unlocked the picture') : t('Locked the picture'))} className="w-7 h-7" size={14} />
        <IconBtn icon={img.hide ? EyeOff : Eye} label={img.hide ? 'Show the picture' : 'Hide the picture'} onClick={() => onPicture({ hide: !img.hide }, img.hide ? t('Showed the picture') : t('Hid the picture'))} className="w-7 h-7" size={14} />
        <Sep />
        <button type="button" disabled={tracing} onClick={onTrace} className="flex items-center gap-1 h-7 px-2.5 rounded-md text-[11px] font-semibold bg-brand-600 text-onpress hover:bg-press/85 disabled:opacity-50 shrink-0"><ScanLine size={13} /> {tracing ? t('Tracing…') : t('Trace')}</button>
        <IconBtn icon={Trash2} label="Remove the picture" onClick={() => onPicture(null, t('Removed the picture'))} className="w-7 h-7" size={14} />
      </>;
    if (show && img) groups = <Panel id="tool-trace" title="How it is traced"><div className="flex flex-col items-start gap-2">
        <label className="flex items-center gap-1 text-[11px] text-gray-500 dark:text-gray-400 shrink-0" title={t('Darker than this counts as ink')}>
          <input type="checkbox" checked={tab.traceAuto !== false} onChange={(e) => set({ traceAuto: e.target.checked })} className="accent-brand-600" />{t('Auto threshold')}
        </label>
        {tab.traceAuto === false && <input type="range" min={10} max={245} value={tab.traceThreshold ?? 128} onChange={(e) => set({ traceThreshold: Number(e.target.value) })} aria-label={t('Threshold')} className="w-20 accent-brand-600" />}
        <Num label={t('Smooth')} value={tab.traceSmooth ?? 2} min={0} max={10} onChange={v => set({ traceSmooth: v })} title={t('How much the traced outline is smoothed')} />
        <label className="flex items-center gap-1 text-[11px] text-gray-500 dark:text-gray-400 shrink-0" title={t('Keep the rough edge of ink on paper instead of smoothing it')}><input type="checkbox" checked={!!tab.traceEdge} onChange={(e) => set({ traceEdge: e.target.checked })} className="accent-brand-600" />{t('Keep the ink’s edge')}</label>
        <label className="flex items-center gap-1 text-[11px] text-gray-500 dark:text-gray-400 shrink-0"><input type="checkbox" checked={!!tab.traceInvert} onChange={(e) => set({ traceInvert: e.target.checked })} className="accent-brand-600" />{t('Light ink')}</label>
      </div></Panel>;
  } else if (tool === 'hand') left = <Hint>{t('Drag to move the view.')}</Hint>;
  else if (tool === 'zoom') left = <Hint>{t('Click to zoom in, Alt-click to zoom out.')}</Hint>;
  else if (!sel) {
    left = tool === 'points' && contours.length && aids ? <>
      <label data-aid-even className="flex items-center gap-1 text-[11px] text-gray-600 dark:text-gray-300 shrink-0" title={t('After each change by hand the curve bends alike on both sides of a smooth point')}><input type="checkbox" checked={!!aids.even} onChange={(e) => onAids({ even: e.target.checked })} className="accent-brand-600" />{t('Keep curves even')}</label>
      <label data-aid-neat className="flex items-center gap-1 text-[11px] text-gray-600 dark:text-gray-300 shrink-0" title={t('After each change by hand needless points and tiny stretches go, and extremes get points; one Undo takes back both')}><input type="checkbox" checked={!!aids.neat} onChange={(e) => onAids({ neat: e.target.checked })} className="accent-brand-600" />{t('Keep the outline tidy')}</label>
      <Hint>{t('Drag a point or a curve. Ctrl on a curve: rounder or squarer; Ctrl while dragging: no snapping.')}</Hint></> : <Hint>{t('Click a contour or drag around points to select them. Drop a picture here to trace it.')}</Hint>;
    if (docked) main = <Hint>{t(tool === 'points' && contours.length ? 'Drag a point or a curve. Ctrl on a curve: rounder or squarer; Ctrl while dragging: no snapping.' : 'Click a contour or drag around points to select them. Drop a picture here to trace it.')}</Hint>;
    if (show && tool === 'points') groups = evenNeat && <Panel id="tool-keep-so" title="After each change">{list(evenNeat)}</Panel>;
  }

  if (show && !groups && ['rect', 'ellipse', 'polygon'].includes(tool) && !shape?.picked) groups = <Panel id="tool-number" title="By number"><div data-by-number className="flex flex-wrap items-center gap-2">{byNumber}</div></Panel>;

  // the aids stand beside the canvas (AidStrip). A phone has one button there, which opens the list by name: the same one as under View in the toolbar
  const coarse = typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse) and (min-height: 481px)').matches;
  const strip = stripFit(room, AIDS_BESIDE.flat().length + 1, coarse); const two = !phone && !low && strip.columns === 2;
  const card = 'rounded-lg border border-gray-200 dark:border-gray-700 bg-white/95 dark:bg-gray-900/95 shadow-md backdrop-blur-sm';
  const own = TOOLS.find(x => x.id === tool); const empty = !contours.length && !g?.components?.length;
  const strip40 = docked && rowSlot && createPortal(
    <div data-options-row={tool} className="touch-40 h-full flex items-center gap-2 pl-3 pr-1.5">
      {own?.group === 'shape' && tool !== 'ruler' ? <Siblings tool={tool} onTool={onTool} but="ruler" brief={rowWide < 1000} /> : <span className="shrink-0 min-w-[3.75rem] text-xs font-semibold text-gray-800 dark:text-gray-100">{t(own?.name || '')}</span>}
      <div ref={rowRef} role="toolbar" aria-label={t('Tool options')} className={cn('flex-1 min-w-0 h-full flex items-center gap-x-2 overflow-hidden [&_[data-hint]]:min-w-0 [&_[data-hint]]:truncate', small && '[&_[data-hint]]:hidden', '[&_[data-pen-help]]:min-w-0 [&_[data-pen-help]]:truncate')}>{kitHere && !toolSlot && <><KitRow kit={kit} /><Sep /></>}{main || left}</div>
      {onWays && empty && !rapid?.points && <button type="button" data-ways onClick={onWays} title={t('The brush, the pen, a picture or a whole page')} className="shrink-0 flex items-center gap-1.5 h-7 px-2.5 rounded-md text-xs font-medium text-brand-700 dark:text-brand-200 bg-brand-50 dark:bg-gray-800 hover:bg-brand-100 dark:hover:bg-gray-700"><Shapes size={14} />{t(rowSlot.clientWidth < 860 ? 'Ways' : 'Ways to draw')}</button>}
      {!toolSlot && <button type="button" data-more-options aria-haspopup="true" onClick={() => onToolPanel?.()} title={t('Every option of this tool, in the panel at the right')} className="shrink-0 flex items-center gap-1.5 h-7 px-2.5 rounded-md text-xs font-medium text-brand-700 dark:text-brand-200 hover:bg-brand-50 dark:hover:bg-gray-800"><SlidersHorizontal size={14} />{t('More')}</button>}
    </div>, rowSlot);
  const toolTab = show && createPortal(<>
    <div className="px-3 h-9 flex items-center gap-2 border-b border-gray-200 dark:border-gray-800 text-xs font-semibold text-gray-900 dark:text-white">{own && <own.icon size={15} aria-hidden="true" />}<span className="flex-1">{t(own?.name || '')}</span>{own?.keys && <kbd className="text-[11px] font-normal text-gray-500 dark:text-gray-400">{showKeys(own.keys)}</kbd>}</div>
    {(kitHere || again) && <KitPanel kit={kitHere ? kit : again} />}{more && <Panel id="tool-options" title="Options"><div className="[&_[role=radiogroup]]:flex-wrap [&_[role=radiogroup]]:!shrink [&_[role=radiogroup]]:max-w-full">{wrap(main || left)}</div></Panel>}{groups}
    {onWays && !empty && <div className="px-3 py-2 border-b border-gray-200 dark:border-gray-800"><TextBtn icon={Shapes} data-ways onClick={onWays} className="-ml-2" title={t('Choose another way to draw this glyph')}>{t('Another way to draw this letter…')}</TextBtn></div>}
    {own && own.how.length > 0 && <Panel id="tool-how" title="How it works" defaultOpen={!groups}><p className="text-[11px] leading-snug text-gray-700 dark:text-gray-200">{keyText(t(own.about))}</p><dl className="mt-2 space-y-1.5">{own.how.map(([act, does]) => <div key={act} className="text-[11px] leading-snug"><dt className="inline font-semibold text-gray-800 dark:text-gray-100">{keyText(t(act))}</dt><dd className="inline text-gray-600 dark:text-gray-300">: {keyText(t(does))}</dd></div>)}</dl></Panel>}
  </>, toolSlot);
  // a phone's one row stands in the same place above the canvas, so that a stroke can begin anywhere on it; opened, it is a sheet at the canvas's foot
  const optionsRow = left && !docked && (
    <div data-all={all || undefined} className={cn(all ? 'mt-auto self-stretch flex-col !items-stretch max-h-[62%] !rounded-t-2xl shadow-[0_-6px_24px_rgba(0,0,0,0.18)] md:max-w-[34rem] ' + card + ' !bg-white dark:!bg-gray-900' : 'h-full', 'touch-40 pointer-events-auto shrink-0 flex items-center min-w-0 max-w-full')} data-options-row={all ? undefined : tool}>
      {all && <div className="shrink-0 px-3 h-11 flex items-center gap-2.5 border-b border-gray-100 dark:border-gray-800"><span aria-hidden className="w-9 h-1 rounded-full bg-gray-300 dark:bg-gray-600" /><span className="flex-1 text-xs font-semibold text-gray-800 dark:text-gray-100">{t(TOOLS.find(x => x.id === tool)?.name || 'Options')}</span><button type="button" onClick={() => setAll(false)} aria-label={t('Close the options')} className="w-10 h-10 -mr-2 flex items-center justify-center rounded-full text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800"><X size={18} /></button></div>}
      {/* one row on a phone, where five would cover the letter */}
      <div ref={rowRef} className={cn('flex-1 min-w-0 flex items-center gap-x-1.5 gap-y-1 px-2 py-1', all ? 'flex-wrap overflow-y-auto overscroll-contain !gap-y-2 !px-3 !py-3' : 'overflow-hidden h-full !py-0 [&_[data-hint]]:whitespace-nowrap [&_[data-hint]]:shrink-0', '[&_label]:min-h-10')} role="toolbar" aria-label={t('Tool options')}>{layerChip}{left}{!pen?.drawing && !rapid?.points && !['brush', 'stroke', 'pencil', 'eraser'].includes(tool) && <Siblings tool={tool} onTool={onTool} />}{onWays && phone && !rapid?.points && <TextBtn icon={Shapes} onClick={onWays} title={t('Choose another way to draw this glyph')}>{t('Ways to draw')}</TextBtn>}</div>
      {more && <button type="button" data-more-options aria-haspopup="true" aria-expanded={false} onClick={() => { openBrush(null); setAidsOpen(false); setAll(true); }} aria-label={t('More options')} className="shrink-0 h-10 px-2 flex flex-col items-center justify-center border-l border-gray-200 dark:border-gray-700 text-brand-700 dark:text-brand-300"><SlidersHorizontal size={15} /><span className="text-[9.5px] leading-tight font-medium">{t('More')}</span></button>}
    </div>
  );
  return (
    <>
      {strip40}{toolTab}
      {learning && <Suspense fallback={null}><LearnHand project={project} apply={onLearn} brush={size} onBrush={v => { set({ brush: v }); rememberBrush(brush, v, project.upm); }} onClose={() => setLearning(false)} /></Suspense>}
      {optionsRow && rowSlot && createPortal(all ? <div data-options-row={tool} className="h-full flex items-center px-3 text-xs font-semibold text-gray-800 dark:text-gray-100">{t(TOOLS.find(x => x.id === tool)?.name || 'Options')}</div> : optionsRow, rowSlot)}
      {optionsRow && (
        <div data-dims className={cn('absolute bottom-2 z-20 flex flex-col items-start gap-1 pointer-events-none', low ? 'top-1 left-1 right-1' : phone ? 'top-1 left-1 right-1' : leftHand ? (two ? 'top-6 left-[6.5rem] right-2' : 'top-6 left-[4.25rem] right-2') : two ? 'top-6 left-7 right-24' : 'top-6 left-7 right-12')}>
          {all && optionsRow}
          {aidsHere && aids && aidsOpen && <AidsPanel raw={{ on: isRaw(aids, tab), set: (on) => { const p = setRaw(on, aids, tab); onAids(p.aids); set(p.tab); } }} tool={tool} aids={aids} onAids={onAids} axis={axis} middle={() => middle} onAxis={onAxis} rulers={rulers.list.length} lays={rulers.lay} onLay={rulers.onLay ? (id) => { setAidsOpen(false); rulers.onLay(id); } : null} onRulerTool={() => { setAidsOpen(false); onTool('ruler'); }} onUsual={onUsual} onAgain={() => { setAidsOpen(false); onAgain(); }} canAgain={canAgain} onClose={() => setAidsOpen(false)} />}
          {tool === 'stroke' && brushOpen && strokes?.picked && <BrushPanel kit={again} open={brushOpen} sheet={phone || low} brush={strokes.picked.brush} glyphNames={glyphNames} shapeOf={shapeOf} size={strokes.picked.size} upm={project.upm} onSize={(v) => strokes.onChange({ size: v })} onChange={(b) => strokes.onChange({ brush: b })} onClose={() => setBrushOpen(null)} stroke={strokes.handles ? strokes.picked : null} onNibs={(nibs) => strokes.onChange({ nibs })} onAllJoins={strokes.onAllJoins} />}
          {tool === 'brush' && brushOpen && <BrushPanel kit={kit} script={penScript(project.design?.settings?.scripts)} glyphNames={glyphNames} shapeOf={shapeOf} open={brushOpen} sheet={phone || low} brush={brush} size={size} upm={project.upm} onSize={(v) => set({ brush: v })} onChange={(b) => { set({ brushTip: b }); rememberBrush(b, size, project.upm); }} onClose={() => setBrushOpen(null)} onAllJoins={strokes?.onAllJoins} project={project} gid={strokes?.gid} onUpdate={strokes?.onUpdate} />}
        </div>
      )}
      <div data-dims className={cn('touch-40 absolute top-1/2', leftHand ? (phone ? 'left-6' : 'left-7') : 'right-1.5', '-translate-y-1/2 z-10 has-[[aria-expanded=true]]:z-30 flex flex-col items-center p-0.5', low && !pageTurn?.deg && 'hidden' /* no room; the switches stay as they are, and a page that is turned keeps the way back */, card)} data-aid-strip role="toolbar" aria-orientation="vertical" aria-label={t('What the canvas shows')}>
        {!phone && !low && <AidStrip leftHand={leftHand} display={display} tool={tool} two={two} high={strip.size} thick={readings.thick} weak={readings.weak} onDisplay={setAid} />}
        {!phone && !low && pageTurn && <TurnButton turn={pageTurn} leftHand={leftHand} high={strip.size} />}
        {phone && !low && <IconBtn icon={Eye} label="Show and hide: every aid by name" active={viewOpen} aria-haspopup="dialog" aria-expanded={viewOpen} data-view-all onPointerDown={(e) => e.stopPropagation()} onClick={() => setViewOpen(v => !v)} className="w-7 h-7" size={14} />}
        {(phone || low) && !!pageTurn?.deg && <TurnButton turn={pageTurn} leftHand={leftHand} high={40} /> /* (a phone has it here only while the page is turned; else it stands in the sheet) */}
      </div>
      {viewOpen && phone && !low && <div role="dialog" aria-label={t('What the canvas shows')} data-view-pop onPointerDown={(e) => e.stopPropagation()} className={cn(leftHand ? 'left-[4.5rem]' : 'right-12', 'absolute top-1 bottom-1 z-30 my-auto h-fit max-h-[calc(100%-0.5rem)] w-[min(22rem,calc(100%-3.5rem))] overflow-y-auto overscroll-contain py-1', card, '!bg-white dark:!bg-gray-900')}>{pageTurn && <TurnCard turn={pageTurn} />}<ViewList display={display} tool={tool} onDisplay={onDisplay} /></div>}
    </>
  );
};

export default ControlBar;
