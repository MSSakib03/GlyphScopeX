// Which touches are meant. A finger that brushes the screen, lands beside another one or is the first
// of two that move the page makes no mark; a dot is made by a tap held a moment, or by a second tap on
// the same place. A mouse and a stylus always mean what they do.
//
// The state is plain data and every step gives a new one:
//   let s = newGuard();  s = guardDown(s, touch);  s = guardMove(s, touch);  const { state, mark } = guardUp(s, touch);
// touch: { id, x, y, t, type?: 'touch'|'pen'|'mouse', size? } with x, y in pixels, t in milliseconds,
// size the larger side of the finger's place in pixels when the screen tells it.

/** ms: a touch shorter than this that hardly moved is a stray; still: how far, in px, it may have moved; again, near: a second tap this soon and this close is meant; after: a touch this soon after two fingers belongs to them; settled: a finger that drew this long or far (px) is drawing, and a second one is a palm; palm: a place this large is no fingertip. */
export const GUARD = { ms: 180, still: 3, again: 700, near: 24, after: 150, settled: 250, far: 24, palm: 60 };

export const newGuard = () => ({ down: {}, tap: null, two: -Infinity });
const farthest = (d, e) => Math.max(d.far, Math.hypot(e.x - d.x, e.y - d.y));

/** A touch lands. */
export const guardDown = (s, e, rules = GUARD) => {
  const others = Object.values(s.down); const touch = (e.type || 'touch') === 'touch';
  // beside another finger, right after two, or as large as a palm: no mark, whatever it does
  const why = !touch ? null : others.length ? 'beside' : e.t - s.two < rules.after ? 'after' : e.size > rules.palm ? 'palm' : null;
  return { ...s, down: { ...s.down, [e.id]: { x: e.x, y: e.y, t: e.t, far: 0, touch, why } } };
};
/** What two fingers mean when a second lands: 'pinch' (move the page; what the first began is dropped) or 'palm' (the first goes on drawing). Ask before guardDown. */
export const secondTouch = (s, e, rules = GUARD) => {
  const first = Object.values(s.down).find(d => d.touch && !d.why); if (!first) return 'pinch';
  if (e.size > rules.palm) return 'palm'; return e.t - first.t > rules.settled && first.far > rules.far ? 'palm' : 'pinch';
};
/** A touch moves. */
export const guardMove = (s, e) => { const d = s.down[e.id]; if (!d) return s; const far = farthest(d, e); return far === d.far ? s : { ...s, down: { ...s.down, [e.id]: { ...d, far } } }; };
/** Two fingers move the page: none of those down makes a mark. */
export const guardPinch = (s) => ({ ...s, tap: null, down: Object.fromEntries(Object.entries(s.down).map(([id, d]) => [id, { ...d, why: d.why || 'pinch', pinch: true }])) });
/**
 * A touch lifts. `mark`: whether what it drew is kept; `dot`: it hardly moved, and is a dot; `why`: the
 * reason it is a stray ('short', 'beside', 'after', 'palm', 'pinch'), for a hint.
 */
export const guardUp = (s, e, rules = GUARD) => {
  const d = s.down[e.id]; if (!d) return { state: s, mark: false, dot: false, why: null };
  const { [e.id]: _gone, ...down } = s.down; const far = farthest(d, e); const next = { ...s, down, ...(d.pinch ? { two: e.t } : {}) }; const dot = far < rules.still;
  if (d.why) return { state: { ...next, tap: null }, mark: false, dot, why: d.why };
  if (!d.touch || !dot || e.t - d.t >= rules.ms) return { state: { ...next, tap: null }, mark: true, dot, why: null };
  const twice = s.tap && d.t - s.tap.t <= rules.again && Math.hypot(d.x - s.tap.x, d.y - s.tap.y) <= rules.near;
  return twice ? { state: { ...next, tap: null }, mark: true, dot, why: null } : { state: { ...next, tap: { x: d.x, y: d.y, t: e.t } }, mark: false, dot, why: 'short' };
};
/** The system took a touch away: as if it had never been. */
export const guardCancel = (s, id) => { const { [id]: d, ...down } = s.down; return d ? { ...s, down } : s; };

// --- a tap with several fingers at once -------------------------------------------------------------------

/** ms: from the first finger down to the last one up; together: how soon after the first the others land; still: px a finger may move. */
export const TAPS = { ms: 420, together: 200, still: 12 };
/** Several fingers put down and lifted together: `tapDown` and `tapMove` give the new state, `tapUp` { state, fingers }: how many tapped (0: it was no such tap). null: no finger is down. */
export const tapDown = (s, e, rules = TAPS) => { const now = s || { t: e.t, down: {}, most: 0, ok: true }; const down = { ...now.down, [e.id]: { x: e.x, y: e.y } }; return { ...now, down, most: Math.max(now.most, Object.keys(down).length), ok: now.ok && e.t - now.t <= rules.together }; };
export const tapMove = (s, e, rules = TAPS) => { const d = s?.down[e.id]; return d && s.ok && Math.hypot(e.x - d.x, e.y - d.y) > rules.still ? { ...s, ok: false } : s; };
export const tapUp = (s, e, rules = TAPS) => {
  if (!s?.down[e.id]) return { state: s, fingers: 0 }; const { [e.id]: _gone, ...down } = s.down; const now = tapMove(s, e, rules);
  if (Object.keys(down).length) return { state: { ...now, down }, fingers: 0 };
  return { state: null, fingers: now.ok && now.most > 1 && e.t - now.t <= rules.ms ? now.most : 0 };
};
