// A page that needs a font (Compare, Overview and the like) while none is open: what it is for, and the way to open one.
import React from 'react';
import { cn } from '../utils/utils';
import FontsHere from '../desktop/FontsHere';
import { Letter } from './Letter';
import { FIRST_LETTERS } from './scriptLetters';

const ASKS = {
  compare: ['Compare fonts side by side', 'Open two fonts or more: the same letters and the same text stand beside each other.', 'Open fonts'],
  overview: ['Everything about a font', 'Open a font to see its languages, characters, features and names, every letter of it, and to save letters as SVG or PNG.'],
  kerning: ['The kerning of a font', 'Open a font to see its pairs and how far they move.'],
  specimen: ['A specimen of a font', 'Open a font to see it in every size, ready to print.'],
};
const ROW = ['Latn', 'Arab', 'Deva', 'Hani', 'Beng'];

const StartPage = ({ view, onOpenFonts }) => {
  const [title, text, press = 'Open a font'] = ASKS[view] || ASKS.overview;
  return (
    <div className="min-h-full flex flex-col items-center justify-center text-center py-8 text-ink animate-fade-in">
      <div className="flex items-center gap-6 sm:gap-9 text-ink">{ROW.map(id => <Letter key={id} of={FIRST_LETTERS[id]} className="h-10 sm:h-14 w-10 sm:w-16" />)}</div>
      <h1 className="mt-8 text-title font-semibold">{title}</h1>
      <p className="mt-2 max-w-md text-base text-ink/75">{text}</p>
      <div className="mt-6 flex flex-wrap justify-center items-center gap-3">
        <label className={cn('inline-flex items-center h-11 px-5 rounded-lg bg-press text-onpress text-row font-semibold cursor-pointer hover:opacity-90 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ink has-[:focus-visible]:ring-offset-2')}>{press}<input type="file" className="sr-only" accept=".ttf,.otf,.woff,.woff2,.ttc,.otc" multiple onChange={onOpenFonts} /></label>
        <FontsHere onFiles={onOpenFonts} className="h-11 px-5 text-row" />
      </div>
      <p className="mt-4 text-note text-quiet">Or drop one anywhere here. TTF, OTF, WOFF, WOFF2 and TTC.</p>
    </div>
  );
};

export default StartPage;
