import React, { useMemo, useState } from 'react';
import { Download, FileType, GitCompare, TextCursorInput, LayoutGrid, FolderOpen, X, RotateCcw, Undo2, Redo2, History, Info, FileArchive } from 'lucide-react';
import { saveAs } from 'file-saver';
import toast from 'react-hot-toast';
import { Button, Segmented, Section } from '../components/UIComponents';
import { cn, plural, sanitizeFileName } from '../utils/utils';
import { familyName, isVariable } from './engine/project';
import { buildFontFile, buildUfoZip, buildWebKit, defaultFileStem } from './labExport';
import { checkProject } from './engine/health';
import { hasHinting } from './engine/autohint';
import { fieldCls, labelCls, checkRow, checkCls } from './labUtils';

/** Export tab: download the font, or send it to the rest of GlyphScopeX. */
export const ExportPanel = ({ doc, onOpenInApp, onCompare, onTester, onShowProblems }) => {
  const { project } = doc;
  const [format, setFormat] = useState('ttf');
  const [hinting, setHinting] = useState('keep');
  const removed = project.glyphs.filter(g => g.removed).length;
  const [compact, setCompact] = useState(true);
  const [joinOverlaps, setJoinOverlaps] = useState(false);
  const [stem, setStem] = useState(() => defaultFileStem(project));
  const [busy, setBusy] = useState(false);
  const [lastSize, setLastSize] = useState(null);
  const issues = useMemo(() => checkProject(project), [project]);
  const errors = issues.filter(i => i.severity === 'error').length; const warnings = issues.filter(i => i.severity === 'warning').length;
  const download = async () => {
    setBusy(true);
    try {
      const buf = await buildFontFile(project, { format, hinting: format === 'otf' ? 'none' : hinting, compact, removeOverlaps: joinOverlaps });
      saveAs(new Blob([buf], { type: 'font/' + format }), `${sanitizeFileName(stem) || 'font'}.${format}`);
      setLastSize({ format, bytes: buf.byteLength });
    } catch (err) { console.error(err); toast.error(`Could not build the font: ${err?.message || err}`); }
    finally { setBusy(false); }
  };
  const downloadKit = async () => {
    const { blob, fileName } = await buildWebKit(project, { stem: sanitizeFileName(stem) || 'font', hinting });
    saveAs(blob, fileName);
    toast.success('The web kit has WOFF2, WOFF, a CSS file and a page that shows the font.');
  };
  const downloadUfo = async () => {
    try {
      const { blob, fileName, notes } = await buildUfoZip(project);
      saveAs(blob, fileName);
      if (notes.length) toast(notes.join(' '), { duration: 8000 });
    } catch (err) { console.error(err); toast.error(`Could not make the UFO: ${err?.message || err}`); }
  };
  // Each of these builds the whole font first: one at a time, and not twice
  const withBusy = (fn) => async () => { if (!fn || busy) return; setBusy(true); try { await fn(); } finally { setBusy(false); } };
  return (
    <div>
      <Section id="lab-download" title="Download" icon={Download} dense>
        {(errors > 0 || warnings > 0) && (
          <button type="button" onClick={onShowProblems} className="w-full flex items-start gap-1.5 rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 px-2 py-1.5 text-left text-[11px] text-amber-800 dark:text-amber-200 hover:underline">
            <Info size={12} className="shrink-0 mt-0.5" /> {errors ? plural(errors, 'problem') : ''}{errors && warnings ? ' and ' : ''}{warnings ? plural(warnings, 'warning') : ''} before you download. Open Problems to fix {errors + warnings === 1 ? 'it' : 'them'}.
          </button>
        )}
        <Segmented value={format} onChange={setFormat} options={[{ value: 'ttf', label: 'TTF' }, ...(isVariable(project) ? [] : [{ value: 'otf', label: 'OTF' }]), { value: 'woff2', label: 'WOFF2' }, { value: 'woff', label: 'WOFF' }]} />
        {format === 'otf' && <p className="text-[10px] text-gray-500 dark:text-gray-400">OTF has PostScript (CFF) outlines, the kind print and design apps prefer. Curves become cubic; apps hint these fonts themselves, so no hinting is added.</p>}
        <label className="block"><span className={labelCls}>File name</span>
          <div className="relative mt-0.5"><input value={stem} onChange={(e) => setStem(e.target.value)} className={cn(fieldCls, 'pr-12')} /><span className="absolute right-2 top-1/2 -translate-y-1/2 text-[11px] text-gray-400">.{format}</span></div>
        </label>
        {format !== 'otf' && <label className="block"><span className={labelCls}>Hinting (small text on screens)</span>
          <select value={hinting} onChange={(e) => setHinting(e.target.value)} className={cn(fieldCls, 'mt-0.5')}>
            <option value="keep">{hasHinting(project) ? 'Keep the font’s own' : 'None (as now)'}</option>
            {!isVariable(project) && <option value="auto">Add hinting (sharper small text)</option>}
            {hasHinting(project) && <option value="none">Remove it (smaller file)</option>}
          </select>
        </label>}
        {hinting === 'auto' && <p className="text-[10px] text-gray-500 dark:text-gray-400">Heights such as the baseline, x-height and the Bangla headline land on whole pixels at small sizes, and strokes stay at least a pixel thick. Any hinting the font had is replaced.</p>}
        {!isVariable(project) && <label className={checkRow} title="The project keeps its overlapping shapes to edit; only the downloaded font has them joined"><input type="checkbox" className={checkCls} checked={joinOverlaps} onChange={(e) => setJoinOverlaps(e.target.checked)} /> Join overlapping shapes in the download</label>}
        {removed > 0 && <label className={checkRow}><input type="checkbox" className={checkCls} checked={compact} onChange={(e) => setCompact(e.target.checked)} /> Leave out the {plural(removed, 'removed glyph')}</label>}
        <Button className="w-full" onClick={download} disabled={busy}><Download size={15} /> {busy ? 'Building…' : 'Download'}</Button>
        {lastSize && <p className="text-[10px] text-gray-500 dark:text-gray-400">Last download: {lastSize.format.toUpperCase()}, {(lastSize.bytes / 1024).toFixed(lastSize.bytes < 102400 ? 1 : 0)} KB.</p>}
        <Button variant="secondary" size="sm" className="w-full" onClick={withBusy(downloadKit)} disabled={busy} title="WOFF2 and WOFF, a CSS @font-face file and a page that shows the font, in one ZIP"><FileArchive size={14} /> Web font kit (ZIP)</Button>
        {project.source === 'cff' && <p className="text-[10px] text-gray-500 dark:text-gray-400 flex gap-1"><Info size={11} className="shrink-0 mt-0.5" /> This font had PostScript (CFF) outlines; the edited font has TrueType outlines.</p>}
      </Section>
      <Section id="lab-ufo" title="For other font apps" icon={FileArchive} dense>
        <Button variant="secondary" size="sm" className="w-full" onClick={withBusy(downloadUfo)} disabled={busy}><FileArchive size={14} /> Download as UFO</Button>
        <p className="text-[10px] text-gray-500 dark:text-gray-400">A UFO is the source format that Glyphs, FontForge, FontLab and RoboFont open and fontmake builds fonts from: outlines, anchors, kerning and feature code. It comes as a ZIP holding the .ufo folder, and opens here again from the Font Lab’s first page.</p>
      </Section>
      <Section id="lab-use" title="Use in GlyphScopeX" icon={FileType} dense>
        <Button variant="secondary" size="sm" className="w-full" onClick={withBusy(onOpenInApp)} disabled={busy}><LayoutGrid size={14} /> Open with the other fonts</Button>
        <Button variant="secondary" size="sm" className="w-full" onClick={withBusy(onTester)} disabled={busy}><TextCursorInput size={14} /> Try it in the Type Tester</Button>
        <Button variant="secondary" size="sm" className="w-full" onClick={withBusy(onCompare)} disabled={busy || !doc.original}><GitCompare size={14} /> Compare with the original</Button>
        <p className="text-[10px] text-gray-500 dark:text-gray-400">The edited font joins your open fonts as “{familyName(project)} (edited)” and stays up to date while you work.</p>
      </Section>
    </div>
  );
};

/** Project tab: this project, its history, and the other projects. */
const NameField = ({ initial, onRename }) => {
  const [name, setName] = useState(initial);
  return <input value={name} onChange={(e) => setName(e.target.value)} onBlur={() => { if (name.trim() && name !== initial) onRename(name.trim()); }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} className={cn(fieldCls, 'mt-0.5')} />;
};

export const ProjectPanel = ({ doc, projects, onRename, onClose, onRevert, onOpenProject, onUndo, onRedo, onJump }) => {
  const { project } = doc;
  const edited = project.glyphs.filter(g => g.edited).length;
  return (
    <div>
      <Section id="lab-project" title="Project" icon={FolderOpen} dense>
        <label className="block"><span className={labelCls}>Project name</span>
          <NameField key={doc.name} initial={doc.name} onRename={onRename} />
        </label>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[11px]">
          <dt className="text-gray-500 dark:text-gray-400">From</dt><dd className="text-gray-800 dark:text-gray-200 truncate">{doc.sourceName || 'New font'}</dd>
          <dt className="text-gray-500 dark:text-gray-400">Glyphs</dt><dd className="text-gray-800 dark:text-gray-200">{project.glyphs.length.toLocaleString()}{edited ? `, ${edited.toLocaleString()} changed` : ''}</dd>
          <dt className="text-gray-500 dark:text-gray-400">Units per em</dt><dd className="text-gray-800 dark:text-gray-200">{project.upm}</dd>
          <dt className="text-gray-500 dark:text-gray-400">Kind</dt><dd className="text-gray-800 dark:text-gray-200">{isVariable(project) ? 'Variable' : 'Static'}, {project.source === 'cff' ? 'PostScript outlines' : 'TrueType outlines'}</dd>
        </dl>
        <div className="grid grid-cols-2 gap-1.5">
          <Button variant="outline" size="sm" onClick={onClose}><X size={14} /> Close</Button>
          <Button variant="outline" size="sm" onClick={onRevert} disabled={!doc.original}><RotateCcw size={14} /> Start over</Button>
        </div>
        <p className="text-[10px] text-gray-500 dark:text-gray-400">Saved on this device as you work.</p>
      </Section>
      <Section id="lab-history" title="Changes" icon={History} dense badge={doc.past.length || null}>
        <div className="grid grid-cols-2 gap-1.5">
          <Button variant="outline" size="sm" onClick={onUndo} disabled={!doc.past.length}><Undo2 size={14} /> Undo</Button>
          <Button variant="outline" size="sm" onClick={onRedo} disabled={!doc.future.length}><Redo2 size={14} /> Redo</Button>
        </div>
        {doc.past.length > 0 ? (
          <ol className="space-y-0.5 max-h-56 overflow-y-auto custom-scrollbar">
            {[...doc.past].map((entry, i) => ({ entry, i })).reverse().slice(0, 30).map(({ entry, i }) => (
              <li key={i}><button type="button" onClick={() => onJump(i)} className="w-full text-left text-[11px] px-2 py-1 rounded-md text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 truncate" title="Go back to before this change">{entry.label}</button></li>
            ))}
          </ol>
        ) : <p className="text-[11px] text-gray-500 dark:text-gray-400">No changes yet.</p>}
      </Section>
      {projects.filter(p => p.id !== doc.id).length > 0 && (
        <Section id="lab-projects" title="Other projects" icon={FolderOpen} dense defaultOpen={false}>
          <ul className="space-y-0.5">
            {projects.filter(p => p.id !== doc.id).slice(0, 20).map(p => (
              <li key={p.id}><button type="button" onClick={() => onOpenProject(p.id)} className="w-full text-left text-xs px-2 py-1.5 rounded-md text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 truncate">{p.name}</button></li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  );
};
