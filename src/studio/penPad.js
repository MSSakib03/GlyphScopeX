// What a pointer told the browser on the trial pad (HandsDialog.jsx), gathered event by event, and how it is said.

const r = Math.round;
/** `f`: what was gathered so far (null: nothing); `e`: a pointer event. Gives it with what this event tells. */
export const padFacts = (f, e) => {
  const type = e.pointerType || 'mouse'; const was = f && f.type === type ? f : { type, n: 0, lo: null, hi: null, tilt: 0, twist: false, eraser: f?.eraser || false, barrel: f?.barrel || false, hover: f?.hover || false };
  const down = e.buttons > 0 || e.type === 'pointerdown'; const out = { ...was };
  if (type === 'pen') {
    if (!down) out.hover = true; if (e.button === 5 || (e.buttons & 32)) out.eraser = true; if (e.button === 2 || (e.buttons & 2)) out.barrel = true;
    out.tilt = Math.max(out.tilt, r(Math.hypot(e.tiltX || 0, e.tiltY || 0))); if (e.twist) out.twist = true;
  }
  if (down) { out.n++; const p = e.pressure ?? 0; if (p > 0) { out.lo = out.lo === null ? p : Math.min(out.lo, p); out.hi = out.hi === null ? p : Math.max(out.hi, p); } }
  return out;
};
/** Whether the pressure of this pen never changes though it wrote enough to tell. */
export const deadPressure = (f) => !!f && f.type === 'pen' && f.n > 24 && f.lo !== null && f.hi - f.lo < 0.02;
const NAMES = { pen: 'a pen', touch: 'a finger', mouse: 'a mouse' };
/** The lines under the pad: [{ id, name, says, of?, seen }]. */
export const padSays = (f) => {
  const pen = f?.type === 'pen'; const press = f && f.hi !== null && f.hi - f.lo >= 0.02;
  return [
    { id: 'type', name: 'You write with', says: f ? NAMES[f.type] || f.type : 'nothing yet', seen: !!f },
    { id: 'pressure', name: 'Pressure', ...(press ? { says: 'from {a}% to {b}%', of: { a: r(f.lo * 100), b: r(f.hi * 100) } } : { says: deadPressure(f) ? 'never changes: strokes get their life from speed and direction' : f?.type === 'mouse' ? 'a mouse has none' : 'not seen yet' }), seen: !!press },
    { id: 'tilt', name: 'Leaning', ...(pen && f.tilt > 2 ? { says: 'up to {a}°', of: { a: f.tilt } } : { says: 'not seen yet' }), seen: pen && f.tilt > 2 },
    { id: 'twist', name: 'Turning in the hand', says: pen && f.twist ? 'yes' : 'not seen yet', seen: !!(pen && f.twist) },
    { id: 'eraser', name: 'The other end', says: f?.eraser ? 'rubs out' : 'not seen yet', seen: !!f?.eraser },
    { id: 'barrel', name: 'The side button', says: f?.barrel ? 'yes' : 'not seen yet', seen: !!f?.barrel },
    { id: 'hover', name: 'Seen above the screen', says: f?.hover ? 'yes' : 'not seen yet', seen: !!f?.hover },
  ];
};
