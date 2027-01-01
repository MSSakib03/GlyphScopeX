// The Studio's start page: make a new font, edit an open one, open a file, or carry on with a
// project kept on this device.

import TourOffer from './TourOffer';
import { useT } from '../fontlab/i18n';
import React, { useEffect, useRef, useState } from 'react';
import { Plus, LoaderCircle, FilePen, FolderOpen, Combine, Spline, Layers, MoreHorizontal, Trash2, Copy, Download, Archive, Pencil, Brush, GraduationCap, Type } from 'lucide-react';
import { Button } from '../components/UIComponents';
import { cn } from '../utils/utils';
import ProjectFace from '../components/ProjectFace';
import { howFar, when } from '../components/projectWords';
import BackupPanel from '../desktop/BackupPanel';
import FontsHere from '../desktop/FontsHere';
import { canListFonts } from '../desktop/installedFonts';
import TrialFonts from '../desktop/TrialFonts';
import { menuKeys, useDismiss, useMenuFocus } from './useDismiss';

const ProjectCard = ({ pr, busy, onOpen, onRename, onDuplicate, onDownload, onDelete }) => {
  const [menu, setMenu] = useState(false);
  const ref = useRef(null);
  useDismiss(menu, () => setMenu(false), ref);
  const list = useRef(null); useMenuFocus(list, menu);
  const opening = busy === pr.id;
  return (
    <div className="group relative rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 hover:border-brand-300 dark:hover:border-brand-700 transition-colors">
      <button type="button" onClick={onOpen} disabled={!!busy} aria-busy={opening || undefined} className="w-full text-left rounded-2xl overflow-hidden disabled:cursor-default">
        <ProjectFace pr={pr} opening={opening} className="h-24 sm:h-28" />
        <span className="block px-3.5 pt-3 pb-3.5">
          <span className="block text-sm font-semibold text-gray-900 dark:text-white truncate">{pr.name}</span>
          <span className="block text-xs text-gray-500 dark:text-gray-400 mt-0.5 truncate">{howFar(pr)} · {when(pr.updatedAt)}</span>
          {pr.sourceName && <span className="block text-xs text-gray-500 dark:text-gray-400 truncate">from {pr.sourceName}</span>}
        </span>
      </button>
      <div ref={ref} className="absolute top-2 right-2">
        <button type="button" aria-haspopup="menu" aria-expanded={menu} aria-label={`More for ${pr.name}`} onClick={() => setMenu(m => !m)} className="p-1.5 [@media(pointer:coarse)]:p-3 rounded-lg bg-white/80 dark:bg-gray-900/80 text-gray-600 dark:text-gray-300 hover:bg-white hover:text-gray-900 dark:hover:bg-gray-800 dark:hover:text-white"><MoreHorizontal size={16} /></button>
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

const SHOWN = 8; // (the rest on a press: the ways to begin stay in sight)
const OPENS = 'A font (TTF, OTF, WOFF, WOFF2), a Glyphs file, a UFO or designspace zip, a Studio project (.gsx) or a backup of all projects (ZIP). Or drop it on this page.';
const tile = 'flex flex-col items-start text-left p-4 sm:p-5 rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900';
const press = 'hover:border-brand-400 dark:hover:border-brand-600 transition-colors disabled:opacity-60';
const tileName = 'flex items-center gap-2 text-base font-semibold text-gray-900 dark:text-white';
const tileText = 'mt-1 text-sm text-gray-600 dark:text-gray-300'; const tint = 'shrink-0 text-brand-600 dark:text-brand-400';

const StudioHome = ({ fontList, activeFontId, projects, busy, share = 0, many = null, onBackUp, onNew, onJustDraw, onBasics, onEditFont, onOpenFiles, onOpenProject, onRename, onDuplicate, onDownload, onDelete, onJoin, onVariable, onBatch }) => {
  const t = useT();
  const [pick, setPick] = useState('');
  const chosen = fontList.find(f => String(f.id) === pick) || fontList.find(f => f.id === activeFontId) || fontList[fontList.length - 1] || null;
  const fileRef = useRef(null);
  const [drag, setDrag] = useState(false);
  // a drag given up with Esc, or let go elsewhere, leaves no ring
  useEffect(() => { const off = () => setDrag(false); ['dragend', 'drop'].forEach(k => window.addEventListener(k, off)); return () => ['dragend', 'drop'].forEach(k => window.removeEventListener(k, off)); }, []);

  const [all, setAll] = useState(false);
  const doing = busy === 'file' ? (many ? t('Bringing back {n} of {of}…', many) : share > 0 ? t('Reading glyphs… {n}%', { n: Math.round(share * 100) }) : t('Opening…')) : busy === 'draw' ? t('Laying out the letters…') : null;
  const scripts = (row, one, big) => <div className={row} role="group" aria-label={t('Just draw, in which language')}>{[['lang:bn', 'অ', 'Bangla'], ['lang:en', 'A', 'English'], ['lang:hi', 'अ', 'Hindi'], ['lang:ar', 'ب', 'Arabic']].map(([id, ch, name]) => <button key={id} type="button" disabled={!!busy} onClick={() => onJustDraw([id])} aria-label={t('Just draw: {n}', { n: name })} className={cn(one, 'transition-colors disabled:opacity-50')}><span className={big}>{ch}</span> {t(name)}</button>)}</div>;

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
        <header className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <div className="min-w-0 flex-1 basis-56">
            <h1 className="text-2xl font-semibold text-gray-900 dark:text-white">{t(projects.length ? 'Your fonts' : 'Make your first font')}</h1>
            <p className="text-sm text-gray-600 dark:text-gray-300">{t(projects.length ? 'Saved on this device as you work.' : 'Choose a script and the first letter opens, with a brush in your hand.')}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2 max-sm:w-full">
            {projects.length > 0 && <Button variant="secondary" onClick={() => fileRef.current?.click()} disabled={!!busy} title={OPENS} className="min-h-11 max-sm:flex-1"><FolderOpen size={17} aria-hidden="true" /> {t('Open a file')}</Button>}
            {projects.length > 0 && <Button onClick={onNew} disabled={!!busy} className="min-h-11 px-5 max-sm:flex-1"><Plus size={17} aria-hidden="true" /> {t('New font')}</Button>}
          </div>
          <input ref={fileRef} type="file" multiple hidden accept=".ttf,.otf,.woff,.woff2,.ttc,.otc,.zip,.ufoz,.glyphs,.gsx,.json" onChange={(e) => { const f = [...(e.target.files || [])]; e.target.value = ''; if (f.length) onOpenFiles(f); }} />
        </header>

        {doing && <p role="status" className="-mt-4 flex items-center gap-2 text-sm text-gray-700 dark:text-gray-200"><LoaderCircle size={16} className="animate-spin" aria-hidden="true" /> {doing}</p>}

        {projects.length > 0 ? (
          <section aria-label={t('Your fonts')} className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
            {(all ? projects : projects.slice(0, SHOWN)).map(pr => (
              <ProjectCard key={pr.id} pr={pr} busy={busy} onOpen={() => onOpenProject(pr.id)} onRename={() => onRename(pr)} onDuplicate={() => onDuplicate(pr.id)} onDownload={() => onDownload(pr.id)} onDelete={() => onDelete(pr)} />
            ))}
            {!all && projects.length > SHOWN && <button type="button" onClick={() => setAll(true)} className="col-span-full justify-self-start min-h-10 text-sm font-medium text-brand-700 dark:text-brand-300 hover:underline">{t('Show all {n}', { n: projects.length })}</button>}
          </section>
        ) : (
          <section className="rounded-3xl bg-brand-700 dark:bg-brand-900 text-white p-5 sm:p-8">
            {scripts('grid grid-cols-2 sm:grid-cols-4 gap-3', 'flex flex-col items-center justify-center gap-1 h-28 sm:h-32 rounded-2xl bg-white text-gray-900 hover:bg-brand-50 font-medium', 'text-4xl sm:text-5xl leading-tight')}
            <div className="mt-5 flex flex-wrap gap-3">
            <button type="button" onClick={onNew} disabled={!!busy} className="inline-flex items-center gap-2 min-h-11 px-4 rounded-xl border border-white/50 hover:bg-white/10 text-sm font-semibold"><Plus size={17} aria-hidden="true" /> {t('New font')}<span className="font-normal text-white/85 max-sm:hidden">{t('in any other language, with a style of your choice')}</span></button>
            <button type="button" onClick={() => fileRef.current?.click()} disabled={!!busy} title={OPENS} className="inline-flex items-center gap-2 min-h-11 px-4 rounded-xl border border-white/50 hover:bg-white/10 text-sm font-semibold"><FolderOpen size={17} aria-hidden="true" /> {t('Open a file')}</button>
            </div>
          </section>
        )}

        <TourOffer />

        <section className="grid sm:grid-cols-2 gap-3">
          {projects.length > 0 && (
            <div className={tile}>
              <h2 className={tileName}><Brush size={18} aria-hidden="true" className={tint} /> {t('Just draw')}</h2>
              <p className={tileText}>{t('One press, and the first letter is open.')}</p>
              {scripts('mt-3 flex flex-wrap gap-2', 'inline-flex items-center gap-1.5 h-10 px-3 rounded-full border border-gray-200 dark:border-gray-700 text-sm text-gray-900 dark:text-gray-100 hover:border-brand-500', 'text-lg leading-none')}
            </div>
          )}
          <button type="button" onClick={onBasics} disabled={!!busy} className={cn(tile, press, !projects.length && !fontList.length && 'sm:col-span-2')}>
            <span className={tileName}><GraduationCap size={18} aria-hidden="true" className={tint} /> {t('Learn by doing')}</span>
            <span className={tileText}>{t('Seven tasks of a minute each in a small font, from the first stroke to its own name.')}</span>
          </button>
          {fontList.length > 0 && (
            <div className={tile}>
              <h2 className={tileName}><FilePen size={18} aria-hidden="true" className={tint} /> {t('Edit an open font')}</h2>
              <div className="mt-3 flex gap-2">
                <select aria-label="Font to edit" value={chosen ? String(chosen.id) : ''} onChange={(e) => setPick(e.target.value)} className="flex-1 min-w-0 h-10 text-sm px-2 rounded-lg bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-gray-100">
                  {fontList.map(f => <option key={f.id} value={f.id}>{f.name}{f.projectId ? ' (edited)' : ''}</option>)}
                </select>
                <Button onClick={() => chosen && onEditFont(chosen)} disabled={!chosen || !!busy} aria-busy={busy === 'font' || undefined}>{busy === 'font' ? <><LoaderCircle size={14} className="animate-spin" aria-hidden="true" /> {t('Opening…')}</> : t('Edit')}</Button>
              </div>
            </div>
          )}
        </section>
        <TrialFonts quiet className="-mt-4" />

        <section>
          <h2 className="text-base font-semibold text-gray-900 dark:text-white mb-3">{t('From fonts you have')}</h2>
          <div className="grid sm:grid-cols-2 gap-3">
            {canListFonts() && <div className={tile}><h2 className={tileName}><Type size={18} aria-hidden="true" className={tint} /> {t('A font installed here')}</h2><p className={cn(tileText, 'mb-3')}>{t('Change a copy of it; the installed one stays as it is.')}</p><FontsHere onFiles={onOpenFiles} disabled={!!busy} /></div>}
            {[[Combine, 'Join two fonts', 'Arabic, Devanagari or Bengali from one font and Latin from another, as one font.', onJoin], [Spline, 'Make a variable font', 'Light and Bold become one font with a weight slider.', onVariable], [Layers, 'Fix many fonts at once', 'Line spacing, names and licence for a whole family.', onBatch]].map(([wayIcon, title, text, fn]) => { const WayIcon = wayIcon; return (
              <button key={title} type="button" onClick={fn} className={cn(tile, press)}>
                <span className={tileName}><WayIcon size={18} aria-hidden="true" className={tint} /> {t(title)}</span>
                <span className={tileText}>{t(text)}</span>
              </button>
            )})}
          </div>
        </section>

        {projects.length > 0 && (
          <section className="pt-5 border-t border-gray-200 dark:border-gray-800">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
              <p className="min-w-0 flex-1 basis-64 text-sm text-gray-600 dark:text-gray-300">{t('Projects are kept on this device only. A backup keeps them safe if this device is lost or its data is cleared.')}</p>
              <Button variant="secondary" onClick={onBackUp} disabled={!!busy} aria-busy={busy === 'backup' || undefined} title={t('Every project in one ZIP, to keep on a drive or on another device. Open the ZIP here to bring them back.')}>{busy === 'backup' ? <LoaderCircle size={14} className="animate-spin" aria-hidden="true" /> : <Archive size={14} aria-hidden="true" />} {busy === 'backup' && many ? t('Backing up {n} of {of}…', many) : t('Back up all')}</Button>
            </div>
            <BackupPanel className="mt-4" />
          </section>
        )}
      </div>
    </div>
  );
};

export default StudioHome;
