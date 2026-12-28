// The lasting effects of a drawing layer (layerEffects.js), under its row in the Layers panel: heavier, round corners,
// slanted. The outline follows the sliders; the plain shapes are kept, so nothing here is ever final.

import React, { useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { useT } from '../fontlab/i18n';
import { loadPathOps, pathOpsReady } from '../fontlab/engine/pathops';
import { shapes } from '../fontlab/engine/shapeWorker';
import { inkDraft } from './inkDraft';
import { EFFECTS, anyEffect, cleanEffects, effectLists, effectView, keepEffects, knowEffects, needsShapes, setEffects } from '../fontlab/engine/layerEffects';
import NumberField from './NumberField';

const HINTS = { weight: 'Units added on every side; to the left takes away', round: 'How far every corner is rounded, in units', slant: 'Degrees, to the right; to the left leans back' };
const btn = 'h-7 [@media(pointer:coarse)]:h-10 px-2 rounded-md text-[11px] font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-40';

/** `g`: the letter as it is shown; `layer`: from layersOf; `change(fn, label, { merge })`: changes the letter (LayersPanel); `onNewPoints`: the outline has other points now, so none is chosen. */
const LayerEffects = ({ g, layer, change, onClose, onNewPoints }) => {
  const t = useT(); const fx = cleanEffects(layer.fx); const off = !!layer.fx?.off; const marked = layer.hid.length > 0 || layer.fix.length > 0;
  const [ready, setReady] = useState(pathOpsReady()); // (a slider must answer at once: the shape tools are fetched when the panel opens)
  useEffect(() => { if (ready) return undefined; let on = true; loadPathOps().then(() => on && setReady(true)).catch(() => toast.error(t('The shape tools could not load.'))); return () => { on = false; }; }, [ready, t]);
  const put = (next, label, opts) => {
    if (layer.lock) { toast(t('This layer is locked.'), { id: 'layer-closed' }); return; }
    if (needsShapes(next) && !pathOpsReady()) return;
    let no = false; change((x) => { const made = setEffects(x, layer.id, next); no = !made; return made || x; }, label, opts); if (!no) onNewPoints?.();
    if (no) toast(t(next.weight < 0 ? 'Not possible here: the strokes are too thin for that, or the masters would no longer fit each other.' : 'Not possible here: the masters would no longer fit each other.'), { id: 'layer-effects' });
  };
  // while a slider moves the canvas shows what the worker makes of its newest place; the letter is changed once, when it is let go
  const [hand, setHand] = useState(null); const now = useRef({ next: null, view: null, busy: false, made: null }); const [draft] = useState(inkDraft); useEffect(() => () => draft.back(), [draft]);
  const look = () => {
    const q = now.current; if (q.busy || !q.next || !q.view || q.made === q.next) return; const next = q.next; q.busy = true;
    const got = anyEffect(next) ? shapes.run('effects', { contours: q.view.plain, fx: next, same: q.view.same }, { key: 'effects' }) : Promise.resolve(q.view.plain);
    got.then((made) => { q.busy = false; q.made = next; if (q.next && made.length) draft.show(q.view.of(made)); look(); }, () => { q.busy = false; q.made = next; look(); });
  };
  const waits = useRef(null); // let go, and the worker still at it: { now } does it at once
  const slide = (key, v) => { if (layer.lock) { toast(t('This layer is locked.'), { id: 'layer-closed' }); return; } const q = now.current; if (!q.next) { q.view = effectView(g, layer.id); q.made = null; } q.next = { ...(q.next || fx), [key]: v }; setHand(q.next); look(); };
  // let go: the worker works out the outline of every master, then the letter is changed. Anything the hand does meanwhile has it changed first
  const letGo = () => {
    const q = now.current; const { next } = q; if (!next) return; q.next = null; q.view = null;
    const stops = ['pointerdown', 'keydown']; let done = false;
    const finish = () => { if (done) return; done = true; waits.current = null; stops.forEach(n => window.removeEventListener(n, finish, true)); draft.back(); putNow.current(next, t('Effects of a layer')); setHand(null); }; // (both before the screen is painted again)
    const lists = anyEffect(next) ? effectLists(g, layer.id) : []; if (!lists.length) { finish(); return; }
    waits.current = finish; stops.forEach(n => window.addEventListener(n, finish, true)); const same = lists.length > 1;
    Promise.all(lists.map(contours => shapes.run('effects', { contours, fx: next, same }, { key: 'effects' }).then(made => knowEffects(contours, next, same, made)))).then(finish, finish);
  };
  const putNow = useRef(put); useEffect(() => { putNow.current = put; }); useEffect(() => () => waits.current?.(), []);
  // (the browser says "change" when a slider is let go or a key moved it; React's onChange is every step of it)
  const box = useRef(null); const end = useRef(letGo); useEffect(() => { end.current = letGo; });
  useEffect(() => { const el = box.current; const on = (e) => { if (e.target.matches?.('[data-effect]')) end.current(); }; const says = ['change', 'pointerup', 'pointercancel', 'focusout']; says.forEach(n => el?.addEventListener(n, on)); return () => says.forEach(n => el?.removeEventListener(n, on)); }, []);
  return (
    <div ref={box} data-layer-effects={layer.id} className="pl-6 pr-1 py-1.5 space-y-1.5">
      {marked ? <p className="text-[11px] leading-snug text-gray-600 dark:text-gray-300">{t('Some shapes of this layer are hidden or locked one by one. Show and unlock them first.')}</p> : EFFECTS.map(({ key, name, least, most }) => (
        <div key={key} className="flex items-center gap-2" title={t(HINTS[key])}>
          <span className="w-[5.5rem] shrink-0 text-[11px] text-gray-600 dark:text-gray-300">{t(name)}</span>
          <input type="range" data-effect={key} aria-label={t(name)} min={least} max={most} value={(hand || fx)[key]} disabled={!ready} onChange={e => slide(key, Number(e.target.value))} className="flex-1 min-w-0 h-7 [@media(pointer:coarse)]:h-10 accent-brand-600" />
          <NumberField value={(hand || fx)[key]} min={least} max={most} disabled={!ready} ariaLabel={t(name)} onChange={v => put({ ...fx, [key]: v }, t('Effects of a layer'))} className="w-12 shrink-0" />
        </div>
      ))}
      {!marked && anyEffect(fx) && (
        <>
          <p className="text-[11px] leading-snug text-gray-500 dark:text-gray-400">{t(off ? 'You see the plain shapes now, and can change them. The effects come back when you switch them on.' : 'What you draw here gets the effects too. To change points, show the plain shapes first: else the effects become part of the shape.')}</p>
          <label className="flex items-center gap-2 h-7 [@media(pointer:coarse)]:h-10 text-[11px] text-gray-700 dark:text-gray-200"><input type="checkbox" data-effect-off checked={off} onChange={() => put({ ...fx, off: !off }, off ? t('Effects of a layer on') : t('Effects of a layer off'))} className="accent-brand-600" />{t('Show the plain shapes')}</label>
        </>
      )}
      <div className="flex flex-wrap items-center gap-1">
        {!marked && anyEffect(fx) && <button type="button" data-effect-none className={btn} onClick={() => put({}, t('Took the effects off a layer'))}>{t('Take off')}</button>}
        {!marked && anyEffect(fx) && !off && <button type="button" data-effect-keep className={btn} title={t('The shapes stay as they look now, and can no longer be made plain')} onClick={() => { if (!layer.lock) change(x => keepEffects(x, layer.id), t('Made the effects part of the shape')); }}>{t('Keep as it looks')}</button>}
        <button type="button" className={`${btn} ml-auto`} onClick={onClose}>{t('Close')}</button>
      </div>
    </div>
  );
};
export default LayerEffects;
