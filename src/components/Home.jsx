// The first page, where the app opens each time: making fonts and seeing them, side by side, a letter of any of twelve scripts on its lines,
// and along the foot what one can do with any font. It has a bar of its own in place of the app's header and rail.

import React, { useRef, useState } from 'react';
import { FolderOpen, Pencil } from 'lucide-react';
import { cn } from '../utils/utils';
import { useNarrow } from '../studio/useDismiss';
import FontsHere from '../desktop/FontsHere';
import { HomeTop, Tasks } from './HomeParts';
import { FONTS, quietLink, ring, ringIn } from './homeLooks';
import { Letter, LetterStudy } from './Letter';
import { FIRST_LETTERS, SHOWN, fontOf } from './scriptLetters';

// two jobs of the app, each with a headline of its own (two short lines: one that is longer runs into the letter at 1280)
const big = 'font-display -ml-0.5 mb-3 lg:mb-4 text-[46px] sm:text-[52px] lg:text-[clamp(41px,4.06vw,80px)] leading-[1.04] tracking-[-0.02em] sm:whitespace-nowrap';
const press = 'inline-flex items-center gap-2.5 h-[46px] 2xl:h-[52px] pl-[18px] pr-[22px] rounded-lg bg-press text-onpress text-row 2xl:text-[17px] font-semibold whitespace-nowrap hover:opacity-90 transition-opacity'; // (two equal jobs, two equal buttons)
const words = 'mb-5 max-w-[15rem] 2xl:max-w-[19rem] text-[15px] lg:text-[14px] xl:text-base 2xl:text-[19px] leading-[1.56] text-ink/75';

const Scripts = ({ at, onPick }) => {
  const row = useRef(null);
  const keys = (e) => { const i = SHOWN.findIndex(x => x[0] === at); const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: SHOWN.length - 1 }[e.key]; if (to === undefined) return; e.preventDefault(); const n = (to + SHOWN.length) % SHOWN.length; onPick(SHOWN[n][0]); row.current?.children[n]?.focus(); };
  return (
    <div ref={row} role="tablist" aria-label="A letter of each script" onKeyDown={keys} className="shrink-0 grid grid-cols-6 sm:grid-cols-12 gap-px border-t border-line bg-line">
      {SHOWN.map(([id, name]) => { const on = id === at; return (
        <button key={id} type="button" role="tab" id={`script-${id}`} aria-label={name} title={name} aria-selected={on} aria-controls="script-letter" tabIndex={on ? 0 : -1} onClick={() => onPick(id)} className={cn('h-11 [@media(min-height:850px)]:h-14 flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ink', on ? 'bg-press text-onpress' : 'bg-paper text-ink hover:bg-wash')}>
          <Letter of={FIRST_LETTERS[id]} className="h-[21px] w-[76%] max-w-10 [@media(min-height:850px)]:h-7" />
        </button>
      ); })}
    </div>
  );
};

const Home = ({ onOpenFonts, onLab, onTask, ...top }) => {
  const open = top.fonts?.[top.shown] || null;
  const [at, setAt] = useState(SHOWN[0][0]); const narrow = useNarrow(640);
  return (
    <div data-home className="one-ink h-full overflow-y-auto overflow-x-hidden custom-scrollbar bg-paper text-ink flex flex-col">
      <HomeTop {...top} />
      <main className="md:flex-1 grid md:max-lg:grid-rows-[auto_minmax(0,1fr)] lg:grid-cols-[minmax(0,58fr)_minmax(0,60fr)] gap-x-8 lg:gap-x-9 px-4 sm:px-6 lg:px-10 lg:min-h-[360px]">
        <div className="self-center py-7 md:max-lg:pt-12 lg:py-5">
          <h1 className="sr-only">GlyphScopeX: a font maker and a font viewer</h1>
          <div className="grid sm:grid-cols-[minmax(0,46fr)_minmax(0,54fr)] max-sm:gap-y-7">
            <section aria-labelledby="make" className="flex flex-col items-start sm:pr-6 lg:pr-7">
              <h2 id="make" className={big}>Draw your <br />own font.</h2>
              <p className={words}>Any script, from the first stroke to a file you can install.</p>
              <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-1"><button type="button" onClick={() => onLab('new')} className={cn(press, ring)}><Pencil size={18} strokeWidth={1.8} aria-hidden="true" /> New font</button></div>
            </section>
            <section aria-labelledby="see" className="flex flex-col items-start sm:pl-6 lg:pl-7 sm:border-l border-line">
              <h2 id="see" className={big}>Inspect fonts <br />and glyphs.</h2>
              <p className={words}>Open any font: its outlines, codes, features, languages.</p>
              <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-1"><label title="TTF, OTF, WOFF, WOFF2 or TTC. Or drop one anywhere on this page." className={cn(press, ringIn, 'cursor-pointer')}><FolderOpen size={18} strokeWidth={1.8} aria-hidden="true" /> Open a font<input type="file" className="sr-only" accept={FONTS} multiple onChange={(e) => onOpenFonts(e)} /></label><FontsHere onFiles={(f) => onOpenFonts(f)} label="Installed fonts" className={cn(quietLink, 'px-0 rounded bg-transparent dark:bg-transparent hover:bg-transparent dark:hover:bg-transparent text-ink/80 dark:text-ink/80 [&>svg]:hidden')} /></div>
            </section>
          </div>
        </div>
        <div className="min-w-0 flex flex-col mb-6 lg:my-5 rounded-xl border border-line overflow-hidden">
          <div id="script-letter" role="tabpanel" aria-labelledby={`script-${at}`} className="h-[290px] md:h-auto md:flex-1 md:min-h-[260px] lg:min-h-0 relative m-3 mb-1 lg:mx-[18px] lg:mt-2"><LetterStudy key={at} of={FIRST_LETTERS[at]} narrow={narrow} className="letter-in absolute inset-0 h-full w-full" /><p className="absolute right-0 top-2.5 text-note text-quiet"><span className="font-semibold text-ink">{SHOWN.find(x => x[0] === at)[1]}</span><span className="ml-2">{fontOf(FIRST_LETTERS[at])}</span></p></div>
          <Scripts at={at} onPick={setAt} />
        </div>
      </main>
      <Tasks onOpenFonts={onOpenFonts} onTask={onTask} open={open} />
    </div>
  );
};

export default Home;
