import React, { useEffect, useMemo, useState } from 'react';
import { Grid3x3, Wand2, Activity } from 'lucide-react';
import { Button } from '../components/UIComponents';
import { cn } from '../utils/utils';
import { panelCls } from '../fontlab/labUtils';
import { testConjuncts, makeConjunct } from '../fontlab/engine/conjuncts';
import { COMMON_BANGLA_CONJUNCTS } from '../fontlab/engine/ligature';

const CONSONANTS = [...'কখগঘঙচছজঝঞটঠডঢণতথদধনপফবভমযরলশষসহ'];
const HASANTA = '\u09CD';
const COMMON = new Set(COMMON_BANGLA_CONJUNCTS.split(/\s+/));

/**
 * Every consonant with every other, joined by hasanta (FontLab has no such view; it is what a
 * Bangla font is judged by). Green: one glyph. Amber: built from parts without a visible hasanta.
 * Red: the hasanta shows or a dotted circle. The র column is ra-phala, the য column ya-phala,
 * the র row reph.
 */
const ConjunctMatrix = ({ project, buffer, apply, family, onTrace, onEditGlyph }) => {
  const [res, setRes] = useState(null); // { buffer, map: Map(text → result) }
  const [onlyCommon, setOnlyCommon] = useState(false);
  const [pick, setPick] = useState(null);
  useEffect(() => {
    let live = true;
    if (!buffer) return undefined;
    const list = CONSONANTS.flatMap(a => CONSONANTS.map(b => a + HASANTA + b));
    const t = setTimeout(() => {
      import('../utils/hb').then(async ({ getHarfBuzz }) => {
        const hb = await getHarfBuzz();
        const out = testConjuncts(hb, buffer, project, list);
        if (live) setRes({ buffer, map: new Map(out.map(r => [r.text, r])) });
      }).catch(() => {});
    }, 300);
    return () => { live = false; clearTimeout(t); };
  }, [buffer]); // eslint-disable-line react-hooks/exhaustive-deps
  const kindOf = (r) => (!r ? 'none' : r.status !== 'ok' ? 'broken' : r.glyphs.length === 1 ? 'one' : 'parts');
  const counts = useMemo(() => {
    const c = { one: 0, parts: 0, broken: 0 };
    if (res) res.map.forEach((r, t) => { if (!onlyCommon || COMMON.has(t)) c[kindOf(r)] = (c[kindOf(r)] || 0) + 1; });
    return c;
  }, [res, onlyCommon]);
  const picked = pick && res?.map.get(pick);
  const TONE = { one: 'bg-emerald-500/80', parts: 'bg-amber-400/80', broken: 'bg-red-500/80', none: 'bg-gray-200 dark:bg-gray-800' };

  return (
    <div className="space-y-3">
      <div className={cn(panelCls, 'p-4 space-y-2')}>
        <div className="flex items-start gap-2">
          <Grid3x3 size={16} className="mt-0.5 text-brand-600 dark:text-brand-400" />
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-semibold text-gray-900 dark:text-white">Every consonant with every other</h3>
            <p className="text-xs text-gray-500 dark:text-gray-400">Rows are the first letter, columns the second, joined with hasanta. Green is one glyph, amber is built from parts with no hasanta showing, red shows the hasanta or a dotted circle. The র column is ra-phala, the য column ya-phala, the র row reph. Click a square to see it.</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
          <span className="flex items-center gap-1"><i className={cn('inline-block w-3 h-3 rounded-sm', TONE.one)} /> {counts.one} one glyph</span>
          <span className="flex items-center gap-1"><i className={cn('inline-block w-3 h-3 rounded-sm', TONE.parts)} /> {counts.parts} from parts</span>
          <span className="flex items-center gap-1"><i className={cn('inline-block w-3 h-3 rounded-sm', TONE.broken)} /> {counts.broken} broken</span>
          <label className="ml-auto flex items-center gap-1.5 cursor-pointer text-gray-600 dark:text-gray-300"><input type="checkbox" className="rounded text-brand-600" checked={onlyCommon} onChange={(e) => setOnlyCommon(e.target.checked)} /> Only everyday conjuncts</label>
        </div>
      </div>
      {!res ? <p className="text-xs text-gray-500">Shaping {CONSONANTS.length * CONSONANTS.length} pairs…</p> : (
        <div className="grid lg:grid-cols-[auto_minmax(0,1fr)] gap-3 items-start">
          <div className={cn(panelCls, 'p-2 overflow-auto')}>
            <table className="border-separate border-spacing-[2px]" style={{ fontFamily: family ? `"${family}"` : undefined }}>
              <thead><tr><th />{CONSONANTS.map(c => <th key={c} className="text-[11px] font-normal text-gray-500 w-4">{c}</th>)}</tr></thead>
              <tbody>
                {CONSONANTS.map(a => (
                  <tr key={a}>
                    <th className="text-[11px] font-normal text-gray-500 pr-1">{a}</th>
                    {CONSONANTS.map((b) => {
                      const t = a + HASANTA + b; const r = res.map.get(t);
                      const off = onlyCommon && !COMMON.has(t);
                      return (
                        <td key={b} className="p-0">
                          <button type="button" onClick={() => setPick(t)} title={`${t}: ${r?.glyphs.join(' ')}`}
                            className={cn('block w-4 h-4 rounded-[3px]', off ? 'bg-gray-100 dark:bg-gray-800/60' : TONE[kindOf(r)], pick === t && 'ring-2 ring-brand-600 ring-offset-1 dark:ring-offset-gray-900', COMMON.has(t) && !off && 'outline outline-1 outline-gray-900/20 dark:outline-white/30')} aria-label={t} />
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {picked && (
            <div className={cn(panelCls, 'p-4 space-y-3')}>
              <div className="text-6xl leading-tight text-gray-900 dark:text-gray-100" style={{ fontFamily: family ? `"${family}"` : undefined }}>{pick}</div>
              <p className="text-xs text-gray-600 dark:text-gray-300">{kindOf(picked) === 'one' ? 'Drawn as one glyph.' : kindOf(picked) === 'parts' ? 'Built from parts, with no hasanta showing.' : picked.reason}</p>
              <div className="flex flex-wrap gap-1">
                {picked.glyphs.map((n, i) => { const gid = project.glyphs.findIndex(g => g.name === n); return <button key={i} type="button" onClick={() => gid >= 0 && onEditGlyph?.(gid)} className="rounded-md border border-gray-200 dark:border-gray-700 px-1.5 py-0.5 text-[11px] font-mono text-gray-700 dark:text-gray-200 hover:border-brand-400">{n}</button>; })}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => onTrace?.(pick)}><Activity size={14} /> Step by step</Button>
                {picked.status === 'broken' && <Button size="sm" onClick={() => { const m = makeConjunct(project, picked); if (m) { apply(() => m.project, `Made the conjunct ${pick}`); onEditGlyph?.(m.gid); } }}><Wand2 size={14} /> Make the conjunct</Button>}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default ConjunctMatrix;
