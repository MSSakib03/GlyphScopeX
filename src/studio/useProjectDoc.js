// The open project in the Studio: opening, saving on the device, changes with undo and a
// history of named steps. Every change is a pure function of the project (engine/edits.js and
// friends); `apply` records it as one step.

import { followLive } from '../fontlab/engine/live';
import { useCallback, useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import * as opentype from 'opentype.js';
import { openProject, compileProject, familyName, styleName, newProjectId } from '../fontlab/engine/project';
import { followConjuncts } from '../fontlab/engine/conjunctBuilder';
import { followBuilt } from '../fontlab/engine/families';
import { followMarks } from '../fontlab/engine/anchors';
import { followMetrics } from '../fontlab/engine/metricsExpr';
import { listProjects, loadProject, saveProject, deleteProject, renameProject, keepLabSession, takeLabSession } from '../fontlab/projectStore';

export const HISTORY_LIMIT = 200;
export const parseCff = (buf) => opentype.parse(buf);
export const sourceKeyOf = (f) => `${f.fileName}|${f.fileSize}|${f.sourceFormat || ''}`;
/** Waiting for a pause before saving: longer for a font that takes long to write, but never past half a minute of unsaved work. */
export const saveWait = (tookMs, dirtyMs) => Math.max(0, Math.min(10000, Math.max(1200, tookMs * 8), 30000 - dirtyMs));
const whenIdle = (fn) => { if (typeof requestIdleCallback !== 'function') { fn(); return () => {}; } const id = requestIdleCallback(fn, { timeout: 2000 }); return () => cancelIdleCallback(id); };
const RETRY_MS = 15000;
const isDesktopApp = () => /Electron/i.test(navigator.userAgent);
const projectName = (project) => `${familyName(project)} ${styleName(project)}`.replace(/ Regular$/, '');

// ---------------------------------------------------------------------------
// The steps of a document (plain functions, so they can be tested)
// ---------------------------------------------------------------------------
const selOf = (step) => (step.sel ? { ...step.sel } : null);
/** The document after a change made by `fn` that gave `next`. */
export const withStep = (d, next, fn, label, { record = true, merge = false, sel = null, now = Date.now() } = {}) => {
  if (!record) {
    const also = (e) => { try { return { ...e, project: fn(e.project) || e.project }; } catch { return e; } };
    return { ...d, project: next, past: d.past.map(also), future: d.future.map(also) };
  }
  // a slider being moved on one glyph is one step, not fifty
  const last = d.past[d.past.length - 1];
  if (merge && last?.label === label && last.sel?.current === sel?.current && !d.future.length && now - last.at < 1500) return { ...d, project: next, past: [...d.past.slice(0, -1), { ...last, at: now }] };
  const step = { project: d.project, label, at: now, sel };
  return { ...d, project: next, past: [...d.past.slice(-(HISTORY_LIMIT - 1)), step], future: [] };
};
export const undoStep = (d) => {
  if (!d.past.length) return d;
  const last = d.past[d.past.length - 1];
  return { ...d, project: last.project, restore: selOf(last), past: d.past.slice(0, -1), future: [{ ...last, project: d.project }, ...d.future] };
};
export const redoStep = (d) => {
  if (!d.future.length) return d;
  const next = d.future[0];
  return { ...d, project: next.project, restore: selOf(next), past: [...d.past, { ...next, project: d.project }], future: d.future.slice(1) };
};
export const jumpTo = (d, i) => {
  if (i < 0 || i >= d.past.length) return d;
  const n = d.past.length;
  const future = d.past.slice(i).map((e, k) => ({ ...e, project: i + k + 1 < n ? d.past[i + k + 1].project : d.project }));
  return { ...d, project: d.past[i].project, restore: selOf(d.past[i]), past: d.past.slice(0, i), future: [...future, ...d.future] };
};

/**
 * @returns the open document (`doc`: { id, name, project, past, future, … }) and what can be done with it.
 * `past` and `future` hold { project, label, at, sel } so undo brings back the selection too.
 * `base` is the date of the record it was read from; `key` stays the same when a copy gets a new id.
 */
export default function useProjectDoc() {
  // coming back to the Studio from another part of the app: the project that was open, with its
  // history and the editor's own state (tabs, zoom…) in `ui`
  const [resumed] = useState(() => takeLabSession());
  const [doc, setDoc] = useState(() => resumed?.doc || null);
  const uiRef = useRef(resumed?.ui || null);
  const resumedUi = useRef(resumed?.ui || null); // for the project it was kept with, not for the next one
  const [projects, setProjects] = useState([]);
  const listed = useRef(null); const list = useRef([]); // the list being read (a promise), and as it is now
  const showList = useCallback((next) => { list.current = next; setProjects(next); return next; }, []);
  const [saved, setSaved] = useState(true);
  const [saveError, setSaveError] = useState(null); // { message, at }: the last save failed
  const [leaving, setLeaving] = useState(null); // { doc, message, answer(go) }: the project can't be saved and something else is to open
  const [busy, setBusy] = useState(false);
  // The project as it is this moment. Every change goes through `put`, so two changes made before
  // the page draws again both count.
  const docRef = useRef(doc);
  const put = useCallback((d) => { docRef.current = d; setDoc(d); }, []);
  const change = useCallback((fn) => { const d = docRef.current; const next = d && fn(d); if (!next || next === d) return false; put(next); return true; }, [put]);
  // the selection to record with the next step (set by the editor)
  const selectionRef = useRef(null);

  const refreshList = useCallback(() => { listed.current = listProjects().catch(() => []).then(showList); return listed.current; }, [showList]);
  useEffect(() => { refreshList(); }, [refreshList]);

  // ---------------------------------------------------------------------------
  // Saving on the device: a moment after each change, and when the Studio closes
  // ---------------------------------------------------------------------------
  const kept = useRef(resumed?.kept?.current || null); // { id, project, name } as last written
  const tookMs = useRef(0); const dirtyAt = useRef(0); const failed = useRef(null); const letGo = useRef(null); const writing = useRef(0); const asking = useRef(false);
  const isDirty = useCallback((d) => !!d && letGo.current !== d.project && !(kept.current && kept.current.id === d.id && kept.current.project === d.project && kept.current.name === d.name), []);
  /** Write the project if it changed. True when what `d` holds is safely on the device. */
  const save = useCallback(async (d) => {
    if (!isDirty(d)) return true;
    writing.current++;
    try {
      const began = performance.now();
      const bytes = compileProject(d.project, { forStorage: true });
      tookMs.current = performance.now() - began;
      let rec = { id: d.id, name: d.name, family: familyName(d.project), style: styleName(d.project), sourceName: d.sourceName, sourceKey: d.sourceKey, createdAt: d.createdAt, bytes, original: d.original, glyphCount: d.project.glyphs.filter(g => !g.removed).length };
      let meta;
      try { meta = await saveProject(rec, { base: d.base || 0 }); } catch (err) {
        if (err?.code !== 'clash') throw err;
        // open in two tabs: both versions are kept, this one goes on under a name of its own
        rec = { ...rec, id: newProjectId(), name: `${d.name} (second tab)`, createdAt: Date.now() };
        meta = await saveProject(rec);
        change(cur => (cur.id === d.id ? { ...cur, id: rec.id, name: rec.name, createdAt: rec.createdAt, key: cur.key || cur.id } : cur));
        toast(`“${d.name}” was changed in another tab. Your work here goes on as “${rec.name}”; the other version is kept too.`, { id: 'studio-clash', duration: 10000 });
      }
      const now = docRef.current;
      if (!now || now.id === meta.id) kept.current = { id: meta.id, project: d.project, name: meta.name };
      if (now && now.id === meta.id && !isDirty(now)) { dirtyAt.current = 0; setSaved(true); }
      failed.current = null; setSaveError(null);
      showList([meta, ...list.current.filter(p => p.id !== meta.id)]);
      return true;
    } catch (err) {
      console.error('Project not saved', err);
      const message = err?.message || String(err);
      if (!failed.current) toast.error(`The project could not be saved on this device: ${message}`, { id: 'studio-save', duration: 8000 });
      failed.current = message; setSaveError({ message, at: Date.now() });
      return false;
    } finally { writing.current--; }
  }, [isDirty, change, showList]);
  const retrySave = useCallback(() => save(docRef.current), [save]);
  /** Before another project takes its place: true when nothing would be lost, or the person lets it go. */
  const settle = useCallback(async () => {
    while (isDirty(docRef.current)) {
      const d = docRef.current;
      if (await save(d)) continue;
      if (asking.current) return false; // the question is already on screen
      asking.current = true;
      const go = await new Promise((resolve) => { setLeaving({ doc: d, message: failed.current, answer: resolve }); });
      asking.current = false; setLeaving(null);
      if (!go) return false;
      letGo.current = docRef.current?.project;
      return true;
    }
    return true;
  }, [isDirty, save]);
  useEffect(() => {
    if (!doc) return undefined;
    if (!isDirty(doc) && !writing.current) { dirtyAt.current = 0; setSaved(true); return undefined; } // only opened, or undone back to what is kept
    setSaved(false);
    if (!dirtyAt.current) dirtyAt.current = Date.now();
    let stop = null;
    const t = setTimeout(() => { stop = whenIdle(() => save(docRef.current)); }, saveWait(tookMs.current, Date.now() - dirtyAt.current));
    return () => { clearTimeout(t); stop?.(); };
  }, [doc?.project, doc?.name]); // eslint-disable-line react-hooks/exhaustive-deps
  // a save that failed is tried again by itself
  useEffect(() => {
    if (!saveError) return undefined;
    const t = setTimeout(retrySave, RETRY_MS);
    return () => clearTimeout(t);
  }, [saveError, retrySave]);
  useEffect(() => {
    const flush = () => { if (docRef.current) save(docRef.current); };
    const hidden = () => { if (document.visibilityState === 'hidden') flush(); };
    // the browser may close the page before the last change is written: it asks first
    const ask = (e) => {
      if (!isDirty(docRef.current)) return;
      flush(); e.preventDefault(); e.returnValue = '';
      // the desktop app has no such question: it just stays open
      if (isDesktopApp()) { toast('The last change is being saved. Close the window again in a moment.', { id: 'studio-close' }); if (failed.current) settle(); }
    };
    window.addEventListener('pagehide', flush); window.addEventListener('beforeunload', ask); document.addEventListener('visibilitychange', hidden);
    return () => { window.removeEventListener('pagehide', flush); window.removeEventListener('beforeunload', ask); document.removeEventListener('visibilitychange', hidden); flush(); };
  }, [save, isDirty, settle]);
  useEffect(() => () => keepLabSession(docRef.current ? { doc: docRef.current, ui: uiRef.current, kept } : null), []);

  // ---------------------------------------------------------------------------
  // Opening
  // ---------------------------------------------------------------------------
  const begin = (d, onDevice = false) => {
    resumedUi.current = null; letGo.current = null; dirtyAt.current = 0; failed.current = null;
    kept.current = onDevice ? { id: d.id, project: d.project, name: d.name } : null;
    setSaveError(null); setSaved(onDevice); put(d);
  };
  const tellUnreadable = (project) => {
    const names = project.unreadable || [];
    if (names.length) toast.error(`${names.length === 1 ? '1 glyph' : `${names.length} glyphs`} could not be read and ${names.length === 1 ? 'is' : 'are'} empty: ${names.slice(0, 8).join(', ')}${names.length > 8 ? '…' : ''}`, { id: 'studio-unreadable', duration: 10000 });
  };
  const fresh = (project, extra = {}) => ({ id: newProjectId(), name: projectName(project), sourceName: '', sourceKey: '', createdAt: Date.now(), original: null, project, past: [], future: [], ...extra });

  /** Edit one of the open fonts, or a font file just read (its saved project if there is one). */
  const openFont = useCallback(async (entry) => {
    if (entry.projectId) {
      const rec = await loadProject(entry.projectId).catch(() => null);
      if (rec) return openSaved(rec.id);
    }
    const key = sourceKeyOf(entry);
    if (docRef.current?.sourceKey === key) return docRef.current;
    await (listed.current || refreshList());
    const had = list.current.filter(p => p.sourceKey === key).sort((a, b) => b.updatedAt - a.updatedAt)[0];
    if (had) {
      const d = await openSaved(had.id);
      if (d) toast(`Your saved project of this font is open: “${d.name}”. To begin again: File › Start over from the original.`, { id: 'studio-had', duration: 7000 });
      return d;
    }
    setBusy(true);
    try {
      if (!(await settle())) return null;
      const project = await openProject(entry.buffer, { parseCff, fileName: entry.fileName });
      if (!(await settle())) return null; // what was changed while the font was read
      const d = fresh(project, { sourceName: entry.fileName, sourceKey: key, original: entry.buffer.slice(0) });
      begin(d); save(d); tellUnreadable(project);
      return d;
    } catch (err) {
      console.error(err); letGo.current = null;
      toast.error(`${entry.name} can’t be edited: ${err?.message || err}`);
      return null;
    } finally { setBusy(false); }
  }, [save, settle, refreshList]); // eslint-disable-line react-hooks/exhaustive-deps

  /** A project saved on this device. */
  const openSaved = useCallback(async (id) => {
    if (docRef.current?.id === id) return docRef.current;
    setBusy(id);
    try {
      if (!(await settle())) return null;
      const rec = await loadProject(id);
      if (!rec) throw new Error('it is no longer on this device');
      const project = { ...(await openProject(rec.bytes, { parseCff })), id: rec.id };
      if (!(await settle())) return null;
      const d = { id: rec.id, name: rec.name, sourceName: rec.sourceName, sourceKey: rec.sourceKey, createdAt: rec.createdAt, base: rec.updatedAt, original: rec.original || null, project, past: [], future: [] };
      begin(d, true);
      return d;
    } catch (err) {
      letGo.current = null;
      toast.error(`Could not open the project: ${err?.message || err}`);
      return null;
    } finally { setBusy(false); }
  }, [settle]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Bytes the Studio made (a new font, a join, a variable font) open as a new project. */
  const openBytes = useCallback(async (bytes, { name, sourceName = '' } = {}) => {
    const buffer = bytes instanceof ArrayBuffer ? bytes : bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    const project = await openProject(buffer, { parseCff });
    if (!(await settle())) return null;
    const d = fresh(project, { name: name || projectName(project), sourceName, original: buffer.slice(0) });
    begin(d); save(d); tellUnreadable(project);
    return d;
  }, [save, settle]); // eslint-disable-line react-hooks/exhaustive-deps

  /** A project object made in memory (new font, .gsx file). */
  const openProjectObject = useCallback(async (project, { name, sourceName = '', id = newProjectId(), original = null } = {}) => {
    if (!(await settle())) return null;
    const d = fresh(project, { id, name: name || projectName(project), sourceName, original });
    begin(d); save(d);
    return d;
  }, [save, settle]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Leave the project. False when it could not be saved and the person stays with it. */
  const close = useCallback(async () => {
    if (!docRef.current) return true;
    if (!(await settle())) return false;
    resumedUi.current = null; put(null);
    return true;
  }, [settle, put]);
  const remove = useCallback(async (id) => {
    try { await deleteProject(id); } catch (err) { toast.error(`The project could not be deleted: ${err?.message || err}`); return; }
    if (docRef.current?.id === id) put(null);
    refreshList();
  }, [refreshList, put]);
  const rename = useCallback(async (id, name) => {
    if (docRef.current?.id === id) { change(d => ({ ...d, name })); return; }
    try { await renameProject(id, name); } catch (err) { toast.error(`The project could not be renamed: ${err?.message || err}`); }
    refreshList();
  }, [refreshList, change]);
  const duplicate = useCallback(async (id) => {
    try {
      const rec = await loadProject(id);
      if (!rec) throw new Error('it is no longer on this device');
      await saveProject({ ...rec, id: newProjectId(), name: `${rec.name} copy`, createdAt: Date.now() });
    } catch (err) { toast.error(`The project could not be copied: ${err?.message || err}`); }
    refreshList();
  }, [refreshList]);

  // ---------------------------------------------------------------------------
  // Changes, undo and history
  // ---------------------------------------------------------------------------
  /** Change the project; `fn(project)` returns the new project (or the same one: no step). */
  // { record: false } keeps a change out of the undo history (remembered texts and the like): it is
  // made in the kept steps too, so Undo does not take it away. Returns whether anything changed.
  const apply = useCallback((fn, label = 'Change', { record = true, merge = false } = {}) => {
    const d = docRef.current;
    if (!d) return false;
    let next;
    // conjuncts built from letters and glyphs whose spacing is linked follow them, in the same undo step
    try { next = fn(d.project); if (next && next !== d.project) next = followMarks(d.project, followMetrics(d.project, followBuilt(d.project, followConjuncts(d.project, followLive(d.project, next))))); } catch (err) { console.error(err); toast.error(`That didn’t work: ${err?.message || err}`); return false; }
    if (!next || next === d.project) return false;
    put(withStep(d, next, fn, label, { record, merge, sel: selectionRef.current }));
    return true;
  }, [put]);
  const undo = useCallback(() => change(undoStep), [change]);
  const redo = useCallback(() => change(redoStep), [change]);
  /** Go back to the state before step i; the later steps can be redone in order. */
  const jump = useCallback((i) => change(d => jumpTo(d, i)), [change]);
  const setName = useCallback((name) => change(d => ({ ...d, name })), [change]);
  const revert = useCallback(async () => {
    const d = docRef.current;
    if (!d?.original) return;
    try {
      const original = await openProject(d.original, { parseCff });
      if (docRef.current?.id !== d.id) return; // another project was opened meanwhile
      apply(() => original, 'Back to the original font');
    } catch (err) { toast.error(`Could not read the original: ${err?.message || err}`); }
  }, [apply]);

  return { doc, docRef, projects, saved, saveError, retrySave, leaving, busy, setBusy, refreshList, save, openFont, openSaved, openBytes, openProjectObject, close, remove, rename, duplicate, apply, undo, redo, jump, setName, revert, selectionRef, uiRef, resumedUi: resumedUi.current };
}
