import React, { useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { saveAs } from 'file-saver';
import { Download, Plus, X, Scissors, FolderInput } from 'lucide-react';
import { Button, Segmented } from '../components/UIComponents';
import { cn, plural, axisStep, axisValue } from '../utils/utils';
import { familyName } from './engine/project';
import { variationInfo, styleForLocation } from './engine/variable';
import { makeStaticFont, limitAxes, zipFiles } from './labExport';
import { licenceEntries } from './engine/licence';
import { fieldCls, labelCls, panelCls, checkRow, checkCls } from './labUtils';

const settingsOf = (loc) => Object.entries(loc).map(([t, v]) => `"${t}" ${v}`).join(', ');
const sameLoc = (a, b) => Object.keys(a).every(k => a[k] === b[k]);
/** File names made different by a number, ignoring case: one ZIP or folder can't hold two alike. */
const distinctNames = (files) => {
  const taken = new Set();
  return files.map(f => {
    let fileName = f.fileName;
    for (let k = 2; taken.has(fileName.toLowerCase()); k++) fileName = f.fileName.replace(/(\.\w+)$/, `-${k}$1`);
    taken.add(fileName.toLowerCase());
    return { ...f, fileName };
  });
};

/**
 * The Axes view of a variable font: try any point on the axes, make static fonts from named
 * styles or any point, and narrow or fix axes into a smaller variable font.
 */
const VariableMode = ({ project, family, buffer, onOpenBuilt, onAddFonts }) => {
  const info = useMemo(() => variationInfo(project), [project]);
  const defaults = useMemo(() => Object.fromEntries((info?.axes || []).map(a => [a.tag, a.default])), [info]);
  const [loc, setLoc] = useState(defaults);
  const [sample, setSample] = useState('');
  if (!info) return null;
  const fam = familyName(project);
  const text = sample || (project.glyphs.some(g => g.unicodes.includes(0x0995)) ? 'আমার সোনার বাংলা Hamburgefonstiv' : 'Hamburgefonstiv 0123');

  return (
    <div className="space-y-4">
      <div className={cn(panelCls, 'p-4 space-y-3')}>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Named styles">
          {info.instances.map((inst, i) => (
            <button key={i} type="button" onClick={() => setLoc({ ...defaults, ...inst.location })} aria-pressed={sameLoc(inst.location, loc)}
              className={cn('px-2.5 py-1 rounded-full text-xs border transition-colors', sameLoc(inst.location, loc) ? 'bg-brand-600 border-brand-600 text-onpress' : 'border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:border-brand-400')}>
              {inst.name}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2">
          {info.axes.map(a => (
            <label key={a.tag} className="block">
              <span className="flex justify-between text-[11px] text-gray-500 dark:text-gray-400"><span className="font-medium">{a.name} <span className="font-mono">{a.tag}</span></span><span className="tabular-nums">{loc[a.tag]}</span></span>
              <input type="range" min={a.min} max={a.max} step={axisStep(a)} value={loc[a.tag] ?? a.default} onChange={(e) => setLoc(l => ({ ...l, [a.tag]: axisValue(a, Number(e.target.value)) }))} className="w-full accent-brand-600" aria-label={a.name} />
              <span className="flex justify-between text-[11px] text-gray-500 dark:text-gray-400 tabular-nums"><span>{a.min}</span><span>default {a.default}</span><span>{a.max}</span></span>
            </label>
          ))}
        </div>
        <input value={sample} onChange={(e) => setSample(e.target.value)} placeholder={text} aria-label="Preview text" dir="auto" className={fieldCls} />
        <div className="text-gray-900 dark:text-gray-100 break-words leading-snug" style={{ fontFamily: family ? `"${family}"` : undefined, fontSize: 44, fontVariationSettings: settingsOf(loc) }}>{text}</div>
      </div>

      <StaticFonts key={`s-${fam}-${project.raw.fvar.length}`} project={project} info={info} fam={fam} loc={loc} buffer={buffer} onAddFonts={onAddFonts} />
      <NarrowAxes key={`n-${project.raw.fvar.length}`} info={info} fam={fam} buffer={buffer} onOpenBuilt={onOpenBuilt} />
    </div>
  );
};

const StaticFonts = ({ project, info, fam, loc, buffer, onAddFonts }) => {
  const [picked, setPicked] = useState(() => new Set(info.instances.map((_, i) => i)));
  const [extra, setExtra] = useState([]);
  const [format, setFormat] = useState('ttf');
  const [family, setFamily] = useState(fam);
  const [busy, setBusy] = useState(false);
  const list = [...info.instances.filter((_, i) => picked.has(i)), ...extra];
  const addCurrent = () => {
    if ([...info.instances, ...extra].some(i => sameLoc(i.location, loc))) { toast('That point is already in the list.'); return; }
    setExtra(x => [...x, { name: styleForLocation(loc, info.axes, { italic: info.italic }), location: { ...loc } }]);
  };
  const build = async (as) => {
    setBusy(true);
    try {
      const files = [];
      for (const inst of list) files.push(await makeStaticFont(buffer, { ...inst, name: inst.name.trim() || styleForLocation(inst.location, info.axes, { italic: info.italic }), family: family.trim() || fam }, { format: as }));
      return distinctNames(files);
    } finally { setBusy(false); }
  };
  const download = async () => {
    try {
      const files = await build(format);
      if (files.length === 1) saveAs(new Blob([files[0].buffer]), files[0].fileName);
      else saveAs(await zipFiles([...files, ...await licenceEntries(project)]), `${(family.trim() || fam).replace(/\s+/g, '-')}-static.zip`);
      toast.success(`Made ${plural(files.length, 'static font')}.`);
    } catch (err) { toast.error(`Could not make the fonts: ${err?.message || err}`); }
  };
  const open = async () => {
    try {
      const files = await build('ttf');
      await onAddFonts(files);
      toast.success(`${plural(files.length, 'static font')} open with your other fonts.`);
    } catch (err) { toast.error(`Could not open them: ${err?.message || err}`); }
  };

  return (
    <div className={cn(panelCls, 'p-4 space-y-3')}>
      <div>
        <h3 className="text-sm font-semibold text-gray-900 dark:text-white">Make static fonts</h3>
        <p className="text-xs text-gray-500 dark:text-gray-400">One font file for each style, with names, weight and style flags set so apps group them as one family.</p>
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1.5">
        {info.instances.map((inst, i) => (
          <label key={i} className={checkRow}><input type="checkbox" className={checkCls} checked={picked.has(i)} onChange={(e) => setPicked(s => { const n = new Set(s); if (e.target.checked) n.add(i); else n.delete(i); return n; })} /> {inst.name}</label>
        ))}
        {extra.map((x, i) => (
          <span key={`x${i}`} className="inline-flex items-center gap-1 text-xs">
            <input value={x.name} onChange={(e) => setExtra(list2 => list2.map((y, k) => (k === i ? { ...y, name: e.target.value } : y)))} aria-label="Style name" className={cn(fieldCls, 'w-32 py-0.5')} />
            <span className="text-[11px] text-gray-500 dark:text-gray-400">{Object.values(x.location).join(', ')}</span>
            <button type="button" onClick={() => setExtra(list2 => list2.filter((_, k) => k !== i))} aria-label={`Remove ${x.name}`} className="text-gray-500 dark:text-gray-400 hover:text-red-600 dark:hover:text-red-400"><X size={13} /></button>
          </span>
        ))}
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <Button variant="ghost" size="sm" onClick={addCurrent}><Plus size={14} /> Add the sliders' style</Button>
        <span className="text-[11px] text-gray-500 dark:text-gray-400">{picked.size === info.instances.length ? '' : <button type="button" className="underline" onClick={() => setPicked(new Set(info.instances.map((_, i) => i)))}>Pick all</button>}</span>
      </div>
      <div className="grid sm:grid-cols-[1fr_auto] gap-2 items-end">
        <label className="block"><span className={labelCls}>Family name</span><input value={family} onChange={(e) => setFamily(e.target.value)} className={cn(fieldCls, 'mt-0.5')} /></label>
        <Segmented ariaLabel="Format" options={[{ value: 'ttf', label: 'TTF' }, { value: 'woff2', label: 'WOFF2' }]} value={format} onChange={setFormat} />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={!list.length || busy || !buffer} onClick={download}><Download size={14} /> {busy ? 'Making…' : `Download ${list.length > 1 ? `${list.length} fonts (ZIP)` : list.length ? 'the font' : ''}`}</Button>
        <Button variant="outline" size="sm" disabled={!list.length || busy || !buffer} onClick={open}><FolderInput size={14} /> Open them in GlyphScopeX</Button>
      </div>
    </div>
  );
};

const NarrowAxes = ({ info, fam, buffer, onOpenBuilt }) => {
  // what is in the boxes as typed, so one can be emptied or start with a minus; an empty box is NaN
  const num = (v) => (String(v).trim() === '' ? NaN : Number(v));
  const [spec, setSpec] = useState(() => Object.fromEntries(info.axes.map(a => [a.tag, { mode: 'keep', min: a.min, max: a.max, at: a.default }])));
  const [busy, setBusy] = useState(false);
  const changed = info.axes.some(a => spec[a.tag].mode !== 'keep' && (spec[a.tag].mode === 'fix' || num(spec[a.tag].min) !== a.min || num(spec[a.tag].max) !== a.max));
  const bad = info.axes.find(a => { const s = spec[a.tag]; const lo = num(s.min); const hi = num(s.max); const at = num(s.at); return s.mode === 'range' ? !(lo <= a.default && a.default <= hi && lo >= a.min && hi <= a.max && lo < hi) : s.mode === 'fix' ? !(at >= a.min && at <= a.max) : false; });
  const set = (tag, patch) => setSpec(s => ({ ...s, [tag]: { ...s[tag], ...patch } }));
  const make = async () => {
    setBusy(true);
    try {
      const ranges = {}; const pin = {};
      info.axes.forEach(a => { const s = spec[a.tag]; if (s.mode === 'range') ranges[a.tag] = [num(s.min), num(s.max)]; if (s.mode === 'fix') pin[a.tag] = num(s.at); });
      const out = await limitAxes(buffer, { ranges, pin });
      const what = [...Object.entries(ranges).map(([t, [lo, hi]]) => `${t} ${lo}–${hi}`), ...Object.entries(pin).map(([t, v]) => `${t} ${v}`)].join(', ');
      await onOpenBuilt(out, { name: `${fam} (${what})`, mode: 'axes' });
      toast.success('Opened the smaller font as a new project.');
    } catch (err) { toast.error(`Could not change the axes: ${err?.message || err}`); }
    finally { setBusy(false); }
  };
  return (
    <div className={cn(panelCls, 'p-4 space-y-3')}>
      <div>
        <h3 className="text-sm font-semibold text-gray-900 dark:text-white">Narrow or fix axes</h3>
        <p className="text-xs text-gray-500 dark:text-gray-400">A smaller variable font: keep only part of an axis, or fix it at one value and take it out. The result opens as a new project.</p>
      </div>
      <div className="space-y-2">
        {info.axes.map(a => { const s = spec[a.tag]; return (
          <div key={a.tag} className="flex flex-wrap items-center gap-2">
            <span className="w-28 text-xs font-medium text-gray-700 dark:text-gray-200 truncate">{a.name} <span className="font-mono text-gray-500 dark:text-gray-400">{a.tag}</span></span>
            <select value={s.mode} onChange={(e) => set(a.tag, { mode: e.target.value })} aria-label={`${a.name}: what to do`} className={cn(fieldCls, 'w-auto')}>
              <option value="keep">Keep all of it</option>
              <option value="range">Keep part</option>
              <option value="fix">Fix at one value</option>
            </select>
            {s.mode === 'range' && <>
              <input type="number" value={s.min} min={a.min} max={a.default} onChange={(e) => set(a.tag, { min: e.target.value })} aria-label={`${a.name} lowest`} className={cn(fieldCls, 'w-20')} />
              <span className="text-xs text-gray-500 dark:text-gray-400">to</span>
              <input type="number" value={s.max} min={a.default} max={a.max} onChange={(e) => set(a.tag, { max: e.target.value })} aria-label={`${a.name} highest`} className={cn(fieldCls, 'w-20')} />
            </>}
            {s.mode === 'fix' && <input type="number" value={s.at} min={a.min} max={a.max} onChange={(e) => set(a.tag, { at: e.target.value })} aria-label={`${a.name} value`} className={cn(fieldCls, 'w-20')} />}
          </div>
        ); })}
      </div>
      {bad && <p className="text-[11px] text-amber-700 dark:text-amber-400">{bad.name}: {spec[bad.tag].mode === 'fix' ? `the value has to be within ${bad.min}–${bad.max}.` : `the part kept has to include the default (${bad.default}) and stay within ${bad.min}–${bad.max}.`}</p>}
      <Button size="sm" disabled={!changed || !!bad || busy || !buffer} onClick={make}><Scissors size={14} /> {busy ? 'Working…' : 'Make the smaller font'}</Button>
    </div>
  );
};

export default VariableMode;
