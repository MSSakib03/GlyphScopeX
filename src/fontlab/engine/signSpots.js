// Where the reph, the ra-phala and the chandrabindu go in Bangla, from the ink of what they meet. Unlike a dot or an
// accent the ra-phala is a stroke of its letter and runs into the foot of its stem; the reph stands over the
// right end of the letter, and after the arch of ী and ৗ; the chandrabindu stands over the arch of ি.

import { exactBounds } from './outline';
import { inkSpans, outerStems, perOutline, strokeWeight } from './stems';
import { resolveContours } from './project';
import { headlineBand } from './headline';
import { leanOf } from './anchors';
import { setMeta } from './source';

const r = Math.round;
/** Scripts with these places: which of them, by the first character of the block. */
export const SPOTS = { Beng: { block: 0x0980, reph: 'above', phala: 'below', high: 'above' }, Deva: { block: 0x0900, phala: 'below' }, Gujr: { block: 0x0A80, phala: 'below' } };
export const SPOT_NAMES = { reph: 'reph', phala: 'ra-phala', high: 'chandrabindu after ি', foot: 'ogonek', touch: 'cedilla', horn: 'horn' };
const RAS = { Beng: [0x09B0, 0x09F0], Deva: [0x0930], Gujr: [0x0AB0] };
const byCode = (p, cp) => p.glyphs.findIndex(g => !g.removed && g.unicodes.includes(cp));
const byName = (p, name) => p.glyphs.findIndex(g => !g.removed && g.name === name);

/** The glyphs of a script that go in each of these places, by name: { reph, phala, high }. Only marks: a form with a width of its own stands beside. */
export const spotMarks = (p, id) => {
  const own = SPOTS[id]; const out = { reph: [], phala: [], high: [] }; if (!own) return out;
  const ras = RAS[id].map(cp => p.glyphs[byCode(p, cp)]?.name).filter(Boolean); const add = (spot, name) => { const g = p.glyphs[byName(p, name)]; if (own[spot] && g && !g.advance && !out[spot].includes(name)) out[spot].push(name); };
  (p.rules || []).forEach((x) => { if (x.kind !== 'sub' || x.input?.length !== 2) return; if (x.feature === 'rphf' && ras.includes(x.input[0])) add('reph', x.output); if (x.feature === 'blwf' && ras.includes(x.input[1])) add('phala', x.output); });
  ras.forEach((n) => { add('reph', `${n}.reph`); add('phala', `${n}.below`); });
  const moon = p.glyphs[byCode(p, own.block + 1)]; if (moon) add('high', `${moon.name}.high`);
  return out;
};

/** A letter without the dot that hangs under it (ড়, র). */
const withoutDot = (contours) => {
  const all = exactBounds(contours); if (!all || contours.length < 2) return contours; const [w, h] = [all.xMax - all.xMin, all.yMax - all.yMin];
  const boxes = contours.map(c => exactBounds([c])); const small = boxes.map(b => b && b.xMax - b.xMin < w * 0.4 && b.yMax - b.yMin < h * 0.3); if (!small.includes(false)) return contours;
  const foot = Math.min(...boxes.filter((b, i) => b && !small[i]).map(b => b.yMin)); const left = contours.filter((_, i) => !small[i] || boxes[i].yMin >= foot - h * 0.02); return left;
};
/** The foot a ra-phala grows from: the bottom of the letter's last upright stroke, or the lowest ink of a bowl or a leg. */
const footOf = perOutline((contours) => {
  const cs = withoutDot(contours); const b = exactBounds(cs); const h = b.yMax - b.yMin; const stroke = Math.max(4, strokeWeight(cs)); const low = (x) => inkSpans(cs, 'y', x)[0]?.[0];
  const stem = outerStems(cs).right; const mid = stem && (stem[0] + stem[1]) / 2; const at = stem && low(mid); if (stem && at !== undefined && at < b.yMin + h * 0.2) {
    // (the right side of a bowl rises from its foot to the right; a stem stands on it)
    const [w, l] = [stem[1] - stem[0], low(stem[0] + (stem[1] - stem[0]) * 0.2)]; return { x: mid, y: at, stroke: w, stem: (low(stem[1] - w * 0.2) ?? Infinity) - (l ?? at) < w * 0.5 };
  }
  const row = inkSpans(cs, 'x', b.yMin + Math.min(stroke * 0.6, h * 0.1)); const last = row[row.length - 1] || [b.xMin, b.xMax]; const wide = last[1] - last[0]; const x = wide < stroke * 2.4 ? (last[0] + last[1]) / 2 : last[1] - stroke * 0.8;
  const [from, to] = inkSpans(cs, 'y', x)[0] || [b.yMin, b.yMin]; return { x, y: from, stroke, stem: wide < stroke * 2.4 && to - from > h * 0.4 }; // (क, फ: the stem in the middle)
});
/** The lowest ink of a letter without such a stem: the middle of its bowl's foot, where a stroke can hang, or the dot under it (`dot`). */
const lowestOf = perOutline((cs) => {
  const b = exactBounds(cs); const h = b.yMax - b.yMin; const row = inkSpans(cs, 'x', b.yMin + Math.min(strokeWeight(cs) * 0.3, h * 0.05)); const [from, to] = row.reduce((a, s) => (s[1] - s[0] > a[1] - a[0] ? s : a), row[0] || [b.xMin, b.xMax]);
  return { x: (from + to) / 2, y: b.yMin, dot: withoutDot(cs).length < cs.length };
});
/** Where a mark is highest: the tip of a caret, the upper end of a slanting stroke. */
const tipOf = perOutline((contours) => { const b = exactBounds(contours); const row = inkSpans(contours, 'x', b.yMax - (b.yMax - b.yMin) * 0.06)[0] || [b.xMin, b.xMax]; return [(row[0] + row[1]) / 2, b.yMax]; });
/** Where a mark is held: a ra-phala by the top of its right-hand stroke, a reph by its lower end, a chandrabindu by the middle of its foot. */
const holds = perOutline(() => new Map());
export const holdOf = (spot, contours) => { const had = holds(contours); if (!had.has(spot)) had.set(spot, holdIn(spot, contours)); return had.get(spot).slice(); };
const holdIn = (spot, contours) => {
  const b = exactBounds(contours); const h = b.yMax - b.yMin;
  if (spot === 'phala') { const x = b.xMax - Math.min(strokeWeight(contours), b.xMax - b.xMin) / 2; const col = inkSpans(contours, 'y', x); return [r(x), r(col[col.length - 1]?.[1] ?? b.yMax)]; }
  if (spot === 'reph') { const row = inkSpans(contours, 'x', b.yMin + h * 0.15)[0] || [b.xMin, b.xMax]; return [r((row[0] + row[1]) / 2), r(b.yMin)]; }
  return [r((b.xMin + b.xMax) / 2), r(b.yMin)];
};
const topsOf = perOutline(() => new Map());
/** The highest ink between two x, or -Infinity: looked at every few units, once for each outline. */
const topBetween = (contours, from, to) => {
  const seen = topsOf(contours); const step = 12; let top = -Infinity;
  const at = (x) => { if (!seen.has(x)) seen.set(x, inkSpans(contours, 'y', x).reduce((n, [, y]) => Math.max(n, y), -Infinity)); return seen.get(x); };
  for (let x = Math.ceil(from / step) * step; x <= to; x += step) top = Math.max(top, at(x));
  return top === -Infinity ? at(r((from + to) / 2)) : top;
};
/** Where a letter takes such a mark. `mark`: the mark's outline; `leans`: the ra-phala is a stroke that leans against the stem (Devanagari), not one that goes on from its foot; under a bowl it hangs; `arch`: the ি before the letter, { contours, advance }. */
export const seatOf = (spot, contours, { gap, mark, arch = null, leans = false, upm }) => {
  const b = exactBounds(contours); const m = mark?.length ? exactBounds(mark) : null;
  if (spot === 'phala') {
    const f = footOf(contours); const lap = 0.7 * Math.min(f.stroke, m ? strokeWeight(mark) || f.stroke : f.stroke); if (!leans || !m) return [r(f.x), r(f.y + lap)];
    const hold = holdOf('phala', mark); if (f.stem) return [r(f.x), r(f.y + 0.85 * (hold[1] - m.yMin))];
    const low = lowestOf(contours); const tip = tipOf(mark); return [r(low.x + hold[0] - tip[0]), r(low.y + (low.dot ? -gap : lap) + hold[1] - tip[1])];
  }
  if (spot === 'reph') {
    const stem = outerStems(contours).right; const x = stem ? (stem[0] + stem[1]) / 2 : b.xMax - Math.min(0.2 * (b.xMax - b.xMin), 0.12 * upm); const hold = m ? holdOf('reph', mark)[0] : 0;
    const top = topBetween(contours, x + (m ? Math.max(m.xMin - hold, -0.05 * upm) : 0), Math.min(b.xMax, x + (m ? Math.min((m.xMax - hold) / 2, 0.1 * upm) : 0))); return [r(x), r((Number.isFinite(top) ? top : b.yMax) + gap)];
  }
  const x = (b.xMin + b.xMax) / 2; const half = m ? (m.xMax - m.xMin) / 2 : 0.08 * upm; const over = arch?.contours?.length ? topBetween(arch.contours, x - half + arch.advance, x + half + arch.advance) : -Infinity;
  return [r(x), r(Math.max(b.yMax, over) + gap)];
};
/** The ি of a script as it stands before a letter. */
export const archBefore = (p, id) => { const gid = SPOTS[id] ? byCode(p, SPOTS[id].block + 0x3F) : -1; return gid < 0 ? null : { contours: resolveContours(p, gid), advance: p.glyphs[gid].advance }; };

const part = (glyph, dx = 0, dy = 0) => ({ glyph, a: 1, b: 0, c: 0, d: 1, dx, dy });
/** How far a reph is moved to stand on the line of the letters' tops, clear of the arch of the sign it follows. */
const afterArch = (p, sign, reph) => {
  const gap = p.upm * 0.02; const b = exactBounds(reph); const s = exactBounds(sign); if (!b || !s) return [0, 0];
  const band = headlineBand(p); const dy = r((band ? band.hi : p.os2?.sCapHeight || p.upm * 0.62) + gap - b.yMin); let dx = -Infinity;
  for (let k = 0; k <= 12; k++) {
    const y = b.yMin + ((b.yMax - b.yMin) * (k + 0.5)) / 13; const own = inkSpans(reph, 'x', y)[0]; if (!own) continue;
    const row = inkSpans(sign, 'x', y + dy); if (row.length) dx = Math.max(dx, row[row.length - 1][1] - own[0]);
  }
  const low = (band ? band.lo : dy + b.yMin) * 0.6; const foot = inkSpans(sign, 'x', low); const stem = foot[foot.length - 1]; const hold = holdOf('reph', reph)[0] - leanOf(p) * (b.yMin + dy - low); // (over the stem along its lean)
  return [r(Math.max(Number.isFinite(dx) ? dx + gap : -Infinity, (stem ? (stem[0] + stem[1]) / 2 : s.xMax) - hold)), dy];
};

/**
 * The glyphs these places need in a Bangla font, with their rules: a chandrabindu for after ি, and ী and ৗ with the reph after
 * their arch. They are made of the drawn signs and follow them; one moved or drawn by hand stays.
 * @param {{ add?: boolean, letters: string[], there?: () => { name: string, p: object }[] }} o  `add`: make those that are missing; `letters`: names a sign can follow; `there`: the project as each other master draws it
 */
export const signForms = (p, { add = true, letters, there = () => [], make, setThere }) => {
  const { block } = SPOTS.Beng; const at = (o) => byCode(p, block + o); const [moon, i, ii, au] = [at(0x01), at(0x3F), at(0x40), at(0x57)]; const { reph, phala } = spotMarks(p, 'Beng'); let q = p; const rules = [...(p.rules || [])]; let changed = false;
  const named = (name, advance, components) => { const had = byName(q, name); if (had >= 0 || !add) return had; const made = make(q, { name, advance, components }); q = made.project; return made.gid; };
  if (moon >= 0 && i >= 0) {
    const from = p.glyphs[moon].name; const gid = named(`${from}.high`, 0, [part(moon)]);
    if (gid >= 0) {
      const output = q.glyphs[gid].name; const sign = p.glyphs[i].name; const own = (x) => x.kind === 'ctx' && x.output === output && x.input?.[0]?.[0] === from && x.backtrack?.[0]?.[0] === sign; const old = rules.filter(own);
      const want = [[[sign], letters], ...(reph.length + phala.length ? [[[sign], letters, [...reph, ...phala]]] : [])].map(backtrack => ({ kind: 'ctx', feature: 'abvs', backtrack, input: [[from]], lookahead: [], output }));
      if ((old.length || add) && JSON.stringify(old.map(x => x.backtrack)) !== JSON.stringify(want.map(x => x.backtrack))) { const rest = rules.filter(x => !own(x)); rules.length = 0; rules.push(...rest, ...want); changed = true; }
    }
  }
  if (reph.length) [ii, au].filter(s => s >= 0).forEach((s) => {
    const sign = p.glyphs[s]; const hook = byName(p, reph[0]); const gid = named(`${sign.name}.reph`, sign.advance, [part(s), part(hook)]); if (gid < 0) return;
    const output = q.glyphs[gid].name;
    if (add) reph.forEach((n) => { if (rules.some(x => x.kind === 'sub' && x.input?.join(' ') === `${n} ${sign.name}`)) return; rules.push({ kind: 'sub', feature: 'psts', input: [n, sign.name], output }); changed = true; });
    const g = q.glyphs[gid]; const [a, b] = g.components || []; const same = (x, t) => x && x.glyph === t && x.a === 1 && x.d === 1 && !x.b && !x.c;
    const led = g.meta?.designed; const [[ax, ay], [bx, by]] = led?.parts?.length === 2 ? led.parts : [[0, 0], [0, 0]]; // (what designs moved the parts by is nobody's hand: designs.js)
    if (g.contours?.length || g.components?.length !== 2 || !same(a, s) || !same(b, hook) || a.dx !== ax || a.dy !== ay || (g.meta?.madeAs !== undefined && g.meta.madeAs !== `${b.dx - bx} ${b.dy - by}`)) return; // by hand
    const [dx, dy] = afterArch(p, resolveContours(p, s), resolveContours(p, hook));
    if (led || b.dx !== dx || b.dy !== dy || g.advance !== sign.advance || g.meta?.madeAs === undefined) { q = { ...q, glyphs: q.glyphs.map((x, k) => (k === gid ? { ...x, components: [part(s), part(hook, dx, dy)], advance: sign.advance, edited: true } : x)) }; q = setMeta(q, [gid], { madeAs: `${dx} ${dy}`, designed: undefined }); }
    there().forEach(({ name, p: mp }) => {
      if (![s, hook].some(k => p.glyphs[k].meta?.masters?.[name])) return;
      const [x, y] = afterArch(mp, resolveContours(mp, s), resolveContours(mp, hook)); const { advance } = mp.glyphs[s]; const had = q.glyphs[gid].meta?.masters?.[name]; if (had && had.advance === advance && had.parts?.[1]?.dx === x && had.parts[1].dy === y) return;
      q = setThere(q, gid, name, { contours: [], advance, parts: [{ dx: 0, dy: 0 }, { dx: x, dy: y }] });
    });
  });
  return changed ? { ...q, rules } : q;
};
/** The signs whose drawing these places go by, besides the marks themselves. */
export const spotSigns = (p) => new Set([0x3F, 0x40, 0x57].map(o => p.glyphs[byCode(p, SPOTS.Beng.block + o)]?.name).filter(Boolean));
