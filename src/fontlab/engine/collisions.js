// Collisions in shaped words (S23): glyphs that are fine one by one and run into each other once a word
// is set: a reph against the arch of ি or ী, two marks stacked on one spot, a sign below a letter that
// hangs into the next letter's sign. health.js looks at glyphs; this looks at words as HarfBuzz sets them.
//
//   shapeWords     words → the glyphs of each with their places (needs harfbuzzjs and the compiled font,
//                  as conjuncts.js `testConjuncts` takes them)
//   wordCollisions a shaped word → the pairs of glyphs that touch or come nearer than a gap, with the place
//   findCollisions the same for many words: one list, worst first, each with the word to jump to
//
// How a pair is tested: first the two glyphs' boxes (grown by the gap); most pairs end there. Then the
// outlines, as short straight stretches: only the stretches of each that lie in the other's box are
// looked at. If two stretches cross, or one outline lies inside the other, the glyphs overlap (distance
// 0); else the nearest two stretches give the distance. A pair of glyphs at the same offset from each
// other comes back from memory: in running text the same pair meets the same way again and again.
//
// Which pairs are looked at. Letters of a script with a headline touch each other on purpose, a vowel
// sign touches the letter it belongs to on purpose, and Arabic joins. What is never meant: a mark
// against another mark, and a mark against a glyph of another cluster. Those are the default; `own`
// adds a mark against its own letter, `bases` adds letters against letters (for Latin, where touching
// letters are a fault of the spacing).

import { asLines, exactBounds } from './outline';
import { resolveContours } from './project';
import { readGlyphClasses, GLYPH_CLASS } from './layout';
import { shownBesides, shownProject } from './nastaliq';
import { kernAsGposFile } from './layoutMerge';

const dist2 = (ax, ay, bx, by) => (ax - bx) * (ax - bx) + (ay - by) * (ay - by);

// --- 1. words as HarfBuzz sets them ---------------------------------------------------------------------

const kerned = new WeakMap(); // a font file → the same with the pairs of an old 'kern' table where HarfBuzz reads them here, as utils/hb.js gives it
const kernedFile = (buffer) => { if (!kerned.has(buffer)) { let to = buffer; try { to = kernAsGposFile(buffer); } catch { /* a table that can't be read: as it is */ } kerned.set(buffer, to); } return kerned.get(buffer); };
/**
 * Shape words with the compiled font.
 * @param {object} hb  the harfbuzzjs API (utils/hb.js `getHarfBuzz`)
 * @param {ArrayBuffer} buffer  the font (`compileProject(project)`)
 * @param {string[]} words
 * @returns {{ text: string, advance: number, glyphs: { gid: number, x: number, y: number, cluster: number }[] }[]}  places in font units, y up
 */
export const shapeWords = (hb, buffer, words) => {
  const font = new hb.Font(new hb.Face(new hb.Blob(kernedFile(buffer))));
  return words.map((text) => {
    const buf = new hb.Buffer(); buf.addText(text); buf.guessSegmentProperties(); hb.shape(font, buf);
    const infos = buf.getGlyphInfos(); const pos = buf.getGlyphPositions(); let x = 0; let y = 0;
    const glyphs = infos.map((info, i) => { const p = pos[i]; const g = { gid: info.codepoint, x: x + (p.xOffset || 0), y: y + (p.yOffset || 0), cluster: info.cluster }; x += p.xAdvance || 0; y += p.yAdvance || 0; return g; });
    buf.destroy?.();
    return { text, advance: x, glyphs };
  });
};

// --- 2. the glyphs' outlines, made once ------------------------------------------------------------------

/** Contours as the finder tests them: every stretch as four numbers, and the box round them. Null without ink. */
export const shapeFrom = (contours) => {
  const cs = (contours || []).filter(c => c.length > 1); const b = cs.length ? exactBounds(cs) : null; if (!b) return null;
  const loops = cs.map(c => asLines(c)); const n = loops.reduce((s, l) => s + l.length, 0); const seg = new Float64Array(n * 4); const starts = []; let k = 0;
  loops.forEach((l) => { starts.push(k); for (let i = 0; i < l.length; i++) { const a = l[i]; const z = l[(i + 1) % l.length]; seg[k * 4] = a.x; seg[k * 4 + 1] = a.y; seg[k * 4 + 2] = z.x; seg[k * 4 + 3] = z.y; k++; } });
  return { seg, n, starts /* the first stretch of each contour */, box: [b.xMin, b.yMin, b.xMax, b.yMax] };
};
/** How often a shape winds round a place (0: the place is not in its ink). */
export const windsAt = (shape, x, y) => windsRound(shape, x, y);

/**
 * What the finder remembers of a project: each glyph's outline as stretches, and the pairs it has tested.
 * Make one for a project and hand it to every call; a changed project needs a new one.
 */
export const collisionMemory = (own) => {
  const project = shownProject(own); const nameOf = (gid) => (own.glyphs[gid] || own.glyphs[shownBesides(own, gid)?.of])?.name || `#${gid}`; // (a glyph made for the font only is called by what is drawn for it)
  const classes = readGlyphClasses(project.raw?.GDEF); const shapes = new Map(); const marks = new Map(); const pairs = new Map(); const parts = new Map();
  const shapeOf = (gid) => {
    if (shapes.has(gid)) return shapes.get(gid);
    const shape = shapeFrom(resolveContours(project, gid, 0, parts));
    shapes.set(gid, shape); return shape;
  };
  const isMark = (gid) => {
    if (marks.has(gid)) return marks.get(gid);
    const g = project.glyphs[gid]; let is = false;
    if (g) { const ch = g.unicodes?.length ? String.fromCodePoint(g.unicodes[0]) : ''; is = g.meta?.gdef ? g.meta.gdef === 'mark' : classes.get(gid) === GLYPH_CLASS.MARK || g.advance <= 0 || /\p{M}/u.test(ch) || (!ch && /\.(reph|below|kinzi|above|post|pre)\b/.test(g.name || '')); }
    marks.set(gid, is); return is;
  };
  return { project, shapeOf, isMark, pairs, nameOf };
};

// --- 3. two outlines ---------------------------------------------------------------------------------------

/** How often a shape winds round a place given in its own coordinates. */
function windsRound(s, x, y) {
  let w = 0; const g = s.seg;
  for (let i = 0; i < s.n; i++) { const ay = g[i * 4 + 1]; const by = g[i * 4 + 3]; if ((ay <= y) !== (by <= y)) { const ax = g[i * 4]; const t = (y - ay) / (by - ay); if (ax + t * (g[i * 4 + 2] - ax) > x) w += by > ay ? 1 : -1; } }
  return w;
}

/**
 * Two shapes, the second moved by (dx, dy) from the first: null when they are further apart than `gap`,
 * else { distance (0: they overlap), x, y: the place, in the first shape's coordinates }.
 */
export const shapesMeet = (A, B, dx, dy, gap = 0) => {
  const [ax0, ay0, ax1, ay1] = A.box; const bx0 = B.box[0] + dx; const by0 = B.box[1] + dy; const bx1 = B.box[2] + dx; const by1 = B.box[3] + dy;
  if (bx0 - ax1 > gap || ax0 - bx1 > gap || by0 - ay1 > gap || ay0 - by1 > gap) return null;
  // the stretches of each that lie in the other's box (grown by the gap)
  const pick = (S, ox, oy, x0, y0, x1, y1) => { const out = []; const g = S.seg; for (let i = 0; i < S.n; i++) { const px = g[i * 4] + ox; const py = g[i * 4 + 1] + oy; const qx = g[i * 4 + 2] + ox; const qy = g[i * 4 + 3] + oy; if (Math.max(px, qx) < x0 || Math.min(px, qx) > x1 || Math.max(py, qy) < y0 || Math.min(py, qy) > y1) continue; out.push(px, py, qx, qy); } return out; };
  const sa = pick(A, 0, 0, bx0 - gap, by0 - gap, bx1 + gap, by1 + gap); const sb = pick(B, dx, dy, ax0 - gap, ay0 - gap, ax1 + gap, ay1 + gap);
  let best = Infinity; let bx = 0; let by = 0;
  for (let i = 0; i < sa.length; i += 4) {
    const p0x = sa[i]; const p0y = sa[i + 1]; const p1x = sa[i + 2]; const p1y = sa[i + 3]; const rx = p1x - p0x; const ry = p1y - p0y; const rr = rx * rx + ry * ry;
    for (let j = 0; j < sb.length; j += 4) {
      const q0x = sb[j]; const q0y = sb[j + 1]; const q1x = sb[j + 2]; const q1y = sb[j + 3]; const sx = q1x - q0x; const sy = q1y - q0y;
      // do they cross?
      const den = rx * sy - ry * sx;
      if (den) { const t = ((q0x - p0x) * sy - (q0y - p0y) * sx) / den; const u = ((q0x - p0x) * ry - (q0y - p0y) * rx) / den; if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return { distance: 0, x: p0x + rx * t, y: p0y + ry * t }; }
      // the nearest of the four ends to the other stretch
      const ss = sx * sx + sy * sy;
      for (let e = 0; e < 4; e++) {
        const px = e === 0 ? p0x : e === 1 ? p1x : e === 2 ? q0x : q1x; const py = e === 0 ? p0y : e === 1 ? p1y : e === 2 ? q0y : q1y;
        const ox = e < 2 ? q0x : p0x; const oy = e < 2 ? q0y : p0y; const vx = e < 2 ? sx : rx; const vy = e < 2 ? sy : ry; const vv = e < 2 ? ss : rr;
        let t = vv ? ((px - ox) * vx + (py - oy) * vy) / vv : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
        const cx = ox + vx * t; const cy = oy + vy * t; const d = dist2(px, py, cx, cy);
        if (d < best) { best = d; bx = (px + cx) / 2; by = (py + cy) / 2; }
      }
    }
  }
  // no stretch crosses another: one may still lie wholly inside the other (a dot in a bowl is no collision: only ink in ink is)
  // (each contour of it by itself: of two dots one can lie inside)
  for (const k of B.starts) { const x = B.seg[k * 4] + dx; const y = B.seg[k * 4 + 1] + dy; if (windsRound(A, x, y)) return { distance: 0, x, y }; }
  for (const k of A.starts) { const x = A.seg[k * 4]; const y = A.seg[k * 4 + 1]; if (windsRound(B, x - dx, y - dy)) return { distance: 0, x, y }; }
  const d = Math.sqrt(best);
  return d <= gap ? { distance: d, x: bx, y: by } : null;
};

// --- 4. words ------------------------------------------------------------------------------------------------

/**
 * The collisions in one shaped word.
 * @param memory  `collisionMemory(project)`
 * @param word    { text, glyphs: [{ gid, x, y, cluster }] } as `shapeWords` gives it
 * @param {{ gap?: number, own?: boolean, bases?: boolean }} opts  gap: glyphs nearer than this (font units) are listed too; 0: only those that touch
 * @returns {{ a: number, b: number, gids: number[], names: string[], distance: number, x: number, y: number, kind: 'overlap'|'near' }[]}
 *   a, b: which glyphs of the word; x, y: the place in the word's coordinates
 */
export const wordCollisions = (memory, word, { gap = 0, own = false, bases = false } = {}) => {
  const out = []; const gs = word.glyphs; const { shapeOf, isMark, pairs, nameOf } = memory;
  for (let a = 0; a < gs.length; a++) {
    const A = shapeOf(gs[a].gid); if (!A) continue; const ma = isMark(gs[a].gid);
    for (let b = a + 1; b < gs.length; b++) {
      const mb = isMark(gs[b].gid);
      if (!ma && !mb) { if (!bases) continue; } else if (!(ma && mb) && gs[a].cluster === gs[b].cluster && !own) continue;
      const B = shapeOf(gs[b].gid); if (!B) continue;
      const dx = gs[b].x - gs[a].x; const dy = gs[b].y - gs[a].y;
      // (the boxes first, before anything is looked up)
      if (B.box[0] + dx - A.box[2] > gap || A.box[0] - B.box[2] - dx > gap || B.box[1] + dy - A.box[3] > gap || A.box[1] - B.box[3] - dy > gap) continue;
      const key = `${gs[a].gid}|${gs[b].gid}|${Math.round(dx * 4)}|${Math.round(dy * 4)}|${gap}`; let hit = pairs.get(key);
      if (hit === undefined) { hit = shapesMeet(A, B, dx, dy, gap); if (pairs.size > 20000) pairs.clear(); pairs.set(key, hit); }
      if (!hit) continue;
      out.push({ a, b, gids: [gs[a].gid, gs[b].gid], names: [nameOf(gs[a].gid), nameOf(gs[b].gid)], distance: Math.round(hit.distance * 10) / 10, x: Math.round(hit.x + gs[a].x), y: Math.round(hit.y + gs[a].y), kind: hit.distance > 0 ? 'near' : 'overlap' });
    }
  }
  return out;
};

/**
 * The collisions in many shaped words: overlaps first, then by how near; the same two glyphs meeting
 * the same way in many words are listed once, with the first word and how many words have it.
 * @returns {{ text: string, word: number, count: number, a, b, gids, names, distance, x, y, kind }[]}
 */
export const findCollisions = (project, words, opts = {}, memory = collisionMemory(project)) => {
  const seen = new Map(); const out = [];
  words.forEach((w, i) => wordCollisions(memory, w, opts).forEach((c) => {
    const ga = w.glyphs[c.a]; const gb = w.glyphs[c.b]; const key = `${c.gids[0]}|${c.gids[1]}|${Math.round(gb.x - ga.x)}|${Math.round(gb.y - ga.y)}`;
    const had = seen.get(key); if (had) { had.count++; return; }
    const row = { text: w.text, word: i, count: 1, ...c }; seen.set(key, row); out.push(row);
  }));
  return out.sort((p, q) => p.distance - q.distance || p.word - q.word);
};
