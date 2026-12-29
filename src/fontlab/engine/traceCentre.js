// Ink into strokes: the middle line of every stroke with the pen's width at each place, so
// handwriting from paper stays live in the app (another nib, bent, made heavier). The ink is
// thinned to a line one pixel wide (Zhang and Suen's thinning), the width comes from how far each
// place of that line is from the paper, small side twigs that the rough edge of the ink makes
// are cut off, and at a crossing the lines that run on straight are joined into one stroke. A
// page of writing comes back as a few long strokes, not as hundreds of pieces.
// Typed arrays, no DOM: runs in a worker.

/**
 * How far each ink pixel is from the nearest paper pixel (middle to middle, in pixels; 0 on
 * paper). What lies outside the picture counts as paper. Exact (Felzenszwalb and Huttenlocher's
 * lower envelope of parabolas, a column pass and a row pass).
 */
export const distanceMap = (mask, w, h) => {
  const BIG = 1e6; const g = new Float32Array(w * h);
  for (let x = 0; x < w; x++) {
    let d = 0; // the rim: paper begins one pixel outside
    for (let y = 0; y < h; y++) { d = mask[y * w + x] ? d + 1 : 0; g[y * w + x] = d; }
    d = 0;
    for (let y = h - 1; y >= 0; y--) { d = mask[y * w + x] ? d + 1 : 0; if (d < g[y * w + x]) g[y * w + x] = d; }
  }
  const out = new Float32Array(w * h); const n = w + 2;
  const f = new Float64Array(n); const v = new Int32Array(n); const z = new Float64Array(n + 1);
  for (let y = 0; y < h; y++) {
    const r = y * w; let any = false;
    f[0] = 0; f[n - 1] = 0; // paper on both sides of the row
    for (let x = 0; x < w; x++) { const d = g[r + x]; f[x + 1] = d * d; if (d) any = true; }
    if (!any) continue;
    let k = 0; v[0] = 0; z[0] = -BIG * BIG; z[1] = BIG * BIG;
    for (let q = 1; q < n; q++) {
      let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      while (s <= z[k]) { k--; s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
      k++; v[k] = q; z[k] = s; z[k + 1] = BIG * BIG;
    }
    k = 0;
    for (let q = 1; q <= w; q++) { while (z[k + 1] < q) k++; const dx = q - v[k]; out[r + q - 1] = Math.sqrt(dx * dx + f[v[k]]); }
  }
  return out;
};

// Which of the 256 neighbourhoods let a pixel go, in the first and the second half of a round
// (Zhang and Suen 1984). Bits: N 1, NE 2, E 4, SE 8, S 16, SW 32, W 64, NW 128.
const GO = (() => {
  const a = new Uint8Array(256); const b = new Uint8Array(256);
  for (let c = 0; c < 256; c++) {
    const p = [c & 1, (c >> 1) & 1, (c >> 2) & 1, (c >> 3) & 1, (c >> 4) & 1, (c >> 5) & 1, (c >> 6) & 1, (c >> 7) & 1];
    const count = p.reduce((s, v) => s + v, 0); let turns = 0;
    for (let i = 0; i < 8; i++) if (!p[i] && p[(i + 1) % 8]) turns++;
    if (count < 2 || count > 6 || turns !== 1) continue;
    const [N, , E, , S, , W] = p;
    if (!(N && E && S) && !(E && S && W)) a[c] = 1;
    if (!(N && E && W) && !(N && S && W)) b[c] = 1;
  }
  return [a, b];
})();

/**
 * The ink thinned to lines one pixel wide that keep its shape: every piece stays one piece,
 * every hole a hole, and a stroke's line ends about half its width before the stroke does.
 * @returns {Uint8Array} 1 on the line
 */
export const thinMask = (mask, w, h) => {
  const W = w + 2; const H = h + 2; const img = new Uint8Array(W * H);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (mask[y * w + x]) img[(y + 1) * W + x + 1] = 1;
  const code = (i) => img[i - W] | (img[i - W + 1] << 1) | (img[i + 1] << 2) | (img[i + W + 1] << 3) | (img[i + W] << 4) | (img[i + W - 1] << 5) | (img[i - 1] << 6) | (img[i - W - 1] << 7);
  // only the pixels at the rim of the ink can go: they are kept in a list, and what a pixel that
  // went lays bare joins it
  let list = new Int32Array(1024); let count = 0; const listed = new Uint8Array(W * H);
  const add = (i) => { if (listed[i]) return; listed[i] = 1; if (count === list.length) { const more = new Int32Array(count * 2); more.set(list); list = more; } list[count++] = i; };
  for (let y = 1; y <= h; y++) for (let x = 1; x <= w; x++) { const i = y * W + x; if (img[i] && code(i) !== 255) add(i); }
  let gone = new Int32Array(1024);
  for (let changed = true; changed;) {
    changed = false;
    for (let half = 0; half < 2; half++) {
      const go = GO[half]; let n = 0;
      for (let k = 0; k < count; k++) { const i = list[k]; if (img[i] && go[code(i)]) { if (n === gone.length) { const more = new Int32Array(n * 2); more.set(gone); gone = more; } gone[n++] = i; } }
      if (!n) continue;
      changed = true;
      for (let k = 0; k < n; k++) if (code(gone[k])) img[gone[k]] = 0; // the last pixel of a dot stays
      // the list for the next half: what is left of it, and the neighbours of what went
      let keep = 0; for (let k = 0; k < count; k++) { const i = list[k]; if (img[i]) list[keep++] = i; else listed[i] = 0; }
      count = keep;
      for (let k = 0; k < n; k++) { const i = gone[k]; for (const j of [i - W - 1, i - W, i - W + 1, i - 1, i + 1, i + W - 1, i + W, i + W + 1]) if (img[j]) add(j); }
    }
  }
  // stairs: a pixel in the crook of two others adds nothing to the line
  for (let pass = 0; pass < 2; pass++) for (let k = 0; k < count; k++) {
    const i = list[k]; if (!img[i]) continue;
    const N = img[i - W]; const E = img[i + 1]; const S = img[i + W]; const Wt = img[i - 1];
    // its two neighbours touch each other by a corner, and nothing else hangs on it
    if (pass === 0 ? (N && E && !S && !Wt && !img[i + W - 1]) || (S && Wt && !N && !E && !img[i - W + 1]) : (N && Wt && !S && !E && !img[i + W + 1]) || (S && E && !N && !Wt && !img[i - W - 1])) img[i] = 0;
  }
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[y * w + x] = img[(y + 1) * W + x + 1];
  return out;
};

const hyp = (ax, ay, bx, by) => Math.sqrt((ax - bx) * (ax - bx) + (ay - by) * (ay - by));

/**
 * The thinned line as a net: ends, meeting places and the branches between them.
 * @returns {{ nodes: { x, y, d, twigs: number[], lone?: boolean }[], twigs: { a: number, b: number, x: Float32Array, y: Float32Array, len: number, dead?: boolean }[], W: number }}
 *   node: a place (pixel middles), `d` its distance from the paper (half the stroke's width
 *   there), and the branches that leave it. Branch: from node a to node b (−1 at both for a ring
 *   that meets nothing), its pixels in order, and its length.
 */
const netOf = (line, dist, w, h) => {
  const W = w + 2; const img = new Uint8Array(W * (h + 2));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (line[y * w + x]) img[(y + 1) * W + x + 1] = 1;
  const around = [-W - 1, -W, -W + 1, -1, 1, W - 1, W, W + 1];
  const dAt = (i) => { const x = (i % W) - 1; const y = ((i / W) | 0) - 1; return dist[y * w + x]; };
  // 1 an end (or a lone pixel), 2 a place on a line, 3 where lines meet
  const kind = new Uint8Array(img.length); const pixels = [];
  for (let i = W; i < img.length - W; i++) {
    if (!img[i]) continue; pixels.push(i);
    const ring = [img[i - W], img[i - W + 1], img[i + 1], img[i + W + 1], img[i + W], img[i + W - 1], img[i - 1], img[i - W - 1]];
    let turns = 0; let count = 0; for (let k = 0; k < 8; k++) { count += ring[k]; if (!ring[k] && ring[(k + 1) % 8]) turns++; }
    // one run of neighbours: an end (also when the tip is two pixels thick); two runs: on a line; more: a meeting
    kind[i] = turns >= 3 ? 3 : turns === 2 || count >= 4 ? 2 : 1;
  }
  const nodes = []; const nodeAt = new Int32Array(img.length).fill(-1);
  // meeting pixels that touch are one meeting place
  pixels.forEach((start) => {
    if (kind[start] !== 3 || nodeAt[start] >= 0) return;
    const id = nodes.length; const stack = [start]; nodeAt[start] = id; let sx = 0; let sy = 0; let n = 0; let d = 0;
    while (stack.length) { const i = stack.pop(); sx += i % W; sy += (i / W) | 0; n++; d = Math.max(d, dAt(i)); around.forEach((o) => { const j = i + o; if (kind[j] === 3 && nodeAt[j] < 0) { nodeAt[j] = id; stack.push(j); } }); }
    nodes.push({ x: sx / n - 0.5, y: sy / n - 0.5, d, twigs: [] });
  });
  pixels.forEach((i) => { if (kind[i] === 1) { nodeAt[i] = nodes.length; nodes.push({ x: (i % W) - 0.5, y: ((i / W) | 0) - 0.5, d: dAt(i), twigs: [] }); } });
  const twigs = []; const used = new Uint8Array(img.length);
  const finish = (a, b, chain) => {
    const x = new Float32Array(chain.length); const y = new Float32Array(chain.length); let len = 0;
    chain.forEach((i, k) => { x[k] = (i % W) - 0.5; y[k] = ((i / W) | 0) - 0.5; if (k) len += hyp(x[k], y[k], x[k - 1], y[k - 1]); });
    if (a >= 0 && chain.length) len += hyp(nodes[a].x, nodes[a].y, x[0], y[0]);
    if (b >= 0 && chain.length) len += hyp(nodes[b].x, nodes[b].y, x[chain.length - 1], y[chain.length - 1]);
    if (a >= 0 && b >= 0 && !chain.length) len = hyp(nodes[a].x, nodes[a].y, nodes[b].x, nodes[b].y);
    const id = twigs.length; twigs.push({ a, b, x, y, len });
    if (a >= 0) nodes[a].twigs.push(id); if (b >= 0 && b !== a) nodes[b].twigs.push(id);
  };
  /** Along a line from `first`, coming from the node `from`, to the node it reaches. */
  const walk = (from, first, origin) => {
    const chain = []; let prev = origin; let i = first;
    for (;;) {
      if (nodeAt[i] >= 0) { finish(from, nodeAt[i], chain); return; }
      used[i] = 1; chain.push(i);
      let next = -1; let node = -1;
      // straight neighbours before slanted ones, so the line is not cut short across a crook
      for (const o of [-W, -1, 1, W, -W - 1, -W + 1, W - 1, W + 1]) { const j = i + o; if (!img[j] || j === prev) continue; if (nodeAt[j] >= 0) { if (nodeAt[j] !== from || chain.length > 2) node = j; } else if (!used[j] && next < 0) next = j; }
      if (node >= 0 && (next < 0 || nodeAt[node] !== from)) { finish(from, nodeAt[node], chain); return; }
      if (next < 0) { // a line that stops without an end pixel of its own
        const id = nodes.length; nodes.push({ x: (i % W) - 0.5, y: ((i / W) | 0) - 0.5, d: dAt(i), twigs: [] }); chain.pop(); finish(from, id, chain); return;
      }
      prev = i; i = next;
    }
  };
  pixels.forEach((i) => {
    if (nodeAt[i] < 0) return;
    const from = nodeAt[i];
    for (const o of [-W, -1, 1, W, -W - 1, -W + 1, W - 1, W + 1]) {
      const j = i + o; if (!img[j] || used[j]) continue;
      if (nodeAt[j] >= 0) { if (nodeAt[j] > from && !nodes[from].twigs.some(t => (twigs[t].a === nodeAt[j] || twigs[t].b === nodeAt[j]) && !twigs[t].x.length)) finish(from, nodeAt[j], []); continue; }
      walk(from, j, i);
    }
  });
  // rings that meet nothing
  pixels.forEach((start) => {
    if (used[start] || nodeAt[start] >= 0) return;
    const chain = []; let prev = -1; let i = start;
    for (;;) {
      used[i] = 1; chain.push(i); let next = -1;
      for (const o of [-W, -1, 1, W, -W - 1, -W + 1, W - 1, W + 1]) { const j = i + o; if (img[j] && j !== prev && !used[j] && nodeAt[j] < 0) { next = j; break; } }
      if (next < 0) break; prev = i; i = next;
    }
    finish(-1, -1, chain);
  });
  // a round dot is thinned to one pixel: a place no branch leaves
  nodes.forEach((node) => { if (!node.twigs.length) node.lone = true; });
  return { nodes, twigs };
};

/** The branch ends that meet at node `n`: a branch that leaves and comes back counts twice. */
const endsAt = (net, n) => {
  const out = []; const seen = new Set();
  net.nodes[n].twigs.forEach((id) => { const t = net.twigs[id]; if (t.dead || seen.has(id)) return; seen.add(id); if (t.a === n) out.push({ id, side: 'a' }); if (t.b === n) out.push({ id, side: 'b' }); });
  return out;
};
const nodeOf = (t, side) => (side === 'a' ? t.a : t.b);

/** The way a branch leaves its node at one end: from a place a little out (past the blot of the meeting) to one further out. */
const wayOut = (net, { id, side }) => {
  const t = net.twigs[id]; const node = net.nodes[nodeOf(t, side)]; const count = t.x.length;
  if (!count) { const m = net.nodes[nodeOf(t, side === 'a' ? 'b' : 'a')]; const l = hyp(m.x, m.y, node.x, node.y) || 1; return { x: (m.x - node.x) / l, y: (m.y - node.y) / l }; }
  const reach = Math.max(4, 2.5 * node.d + (node.half || 0)); let k = 0; let gone = 0;
  const at = (j) => (side === 'a' ? j : count - 1 - j);
  // not past the middle of a branch that comes back to the same place
  const most = t.a === t.b ? Math.max(1, (count >> 1) - 1) : count - 1;
  while (k < most && gone < reach) { gone += hyp(t.x[at(k)], t.y[at(k)], t.x[at(k + 1)], t.y[at(k + 1)]); k++; }
  const near = Math.round(k * 0.4);
  let dx = t.x[at(k)] - t.x[at(near)]; let dy = t.y[at(k)] - t.y[at(near)];
  if (Math.abs(dx) + Math.abs(dy) < 1e-6) { dx = t.x[at(k)] - node.x; dy = t.y[at(k)] - node.y; }
  const l = Math.sqrt(dx * dx + dy * dy) || 1; return { x: dx / l, y: dy / l };
};

/** Two different branches that meet at a place nothing else comes to, made one. */
const joinAt = (net, n) => {
  const ends = endsAt(net, n); if (ends.length !== 2 || ends[0].id === ends[1].id) return false;
  const A = net.twigs[ends[0].id]; const B = net.twigs[ends[1].id]; const node = net.nodes[n];
  // A turned to end at n, B to begin at n
  const turn = (t, flip) => [flip ? Array.from(t.x).reverse() : Array.from(t.x), flip ? Array.from(t.y).reverse() : Array.from(t.y)];
  const [ax, ay] = turn(A, ends[0].side === 'a'); const [bx, by] = turn(B, ends[1].side === 'b');
  const a = nodeOf(A, ends[0].side === 'a' ? 'b' : 'a'); const b = nodeOf(B, ends[1].side === 'a' ? 'b' : 'a');
  A.dead = true; B.dead = true; node.twigs = [];
  const id = net.twigs.length;
  net.twigs.push({ a, b, x: Float32Array.from([...ax, node.x, ...bx]), y: Float32Array.from([...ay, node.y, ...by]), len: A.len + B.len });
  net.nodes[a].twigs.push(id); if (b !== a) net.nodes[b].twigs.push(id);
  return true;
};

/**
 * Is this short branch the middle of a crossing? Where two strokes cross at a slant, thinning
 * draws their crossing out into a bridge with two of the four arms at each end. It is one, if the
 * arms lean along the bridge (the arms of an H stand square to its bar) and each arm at one end
 * runs straight on into an arm at the other.
 */
const crossing = (net, t) => {
  const A = net.nodes[t.a]; const B = net.nodes[t.b];
  const l = hyp(A.x, A.y, B.x, B.y); if (l < 1e-6) return true;
  const bx = (B.x - A.x) / l; const by = (B.y - A.y) / l;
  const arms = (n) => endsAt(net, n).filter(e => net.twigs[e.id] !== t).map(e => wayOut(net, e));
  const a = arms(t.a); const c = arms(t.b); if (a.length !== 2 || c.length !== 2) return false;
  if (a.some(w => -(w.x * bx + w.y * by) < 0.5) || c.some(w => w.x * bx + w.y * by < 0.5)) return false;
  const on = (p, q) => -(p.x * q.x + p.y * q.y);
  return Math.max(Math.min(on(a[0], c[0]), on(a[1], c[1])), Math.min(on(a[0], c[1]), on(a[1], c[0]))) > 0.8;
};

/**
 * Twigs cut off and meeting places tidied: a branch that ends in the open and is no longer than
 * the stroke is wide where it leaves (`spur` times half the width, plus two pixels) is a bump of
 * the ink's edge, not a stroke (unless the ink is thicker at its end than where it leaves: a ball, as
 * ম and হ have); two meeting places closer than the stroke is wide, or the two
 * ends of a slanting crossing, are one place.
 */
const tidyNet = (net, spur) => {
  const { nodes, twigs } = net;
  for (let round = 0; round < 50; round++) {
    let changed = false;
    nodes.forEach((node, n) => {
      const ends = endsAt(net, n); if (ends.length < 3) return;
      const short = ends.filter(({ id, side }) => { const t = twigs[id]; const end = nodeOf(t, side === 'a' ? 'b' : 'a'); return end !== n && endsAt(net, end).length === 1 && t.len <= spur * node.d + 2 && nodes[end].d <= node.d; });
      if (!short.length) return;
      // a blot whose every branch is a twig keeps its longest
      const cut = short.length === ends.length ? short.sort((p, q) => twigs[p.id].len - twigs[q.id].len).slice(0, -1) : short;
      cut.forEach(({ id }) => { twigs[id].dead = true; }); changed = true;
    });
    nodes.forEach((node, n) => { if (joinAt(net, n)) changed = true; });
    if (changed) continue;
    // two meeting places a short bridge apart: one place
    for (let id = 0; id < twigs.length && !changed; id++) {
      const t = twigs[id]; if (t.dead || t.a === t.b) continue;
      const ea = endsAt(net, t.a); const eb = endsAt(net, t.b); if (ea.length < 3 || eb.length < 3) continue;
      const d = Math.max(nodes[t.a].d, nodes[t.b].d);
      if (!(t.len <= 1.5 * d || (t.len <= 7 * d && crossing(net, t)))) continue;
      const A = nodes[t.a]; const B = nodes[t.b]; const kept = t.a;
      t.dead = true; A.x = (A.x + B.x) / 2; A.y = (A.y + B.y) / 2; A.d = d; A.half = t.len / 2 + Math.max(A.half || 0, B.half || 0);
      eb.forEach((e) => { const u = twigs[e.id]; if (u === t) return; if (e.side === 'a') u.a = kept; else u.b = kept; if (!A.twigs.includes(e.id)) A.twigs.push(e.id); });
      B.twigs = []; changed = true;
    }
    if (!changed) break;
  }
  return net;
};

/** Points averaged with their neighbours `m` each side, twice; the ends stay (or go round, for a ring). */
const calmLine = (v, m, closed) => {
  const n = v.length; if (m < 1 || n < 3) return v;
  let cur = v;
  for (let pass = 0; pass < 2; pass++) {
    const s = new Float64Array(n + 1); for (let i = 0; i < n; i++) s[i + 1] = s[i] + cur[i];
    const out = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      if (closed) { const k = Math.min(m, (n - 1) >> 1); let t = 0; for (let j = -k; j <= k; j++) t += cur[(i + j + n) % n]; out[i] = t / (2 * k + 1); } else { const k = Math.min(m, i, n - 1 - i); out[i] = (s[i + k + 1] - s[i - k]) / (2 * k + 1); }
    }
    cur = out;
  }
  return cur;
};

/** Fewer points: those a line through the others passes within `tol` of (in place and in width) go. */
const thinOut = (x, y, wd, tol, closed) => {
  const n = x.length; if (n < 3) return Array.from({ length: n }, (_, i) => i);
  const keep = new Uint8Array(n); keep[0] = 1; keep[n - 1] = 1;
  const stack = [[0, n - 1]];
  if (closed) { let top = 0; let best = -1; for (let i = 1; i < n; i++) { const d = hyp(x[i], y[i], x[0], y[0]); if (d > best) { best = d; top = i; } } keep[top] = 1; stack.length = 0; stack.push([0, top], [top, n - 1]); }
  while (stack.length) {
    const [a, b] = stack.pop(); if (b - a < 2) continue;
    const dx = x[b] - x[a]; const dy = y[b] - y[a]; const dw = wd[b] - wd[a]; const L = dx * dx + dy * dy;
    let worst = 0; let at = -1;
    for (let i = a + 1; i < b; i++) {
      const t = L ? Math.max(0, Math.min(1, ((x[i] - x[a]) * dx + (y[i] - y[a]) * dy) / L)) : 0;
      const ex = x[i] - x[a] - t * dx; const ey = y[i] - y[a] - t * dy; const ew = (wd[i] - wd[a] - t * dw) / 2; // half: each side of the stroke moves by half the change of width
      const e = Math.sqrt(ex * ex + ey * ey + ew * ew); if (e > worst) { worst = e; at = i; }
    }
    if (worst > tol) { keep[at] = 1; stack.push([a, at], [at, b]); }
  }
  const out = []; for (let i = 0; i < n; i++) if (keep[i]) out.push(i);
  return out;
};

/**
 * Trace a mask into strokes: for each, the points of its middle line with the stroke's width
 * there. With `place` (the picture's left, bottom, width and height in font units) the points
 * are in font units, y up; without it, in pixels, y down.
 * @param {object} o
 *   place: see above;  spur: twigs up to this many half-widths long are cut (default 1.25);
 *   straight: lines that meet within this many degrees of straight on are one stroke (default 40);
 *   calm: how much the line is steadied, in stroke widths (default 0.35; 0: the pixels as they are);
 *   detail: how near the kept points stay to the line, in pixels (default 0.5 to 1.5 with the pen; less = more points);
 *   minLength: strokes shorter than this many pixels that touch no other are left out (default 0: dots are kept)
 * @returns {{ pts: { x: number, y: number, w: number }[], closed: boolean }[]}  from left to right by where they begin; an open stroke runs from its top, or from its left when it lies flat; a round dot is one point
 */
export const traceCentre = (mask, w, h, { place = null, spur = 1.25, straight = 40, calm = 0.35, detail = 0, minLength = 0 } = {}) => {
  let any = false; for (let i = 0; i < mask.length && !any; i++) any = !!mask[i];
  if (!any) return [];
  const dist = distanceMap(mask, w, h);
  const net = tidyNet(netOf(thinMask(mask, w, h), dist, w, h), spur);
  const { nodes, twigs } = net;
  // at each meeting place, the branch ends that run on into each other
  const mate = new Map(); const key = (e) => `${e.id}${e.side}`;
  const cos = Math.cos((straight * Math.PI) / 180);
  const degree = nodes.map((node, n) => endsAt(net, n).length);
  nodes.forEach((node, n) => {
    const ends = endsAt(net, n); if (ends.length < 2) return;
    const ways = ends.map(e => wayOut(net, e));
    const pairs = [];
    for (let i = 0; i < ends.length; i++) for (let j = i + 1; j < ends.length; j++) pairs.push({ i, j, c: -(ways[i].x * ways[j].x + ways[i].y * ways[j].y) });
    pairs.sort((p, q) => q.c - p.c);
    const taken = new Set();
    pairs.forEach(({ i, j, c }) => { if (taken.has(i) || taken.has(j) || (c < cos && ends.length > 2)) return; taken.add(i); taken.add(j); mate.set(key(ends[i]), ends[j]); mate.set(key(ends[j]), ends[i]); });
  });
  // strokes: chains of branches through their mates
  const done = new Set(); const strokes = [];
  const chainFrom = (startId, startSide) => { // enter branch startId at startSide, leave by its other end, and go on
    const parts = []; let id = startId; let enter = startSide; let closed = false;
    for (;;) {
      done.add(id); parts.push({ id, enter });
      const next = mate.get(`${id}${enter === 'a' ? 'b' : 'a'}`);
      if (!next) break;
      if (next.id === startId && next.side === startSide) { closed = true; break; }
      if (done.has(next.id)) break;
      id = next.id; enter = next.side;
    }
    return { parts, closed };
  };
  twigs.forEach((t, id) => {
    if (t.dead || done.has(id)) return;
    if (t.a < 0) { done.add(id); strokes.push({ parts: [{ id, enter: 'a' }], closed: true }); return; }
    // begin at an end that runs on into nothing
    if (!mate.get(`${id}a`)) strokes.push(chainFrom(id, 'a')); else if (!mate.get(`${id}b`)) strokes.push(chainFrom(id, 'b'));
  });
  twigs.forEach((t, id) => { if (!t.dead && !done.has(id)) strokes.push(chainFrom(id, 'a')); }); // rings through meeting places
  nodes.forEach((node) => { if (node.lone) strokes.push({ parts: [], closed: false, dot: node }); });
  /**
   * The stroke's width at a place of its line. A pixel in the very middle of a stroke W wide is
   * W/2 + 1/2 from the nearest paper pixel; one beside the middle is nearer by as much as it is
   * off, and its neighbour across the stroke tells by how much: of the four pairs of opposite
   * neighbours, the pair that lies across is the one nearest to the paper.
   */
  const wAt = (px, py) => {
    const x = Math.max(0, Math.min(w - 1, Math.round(px - 0.5))); const y = Math.max(0, Math.min(h - 1, Math.round(py - 0.5))); const d = dist[y * w + x];
    if (x < 1 || y < 1 || x > w - 2 || y > h - 2) return Math.max(1, 2 * d - 0.5);
    const i = y * w + x; let least = Infinity; let m = 0; let step = 1;
    [[1, 1], [w, 1], [w + 1, Math.SQRT2], [w - 1, Math.SQRT2]].forEach(([o, far]) => { const a = dist[i - o]; const b = dist[i + o]; if ((a + b) / far < least) { least = (a + b) / far; m = Math.max(a, b); step = far; } });
    return Math.max(1, 2 * d - 1 + Math.max(0, Math.min(step, step - (d - m))));
  };
  const out = [];
  strokes.forEach(({ parts, closed, dot }) => {
    const xs = []; const ys = []; const ws = []; const blots = []; // blots: [index, node] where the stroke passes or ends at a meeting place
    const push = (x, y, wd) => { xs.push(x); ys.push(y); ws.push(wd); }; if (dot) push(dot.x, dot.y, wAt(dot.x, dot.y));
    parts.forEach(({ id, enter }, k) => {
      const t = twigs[id]; const n = t.x.length; const from = enter === 'a' ? t.a : t.b; const to = enter === 'a' ? t.b : t.a;
      // the place a stroke begins and ends at is part of it; where other strokes meet it there, its width is not its own
      if (k === 0 && !closed && from >= 0) { const meeting = degree[from] > 1; if (meeting) blots.push([xs.length, nodes[from]]); push(nodes[from].x, nodes[from].y, meeting ? 0 : wAt(nodes[from].x, nodes[from].y)); }
      for (let j = 0; j < n; j++) { const q = enter === 'a' ? j : n - 1 - j; push(t.x[q], t.y[q], wAt(t.x[q], t.y[q])); }
      if (to >= 0) { const meeting = k < parts.length - 1 || closed || degree[to] > 1; if (meeting) blots.push([xs.length, nodes[to]]); push(nodes[to].x, nodes[to].y, meeting ? 0 : wAt(nodes[to].x, nodes[to].y)); }
    });
    const n = xs.length; if (!n) return;
    const wrap = (j) => ((j % n) + n) % n;
    blots.forEach(([at, node]) => {
      // at a meeting place the ink is wider than either stroke: the width is carried across from before and after
      const r = Math.ceil(1.5 * node.d + (node.half || 0)) + 1; const lo = at - r; const hi = at + r;
      const a = closed ? ws[wrap(lo)] : lo >= 0 ? ws[lo] : null; const b = closed ? ws[wrap(hi)] : hi < n ? ws[hi] : null;
      const va = a || b || wAt(xs[at], ys[at]); const vb = b || a || va;
      for (let j = Math.max(closed ? lo : 0, lo); j <= Math.min(closed ? hi : n - 1, hi); j++) ws[wrap(j)] = va + ((vb - va) * (j - lo)) / (hi - lo);
      // and thinning pulls the line towards the other stroke there: a stroke that passes runs across
      // as it came and as it goes on (a curve through the two places with the line's own bearing there)
      const p = Math.ceil(node.d + (node.half || 0)); const p0 = at - p; const p1 = at + p; const m = Math.max(3, p >> 1);
      if (!closed && (p0 < 0 || p1 > n - 1)) return;
      const x0 = xs[wrap(p0)]; const y0 = ys[wrap(p0)]; const x1 = xs[wrap(p1)]; const y1 = ys[wrap(p1)]; const span = p1 - p0;
      const free = closed ? n > span + 2 * m : p0 - m >= 0 && p1 + m <= n - 1;
      const k = free ? span / m : 0;
      const ax = free ? (x0 - xs[wrap(p0 - m)]) * k : x1 - x0; const ay = free ? (y0 - ys[wrap(p0 - m)]) * k : y1 - y0;
      const bx = free ? (xs[wrap(p1 + m)] - x1) * k : x1 - x0; const by = free ? (ys[wrap(p1 + m)] - y1) * k : y1 - y0;
      for (let j = p0 + 1; j < p1; j++) {
        const u = (j - p0) / span; const u2 = u * u; const u3 = u2 * u;
        const h0 = 2 * u3 - 3 * u2 + 1; const h1 = u3 - 2 * u2 + u; const h2 = -2 * u3 + 3 * u2; const h3 = u3 - u2;
        xs[wrap(j)] = h0 * x0 + h1 * ax + h2 * x1 + h3 * bx; ys[wrap(j)] = h0 * y0 + h1 * ay + h2 * y1 + h3 * by;
      }
    });
    for (let i = 0; i < n; i++) if (!ws[i]) ws[i] = wAt(xs[i], ys[i]);
    let length = 0; for (let i = 1; i < n; i++) length += hyp(xs[i], ys[i], xs[i - 1], ys[i - 1]);
    if (parts.length <= 1 && !blots.length && length < minLength) return;
    const mid = [...ws].sort((p, q) => p - q)[n >> 1];
    const m = calm > 0 ? Math.max(1, Math.round(mid * calm)) : 0;
    const X = calmLine(Float64Array.from(xs), m, closed); const Y = calmLine(Float64Array.from(ys), m, closed); const Wd = calmLine(Float64Array.from(ws), Math.max(m, 2), closed);
    const tol = detail > 0 ? detail : Math.max(0.5, Math.min(1.5, mid * 0.04));
    let keep = n <= 2 ? [...Array(n).keys()] : thinOut(X, Y, Wd, tol, closed);
    if (closed && keep.length > 2 && keep[keep.length - 1] === n - 1 && hyp(X[0], Y[0], X[n - 1], Y[n - 1]) < 2) keep = keep.slice(0, -1);
    let pts = keep.map(i => ({ x: X[i], y: Y[i], w: Wd[i] }));
    // written from the top, or from the left when the stroke lies flat
    if (!closed && pts.length > 1) { const a = pts[0]; const b = pts[pts.length - 1]; if (Math.abs(b.y - a.y) >= Math.abs(b.x - a.x) ? b.y < a.y : b.x < a.x) pts.reverse(); }
    const left = Math.min(...xs); const top = Math.min(...ys);
    if (place) { const sx = place.width / w; const sy = place.height / h; const k = (sx + sy) / 2; pts = pts.map(p => ({ x: place.x + p.x * sx, y: place.y + place.height - p.y * sy, w: p.w * k })); }
    out.push({ pts, closed, left, top });
  });
  out.sort((p, q) => p.left - q.left || p.top - q.top);
  return out.map(({ pts, closed }) => ({ pts, closed }));
};
