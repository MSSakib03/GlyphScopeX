// `lazyPart(() => import('./X'))` in place of React's `lazy`: a part that does not come is asked for again (utils/partLoad.js), and
// what is said then stands in its place only.
import { createElement, useSyncExternalStore } from 'react';
import PartBoundary from './PartBoundary';
import { partOf, retryParts } from '../utils/partLoad';

/**
 * A part of the app that is fetched when it is first shown.
 * @param load  () => import('./X')
 * @param kind  where a failure is said: 'place' where the part would stand; 'window' for a dialog (its `onClose` closes that too);
 *              'tool' in a message, for what lies on the canvas; 'view' by the ViewErrorBoundary around it
 */
export const lazyPart = (load, { kind = 'place', waits } = {}) => {
  const part = partOf(load, waits); const onAgain = () => { retryParts(); part.renew(); };
  return function Part(props) {
    const key = useSyncExternalStore(part.hear, part.count, part.count); const now = useSyncExternalStore(part.hear, part.now, part.now);
    if (kind === 'view') return createElement(now, { ...props, key });
    return createElement(PartBoundary, { key, kind, onAgain, onLeave: part.leave, onClose: props.onClose }, createElement(now, props));
  };
};
