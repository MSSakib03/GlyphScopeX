// A page of written letters: where each letter stands, which letter it is, and where its
// baseline and its sides are. The pieces of ink are gathered into letters (the dot of an i, a
// mark above or below, the two dots of a colon), the letters into rows, the rows into reading
// order; then the text the writer says is on the page is laid against them. Where the page and
// the text do not agree (a letter that broke in two, two that touch, one left out, a blot) the
// misfit is found and named, not passed along as a shift of every letter after it. A word that
// its headline joins into one piece (Bangla, Devanagari) or that was written joined-up is cut by
// the text: as many parts as the word has letters, at the thinnest places under the headline.
// Typed arrays, no DOM: runs in a worker.
import { labelMask, preparePicture } from './tracePrep';
import { traceOutline } from './traceOutline';
import { traceCentre } from './traceCentre';

const median = (list) => { if (!list.length) return 0; const s = [...list].sort((a, b) => a - b); return s[s.length >> 1]; };
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

// --- the text ----------------------------------------------------------------------------------

// Letters with a dot below that Unicode keeps apart when it composes (য়, ड़ ...): typed in two parts, they are one letter.
const KEPT_APART = new Map([0x958, 0x959, 0x95A, 0x95B, 0x95C, 0x95D, 0x95E, 0x95F, 0x9DC, 0x9DD, 0x9DF, 0xA33, 0xA36, 0xA59, 0xA5A, 0xA5B, 0xA5E, 0xB5C, 0xB5D].map((cp) => { const ch = String.fromCodePoint(cp); return [ch.normalize('NFD'), ch]; }));
const UNSEEN = /^(?:\p{Cc}|\p{Cf}|[\u2028\u2029]|[\uFE00-\uFE0F])$/u; // controls, joiners and marks of direction, soft hyphen, variation selectors

/**
 * The letters a writer says are on the page, one for each shape, with the word and the line of
 * each. Text: a string (a letter typed with its mark is the one character it stands for, where
 * there is one; else the mark counts by itself and `loose` says so), or a list of code points
 * and strings (each string one letter as it is; a space or a line break parts words and lines).
 * `whole`: a Map from a letter and its marks (decomposed) to the one character a font has for them.
 * @returns {{ letters: string[], word: number[], line: number[], lines: number, loose: boolean }}
 */
export const lettersOf = (text, { whole = null } = {}) => {
  const letters = []; const word = []; const line = []; let w = 0; let l = 0; let open = false; let onLine = false; let loose = false;
  const put = (ch) => { letters.push(ch); word.push(w); line.push(l); open = true; onLine = true; };
  const gap = (ch) => { if (open) { w++; open = false; } if (/[\n\r\u2028\u2029]/u.test(ch) && onLine) { l++; onLine = false; } };
  if (Array.isArray(text)) {
    text.forEach((item) => {
      const ch = typeof item === 'number' ? String.fromCodePoint(item) : String(item ?? '');
      if (!ch) return;
      if (!ch.trim()) gap(ch); else if (!UNSEEN.test(ch)) put(ch);
    });
  } else {
    (String(text ?? '').match(/\P{M}\p{M}*|\p{M}/gu) || []).forEach((group) => {
      if (!group.trim()) { gap(group); return; }
      // a mark typed after a space stands by itself: the space parts words and is no letter
      if (!group[0].trim()) { const [first, ...rest] = [...group]; gap(first); rest.forEach((ch) => { if (!UNSEEN.test(ch)) put(ch); }); return; }
      const apart = group.normalize('NFD'); const one = whole?.get(apart) ?? KEPT_APART.get(apart) ?? group.normalize('NFC');
      if ([...one].length === 1) { if (!UNSEEN.test(one)) put(one); return; }
      const shown = [...group].filter(ch => !UNSEEN.test(ch));
      if (shown.length > 1) loose = true;
      shown.forEach(put);
    });
  }
  return { letters, word, line, lines: onLine ? l + 1 : l, loose };
};

// What is known of a letter's look, for the scripts where a guess is safe (Latin, Greek,
// Cyrillic and the common signs). Elsewhere nothing is supposed.
const KNOWN = /^[\u0021-\u024F\u0370-\u03FF\u0400-\u04FF\u2010-\u203A]$/u;
const TINY = new Set([...'.,\'"-_~^`*·•°‘’“”„«»‹›–—…=']);
const NARROW = new Set([...'ilI1!|.,:;\'‘’·jtfr()[]']);
const WIDE = new Set([...'mwMW—…@%&ÆŒœæ']);
const STACKED = new Set([...'ij:;!?=%÷']);
const SIDE = { '"': 2, '“': 2, '”': 2, '„': 2, '«': 2, '»': 2, '…': 3 };
const BELOW = new Set([...'gjpqyQ,;()[]{}|/@$çţşęąųįµ']);

const lookOf = (letter) => {
  const apart = [...letter.normalize('NFD')]; const ch = apart[0];
  if (!KNOWN.test(ch)) return null;
  const marked = apart.length > 1;
  return { tiny: TINY.has(ch) && !marked, narrow: NARROW.has(ch), wide: WIDE.has(ch), many: STACKED.has(ch) || marked, side: SIDE[ch] || 1, below: BELOW.has(ch) };
};

// --- the page ----------------------------------------------------------------------------------

/** The densest cluster of values within `tol` of each other: its members' indexes. */
const cluster = (values, tol) => {
  const order = values.map((v, i) => i).sort((a, b) => values[a] - values[b]);
  let best = 0; let from = 0; let to = 0; let j = 0;
  for (let i = 0; i < order.length; i++) { while (values[order[i]] - values[order[j]] > tol) j++; if (i - j + 1 > best) { best = i - j + 1; from = j; to = i; } }
  return order.slice(from, to + 1);
};

/**
 * A row's lines from its letters: the baseline (the most common bottom, as a line that may lean
 * a little: y = a + b·x) and the most common top.
 */
const linesOf = (boxes, H) => {
  if (!boxes.length) return null;
  const tol = Math.max(2, 0.09 * H);
  const bottoms = boxes.map(b => b.foot); const on = cluster(bottoms, tol);
  let a = on.reduce((s, i) => s + bottoms[i], 0) / on.length; let b = 0;
  if (on.length >= 3) {
    const xs = on.map(i => (boxes[i].x0 + boxes[i].x1) / 2); const mx = xs.reduce((s, v) => s + v, 0) / xs.length;
    let sxx = 0; let sxy = 0; on.forEach((i, k) => { sxx += (xs[k] - mx) * (xs[k] - mx); sxy += (xs[k] - mx) * (bottoms[i] - a); });
    if (sxx > H * H * 4) { b = clamp(sxy / sxx, -0.06, 0.06); a -= b * mx; }
  }
  const tops = boxes.map(bx => bx.y0); const at = cluster(tops, tol);
  return { a, b, top: at.reduce((s, i) => s + tops[i], 0) / at.length };
};

/**
 * The letters on a page. `mask`: 1 = ink. Pieces of ink that stand over each other are one
 * letter (dots, marks above and below); letters whose middles are at about one height are a row.
 * @param {object} o  rtl: rows are read from the right
 * @returns {{ width, height, labels: Int32Array, count: number, size: number, rtl: boolean, rows: object[], boxes: object[] }}
 *   `size`: the usual height of a letter. rows, from the top: { index, x0, y0, x1, y1, base: { a, b }
 *   (the baseline is y = a + b·x), top (the most common top), height (baseline − top), pen (the
 *   stroke's thickness), gap (the usual room between letters), written (the letters stand close, as
 *   in text) }. boxes, in reading order: { index, row, x0, y0, x1, y1 (pixel edges, x1 and y1 one
 *   past the ink), ids (its pieces in `labels`), parts, area, foot (the bottom of its largest piece) }
 */
export const findLetters = (mask, w, h, { rtl = false } = {}) => {
  const L = labelMask(mask, w, h, true); const n = L.count;
  const out = { width: w, height: h, labels: L.labels, count: n, size: 0, rtl: !!rtl, rows: [], boxes: [] };
  if (!n) return out;
  const high = (i) => L.y1[i] - L.y0[i]; const wide = (i) => L.x1[i] - L.x0[i];
  const hs = []; for (let i = 1; i <= n; i++) hs.push(high(i));
  const sorted = [...hs].sort((a, b) => a - b); const tall = sorted[Math.floor((sorted.length - 1) * 0.9)];
  const H0 = median(hs.filter(v => v >= 0.4 * tall)) || tall || 1; out.size = H0;
  // the rim of each piece, for the pen's thickness
  const rim = new Int32Array(n + 1);
  for (let y = 0; y < h; y++) { const r = y * w; for (let x = 0; x < w; x++) { const id = L.labels[r + x]; if (id && (x === 0 || !L.labels[r + x - 1] || x === w - 1 || !L.labels[r + x + 1] || y === 0 || !L.labels[r - w + x] || y === h - 1 || !L.labels[r + w + x])) rim[id]++; } }
  // rows: the tall pieces, by the height of their middles
  const big = []; const small = [];
  for (let i = 1; i <= n; i++) (high(i) >= 0.45 * H0 ? big : small).push(i);
  const mid = (i) => (L.y0[i] + L.y1[i]) / 2;
  const rowsOf = (ids) => { const rows = []; [...ids].sort((p, q) => mid(p) - mid(q)).forEach((i) => { const last = rows[rows.length - 1]; if (last && mid(i) - last.at <= 0.55 * H0) { last.ids.push(i); last.at = mid(i); } else rows.push({ ids: [i], at: mid(i) }); }); return rows; };
  const rows = rowsOf(big).map(r => ({ ids: r.ids, y0: Math.min(...r.ids.map(i => L.y0[i])), y1: Math.max(...r.ids.map(i => L.y1[i])) }));
  // the small ones go to the row they stand in or nearest to; far from every row they are rows of their own (a line of dots)
  const lost = [];
  small.forEach((i) => {
    let best = -1; let least = Infinity;
    rows.forEach((r, k) => { const d = Math.max(0, r.y0 - mid(i), mid(i) - r.y1); if (d < least) { least = d; best = k; } });
    if (best >= 0 && least <= 0.8 * H0) rows[best].ids.push(i); else lost.push(i);
  });
  rowsOf(lost).forEach(r => rows.push({ ids: r.ids, y0: Math.min(...r.ids.map(i => L.y0[i])), y1: Math.max(...r.ids.map(i => L.y1[i])) }));
  rows.sort((p, q) => (p.y0 + p.y1) - (q.y0 + q.y1));
  rows.forEach((r, index) => {
    // pieces over each other are one letter
    const ids = [...r.ids].sort((p, q) => L.x0[p] - L.x0[q]); const group = ids.map((_, k) => k);
    const root = (k) => { while (group[k] !== k) { group[k] = group[group[k]]; k = group[k]; } return k; };
    for (let p = 0; p < ids.length; p++) for (let q = p + 1; q < ids.length && L.x0[ids[q]] < L.x1[ids[p]]; q++) {
      const over = Math.min(L.x1[ids[p]], L.x1[ids[q]]) - L.x0[ids[q]];
      if (over < 0.5 * Math.min(wide(ids[p]), wide(ids[q]))) continue;
      const little = Math.min(high(ids[p]), high(ids[q])) < 0.45 * H0; const apart = L.y0[ids[q]] >= L.y1[ids[p]] || L.y0[ids[p]] >= L.y1[ids[q]];
      if (little || apart) group[root(q)] = root(p); // two tall ones side by side stay two, though one reaches over the other's foot
    }
    const made = new Map();
    ids.forEach((id, k) => { const g = root(k); if (!made.has(g)) made.set(g, []); made.get(g).push(id); });
    const boxes = [...made.values()].map((list) => {
      const main = list.reduce((p, q) => (L.area[q] > L.area[p] ? q : p));
      return { row: index, x0: Math.min(...list.map(i => L.x0[i])), y0: Math.min(...list.map(i => L.y0[i])), x1: Math.max(...list.map(i => L.x1[i])), y1: Math.max(...list.map(i => L.y1[i])), ids: list, parts: list.length, area: list.reduce((s, i) => s + L.area[i], 0), foot: L.y1[main] };
    });
    boxes.sort((p, q) => (rtl ? q.x1 - p.x1 : p.x0 - q.x0));
    const body = boxes.filter(b => b.y1 - b.y0 >= 0.45 * H0); const some = body.length ? body : boxes;
    const Hrow = median(some.map(b => b.y1 - b.y0)); const lines = linesOf(some, Hrow);
    const xm = (Math.min(...boxes.map(b => b.x0)) + Math.max(...boxes.map(b => b.x1))) / 2;
    let height = lines.a + lines.b * xm - lines.top; if (!(height >= 0.3 * Hrow)) height = Hrow;
    let ink = 0; let edge = 0; r.ids.forEach((i) => { ink += L.area[i]; edge += rim[i]; });
    const byX = [...boxes].sort((p, q) => p.x0 - q.x0); const gaps = byX.slice(1).map((b, k) => Math.max(0, b.x0 - byX[k].x1));
    const gap = gaps.length ? median(gaps) : 0;
    out.rows.push({ index, x0: Math.min(...boxes.map(b => b.x0)), y0: Math.min(...boxes.map(b => b.y0)), x1: Math.max(...boxes.map(b => b.x1)), y1: Math.max(...boxes.map(b => b.y1)), base: { a: lines.a, b: lines.b }, top: lines.top, height, pen: edge ? Math.max(1, (2 * ink) / edge) : 1, gap, written: gaps.length > 0 && gap < 0.45 * height });
    boxes.forEach((b) => { b.index = out.boxes.length; out.boxes.push(b); });
  });
  return out;
};

// --- a joined word, cut by its text -------------------------------------------------------------

/**
 * One shape cut into `k` letters side by side. The headline (rows of ink nearly as wide as the
 * shape, in its upper part) is not counted: the cuts fall where the least ink is under and over
 * it, as evenly as the shape allows; `weights` say how wide each letter is expected to be.
 * @returns {{ pieces: { x0, y0, x1, y1, span: [number, number], area: number }[], clean: boolean, headline: [number, number]|null }}
 *   `span`: the columns of the piece (it holds the ink of the shape between them); `clean`: every cut fell on bare paper
 */
export const splitBox = (found, box, k, weights = null) => {
  const { labels, width: w } = found; const own = new Uint8Array(found.count + 1); box.ids.forEach((i) => { own[i] = 1; });
  const xa = box.span ? box.span[0] : box.x0; const xb = box.span ? box.span[1] : box.x1;
  const bw = xb - xa; const bh = box.y1 - box.y0;
  const rowInk = new Int32Array(bh);
  for (let y = 0; y < bh; y++) { const r = (y + box.y0) * w; let c = 0; for (let x = xa; x < xb; x++) if (own[labels[r + x]]) c++; rowInk[y] = c; }
  let h0 = -1; let h1 = -1;
  for (let y = 0; y < bh * 0.6; y++) if (rowInk[y] >= 0.7 * bw) { if (h0 < 0) h0 = y; h1 = y + 1; }
  const col = new Float32Array(bw); const body = Math.max(1, bh - (h0 < 0 ? 0 : h1 - h0));
  for (let y = 0; y < bh; y++) { if (h0 >= 0 && y >= h0 && y < h1) continue; const r = (y + box.y0) * w; for (let x = 0; x < bw; x++) if (own[labels[r + xa + x]]) col[x]++; }
  for (let x = 0; x < bw; x++) col[x] /= body;
  const ws = Array.from({ length: k }, (_, i) => Math.max(0.2, weights?.[i] ?? 1)); const total = ws.reduce((s, v) => s + v, 0);
  // places a cut may fall: the middle of every dip, and where even letters would end
  const places = new Set();
  for (let x = 1; x < bw - 1;) { let e = x; while (e + 1 < bw - 1 && col[e + 1] === col[x]) e++; if (col[x - 1] > col[x] && col[e + 1] > col[x]) places.add((x + e + 1) >> 1); x = e + 1; }
  let run = 0; for (let i = 0; i < k - 1; i++) { run += ws[i]; places.add(clamp(Math.round((bw * run) / total), 1, bw - 1)); }
  const cand = [...places].filter(x => x > 0 && x < bw).sort((p, q) => p - q); const C = cand.length;
  const dip = (x) => 6 * col[Math.min(bw - 1, x)];
  const fit = (from, to, i) => { const want = (bw * ws[i]) / total; const d = (to - from - want) / want; return (d * d) / k; };
  // best[j][c]: the least cost with cut j at place c
  const best = Array.from({ length: k - 1 }, () => new Float64Array(C).fill(Infinity)); const prev = Array.from({ length: k - 1 }, () => new Int32Array(C).fill(-1));
  for (let c = 0; c < C; c++) best[0][c] = dip(cand[c]) + fit(0, cand[c], 0);
  for (let j = 1; j < k - 1; j++) for (let c = j; c < C; c++) for (let p = j - 1; p < c; p++) { const v = best[j - 1][p] + dip(cand[c]) + fit(cand[p], cand[c], j); if (v < best[j][c]) { best[j][c] = v; prev[j][c] = p; } }
  let end = -1; let least = Infinity;
  for (let c = k - 2; c < C; c++) { const v = best[k - 2][c] + fit(cand[c], bw, k - 1); if (v < least) { least = v; end = c; } }
  const cuts = []; for (let j = k - 2, c = end; j >= 0 && c >= 0; c = prev[j][c], j--) cuts.unshift(cand[c]);
  while (cuts.length < k - 1) cuts.push(clamp(Math.round((bw * (cuts.length + 1)) / k), 1, bw - 1)); // a shape narrower than its letters are many
  cuts.sort((p, q) => p - q);
  const edges = [0, ...cuts, bw]; const pieces = [];
  for (let i = 0; i < k; i++) {
    const a = xa + edges[i]; const b = xa + edges[i + 1]; let x0 = b; let x1 = a; let y0 = box.y1; let y1 = box.y0; let area = 0;
    for (let y = box.y0; y < box.y1; y++) { const r = y * w; for (let x = a; x < b; x++) if (own[labels[r + x]]) { area++; if (x < x0) x0 = x; if (x >= x1) x1 = x + 1; if (y < y0) y0 = y; if (y >= y1) y1 = y + 1; } }
    pieces.push(area ? { x0, y0, x1, y1, span: [a, b], area } : { x0: a, y0: box.y0, x1: b, y1: box.y1, span: [a, b], area: 0 });
  }
  return { pieces, clean: cuts.every(c => col[Math.min(bw - 1, c)] === 0), headline: h0 < 0 ? null : [box.y0 + h0, box.y0 + h1] };
};

// --- the text against the page ------------------------------------------------------------------

/** How badly a shape suits a letter, 0 (well) to 1; little is supposed where the script is not known. */
const suits = (box, look, H) => {
  if (!look) return 0.15;
  const bh = box.y1 - box.y0; const bw = box.x1 - box.x0; const rel = bh / H; const lean = bw / Math.max(1, bh); let c = 0.05;
  if (look.tiny) { if (rel > 0.6) c += 0.7; } else if (rel < 0.3) c += 0.7;
  if (look.many ? box.parts < 2 : box.parts > 1) c += look.many ? 0.2 : 0.35;
  if (!look.tiny) { if (look.narrow) { if (lean > 0.9) c += 0.3; } else if (lean < 0.16) c += 0.3; if (look.wide && lean < 0.45) c += 0.2; }
  return Math.min(1, c);
};

/**
 * One run of shapes against one run of letters: the cheapest way to pair them, where a shape may
 * be left over (a blot), a letter may have no shape, shapes side by side may be one letter (the
 * two strokes of a quotation mark, a letter that broke), and one shape may be several letters (a
 * joined word, letters that touch).
 * @returns {{ kind: 'one'|'extra'|'missing'|'joined'|'cut', boxes: number[], letters: number[], cost: number }[]}
 */
const pairRun = (bs, ls, T, rows) => {
  const n = bs.length; const m = ls.length;
  const bodies = bs.filter(b => b.y1 - b.y0 >= 0.45 * rows[b.row].height);
  const typ = median((bodies.length ? bodies : bs).map(b => b.x1 - b.x0)) || 1; const area = median(bs.map(b => b.area)) || 1;
  const gapTo = (i) => (i > 0 && i < n && bs[i].row === bs[i - 1].row ? Math.max(0, Math.max(bs[i].x0, bs[i - 1].x0) - Math.min(bs[i].x1, bs[i - 1].x1)) : -1);
  const gaps = []; for (let i = 1; i < n; i++) if (gapTo(i) >= 0) gaps.push(gapTo(i));
  const usual = median(gaps);
  const look = ls.map(j => lookOf(T.letters[j])); const Hof = (b) => rows[b.row].height;
  let longest = 1; { let runLen = 0; ls.forEach((j, q) => { runLen = q && T.word[j] === T.word[ls[q - 1]] ? runLen + 1 : 1; if (runLen > longest) longest = runLen; }); }
  const most = Math.max(3, Math.min(24, longest));
  const whole = (q, k) => T.word[ls[q]] === T.word[ls[q + k - 1]] && (q === 0 || T.word[ls[q - 1]] !== T.word[ls[q]]) && (q + k === m || T.word[ls[q + k]] !== T.word[ls[q]]);
  const W = m + 1; const D = new Float64Array((n + 1) * W).fill(Infinity); const how = new Int32Array((n + 1) * W); // how: kind * 64 + size
  D[0] = 0;
  const tryStep = (i, q, cost, kind, size) => { if (cost < D[i * W + q]) { D[i * W + q] = cost; how[i * W + q] = kind * 64 + size; } };
  for (let i = 0; i <= n; i++) for (let q = 0; q <= m; q++) {
    const d = D[i * W + q]; if (d === Infinity) continue;
    if (i < n && q < m) tryStep(i + 1, q + 1, d + suits(bs[i], look[q], Hof(bs[i])), 0, 1);
    if (i < n) tryStep(i + 1, q, d + 0.4 + 0.8 * Math.min(1, bs[i].area / (0.5 * area)), 1, 1);
    if (q < m) { const g = gapTo(i); tryStep(i, q + 1, d + (g < 0 ? 1 : g > 1.8 * usual + 0.5 * typ ? 0.6 : 1.2), 2, 1); }
    if (q < m) for (let p = 2; p <= 3 && i + p <= n; p++) {
      let far = 0; let ok = true; for (let e = i + 1; e < i + p && ok; e++) { const g = gapTo(e); if (g < 0 || g > 0.5 * Hof(bs[e])) ok = false; else far = Math.max(far, g / (0.5 * Hof(bs[e]))); }
      if (!ok) break;
      tryStep(i + p, q + 1, d + (look[q] && look[q].side >= p ? 0.1 : 0.7 + 0.5 * far + 0.3 * (p - 2)), 3, p);
    }
    if (i < n) for (let k = 2; k <= most && q + k <= m; k++) {
      // how well the shape's width suits that many letters (a narrow letter counts half, a wide one more)
      let room = 0; for (let e = q; e < q + k; e++) room += look[e] ? (look[e].narrow ? 0.5 : look[e].wide ? 1.4 : 1) : 1;
      const r = (bs[i].x1 - bs[i].x0) / (Math.min(typ, Hof(bs[i])) * room); let c;
      if (whole(q, k) && (bs[i].x1 - bs[i].x0) >= 0.3 * Math.min(typ, Hof(bs[i])) * k) c = 0.1 + 0.02 * k; // the word as the writer typed it
      else { c = r < 0.75 ? 1.6 + 0.4 * (k - 1) : 0.8 + 0.5 * (k - 1) * clamp(1.3 - r, 0.15, 1); if (T.word[ls[q]] !== T.word[ls[q + k - 1]]) c += 0.6; }
      tryStep(i + 1, q + k, d + c, 4, k);
    }
  }
  const steps = []; const KIND = ['one', 'extra', 'missing', 'joined', 'cut'];
  for (let i = n, q = m; i > 0 || q > 0;) {
    const kind = how[i * W + q] >> 6; const size = how[i * W + q] & 63; const after = D[i * W + q];
    const di = kind === 2 ? 0 : kind === 3 ? size : 1; const dq = kind === 1 ? 0 : kind === 4 ? size : 1;
    i -= di; q -= dq;
    steps.unshift({ kind: KIND[kind], boxes: Array.from({ length: di }, (_, e) => i + e), letters: Array.from({ length: dq }, (_, e) => q + e), cost: after - D[i * W + q] });
  }
  return steps;
};

/** The side of a letter's ink: how far, on the average, it stands back from the edge of its box, as a share of the row's height. */
const sideDepth = (found, box, row, right) => {
  const { labels, width: w } = found; const own = new Uint8Array(found.count + 1); box.ids.forEach((i) => { own[i] = 1; });
  const xa = box.span ? box.span[0] : box.x0; const xb = box.span ? box.span[1] : box.x1;
  const xm = (box.x0 + box.x1) / 2; const base = row.base.a + row.base.b * xm;
  const y0 = Math.max(box.y0, Math.round(row.top)); const y1 = Math.min(box.y1, Math.round(base));
  let sum = 0; let count = 0;
  for (let y = y0; y < y1; y++) {
    const r = y * w; let d = -1;
    if (right) { for (let x = Math.min(xb, box.x1) - 1; x >= Math.max(xa, box.x0); x--) if (own[labels[r + x]]) { d = box.x1 - 1 - x; break; } } else { for (let x = Math.max(xa, box.x0); x < Math.min(xb, box.x1); x++) if (own[labels[r + x]]) { d = x - box.x0; break; } }
    if (d >= 0) { sum += d; count++; }
  }
  return count ? sum / count / Math.max(1, row.height) : 0;
};

/**
 * The letters of the text given to the shapes found, in reading order.
 * @param {object} found  from findLetters
 * @param {object|string|Array} text  from lettersOf, or what lettersOf takes
 * @param {object} o  leaveOut: places on the page ([{ x, y }]): a shape that holds one is not a letter (the
 *   writer struck it out, or it is a blot): it gets no letter and is not counted as a misfit
 * @returns {object} found, and:
 *   boxes: every shape in reading order, now with { letter (null: no letter for it), at (the
 *     letter's place in the text, −1), confidence 0..1, note (null | 'extra' | 'left out' | 'joined': made of
 *     shapes side by side | 'cut': cut out of a joined shape, with `span` (its columns), `joins`
 *     (it touches the letter before, the letter after) and `headline` (the rows of the headline,
 *     or null)), base (the baseline's y at the letter), left, right (side bearings in pixels) }
 *   missing: [{ letter, at, row, before }]  letters without a shape, and the shape they would stand before (−1: at the end)
 *   extra: the indexes of the shapes without a letter
 *   fits: nothing is missing and nothing is extra;  say: the misfit in plain words, or null
 *   counts: { shapes, letters, rows, lines };  byLine: the rows and the lines of the text were paired one to one
 */
export const assignLetters = (found, text, { leaveOut = null } = {}) => {
  const T = text && Array.isArray(text.letters) && Array.isArray(text.word) ? text : lettersOf(text);
  const { rows } = found;
  const out = (b) => !!leaveOut && leaveOut.some(p => p.x >= b.x0 && p.x < b.x1 && p.y >= b.y0 && p.y < b.y1);
  const left = found.boxes.filter(out); const all = left.length ? found.boxes.filter(b => !left.includes(b)) : found.boxes;
  const byLine = T.lines > 0 && T.lines === rows.length;
  const runs = [];
  if (byLine) { const lines = [...new Set(T.line)]; rows.forEach((r, k) => runs.push({ bs: all.filter(b => b.row === r.index), ls: T.letters.map((_, j) => j).filter(j => T.line[j] === lines[k]) })); } else runs.push({ bs: all, ls: T.letters.map((_, j) => j) });
  const boxes = []; const missing = []; let pending = [];
  runs.forEach(({ bs, ls }) => {
    const steps = pairRun(bs, ls, T, rows);
    const odd = steps.some(s => s.kind === 'extra' || s.kind === 'missing');
    // how near each step is to a misfit: letters next to one are the least sure
    const near = steps.map((s, k) => { let d = Infinity; steps.forEach((o, e) => { if (o.kind !== 'one') d = Math.min(d, Math.abs(e - k)); }); return d; });
    let used = 0;
    steps.forEach((s, k) => {
      const trust = (c) => Math.round(100 * clamp(c * (odd ? (near[k] <= 2 ? 0.55 : 0.75) : near[k] <= 1 ? 0.9 : 1), 0.05, 1)) / 100;
      const put = (b) => { pending.forEach((p) => { p.before = boxes.length; }); pending = []; boxes.push(b); };
      if (s.kind === 'one') { const b = bs[s.boxes[0]]; const j = ls[s.letters[0]]; put({ ...b, letter: T.letters[j], at: j, confidence: trust(1 - 0.8 * s.cost), note: null }); }
      else if (s.kind === 'extra') put({ ...bs[s.boxes[0]], letter: null, at: -1, confidence: 0, note: 'extra' });
      else if (s.kind === 'missing') { const j = ls[s.letters[0]]; const p = { letter: T.letters[j], at: j, row: bs.length ? bs[Math.min(bs.length - 1, used)].row : -1, before: -1 }; missing.push(p); pending.push(p); }
      else if (s.kind === 'joined') {
        const list = s.boxes.map(i => bs[i]); const j = ls[s.letters[0]]; const main = list.reduce((p, q) => (q.area > p.area ? q : p));
        put({ row: list[0].row, x0: Math.min(...list.map(b => b.x0)), y0: Math.min(...list.map(b => b.y0)), x1: Math.max(...list.map(b => b.x1)), y1: Math.max(...list.map(b => b.y1)), ids: list.flatMap(b => b.ids), parts: list.reduce((c, b) => c + b.parts, 0), area: list.reduce((c, b) => c + b.area, 0), foot: main.foot, letter: T.letters[j], at: j, confidence: trust(s.cost < 0.3 ? 0.85 : 0.45), note: 'joined' });
      } else {
        const b = bs[s.boxes[0]]; const js = s.letters.map(q => ls[q]);
        const cut = splitBox(found, b, js.length, js.map((j) => { const look = lookOf(T.letters[j]); return look ? (look.narrow ? 0.5 : look.wide ? 1.4 : 1) : 1; }));
        const order = found.rtl ? [...cut.pieces].reverse() : cut.pieces;
        order.forEach((piece, e) => put({ row: b.row, ...piece, ids: b.ids, parts: 1, foot: piece.y1, letter: T.letters[js[e]], at: js[e], confidence: trust(cut.clean ? (s.cost < 0.5 ? 0.7 : 0.55) : 0.35), note: 'cut', joins: [e > 0, e < order.length - 1], headline: cut.headline }));
      }
      used += s.boxes.length;
    });
    pending = [];
  });
  // the shapes left out, back in their places in reading order
  left.forEach((b) => { const at = boxes.findIndex(o => o.row > b.row || (o.row === b.row && (found.rtl ? o.x1 < b.x1 : o.x0 > b.x0))); const box = { ...b, letter: null, at: -1, confidence: 0, note: 'left out' }; if (at < 0) boxes.push(box); else boxes.splice(at, 0, box); });
  if (left.length) missing.forEach((m) => { if (m.before >= 0) m.before = -2; });
  // the rows' lines once more, from the letters known to stand on the line
  const lines = rows.map((row) => {
    const mine = boxes.filter(b => b.row === row.index && b.letter && b.note !== 'cut');
    const sure = mine.filter((b) => { const look = lookOf(b.letter); return look && !look.tiny && !look.below && b.y1 - b.y0 >= 0.3 * row.height; });
    if (sure.length < 3) return row;
    const l = linesOf(sure, row.height); const xm = (row.x0 + row.x1) / 2; const height = l.a + l.b * xm - l.top;
    return { ...row, base: { a: l.a, b: l.b }, top: l.top, height: height >= 0.3 * row.height ? height : row.height };
  });
  // sides: half the room to the neighbour where the letters stand as in text; else from the pen and the side's shape
  boxes.forEach((b, i) => {
    const row = lines[b.row]; const H = row.height; b.index = i;
    b.base = row.base.a + row.base.b * ((b.x0 + b.x1) / 2);
    const inRow = boxes.filter(o => o.row === b.row).sort((p, q) => p.x0 - q.x0); const k = inRow.indexOf(b);
    const side = (right) => {
      if (b.joins && b.joins[found.rtl ? (right ? 0 : 1) : (right ? 1 : 0)]) return 0; // cut out of a joined word: it must touch its neighbour
      const next = inRow[right ? k + 1 : k - 1];
      if (row.written) { const room = next ? Math.max(0, right ? next.x0 - b.x1 : b.x0 - next.x1) : row.gap; return clamp(room / 2, 0.02 * H, 0.25 * H); }
      const straight = clamp(0.22 * H - 0.45 * row.pen, 0.06 * H, 0.16 * H);
      if (b.y1 - b.y0 < 0.45 * H) return 0.8 * straight;
      return straight * clamp(1 - 4 * sideDepth(found, b, row, right), 0.35, 1);
    };
    b.left = Math.round(side(false) * 10) / 10; b.right = Math.round(side(true) * 10) / 10;
  });
  if (left.length) missing.forEach((m) => { if (m.before === -2) { const next = boxes.find(b => b.at > m.at); m.before = next ? next.index : -1; } });
  const extra = boxes.filter(b => b.note === 'extra').map(b => b.index);
  const more = extra.length; const less = missing.length;
  const s = (c, one, many) => `${c} ${c === 1 ? one : many}`;
  let say = null;
  if (more && less) say = `The page and the text do not agree: ${s(more, 'shape has', 'shapes have')} no letter, and ${s(less, 'letter has', 'letters have')} no shape.`;
  else if (more) say = `The page has ${s(more, 'shape', 'shapes')} more than the text has letters.`;
  else if (less) say = `The text has ${s(less, 'letter', 'letters')} more than the page has shapes.`;
  if (say && T.lines > 1 && !byLine) say += ` The text has ${T.lines} lines and the page ${s(rows.length, 'row', 'rows')}: with one line of text for each row a misfit stays in its row.`;
  return { ...found, rows: lines, boxes, missing, extra, fits: !more && !less, say, byLine, counts: { shapes: found.boxes.length, letters: T.letters.length, rows: rows.length, lines: T.lines } };
};

// --- cutting out and tracing --------------------------------------------------------------------

/**
 * One letter's own ink, cut out of the page with `pad` pixels of paper around it: not a
 * neighbour's stroke that reaches into its box. With `grey` (the prepared picture) the grey is
 * cut too, for an edge finer than a pixel.
 * @returns {{ mask: Uint8Array, grey: Uint8Array|null, width: number, height: number, x: number, y: number }}  x, y: where the cut begins on the page
 */
export const cutBox = (found, box, { pad = 2, grey = null } = {}) => {
  const { labels, width: w, height: h } = found; const own = new Uint8Array(found.count + 1); box.ids.forEach((i) => { own[i] = 1; });
  const xa = box.span ? Math.max(box.span[0], box.x0) : box.x0; const xb = box.span ? Math.min(box.span[1], box.x1) : box.x1;
  const W = box.x1 - box.x0 + 2 * pad; const H = box.y1 - box.y0 + 2 * pad; const x = box.x0 - pad; const y = box.y0 - pad;
  const mask = new Uint8Array(W * H); const g = grey ? new Uint8Array(W * H).fill(255) : null;
  for (let yy = 0; yy < H; yy++) {
    const sy = y + yy; if (sy < 0 || sy >= h) continue;
    for (let xx = 0; xx < W; xx++) {
      const sx = x + xx; if (sx < 0 || sx >= w) continue;
      const i = sy * w + sx; const id = labels[i];
      if (id && own[id] && sx >= xa && sx < xb) mask[yy * W + xx] = 1;
      // the grey of a neighbour's ink is left out: paper there
      if (g) g[yy * W + xx] = id && !(own[id] && sx >= xa && sx < xb) ? 255 : grey[i];
    }
  }
  return { mask, grey: g, width: W, height: H, x, y };
};

/** Where a cut-out letter goes in its glyph: on the baseline, its left bearing from the origin; `scale` = font units for a pixel. */
export const placeOf = (box, cut, scale) => ({ x: (box.left - (box.x0 - cut.x)) * scale, y: (box.base - (cut.y + cut.height)) * scale, width: cut.width * scale, height: cut.height * scale });

/**
 * The letters of a picture that is ready (from preparePicture: its mask, and its grey for an edge
 * finer than a pixel): found, given to the text, cut out and traced. For the steps of a dialog,
 * where the picture is made ready once and the text or the tracing changes after.
 * @param {{ mask, grey, width, height, level }} prep
 * @param {object} o
 *   text: what is on the page (see lettersOf);  whole: see lettersOf;  rtl;
 *   leaveOut: places of shapes that are not letters (see assignLetters);
 *   trace: 'outline' | 'centre' | false;  smooth: 0..3 for the outline;
 *   unitsPerPixel: font units for a pixel: a number, or (row) => number (default: `bodyUnits` over the row's height);
 *   bodyUnits: the font's height for a row's body, baseline to the most common top (default 500);
 *   cuts: keep each letter's cut-out mask in the answer (default true);
 *   onProgress({ step: 'find' | 'trace', done, total })
 * @returns {object} what assignLetters gives without `labels`, each box also with { contours | strokes,
 *   advance, lsb, scale (font units), cut: { mask, width, height, x, y } }, and ms: { find, trace }
 */
export const sheetFrom = (prep, { text = '', whole = null, rtl = false, leaveOut = null, trace = 'outline', smooth = 1, unitsPerPixel = null, bodyUnits = 500, cuts = true, onProgress = null } = {}) => {
  const tell = (step, done, total) => { if (onProgress) onProgress({ step, done, total }); };
  const t1 = now(); tell('find', 0, 1);
  const found = findLetters(prep.mask, prep.width, prep.height, { rtl });
  const sheet = assignLetters(found, typeof text === 'string' ? lettersOf(text, { whole }) : text, { leaveOut });
  const t2 = now(); const total = sheet.boxes.length; tell('trace', 0, total);
  sheet.boxes.forEach((box, i) => {
    if (box.note === 'left out') { tell('trace', i + 1, total); return; }
    const row = sheet.rows[box.row];
    const scale = typeof unitsPerPixel === 'function' ? unitsPerPixel(row) : unitsPerPixel || bodyUnits / Math.max(1, row.height);
    const cut = cutBox(found, box, { pad: 2, grey: prep.grey || null }); const place = placeOf(box, cut, scale);
    box.scale = scale; box.lsb = box.left * scale; box.advance = (box.left + (box.x1 - box.x0) + box.right) * scale;
    if (trace === 'outline') box.contours = traceOutline(cut.mask, cut.width, cut.height, place, { grey: cut.grey, level: prep.level ?? 128, smooth });
    else if (trace === 'centre') box.strokes = traceCentre(cut.mask, cut.width, cut.height, { place });
    if (cuts) box.cut = { mask: cut.mask, width: cut.width, height: cut.height, x: cut.x, y: cut.y };
    tell('trace', i + 1, total);
  });
  delete sheet.labels;
  return { ...sheet, ms: { find: t2 - t1, trace: now() - t2 } };
};

/**
 * A whole page from the picture as it came: made ready (straightened, the light made even, ink
 * told from paper), then as sheetFrom.
 * @param {{ data, width, height }} image
 * @param {object} o  the options of sheetFrom, and  prepare: options of preparePicture;
 *   keep: also give the prepared grey picture;  onProgress also tells { step: 'prepare' }
 * @returns {object} as sheetFrom, and prep: { width, height, mask, grey (with `keep`), angle, sure, level, quality, back, x, y }, ms: { prepare, find, trace }
 */
export const traceSheet = (image, { prepare = {}, keep = false, ...o } = {}) => {
  const t0 = now(); if (o.onProgress) o.onProgress({ step: 'prepare', done: 0, total: 1 });
  const prep = preparePicture(image, prepare); const t1 = now();
  const sheet = sheetFrom(prep, o);
  return { ...sheet, prep: { width: prep.width, height: prep.height, mask: prep.mask, grey: keep ? prep.grey : null, angle: prep.angle, sure: prep.sure, level: prep.level, quality: prep.quality, back: prep.back, x: prep.x, y: prep.y }, ms: { prepare: t1 - t0, ...sheet.ms } };
};
