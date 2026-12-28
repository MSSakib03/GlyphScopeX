const K = 0.5523;
const circle = (x, y, r, way = 1) => { const q = [[r, 0], [0, r], [-r, 0], [0, -r]].map(([a, b]) => [a, b * way]); return q.flatMap(([a, b], i) => { const [c, d] = q[(i + 1) % 4]; return [{ x: x + a, y: y + b, on: true }, { x: x + a + c * K, y: y + b + d * K, on: false, cubic: true }, { x: x + c + a * K, y: y + d + b * K, on: false, cubic: true }]; }); };
/** A disc, or a ring when an inner radius is given. */
export const ringOf = (x, y, r, inner = 0) => [circle(x, y, r), ...(inner ? [circle(x, y, inner, -1)] : [])];
