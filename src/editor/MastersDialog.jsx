import React, { useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { Layers3, X, Plus, Trash2, Download, Wand2, Spline } from 'lucide-react';
import { Button } from '../components/UIComponents';
import { cn, plural } from '../utils/utils';
import { fieldCls, labelCls } from '../fontlab/labUtils';
import { compileProject, familyName } from '../fontlab/engine/project';
import { contoursToPath } from '../fontlab/engine/outline';
import { AXIS_NAMES } from '../fontlab/engine/variable';
import { mastersOf, addMaster, removeMaster, glyphMasterStatus, matchMasterGlyph, interpolateGlyph, masterAsProject, setMasterGlyph, buildFromMasters } from '../fontlab/engine/masters';
import { loadPathOps } from '../fontlab/engine/pathops';
import { actionById, runAction, defaultsOf } from '../fontlab/engine/effects';
import { buildFontFile, defaultFileStem } from '../fontlab/labExport';

const NEW_AXES = [['wght', 400, 700], ['wdth', 100, 75], ['opsz', 12, 72], ['slnt', 0, -10]];

/**
 * Masters in one project (FontLab Font › Masters): add a master as a copy, from another open
 * font or made bolder or lighter; see how many glyphs fit; preview text anywhere between them;
 * build the variable font.
 */
const MastersDialog = ({ project, apply, fonts = [], openSource, onBuilt, onClose }) => {
  const info = mastersOf(project);
  const [name, setName] = useState('Bold');
  const [tag, setTag] = useState(info.axes[0]?.tag || 'wght');
  const known = info.axes.find(a => a.tag === tag);
  const preset = NEW_AXES.find(a => a[0] === tag) || [tag, 0, 100];
  const [mainAt, setMainAt] = useState(String(known?.default ?? preset[1]));
  const [at, setAt] = useState(String(preset[2]));
  const [from, setFrom] = useState('bolder');
  const [amount, setAmount] = useState('20');
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState('Hamburgefonstiv');
  const [loc, setLoc] = useState(() => info.mainLocation);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const counts = useMemo(() => {
    const c = Object.fromEntries(info.masters.map(m => [m.name, { same: 0, differs: 0, none: 0 }]));
    project.glyphs.forEach((g, gid) => {
      if (g.removed || g.components?.length || !g.contours.length) return;
      Object.entries(glyphMasterStatus(project, gid)).forEach(([n, st]) => { c[n][st]++; });
    });
    return c;
  }, [project, info.masters]);

  const add = async () => {
    setBusy(true);
    try {
      const location = { [tag]: Number(at) };
      const axis = known ? null : { tag, default: Number(mainAt) };
      let source = null;
      if (from.startsWith('font:')) { source = await openSource(from.slice(5)); if (!source) throw new Error('That font could not be read.'); }
      let { project: q, matched, differs, missing } = addMaster(project, { name, location, source, axis });
      if (from === 'bolder' || from === 'lighter') {
        await loadPathOps();
        const a = actionById('weight');
        const mp = masterAsProject(q, name.trim());
        const gids = mp.glyphs.map((g, i) => i).filter(i => q.glyphs[i].meta?.masters?.[name.trim()]);
        const res = runAction(mp, a, { ...defaultsOf(a), amount: (from === 'bolder' ? 1 : -1) * Math.abs(Number(amount) || 0) }, gids);
        res.changed.forEach((gid) => { q = setMasterGlyph(q, gid, name.trim(), { contours: res.project.glyphs[gid].contours, advance: res.project.glyphs[gid].advance }); });
        // bolder outlines get new points, so they no longer fit; FontLab users then fix them by hand
        differs = res.changed.filter(gid => glyphMasterStatus(q, gid)[name.trim()] !== 'same').map(gid => q.glyphs[gid].name);
        matched -= differs.length;
      }
      apply(() => q, `Added the master ${name.trim()}`);
      toast.success(`Added ${name.trim()}: ${plural(matched, 'glyph')} fit${differs.length ? `, ${differs.length} need their points matched` : ''}${missing.length ? `, ${missing.length} not in that font` : ''}.`);
      setName('');
    } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };

  const matchAll = (m) => {
    let q = project; let fixed = 0;
    project.glyphs.forEach((g, gid) => { if (glyphMasterStatus(q, gid)[m] === 'differs') { const r = matchMasterGlyph(q, gid, m); if (r.ok && r.project !== q) { q = r.project; fixed++; } } });
    if (fixed) { apply(() => q, `Matched ${plural(fixed, 'glyph')} in ${m}`); toast.success(`Matched ${plural(fixed, 'glyph')}.`); } else toast('None could be matched by reordering; those need the same points drawn.');
  };
  const downloadMaster = async (m) => {
    try {
      const buffer = await buildFontFile(masterAsProject(project, m));
      const { saveAs } = await import('file-saver');
      saveAs(new Blob([buffer], { type: 'font/ttf' }), `${defaultFileStem(project)}-${m.replace(/\s+/g, '')}.ttf`);
    } catch (e) { toast.error(`Could not build it: ${e.message}`); }
  };
  const build = async () => {
    setBusy(true);
    try {
      const fam = familyName(project);
      const { project: vf, report } = buildFromMasters(project, { family: fam });
      await onBuilt(compileProject(vf), { name: `${fam} Variable`, sourceName: `${info.all.length} masters`, mode: 'axes' });
      toast.success(report.problems.length ? `Built. ${plural(report.problems.length, 'glyph')} stay as the main master draws them.` : 'Built the variable font.');
      onClose();
    } catch (e) { toast.error(`Could not build it: ${e.message}`); } finally { setBusy(false); }
  };

  const cmap = useMemo(() => { const m = new Map(); project.glyphs.forEach((g, i) => { if (!g.removed) g.unicodes.forEach(u => { if (!m.has(u)) m.set(u, i); }); }); return m; }, [project]);
  const line = useMemo(() => {
    let x = 0; const parts = [];
    [...text].slice(0, 40).forEach((ch) => {
      const gid = cmap.get(ch.codePointAt(0));
      if (gid === undefined) return;
      const v = interpolateGlyph(project, gid, loc) || { contours: project.glyphs[gid].contours, advance: project.glyphs[gid].advance, off: true };
      parts.push({ x, d: contoursToPath(v.contours), off: v.off }); x += v.advance;
    });
    return { parts, width: x };
  }, [text, cmap, project, loc]);

  return (
    <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center bg-black/30 p-2 sm:p-6" role="dialog" aria-modal="true" aria-label="Masters" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="w-full max-w-3xl max-h-[92vh] flex flex-col rounded-2xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 shadow-xl overflow-hidden">
        <div className="flex items-center gap-2 border-b border-gray-200 dark:border-gray-800 px-4 py-2.5">
          <Layers3 size={16} className="text-brand-600 dark:text-brand-400" />
          <h2 className="flex-1 text-sm font-semibold text-gray-900 dark:text-white">Masters</h2>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close"><X size={16} /></Button>
        </div>
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          <p className="text-xs text-gray-500 dark:text-gray-400">Draw several styles of the font in this one project, such as Regular and Bold. Glyphs whose points match in every master can vary between them; the rest stay as the main master draws them. Switch master in Draw, above the drawing.</p>
          <div className="space-y-1.5">
            {info.all.map(m => (
              <div key={m.name} className="flex flex-wrap items-center gap-2 rounded-lg border border-gray-200 dark:border-gray-800 px-3 py-2 text-xs">
                <span className="font-medium text-gray-900 dark:text-white">{m.name}</span>
                <span className="text-gray-500 dark:text-gray-400">{info.axes.map(a => `${a.name} ${m.location[a.tag] ?? a.default}`).join(', ') || 'the main master'}{m.main ? ' · main' : ''}</span>
                {!m.main && <span className="text-gray-600 dark:text-gray-300">{counts[m.name].same} fit{counts[m.name].differs ? `, ${counts[m.name].differs} don’t` : ''}{counts[m.name].none ? `, ${counts[m.name].none} not drawn` : ''}</span>}
                <span className="ml-auto flex items-center gap-1">
                  {!m.main && counts[m.name].differs > 0 && <Button size="xs" variant="outline" onClick={() => matchAll(m.name)}><Wand2 size={12} /> Match points</Button>}
                  <Button size="xs" variant="ghost" onClick={() => downloadMaster(m.name)} title={`Download ${m.name} as a static font`}><Download size={12} /> TTF</Button>
                  {!m.main && <Button size="xs" variant="ghost" onClick={() => apply((p) => removeMaster(p, m.name), `Removed the master ${m.name}`)} aria-label={`Remove the master ${m.name}`}><Trash2 size={12} /></Button>}
                </span>
              </div>
            ))}
          </div>

          <div className="rounded-xl border border-gray-200 dark:border-gray-800 p-3 space-y-2">
            <div className="text-xs font-medium text-gray-700 dark:text-gray-300">Add a master</div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <label><span className={labelCls}>Name</span><input value={name} onChange={(e) => setName(e.target.value)} className={cn(fieldCls, 'mt-0.5 py-1 text-xs')} /></label>
              <label><span className={labelCls}>Axis</span>
                <select value={tag} onChange={(e) => { const t = e.target.value; setTag(t); const ps = NEW_AXES.find(a => a[0] === t); const k = info.axes.find(a => a.tag === t); setMainAt(String(k?.default ?? ps?.[1] ?? 0)); setAt(String(ps?.[2] ?? 100)); }} className={cn(fieldCls, 'mt-0.5 py-1 text-xs')}>
                  {[...new Set([...info.axes.map(a => a.tag), ...NEW_AXES.map(a => a[0])])].map(t => <option key={t} value={t}>{AXIS_NAMES[t] || t} ({t})</option>)}
                </select>
              </label>
              <label><span className={labelCls}>The main master at</span><input type="number" value={mainAt} disabled={!!known} onChange={(e) => setMainAt(e.target.value)} className={cn(fieldCls, 'mt-0.5 py-1 text-xs')} /></label>
              <label><span className={labelCls}>This master at</span><input type="number" value={at} onChange={(e) => setAt(e.target.value)} className={cn(fieldCls, 'mt-0.5 py-1 text-xs')} /></label>
            </div>
            <div className="flex flex-wrap items-end gap-2">
              <label className="min-w-[14rem] flex-1"><span className={labelCls}>Its glyphs</span>
                <select value={from} onChange={(e) => setFrom(e.target.value)} className={cn(fieldCls, 'mt-0.5 py-1 text-xs')}>
                  <option value="bolder">The main master made bolder</option>
                  <option value="lighter">The main master made lighter</option>
                  <option value="copy">A copy of the main master, to redraw</option>
                  {fonts.map(f => <option key={f.id} value={`font:${f.id}`}>From {f.name}</option>)}
                </select>
              </label>
              {(from === 'bolder' || from === 'lighter') && <label className="w-28"><span className={labelCls}>By (units)</span><input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} className={cn(fieldCls, 'mt-0.5 py-1 text-xs')} /></label>}
              <Button size="sm" disabled={busy || !name.trim()} onClick={add}><Plus size={14} /> Add master</Button>
            </div>
            {(from === 'bolder' || from === 'lighter') && <p className="text-[11px] text-gray-500 dark:text-gray-400">Making strokes bolder adds and moves points, so most glyphs then need redrawing with the main master’s points before they can vary. A copy keeps every point and is the easier start.</p>}
          </div>

          {info.masters.length > 0 && (
            <div className="rounded-xl border border-gray-200 dark:border-gray-800 p-3 space-y-2">
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-xs font-medium text-gray-700 dark:text-gray-300">Preview between the masters</span>
                {info.axes.map(a => (
                  <label key={a.tag} className="flex items-center gap-1.5 text-xs text-gray-600 dark:text-gray-300">{a.name}
                    <input type="range" min={a.min} max={a.max} value={loc[a.tag] ?? a.default} onChange={(e) => setLoc(l => ({ ...l, [a.tag]: Number(e.target.value) }))} className="w-32 accent-brand-600" aria-label={a.name} />
                    <span className="w-9 tabular-nums">{loc[a.tag] ?? a.default}</span>
                  </label>
                ))}
              </div>
              <input value={text} onChange={(e) => setText(e.target.value)} aria-label="Preview text" className={cn(fieldCls, 'py-1 text-xs')} />
              <svg viewBox={`0 ${-project.upm * 0.95} ${Math.max(1, line.width)} ${project.upm * 1.25}`} className="h-16 w-full text-gray-900 dark:text-gray-100" preserveAspectRatio="xMinYMid meet" aria-label="Preview">
                {line.parts.map((pt, i) => <path key={i} d={pt.d} transform={`translate(${pt.x} 0) scale(1 -1)`} className={pt.off ? 'fill-amber-600 dark:fill-amber-400' : 'fill-current'} />)}
              </svg>
              <p className="text-[11px] text-gray-500 dark:text-gray-400">Glyphs in amber don’t fit every master yet, so they don’t change.</p>
            </div>
          )}
        </div>
        <div className="flex items-center justify-end gap-2 border-t border-gray-200 dark:border-gray-800 px-4 py-2.5">
          <Button variant="ghost" size="sm" onClick={onClose}>Close</Button>
          <Button size="sm" disabled={busy || !info.masters.length} onClick={build}><Spline size={14} /> Build the variable font</Button>
        </div>
      </div>
    </div>
  );
};

export default MastersDialog;
