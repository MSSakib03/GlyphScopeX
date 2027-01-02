// Scripting (FontLab, RoboFont and FontForge scripting, here in JavaScript): a code box, the
// script's output and a short reference. The script runs in a worker on a copy of the font for
// up to 10 seconds (a minute where designs are put on the changed letters again); its changes come back as one undo step labelled "Script".

import React, { useEffect, useRef, useState } from 'react';
import { X, Play, Code2, Save, Trash2, BookOpen } from 'lucide-react';
import toast from 'react-hot-toast';
import { Button, ConfirmationModal, DialogPanel } from '../components/UIComponents';
import { cn } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import { SCRIPT_SNIPPETS, SCRIPT_API, mergeScriptResult, insertIndent, useEscape } from './toolHelpers';
import { READY_SCRIPTS } from './readyScripts';
import { mastersOf } from '../fontlab/engine/masters';
import { designsOn } from '../fontlab/engine/designs';
import { loadPathOps, pathKitParts } from '../fontlab/engine/pathops';
import { fieldCls } from './styles';
import { keyText } from './commands';

const CODE_KEY = 'gsx.studio.script';
const SAVED_KEY = 'gsx.lab.scripts';
const CODE_FONT = { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace' };
const loadSaved = () => { try { const v = JSON.parse(localStorage.getItem(SAVED_KEY) || '[]'); return Array.isArray(v) ? v.filter(s => s?.name && typeof s.code === 'string') : []; } catch { return []; } };
/** Whether the browser kept them. */
const storeSaved = (list) => { try { localStorage.setItem(SAVED_KEY, JSON.stringify(list)); return true; } catch { return false; } };

const ScriptDialog = ({ project, apply, selection, onClose }) => {
  const t = useT();
  const [code, setCode] = useState(() => { try { return localStorage.getItem(CODE_KEY) || SCRIPT_SNIPPETS[0].code; } catch { return SCRIPT_SNIPPETS[0].code; } });
  const [saved, setSaved] = useState(loadSaved);
  const [name, setName] = useState('');
  const [out, setOut] = useState(null); // { output, error }
  const [running, setRunning] = useState(false);
  const [showRef, setShowRef] = useState(false);
  const workerRef = useRef(null);
  const boxRef = useRef(null);
  const caretRef = useRef(null);
  const nameRef = useRef(null);
  const [next, setNext] = useState(null); // a script waiting to replace the one in the box

  useEffect(() => () => workerRef.current?.terminate(), []);
  useEffect(() => { try { localStorage.setItem(CODE_KEY, code); } catch { /* private mode */ } }, [code]);
  useEffect(() => {
    if (caretRef.current === null || !boxRef.current) return;
    boxRef.current.selectionStart = boxRef.current.selectionEnd = caretRef.current;
    caretRef.current = null;
  }, [code]);
  useEscape(onClose);

  const sel = [...(selection || [])].filter(i => project.glyphs[i]);
  const { masters, all } = mastersOf(project); const main = masters.length ? all.find(m => m.main)?.name : '';

  const run = () => {
    if (running) return;
    setRunning(true); setOut(null);
    const done = (r) => {
      setRunning(false);
      setOut({ output: r.output || [], error: r.error });
      if (r.changed && r.project) {
        if (apply((p) => mergeScriptResult(p, r.project), 'Script') !== false) toast.success(t('The script changed the font. Undo puts it back.'));
      }
    };
    // where a worker can't start (a page opened from a file), run here instead
    const designed = designsOn(project).length > 0; // (letters that are reshaped get their designs again: that asks for the shape tools)
    const here = () => Promise.all([import('../fontlab/engine/scriptApi'), designed && loadPathOps()])
      .then(([{ runScript }]) => done(runScript(project, code, { selection: sel })))
      .catch((err) => done({ output: [], error: String(err?.message || err), changed: false }));
    let w;
    try { w = new Worker(new URL('./scriptWorker.js', import.meta.url), { type: 'module' }); } catch { here(); return; }
    workerRef.current = w;
    let answered = false;
    const most = designed ? 60 : 10;
    const timer = setTimeout(() => { w.terminate(); setRunning(false); setOut({ output: [], error: t('The script took longer than {n} seconds and was stopped. Nothing changed.', { n: most }) }); }, most * 1000);
    w.onmessage = (e) => { answered = true; clearTimeout(timer); w.terminate(); done(e.data); };
    w.onerror = (e) => { clearTimeout(timer); w.terminate(); if (!answered && !e.message) { here(); return; } setRunning(false); setOut({ output: [], error: e.message || t('The script could not run.') }); };
    (designed ? pathKitParts() : Promise.resolve(null)).then(tools => w.postMessage({ project: { ...project }, code, selection: sel, tools })).catch(() => { if (answered) return; clearTimeout(timer); w.terminate(); here(); });
  };

  const save = () => {
    const n = name.trim();
    if (!n) return;
    const list = [...saved.filter(s => s.name !== n), { name: n, code }];
    if (!storeSaved(list)) { toast.error(t('The browser did not let this be stored. Copy the script to keep it.')); return; }
    setSaved(list);
    toast.success(t(list.length > saved.length ? 'Saved “{n}”.' : 'Replaced “{n}”.', { n }));
  };
  const remove = (gone) => {
    const list = saved.filter(s => s.name !== gone.name);
    if (!storeSaved(list)) return;
    setSaved(list);
    toast((tt) => (
      <span className="flex items-center gap-3">
        {t('Deleted “{n}”.', { n: gone.name })}
        <button type="button" className="font-semibold text-brand-600 dark:text-brand-400 hover:underline" onClick={() => { toast.dismiss(tt.id); const back = [...loadSaved().filter(s => s.name !== gone.name), gone]; if (storeSaved(back)) setSaved(back); }}>{t('Undo')}</button>
      </span>
    ), { duration: 10000 });
  };
  const open = (s) => { setCode(s.code); if (s.mine) setName(s.name); setNext(null); };
  const pick = (v) => {
    const s = v.startsWith('ex:') ? SCRIPT_SNIPPETS[Number(v.slice(3))] : v.startsWith('rd:') ? READY_SCRIPTS[Number(v.slice(3))] : { ...saved.find(x => x.name === v.slice(3)), mine: true };
    if (s?.code === undefined) return;
    // only a script that is nowhere else is asked about
    if (code.trim() && ![...SCRIPT_SNIPPETS, ...READY_SCRIPTS, ...saved].some(x => x.code === code)) setNext(s); else open(s);
  };
  const onKeyDown = (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); run(); return; }
    // Tab indents, so Esc is the way out of the box by keyboard; a second one closes the dialog
    if (e.key === 'Escape' && !e.nativeEvent.isComposing) { e.preventDefault(); nameRef.current?.focus(); return; }
    if (e.key === 'Tab' && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey) {
      e.preventDefault();
      const el = e.currentTarget;
      const r = insertIndent(el.value, el.selectionStart, el.selectionEnd);
      caretRef.current = r.caret;
      setCode(r.value);
    }
  };

  const lines = out ? [...out.output, ...(out.error ? [`${t('Error')}: ${out.error}`] : [])] : [];

  return (
    <>
    <div className="fixed inset-0 z-[70] bg-gray-950/40 flex items-start sm:items-center justify-center p-2 sm:p-6" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <DialogPanel role="dialog" aria-modal="true" aria-label={t('Script')} className="w-full max-w-4xl max-h-[92dvh] flex flex-col rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 shadow-2xl overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 px-4 py-2 border-b border-gray-100 dark:border-gray-800">
          <Code2 size={16} className="text-brand-600 dark:text-brand-400" />
          <h2 className="flex-1 text-sm font-semibold text-gray-900 dark:text-white">{t('Run a script')}</h2>
          <select aria-label={t('Ready and saved scripts')} value="" onChange={(e) => pick(e.target.value)} className={cn(fieldCls, 'w-auto')}>
            <option value="">{t('Ready and saved scripts…')}</option>
            <optgroup label={t('Ready to use')}>{READY_SCRIPTS.map((s, i) => <option key={s.name} value={`rd:${i}`}>{t(s.name)}</option>)}</optgroup>
            <optgroup label={t('Short examples')}>{SCRIPT_SNIPPETS.map((s, i) => <option key={s.name} value={`ex:${i}`}>{t(s.name)}</option>)}</optgroup>
            {saved.length > 0 && <optgroup label={t('Saved')}>{saved.map(s => <option key={s.name} value={`my:${s.name}`}>{s.name}</option>)}</optgroup>}
          </select>
          <Button size="xs" variant={showRef ? 'secondary' : 'ghost'} onClick={() => setShowRef(v => !v)} aria-pressed={showRef}><BookOpen size={12} /> {t('Reference')}</Button>
          <button type="button" onClick={onClose} aria-label={t('Close')} className="p-1 rounded text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"><X size={16} /></button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-4 space-y-3">
          <p className="text-[11px] text-gray-500 dark:text-gray-400">
            {t('JavaScript, run on a copy of the font. The selection is')} {sel.length ? sel.slice(0, 8).map(i => project.glyphs[i].name).join(', ') + (sel.length > 8 ? '…' : '') : t('empty')}.{main && ` ${t('The font has other masters: a script changes {m} only.', { m: main })}`}
          </p>
          {showRef && (
            <div className="rounded-lg border border-gray-200 dark:border-gray-700 max-h-52 overflow-y-auto custom-scrollbar">
              <table className="w-full text-[11px]">
                <tbody>
                  {SCRIPT_API.map(([sig, what]) => (
                    <tr key={sig} className="border-b last:border-0 border-gray-100 dark:border-gray-800 align-top">
                      <td style={CODE_FONT} className="px-2 py-1 text-brand-700 dark:text-brand-300 whitespace-nowrap">{sig}</td>
                      <td className="px-2 py-1 text-gray-600 dark:text-gray-300">{t(what)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <textarea
            ref={boxRef} autoFocus value={code} onChange={(e) => setCode(e.target.value)} onKeyDown={onKeyDown}
            spellCheck={false} autoCapitalize="off" autoCorrect="off" aria-label={t('Script code')} style={CODE_FONT}
            className="w-full min-h-[260px] resize-y rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 p-2 text-xs leading-5 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-brand-500/30 whitespace-pre"
          />
          <div>
            <div className="text-[11px] font-medium text-gray-500 dark:text-gray-400 mb-1">{t('Output')}</div>
            <pre role="log" aria-live="polite" style={CODE_FONT} className={cn('min-h-[3rem] max-h-56 overflow-auto rounded-lg p-2 text-[11px] leading-4 whitespace-pre-wrap', out?.error ? 'bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300' : 'bg-gray-50 dark:bg-gray-950 text-gray-800 dark:text-gray-200')}>
              {running ? t('Running…') : !out ? t('Run the script to see what it prints.') : lines.length ? lines.join('\n') : t('Done. Nothing was printed.')}
            </pre>
          </div>
          {saved.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {saved.map(s => (
                <span key={s.name} className="inline-flex items-center gap-1 rounded-full border border-gray-200 dark:border-gray-700 pl-2 pr-1 py-0.5 text-[11px] text-gray-700 dark:text-gray-300">
                  <button type="button" onClick={() => pick(`my:${s.name}`)}>{s.name}</button>
                  <button type="button" onClick={() => remove(s)} aria-label={t('Delete {n}', { n: s.name })} className="text-gray-500 dark:text-gray-400 hover:text-red-500"><Trash2 size={11} /></button>
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 px-4 py-3 border-t border-gray-100 dark:border-gray-800">
          <span className="for-keys mr-auto text-[11px] text-gray-500 dark:text-gray-400">{keyText(t('Ctrl+Enter runs it. Tab indents; Esc leaves the box. Changes come back as one undo step.'))}</span>
          <input ref={nameRef} value={name} onChange={(e) => setName(e.target.value)} placeholder={t('Name to save it under')} aria-label={t('Name to save it under')} className={cn(fieldCls, 'w-40')} />
          <Button size="sm" variant="ghost" onClick={save} disabled={!name.trim()}><Save size={14} /> {t('Save')}</Button>
          <Button size="sm" onClick={run} disabled={running}><Play size={14} /> {running ? t('Running…') : t('Run')}</Button>
        </div>
      </DialogPanel>
    </div>
    <ConfirmationModal isOpen={!!next} title={t('Replace the script in the box?')} message={t('It is not saved. Save it under a name first to keep it.')} confirmText={t('Replace')} isDangerous onConfirm={() => open(next)} onCancel={() => setNext(null)} />
    </>
  );
};

export default ScriptDialog;
