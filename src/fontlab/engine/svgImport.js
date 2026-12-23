// SVG drawings → glyph contours. Reads <path>, <rect>, <circle>, <ellipse>, <polygon> and
// <polyline> with transforms on them and their groups; arcs become cubic curves.
// Works without a DOM, so it runs in tests too.

import { multiply, applyPoint } from './outline';

// --- a small XML reader: elements with attributes and children -----------------------------
const parseAttrs = (s) => {
  const out = {};
  s.replace(/([\w:-]+)\s*=\s*("([^"]*)"|'([^']*)')/g, (_, k, __, a, b) => { out[k] = a ?? b; return ''; });
  return out;
};
export const parseXml = (text) => {
  const root = { name: '#root', attrs: {}, children: [] };
  const stack = [root];
  const clean = text.replace(/<!--[\s\S]*?-->/g, '').replace(/<\?[\s\S]*?\?>/g, '').replace(/<!DOCTYPE[\s\S]*?>/gi, '').replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, '');
  const re = /<\/?([\w:-]+)([^>]*?)(\/?)>/g;
  let m;
  while ((m = re.exec(clean))) {
    const [tag, name, rest, selfClose] = m;
    const short = name.replace(/^svg:/, '');
    if (tag.startsWith('</')) { while (stack.length > 1 && stack.pop().name !== short) { /* unwind */ } continue; }
    const el = { name: short, attrs: parseAttrs(rest), children: [] };
    stack[stack.length - 1].children.push(el);
    if (!selfClose && !rest.trim().endsWith('/')) stack.push(el);
  }
  return root;
};

// --- transforms ---------------------------------------------------------------------------
const nums = (s) => (s.match(/-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) || []).map(Number);
export const parseTransform = (s) => {
  let m = [1, 0, 0, 1, 0, 0];
  if (!s) return m;
  const re = /(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/g;
  let t;
  while ((t = re.exec(s))) {
    const v = nums(t[2]);
    let n = [1, 0, 0, 1, 0, 0];
    if (t[1] === 'matrix' && v.length >= 6) n = v.slice(0, 6);
    else if (t[1] === 'translate') n = [1, 0, 0, 1, v[0] || 0, v[1] || 0];
    else if (t[1] === 'scale') n = [v[0] ?? 1, 0, 0, v[1] ?? v[0] ?? 1, 0, 0];
    else if (t[1] === 'rotate') {
      const a = ((v[0] || 0) * Math.PI) / 180; const c = Math.cos(a); const s2 = Math.sin(a);
      n = [c, s2, -s2, c, 0, 0];
      if (v.length >= 3) n = multiply(multiply([1, 0, 0, 1, v[1], v[2]], n), [1, 0, 0, 1, -v[1], -v[2]]);
    } else if (t[1] === 'skewX') n = [1, 0, Math.tan(((v[0] || 0) * Math.PI) / 180), 1, 0, 0];
    else if (t[1] === 'skewY') n = [1, Math.tan(((v[0] || 0) * Math.PI) / 180), 0, 1, 0, 0];
    m = multiply(m, n);
  }
  return m;
};

// --- path data → contours (cubic and line segments) ---------------------------------------
const arcToCubics = (x1, y1, rx, ry, phi, large, sweep, x2, y2) => {
  if (rx === 0 || ry === 0) return [[x2, y2, x2, y2, x2, y2]];
  const sin = Math.sin((phi * Math.PI) / 180); const cos = Math.cos((phi * Math.PI) / 180);
  const dx = (x1 - x2) / 2; const dy = (y1 - y2) / 2;
  const x1p = cos * dx + sin * dy; const y1p = -sin * dx + cos * dy;
  rx = Math.abs(rx); ry = Math.abs(ry);
  const lam = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (lam > 1) { rx *= Math.sqrt(lam); ry *= Math.sqrt(lam); }
  const sign = large === sweep ? -1 : 1;
  const num = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p;
  const co = sign * Math.sqrt(Math.max(0, num / (rx * rx * y1p * y1p + ry * ry * x1p * x1p)));
  const cxp = (co * rx * y1p) / ry; const cyp = (-co * ry * x1p) / rx;
  const cx = cos * cxp - sin * cyp + (x1 + x2) / 2; const cy = sin * cxp + cos * cyp + (y1 + y2) / 2;
  const ang = (ux, uy, vx, vy) => { const a = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy); return a; };
  let t1 = ang(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
  let dt = ang((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
  if (!sweep && dt > 0) dt -= 2 * Math.PI; else if (sweep && dt < 0) dt += 2 * Math.PI;
  const segs = Math.ceil(Math.abs(dt) / (Math.PI / 2));
  const d = dt / segs; const k = (4 / 3) * Math.tan(d / 4);
  const out = [];
  const pt = (t) => [cx + rx * Math.cos(t) * cos - ry * Math.sin(t) * sin, cy + rx * Math.cos(t) * sin + ry * Math.sin(t) * cos];
  const dv = (t) => [-rx * Math.sin(t) * cos - ry * Math.cos(t) * sin, -rx * Math.sin(t) * sin + ry * Math.cos(t) * cos];
  for (let i = 0; i < segs; i++) {
    const a = t1; const b = t1 + d;
    const p1 = pt(a); const p2 = pt(b); const d1 = dv(a); const d2 = dv(b);
    out.push([p1[0] + k * d1[0], p1[1] + k * d1[1], p2[0] - k * d2[0], p2[1] - k * d2[1], p2[0], p2[1]]);
    t1 = b;
  }
  return out;
};

/** Path data as commands and numbers. The two flags of an arc are one digit each and may touch what follows: "a10 10 0 0120 0". */
const pathTokens = (d) => {
  const out = []; const re = /([a-df-z])|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi; const flag = /[\s,]*([01])/y;
  let at = -1; // the place inside an arc's seven values
  for (;;) {
    if (at % 7 === 3 || at % 7 === 4) { flag.lastIndex = re.lastIndex; const f = flag.exec(d); if (f) { out.push(f[1]); re.lastIndex = flag.lastIndex; at++; continue; } }
    const m = re.exec(d); if (!m) return out;
    out.push(m[0]);
    if (m[1]) at = /a/i.test(m[1]) ? 0 : -1; else if (at >= 0) at++;
  }
};

/** SVG path data → contours in the SVG's own coordinates (y down). */
export const pathToContours = (d) => {
  const tokens = pathTokens(d);
  const contours = []; let cur = null;
  let x = 0; let y = 0; let sx = 0; let sy = 0; let lastC = null; let lastQ = null; let cmd = null;
  let i = 0;
  const num = () => Number(tokens[i++]);
  const has = () => i < tokens.length && !/^[a-z]$/i.test(tokens[i]);
  const start = (nx, ny) => { if (cur && cur.length) contours.push(cur); cur = [{ x: nx, y: ny, on: true }]; sx = nx; sy = ny; };
  const line = (nx, ny) => { if (!cur) start(x, y); cur.push({ x: nx, y: ny, on: true }); };
  const cubic = (a, b, c, e, f, g) => { if (!cur) start(x, y); cur.push({ x: a, y: b, on: false, cubic: true }, { x: c, y: e, on: false, cubic: true }, { x: f, y: g, on: true }); };
  while (i < tokens.length) {
    if (/^[a-z]$/i.test(tokens[i])) cmd = tokens[i++];
    if (!cmd) break;
    const rel = cmd === cmd.toLowerCase();
    const C = cmd.toUpperCase();
    if (C === 'Z') { if (cur && cur.length) { const f = cur[0]; const l = cur[cur.length - 1]; if (cur.length > 1 && l.on && Math.abs(l.x - f.x) < 1e-6 && Math.abs(l.y - f.y) < 1e-6) cur.pop(); contours.push(cur); } cur = null; x = sx; y = sy; lastC = lastQ = null; if (!has()) continue; }
    do {
      if (C === 'M') { const nx = num() + (rel ? x : 0); const ny = num() + (rel ? y : 0); start(nx, ny); x = nx; y = ny; cmd = rel ? 'l' : 'L'; lastC = lastQ = null; break; }
      if (C === 'L') { const nx = num() + (rel ? x : 0); const ny = num() + (rel ? y : 0); line(nx, ny); x = nx; y = ny; lastC = lastQ = null; }
      else if (C === 'H') { const nx = num() + (rel ? x : 0); line(nx, y); x = nx; lastC = lastQ = null; }
      else if (C === 'V') { const ny = num() + (rel ? y : 0); line(x, ny); y = ny; lastC = lastQ = null; }
      else if (C === 'C' || C === 'S') {
        let a; let b;
        if (C === 'C') { a = num() + (rel ? x : 0); b = num() + (rel ? y : 0); } else { a = lastC ? 2 * x - lastC[0] : x; b = lastC ? 2 * y - lastC[1] : y; }
        const c = num() + (rel ? x : 0); const e = num() + (rel ? y : 0); const f = num() + (rel ? x : 0); const g = num() + (rel ? y : 0);
        cubic(a, b, c, e, f, g); lastC = [c, e]; lastQ = null; x = f; y = g;
      } else if (C === 'Q' || C === 'T') {
        let a; let b;
        if (C === 'Q') { a = num() + (rel ? x : 0); b = num() + (rel ? y : 0); } else { a = lastQ ? 2 * x - lastQ[0] : x; b = lastQ ? 2 * y - lastQ[1] : y; }
        const f = num() + (rel ? x : 0); const g = num() + (rel ? y : 0);
        if (!cur) start(x, y);
        cur.push({ x: a, y: b, on: false }, { x: f, y: g, on: true }); lastQ = [a, b]; lastC = null; x = f; y = g;
      } else if (C === 'A') {
        const rx = num(); const ry = num(); const rot = num(); const large = num(); const sweep = num();
        const f = num() + (rel ? x : 0); const g = num() + (rel ? y : 0);
        arcToCubics(x, y, rx, ry, rot, large, sweep, f, g).forEach(c => cubic(...c));
        x = f; y = g; lastC = lastQ = null;
      } else { i++; }
    } while (has());
  }
  if (cur && cur.length) contours.push(cur);
  return contours.filter(c => c.length >= 2);
};

const rectContour = (x, y, w, h, rx = 0, ry = rx) => {
  rx = Math.min(rx, w / 2); ry = Math.min(ry, h / 2);
  if (!rx || !ry) return [{ x, y, on: true }, { x: x + w, y, on: true }, { x: x + w, y: y + h, on: true }, { x, y: y + h, on: true }];
  return pathToContours(`M${x + rx} ${y}H${x + w - rx}A${rx} ${ry} 0 0 1 ${x + w} ${y + ry}V${y + h - ry}A${rx} ${ry} 0 0 1 ${x + w - rx} ${y + h}H${x + rx}A${rx} ${ry} 0 0 1 ${x} ${y + h - ry}V${y + ry}A${rx} ${ry} 0 0 1 ${x + rx} ${y}Z`)[0];
};
const ellipseContour = (cx, cy, rx, ry) => pathToContours(`M${cx + rx} ${cy}A${rx} ${ry} 0 0 1 ${cx} ${cy + ry}A${rx} ${ry} 0 0 1 ${cx - rx} ${cy}A${rx} ${ry} 0 0 1 ${cx} ${cy - ry}A${rx} ${ry} 0 0 1 ${cx + rx} ${cy}Z`)[0];
const n = (v, d = 0) => { const x = parseFloat(v); return Number.isFinite(x) ? x : d; };

/** Whether all points of a contour lie on one line: it has no inside, so it draws nothing. */
export const isFlat = (c) => {
  const a = c[0]; const b = c.reduce((far, q) => (Math.hypot(q.x - a.x, q.y - a.y) > Math.hypot(far.x - a.x, far.y - a.y) ? q : far), a);
  const long = Math.hypot(b.x - a.x, b.y - a.y);
  return long < 1e-9 || c.every(q => Math.abs((b.x - a.x) * (q.y - a.y) - (b.y - a.y) * (q.x - a.x)) / long < long * 1e-6);
};

/** A property of an element: from its style, else the attribute. */
const styleOf = (el, name) => new RegExp(`(?:^|;)\\s*${name}\\s*:\\s*([^;!]+)`, 'i').exec(el.attrs.style || '')?.[1].trim() ?? el.attrs[name];

/**
 * Every filled shape of an SVG document, in SVG user units (y down), with transforms applied.
 * @returns {{ contours, viewBox: {x,y,w,h}|null, strokes: number }}  strokes: shapes left out because only their line is drawn, or they are nothing but a line
 */
export const svgToContours = (text) => {
  const root = parseXml(text);
  const svg = root.children.find(c => c.name === 'svg') || root;
  const vb = svg.attrs.viewBox ? nums(svg.attrs.viewBox) : null;
  const viewBox = vb && vb.length === 4 ? { x: vb[0], y: vb[1], w: vb[2], h: vb[3] } : (svg.attrs.width && svg.attrs.height ? { x: 0, y: 0, w: n(svg.attrs.width), h: n(svg.attrs.height) } : null);
  const out = []; let strokes = 0;
  const byId = new Map(); const index = (el) => { if (el.attrs.id && !byId.has(el.attrs.id)) byId.set(el.attrs.id, el); el.children.forEach(index); }; index(root);
  // `look`: fill, stroke and visibility as groups hand them down
  const walk = (el, m, look, depth = 0) => {
    if (['defs', 'clipPath', 'mask', 'style', 'title', 'desc', 'metadata', 'linearGradient', 'radialGradient', 'pattern', 'marker'].includes(el.name) || (el.name === 'symbol' && !depth)) return;
    if (styleOf(el, 'display') === 'none') return;
    const now = Object.fromEntries(Object.entries(look).map(([k, v]) => { const own = styleOf(el, k); return [k, own === undefined || own === 'inherit' ? v : own]; }));
    const mm = multiply(m, parseTransform(el.attrs.transform));
    let cs = [];
    const a = el.attrs;
    if (el.name === 'use') {
      const target = byId.get((a.href ?? a['xlink:href'] ?? '').replace(/^#/, ''));
      if (!target || depth > 8) return;
      let at = multiply(mm, [1, 0, 0, 1, n(a.x), n(a.y)]);
      const box = target.name === 'symbol' && nums(target.attrs.viewBox || '');
      if (box && box.length === 4 && a.width && a.height) { // a symbol fills the size it is used at, in its middle
        const w = n(a.width); const h = n(a.height); const s = Math.min(w / box[2], h / box[3]);
        at = multiply(at, [s, 0, 0, s, (w - box[2] * s) / 2 - box[0] * s, (h - box[3] * s) / 2 - box[1] * s]);
      }
      walk(target, at, now, depth + 1);
      return;
    }
    if (el.name === 'path' && a.d) cs = pathToContours(a.d);
    else if (el.name === 'rect') cs = [rectContour(n(a.x), n(a.y), n(a.width), n(a.height), n(a.rx, n(a.ry)), n(a.ry, n(a.rx)))];
    else if (el.name === 'circle') cs = [ellipseContour(n(a.cx), n(a.cy), n(a.r), n(a.r))];
    else if (el.name === 'ellipse') cs = [ellipseContour(n(a.cx), n(a.cy), n(a.rx), n(a.ry))];
    else if (el.name === 'polygon' || el.name === 'polyline') { const v = nums(a.points || ''); const c = []; for (let k = 0; k + 1 < v.length; k += 2) c.push({ x: v[k], y: v[k + 1], on: true }); cs = [c]; }
    cs = cs.filter(c => c && c.length >= 2);
    if (cs.length && (now.visibility === 'hidden' || now.visibility === 'collapse')) cs = [];
    if (cs.length && now.fill === 'none') { if (now.stroke !== 'none') strokes++; cs = []; }
    const inside = cs.filter(c => !isFlat(c)); if (cs.length && !inside.length) strokes++;
    inside.forEach(c => out.push(c.map(p => { const [x, y] = applyPoint(mm, p.x, p.y); return { ...p, x, y }; })));
    el.children.forEach(ch => walk(ch, mm, now, depth));
  };
  walk(svg, [1, 0, 0, 1, 0, 0], { fill: 'black', stroke: 'none', visibility: 'visible' });
  return { contours: out, viewBox, strokes };
};
