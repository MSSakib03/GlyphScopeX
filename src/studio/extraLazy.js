// The tools that are loaded when they are first taken in hand: Push, Line and arc, Bricks; and the dialog that
// learns from the letters drawn.
import { lazyPart } from '../components/lazyPart';

export const EXTRA = ['push', 'arc', 'bricks'];
export const ExtraCanvas = lazyPart(() => import('./ExtraCanvas'), { kind: 'tool' });
export const ExtraOptions = lazyPart(() => import('./ExtraOptions'), { kind: 'tool' });
export const LearnHand = lazyPart(() => import('./LearnHand'), { kind: 'window' });
