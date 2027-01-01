// What the first pages share in looks.
import { cn } from '../utils/utils';

export const FONTS = '.ttf,.otf,.woff,.woff2,.ttc,.otc';
export const ring = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 focus-visible:ring-offset-paper';
export const ringIn = 'has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ink has-[:focus-visible]:ring-offset-2 has-[:focus-visible]:ring-offset-paper';
export const plain = 'inline-flex items-center justify-center rounded-lg border border-edge bg-paper font-semibold text-ink hover:border-quiet transition-colors cursor-pointer whitespace-nowrap';
export const quietLink = cn('min-h-10 text-sm font-medium text-ink/80 hover:text-ink hover:underline underline-offset-4 rounded', ring);
