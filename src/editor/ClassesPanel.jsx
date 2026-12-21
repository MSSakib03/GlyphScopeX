import React, { useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { Plus, Trash2, Wand2, Boxes } from 'lucide-react';
import { Button } from '../components/UIComponents';
import { cn, plural } from '../utils/utils';
import { fieldCls, labelCls, panelCls } from '../fontlab/labUtils';
import { sourceOf, setGroup } from '../fontlab/engine/source';
import { matches } from './glyphSearch';
import { suggestKernGroups, applyKernGroups } from '../fontlab/engine/kernClasses';

const isKern = (n) => n.startsWith('@kern1.') || n.startsWith('@kern2.');

/**
 * Classes (FontLab Classes panel, FontForge "Glyph classes"): named lists of glyphs for feature
 * code (@name) and the kerning groups, with groups made from side shapes in one go.
 */
const ClassesPanel = ({ project, apply }) => {
  const groups = sourceOf(project).groups || {};
  const names = useMemo(() => new Set(project.glyphs.filter(g => !g.removed).map(g => g.name)), [project]);
  const classes = Object.keys(groups).filter(n => !isKern(n)).sort();
  const kern1 = Object.keys(groups).filter(n => n.startsWith('@kern1.')).length;
  const kern2 = Object.keys(groups).filter(n => n.startsWith('@kern2.')).length;
  const [name, setName] = useState('');
  const [list, setList] = useState('');
  const [query, setQuery] = useState('');
  const [tolerance, setTolerance] = useState(12);
  const [suggestion, setSuggestion] = useState(null);

  const fromSearch = () => {
    if (!query.trim()) return;
    const hits = project.glyphs.map((g, i) => i).filter(i => i > 0 && !project.glyphs[i].removed && matches(project, i, query.trim())).map(i => project.glyphs[i].name);
    setList(hits.join(' '));
    if (!name.trim()) setName(query.trim().replace(/[^\w.]+/g, '_').replace(/^_+|_+$/g, '') || 'class');
  };
  const save = () => {
    const clean = name.trim().replace(/^@/, '');
    const members = list.split(/[\s,]+/).filter(Boolean);
    const bad = members.filter(m => !names.has(m));
    if (!clean || !members.length) return;
    if (isKern(clean)) { toast.error('Names starting with kern1. or kern2. are kerning groups; set those in the glyph inspector.'); return; }
    apply((p) => setGroup(p, clean, members.filter(m => names.has(m))), `Saved the class @${clean}`);
    toast.success(`@${clean}: ${plural(members.length - bad.length, 'glyph')}${bad.length ? `; not in the font: ${bad.slice(0, 5).join(', ')}` : ''}.`);
    setName(''); setList('');
  };
  const suggest = () => setSuggestion(suggestKernGroups(project, { tolerance }));
  const applySuggestion = () => {
    const r = applyKernGroups(project, suggestion);
    if (!r.moved) { toast('Every glyph already has a group.'); return; }
    apply(() => r.project, `Made kerning groups (${plural(r.moved, 'glyph')})`);
    toast.success(`Put ${plural(r.moved, 'glyph side')} into kerning groups. Glyphs that already had a group kept it.`);
    setSuggestion(null);
  };

  return (
    <div className="space-y-4">
      <div className={cn(panelCls, 'p-4 space-y-3')}>
        <div className="flex items-center gap-2"><Boxes size={15} className="text-brand-600 dark:text-brand-400" /><h3 className="text-sm font-semibold text-gray-900 dark:text-white">Glyph classes</h3></div>
        <p className="text-xs text-gray-500 dark:text-gray-400">Named lists of glyphs. Use them in Code as @name, for example <code>sub @lower by @smallcaps;</code>. They go into downloads only through the rules that use them.</p>
        {classes.length ? (
          <div className="space-y-1.5">
            {classes.map(c => (
              <div key={c} className="flex items-start gap-2 rounded-lg border border-gray-200 dark:border-gray-800 px-2.5 py-1.5 text-xs">
                <button type="button" className="font-medium text-brand-700 dark:text-brand-300 hover:underline" onClick={() => { setName(c); setList(groups[c].join(' ')); }}>@{c}</button>
                <span className="min-w-0 flex-1 text-gray-600 dark:text-gray-300 break-words">{groups[c].slice(0, 40).join(' ')}{groups[c].length > 40 ? ` … (${groups[c].length})` : ''}</span>
                <Button size="xs" variant="ghost" onClick={() => apply((p) => setGroup(p, c, []), `Removed the class @${c}`)} aria-label={`Remove the class ${c}`}><Trash2 size={12} /></Button>
              </div>
            ))}
          </div>
        ) : <p className="text-xs text-gray-500 dark:text-gray-400">No classes yet.</p>}
        <div className="grid sm:grid-cols-[10rem_minmax(0,1fr)] gap-2">
          <label><span className={labelCls}>Name</span><input value={name} onChange={(e) => setName(e.target.value)} placeholder="lower" className={cn(fieldCls, 'mt-0.5 py-1 text-xs')} /></label>
          <label><span className={labelCls}>Glyph names</span><input value={list} onChange={(e) => setList(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') save(); }} placeholder="a b c d" className={cn(fieldCls, 'mt-0.5 py-1 text-xs')} /></label>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') fromSearch(); }} placeholder="Fill from a search, like *.sc or is:empty" aria-label="Fill the class from a search" className={cn(fieldCls, 'w-64 py-1 text-xs')} />
          <Button size="xs" variant="outline" onClick={fromSearch} disabled={!query.trim()}>Fill</Button>
          <Button size="xs" onClick={save} disabled={!name.trim() || !list.trim()}><Plus size={12} /> Save class</Button>
        </div>
      </div>

      <div className={cn(panelCls, 'p-4 space-y-3')}>
        <div className="flex items-center gap-2"><Wand2 size={15} className="text-brand-600 dark:text-brand-400" /><h3 className="text-sm font-semibold text-gray-900 dark:text-white">Kerning groups</h3></div>
        <p className="text-xs text-gray-500 dark:text-gray-400">{kern1 || kern2 ? `${plural(kern1, 'group')} for the left side of pairs and ${plural(kern2, 'group')} for the right side.` : 'No kerning groups yet.'} Glyphs in one group kern alike, so one pair covers them all. Accented letters join their base letter, and other glyphs join when their side has the same shape.</p>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-xs text-gray-600 dark:text-gray-300">How alike (units)
            <input type="number" min={1} max={100} value={tolerance} onChange={(e) => setTolerance(Math.max(1, Number(e.target.value) || 12))} className={cn(fieldCls, 'w-20 py-1 text-xs')} /></label>
          <Button size="sm" variant="outline" onClick={suggest}><Wand2 size={14} /> Suggest groups</Button>
        </div>
        {suggestion && (
          <div className="space-y-2">
            {['left', 'right'].map(side => (
              <div key={side}>
                <div className="text-[11px] font-medium text-gray-500 dark:text-gray-400">{side === 'left' ? 'Right sides (glyph on the left of a pair)' : 'Left sides (glyph on the right of a pair)'}: {plural(suggestion[side].size, 'group')}</div>
                <div className="flex flex-wrap gap-1 max-h-32 overflow-y-auto">
                  {[...suggestion[side].entries()].slice(0, 60).map(([g, m]) => <span key={g} className="rounded-md border border-gray-200 dark:border-gray-700 px-1.5 py-0.5 text-[11px] text-gray-700 dark:text-gray-200" title={m.join(' ')}>{g} ({m.length})</span>)}
                </div>
              </div>
            ))}
            <Button size="sm" onClick={applySuggestion} disabled={!suggestion.left.size && !suggestion.right.size}>Use these groups</Button>
          </div>
        )}
      </div>
    </div>
  );
};

export default ClassesPanel;
