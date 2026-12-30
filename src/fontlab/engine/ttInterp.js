// Runs the TrueType instructions of a font, so that the pixel preview shows what hinting really does at a size.
// It works in 26.6 fixed point and rounds as FreeType does (interpreter version 40, "ClearType backward compatibility"),
// which is how Linux, Android and Chrome OS draw and very near to Windows: only heights are fitted to the pixels; widths and
// sideways positions stay as drawn. `mono: true` runs everything, as for black and white pixels without greys.
//
// Names follow the OpenType specification (rp0, zp0, the freedom and projection vectors); an instruction that is out of order
// ends the program of that glyph with an error, and the glyph is then drawn without hints, as font programs do.

const F2 = 0x4000;
/** a × b ÷ c, rounded to the nearest, halves away from zero. */
const mulDiv = (a, b, c) => { if (!c) return 0x7FFFFFFF; const p = a * b; const s = (p < 0) !== (c < 0) ? -1 : 1; return p === 0 ? 0 : s * Math.floor((Math.abs(p) + Math.floor(Math.abs(c) / 2)) / Math.abs(c)); };
/** Units × a 16.16 scale. */
const scaled = (a, scale) => mulDiv(a, scale, 0x10000);
const pixRound = (x) => (x + 32) & ~63; const pixFloor = (x) => x & ~63;
const TOUCH_X = 1; const TOUCH_Y = 2;
const MOST_STEPS = 1000000; // what one program may do; an instruction that goes over many points or bytes counts for more than one
const MOST_PARTS = 2000; // glyphs one glyph may be put together from, parts of parts counted each time
const FAR = 16; // ems a point can be moved: a program that sends one further is at fault, and its picture would fill the memory

/** One set of points: `cur` as moved so far, `org` as scaled, `orus` in units. */
const zoneOf = (n) => ({ n, curX: new Int32Array(n), curY: new Int32Array(n), orgX: new Int32Array(n), orgY: new Int32Array(n), orusX: new Int32Array(n), orusY: new Int32Array(n), on: new Uint8Array(n), touch: new Uint8Array(n), ends: [] });

const ROUNDERS = {
  half: (d) => (d >= 0 ? Math.max(pixFloor(d) + 32, 32) : Math.min(-(pixFloor(-d) + 32), -32)),
  grid: (d) => (d >= 0 ? pixRound(d) : -pixRound(-d)),
  double: (d) => (d >= 0 ? (d + 16) & ~31 : -((-d + 16) & ~31)),
  down: (d) => (d >= 0 ? pixFloor(d) : -pixFloor(-d)),
  up: (d) => (d >= 0 ? (d + 63) & ~63 : -((-d + 63) & ~63)),
  off: (d) => d,
};
const superRound = (grid, sel) => {
  let period = [grid / 2, grid, grid * 2, grid][(sel >> 6) & 3]; let phase = [0, period / 4, period / 2, period * 3 / 4][(sel >> 4) & 3]; let threshold = (sel & 15) === 0 ? period - 1 : ((sel & 15) - 4) * period / 8;
  [period, phase, threshold] = [period, phase, threshold].map(x => Math.trunc(x) >> 8);
  // (a period of 45° is no power of two)
  const step = (x) => (grid === 0x4000 ? x & -period : Math.trunc(x / period) * period);
  return (d) => { if (d >= 0) { const v = step(d - phase + threshold) + phase; return v < 0 ? phase : v; } const v = -(step(threshold - phase - d) + phase); return v > 0 ? -phase : v; };
};

const DEFAULTS = () => ({ rp0: 0, rp1: 0, rp2: 0, pv: [F2, 0], fv: [F2, 0], dv: [F2, 0], loop: 1, minDist: 64, round: ROUNDERS.grid, autoFlip: true, cutIn: 68, singleCut: 0, singleValue: 0, deltaBase: 9, deltaShift: 3, control: 0, gep0: 1, gep1: 1, gep2: 1 });

/**
 * A program that runs instructions over zones of points.
 * @param {{ storage: Int32Array, cvt: Int32Array, functions: Map, defs: Map, twilight: object, ppem: number, scale: number, mono: boolean, GS: object, inGlyph: boolean, inPrep: boolean, zone: object, composite: boolean, ins: Uint8Array }} x
 */
const run = (x, code) => {
  const { storage, cvt, functions, defs, mono } = x; const g = { ...x.GS, rp0: 0, rp1: 0, rp2: 0, pv: [F2, 0], fv: [F2, 0], dv: [F2, 0], loop: 1, round: ROUNDERS.grid, gep0: 1, gep1: 1, gep2: 1 };
  const empty = zoneOf(0); const zoneBy = (i) => { if (i === 0) return x.twilight; if (i === 1) return x.zone || empty; throw new Error('No such zone.'); };
  let zp0 = zoneBy(1); let zp1 = zp0; let zp2 = zp0; const stack = []; let steps = 0; let passed = 0;
  const spend = (n) => { steps += n; if (steps > MOST_STEPS) throw new Error('The instructions never end.'); };
  // heights only, as today's rasterisers do, unless the font asks for ClearType's own ways (INSTCTRL 3)
  let compat = !mono && !(x.GS.control & 4); let iupX = false; let iupY = false;
  const pop = () => { if (!stack.length) throw new Error('Too few values on the stack.'); return stack.pop(); }; const push = (v) => { if (stack.length > 65000) throw new Error('Too many values on the stack.'); stack.push(v | 0); };
  const dot = (dx, dy, v) => { const s = dx * v[0] + dy * v[1]; return Math.floor((s + 0x2000 + (s < 0 ? -1 : 0)) / 0x4000); };
  const proj = (dx, dy) => dot(dx, dy, g.pv); const dual = (dx, dy) => dot(dx, dy, g.dv);
  const at = (z, p) => { if (p < 0 || p >= z.n) throw new Error('A point that is not there.'); return p; }; const has = (z, p) => p >= 0 && p < z.n;
  const fdotp = () => { const f = Math.floor((g.pv[0] * g.fv[0] + g.pv[1] * g.fv[1]) / 0x4000); return Math.abs(f) < 0x400 ? 0x4000 : f; };
  const move = (z, p, d) => {
    const f = fdotp();
    if (g.fv[0]) { if (!compat) z.curX[p] += mulDiv(d, g.fv[0], f); z.touch[p] |= TOUCH_X; }
    if (g.fv[1]) { if (!(compat && iupX && iupY)) z.curY[p] += mulDiv(d, g.fv[1], f); z.touch[p] |= TOUCH_Y; }
  };
  const moveOrg = (z, p, d) => { const f = fdotp(); if (g.fv[0]) z.orgX[p] += mulDiv(d, g.fv[0], f); if (g.fv[1]) z.orgY[p] += mulDiv(d, g.fv[1], f); };
  const shiftBy = (z, p, dx, dy, touch) => {
    if (g.fv[0]) { if (!compat) z.curX[p] += dx; if (touch) z.touch[p] |= TOUCH_X; }
    if (g.fv[1]) { if (!(compat && iupX && iupY)) z.curY[p] += dy; if (touch) z.touch[p] |= TOUCH_Y; }
  };
  const curOf = (z, p) => proj(z.curX[p], z.curY[p]);
  // the distance two points have in the drawing: from the units, so that rounding does not add up
  const orgDist = (za, a, zb, b) => (g.gep0 === 0 || g.gep1 === 0 ? dual(za.orgX[a] - zb.orgX[b], za.orgY[a] - zb.orgY[b]) : scaled(dual(za.orusX[a] - zb.orusX[b], za.orusY[a] - zb.orusY[b]), x.composite ? 0x10000 : x.scale));
  const readCvt = (i) => cvt[i]; const cvtAt = (i) => { if (i < 0 || i >= cvt.length) throw new Error('A value that is not in the cvt table.'); return i; };
  const unit = (dx, dy) => { const l = Math.hypot(dx, dy); if (!l) return [F2, 0]; return [Math.round(dx / l * F2), Math.round(dy / l * F2)]; };
  const each = (fn) => { for (let n = g.loop; n > 0; n--) { const p = pop(); fn(p); } g.loop = 1; };
  const singled = (d) => (Math.abs(d - g.singleValue) < g.singleCut ? (d >= 0 ? g.singleValue : -g.singleValue) : d);
  const atLeast = (org, d) => (org >= 0 ? Math.max(d, g.minDist) : Math.min(d, -g.minDist));

  const interpolateUntouched = (alongX) => {
    if (compat) { if (iupX && iupY) return; if (alongX) iupX = true; else iupY = true; }
    const z = x.zone; if (!z) return; spend(z.n >> 3); const mask = alongX ? TOUCH_X : TOUCH_Y; const cur = alongX ? z.curX : z.curY; const org = alongX ? z.orgX : z.orgY; const orus = alongX ? z.orusX : z.orusY;
    const between = (p1, p2, r1, r2) => {
      if (p1 > p2 || r1 >= z.n || r2 >= z.n) return; let [a, b] = [r1, r2]; if (orus[a] > orus[b]) [a, b] = [b, a]; const [o1, o2, c1, c2] = [org[a], org[b], cur[a], cur[b]]; const [u1, u2] = [orus[a], orus[b]]; const [d1, d2] = [c1 - o1, c2 - o2];
      const scale = c1 === c2 || u1 === u2 ? null : Math.trunc((c2 - c1) * 0x10000 / (u2 - u1) + Math.sign(c2 - c1) * 0.5);
      for (let i = p1; i <= p2; i++) { const v = org[i]; cur[i] = v <= o1 ? v + d1 : v >= o2 ? v + d2 : scale === null ? c1 : c1 + scaled(orus[i] - u1, scale); }
    };
    let first = 0;
    z.ends.forEach((end) => {
      let p = first; while (p <= end && !(z.touch[p] & mask)) p++;
      if (p <= end) {
        const firstTouched = p; let curTouched = p; p++;
        while (p <= end) { if (z.touch[p] & mask) { between(curTouched + 1, p - 1, curTouched, p); curTouched = p; } p++; }
        if (curTouched === firstTouched) { const d = cur[curTouched] - org[curTouched]; if (d) for (let i = first; i <= end; i++) if (i !== curTouched) cur[i] += d; } else { between(curTouched + 1, end, curTouched, firstTouched); if (firstTouched > first) between(first, firstTouched - 1, curTouched, firstTouched); }
      }
      first = end + 1;
    });
  };
  /** How far a reference point was moved, along the freedom vector. */
  const refShift = (op) => { const [z, p] = op & 1 ? [zp0, g.rp1] : [zp1, g.rp2]; at(z, p); const d = proj(z.curX[p] - z.orgX[p], z.curY[p] - z.orgY[p]); const f = fdotp(); return { z, p, dx: mulDiv(d, g.fv[0], f), dy: mulDiv(d, g.fv[1], f) }; };
  const lineVector = (op, a, b, za, zb, kind) => { let dx = za[`${kind}X`][a] - zb[`${kind}X`][b]; let dy = za[`${kind}Y`][a] - zb[`${kind}Y`][b]; if (!dx && !dy) { dx = F2; return [dx, 0]; } if (op & 1) [dx, dy] = [-dy, dx]; return unit(dx, dy); };
  const deltaOf = (arg, base) => { const c = ((arg & 0xF0) >> 4) + base + g.deltaBase; if (c !== x.ppem) return 0; let b = (arg & 15) - 8; if (b >= 0) b++; return b * (1 << (6 - g.deltaShift)); };

  const exec = (bytes, depth) => {
    if (depth > 60) throw new Error('Functions call each other too deep.');
    let ip = 0;
    const skip = () => { if (++passed % 8 === 0) spend(1); const op = bytes[ip]; if (op === 0x40) ip += 2 + (bytes[ip + 1] || 0); else if (op === 0x41) ip += 2 + 2 * (bytes[ip + 1] || 0); else if (op >= 0xB0 && op <= 0xB7) ip += 2 + (op - 0xB0); else if (op >= 0xB8 && op <= 0xBF) ip += 3 + 2 * (op - 0xB8); else ip++; };
    const jump = (from, by) => { if (by === 0) throw new Error('A jump to itself.'); ip = from + by; if (ip < 0 || ip > bytes.length) throw new Error('A jump out of the program.'); };
    while (ip < bytes.length) {
      spend(1);
      const start = ip; const op = bytes[ip++];
      if (op >= 0xE0) { // MIRP
        const c = pop(); const p = pop(); if (!has(zp1, p) || c + 1 < 0 || c >= cvt.length || !has(zp0, g.rp0)) throw new Error('A point or value that is not there.');
        let want = singled(c === -1 ? 0 : readCvt(c)); if (g.gep1 === 0) { zp1.orgX[p] = zp0.orgX[g.rp0] + dot(want, 0, [g.fv[0], 0]); zp1.orgY[p] = zp0.orgY[g.rp0] + dot(want, 0, [g.fv[1], 0]); zp1.curX[p] = zp1.orgX[p]; zp1.curY[p] = zp1.orgY[p]; }
        const org = dual(zp1.orgX[p] - zp0.orgX[g.rp0], zp1.orgY[p] - zp0.orgY[g.rp0]); const now = proj(zp1.curX[p] - zp0.curX[g.rp0], zp1.curY[p] - zp0.curY[g.rp0]);
        if (g.autoFlip && (org ^ want) < 0) want = -want; let d = want;
        if (op & 4) { if (g.gep0 === g.gep1 && Math.abs(want - org) > g.cutIn) want = org; d = g.round(want); }
        if (op & 8) d = atLeast(org, d); move(zp1, p, d - now); g.rp1 = g.rp0; if (op & 16) g.rp0 = p; g.rp2 = p; continue;
      }
      if (op >= 0xC0) { // MDRP
        const p = at(zp1, pop()); at(zp0, g.rp0); const org = singled(orgDist(zp1, p, zp0, g.rp0)); let d = op & 4 ? g.round(org) : org; if (op & 8) d = atLeast(org, d);
        move(zp1, p, d - proj(zp1.curX[p] - zp0.curX[g.rp0], zp1.curY[p] - zp0.curY[g.rp0])); g.rp1 = g.rp0; g.rp2 = p; if (op & 16) g.rp0 = p; continue;
      }
      if (op >= 0xB8) { for (let n = op - 0xB8 + 1; n > 0; n--) { push(((bytes[ip] << 8) | bytes[ip + 1]) << 16 >> 16); ip += 2; } continue; }
      if (op >= 0xB0) { for (let n = op - 0xB0 + 1; n > 0; n--) push(bytes[ip++]); continue; }
      switch (op) {
        case 0x00: case 0x01: g.pv = op & 1 ? [F2, 0] : [0, F2]; g.dv = g.pv; g.fv = g.pv; break;
        case 0x02: case 0x03: g.pv = op & 1 ? [F2, 0] : [0, F2]; g.dv = g.pv; break;
        case 0x04: case 0x05: g.fv = op & 1 ? [F2, 0] : [0, F2]; break;
        case 0x06: case 0x07: case 0x08: case 0x09: { const a = pop(); const b = pop(); const v = lineVector(op, at(zp1, b), at(zp2, a), zp1, zp2, 'cur'); if (op < 8) { g.pv = v; g.dv = v; } else g.fv = v; break; }
        case 0x0A: case 0x0B: { const y = pop() << 16 >> 16; const v = unit(pop() << 16 >> 16, y); if (op === 0x0A) { g.pv = v; g.dv = v; } else g.fv = v; break; }
        case 0x0C: push(g.pv[0]); push(g.pv[1]); break;
        case 0x0D: push(g.fv[0]); push(g.fv[1]); break;
        case 0x0E: g.fv = g.pv; break;
        case 0x0F: { // ISECT
          const [b1, b0, a1, a0, p] = [pop(), pop(), pop(), pop(), pop()]; at(zp0, b0); at(zp0, b1); at(zp1, a0); at(zp1, a1); at(zp2, p);
          const [dbx, dby, dax, day, dx, dy] = [zp0.curX[b1] - zp0.curX[b0], zp0.curY[b1] - zp0.curY[b0], zp1.curX[a1] - zp1.curX[a0], zp1.curY[a1] - zp1.curY[a0], zp0.curX[b0] - zp1.curX[a0], zp0.curY[b0] - zp1.curY[a0]];
          const det = mulDiv(dax, -dby, 64) + mulDiv(day, dbx, 64); const along = mulDiv(dax, dbx, 64) + mulDiv(day, dby, 64);
          if (19 * Math.abs(det) > Math.abs(along)) { const v = mulDiv(dx, -dby, 64) + mulDiv(dy, dbx, 64); zp2.curX[p] = zp1.curX[a0] + mulDiv(v, dax, det); zp2.curY[p] = zp1.curY[a0] + mulDiv(v, day, det); } else { zp2.curX[p] = Math.trunc((zp1.curX[a0] + zp1.curX[a1] + zp0.curX[b0] + zp0.curX[b1]) / 4); zp2.curY[p] = Math.trunc((zp1.curY[a0] + zp1.curY[a1] + zp0.curY[b0] + zp0.curY[b1]) / 4); }
          zp2.touch[p] |= TOUCH_X | TOUCH_Y; break;
        }
        case 0x10: g.rp0 = pop(); break;
        case 0x11: g.rp1 = pop(); break;
        case 0x12: g.rp2 = pop(); break;
        case 0x13: g.gep0 = pop(); zp0 = zoneBy(g.gep0); break;
        case 0x14: g.gep1 = pop(); zp1 = zoneBy(g.gep1); break;
        case 0x15: g.gep2 = pop(); zp2 = zoneBy(g.gep2); break;
        case 0x16: { const n = pop(); zp0 = zp1 = zp2 = zoneBy(n); g.gep0 = g.gep1 = g.gep2 = n; break; }
        case 0x17: { const n = pop(); if (n < 0) throw new Error('A loop of less than nothing.'); g.loop = Math.min(n, 0xFFFF); break; }
        case 0x18: g.round = ROUNDERS.grid; break;
        case 0x19: g.round = ROUNDERS.half; break;
        case 0x1A: g.minDist = pop(); break;
        case 0x1B: { let depthIf = 1; while (ip < bytes.length && depthIf) { const o = bytes[ip]; if (o === 0x58) depthIf++; if (o === 0x59) depthIf--; skip(); } break; } // ELSE after a branch that was taken
        case 0x1C: jump(start, pop()); break;
        case 0x1D: g.cutIn = pop(); break;
        case 0x1E: g.singleCut = pop(); break;
        case 0x1F: g.singleValue = scaled(pop(), x.scale); break;
        case 0x20: { const v = pop(); push(v); push(v); break; }
        case 0x21: pop(); break;
        case 0x22: stack.length = 0; break;
        case 0x23: { const a = pop(); const b = pop(); push(a); push(b); break; }
        case 0x24: push(stack.length); break;
        case 0x25: case 0x26: { const k = pop(); if (k <= 0 || k > stack.length) throw new Error('Too few values on the stack.'); spend(k >> 6); if (op === 0x25) push(stack[stack.length - k]); else push(stack.splice(stack.length - k, 1)[0]); break; }
        case 0x27: { const a = pop(); const b = pop(); at(zp1, a); at(zp0, b); const d = Math.trunc(proj(zp0.curX[b] - zp1.curX[a], zp0.curY[b] - zp1.curY[a]) / 2); move(zp1, a, d); move(zp0, b, -d); break; }
        case 0x29: { const p = at(zp0, pop()); if (g.fv[0]) zp0.touch[p] &= ~TOUCH_X; if (g.fv[1]) zp0.touch[p] &= ~TOUCH_Y; break; }
        case 0x2A: case 0x2B: { const f = pop(); const n = op === 0x2A ? pop() : 1; const body = functions.get(f); if (!body) throw new Error('A function that is not there.'); for (let k = 0; k < n; k++) { spend(1); exec(body, depth + 1); } break; }
        case 0x2C: { const f = pop(); if (x.inGlyph) throw new Error('A function made inside a glyph.'); const from = ip; while (ip < bytes.length && bytes[ip] !== 0x2D) skip(); functions.set(f, bytes.subarray(from, ip)); ip++; break; }
        case 0x2D: return;
        case 0x2E: case 0x2F: { const p = at(zp0, pop()); const d = op & 1 ? (() => { const c = curOf(zp0, p); return g.round(c) - c; })() : 0; move(zp0, p, d); g.rp0 = p; g.rp1 = p; break; }
        case 0x30: case 0x31: interpolateUntouched(op === 0x31); break;
        case 0x32: case 0x33: { const { dx, dy } = refShift(op); each((p) => { if (has(zp2, p)) shiftBy(zp2, p, dx, dy, true); }); break; }
        case 0x34: case 0x35: { const c = pop(); const { z, p, dx, dy } = refShift(op); const ends = zp2.ends; if (c < 0 || c >= Math.max(ends.length, 1)) throw new Error('A contour that is not there.'); const from = c ? ends[c - 1] + 1 : 0; const to = g.gep2 === 0 ? zp2.n - 1 : ends[c] ?? -1; spend(Math.max(0, to - from) >> 3); for (let i = from; i <= to; i++) if (!(z === zp2 && p === i)) shiftBy(zp2, i, dx, dy, true); break; }
        case 0x36: case 0x37: { const n = pop(); if (n > 1) throw new Error('No such zone.'); const { z, p, dx, dy } = refShift(op); const to = g.gep2 === 0 ? zp2.n : zp2.ends.length ? zp2.ends[zp2.ends.length - 1] + 1 : 0; spend(to >> 3); for (let i = 0; i < to; i++) if (!(z === zp2 && p === i)) shiftBy(zp2, i, dx, dy, false); break; }
        case 0x38: { // SHPIX
          const d = pop(); const dx = dot(d, 0, [g.fv[0], 0]); const dy = dot(d, 0, [g.fv[1], 0]); const twilight = g.gep0 === 0 || g.gep1 === 0 || g.gep2 === 0;
          each((p) => { if (!has(zp2, p)) return; if (compat) { if (twilight || (!(iupX && iupY) && ((x.composite && g.fv[1]) || (zp2.touch[p] & TOUCH_Y)))) shiftBy(zp2, p, 0, dy, true); } else shiftBy(zp2, p, dx, dy, true); }); break;
        }
        case 0x39: { // IP
          const twilight = g.gep0 === 0 || g.gep1 === 0 || g.gep2 === 0; at(zp0, g.rp1); const k = twilight ? 'org' : 'orus'; const [bx, by] = [zp0[`${k}X`][g.rp1], zp0[`${k}Y`][g.rp1]]; const [cx, cy] = [zp0.curX[g.rp1], zp0.curY[g.rp1]];
          let oldRange = 0; let curRange = 0; if (has(zp1, g.rp2)) { oldRange = dual(zp1[`${k}X`][g.rp2] - bx, zp1[`${k}Y`][g.rp2] - by); curRange = proj(zp1.curX[g.rp2] - cx, zp1.curY[g.rp2] - cy); }
          each((p) => { if (!has(zp2, p)) return; const org = dual(zp2[`${k}X`][p] - bx, zp2[`${k}Y`][p] - by); const now = proj(zp2.curX[p] - cx, zp2.curY[p] - cy); const next = !org ? 0 : oldRange ? mulDiv(org, curRange, oldRange) : twilight || x.composite ? org : scaled(org, x.scale); move(zp2, p, next - now); }); break;
        }
        case 0x3A: case 0x3B: { const d = pop(); const p = at(zp1, pop()); at(zp0, g.rp0); if (g.gep1 === 0) { zp1.orgX[p] = zp0.orgX[g.rp0]; zp1.orgY[p] = zp0.orgY[g.rp0]; moveOrg(zp1, p, d); zp1.curX[p] = zp1.orgX[p]; zp1.curY[p] = zp1.orgY[p]; } move(zp1, p, d - proj(zp1.curX[p] - zp0.curX[g.rp0], zp1.curY[p] - zp0.curY[g.rp0])); g.rp1 = g.rp0; g.rp2 = p; if (op & 1) g.rp0 = p; break; }
        case 0x3C: at(zp0, g.rp0); each((p) => { if (has(zp1, p)) move(zp1, p, -proj(zp1.curX[p] - zp0.curX[g.rp0], zp1.curY[p] - zp0.curY[g.rp0])); }); break;
        case 0x3D: g.round = ROUNDERS.double; break;
        case 0x3E: case 0x3F: { // MIAP
          const c = cvtAt(pop()); const p = at(zp0, pop()); let d = readCvt(c); if (g.gep0 === 0) { zp0.orgX[p] = dot(d, 0, [g.fv[0], 0]); zp0.orgY[p] = dot(d, 0, [g.fv[1], 0]); zp0.curX[p] = zp0.orgX[p]; zp0.curY[p] = zp0.orgY[p]; }
          const org = curOf(zp0, p); if (op & 1) { if (Math.abs(d - org) > g.cutIn) d = org; d = g.round(d); } move(zp0, p, d - org); g.rp0 = p; g.rp1 = p; break;
        }
        case 0x40: { const n = bytes[ip++]; for (let k = 0; k < n; k++) push(bytes[ip++]); break; }
        case 0x41: { const n = bytes[ip++]; for (let k = 0; k < n; k++) { push(((bytes[ip] << 8) | bytes[ip + 1]) << 16 >> 16); ip += 2; } break; }
        case 0x42: { const v = pop(); const i = pop(); if (i < 0 || i >= storage.length) throw new Error('A place that is not in the storage.'); if (x.inGlyph && !x.ownStorage) { x.ownStorage = storage.slice(); x.keep(); } storage[i] = v; break; }
        case 0x43: { const i = pop(); push(i >= 0 && i < storage.length ? storage[i] : 0); break; }
        case 0x44: { const v = pop(); const i = cvtAt(pop()); x.keepCvt(); cvt[i] = v; break; }
        case 0x45: { const i = pop(); push(i >= 0 && i < cvt.length ? readCvt(i) : 0); break; }
        case 0x46: case 0x47: { const p = at(zp2, pop()); push(op & 1 ? dual(zp2.orgX[p], zp2.orgY[p]) : curOf(zp2, p)); break; }
        case 0x48: { const v = pop(); const p = at(zp2, pop()); move(zp2, p, v - curOf(zp2, p)); if (g.gep2 === 0) { zp2.orgX[p] = zp2.curX[p]; zp2.orgY[p] = zp2.curY[p]; } break; }
        case 0x49: case 0x4A: { const k = at(zp1, pop()); const l = at(zp0, pop()); push(op === 0x49 ? proj(zp0.curX[l] - zp1.curX[k], zp0.curY[l] - zp1.curY[k]) : orgDist(zp0, l, zp1, k)); break; }
        case 0x4B: push(x.ppem); break;
        case 0x4C: push(x.ppem * 64); break;
        case 0x4D: g.autoFlip = true; break;
        case 0x4E: g.autoFlip = false; break;
        case 0x50: { const b = pop(); push(pop() < b ? 1 : 0); break; }
        case 0x51: { const b = pop(); push(pop() <= b ? 1 : 0); break; }
        case 0x52: { const b = pop(); push(pop() > b ? 1 : 0); break; }
        case 0x53: { const b = pop(); push(pop() >= b ? 1 : 0); break; }
        case 0x54: { const b = pop(); push(pop() === b ? 1 : 0); break; }
        case 0x55: { const b = pop(); push(pop() !== b ? 1 : 0); break; }
        case 0x56: push((g.round(pop()) & 127) === 64 ? 1 : 0); break;
        case 0x57: push((g.round(pop()) & 127) === 0 ? 1 : 0); break;
        case 0x58: if (!pop()) { let n = 1; while (ip < bytes.length && n) { const o = bytes[ip]; if (o === 0x58) n++; else if (o === 0x59) n--; else if (o === 0x1B && n === 1) n = 0; skip(); } } break;
        case 0x59: break;
        case 0x5A: { const b = pop(); const a = pop(); push(a && b ? 1 : 0); break; }
        case 0x5B: { const b = pop(); const a = pop(); push(a || b ? 1 : 0); break; }
        case 0x5C: push(pop() ? 0 : 1); break;
        case 0x5D: case 0x71: case 0x72: { // DELTAP
          const n = pop(); const base = { 0x5D: 0, 0x71: 16, 0x72: 32 }[op];
          for (let k = 0; k < n && stack.length > 1; k++) { const p = pop(); const d = deltaOf(pop(), base); if (!d || !has(zp0, p)) continue; if (!compat || (!(iupX && iupY) && ((x.composite && g.fv[1]) || (zp0.touch[p] & TOUCH_Y)))) move(zp0, p, d); } break;
        }
        case 0x5E: g.deltaBase = pop(); break;
        case 0x5F: { const n = pop(); if (n < 0 || n > 6) throw new Error('A step of a delta that is out of range.'); g.deltaShift = n; break; }
        case 0x60: { const b = pop(); push(pop() + b); break; }
        case 0x61: { const b = pop(); push(pop() - b); break; }
        case 0x62: { const b = pop(); const a = pop(); if (!b) throw new Error('A division by nothing.'); const s = (a < 0) !== (b < 0) ? -1 : 1; push(s * Math.floor(Math.abs(a) * 64 / Math.abs(b))); break; }
        case 0x63: { const b = pop(); push(mulDiv(pop(), b, 64)); break; }
        case 0x64: push(Math.abs(pop())); break;
        case 0x65: push(-pop()); break;
        case 0x66: push(pixFloor(pop())); break;
        case 0x67: push((pop() + 63) & ~63); break;
        case 0x68: case 0x69: case 0x6A: case 0x6B: push(g.round(pop())); break;
        case 0x6C: case 0x6D: case 0x6E: case 0x6F: break;
        case 0x70: { const v = pop(); const i = cvtAt(pop()); x.keepCvt(); cvt[i] = scaled(v, x.scale); break; }
        case 0x73: case 0x74: case 0x75: { const n = pop(); const base = { 0x73: 0, 0x74: 16, 0x75: 32 }[op]; for (let k = 0; k < n && stack.length > 1; k++) { const c = pop(); const d = deltaOf(pop(), base); if (d && c >= 0 && c < cvt.length) { x.keepCvt(); cvt[c] += d; } } break; }
        case 0x76: case 0x77: g.round = superRound(op === 0x76 ? 0x4000 : 0x2D41, pop()); break;
        case 0x78: { const c = pop(); const by = pop(); if (c) jump(start, by); break; }
        case 0x79: { const c = pop(); const by = pop(); if (!c) jump(start, by); break; }
        case 0x7A: g.round = ROUNDERS.off; break;
        case 0x7C: g.round = ROUNDERS.up; break;
        case 0x7D: g.round = ROUNDERS.down; break;
        case 0x7E: case 0x7F: pop(); break;
        case 0x80: each((p) => { if (compat && iupX && iupY) return; if (x.zone && has(x.zone, p)) x.zone.on[p] ^= 1; }); break;
        case 0x81: case 0x82: { const to = pop(); const from = pop(); if (!(compat && iupX && iupY) && x.zone) { at(x.zone, to); at(x.zone, from); spend(Math.max(0, to - from) >> 3); for (let i = from; i <= to; i++) x.zone.on[i] = op === 0x81 ? 1 : 0; } break; }
        case 0x85: case 0x8D: pop(); break;
        case 0x86: case 0x87: { const a = pop(); const b = pop(); at(zp1, b); at(zp2, a); g.dv = lineVector(op, b, a, zp1, zp2, 'org'); g.pv = lineVector(op, b, a, zp1, zp2, 'cur'); break; }
        case 0x88: { const want = pop(); push((want & 1 ? (mono ? 35 : 40) : 0) | (!mono && (want & 64) ? 1 << 13 : 0) | (!mono && (want & 1024) ? 1 << 17 : 0) | (!mono && (want & 2048) ? 1 << 18 : 0) | (!mono && (want & 4096) ? 1 << 19 : 0)); break; }
        case 0x89: { const o = pop(); const from = ip; while (ip < bytes.length && bytes[ip] !== 0x2D) skip(); defs.set(o, bytes.subarray(from, ip)); ip++; break; }
        case 0x8A: { const a = pop(); const b = pop(); const c = pop(); push(b); push(a); push(c); break; }
        case 0x8B: { const b = pop(); push(Math.max(pop(), b)); break; }
        case 0x8C: { const b = pop(); push(Math.min(pop(), b)); break; }
        case 0x8E: { // INSTCTRL
          const k = pop(); const l = pop(); if (k < 1 || k > 3 || (l && l !== 1 << (k - 1))) throw new Error('Not a setting of the instructions.');
          if (x.inPrep) { g.control = (g.control & ~(1 << (k - 1))) | l; if (k === 3 && !mono) compat = l !== 4; } else if (x.inGlyph && k === 3 && !mono) compat = l !== 4; break;
        }
        default: { const own = defs.get(op); if (!own) throw new Error(`Not an instruction: ${op}.`); exec(own, depth + 1); }
      }
    }
  };
  exec(code, 0);
  x.compat = compat; return g;
};

const f2dot14 = (v, o) => v.getInt16(o) / 16384;
/** The parts and points of a glyph as they stand in `glyf`. */
const readGlyph = (view, from, to) => {
  if (to - from < 10) return { contours: 0, x: [], y: [], on: [], ends: [], ins: null, xMin: 0, yMax: 0 };
  const n = view.getInt16(from); const box = { xMin: view.getInt16(from + 2), yMax: view.getInt16(from + 8) }; let o = from + 10; const bytes = new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
  if (n < 0) {
    const parts = []; let flags;
    do {
      flags = view.getUint16(o); const p = { gid: view.getUint16(o + 2), flags, m: [1, 0, 0, 1] }; o += 4;
      if (flags & 1) { [p.a, p.b] = flags & 2 ? [view.getInt16(o), view.getInt16(o + 2)] : [view.getUint16(o), view.getUint16(o + 2)]; o += 4; } else { [p.a, p.b] = flags & 2 ? [view.getInt8(o), view.getInt8(o + 1)] : [view.getUint8(o), view.getUint8(o + 1)]; o += 2; }
      if (flags & 8) { p.m = [f2dot14(view, o), 0, 0, f2dot14(view, o)]; o += 2; } else if (flags & 0x40) { p.m = [f2dot14(view, o), 0, 0, f2dot14(view, o + 2)]; o += 4; } else if (flags & 0x80) { p.m = [0, 2, 4, 6].map(k => f2dot14(view, o + k)); o += 8; }
      parts.push(p);
    } while (flags & 0x20);
    let ins = null; if (flags & 0x100) { const k = view.getUint16(o); ins = bytes.subarray(o + 2, o + 2 + k); }
    return { parts, ins, ...box };
  }
  const ends = []; for (let i = 0; i < n; i++) { ends.push(view.getUint16(o)); o += 2; } const count = n ? ends[n - 1] + 1 : 0; const k = view.getUint16(o); const ins = bytes.subarray(o + 2, o + 2 + k); o += 2 + k;
  const flags = []; while (flags.length < count) { const f = view.getUint8(o++); flags.push(f); if (f & 8) { let r = view.getUint8(o++); while (r-- > 0) flags.push(f); } }
  const axis = (short, same) => { let v = 0; return flags.slice(0, count).map((f) => { if (f & short) { const d = view.getUint8(o++); v += f & same ? d : -d; } else if (!(f & same)) { v += view.getInt16(o); o += 2; } return v; }); };
  const x = axis(2, 16); const y = axis(4, 32); return { x, y, on: flags.slice(0, count).map(f => f & 1), ends, ins, ...box };
};

/**
 * The letters of a TrueType font at one size after another, with and without their hints.
 * @param {{ get: (tag: string) => Uint8Array|undefined }} tables
 * @returns {{ at: (ppem: number, o?: { hinted?: boolean, mono?: boolean }) => { glyph: (gid: number) => { x: Int32Array, y: Int32Array, on: Uint8Array, ends: number[], failed?: string } , failed: string|null }, hinted: boolean }|null}
 *   points in 64ths of a pixel; null for a font without TrueType outlines
 */
export const hintedFont = (tables) => {
  const view = (t) => { const b = tables.get(t); return b && b.length ? new DataView(b.buffer, b.byteOffset, b.byteLength) : null; }; const [glyf, loca, head, maxp, hhea, hmtx] = ['glyf', 'loca', 'head', 'maxp', 'hhea', 'hmtx'].map(view); if (!glyf || !loca || !head || !maxp || !hhea || !hmtx) return null;
  const upm = head.getUint16(18); const long = head.getInt16(50); const count = maxp.getUint16(4); const metrics = hhea.getUint16(34); const max = (o) => (maxp.byteLength >= 32 ? maxp.getUint16(o) : 0);
  const at = (g) => (long ? loca.getUint32(g * 4) : loca.getUint16(g * 2) * 2); const read = new Map(); const glyph = (g) => { if (!read.has(g)) read.set(g, g < count ? readGlyph(glyf, at(g), at(g + 1)) : readGlyph(glyf, 0, 0)); return read.get(g); };
  const advance = (g) => hmtx.getUint16(Math.min(g, metrics - 1) * 4); const bearing = (g) => (g < metrics ? hmtx.getInt16(g * 4 + 2) : hmtx.getInt16(metrics * 4 + (g - metrics) * 2)); const top = hhea.getInt16(4); const bottom = hhea.getInt16(6);
  const fpgm = tables.get('fpgm'); const prep = tables.get('prep'); const cvtTable = view('cvt '); const cvtUnits = cvtTable ? Array.from({ length: cvtTable.byteLength >> 1 }, (_, i) => cvtTable.getInt16(i * 2)) : [];
  const size = (ppem, { hinted = true, mono = false } = {}) => {
    const scale = mulDiv(ppem * 64, 0x10000, upm); const cvt = Int32Array.from(cvtUnits, v => mulDiv(v * 64, scale >> 6, 0x10000)); const storage = new Int32Array(max(18)); const twilight = zoneOf(max(16) + 4); let failed = null;
    const shared = { storage, cvt, functions: new Map(), defs: new Map(), twilight, ppem, scale, mono, GS: DEFAULTS(), zone: null, composite: false, inGlyph: false, inPrep: false, keep: () => {}, keepCvt: () => {} };
    if (hinted) {
      try { if (fpgm?.length) run(shared, fpgm); } catch (e) { failed = e.message; }
      if (!failed && prep?.length) try { const g = run({ ...shared, inPrep: true }, prep); shared.GS = { ...DEFAULTS(), minDist: g.minDist, autoFlip: g.autoFlip, cutIn: g.cutIn, singleCut: g.singleCut, singleValue: g.singleValue, deltaBase: g.deltaBase, deltaShift: g.deltaShift, control: g.control }; } catch (e) { failed = e.message; }
      if (shared.GS.control & 2) shared.GS = { ...DEFAULTS(), control: shared.GS.control };
    }
    const runs = hinted && !failed && !(shared.GS.control & 1); let trouble = null;
    // what a glyph writes in the storage or the cvt is for itself alone
    const hint = (zone, ins, composite) => {
      if (composite) { zone.orusX.set(zone.curX); zone.orusY.set(zone.curY); } zone.orgX.set(zone.curX); zone.orgY.set(zone.curY); const n = zone.n;
      zone.curX[n - 4] = pixRound(zone.curX[n - 4]); zone.curX[n - 3] = pixRound(zone.curX[n - 3]); zone.curY[n - 2] = pixRound(zone.curY[n - 2]); zone.curY[n - 1] = pixRound(zone.curY[n - 1]);
      if (!ins?.length) return true;
      const before = [zone.curX.slice(), zone.curY.slice(), zone.on.slice()]; const [s, c] = [storage.slice(), cvt.slice()];
      const x = { ...shared, zone, composite, inGlyph: true, ownStorage: true }; try { run(x, ins); if ([[zone.curX, before[0]], [zone.curY, before[1]]].some(([now, was]) => now.some((v, i) => Math.abs(v - was[i]) > FAR * 64 * ppem))) throw new Error('A point is sent far away.'); } catch (e) { trouble ||= e.message; zone.curX.set(before[0]); zone.curY.set(before[1]); zone.on.set(before[2]); }
      storage.set(s); cvt.set(c); return x.compat !== false;
    };
    let loaded = 0;
    const load = (gid, depth = 0) => {
      if (++loaded > MOST_PARTS) { trouble ||= 'Too many parts in one glyph.'; return { x: [], y: [], on: [], ends: [], phantoms: Array(4).fill([0, 0]) }; }
      const g = glyph(gid); const s = (v) => scaled(v, scale); const phantomOf = [[g.xMin - bearing(gid), 0], [g.xMin - bearing(gid) + advance(gid), 0], [0, top], [0, bottom]];
      if (!g.parts) {
        const n = g.x.length; const z = zoneOf(n + 4); z.ends = g.ends; for (let i = 0; i < n + 4; i++) { const [px, py] = i < n ? [g.x[i], g.y[i]] : phantomOf[i - n]; z.orusX[i] = px; z.orusY[i] = py; z.curX[i] = s(px); z.curY[i] = s(py); if (i < n) z.on[i] = g.on[i]; }
        const phantoms = Array.from({ length: 4 }, (_, i) => [z.curX[n + i], z.curY[n + i]]); if (runs && n) { const kept = hint(z, g.ins, false); if (!kept) for (let i = 0; i < 4; i++) phantoms[i] = [z.curX[n + i], z.curY[n + i]]; } return { x: z.curX.slice(0, n), y: z.curY.slice(0, n), on: z.on.slice(0, n), ends: g.ends, phantoms };
      }
      let out = { x: [], y: [], on: [], ends: [], phantoms: phantomOf.map(([a, b]) => [s(a), s(b)]) }; if (depth > 8) return out;
      g.parts.forEach((p) => {
        const q = load(p.gid, depth + 1); let { x, y } = q; const [a, b, c, d] = p.m; const turned = p.flags & 0xC8; x = [...x]; y = [...y]; if (turned) { const t = (v, k) => mulDiv(v, Math.round(k * 0x10000), 0x10000); [x, y] = [x.map((v, i) => t(v, a) + t(y[i], c)), y.map((v, i) => t(x[i], b) + t(v, d))]; }
        let dx; let dy;
        if (p.flags & 2) {
          let [ox, oy] = [p.a, p.b]; if (turned && (p.flags & 0x1800) === 0x800) { ox = Math.round(ox * Math.hypot(a, b)); oy = Math.round(oy * Math.hypot(c, d)); } dx = s(ox); dy = s(oy); if ((p.flags & 4) && runs) { if (mono) dx = pixRound(dx); dy = pixRound(dy); }
        } else { const all = [...out.x]; const ay = [...out.y]; dx = (all[p.a] ?? 0) - (x[p.b] ?? 0); dy = (ay[p.a] ?? 0) - (y[p.b] ?? 0); }
        const base = out.x.length; out = { x: [...out.x, ...x.map(v => v + dx)], y: [...out.y, ...y.map(v => v + dy)], on: [...out.on, ...q.on], ends: [...out.ends, ...q.ends.map(e => e + base)], phantoms: p.flags & 0x200 ? q.phantoms : out.phantoms };
      });
      if (runs && g.ins?.length && out.x.length) { const n = out.x.length; const z = zoneOf(n + 4); z.ends = out.ends; for (let i = 0; i < n + 4; i++) { [z.curX[i], z.curY[i]] = i < n ? [out.x[i], out.y[i]] : out.phantoms[i - n]; if (i < n) z.on[i] = out.on[i]; } hint(z, g.ins, true); out = { ...out, x: z.curX.slice(0, n), y: z.curY.slice(0, n), on: z.on.slice(0, n) }; }
      return out;
    };
    const made = new Map();
    return { failed, glyph: (gid) => { if (!made.has(gid)) { trouble = null; loaded = 0; const q = load(gid); const by = q.phantoms[0][0]; made.set(gid, { x: Int32Array.from(q.x, v => v - by), y: Int32Array.from(q.y), on: Uint8Array.from(q.on), ends: q.ends, ...(trouble && { failed: trouble }) }); } return made.get(gid); } };
  };
  return { at: size, hinted: !!(fpgm?.length || prep?.length) };
};
