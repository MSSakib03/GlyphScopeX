// The Studio (/studio): make and edit fonts. Its home page, the ways to start a font, and the
// editor window.

import React, { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft } from 'lucide-react';
import toast from 'react-hot-toast';
import * as opentype from 'opentype.js';
import { ConfirmationModal } from '../components/UIComponents';
import { openProject, compileProject, newProjectId } from '../fontlab/engine/project';
import { readUfo } from '../fontlab/labExport';
import useProjectDoc, { parseCff } from './useProjectDoc';
import StudioHome from './StudioHome';
import StudioEditor from './StudioEditor';
import { trail } from './trail';

const NewFontWizard = lazy(() => import('./NewFontWizard'));
const MergeBuilder = lazy(() => import('../fontlab/MergeBuilder'));
const VariableBuilder = lazy(() => import('../fontlab/VariableBuilder'));
const BatchBuilder = lazy(() => import('../fontlab/BatchBuilder'));

// (a new version when the font is redrawn: it opens fresh, and copies of the old one stay as they are)
const SAMPLE = 'the sample that comes with the Studio, version 2';

const SCREENS = { new: 'New font', merge: 'Join two fonts', variable: 'Variable font', batch: 'Many fonts at once' };

const Back = ({ onClick }) => (
  <button type="button" onClick={onClick} className="mb-3 inline-flex items-center gap-1 text-sm text-gray-500 hover:text-gray-800 dark:hover:text-gray-200"><ChevronLeft size={16} /> Studio</button>
);

const Studio = ({ fontList, activeFontId, onOpenFonts, onAddFont, onCompare, onTester, request, onRequestDone, onChrome, darkMode, onToggleDark }) => {
  const api = useProjectDoc();
  const { doc, projects, busy, setBusy, openFont, openSaved, openBytes, close, remove, rename, duplicate } = api;
  const [screen, setScreen] = useState(null); // 'new' | 'merge' | 'variable' | 'batch'
  const [ask, setAsk] = useState(null);
  const [startWith, setStartWith] = useState(null); // what a new font opens with: 'pictures' | 'sheet'
  const [openAt, setOpenAt] = useState(null); // a glyph to show once the project is open
  const sourceCache = useRef(new Map());
  const [place, setPlace] = useState(null); // where Back or Forward leads inside the project
  const [settled, setSettled] = useState(false); // the place one returned to has been opened

  // Back and Forward move through the Studio (trail.js). The editor records its own places.
  const goTo = useRef(null);
  useEffect(() => {
    goTo.current = async (to) => {
      if (to.doc) { setScreen(null); if (await openSaved(to.doc)) setPlace({ ...to, at: Date.now() }); return; }
      if (doc) await close();
      setScreen(to.screen || null);
    };
  });
  useEffect(() => {
    const { place: was, stop } = trail.start(to => goTo.current(to));
    if (was && !request) Promise.resolve(goTo.current(was)).finally(() => setSettled(true)); else setSettled(true);
    return stop;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (settled && !doc) trail.record({ key: `home:${screen || ''}`, label: SCREENS[screen] || 'All projects', screen }); }, [settled, doc, screen]);

  /** A project of an open font, for the builders. */
  const openSource = useCallback(async (fontId) => {
    const entry = fontList.find(f => String(f.id) === String(fontId));
    if (!entry) return null;
    if (!sourceCache.current.has(entry.id)) sourceCache.current.set(entry.id, openProject(entry.buffer, { parseCff }).catch(() => null));
    return sourceCache.current.get(entry.id);
  }, [fontList]);

  // requests from the rest of the app: "edit this font", "go to the Studio home", "start a new font"
  useEffect(() => {
    if (!request) return;
    onRequestDone?.();
    if (request.home) { close(); setScreen(null); return; }
    if (request.screen) { close(); setScreen(request.screen === 'create' ? null : request.screen); return; }
    const entry = fontList.find(f => f.id === request.fontId);
    if (!entry) return;
    setScreen(null);
    setOpenAt(request.glyphs?.length ? { gid: request.glyphs[0], at: Date.now() } : null);
    openFont(entry);
  }, [request]); // eslint-disable-line react-hooks/exhaustive-deps

  const openFiles = async (files) => {
    const fonts = files.filter(f => /\.(ttf|otf|woff2?|ttc|otc)$/i.test(f.name));
    const zips = files.filter(f => /\.(zip|ufoz|glyphs)$/i.test(f.name));
    const gsx = files.filter(f => /\.(gsx|json)$/i.test(f.name));
    if (zips.length) {
      setBusy(true);
      try {
        const { createFont } = await import('../fontlab/engine/newFont');
        const { project, notes, name } = await readUfo(zips, { createFont, opentype, parseCff });
        await openBytes(compileProject(project, { forStorage: true }), { name, sourceName: zips[0].name });
        toast.success(`${name} is open${notes.length ? `. ${notes.join(' ')}` : '.'}`, { duration: notes.length ? 8000 : 4000 });
      } catch (err) { console.error(err); toast.error(`Could not open ${zips[0].name}: ${err?.message || err}`); }
      finally { setBusy(false); }
      return;
    }
    if (gsx.length) {
      try {
        const { readGsx } = await import('./gsxFile');
        const project = await readGsx(gsx[0], { parseCff });
        await api.openProjectObject(project, { sourceName: gsx[0].name });
      } catch (err) { toast.error(`Could not open the project file: ${err?.message || err}`); }
      return;
    }
    if (fonts.length) {
      // the font joins the open fonts too, so the rest of the app can show it
      onOpenFonts?.(fonts);
      try {
        const buffer = await fonts[0].arrayBuffer();
        await openBytes(buffer, { sourceName: fonts[0].name });
      } catch (err) { toast.error(`${fonts[0].name} can’t be edited: ${err?.message || err}`); }
    }
  };

  /** Kolmi, the finished Bangla font that comes with the app: a copy to look round in. */
  const openSample = async () => {
    const had = projects.find(p => p.sourceName === SAMPLE);
    if (had) { openSaved(had.id); return; }
    setBusy(true);
    try {
      const [{ default: text }, { readGsx }] = await Promise.all([import('../../fonts/kolmi/dist/Kolmi.gsx?raw'), import('./gsxFile')]);
      await api.openProjectObject(await readGsx({ text: async () => text }, { parseCff }), { name: 'Kolmi', sourceName: SAMPLE });
    } catch (err) { console.error(err); toast.error(`Could not open the sample: ${err?.message || err}`); }
    finally { setBusy(false); }
  };

  if (doc) {
    if (!settled) return null;
    return <StudioEditor key={doc.id} docApi={api} place={place?.doc === doc.id ? place : null} openAt={openAt} startWith={startWith?.id === doc.id ? startWith.what : null} onHome={() => { close(); setScreen(null); }} onAddFont={onAddFont} onTester={onTester} onCompare={onCompare} onChrome={onChrome} darkMode={darkMode} onToggleDark={onToggleDark} />;
  }
  const fallback = <div className="p-10 text-center text-sm text-gray-500">Loading…</div>;
  const back = () => { if (!trail.back()) setScreen(null); };
  if (screen) {
    return (
      <div className="h-full overflow-y-auto custom-scrollbar">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6">
          {screen !== 'new' && <Back onClick={back} />}
          <Suspense fallback={fallback}>
            {screen === 'new' && <NewFontWizard fontList={fontList} openSource={openSource} onBack={back} onCreated={async (project, { name, start }) => { const id = project.id || newProjectId(); setStartWith(start ? { id, what: start } : null); await api.openProjectObject(project, { name, id }); setScreen(null); }} />}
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
        fontList={fontList} activeFontId={activeFontId} projects={projects} busy={busy}
        onNew={() => setScreen('new')} onSample={openSample} onEditFont={(f) => openFont(f)} onOpenFiles={openFiles} onOpenProject={(id) => openSaved(id)}
        onRename={(pr) => { const name = window.prompt('Project name', pr.name); if (name && name.trim()) rename(pr.id, name.trim()); }}
        onDuplicate={duplicate} onDelete={(pr) => setAsk(pr)}
        onJoin={() => setScreen('merge')} onVariable={() => setScreen('variable')} onBatch={() => setScreen('batch')}
      />
      <ConfirmationModal isOpen={!!ask} title="Delete this project?" message={`“${ask?.name}” is removed from this device. Fonts you downloaded are not affected.`} confirmText="Delete" isDangerous onConfirm={() => { remove(ask.id); setAsk(null); }} onCancel={() => setAsk(null)} />
    </>
  );
};

export default Studio;
