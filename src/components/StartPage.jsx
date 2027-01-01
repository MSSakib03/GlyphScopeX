import React, { useEffect, useState } from 'react';
import { TextCursorInput, GitCompare, Combine, Layers, FolderOpen, PenTool, ArrowRight } from 'lucide-react';
import { cn } from '../utils/utils';
import { guideUrl } from '../utils/nav';
import FontsHere from '../desktop/FontsHere';
import ProjectFace from './ProjectFace';
import { howFar, when } from './projectWords';
import site from '../../site/pages.json';

const FONT_ACCEPT = '.ttf,.otf,.woff,.woff2,.ttc,.otc';
const RECENT = 4;

/** What the door to a font says where a page asks for one. */
const ASKS = {
  compare: ['Compare fonts side by side', 'Open two fonts or more: the same letters and the same text stand beside each other.'],
  overview: ['Everything about a font', 'Open a font to see its languages, characters, features and names.'],
  kerning: ['The kerning of a font', 'Open a font to see its pairs and how far they move.'],
  specimen: ['A specimen of a font', 'Open a font to see it in every size, ready to print.'],
};
const ring = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-gray-950';

/** The projects last worked on, from this device; nothing where there are none or they can't be read. */
const useRecent = () => {
  const [list, setList] = useState([]);
  useEffect(() => { let on = true; import('../fontlab/projectStore').then(m => m.listProjects()).then(l => { if (on) setList(l.slice(0, RECENT)); }).catch(() => { /* a browser that keeps nothing has nothing to go on with */ }); return () => { on = false; }; }, []);
  return list;
};

/**
 * What shows before any font is open: two ways in, to make a font and to look at one, with the work of the last days before them;
 * the other tools stand in one row below. On a page that needs a font (Compare, Overview…) the door to one comes first.
 */
const StartPage = ({ view, onOpenFonts, onGo, onLab, onProject }) => {
  const asks = ASKS[view]; const recent = useRecent(); const Title = asks ? 'h1' : 'h2';
  const look = (
    <section key="look" className={cn('rounded-3xl border bg-white dark:bg-gray-900 p-6 sm:p-8 flex flex-col items-start', asks ? 'border-brand-300 dark:border-brand-800 md:col-span-2' : 'border-gray-200 dark:border-gray-800')}>
      <span aria-hidden="true" className="text-5xl sm:text-6xl leading-tight text-brand-700 dark:text-brand-300 whitespace-nowrap">A g ক্ষ &amp;</span>
      <Title className="mt-4 text-xl sm:text-2xl font-semibold text-gray-900 dark:text-white">{asks ? asks[0] : 'Look at a font'}</Title>
      <p className="mt-1 mb-5 text-sm sm:text-base text-gray-600 dark:text-gray-300">{asks ? asks[1] : 'See every letter of it, try it on your own text, and save letters as SVG or PNG.'}</p>
      <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-2">
        <label className="inline-flex items-center gap-2 min-h-11 px-5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold cursor-pointer transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-500 has-[:focus-visible]:ring-offset-2"><FolderOpen size={17} aria-hidden="true" /> Open a font<input type="file" className="sr-only" accept={FONT_ACCEPT} multiple onChange={onOpenFonts} /></label>
        <FontsHere onFiles={onOpenFonts} />
        <span className="hidden md:inline text-sm text-gray-500 dark:text-gray-400">or drop it anywhere here</span>
      </div>
    </section>
  );
  const make = (
    <section key="make" className={cn('rounded-3xl bg-brand-700 dark:bg-brand-900 text-white p-6 sm:p-8 flex flex-col items-start', asks && 'md:col-span-2')}>
      {!asks && <span aria-hidden="true" className="text-5xl sm:text-6xl leading-tight whitespace-nowrap">অ আ ক খ</span>}
      <h2 className={cn('font-semibold', asks ? 'text-lg' : 'mt-4 text-xl sm:text-2xl')}>Make a font</h2>
      <p className="mt-1 mb-5 text-sm sm:text-base text-white/85">Draw your own letters in any script, or change a font you have.</p>
      <div className="mt-auto flex flex-wrap items-center gap-x-5 gap-y-2">
        <button type="button" onClick={() => onLab('new')} className={cn('inline-flex items-center gap-2 min-h-11 px-5 rounded-xl bg-white text-brand-800 hover:bg-brand-50 text-sm font-semibold transition-colors', ring)}><PenTool size={17} aria-hidden="true" /> New font</button>
        <button type="button" onClick={() => onGo('lab')} className={cn('inline-flex items-center gap-1.5 min-h-11 text-sm font-medium text-white hover:underline rounded', ring)}>Open the Studio <ArrowRight size={15} aria-hidden="true" /></button>
      </div>
    </section>
  );
  return (
    <div className="max-w-5xl mx-auto py-2 sm:py-6 space-y-6 animate-fade-in">
      {recent.length > 0 && !asks && (
        <section aria-labelledby="go-on">
          <h2 id="go-on" className="mb-3 text-base font-semibold text-gray-900 dark:text-white">Go on with</h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {recent.map((pr, i) => (
              <button key={pr.id} type="button" onClick={() => onProject?.(pr.id)} className={cn('group text-left rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 overflow-hidden hover:border-brand-400 dark:hover:border-brand-600 transition-colors', ring, i > 1 && 'max-md:hidden')}>
                <ProjectFace pr={pr} className="h-20 sm:h-24" />
                <span className="block px-3 py-2.5"><span className="block text-sm font-semibold text-gray-900 dark:text-white truncate">{pr.name}</span><span className="block text-xs text-gray-500 dark:text-gray-400 truncate">{howFar(pr)} · {when(pr.updatedAt)}</span></span>
              </button>
            ))}
          </div>
        </section>
      )}
      <div className="grid md:grid-cols-2 gap-4">{asks ? [look, make] : [make, look]}</div>
      <nav aria-label="Other tools" className="flex flex-wrap items-center gap-2">
        <span className="mr-1 text-sm text-gray-500 dark:text-gray-400 max-sm:w-full">Other tools</span>
        {[[TextCursorInput, 'Type Tester', () => onGo('tester')], [GitCompare, 'Compare', () => onGo('compare')], [Combine, 'Join two fonts', () => onLab('merge')], [Layers, 'Make a variable font', () => onLab('variable')]].filter(([, label]) => !(view === 'compare' && label === 'Compare')).map((row) => { const Icon = row[0]; return (
          <button key={row[1]} type="button" onClick={row[2]} className={cn('inline-flex items-center gap-2 min-h-10 px-3.5 rounded-full border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 text-sm font-medium text-gray-800 dark:text-gray-100 hover:border-brand-400 dark:hover:border-brand-600 transition-colors', ring)}><Icon size={15} aria-hidden="true" className="text-brand-600 dark:text-brand-400" /> {row[1]}</button>
        ); })}
      </nav>
      <footer className="pt-4 border-t border-gray-200 dark:border-gray-800 space-y-2 text-sm text-gray-500 dark:text-gray-400">
        <nav aria-label="Guides" className="flex flex-wrap gap-x-5 gap-y-1.5"><span>Guides</span>{site.guides.map(g => <a key={g.path} href={guideUrl(g.path)} target="_blank" rel="noopener" className="text-brand-700 dark:text-brand-300 hover:underline">{g.short}</a>)}</nav>
        <p>Opens TTF, OTF, WOFF, WOFF2 and TTC. Your fonts stay on this device: nothing is uploaded.</p>
      </footer>
    </div>
  );
};

export default StartPage;
