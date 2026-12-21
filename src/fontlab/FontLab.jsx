import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ShieldCheck, Grid3x3, Ruler, FileText, Undo2, Redo2, SlidersHorizontal, FlaskConical, Download, ChevronLeft, Spline, Replace, Anchor } from 'lucide-react';
import toast from 'react-hot-toast';
import * as opentype from 'opentype.js';
import { Button, ConfirmationModal } from '../components/UIComponents';
import { cn, plural, MOD_KEY, tabKeys } from '../utils/utils';
import { openProject, compileProject, familyName, styleName, newProjectId, isVariable } from './engine/project';
import { checkProject } from './engine/health';
import { listProjects, loadProject, saveProject, deleteProject, keepLabSession, takeLabSession } from './projectStore';
import { useCompiledFont, useFontFace } from './labUtils';
import LabHome, { CreateHome } from './LabHome';
import CheckMode from './CheckMode';
import GlyphsMode from './GlyphsMode';
import MetricsMode from './MetricsMode';
import InfoMode from './InfoMode';
import VariableMode from './VariableMode';
import VariableBuilder from './VariableBuilder';
import MergeBuilder from './MergeBuilder';
import NewFont from './NewFont';
import BatchBuilder from './BatchBuilder';
import RulesMode from './RulesMode';
import AnchorsMode from './AnchorsMode';
import GlyphPanel from './GlyphPanel';
import { ExportPanel, ProjectPanel } from './LabPanels';
import { buildFontFile, defaultFileStem, readUfo } from './labExport';

const MODES = [
  { value: 'check', label: 'Check', icon: ShieldCheck, title: 'Problems in the font and how to fix them' },
  { value: 'glyphs', label: 'Glyphs', icon: Grid3x3, title: 'Move, resize and respace glyphs' },
  { value: 'metrics', label: 'Metrics', icon: Ruler, title: 'Line spacing and clipping limits' },
  { value: 'info', label: 'Info', icon: FileText, title: 'Names, style and licence' },
  { value: 'rules', label: 'Rules', icon: Replace, title: 'Ligatures, conjuncts and kerning you add' },
  { value: 'marks', label: 'Marks', icon: Anchor, title: 'Where vowel signs, chandrabindu and hasanta sit on each letter' },
  { value: 'axes', label: 'Axes', icon: Spline, title: 'Variable axes, named styles and static fonts', variable: true },
];
const HISTORY_LIMIT = 100;
const parseCff = (buf) => opentype.parse(buf);
const sourceKeyOf = (f) => `${f.fileName}|${f.fileSize}|${f.sourceFormat || ''}`;

/**
 * The Font Lab page (/lab): edit a font as a project. Its Project, Glyph and Export tabs go
 * into the sidebar (`slot`), like the Compare page's.
 */
const FontLab = ({ fontList, activeFontId = null, slot = null, tab = 'project', setTab, sidebarOpen = false, onShowSidebar, onOpenFonts, onAddFont, onCompare, onTester, request, onRequestDone, onScreenChange }) => {
  const [projects, setProjects] = useState([]);
  // coming back to the Lab: the project that was open, where it was left
  const [resumed] = useState(() => takeLabSession());
  const [doc, setDoc] = useState(resumed?.doc || null);
  const [mode, setMode] = useState(resumed?.mode || 'check');
  const [screen, setScreen] = useState(null); // a Lab page that isn't a project: 'variable'
  // A question before a step that can't be taken back, in the app's own dialog
  const [ask, setAsk] = useState(null);
  const confirmAsk = (o) => new Promise(res => setAsk({ ...o, res }));
  const answer = (yes) => { ask?.res(yes); setAsk(null); };
  const [selection, setSelection] = useState(() => new Set());
  const [filter, setFilter] = useState({ type: 'all' });
  const [editing, setEditing] = useState(resumed?.editing ?? null); // glyph open in the editor
  const [refId, setRefId] = useState(''); // open font shown behind the edited glyph
  const [refProject, setRefProject] = useState(null);
  const sourceCache = useRef(new Map());
  const parked = useRef(null); // a project set aside while Create font is shown
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(true);
  const docRef = useRef(doc);
  docRef.current = doc;

  const refreshList = useCallback(() => listProjects().then(setProjects).catch(() => setProjects([])), []);
  useEffect(() => { refreshList(); }, [refreshList]);

  // ---------------------------------------------------------------------------
  // Saving: a moment after each change, and when the page closes
  // ---------------------------------------------------------------------------
  const save = useCallback(async (d) => {
    if (!d) return;
    try {
      const bytes = compileProject(d.project, { forStorage: true });
      await saveProject({ id: d.id, name: d.name, sourceName: d.sourceName, sourceKey: d.sourceKey, createdAt: d.createdAt, bytes, original: d.original, glyphCount: d.project.glyphs.length });
      if (docRef.current?.project === d.project) setSaved(true);
      refreshList();
    } catch (err) {
      console.error('Project not saved', err);
      toast.error(`The project could not be saved on this device: ${err?.message || err}`, { id: 'lab-save' });
    }
  }, [refreshList]);
  useEffect(() => {
    if (!doc) return undefined;
    setSaved(false);
    const t = setTimeout(() => save(doc), 1200);
    return () => clearTimeout(t);
  }, [doc?.project, doc?.name]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { if (docRef.current) save(docRef.current); }, [save]);
  const modeRef = useRef(mode); modeRef.current = mode;
  const editingRef = useRef(editing); editingRef.current = editing;
  useEffect(() => () => keepLabSession(docRef.current ? { doc: docRef.current, mode: modeRef.current, editing: editingRef.current } : parked.current), []);
  // the rest of the app shows Create font in its menu while one of its pages is open
  useEffect(() => { onScreenChange?.(doc ? 'project' : (screen || 'home')); }, [doc, screen]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------------------------------------------------------------------------
  // Opening and closing projects
  // ---------------------------------------------------------------------------
  const begin = (d, firstMode = 'check') => { setDoc(d); setSelection(new Set()); setFilter({ type: 'all' }); setMode(firstMode); setEditing(null); setTab?.('project'); };
  const editFont = async (entry, { glyphs = null, mode: firstMode } = {}) => {
    if (entry.projectId) {
      const rec = await loadProject(entry.projectId).catch(() => null);
      if (rec) { await openSaved(rec.id, { glyphs, mode: firstMode }); return; }
    }
    setBusy(true);
    try {
      const project = await openProject(entry.buffer, { parseCff, fileName: entry.fileName });
      const name = `${familyName(project)} ${styleName(project)}`.replace(/ Regular$/, '');
      const d = { id: newProjectId(), name, sourceName: entry.fileName, sourceKey: sourceKeyOf(entry), createdAt: Date.now(), original: entry.buffer.slice(0), project, past: [], future: [] };
      begin(d, firstMode || (glyphs?.length ? 'glyphs' : 'check'));
      if (glyphs?.length) { setSelection(new Set(glyphs)); setFilter(glyphs.length > 1 ? { type: 'issue', ids: glyphs, label: 'From the grid' } : { type: 'all' }); }
      save(d);
    } catch (err) {
      console.error(err);
      toast.error(`${entry.name} can’t be edited: ${err?.message || err}`);
    } finally { setBusy(false); }
  };
  const openSaved = async (id, { glyphs = null, mode: firstMode } = {}) => {
    if (docRef.current?.id === id) { if (glyphs?.length) { setSelection(new Set(glyphs)); setMode('glyphs'); } return; }
    setBusy(true);
    try {
      if (docRef.current) await save(docRef.current);
      const rec = await loadProject(id);
      if (!rec) throw new Error('it is no longer on this device');
      const project = { ...(await openProject(rec.bytes, { parseCff })), id: rec.id };
      begin({ id: rec.id, name: rec.name, sourceName: rec.sourceName, sourceKey: rec.sourceKey, createdAt: rec.createdAt, original: rec.original || null, project, past: [], future: [] }, firstMode || (glyphs?.length ? 'glyphs' : 'check'));
      if (glyphs?.length) setSelection(new Set(glyphs));
    } catch (err) { toast.error(`Could not open the project: ${err?.message || err}`); }
    finally { setBusy(false); }
  };
  /** A font the Lab made (a variable font, a smaller one) opens as a new project. */
  const openBuilt = async (bytes, { name, sourceName = '', mode: firstMode = 'check', glyphs = null } = {}) => {
    if (docRef.current) await save(docRef.current);
    const buffer = bytes instanceof ArrayBuffer ? bytes : bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    const project = await openProject(buffer, { parseCff });
    const d = { id: newProjectId(), name: name || `${familyName(project)} ${styleName(project)}`, sourceName, sourceKey: '', createdAt: Date.now(), original: buffer.slice(0), project, past: [], future: [] };
    setScreen(null);
    begin(d, glyphs?.length ? 'glyphs' : firstMode === 'axes' && !isVariable(project) ? 'check' : firstMode);
    if (glyphs?.length) setFilter({ type: 'issue', ids: glyphs, label: 'In both' });
    save(d);
  };
  /** A UFO from another font app opens as a new project. */
  const openUfo = async (files) => {
    setBusy(true);
    try {
      const { createFont } = await import('./engine/newFont');
      const { project, notes, name } = await readUfo(files, { createFont, opentype, parseCff });
      const bytes = compileProject(project, { forStorage: true });
      const top = (files[0].webkitRelativePath || files[0].name).split('/')[0];
      await openBuilt(bytes, { name, sourceName: top });
      toast.success(`${name} is open${notes.length ? `. ${notes.join(' ')}` : '.'}`, { duration: notes.length ? 8000 : 4000 });
    } catch (err) { console.error(err); toast.error(`Could not open the UFO: ${err?.message || err}`); }
    finally { setBusy(false); }
  };
  /** Fonts the Lab made join the open fonts. */
  const addFonts = async (files) => { for (const f of files) await onAddFont({ buffer: f.buffer, fileName: f.fileName, projectId: null, name: f.name }); };
  const closeProject = async () => { if (docRef.current) await save(docRef.current); setDoc(null); setSelection(new Set()); };
  const removeProject = async (pr) => {
    if (!await confirmAsk({ title: 'Delete this project?', message: `“${pr.name}” is removed from this device. Fonts you downloaded are not affected.`, confirmText: 'Delete' })) return;
    await deleteProject(pr.id).catch(() => {});
    if (docRef.current?.id === pr.id) setDoc(null);
    refreshList();
  };

  // A request from the rest of the app: edit this font, perhaps these glyphs
  useEffect(() => {
    if (!request) return;
    // one of the Lab's own pages: a new font, joining fonts, a variable font
    if (request.screen) {
      onRequestDone?.();
      // Create font: an open project waits aside and is back when the Font Lab is picked again
      (async () => {
        if (docRef.current) { await save(docRef.current); parked.current = { doc: docRef.current, mode, editing }; setDoc(null); }
        setScreen(request.screen);
      })();
      return;
    }
    if (request.home) {
      onRequestDone?.();
      const back = parked.current; parked.current = null;
      setScreen(null);
      if (back && !docRef.current) { setDoc(back.doc); setMode(back.mode); setEditing(back.editing); }
      return;
    }
    const entry = fontList.find(f => f.id === request.fontId);
    onRequestDone?.();
    if (!entry) return;
    const current = docRef.current;
    if (current && (current.id === entry.projectId || current.sourceKey === sourceKeyOf(entry))) {
      if (request.glyphs?.length) { setSelection(new Set(request.glyphs)); setFilter(request.glyphs.length > 1 ? { type: 'issue', ids: request.glyphs, label: 'From the grid' } : { type: 'all' }); setMode(request.mode || 'glyphs'); }
      return;
    }
    editFont(entry, { glyphs: request.glyphs, mode: request.mode });
  }, [request]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------------------------------------------------------------------------
  // Changes and undo
  // ---------------------------------------------------------------------------
  const apply = useCallback((fn, label = 'Change') => {
    setDoc(d => {
      if (!d) return d;
      let next;
      try { next = fn(d.project); } catch (err) { console.error(err); toast.error(`That didn’t work: ${err?.message || err}`); return d; }
      if (!next || next === d.project) return d;
      return { ...d, project: next, past: [...d.past.slice(-(HISTORY_LIMIT - 1)), { project: d.project, label }], future: [] };
    });
  }, []);
  const undo = useCallback(() => setDoc(d => (d && d.past.length ? { ...d, project: d.past[d.past.length - 1].project, past: d.past.slice(0, -1), future: [{ project: d.project, label: d.past[d.past.length - 1].label }, ...d.future] } : d)), []);
  const redo = useCallback(() => setDoc(d => (d && d.future.length ? { ...d, project: d.future[0].project, past: [...d.past, { project: d.project, label: d.future[0].label }], future: d.future.slice(1) } : d)), []);
  // Go back to the state before change i; the changes after it can be redone in order
  const jump = (i) => setDoc(d => {
    if (!d || i < 0 || i >= d.past.length) return d;
    const n = d.past.length;
    const future = d.past.slice(i).map((e, k) => ({ project: i + k + 1 < n ? d.past[i + k + 1].project : d.project, label: e.label }));
    return { ...d, project: d.past[i].project, past: d.past.slice(0, i), future: [...future, ...d.future] };
  });
  const revert = async () => {
    if (!doc?.original || !await confirmAsk({ title: 'Start over from the original?', message: 'Every change in this project is undone. You can still redo them one by one.', confirmText: 'Start over' })) return;
    try {
      const fresh = await openProject(doc.original, { parseCff });
      apply(() => fresh, 'Started over from the original');
    } catch (err) { toast.error(`Could not read the original: ${err?.message || err}`); }
  };
  useEffect(() => {
    const onKey = (e) => {
      if (!docRef.current) return;
      const t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      if (mod && key === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
      else if (mod && (key === 'y' || (key === 'z' && e.shiftKey))) { e.preventDefault(); redo(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo]);

  // ---------------------------------------------------------------------------
  // Previews and hand-offs
  // ---------------------------------------------------------------------------
  const compiled = useCompiledFont(doc?.project || null);
  const originalFamily = useFontFace(doc?.original || null);
  const issues = useMemo(() => (doc ? checkProject(doc.project) : []), [doc?.project]); // eslint-disable-line react-hooks/exhaustive-deps
  const flagged = useMemo(() => [...new Set(issues.filter(i => i.severity === 'error').flatMap(i => i.glyphs || []))], [issues]);
  const edited = doc ? doc.project.glyphs.filter(g => g.edited).length : 0;
  const editedName = doc ? `${familyName(doc.project)} (edited)` : '';
  const handOff = async () => {
    const d = docRef.current;
    const buffer = await buildFontFile(d.project);
    return onAddFont({ buffer, fileName: `${defaultFileStem(d.project)}.ttf`, projectId: d.id, name: editedName });
  };
  const openInApp = async () => { try { await handOff(); toast.success(`${editedName} is open with your other fonts.`); } catch (err) { toast.error(`Could not open it: ${err?.message || err}`); } };
  const toTester = async () => { try { await handOff(); onTester?.(); } catch (err) { toast.error(`Could not open it: ${err?.message || err}`); } };
  const toCompare = async () => {
    try {
      const editedId = await handOff();
      onCompare?.({ editedId, originalBuffer: docRef.current.original, originalName: docRef.current.sourceName, sourceKey: docRef.current.sourceKey });
    } catch (err) { toast.error(`Could not compare: ${err?.message || err}`); }
  };
  /** Another open font as a project (for copying glyphs and the editor's background), read once. */
  const openSource = useCallback(async (fontId) => {
    const entry = fontList.find(f => String(f.id) === String(fontId));
    if (!entry) return null;
    if (!sourceCache.current.has(entry.id)) sourceCache.current.set(entry.id, openProject(entry.buffer, { parseCff }).catch(() => null));
    return sourceCache.current.get(entry.id);
  }, [fontList]);
  useEffect(() => {
    let live = true;
    if (!refId) { setRefProject(null); return undefined; }
    openSource(refId).then(p => { if (live) setRefProject(p); });
    return () => { live = false; };
  }, [refId, openSource]);
  const otherFonts = doc ? fontList.filter(f => f.projectId !== doc.id) : [];
  const editGlyph = (gid) => { setEditing(gid); setSelection(new Set([gid])); setMode('glyphs'); };
  const showGlyphs = (ids, label) => { setSelection(new Set()); setFilter({ type: 'issue', ids, label: label.length > 28 ? 'From a check' : label }); setMode('glyphs'); };

  // ---------------------------------------------------------------------------
  // Sidebar tabs
  // ---------------------------------------------------------------------------
  const sidebarPanel = !doc ? (
    <div className="px-4 py-6 text-center text-xs text-gray-500 dark:text-gray-400">Open a project to see its tools here.</div>
  ) : tab === 'glyph' ? (
    <GlyphPanel project={doc.project} selection={selection} apply={apply} onSelectAll={() => { setSelection(new Set(doc.project.glyphs.map((_, i) => i))); setMode('glyphs'); }} sources={otherFonts} openSource={openSource} onEdit={editGlyph} />
  ) : tab === 'export' ? (
    <ExportPanel doc={doc} onOpenInApp={openInApp} onCompare={toCompare} onTester={toTester} />
  ) : (
    <ProjectPanel doc={doc} projects={projects} onRename={(name) => setDoc(d => ({ ...d, name }))} onClose={closeProject} onRevert={revert} onOpenProject={(id) => openSaved(id)} onUndo={undo} onRedo={redo} onJump={jump} />
  );
  const inline = !(sidebarOpen && slot);

  return (
    <div className="pb-32 max-w-6xl mx-auto space-y-4 animate-fade-in">
      {slot && createPortal(<div key={`lab-${tab}-${doc?.id || 'none'}`}>{sidebarPanel}</div>, slot)}
      <ConfirmationModal isOpen={!!ask} title={ask?.title} message={ask?.message} confirmText={ask?.confirmText} isDangerous onConfirm={() => answer(true)} onCancel={() => answer(false)} />
      {!doc && screen === 'new' ? (
        <NewFont onCreated={openBuilt} onBack={() => setScreen('create')} fontList={fontList} openSource={openSource} />
      ) : !doc && screen === 'merge' ? (
        <MergeBuilder fontList={fontList} onOpenFonts={onOpenFonts} openSource={openSource} onBuilt={openBuilt} onBack={() => setScreen('create')} />
      ) : !doc && screen === 'variable' ? (
        <VariableBuilder fontList={fontList} onOpenFonts={onOpenFonts} openSource={openSource} onBuilt={(bytes, o) => openBuilt(bytes, { ...o, mode: 'axes' })} onBack={() => setScreen('create')} />
      ) : !doc && screen === 'batch' ? (
        <BatchBuilder fontList={fontList} openSource={openSource} onOpenFonts={onOpenFonts} onAddFont={onAddFont} onBack={() => setScreen(null)} />
      ) : !doc && screen === 'create' ? (
        <CreateHome onNew={() => setScreen('new')} onJoin={() => setScreen('merge')} onMakeVariable={() => setScreen('variable')} projects={projects} onOpenProject={(id) => { parked.current = null; openSaved(id); }} />
      ) : !doc ? (
        <LabHome fontList={fontList} activeFontId={activeFontId} projects={projects} onEditFont={(f) => editFont(f)} onOpenProject={(id) => openSaved(id)} onDeleteProject={removeProject} onOpenFonts={onOpenFonts} onOpenUfo={openUfo} onCreate={() => setScreen('create')} onBatch={() => setScreen('batch')} busy={busy} />
      ) : (
        <>
          <div className="flex items-center gap-2 flex-wrap">
            <Button variant="ghost" size="icon" onClick={closeProject} title="All projects" aria-label="All projects"><ChevronLeft size={18} /></Button>
            <div className="min-w-0 flex-1">
              <h2 className="text-base font-semibold text-gray-900 dark:text-white truncate flex items-center gap-2"><FlaskConical size={16} className="shrink-0 text-brand-600 dark:text-brand-400" /> {doc.name}</h2>
              <p className="text-[11px] text-gray-500 dark:text-gray-400 truncate">{plural(doc.project.glyphs.length, 'glyph')}{edited ? ` · ${edited.toLocaleString()} changed` : ''} · {saved ? 'Saved on this device' : 'Saving…'}{compiled.error ? ` · Preview failed: ${compiled.error}` : ''}</p>
            </div>
            <Button variant="ghost" size="icon" onClick={undo} disabled={!doc.past.length} title={`Undo${doc.past.length ? `: ${doc.past[doc.past.length - 1].label}` : ''} (${MOD_KEY}+Z)`} aria-label="Undo"><Undo2 size={17} /></Button>
            <Button variant="ghost" size="icon" onClick={redo} disabled={!doc.future.length} title={`Redo (${MOD_KEY}+Shift+Z)`} aria-label="Redo"><Redo2 size={17} /></Button>
            {inline && onShowSidebar && <Button variant="outline" size="sm" onClick={() => { setTab?.(mode === 'glyphs' ? 'glyph' : 'project'); onShowSidebar(); }} title="Project, glyph tools and download"><SlidersHorizontal size={15} /> Tools</Button>}
            <Button size="sm" onClick={() => { setTab?.('export'); onShowSidebar?.(); }} title="Download the font" aria-label="Download the font"><Download size={15} /> <span className="hidden sm:inline">Download</span></Button>
          </div>
          <div className="sticky -top-3 sm:-top-4 lg:-top-6 z-20 py-2 -my-2 bg-gray-50/90 dark:bg-gray-950/90 backdrop-blur-sm">
            <div role="tablist" aria-label="Font Lab views" onKeyDown={tabKeys} className="flex bg-gray-100 dark:bg-gray-800 p-0.5 rounded-lg">
              {MODES.filter(m => !m.variable || isVariable(doc.project)).map(({ value: v, label, icon, title }) => { const Icon = icon; return (
                <button key={v} type="button" role="tab" aria-selected={mode === v} tabIndex={mode === v ? 0 : -1} onClick={() => setMode(v)} title={title} className={cn('flex-1 min-w-0 rounded-md flex items-center justify-center gap-1.5 px-1 py-1.5 text-[11px] sm:text-xs font-medium transition-all', mode === v ? 'bg-white dark:bg-gray-700 shadow-sm text-brand-600 dark:text-brand-300' : 'text-gray-500 hover:text-gray-800 dark:hover:text-gray-200')}>
                  <Icon size={13} className="shrink-0 max-[420px]:hidden" /><span className="truncate">{label}</span>
                  {v === 'check' && issues.some(i => i.severity === 'error') && <span className="w-1.5 h-1.5 rounded-full bg-red-500 shrink-0" aria-hidden="true" />}{v === 'check' && issues.some(i => i.severity === 'error') && <span className="sr-only">, has problems</span>}
                </button>
              ); })}
            </div>
          </div>
          {mode === 'check' && <CheckMode project={doc.project} apply={apply} onShowGlyphs={showGlyphs} family={compiled.family} originalFamily={originalFamily} buffer={compiled.buffer} onEditGlyph={editGlyph} />}
          {mode === 'glyphs' && <GlyphsMode project={doc.project} apply={apply} selection={selection} setSelection={setSelection} flagged={flagged} filter={filter} setFilter={setFilter} edited={edited} onShowTools={() => { setTab?.('glyph'); onShowSidebar?.(); }} editing={editing} setEditing={editGlyph} closeEditor={() => setEditing(null)} refOptions={otherFonts.map((f, i, all) => ({ id: String(f.id), name: all.filter(o => o.name === f.name).length > 1 ? `${f.name} (${f.fileName})` : f.name }))} refId={refId} setRefId={setRefId} refProject={refProject} family={compiled.family} loadFont={openSource} />}
          {mode === 'metrics' && <MetricsMode project={doc.project} apply={apply} family={compiled.family} originalFamily={originalFamily} />}
          {mode === 'info' && <InfoMode project={doc.project} apply={apply} />}
          {mode === 'rules' && <RulesMode project={doc.project} apply={apply} family={compiled.family} buffer={compiled.buffer} onEditGlyph={(name) => { const gid = doc.project.glyphs.findIndex(g => g.name === name); if (gid >= 0) editGlyph(gid); }} />}
          {mode === 'marks' && <AnchorsMode project={doc.project} apply={apply} family={compiled.family} />}
          {mode === 'axes' && isVariable(doc.project) && <VariableMode project={doc.project} family={compiled.family} buffer={compiled.buffer} onOpenBuilt={openBuilt} onAddFonts={addFonts} />}
        </>
      )}
    </div>
  );
};

export default FontLab;
