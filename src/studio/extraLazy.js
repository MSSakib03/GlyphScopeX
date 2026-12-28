// The tools that are loaded when they are first taken in hand: Push, Line and arc, Bricks; and the dialog that
// learns from the letters drawn.
import { lazy } from 'react';

export const EXTRA = ['push', 'arc', 'bricks'];
export const ExtraCanvas = lazy(() => import('./ExtraCanvas'));
export const ExtraOptions = lazy(() => import('./ExtraOptions'));
export const LearnHand = lazy(() => import('./LearnHand'));
