import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Settings as SettingsIcon, LayoutPanelLeft, ShieldCheck, Grid3x3, Ruler, FileText, Undo2, Redo2, Download, ChevronLeft, Spline, Replace, Anchor, Search, PanelRight, X, AlertTriangle, CheckCircle2, Copy, Type, Repeat, ExternalLink, GitCompare, FolderOpen, PlusSquare, SquaresUnite, Layers3 } from 'lucide-react';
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
import ActionsDialog from '../editor/ActionsDialog';
import ScriptPanel from '../editor/ScriptPanel';
import CommandPalette from '../editor/CommandPalette';
import LabSettings from '../editor/LabSettings';
import MastersDialog from '../editor/MastersDialog';
import { useT } from './i18n';
import { getPref, setPref, usePref, KEYS_PREF, comboOf, keyIndex, BUILT_IN_WORKSPACES, WORKSPACES_PREF } from './labPrefs';
import TextView from '../editor/TextView';
import KerningPanel from '../editor/KerningPanel';
import GlyphProps from '../editor/GlyphProps';
import { resolveMetrics } from './engine/metricsExpr';
import { charOf, hex } from './labUtils';

// The editor's views (FontLab's Font window, Features, Font Info…), in the order work usually goes
const MODES = [
  { value: 'glyphs', label: 'Glyphs', icon: Grid3x3, title: 'Every glyph: pick, add, import', keys: 'Alt+1' },
  { value: 'text', label: 'Draw', icon: Type, title: 'Draw and space glyphs inside a line of text', keys: 'Alt+2' },
  { value: 'rules', label: 'Features', icon: Replace, title: 'Ligatures, conjuncts, substitutions and kerning', keys: 'Alt+3' },
  { value: 'marks', label: 'Marks', icon: Anchor, title: 'Where vowel signs, chandrabindu and hasanta sit on each letter', keys: 'Alt+4' },
  { value: 'metrics', label: 'Line spacing', icon: Ruler, title: 'Ascender, descender, line gap and clipping limits', keys: 'Alt+5' },
  { value: 'info', label: 'Font info', icon: FileText, title: 'Names, style and licence', keys: 'Alt+6' },
  { value: 'axes', label: 'Axes', icon: Spline, title: 'Variable axes, named styles and static fonts', variable: true, keys: 'Alt+8' },
  { value: 'check', label: 'Problems', icon: ShieldCheck, title: 'Problems in the font and how to fix them', keys: 'Alt+7' },
];
const INSPECTOR_TABS = [{ value: 'glyph', label: 'Glyph' }, { value: 'kerning', label: 'Kerning' }, { value: 'project', label: 'Project' }, { value: 'export', label: 'Download' }];
const HISTORY_LIMIT = 100;
const parseCff = (buf) => opentype.parse(buf);
const sourceKeyOf = (f) => `${f.fileName}|${f.fileSize}|${f.sourceFormat || ''}`;

/**
 * The Font Lab page (/lab): edit a font as a project. Its Project, Glyph and Export tabs go
 * into the sidebar (`slot`), like the Compare page's.
 */
const FontLab = ({ fontList, activeFontId = null, onOpenFonts, onAddFont, onCompare, onTester, request, onRequestDone, onScreenChange }) => {
  const tx = useT();
  useEffect(() => { document.documentElement.lang = tx.lang === 'bn' ? 'bn' : 'en'; }, [tx.lang]);
  const [projects, setProjects] = useState([]);
  // coming back to the Lab: the project that was open, where it was left
  const [resumed] = useState(() => takeLabSession());
  const [doc, setDoc] = useState(resumed?.doc || null);
  const [mode, setMode] = useState(resumed?.mode || 'glyphs');
  const [inspTab, setInspTab] = useState('glyph');
  const [inspOpen, setInspOpen] = useState(() => typeof window === 'undefined' || window.innerWidth >= 1024);
  const [palette, setPalette] = useState(false);
  const [actionsOpen, setActionsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [mastersOpen, setMastersOpen] = useState(false);
  const [keyMap] = usePref(KEYS_PREF, {});
  const [ownWorkspaces] = usePref(WORKSPACES_PREF, []);
  const [scriptOpen, setScriptOpen] = useState(false);
  const [checksOff, setChecksOffState] = useState(() => { try { const v = JSON.parse(localStorage.getItem('gsx.lab.checksOff') || '[]'); return Array.isArray(v) && v.length ? new Set(v) : null; } catch { return null; } });
  const setChecksOff = (set) => { const next = set?.size ? set : null; setChecksOffState(next); try { localStorage.setItem('gsx.lab.checksOff', JSON.stringify(next ? [...next] : [])); } catch { /* private mode */ } };
  const lastCommand = useRef(null);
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
  const begin = (d, firstMode = 'glyphs') => { setDoc(d); setSelection(new Set()); setFilter({ type: 'all' }); setMode(firstMode); setEditing(null); setInspTab('glyph'); if (d.project.design?.notes?.startsWith('!!!')) toast(d.project.design.notes.replace(/^!!!\s*/, ''), { icon: '📌', duration: 8000 }); };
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
      begin(d, firstMode || 'glyphs');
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
      begin({ id: rec.id, name: rec.name, sourceName: rec.sourceName, sourceKey: rec.sourceKey, createdAt: rec.createdAt, original: rec.original || null, project, past: [], future: [] }, firstMode || 'glyphs');
      if (glyphs?.length) setSelection(new Set(glyphs));
    } catch (err) { toast.error(`Could not open the project: ${err?.message || err}`); }
    finally { setBusy(false); }
  };
  /** A font the Lab made (a variable font, a smaller one) opens as a new project. */
  const openBuilt = async (bytes, { name, sourceName = '', mode: firstMode = 'glyphs', glyphs = null } = {}) => {
    if (docRef.current) await save(docRef.current);
    const buffer = bytes instanceof ArrayBuffer ? bytes : bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    const project = await openProject(buffer, { parseCff });
    const d = { id: newProjectId(), name: name || `${familyName(project)} ${styleName(project)}`, sourceName, sourceKey: '', createdAt: Date.now(), original: buffer.slice(0), project, past: [], future: [] };
    setScreen(null);
    begin(d, glyphs?.length ? 'glyphs' : firstMode === 'axes' && !isVariable(project) ? 'glyphs' : firstMode);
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
      // Glyphs whose spacing follows another glyph move with it (FontLab's metric links)
      try { if (next.glyphs.some(g => g.meta?.metrics)) next = resolveMetrics(next).project; } catch (err) { console.error(err); }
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
  const issues = useMemo(() => (doc ? checkProject(doc.project, { off: checksOff }) : []), [doc?.project, checksOff]); // eslint-disable-line react-hooks/exhaustive-deps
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
  const editGlyph = (gid) => { if (gid === undefined || gid === null) return; setEditing(gid); setSelection(new Set([gid])); setMode('text'); };
  const showGlyphs = (ids, label) => { setSelection(new Set()); setFilter({ type: 'issue', ids, label: label.length > 28 ? 'From a check' : label }); setMode('glyphs'); };

  // ---------------------------------------------------------------------------
  // Commands (Ctrl+K palette, Repeat with Ctrl+Shift+R)
  // ---------------------------------------------------------------------------
  const download = async (format) => {
    const d = docRef.current;
    try {
      const buffer = await buildFontFile(d.project, { format });
      const { saveAs } = await import('file-saver');
      saveAs(new Blob([buffer], { type: `font/${format}` }), `${defaultFileStem(d.project)}.${format}`);
    } catch (err) { toast.error(`Could not build the font: ${err?.message || err}`); }
  };
  const showInspector = (t) => { if (t) setInspTab(t); setInspOpen(true); };
  const openWorkspace = (w) => {
    ['layout', 'caption', 'featuresTab'].forEach(k => { if (w[k]) setPref(`gsx.lab.${k}`, w[k]); });
    if (w.mode && (w.mode !== 'axes' || isVariable(docRef.current.project))) { setMode(w.mode); if (w.mode === 'text' && editing === null && selection.size) setEditing([...selection][0]); }
    if (w.inspTab) setInspTab(w.inspTab);
    if (typeof w.inspOpen === 'boolean') setInspOpen(w.inspOpen);
  };
  const workspaceNow = () => ({ mode, inspOpen, inspTab, featuresTab: getPref('gsx.lab.featuresTab', 'rules') });
  const commands = useMemo(() => {
    if (!doc) return [];
    const list = [];
    const views = MODES.filter(m => !m.variable || isVariable(doc.project));
    views.forEach(m => list.push({ id: `view-${m.value}`, group: 'Go to', label: `${tx(m.label)}: ${tx(m.title)}`, keys: m.keys, icon: m.icon, run: () => setMode(m.value) }));
    const sel = [...selection].filter(i => doc.project.glyphs[i]);
    list.push(
      { id: 'undo', group: 'Edit', label: 'Undo', keys: `${MOD_KEY}+Z`, icon: Undo2, run: undo, disabled: doc.past.length ? '' : 'Nothing to undo yet' },
      { id: 'redo', group: 'Edit', label: 'Redo', keys: `${MOD_KEY}+Shift+Z`, icon: Redo2, run: redo, disabled: doc.future.length ? '' : 'Nothing to redo' },
      { id: 'select-all', group: 'Select', label: 'Select every glyph', keys: `${MOD_KEY}+A`, run: () => { setSelection(new Set(doc.project.glyphs.map((_, i) => i).filter(i => !doc.project.glyphs[i].removed))); setMode('glyphs'); setEditing(null); } },
      { id: 'select-none', group: 'Select', label: 'Deselect all', keys: 'Esc', run: () => setSelection(new Set()), disabled: sel.length ? '' : 'Nothing is selected' },
      { id: 'select-changed', group: 'Select', label: 'Show changed glyphs', run: () => { setFilter({ type: 'edited' }); setMode('glyphs'); setEditing(null); } },
      { id: 'select-problems', group: 'Select', label: 'Show glyphs with problems', run: () => showGlyphs(flagged, 'Have problems'), disabled: flagged.length ? '' : 'No glyph has a problem' },
      { id: 'edit-glyph', group: 'Glyph', label: 'Draw the selected glyph', keys: 'Enter', icon: Type, run: () => editGlyph(sel[0]), disabled: sel.length === 1 ? '' : 'Select one glyph first' },
      { id: 'inspector', group: 'View', label: inspOpen ? 'Hide the inspector' : 'Show the inspector', keys: `${MOD_KEY}+I`, icon: PanelRight, run: () => setInspOpen(o => !o) },
      { id: 'settings', group: 'View', label: 'Settings: shortcuts, workspaces, drawing and checks', keys: `${MOD_KEY}+,`, icon: SettingsIcon, run: () => setSettingsOpen(true) },
      ...[...BUILT_IN_WORKSPACES, ...(Array.isArray(ownWorkspaces) ? ownWorkspaces : [])].map(w => ({ id: `ws-${w.name}`, group: 'Workspace', label: `${tx('Workspace')}: ${tx(w.name)}`, icon: LayoutPanelLeft, run: () => openWorkspace(w) })),
      { id: 'masters', group: 'Glyphs', label: 'Masters: draw Regular and Bold in one project, build a variable font', icon: Layers3, run: () => setMastersOpen(true) },
      { id: 'actions', group: 'Glyphs', label: 'Actions: bolder, outline, shadow, round corners, clean up…', run: () => setActionsOpen(true) },
      { id: 'script', group: 'Glyphs', label: 'Run a script (JavaScript)…', run: () => setScriptOpen(true) },
      { id: 'insp-kerning', group: 'Kerning', label: 'Kerning pairs made in this project', run: () => showInspector('kerning') },
      { id: 'insp-project', group: 'Project', label: 'Project: history, versions and other projects', run: () => showInspector('project') },
      { id: 'dl-ttf', group: 'Download', label: 'Download as TTF', icon: Download, run: () => download('ttf') },
      { id: 'dl-woff2', group: 'Download', label: 'Download as WOFF2 (for the web)', icon: Download, run: () => download('woff2') },
      { id: 'dl-options', group: 'Download', label: 'Download options: formats, hinting, UFO', icon: Download, run: () => showInspector('export') },
      { id: 'open-app', group: 'Test', label: 'Open the edited font with your other fonts', icon: ExternalLink, run: openInApp },
      { id: 'tester', group: 'Test', label: 'Try the edited font in the Type Tester', icon: Type, run: toTester },
      { id: 'compare', group: 'Test', label: 'Compare with the original font', icon: GitCompare, run: toCompare, disabled: doc.original ? '' : 'This project has no original font' },
      { id: 'revert', group: 'Project', label: 'Start over from the original', run: revert, disabled: doc.original ? '' : 'This project has no original font' },
      { id: 'projects', group: 'Project', label: 'All projects', icon: FolderOpen, run: closeProject },
      { id: 'new-font', group: 'Create', label: 'Start a new font', icon: PlusSquare, run: async () => { await closeProject(); setScreen('new'); } },
      { id: 'join', group: 'Create', label: 'Join two fonts (such as Bangla and English)', icon: SquaresUnite, run: async () => { await closeProject(); setScreen('merge'); } },
      { id: 'variable', group: 'Create', label: 'Make a variable font from static styles', icon: Layers3, run: async () => { await closeProject(); setScreen('variable'); } },
      { id: 'copy-names', group: 'Glyph', label: 'Copy the names of the selected glyphs', icon: Copy, run: () => navigator.clipboard?.writeText(sel.map(i => doc.project.glyphs[i].name).join(' ')).then(() => toast.success('Names copied.')), disabled: sel.length ? '' : 'Select glyphs first' },
      { id: 'copy-text', group: 'Glyph', label: 'Copy the characters of the selected glyphs', icon: Copy, run: () => navigator.clipboard?.writeText(sel.map(i => charOf(doc.project.glyphs[i])).join('')).then(() => toast.success('Characters copied.')), disabled: sel.some(i => doc.project.glyphs[i].unicodes.length) ? '' : 'Select glyphs with code points first' },
    );
    const custom = keyMap || {};
    return list.map(c => ({ ...c, label: tx(c.label), group: tx(c.group), disabled: c.disabled ? tx(c.disabled) : c.disabled, keys: custom[c.id] || c.keys, run: () => { lastCommand.current = c.id; c.run(); } }));
  }, [doc, selection, inspOpen, flagged, keyMap, ownWorkspaces, tx.lang]); // eslint-disable-line react-hooks/exhaustive-deps
  const commandsRef = useRef(commands);
  commandsRef.current = commands;
  useEffect(() => {
    const onKey = (e) => {
      if (!docRef.current) return;
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      if (mod && key === 'k') { e.preventDefault(); setPalette(true); return; }
      const t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      if (mod && e.shiftKey && key === 'r') {
        e.preventDefault();
        const c = commandsRef.current.find(x => x.id === lastCommand.current);
        if (c && !c.disabled) c.run(); else toast('Nothing to repeat yet.');
        return;
      }
      if (mod && key === 'i') { e.preventDefault(); setInspOpen(o => !o); return; }
      if (mod && key === ',') { e.preventDefault(); setSettingsOpen(true); return; }
      const combo = comboOf(e);
      const own = combo && keyIndex(getPref(KEYS_PREF, {})).get(combo);
      if (own) {
        const c = commandsRef.current.find(x => x.id === own);
        if (c) { e.preventDefault(); if (c.disabled) toast(c.disabled); else c.run(); return; }
      }
      if (e.altKey && !mod && /^[1-8]$/.test(e.key)) {
        const m = MODES.find(x => x.keys === `Alt+${e.key}` && (!x.variable || isVariable(docRef.current.project)));
        if (m) { e.preventDefault(); setMode(m.value); }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // ---------------------------------------------------------------------------
  // Inspector
  // ---------------------------------------------------------------------------
  const selIds = doc ? [...selection].filter(i => doc.project.glyphs[i] && !doc.project.glyphs[i].removed) : [];
  const focusGid = mode === 'text' && editing !== null && doc?.project.glyphs[editing] ? editing : selIds.length === 1 ? selIds[0] : null;
  const inspectorBody = !doc ? null : inspTab === 'glyph' ? (
    <div>
      {focusGid !== null && (
        <div className="px-4 py-3 border-b border-gray-100 dark:border-gray-800/80">
          <GlyphProps key={focusGid} project={doc.project} gid={focusGid} apply={apply} checksOff={checksOff} />
        </div>
      )}
      <GlyphPanel project={doc.project} selection={selection} apply={apply} onSelectAll={() => { setSelection(new Set(doc.project.glyphs.map((_, i) => i))); setMode('glyphs'); }} sources={otherFonts} openSource={openSource} onEdit={editGlyph} />
    </div>
  ) : inspTab === 'kerning' ? (
    <KerningPanel project={doc.project} apply={apply} />
  ) : inspTab === 'export' ? (
    <ExportPanel doc={doc} onOpenInApp={openInApp} onCompare={toCompare} onTester={toTester} onShowProblems={() => { setEditing(null); setMode('check'); }} />
  ) : (
    <ProjectPanel doc={doc} projects={projects} onRename={(name) => setDoc(d => ({ ...d, name }))} onClose={closeProject} onRevert={revert} onOpenProject={(id) => openSaved(id)} onUndo={undo} onRedo={redo} onJump={jump} />
  );
  const errors = issues.filter(i => i.severity === 'error').length;
  const warnings = issues.length - errors;
  const views = doc ? MODES.filter(m => !m.variable || isVariable(doc.project)) : [];
  const focusG = focusGid !== null ? doc.project.glyphs[focusGid] : null;

  if (!doc) {
    return (
      <div className="pb-32 max-w-6xl mx-auto space-y-4 animate-fade-in">
        <ConfirmationModal isOpen={!!ask} title={ask?.title} message={ask?.message} confirmText={ask?.confirmText} isDangerous onConfirm={() => answer(true)} onCancel={() => answer(false)} />
        {screen === 'new' ? (
          <NewFont onCreated={openBuilt} onBack={() => setScreen('create')} fontList={fontList} openSource={openSource} />
        ) : screen === 'merge' ? (
          <MergeBuilder fontList={fontList} onOpenFonts={onOpenFonts} openSource={openSource} onBuilt={openBuilt} onBack={() => setScreen('create')} />
        ) : screen === 'variable' ? (
          <VariableBuilder fontList={fontList} onOpenFonts={onOpenFonts} openSource={openSource} onBuilt={(bytes, o) => openBuilt(bytes, { ...o, mode: 'axes' })} onBack={() => setScreen('create')} />
        ) : screen === 'batch' ? (
          <BatchBuilder fontList={fontList} openSource={openSource} onOpenFonts={onOpenFonts} onAddFont={onAddFont} onBack={() => setScreen(null)} />
        ) : screen === 'create' ? (
          <CreateHome onNew={() => setScreen('new')} onJoin={() => setScreen('merge')} onMakeVariable={() => setScreen('variable')} projects={projects} onOpenProject={(id) => { parked.current = null; openSaved(id); }} />
        ) : (
          <LabHome fontList={fontList} activeFontId={activeFontId} projects={projects} onEditFont={(f) => editFont(f)} onOpenProject={(id) => openSaved(id)} onDeleteProject={removeProject} onOpenFonts={onOpenFonts} onOpenUfo={openUfo} onCreate={() => setScreen('create')} onBatch={() => setScreen('batch')} busy={busy} />
        )}
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col min-h-0 animate-fade-in">
      <ConfirmationModal isOpen={!!ask} title={ask?.title} message={ask?.message} confirmText={ask?.confirmText} isDangerous onConfirm={() => answer(true)} onCancel={() => answer(false)} />
      {scriptOpen && <ScriptPanel project={doc.project} apply={apply} selection={selection} onClose={() => setScriptOpen(false)} />}
      {mastersOpen && <MastersDialog project={doc.project} apply={apply} fonts={otherFonts.map(f => ({ id: String(f.id), name: f.name || f.fileName }))} openSource={openSource} onBuilt={async (bytes, o) => { await openBuilt(bytes, o); }} onClose={() => setMastersOpen(false)} />}
      {settingsOpen && <LabSettings commands={commands.filter(c => !c.id.startsWith('ws-'))} current={workspaceNow} onWorkspace={openWorkspace} checksOff={checksOff} setChecksOff={setChecksOff} onClose={() => setSettingsOpen(false)} />}
      {actionsOpen && <ActionsDialog project={doc.project} apply={apply} selection={selection} onClose={() => setActionsOpen(false)} />}
      <CommandPalette open={palette} onClose={() => setPalette(false)} commands={commands} glyphs={doc.project.glyphs} onGlyph={(gid) => editGlyph(gid)} />

      {/* Title row: the project, its views, search, undo, inspector, download */}
      <div className="shrink-0 border-b border-gray-200 dark:border-gray-800 bg-white/70 dark:bg-gray-900/50 px-2 sm:px-3 py-1.5 flex items-center gap-1.5 flex-wrap">
        <Button variant="ghost" size="icon" onClick={closeProject} title="All projects" aria-label="All projects"><ChevronLeft size={18} /></Button>
        <div className="min-w-0 max-w-[14rem] mr-1">
          <h2 className="text-sm font-semibold text-gray-900 dark:text-white truncate" title={doc.name}>{doc.name}</h2>
          <p className="text-[10px] text-gray-500 dark:text-gray-400 truncate">{saved ? tx('Saved on this device') : tx('Saving…')}{compiled.error ? ' · preview failed' : ''}</p>
        </div>
        <div role="tablist" aria-label="Editor views" onKeyDown={tabKeys} className="order-last basis-full md:order-none md:basis-auto md:flex-1 min-w-0 flex gap-0.5 overflow-x-auto no-scrollbar">
          {views.map(({ value: v, label, icon, title, keys }) => { const Icon = icon; return (
            <button key={v} type="button" role="tab" aria-selected={mode === v} tabIndex={mode === v ? 0 : -1} onClick={() => setMode(v)} title={`${tx(title)} (${keys})`}
              className={cn('shrink-0 rounded-lg flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium transition-colors', mode === v ? 'bg-brand-50 text-brand-700 dark:bg-brand-900/40 dark:text-brand-200' : 'text-gray-500 hover:text-gray-800 hover:bg-gray-100 dark:text-gray-400 dark:hover:text-gray-200 dark:hover:bg-gray-800')}>
              <Icon size={13} className="shrink-0" /><span>{tx(label)}</span>
              {v === 'check' && errors > 0 && <span className="min-w-[1.1rem] h-4 px-1 rounded-full bg-red-500 text-white text-[10px] leading-4 text-center tabular-nums">{errors}</span>}
            </button>
          ); })}
        </div>
        <div className="ml-auto flex items-center gap-1">
          <button type="button" onClick={() => setPalette(true)} className="hidden sm:flex items-center gap-2 h-8 pl-2.5 pr-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-xs text-gray-500 dark:text-gray-400 hover:border-brand-300 dark:hover:border-brand-700" title="Find any command or glyph">
            <Search size={14} /> <span className="hidden lg:inline">{tx('Commands and glyphs')}</span> <kbd className="text-[10px] border border-gray-200 dark:border-gray-700 rounded px-1">{MOD_KEY}+K</kbd>
          </button>
          <Button variant="ghost" size="icon" className="sm:hidden" onClick={() => setPalette(true)} aria-label={tx('Find a command or glyph')}><Search size={17} /></Button>
          <Button variant="ghost" size="icon" onClick={undo} disabled={!doc.past.length} title={`Undo${doc.past.length ? `: ${doc.past[doc.past.length - 1].label}` : ''} (${MOD_KEY}+Z)`} aria-label="Undo"><Undo2 size={17} /></Button>
          <Button variant="ghost" size="icon" onClick={redo} disabled={!doc.future.length} title={`Redo (${MOD_KEY}+Shift+Z)`} aria-label="Redo"><Redo2 size={17} /></Button>
          <Button variant="ghost" size="icon" onClick={() => setSettingsOpen(true)} title={`Settings: shortcuts, workspaces, drawing and checks (${MOD_KEY}+,)`} aria-label={tx('Settings')}><SettingsIcon size={17} /></Button>
          <Button variant={inspOpen ? 'secondary' : 'ghost'} size="icon" onClick={() => setInspOpen(o => !o)} aria-pressed={inspOpen} title={`Inspector: the selected glyph, the project and downloads (${MOD_KEY}+I)`} aria-label="Inspector"><PanelRight size={17} /></Button>
          <Button size="sm" onClick={() => showInspector('export')} title="Download the font" aria-label="Download the font"><Download size={15} /> <span className="hidden sm:inline">{tx('Download')}</span></Button>
        </div>
      </div>

      <div className="flex-1 min-h-0 flex relative">
        <div className="flex-1 min-w-0 overflow-y-auto custom-scrollbar p-3 sm:p-4 lg:p-5">
          <div className="max-w-6xl mx-auto pb-24">
            {mode === 'check' && <CheckMode project={doc.project} apply={apply} checksOff={checksOff} setChecksOff={setChecksOff} onShowGlyphs={showGlyphs} family={compiled.family} originalFamily={originalFamily} buffer={compiled.buffer} onEditGlyph={editGlyph} />}
            {mode === 'text' && <TextView project={doc.project} apply={apply} checksOff={checksOff} buffer={compiled.buffer} current={editing} setCurrent={(gid) => { setEditing(gid); setSelection(new Set([gid])); }} refProject={refProject} refOptions={otherFonts.map((f, i, all) => ({ id: String(f.id), name: all.filter(o => o.name === f.name).length > 1 ? `${f.name} (${f.fileName})` : f.name }))} refId={refId} setRefId={setRefId} family={compiled.family} loadFont={openSource} />}
            {mode === 'glyphs' && <GlyphsMode project={doc.project} apply={apply} selection={selection} setSelection={setSelection} flagged={flagged} filter={filter} setFilter={setFilter} edited={edited} onShowTools={() => showInspector('glyph')} onActions={() => setActionsOpen(true)} editing={null} setEditing={editGlyph} closeEditor={() => setEditing(null)} refOptions={otherFonts.map((f, i, all) => ({ id: String(f.id), name: all.filter(o => o.name === f.name).length > 1 ? `${f.name} (${f.fileName})` : f.name }))} refId={refId} setRefId={setRefId} refProject={refProject} family={compiled.family} loadFont={openSource} />}
            {mode === 'metrics' && <MetricsMode project={doc.project} apply={apply} family={compiled.family} originalFamily={originalFamily} />}
            {mode === 'info' && <InfoMode project={doc.project} apply={apply} onMasters={() => setMastersOpen(true)} />}
            {mode === 'rules' && <RulesMode project={doc.project} apply={apply} family={compiled.family} buffer={compiled.buffer} onEditGid={editGlyph} onEditGlyph={(name) => { const gid = doc.project.glyphs.findIndex(g => g.name === name); if (gid >= 0) editGlyph(gid); }} />}
            {mode === 'marks' && <AnchorsMode project={doc.project} apply={apply} family={compiled.family} />}
            {mode === 'axes' && isVariable(doc.project) && <VariableMode project={doc.project} family={compiled.family} buffer={compiled.buffer} onOpenBuilt={openBuilt} onAddFonts={addFonts} />}
          </div>
        </div>

        {/* Inspector: docked on wide screens, a sheet over the canvas on narrow ones */}
        {inspOpen && <div className="lg:hidden absolute inset-0 z-20 bg-gray-950/30" onClick={() => setInspOpen(false)} aria-hidden="true" />}
        {inspOpen && (
          <aside aria-label="Inspector" className="absolute lg:static right-0 top-0 bottom-0 z-30 w-[min(22rem,92vw)] lg:w-[20rem] xl:w-[22rem] shrink-0 flex flex-col border-l border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 shadow-xl lg:shadow-none">
            <div className="shrink-0 flex items-center gap-1 px-2 py-1.5 border-b border-gray-100 dark:border-gray-800">
              <div role="tablist" aria-label="Inspector" onKeyDown={tabKeys} className="flex-1 flex bg-gray-100 dark:bg-gray-800 p-0.5 rounded-lg">
                {INSPECTOR_TABS.map(t => (
                  <button key={t.value} type="button" role="tab" aria-selected={inspTab === t.value} tabIndex={inspTab === t.value ? 0 : -1} onClick={() => setInspTab(t.value)} className={cn('flex-1 rounded-md px-2 py-1 text-xs font-medium', inspTab === t.value ? 'bg-white dark:bg-gray-700 shadow-sm text-brand-600 dark:text-brand-300' : 'text-gray-500 hover:text-gray-800 dark:hover:text-gray-200')}>{tx(t.label)}</button>
                ))}
              </div>
              <Button variant="ghost" size="icon" onClick={() => setInspOpen(false)} aria-label="Hide the inspector" title={`Hide (${MOD_KEY}+I)`}><X size={16} /></Button>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar" key={`${inspTab}-${doc.id}`}>{inspectorBody}</div>
          </aside>
        )}
      </div>

      {/* Status bar */}
      <div className="shrink-0 h-7 px-3 border-t border-gray-200 dark:border-gray-800 bg-white/70 dark:bg-gray-900/50 flex items-center gap-3 text-[11px] text-gray-500 dark:text-gray-400 tabular-nums overflow-hidden">
        <span className="shrink-0">{plural(doc.project.glyphs.filter(g => !g.removed).length, 'glyph')}</span>
        {edited > 0 && <span className="shrink-0 hidden sm:inline">{edited.toLocaleString()} changed</span>}
        {selIds.length > 1 && <span className="shrink-0 text-brand-600 dark:text-brand-400">{selIds.length.toLocaleString()} selected</span>}
        {focusG && <span className="min-w-0 truncate"><span className="text-gray-800 dark:text-gray-200">{charOf(focusG) || focusG.name}</span> {focusG.name}{focusG.unicodes.length ? ` · ${focusG.unicodes.map(hex).join(' ')}` : ''} · width {focusG.advance}</span>}
        <button type="button" onClick={() => { setEditing(null); setMode('check'); }} className={cn('ml-auto shrink-0 flex items-center gap-1 hover:underline', errors ? 'text-red-600 dark:text-red-400' : warnings ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400')} title="Open the list of problems">
          {errors || warnings ? <AlertTriangle size={12} /> : <CheckCircle2 size={12} />}
          {errors || warnings ? `${errors ? plural(errors, 'problem') : ''}${errors && warnings ? ', ' : ''}${warnings ? plural(warnings, 'note') : ''}` : 'No problems'}
        </button>
        <span className="shrink-0 hidden md:flex items-center gap-1" title={`Repeat the last command (${MOD_KEY}+Shift+R)`}><Repeat size={11} /> {MOD_KEY}+K</span>
      </div>
    </div>
  );
};

export default FontLab;
