// A scrolling page that is found where it was left when one comes back to it.

import React, { useLayoutEffect, useRef } from 'react';

const places = new Map();
const KeptScroll = ({ id, className, children }) => {
  const ref = useRef(null); const moved = useRef(false);
  useLayoutEffect(() => {
    const el = ref.current; const to = places.get(id) || 0; if (!to && !moved.current) return undefined; // (new, and to stand at its top: it does. Setting it would lay the page out once for nothing)
    moved.current = true; el.scrollTop = to;
    if (!to || el.scrollTop >= to - 1) return undefined;
    // the page grows as its drawings are made: go on until it is long enough
    const ro = new ResizeObserver(() => { el.scrollTop = to; if (el.scrollTop >= to - 1) ro.disconnect(); });
    [...el.children].forEach(c => ro.observe(c)); const done = () => ro.disconnect(); const stop = setTimeout(done, 1500);
    // the person moves the page: leave it to them
    const hands = ['wheel', 'touchstart', 'pointerdown', 'keydown']; hands.forEach(k => el.addEventListener(k, done, { passive: true }));
    return () => { done(); clearTimeout(stop); hands.forEach(k => el.removeEventListener(k, done)); };
  }, [id]);
  return <div ref={ref} onScroll={(e) => { moved.current = true; places.set(id, e.currentTarget.scrollTop); }} className={className}>{children}</div>;
};
export default KeptScroll;
