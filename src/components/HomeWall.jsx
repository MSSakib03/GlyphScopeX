// The other first page on trial (?home=3): a wall of letters of every script, one of them in hand. The cell one points at, tabs to or presses comes into the
// large one. If this page is not chosen, take out this file, data/letters/wall.json and its lines in App.jsx and tools/script-letters.mjs.

import React, { useRef, useState } from 'react';
import { cn } from '../utils/utils';
import { shortName } from '../studio/scriptList';
import FontsHere from '../desktop/FontsHere';
import { HomeTop, Tasks } from './HomeParts';
import { FONTS, plain, quietLink, ring, ringIn } from './homeLooks';
import { Letter, LetterStudy } from './Letter';
import first from '../data/letters/first.json';
import more from '../data/letters/more.json';
import wall from '../data/letters/wall.json';

const own = { ...first, ...more }; const one = (l, id) => ({ id, key: `${id}${l.ch}`, l, name: shortName(id) });
// scripts of one place are kept apart
const ORDER = 'Arab Deva Hani Cyrl Thai Hebr Kana Telu Grek Taml Armn Geor Latn Ethi Khmr Hang Beng Knda Mymr Orya Tfng Guru Laoo Mlym Mong Gujr Tibt Sinh'.split(' ');
const CELLS = (() => { const all = ORDER.map(id => one(own[id], id)); Object.entries(wall).forEach(([id, l], i) => all.splice(3 + i * 4, 0, one(l, id))); return all; })();
/** The letter in hand at first: another one at each visit, so that no script stands above the others. */
const nextFirst = () => { let n = 0; try { n = (+localStorage.getItem('gsx-wall') || 0) % ORDER.length; localStorage.setItem('gsx-wall', String(n + 1)); } catch { /* storage unavailable */ } const id = ORDER[(n * 5) % ORDER.length]; return CELLS.findIndex(c => c.key === `${id}${own[id].ch}`); };

const HomeWall = ({ onOpenFonts, onLab, ...top }) => {
  const [at, setAt] = useState(nextFirst); const box = useRef(null); const now = CELLS[at];
  const keys = (e) => { const to = { ArrowRight: at + 1, ArrowLeft: at - 1, ArrowDown: at + 6, ArrowUp: at - 6, Home: 0, End: CELLS.length - 1 }[e.key]; if (to === undefined) return; e.preventDefault(); const n = (to + CELLS.length) % CELLS.length; setAt(n); box.current?.querySelector(`[data-cell="${n}"]`)?.focus(); };
  return (
    <div data-home className="one-ink h-full overflow-y-auto overflow-x-hidden custom-scrollbar bg-paper text-ink flex flex-col">
      <HomeTop {...top} />
      <main className="lg:flex-1 lg:min-h-[400px] grid lg:grid-rows-[minmax(0,1fr)] lg:grid-cols-[7fr_9fr]">
        <div className="self-center px-4 sm:px-6 lg:pl-10 lg:pr-8 py-8 lg:py-4">
          <h1 className="text-[38px] leading-[1.06] sm:text-[46px] lg:text-[clamp(38px,4.1vw,72px)] font-semibold tracking-[-0.028em]">Every letter <br />of every script.</h1>
          <p className="mt-4 mb-6 max-w-[26rem] text-base leading-normal text-ink/75">Draw a font of your own, or open one and look at each glyph, from its outline to the words it makes.</p>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1"><button type="button" onClick={() => onLab('new')} className={cn('h-11 px-5 rounded-lg bg-press text-onpress text-row font-semibold hover:opacity-90 transition-opacity', ring)}>New font</button><label title="TTF, OTF, WOFF, WOFF2 or TTC. Or drop one anywhere on this page." className={cn(plain, ringIn, 'h-11 px-5 text-row')}>Open a font<input type="file" className="sr-only" accept={FONTS} multiple onChange={(e) => onOpenFonts(e)} /></label><FontsHere onFiles={(f) => onOpenFonts(f)} label="Installed fonts" className={cn(quietLink, 'px-0 sm:px-1 rounded bg-transparent dark:bg-transparent hover:bg-transparent dark:hover:bg-transparent text-ink/80 dark:text-ink/80 [&>svg]:hidden')} /></div>
        </div>
        <div ref={box} role="tablist" aria-label="A letter of each script" onKeyDown={keys} className="min-h-0 grid grid-cols-5 auto-rows-[72px] sm:grid-cols-9 sm:auto-rows-[88px] lg:auto-rows-auto lg:grid-rows-5 gap-px bg-line border-t lg:border-t-0 lg:border-l border-line">
          <div id="letter-in-hand" role="tabpanel" aria-label={now.name} className="relative z-10 bg-paper outline outline-2 outline-press col-start-2 col-span-3 row-start-2 row-span-3 sm:col-start-4"><LetterStudy of={now.l} bare className="absolute inset-0 h-full w-full" /><span aria-hidden="true" className="absolute left-3 bottom-2 text-fine text-quiet">{now.name}</span></div>
          {CELLS.map((c, i) => <button key={c.key} type="button" role="tab" data-cell={i} aria-label={`${c.name} ${c.l.ch}`} title={c.name} aria-selected={i === at} aria-controls="letter-in-hand" tabIndex={i === at ? 0 : -1} onPointerEnter={(e) => { if (e.pointerType === 'mouse') setAt(i); }} onFocus={() => setAt(i)} onClick={() => setAt(i)} className={cn('flex items-center justify-center bg-paper text-ink transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ink', i === at && 'bg-wash')}><Letter of={c.l} className="h-[42%] w-[60%]" /></button>)}
        </div>
      </main>
      <Tasks onOpenFonts={onOpenFonts} />
    </div>
  );
};

export default HomeWall;
