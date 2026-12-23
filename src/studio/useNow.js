import { useCallback, useRef, useState } from 'react';

/**
 * State that can also be read as it is this moment. A quick click or a tap of a stylus goes down and
 * up before the page has drawn once, so what the release reads from the last drawing is out of date.
 * @returns [value, set, ref]
 */
export const useNow = (initial) => {
  const [value, setValue] = useState(initial); const now = useRef(initial);
  const set = useCallback((next) => { now.current = typeof next === 'function' ? next(now.current) : next; setValue(now.current); }, []);
  return [value, set, now];
};
