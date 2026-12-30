// Versions of the whole font: keep it as it is under a name, see which letters are different now, side by side, and go back.
// The versions lie on this device beside the project (versionStore.js) and travel in its .gsx file and in the backup.
// Going back is one change, so Undo takes it back; what the font was before is kept as a version too.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, History, Pencil, RotateCcw, Save, Trash2, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { Button, DialogPanel } from '../components/UIComponents';
import { cn, plural } from '../utils/utils';
import { compiling, openProject } from '../fontlab/engine/project';
import { breather, inPieces } from '../fontlab/engine/pieces';
import { compareFonts, nextFontVersion, shownGlyph } from '../fontlab/engine/fontVersions';
import { readyForFont } from '../fontlab/engine/layerOps';
import { MAX_FONT_VERSIONS, addVersions, dropVersions, listVersions, loadVersion, renameVersionOf, roomFor } from '../fontlab/versionStore';
import GlyphThumb from './GlyphThumb';
import { glyphWord } from './glyphWords';
import { parseCff, saveFault } from './useProjectDoc';
import { dialogBody, dialogFit, fieldCls } from './styles';
import { useEscape } from './toolHelpers';

const PAGE = 48; // letters shown at first, and more with each press
const when = (at) => { try { return new Date(at).toLocaleString([], { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch { return ''; } };
const icon = 'w-8 h-8 [@media(pointer:coarse)]:w-10 [@media(pointer:coarse)]:h-10 shrink-0 inline-flex items-center justify-center rounded-md text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800';
const WHAT = { drawing: 'drawing', width: 'width', code: 'character', colour: 'colours' };

/** Keep the project as a version. Null when there is no room for one more. */
const keepNow = async (doc, project, name, { auto = false } = {}) => {
  const room = roomFor(await listVersions(doc.id)); if (!room) return null;
  const bytes = await inPieces(compiling(project, { forStorage: true })); const [made] = await addVersions(doc.id, [{ name, at: Date.now(), auto, glyphs: project.glyphs.filter(g => !g.removed).length, bytes }]);
  if (room.length) await dropVersions(room); return made;
};

const Pair = ({ item, now, then, onOpen }) => {
  const [a, b] = [item.then === null ? null : shownGlyph(then, item.then), item.now === null ? null : shownGlyph(now, item.now)]; const fit = { contours: [...(a?.contours || []), ...(b?.contours || [])], advance: Math.max(a?.advance || 0, b?.advance || 0) };
  const word = glyphWord(b ? now : then, b ? now.glyphs[item.now] : then.glyphs[item.then]);
  const side = (d, label) => <span className="block min-w-0"><span className="block h-20 rounded bg-gray-50 dark:bg-gray-950">{d && <GlyphThumb {...d} fit={fit} label={`${word}, ${label}`} className="w-full h-20" />}</span><span className="block text-[11px] text-center text-gray-600 dark:text-gray-400">{d ? label : 'Not there'}</span></span>;
  const text = item.kind === 'new' ? 'Came since' : item.kind === 'gone' ? 'Not in the font now' : `Other ${item.what.map(w => WHAT[w] || w).join(', ')}`;
  return (
    <li data-changed={item.name} className="rounded-lg border border-gray-200 dark:border-gray-800 p-2">
      <div className="grid grid-cols-2 gap-1">{side(a, 'Then')}{side(b, 'Now')}</div>
      <div className="mt-1 flex items-center gap-1 text-xs"><span className="min-w-0 flex-1"><span className="block truncate font-medium text-gray-900 dark:text-white" title={item.name}>{word}{word !== item.name && <span className="font-normal text-gray-600 dark:text-gray-400"> · {item.name}</span>}</span><span className="block truncate text-[11px] text-gray-600 dark:text-gray-400" title={text}>{text}</span></span>
        {item.now !== null && <button type="button" onClick={() => onOpen(item.now)} aria-label={`Open ${word}`} className="shrink-0 h-8 [@media(pointer:coarse)]:h-10 px-2 rounded text-xs font-medium text-brand-700 dark:text-brand-300 hover:bg-brand-50 dark:hover:bg-gray-800">Open</button>}</div>
    </li>
  );
};

/** @param {object} doc  the open document  @param restore  (project of the version, label) → truthy when the font changed  @param onOpen  (gid) => void */
const FontVersions = ({ doc, restore, onOpen, onClose }) => {
  const { project } = doc; const [list, setList] = useState(null); const [name, setName] = useState(''); const [busy, setBusy] = useState('');
  const [picked, setPicked] = useState(null); const [naming, setNaming] = useState(null); const [sure, setSure] = useState(null);
  const [then, setThen] = useState(null); // { id, project } of the version that is looked at
  const [diff, setDiff] = useState(null); // { id, of: the project it was compared with, letters, other }
  const [share, setShare] = useState(0); const [shown, setShown] = useState(PAGE); const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEscape(() => { if (busy !== 'back') onClose(); });
  const read = useCallback(() => listVersions(doc.id).then(l => alive.current && setList(l)), [doc.id]);
  useEffect(() => { read().catch((err) => { setList([]); toast.error(`The versions could not be read: ${err?.message || err}`, { id: 'font-versions' }); }); }, [read]);
  const fail = (err) => { console.error(err); toast.error(`That didn’t work: ${saveFault(err)}`, { id: 'font-versions' }); };
  const keep = async () => {
    setBusy('keep'); const own = name.trim() || nextFontVersion(list || []);
    try { const made = await keepNow(doc, project, own); if (!made) { toast.error(`${MAX_FONT_VERSIONS} versions are kept already. Delete one first.`, { id: 'font-versions' }); return; } setName(''); await read(); toast.success(`Kept as “${own}”.`, { id: 'font-versions' }); }
    catch (err) { fail(err); } finally { if (alive.current) setBusy(''); }
  };
  const pick = (id) => { setPicked(id === picked ? null : id); setShown(PAGE); setSure(null); };
  // the version is opened, then compared, a piece at a time
  useEffect(() => {
    if (!picked) return undefined; let off = false;
    (async () => {
      try {
        let old = then?.id === picked ? then.project : null; setShare(0);
        if (!old) { const bytes = await loadVersion(picked); if (!bytes) throw new Error('this version is no longer on this device'); const { damaged: _, ...p } = await openProject(bytes, { parseCff, pause: breather() }); old = doc.original ? { ...p, opened: true } : p; if (off) return; setThen({ id: picked, project: old }); }
        await Promise.all([readyForFont(project), readyForFont(old)]); if (off) return;
        const res = await inPieces(compareFonts(project, old), { stop: () => off, step: v => !off && setShare(v) }); if (res && !off) setDiff({ id: picked, of: project, ...res });
      } catch (err) { if (!off) { fail(err); setPicked(null); } }
    })();
    return () => { off = true; };
  }, [picked, project]); // eslint-disable-line react-hooks/exhaustive-deps
  const v = list?.find(x => x.id === picked) || null; const res = v && diff?.id === v.id && diff.of === project && then?.id === v.id ? diff : null; const same = res && !res.letters.length && !res.other.length;
  const back = async () => {
    setBusy('back');
    try {
      // (Undo brings it back while the project is open; kept as a version it can be found next week as well)
      const kept = await keepNow(doc, project, `Before “${v.name}” was put back`, { auto: true }); if (!kept) toast(`What the font was is in Undo only: ${MAX_FONT_VERSIONS} versions are kept already.`, { id: 'font-room' });
      if (restore(then.project, `Back to the version “${v.name}”`)) toast.success(`The font is as in “${v.name}” again. Undo takes that back.`, { id: 'font-versions', duration: 6000 });
      onClose();
    } catch (err) { fail(err); if (alive.current) setBusy(''); }
  };
  const rename = async () => { const { id, text } = naming; setNaming(null); if (!text.trim()) return; try { await renameVersionOf(id, text.trim()); await read(); } catch (err) { fail(err); } };
  const drop = async (id) => { if (sure !== id) { setSure(id); return; } try { await dropVersions([id]); setSure(null); if (picked === id) setPicked(null); await read(); } catch (err) { fail(err); } };
  return (
    <div className="fixed inset-0 z-[70] bg-gray-950/40 flex items-start justify-center pt-[5vh] px-2 sm:px-3" onPointerDown={(e) => { if (e.target === e.currentTarget && busy !== 'back') onClose(); }}>
      <DialogPanel role="dialog" aria-modal="true" aria-label="Versions of the font" className={cn(dialogFit, 'touch-40 w-full max-w-4xl rounded-xl bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 shadow-2xl overflow-hidden')}>
        <div className="shrink-0 flex items-center gap-2 pl-4 pr-2 h-12 border-b border-gray-100 dark:border-gray-800"><History size={16} className="text-brand-600 dark:text-brand-400" /><h2 className="flex-1 text-sm font-semibold text-gray-900 dark:text-white">Versions of the font</h2><button type="button" onClick={onClose} disabled={busy === 'back'} aria-label="Close" className={icon}><X size={16} /></button></div>
        <div className={cn(dialogBody, 'grid content-start md:grid-cols-[17rem,1fr]')}>
          <div className="p-3 space-y-3 border-b md:border-b-0 md:border-r border-gray-100 dark:border-gray-800">
            <form className="space-y-1.5" onSubmit={(e) => { e.preventDefault(); if (!busy) keep(); }}>
              <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} aria-label="Name of the version" placeholder={list ? nextFontVersion(list) : ''} className={fieldCls} />
              <Button type="submit" size="sm" disabled={!!busy || !list} className="w-full"><Save size={14} /> {busy === 'keep' ? 'Keeping…' : 'Keep the font as it is now'}</Button>
            </form>
            {list && !list.length && <p className="text-xs text-gray-600 dark:text-gray-400">Keep a version before a large change, or when a round of work is done. You can compare it with the font later, letter by letter, and go back to it.</p>}
            <ul className="space-y-1" aria-label="Kept versions">
              {(list || []).map(x => (
                <li key={x.id} className={cn('rounded-lg border', picked === x.id ? 'border-brand-400 bg-brand-50 dark:border-brand-700 dark:bg-brand-950/60' : 'border-gray-200 dark:border-gray-800')}>
                  {naming?.id === x.id ? (
                    <form className="flex items-center gap-1 p-1.5" onSubmit={(e) => { e.preventDefault(); rename(); }}><input autoFocus value={naming.text} maxLength={80} aria-label="New name" onChange={(e) => setNaming({ id: x.id, text: e.target.value })} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setNaming(null); } }} className={fieldCls} /><button type="submit" aria-label="Rename" className={icon}><Check size={15} /></button></form>
                  ) : (
                    <div className="flex items-center"><button type="button" aria-pressed={picked === x.id} onClick={() => pick(x.id)} className="min-w-0 flex-1 px-2.5 py-1.5 text-left"><span className="block truncate text-sm font-medium text-gray-900 dark:text-white" title={x.name}>{x.name}</span><span className="block text-[11px] text-gray-600 dark:text-gray-400">{when(x.at)}</span></button>
                      <button type="button" onClick={() => setNaming({ id: x.id, text: x.name })} aria-label={`Rename ${x.name}`} title="Rename" className={icon}><Pencil size={14} /></button>
                      <button type="button" onClick={() => drop(x.id)} onBlur={() => setSure(null)} aria-label={sure === x.id ? `Delete ${x.name} for good` : `Delete ${x.name}`} title={sure === x.id ? 'Press again to delete it' : 'Delete'} className={cn(icon, sure === x.id && 'w-auto px-2 text-xs font-medium text-red-700 dark:text-red-400')}>{sure === x.id ? 'Delete?' : <Trash2 size={14} />}</button></div>
                  )}
                </li>
              ))}
            </ul>
          </div>
          <div className="p-3 sm:p-4 min-w-0">
            {!v ? <p className="text-sm text-gray-600 dark:text-gray-400">{list?.length ? 'Choose a version to see what is different now.' : ''}</p> : !res ? <p role="status" className="text-sm text-gray-600 dark:text-gray-400">Comparing… {Math.round(share * 100)}%</p> : (
              <div className="space-y-3">
                <p role="status" data-diff className="text-sm text-gray-900 dark:text-white">{same ? 'No difference: the letters, kerning, features, names and settings are just as in this version.' : `${res.letters.length ? `${plural(res.letters.length, 'glyph')} ${res.letters.length === 1 ? 'is' : 'are'} different now` : 'Every glyph is the same'}${res.other.length ? `. Also changed: ${res.other.join(', ').toLowerCase()}` : ''}.`}</p>
                <ul className="grid grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-3 gap-2" aria-label="Glyphs that are different">{res.letters.slice(0, shown).map(item => <Pair key={`${item.kind}${item.name}`} item={item} now={project} then={then.project} onOpen={onOpen} />)}</ul>
                {res.letters.length > shown && <Button size="sm" variant="secondary" onClick={() => setShown(n => n + PAGE)}>Show more ({(res.letters.length - shown).toLocaleString()} left)</Button>}
              </div>
            )}
          </div>
        </div>
        <div className="shrink-0 flex flex-wrap items-center justify-end gap-2 px-4 py-2.5 border-t border-gray-100 dark:border-gray-800">
          <span className="flex-1 min-w-[10rem] text-[11px] text-gray-600 dark:text-gray-400">Kept on this device. The project file (.gsx) and the backup hold them too.</span>
          <Button size="sm" disabled={!res || !!busy} onClick={back}><RotateCcw size={14} /> {busy === 'back' ? 'Going back…' : 'Go back to this version'}</Button>
        </div>
      </DialogPanel>
    </div>
  );
};

export default FontVersions;
