import React, { useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { Play, X, Save, Trash2, Code2 } from 'lucide-react';
import { Button } from '../components/UIComponents';
import { cn } from '../utils/utils';
import { fieldCls } from '../fontlab/labUtils';
import { SCRIPT_EXAMPLES } from '../fontlab/engine/scriptApi';

const KEY = 'gsx.lab.scripts';
const CODE_FONT = { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace' };
const loadSaved = () => { try { const v = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };

/** Glyph objects the script left as they were keep their identity (and their cached drawings). */
const mergeBack = (orig, next) => ({
  ...next,
  raw: orig.raw,
  glyphs: next.glyphs.map((g, i) => (orig.glyphs[i] && JSON.stringify(orig.glyphs[i]) === JSON.stringify(g) ? orig.glyphs[i] : g)),
});

const API_HELP = 'font.glyphs(), font.glyph(name or character), font.outline(name), font.setWidth(name, w), font.setSidebearings(name, left, right), font.rename(name, newName), font.setContours(name, contours), font.transform(name, { sx, sy, rotate, skewX, dx, dy }), font.addGlyph(name, { unicodes, width }), font.setKern(left, right, value), font.addRule(feature, [glyphs], result), font.build(name, "= A + acute"), font.note / flag / tag(name, …), font.action(id, settings, names), print(…), selection';

/**
 * Run a JavaScript script on the font (FontLab and FontForge scripting). It runs in a worker on a
 * copy for up to 10 seconds; its changes come back as one undo step.
 */
const ScriptPanel = ({ project, apply, selection, onClose }) => {
  const [code, setCode] = useState(() => localStorage.getItem('gsx.lab.script') || SCRIPT_EXAMPLES[0].code);
  const [saved, setSaved] = useState(loadSaved);
  const [out, setOut] = useState(null); // { output, error }
  const [running, setRunning] = useState(false);
  const workerRef = useRef(null);

  useEffect(() => () => workerRef.current?.terminate(), []);
  useEffect(() => { try { localStorage.setItem('gsx.lab.script', code); } catch { /* private mode */ } }, [code]);
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const run = () => {
    if (running) return;
    setRunning(true); setOut(null);
    const done = (r) => {
      setRunning(false);
      setOut({ output: r.output, error: r.error });
      if (r.changed && r.project) { apply((p) => mergeBack(p, r.project), 'Ran a script'); toast.success('The script changed the font. Undo puts it back.'); }
    };
    // where workers can't start (a page opened from a file), run here instead
    const here = () => import('../fontlab/engine/scriptApi').then(({ runScript }) => done(runScript(project, code, { selection: [...selection] })));
    let w;
    try { w = new Worker(new URL('./scriptWorker.js', import.meta.url), { type: 'module' }); } catch { here(); return; }
    workerRef.current = w;
    const timer = setTimeout(() => { w.terminate(); setRunning(false); setOut({ output: [], error: 'The script took longer than 10 seconds and was stopped. Nothing changed.' }); }, 10000);
    let answered = false;
    w.onmessage = (e) => { answered = true; clearTimeout(timer); w.terminate(); done(e.data); };
    w.onerror = (e) => { clearTimeout(timer); w.terminate(); if (!answered && !e.message) { here(); return; } setRunning(false); setOut({ output: [], error: e.message || 'The script could not run.' }); };
    w.postMessage({ project: { ...project }, code, selection: [...selection] });
  };
  const save = () => {
    const name = window.prompt('Name for this script');
    if (!name) return;
    const next = [...saved.filter(s => s.name !== name), { name, code }];
    setSaved(next); try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* private mode */ }
  };
  const remove = (name) => { const next = saved.filter(s => s.name !== name); setSaved(next); try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* private mode */ } };

  return (
    <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center bg-black/30 p-2 sm:p-6" role="dialog" aria-modal="true" aria-label="Script" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="w-full max-w-4xl max-h-[92vh] flex flex-col rounded-2xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 shadow-xl overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-gray-200 dark:border-gray-800 px-4 py-2.5">
          <Code2 size={16} className="text-brand-600 dark:text-brand-400" />
          <h2 className="text-sm font-semibold text-gray-900 dark:text-white flex-1">Script</h2>
          <select aria-label="Examples and saved scripts" value="" onChange={(e) => { const v = e.target.value; const s = [...SCRIPT_EXAMPLES, ...saved].find(x => x.name === v); if (s) setCode(s.code); }} className={cn(fieldCls, 'w-auto py-1 text-xs')}>
            <option value="">Examples and saved…</option>
            <optgroup label="Examples">{SCRIPT_EXAMPLES.map(s => <option key={s.name} value={s.name}>{s.name}</option>)}</optgroup>
            {saved.length > 0 && <optgroup label="Saved">{saved.map(s => <option key={s.name} value={s.name}>{s.name}</option>)}</optgroup>}
          </select>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close"><X size={16} /></Button>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3">
          <p className="text-[11px] text-gray-500 dark:text-gray-400">JavaScript, run on a copy of the font. What you can use: {API_HELP}.</p>
          <textarea value={code} onChange={(e) => setCode(e.target.value)} spellCheck={false} aria-label="Script code" style={CODE_FONT}
            onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); run(); } }}
            className="w-full min-h-[240px] resize-y rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 p-2 text-[12px] leading-5 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-brand-500 whitespace-pre" />
          {out && (
            <pre style={CODE_FONT} className={cn('max-h-56 overflow-auto rounded-lg p-2 text-[11px] leading-4', out.error ? 'bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300' : 'bg-gray-50 dark:bg-gray-950 text-gray-800 dark:text-gray-200')}>
              {[...out.output, ...(out.error ? [`Error: ${out.error}`] : [])].join('\n') || 'Done. Nothing was printed.'}
            </pre>
          )}
          {saved.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {saved.map(s => (
                <span key={s.name} className="inline-flex items-center gap-1 rounded-full border border-gray-200 dark:border-gray-700 pl-2 pr-1 py-0.5 text-[11px] text-gray-700 dark:text-gray-300">
                  <button type="button" onClick={() => setCode(s.code)}>{s.name}</button>
                  <button type="button" onClick={() => remove(s.name)} aria-label={`Delete ${s.name}`} className="text-gray-400 hover:text-red-500"><Trash2 size={11} /></button>
                </span>
              ))}
            </div>
          )}
        </div>
        <div className="flex items-center justify-end gap-2 border-t border-gray-200 dark:border-gray-800 px-4 py-2.5">
          <span className="mr-auto text-[11px] text-gray-500 dark:text-gray-400">Ctrl+Enter runs it. Changes come back as one undo step.</span>
          <Button variant="ghost" size="sm" onClick={save}><Save size={14} /> Save</Button>
          <Button size="sm" onClick={run} disabled={running}><Play size={14} /> {running ? 'Running…' : 'Run'}</Button>
        </div>
      </div>
    </div>
  );
};

export default ScriptPanel;
