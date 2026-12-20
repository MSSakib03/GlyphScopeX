import React, { useState } from 'react';
import toast from 'react-hot-toast';
import * as opentype from 'opentype.js';
import { ChevronLeft, Sparkles } from 'lucide-react';
import { Button, Segmented } from '../components/UIComponents';
import { cn, plural } from '../utils/utils';
import { compileProject } from './engine/project';
import { createFont, CHARACTER_SETS, METRIC_PRESETS, metricsOf, charactersOf, copyDrawingsFrom } from './engine/newFont';
import { familyName } from './engine/project';
import { fieldCls, labelCls, panelCls, checkRow, checkCls } from './labUtils';

const parseCff = (b) => opentype.parse(b);
const METRIC_FIELDS = [['ascender', 'Ascender'], ['descender', 'Descender'], ['xHeight', 'x-height (Bangla: the headline)'], ['capHeight', 'Capital height'], ['lineGap', 'Line gap']];

/**
 * Start a font from nothing: name it, pick the characters and the vertical measures, and get
 * a project with empty glyphs to draw, import SVGs into, or copy from other fonts.
 */
const NewFont = ({ onCreated, onBack, fontList = [], openSource }) => {
  const [family, setFamily] = useState('');
  const [style, setStyle] = useState('Regular');
  const [upm, setUpm] = useState(1000);
  const [script, setScript] = useState('bangla');
  const [metrics, setMetrics] = useState(METRIC_PRESETS.bangla);
  const [sets, setSets] = useState(() => new Set(['latin', 'bangla']));
  const [extra, setExtra] = useState('');
  const [busy, setBusy] = useState(false);
  // an open font to start from: its measures, its characters and, if wanted, its drawings
  const [baseId, setBaseId] = useState('');
  const [base, setBase] = useState(null); // { id, project }
  const [take, setTake] = useState({ measures: true, characters: true, drawings: false });
  const src = base && base.id === baseId ? base.project : null;
  const pickBase = (id) => {
    setBaseId(id);
    if (!id || !openSource) return;
    openSource(id).then(p => {
      if (!p) return;
      setBase({ id, project: p });
      if (take.measures) { setMetrics(metricsOf(p)); if (p.upm === 1000 || p.upm === 2048) setUpm(p.upm); }
      if (!family.trim()) setFamily(`${familyName(p)} New`);
    });
  };
  const baseCps = src && take.characters ? charactersOf(src) : [];
  const cps = [...new Set([...CHARACTER_SETS.filter(s => sets.has(s.id)).flatMap(s => s.cps), ...baseCps, ...[...extra].filter(ch => !/\s/.test(ch)).map(ch => ch.codePointAt(0))])];

  const create = async () => {
    setBusy(true);
    try {
      const fam = family.trim() || 'Untitled';
      let p = await createFont({ family: fam, style: style.trim() || 'Regular', upm, metrics, cps, opentype, parseCff });
      let copied = 0;
      if (src && take.drawings) ({ project: p, copied } = copyDrawingsFrom(p, src));
      await onCreated(compileProject(p), { name: `${fam} ${style}`.replace(/ Regular$/, ''), mode: 'glyphs' });
      toast.success(copied ? `${fam} is ready: ${plural(p.glyphs.length, 'glyph')}, ${copied.toLocaleString()} with drawings to change.` : `${fam} is ready to draw: ${plural(p.glyphs.length, 'glyph')}.`);
    } catch (err) { console.error(err); toast.error(`Could not make the font: ${err?.message || err}`); }
    finally { setBusy(false); }
  };

  return (
    <div className="max-w-3xl mx-auto py-2 sm:py-4 space-y-4 animate-fade-in">
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="icon" onClick={onBack} title="Back to the Font Lab" aria-label="Back to the Font Lab"><ChevronLeft size={18} /></Button>
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-gray-900 dark:text-white flex items-center gap-2"><Sparkles size={16} className="text-brand-600 dark:text-brand-400" /> Start a new font</h2>
          <p className="text-[11px] text-gray-500 dark:text-gray-400">An empty font with the characters you pick. Draw them, import SVGs named after them, or copy them from fonts you have open.</p>
        </div>
      </div>

      {fontList.length > 0 && (
        <div className={cn(panelCls, 'p-4 space-y-2')}>
          <label className="block"><span className={labelCls}>Start from</span>
            <select value={baseId} onChange={(e) => pickBase(e.target.value)} className={cn(fieldCls, 'mt-0.5 text-sm')}>
              <option value="">Nothing: a blank font</option>
              {fontList.map(f => <option key={f.id} value={String(f.id)}>{f.name}{fontList.filter(o => o.name === f.name).length > 1 ? ` (${f.fileName})` : ''}</option>)}
            </select>
          </label>
          {baseId && (
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              <label className={checkRow}><input type="checkbox" className={checkCls} checked={take.measures} onChange={(e) => { setTake(t => ({ ...t, measures: e.target.checked })); if (e.target.checked && src) setMetrics(metricsOf(src)); }} /> Its line heights and measures</label>
              <label className={checkRow}><input type="checkbox" className={checkCls} checked={take.characters} onChange={(e) => setTake(t => ({ ...t, characters: e.target.checked }))} /> Its characters{src ? ` (${charactersOf(src).length.toLocaleString()})` : ''}</label>
              <label className={checkRow}><input type="checkbox" className={checkCls} checked={take.drawings} onChange={(e) => setTake(t => ({ ...t, drawings: e.target.checked }))} /> Its drawings, to change</label>
            </div>
          )}
          {baseId && take.drawings && <p className="text-[11px] text-amber-700 dark:text-amber-300">Copies only the outlines and widths, not its joining rules or spacing pairs. Check that the font’s licence lets you make a new font from it.</p>}
          {baseId && !src && <p className="text-[11px] text-gray-500 dark:text-gray-400">Reading the font…</p>}
        </div>
      )}

      <div className={cn(panelCls, 'p-4 space-y-3')}>
        <div className="grid sm:grid-cols-[1fr_180px] gap-2">
          <label className="block"><span className={labelCls}>Family name</span><input value={family} onChange={(e) => setFamily(e.target.value)} placeholder="My Font" className={cn(fieldCls, 'mt-0.5 text-sm')} autoFocus /></label>
          <label className="block"><span className={labelCls}>Style</span><input value={style} onChange={(e) => setStyle(e.target.value)} className={cn(fieldCls, 'mt-0.5 text-sm')} /></label>
        </div>
        <div className="flex flex-wrap items-end gap-4">
          <div><span className={labelCls}>Units per em</span><div className="mt-0.5"><Segmented options={[{ value: 1000, label: '1000' }, { value: 2048, label: '2048' }]} value={upm} onChange={setUpm} /></div></div>
          <div><span className={labelCls}>Proportions for</span><div className="mt-0.5"><Segmented options={[{ value: 'bangla', label: 'Bangla' }, { value: 'latin', label: 'English' }]} value={script} onChange={(v) => { setScript(v); setMetrics(METRIC_PRESETS[v]); }} /></div></div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          {METRIC_FIELDS.map(([key, label]) => (
            <label key={key} className="block"><span className={cn(labelCls, 'line-clamp-1')} title={label}>{label}</span>
              <input type="number" value={metrics[key]} onChange={(e) => setMetrics(m => ({ ...m, [key]: Number(e.target.value) || 0 }))} className={cn(fieldCls, 'mt-0.5')} />
            </label>
          ))}
        </div>
        <p className="text-[11px] text-gray-500 dark:text-gray-400">In units of 1000 to the em{upm !== 1000 ? `, scaled to ${upm}` : ''}. You can change all of them later in Metrics.</p>
      </div>

      <div className={cn(panelCls, 'p-4 space-y-2')}>
        <h3 className="text-sm font-semibold text-gray-900 dark:text-white">Characters</h3>
        {CHARACTER_SETS.map(s => (
          <label key={s.id} className={checkRow}>
            <input type="checkbox" className={checkCls} checked={sets.has(s.id)} onChange={(e) => setSets(x => { const n = new Set(x); if (e.target.checked) n.add(s.id); else n.delete(s.id); return n; })} />
            <span className="font-medium">{s.label}</span><span className="text-gray-400">{s.cps.length}</span>
          </label>
        ))}
        <label className="block pt-1"><span className={labelCls}>And these (type or paste)</span><input value={extra} onChange={(e) => setExtra(e.target.value)} placeholder="৳ ₹ ©" className={cn(fieldCls, 'mt-0.5 text-sm')} /></label>
        <p className="text-[11px] text-gray-500 dark:text-gray-400">The missing-glyph box, spaces, and for Bangla the joiners, dotted circle and dandas are made for you. Vowel signs that sit on a letter start with no width.</p>
      </div>

      <Button disabled={busy || !cps.length} onClick={create}><Sparkles size={15} /> {busy ? 'Making…' : `Make the font (${cps.length.toLocaleString()} characters)`}</Button>
    </div>
  );
};

export default NewFont;
