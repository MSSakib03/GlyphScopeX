// Small outlines the Lab can draw by itself (TrueType quadratic contours, clockwise = filled).

/** A circle as 8 quadratic arcs of 45° (clockwise in a y-up system). */
export const circle = (cx, cy, r) => {
  const pts = [];
  for (let i = 0; i < 16; i++) {
    const a = (-i * Math.PI) / 8;
    const on = i % 2 === 0;
    const rr = on ? r : r / Math.cos(Math.PI / 8);
    pts.push({ x: Math.round(cx + rr * Math.cos(a)), y: Math.round(cy + rr * Math.sin(a)), on });
  }
  return pts;
};

/** A rectangle, clockwise. */
export const rect = (x0, y0, x1, y1) => [
  { x: x0, y: y0, on: true }, { x: x0, y: y1, on: true }, { x: x1, y: y1, on: true }, { x: x1, y: y0, on: true },
];

/** The dotted circle (U+25CC) that shapers put under a lone mark. */
export const dottedCircle = (upm, xHeight) => {
  const r = Math.round((xHeight || upm * 0.5) * 0.42);
  const cx = Math.round(r + upm * 0.06);
  const cy = Math.round((xHeight || upm * 0.5) / 2);
  const dot = Math.max(8, Math.round(r * 0.13));
  const contours = [];
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    contours.push(circle(Math.round(cx + r * Math.cos(a)), Math.round(cy + r * Math.sin(a)), dot));
  }
  return { contours, advance: Math.round(2 * cx) };
};

/** .notdef: an empty box. */
export const notdefBox = (upm, ascent) => {
  const w = Math.round(upm * 0.5); const h = Math.round(ascent || upm * 0.7); const t = Math.max(10, Math.round(upm * 0.05)); const m = Math.round(upm * 0.05);
  const outer = rect(m, 0, m + w, h);
  const inner = rect(m + t, t, m + w - t, h - t).reverse();
  return { contours: [outer, [inner[0], ...inner.slice(1)]], advance: w + 2 * m };
};

