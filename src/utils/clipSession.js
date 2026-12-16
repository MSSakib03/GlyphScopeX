// One visit to the Clipping Errors view is a session. Glyphs that clip during it are its members;
// a member that stops clipping is "fixed this time" and shows below the clipping grid, and goes back
// to the top if it clips again. Each font also keeps every fix made in it (its history), so earlier
// fixes can be shown again later.

/** Start a session with the glyphs that clip now. */
export const startClipSession = (fontId, clipping) => ({
  fontId,
  seen: clipping,
  members: new Set(clipping),
  fixed: [], // in the order they were fixed
});

/**
 * Bring a session up to date with a new set of clipping glyphs.
 * Returns the session (the same object when nothing changed) and the members fixed just now.
 */
export const advanceClipSession = (session, clipping) => {
  if (!session || session.seen === clipping) return { session, newlyFixed: [] };
  const members = new Set(session.members);
  clipping.forEach(i => members.add(i));
  const fixed = session.fixed.filter(i => !clipping.has(i)); // clipping again: back to the top
  const inFixed = new Set(fixed);
  const newlyFixed = [];
  members.forEach(i => {
    if (!clipping.has(i) && !inFixed.has(i)) { fixed.push(i); newlyFixed.push(i); }
  });
  return { session: { ...session, seen: clipping, members, fixed }, newlyFixed };
};

/** Add fixes to a font's history (font id → Set of glyph indices). Same map when nothing is new. */
export const addToClipHistory = (history, fontId, indices) => {
  const had = history.get(fontId);
  if (indices.length === 0 || (had && indices.every(i => had.has(i)))) return history;
  const next = new Map(history);
  next.set(fontId, new Set([...(had || []), ...indices]));
  return next;
};

/** Earlier fixes: the font's history less this session's fixes and the glyphs that clip again. */
export const earlierFixes = (history, fontId, session, clipping) => {
  const all = history.get(fontId);
  if (!all) return [];
  const thisTime = new Set(session?.fixed || []);
  return [...all].filter(i => !thisTime.has(i) && !clipping.has(i));
};

/** Drop glyphs that are gone (deleted) from a selection-like Set; same Set when nothing changes. */
export const withoutIndices = (set, indices) => {
  if (!indices.some(i => set.has(i))) return set;
  const next = new Set(set);
  indices.forEach(i => next.delete(i));
  return next;
};
