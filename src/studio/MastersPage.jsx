// Masters (FontLab's Font masters, FontForge's multiple masters): other weights or widths of the
// same design in one project. Each glyph keeps one outline per master; masters with matching
// points vary between each other and make a variable font.

import React, { useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import * as opentype from 'opentype.js';
import { Plus, Trash2, Wand2, Sparkles, Upload } from 'lucide-react';
import { Button } from '../components/UIComponents';
import { cn, plural } from '../utils/utils';
import { mastersOf, addMaster, removeMaster, glyphMasterStatus, matchMasterGlyph, buildFromMasters } from '../fontlab/engine/masters';
import { AXIS_NAMES } from '../fontlab/engine/variable';
import { openProject, familyName } from '../fontlab/engine/project';
import { fieldCls, labelCls } from './styles';

const parseCff = (b) => opentype.parse(b);
const AXES = Object.entries(AXIS_NAMES);

const MastersPage = ({ project, apply, onOpenProject, onShowGlyphs }) => {
  const info = mastersOf(project);
  const [name, setName] = useState('Bold');
  const [tag, setTag] = useState(info.axes[0]?.tag || 'wght');
  const [value, setValue] = useState(700);
  const [source, setSource] = useState(null); // { project, file }
  const [busy, setBusy] = useState(false);

  const status = useMemo(() => {
    const out = Object.fromEntries(info.masters.map(m => [m.name, { same: [], differs: [], none: [] }]));
    project.glyphs.forEach((g, gid) => {
      if (g.removed || g.components?.length || !g.contours.length) return;
      Object.entries(glyphMasterStatus(project, gid)).forEach(([m, s]) => out[m]?.[s].push(gid));
    });
    return out;
  }, [project, info.masters]);

  const add = () => {
    try {
      let res = null;
      const axis = info.axes.some(a => a.tag === tag) ? null : { tag, name: AXIS_NAMES[tag], default: tag === 'wght' ? (project.os2.usWeightClass || 400) : tag === 'wdth' ? 100 : 0 };
      apply((p) => { res = addMaster(p, { name, location: { [tag]: Number(value) }, source: source?.project || null, axis }); return res.project; }, `Added the master ${name}`);
      setTimeout(() => {
        if (!res) return;
        toast.success(source ? `${plural(res.matched, 'glyph')} match${res.differs.length ? `, ${res.differs.length} need matching` : ''}${res.missing.length ? `, ${res.missing.length} not in ${source.file}` : ''}.` : `${name} starts as a copy of the main master: draw its glyphs heavier or wider.`);
      }, 0);
      setSource(null);
    } catch (err) { toast.error(err.message); }
  };
  const pickFile = async (file) => {
    if (!file) return;
    try { const p = await openProject(await file.arrayBuffer(), { parseCff, fileName: file.name }); setSource({ project: p, file: file.name }); if (name === 'Bold') setName(familyName(p) === familyName(project) ? (p.names.find(n => n.nameID === 2)?.value || name) : name); }
    catch (err) { toast.error(`Could not open ${file.name}: ${err.message}`); }
  };
  const matchAll = (m) => {
    let fixed = 0;
    apply((p) => status[m].differs.reduce((acc, gid) => { const r = matchMasterGlyph(acc, gid, m); if (r.ok) fixed++; return r.project; }, p), `Matched the points of ${m}`);
    setTimeout(() => toast(`${plural(fixed, 'glyph')} of ${status[m].differs.length} now match.`), 0);
  };
  const build = async () => {
    setBusy(true);
    try {
      const { project: vf, report } = buildFromMasters(project, { family: familyName(project) });
      await onOpenProject(vf, { name: `${familyName(project)} Variable` });
      toast.success(`The variable font is open as a new project${report?.skipped?.length ? `; ${plural(report.skipped.length, 'glyph')} stay the same in every master` : ''}.`);
    } catch (err) { toast.error(err.message); }
    finally { setBusy(false); }
  };

  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 space-y-3">
        <div className="flex flex-wrap items-start gap-2">
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-semibold text-gray-900 dark:text-white">Masters</h3>
            <p className="text-xs text-gray-500 dark:text-gray-400">Other weights or widths of this design. Switch master at the bottom of a text tab to draw it. Glyphs whose points match in every master vary smoothly in the variable font.</p>
          </div>
          {info.masters.length > 0 && <Button size="sm" onClick={build} disabled={busy}><Sparkles size={14} /> {busy ? 'Building…' : 'Make the variable font'}</Button>}
        </div>
        <ul className="divide-y divide-gray-100 dark:divide-gray-800">
          {info.all.map(m => (
            <li key={m.name} className="flex flex-wrap items-center gap-3 py-2 text-xs">
              <span className="w-32 font-medium text-gray-900 dark:text-white truncate">{m.name}{m.main && <span className="ml-1 text-[10px] font-normal text-gray-400">main</span>}</span>
              <span className="text-gray-500 tabular-nums">{info.axes.map(a => `${a.name} ${m.location[a.tag] ?? a.default}`).join(' · ') || 'No axis yet'}</span>
              {!m.main && status[m.name] && (
                <span className="flex items-center gap-2 ml-auto">
                  <span className="text-green-700 dark:text-green-400">{status[m.name].same.length} match</span>
                  {status[m.name].differs.length > 0 && <button type="button" onClick={() => onShowGlyphs(status[m.name].differs)} className="text-amber-700 dark:text-amber-300 hover:underline">{status[m.name].differs.length} differ</button>}
                  {status[m.name].none.length > 0 && <button type="button" onClick={() => onShowGlyphs(status[m.name].none)} className="text-gray-500 hover:underline">{status[m.name].none.length} not drawn</button>}
                  {status[m.name].differs.length > 0 && <Button size="sm" variant="outline" onClick={() => matchAll(m.name)}><Wand2 size={13} /> Match points</Button>}
                  <button type="button" onClick={() => apply(p => removeMaster(p, m.name), `Removed the master ${m.name}`)} aria-label={`Remove the master ${m.name}`} className="p-1 rounded text-gray-400 hover:text-red-600"><Trash2 size={14} /></button>
                </span>
              )}
            </li>
          ))}
        </ul>
      </section>
      <section className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 space-y-3">
        <h3 className="text-sm font-semibold text-gray-900 dark:text-white">Add a master</h3>
        <div className="grid sm:grid-cols-3 gap-3">
          <label className="block"><span className={labelCls}>Name</span><input value={name} onChange={(e) => setName(e.target.value)} className={cn(fieldCls, 'mt-0.5')} /></label>
          <label className="block"><span className={labelCls}>Axis</span>
            <select value={tag} onChange={(e) => setTag(e.target.value)} className={cn(fieldCls, 'mt-0.5')}>{AXES.map(([t, n]) => <option key={t} value={t}>{n} ({t})</option>)}</select>
          </label>
          <label className="block"><span className={labelCls}>Where on the axis</span><input type="number" value={value} onChange={(e) => setValue(e.target.value)} className={cn(fieldCls, 'mt-0.5')} /></label>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex items-center gap-1.5 text-xs text-brand-700 dark:text-brand-300 cursor-pointer"><Upload size={14} /> {source ? `Glyphs from ${source.file}` : 'Take its glyphs from a font file (optional)'}
            <input type="file" accept=".ttf,.otf,.woff,.woff2" hidden onChange={(e) => pickFile(e.target.files?.[0])} />
          </label>
          {source && <button type="button" onClick={() => setSource(null)} className="text-[11px] text-gray-500 hover:underline">Copy the main master instead</button>}
          <Button size="sm" className="ml-auto" onClick={add} disabled={!name.trim()}><Plus size={14} /> Add</Button>
        </div>
      </section>
    </div>
  );
};

export default MastersPage;
