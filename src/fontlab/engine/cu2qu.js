// Cubic to quadratic curve conversion (a port of fontTools' cu2qu).
// Points are [x, y] pairs.

const MAX_N = 100;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
const mul = (a, k) => [a[0] * k, a[1] * k];
const abs = (a) => Math.hypot(a[0], a[1]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];

const fitInside = (p0, p1, p2, p3, tol) => {
  if (abs(p2) <= tol && abs(p1) <= tol) return true;
  const mid = mul(add(add(p0, mul(add(p1, p2), 3)), p3), 0.125);
  if (abs(mid) > tol) return false;
  const d3 = mul(sub(sub(add(p3, p2), p1), p0), 0.125);
  return fitInside(p0, mul(add(p0, p1), 0.5), sub(mid, d3), mid, tol)
    && fitInside(mid, add(mid, d3), mul(add(p2, p3), 0.5), p3, tol);
};

const intersect = (a, b, c, d) => {
  const ab = sub(b, a); const cd = sub(d, c);
  const p = [-ab[1], ab[0]];
  const den = dot(p, cd);
  if (Math.abs(den) < 1e-12) return null;
  const h = dot(p, sub(a, c)) / den;
  return add(c, mul(cd, h));
};

const approxQuadratic = (c, tol) => {
  const q1 = intersect(c[0], c[1], c[2], c[3]);
  if (!q1 || !Number.isFinite(q1[0])) return null;
  const c1 = add(c[0], mul(sub(q1, c[0]), 2 / 3));
  const c2 = add(c[3], mul(sub(q1, c[3]), 2 / 3));
  if (!fitInside([0, 0], sub(c1, c[1]), sub(c2, c[2]), [0, 0], tol)) return null;
  return [c[0], q1, c[3]];
};

const splitN = (c, n) => {
  // Polynomial coefficients
  const [p0, p1, p2, p3] = c;
  const cc = mul(sub(p1, p0), 3);
  const bb = sub(mul(sub(p2, p1), 3), cc);
  const aa = sub(sub(sub(p3, p0), cc), bb);
  const out = [];
  const dt = 1 / n; const dt2 = dt * dt; const dt3 = dt2 * dt;
  for (let i = 0; i < n; i++) {
    const t1 = i * dt; const t1_2 = t1 * t1;
    const a1 = mul(aa, dt3);
    const b1 = mul(add(mul(aa, 3 * t1), bb), dt2);
    const c1 = mul(add(add(mul(bb, 2 * t1), cc), mul(aa, 3 * t1_2)), dt);
    const d1 = add(add(add(mul(aa, t1 * t1_2), mul(bb, t1_2)), mul(cc, t1)), p0);
    // back to points
    const q0 = d1;
    const q1 = add(mul(c1, 1 / 3), d1);
    const q2 = add(mul(add(b1, c1), 1 / 3), q1);
    const q3 = add(add(add(a1, d1), c1), b1);
    out.push([q0, q1, q2, q3]);
  }
  return out;
};

const control = (t, p0, p1, p2, p3) => {
  const a = add(p0, mul(sub(p1, p0), 1.5));
  const b = add(p3, mul(sub(p2, p3), 1.5));
  return add(a, mul(sub(b, a), t));
};

const approxSpline = (cubic, n, tol) => {
  if (n === 1) return approxQuadratic(cubic, tol);
  const cubics = splitN(cubic, n);
  let next = cubics[0];
  let nextQ1 = control(0, ...next);
  let q2 = cubic[0];
  let d1 = [0, 0];
  const spline = [cubic[0], nextQ1];
  for (let i = 1; i <= n; i++) {
    const [, c1, c2, c3] = next;
    const q0 = q2; const q1 = nextQ1;
    if (i < n) {
      next = cubics[i];
      nextQ1 = control(i / (n - 1), ...next);
      spline.push(nextQ1);
      q2 = mul(add(q1, nextQ1), 0.5);
    } else q2 = c3;
    const d0 = d1;
    d1 = sub(q2, c3);
    if (abs(d1) > tol || !fitInside(d0, sub(add(q0, mul(sub(q1, q0), 2 / 3)), c1), sub(add(q2, mul(sub(q1, q2), 2 / 3)), c2), d1, tol)) return null;
  }
  spline.push(cubic[3]);
  return spline;
};

/** One cubic [p0, p1, p2, p3] → quadratic spline [p0, off…, p3]. */
export const cubicToQuadratic = (cubic, tolerance = 1) => {
  for (let n = 1; n <= MAX_N; n++) {
    const s = approxSpline(cubic, n, tolerance);
    if (s) return s;
  }
  return [cubic[0], ...splitN(cubic, MAX_N).map(c => control(0.5, ...c)), cubic[3]];
};

/** The same cubic in several masters → splines with the same number of points (compatible). */
export const cubicsToQuadratic = (cubics, tolerance = 1) => {
  for (let n = 1; n <= MAX_N; n++) {
    const splines = cubics.map(c => approxSpline(c, n, tolerance));
    if (splines.every(Boolean)) return splines;
  }
  return cubics.map(c => [c[0], ...splitN(c, MAX_N).map(s => control(0.5, ...s)), c[3]]);
};
