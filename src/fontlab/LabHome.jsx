import React, { useState } from 'react';
import { FlaskConical, FilePen, Upload, Trash2, FolderOpen, Clock, Spline, Combine, Sparkles, PencilRuler, ArrowRight, Layers, FileArchive } from 'lucide-react';
import { Button } from '../components/UIComponents';
import { cn, plural } from '../utils/utils';
import { panelCls } from './labUtils';

const when = (t) => {
  const d = new Date(t);
  const today = new Date();
  return d.toDateString() === today.toDateString() ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : d.toLocaleDateString([], { day: 'numeric', month: 'short', year: d.getFullYear() === today.getFullYear() ? undefined : 'numeric' });
};

/** The Lab's start page: ways to begin, and the projects kept on this device. */
const linkCls = 'inline-flex items-center gap-1.5 text-xs font-semibold text-brand-600 dark:text-brand-400 cursor-pointer hover:bg-brand-50 dark:hover:bg-brand-900/30 rounded-md px-2 py-1 relative has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-500';

const LabHome = ({ fontList, activeFontId = null, projects, onEditFont, onOpenProject, onDeleteProject, onOpenFonts, onOpenUfo, onCreate, onBatch, busy }) => {
  const [pick, setPick] = useState('');
  const chosen = fontList.find(f => String(f.id) === pick) || fontList.find(f => f.id === activeFontId) || fontList[fontList.length - 1] || null;
  return (
    <div className="max-w-4xl mx-auto py-4 sm:py-8 space-y-6 animate-fade-in">
      <div className="text-center space-y-2">
        <FlaskConical size={30} className="mx-auto text-brand-600 dark:text-brand-400" />
        <h2 className="text-lg sm:text-xl font-semibold text-gray-900 dark:text-white">Font Lab</h2>
        <p className="text-sm text-gray-500 dark:text-gray-400 max-w-xl mx-auto">Fix and change fonts: cut-off glyphs, line spacing, missing characters, names, and the glyphs themselves. Your changes are kept on this device as a project until you download the font.</p>
      </div>

      <div className={cn(panelCls, 'p-4 sm:p-5 space-y-3')}>
        <div className="flex items-start gap-3">
          <span className="w-9 h-9 rounded-xl bg-brand-50 dark:bg-brand-950/50 text-brand-600 dark:text-brand-400 flex items-center justify-center shrink-0"><FilePen size={18} /></span>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-gray-900 dark:text-white">Edit a font</h3>
            <p className="text-xs text-gray-500 dark:text-gray-400">Check it for problems and fix them, change metrics and names, move, resize and reshape glyphs.</p>
          </div>
        </div>
        {fontList.length ? (
          <div className="flex flex-col sm:flex-row gap-2">
            <select aria-label="Font to edit" value={chosen ? String(chosen.id) : ''} onChange={(e) => setPick(e.target.value)} className="flex-1 min-w-0 text-sm px-3 py-2 rounded-lg bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-brand-500/20">
              {fontList.map(f => <option key={f.id} value={f.id}>{f.name}{f.projectId ? ' (edited)' : ''}</option>)}
            </select>
            <Button onClick={() => chosen && onEditFont(chosen)} disabled={!chosen || busy}><FilePen size={15} /> Edit this font</Button>
          </div>
        ) : null}
        <div className="flex flex-wrap items-center gap-x-1 gap-y-0.5">
          <label className={linkCls}>
            <Upload size={13} /> {fontList.length ? 'Open another font' : 'Open a font'}
            <input type="file" className="sr-only" accept=".ttf,.otf,.woff,.woff2,.ttc,.otc" multiple onChange={onOpenFonts} />
          </label>
          {onOpenUfo && (
            <>
              <label className={linkCls} title="A UFO from Glyphs, FontForge, FontLab, RoboFont or fontmake, as a ZIP">
                <FileArchive size={13} /> Open a UFO
                <input type="file" className="sr-only" accept=".zip,.ufoz" disabled={busy} onChange={(e) => { const f = [...e.target.files]; e.target.value = ''; if (f.length) onOpenUfo(f); }} />
              </label>
              <label className={cn(linkCls, 'hidden sm:inline-flex')} title="Pick the .ufo folder itself">
                <FolderOpen size={13} /> or its folder
                <input type="file" className="sr-only" webkitdirectory="" disabled={busy} onChange={(e) => { const f = [...e.target.files]; e.target.value = ''; if (f.length) onOpenUfo(f); }} />
              </label>
            </>
          )}
        </div>
      </div>

      {onBatch && (
        <button type="button" onClick={onBatch} className={cn(panelCls, 'w-full p-3 flex items-center gap-3 text-left hover:border-brand-300 dark:hover:border-brand-700 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500')}>
          <Layers size={18} className="shrink-0 text-brand-600 dark:text-brand-400" />
          <span className="flex-1 min-w-0 text-sm text-gray-700 dark:text-gray-200">Changing a whole family? <b>Fix many fonts at once</b>: the same line spacing, names, licence, hinting and fixes for every style, in one download.</span>
          <ArrowRight size={16} className="shrink-0 text-gray-400" />
        </button>
      )}

      <button type="button" onClick={onCreate} className={cn(panelCls, 'w-full p-3 flex items-center gap-3 text-left hover:border-brand-300 dark:hover:border-brand-700 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500')}>
        <PencilRuler size={18} className="shrink-0 text-brand-600 dark:text-brand-400" />
        <span className="flex-1 min-w-0 text-sm text-gray-700 dark:text-gray-200">Making a font rather than changing one? A new font, two fonts joined or a variable font are in <b>Create font</b>.</span>
        <ArrowRight size={16} className="shrink-0 text-gray-400" />
      </button>

      <div className="space-y-2">
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400 flex items-center gap-1.5"><Clock size={12} /> Projects on this device</h3>
        {projects.length === 0 ? (
          <p className="text-xs text-gray-500 dark:text-gray-400">None yet. A project starts when you edit a font.</p>
        ) : (
          <ul className={cn(panelCls, 'divide-y divide-gray-100 dark:divide-gray-800 overflow-hidden')}>
            {projects.map(pr => (
              <li key={pr.id} className="flex items-center gap-2 px-3 py-2.5">
                <button type="button" onClick={() => onOpenProject(pr.id)} disabled={busy} className="flex-1 min-w-0 text-left group">
                  <div className="text-sm font-medium text-gray-900 dark:text-white truncate group-hover:text-brand-600 dark:group-hover:text-brand-400">{pr.name}</div>
                  <div className="text-[11px] text-gray-500 dark:text-gray-400 truncate">{pr.sourceName ? `From ${pr.sourceName} · ` : ''}{when(pr.updatedAt)}{pr.glyphCount ? ` · ${plural(pr.glyphCount, 'glyph')}` : ''}</div>
                </button>
                <Button variant="ghost" size="sm" onClick={() => onOpenProject(pr.id)} disabled={busy} title="Open this project"><FolderOpen size={15} /><span className="hidden sm:inline">Open</span></Button>
                <Button variant="ghost" size="icon" onClick={() => onDeleteProject(pr)} disabled={busy} title="Delete this project" aria-label={`Delete ${pr.name}`}><Trash2 size={15} /></Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
};

const MakeCard = ({ icon, title, text, onClick }) => {
  const Icon = icon;
  return (
  <button type="button" onClick={onClick} className={cn(panelCls, 'p-4 text-left flex items-start gap-3 hover:border-brand-300 dark:hover:border-brand-700 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500')}>
    <span className="w-9 h-9 rounded-xl bg-brand-50 dark:bg-brand-950/50 text-brand-600 dark:text-brand-400 flex items-center justify-center shrink-0"><Icon size={18} /></span>
    <span className="min-w-0">
      <span className="block text-sm font-semibold text-gray-900 dark:text-white">{title}</span>
      <span className="block text-xs text-gray-500 dark:text-gray-400">{text}</span>
    </span>
  </button>
  );
};

/** Create font: the ways to make a font, each opening its own page. */
export const CreateHome = ({ onNew, onJoin, onMakeVariable, projects = [], onOpenProject }) => (
  <div className="max-w-4xl mx-auto py-4 sm:py-8 space-y-6 animate-fade-in">
    <div className="text-center space-y-2">
      <PencilRuler size={30} className="mx-auto text-brand-600 dark:text-brand-400" />
      <h2 className="text-lg sm:text-xl font-semibold text-gray-900 dark:text-white">Create font</h2>
      <p className="text-sm text-gray-500 dark:text-gray-400 max-w-xl mx-auto">Make a font from nothing or from fonts you have. What you make opens in the Font Lab to draw and change, and is kept on this device until you download it.</p>
    </div>
    <div className="grid sm:grid-cols-3 gap-3">
      <MakeCard icon={Sparkles} title="Start a new font" text="Name it, pick the characters, conjuncts and ligatures, and bring in SVG drawings or start from an open font." onClick={onNew} />
      <MakeCard icon={Combine} title="Join two fonts" text="Take characters from one font into another, such as English letters into a Bangla font, with their shaping rules." onClick={onJoin} />
      <MakeCard icon={Spline} title="Make a variable font" text="Join static fonts of one family, such as Light, Regular and Bold, into one variable font." onClick={onMakeVariable} />
    </div>
    {projects.length > 0 && onOpenProject && (
      <div className="space-y-2">
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400 flex items-center gap-1.5"><Clock size={12} /> Carry on with</h3>
        <div className="flex flex-wrap gap-2">
          {projects.slice(0, 4).map(pr => (
            <button key={pr.id} type="button" onClick={() => onOpenProject(pr.id)} className={cn(panelCls, 'px-3 py-2 text-left hover:border-brand-300 dark:hover:border-brand-700 min-w-0 max-w-[220px]')}>
              <span className="block text-sm font-medium text-gray-900 dark:text-white truncate">{pr.name}</span>
              <span className="block text-[11px] text-gray-500 dark:text-gray-400">{when(pr.updatedAt)}</span>
            </button>
          ))}
        </div>
      </div>
    )}
  </div>
);

export default LabHome;
