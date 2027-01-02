// The first page, before any font is open: making fonts and seeing them, side by side, a letter of any of twelve scripts on its lines,
// and along the foot what one can do with any font. It has a bar of its own in place of the app's header and rail.

import React, { useRef, useState } from 'react';
import { cn } from '../utils/utils';
import { useNarrow } from '../studio/useDismiss';
import FontsHere from '../desktop/FontsHere';
import { HomeTop, Tasks } from './HomeParts';
import { FONTS, plain, quietLink, ring, ringIn } from './homeLooks';
import { Letter, LetterStudy } from './Letter';
import { FIRST_LETTERS, SHOWN, fontOf } from './scriptLetters';

const HEADLINE = ['Design your font.', 'Inspect any glyph.']; // (two short lines: one that is longer breaks at 1280)
const words = 'mb-5 max-w-[15rem] 2xl:max-w-[19rem] text-[15px] lg:text-base 2xl:text-[19px] leading-[1.56] text-ink/75';

const Scripts = ({ at, onPick }) => {
  const row = useRef(null);
  const keys = (e) => { const i = SHOWN.findIndex(x => x[0] === at); const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: SHOWN.length - 1 }[e.key]; if (to === undefined) return; e.preventDefault(); const n = (to + SHOWN.length) % SHOWN.length; onPick(SHOWN[n][0]); row.current?.children[n]?.focus(); };
  return (
    <div ref={row} role="tablist" aria-label="A letter of each script" onKeyDown={keys} className="shrink-0 grid grid-cols-6 sm:grid-cols-12 gap-px rounded-[10px] border border-line bg-line overflow-hidden">
      {SHOWN.map(([id, name]) => { const on = id === at; return (
        <button key={id} type="button" role="tab" id={`script-${id}`} aria-label={name} title={name} aria-selected={on} aria-controls="script-letter" tabIndex={on ? 0 : -1} onClick={() => onPick(id)} className={cn('h-11 [@media(min-height:850px)]:h-14 flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ink', on ? 'bg-press text-onpress' : 'bg-paper text-ink hover:bg-wash')}>
          <Letter of={FIRST_LETTERS[id]} className="h-[21px] w-[76%] max-w-10 [@media(min-height:850px)]:h-7" />
        </button>
      ); })}
    </div>
  );
};

const Home = ({ onOpenFonts, onLab, ...top }) => {
  const [at, setAt] = useState(SHOWN[0][0]); const narrow = useNarrow(640);
  return (
    <div data-home className="one-ink h-full overflow-y-auto overflow-x-hidden custom-scrollbar bg-paper text-ink flex flex-col">
      <HomeTop {...top} />
      <main className="md:flex-1 grid md:max-lg:grid-rows-[auto_minmax(0,1fr)] lg:grid-cols-[minmax(0,56fr)_minmax(0,60fr)] gap-x-8 lg:gap-x-9 px-4 sm:px-6 lg:px-10 lg:min-h-[360px]">
        <div className="self-center py-7 md:max-lg:pt-12 lg:py-5">
          <h1 className="font-display -ml-[3px] text-[clamp(44px,13vw,60px)] md:text-[72px] lg:text-[clamp(54px,5.65vw,108px)] leading-[0.95] tracking-[-0.022em]">{HEADLINE[0]} <br />{HEADLINE[1]}</h1>
          <div className="mt-8 lg:mt-9 grid sm:grid-cols-2 max-sm:gap-y-7">
            <section aria-labelledby="make" className="flex flex-col items-start sm:pr-6 lg:pr-7">
              <h2 id="make" className="sr-only">Design a font</h2>
              <p className={words}>Any script, from the first stroke to a file you can install.</p>
              <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-1"><button type="button" onClick={() => onLab('new')} className={cn('h-11 px-5 rounded-lg bg-press text-onpress text-row font-semibold hover:opacity-90 transition-opacity', ring)}>New font</button><button type="button" onClick={() => onLab('open')} className={quietLink}>Edit one you have</button></div>
            </section>
            <section aria-labelledby="see" className="flex flex-col items-start sm:pl-6 lg:pl-7 sm:border-l border-line">
              <h2 id="see" className="sr-only">Inspect a font</h2>
              <p className={words}>Of any font: its outline, its code, its features.</p>
              <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-1"><label title="TTF, OTF, WOFF, WOFF2 or TTC. Or drop one anywhere on this page." className={cn(plain, ringIn, 'h-11 px-5 text-row')}>Open a font<input type="file" className="sr-only" accept={FONTS} multiple onChange={(e) => onOpenFonts(e)} /></label><FontsHere onFiles={(f) => onOpenFonts(f)} label="Installed fonts" className={cn(quietLink, 'px-0 rounded bg-transparent dark:bg-transparent hover:bg-transparent dark:hover:bg-transparent text-ink/80 dark:text-ink/80 [&>svg]:hidden')} /></div>
            </section>
          </div>
        </div>
        <div className="min-w-0 flex flex-col pb-4 md:pb-5">
          <div id="script-letter" role="tabpanel" aria-labelledby={`script-${at}`} className="h-[290px] md:h-auto md:flex-1 md:min-h-[260px] lg:min-h-0 relative"><LetterStudy key={at} of={FIRST_LETTERS[at]} narrow={narrow} className="letter-in absolute inset-0 h-full w-full" /><p className="absolute right-0 top-2.5 text-note text-quiet"><span className="font-semibold text-ink">{SHOWN.find(x => x[0] === at)[1]}</span><span className="ml-2">{fontOf(FIRST_LETTERS[at])}</span></p></div>
          <Scripts at={at} onPick={setAt} />
        </div>
      </main>
      <Tasks onOpenFonts={onOpenFonts} />
    </div>
  );
};

export default Home;
