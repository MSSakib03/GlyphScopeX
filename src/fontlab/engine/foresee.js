// What an aid that is switched on is about to do to the line under the hand, in words for a sign beside the pointer
// (TextTab.jsx): which aids wait when a stroke begins, and what the line becomes when the hand lifts.

/** The aids that change a stroke of this tool, as they are named beside the pointer when it begins; null when there are none. */
export const waitingAids = (aids, kind) => {
  if (kind !== 'brush' && kind !== 'pencil') return null;
  const says = [];
  if (kind === 'brush' && aids.steps) says.push('Steps of 15°');
  else {
    if (aids.tidy && aids.tidy !== 'off') says.push('Tidy shapes');
    if (aids.square && aids.square !== 'off') says.push({ stems: 'Upright stems', level: 'Level lines', both: 'Upright and level' }[aids.square]);
  }
  return says.length ? says : null;
};

/** What the line becomes at the lift, from what `lineFor` gives for it as if the hand had lifted; null when it stays as it is drawn or shows its new form already. */
export const comingShape = (got, { square = 'off' } = {}) => {
  if (!got || got.on) return null;
  if (got.tidy) return got.tidy.label || null;
  if (!got.straight || got.pts.length < 2) return null;
  const a = got.pts[0]; const b = got.pts[got.pts.length - 1];
  if (Math.abs(a.y - b.y) < 0.01) return 'Level line';
  if (Math.abs(a.x - b.x) < 0.01 || (square !== 'off' && Math.abs(b.y - a.y) > Math.abs(b.x - a.x) * 3)) return 'Upright line';
  return 'Straight line';
};

/** How long to wait before the next look, so that looking never takes more than a small part of the time: `took` ms for the last one. */
export const lookAgainIn = (took) => Math.min(1000, Math.max(120, took * 25));
