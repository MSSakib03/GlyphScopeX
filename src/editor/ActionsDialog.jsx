import React, { useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { Wand2, X, Search, Loader2, ListPlus, Download, Upload, Play } from 'lucide-react';
import { Button } from '../components/UIComponents';
import { cn, plural } from '../utils/utils';
import { fieldCls, labelCls, glyphPath, verticalFrame } from '../fontlab/labUtils';
import { ACTIONS, defaultsOf, runAction, actionReady, actionById, runActionSet, listActionSets, saveActionSet, removeActionSet, actionSetToJson, actionSetFromJson } from '../fontlab/engine/effects';
import { loadPathOps } from '../fontlab/engine/pathops';

const Thumb = ({ project, gid, frame }) => {
  const g = project.glyphs[gid];
  const w = Math.max(g.advance, project.upm * 0.3);
  return (
    <svg viewBox={`0 ${-frame.top} ${w} ${frame.top - frame.bottom}`} height={96} width={Math.max(36, (96 * w) / (frame.top - frame.bottom))} aria-hidden="true">
      <rect x={0} y={-frame.top} width={g.advance} height={frame.top - frame.bottom} className="fill-gray-50 dark:fill-gray-800/40" />
      <path d={glyphPath(project, gid)} transform="scale(1 -1)" className="fill-gray-900 dark:fill-gray-100" />
    </svg>
  );
};

/**
 * Actions (FontLab Actions, FontForge Element menu): pick an effect or a clean-up, set it, see
 * it on a few glyphs, then run it on the selection or the whole font as one undo step.
 */
const ActionsDialog = ({ project, apply, selection, onClose, initial = 'weight' }) => {
  const [id, setId] = useState(initial);
  const [settings, setSettings] = useState(() => Object.fromEntries(ACTIONS.map(a => [a.id, defaultsOf(a)])));
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState(selection.size ? 'selected' : 'all');
  const [ready, setReady] = useState(false);
  const [steps, setSteps] = useState([]);
  const [sets, setSets] = useState(() => listActionSets());
  const [setName, setSetName] = useState('');
  const action = ACTIONS.find(a => a.id === id);
  const s = settings[id];
  const frame = useMemo(() => verticalFrame(project), [project]);

  useEffect(() => {
    let live = true;
    loadPathOps().then(() => live && setReady(true)).catch(() => live && setReady(false));
    return () => { live = false; };
  }, []);
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const gids = useMemo(() => (scope === 'selected' ? [...selection] : project.glyphs.map((g, i) => i)).filter(i => i > 0 && !project.glyphs[i]?.removed && (project.glyphs[i].contours.length || project.glyphs[i].components?.length)), [scope, selection, project.glyphs]);
  const sample = useMemo(() => gids.slice(0, 8), [gids]);
  const canRun = ready || actionReady(action);
  const preview = useMemo(() => {
    if (!canRun || !sample.length) return null;
    try { return runAction(project, action, s, sample).project; } catch { return null; }
  }, [canRun, project, action, s, sample]);

  const go = () => {
    const res = runAction(project, action, s, gids);
    if (!res.changed.length) { toast('Nothing changed.'); return; }
    apply(() => res.project, `${action.label}: ${plural(res.changed.length, 'glyph')}`);
    toast.success(`${action.label}: ${plural(res.changed.length, 'glyph')} changed${res.failed.length ? `, ${res.failed.length} couldn’t be` : ''}. Undo puts them back.`);
    onClose();
  };

  const runSet = () => {
    const res = runActionSet(project, steps, gids);
    if (res.skipped.length) toast.error(`Skipped ${res.skipped.length} step${res.skipped.length === 1 ? '' : 's'} that couldn’t run yet.`);
    if (!res.changed.length) { toast('Nothing changed.'); return; }
    apply(() => res.project, `Action set: ${plural(res.changed.length, 'glyph')}`);
    toast.success(`Ran ${plural(steps.length, 'action')} on ${plural(res.changed.length, 'glyph')}. Undo puts them back.`);
    onClose();
  };
  const exportSet = (set) => {
    const url = URL.createObjectURL(new Blob([actionSetToJson(set)], { type: 'application/json' }));
    const a = document.createElement('a'); a.href = url; a.download = `${set.name.replace(/[^\w-]+/g, '-') || 'actions'}.json`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const importSet = async (file) => {
    if (!file) return;
    try { const set = actionSetFromJson(await file.text()); setSets(saveActionSet(set.name, set.steps)); setSteps(set.steps); toast.success(`Added the set ${set.name}.`); } catch (e) { toast.error(`Couldn’t read that file: ${e.message}`); }
  };

  const shown = ACTIONS.filter(a => !query || `${a.label} ${a.group} ${a.help || ''}`.toLowerCase().includes(query.toLowerCase()));
  const groups = [...new Set(shown.map(a => a.group))];

  return (
    <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center bg-black/30 p-2 sm:p-6" role="dialog" aria-modal="true" aria-label="Actions" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="w-full max-w-4xl max-h-[92vh] flex flex-col rounded-2xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 shadow-xl overflow-hidden">
        <div className="flex items-center gap-2 border-b border-gray-200 dark:border-gray-800 px-4 py-2.5">
          <Wand2 size={16} className="text-brand-600 dark:text-brand-400" />
          <h2 className="text-sm font-semibold text-gray-900 dark:text-white flex-1">Actions</h2>
          <div role="radiogroup" aria-label="Which glyphs" className="flex bg-gray-100 dark:bg-gray-800 p-0.5 rounded-lg text-xs">
            {[['selected', `Selected (${selection.size})`], ['all', 'Every glyph']].map(([v, label]) => (
              <button key={v} type="button" role="radio" aria-checked={scope === v} disabled={v === 'selected' && !selection.size} onClick={() => setScope(v)} className={cn('px-2.5 py-1 rounded-md disabled:opacity-40', scope === v ? 'bg-white dark:bg-gray-700 shadow-sm text-brand-700 dark:text-brand-300' : 'text-gray-600 dark:text-gray-300')}>{label}</button>
            ))}
          </div>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close"><X size={16} /></Button>
        </div>
        <div className="flex-1 min-h-0 grid sm:grid-cols-[220px_minmax(0,1fr)]">
          <div className="border-b sm:border-b-0 sm:border-r border-gray-200 dark:border-gray-800 overflow-y-auto max-h-48 sm:max-h-none p-2 space-y-2">
            <div className="relative">
              <Search size={13} className="absolute left-2 top-1/2 -translate-y-1/2 text-gray-400" />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find an action" aria-label="Find an action" className={cn(fieldCls, 'pl-7 py-1 text-xs')} />
            </div>
            {groups.map(gr => (
              <div key={gr}>
                <div className="px-1.5 pb-0.5 text-[10px] font-semibold uppercase tracking-wider text-gray-400">{gr}</div>
                {shown.filter(a => a.group === gr).map(a => (
                  <button key={a.id} type="button" onClick={() => setId(a.id)} aria-pressed={id === a.id}
                    className={cn('block w-full text-left px-2 py-1.5 rounded-md text-xs', id === a.id ? 'bg-brand-50 dark:bg-brand-950/50 text-brand-800 dark:text-brand-200 font-medium' : 'text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800')}>{a.label}</button>
                ))}
              </div>
            ))}
          </div>
          <div className="overflow-y-auto p-4 space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-gray-900 dark:text-white">{action.label}</h3>
              {action.help && <p className="text-xs text-gray-500 dark:text-gray-400">{action.help}</p>}
            </div>
            {action.settings?.length > 0 && (
              <div className="grid sm:grid-cols-2 gap-3">
                {action.settings.map(f => (f.type === 'bool' ? (
                  <label key={f.key} className="flex items-center gap-2 text-xs text-gray-700 dark:text-gray-300 cursor-pointer"><input type="checkbox" className="rounded text-brand-600" checked={!!s[f.key]} onChange={(e) => setSettings(all => ({ ...all, [id]: { ...all[id], [f.key]: e.target.checked } }))} /> {f.label}</label>
                ) : (
                  <label key={f.key} className="block"><span className={labelCls}>{f.label}</span>
                    <input type="number" value={s[f.key]} onChange={(e) => setSettings(all => ({ ...all, [id]: { ...all[id], [f.key]: e.target.value } }))} className={cn(fieldCls, 'mt-0.5')} />
                  </label>
                )))}
              </div>
            )}
            <div className="space-y-2 rounded-xl border border-gray-200 dark:border-gray-800 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-gray-700 dark:text-gray-300">Action set</span>
                <Button size="xs" variant="outline" onClick={() => setSteps(list => [...list, { id, settings: { ...s } }])}><ListPlus size={13} /> Add this action</Button>
                <label className="inline-flex cursor-pointer items-center gap-1 text-xs text-brand-700 dark:text-brand-300 hover:underline"><Upload size={12} /> Open a set file<input type="file" accept=".json,application/json" className="sr-only" onChange={(e) => { importSet(e.target.files?.[0]); e.target.value = ''; }} /></label>
              </div>
              {steps.length > 0 ? (
                <>
                  <ol className="flex flex-wrap gap-1.5">
                    {steps.map((st, i) => (
                      <li key={`${i}-${st.id}`} className="flex items-center gap-1 rounded-md border border-gray-200 dark:border-gray-700 px-1.5 py-0.5 text-xs text-gray-700 dark:text-gray-200">
                        <span className="tabular-nums text-gray-400">{i + 1}.</span> {actionById(st.id)?.label || st.id}
                        <button type="button" onClick={() => setSteps(list => list.filter((_, k) => k !== i))} aria-label={`Take ${actionById(st.id)?.label || st.id} out of the set`} className="text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"><X size={11} /></button>
                      </li>
                    ))}
                  </ol>
                  <div className="flex flex-wrap items-center gap-2">
                    <input value={setName} onChange={(e) => setSetName(e.target.value)} placeholder="Name the set to keep it" aria-label="Name of the set" className={cn(fieldCls, 'w-48 py-1 text-xs')} />
                    <Button size="xs" variant="outline" disabled={!setName.trim()} onClick={() => { setSets(saveActionSet(setName, steps)); toast.success(`Saved the set ${setName.trim()}.`); setSetName(''); }}>Save set</Button>
                    <Button size="xs" variant="ghost" onClick={() => setSteps([])}>Clear</Button>
                  </div>
                </>
              ) : <p className="text-xs text-gray-500 dark:text-gray-400">Collect several actions, with their settings, to run them together in order and keep them for later.</p>}
              {sets.length > 0 && (
                <div className="flex flex-wrap gap-1.5 border-t border-gray-100 dark:border-gray-800 pt-2">
                  {sets.map(set => (
                    <span key={set.name} className="flex items-center gap-1 rounded-md bg-gray-100 dark:bg-gray-800 px-1.5 py-0.5 text-xs text-gray-700 dark:text-gray-200">
                      <button type="button" onClick={() => setSteps(set.steps)} title={set.steps.map(x => actionById(x.id)?.label).join(', ')} className="hover:underline">{set.name}</button>
                      <span className="text-gray-400">({set.steps.length})</span>
                      <button type="button" onClick={() => exportSet(set)} aria-label={`Save ${set.name} as a file`} title="Save as a file to share" className="text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"><Download size={11} /></button>
                      <button type="button" onClick={() => setSets(removeActionSet(set.name))} aria-label={`Delete the set ${set.name}`} className="text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"><X size={11} /></button>
                    </span>
                  ))}
                </div>
              )}
            </div>
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-gray-500 dark:text-gray-400">{sample.length ? `Before and after, ${sample.length === gids.length ? '' : `the first ${sample.length} of `}${plural(gids.length, 'glyph')}` : 'No glyphs with a drawing here.'}</div>
              {!canRun && <p className="flex items-center gap-1.5 text-xs text-gray-500"><Loader2 size={13} className="animate-spin" /> Loading the outline tools…</p>}
              {sample.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {sample.map(g => (
                    <div key={g} className="flex items-end gap-0.5 rounded-lg border border-gray-200 dark:border-gray-800 p-1">
                      <Thumb project={project} gid={g} frame={frame} />
                      {preview && <Thumb project={preview} gid={g} frame={frame} />}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
        <div className="flex items-center justify-end gap-2 border-t border-gray-200 dark:border-gray-800 px-4 py-2.5">
          <span className="mr-auto text-[11px] text-gray-500 dark:text-gray-400">One undo step puts every glyph back.</span>
          <Button variant="ghost" size="sm" onClick={onClose}>Cancel</Button>
          {steps.length > 0 && <Button size="sm" variant="outline" disabled={!gids.length} onClick={runSet}><Play size={14} /> Run the set ({steps.length})</Button>}
          <Button size="sm" disabled={!canRun || !gids.length} onClick={go}><Wand2 size={14} /> Run on {plural(gids.length, 'glyph')}</Button>
        </div>
      </div>
    </div>
  );
};

export default ActionsDialog;
