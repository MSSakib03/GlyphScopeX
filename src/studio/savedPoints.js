// Saved selections of points: each is kept as "contour:point:x:y:length" — its number, where it stood and
// how many points its contour had — so it is found again after points were added, removed or moved about.
// Older projects have only "contour:point".

const read = (k) => { const [c, i, x, y, n] = k.split(':').map(Number); return { c, i, x, y, n, placed: Number.isFinite(x) && Number.isFinite(y) }; };

/** The points of a selection, to be saved. */
export const savePoints = (contours, sel) => [...sel].flatMap((k) => { const { c, i } = read(k); const q = contours[c]?.[i]; return q ? [`${c}:${i}:${Math.round(q.x)}:${Math.round(q.y)}:${contours[c].length}`] : []; });

/** Where a saved point is, moved by (dx, dy), or null: the point of the same number before another in that place. */
const placeOf = (contours, s, dx = 0, dy = 0) => {
  const here = (q) => !!q && Math.abs(q.x - s.x - dx) < 1 && Math.abs(q.y - s.y - dy) < 1;
  if (here(contours[s.c]?.[s.i])) return `${s.c}:${s.i}`;
  for (const c of [s.c, ...contours.keys()]) { const i = (contours[c] || []).findIndex(here); if (i >= 0) return `${c}:${i}`; }
  return null;
};
/** Where all of them are, or null as soon as one is missing (many ways are tried, and nearly all fail at the second point). */
const allAt = (contours, pts, dx, dy) => { const out = []; for (const s of pts) { const k = placeOf(contours, s, dx, dy); if (!k) return null; out.push(k); } return out; };

/**
 * The saved points in an outline as it is now.
 * @returns {{ keys: string[], missing: number }}  `missing`: points that are gone, or can't be told from others
 */
export const findPoints = (contours, saved) => {
  const pts = saved.map(read);
  const done = (keys) => { const found = [...new Set(keys.filter(Boolean))]; return { keys: found, missing: pts.length - found.length }; };
  const numbered = pts.map(s => (contours[s.c]?.[s.i] ? `${s.c}:${s.i}` : null));
  if (pts.some(s => !s.placed)) return done(numbered);
  const still = pts.map(s => placeOf(contours, s));
  if (still.every(Boolean)) return done(still);
  // the same number of points in their contours: they were only moved
  if (pts.every(s => contours[s.c]?.length === s.n)) return done(numbered);
  // the whole drawing went to one side and has other points
  if (pts.length > 2) {
    const shifts = contours.flatMap(c => c.map(q => [Math.round(q.x) - pts[0].x, Math.round(q.y) - pts[0].y])).sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
    for (const [dx, dy] of shifts) { const all = allAt(contours, pts, dx, dy); if (all) return done(all); }
  }
  return done(still.map((k, i) => k || (contours[pts[i].c]?.length === pts[i].n ? numbered[i] : null)));
};

/** After a change: the saved selections of glyphs whose outline changed stand for the same points in the new one. */
export const followSelections = (prev, next) => {
  if (prev.glyphs === next.glyphs) return next;
  let glyphs = null;
  next.glyphs.forEach((g, gid) => {
    const was = prev.glyphs[gid]; const saved = g.meta?.selections;
    if (!saved || !was || was.contours === g.contours || saved !== was.meta?.selections) return;
    const selections = Object.fromEntries(Object.entries(saved).map(([name, list]) => {
      const now = findPoints(was.contours, list); // where they were just before
      const at = findPoints(g.contours, savePoints(was.contours, now.keys));
      return [name, at.keys.length ? savePoints(g.contours, at.keys) : list];
    }));
    glyphs ||= next.glyphs.slice(); glyphs[gid] = { ...g, meta: { ...g.meta, selections } };
  });
  return glyphs ? { ...next, glyphs } : next;
};
