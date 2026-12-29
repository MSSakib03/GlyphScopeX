// What stands pale behind the letters of a script, and how strong (W1): the type that was chosen, a font of one's own, the
// device's font, or nothing. In the panels beside the canvas and on Info, Type of design.

import React, { useEffect, useRef } from 'react';
import toast from 'react-hot-toast';
import { cn } from '../utils/utils';
import { guideUrl } from '../utils/nav';
import { Button } from '../components/UIComponents';
import { useT } from '../fontlab/i18n';
import { setSource, sourceOf } from '../fontlab/engine/source';
import { typeOf, typeScript, typesOf } from '../fontlab/engine/fontTypes';
import { SCRIPT_BY_ID, mainScriptOf, scriptOf } from '../fontlab/engine/scripts';
import { keepOwnModel, modelInfo, modelList, useModels } from '../fontlab/models';
import { ghostSource, modelChoice, paleOf } from './ghost';
import { LICENCE_LINE } from './typeFacts';

/** `gid`: the letter in hand, whose script is meant; `script`: that of a page. */
const ModelPanel = ({ project, apply, gid = null, script: asked = null, onType = null }) => {
  const t = useT(); useModels(); useEffect(() => { modelList().catch(() => { /* offline: the names come later */ }); }, []); const file = useRef(null);
  const g = gid !== null ? project.glyphs[gid] : null; const pale = g ? paleOf(project, g) : null; const own = g?.unicodes?.length ? typeScript(scriptOf(g.unicodes[0])) : null; const script = asked || pale?.script || (own && typesOf(own).length ? own : typeScript(mainScriptOf(project)));
  const pick = modelChoice(project, script); const src = ghostSource(project, script); const type = typeOf(project, script) || typesOf(script)[0]; const info = src.kind === 'model' ? modelInfo(src.key) : null;
  const set = (patch, label) => apply(p => { const s = sourceOf(p).settings || {}; return setSource(p, { settings: { ...s, model: { ...(s.model || {}), [script]: { ...(s.model?.[script] || {}), ...patch } } } }); }, label, { record: !('strength' in patch), merge: 'strength' in patch ? 'model' : undefined });
  const take = async (f) => { if (!f) return; try { const { id, name } = await keepOwnModel(f); set({ from: 'own', id, name }, `${name} behind the letters`); } catch { toast.error(t('That file could not be read as a font.')); } };
  const ways = [['type', t('This type: {n}', { n: type ? t(type.en) : '' })], ['own', pick.name && pick.from === 'own' ? pick.name : t('A font of my own…')], ['system', t('My device’s font')], ['none', t('Nothing')]];
  return (
    <div className="space-y-2" data-model-panel={script}>
      <div role="radiogroup" aria-label={t('What stands behind the letters of {n}', { n: SCRIPT_BY_ID[script]?.name || script })} className="space-y-0.5">{ways.map(([id, label]) => <label key={id} className="flex items-center gap-2 text-xs text-gray-800 dark:text-gray-100 min-h-7 [@media(pointer:coarse)]:min-h-10 cursor-pointer"><input type="radio" name={`model-${script}`} checked={pick.from === id} onChange={() => (id === 'own' ? file.current?.click() : set({ from: id }, 'Another pale letter'))} onClick={() => { if (id === 'own' && pick.from === 'own') file.current?.click(); }} className="accent-brand-600" />{label}</label>)}</div>
      <input ref={file} type="file" accept=".ttf,.otf,.woff,.woff2" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; take(f); }} />
      {pick.from !== 'none' && <label className="flex items-center gap-2 text-xs text-gray-700 dark:text-gray-200"><span className="shrink-0">{t('Strength')}</span><input type="range" min={5} max={60} value={pick.strength} onChange={e => set({ strength: Number(e.target.value) }, 'Strength of the pale letter')} aria-label={t('Strength of the pale letter')} className="flex-1 min-w-0 accent-brand-600 [@media(pointer:coarse)]:h-10" /><span className="w-9 text-right tabular-nums">{pick.strength}%</span></label>}
      {pale?.state === 'coming' && <p role="status" className="text-[11px] text-gray-600 dark:text-gray-300">{t('The model is coming…')}</p>}{pale?.say && <p className={cn('text-[11px] text-amber-700 dark:text-amber-300')}>{pale.say}</p>}
      {src.lacks && src.kind === 'none' && <p className="text-[11px] text-amber-700 dark:text-amber-300">{t('There is no open font of this type. Choose a font of your own to have it behind the letters.')}</p>}
      {info && <p className="text-[11px] leading-snug text-gray-500 dark:text-gray-400"><b className="font-medium text-gray-700 dark:text-gray-200">{info.family}</b> ({info.licence}). {t(LICENCE_LINE)} <a href={guideUrl(`/models/licences/${info.id}.txt`)} target="_blank" rel="noreferrer" className="inline-flex items-center [@media(pointer:coarse)]:min-h-10 text-brand-700 dark:text-brand-300 hover:underline">{t('Its licence')}</a></p>}
      {pick.from === 'own' && <p className="text-[11px] text-gray-500 dark:text-gray-400">{t('Your font stays on this device and is not put into the project. Look at its licence before you follow its shapes.')}</p>}
      {onType && <Button size="xs" variant="outline" onClick={onType}>{t('Another type of design…')}</Button>}
    </div>
  );
};

export default ModelPanel;
