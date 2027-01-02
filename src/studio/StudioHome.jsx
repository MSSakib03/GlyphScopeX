// The Studio before the canvas: one window with a bar at its side, where every way to a font has its own place, and one page for the
// place that is chosen (your fonts, open a file, learn, back up, and the builders that make a font of others).

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Archive, Blend, Check, Combine, Copy, Download, FolderOpen, GraduationCap, LayoutGrid, LoaderCircle, Menu, Moon, MoreHorizontal, Pencil, Plus, Search, SlidersHorizontal, Sun, Trash2, X } from 'lucide-react';
import { AppLogo } from '../components/UIComponents';
import { useT } from '../fontlab/i18n';
import { cn, plural } from '../utils/utils';
import { guideUrl } from '../utils/nav';
import ProjectFace from '../components/ProjectFace';
import { howFar, scriptsText, share as shareOf, when } from '../components/projectWords';
import { Letter } from '../components/Letter';
import { FIRST_LETTERS, SHOWN } from '../components/scriptLetters';
import BackupPanel from '../desktop/BackupPanel';
import FontsHere from '../desktop/FontsHere';
import { canListFonts } from '../desktop/installedFonts';
import TrialFonts from '../desktop/TrialFonts';
import { menuKeys, useDismiss, useMenuFocus } from './useDismiss';
import { TASKS } from './basicsTasks';
import { usualSet } from './scriptList';
import { box, darkBtn as dark, lightBtn as light, ring } from './frontUi';
import { tourLater, tourWaits } from './tour';
import TourOffer from './TourOffer';
import site from '../../site/pages.json';

const PLACES = [
  ['fonts', LayoutGrid, 'Your fonts'], ['open', FolderOpen, 'Open a file'], ['learn', GraduationCap, 'Learn to draw'], null,
  ['merge', Combine, 'Join two fonts'], ['variable', Blend, 'Variable font'], ['batch', SlidersHorizontal, 'Fix many fonts'],
];
const OPENS = '.ttf,.otf,.woff,.woff2,.ttc,.otc,.zip,.ufoz,.glyphs,.gsx,.json';

const Bar = ({ page, onPage, onNew, onLeave, busy, darkMode, onToggleDark }) => {
  const t = useT(); const [open, setOpen] = useState(false); const ref = useRef(null); useDismiss(open, () => setOpen(false), ref); const Theme = darkMode ? Sun : Moon;
  const go = (fn) => () => { setOpen(false); fn(); }; const row = cn('w-full flex items-center gap-3 h-10 md:h-9 px-3 rounded-lg text-row text-left transition-colors', ring); const here = PLACES.find(x => x?.[0] === page)?.[2] || 'Back up';
  const item = (place) => { const [id, , name] = place; const Icon = place[1]; return <button key={id} type="button" data-page={id} aria-current={page === id ? 'page' : undefined} onClick={go(() => onPage(id))} className={cn(row, page === id ? 'bg-wash font-semibold text-ink' : 'text-ink/85 hover:bg-wash')}><Icon size={17} strokeWidth={1.75} aria-hidden="true" className={page === id ? 'text-ink' : 'text-quiet'} /> {t(name)}</button>; };
  return (
    <aside ref={ref} className="relative z-20 shrink-0 md:w-[224px] bg-paper border-b md:border-b-0 md:border-r border-line flex md:flex-col md:h-full max-md:items-center max-md:h-14 max-md:px-4 max-md:gap-3">
      <div className="flex items-center gap-2.5 md:h-[60px] md:pt-1 md:pl-4 md:pr-2.5 flex-1 md:flex-none min-w-0">
        <AppLogo compact ink /><span className="text-row font-semibold text-ink truncate md:flex-1"><span className="md:hidden">{t(here)}</span><span className="max-md:hidden">Studio</span></span>
        {onToggleDark && <button type="button" onClick={onToggleDark} title={darkMode ? 'Switch to light theme' : 'Switch to dark theme'} aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'} className={cn('ml-auto h-10 w-10 hidden md:flex items-center justify-center rounded-lg text-quiet hover:text-ink hover:bg-wash', ring)}><Theme size={17} /></button>}
      </div>
      <button type="button" onClick={onNew} disabled={!!busy} className={cn(dark, 'md:hidden h-10 px-3.5 text-sm gap-1.5')}><Plus size={16} aria-hidden="true" /> {t('New font')}</button>
      <button type="button" aria-expanded={open} aria-controls="studio-places" aria-label={t('The Studio’s places')} onClick={() => setOpen(o => !o)} className={cn('md:hidden h-10 w-10 -mr-2 flex items-center justify-center rounded-lg text-ink', ring)}>{open ? <X size={20} /> : <Menu size={20} />}</button>
      <nav id="studio-places" aria-label="Studio" className={cn('md:flex-1 md:min-h-0 md:overflow-y-auto no-scrollbar flex flex-col gap-0.5 px-3 pb-3 md:pt-1', 'max-md:absolute max-md:inset-x-0 max-md:top-full max-md:bg-paper max-md:border-b max-md:border-line max-md:shadow-xl max-md:pt-3 max-md:max-h-[calc(100dvh-3.5rem)] max-md:overflow-y-auto', !open && 'max-md:hidden')}>
        <button type="button" onClick={go(onNew)} disabled={!!busy} className={cn(dark, 'shrink-0 h-[42px] mb-3 max-md:hidden')}><Plus size={17} aria-hidden="true" /> {t('New font')}</button>
        {PLACES.map((p) => (p ? item(p) : <h2 key="from" className="shrink-0 px-3 pt-3.5 pb-1 text-note font-medium text-quiet">{t('From fonts you have')}</h2>))}
        <div className="mt-auto pt-3 flex flex-col gap-0.5">
          {item(['backup', Archive, 'Back up'])}
          {onToggleDark && <button type="button" onClick={onToggleDark} className={cn(row, 'md:hidden text-ink/85 hover:bg-wash')}><Theme size={17} strokeWidth={1.75} aria-hidden="true" className="text-quiet" /> {t(darkMode ? 'Light theme' : 'Dark theme')}</button>}
          {onLeave && <button type="button" onClick={go(onLeave)} className={cn(row, 'text-ink/85 hover:bg-wash')}><ArrowLeft size={17} strokeWidth={1.75} aria-hidden="true" className="text-quiet" /> {t('Viewer and tools')}</button>}
        </div>
      </nav>
    </aside>
  );
};

const Card = ({ pr, busy, onOpen, onRename, onDuplicate, onDownload, onDelete }) => {
  const [menu, setMenu] = useState(false); const ref = useRef(null); useDismiss(menu, () => setMenu(false), ref); const list = useRef(null); useMenuFocus(list, menu); const opening = busy === pr.id; const far = shareOf(pr); const scripts = scriptsText(pr);
  return (
    <div className="group relative min-w-0">
      <button type="button" onClick={onOpen} disabled={!!busy} aria-busy={opening || undefined} title={pr.sourceName ? `${howFar(pr)}. From ${pr.sourceName}` : howFar(pr)} className={cn('w-full text-left rounded-xl disabled:cursor-default', ring, 'focus-visible:ring-offset-4 focus-visible:ring-offset-paper')}>
        <ProjectFace pr={pr} opening={opening} className="w-full h-[92px] 2xl:h-[112px] rounded-lg border border-line group-hover:border-quiet transition-colors" />
        <span className="mt-2 block text-sm leading-[18px] font-semibold text-ink truncate">{pr.name}</span>
        <span className="flex gap-2 text-fine text-quiet"><span className="min-w-0 flex-1 truncate">{scripts || howFar(pr)}</span><span className="shrink-0 max-sm:hidden">{when(pr.updatedAt)}</span></span>
        {far !== null && <span className="mt-1.5 block h-[2px] rounded-full bg-line overflow-hidden"><span className="sr-only">{howFar(pr)}</span><span aria-hidden="true" className="block h-full rounded-full bg-press " style={{ width: `${far ? Math.max(1.5, far * 100) : 0}%` }} /></span>}
      </button>
      <div ref={ref} className="absolute top-0 right-0">
        <button type="button" aria-haspopup="menu" aria-expanded={menu} aria-label={`More for ${pr.name}`} onClick={() => setMenu(m => !m)} className={cn('h-7 w-7 [@media(pointer:coarse)]:h-10 [@media(pointer:coarse)]:w-10 flex items-start justify-end pt-1 pr-2 rounded-lg text-quiet hover:text-ink', ring)}><MoreHorizontal size={17} /></button>
        {menu && (
          <div ref={list} role="menu" onKeyDown={menuKeys} className="absolute right-0 top-full mt-1 z-20 w-44 max-sm:w-40 p-1 rounded-xl border border-edge bg-paper shadow-xl text-sm">
            {[[Pencil, 'Rename', onRename], [Copy, 'Duplicate', onDuplicate], [Download, 'Download (.gsx)', onDownload], [Trash2, 'Delete', onDelete]].map((row) => { const Icon = row[0]; return (
              <button key={row[1]} type="button" role="menuitem" onClick={() => { setMenu(false); row[2](); }} className={cn('w-full flex items-center gap-2.5 px-2.5 min-h-9 [@media(pointer:coarse)]:min-h-10 rounded-lg text-left hover:bg-wash', row[1] === 'Delete' ? 'text-red-600 dark:text-red-400' : 'text-ink')}><Icon size={15} aria-hidden="true" /> {row[1]}</button>
            ); })}
          </div>
        )}
      </div>
    </div>
  );
};

/** A letter of each of twelve scripts: one press, and its first letter is open with the brush in hand. */
const JustDraw = ({ onJustDraw, busy }) => {
  const t = useT();
  return (
    <div role="group" aria-label={t('Just draw, in which script')} className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-3 max-w-[1080px]">
      {SHOWN.map(([id, name]) => <button key={id} type="button" disabled={!!busy} onClick={() => onJustDraw([usualSet(id)])} aria-label={t('Just draw: {n}', { n: name })} className={cn('group h-[92px] flex flex-col items-center justify-center gap-2.5 text-ink hover:border-quiet transition-colors disabled:opacity-50', box, ring)}><Letter of={FIRST_LETTERS[id]} className="h-8 w-12" /><span className="text-fine text-quiet group-hover:text-ink">{t(name)}</span></button>)}
    </div>
  );
};

const Top = ({ title, note, children }) => <header className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-3"><div className="min-w-0 flex-1 basis-64 flex flex-wrap items-baseline gap-x-4 gap-y-1"><h1 tabIndex={-1} className="text-title font-semibold text-ink focus:outline-none">{title}</h1>{note && <p className="text-sm text-quiet">{note}</p>}</div>{children}</header>;
const Head = ({ children }) => <h2 className="mb-3 text-base font-semibold text-ink">{children}</h2>;

const Fonts = ({ projects, busy, onNew, onJustDraw, onPick, onOpenProject, onRename, onDuplicate, onDownload, onDelete }) => {
  const t = useT(); const [find, setFind] = useState(''); const q = find.trim().toLowerCase(); const shown = useMemo(() => (q ? projects.filter(pr => `${pr.name} ${scriptsText(pr)}`.toLowerCase().includes(q)) : projects), [projects, q]);
  if (!projects.length) return (
    <>
      <Top title={t('Make your first font')} note={t('Choose a script, and its first letter opens with a brush in your hand.')} />
      <JustDraw onJustDraw={onJustDraw} busy={busy} />
      <div className="mt-5 mb-6 flex flex-wrap items-center gap-3"><button type="button" onClick={onNew} disabled={!!busy} className={light}>{t('Choose a style first')}</button><button type="button" onClick={onPick} disabled={!!busy} className={light}>{t('Open a file')}</button></div>
      <TourOffer />
    </>
  );
  return (
    <>
      <Top title={t('Your fonts')} note={t('{n}, saved on this device', { n: plural(projects.length, 'font') })}>
        <label className="flex items-center gap-2 h-10 w-full sm:w-[220px] px-3 rounded-lg border border-edge bg-paper focus-within:border-ink"><Search size={15} aria-hidden="true" className="shrink-0 text-quiet" /><input type="search" value={find} onChange={e => setFind(e.target.value)} aria-label={t('Find a font')} placeholder={t('Find a font')} className="min-w-0 flex-1 bg-transparent text-sm text-ink focus:outline-none" /></label>
      </Top>
      <div className="mb-5 empty:hidden"><TourOffer /></div>
      <section aria-label={t('Your fonts')} className="grid grid-cols-2 sm:grid-cols-[repeat(auto-fill,minmax(148px,1fr))] 2xl:grid-cols-[repeat(auto-fill,minmax(188px,1fr))] gap-4">
        {shown.map(pr => <Card key={pr.id} pr={pr} busy={busy} onOpen={() => onOpenProject(pr.id)} onRename={() => onRename(pr)} onDuplicate={() => onDuplicate(pr.id)} onDownload={() => onDownload(pr.id)} onDelete={() => onDelete(pr)} />)}
        {!q && <button type="button" onClick={onNew} disabled={!!busy} className={cn('group self-start text-left rounded-xl', ring)}><span className="flex items-center justify-center h-[92px] 2xl:h-[112px] rounded-lg border border-dashed border-edge group-hover:border-quiet text-quiet transition-colors"><Plus size={22} strokeWidth={1.5} aria-hidden="true" /></span><span className="mt-2 block text-sm leading-[18px] font-semibold text-ink">{t('New font')}</span><span className="block text-fine text-quiet">{t('Any script')}</span></button>}
      </section>
      {q && !shown.length && <p role="status" className="text-sm text-quiet">{t('No font here has this name or script.')}</p>}
      <TrialFonts quiet className="mt-6" />
    </>
  );
};

const KINDS = [['A font', 'TTF, OTF, WOFF, WOFF2, TTC'], ['A Glyphs file', '.glyphs'], ['A UFO or designspace', 'as a ZIP'], ['A Studio project', '.gsx'], ['A backup of all projects', 'ZIP']];
const Open = ({ fontList, activeFontId, busy, drag, onPick, onOpenFiles, onEditFont }) => {
  const t = useT();
  return (
    <>
      <Top title={t('Open a file')} note={t('It opens on the canvas, and your file stays as it is.')} />
      <div className={cn('rounded-xl border border-dashed bg-paper px-6 py-8 sm:py-10 grid sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-x-10 gap-y-7 items-center', drag ? 'border-ink bg-paper' : 'border-edge')}>
        <div className="flex flex-col items-center text-center sm:border-r border-line sm:pr-6">
          <p className="text-base font-semibold text-ink max-sm:hidden">{t('Drop a file here')}</p><p className="mt-1 mb-4 text-sm text-quiet max-sm:hidden">{t('or')}</p>
          <div className="flex flex-wrap justify-center gap-3"><button type="button" onClick={onPick} disabled={!!busy} className={dark}>{t('Choose a file')}</button>{canListFonts() && <FontsHere onFiles={onOpenFiles} disabled={!!busy} className={cn(light, 'dark:bg-paper dark:text-ink hover:bg-paper dark:hover:bg-paper')} />}</div>
        </div>
        <dl className="space-y-2.5 text-sm">{KINDS.map(([name, ends]) => <div key={name} className="flex gap-3"><dt className="flex-1 text-ink">{t(name)}</dt><dd className="flex-1 text-quiet">{t(ends)}</dd></div>)}</dl>
      </div>
      {fontList.length > 0 && (
        <section className="mt-7">
          <Head>{t('Open in the viewer now')}</Head>
          <ul className={cn(box, 'divide-y divide-line')}>
            {fontList.map(f => <li key={f.id} className="flex items-center gap-3 min-h-[52px] pl-4 pr-2"><span className="min-w-0 flex-1 truncate text-row text-ink">{f.name}{f.projectId ? <span className="text-quiet"> {t('edited')}</span> : ''}{f.id === activeFontId && <Check size={14} aria-label={t('shown now')} className="inline ml-2 text-quiet" />}</span><button type="button" onClick={() => onEditFont(f)} disabled={!!busy} aria-busy={busy === 'font' || undefined} aria-label={t('Edit {n}', { n: f.name })} className={cn(light, 'h-10 px-4 text-sm')}>{t(busy === 'font' ? 'Opening…' : 'Edit')}</button></li>)}
          </ul>
        </section>
      )}
    </>
  );
};

const Learn = ({ busy, onBasics, onJustDraw }) => {
  const t = useT(); const [waits, setWaits] = useState(() => typeof window !== 'undefined' && tourWaits(window.localStorage));
  return (
    <>
      <Top title={t('Learn to draw')} />
      <section className={cn(box, 'p-5 sm:p-6 grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] gap-x-10 gap-y-5')}>
        <div className="flex flex-col items-start"><h2 className="text-lg font-semibold text-ink">{t('Learn by doing')}</h2><p className="mt-1.5 mb-5 text-sm leading-relaxed text-ink/75">{t('Seven tasks of a minute each in a small font, from the first stroke to its own name.')}</p><button type="button" onClick={onBasics} disabled={!!busy} className={cn(dark, 'mt-auto')}>{t('Begin')}</button></div>
        <ol className="grid sm:grid-cols-2 gap-x-6 gap-y-2.5 text-sm text-ink">{TASKS.map((x, i) => <li key={x.id} className="flex gap-3"><span aria-hidden="true" className="w-3 shrink-0 font-semibold text-ink tabular-nums">{i + 1}</span>{t(x.title)}</li>)}</ol>
      </section>
      <section className="mt-7"><div className="mb-3 flex flex-wrap items-baseline gap-x-3"><h2 className="text-base font-semibold text-ink">{t('Just draw')}</h2><p className="text-sm text-quiet">{t('One press, and the first letter is open.')}</p></div><JustDraw onJustDraw={onJustDraw} busy={busy} /></section>
      <section className="mt-7 grid lg:grid-cols-2 gap-x-10 gap-y-7">
        <div><Head>{t('Guides')}</Head><ul className="space-y-0.5">{site.guides.map(g => <li key={g.path}><a href={guideUrl(g.path)} target="_blank" rel="noopener" className={cn('inline-flex items-center min-h-8 [@media(pointer:coarse)]:min-h-10 text-sm text-ink/85 hover:text-ink hover:underline underline-offset-4 rounded', ring)}>{g.short}</a></li>)}</ul></div>
        <div><Head>{t('A tour of the canvas')}</Head><p className="mb-4 text-sm leading-relaxed text-ink/75">{t('It shows where things are, and begins when a font is open.')}</p>{waits ? <p role="status" className="text-sm font-medium text-ink">{t('The tour begins as soon as a font is open.')}</p> : <button type="button" onClick={() => { tourLater(window.localStorage); setWaits(true); }} className={light}>{t('Show me')}</button>}</div>
      </section>
    </>
  );
};

const BackUp = ({ projects, busy, many, onBackUp, onPick }) => {
  const t = useT();
  return (
    <>
      <Top title={t('Back up')} note={t('{n} on this device', { n: plural(projects.length, 'font') })} />
      <div className={cn(box, 'divide-y divide-line')}>
        <section className="p-5 sm:p-6 flex flex-wrap items-center gap-x-8 gap-y-4"><div className="min-w-0 flex-1 basis-72"><h2 className="text-base font-semibold text-ink">{t('Keep a copy')}</h2><p className="mt-1 text-sm text-ink/75">{t('Projects are kept on this device only. A backup keeps them safe if this device is lost or its data is cleared.')}</p></div>
          <button type="button" onClick={onBackUp} disabled={!!busy || !projects.length} aria-busy={busy === 'backup' || undefined} title={t('Every project in one ZIP, to keep on a drive or on another device.')} className={dark}>{busy === 'backup' && <LoaderCircle size={16} className="animate-spin" aria-hidden="true" />}{busy === 'backup' && many ? t('Backing up {n} of {of}…', many) : t('Back up all')}</button></section>
        <section className="p-5 sm:p-6 flex flex-wrap items-center gap-x-8 gap-y-4"><div className="min-w-0 flex-1 basis-72"><h2 className="text-base font-semibold text-ink">{t('Bring them back')}</h2><p className="mt-1 text-sm text-ink/75">{t('Open the ZIP here. What you have stays; only what is missing is added.')}</p></div><button type="button" onClick={onPick} disabled={!!busy} className={light}>{t('Open a backup')}</button></section>
      </div>
      <BackupPanel className="mt-5" />
    </>
  );
};

/** `page`: 'fonts' | 'open' | 'learn' | 'backup', or a builder's name with the builder as its children. */
const StudioHome = ({ page = 'fonts', onPage, onLeave, darkMode, onToggleDark, children = null, fontList = [], activeFontId, projects = [], busy, share = 0, many = null, onBackUp, onNew, onJustDraw, onBasics, onEditFont, onOpenFiles, onOpenProject, onRename, onDuplicate, onDownload, onDelete }) => {
  const t = useT(); const fileRef = useRef(null); const pick = () => fileRef.current?.click(); const [drag, setDrag] = useState(false); const main = useRef(null); const first = useRef(true);
  // a drag given up with Esc, or let go elsewhere, leaves no ring
  useEffect(() => { const off = () => setDrag(false); ['dragend', 'drop'].forEach(k => window.addEventListener(k, off)); return () => ['dragend', 'drop'].forEach(k => window.removeEventListener(k, off)); }, []);
  // another page begins at its top, and its heading says to a screen reader which it is
  useEffect(() => { if (first.current) { first.current = false; return; } main.current?.scrollTo?.({ top: 0 }); main.current?.querySelector('h1')?.focus({ preventScroll: true }); }, [page]);
  const doing = busy === 'file' ? (many ? t('Bringing back {n} of {of}…', many) : share > 0 ? t('Reading glyphs… {n}%', { n: Math.round(share * 100) }) : t('Opening…')) : busy === 'draw' ? t('Laying out the letters…') : null;
  // (a builder takes the fonts dropped on it through the app, as open fonts)
  const drops = children ? {} : {
    onDragOver: (e) => { if (e.dataTransfer?.types?.includes('Files')) { e.preventDefault(); e.stopPropagation(); setDrag(true); } },
    onDragLeave: (e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDrag(false); },
    // the Studio opens it: not the app too, which takes fonts only (it is told that the dragging is over)
    onDrop: (e) => { e.preventDefault(); e.stopPropagation(); setDrag(false); window.dispatchEvent(new Event('dragend')); if (e.dataTransfer.files?.length) onOpenFiles([...e.dataTransfer.files]); },
  };
  return (
    <div data-studio-window className="one-ink h-full flex flex-col md:flex-row bg-paper text-ink" {...drops}>
      <Bar page={page} onPage={onPage} onNew={onNew} onLeave={onLeave} busy={busy} darkMode={darkMode} onToggleDark={onToggleDark} />
      <input ref={fileRef} type="file" multiple hidden accept={OPENS} onChange={(e) => { const f = [...(e.target.files || [])]; e.target.value = ''; if (f.length) onOpenFiles(f); }} />
      <div ref={main} className={cn('relative flex-1 min-w-0 min-h-0 overflow-y-auto custom-scrollbar', drag && 'ring-2 ring-inset ring-ink')}>
        <div key={page} className={cn('px-4 sm:px-8 pt-5 sm:pt-[22px] pb-8 animate-fade-in', page !== 'fonts' && 'max-w-[1080px]')}>
          {children || <>
            {page === 'fonts' && <Fonts {...{ projects, busy, onNew, onJustDraw, onOpenProject, onRename, onDuplicate, onDownload, onDelete }} onPick={pick} />}
            {page === 'open' && <Open {...{ fontList, activeFontId, busy, drag, onOpenFiles, onEditFont }} onPick={pick} />}
            {page === 'learn' && <Learn {...{ busy, onBasics, onJustDraw }} />}
            {page === 'backup' && <BackUp {...{ projects, busy, many, onBackUp }} onPick={pick} />}
          </>}
        </div>
        {doing && <div className="sticky bottom-0 flex justify-center pb-4 pointer-events-none"><p role="status" className="flex items-center gap-2.5 h-11 px-5 rounded-full bg-press text-onpress text-sm font-medium shadow-lg"><LoaderCircle size={16} className="animate-spin" aria-hidden="true" /> {doing}</p></div>}
      </div>
    </div>
  );
};

export default StudioHome;
