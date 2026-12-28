// The lasting effects of a drawing layer (layerEffects.js), under its row in the Layers panel: heavier, round corners,
// slanted. The outline follows the sliders; the plain shapes are kept, so nothing here is ever final.

import React, { useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { useT } from '../fontlab/i18n';
import { loadPathOps, pathOpsReady } from '../fontlab/engine/pathops';
import { EFFECTS, anyEffect, cleanEffects, keepEffects, needsShapes, setEffects } from '../fontlab/engine/layerEffects';
import NumberField from './NumberField';

const HINTS = { weight: 'Units added on every side; to the left takes away', round: 'How far every corner is rounded, in units', slant: 'Degrees, to the right; to the left leans back' };
const btn = 'h-7 [@media(pointer:coarse)]:h-10 px-2 rounded-md text-[11px] font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-40';

/** `layer`: from layersOf; `change(fn, label, { merge })`: changes the letter (LayersPanel); `onNewPoints`: the outline has other points now, so none is chosen. */
const LayerEffects = ({ layer, change, onClose, onNewPoints }) => {
  const t = useT(); const fx = cleanEffects(layer.fx); const off = !!layer.fx?.off; const marked = layer.hid.length > 0 || layer.fix.length > 0;
  const [ready, setReady] = useState(pathOpsReady()); // (a slider must answer at once: the shape tools are fetched when the panel opens)
  useEffect(() => { if (ready) return undefined; let on = true; loadPathOps().then(() => on && setReady(true)).catch(() => toast.error(t('The shape tools could not load.'))); return () => { on = false; }; }, [ready, t]);
  const put = (next, label, opts) => {
    if (layer.lock) { toast(t('This layer is locked.'), { id: 'layer-closed' }); return; }
    if (needsShapes(next) && !pathOpsReady()) return;
    let no = false; change((x) => { const made = setEffects(x, layer.id, next); no = !made; return made || x; }, label, opts); if (!no) onNewPoints?.();
    if (no) toast(t(next.weight < 0 ? 'Not possible here: the strokes are too thin for that, or the masters would no longer fit each other.' : 'Not possible here: the masters would no longer fit each other.'), { id: 'layer-effects' });
  };
  // the slider goes with the hand at once; the outline, which is more work, takes the newest place when it is ready for one
  const [hand, setHand] = useState(null); const newest = useRef(null); const timer = useRef(0);
  const slide = (key, v) => {
    const next = { ...(newest.current || fx), [key]: v }; newest.current = next; setHand(next); if (timer.current) return;
    timer.current = setTimeout(() => { const to = newest.current; timer.current = 0; newest.current = null; put(to, t('Effects of a layer'), { merge: true }); setHand(null); }, 50);
  };
  return (
    <div data-layer-effects={layer.id} className="pl-6 pr-1 py-1.5 space-y-1.5">
      {marked ? <p className="text-[11px] leading-snug text-gray-600 dark:text-gray-300">{t('Some shapes of this layer are hidden or locked one by one. Show and unlock them first.')}</p> : EFFECTS.map(({ key, name, least, most }) => (
        <div key={key} className="flex items-center gap-2" title={t(HINTS[key])}>
          <span className="w-[5.5rem] shrink-0 text-[11px] text-gray-600 dark:text-gray-300">{t(name)}</span>
          <input type="range" data-effect={key} aria-label={t(name)} min={least} max={most} value={(hand || fx)[key]} disabled={!ready} onChange={e => slide(key, Number(e.target.value))} className="flex-1 min-w-0 h-7 [@media(pointer:coarse)]:h-10 accent-brand-600" />
          <NumberField value={fx[key]} min={least} max={most} disabled={!ready} ariaLabel={t(name)} onChange={v => put({ ...fx, [key]: v }, t('Effects of a layer'))} className="w-12 shrink-0" />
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
