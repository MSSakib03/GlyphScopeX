// Parts of the first page (Home.jsx): the bar at the top, the work of the last days, and what one can do with any font.
import React, { useEffect, useState } from 'react';
import { Code, Columns2, Download, Globe, LayoutGrid, MonitorDown, Moon, Sun, Type } from 'lucide-react';
import { cn } from '../utils/utils';
import { guideUrl } from '../utils/nav';
import { addressForPage } from '../utils/route';
import { AppLogo } from './UIComponents';
import FontsHere from '../desktop/FontsHere';
import ProjectFace from './ProjectFace';
import { howFar, when } from './projectWords';
import { FONTS, ring } from './homeLooks';

/** What one can do with any font: [what the app does once one is open, icon, name, words]. */
const TASKS = [['glyphs', LayoutGrid, 'See every glyph', 'By script, code or name'], ['save', Download, 'Save as SVG or PNG', 'One glyph or all of them'], ['tester', Type, 'Try it on your text', 'Sizes, features, weights'], ['compare', Columns2, 'Compare fonts', 'Side by side, or overlaid'], ['overview', Globe, 'Languages, features', 'What a font covers'], ['web', Code, 'Ready for the web', 'Subsets, WOFF2, CSS']];


/** The projects last worked on, from this device; nothing where there are none or they can't be read. */
const useRecent = (most) => {
  const [list, setList] = useState([]);
  useEffect(() => { let on = true; import('../fontlab/projectStore').then(m => m.listProjects()).then(l => { if (on) setList(l.slice(0, most)); }).catch(() => { /* a browser that keeps nothing has nothing to go on with */ }); return () => { on = false; }; }, [most]);
  return list;
};

const chip = cn('group min-w-0 flex items-center gap-2.5 h-10 pr-3 rounded-lg hover:bg-wash transition-colors', ring);
const hide = (n) => cn(n > 1 && 'max-md:hidden', n > 0 && 'max-sm:hidden', n > 2 && 'max-lg:hidden'); // (as many as there is room for)

export const HomeTop = ({ onGo, onProject, darkMode, onToggleDark, onInstall = null, fonts = [], shown = -1, onFont }) => {
  const kept = useRecent(4);
  // the fonts still open come first (the one last shown before the others), then the projects, four in all
  const open = fonts.map((f, i) => ({ ...f, i })).sort((a, b) => (b.i === shown) - (a.i === shown)).slice(0, kept.length ? 2 : 4); const recent = kept.slice(0, 4 - open.length); const Theme = darkMode ? Sun : Moon;
  const link = cn('rounded py-2 hover:text-ink', ring); const icon = cn('inline-flex h-10 w-10 items-center justify-center rounded-lg text-quiet hover:text-ink hover:bg-wash', ring);
  const place = (id, label) => <a key={id} href={addressForPage(window.location, id)} className={link} onClick={(e) => { if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return; e.preventDefault(); onGo(id); }}>{label}</a>;
  return (
    <>
      <header className="shrink-0 border-b border-line px-4 sm:px-6 lg:px-10 flex flex-wrap items-center gap-x-8 md:h-[58px]">
        <div className="flex items-center gap-3 h-[58px]"><AppLogo compact ink /><span className="text-row font-semibold">GlyphScopeX</span></div>
        <nav aria-label="Main" className="order-last md:order-none max-md:basis-full max-md:-mt-2 max-md:pb-2 flex max-md:justify-between gap-x-3 md:gap-x-6 text-sm sm:text-row text-ink/80">
          {[['lab', 'Studio'], ['overview', 'Viewer'], ['tester', 'Type Tester'], ['compare', 'Compare']].map(([id, label]) => place(id, label))}
          <a href={guideUrl()} target="_blank" rel="noopener" className={link}>Guides</a>
        </nav>
        <div className="ml-auto flex items-center gap-1">
          <span className="mr-2 text-note text-quiet max-lg:hidden">Free, and your fonts stay on your device</span>
          {onInstall && <button type="button" onClick={onInstall} title="Install GlyphScopeX as an app: its own window, and it works offline" aria-label="Install GlyphScopeX as an app" className={cn(icon, 'max-sm:hidden')}><MonitorDown size={18} /></button>}
          <button type="button" onClick={onToggleDark} title={darkMode ? 'Switch to light theme' : 'Switch to dark theme'} aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'} className={icon}><Theme size={18} /></button>
        </div>
      </header>
      {open.length + recent.length > 0 && (
        <section aria-labelledby="go-on" className="shrink-0 border-b border-line bg-paper px-4 sm:px-6 lg:px-10 h-14 flex items-center gap-3 lg:gap-5">
          <h2 id="go-on" className="shrink-0 text-sm text-quiet">Go on with</h2>
          <div className="min-w-0 flex-1 flex items-center gap-2 lg:gap-4">
            {open.map((f, n) => (
              <button key={`font-${f.id}`} type="button" onClick={() => onFont?.(f.i)} title={`${f.name}: open, see its glyphs`} className={cn(chip, hide(n))}>
                <span aria-hidden="true" className="shrink-0 h-10 w-10 inline-flex items-center justify-center rounded-lg border border-line bg-paper"><LayoutGrid size={17} strokeWidth={1.75} /></span>
                <span className="min-w-0 truncate text-sm font-semibold text-ink">{f.name}</span>
              </button>
            ))}
            {recent.map((pr, i) => (
              <button key={pr.id} type="button" onClick={() => onProject?.(pr.id)} title={`${pr.name}: ${howFar(pr)}, ${when(pr.updatedAt)}`} className={cn(chip, hide(open.length + i))}>
                <ProjectFace pr={pr} className="shrink-0 h-10 w-14 rounded-lg border border-line bg-paper" small />
                <span className="min-w-0 truncate text-sm font-semibold text-ink">{pr.name}</span>
              </button>
            ))}
          </div>
          {kept.length > 0 && <button type="button" onClick={() => onGo('lab')} className={cn('shrink-0 min-h-10 text-sm font-medium text-ink/80 hover:text-ink rounded', ring)}>All projects</button>}
        </section>
      )}
    </>
  );
};

/** With a font open (`open`) a task is done with it at once; else `onOpenFonts(event, task)` asks for one first. */
export const Tasks = ({ onOpenFonts, onTask, open = null }) => (
    <section aria-label="With any font" className="shrink-0 border-t border-line bg-paper px-4 sm:px-6 lg:px-10 grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-x-5 max-lg:py-3 lg:h-[108px] xl:h-[92px] [@media(min-height:850px)]:xl:h-[120px]">
      {TASKS.map((row) => { const [id, , name, text] = row; const Icon = row[1];
        const look = 'group relative flex items-center text-left cursor-pointer max-lg:py-3 rounded-sm'; const face = <span className="min-w-0 flex max-xl:flex-col gap-2 xl:gap-3"><Icon size={19} strokeWidth={1.75} aria-hidden="true" className="shrink-0 text-ink" /><span className="min-w-0"><span className="block text-sm font-semibold text-ink group-hover:underline underline-offset-4 decoration-edge">{name}</span><span className="block text-note text-quiet">{text}</span></span></span>;
        if (open) return <button key={id} type="button" onClick={() => onTask(id)} title={`${name}: with ${open.name}`} className={cn(look, ring)}>{face}</button>;
        return (
        <label key={id} title={`${name}: open a font first`} className={cn(look, 'has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-inset has-[:focus-visible]:ring-ink')}>
          {face}
          <input type="file" className="sr-only" accept={FONTS} multiple onChange={(e) => onOpenFonts(e, id)} />
        </label>
      ); })}
    </section>
);
