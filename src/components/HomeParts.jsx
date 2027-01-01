// What the two first pages on trial share (Home.jsx, HomeWall.jsx): the bar at the top, the work of the last days, and what one can do with any font.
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
const TASKS = [['glyphs', LayoutGrid, 'See every glyph', 'By script, code or name'], ['save', Download, 'Save as SVG or PNG', 'One glyph or all of them'], ['tester', Type, 'Try it on your text', 'Sizes, features, weights'], ['compare', Columns2, 'Compare fonts', 'Side by side, or overlaid'], ['overview', Globe, 'Languages and features', 'What a font covers'], ['web', Code, 'Ready for the web', 'Subsets, WOFF2 and CSS']];


/** The projects last worked on, from this device; nothing where there are none or they can't be read. */
const useRecent = (most) => {
  const [list, setList] = useState([]);
  useEffect(() => { let on = true; import('../fontlab/projectStore').then(m => m.listProjects()).then(l => { if (on) setList(l.slice(0, most)); }).catch(() => { /* a browser that keeps nothing has nothing to go on with */ }); return () => { on = false; }; }, [most]);
  return list;
};

export const HomeTop = ({ onGo, onProject, darkMode, onToggleDark, onInstall = null }) => {
  const recent = useRecent(4); const Theme = darkMode ? Sun : Moon;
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
      {recent.length > 0 && (
        <section aria-labelledby="go-on" className="shrink-0 border-b border-line bg-paper px-4 sm:px-6 lg:px-10 h-14 flex items-center gap-3 lg:gap-5">
          <h2 id="go-on" className="shrink-0 text-sm text-quiet">Go on with</h2>
          <div className="min-w-0 flex-1 flex items-center gap-2 lg:gap-4">
            {recent.map((pr, i) => (
              <button key={pr.id} type="button" onClick={() => onProject?.(pr.id)} title={`${pr.name}: ${howFar(pr)}, ${when(pr.updatedAt)}`} className={cn('group min-w-0 flex items-center gap-2.5 h-10 pr-3 rounded-lg hover:bg-paper transition-colors', ring, i > 1 && 'max-md:hidden', i > 0 && 'max-sm:hidden', i > 2 && 'max-lg:hidden')}>
                <ProjectFace pr={pr} className="shrink-0 h-10 w-14 rounded-lg border border-line bg-paper" small />
                <span className="min-w-0 truncate text-sm font-semibold text-ink">{pr.name}</span>
              </button>
            ))}
          </div>
          <button type="button" onClick={() => onGo('lab')} className={cn('shrink-0 min-h-10 text-sm font-medium text-ink/80 hover:text-ink rounded', ring)}>All fonts</button>
        </section>
      )}
    </>
  );
};

/** `onOpenFonts(event, task)`: a font is asked for first, and then the app goes where the task is done. */
export const Tasks = ({ onOpenFonts }) => (
    <section aria-label="With any font" className="shrink-0 border-t border-line bg-paper px-4 sm:px-6 lg:px-10 grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 max-lg:py-3 lg:h-[120px] [@media(min-height:850px)]:lg:h-[144px]">
      {TASKS.map((row, i) => { const [id, , name, text] = row; const Icon = row[1]; return (
        <label key={id} title={`${name}: open a font first`} className={cn('group relative flex flex-col justify-center gap-1 cursor-pointer max-lg:py-3 pr-3 lg:px-4 border-line', i === 0 && 'lg:pl-0', i > 0 && 'lg:border-l', 'has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-inset has-[:focus-visible]:ring-ink rounded-sm')}>
          <Icon size={19} strokeWidth={1.75} aria-hidden="true" className="mb-1 text-ink" />
          <span className="text-sm font-semibold text-ink group-hover:underline underline-offset-4 decoration-edge">{name}</span><span className="text-note text-quiet">{text}</span>
          <input type="file" className="sr-only" accept={FONTS} multiple onChange={(e) => onOpenFonts(e, id)} />
        </label>
      ); })}
    </section>
);
