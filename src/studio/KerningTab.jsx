// The Kerning tab: every pair in a table (filter, change, delete) and the kerning groups.

import React, { useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { Trash2, Eye, Search, Plus, Wand2 } from 'lucide-react';
import { Button } from '../components/UIComponents';
import { cn, plural } from '../utils/utils';
import { sourceOf, setSource, setKernGroup } from '../fontlab/engine/source';
import { groupAccented, groupBySides } from '../fontlab/engine/kernGroups';
import { autoKernValues, applyAutoKern } from '../fontlab/engine/autoKern';
import { useT } from '../fontlab/i18n';
import { resolveContours } from '../fontlab/engine/project';
import { scriptOf, SCRIPT_BY_ID, mainScriptOf } from '../fontlab/engine/scripts';
import { verticalFrame } from '../fontlab/labUtils';
import { parseGlyphList } from './glyphSets';
import NumberField from './NumberField';
import PairView, { PairDrawing } from './PairView';
import { typingIn } from './commands';
import { autoPair } from '../fontlab/engine/autoSides';
import { kernFor, setKern } from '../fontlab/engine/kerning';
import { fieldCls } from './styles';

const show = (name) => (name.startsWith('@kern1.') || name.startsWith('@kern2.') ? `@${name.slice(7)}` : name);

const KerningTab = ({ project, apply, onShowPair, gridNames = [] }) => {
  const src = sourceOf(project);
  const kerning = useMemo(() => src.kerning || {}, [src.kerning]);
  const groups = useMemo(() => src.groups || {}, [src.groups]);
  const [q, setQ] = useState('');
  const [sort, setSort] = useState('pair');
  const [gName, setGName] = useState('');
  const [gText, setGText] = useState('');
  const [sides, setSides] = useState({ left: true, right: true });
  const makeGroup = () => {
    const name = gName.trim().replace(/^@/, '').replace(/\s+/g, '_');
    const members = [...new Set([...parseGlyphList(gText, project).filter(x => x.gid !== undefined).map(x => project.glyphs[x.gid].name), ...(gText.trim() ? [] : gridNames)])];
    if (!name || !members.length) { toast.error(!name ? 'Give the group a name.' : 'Type the glyphs, or select them in the Font tab.'); return; }
    const on = ['left', 'right'].filter(k => sides[k]);
    apply(p => on.reduce((acc, side) => members.reduce((a, n) => setKernGroup(a, n, side, name), acc), p), `Kerning group ${name}`);
    setGName(''); setGText('');
  };
  const autoGroups = () => {
    let done = null;
    apply((p) => { const r = groupAccented(p); done = r; return r.project; }, 'Grouped accented letters');
    setTimeout(() => (done?.glyphs ? toast.success(`${plural(done.glyphs, 'glyph side')} put in ${plural(done.groups, 'group')}.`) : toast('No accented letters to group.')), 0);
  };
  const sideGroups = () => {
    let done = null;
    apply((p) => {
      const f = verticalFrame(p);
      const r = groupBySides(p, { scriptOf, rtl: (id) => SCRIPT_BY_ID[id]?.dir === 'rtl', resolve: (q, gid) => resolveContours(q, gid), bottom: f.bottom, top: f.top });
      done = r; return r.project;
    }, 'Grouped letters by their sides');
    setTimeout(() => (done?.glyphs ? toast.success(`${plural(done.glyphs, 'glyph side')} put in ${plural(done.groups, 'group')}.`) : toast('No letters with sides alike enough to group.')), 0);
  };
  // Kerning from the shapes, for the letters typed (by default the font's own letters of its main script)
  const t = useT();
  const defaultLetters = useMemo(() => {
    const main = mainScriptOf(project);
    const out = [];
    project.glyphs.forEach((g) => {
      const cp = g.unicodes[0];
      if (g.removed || cp === undefined || !(g.contours?.length || g.components?.length)) return;
      const ch = String.fromCodePoint(cp);
      if (/\p{L}/u.test(ch) && scriptOf(cp) === main && out.length < 60) out.push(ch);
    });
    return out.join('');
  }, [project]);
  const [akText, setAkText] = useState(null);
  const [akStrength, setAkStrength] = useState(80);
  const [akReplace, setAkReplace] = useState(false);
  const autoKern = () => {
    const chars = [...new Set([...(akText ?? defaultLetters)].filter(c => c.trim()))];
    const gids = chars.map(c => project.glyphs.findIndex(g => !g.removed && g.unicodes.includes(c.codePointAt(0)))).filter(i => i >= 0);
    if (gids.length < 2) { toast.error(t('Type at least two letters the font has.')); return; }
    const pairs = gids.flatMap(a => gids.map(b => [a, b]));
    let made = 0;
    apply((p) => {
      const f = verticalFrame(p);
      const vals = autoKernValues(p, pairs, { resolve: (q, gid) => resolveContours(q, gid), bottom: f.bottom, top: f.top, strength: akStrength / 100, rtl: (gid) => SCRIPT_BY_ID[scriptOf(p.glyphs[gid].unicodes[0] ?? 0)]?.dir === 'rtl' });
      made = vals.length;
      return applyAutoKern(p, vals, { replace: akReplace });
    }, t('Kerned from the shapes'));
    setTimeout(() => (made ? toast.success(`${t('Pairs kerned')}: ${made} / ${pairs.length}`) : toast(t('Every pair already looks even.'))), 0);
  };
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
    // "A V" or just "AV"
    const s = q.trim(); const [l = '', r = ''] = !s.includes(' ') && [...s].length === 2 ? [...s] : s.split(/\s+/);
    const m = (name, f) => !f || f === '*' || show(name).toLowerCase().startsWith(f.toLowerCase()) || charOfName.get(name) === f || (name.startsWith('@') && (groups[name] || []).some(n => n === f || charOfName.get(n) === f));
    const list = Object.entries(kerning).map(([key, value]) => { const [left, right] = key.split('|'); return { key, left, right, value }; })
      .filter(x => m(x.left, l) && m(x.right, r));
    if (sort === 'value') list.sort((a, b) => a.value - b.value);
    else list.sort((a, b) => show(a.left).localeCompare(show(b.left)) || show(a.right).localeCompare(show(b.right)));
    return list;
  }, [kerning, q, sort, charOfName, groups]);

  // the pair shown large: the row picked, or two characters typed in the search that have none yet
  const idOf = useMemo(() => { const m = new Map(); project.glyphs.forEach((g, i) => { if (!g.removed) { if (!m.has(g.name)) m.set(g.name, i); g.unicodes.forEach(cp => { const ch = String.fromCodePoint(cp); if (!m.has(ch)) m.set(ch, i); }); } }); return m; }, [project]);
  const [picked, setPicked] = useState(null);
  const frame = useMemo(() => verticalFrame(project), [project]);
  const gidsOf = (row) => { const f = (n) => idOf.get(n.startsWith('@') ? groups[n]?.[0] : n); const [l, r] = [f(row.left), f(row.right)]; return l === undefined || r === undefined ? null : { left: l, right: r, rtl: SCRIPT_BY_ID[scriptOf(project.glyphs[l].unicodes[0] ?? 0)]?.dir === 'rtl' }; };
  const typed = (() => { const s = q.trim(); const parts = s.includes(' ') ? s.split(/\s+/) : [...s]; if (parts.length !== 2) return null; const [l, r] = parts.map(x => idOf.get(x)); return l === undefined || r === undefined ? null : { left: l, right: r }; })();
  const at = rows.findIndex(x => x.key === picked);
  const row = typed && !rows.length ? null : rows[at] || rows[0] || null;
  const shownAt = row ? rows.indexOf(row) : -1;
  const pair = row ? gidsOf(row) && { ...gidsOf(row), value: row.value } : typed ? { ...typed, rtl: SCRIPT_BY_ID[scriptOf(project.glyphs[typed.left].unicodes[0] ?? 0)]?.dir === 'rtl', value: kernFor(project, project.glyphs[typed.left].name, project.glyphs[typed.right].name).value } : null;
  const step = (d) => { const next = rows[Math.max(0, Math.min(rows.length - 1, shownAt + d))]; if (!next) return; setPicked(next.key); document.getElementById(`kp-${next.key}`)?.scrollIntoView({ block: 'nearest' }); };
  // a pair set to 0 stays in the list while it is worked on, so stepping goes on from there
  const setPair = (value) => {
    if (row) { setPicked(row.key); apply((p) => setSource(p, { kerning: { ...sourceOf(p).kerning, [row.key]: Math.round(value) } }), 'Changed a kerning pair'); }
    else if (typed) apply((p) => setKern(p, project.glyphs[typed.left].name, project.glyphs[typed.right].name, value), 'Kerned a pair');
  };
  const autoOne = () => { if (!pair) return; const v = autoPair(project, pair.left, pair.right, frame); if (v === null) toast('Draw both letters and a straight letter of the script first.', { id: 'kern-auto' }); else setPair(v); };
  useEffect(() => {
    const onKey = (e) => {
      if (typingIn(e) || e.ctrlKey || e.metaKey || e.altKey || !pair) return;
      const n = e.shiftKey ? 10 : 1;
      const act = { ArrowUp: () => step(-1), ArrowDown: () => step(1), ArrowLeft: () => setPair(pair.value - n), ArrowRight: () => setPair(pair.value + n), ';': autoOne }[e.key];
      if (act) { e.preventDefault(); act(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const setValue = (key, value) => apply((p) => { const k = { ...sourceOf(p).kerning }; if (value) k[key] = value; else delete k[key]; return setSource(p, { kerning: k }); }, 'Changed a kerning pair');
  const remove = (key) => apply((p) => { const k = { ...sourceOf(p).kerning }; delete k[key]; return setSource(p, { kerning: k }); }, 'Removed a kerning pair');
  const groupRows = Object.entries(groups).filter(([k]) => k.startsWith('@kern')).sort(([a], [b]) => a.slice(7).localeCompare(b.slice(7)) || a.localeCompare(b));

  return (
    <div className="h-full flex min-h-0">
      <div className="flex-1 min-w-0 flex flex-col">
        <div className="flex items-center gap-2 px-3 py-2 border-b border-gray-200 dark:border-gray-800">
          <div className="relative flex-1 max-w-sm">
            <Search size={14} className="absolute left-2 top-1/2 -translate-y-1/2 text-gray-400" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find or start a pair: AV, A * or * O" aria-label="Find a pair" className={cn(fieldCls, 'pl-7')} />
          </div>
          <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Order" className={cn(fieldCls, 'w-32')}><option value="pair">By pair</option><option value="value">By value</option></select>
          <span className="text-xs text-gray-500 tabular-nums">{plural(rows.length, 'pair')}</span>
        </div>
        {pair && <PairView project={project} pair={pair} onValue={setPair} onAuto={autoOne} onStep={step} at={shownAt} total={rows.length} />}
        <div className="flex-1 overflow-y-auto custom-scrollbar">
          {!rows.length ? (
            <div className="p-10 text-center text-sm text-gray-500 space-y-3">
              <p>{typed ? 'A new pair: change its value above and it joins the list.' : Object.keys(kerning).length ? 'No pair matches.' : 'No kerning yet. Let the Studio find the pairs that need it, or type two letters above.'}</p>
              {!typed && !Object.keys(kerning).length && <div className="flex justify-center"><Button onClick={autoKern}><Wand2 size={15} /> Find and kern the pairs</Button></div>}
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-white dark:bg-gray-950 text-[11px] text-gray-500 text-left"><tr><th className="px-3 py-1.5 font-medium w-24">Pair</th><th className="px-3 py-1.5 font-medium">Left</th><th className="px-3 py-1.5 font-medium">Right</th><th className="px-3 py-1.5 font-medium w-28">Value</th><th className="w-20" /></tr></thead>
              <tbody>
                {rows.slice(0, 1000).map((row, i) => { const ids = gidsOf(row); return (
                  <tr key={row.key} id={`kp-${row.key}`} onClick={() => setPicked(row.key)} aria-selected={i === shownAt} className={cn('border-t border-gray-100 dark:border-gray-800 cursor-pointer', i === shownAt ? 'bg-brand-50 dark:bg-brand-950/50' : 'hover:bg-gray-50 dark:hover:bg-gray-900')}>
                    <td className="px-3 py-0.5">{ids && <PairDrawing project={project} {...ids} value={row.value} frame={frame} className="h-9 w-16 text-gray-900 dark:text-gray-100" />}</td>
                    <td className={cn('px-3 py-1 truncate max-w-[10rem]', row.left.startsWith('@') ? 'text-brand-700 dark:text-brand-300' : 'text-gray-800 dark:text-gray-200')}>{charOfName.has(row.left) && <span className="mr-2 text-sm">{charOfName.get(row.left)}</span>}<span className={cn(charOfName.has(row.left) && 'text-[11px] text-gray-400')}>{show(row.left)}</span></td>
                    <td className={cn('px-3 py-1 truncate max-w-[10rem]', row.right.startsWith('@') ? 'text-brand-700 dark:text-brand-300' : 'text-gray-800 dark:text-gray-200')}>{charOfName.has(row.right) && <span className="mr-2 text-sm">{charOfName.get(row.right)}</span>}<span className={cn(charOfName.has(row.right) && 'text-[11px] text-gray-400')}>{show(row.right)}</span></td>
                    <td className="px-3 py-1"><NumberField value={row.value} onChange={(v) => setValue(row.key, v)} ariaLabel={`Kerning ${show(row.left)} ${show(row.right)}`} /></td>
                    <td className="px-2 py-1 text-right whitespace-nowrap">
                      <button type="button" title="Show in a text tab" aria-label="Show in a text tab" onClick={() => onShowPair(`${sample(row.left)}${sample(row.right)}`.replace(/\s+$/, ''))} className="p-1 rounded text-gray-400 hover:text-gray-700 hover:bg-gray-100 dark:hover:bg-gray-800"><Eye size={14} /></button>
                      <button type="button" title="Remove the pair" aria-label="Remove the pair" onClick={() => remove(row.key)} className="p-1 rounded text-gray-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"><Trash2 size={14} /></button>
                    </td>
                  </tr>
                ); })}
              </tbody>
            </table>
          )}
        </div>
      </div>
      <aside className="hidden lg:block w-72 shrink-0 border-l border-gray-200 dark:border-gray-800 overflow-y-auto custom-scrollbar p-3" aria-label="Kerning groups">
        <h3 className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 mb-2">Groups</h3>
        <div className="mb-4 space-y-2 rounded-lg border border-gray-200 dark:border-gray-800 p-2">
          <input value={gName} onChange={(e) => setGName(e.target.value)} placeholder="Group name, e.g. O" aria-label="Group name" className={fieldCls} />
          <input value={gText} onChange={(e) => setGText(e.target.value)} placeholder={gridNames.length ? `${gridNames.length} selected in the Font tab, or type: O C G Q` : 'Glyphs: O C G Q'} aria-label="Glyphs in the group" className={fieldCls} />
          <div className="flex items-center gap-3 text-xs text-gray-600 dark:text-gray-300">
            {[['right', 'Left side'], ['left', 'Right side']].map(([k, label]) => <label key={k} className="flex items-center gap-1"><input type="checkbox" checked={sides[k]} onChange={(e) => setSides(x => ({ ...x, [k]: e.target.checked }))} className="rounded text-brand-600" />{label}</label>)}
          </div>
          <div className="flex gap-1.5">
            <Button size="sm" onClick={makeGroup} disabled={!sides.left && !sides.right}><Plus size={14} /> Make</Button>
            <Button size="sm" variant="outline" onClick={autoGroups} title="À Á Â … kern like A"><Wand2 size={14} /> Accented letters</Button>
          </div>
          <Button size="sm" variant="outline" onClick={sideGroups} title="Letters of one script whose sides have the same shape: H I N M on the left, ب ت ث in Arabic, ক ফ in Bangla…"><Wand2 size={14} /> By the shape of the sides (any script)</Button>
          <p className="text-[10px] text-gray-500">Group glyphs whose sides have the same shape: the left sides of O C G Q, the right sides of O D Q.</p>
        </div>
        <div className="space-y-1.5 rounded-lg border border-gray-200 dark:border-gray-800 p-2.5">
          <div className="text-xs font-semibold text-gray-800 dark:text-gray-100">{t('Kern automatically')}</div>
          <p className="text-[10px] text-gray-500">{t('Every pair of these letters is measured: the white between them is made like the usual white between these letters. Any script; right-to-left pairs are read right to left.')}</p>
          <textarea value={akText ?? defaultLetters} onChange={(e) => setAkText(e.target.value)} rows={2} aria-label={t('Letters to kern')} className={cn(fieldCls, 'font-normal text-sm')} />
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-gray-600 dark:text-gray-400">
            <label className="flex items-center gap-1">{t('Strength')} <input type="range" min={20} max={120} value={akStrength} onChange={(e) => setAkStrength(Number(e.target.value))} className="w-24 accent-brand-600" /> {akStrength}%</label>
            <label className="flex items-center gap-1"><input type="checkbox" checked={akReplace} onChange={(e) => setAkReplace(e.target.checked)} className="accent-brand-600" /> {t('Replace kerning that is there')}</label>
          </div>
          <Button size="sm" onClick={autoKern}><Wand2 size={14} /> {t('Kern the pairs')}</Button>
        </div>
        {!groupRows.length && <p className="text-xs text-gray-500">Glyphs with the same shape on one side kern alike. Put them in a group from the inspector (Kern group fields), and kerning one kerns them all.</p>}
        <ul className="space-y-2">
          {groupRows.map(([name, members]) => (
            <li key={name} className="text-xs">
              <div className="font-medium text-gray-800 dark:text-gray-200">{show(name)} <span className="text-gray-400 font-normal">{name.startsWith('@kern1.') ? 'right side' : 'left side'}</span></div>
              <div className="text-gray-500 break-words">{members.map(n => charOfName.get(n) || n).join(' ')}</div>
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
};

export default KerningTab;
