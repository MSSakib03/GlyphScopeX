// The Studio (/studio): make and edit fonts. Its home page, the ways to start a font, and the
// editor window.

import React, { startTransition, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { lazyPart } from '../components/lazyPart';
import * as opentype from 'opentype.js';
import { Button, ConfirmationModal, DialogPanel } from '../components/UIComponents';
import { openProject, compiling, newProjectId } from '../fontlab/engine/project';
import { readUfo } from '../fontlab/labExport';
import { keepStorage } from '../fontlab/keepStorage';
import { loadProject } from '../fontlab/projectStore';
import { addVersions } from '../fontlab/versionStore';
import useProjectDoc, { parseCff } from './useProjectDoc';
import StudioHome from './StudioHome';
import StudioEditor from './StudioEditor';
import StudioTour from './StudioTour';
import Basics from './BasicsCard';
import { BASICS, BASICS_PICKS, isBasics } from './basicsTasks';
import { START_BASICS, brushInHand } from './basicsStart';
import { setSource, sourceOf } from '../fontlab/engine/source';
import { metricsForScripts } from '../fontlab/engine/scripts';
import { breath, inPieces } from '../fontlab/engine/pieces';
import { trail } from './trail';
import { plural } from '../utils/utils';

const NewFontWizard = lazyPart(() => import('./NewFontWizard'));
const MergeBuilder = lazyPart(() => import('../fontlab/MergeBuilder'));
const VariableBuilder = lazyPart(() => import('../fontlab/VariableBuilder'));
const BatchBuilder = lazyPart(() => import('../fontlab/BatchBuilder'));

// (a new version when the font is redrawn: it opens fresh, and copies of the old one stay as they are)

const SCREENS = { new: 'New font', merge: 'Join two fonts', variable: 'Variable font', batch: 'Many fonts at once' };

const Ask = ({ title, onClose, children }) => (
  <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-gray-950/50 backdrop-blur-sm overflow-y-auto" role="dialog" aria-modal="true" aria-label={title} onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); onClose(); } e.stopPropagation(); }}>
    <DialogPanel className="w-full max-w-md my-auto p-6 rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 shadow-2xl space-y-4">
      <h2 className="text-lg font-semibold text-gray-900 dark:text-white">{title}</h2>
      {children}
    </DialogPanel>
  </div>
);

/** A new name for a project (the desktop app has no prompt of its own). */
const RenameDialog = ({ name, onClose, onRename }) => {
  const [value, setValue] = useState(name);
  return (
    <Ask title="Rename the project" onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (value.trim()) onRename(value.trim()); }}>
        <input autoFocus value={value} onChange={(e) => setValue(e.target.value)} onFocus={(e) => e.target.select()} aria-label="Project name" className="w-full text-sm px-3 py-2 rounded-lg bg-white dark:bg-gray-950 border border-gray-300 dark:border-gray-700 text-gray-900 dark:text-gray-100" />
        <div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" disabled={!value.trim()}>Rename</Button></div>
      </form>
    </Ask>
  );
};

/** The project could not be saved and something else is about to open: nothing goes without a yes. */
const LeaveDialog = ({ leaving: { doc, message, answer } }) => (
  <Ask title="This project is not saved" onClose={() => answer(false)}>
    <p className="text-sm text-gray-600 dark:text-gray-300">“{doc.name}” could not be saved on this device: {message.replace(/\.+$/, '')}. If you leave it now, the changes since the last save are lost. Download the project to keep them.</p>
    <div className="flex flex-col gap-2">
      <Button autoFocus onClick={() => import('./gsxFile').then(m => m.downloadGsx(doc)).catch(err => toast.error(`The project could not be downloaded: ${err?.message || err}`))}>Download the project (.gsx)</Button>
      <Button variant="secondary" onClick={() => answer(false)}>Stay in the project</Button>
      <Button variant="danger" onClick={() => answer(true)}>Leave without saving</Button>
    </div>
  </Ask>
);

/** The card of the Basics shown over a font, or put away (undefined). */
const withBasics = (p, basics) => setSource(p, { settings: { ...(sourceOf(p).settings || {}), basics } });

const Studio = ({ fontList, activeFontId, onOpenFonts, onAddFont, onCompare, onTester, request, onRequestDone, onChrome, darkMode, onToggleDark }) => {
  const api = useProjectDoc();
  const { doc, projects, busy, setBusy, openFont, openSaved, openBytes, close, remove, rename, duplicate, leaving } = api;
  const docKey = doc ? doc.key || doc.id : null;
  const [screen, setScreen] = useState(null); // 'new' | 'merge' | 'variable' | 'batch'
  const [ask, setAsk] = useState(null);
  const [renaming, setRenaming] = useState(null);
  const [startWith, setStartWith] = useState(null); // what a new font opens with: 'pictures' | 'sheet'
  const [openAt, setOpenAt] = useState(null); // a glyph ({ gid }) or a page ({ type, page }) to show once the project is open
  const sourceCache = useRef(new WeakMap());
  const [share, setShare] = useState(0); // how much of a source file is read
  const [many, setMany] = useState(null); // projects going into a backup or coming out of one: { n, of }
  const [place, setPlace] = useState(null); // where Back or Forward leads inside the project
  const [arriving, setArriving] = useState(!!request); // on the way to what the rest of the app asked for: nothing before it is a place one has been
  const [settled, setSettled] = useState(false); // the place one returned to has been opened

  // Back and Forward move through the Studio (trail.js). The editor records its own places.
  const goTo = useRef(null);
  useEffect(() => { import('./dwell').then(m => m.start()); }, []); // (pressing by resting, for whoever switched it on)
  useEffect(() => {
    goTo.current = async (to) => {
      // staying with a project that can't be saved: this step stands for the place it is at
      const stay = () => setPlace({ doc: docKey, at: Date.now() });
      if (to.doc) { setScreen(null); if (to.doc === docKey || await openSaved(to.doc)) setPlace({ ...to, at: Date.now() }); else if (doc) stay(); return; }
      if (doc && !(await close())) { stay(); return; }
      setScreen(to.screen || null);
    };
  });
  useEffect(() => {
    const { place: was, stop } = trail.start(to => goTo.current(to));
    if (was && !request) Promise.resolve(goTo.current(was)).finally(() => setSettled(true)); else setSettled(true);
    return stop;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (settled && !doc && !arriving) trail.record({ key: `home:${screen || ''}`, label: SCREENS[screen] || 'All projects', screen }); }, [settled, doc, screen, arriving]);

  /** A project of an open font, for the builders. */
  const openSource = useCallback(async (fontId) => {
    const entry = fontList.find(f => String(f.id) === String(fontId));
    if (!entry) return null;
    if (!sourceCache.current.has(entry.buffer)) sourceCache.current.set(entry.buffer, openProject(entry.buffer, { parseCff }).catch(() => null)); // (a newer version of a font keeps its id)
    return sourceCache.current.get(entry.buffer);
  }, [fontList]);

  // requests from the rest of the app: "edit this font", "go to the Studio home", "start a new font"
  useEffect(() => {
    if (!request) return;
    onRequestDone?.();
    const there = () => startTransition(() => setArriving(false)); // (with the project, which comes the same way: else the start page shows, and is a step, before it)
    if (request.home || request.screen) { setScreen(!request.screen || request.screen === 'create' ? null : request.screen); close().finally(there); return; } // (the screen shows once the project is closed)
    if (request.projectId) { setScreen(null); Promise.resolve(openSaved(request.projectId)).finally(there); return; }
    if (request.files) { setScreen(null); openOwn(request.files).finally(there); return; }
    const entry = fontList.find(f => f.id === request.fontId);
    if (!entry) { there(); return; }
    setScreen(null);
    openFont(entry).finally(there).then((d) => {
      if (!d || !request.glyphs?.length) return;
      // glyph numbers move when a font leaves out hidden glyphs: go by the character, then the name
      const want = entry.glyphs?.find(x => x.index === request.glyphs[0]); const find = (f) => d.project.glyphs.findIndex(x => !x.removed && f(x));
      const byChar = want?.unicode === undefined ? -1 : find(x => x.unicodes.includes(want.unicode)); const byName = byChar < 0 && want?.name ? find(x => x.name === want.name) : byChar;
      setOpenAt({ doc: d.id, gid: byName >= 0 ? byName : request.glyphs[0], at: Date.now() });
    });
  }, [request]); // eslint-disable-line react-hooks/exhaustive-deps

  // what a font opens with is for once: the next time it opens where it was left
  useEffect(() => { if (doc) { setStartWith(s => (s?.id === doc.id ? null : s)); setOpenAt(o => (o?.doc === doc.id ? null : o)); } }, [doc?.id, openAt]); // eslint-disable-line react-hooks/exhaustive-deps

  const listed = (failed) => failed.slice(0, 6).map(f => `“${f.name}” (${f.why.replace(/\.+$/, '')})`).join(', ') + (failed.length > 6 ? ` and ${failed.length - 6} more` : '');
  /** Every project of this device in one ZIP. */
  const backUp = async () => {
    setBusy('backup');
    try {
      keepStorage({ pressed: true });
      const [{ backUpAll, backupFileName }, { saveAs }] = await Promise.all([import('./backup'), import('file-saver')]);
      const { blob, count, failed, partly } = await backUpAll(projects, { onStep: (n, of) => setMany({ n, of }) });
      if (blob) { saveAs(blob, backupFileName()); toast.success(`${plural(count, 'project')} in one ZIP. Keep it on a drive or on another device. To bring them back, open the ZIP here.`, { id: 'studio-backup', duration: 8000 }); }
      if (failed.length) toast.error(`Not in the backup, since ${failed.length === 1 ? 'it' : 'they'} could not be read: ${listed(failed)}.`, { id: 'studio-backup-failed', duration: 15000 });
      else if (partly.length) toast.error(`In the backup without their kept versions, which could not be read: ${listed(partly)}.`, { id: 'studio-backup-failed', duration: 15000 });
      else if (!blob) toast.error('There are no projects on this device to back up.', { id: 'studio-backup' });
    } catch (err) { console.error(err); toast.error(`The backup could not be made: ${err?.message || err}`, { id: 'studio-backup' }); }
    finally { setBusy(false); setMany(null); }
  };
  /** The projects of a backup, beside those that are here. */
  const restore = async (entries) => {
    try {
      const { bringBack } = await import('./backup');
      const { added, here, failed, partly } = await bringBack(entries, projects, { parseCff, onStep: (n, of) => setMany({ n, of }) });
      if (added.length) await api.addToList(added);
      const was = here ? `${plural(here, 'project')} ${here === 1 ? 'was' : 'were'} here already, just the same` : '';
      if (added.length) toast.success(`${plural(added.length, 'project')} brought back.${was ? ` ${was}.` : ''}`, { id: 'studio-backup', duration: 7000 }); else if (was) toast(`Nothing to bring back: ${was}.`, { id: 'studio-backup', duration: 7000 });
      if (entries.torn) toast.error('This ZIP is damaged or was not copied to its end. There may have been more projects in it than the ones found. If you can, copy or download it again.', { id: 'studio-backup-torn', duration: 15000 });
      if (failed.length) toast.error(`Could not be brought back: ${listed(failed)}.`, { id: 'studio-backup-failed', duration: 15000 });
      else if (partly.length) toast.error(`Not all kept versions of these came back: ${listed(partly)}.`, { id: 'studio-backup-failed', duration: 15000 });
    } finally { setMany(null); }
  };

  /** Open what was picked or dropped: one project or font in the editor, and say what was left out. */
  const openFiles = async (files, { own = false } = {}) => { // (`own`: a project opened from outside the app, which may be here already)
    const fonts = files.filter(f => /\.(ttf|otf|woff2?|ttc|otc)$/i.test(f.name));
    const zips = files.filter(f => /\.(zip|ufoz|glyphs)$/i.test(f.name));
    const gsx = files.filter(f => /\.(gsx|json)$/i.test(f.name));
    const known = new Set([...fonts, ...zips, ...gsx]); const unknown = files.filter(f => !known.has(f));
    if (unknown.length) toast.error(`The Studio can’t open ${unknown.map(f => f.name).join(', ')}. It takes fonts (TTF, OTF, WOFF, WOFF2), Glyphs files, UFO or designspace ZIPs and .gsx projects.`, { id: 'studio-files' });
    const backup = zips.find(f => /\.zip$/i.test(f.name)); if (backup) { // (a ZIP of Studio projects)
      setBusy('file');
      try { const { projectsIn } = await import('./backup'); const entries = await projectsIn(backup); if (entries) { const rest = [...known].filter(f => f !== backup); if (rest.length) toast(`Only ${backup.name} is opened. Open ${rest.map(f => f.name).join(', ')} after it, one at a time.`, { id: 'studio-left', duration: 7000 }); await restore(entries); return; } }
      finally { setBusy(false); }
    }
    const opened = zips.length ? [zips[0]] : gsx.length ? [gsx[0]] : fonts;
    const left = [...known].filter(f => !opened.includes(f));
    if (left.length) toast(`Only ${opened[0].name} is opened. Open ${left.map(f => f.name).join(', ')} after it, one at a time.`, { id: 'studio-left', duration: 7000 });
    if (zips.length) {
      setBusy('file');
      try {
        const { createFont } = await import('../fontlab/engine/newFont');
        const { project, notes, name } = await readUfo(zips, { createFont, opentype, parseCff, onProgress: setShare });
        const bytes = await inPieces(compiling(project, { forStorage: true })); await breath();
        if (await openBytes(bytes, { name, sourceName: zips[0].name })) toast.success(`${name} is open${notes.length ? `. ${notes.join(' ')}` : '.'}`, { duration: notes.length ? 8000 : 4000 });
      } catch (err) { console.error(err); toast.error(`Could not open ${zips[0].name}: ${err?.message || err}`); }
      finally { setBusy(false); setShare(0); }
      return;
    }
    if (gsx.length) {
      setBusy('file');
      try {
        const { readGsxFile } = await import('./gsxFile'); const { tieToFile, untie } = await import('./tieToFile');
        const apart = (file) => toast(`“${file}” stays as it is, since not all of it could be brought in. Saving asks for another file.`, { id: 'studio-apart', duration: 9000 });
        const got = await readGsxFile(gsx[0], { parseCff }); const { project, name, sourceName, original, lostOriginal, versions, lostVersions } = got;
        if (own) {
          const known = await api.refreshList(); const { sameHere } = await import('./backup'); const here = await sameHere(got, name, known);
          if (here) {
            const { tied, versions: all } = await tieToFile(here, gsx[0], got); await openSaved(here);
            if (!all) toast.error('The kept versions in this file could not be stored here.', { id: 'studio-versions' }); if (!tied) apart(gsx[0].name); return;
          }
          if (known.some(p => p.name === name)) toast(`There is another project “${name}” here, with other work in it. This is the one from the file.`, { id: 'studio-own', duration: 8000 });
        }
        const id = newProjectId(); const tied = own && (await tieToFile(id, gsx[0], { ...got, versions: [] })).tied; // (before the editor asks where it is saved to)
        const opened = await api.openProjectObject(project, { name, sourceName: original ? sourceName || gsx[0].name : gsx[0].name, original, id });
        let stored = true; if (opened && versions.length) await addVersions(opened.id, versions).catch(async (err) => { stored = false; if (tied) await untie(id); toast.error(`The kept versions of this font could not be stored: ${err?.message || err}`); });
        if (opened && own && (!tied || !stored)) apart(gsx[0].name);
        if (opened && lostVersions) toast.error(`${plural(lostVersions, 'kept version')} in this file ${lostVersions === 1 ? 'is' : 'are'} damaged and could not be read.`, { id: 'studio-versions' });
        if (opened && lostOriginal) toast('The original font in this file is damaged, so there is nothing to compare with or start over from.' + (project.damaged ? '' : ' The project itself is whole.'), { id: 'studio-original', duration: 8000 });
      } catch (err) { toast.error(`Could not open the project file: ${err?.message || err}`); }
      finally { setBusy(false); }
      return;
    }
    if (fonts.length) {
      // the font joins the open fonts too, so the rest of the app can show it
      onOpenFonts?.(fonts);
      const f = fonts[0];
      setBusy('file');
      try {
        const { decodeFontFile, fileExtension } = await import('../utils/fontLoader');
        const [face] = await decodeFontFile(await f.arrayBuffer(), fileExtension(f.name));
        if (!face) throw new Error('the collection holds no fonts');
        const d = await openFont({ name: f.name, fileName: f.name, fileSize: f.size, sourceFormat: face.sourceFormat, buffer: face.buffer });
        if (d && fonts.length > 1) toast(`${f.name} is open here; the others are with your open fonts.`, { id: 'studio-left', duration: 7000 });
      } catch (err) { toast.error(`${f.name} can’t be edited: ${err?.message || err}`); }
      finally { setBusy(false); }
    }
  };

  /** Projects from a double click in Windows, one after another: the last one stays open, the others are in the list. */
  const openOwn = async (files) => { for (const f of files) await openFiles([f], { own: true }); };

  /** A kept project as a .gsx file, without opening it. */
  const download = async (id) => {
    try {
      const rec = await loadProject(id); if (!rec) throw new Error('it is no longer on this device');
      const { downloadGsx } = await import('./gsxFile');
      const project = await openProject(rec.bytes, { parseCff });
      await downloadGsx({ id: rec.id, name: rec.name, sourceName: rec.sourceName, original: rec.original || null, project });
      if (project.damaged?.length) toast.error(`“${rec.name}” is damaged on this device. Lost: ${project.damaged.join(', ')}. The file holds the rest.`, { id: 'studio-damaged', duration: 15000 });
    } catch (err) { toast.error(`The project could not be downloaded: ${err?.message || err}`); }
  };

  /** Open a new font on its first letter, with the brush in hand. */
  const openDrawing = async (made, name, id, letter = null) => { const { drawGroups, nextToDraw } = await import('./drawingOrder'); const first = letter ? made.glyphs.findIndex(g => g.unicodes.includes(letter.codePointAt(0))) : nextToDraw(drawGroups(made))?.gid; if (first > 0) setOpenAt({ doc: id, gid: first, at: Date.now() }); await api.openProjectObject(made, { name, id }); setScreen(null); if (first > 0) brushInHand(); };
  /** A new font with the first letter to draw open and the brush in hand: one press from the first page (H1). `more`: settings of the font. */
  const justDraw = async (picks, { family = 'Untitled', more = null, letter = null } = {}) => {
    setBusy('draw');
    try {
      const { startFont, scriptsOf } = await import('./startFont');
      const { project } = await startFont({ family, metrics: metricsForScripts(scriptsOf(picks)), picks }); const made = more ? setSource(project, { settings: { ...(sourceOf(project).settings || {}), ...more } }) : project;
      await openDrawing(made, family, made.id || newProjectId(), letter);
    } catch (err) { console.error(err); toast.error(`Could not make the font: ${err?.message || err}`); } finally { setBusy(false); }
  };
  const openBasics = async () => { const had = (await api.refreshList()).find(p => p.name === BASICS); if (had) { if (await openSaved(had.id)) api.apply(p => (isBasics(p) ? p : withBasics(p, true)), 'The basics again', { record: false }); return; } await justDraw(BASICS_PICKS, { family: BASICS, more: { basics: true }, letter: 'l' }); };
  const askBasics = useRef(null); useEffect(() => { askBasics.current = openBasics; }); useEffect(() => { const on = () => askBasics.current?.(); window.addEventListener(START_BASICS, on); return () => window.removeEventListener(START_BASICS, on); }, []);

  const fallback = <div className="p-10 text-center text-sm text-gray-500 dark:text-gray-400">Loading…</div>;
  if (arriving && !leaving) return fallback;
  if (doc) {
    if (!settled) return null;
    return <>
      <StudioEditor key={doc.seat || docKey} docApi={api} place={place?.doc === docKey ? place : null} openAt={openAt?.doc === doc.id ? openAt : null} startWith={startWith?.id === doc.id ? startWith.what : null} onHome={() => { close(); setScreen(null); }} onAddFont={onAddFont} onTester={onTester} onCompare={onCompare} onChrome={onChrome} darkMode={darkMode} onToggleDark={onToggleDark} />
      {leaving && <LeaveDialog leaving={leaving} />}
      {isBasics(doc.project) ? <Basics project={doc.project} onOpenLetter={(ch) => { const gid = doc.project.glyphs.findIndex(g => !g.removed && g.unicodes.includes(ch.codePointAt(0))); if (gid > 0) { setOpenAt({ doc: doc.id, gid, at: Date.now() }); brushInHand(); } }} onOpenPage={({ type, page }) => setOpenAt({ doc: doc.id, type, page, at: Date.now() })} onEnd={() => api.apply(p => withBasics(p, undefined), 'Put the basics away', { record: false })} /> : null}
      <StudioTour byItself={!isBasics(doc.project)} />
    </>;
  }
  const back = () => { if (!trail.back()) setScreen(null); };
  if (screen) {
    return (
      <div className="h-full overflow-y-auto custom-scrollbar">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6">
          <Suspense fallback={fallback}>
            {screen === 'new' && <NewFontWizard fontList={fontList} onOpenFonts={onOpenFonts} openSource={openSource} onBack={back} onCreated={async (project, { name, start }) => { const id = project.id || newProjectId(); if (start === 'draw') { setStartWith(null); await openDrawing(project, name, id); return; } setStartWith(start ? { id, what: start } : null); await api.openProjectObject(project, { name, id }); setScreen(null); }} />}
            {screen === 'merge' && <MergeBuilder fontList={fontList} onOpenFonts={onOpenFonts} openSource={openSource} onBuilt={(bytes, o) => openBytes(bytes, o)} onBack={back} />}
            {screen === 'variable' && <VariableBuilder fontList={fontList} onOpenFonts={onOpenFonts} openSource={openSource} onBuilt={(bytes, o) => openBytes(bytes, o)} onBack={back} />}
            {screen === 'batch' && <BatchBuilder fontList={fontList} openSource={openSource} onOpenFonts={onOpenFonts} onAddFont={onAddFont} onBack={back} />}
          </Suspense>
        </div>
      </div>
    );
  }
  return (
    <>
      <StudioHome
        fontList={fontList} activeFontId={activeFontId} projects={projects} busy={busy} share={share} many={many} onBackUp={backUp}
        onNew={() => setScreen('new')} onJustDraw={justDraw} onBasics={openBasics} onEditFont={(f) => openFont(f)} onOpenFiles={openFiles} onOpenProject={(id) => openSaved(id)}
        onRename={(pr) => setRenaming(pr)}
        onDuplicate={duplicate} onDownload={download} onDelete={(pr) => setAsk(pr)}
        onJoin={() => setScreen('merge')} onVariable={() => setScreen('variable')} onBatch={() => setScreen('batch')}
      />
      {renaming && <RenameDialog name={renaming.name} onClose={() => setRenaming(null)} onRename={(name) => { rename(renaming.id, name); setRenaming(null); }} />}
      <ConfirmationModal isOpen={!!ask} title="Delete this project?" message={`“${ask?.name}” is removed from this device. Fonts you downloaded are not affected.`} confirmText="Delete" isDangerous onConfirm={() => { remove(ask.id); setAsk(null); }} onCancel={() => setAsk(null)} />
    </>
  );
};

export default Studio;
