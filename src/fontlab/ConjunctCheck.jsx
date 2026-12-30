import React, { useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { CheckCircle2, AlertTriangle, PenTool, Wand2, Loader2 } from 'lucide-react';
import { Button, Segmented } from '../components/UIComponents';
import { cn, plural } from '../utils/utils';
import { CLUSTER_FORM, conjunctGlyph, everydayClusters, testConjuncts, makeConjunct } from './engine/conjuncts';
import { makeConjuncts } from './engine/conjunctBuilder';
import { SCRIPT_BY_ID } from './engine/scripts';

import { fieldCls, panelCls } from './labUtils';

/**
 * Everyday clusters of one script (Bangla যুক্তাক্ষর, Devanagari संयुक्ताक्षर, Khmer subscripts…),
 * each shaped with the font as it is now: which join and which break, with a way to make the
 * glyph and its rule for those that break.
 */
const ConjunctCheck = ({ project, apply, buffer, family, onEditGlyph, onShowGlyphs, script = 'Beng' }) => {
  const sc = SCRIPT_BY_ID[script];
  const base = useMemo(() => everydayClusters(script), [script]);
  const [extra, setExtra] = useState('');
  const [own, setOwn] = useState([]);
  const [show, setShow] = useState('broken');
  const [results, setResults] = useState(null);
  const list = useMemo(() => [...new Set([...base, ...own])], [base, own]);
  useEffect(() => {
    let live = true;
    if (!buffer) return undefined;
    import('../utils/hb').then(async ({ getHarfBuzz }) => {
      const hb = await getHarfBuzz();
      if (live) setResults({ buffer, list, rows: testConjuncts(hb, buffer, project, list) });
    }).catch(err => { if (live) setResults({ buffer, list, rows: [], error: err?.message || String(err) }); });
    return () => { live = false; };
  }, [buffer, list]); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = results?.rows || [];
  const stale = !results || results.buffer !== buffer || results.list !== list;
  const broken = rows.filter(r => r.status === 'broken');
  const missing = rows.filter(r => r.status === 'missing');
  const ok = rows.filter(r => r.status === 'ok');
  const shown = show === 'broken' ? rows.filter(r => r.status !== 'ok') : rows;

  // A glyph and rule for each conjunct that breaks; the new glyphs go at the end of the font, in order
  const make = (list, { draw = false } = {}) => {
    let q = project; const made = [];
    list.forEach((r) => {
      // built from its letters and following them; what that can't build starts as the letters side by side
      const built = makeConjuncts(q, [r.text], { shaped: new Map([[r.text, r]]) });
      if (built.gids.length) { q = built.project; made.push(built.gids[0]); return; }
      if (built.kept && conjunctGlyph(q, r.text) >= 0) return;
      const out = makeConjunct(q, r); if (out) { q = out.project; made.push(out.gid); }
    });
    if (!made.length) { toast.error('Nothing to make: the glyph and its rule are there already, or a letter is missing.'); return; }
    apply(() => q, list.length === 1 ? `Made the conjunct ${list[0].text}` : `Made ${plural(made.length, 'conjunct')}`);
    if (draw && made.length === 1) onEditGlyph?.(made[0]);
    else { toast.success(`${plural(made.length, 'glyph')} made, each started from its letters. Draw them in the Font tab.`); onShowGlyphs?.(made, 'New conjuncts'); }
  };
  const addOwn = () => {
    const t = extra.split(/\s+/).filter(x => [...x].length > 1);
    if (!t.length) { if (extra.trim()) toast.error('Type two letters or more for each cluster.'); return; }
    setOwn(o => [...o, ...t]); setExtra(''); setShow('all');
  };

  return (
    <div className={cn(panelCls, 'p-4 space-y-3')}>
      <div className="flex flex-wrap items-start gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold text-gray-900 dark:text-white">{script === 'Beng' ? 'Bengali conjuncts' : `${sc?.name || script} clusters`}</h3>
          <p className="text-xs text-gray-500 dark:text-gray-400">{list.length} clusters of everyday text, shaped with the font as it is now. One that breaks shows its virama or a dotted circle instead of joining.{script !== 'Beng' && CLUSTER_FORM[script] !== 'visible' && ' The Features shaping test tries every pair.'}</p>
        </div>
        {stale ? <span className="flex items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400"><Loader2 size={14} className="animate-spin" /> Testing…</span> : results?.error ? <span className="text-xs text-red-600">{results.error}</span> : (
          <div className="flex items-center gap-2 text-sm">
            {broken.length + missing.length === 0
              ? <span className="flex items-center gap-1.5 text-green-700 dark:text-green-400"><CheckCircle2 size={16} /> All {ok.length} join</span>
              : <span className="flex items-center gap-1.5 text-amber-700 dark:text-amber-400"><AlertTriangle size={16} /> {ok.length} {ok.length === 1 ? 'joins' : 'join'}, {broken.length} {broken.length === 1 ? 'breaks' : 'break'}{missing.length ? `, ${missing.length} ${missing.length === 1 ? 'needs' : 'need'} letters the font lacks` : ''}</span>}
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-[13rem]"><Segmented ariaLabel="Which conjuncts to list" value={show} onChange={setShow} options={[{ value: 'broken', label: `Broken (${broken.length + missing.length})` }, { value: 'all', label: `All (${rows.length})` }]} /></div>
        {broken.length > 1 && <Button size="sm" onClick={() => make(broken)}><Wand2 size={14} /> Make glyphs for all {broken.length}</Button>}
      </div>
      {!stale && !results.error && shown.length === 0 && <p className="text-xs text-gray-500 dark:text-gray-400">Every conjunct in the list joins.</p>}
      {shown.length > 0 && (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))] gap-2 max-h-[28rem] overflow-y-auto custom-scrollbar">
          {shown.map(r => (
            <li key={r.text} className={cn('rounded-xl border p-2 flex flex-col gap-1', r.status === 'ok' ? 'border-gray-200 dark:border-gray-800' : r.status === 'broken' ? 'border-amber-300 dark:border-amber-800 bg-amber-50/50 dark:bg-amber-500/5' : 'border-gray-300 dark:border-gray-700 border-dashed')}>
              <div className="flex items-baseline justify-between gap-1">
                <span className="text-xs text-gray-500 dark:text-gray-400">{r.text}</span>
                {r.status === 'ok' && <CheckCircle2 size={12} className="text-green-600 shrink-0" aria-label="Joins" />}
              </div>
              <div className="text-center text-gray-900 dark:text-gray-100 leading-tight py-1" style={{ fontFamily: family ? `"${family}"` : undefined, fontSize: 40 }}>{r.text}</div>
              {r.status !== 'ok' && <p className="text-[11px] text-gray-600 dark:text-gray-400 leading-snug">{r.reason}</p>}
              <p className="text-[11px] font-mono text-gray-500 dark:text-gray-400 truncate" title={r.glyphs.join(' ')}>{r.glyphs.join(' ')}</p>
              {r.status === 'broken' && <Button size="sm" variant="outline" className="w-full" onClick={() => make([r], { draw: true })} title="Add a glyph for it, started from its letters, with the rule that puts it in place, then draw it"><PenTool size={13} className="shrink-0" /> Make and draw</Button>}
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-1.5">
        <input value={extra} onChange={(e) => setExtra(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') addOwn(); }} placeholder={script === 'Beng' ? 'Test more: ক্ষ্ম ন্ত্র …' : `Test more: ${base.slice(0, 2).join(' ')} …`} aria-label="More conjuncts to test" dir="auto" className={cn(fieldCls, 'text-sm')} />
        <Button size="sm" variant="secondary" onClick={addOwn} disabled={!extra.trim()}>Test</Button>
      </div>
    </div>
  );
};

export default ConjunctCheck;
