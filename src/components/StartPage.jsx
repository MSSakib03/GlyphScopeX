import React from 'react';
import { LayoutGrid, TextCursorInput, GitCompare, FlaskConical, Sparkles, Combine, Layers, FolderOpen } from 'lucide-react';
import { cn } from '../utils/utils';
import { guideUrl } from '../utils/nav';
import FontsHere from '../desktop/FontsHere';
import site from '../../site/pages.json';

const FONT_ACCEPT = '.ttf,.otf,.woff,.woff2,.ttc,.otc';

/** Characters for the glyph cards at the top: Latin, Bangla, a symbol, a conjunct. */
const SAMPLE_GLYPHS = [['A', 'U+0041'], ['g', 'U+0067'], ['অ', 'U+0985'], ['&', 'U+0026'], ['ক্ষ', 'liga'], ['€', 'U+20AC']];

const Action = ({ icon, label, onClick, file, onFiles }) => {
  const Icon = icon;
  const cls = 'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-brand-700 dark:text-brand-300 bg-brand-50 dark:bg-brand-950/40 hover:bg-brand-100 dark:hover:bg-brand-900/50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500';
  if (file) {
    return (
      <label className={cn(cls, 'cursor-pointer has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-500')}>
        <Icon size={14} /> {label}
        <input type="file" className="sr-only" accept={FONT_ACCEPT} multiple onChange={onFiles} />
      </label>
    );
  }
  return <button type="button" onClick={onClick} className={cls}><Icon size={14} /> {label}</button>;
};

const Card = ({ icon, title, text, children, accent }) => {
  const Icon = icon;
  return (
  <div className={cn('rounded-2xl border p-4 flex flex-col gap-3 bg-white/80 dark:bg-gray-900/70', accent ? 'border-brand-300 dark:border-brand-800 ring-1 ring-brand-500/10' : 'border-gray-200 dark:border-gray-800')}>
    <div className="flex items-start gap-3">
      <span className={cn('w-9 h-9 shrink-0 rounded-xl flex items-center justify-center', accent ? 'bg-brand-600 text-white' : 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-200')}><Icon size={18} /></span>
      <div className="min-w-0">
        <h3 className="text-sm font-semibold text-gray-900 dark:text-white">{title}</h3>
        <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">{text}</p>
      </div>
    </div>
    <div className="mt-auto flex flex-wrap gap-1.5">{children}</div>
  </div>
  );
};

/**
 * What shows before any font is open: a place to drop fonts, and every part of the app with
 * what it does, so the Studio and the other tools are easy to find from the start.
 */
const EMPTY = {
  compare: ['Compare fonts side by side', 'Open two fonts or more: the same letters and the same text stand beside each other.'],
  overview: ['Everything about a font', 'Open a font to see its languages, characters, features and names.'],
  kerning: ['The kerning of a font', 'Open a font to see its pairs and how far they move.'],
  specimen: ['A specimen of a font', 'Open a font to see it in every size, ready to print.'],
};

const StartPage = ({ view, onOpenFonts, onGo, onLab }) => {
  const [title, text] = EMPTY[view] || ['See every glyph of a font', 'Search and download glyphs, then test, compare, fix and make fonts.'];
  return (
    <div className="max-w-5xl mx-auto py-2 sm:py-6 space-y-5 animate-fade-in">
      <label className="group relative block cursor-pointer rounded-3xl border-2 border-dashed border-gray-300 dark:border-gray-700 hover:border-brand-400 dark:hover:border-brand-600 bg-white/70 dark:bg-gray-900/60 p-6 sm:p-8 text-center transition-all hover:shadow-md has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-500">
        {/* A few glyph cards, as the Glyphs view shows them: what the app is first of all for */}
        <div className="mx-auto flex justify-center gap-1.5 sm:gap-2" aria-hidden="true">
          {SAMPLE_GLYPHS.map(([ch, code], i) => (
            <span key={code} className={cn('w-12 sm:w-14 rounded-xl border bg-white dark:bg-gray-900 flex flex-col items-center pt-1.5 pb-1 transition-transform group-hover:-translate-y-0.5', i === 2 ? 'border-brand-400 dark:border-brand-600 ring-2 ring-brand-500/15' : 'border-gray-200 dark:border-gray-700', i > 4 && 'hidden sm:flex')}>
              <span className="text-xl sm:text-2xl leading-8 text-gray-900 dark:text-gray-100">{ch}</span>
              <span className="text-[8px] sm:text-[9px] tabular-nums text-gray-500 dark:text-gray-400">{code}</span>
            </span>
          ))}
        </div>
        <h2 className="mt-5 text-2xl sm:text-3xl font-semibold text-gray-900 dark:text-white">{title}</h2>
        <p className="mt-1.5 text-sm sm:text-base text-gray-600 dark:text-gray-300">{text}</p>
        <p className="mt-2 text-xs text-gray-500 dark:text-gray-400"><span className="hidden sm:inline">Drop fonts here, or browse. </span>TTF, OTF, WOFF, WOFF2 and TTC collections, static or variable.</p>
        <span className="mt-5 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-brand-600 text-white text-sm font-semibold group-hover:bg-brand-700"><FolderOpen size={16} /> Open fonts</span>
        <input type="file" className="sr-only" accept={FONT_ACCEPT} multiple onChange={onOpenFonts} />
      </label>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Card accent={!EMPTY[view]} icon={LayoutGrid} title="See and download glyphs" text="Every glyph of a font in a grid, by Unicode block. Search by character, code or name, look at one up close, and download SVG or PNG, sprite sheets, icon packs, subsets and webfont CSS.">
          <Action icon={FolderOpen} label="Open fonts" file onFiles={onOpenFonts} />
          <FontsHere onFiles={onOpenFonts} />
        </Card>
        <Card accent={!!EMPTY[view]} icon={TextCursorInput} title="Test and compare" text="Try fonts on your own text, see coverage, languages, features and kerning in the Overview, and compare fonts side by side.">
          <Action icon={TextCursorInput} label="Type Tester" onClick={() => onGo('tester')} />
          <Action icon={GitCompare} label="Compare" onClick={() => onGo('compare')} />
        </Card>
        <Card icon={FlaskConical} title="Edit a font in the Studio" text="Draw and fix glyphs, space and kern them, add conjuncts and other features, change names and line spacing, then download the font.">
          <Action icon={FlaskConical} label="Open the Studio" onClick={() => onGo('lab')} />
        </Card>
        <Card icon={Sparkles} title="Make fonts" text="Start a font from nothing, join a Bangla and an English font with their shaping rules, or turn static styles into one variable font.">
          <Action icon={Sparkles} label="Start a new font" onClick={() => onLab('new')} />
          <Action icon={Combine} label="Join two fonts" onClick={() => onLab('merge')} />
          <Action icon={Layers} label="Make a variable font" onClick={() => onLab('variable')} />
        </Card>
      </div>
      <nav aria-label="Guides" className="flex flex-wrap justify-center gap-x-5 gap-y-1 text-xs">
        <span className="text-gray-500 dark:text-gray-400">Guides:</span>
        {site.guides.map(g => <a key={g.path} href={guideUrl(g.path)} target="_blank" rel="noopener" className="text-brand-700 dark:text-brand-300 hover:underline">{g.short}</a>)}
      </nav>
      <p className="text-center text-[11px] text-gray-500 dark:text-gray-400">Your fonts stay on this device. Nothing is uploaded.</p>
    </div>
  );
};

export default StartPage;
