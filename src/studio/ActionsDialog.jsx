// Actions (FontLab Actions, FontForge Element menu): effects and batch changes, chained into a
// list of steps, previewed on one glyph and run on the selected glyphs or the whole font as one
// undo step. Lists of steps can be saved, and shared as JSON files.

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X, Plus, Trash2, ArrowUp, ArrowDown, ChevronLeft, ChevronRight, Play, Save, Upload, Download, Wand2 } from 'lucide-react';
import { saveAs } from 'file-saver';
import toast from 'react-hot-toast';
import { Button, DialogPanel } from '../components/UIComponents';
import { cn, plural } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import {
  ACTIONS, actionById, defaultsOf, settingOk, runActionSet,
  listActionSets, saveActionSet, removeActionSet, actionSetToJson, actionSetFromJson,
} from '../fontlab/engine/effects';
import { loadPathOps, pathOpsReady } from '../fontlab/engine/pathops';
import { resolveContours } from '../fontlab/engine/project';
import { targetGlyphs, useEscape } from './toolHelpers';
import { letterOrder } from './glyphSets';
import { runInMasters } from './masterTools';
import { designsOn } from '../fontlab/engine/designs';
import { reshapes } from '../fontlab/engine/reshape';
import { masterAsProject } from '../fontlab/engine/masters';
import { editShown } from './commands';
import { staying } from './scriptTools';
import GlyphThumb from './GlyphThumb';
import { READY_SETS } from './readyScripts';
import { fieldCls, labelCls } from './styles';

const GROUPS = [...new Set(ACTIONS.map(a => a.group))];
let nextKey = 1;
const makeStep = (id, settings) => ({ key: nextKey++, id, settings: { ...defaultsOf(actionById(id)), ...(settings || {}) } });

const NOT_KEPT = 'The browser did not let this be stored. Export the steps as a file to keep them.';
// steps not run yet are still there when the dialog is opened again
let draft = { steps: [], name: '' };

/** `whole`: the project itself, when `project` is the font as another of its masters draws it. */
const ActionsDialog = ({ project, apply, gids, onClose, whole = project, master = null }) => {
  const t = useT();
  const picked = useMemo(() => (gids ? [...gids] : []).filter(i => project.glyphs[i] && !project.glyphs[i].removed), [gids, project]);
  const [scope, setScope] = useState(picked.length ? 'selected' : 'all');
  const [steps, setSteps] = useState(draft.steps);
  const [sets, setSets] = useState(() => listActionSets());
  const [setName, setSetName] = useState(draft.name);
  useEffect(() => { draft = { steps, name: setName }; }, [steps, setName]);
  const [ready, setReady] = useState(pathOpsReady);
  const [loadError, setLoadError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const fileRef = useRef(null);

  const needsPathOps = steps.some(s => actionById(s.id)?.needsPathOps);
  useEffect(() => {
    if (!needsPathOps || ready) return;
    let alive = true;
    loadPathOps().then(() => { if (alive) setReady(true); }).catch((err) => { if (alive) setLoadError(String(err?.message || err)); });
    return () => { alive = false; };
  }, [needsPathOps, ready, attempt]);
  useEscape(onClose);

  const ids = useMemo(() => targetGlyphs(project, scope === 'selected' ? picked : null), [project, scope, picked]);
  // the glyphs that can be shown, letters first: .notdef or a space says nothing about a change
  const samples = useMemo(() => {
    const at = new Map(letterOrder(project).map((gid, i) => [gid, i])); const place = (i) => at.get(i) ?? (project.glyphs[i].unicodes.length ? 1e6 : 1e7);
    const isLetter = (i) => project.glyphs[i].unicodes.some(cp => /\p{L}/u.test(String.fromCodePoint(cp)));
    return ids.filter(i => project.glyphs[i].contours?.length || resolveContours(project, i).length).sort((a, b) => isLetter(b) - isLetter(a) || (a === 0) - (b === 0) || place(a) - place(b) || a - b);
  }, [ids, project]);
  const [seen, setSeen] = useState(0);
  const sample = samples.length ? samples[((seen % samples.length) + samples.length) % samples.length] : null;
  const failedToLoad = needsPathOps && !ready && !!loadError;
  const waiting = needsPathOps && !ready && !failedToLoad;
  const wrong = steps.some(st => (actionById(st.id).settings || []).some(s => !settingOk(s, st.settings[s.key])));

  const preview = useMemo(() => {
    if (sample === null) return null;
    const before = { contours: resolveContours(project, sample), advance: project.glyphs[sample].advance };
    if (!steps.length || waiting || failedToLoad) return { before, after: null };
    try {
      const res = whole === project && designsOn(project).length ? runInMasters(project, steps, [sample]) : master && steps.some(reshapes) ? { project: masterAsProject(editShown(whole, master, q => runActionSet(q, steps, [sample]).project, true).project, master) } : runActionSet(project, steps, [sample]);
      return { before, after: { contours: resolveContours(res.project, sample), advance: res.project.glyphs[sample].advance } };
    } catch (err) { return { before, after: null, error: String(err?.message || err) }; }
  }, [project, whole, master, sample, steps, waiting, failedToLoad]);

  const add = (id) => setSteps(s => [...s, makeStep(id)]);
  const change = (key, k, v) => setSteps(s => s.map(st => (st.key === key ? { ...st, settings: { ...st.settings, [k]: v } } : st)));
  const move = (i, d) => setSteps(s => { const n = s.slice(); const j = i + d; if (j < 0 || j >= n.length) return s; [n[i], n[j]] = [n[j], n[i]]; return n; });
  const drop = (key) => setSteps(s => s.filter(st => st.key !== key));
  const plain = () => steps.map(s => ({ id: s.id, settings: s.settings }));

  const run = async () => {
    if (!steps.length || wrong) return;
    if (needsPathOps && !pathOpsReady()) {
      try { await loadPathOps(); setReady(true); } catch (err) { toast.error(t('The shape tools could not load: {e}', { e: err?.message || err })); return; }
    }
    const list = plain();
    const res = runInMasters(project, list, ids, whole);
    const failed = res.failed.length ? t('{n} could not be changed.', { n: plural(res.failed.length, 'glyph') }) : '';
    if (!res.changed.length) { toast(failed || t('Nothing changed.')); return; }
    const label = list.length === 1 ? actionById(list[0].id).label : 'Actions';
    const done = apply((p) => (p === project ? res.project : runInMasters(p, list, ids, whole === project ? p : whole).project), label, { beneath: whole !== project && list.some(reshapes) });
    if (!done) { draft = { steps: [], name: '' }; onClose(); return; } // (every letter has a locked layer: said by itself)
    const msg = t('Changed {n}. Undo takes it back.', { n: plural(staying(project, res.project, res.changed).length, 'glyph') });
    const lost = res.lost.length ? t(res.lost.length === 1 ? '{n} no longer fits the other masters, so it will not vary: {list}. Info › Masters shows it.' : '{n} no longer fit the other masters, so they will not vary: {list}. Info › Masters shows them.', { n: plural(res.lost.length, 'glyph'), list: `${res.lost.slice(0, 8).map(i => project.glyphs[i].name).join(', ')}${res.lost.length > 8 ? '…' : ''}` }) : '';
    // which of the other masters it was done in: a Bold left upright beside a slanted Regular should be no surprise
    const others = res.also?.length ? t('Done in {list} too.', { list: res.also.join(', ') }) : res.not?.length && res.changed.some(i => project.glyphs[i].meta?.masters) ? t(res.not.length === 1 ? '{list} was left as it was: show it at the bottom of a text tab to do the same there.' : '{list} were left as they were: show each at the bottom of a text tab to do the same there.', { list: res.not.join(', ') }) : '';
    const cut = res.cut ? t(res.cut === 1 ? '{n} no longer follows its letters. Forms › Build a conjunct links it again.' : '{n} no longer follow their letters. Forms › Build a conjunct links them again.', { n: plural(res.cut, 'conjunct') }) : '';
    if (failed || lost || others || cut) toast([msg, others, lost, cut, failed].filter(Boolean).join(' '), { duration: lost || cut ? 12000 : 8000 }); else toast.success(msg);
    draft = { steps: [], name: '' };
    onClose();
  };

  const saveSet = () => {
    const n = setName.trim();
    if (!n || !steps.length) return;
    const next = saveActionSet(n, plain());
    if (!next) { toast.error(t(NOT_KEPT)); return; }
    setSets(next);
    toast.success(t('Saved “{n}”.', { n }));
  };
  const removeSet = () => {
    const gone = sets.find(s => s.name === setName.trim()); const next = gone && removeActionSet(gone.name);
    if (!next) return;
    setSets(next); setSetName('');
    toast((tt) => (
      <span className="flex items-center gap-3">
        {t('Deleted “{n}”.', { n: gone.name })}
        <button type="button" className="font-semibold text-brand-600 dark:text-brand-400 hover:underline" onClick={() => { toast.dismiss(tt.id); setSets(s => saveActionSet(gone.name, gone.steps) || s); }}>{t('Undo')}</button>
      </span>
    ), { duration: 10000 });
  };
  const loadSet = (v) => { const s = v.startsWith('rd:') ? READY_SETS[Number(v.slice(3))] : sets.find(x => `my:${x.name}` === v); if (!s) return; setSteps(s.steps.map(st => makeStep(st.id, st.settings))); setSetName(s.name); };
  const exportSet = () => {
    const name = setName.trim() || 'Actions';
    saveAs(new Blob([actionSetToJson({ name, steps: plain() })], { type: 'application/json' }), `${name.replace(/[^\w\u0080-\uffff -]+/g, '_')}.json`);
  };
  const importSet = async (file) => {
    if (!file) return;
    try {
      const s = actionSetFromJson(await file.text());
      // another set of the same name stays
      let name = s.name; const same = (x) => JSON.stringify(x.steps) === JSON.stringify(s.steps);
      for (let k = 2; sets.some(x => x.name === name && !same(x)); k++) name = `${s.name} ${k}`;
      setSteps(s.steps.map(st => makeStep(st.id, st.settings))); setSetName(name);
      const next = saveActionSet(name, s.steps);
      if (!next) { toast.error(t(NOT_KEPT)); return; }
      setSets(next);
      toast.success(t('Imported “{n}”.', { n: name }));
    } catch (err) { toast.error(t('That file could not be read: {e}', { e: err?.message || err })); }
  };

  return (
    <div className="fixed inset-0 z-[70] bg-gray-950/40 flex items-start sm:items-center justify-center p-2 sm:p-6" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <DialogPanel role="dialog" aria-modal="true" aria-label={t('Actions')} className="w-full max-w-5xl max-h-[92dvh] flex flex-col rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 shadow-2xl overflow-hidden">
        <div className="flex items-center gap-2 px-4 h-11 border-b border-gray-100 dark:border-gray-800">
          <Wand2 size={16} className="text-brand-600 dark:text-brand-400" />
          <h2 className="flex-1 text-sm font-semibold text-gray-900 dark:text-white">{t('Actions and effects')}</h2>
          <button type="button" onClick={onClose} aria-label={t('Close')} className="p-1 rounded text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"><X size={16} /></button>
        </div>

        <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-[14rem_1fr_15rem] overflow-y-auto md:overflow-hidden">
          {/* the actions, by group */}
          <div className="md:overflow-y-auto custom-scrollbar border-b md:border-b-0 md:border-r border-gray-100 dark:border-gray-800 p-3 space-y-3">
            {GROUPS.map(gr => (
              <div key={gr}>
                <div className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400 mb-1">{t(gr)}</div>
                <div className="space-y-0.5">
                  {ACTIONS.filter(a => a.group === gr).map(a => (
                    <button key={a.id} type="button" onClick={() => add(a.id)} title={a.help ? t(a.help) : undefined}
                      className="w-full flex items-center gap-1.5 px-2 py-1 rounded-md text-left text-xs text-gray-700 dark:text-gray-200 hover:bg-brand-50 dark:hover:bg-gray-800">
                      <Plus size={12} className="shrink-0 text-gray-500 dark:text-gray-400" /><span className="truncate">{t(a.label)}</span>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>

          {/* the steps */}
          <div className="md:overflow-y-auto custom-scrollbar p-3 space-y-2 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <select aria-label={t('Ready and saved sets')} value="" onChange={(e) => loadSet(e.target.value)} className={cn(fieldCls, 'w-auto')}>
                <option value="">{t('Ready and saved sets…')}</option>
                <optgroup label={t('Ready to use')}>{READY_SETS.map((s, i) => <option key={s.name} value={`rd:${i}`}>{t(s.name)}</option>)}</optgroup>
                {sets.length > 0 && <optgroup label={t('Saved')}>{sets.map(s => <option key={s.name} value={`my:${s.name}`}>{s.name} ({s.steps.length})</option>)}</optgroup>}
              </select>
              <input value={setName} onChange={(e) => setSetName(e.target.value)} placeholder={t('Name of this set')} aria-label={t('Name of this set')} className={cn(fieldCls, 'flex-1 min-w-[8rem]')} />
              <Button size="xs" variant="secondary" onClick={saveSet} disabled={!setName.trim() || !steps.length} title={t('Save these steps under this name')}><Save size={12} /> {t('Save')}</Button>
              {sets.some(s => s.name === setName.trim()) && <Button size="xs" variant="ghost" onClick={removeSet} title={t('Delete the saved set')} aria-label={t('Delete the saved set')}><Trash2 size={12} /></Button>}
              <Button size="xs" variant="ghost" onClick={exportSet} disabled={!steps.length} title={t('Download these steps as a file to share')}><Download size={12} /> {t('Export')}</Button>
              <Button size="xs" variant="ghost" onClick={() => fileRef.current?.click()} title={t('Open a set someone shared')}><Upload size={12} /> {t('Import')}</Button>
              <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" onChange={(e) => { importSet(e.target.files?.[0]); e.target.value = ''; }} />
            </div>

            {!steps.length && <p className="text-xs text-gray-500 dark:text-gray-400 py-6 text-center">{t('Pick actions on the left. They run from top to bottom, as one change.')}</p>}
            {steps.map((st, i) => {
              const a = actionById(st.id);
              return (
                <div key={st.key} className="rounded-lg border border-gray-200 dark:border-gray-700 p-2">
                  <div className="flex items-center gap-1">
                    <span className="text-[11px] tabular-nums text-gray-500 dark:text-gray-400 w-4">{i + 1}</span>
                    <span className="flex-1 min-w-0 truncate text-sm font-medium text-gray-800 dark:text-gray-100">{t(a.label)}</span>
                    {a.needsPathOps && waiting && <span className="text-[11px] text-amber-700 dark:text-amber-400">{t('Loading…')}</span>}
                    <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label={t('Move up')} className="p-1 rounded text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 disabled:opacity-30"><ArrowUp size={13} /></button>
                    <button type="button" onClick={() => move(i, 1)} disabled={i === steps.length - 1} aria-label={t('Move down')} className="p-1 rounded text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 disabled:opacity-30"><ArrowDown size={13} /></button>
                    <button type="button" onClick={() => drop(st.key)} aria-label={t('Remove')} className="p-1 rounded text-gray-500 dark:text-gray-400 hover:text-red-500"><Trash2 size={13} /></button>
                  </div>
                  {a.help && <p className="mt-0.5 pl-5 text-[11px] text-gray-500 dark:text-gray-400">{t(a.help)}</p>}
                  {a.settings?.length > 0 && (
                    <div className="mt-1.5 pl-5 grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {a.settings.map((s) => { const ok = settingOk(s, st.settings[s.key]); return s.type === 'bool' ? (
                        <label key={s.key} className="flex items-center gap-2 text-xs text-gray-700 dark:text-gray-200">
                          <input type="checkbox" checked={!!st.settings[s.key]} onChange={(e) => change(st.key, s.key, e.target.checked)} />{t(s.label)}
                        </label>
                      ) : (
                        <label key={s.key} className="block">
                          <span className={labelCls}>{t(s.label)}</span>
                          <input inputMode="decimal" value={st.settings[s.key] ?? ''} onChange={(e) => change(st.key, s.key, e.target.value)} aria-invalid={!ok} className={cn(fieldCls, 'mt-0.5 tabular-nums', !ok && '!border-red-500')} />
                          {!ok && <span className="block mt-0.5 text-[11px] text-red-600 dark:text-red-400">{t(s.notZero ? 'Type a number other than 0.' : s.min !== undefined ? 'Type a number, {n} or more.' : 'Type a number.', { n: s.min })}</span>}
                        </label>
                      ); })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* before and after */}
          <div className="md:overflow-y-auto custom-scrollbar border-t md:border-t-0 md:border-l border-gray-100 dark:border-gray-800 p-3 space-y-2">
            <div className="flex items-center gap-1">
              <span className={cn(labelCls, 'flex-1 min-w-0 truncate')}>{t('Preview')}{sample !== null ? `: ${project.glyphs[sample].name}` : ''}</span>
              {samples.length > 1 && <><button type="button" onClick={() => setSeen(n => n - 1)} aria-label={t('Show the glyph before')} className="p-1 rounded text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"><ChevronLeft size={14} /></button><button type="button" onClick={() => setSeen(n => n + 1)} aria-label={t('Show the next glyph')} className="p-1 rounded text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"><ChevronRight size={14} /></button></>}
            </div>
            {!preview && <p className="text-xs text-gray-500 dark:text-gray-400">{t('None of these glyphs is drawn yet.')}</p>}
            {preview && (
              <div className="grid grid-cols-2 md:grid-cols-1 gap-2">
                <figure className="rounded-lg border border-gray-200 dark:border-gray-700 p-1">
                  <GlyphThumb contours={preview.before.contours} advance={preview.before.advance} className="w-full h-32" label={t('Before')} />
                  <figcaption className="text-center text-[11px] text-gray-500 dark:text-gray-400">{t('Before')}</figcaption>
                </figure>
                <figure className="rounded-lg border border-brand-200 dark:border-brand-800 p-1">
                  {preview.after
                    ? <GlyphThumb contours={preview.after.contours} advance={preview.after.advance} className="w-full h-32" label={t('After')} />
                    : <div className="h-32 flex items-center justify-center text-[11px] text-gray-500 dark:text-gray-400 text-center px-2">{failedToLoad ? <span>{t('The shape tools could not load: {e}', { e: loadError })} <button type="button" className="underline" onClick={() => { setLoadError(''); setAttempt(n => n + 1); }}>{t('Try again')}</button></span> : preview.error || (waiting ? t('Loading…') : t('Add a step to see it here.'))}</div>}
                  <figcaption className="text-center text-[11px] text-gray-500 dark:text-gray-400">{t('After')}</figcaption>
                </figure>
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 px-4 py-3 border-t border-gray-100 dark:border-gray-800">
          <div role="radiogroup" aria-label={t('Glyphs to change')} className="mr-auto flex items-center gap-3 text-xs text-gray-700 dark:text-gray-200">
            <label className={cn('flex items-center gap-1.5', !picked.length && 'opacity-40')}>
              <input type="radio" name="actions-scope" checked={scope === 'selected'} disabled={!picked.length} onChange={() => setScope('selected')} />
              {t('Selected glyphs ({n})', { n: picked.length })}
            </label>
            <label className="flex items-center gap-1.5">
              <input type="radio" name="actions-scope" checked={scope === 'all'} onChange={() => setScope('all')} />
              {t('Every glyph ({n})', { n: targetGlyphs(project, null).length })}
            </label>
          </div>
          <Button variant="secondary" onClick={onClose}>{t('Cancel')}</Button>
          <Button onClick={run} disabled={!steps.length || failedToLoad || wrong}><Play size={14} /> {waiting ? t('Loading…') : t('Run on {n}', { n: plural(ids.length, 'glyph') })}</Button>
        </div>
      </DialogPanel>
    </div>
  );
};

export default ActionsDialog;
