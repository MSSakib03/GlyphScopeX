// The layers of the letter being drawn, as one list (layers.js): the top layer first. A drawing layer holds its
// shapes (pick one, order them, copy, remove); a sketch is something to draw over that is not in the font; a
// photo lies under everything. The layer in hand takes what the tools draw. A letter with one layer shows just
// "Drawing".

import React, { useMemo, useRef, useState } from 'react';
import { chosenOpacity, pictureShown } from './imageLayer';
import { ChevronDown, ChevronRight, Copy, Eye, EyeOff, ImagePlus, Link2, Lock, MoreHorizontal, PenLine, Pencil, Plus, Ruler, ScanLine, Trash2, Unlock } from 'lucide-react';
import toast from 'react-hot-toast';
import { cn, plural } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import { signedArea, wrongDirection } from '../fontlab/engine/outline';
import { resolveContours } from '../fontlab/engine/project';
import { setOutline } from '../fontlab/engine/edits';
import { keysOfContours, pickedContours } from '../fontlab/engine/canvasOps';
import { hasOverlaps, loadPathOps } from '../fontlab/engine/pathops';
import { layerOps } from '../fontlab/engine/layerOps';
import {
  layersOf, addLayer, removeLayer, setLayer, chosenToSketch, hideShapes, lockShapes, renameLayer, moveLayer, duplicateLayer, mergeLayers, flattenLayers, sendToSketch, useAsInk as sketchToInk,
  copyLayerTo, copyLayerFromMaster, inkOf, newLayers, onGlyph,
} from '../fontlab/engine/layers';
import { editLayer, glyphsNamed, layerInHand, mergeNote, oneLayer, ownOf, pictureInHand, whyNot } from './layerEdit';
import NumberField from './NumberField';
import { Panel, IconBtn, Popover } from './ui';
import { Shape } from './ElementsPanel';
import useSwipe from './useSwipe';
import LayerEffects from './LayerEffects';
import { closeSketch, linesOf } from '../fontlab/engine/closeLines';

// (a finger: rows and buttons at least 40 px high. The class names are written out in full, so that they are found when the styles are made)
const ROW = `h-8 [@media(pointer:coarse)]:h-10`;
const BTN = `w-7 h-7 [@media(pointer:coarse)]:w-9 [@media(pointer:coarse)]:h-9`;
const TINTS = [['', 'Blue'], ['#f43f5e', 'Red'], ['#f59e0b', 'Amber'], ['#10b981', 'Green'], ['#8b5cf6', 'Violet'], ['#6b7280', 'Grey']];
const MODES = [['add', 'Add', 'Part of the letter'], ['cut', 'Cut out', 'Cut out of the layers below'], ['keep', 'Keep overlap', 'Only where it lies over the layers below']];
const KEY = 'gsx-layer-shapes';
const unfolded = (() => { try { return new Set(JSON.parse(localStorage.getItem(KEY) || '[]')); } catch { return new Set(); } })(); // the layers (by id, in every letter) whose shapes are listed

const Item = ({ children, onClick, checked, disabled = false, title, danger = false }) => (
  <button type="button" role={checked === undefined ? 'menuitem' : 'menuitemradio'} aria-checked={checked} disabled={disabled} title={title} onClick={onClick}
    className={cn(`w-full flex items-center gap-2 px-3 py-1.5 [@media(pointer:coarse)]:py-2.5 text-left text-[13px] hover:bg-brand-50 dark:hover:bg-gray-800 disabled:opacity-40 disabled:hover:bg-transparent`, danger ? 'text-red-700 dark:text-red-400' : 'text-gray-700 dark:text-gray-200')}>
    <span className="flex-1 truncate">{children}</span>{checked && <span aria-hidden="true" className="text-brand-600 dark:text-brand-300">✓</span>}
  </button>
);
const Rule = () => <div role="separator" className="my-1 border-t border-gray-100 dark:border-gray-800" />;
const Head = ({ children }) => <div className="px-3 pt-1.5 pb-0.5 text-[10px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">{children}</div>;

const LayersPanel = ({ project, shown, apply, applyShown, master = null, mainName = '', masters = [], current, pointSel, setPointSel, onOpenGlyph, layerPick = null, picPick = null, onPick, onTrace, onPhoto }) => {
  const t = useT();
  const g = shown.glyphs[current];
  const layers = useMemo(() => layersOf(g), [g]); // bottom first
  const hand = layerInHand(g, layerPick); const pic = pictureInHand(g, picPick);
  const plain = oneLayer(g, hand) || !!g.components?.length;
  const ink = layers.filter(l => l.kind === 'ink'); const many = ink.length > 1;
  const picked = new Set(pickedContours(pointSel));
  const free = useMemo(() => new Set(wrongDirection(g.contours)), [g.contours]); // drawn the other way round with nothing about them: shapes, not holes
  const [, redraw] = useState(0);
  const [naming, setNaming] = useState(null); // the layer whose name is being written
  const [sending, setSending] = useState(null); // { id, text, move }: the layer that is being copied to other letters
  const [effects, setEffectsOf] = useState(null); // the layer whose effects are listed under it
  const [shape, setShape] = useState(null); // { id, k, at, above }: the shape of a layer that is being dragged, and the row it is over
  const [drag, setDrag] = useState(null); const [drop, setDrop] = useState(null); const dragged = useRef(null);
  const [swiped, setSwiped] = useState(null); const swipe = useSwipe(swiped, setSwiped); // the row a finger drew aside: its Copy and Delete stand open
  // (the layers of another letter have the same ids: a form or a name left open for this letter's is not for that one's)
  const [at, setAt] = useState(current); if (at !== current) { setAt(current); setNaming(null); setSending(null); setSwiped(null); }
  const stepName = (label) => (master ? `${label} (${master})` : label);
  // (the guides of the letter are a row when it has some, or when they are hidden or locked)
  const shownRows = layers.filter(l => l.kind !== 'guides' || l.hide || l.lock || g.meta?.guides?.length > 0).slice().reverse();

  /** Change the letter's layers; picks the layer the change made, when it made one. */
  const change = (fn, label, { merge = false, pick = false } = {}) => {
    let made = null;
    const done = apply((p) => onGlyph(p, current, (x) => { const next = fn(x); if (pick && next && next !== x) { const [id] = newLayers(x, next); made = layersOf(next).find(l => l.id === id) || null; } return next; }), label, { merge });
    if (done && made) onPick(current, made.kind === 'picture' ? { pic: made.id } : { ink: made.id });
    return done;
  };
  const locked = (...ls) => { const l = ls.find(x => x?.lock); if (l) toast(t('This layer is locked.'), { id: 'layer-closed' }); return !!l; };
  const withShapes = (fn) => loadPathOps().then(fn).catch(() => toast.error(t('The shape tools could not load.')));
  const set = (l, patch, label, opts) => change(x => setLayer(x, l.id, patch), label, opts);
  const below = (l) => { const i = layers.indexOf(l); return layers.slice(0, i).findLast(x => x.kind === 'ink' || x.kind === 'sketch') || null; };
  const canMerge = (l) => { const b = below(l); return !!b && (b.kind === 'sketch' || b.mode === 'add') && !(l.kind === 'ink' && b.kind === 'sketch'); };
  const shapesToSketch = (l, move) => {
    if (move && locked(l)) return; const those = [...new Set([...pointSel].map(k => Number(k.split(':')[0])))].filter(i => i >= l.start && i < l.end && !l.fix.includes(i - l.start)).map(i => i - l.start);
    if (!those.length) { toast(t('Choose shapes of this layer first.'), { id: 'layer-merge' }); return; }
    if (change(x => chosenToSketch(x, l.id, those, { move, master }), move ? t('Sent shapes to a sketch') : t('Copied shapes to a sketch'))) setPointSel(new Set());
  };
  const mergeDown = (l) => {
    const b = below(l); if (!b || locked(l, b)) return;
    withShapes(() => {
      let same = false; let over = false; let note = null;
      const done = apply((p) => onGlyph(p, current, (x) => { const made = mergeLayers(x, l.id, b.id, layerOps()); same = made === x; if (same) return x; const next = b.hide ? setLayer(made, b.id, { hide: false }) : made; if (b.kind === 'ink') { over = hasOverlaps(inkOf(next, b.id)); note = mergeNote(x, l, b, next); } return next; }), t('Merged a layer down'));
      if (same) toast(t('These layers could not be merged: the masters would no longer fit each other.'), { id: 'layer-merge' });
      else if (done) { setPointSel(new Set()); onPick(current, { ink: b.id }); if (note) toast(t(note), { id: 'layer-merge', duration: 6000 }); else if (over && l.mode === 'add') toast(t('Merged. The shapes still overlap: joined, the masters would no longer fit each other.'), { id: 'layer-merge', duration: 6000 }); }
    });
  };
  const flatten = () => {
    if (locked(...ink.filter(l => l.out))) return;
    withShapes(() => {
      let same = false;
      const done = apply((p) => onGlyph(p, current, (x) => { const next = flattenLayers(x, layerOps()); same = next === x; return next; }), t('Made the layers one'));
      if (same) toast(t('The layers could not be made one: the masters would no longer fit each other.'), { id: 'layer-merge' }); else if (done) setPointSel(new Set());
    });
  };
  const move = (l, to) => { if (change(x => moveLayer(x, l.id, to), t('Changed the order of layers'))) setPointSel(new Set()); };
  const step = (l, d) => { const i = layers.indexOf(l); let to = i + d; while (layers[to] && layers[to].kind === 'guides') to += d; if (layers[to]) move(l, to); };
  const canStep = (l, d) => { const i = layers.indexOf(l); let to = i + d; while (layers[to] && layers[to].kind === 'guides') to += d; return !!layers[to]; };
  const remove = (l) => {
    if (locked(l)) return;
    if (change(x => removeLayer(x, l.id), l.kind === 'picture' ? t('Removed the picture') : l.kind === 'sketch' ? t('Removed a sketch') : many ? t('Removed a layer') : t('Cleared the drawing'))) setPointSel(new Set());
  };
  const setMode = (l, mode) => { const go = () => set(l, { mode }, t('Changed how a layer joins the letter')); if (mode === 'add') go(); else withShapes(() => { go(); redraw(n => n + 1); }); };
  const send = () => {
    const l = layers.find(x => x.id === sending.id); const named = glyphsNamed(project, sending.text).filter(i => i !== current);
    // a letter built from parts has no drawing of its own to add to
    const built = l?.kind === 'ink' ? named.filter(i => project.glyphs[i].components?.length) : []; const to = named.filter(i => !built.includes(i));
    if (built.length) toast(t('Built from parts, so nothing was copied there: {names}. Decompose first.', { names: built.map(i => project.glyphs[i].name).join(', ') }), { id: 'layer-parts', duration: 6000 });
    if (built.length && !to.length) return;
    if (!l || !to.length) { toast(t('Write the letters to copy it to.'), { id: 'layer-send' }); return; }
    if (sending.move && locked(l)) return;
    if (apply((p) => copyLayerTo(p, current, l.id, to, { move: sending.move }), sending.move ? t('Moved a layer to {n}', { n: plural(to.length, 'glyph') }) : t('Copied a layer to {n}', { n: plural(to.length, 'glyph') }))) { toast.success(t('{name} is in {n} now.', { name: l.name, n: plural(to.length, 'glyph') }), { id: 'layer-send' }); if (sending.move) setPointSel(new Set()); }
    setSending(null);
  };
  const fromMaster = (l, name) => { if (locked(l)) return; if (!apply((p) => copyLayerFromMaster(p, current, l.id, name === mainName ? null : name, { to: master }), stepName(t('Copied a layer from {name}', { name })))) toast(t('Nothing to copy: {name} draws this layer the same, or with another number of shapes.', { name }), { id: 'layer-merge' }); };

  // the shapes of a layer: as the letter was always edited when it is one layer, else in their layer
  const editShapes = (l, fn, label) => {
    const why = whyNot(l); if (why) { toast(t(why), { id: 'layer-closed' }); return false; }
    if (plain) return applyShown(p => setOutline(p, current, { contours: fn(p.glyphs[current].contours) }), label);
    return apply(p => editLayer(p, current, l.id, fn, { master }), stepName(label));
  };
  const fold = (l) => { if (unfolded.has(l.id)) unfolded.delete(l.id); else unfolded.add(l.id); try { localStorage.setItem(KEY, JSON.stringify([...unfolded])); } catch { /* private mode */ } redraw(n => n + 1); };

  const add = (kind) => {
    if (kind === 'picture') { onPhoto(); return; }
    change(x => addLayer(x, { kind }, kind === 'ink' && hand?.kind === 'ink' ? { above: hand.id } : {}), kind === 'ink' ? t('Added a drawing layer') : t('Added a sketch layer'), { pick: true });
    setPointSel(new Set());
  };

  // dragging a row to another place (over the upper or the lower half of a row itself, not of the shapes listed under it)
  const dropOn = (l, e) => { e.preventDefault(); const b = (e.currentTarget.querySelector('[data-row]') || e.currentTarget).getBoundingClientRect(); const above = e.clientY < b.top + b.height / 2; if (drop?.id !== l.id || drop.above !== above) setDrop({ id: l.id, above }); };
  const dropped = (e) => {
    e.preventDefault(); const id = dragged.current; const at = drop; dragged.current = null; setDrag(null); setDrop(null);
    const l = layers.find(x => x.id === id); if (!l || !at || at.id === id) return;
    const rest = layers.filter(x => x.id !== id); const k = rest.findIndex(x => x.id === at.id); if (k < 0) return;
    move(l, at.above ? k + 1 : k);
  };

  const shapeRows = (l) => {
    const own = ownOf(g, l); const at = l.kind === 'ink' ? l.start : -1;
    if (!own.length) return <p className="pl-8 pr-2 py-1 text-[11px] text-gray-500 dark:text-gray-400">{t('Nothing drawn yet.')}</p>;
    return (
      <ul className="max-h-64 overflow-y-auto custom-scrollbar">
        {own.map((c, k) => {
          const i = at + k; const on = at >= 0 && picked.has(i); const hole = at >= 0 && signedArea(c) > 0 && !free.has(i); const off = l.hid?.includes(k); const fast = l.fix?.includes(k); const can = at >= 0 && !l.hide && !l.lock && !off && !fast;
          const free1 = () => { if (fast) toast(t('This shape is locked.'), { id: 'layer-closed' }); return !fast; };
          const pickIt = (e) => { if (!can) return; const keys = keysOfContours(g.contours, [i]); setPointSel(e.shiftKey || e.ctrlKey || e.metaKey ? (on ? new Set([...pointSel].filter(q => !keys.has(q))) : new Set([...pointSel, ...keys])) : keys); };
          const what = `${hole ? t('Hole') : t('Shape')} ${k + 1}`; const over = shape?.id === l.id && shape.at === k && shape.k !== k;
          const place = (from, to) => { if (to < 0 || to >= own.length || to === from) return; if (editShapes(l, (cs) => { const n = cs.slice(); n.splice(to, 0, ...n.splice(from, 1)); return n; }, t('Changed the order of shapes'))) setPointSel(new Set()); };
          const eye = () => { const was = pointSel; if (change(x => hideShapes(x, l.id, [k], !off), off ? t('Showed a shape') : t('Hid a shape')) && !off && at >= 0) { const keys = keysOfContours(g.contours, [i]); setPointSel(new Set([...was].filter(q => !keys.has(q)))); } };
          const bolt = () => { const was = pointSel; if (change(x => lockShapes(x, l.id, [k], !fast), fast ? t('Unlocked a shape') : t('Locked a shape')) && !fast && at >= 0) { const keys = keysOfContours(g.contours, [i]); setPointSel(new Set([...was].filter(q => !keys.has(q)))); } };
          const extra = cn('hidden group-hover:flex group-focus-within:flex', on || swiped === `${l.id}/${k}` ? '[@media(pointer:coarse)]:flex' : '[@media(pointer:coarse)]:hidden'); const small = 'w-6 h-6 [@media(pointer:coarse)]:w-9 [@media(pointer:coarse)]:h-9';
          return (
            <li key={k} data-shape={k} data-off={off ? '' : undefined} {...swipe(`${l.id}/${k}`)} draggable={own.length > 1 && !l.lock && !l.hide} onDragStart={(e) => { e.stopPropagation(); setShape({ id: l.id, k, at: k, above: true }); e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', what); } catch { /* some browsers */ } }} onDragEnd={() => setShape(null)}
              onDragOver={shape?.id === l.id ? (e) => { e.preventDefault(); e.stopPropagation(); const b = e.currentTarget.getBoundingClientRect(); const above = e.clientY < b.top + b.height / 2; if (shape.at !== k || shape.above !== above) setShape({ ...shape, at: k, above }); } : undefined}
              onDrop={shape?.id === l.id ? (e) => { e.preventDefault(); e.stopPropagation(); const { k: from, above } = shape; setShape(null); const to = above ? k : k + 1; place(from, to > from ? to - 1 : to); } : undefined}
              className={cn('group relative flex items-center rounded-md ml-5', shape?.id === l.id && shape.k === k && 'opacity-50', on ? 'bg-brand-100 dark:bg-brand-900' : 'hover:bg-gray-100 dark:hover:bg-gray-800')}>
              {over && <span aria-hidden="true" className={cn('absolute inset-x-1 h-0.5 rounded bg-brand-500 pointer-events-none z-10', shape.above ? '-top-px' : '-bottom-px')} />}
              <button type="button" onClick={pickIt} aria-pressed={at >= 0 ? on : undefined} title={own.length > 1 ? t('Drag to change the order; Alt+Up and Alt+Down with the keyboard') : undefined}
                onKeyDown={(e) => { const d = e.altKey ? { ArrowUp: -1, ArrowDown: 1 }[e.key] : 0; if (!d) return; e.preventDefault(); e.stopPropagation(); place(k, k + d); e.currentTarget.closest('ul')?.children[k + d]?.querySelector('button')?.focus(); }}
                className={cn('flex-1 min-w-0 flex items-center gap-2 pl-2 text-left text-xs', off || l.hide ? 'text-gray-400 dark:text-gray-500' : 'text-gray-700 dark:text-gray-200', ROW)}>
                <Shape contours={[c]} within={own} className={cn('w-6 h-6 shrink-0', hole && 'text-gray-400 dark:text-gray-500', off && 'opacity-40')} />
                <span className="flex-1 truncate">{what}</span><span className="text-[10px] text-gray-500 dark:text-gray-400 tabular-nums pr-1">{c.filter(p => p.on).length}</span>
              </button>
              <span className={extra}>
                <IconBtn icon={Copy} label="Duplicate" onClick={() => editShapes(l, cs => [...cs, c.map(p => ({ ...p, x: p.x + 20, y: p.y + 20 }))], t('Copied a shape'))} className={small} size={12} />
                <IconBtn icon={Trash2} label="Delete" onClick={() => { if (free1() && editShapes(l, cs => cs.filter((_, q) => q !== k), t('Deleted a shape'))) setPointSel(new Set()); }} className={small} size={12} />
              </span>
              {at >= 0 && <IconBtn icon={fast ? Lock : Unlock} label={t(fast ? 'Unlock {name}' : 'Lock {name}', { name: what })} data-shape-lock active={fast} onClick={bolt} className={cn(BTN, !fast && 'text-gray-400 dark:text-gray-500')} size={13} />}
              {at >= 0 && <IconBtn icon={off ? EyeOff : Eye} label={t(off ? 'Show {name}' : 'Hide {name}', { name: what })} data-eye onClick={eye} className={cn(BTN, !off && 'text-gray-400 dark:text-gray-500')} size={14} />}
            </li>
          );
        })}
      </ul>
    );
  };

  const menuOf = (l, close) => {
    const run = (fn) => () => { close(); fn(); };
    return (
      <>
        <Item onClick={run(() => setNaming(l.id))}>{t('Rename')}</Item>
        <Item onClick={run(() => { change(x => duplicateLayer(x, l.id), t('Duplicated a layer'), { pick: true }); })}>{t('Duplicate')}</Item>
        {l.kind !== 'picture' && <Item disabled={!canMerge(l)} title={canMerge(l) ? undefined : t('There is no layer below that it can become one with.')} onClick={run(() => mergeDown(l))}>{t('Merge down')}</Item>}
        {l.kind === 'ink' && <Item disabled={ink.filter(x => x.out).length < 2} onClick={run(flatten)}>{t('Flatten all')}</Item>}
        {l.kind === 'ink' && !!pointSel.size && <><Item title={t('The chosen shapes leave the font and stay as a sketch to look at')} onClick={run(() => shapesToSketch(l, true))}>{t('Send the chosen shapes to a sketch')}</Item><Item title={t('The chosen shapes stay, and a copy of them lies in a sketch')} onClick={run(() => shapesToSketch(l, false))}>{t('Copy the chosen shapes to a sketch')}</Item></>}
        {l.kind === 'ink' && <Item title={t('Keep it to look at and draw over; it leaves the font')} onClick={run(() => { if (!locked(l) && change(x => sendToSketch(x, l.id, { master }), t('Sent a layer to the sketches'), { pick: true })) setPointSel(new Set()); })}>{t('Send to sketch')}</Item>}
        {l.kind === 'sketch' && linesOf(l).length > 0 && <Item title={t('Each line becomes a shape; lines whose ends meet become one')} onClick={run(() => { if (!locked(l) && !change(x => closeSketch(x, l.id, { reach: project.upm / 50 }), t('Closed the open lines'))) toast(t('These lines enclose nothing.'), { id: 'layer-merge' }); })}>{t('Close every open line ({n})', { n: linesOf(l).length })}</Item>}
        {l.kind === 'sketch' && <Item disabled={l.contours.length <= l.open.length} title={t('Its closed shapes become a drawing layer')} onClick={run(() => { if (!locked(l)) change(x => sketchToInk(x, l.id), t('Made a sketch ink'), { pick: true }); })}>{t('Use as ink')}</Item>}
        {l.kind === 'picture' && <Item onClick={run(() => { onPick(current, { pic: l.id }); onTrace(); })}>{t('Trace the picture')}</Item>}
        {l.kind === 'ink' && <Item disabled={!l.n} title={t('Heavier, round corners or slanted, and the plain shapes are kept')} onClick={run(() => setEffectsOf(l.id))}>{t('Effects…')}</Item>}
        <Item onClick={run(() => setSending({ id: l.id, text: '', move: false }))}>{t('Copy to other letters…')}</Item>
        {l.kind === 'ink' && l.n > 1 && <Item disabled={!l.hid.length} onClick={run(() => change(x => hideShapes(x, l.id, null, false), t('Showed every shape of a layer')))}>{t('Show every shape')}</Item>}
        {l.kind === 'ink' && l.fix.length > 0 && <Item onClick={run(() => change(x => lockShapes(x, l.id, null, false), t('Unlocked every shape of a layer')))}>{t('Unlock every shape')}</Item>}
        {l.kind === 'ink' && (
          <>
            <Rule />
            <Item checked={l.out} title={t('Off: the layer stays in the drawing and is left out of the font')} onClick={run(() => set(l, { out: !l.out }, l.out ? t('Left a layer out of the font') : t('Put a layer in the font')))}>{t('In the font')}</Item>
            <Head>{t('How it joins the letter')}</Head>
            {MODES.map(([mode, label, hint]) => <Item key={mode} checked={l.mode === mode} title={t(hint)} onClick={run(() => setMode(l, mode))}>{t(label)}</Item>)}
            {masters.length > 0 && many && (
              <>
                <Rule />
                {[mainName, ...masters.map(m => m.name)].filter(name => name !== (master || mainName)).map(name => <Item key={name} onClick={run(() => fromMaster(l, name))}>{t('Copy this layer from {name}', { name })}</Item>)}
              </>
            )}
          </>
        )}
        <Rule />
        <Item disabled={!canStep(l, 1)} onClick={run(() => step(l, 1))}>{t('Move up')}</Item>
        <Item disabled={!canStep(l, -1)} onClick={run(() => step(l, -1))}>{t('Move down')}</Item>
        <Rule />
        <Item danger onClick={run(() => remove(l))}>{l.kind === 'ink' && !many ? t('Clear') : t('Remove')}</Item>
      </>
    );
  };

  const opacityOf = (l, low, label) => (
    <label className="flex items-center gap-2 text-[11px] text-gray-500 dark:text-gray-400">{t('Opacity')}
      <input type="range" min={low} max={100} value={Math.round((l.kind === 'picture' ? pictureShown(l, !g.contours.length && !g.components?.length) : l.opacity) * 100)} onChange={(e) => set(l, { opacity: l.kind === 'picture' ? chosenOpacity(Number(e.target.value) / 100) : Number(e.target.value) / 100 }, label, { merge: true })} className="flex-1 min-w-0 accent-brand-600" />
    </label>
  );

  return (
    <Panel id="layers" title="Layers" summary={plural(shownRows.length, 'layer')}>
      <ul className="-mx-1.5" onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDrop(null); }}>
        {shownRows.map((l) => {
          const mine = l.kind === 'picture' ? pic?.id === l.id : hand?.id === l.id;
          const open = l.kind === 'ink' && unfolded.has(l.id); const parts = l.kind === 'ink' && !many ? g.components || [] : [];
          const count = l.kind === 'ink' ? l.n : l.kind === 'sketch' ? l.contours.length : 0;
          const pickRow = () => { onPick(current, l.kind === 'picture' ? { pic: l.id } : { ink: l.id }); if (l.kind !== 'picture' && l.id !== hand?.id) setPointSel(new Set()); };
          return (
            <li key={l.id} data-layer={l.id} data-kind={l.kind} data-shapes={count} className="relative" onDragOver={drag && l.kind !== 'guides' ? e => dropOn(l, e) : undefined} onDrop={drag ? dropped : undefined}>
              {drop?.id === l.id && drag !== l.id && <span aria-hidden="true" className={cn('absolute inset-x-1 h-0.5 rounded bg-brand-500 pointer-events-none z-10', drop.above ? '-top-px' : '-bottom-px')} />}
              <div
                data-row {...swipe(l.kind === 'guides' ? null : l.id)} draggable={l.kind !== 'guides' && naming !== l.id && shownRows.length > 1} onDragStart={(e) => { dragged.current = l.id; setDrag(l.id); e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', l.name); } catch { /* some browsers */ } }} onDragEnd={() => { dragged.current = null; setDrag(null); setDrop(null); }}
                className={cn('group/row flex items-center rounded-md pr-0.5', ROW, mine ? 'bg-brand-50 dark:bg-brand-900/40 ring-1 ring-inset ring-brand-200 dark:ring-brand-800' : 'hover:bg-gray-100 dark:hover:bg-gray-800', drag === l.id && 'opacity-50')}>
                {l.kind === 'ink'
                  ? <button type="button" onClick={() => fold(l)} aria-expanded={open} aria-label={t(open ? 'Hide the shapes of {name}' : 'Show the shapes of {name}', { name: l.name })} title={t(open ? 'Hide its shapes' : 'Show its shapes')} className={`shrink-0 w-5 self-stretch inline-flex items-center justify-center text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 [@media(pointer:coarse)]:w-7`}>{open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}</button>
                  : <span className={`shrink-0 w-5 [@media(pointer:coarse)]:w-7`} />}
                {naming === l.id ? (
                  <input
                    autoFocus defaultValue={l.name} aria-label={t('Name of the layer')} maxLength={40} onFocus={e => e.target.select()}
                    onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') e.target.blur(); if (e.key === 'Escape') { e.target.value = l.name; e.target.blur(); } }}
                    onBlur={(e) => { const name = e.target.value.trim(); setNaming(null); if (name && name !== l.name) change(x => renameLayer(x, l.id, name), t('Renamed a layer')); }}
                    className="flex-1 min-w-0 h-6 px-1.5 rounded border border-brand-400 bg-white dark:bg-gray-950 text-xs text-gray-900 dark:text-gray-100 outline-none" />
                ) : (
                  <button type="button" onClick={l.kind === 'guides' ? undefined : pickRow} onDoubleClick={l.kind === 'guides' ? undefined : () => setNaming(l.id)} aria-pressed={l.kind === 'guides' ? undefined : mine} title={l.kind === 'guides' ? t('The guides of this letter') : l.kind === 'picture' ? t('Take this picture in hand') : mine ? t('What you draw goes here') : t('Draw in this layer')}
                    className={cn('flex-1 min-w-0 self-stretch flex items-center gap-1.5 text-left text-xs', l.hide ? 'text-gray-400 dark:text-gray-500' : 'text-gray-800 dark:text-gray-100', l.kind === 'guides' && 'cursor-default')}>
                    {l.kind === 'picture' ? (l.src ? <img src={l.src} alt="" draggable={false} className="w-5 h-5 shrink-0 object-cover rounded border border-gray-200 dark:border-gray-700" /> : <ImagePlus size={14} className="shrink-0 w-5" />)
                      : l.kind === 'guides' ? <Ruler size={14} className="shrink-0 w-5 text-gray-400" />
                      : count ? <Shape contours={ownOf(g, l)} within={l.kind === 'sketch' ? [...g.contours, ...ownOf(g, l)] : g.contours} className={cn('w-5 h-5 shrink-0', l.kind === 'sketch' && 'text-sky-400')} style={l.kind === 'sketch' && l.tint ? { color: l.tint } : undefined} />
                      : l.kind === 'sketch' ? <Pencil size={13} className="shrink-0 w-5 text-sky-500" /> : <PenLine size={13} className="shrink-0 w-5 text-gray-400" />}
                    <span className={cn('truncate min-w-[2.75rem]', mine && 'font-semibold')}>{t(l.name)}</span>
                    {l.kind === 'ink' && l.mode === 'cut' && <span title={t('Cut out of the layers below')} className="shrink-0 px-1 rounded text-[10px] leading-4 bg-rose-100 text-rose-700 dark:bg-rose-900/60 dark:text-rose-200">{t('Cut')}</span>}
                    {l.kind === 'ink' && l.mode === 'keep' && <span title={t('Only where it lies over the layers below')} className="shrink-0 px-1 rounded text-[10px] leading-4 bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-200">{t('Overlap')}</span>}
                    {l.kind === 'ink' && !l.out && <span title={t('Left out of the font')} className="shrink-0 px-1 rounded text-[10px] leading-4 bg-brand-100 text-brand-700 dark:bg-brand-900/50 dark:text-brand-300">{t('Not in font')}</span>}
                    {l.kind === 'sketch' && l.name !== 'Sketch' && <span title={t('To look at and draw over: not in the font')} className="shrink-0 text-[10px] text-gray-400 dark:text-gray-500">{t('sketch')}</span>}
                    {count > 0 && l.kind !== 'picture' && !(l.kind === 'ink' && (l.mode !== 'add' || !l.out)) && <span title={plural(count, 'shape')} className="ml-auto shrink-0 pr-0.5 text-[10px] tabular-nums text-gray-600 dark:text-gray-300">{count}</span>}
                  </button>
                )}
                {swiped === l.id && <><IconBtn icon={Copy} label={t('Duplicate {name}', { name: l.name })} data-swiped="copy" onClick={() => { setSwiped(null); change(x => duplicateLayer(x, l.id), t('Duplicated a layer'), { pick: true }); }} className={BTN} size={14} /><IconBtn icon={Trash2} label={t('Delete {name}', { name: l.name })} data-swiped="delete" onClick={() => { setSwiped(null); remove(l); }} className={cn(BTN, 'text-red-600 dark:text-red-400')} size={14} /></>}
                {l.kind === 'ink' && l.fx && <button type="button" data-effects-mark onClick={() => setEffectsOf(effects === l.id ? null : l.id)} aria-expanded={effects === l.id} title={t(l.fx.off ? 'This layer has effects, switched off now' : 'This layer has effects')} className={cn('shrink-0 self-stretch px-1.5 text-[10px] font-semibold', l.fx.off ? 'text-gray-500 dark:text-gray-400 line-through' : 'text-brand-700 dark:text-brand-300')}>{t('Effects')}</button>}
                <IconBtn icon={l.hide ? EyeOff : Eye} label={t(l.hide ? 'Show {name}' : 'Hide {name}', { name: l.name })} onClick={() => { set(l, { hide: !l.hide }, l.hide ? t('Showed a layer') : t('Hid a layer')); if (!l.hide) setPointSel(new Set()); }} className={cn(BTN, !l.hide && 'text-gray-400 dark:text-gray-500')} size={14} />
                <IconBtn icon={l.lock ? Lock : Unlock} label={t(l.lock ? 'Unlock {name}' : 'Lock {name}', { name: l.name })} active={l.lock} onClick={() => { set(l, { lock: !l.lock }, l.lock ? t('Unlocked a layer') : t('Locked a layer')); if (!l.lock) setPointSel(new Set()); }} className={cn(BTN, !l.lock && 'text-gray-400 dark:text-gray-500')} size={14} />
                {l.kind === 'guides' ? <span className={cn('shrink-0', BTN)} /> : (
                  <Popover align="right" menu={t('Layer {name}', { name: l.name })} className="w-56 py-1" button={({ toggle, aria }) => <IconBtn icon={MoreHorizontal} label={t('More for {name}', { name: l.name })} onClick={toggle} className={BTN} size={15} {...aria} />}>
                    {({ close }) => menuOf(l, close)}
                  </Popover>
                )}
              </div>
              {l.kind === 'ink' && effects === l.id && <LayerEffects g={g} layer={l} change={change} onClose={() => setEffectsOf(null)} onNewPoints={() => { if (pointSel.size) setPointSel(new Set()); }} />}
              {sending?.id === l.id && (
                <form className="pl-6 pr-1 py-1.5 space-y-1.5" onSubmit={(e) => { e.preventDefault(); send(); }}>
                  <input autoFocus value={sending.text} onChange={e => setSending(s => ({ ...s, text: e.target.value }))} onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') setSending(null); if (e.key === 'Enter') { e.preventDefault(); send(); } }} placeholder={t('Letters, or /names')} aria-label={t('Letters to copy the layer to')}
                    className="w-full h-7 px-2 rounded-md border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-950 text-xs text-gray-900 dark:text-gray-100" />
                  <div className="flex items-center gap-2">
                    <label className="flex-1 flex items-center gap-1 text-[11px] text-gray-500 dark:text-gray-400"><input type="checkbox" checked={sending.move} onChange={e => setSending(s => ({ ...s, move: e.target.checked }))} className="accent-brand-600" />{t('Take it out of this letter')}</label>
                    <button type="button" onClick={() => setSending(null)} className="h-7 px-2 rounded-md text-[11px] text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800">{t('Cancel')}</button>
                    <button type="submit" className="h-7 px-2.5 rounded-md text-[11px] font-semibold bg-brand-600 text-onpress hover:bg-press/85">{sending.move ? t('Move') : t('Copy')}</button>
                  </div>
                </form>
              )}
              {l.kind === 'sketch' && mine && (
                <div className="pl-6 pr-1 py-1.5 space-y-1.5">
                  {opacityOf(l, 5, t('Sketch opacity'))}
                  <div className="flex items-center gap-1.5" role="group" aria-label={t('Colour of the sketch')}>
                    <span className="text-[11px] text-gray-500 dark:text-gray-400 mr-1">{t('Colour')}</span>
                    {TINTS.map(([c, name]) => <button key={name} type="button" aria-label={t(name)} title={t(name)} aria-pressed={(l.tint || '') === c} onClick={() => set(l, { tint: c || null }, t('Changed the colour of a sketch'))} className={cn(`w-5 h-5 [@media(pointer:coarse)]:w-7 [@media(pointer:coarse)]:h-7 rounded-full border`, (l.tint || '') === c ? 'border-gray-900 dark:border-white ring-2 ring-brand-300' : 'border-gray-300 dark:border-gray-600')} style={{ background: c || '#38bdf8' }} />)}
                  </div>
                  <p className="text-[11px] leading-snug text-gray-500 dark:text-gray-400">{t('What you draw now goes into this sketch, not into the font.')}</p>
                </div>
              )}
              {l.kind === 'picture' && mine && l.src && (
                <div className="pl-6 pr-1 py-1.5 space-y-1.5">
                  {opacityOf(l, 10, t('Picture opacity'))}
                  <div className="grid grid-cols-4 gap-1.5">
                    {[['x', 'X'], ['y', 'Y'], ['w', 'W'], ['h', 'H']].map(([k, label]) => (
                      <NumberField key={k} label={label} value={l[k]} disabled={l.lock /* (as on the canvas: a locked picture stays where it is) */} min={k === 'w' || k === 'h' ? 10 : -100000} onChange={(v) => { const ratio = l.w / Math.max(1, l.h); set(l, k === 'w' ? { w: v, h: Math.max(1, Math.round(v / ratio)) } : k === 'h' ? { h: v, w: Math.max(1, Math.round(v * ratio)) } : { [k]: v }, k === 'w' || k === 'h' ? t('Resized the picture') : t('Moved the picture')); }} />
                    ))}
                  </div>
                  <button type="button" onClick={() => { onPick(current, { pic: l.id }); onTrace(); }} className="w-full flex items-center justify-center gap-1.5 h-7 rounded-md text-[11px] font-semibold bg-brand-600 text-onpress hover:bg-press/85"><ScanLine size={13} /> {t('Trace the picture')}</button>
                </div>
              )}
              {parts.length > 0 && open && (
                <ul>
                  {parts.map((c, i) => (
                    <li key={i} className="ml-5"><button type="button" onClick={() => onOpenGlyph(c.glyph)} title={t('Draw this part')} className={cn('w-full flex items-center gap-2 px-2 rounded-md text-left text-xs text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800', ROW)}>
                      <Shape contours={resolveContours(shown, c.glyph)} className="w-6 h-6 shrink-0" /><span className="flex-1 truncate">{shown.glyphs[c.glyph]?.name}</span><Link2 size={12} className="text-quiet" /><span className="text-[10px] text-gray-500 dark:text-gray-400 tabular-nums">{c.dx}, {c.dy}</span>
                    </button></li>
                  ))}
                </ul>
              )}
              {open && !parts.length && shapeRows(l)}
            </li>
          );
        })}
      </ul>
      <div className="flex items-center gap-1 mt-1.5 -mx-0.5" role="group" aria-label={t('Add a layer')}>
        {[['ink', 'Drawing', 'Drawing layer'], ['sketch', 'Sketch', 'Sketch layer'], ['picture', 'Photo', 'Photo']].map(([kind, label, full]) => (
          <button key={kind} type="button" onClick={() => add(kind)} aria-label={t('Add: {what}', { what: t(full) })} title={kind === 'ink' ? t('A new layer to draw in, above this one') : kind === 'sketch' ? t('A layer to sketch in: it is not in the font') : t('A photo or scan to trace')}
            className={`flex-1 min-w-0 inline-flex items-center justify-center gap-1 h-7 [@media(pointer:coarse)]:h-10 rounded-md border border-gray-200 dark:border-gray-700 text-[11px] text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800`}>
            <Plus size={12} className="shrink-0 text-gray-400" /><span className="truncate">{t(label)}</span>
          </button>
        ))}
      </div>
    </Panel>
  );
};

export default LayersPanel;
