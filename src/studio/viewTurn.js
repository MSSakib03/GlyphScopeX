// The canvas turned like a sheet of paper. Only what the eye sees turns: the letter's own numbers never do.
//
// Three frames, and this is the one place that leads from one to another:
//   the window   px as the browser counts them in the canvas (0, 0 at its top left);
//   the view     the window before it was turned: { s, ox, oy } of the view are read there, so a turn about the middle leaves them alone;
//   the page     the sheet that is turned: as the view, but made large enough to cover the window at this angle, so shifted by `pad`.
// The page is drawn upright and turned as a whole by one CSS rotation. Whatever is drawn on it needs no thought of the turn;
// a pointer is turned back once (`toPage`), and what stands in the window beside a place of the page asks `toWin`.

const RAD = Math.PI / 180;
/** An angle between −180 (not itself) and 180. */
export const wholeTurn = (deg) => { const d = ((((deg || 0) + 180) % 360) + 360) % 360 - 180; return d === -180 ? 180 : d || 0; };

/**
 * @param turn  degrees, clockwise
 * @param size  { w, h } of the window
 */
export const turnView = (turn, size) => {
  const deg = wholeTurn(turn); const { w, h } = size;
  if (!deg) { const same = (x, y) => ({ x, y }); return { deg: 0, on: false, page: size, pad: { x: 0, y: 0 }, toView: same, toPage: same, toWin: same, way: same, within: same, frame: undefined, back: undefined, forth: '' }; }
  const quarter = { 90: [0, 1], 180: [-1, 0], [-90]: [0, -1] }[deg]; const [c, n] = quarter || [Math.cos(deg * RAD), Math.sin(deg * RAD)];
  // (whole and even numbers of px more than the window: the middle of the page then lies on the middle of the window, and a quarter turn stays sharp)
  const cover = (need, own) => own + 2 * Math.ceil((need - own) / 2); const page = { w: cover(w * Math.abs(c) + h * Math.abs(n), w), h: cover(w * Math.abs(n) + h * Math.abs(c), h) };
  const pad = { x: (page.w - w) / 2, y: (page.h - h) / 2 }; const cx = w / 2; const cy = h / 2;
  /** A way in the window, as it runs on the page. */
  const way = (dx, dy) => ({ x: dx * c + dy * n, y: dy * c - dx * n });
  const toView = (x, y) => { const q = way(x - cx, y - cy); return { x: q.x + cx, y: q.y + cy }; };
  const toPage = (x, y) => { const q = toView(x, y); return { x: q.x + pad.x, y: q.y + pad.y }; };
  const toWin = (x, y) => { const u = x - page.w / 2; const v = y - page.h / 2; return { x: cx + u * c - v * n, y: cy + u * n + v * c }; };
  /** A place on the page for something `mx`, `my` px to each side of it: brought in when the window's edge would cut it, left alone when it is far outside. */
  const within = (x, y, mx, my) => { const p = toWin(x, y); const q = { x: Math.max(mx, Math.min(w - mx, p.x)), y: Math.max(my, Math.min(h - my, p.y)) }; return Math.hypot(p.x - q.x, p.y - q.y) > 48 ? { x, y } : toPage(q.x, q.y); };
  return {
    deg, on: true, page, pad, way, within, toView, toPage, toWin,
    frame: { left: -pad.x, top: -pad.y, width: page.w, height: page.h, transform: `rotate(${deg}deg)`, '--unturn': `${-deg}deg` },
    // for svg: what is drawn in the window's own frame on the page, and the page as the window shows it
    back: `translate(${page.w / 2} ${page.h / 2}) rotate(${-deg}) translate(${-cx} ${-cy})`, forth: `translate(${cx} ${cy}) rotate(${deg}) translate(${-page.w / 2} ${-page.h / 2}) `,
  };
};

/**
 * The picture of the page as it was drawn for one view, carried to where another has it: a CSS transform for a sheet that lies
 * on the page of the first. `from`, `to`: { s, ox, oy, turn }.
 */
export const carryTo = (from, to, size) => {
  const T = turnView(from.turn, size); const k = to.s / from.s; const more = wholeTurn((to.turn || 0) - (from.turn || 0)); const bx = from.ox + T.pad.x; const by = from.oy + T.pad.y;
  const scale = k === 1 ? '' : ` scale(${k})`;
  if (!more) return `translate(${to.ox + T.pad.x - bx * k}px,${to.oy + T.pad.y - by * k}px)${scale}`;
  return `translate(${T.page.w / 2}px,${T.page.h / 2}px) rotate(${more}deg) translate(${to.ox - size.w / 2 - bx * k}px,${to.oy - size.h / 2 - by * k}px)${scale}`;
};

/** The view after the page was turned to `turn` with the place `at` of the view (as it was) coming to lie at `to` in the window. */
export const turnedAt = (view, turn, at, to, size) => { const q = turnView(turn, size).toView(to.x, to.y); return { ...view, turn: wholeTurn(turn), ox: view.ox + q.x - at.x, oy: view.oy + q.y - at.y }; };

export const TWIST = 14; // degrees two fingers turn before it is a turn: a pinch always turns a little
/**
 * Two fingers: how far the page is turned. `was`: what this gave the last time ({ last, sum, off }), or null when they come down;
 * `angle`: of the line between them, degrees; `base`: the turn of the page then; `far`: their distance in px. The first degrees are not
 * made up for, so nothing jumps; near a quarter it lies down there by itself.
 */
export const twist = (was, angle, base = 0, far = 200) => {
  if (!was) return { last: angle, sum: 0, off: null, turn: base };
  const sum = was.sum + wholeTurn(angle - was.last); let { off } = was;
  if (off === null && far >= 70 && Math.abs(sum) >= TWIST) off = Math.sign(sum) * TWIST;
  return { last: angle, sum, off, turn: off === null ? base : settled(base + sum - off) };
};
/** Near a quarter of a turn: that quarter. */
export const settled = (deg, near = 3) => { const q = Math.round(deg / 90) * 90; return wholeTurn(Math.abs(deg - q) <= near ? q : deg); };
/** The turn a pointer asks for that goes round the middle of the window: from where it went down to where it is. `step`: whole steps of so much. */
export const spun = (base, from, to, size, step = 0) => {
  const at = (p) => Math.atan2(p.y - size.h / 2, p.x - size.w / 2) / RAD; const deg = base + wholeTurn(at(to) - at(from));
  return step ? wholeTurn(Math.round(deg / step) * step) : settled(Math.round(deg * 10) / 10, 2);
};
/** The next whole step of 15° to one side. */
export const stepTurn = (deg, way, step = 15) => wholeTurn(way > 0 ? Math.floor(deg / step + 1e-6) * step + step : Math.ceil(deg / step - 1e-6) * step - step);

/** An arrow of the keyboard as the letter has it: [across, up] on the screen → in the letter, by the nearest quarter. */
export const arrowOn = ([dx, dy], deg) => { let a = [dx, dy]; for (let i = (Math.round(wholeTurn(deg) / 90) + 4) % 4; i > 0; i--) a = [-a[1] || 0, a[0] || 0]; return a; };
/** The cursor of a box's handle that points another way since the page is turned. */
const POINTS = ['ns-resize', 'nesw-resize', 'ew-resize', 'nwse-resize'];
export const cursorOn = (cursor, deg) => { const i = POINTS.indexOf(cursor); return i < 0 ? cursor : POINTS[(i + Math.round(wholeTurn(deg) / 45) + 8) % 4]; };

/**
 * Where the name of a line stands in the window: just inside, at the end of the line that lies further left (of an upright one, further up).
 * `a`, `b`: two places of the line in the window. Null when the line does not cross it.
 */
export const nameSpot = (a, b, size, { inset = 6, foot = 0 } = {}) => {
  const dx = b.x - a.x; const dy = b.y - a.y; let lo = -Infinity; let hi = Infinity;
  for (const [p, d, min, max] of [[a.x, dx, inset, size.w - inset], [a.y, dy, inset + 8, size.h - inset - foot]]) {
    if (Math.abs(d) < 1e-9) { if (p < min || p > max) return null; } else { const t = [(min - p) / d, (max - p) / d].sort((m, k) => m - k); lo = Math.max(lo, t[0]); hi = Math.min(hi, t[1]); }
  }
  if (!(lo < hi)) return null; const at = (t) => ({ x: a.x + dx * t, y: a.y + dy * t }); const [p, q] = [at(lo), at(hi)];
  return Math.abs(p.x - q.x) > 1 ? (p.x < q.x ? p : q) : p.y < q.y ? p : q;
};

/** Written downwards from a line that lies on its side: Mongolian with its sisters, and Phags-pa. */
const DOWNWARDS = /[\p{Script=Mongolian}\p{Script=Phags_Pa}]/u;
/** Whether the page of this line stands upright by itself: a word of such a script in it, or the letter in hand is one (also a form without a code: uni1820.init, u11660.alt). */
export const standsUpright = (text, glyph) => {
  if (DOWNWARDS.test(text || '')) return true; if (/[\p{L}\p{N}]/u.test((text || '').replace(/\/\S*/g, ''))) return false;
  const root = /^(?:uni([0-9A-F]{4})|u([0-9A-F]{5,6}))/.exec(glyph?.name || ''); const cp = glyph?.unicodes?.[0] ?? (root ? parseInt(root[1] || root[2], 16) : 0);
  return !!cp && DOWNWARDS.test(String.fromCodePoint(cp));
};
