// The open project in the Studio: opening, saving on the device, changes with undo and a
// history of named steps. Every change is a pure function of the project (engine/edits.js and
// friends); `apply` records it as one step.

import { followAll } from '../fontlab/engine/follow';
import { layersLost } from '../fontlab/engine/layers';
import { sameProject } from '../fontlab/engine/equal';
import { keepExportNote } from '../fontlab/engine/sinceExport';
import { makeRest, soon } from './afterChange';
import { keepLocked, lockedWords } from '../fontlab/engine/lockedLayers';
import { followSelections } from './savedPoints';
import { startTransition, useCallback, useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import * as opentype from 'opentype.js';
import { fileOf, keepFile, writeMs } from '../fontlab/labUtils';
import { afterGesture, calmBreath } from '../fontlab/gesture';
import { breath, breather, inOneGo, inPieces } from '../fontlab/engine/pieces';
import { openProject, compiling, familyName, styleName, newProjectId } from '../fontlab/engine/project';
import { packing, unpacking } from './keptSteps';
import { keepStorage } from '../fontlab/keepStorage';
import { copyVersions, dropVersionsOf } from '../fontlab/versionStore';
import { dropPlaces } from '../fontlab/placeStore';
import { projectFace } from '../fontlab/engine/projectFace';
import { listProjects, loadProject, saveProject, deleteProject, renameProject, tookName, keepLabSession, takeLabSession } from '../fontlab/projectStore';

export const HISTORY_LIMIT = 200;
/** Whether a save failed for want of room (Chrome says DataError when the disk itself is full). */
const noRoom = (err) => ['QuotaExceededError', 'DataError'].includes(err?.name);
/** Into the store; where there is too little room for the kept steps as well, the project goes in without them. */
/** The letters a list shows of it; a drawing that can't be shown never stands in the way of saving. */
const faceOf = (p) => { try { return projectFace(p); } catch (err) { console.error(err); return null; } };
const write = async (rec, opts) => { try { return await saveProject(rec, opts); } catch (err) { if (!rec.steps || !noRoom(err)) throw err; return saveProject({ ...rec, steps: undefined }, opts); } };
export const parseCff = (buf) => opentype.parse(buf);
export const sourceKeyOf = (f) => `${f.fileName}|${f.fileSize}|${f.sourceFormat || ''}`;
/** Whether a font just read is the one a project began from (`original`, kept with it; null: not known). A font made again often has the name and the size of the one before. */
export const sameFile = (original, buffer) => { if (!original || !buffer || original === buffer) return true; const [a, b] = [new Uint8Array(original), new Uint8Array(buffer)]; return a.length === b.length && a.every((v, i) => v === b[i]); };
/** Waiting for a pause before saving: longer for a font that takes long to write, but never past half a minute of unsaved work. */
export const saveWait = (tookMs, dirtyMs) => Math.max(0, Math.min(10000, Math.max(1200, tookMs * 8), 30000 - dirtyMs));
export const whenIdle = (fn) => { if (typeof requestIdleCallback !== 'function') { fn(); return () => {}; } const id = requestIdleCallback(fn, { timeout: 2000 }); return () => cancelIdleCallback(id); };
const isDesktopApp = () => /Electron/i.test(navigator.userAgent);
const RETRY_MS = 15000;
let askedToKeep = false; // whether the browser was asked to keep the storage since the page was opened
let seats = 0; // each project that is opened gets a seat of its own: the editor begins afresh for it
let stopAway = null; // ends the watch over a project the Studio was left with
/** What is typed in a field and counts once the field is left (notes, names, numbers) counts now: the field is left, and taken up again. The page is about to go, and then nothing would leave it. */
export const endTyping = () => { const at = typeof document === 'undefined' ? null : document.activeElement; if (!at || !['INPUT', 'TEXTAREA'].includes(at.tagName)) return; at.blur(); if (at.isConnected) at.focus({ preventScroll: true }); };
/** Write the project when the page is hidden, and have the browser ask before it closes one that is not written. */
const guard = ({ S, isDirty, save, settle = null }) => {
  const flush = () => { endTyping(); S.rush?.finish?.(); if (S.docRef.current) save(S.docRef.current, true); }; // (the page may be gone in a moment: the file is written at once)
  const hidden = () => { if (document.visibilityState === 'hidden') flush(); };
  const ask = (e) => {
    endTyping();
    if (!isDirty(S.docRef.current)) return;
    flush(); e.preventDefault(); e.returnValue = '';
    // the desktop app has no such question: it just stays open
    if (isDesktopApp()) { toast(S.failed && !settle ? `“${S.docRef.current.name}” could not be saved on this device. Open the Studio to download it.` : 'The last change is being saved. Close the window again in a moment.', { id: 'studio-close' }); if (S.failed) settle?.(); }
  };
  // (Back and Forward take the page away with no press on it)
  window.addEventListener('popstate', endTyping, true); window.addEventListener('pagehide', flush); window.addEventListener('beforeunload', ask); document.addEventListener('visibilitychange', hidden);
  return () => { window.removeEventListener('popstate', endTyping, true); window.removeEventListener('pagehide', flush); window.removeEventListener('beforeunload', ask); document.removeEventListener('visibilitychange', hidden); };
};
/** Why a save failed, in words: browsers give a full device no message of its own. */
export const saveFault = (err) => (noRoom(err) ? 'there is not enough storage left. Delete projects or fonts you no longer need, or download this one (.gsx)' : err?.message || String(err));
/** A project of a font that was opened, not begun here, knows it: what came empty is not waiting for a drawing (drawn.js). */
const asOpened = (project, original) => (original ? { ...project, opened: true } : project);
/** Letters that stayed as they were, since a layer of theirs is locked: said last, after what the command itself has to say. */
const tellLocked = (kept, project, one) => { const words = lockedWords(kept, project, one); setTimeout(() => toast(words, { id: 'layer-closed', duration: 6000 }), 60); };
const didNotWork = (err) => { console.error(err); toast.error(`That didn’t work: ${err?.message || err}`); };
/** Wait until the page has drawn what was just set, so that a long piece of work does not hide it. */
const shown = () => (typeof requestAnimationFrame !== 'function' ? undefined : new Promise((resolve) => { requestAnimationFrame(() => setTimeout(resolve)); setTimeout(resolve, 200); })); // (a hidden page draws nothing)
/** What the editor asks for first of a font (its letters in order, its groups), worked out before it is shown, one thing at a time: it is kept, so the editor opens at once. */
const readied = async (project, original) => {
  try {
    const [{ readyGroups }, { readyOrder }, { presetsFor }] = await Promise.all([import('./drawingOrder'), import('./glyphSets'), import('../editor/textLine')]); const p = asOpened(project, original);
    await breath(); await readyGroups(p); await readyOrder(p); await breath(); presetsFor(p); await breath();
  } catch { /* the editor works it out itself */ }
};
const projectName = (project) => `${familyName(project)} ${styleName(project)}`.replace(/ Regular$/, '');

// ---------------------------------------------------------------------------
// The steps of a document (plain functions, so they can be tested)
// ---------------------------------------------------------------------------
const selOf = (step) => (step.sel ? { ...step.sel } : null);
/** Steps that change only what one draws by, never the letter: one is laid, and then set right. */
const AID_LAID = /^(Laid a ruler|Made a ruler from the letter|Added a guide|Made a font guide)/; const AID_SET = /^(Moved a ruler|Turned a ruler|Changed a ruler|Added a point to a ruler|Took a point off a ruler|Locked a ruler|Unlocked a ruler|Hid a ruler|Showed a ruler|Moved a guide|Set the mirror)/;
/** The document after a change made by `fn` that gave `next`. */
export const withStep = (d, next, fn, label, { record = true, merge = false, sel = null, now = Date.now() } = {}) => {
  if (!record) {
    const also = (e) => { try { return { ...e, project: fn(e.project) || e.project }; } catch { return e; } };
    return { ...d, project: next, past: d.past.map(also), future: d.future.map(also) };
  }
  // a slider being moved on one glyph is one step, not fifty
  const last = d.past[d.past.length - 1];
  if (merge && last?.label === label && last.sel?.current === sel?.current && !d.future.length && now - last.at < 1500) return { ...d, project: next, past: [...d.past.slice(0, -1), { ...last, at: now }] };
  // rulers, guides and the mirror are help for the eye: setting one right after it was laid, however often, stays one entry, so that it does not push the drawing out of the list. Laying another, or taking one away, is a step of its own
  if (last && !d.future.length && AID_SET.test(label) && (AID_SET.test(last.label) || AID_LAID.test(last.label)) && last.sel?.current === sel?.current) return { ...d, project: next, past: [...d.past.slice(0, -1), { ...last, at: now }] };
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
  // what saving goes by. It outlives the page: a save can still be running when the Studio is left and opened again
  const [S] = useState(() => resumed?.S || { docRef: { current: null }, show: null, kept: null, tookMs: 0, dirtyAt: 0, failed: null, letGo: null, saving: null });
  const { docRef } = S; // the project as it is this moment
  const [doc, setDoc] = useState(() => docRef.current);
  const uiRef = useRef(resumed?.ui || null);
  const resumedUi = useRef(resumed?.ui || null); // for the project it was kept with, not for the next one
  const [projects, setProjects] = useState([]);
  const listed = useRef(null); const list = useRef([]); // the list being read (a promise), and as it is now
  const showList = useCallback((next) => { list.current = next; setProjects(next); return next; }, []);
  const [saved, setSaved] = useState(true);
  const [saveError, setSaveError] = useState(() => (S.failed ? { message: S.failed, at: Date.now() } : null)); // { message, at }: the last save failed
  const [leaving, setLeaving] = useState(null); // { doc, message, answer(go) }: the project can't be saved and something else is to open
  const [busy, setBusy] = useState(false);
  // Every change goes through `put`, so two changes made before the page draws again both count
  useEffect(() => { S.show = setDoc; setDoc(docRef.current); return () => { S.show = null; }; }, [S, docRef]);
  const put = useCallback((d) => { docRef.current = d; S.show?.(d); }, [S, docRef]);
  // (conjuncts made anew after a change of their letter: afterChange.js)
  const rest = S.rest ||= makeRest({ docRef, put: (d) => { docRef.current = d; S.show?.(d); }, failed: didNotWork, told: (kept) => tellLocked(kept, docRef.current.project, false) });
  // a press or a key goes to a page where all of it is done, so nothing begins from a conjunct that is behind; a stroke on the letter itself need not wait
  useEffect(() => {
    const press = (e) => { if (!rest.waits()) return; const ui = uiRef.current; const tab = ui?.tabs?.find(t => t.id === ui.active); if (e.type === 'pointerdown' && tab && (tab.mode || 'draw') === 'draw' && e.target?.closest?.('[data-stage]') && !rest.waits(selectionRef.current?.current)) return; rest.finish(); };
    const kinds = ['pointerdown', 'keydown', 'paste', 'drop']; kinds.forEach(k => window.addEventListener(k, press, true)); return () => kinds.forEach(k => window.removeEventListener(k, press, true));
  }, [rest]);
  // a project that opens: the editor is made ready behind what is on screen, which goes on answering
  const putNew = useCallback((d) => { rest.drop(); docRef.current = d; startTransition(() => S.show?.(d)); }, [S, docRef, rest]);
  const change = useCallback((fn) => { rest.finish(); const d = docRef.current; const next = d && fn(d); if (!next || next === d) return false; put(next); return true; }, [put, docRef, rest]);
  // the selection to record with the next step (set by the editor)
  const selectionRef = useRef(null);

  const refreshList = useCallback(() => { listed.current = listProjects().catch(() => []).then(showList); return listed.current; }, [showList]);
  useEffect(() => { refreshList(); }, [refreshList]);

  // ---------------------------------------------------------------------------
  // Saving on the device: a moment after each change, and when the Studio closes
  // ---------------------------------------------------------------------------
  const asking = useRef(false);
  // S.kept: { id, project, name } as last written
  const isDirty = useCallback((d) => !!d && S.letGo !== d.project && !(S.kept && S.kept.id === d.id && S.kept.project === d.project && S.kept.name === d.name), [S]);
  /** Everything is on the device: nothing left to say or to try again. */
  const calm = useCallback(() => { S.dirtyAt = 0; S.failed = null; setSaved(true); setSaveError(null); }, [S]);
  /** Write the project if it changed. True when what `d` holds is safely on the device. */
  const save = useCallback(async (given, atOnce = false) => {
    // one at a time, and each looks at the project as it is by then: it may have a name of its own now
    while (S.saving) await S.saving;
    rest.finish();
    const cur0 = docRef.current; const d = cur0 && given && (cur0.key || cur0.id) === (given.key || given.id) ? cur0 : given;
    if (!isDirty(d)) { if (d === cur0) calm(); return true; }
    let done; S.saving = new Promise((resolve) => { done = resolve; });
    try {
      const began = performance.now(); const file = fileOf(d.project);
      const making = (function* () { return { bytes: file || (yield* compiling(d.project, { forStorage: true })), steps: yield* packing(d) }; }()); S.rush = {};
      const { bytes, steps } = atOnce ? inOneGo(making) : await inPieces(making, { between: calmBreath, rush: S.rush });
      S.tookMs = file ? writeMs(d.project) : performance.now() - began;
      let rec = { id: d.id, name: d.name, family: familyName(d.project), style: styleName(d.project), sourceName: d.sourceName, sourceKey: d.sourceKey, createdAt: d.createdAt, ...(d.rescuedFrom && { rescuedFrom: d.rescuedFrom }), bytes, original: d.original, steps, glyphCount: d.project.glyphs.filter(g => !g.removed).length, face: faceOf(d.project) };
      let meta;
      try { meta = await write(rec, { base: d.base || 0 }); } catch (err) {
        if (err?.code !== 'clash') throw err;
        // open in two tabs: both versions are kept, this one goes on under a name of its own
        rec = { ...rec, id: newProjectId(), name: `${d.name} (second tab)`, createdAt: Date.now(), rescuedFrom: undefined };
        meta = await write(rec); copyVersions(d.id, rec.id).catch(err2 => console.error(err2));
        change(cur => (cur.id === d.id ? { ...cur, id: rec.id, name: rec.name, createdAt: rec.createdAt, rescuedFrom: undefined, key: cur.key || cur.id } : cur));
        toast(`“${d.name}” was changed in another tab. Your work here goes on as “${rec.name}”; the other version is kept too.`, { id: 'studio-clash', duration: 10000 });
      }
      // a name given to it in another tab counts here too
      if (meta.renamedTo) { meta = { ...meta, name: meta.renamedTo }; tookName(meta.id, meta.name); change(cur => (cur.id === meta.id && cur.name === d.name ? { ...cur, name: meta.name } : cur)); }
      const now = docRef.current;
      if (!now || now.id === meta.id) S.kept = { id: meta.id, project: d.project, name: meta.name };
      if (now && now.id === meta.id && !isDirty(now)) calm();
      else { S.dirtyAt = now ? Date.now() : 0; S.failed = null; setSaveError(null); }
      showList([meta, ...list.current.filter(p => p.id !== meta.id)]);
      if (d.past?.length && !askedToKeep) { askedToKeep = true; keepStorage(); } // (there is work of a person in it now)
      return true;
    } catch (err) {
      console.error('Project not saved', err);
      const message = saveFault(err);
      if (!S.failed) toast.error(`The project could not be saved on this device: ${message}`, { id: 'studio-save', duration: 8000 });
      S.failed = message; setSaveError({ message, at: Date.now() });
      return false;
    } finally { S.saving = null; S.rush = null; done(); }
  }, [S, docRef, isDirty, calm, change, showList, rest]);
  /** The document as a file is to hold it: with what still stands in a field that is typed in, and all that follows the last change. */
  const latest = useCallback(() => { endTyping(); rest.finish(); return docRef.current; }, [docRef, rest]);
  const retrySave = useCallback(() => save(docRef.current), [save, docRef]);
  /** Before another project takes its place: true when nothing would be lost, or the person lets it go. */
  const endDrawing = useRef(null); // set by the drawing: ends a shape the pen is in the middle of
  const settle = useCallback(async () => {
    endTyping(); endDrawing.current?.();
    while (isDirty(docRef.current)) {
      const d = docRef.current;
      if (await save(d)) continue;
      if (asking.current) return false; // the question is already on screen
      asking.current = true;
      const go = await new Promise((resolve) => { setLeaving({ doc: d, message: S.failed, answer: resolve }); });
      asking.current = false; setLeaving(null);
      if (!go) return false;
      S.letGo = docRef.current?.project;
      return true;
    }
    return true;
  }, [S, docRef, isDirty, save]);
  useEffect(() => {
    if (!doc) return undefined;
    if (!isDirty(doc) && !S.saving) { calm(); return undefined; } // only opened, or undone back to what is kept
    setSaved(false);
    if (!S.dirtyAt) S.dirtyAt = Date.now();
    if (S.failed) return undefined; // tried again by itself below, not once for every change (once it is written, what changed meanwhile is seen to here)
    let stop = null; // (writing waits for the hand as well: it builds the font, and a stroke begun then would stumble)
    const t = setTimeout(() => { stop = afterGesture(() => { stop = whenIdle(() => save(docRef.current)); }); }, saveWait(S.tookMs, Date.now() - S.dirtyAt));
    return () => { clearTimeout(t); stop?.(); };
  }, [doc?.project, doc?.name, !saveError]); // eslint-disable-line react-hooks/exhaustive-deps
  // a save that failed is tried again by itself
  useEffect(() => {
    if (!saveError) return undefined;
    const t = setTimeout(retrySave, RETRY_MS);
    return () => clearTimeout(t);
  }, [saveError, retrySave]);
  useEffect(() => {
    stopAway?.(); stopAway = null;
    const stop = guard({ S, isDirty, save, settle });
    return () => {
      stop();
      const d = docRef.current; if (!d) return;
      save(d);
      // the project stays open while another part of the app is shown: what is not written yet is still seen to
      const off = guard({ S, isDirty, save }); const again = setInterval(() => { if (S.failed && isDirty(docRef.current)) save(docRef.current); }, RETRY_MS);
      stopAway = () => { off(); clearInterval(again); };
    };
  }, [S, docRef, save, isDirty, settle]);
  useEffect(() => () => { rest.finish(); keepLabSession(docRef.current ? { S, ui: uiRef.current } : null); }, [S, docRef, rest]);

  // ---------------------------------------------------------------------------
  // Opening
  // ---------------------------------------------------------------------------
  const begin = (given, onDevice = false) => {
    const d = { ...given, project: asOpened(given.project, given.original) };
    resumedUi.current = null; S.letGo = null; S.dirtyAt = 0; S.failed = null;
    S.kept = onDevice ? { id: d.id, project: d.project, name: d.name } : null;
    setSaveError(null); setSaved(onDevice); putNew({ ...d, seat: ++seats });
  };
  const tellUnreadable = (project) => {
    const names = project.unreadable || [];
    if (names.length) toast.error(`${names.length === 1 ? '1 glyph' : `${names.length} glyphs`} could not be read and ${names.length === 1 ? 'is' : 'are'} empty: ${names.slice(0, 8).join(', ')}${names.length > 8 ? '…' : ''}`, { id: 'studio-unreadable', duration: 10000 });
  };
  /** Say what of a damaged project is lost: `words` as openProject gives them. `kept`: the name of the copy that is open, when the damaged one stays as it was. */
  const tellDamaged = (words, kept = null) => { if (words?.length) toast.error(`This project${kept ? '' : ' file'} is damaged. Lost: ${words.join(', ')}. The rest is open${kept ? ` as a copy, “${kept}”; the damaged project stays as it was` : ''}.`, { id: 'studio-damaged', duration: 15000 }); };
  const TABLES = { GSUB: 'shaping rules (GSUB)', GPOS: 'kerning and mark places (GPOS)', GDEF: 'glyph classes (GDEF)' };
  /** What could not be read of a font or project that was opened. */
  const tellLosses = (project, words = null, kept = null) => {
    tellUnreadable(project); tellDamaged(words, kept);
    const tables = (project.damagedTables || []).map(x => TABLES[x] || x);
    if (tables.length) toast.error(`The font’s own ${tables.join(' and ')} are damaged and can’t be read. The rest can be edited and downloaded; rules you add take their place.`, { id: 'studio-tables', duration: 12000 });
  };
  /** The project without the list of what was lost, and that list: it is said once. */
  const sound = ({ damaged = null, ...project }) => [project, damaged];
  const fresh = (project, extra = {}) => ({ id: newProjectId(), name: projectName(project), sourceName: '', sourceKey: '', createdAt: Date.now(), original: null, project, past: [], future: [], ...extra });

  /** Edit one of the open fonts, or a font file just read (its saved project if there is one). */
  const openFont = useCallback(async (entry) => {
    if (entry.projectId) {
      const rec = await loadProject(entry.projectId).catch(() => null);
      if (rec) return openSaved(rec.id);
    }
    const key = sourceKeyOf(entry);
    if (docRef.current?.sourceKey === key && sameFile(docRef.current.original, entry.buffer)) return docRef.current;
    await (listed.current || refreshList()); let had = null;
    for (const p of list.current.filter(x => x.sourceKey === key).sort((a, b) => b.updatedAt - a.updatedAt)) { const rec = await loadProject(p.id).catch(() => null); if (rec && sameFile(rec.original, entry.buffer)) { had = p; break; } }
    if (had) {
      const d = await openSaved(had.id);
      if (d) toast(`Your saved project of this font is open: “${d.name}”. To begin again: File › Start over from the original.`, { id: 'studio-had', duration: 7000 });
      return d;
    }
    setBusy('font');
    try {
      if (!(await settle())) return null;
      await shown();
      const [project, words] = sound(await openProject(entry.buffer, { parseCff, fileName: entry.fileName, pause: breather() })); await readied(project, true);
      if (!(await settle())) return null; // what was changed while the font was read
      const d = fresh(project, { sourceName: entry.fileName, sourceKey: key, original: entry.buffer.slice(0) });
      begin(d); if (!words) keepFile(docRef.current.project, d.original);
      save(d); tellLosses(project, words);
      return d;
    } catch (err) {
      console.error(err); S.letGo = null;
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
      await shown();
      const [read, words] = sound(await openProject(rec.bytes, { parseCff, pause: breather() })); await readied(read, rec.original);
      if (!(await settle())) return null;
      if (words) { // a damaged record is never written over: what is whole goes on as a copy
        // the copy made last time holds what was done since; Back and Forward know both by the damaged one's id (`key`)
        await (listed.current || refreshList());
        const had = list.current.find(p => p.rescuedFrom === rec.id);
        const back = had && await openSaved(had.id);
        if (back) { toast(`“${rec.name}” is damaged. Your rescued copy is open: “${back.name}”.`, { id: 'studio-damaged', duration: 8000 }); return back; }
        const copy = newProjectId();
        const d = fresh({ ...read, id: copy }, { id: copy, key: rec.id, rescuedFrom: rec.id, name: `${rec.name} (rescued)`, sourceName: rec.sourceName, sourceKey: rec.sourceKey, original: rec.original || null });
        begin(d); save(d); tellLosses(d.project, words, d.name);
        return d;
      }
      const project = { ...read, id: rec.id };
      const d = { id: rec.id, ...(rec.rescuedFrom && { key: rec.rescuedFrom, rescuedFrom: rec.rescuedFrom }), name: rec.name, sourceName: rec.sourceName, sourceKey: rec.sourceKey, createdAt: rec.createdAt, base: rec.updatedAt, original: rec.original || null, project, past: await inPieces(unpacking(project, rec.steps)), future: [] };
      if (!(await settle())) return null;
      begin(d, true); if (rec.bytes === rec.original) keepFile(docRef.current.project, rec.original); // kept as the file it came from (one object in the record)
      tellLosses(project);
      return d;
    } catch (err) {
      S.letGo = null;
      toast.error(`Could not open the project: ${err?.message || err}`);
      return null;
    } finally { setBusy(false); }
  }, [settle]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Bytes the Studio made (a new font, a join, a variable font) open as a new project. */
  const openBytes = useCallback(async (bytes, { name, sourceName = '' } = {}) => {
    const buffer = bytes instanceof ArrayBuffer ? bytes : bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    const [project, words] = sound(await openProject(buffer, { parseCff, pause: breather() })); await readied(project, true);
    if (!(await settle())) return null;
    const d = fresh(project, { name: name || projectName(project), sourceName, original: buffer.slice(0) });
    begin(d); save(d); tellLosses(project, words);
    return d;
  }, [save, settle]); // eslint-disable-line react-hooks/exhaustive-deps

  /** A project object made in memory (new font, .gsx file). */
  const openProjectObject = useCallback(async (given, { name, sourceName = '', id = newProjectId(), original = null } = {}) => {
    await readied(given, original);
    if (!(await settle())) return null;
    const [project, words] = sound(given);
    const d = fresh(project, { id, name: name || projectName(project), sourceName, original });
    begin(d); save(d); tellLosses(project, words);
    return d;
  }, [save, settle]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Leave the project. False when it could not be saved and the person stays with it. */
  const close = useCallback(async () => {
    if (!docRef.current) return true;
    if (!(await settle())) return false;
    resumedUi.current = null; rest.drop(); put(null);
    return true;
  }, [settle, put, docRef, rest]);
  const remove = useCallback(async (id) => {
    try { await deleteProject(id); } catch (err) { toast.error(`The project could not be deleted: ${err?.message || err}`); return; }
    dropVersionsOf(id).catch(() => {}); dropPlaces(id).catch(() => {}); // (a browser that keeps none has none to drop)
    if (docRef.current?.id === id) { rest.drop(); put(null); }
    refreshList();
  }, [refreshList, put, docRef, rest]);
  const rename = useCallback(async (id, name) => {
    if (docRef.current?.id === id) { change(d => ({ ...d, name })); return; }
    try { await renameProject(id, name); } catch (err) { toast.error(`The project could not be renamed: ${err?.message || err}`); }
    refreshList();
  }, [refreshList, change, docRef]);
  const duplicate = useCallback(async (id) => {
    try {
      const rec = await loadProject(id);
      if (!rec) throw new Error('it is no longer on this device');
      const copy = newProjectId(); await saveProject({ ...rec, id: copy, name: `${rec.name} copy`, createdAt: Date.now(), rescuedFrom: undefined });
      await copyVersions(id, copy).catch((err) => { console.error(err); toast.error(`The copy is made, but without the kept versions of the font: ${saveFault(err).replace(', or download this one (.gsx)', '')}`, { id: 'studio-copy', duration: 9000 }); });
    } catch (err) { toast.error(`The project could not be copied: ${saveFault(err).replace(', or download this one (.gsx)', '')}`); }
    refreshList();
  }, [refreshList]);

  /** Projects written beside the open one (a backup brought back) join the list. */
  const addToList = useCallback(async (metas) => { await (listed.current || refreshList()); showList([...metas, ...list.current.filter(p => !metas.some(m => m.id === p.id))].sort((a, b) => b.updatedAt - a.updatedAt)); }, [refreshList, showList]);

  // ---------------------------------------------------------------------------
  // Changes, undo and history
  // ---------------------------------------------------------------------------
  /** Change the project; `fn(project)` returns the new project (or the same one: no step). */
  // { record: false } keeps a change out of the undo history (remembered texts and the like): it is
  // made in the kept steps too, so Undo does not take it away. Returns whether anything changed.
  const apply = useCallback((fn, label = 'Change', { record = true, merge = false, over = false } = {}) => { // (`over`: a locked layer goes too, for another font in its place)
    rest.finish(); const d = docRef.current;
    if (!d) return false;
    let next; let lost = []; let later = null; let kept = [];
    // conjuncts built from letters and glyphs whose spacing is linked follow them, in the same undo step
    try {
      next = fn(d.project); if (next && next !== d.project) lost = layersLost(d.project, next);
      if (record && next && next !== d.project) ({ project: next, rest: later, kept } = soon(d.project, next, { over }));
      else { next = followAll(d.project, next); if (!over) ({ project: next, kept } = keepLocked(d.project, next, { followed: true })); next = followSelections(d.project, next); }
    } catch (err) { didNotWork(err); return false; }
    const same = !next || sameProject(d.project, next); // (what was there already, put in again: no step, and Redo stays)
    if (kept.length) { tellLocked(kept, d.project, same && kept[0].gid === selectionRef.current?.current); lost = lost.filter(i => !kept.some(k => k.gid === i)); }
    if (same) return false;
    put(withStep(d, next, fn, label, { record, merge, sel: selectionRef.current })); if (later) rest.begin(later, d);
    // an outline that was replaced as a whole (traced again, pasted over, an action) has nothing left of the layers it had
    if (lost.length) toast(lost.length === 1 ? `The layers of ${next.glyphs[lost[0]]?.name} became one: the outline was replaced.` : `The layers of ${lost.length} glyphs became one: their outlines were replaced.`, { id: 'layers-lost', duration: 6000 });
    return true;
  }, [put, docRef, rest]);
  const undo = useCallback(() => change(undoStep), [change]);
  const redo = useCallback(() => change(redoStep), [change]);
  /** Go back to the state before step i; the later steps can be redone in order. */
  const jump = useCallback((i) => change(d => jumpTo(d, i)), [change]);
  const setName = useCallback((name) => change(d => ({ ...d, name })), [change]);
  const revert = useCallback(async () => {
    const d = docRef.current;
    if (!d?.original) return;
    try {
      const [original] = sound(await openProject(d.original, { parseCff, pause: breather() }));
      if (docRef.current?.id !== d.id) return; // another project was opened meanwhile
      apply(now => keepExportNote(now, asOpened(original, d.original)), 'Back to the original font', { over: true });
    } catch (err) { toast.error(`Could not read the original: ${err?.message || err}`); }
  }, [apply, docRef]);

  return { doc, docRef, latest, projects, saved, saveError, retrySave, leaving, busy, setBusy, refreshList, addToList, save, openFont, openSaved, openBytes, openProjectObject, close, remove, rename, duplicate, apply, undo, redo, jump, setName, revert, endDrawing, selectionRef, uiRef, resumedUi: resumedUi.current };
}
