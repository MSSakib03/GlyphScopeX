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
import { listProjects, loadProject, saveProject, deleteProject, renameProject, keepLabSession, takeLabSession } from '../fontlab/projectStore';

export const HISTORY_LIMIT = 200;
export const parseCff = (buf) => opentype.parse(buf);
export const sourceKeyOf = (f) => `${f.fileName}|${f.fileSize}|${f.sourceFormat || ''}`;
const projectName = (project) => `${familyName(project)} ${styleName(project)}`.replace(/ Regular$/, '');

/**
 * @returns the open document (`doc`: { id, name, project, past, future, … }) and what can be done with it.
 * `past` and `future` hold { project, label, at, sel } so undo brings back the selection too.
 */
export default function useProjectDoc() {
  // coming back to the Studio from another part of the app: the project that was open, with its
  // history and the editor's own state (tabs, zoom…) in `ui`
  const [resumed] = useState(() => takeLabSession());
  const [doc, setDoc] = useState(() => resumed?.doc || null);
  const uiRef = useRef(resumed?.ui || null);
  const [projects, setProjects] = useState([]);
  const [saved, setSaved] = useState(true);
  const [busy, setBusy] = useState(false);
  const docRef = useRef(doc);
  docRef.current = doc;
  // the selection to record with the next step (set by the editor)
  const selectionRef = useRef(null);

  const refreshList = useCallback(() => listProjects().then(setProjects).catch(() => setProjects([])), []);
  useEffect(() => { refreshList(); }, [refreshList]);

  // ---------------------------------------------------------------------------
  // Saving on the device: a moment after each change, and when the Studio closes
  // ---------------------------------------------------------------------------
  const save = useCallback(async (d) => {
    if (!d) return;
    try {
      const bytes = compileProject(d.project, { forStorage: true });
      await saveProject({ id: d.id, name: d.name, family: familyName(d.project), style: styleName(d.project), sourceName: d.sourceName, sourceKey: d.sourceKey, createdAt: d.createdAt, bytes, original: d.original, glyphCount: d.project.glyphs.length });
      if (docRef.current?.project === d.project) setSaved(true);
      refreshList();
    } catch (err) {
      console.error('Project not saved', err);
      toast.error(`The project could not be saved on this device: ${err?.message || err}`, { id: 'studio-save' });
    }
  }, [refreshList]);
  useEffect(() => {
    if (!doc) return undefined;
    setSaved(false);
    const t = setTimeout(() => save(doc), 1200);
    return () => clearTimeout(t);
  }, [doc?.project, doc?.name]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const flush = () => { if (docRef.current) save(docRef.current); };
    window.addEventListener('pagehide', flush);
    return () => { window.removeEventListener('pagehide', flush); flush(); };
  }, [save]);
  useEffect(() => () => keepLabSession(docRef.current ? { doc: docRef.current, ui: uiRef.current } : null), []);

  // ---------------------------------------------------------------------------
  // Opening
  // ---------------------------------------------------------------------------
  const begin = (d) => { setDoc(d); setSaved(true); };
  const fresh = (project, extra = {}) => ({ id: newProjectId(), name: projectName(project), sourceName: '', sourceKey: '', createdAt: Date.now(), original: null, project, past: [], future: [], ...extra });

  /** Edit one of the open fonts (its saved project if there is one). */
  const openFont = useCallback(async (entry) => {
    if (entry.projectId) {
      const rec = await loadProject(entry.projectId).catch(() => null);
      if (rec) return openSaved(rec.id);
    }
    const known = docRef.current;
    if (known && known.sourceKey === sourceKeyOf(entry)) return known;
    setBusy(true);
    try {
      if (docRef.current) await save(docRef.current);
      const project = await openProject(entry.buffer, { parseCff, fileName: entry.fileName });
      const d = fresh(project, { sourceName: entry.fileName, sourceKey: sourceKeyOf(entry), original: entry.buffer.slice(0) });
      begin(d); save(d);
      return d;
    } catch (err) {
      console.error(err);
      toast.error(`${entry.name} can’t be edited: ${err?.message || err}`);
      return null;
    } finally { setBusy(false); }
  }, [save]); // eslint-disable-line react-hooks/exhaustive-deps

  /** A project saved on this device. */
  const openSaved = useCallback(async (id) => {
    if (docRef.current?.id === id) return docRef.current;
    setBusy(true);
    try {
      if (docRef.current) await save(docRef.current);
      const rec = await loadProject(id);
      if (!rec) throw new Error('it is no longer on this device');
      const project = { ...(await openProject(rec.bytes, { parseCff })), id: rec.id };
      const d = { id: rec.id, name: rec.name, sourceName: rec.sourceName, sourceKey: rec.sourceKey, createdAt: rec.createdAt, original: rec.original || null, project, past: [], future: [] };
      begin(d);
      return d;
    } catch (err) {
      toast.error(`Could not open the project: ${err?.message || err}`);
      return null;
    } finally { setBusy(false); }
  }, [save]);

  /** Bytes the Studio made (a new font, a join, a variable font) open as a new project. */
  const openBytes = useCallback(async (bytes, { name, sourceName = '' } = {}) => {
    if (docRef.current) await save(docRef.current);
    const buffer = bytes instanceof ArrayBuffer ? bytes : bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    const project = await openProject(buffer, { parseCff });
    const d = fresh(project, { name: name || projectName(project), sourceName, original: buffer.slice(0) });
    begin(d); save(d);
    return d;
  }, [save]);  

  /** A project object made in memory (new font, .gsx file). */
  const openProjectObject = useCallback(async (project, { name, sourceName = '', id = newProjectId() } = {}) => {
    if (docRef.current) await save(docRef.current);
    const d = fresh(project, { id, name: name || projectName(project), sourceName });
    begin(d); save(d);
    return d;
  }, [save]);  

  const close = useCallback(async () => { if (docRef.current) await save(docRef.current); setDoc(null); }, [save]);
  const remove = useCallback(async (id) => {
    await deleteProject(id).catch(() => {});
    if (docRef.current?.id === id) setDoc(null);
    refreshList();
  }, [refreshList]);
  const rename = useCallback(async (id, name) => {
    if (docRef.current?.id === id) setDoc(d => ({ ...d, name }));
    else await renameProject(id, name).catch(() => {});
    refreshList();
  }, [refreshList]);
  const duplicate = useCallback(async (id) => {
    const rec = await loadProject(id).catch(() => null);
    if (!rec) return;
    await saveProject({ ...rec, id: newProjectId(), name: `${rec.name} copy`, createdAt: Date.now() });
    refreshList();
  }, [refreshList]);

  // ---------------------------------------------------------------------------
  // Changes, undo and history
  // ---------------------------------------------------------------------------
  /** Change the project; `fn(project)` returns the new project (or the same one: no step). */
  // { record: false } keeps a change out of the undo history (remembered texts and the like)
  const apply = useCallback((fn, label = 'Change', { record = true, merge = false } = {}) => {
    setDoc(d => {
      if (!d) return d;
      let next;
      // conjuncts built from letters follow them, in the same undo step
      try { next = fn(d.project); if (next && next !== d.project) next = followMarks(d.project, followBuilt(d.project, followConjuncts(d.project, followLive(d.project, next)))); } catch (err) { console.error(err); toast.error(`That didn’t work: ${err?.message || err}`); return d; }
      if (!next || next === d.project) return d;
      if (!record) return { ...d, project: next };
      // a slider being moved is one step, not fifty
      const last = d.past[d.past.length - 1];
      if (merge && last?.label === label && !d.future.length && Date.now() - last.at < 1500) return { ...d, project: next, past: [...d.past.slice(0, -1), { ...last, at: Date.now() }] };
      const step = { project: d.project, label, at: Date.now(), sel: selectionRef.current };
      return { ...d, project: next, past: [...d.past.slice(-(HISTORY_LIMIT - 1)), step], future: [] };
    });
  }, []);
  const undo = useCallback(() => setDoc(d => {
    if (!d?.past.length) return d;
    const last = d.past[d.past.length - 1];
    return { ...d, project: last.project, restore: last.sel, past: d.past.slice(0, -1), future: [{ ...last, project: d.project }, ...d.future] };
  }), []);
  const redo = useCallback(() => setDoc(d => {
    if (!d?.future.length) return d;
    const next = d.future[0];
    return { ...d, project: next.project, restore: next.sel, past: [...d.past, { ...next, project: d.project }], future: d.future.slice(1) };
  }), []);
  /** Go back to the state before step i; the later steps can be redone in order. */
  const jump = useCallback((i) => setDoc(d => {
    if (!d || i < 0 || i >= d.past.length) return d;
    const n = d.past.length;
    const future = d.past.slice(i).map((e, k) => ({ ...e, project: i + k + 1 < n ? d.past[i + k + 1].project : d.project }));
    return { ...d, project: d.past[i].project, past: d.past.slice(0, i), future: [...future, ...d.future] };
  }), []);
  const setName = useCallback((name) => setDoc(d => (d ? { ...d, name } : d)), []);
  const revert = useCallback(async () => {
    const d = docRef.current;
    if (!d?.original) return;
    try {
      const original = await openProject(d.original, { parseCff });
      apply(() => original, 'Back to the original font');
    } catch (err) { toast.error(`Could not read the original: ${err?.message || err}`); }
  }, [apply]);

  return { doc, docRef, projects, saved, busy, setBusy, refreshList, save, openFont, openSaved, openBytes, openProjectObject, close, remove, rename, duplicate, apply, undo, redo, jump, setName, revert, selectionRef, uiRef, resumedUi: resumed?.ui || null };
}
