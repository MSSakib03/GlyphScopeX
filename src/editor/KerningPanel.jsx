import React, { useMemo, useState } from 'react';
import { Trash2, Search, Download, Upload } from 'lucide-react';
import toast from 'react-hot-toast';
import { exportMetrics, importMetrics } from '../fontlab/engine/metricsFile';
import { familyName } from '../fontlab/engine/project';
import { Button } from '../components/UIComponents';
import { cn, plural } from '../utils/utils';
import NumberField from './NumberField';
import { sourceOf, setSource } from '../fontlab/engine/source';
import { fieldCls } from '../fontlab/labUtils';

const show = (n) => (n.startsWith('@kern') ? `group ${n.replace(/^@kern[12]\./, '')}` : n);

/**
 * Every kerning pair made in this project (FontLab's Kerning panel, FontForge's Kern Pairs):
 * filter by glyph or group, sort by value to find odd ones, change or remove them.
 */
const KerningPanel = ({ project, apply }) => {
  const design = sourceOf(project);
  const kerning = useMemo(() => design.kerning || {}, [design.kerning]);
  const groups = useMemo(() => design.groups || {}, [design.groups]);
  const [q, setQ] = useState('');
  const [sort, setSort] = useState('name');
  const rows = useMemo(() => {
    const list = Object.entries(kerning).map(([key, value]) => { const [l, r] = key.split('|'); return { key, l, r, value }; });
    const s = q.trim().toLowerCase();
    const hit = (n) => n.toLowerCase().includes(s) || (n.startsWith('@') && (groups[n] || []).some(g => g.toLowerCase() === s));
    const f = s ? list.filter(x => hit(x.l) || hit(x.r)) : list;
    return f.sort((a, b) => (sort === 'value' ? a.value - b.value : sort === 'abs' ? Math.abs(b.value) - Math.abs(a.value) : a.key.localeCompare(b.key)));
  }, [kerning, groups, q, sort]);
  const setValue = (key, v) => apply((p) => { const k = { ...(sourceOf(p).kerning || {}) }; if (v) k[key] = Math.round(v); else delete k[key]; return setSource(p, { kerning: k }); }, `Kerning ${key.replace('|', ' ')}`);
  const groupNames = Object.keys(groups).filter(k => k.startsWith('@kern'));

  return (
    <div className="p-3 space-y-3">
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search size={13} className="absolute left-2 top-1/2 -translate-y-1/2 text-gray-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Glyph or group" aria-label="Find pairs" className={cn(fieldCls, 'pl-7')} />
        </div>
        <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort pairs" className={cn(fieldCls, 'w-auto')}>
          <option value="name">By name</option><option value="value">Most negative first</option><option value="abs">Largest first</option>
        </select>
      </div>
      <p className="text-[11px] text-gray-500 dark:text-gray-400">{plural(Object.keys(kerning).length, 'pair')} made here{groupNames.length ? `, ${plural(groupNames.length, 'kerning group')}` : ''}. Kern in the Draw view with the Kerning button. These add to the font's own kerning.</p>
      {rows.length === 0 ? (
        <p className="py-6 text-center text-xs text-gray-500 dark:text-gray-400">{q ? 'No pair matches.' : 'No pairs yet.'}</p>
      ) : (
        <ul className="divide-y divide-gray-100 dark:divide-gray-800">
          {rows.slice(0, 400).map(x => (
            <li key={x.key} className="flex items-center gap-2 py-1">
              <span className="flex-1 min-w-0 text-xs truncate" title={`${x.l} + ${x.r}`}><span className={x.l.startsWith('@') ? 'text-brand-700 dark:text-brand-300' : ''}>{show(x.l)}</span> <span className="text-gray-400">+</span> <span className={x.r.startsWith('@') ? 'text-brand-700 dark:text-brand-300' : ''}>{show(x.r)}</span></span>
              <NumberField className="w-20" value={x.value} onChange={(v) => setValue(x.key, v)} ariaLabel={`Kerning of ${x.key}`} inputClassName={x.value < 0 ? 'text-sky-700 dark:text-sky-300' : 'text-amber-700 dark:text-amber-300'} />
              <Button variant="ghost" size="icon" onClick={() => setValue(x.key, 0)} aria-label={`Remove the pair ${x.key}`}><Trash2 size={13} /></Button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-2 border-t border-gray-100 dark:border-gray-800 pt-2">
        <Button size="xs" variant="outline" onClick={() => {
          const url = URL.createObjectURL(new Blob([JSON.stringify(exportMetrics(project), null, 1)], { type: 'application/json' }));
          const a = document.createElement('a'); a.href = url; a.download = `${familyName(project).replace(/\s+/g, '-')}-spacing.json`; a.click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        }} title="Widths, side bearings, kerning pairs and groups as a JSON file, to use in another project"><Download size={12} /> Save spacing</Button>
        <label className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-gray-200 dark:border-gray-700 px-2 py-1 text-[11px] text-gray-700 dark:text-gray-200 hover:border-brand-300" title="Take widths, side bearings and kerning from a spacing file saved here, by glyph name">
          <Upload size={12} /> Load spacing
          <input type="file" accept=".json,application/json" className="sr-only" onChange={async (e) => {
            const file = e.target.files?.[0]; e.target.value = '';
            if (!file) return;
            try {
              const r = importMetrics(project, JSON.parse(await file.text()));
              apply(() => r.project, `Loaded spacing from ${file.name}`);
              toast.success(`Spaced ${plural(r.spaced, 'glyph')} and set ${plural(r.pairs, 'kerning pair')}${r.missing.length ? `; ${r.missing.length} names are not in this font` : ''}.`);
            } catch (err) { toast.error(err.message); }
          }} />
        </label>
      </div>
      {groupNames.length > 0 && (
        <details className="text-xs">
          <summary className="cursor-pointer text-gray-600 dark:text-gray-300">Kerning groups</summary>
          <ul className="mt-1 space-y-1">
            {groupNames.sort().map(k => <li key={k} className="text-[11px]"><b className="text-gray-800 dark:text-gray-100">{show(k)}</b> <span className="text-gray-400">{k.startsWith('@kern1') ? '(on the left of a pair)' : '(on the right of a pair)'}</span>: {groups[k].join(' ')}</li>)}
          </ul>
        </details>
      )}
    </div>
  );
};

export default KerningPanel;
