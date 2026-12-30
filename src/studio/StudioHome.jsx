// The Studio's start page: make a new font, edit an open one, open a file, or carry on with a
// project kept on this device.

import TourOffer from './TourOffer';
import { useT } from '../fontlab/i18n';
import React, { useEffect, useRef, useState } from 'react';
import { Plus, LoaderCircle, FilePen, FolderOpen, Combine, Spline, Layers, MoreHorizontal, Trash2, Copy, Download, Archive, Pencil, PenTool, BookOpen, Brush, GraduationCap } from 'lucide-react';
import { Button } from '../components/UIComponents';
import { cn, plural } from '../utils/utils';
import BackupPanel from '../desktop/BackupPanel';
import FontsHere from '../desktop/FontsHere';
import { canListFonts } from '../desktop/installedFonts';
import TrialFonts from '../desktop/TrialFonts';
import { menuKeys, useDismiss, useMenuFocus } from './useDismiss';

const when = (t) => {
  if (!t) return '';
  const d = new Date(t);
  const today = new Date();
  return d.toDateString() === today.toDateString() ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : d.toLocaleDateString([], { day: 'numeric', month: 'short', year: d.getFullYear() === today.getFullYear() ? undefined : 'numeric' });
};

const ProjectCard = ({ pr, busy, onOpen, onRename, onDuplicate, onDownload, onDelete }) => {
  const [menu, setMenu] = useState(false);
  const ref = useRef(null);
  useDismiss(menu, () => setMenu(false), ref);
  const list = useRef(null); useMenuFocus(list, menu);
  const opening = busy === pr.id;
  return (
    <div className="group relative rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 hover:border-brand-300 dark:hover:border-brand-700 transition-colors">
      <button type="button" onClick={onOpen} disabled={!!busy} aria-busy={opening || undefined} className="w-full text-left p-4 pr-10 disabled:cursor-default">
        <span className="block w-10 h-10 mb-3 rounded-lg bg-brand-50 dark:bg-brand-950/60 text-brand-700 dark:text-brand-300 flex items-center justify-center text-lg font-semibold">{opening ? <LoaderCircle size={18} className="animate-spin" aria-hidden="true" /> : [...(pr.name || '').trim()][0]?.toUpperCase() || '?'}</span>
        <span className="block text-sm font-semibold text-gray-900 dark:text-white truncate">{pr.name}</span>
        <span className="block text-xs text-gray-500 dark:text-gray-400 mt-0.5 truncate">{plural(pr.glyphCount || 0, 'glyph')} · {when(pr.updatedAt)}</span>
        {pr.sourceName && <span className="block text-[11px] text-gray-500 dark:text-gray-400 truncate mt-0.5">from {pr.sourceName}</span>}
      </button>
      <div ref={ref} className="absolute top-2 right-2">
        <button type="button" aria-haspopup="menu" aria-expanded={menu} aria-label={`More for ${pr.name}`} onClick={() => setMenu(m => !m)} className="p-1.5 rounded-md text-gray-500 dark:text-gray-400 hover:text-gray-700 hover:bg-gray-100 dark:hover:bg-gray-800 dark:hover:text-gray-200"><MoreHorizontal size={16} /></button>
        {menu && (
          <div ref={list} role="menu" onKeyDown={menuKeys} className="absolute right-0 top-full mt-1 z-20 w-40 py-1 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-xl text-sm">
            {[[Pencil, 'Rename', onRename], [Copy, 'Duplicate', onDuplicate], [Download, 'Download (.gsx)', onDownload], [Trash2, 'Delete', onDelete]].map(([menuIcon, label, fn]) => { const MenuIcon = menuIcon; return (
              <button key={label} type="button" role="menuitem" onClick={() => { setMenu(false); fn(); }} className={cn('w-full flex items-center gap-2 px-3 py-1.5 text-left hover:bg-gray-50 dark:hover:bg-gray-800', label === 'Delete' ? 'text-red-600 dark:text-red-400' : 'text-gray-700 dark:text-gray-200')}><MenuIcon size={14} /> {label}</button>
            )})}
          </div>
        )}
      </div>
    </div>
  );
};

const StudioHome = ({ fontList, activeFontId, projects, busy, share = 0, many = null, onBackUp, onNew, onJustDraw, onBasics, onEditFont, onOpenFiles, onOpenProject, onRename, onDuplicate, onDownload, onDelete, onJoin, onVariable, onBatch }) => {
  const t = useT();
  const [pick, setPick] = useState('');
  const chosen = fontList.find(f => String(f.id) === pick) || fontList.find(f => f.id === activeFontId) || fontList[fontList.length - 1] || null;
  const fileRef = useRef(null);
  const [drag, setDrag] = useState(false);
  // a drag given up with Esc, or let go elsewhere, leaves no ring
  useEffect(() => { const off = () => setDrag(false); ['dragend', 'drop'].forEach(k => window.addEventListener(k, off)); return () => ['dragend', 'drop'].forEach(k => window.removeEventListener(k, off)); }, []);

  return (
    <div
      className={cn('h-full overflow-y-auto custom-scrollbar', drag && 'ring-2 ring-inset ring-brand-400')}
      onDragOver={(e) => { if (e.dataTransfer?.types?.includes('Files')) { e.preventDefault(); e.stopPropagation(); setDrag(true); } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDrag(false); }}
      onDrop={(e) => {
        // the Studio opens it: not the app too, which takes fonts only (it is told that the dragging is over)
        e.preventDefault(); e.stopPropagation(); setDrag(false); window.dispatchEvent(new Event('dragend'));
        if (e.dataTransfer.files?.length) onOpenFiles([...e.dataTransfer.files]);
      }}
    >
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-10 space-y-8 animate-fade-in">
        <header className="flex items-center gap-3">
          <span className="w-10 h-10 shrink-0 rounded-xl bg-brand-600 text-white flex items-center justify-center"><PenTool size={20} /></span>
          <div>
            <h1 className="text-xl font-semibold text-gray-900 dark:text-white">{t('Studio')}</h1>
            <p className="text-sm text-gray-500 dark:text-gray-400">{t('Make a font from nothing, or change one you have. Everything stays on this device.')}</p>
          </div>
        </header>

        <TourOffer />

        <div className="grid sm:grid-cols-3 gap-3">
          <button type="button" onClick={onNew} className="flex flex-col items-start text-left p-5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white transition-colors shadow-sm">
            <Plus size={22} />
            <span className="block mt-3 text-base font-semibold">{t('New font')}</span>
            <span className="block text-sm text-white/80">{t('Any language or script: pick the languages, and the Studio sets up the letters, proportions and rules.')}</span>
          </button>
          <div className="p-5 rounded-xl border border-brand-300 dark:border-brand-800 bg-brand-50/60 dark:bg-brand-950/40">
            <Brush size={22} className="text-brand-600 dark:text-brand-400" />
            <span className="block mt-3 text-base font-semibold text-gray-900 dark:text-white">{t('Just draw')}</span>
            <span className="block text-sm text-gray-600 dark:text-gray-300">{busy === 'draw' ? t('Laying out the letters…') : t('One press: the first letter opens with the brush in your hand.')}</span>
            <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label={t('Just draw, in which language')}>{[['lang:bn', 'অ', 'Bangla'], ['lang:en', 'A', 'English'], ['lang:hi', 'अ', 'Hindi'], ['lang:ar', 'ب', 'Arabic']].map(([id, ch, name]) => <button key={id} type="button" disabled={!!busy} onClick={() => onJustDraw([id])} aria-label={t('Just draw: {n}', { n: name })} className="inline-flex items-center gap-1.5 h-10 px-3 rounded-full border border-brand-300 dark:border-brand-700 bg-white dark:bg-gray-900 text-sm text-gray-900 dark:text-gray-100 hover:border-brand-500 disabled:opacity-50"><span className="text-lg leading-none">{ch}</span> {t(name)}</button>)}</div>
          </div>
          <button type="button" onClick={onBasics} disabled={!!busy} className="flex flex-col items-start text-left p-5 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 hover:border-brand-300 dark:hover:border-brand-700 transition-colors">
            <GraduationCap size={22} className="text-brand-600 dark:text-brand-400" />
            <span className="block mt-3 text-base font-semibold text-gray-900 dark:text-white">{t('Learn by doing')}</span>
            <span className="block text-sm text-gray-500 dark:text-gray-400">{t('Seven tasks of a minute each in a small font, from the first stroke to its own name. The Studio sees when one is done.')}</span>
          </button>
          {fontList.length > 0 && (
            <div className="p-5 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900">
              <FilePen size={22} className="text-brand-600 dark:text-brand-400" />
              <span className="block mt-3 text-base font-semibold text-gray-900 dark:text-white">{t('Edit an open font')}</span>
              <div className="mt-2 flex gap-2">
                <select aria-label="Font to edit" value={chosen ? String(chosen.id) : ''} onChange={(e) => setPick(e.target.value)} className="flex-1 min-w-0 text-sm px-2 py-1.5 rounded-lg bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-gray-100">
                  {fontList.map(f => <option key={f.id} value={f.id}>{f.name}{f.projectId ? ' (edited)' : ''}</option>)}
                </select>
                <Button size="sm" onClick={() => chosen && onEditFont(chosen)} disabled={!chosen || !!busy} aria-busy={busy === 'font' || undefined}>{busy === 'font' ? <><LoaderCircle size={14} className="animate-spin" aria-hidden="true" /> {t('Opening…')}</> : t('Edit')}</Button>
              </div>
            </div>
          )}
          <button type="button" onClick={() => fileRef.current?.click()} disabled={!!busy} className={cn('flex flex-col items-start text-left p-5 rounded-xl border border-dashed border-gray-300 dark:border-gray-700 hover:border-brand-400 bg-white/50 dark:bg-gray-900/50 transition-colors', fontList.length ? 'sm:col-span-2' : 'sm:col-span-3')}>
            <FolderOpen size={22} className="text-brand-600 dark:text-brand-400" />
            <span className="block mt-3 text-base font-semibold text-gray-900 dark:text-white">{busy === 'file' && many ? t('Bringing back {n} of {of}…', many) : busy === 'file' && share > 0 ? t('Reading glyphs… {n}%', { n: Math.round(share * 100) }) : t(busy === 'file' ? 'Opening…' : 'Open a file')}</span>
            <span className="block text-sm text-gray-500 dark:text-gray-400">{t('A font (TTF, OTF, WOFF, WOFF2), a Glyphs file, a UFO or designspace zip, a Studio project (.gsx) or a backup of all projects (ZIP). Or drop it here.')}</span>
          </button>
          <input ref={fileRef} type="file" multiple hidden accept=".ttf,.otf,.woff,.woff2,.ttc,.otc,.zip,.ufoz,.glyphs,.gsx,.json" onChange={(e) => { const f = [...(e.target.files || [])]; e.target.value = ''; if (f.length) onOpenFiles(f); }} />
        </div>
        {canListFonts() && <div className="-mt-5 flex flex-wrap items-center gap-2 text-xs text-gray-500 dark:text-gray-400"><FontsHere onFiles={onOpenFiles} disabled={!!busy} /><span>{t('Open a font that is installed here, without looking for its file.')}</span></div>}
        <TrialFonts quiet className="-mt-4" />

        <section>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mb-3">
            <h2 className="text-sm font-semibold text-gray-900 dark:text-white">{t('Continue')}</h2>
            {projects.length > 0 && <Button size="sm" variant="secondary" className="ml-auto" onClick={onBackUp} disabled={!!busy} aria-busy={busy === 'backup' || undefined} title={t('Every project in one ZIP, to keep on a drive or on another device. Open the ZIP here to bring them back.')}>{busy === 'backup' ? <LoaderCircle size={14} className="animate-spin" aria-hidden="true" /> : <Archive size={14} aria-hidden="true" />} {busy === 'backup' && many ? t('Backing up {n} of {of}…', many) : t('Back up all')}</Button>}
          </div>
          {projects.length > 0 && <p className="-mt-2 mb-3 text-xs text-gray-500 dark:text-gray-400">{t('Projects are kept on this device only. A backup keeps them safe if this device is lost or its data is cleared.')}</p>}
          {projects.length > 0 && <BackupPanel className="-mt-1 mb-4" />}
          {projects.length ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
              {projects.map(pr => (
                <ProjectCard key={pr.id} pr={pr} busy={busy} onOpen={() => onOpenProject(pr.id)} onRename={() => onRename(pr)} onDuplicate={() => onDuplicate(pr.id)} onDownload={() => onDownload(pr.id)} onDelete={() => onDelete(pr)} />
              ))}
            </div>
          ) : <p className="text-sm text-gray-500 dark:text-gray-400">{t('Fonts you make or edit appear here, saved as you work.')}</p>}
        </section>

        <section>
          <h2 className="text-sm font-semibold text-gray-900 dark:text-white mb-3">{t('More ways to make a font')}</h2>
          <div className="grid sm:grid-cols-3 gap-3">
            {[[Combine, 'Join two fonts', 'Arabic, Devanagari or Bengali from one font and Latin from another, as one font.', onJoin], [Spline, 'Variable font from fonts', 'Light and Bold become one font with a weight slider.', onVariable], [Layers, 'Fix many fonts at once', 'Line spacing, names and licence for a whole family.', onBatch]].map(([wayIcon, title, text, fn]) => { const WayIcon = wayIcon; return (
              <button key={title} type="button" onClick={fn} className="flex flex-col items-start text-left p-4 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 hover:border-brand-300 dark:hover:border-brand-700 transition-colors">
                <WayIcon size={18} className="text-brand-600 dark:text-brand-400" />
                <span className="block mt-2 text-sm font-semibold text-gray-900 dark:text-white">{t(title)}</span>
                <span className="block text-xs text-gray-500 dark:text-gray-400">{t(text)}</span>
              </button>
            )})}
          </div>
        </section>
      </div>
    </div>
  );
};

export default StudioHome;
