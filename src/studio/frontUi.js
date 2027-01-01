// What the pages before the canvas share: their buttons, fields and frames (colours: the sheet of tailwind.config.js).
import { cn } from '../utils/utils';

export const ring = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink';
export const darkBtn = cn('inline-flex items-center justify-center gap-2 h-11 px-5 rounded-lg bg-press text-onpress text-row font-semibold hover:opacity-90 transition-opacity disabled:opacity-45', ring, 'focus-visible:ring-offset-2 focus-visible:ring-offset-paper');
export const lightBtn = cn('inline-flex items-center justify-center gap-2 h-11 px-5 rounded-lg border border-edge bg-paper text-ink text-row font-semibold hover:border-quiet transition-colors disabled:opacity-45', ring);
export const box = 'rounded-xl border border-line bg-paper';
export const fieldBox = 'w-full h-11 px-3.5 rounded-lg border border-edge bg-paper text-row text-ink focus:outline-none focus:border-ink focus:ring-2 focus:ring-ink/15';
export const chip = (on) => cn('inline-flex items-center h-8 [@media(pointer:coarse)]:h-10 px-2.5 rounded-lg border text-note whitespace-nowrap transition-colors', ring, on ? 'bg-press border-press text-onpress' : 'bg-paper border-edge text-ink hover:border-quiet');
