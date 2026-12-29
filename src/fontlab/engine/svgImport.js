// SVG drawings → glyph contours. Reads <path>, <rect>, <circle>, <ellipse>, <polygon> and
// <polyline> with transforms on them and their groups; arcs become cubic curves.
// Works without a DOM, so it runs in tests too.

import { multiply, applyPoint } from './outline';
import { paintedOutline } from './painted';

// --- a small XML reader: elements with attributes and children -----------------------------
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'' };
/** A value as it is meant: programs write a line break within path data as "&#xA;". */
const plainText = (s) => (!s.includes('&') ? s : s.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|(amp|lt|gt|quot|apos));/gi, (all, hex, dec, name) => { if (name) return NAMED[name.toLowerCase()]; const cp = hex ? parseInt(hex, 16) : Number(dec); return cp <= 0x10FFFF ? String.fromCodePoint(cp) : all; }));
const parseAttrs = (s) => {
  const out = {};
  s.replace(/([\w:-]+)\s*=\s*("([^"]*)"|'([^']*)')/g, (_, k, __, a, b) => { out[k] = plainText(a ?? b); return ''; });
  return out;
};
export const parseXml = (text) => {
  const root = { name: '#root', attrs: {}, children: [] };
  const stack = [root];
  const clean = text.replace(/<!--[\s\S]*?-->/g, '').replace(/<\?[\s\S]*?\?>/g, '').replace(/<!DOCTYPE[\s\S]*?>/gi, '').replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, '');
  const re = /<\/?([\w:-]+)((?:[^<>"']|"[^"<]*"|'[^'<]*')*?)(\/?)>/g; // (a value may hold a ">")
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
  const NEEDS = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7 };
  // a path is drawn up to its first fault: a command without all its numbers, or one that is no command
  const whole = (C) => { for (let k = 0; k < NEEDS[C]; k++) if (i + k >= tokens.length || !Number.isFinite(Number(tokens[i + k]))) return false; return !!NEEDS[C]; };
  const has = () => i < tokens.length && !/^[a-z]$/i.test(tokens[i]);
  // (a shape that comes back to where it began has that point once, with Z or without)
  const end = () => { if (cur?.length) { const f = cur[0]; const l = cur[cur.length - 1]; if (cur.length > 1 && l.on && Math.abs(l.x - f.x) < 1e-6 && Math.abs(l.y - f.y) < 1e-6) cur.pop(); contours.push(cur); } cur = null; };
  const start = (nx, ny) => { end(); cur = [{ x: nx, y: ny, on: true }]; sx = nx; sy = ny; };
  const line = (nx, ny) => { if (!cur) start(x, y); cur.push({ x: nx, y: ny, on: true }); };
  const cubic = (a, b, c, e, f, g) => { if (!cur) start(x, y); cur.push({ x: a, y: b, on: false, cubic: true }, { x: c, y: e, on: false, cubic: true }, { x: f, y: g, on: true }); };
  path: while (i < tokens.length) {
    if (/^[a-z]$/i.test(tokens[i])) cmd = tokens[i++];
    if (!cmd) break;
    const rel = cmd === cmd.toLowerCase();
    const C = cmd.toUpperCase();
    if (C === 'Z') { end(); x = sx; y = sy; lastC = lastQ = null; if (!has()) continue; break; }
    do {
      if (!whole(C)) break path;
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
      }
    } while (has());
  }
  end();
  return contours.filter(c => c.length >= 2);
};

const rectContour = (x, y, w, h, rx = 0, ry = rx) => {
  rx = Math.min(rx, w / 2); ry = Math.min(ry, h / 2);
  if (!rx || !ry) return [{ x, y, on: true }, { x: x + w, y, on: true }, { x: x + w, y: y + h, on: true }, { x, y: y + h, on: true }];
  return pathToContours(`M${x + rx} ${y}H${x + w - rx}A${rx} ${ry} 0 0 1 ${x + w} ${y + ry}V${y + h - ry}A${rx} ${ry} 0 0 1 ${x + w - rx} ${y + h}H${x + rx}A${rx} ${ry} 0 0 1 ${x} ${y + h - ry}V${y + ry}A${rx} ${ry} 0 0 1 ${x + rx} ${y}Z`)[0];
};
const ellipseContour = (cx, cy, rx, ry) => pathToContours(`M${cx + rx} ${cy}A${rx} ${ry} 0 0 1 ${cx} ${cy + ry}A${rx} ${ry} 0 0 1 ${cx - rx} ${cy}A${rx} ${ry} 0 0 1 ${cx} ${cy - ry}A${rx} ${ry} 0 0 1 ${cx + rx} ${cy}Z`)[0];
const n = (v, d = 0) => { const x = parseFloat(v); return Number.isFinite(x) ? x : d; };
const UNITS = { px: 1, pt: 4 / 3, pc: 16, mm: 96 / 25.4, cm: 96 / 2.54, q: 96 / 101.6, in: 96, em: 16, rem: 16, ex: 8, ch: 8 };
/** A length in user units; `whole` is what 100% stands for. */
const len = (v, whole = 0, d = 0) => { const m = /^\s*([-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)\s*(%|[a-z]*)\s*$/i.exec(v ?? ''); if (!m) return n(v, d); return m[2] === '%' ? (Number(m[1]) * whole) / 100 : Number(m[1]) * (UNITS[m[2].toLowerCase()] ?? 1); };

/** The rules of the drawing's <style> elements, the strongest last: [{ fits(element), props }]. Selectors of one element only (.cls-1, #id, path, g.a). */
const readStyles = (text) => {
  const rules = []; let order = 0;
  for (const [, css] of text.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi)) {
    const plain = css.replace(/<!\[CDATA\[|\]\]>|<!--|-->/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/@[^{};]*(?:;|\{(?:[^{}]*\{[^{}]*\})*[^{}]*\})/g, '');
    for (const [, heads, body] of plain.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const props = {}; body.split(';').forEach((d) => { const at = d.indexOf(':'); if (at > 0) props[d.slice(0, at).trim().toLowerCase()] = d.slice(at + 1).replace(/!\s*important/i, '').trim(); });
      heads.split(',').forEach((s) => {
        const m = /^(\*|[a-z][\w-]*)?((?:[.#][\w-]+)*)$/i.exec(s.trim()); if (!m || !m[0]) return;
        const more = m[2].match(/[.#][\w-]+/g) || []; const name = m[1] === '*' ? null : m[1];
        const weight = more.reduce((w, x) => w + (x[0] === '#' ? 100 : 10), name ? 1 : 0);
        rules.push({ props, weight, order: order++, fits: (el) => (!name || el.name === name) && more.every(x => (x[0] === '#' ? el.attrs.id === x.slice(1) : (el.attrs.class || '').split(/\s+/).includes(x.slice(1)))) });
      });
    }
  }
  return rules.sort((a, b) => a.weight - b.weight || a.order - b.order);
};

const COLOURS = { snow: 0.99, ivory: 0.99, whitesmoke: 0.96, gray: 0.5, grey: 0.5, silver: 0.75, lightgray: 0.83, lightgrey: 0.83, red: 0.3, blue: 0.11, green: 0.29, yellow: 0.89, navy: 0.06, orange: 0.67 };
/** How light a fill is (0 black to 1 white), how much it covers, and what colour it is (painted.js); something in between for a gradient or a name not known here. */
const shadeOf = (fill, opacity) => {
  const s = String(fill).trim().toLowerCase(); const part = (v) => (/%$/.test(v) ? parseFloat(v) / 100 : parseFloat(v)); let rgb = null; let alpha = opacity === undefined ? 1 : part(String(opacity)); if (!Number.isFinite(alpha)) alpha = 1;
  const hex = /^#([0-9a-f]{3,8})$/.exec(s)?.[1];
  if (hex) { const h = hex.length < 6 ? [...hex].map(c => c + c).join('') : hex; rgb = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255); if (h.length === 8) alpha *= parseInt(h.slice(6, 8), 16) / 255; }
  const fn = /^(rgb|hsl)a?\(([^)]*)\)$/.exec(s);
  if (fn) { const v = fn[2].split(/[\s,/]+/).filter(Boolean); if (v[3] !== undefined) alpha *= part(v[3]); if (fn[1] === 'rgb') rgb = v.slice(0, 3).map(x => (/%$/.test(x) ? parseFloat(x) / 100 : parseFloat(x) / 255)); else return { light: parseFloat(v[2]) / 100, alpha, colour: s }; }
  if (s === 'transparent') return { light: 1, alpha: 0, colour: s };
  if (s === 'white') rgb = [1, 1, 1]; if (s === 'black' || s === 'currentcolor') rgb = [0, 0, 0];
  return { light: rgb ? 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2] : COLOURS[s] ?? 0.5, alpha, colour: rgb?.every(Number.isFinite) ? rgb : s };
};

/** Whether all points of a contour lie on one line: it has no inside, so it draws nothing. */
export const isFlat = (c) => {
  const a = c[0]; const b = c.reduce((far, q) => (Math.hypot(q.x - a.x, q.y - a.y) > Math.hypot(far.x - a.x, far.y - a.y) ? q : far), a);
  const long = Math.hypot(b.x - a.x, b.y - a.y);
  return long < 1e-9 || c.every(q => Math.abs((b.x - a.x) * (q.y - a.y) - (b.y - a.y) * (q.x - a.x)) / long < long * 1e-6);
};

/**
 * What an SVG document paints, as outlines in SVG user units (y down), with transforms applied (painted.js: shapes of one colour are one).
 * @returns {{ contours, viewBox: {x,y,w,h}|null, strokes: number, background: boolean }}  strokes: shapes left out because only their line is drawn, or they are nothing but a line; background: a lighter ground behind the drawing was left out
 */
export const svgToContours = (text) => {
  const root = parseXml(text); const rules = readStyles(text);
  /** A property of an element: from its style, else the drawing's style rules, else the attribute. */
  const styleOf = (el, name) => {
    const own = new RegExp(`(?:^|;)\\s*${name}\\s*:\\s*([^;!]+)`, 'i').exec(el.attrs.style || '')?.[1].trim(); if (own !== undefined) return own;
    for (let k = rules.length - 1; k >= 0; k--) if (rules[k].props[name] !== undefined && rules[k].fits(el)) return rules[k].props[name];
    return el.attrs[name];
  };
  const svg = root.children.find(c => c.name === 'svg') || root;
  const vb = svg.attrs.viewBox ? nums(svg.attrs.viewBox) : null;
  const viewBox = vb && vb.length === 4 ? { x: vb[0], y: vb[1], w: vb[2], h: vb[3] } : ([svg.attrs.width, svg.attrs.height].every(v => v && !/%/.test(v) && len(v) > 0) ? { x: 0, y: 0, w: len(svg.attrs.width), h: len(svg.attrs.height) } : null);
  const across = viewBox?.w || 100; const down = viewBox?.h || 100; const span = Math.hypot(across, down) / Math.SQRT2; // what percentages are of
  const out = []; let strokes = 0; // the shapes: their contours and how light they are
  const byId = new Map(); const index = (el) => { if (el.attrs.id && !byId.has(el.attrs.id)) byId.set(el.attrs.id, el); el.children.forEach(index); }; index(root);
  // `look`: fill, stroke and visibility as groups hand them down
  const walk = (el, m, look, depth = 0) => {
    if (['defs', 'clipPath', 'mask', 'style', 'title', 'desc', 'metadata', 'linearGradient', 'radialGradient', 'pattern', 'marker'].includes(el.name) || (el.name === 'symbol' && !depth)) return;
    if (styleOf(el, 'display') === 'none' || parseFloat(styleOf(el, 'opacity')) === 0) return;
    const now = Object.fromEntries(Object.entries(look).map(([k, v]) => { const own = styleOf(el, k); return [k, own === undefined || own === 'inherit' ? v : own]; }));
    const mm = multiply(m, parseTransform(el.attrs.transform));
    let cs = [];
    const a = el.attrs;
    if (el.name === 'use') {
      const target = byId.get((a.href ?? a['xlink:href'] ?? '').replace(/^#/, ''));
      if (!target || depth > 8) return;
      let at = multiply(mm, [1, 0, 0, 1, len(a.x, across), len(a.y, down)]);
      const box = target.name === 'symbol' && nums(target.attrs.viewBox || '');
      if (box && box.length === 4 && a.width && a.height) { // a symbol fills the size it is used at, in its middle
        const w = len(a.width, across); const h = len(a.height, down); const s = Math.min(w / box[2], h / box[3]);
        at = multiply(at, [s, 0, 0, s, (w - box[2] * s) / 2 - box[0] * s, (h - box[3] * s) / 2 - box[1] * s]);
      }
      walk(target, at, now, depth + 1);
      return;
    }
    if (el.name === 'path' && a.d) cs = pathToContours(a.d);
    else if (el.name === 'rect') cs = [rectContour(len(a.x, across), len(a.y, down), len(a.width, across), len(a.height, down), len(a.rx ?? a.ry, across), len(a.ry ?? a.rx, down))];
    else if (el.name === 'circle') cs = [ellipseContour(len(a.cx, across), len(a.cy, down), len(a.r, span), len(a.r, span))];
    else if (el.name === 'ellipse') cs = [ellipseContour(len(a.cx, across), len(a.cy, down), len(a.rx, across), len(a.ry, down))];
    else if (el.name === 'polygon' || el.name === 'polyline') { const v = nums(a.points || ''); const c = []; for (let k = 0; k + 1 < v.length; k += 2) c.push({ x: v[k], y: v[k + 1], on: true }); cs = [c]; }
    else if (el.name === 'line' && now.stroke !== 'none') cs = [[{ x: len(a.x1, across), y: len(a.y1, down), on: true }, { x: len(a.x2, across), y: len(a.y2, down), on: true }]]; // (nothing but a line: it is counted)
    cs = cs.filter(c => c && c.length >= 2);
    if (cs.length && (now.visibility === 'hidden' || now.visibility === 'collapse')) cs = [];
    const { light, alpha, colour } = shadeOf(now.fill, now['fill-opacity']);
    if (cs.length && (now.fill === 'none' || !alpha)) { if (now.stroke !== 'none') strokes++; cs = []; }
    const inside = cs.filter(c => !isFlat(c)); if (cs.length && !inside.length) strokes++;
    const placed = inside.map(c => c.map(p => { const [x, y] = applyPoint(mm, p.x, p.y); return { ...p, x, y }; })).filter(c => c.every(p => Number.isFinite(p.x) && Number.isFinite(p.y)));
    if (placed.length) out.push({ contours: placed, light, colour, even: /^evenodd$/i.test(now['fill-rule'] || '') });
    el.children.forEach(ch => walk(ch, mm, now, depth));
  };
  walk(svg, [1, 0, 0, 1, 0, 0], { fill: 'black', stroke: 'none', visibility: 'visible', 'fill-opacity': undefined, 'fill-rule': undefined });
  // a sheet of paper behind the drawing is no ink: a plain rectangle, drawn first, as large as the picture, nothing on it lighter and something darker
  const first = out[0]; let background = false;
  if (out.length > 1 && viewBox && first.contours.length === 1 && first.contours[0].every(p => p.on) && out.slice(1).every(s => s.light <= first.light) && out.some(s => s.light < first.light)) {
    const c = first.contours[0]; const xs = c.map(p => p.x); const ys = c.map(p => p.y); const near = Math.max(viewBox.w, viewBox.h) * 0.01;
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    background = c.every(p => (p.x === x0 || p.x === x1) && (p.y === y0 || p.y === y1)) && x0 <= viewBox.x + near && y0 <= viewBox.y + near && x1 >= viewBox.x + viewBox.w - near && y1 >= viewBox.y + viewBox.h - near;
  }
  return { contours: paintedOutline(out.slice(background ? 1 : 0), { paper: background ? first.colour : null }), viewBox, strokes, background };
};
