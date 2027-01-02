// Export: pick what the font is for (web, desktop, another font app), check the report, download.

import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { X, Globe, Monitor, MonitorCheck, FileArchive, Download, AlertTriangle, CheckCircle2, FileType, FileText, Bold, Save, ListChecks, Share2, FolderSync, Grid3x3 } from 'lucide-react';
import { saveAs } from 'file-saver';
import { shareOut } from '../components/shareOut';
import { canShareFile } from '../utils/shareFile';
import toast from 'react-hot-toast';
import { Button, DialogPanel } from '../components/UIComponents';
import { cn, plural, sanitizeFileName } from '../utils/utils';
import { familyName, isVariable } from '../fontlab/engine/project';
import { buildFromMasters, mastersOf } from '../fontlab/engine/masters';
import { leftOutSay } from '../fontlab/leftOut';
import { readyForFont } from '../fontlab/engine/layerOps';
import { masterFont, stayingGlyphs } from './masterTools';
import { draftConjuncts } from '../fontlab/engine/conjunctBuilder';
import { beginningsLeft, changedUnderOldName, emptySlots, formsToDraw, undrawnChars, withoutEmptySlots, withoutUndrawn } from './exportTools';
import { featureGaps, rulesWaitingForLetters } from '../fontlab/engine/gaps';
import { countDrawn, drawnLine } from '../fontlab/engine/counts';
import { parseCff } from './useProjectDoc';
import HintingField from './HintingField';
import { defaultHinting, hintingChoices } from './hinting';
import { findOverlaps, pathOpsReady } from '../fontlab/engine/pathops';
import { useWorked } from './useWorked';
import { desktop } from '../desktop/desktop';
import DesktopHint from '../desktop/DesktopHint';
import { showsHint } from '../desktop/release';
import TrialFonts from '../desktop/TrialFonts';
import { SinceExport } from './SinceExport';
import { buildDesignspaceZip, buildFontFile, buildWebKit, buildUfoZip, defaultFileStem } from '../fontlab/labExport';
import { undrawnForms, useEscape } from './toolHelpers';
import { lazyPart } from '../components/lazyPart';
import { dialogBody, dialogFit, fieldCls, labelCls } from './styles';

const AnsiExport = lazyPart(() => import('./AnsiExport'));

const PRESETS = [
  { id: 'web', label: 'For websites', icon: Globe, text: 'WOFF2 and WOFF with a CSS file and a demo page, in a ZIP.' },
  { id: 'ttf', label: 'Desktop: TTF', icon: Monitor, text: 'TrueType: Windows, Mac, Linux, phones, Office, Canva.' },
  { id: 'otf', label: 'Desktop: OTF', icon: Monitor, text: 'PostScript outlines (CFF), as print designers prefer.' },
  { id: 'woff2', label: 'One WOFF2', icon: FileType, text: 'The smallest file for the web.' },
  { id: 'specimen', label: 'A specimen page', icon: FileText, text: 'One HTML file with the font inside: sizes, text, every character. To open, send or print.' },
  { id: 'try', label: 'To try in apps', icon: ListChecks, text: 'The font (TTF), a sample text in its scripts, also as a Word document, and a checklist for Windows, Mac, Android and Word, in a ZIP.' },
  { id: 'here', label: 'Try on this computer', icon: MonitorCheck, text: 'Word and the other programs of this computer get the font at once, and you take it away again with one press.' },
  { id: 'ansi', label: 'For old programs (ANSI)', icon: Grid3x3, text: 'A TTF with 256 places, for programs that know no Unicode. You bring the table that says which letter stands at which code.' },
  { id: 'ufo', label: 'For other font apps', icon: FileArchive, text: 'UFO source (Glyphs, FontForge, FontLab, RoboFont, fontmake), in a ZIP.' },
];

/** What can be chosen: the font goes into the other programs of the computer from the desktop app only; a browser says where that is had. */
const presets = () => (desktop() || showsHint() ? PRESETS : PRESETS.filter(p => p.id !== 'here'));

/** The choices made for this project last time: { preset, hinting, overlaps, stem }. Older ones are only the preset's id. */
const lastChoices = (key) => {
  try {
    const kept = localStorage.getItem(key) || ''; const c = kept.startsWith('{') ? JSON.parse(kept) : { preset: kept };
    return { ...c, preset: presets().some(p => p.id === c.preset) ? c.preset : 'ttf' };
  } catch { return { preset: 'ttf' }; }
};

const NOTED = new Set(['web', 'ttf', 'otf', 'woff2', 'ufo']); // a specimen or a pack to try is no release: what changed is told since one of these
// what each choice gives, to ask the browser whether it can be shared
const KIND = { web: ['font.zip', 'application/zip'], ttf: ['font.ttf', 'font/ttf'], otf: ['font.otf', 'font/otf'], woff2: ['font.woff2', 'font/woff2'], specimen: ['font.html', 'text/html'], try: ['font.zip', 'application/zip'], ansi: ['font.ttf', 'font/ttf'], ufo: ['font.zip', 'application/zip'] };
const ALL = '*'; // every master, as one variable font

/** `onInfo(page)` opens a page of Font info; `onDraw(gid)` opens a glyph to draw it (without it, the list of problems leads there); `first` is the glyph to begin with when nothing is drawn; `apply` changes the project (the font log); `onExported(project, file name)`: a file was made of it; `ufoFolder`: as useUfoFolder.jsx gives it. */
const ExportDialog = ({ doc, issues, onClose, onShowProblems, onStyles, onInfo, onDraw = null, first = null, apply = null, onExported = null, ufoFolder = null }) => {
  const main = doc.project;
  const { masters, mainName } = useMemo(() => mastersOf(main), [main]);
  const [which, setWhich] = useState(''); // the main master, another one by its name, or ALL
  const joined = which === ALL;
  // what is said below is of the master that goes in the file
  const project = useMemo(() => (which && !joined ? masterFont(main, which) : main), [main, which, joined]);
  const variable = joined || isVariable(project);
  const [last] = useState(() => lastChoices(`gsx-export-${doc.id}`));
  const [preset, setPreset] = useState(last.preset);
  const [typed, setTyped] = useState(last.stem || null);
  const usual = preset === 'ansi' ? `${defaultFileStem(project, false)}-ANSI` : joined ? defaultFileStem(main, true) : defaultFileStem(project);
  const stem = typed ?? usual;
  const [wanted, setHinting] = useState(last.hinting);
  const hinting = hintingChoices(project, { joined }).includes(wanted) ? wanted : defaultHinting(project, { joined }); // another master may not have the choice
  const [overlaps, setOverlaps] = useState(last.overlaps !== false);
  const [busy, setBusy] = useState(false);
  const errors = (issues || []).filter(i => i.severity === 'error'); // (null: they are still being looked for)
  const live = project.glyphs.filter(g => !g.removed);
  const empty = useMemo(() => undrawnChars(project).length, [project]); // as Progress counts them
  const [leaveOut, setLeaveOut] = useState(!main.opened); // from a font that was opened nothing goes unasked
  const slots = useMemo(() => emptySlots(project).length, [project]);
  const hidden = live.filter(g => g.meta?.noExport).length;
  const goesIn = useMemo(() => (slots || (leaveOut && empty) ? (leaveOut ? withoutUndrawn(project) : withoutEmptySlots(project)).glyphs.filter(g => !g.removed && !g.meta?.noExport).length : live.length - hidden), [project, slots, empty, leaveOut, live.length, hidden]);
  const tally = useMemo(() => countDrawn(project), [project]);
  const gaps = useMemo(() => featureGaps(project), [project]); const waitingRules = useMemo(() => rulesWaitingForLetters(project), [project]);
  const copies = useMemo(() => formsToDraw(project), [project]); const drafts = useMemo(() => draftConjuncts(project), [project]); const begun = useMemo(() => beginningsLeft(project), [project]);
  const stay = useMemo(() => (joined ? stayingGlyphs(main).length : 0), [main, joined]);
  const blank = !main.opened && !tally.hand && !tally.made; // nothing at all is drawn: a font file would hold no letter
  const [oldName, setOldName] = useState(false);
  useEffect(() => {
    let live = true;
    changedUnderOldName(doc, parseCff).then((yes) => { if (live) setOldName(yes); }).catch(() => {}); // an original that can't be read says nothing
    return () => { live = false; };
  }, [doc]);
  const forms = useMemo(() => undrawnForms(project), [project]);
  const canTell = pathOpsReady();
  const [found] = useWorked(() => (canTell ? findOverlaps(project) : null), [project, canTell]); const overlapping = found ? found.length : null;
  const sharable = preset !== 'here' && canShareFile(...KIND[preset]);
  const ansi = preset === 'ansi'; const [makeAnsi, setMakeAnsi] = useState(null); const ansiReady = useCallback((make) => setMakeAnsi(() => make), []); const waits = ansi && !makeAnsi;
  const otfVariable = preset === 'otf' && variable;
  const here = preset === 'here'; const list = presets(); const onlyHint = here && !desktop();

  useEscape(() => { if (!busy) onClose(); });

  // one stop for Tab, arrows to choose, as radio buttons do
  const pickKeys = (e) => {
    const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    if (!d || e.target.getAttribute('role') !== 'radio') return;
    e.preventDefault();
    const at = (list.findIndex(p => p.id === preset) + d + list.length) % list.length;
    setPreset(list[at].id);
    e.currentTarget.querySelectorAll('[role="radio"]')[at].focus();
  };

  /** The font that goes in the file, and what had to be left out of it. */
  const fontNow = async () => {
    await readyForFont(main); // (layers that are cut out or kept need the shape tools)
    const built = joined && preset !== 'ufo' ? buildFromMasters(main) : null; const font = built?.project || project;
    return { out: preset === 'ufo' ? font : leaveOut ? withoutUndrawn(font) : withoutEmptySlots(font), left: leftOutSay(built?.report.layout.skipped, mastersOf(main).mainName) };
  };

  /** Build the file, then download it or open the share sheet with it. */
  const go = async (share = false) => {
    setBusy(share ? 'share' : 'download');
    try { localStorage.setItem(`gsx-export-${doc.id}`, JSON.stringify({ preset, hinting, overlaps, ...(which ? last.stem && { stem: last.stem } : stem.trim() && stem !== usual && { stem }) })); } catch { /* private mode, or full */ }
    const name = sanitizeFileName(stem) || 'font';
    await new Promise((ok) => { setTimeout(ok, 30); }); // the button says "Building…" first
    try {
      const { out, left } = ansi ? { out: null, left: '' } : await fontNow(); const hints = hinting; // (the table's font is built already)
      if (here) {
        const { putOnTrial } = await import('../desktop/trialFont'); const put = await putOnTrial(out, { hinting: hints, removeOverlaps: overlaps && !joined && !variable }); if (!put) return; const { family, told, again } = put;
        toast.success(told ? `“${family}” is in the other programs of this computer now: choose it in Word.${again ? ' If a program still shows the earlier one, close and open it.' : ''}` : `“${family}” is put in. The other programs have it once you sign in to Windows again.`, { id: 'trial-font', duration: 9000 }); if (left) toast(left, { duration: 12000 }); return;
      }
      let made;
      if (preset === 'ufo') { const { notes, ...ufo } = await (joined ? buildDesignspaceZip(main, masterFont) : buildUfoZip(project)); made = ufo; if (notes.length) toast(notes.join(' '), { duration: 8000 }); }
      else if (ansi) made = await makeAnsi(name, { hinting: hints, removeOverlaps: overlaps });
      else if (preset === 'specimen') { const { buildSpecimenPage } = await import('../fontlab/specimenPage'); made = await buildSpecimenPage(out, { stem: name, hinting: hints }); }
      else if (preset === 'try') { const { buildTryPack } = await import('../fontlab/tryPack'); made = await buildTryPack(out, { stem: name, hinting: hints, removeOverlaps: overlaps && !joined && !variable, parseCff }); }
      else if (preset === 'web') made = await buildWebKit(out, { stem: name, hinting: hints, compact: true });
      else {
        const buf = await buildFontFile(out, { format: preset, hinting: hints, compact: true, removeOverlaps: overlaps && !joined });
        made = { blob: new Blob([buf], { type: `font/${preset}` }), fileName: `${name}.${preset}` };
      }
      const onDone = () => (NOTED.has(preset) ? onExported?.(main, made.fileName) : null);
      if (share) { if (await shareOut(made, { onDone }) === 'closed') return; if (left) toast(left, { duration: 12000 }); } // (sent nowhere: the window stays)
      else { saveAs(made.blob, made.fileName); await onDone(); toast.success(`Downloaded.${left ? ` ${left}` : ''}`, left ? { duration: 12000 } : undefined); }
      onClose();
    } catch (err) { console.error(err); toast.error(`Could not build the font: ${err?.message || err}`); }
    finally { setBusy(false); }
  };

  const writeFolder = async (other) => { setBusy('folder'); try { if (await ufoFolder.write(doc, other)) onClose(); } finally { setBusy(false); } };
  const saveProject = () => import('./gsxFile').then(m => m.downloadGsx(doc)).then(onClose).catch(err => toast.error(`The project could not be downloaded: ${err?.message || err}`));

  return (
    <div className="fixed inset-0 z-[70] bg-gray-950/40 flex items-start justify-center pt-[7vh] px-3" onPointerDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <DialogPanel role="dialog" aria-modal="true" aria-label="Export the font" className={cn(dialogFit, 'touch-40 w-full max-w-3xl rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 shadow-2xl overflow-hidden')}>
        <div className="shrink-0 flex items-center px-4 h-11 border-b border-gray-100 dark:border-gray-800">
          <h2 className="flex-1 text-sm font-semibold text-gray-900 dark:text-white">Export the font</h2>
          <button type="button" onClick={onClose} disabled={!!busy} aria-label="Close" className="p-1 rounded text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 disabled:opacity-40"><X size={16} /></button>
        </div>
        <div className={cn(dialogBody, 'grid content-start md:grid-cols-[15rem,1fr]')}>
          <div className="p-2 border-b md:border-b-0 md:border-r border-gray-100 dark:border-gray-800 max-md:grid max-md:grid-cols-2 max-md:gap-1 md:space-y-1" role="radiogroup" aria-label="What for" onKeyDown={pickKeys}>
            {list.map(p => (
              <button key={p.id} type="button" role="radio" aria-checked={preset === p.id} tabIndex={preset === p.id ? 0 : -1} onClick={() => setPreset(p.id)}
                className={cn('w-full flex gap-2.5 p-2.5 rounded-lg text-left', preset === p.id ? 'bg-brand-50 dark:bg-brand-950/60 ring-1 ring-brand-300 dark:ring-brand-700' : 'hover:bg-gray-50 dark:hover:bg-gray-800')}>
                <p.icon size={17} className={cn('shrink-0 mt-0.5', preset === p.id ? 'text-brand-600 dark:text-brand-300' : 'text-gray-500 dark:text-gray-400')} />
                <span><span className="block text-sm font-medium text-gray-900 dark:text-white">{p.label}</span><span className="hidden md:block text-[11px] text-gray-600 dark:text-gray-400">{p.text}</span></span>
              </button>
            ))}
            {!variable && onStyles && (
              <button type="button" onClick={onStyles} className="w-full flex gap-2.5 p-2.5 rounded-lg text-left hover:bg-gray-50 dark:hover:bg-gray-800">
                <Bold size={17} className="shrink-0 mt-0.5 text-gray-500 dark:text-gray-400" />
                <span><span className="block text-sm font-medium text-gray-900 dark:text-white">Bold, Italic, whole family…</span><span className="hidden md:block text-[11px] text-gray-600 dark:text-gray-400">Make the other styles from this one and download them together.</span></span>
              </button>
            )}
            <button type="button" onClick={saveProject} disabled={!!busy} className="w-full flex gap-2.5 p-2.5 rounded-lg text-left hover:bg-gray-50 dark:hover:bg-gray-800">
              <Save size={17} className="shrink-0 mt-0.5 text-gray-500 dark:text-gray-400" />
              <span><span className="block text-sm font-medium text-gray-900 dark:text-white">Project file (.gsx)</span><span className="hidden md:block text-[11px] text-gray-600 dark:text-gray-400">To keep the project elsewhere, or move it to another computer.</span></span>
            </button>
            {!onlyHint && <p className="md:hidden col-span-2 px-2.5 pb-1 text-xs text-gray-600 dark:text-gray-400">{PRESETS.find(p => p.id === preset).text}</p>}
          </div>
          <div className="p-4 space-y-4">
            {blank && <div data-blank className="flex gap-2 rounded-lg border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 p-3 text-xs text-amber-700 dark:text-amber-400"><AlertTriangle size={14} className="shrink-0" /><span>Nothing is drawn yet, so the font would have no letters. Draw one or more first{onDraw && first > 0 ? <>: <button type="button" className="underline font-medium" onClick={() => onDraw(first)}>Draw a letter</button></> : '.'}</span></div>}
            {masters.length > 0 && (
              <div>
                <label className="block"><span className={labelCls}>Master</span>
                  <select value={which} onChange={(e) => { setWhich(e.target.value); setTyped(e.target.value ? null : last.stem || null); }} className={cn(fieldCls, 'mt-0.5')}>
                    <option value="">{mainName} (main)</option>
                    {masters.map(m => <option key={m.name} value={m.name}>{m.name}</option>)}
                    <option value={ALL}>{preset === 'ufo' ? 'All of them: a UFO each, and a .designspace' : 'All of them: one variable font'}</option>
                  </select>
                </label>
                <p className="mt-1 text-[11px] text-gray-500 dark:text-gray-400">{joined && preset === 'ufo' ? 'One ZIP: every master with its kerning, and a .designspace that says where on the axes each one sits. The Studio opens it again too.' : joined || (!which && variable) ? 'Apps can pick every master, and every style between them, from this one file.' : `The file holds ${which || mainName} only. ${[mainName, ...masters.map(m => m.name)].filter(n => n !== (which || mainName)).join(', ')} can be downloaded on ${masters.length === 1 ? 'its' : 'their'} own, or all together as a variable font: choose it here.`}</p>
              </div>
            )}
            {preset !== 'ufo' && !onlyHint && (
              <div className="grid sm:grid-cols-2 gap-3">
                {!here && <label className="block"><span className={labelCls}>File name</span><input value={stem} onChange={(e) => setTyped(e.target.value)} className={cn(fieldCls, 'mt-0.5')} /></label>}
                <HintingField project={project} joined={joined} value={hinting} onChange={setHinting} format={preset === 'specimen' ? 'woff2' : preset === 'try' || here || ansi ? 'ttf' : preset} />
                {preset !== 'web' && preset !== 'specimen' && (!variable || ansi) && <label className="sm:col-span-2 flex items-center gap-2 text-xs text-gray-700 dark:text-gray-300"><input type="checkbox" checked={overlaps} onChange={(e) => setOverlaps(e.target.checked)} className="rounded text-brand-600" /> Merge overlapping shapes in the file (the project keeps them apart)</label>}
                {empty > 0 && !blank && <label className="sm:col-span-2 flex items-center gap-2 text-xs text-gray-700 dark:text-gray-300"><input type="checkbox" checked={leaveOut} onChange={(e) => setLeaveOut(e.target.checked)} className="rounded text-brand-600" /> Leave out the {plural(empty, 'character')} not drawn yet, so that apps show {empty === 1 ? 'it' : 'them'} in another font</label>}
              </div>
            )}
            {ansi && !blank && <Suspense fallback={<p role="status" className="text-xs text-gray-600 dark:text-gray-400">Loading…</p>}><AnsiExport id={doc.id} project={project} variable={variable} fontNow={fontNow} input={`${which} ${leaveOut}`} onReady={ansiReady} /></Suspense>}
            {here && !onlyHint && <p className="text-xs text-gray-600 dark:text-gray-400">It gets a name of its own, “{familyName(project)} Trial”, so it never takes the place of a font you have. Only you see it, on this computer, and no administrator is needed.</p>}
            {here && !onlyHint && <TrialFonts />}
            {onlyHint && <DesktopHint text="Word and the other programs of the computer have the font at once, under a name of its own, and you take it away again with one press." />}
            {preset === 'ufo' && ufoFolder?.can && (
              <div data-ufo-folder className="rounded-lg border border-gray-200 dark:border-gray-800 p-3 space-y-2 text-xs text-gray-600 dark:text-gray-400">
                <p><span className="font-semibold text-gray-800 dark:text-gray-100">Into a folder, for Git.</span> The UFO as files, one for each letter{masters.length ? ', with all masters' : ''}. From then on only what changed is written, and files that did not come from here are left alone.</p>
                <div className="flex flex-wrap items-center gap-2">
                  <Button size="sm" variant="secondary" disabled={!!busy} onClick={() => writeFolder(false)}><FolderSync size={14} /> {ufoFolder.folder ? <span className="truncate max-w-[14rem]">Update “{ufoFolder.folder.name}”</span> : 'Choose a folder…'}</Button>
                  {ufoFolder.folder && <Button size="sm" variant="ghost" disabled={!!busy} onClick={() => writeFolder(true)}>Another folder…</Button>}
                </div>
              </div>
            )}
            {!blank && !onlyHint && <div className="rounded-lg border border-gray-200 dark:border-gray-800 p-3 space-y-1.5 text-xs">
              <div className="font-semibold text-gray-800 dark:text-gray-100 mb-1">{here ? 'Before you try it' : 'Before you download'}</div>
              {!issues ? <div className="flex gap-2 text-gray-600 dark:text-gray-400"><CheckCircle2 size={14} className="shrink-0 opacity-40" /> Checking the letters…</div> : errors.length ? (
                <div className="flex gap-2 text-red-700 dark:text-red-400"><AlertTriangle size={14} className="shrink-0" /><span>{plural(errors.length, 'problem')} that will show in apps: {errors.map(e => e.title).join('; ')}. <button type="button" className="underline" onClick={onShowProblems}>Show the problems</button></span></div>
              ) : !gaps.length && <div className="flex gap-2 text-emerald-700 dark:text-emerald-400"><CheckCircle2 size={14} className="shrink-0" /> No serious problems found.</div>}
              {gaps.map(g => (
                <div key={g.id} data-gap={g.id} className="flex gap-2 text-red-700 dark:text-red-400"><AlertTriangle size={14} className="shrink-0" /><span>{g.text}{' '}
                  {g.draw.length > 0 && <button type="button" className="underline font-medium" onClick={() => (onDraw ? onDraw(g.draw[0]) : onShowProblems())}>{g.sign ? `Draw ${g.sign}` : 'Show them'}</button>}
                  {g.add !== undefined && 'Add it with Glyph › Add glyphs.'}</span></div>
              ))}
              {waitingRules > 0 && <div className="text-gray-600 dark:text-gray-400">{plural(waitingRules, 'conjunct or ligature')} {waitingRules === 1 ? 'waits' : 'wait'} for letters that are not drawn yet: {waitingRules === 1 ? 'it forms' : 'they form'} once every letter in {waitingRules === 1 ? 'it' : 'them'} is drawn.</div>}
              {empty > 0 && <div className="flex gap-2 text-amber-700 dark:text-amber-400"><AlertTriangle size={14} className="shrink-0" /> {plural(empty, 'character')} still {empty === 1 ? 'has' : 'have'} no drawing{preset === 'ufo' ? '.' : leaveOut ? `; ${empty === 1 ? 'it is' : 'they are'} left out of the file, and apps show ${empty === 1 ? 'it' : 'them'} in another font.` : `; ${empty === 1 ? 'it shows as a blank space' : 'they show as blank spaces'} in text.`}</div>}
              {apply && <SinceExport project={main} apply={apply} />}
              <div data-count="drawn" className="text-gray-600 dark:text-gray-400">{drawnLine(tally)}.</div>
              {slots > 0 && preset !== 'ufo' && <div data-slots={slots} className="text-gray-600 dark:text-gray-400">{slots === 1 ? 'One conjunct, form or ligature' : `${slots.toLocaleString()} conjuncts, forms and ligatures`} (glyphs without a character of their own) not drawn yet {slots === 1 ? 'is' : 'are'} left out of the file: {goesIn} of {plural(live.length, 'glyph')} {goesIn === 1 ? 'goes' : 'go'} in.{goesIn < 20 && live.length > 100 ? ' The rest of the font is still to draw.' : ''}</div>}
              {stay > 0 && preset !== 'ufo' && <div className="flex gap-2 text-amber-700 dark:text-amber-400"><AlertTriangle size={14} className="shrink-0" /><span>{plural(stay, 'glyph')} {stay === 1 ? 'stays' : 'stay'} as in {mainName} in every style: {stay === 1 ? 'its' : 'their'} points differ between the masters, or no other master has {stay === 1 ? 'it' : 'them'}. Info › Masters shows {stay === 1 ? 'it' : 'them'}.</span></div>}
              {copies.length > 0 && <div className="flex gap-2 text-amber-700 dark:text-amber-400"><AlertTriangle size={14} className="shrink-0" /><span>{plural(copies.length, 'form')} {copies.length === 1 ? 'is' : 'are'} not drawn yet (empty, or only a small copy of the letter): {copies.slice(0, 6).map(f => f.label).join(', ')}{copies.length > 6 ? '…' : ''}. Text with {copies.length === 1 ? 'it' : 'them'} looks wrong until you draw {copies.length === 1 ? 'it' : 'them'}.</span></div>}
              {oldName && !here && <div className="flex gap-2 text-amber-700 dark:text-amber-400"><AlertTriangle size={14} className="shrink-0" /><span>It is still called {familyName(main)}, like the font it was made from. A computer that has {familyName(main)} may go on showing that one. {onInfo ? <button type="button" className="underline" onClick={() => onInfo('names')}>Give it another name</button> : 'Give it another name in Font info.'}</span></div>}
              {forms.length > 0 && <div className="flex gap-2 text-amber-700 dark:text-amber-400"><AlertTriangle size={14} className="shrink-0" /><span>{plural(forms.length, 'glyph')} your rules put in the text {forms.length === 1 ? 'has' : 'have'} no drawing yet: {forms.slice(0, 6).map(g => g.meta?.conjunct?.text || g.name).join(', ')}{forms.length > 6 ? '…' : ''}. The letters stay as they are until {forms.length === 1 ? 'it is' : 'they are'} drawn.</span></div>}
              {begun.length > 0 && <div className="flex gap-2 text-amber-700 dark:text-amber-400" data-begun><AlertTriangle size={14} className="shrink-0" /><span>{plural(begun.length, 'form')} {begun.length === 1 ? 'is' : 'are'} still as made for you, not yet shaped by hand: {begun.slice(0, 6).map(f => f.name).join(', ')}{begun.length > 6 ? '…' : ''}. {begun.length === 1 ? 'It goes' : 'They go'} into the font as {begun.length === 1 ? 'it is' : 'they are'}.</span></div>}
              {drafts.length > 0 && <div className="text-gray-600 dark:text-gray-400">{plural(drafts.length, 'conjunct')} {drafts.length === 1 ? 'is a draft' : 'are drafts'}, better drawn by hand: {drafts.slice(0, 12).map(d => d.text).join(' ')}{drafts.length > 12 ? '…' : ''}. {drafts.length === 1 ? 'It has a shape of its own' : 'They have shapes of their own'}, which letters put together do not give.</div>}
              {hidden > 0 && <div className="text-gray-600 dark:text-gray-400">{plural(hidden, 'glyph')} marked “leave out of downloads” {hidden === 1 ? 'is' : 'are'} {preset === 'ufo' ? 'kept in the UFO, as it is a source to go on working from.' : 'left out.'}</div>}
              {overlapping > 0 && preset !== 'ufo' && <div className="text-gray-600 dark:text-gray-400">{plural(overlapping, 'glyph')} {overlapping === 1 ? 'has' : 'have'} overlapping shapes{variable && !ansi ? ': they are kept in a variable font.' : overlaps && preset !== 'web' && preset !== 'specimen' ? ': they are merged in the file.' : '.'}</div>}
              {otfVariable && <div className="flex gap-2 text-red-700 dark:text-red-400"><AlertTriangle size={14} className="shrink-0" /> Variable fonts can be exported as TTF, WOFF2 or for websites only.</div>}
              {doc.original && project.source === 'cff' && (preset === 'ttf' || preset === 'try' || ansi || here) && <div className="text-gray-600 dark:text-gray-400">The outlines are turned into TrueType curves.</div>}
            </div>}
          </div>
        </div>
        <div className="shrink-0 flex justify-end gap-2 px-4 py-3 border-t border-gray-100 dark:border-gray-800">
          <Button variant="secondary" onClick={onClose} disabled={!!busy} className={sharable ? 'max-sm:hidden' : ''}>{here ? 'Close' : 'Cancel'}</Button>
          {sharable && <Button variant="secondary" onClick={() => go(true)} disabled={!!busy || waits || (blank && preset !== 'ufo') || otfVariable}><Share2 size={15} /> {busy === 'share' ? 'Building…' : 'Share'}</Button>}
          {!onlyHint && <Button onClick={() => go()} disabled={!!busy || waits || (blank && preset !== 'ufo') || otfVariable}>{here ? <MonitorCheck size={15} /> : <Download size={15} />} {busy === 'download' ? 'Building…' : here ? 'Put it on this computer' : errors.length ? 'Download anyway' : 'Download'}</Button>}
        </div>
      </DialogPanel>
    </div>
  );
};

export default ExportDialog;
