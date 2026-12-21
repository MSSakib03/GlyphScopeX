// The Kerning tab: every pair in a table (filter, change, delete) and the kerning groups.

import React, { useMemo, useState } from 'react';
import { Trash2, Eye, Search } from 'lucide-react';
import { cn, plural } from '../utils/utils';
import { sourceOf, setSource } from '../fontlab/engine/source';
import NumberField from './NumberField';
import { fieldCls } from './styles';

const show = (name) => (name.startsWith('@kern1.') || name.startsWith('@kern2.') ? `@${name.slice(7)}` : name);

const KerningTab = ({ project, apply, onShowPair }) => {
  const src = sourceOf(project);
  const kerning = useMemo(() => src.kerning || {}, [src.kerning]);
  const groups = useMemo(() => src.groups || {}, [src.groups]);
  const [q, setQ] = useState('');
  const [sort, setSort] = useState('pair');
  const charOfName = useMemo(() => {
    const m = new Map();
    project.glyphs.forEach(g => { if (!g.removed && g.unicodes[0] !== undefined) m.set(g.name, String.fromCodePoint(g.unicodes[0])); });
    return m;
  }, [project]);
  const sample = (name) => {
    if (name.startsWith('@')) { const first = groups[name]?.[0]; return first ? charOfName.get(first) || `/${first} ` : ''; }
    return charOfName.get(name) || `/${name} `;
  };

  const rows = useMemo(() => {
    const [l = '', r = ''] = q.trim().split(/\s+/);
    const m = (name, f) => !f || f === '*' || show(name).toLowerCase().includes(f.toLowerCase()) || charOfName.get(name) === f || (name.startsWith('@') && (groups[name] || []).some(n => n === f || charOfName.get(n) === f));
    const list = Object.entries(kerning).map(([key, value]) => { const [left, right] = key.split('|'); return { key, left, right, value }; })
      .filter(x => m(x.left, l) && m(x.right, r));
    if (sort === 'value') list.sort((a, b) => a.value - b.value);
    else list.sort((a, b) => show(a.left).localeCompare(show(b.left)) || show(a.right).localeCompare(show(b.right)));
    return list;
  }, [kerning, q, sort, charOfName, groups]);

  const setValue = (key, value) => apply((p) => { const k = { ...sourceOf(p).kerning }; if (value) k[key] = value; else delete k[key]; return setSource(p, { kerning: k }); }, 'Changed a kerning pair');
  const remove = (key) => apply((p) => { const k = { ...sourceOf(p).kerning }; delete k[key]; return setSource(p, { kerning: k }); }, 'Removed a kerning pair');
  const groupRows = Object.entries(groups).filter(([k]) => k.startsWith('@kern'));

  return (
    <div className="h-full flex min-h-0">
      <div className="flex-1 min-w-0 flex flex-col">
        <div className="flex items-center gap-2 px-3 py-2 border-b border-gray-200 dark:border-gray-800">
          <div className="relative flex-1 max-w-sm">
            <Search size={14} className="absolute left-2 top-1/2 -translate-y-1/2 text-gray-400" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter: A V, or A * (A on the left), * O" aria-label="Filter pairs" className={cn(fieldCls, 'pl-7')} />
          </div>
          <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Order" className={cn(fieldCls, 'w-32')}><option value="pair">By pair</option><option value="value">By value</option></select>
          <span className="text-xs text-gray-500 tabular-nums">{plural(rows.length, 'pair')}</span>
        </div>
        <div className="flex-1 overflow-y-auto custom-scrollbar">
          {!rows.length ? <p className="p-10 text-center text-sm text-gray-500">{Object.keys(kerning).length ? 'No pair matches.' : 'No kerning yet. Open a text tab, switch to Kern mode (3) and drag a letter, or use the arrow keys.'}</p> : (
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-white dark:bg-gray-950 text-[11px] text-gray-500 text-left"><tr><th className="px-3 py-1.5 font-medium">Left</th><th className="px-3 py-1.5 font-medium">Right</th><th className="px-3 py-1.5 font-medium w-28">Value</th><th className="px-3 py-1.5 font-medium">Looks like</th><th className="w-20" /></tr></thead>
              <tbody>
                {rows.slice(0, 2000).map(row => (
                  <tr key={row.key} className="border-t border-gray-100 dark:border-gray-800 hover:bg-gray-50 dark:hover:bg-gray-900">
                    <td className={cn('px-3 py-1 truncate max-w-[10rem]', row.left.startsWith('@') ? 'text-brand-700 dark:text-brand-300' : 'text-gray-800 dark:text-gray-200')}>{show(row.left)}</td>
                    <td className={cn('px-3 py-1 truncate max-w-[10rem]', row.right.startsWith('@') ? 'text-brand-700 dark:text-brand-300' : 'text-gray-800 dark:text-gray-200')}>{show(row.right)}</td>
                    <td className="px-3 py-1"><NumberField value={row.value} onChange={(v) => setValue(row.key, v)} ariaLabel={`Kerning ${show(row.left)} ${show(row.right)}`} /></td>
                    <td className="px-3 py-1 text-gray-500">{sample(row.left)}{sample(row.right)}</td>
                    <td className="px-2 py-1 text-right whitespace-nowrap">
                      <button type="button" title="Show in a text tab" aria-label="Show in a text tab" onClick={() => onShowPair(`${sample(row.left)}${sample(row.right)}`.replace(/\s+$/, ''))} className="p-1 rounded text-gray-400 hover:text-gray-700 hover:bg-gray-100 dark:hover:bg-gray-800"><Eye size={14} /></button>
                      <button type="button" title="Remove the pair" aria-label="Remove the pair" onClick={() => remove(row.key)} className="p-1 rounded text-gray-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"><Trash2 size={14} /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
      <aside className="hidden lg:block w-72 shrink-0 border-l border-gray-200 dark:border-gray-800 overflow-y-auto custom-scrollbar p-3" aria-label="Kerning groups">
        <h3 className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 mb-2">Groups</h3>
        {!groupRows.length && <p className="text-xs text-gray-500">Glyphs with the same shape on one side kern alike. Put them in a group from the inspector (Kern group fields), and kerning one kerns them all.</p>}
        <ul className="space-y-2">
          {groupRows.map(([name, members]) => (
            <li key={name} className="text-xs">
              <div className="font-medium text-gray-800 dark:text-gray-200">{show(name)} <span className="text-gray-400 font-normal">{name.startsWith('@kern1.') ? 'left of a pair' : 'right of a pair'}</span></div>
              <div className="text-gray-500 break-words">{members.map(n => charOfName.get(n) || n).join(' ')}</div>
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
};

export default KerningTab;
