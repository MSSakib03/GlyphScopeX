// A scrolling page that is found where it was left when one comes back to it.

import React, { useLayoutEffect, useRef } from 'react';

const places = new Map();
const KeptScroll = ({ id, className, children }) => {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current; const to = places.get(id) || 0; el.scrollTop = to;
    if (!to || el.scrollTop >= to - 1) return undefined;
    // the page grows as its drawings are made: go on until it is long enough
    const ro = new ResizeObserver(() => { el.scrollTop = to; if (el.scrollTop >= to - 1) ro.disconnect(); });
    [...el.children].forEach(c => ro.observe(c)); const stop = setTimeout(() => ro.disconnect(), 1500);
    return () => { ro.disconnect(); clearTimeout(stop); };
  }, [id]);
  return <div ref={ref} onScroll={(e) => places.set(id, e.currentTarget.scrollTop)} className={className}>{children}</div>;
};
export default KeptScroll;
