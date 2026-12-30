import React, { useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { saveAs } from 'file-saver';
import { ChevronLeft, Layers, Download, CheckCircle2, Loader2 } from 'lucide-react';
import { Button, OpenFontsButton, Segmented } from '../components/UIComponents';
import { cn, plural, sanitizeFileName } from '../utils/utils';
import { familyName, styleName, isVariable } from './engine/project';
import { applyBatch, familyExtent, EMBEDDING, BATCH_NAMES } from './engine/batch';
import { buildFontFile, defaultFileStem, zipFiles } from './labExport';
import { licencesOf } from './engine/licence';
import { fieldCls, labelCls, panelCls, checkRow, checkCls } from './labUtils';
import { useOpenProjects, revOf } from './useOpenProjects';

const FORMATS = [{ value: 'ttf', label: 'TTF' }, { value: 'woff2', label: 'WOFF2' }, { value: 'woff', label: 'WOFF' }];

/** A change that can be turned on, with its fields shown while it is on. */
const Step = ({ on, setOn, title, hint, children }) => (
  <div className={cn('rounded-xl border px-3 py-2.5 space-y-2', on ? 'border-brand-300 dark:border-brand-800 bg-brand-50/40 dark:bg-brand-500/5' : 'border-gray-200 dark:border-gray-800')}>
    <label className={cn(checkRow, 'font-medium text-gray-800 dark:text-gray-100')}><input type="checkbox" className={checkCls} checked={on} onChange={(e) => setOn(e.target.checked)} /> {title}</label>
    {hint && <p className="text-[11px] text-gray-500 dark:text-gray-400 pl-6">{hint}</p>}
    {on && children && <div className="pl-6 space-y-2">{children}</div>}
  </div>
);

/**
 * Fix many fonts at once: the same changes to every chosen font (a family, usually), built as
 * files in one ZIP and, if wanted, opened with the other fonts.
 */
const BatchBuilder = ({ fontList, openSource, onOpenFonts, onAddFont, onBack }) => {
  const ids = fontList.map(f => String(f.id));
  const [chosen, setChosen] = useState(ids);
  const [known, setKnown] = useState(ids);
  const [own, setOwn] = useState([]); // files made here and opened again: not ticked, or a second run would change them too
  if (known.join() !== ids.join()) {
    // a font opened while the page is up is ticked; a closed one is let go
    setKnown(ids);
    setChosen(c => [...c.filter(id => ids.includes(id)), ...fontList.filter(f => !known.includes(String(f.id)) && !own.includes(f.fileName)).map(f => String(f.id))]);
  }
  const loaded = useOpenProjects(fontList, chosen, openSource);
  const fonts = chosen.map(id => ({ id, entry: fontList.find(f => String(f.id) === id), project: loaded[id] })).filter(f => f.entry && f.project);
  const unreadable = chosen.filter(id => loaded[id] === false).length;
  const ready = fonts.length > 0 && fonts.length + unreadable === chosen.length;

  const [fix, setFix] = useState(true);
  const [spacingOn, setSpacingOn] = useState(false);
  const [spacingMode, setSpacingMode] = useState('fit');
  const [custom, setCustom] = useState({ top: '', bottom: '', lineGap: '0' });
  const [familyOn, setFamilyOn] = useState(false);
  const [family, setFamily] = useState('');
  const [detailsOn, setDetailsOn] = useState(false);
  const [vendor, setVendor] = useState('');
  const [version, setVersion] = useState('');
  const [names, setNamesState] = useState({});
  const [fsTypeOn, setFsTypeOn] = useState(false);
  const [fsType, setFsType] = useState(0);
  const [overlaps, setOverlaps] = useState(false);
  const [hinting, setHinting] = useState('keep');
  const [formats, setFormats] = useState(['ttf']);
  const [openAfter, setOpenAfter] = useState(false);
  const [busy, setBusy] = useState(null); // progress text
  const [done, setDone] = useState(null); // [{ name, changes, files }]

  const extent = useMemo(() => (ready ? familyExtent(fonts.map(f => f.project)) : null), [ready, fonts.map(f => revOf(f.entry.buffer)).join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const upm = fonts[0]?.project.upm || 1000;
  const firstFamily = fonts[0] ? familyName(fonts[0].project) : '';
  const anyVariable = fonts.some(f => isVariable(f.project));

  const run = async () => {
    setBusy('Starting…'); setDone(null);
    try {
      const spacing = !spacingOn ? null : spacingMode === 'fit'
        ? { top: extent.top, bottom: extent.bottom, lineGap: 0, upm }
        // a blank box means the value it shows in grey
        : { top: custom.top === '' ? extent.top : Number(custom.top), bottom: custom.bottom === '' ? extent.bottom : Number(custom.bottom), lineGap: Number(custom.lineGap) || 0, upm };
      if (spacing && (!Number.isFinite(spacing.top) || !Number.isFinite(spacing.bottom) || spacing.top <= spacing.bottom)) throw new Error('Line spacing needs a top above the bottom.');
      if (detailsOn && version !== '' && !(Number(version) >= 0 && Number(version) < 32768)) throw new Error('The version must be a number from 0 up to 32767.'); // (what the file can hold)
      const newFamily = familyOn ? family.trim() || firstFamily : '';
      const ops = {
        fixProblems: fix, spacing, family: newFamily,
        vendor: detailsOn ? vendor : '', version: detailsOn ? version : '', names: detailsOn ? names : {},
        fsType: fsTypeOn ? fsType : null,
      };
      let pathops = null;
      if (overlaps) { pathops = await import('./engine/pathops'); await pathops.loadPathOps(); }
      const files = []; const report = []; const taken = new Set(); const licensed = [];
      for (let i = 0; i < fonts.length; i++) {
        const f = fonts[i];
        setBusy(`${f.entry.name}: ${i + 1} of ${fonts.length}`);
        await new Promise(r => setTimeout(r, 0)); // let the page show the progress
        let { project, changes } = applyBatch(f.project, ops);
        const variable = isVariable(project);
        if (pathops && !variable) {
          const r = pathops.removeOverlapsIn(project, project.glyphs.map((_, k) => k));
          project = r.project; if (r.changed.length) changes = [...changes, `overlaps in ${plural(r.changed.length, 'glyph')}`];
        }
        const hint = hinting === 'auto' && variable ? 'keep' : hinting;
        if (hint === 'auto') changes = [...changes, 'hinting added'];
        if (hint === 'none') changes = [...changes, 'hinting removed'];
        const stem = sanitizeFileName(defaultFileStem(project)) || 'font';
        const made = []; licensed.push({ project, stem });
        for (const format of formats) {
          let name = `${stem}.${format}`; let k = 2;
          while (taken.has(name.toLowerCase())) name = `${stem}-${k++}.${format}`; // Windows and Mac ignore case
          taken.add(name.toLowerCase());
          const buffer = await buildFontFile(project, { format, hinting: hint, compact: true });
          files.push({ fileName: name, buffer, format, name: `${familyName(project)} ${styleName(project)}`.replace(/ Regular$/, '') });
          made.push(name);
        }
        report.push({ name: f.entry.name, changes, files: made, skipped: [overlaps && variable ? 'overlaps (variable font)' : null, hinting === 'auto' && variable ? 'hinting (variable font)' : null].filter(Boolean) });
      }
      setBusy('Making the ZIP…');
      const blob = await zipFiles([...files, ...await licencesOf(licensed)]);
      const zipName = `${sanitizeFileName(newFamily || firstFamily || 'fonts').replace(/\s+/g, '-')}-fonts.zip`;
      saveAs(blob, zipName);
      const openFormat = formats.includes('ttf') ? 'ttf' : formats[0];
      if (openAfter && onAddFont) setOwn(o => [...o, ...files.map(f => f.fileName)]);
      if (openAfter && onAddFont) for (const file of files.filter(x => x.format === openFormat)) await onAddFont({ buffer: file.buffer, fileName: file.fileName, projectId: null, name: file.name });
      setDone({ report, zipName, count: files.length });
      toast.success(`${plural(files.length, 'file')} ready in ${zipName}.`);
    } catch (err) { console.error(err); toast.error(`Could not finish: ${err?.message || err}`); }
    finally { setBusy(null); }
  };

  return (
    <div className="max-w-4xl mx-auto py-2 sm:py-4 space-y-4 animate-fade-in">
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="icon" onClick={onBack} title="Back to the Studio" aria-label="Back to the Studio"><ChevronLeft size={18} /></Button>
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-gray-900 dark:text-white flex items-center gap-2"><Layers size={16} className="text-brand-600 dark:text-brand-400" /> Fix many fonts at once</h2>
          <p className="text-[11px] text-gray-500 dark:text-gray-400">The same changes to every font you pick, such as all the styles of a family, downloaded together.</p>
        </div>
      </div>

      <div className={cn(panelCls, 'p-4 space-y-2')}>
        <h3 className="text-sm font-semibold text-gray-900 dark:text-white">1. The fonts</h3>
        {fontList.length === 0 ? (
          <div className="flex flex-wrap items-center gap-2"><p className="text-xs text-gray-500 dark:text-gray-400">Open the fonts to change first.</p>{onOpenFonts && <OpenFontsButton onFiles={onOpenFonts} />}</div>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5">
              {fontList.map(f => (
                <label key={f.id} className={checkRow}>
                  <input type="checkbox" className={checkCls} checked={chosen.includes(String(f.id))} onChange={(e) => setChosen(c => (e.target.checked ? [...c, String(f.id)] : c.filter(x => x !== String(f.id))))} />
                  <span className="truncate">{f.name} <span className="text-gray-500 dark:text-gray-400">· {f.fileName}</span></span>
                </label>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="ghost" size="xs" onClick={() => setChosen(fontList.map(f => String(f.id)))}>All</Button>
              <Button variant="ghost" size="xs" onClick={() => setChosen([])}>None</Button>
              {onOpenFonts && <OpenFontsButton onFiles={onOpenFonts} label="Open more fonts" />}
            </div>
            {chosen.length > 0 && !ready && <p className="text-xs text-gray-500 dark:text-gray-400">Reading the fonts…</p>}
            {unreadable > 0 && <p className="text-xs text-amber-700 dark:text-amber-400">{plural(unreadable, 'font')} can’t be changed here and will be left out.</p>}
          </>
        )}
      </div>

      {ready && (
        <div className={cn(panelCls, 'p-4 space-y-2')}>
          <h3 className="text-sm font-semibold text-gray-900 dark:text-white">2. What to change</h3>
          <Step on={fix} setOn={setFix} title="Fix the problems found" hint="Each font gets the fixes that Problems recommends in the Studio: cut-off glyphs, missing characters, wrong flags and the like." />
          <Step on={spacingOn} setOn={setSpacingOn} title="The same line spacing for every font" hint="Windows, Mac and web values all agree, so lines are the same height in every app and every style.">
            <div className="max-w-sm"><Segmented ariaLabel="Spacing" value={spacingMode} onChange={setSpacingMode} options={[{ value: 'fit', label: 'Fit every glyph' }, { value: 'custom', label: 'These values' }]} /></div>
            {spacingMode === 'fit' ? (
              <p className="text-[11px] text-gray-600 dark:text-gray-300">Top {extent.top}, bottom {extent.bottom}, no extra gap (in units of a {upm}-unit em; other em sizes are scaled). No glyph of any font is cut off.</p>
            ) : (
              <div className="grid grid-cols-3 gap-2 max-w-md">
                {[['top', 'Top'], ['bottom', 'Bottom'], ['lineGap', 'Extra gap']].map(([k, l]) => (
                  <label key={k} className="block"><span className={labelCls}>{l}</span><input type="number" value={custom[k]} placeholder={k === 'top' ? String(extent.top) : k === 'bottom' ? String(extent.bottom) : '0'} onChange={(e) => setCustom(c => ({ ...c, [k]: e.target.value }))} className={cn(fieldCls, 'mt-0.5')} /></label>
                ))}
              </div>
            )}
          </Step>
          <Step on={familyOn} setOn={setFamilyOn} title="Family name" hint="Every font keeps its own style (Regular, Bold…); the names apps group by are set to match.">
            <input value={family} onChange={(e) => setFamily(e.target.value)} placeholder={firstFamily} aria-label="Family name" className={cn(fieldCls, 'max-w-sm')} />
          </Step>
          <Step on={detailsOn} setOn={setDetailsOn} title="Version, vendor, designer and licence" hint="Fields left empty are not changed.">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <label className="block"><span className={labelCls}>Version</span><input type="number" step="0.001" min="0" value={version} onChange={(e) => setVersion(e.target.value)} placeholder="1.000" className={cn(fieldCls, 'mt-0.5')} /></label>
              <label className="block"><span className={labelCls}>Vendor ID (4 letters)</span><input value={vendor} maxLength={4} onChange={(e) => setVendor(e.target.value)} placeholder="NONE" className={cn(fieldCls, 'mt-0.5 font-mono')} /></label>
              {BATCH_NAMES.map(n => (
                <label key={n.id} className="block"><span className={labelCls}>{n.label}</span><input value={names[n.id] || ''} onChange={(e) => setNamesState(s => ({ ...s, [n.id]: e.target.value }))} className={cn(fieldCls, 'mt-0.5')} /></label>
              ))}
            </div>
          </Step>
          <Step on={fsTypeOn} setOn={setFsTypeOn} title="Embedding permission">
            <select value={fsType} onChange={(e) => setFsType(Number(e.target.value))} aria-label="Embedding permission" className={cn(fieldCls, 'max-w-md')}>
              {EMBEDDING.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </Step>
          <Step on={overlaps} setOn={setOverlaps} title="Remove overlapping contours" hint={anyVariable ? 'Variable fonts are left as they are.' : 'Shapes drawn over each other are joined into one outline.'} />
          <div className="rounded-xl border border-gray-200 dark:border-gray-800 px-3 py-2.5 space-y-1">
            <label className="block"><span className="text-xs font-medium text-gray-800 dark:text-gray-100">Hinting</span>
              <select value={hinting} onChange={(e) => setHinting(e.target.value)} className={cn(fieldCls, 'mt-1 max-w-md')}>
                <option value="keep">Keep each font’s own</option>
                <option value="auto">Add hinting (sharper small text){anyVariable ? ', static fonts only' : ''}</option>
                <option value="none">Remove it (smaller files)</option>
              </select>
            </label>
          </div>
        </div>
      )}

      {ready && (
        <div className={cn(panelCls, 'p-4 space-y-3')}>
          <h3 className="text-sm font-semibold text-gray-900 dark:text-white">3. Files</h3>
          <div className="flex flex-wrap gap-x-4 gap-y-1.5">
            {FORMATS.map(f => (
              <label key={f.value} className={checkRow}><input type="checkbox" className={checkCls} checked={formats.includes(f.value)} onChange={(e) => setFormats(s => (e.target.checked ? [...s, f.value] : s.filter(x => x !== f.value)))} /> {f.label}</label>
            ))}
          </div>
          {onAddFont && <label className={checkRow}><input type="checkbox" className={checkCls} checked={openAfter} onChange={(e) => setOpenAfter(e.target.checked)} /> Also open the changed fonts in GlyphScopeX</label>}
          <Button disabled={!!busy || !formats.length || !fonts.length} onClick={run}>{busy ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />} {busy || `Change ${plural(fonts.length, 'font')} and download`}</Button>
          {done && (
            <div className="space-y-1.5">
              <p className="text-xs text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5"><CheckCircle2 size={14} /> {plural(done.count, 'file')} in {done.zipName}.</p>
              <ul className="text-[11px] text-gray-600 dark:text-gray-300 space-y-0.5">
                {done.report.map((r, i) => <li key={i}><span className="font-medium text-gray-800 dark:text-gray-100">{r.name}:</span> {r.changes.length ? r.changes.join(', ') : 'nothing to change'}{r.skipped.length ? ` (left as they were: ${r.skipped.join(', ')})` : ''}</li>)}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default BatchBuilder;
