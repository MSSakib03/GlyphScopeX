// A font measured from its drawings: the heights its letters really keep, how thick its strokes and its headline are, and the
// pen that would have written them. For starting a font like one that is liked, and for heights that suit when a second
// script joins a first one.
//
// The pen: a flat nib held at one angle writes a stroke as thick as it lies across the nib: thickness = thin + (wide − thin) ·
// |sin(direction − angle)|. The thickness is measured all round the letters (stems.js), and the angle, wide and thin that
// fit best are the pen. Where strokes are even the angle says nothing and is left out.

import { resolveContours } from './project';
import { exactBounds } from './outline';
import { commonStems, thicknessMap } from './stems';
import { headlineBand } from './headline';
import { SCRIPT_BY_ID, mainScriptOf, scriptOf } from './scripts';
import { profileOf } from './scriptProfiles';
import { inOneGo } from './pieces';

const r = Math.round;
const median = (l) => { if (!l.length) return null; const s = l.slice().sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
const FLAT = { x: 'xzvwnmuri', cap: 'HIETXZLNMKF', asc: 'bdhkl', desc: 'pqgjy' };

/** The pen that fits thicknesses measured in many directions: { angle, wide, thin } or null. @param {{ dir: number, w: number }[]} seen  dir: the way the stroke runs, in degrees */
export const penFrom = (seen) => {
  const bins = Array.from({ length: 18 }, () => []); seen.forEach(({ dir, w }) => { bins[Math.floor((((dir % 180) + 180) % 180) / 10) % 18].push(w); });
  const pts = bins.flatMap((b, i) => (b.length >= Math.max(3, seen.length * 0.008) ? [{ dir: i * 10 + 5, w: median(b), n: Math.sqrt(b.length) }] : [])); if (pts.length < 6) return null;
  let best = null;
  for (let a = 0; a < 180; a += 2.5) {
    // least squares of w = thin + k·|sin|
    let n = 0; let sx = 0; let sy = 0; let xx = 0; let xy = 0; pts.forEach((q) => { const x = Math.abs(Math.sin(((q.dir - a) * Math.PI) / 180)); n += q.n; sx += q.n * x; sy += q.n * q.w; xx += q.n * x * x; xy += q.n * x * q.w; });
    const d = n * xx - sx * sx; if (Math.abs(d) < 1e-9) continue; const k = (n * xy - sx * sy) / d; const thin = (sy - k * sx) / n; if (k <= 0 || thin <= 0) continue;
    const err = pts.reduce((s, q) => s + q.n * (q.w - thin - k * Math.abs(Math.sin(((q.dir - a) * Math.PI) / 180))) ** 2, 0); if (!best || err < best.err) best = { angle: a, thin, wide: thin + k, err: err };
  }
  if (!best || best.wide / best.thin < 1.18) return null; // an even stroke: any angle would do
  return { angle: r(best.angle), wide: r(best.wide), thin: r(best.thin) };
};

/**
 * @returns {{ upm, script, xHeight, capHeight, ascender, descender, headline, headThick, body, stem, bar, contrast, pen: { angle, wide, thin }|null, looked: number }}
 *   heights are of the ink (null where the font has no such letters); headline: its top; body: from the baseline to the top of the letters
 *   of the main script; stem, bar: the usual upright and level stroke; contrast: thick against thin
 */
export const measureFont = (p, opts) => inOneGo(measuring(p, opts));
/** The same letter by letter, for `inPieces`. */
export const measuring = function* (p, { most = 40 } = {}) {
  const by = new Map(); p.glyphs.forEach((g, i) => { if (!g.removed) g.unicodes.forEach(cp => by.has(cp) || by.set(cp, i)); });
  const box = (gid) => exactBounds(resolveContours(p, gid)); const of = (chars, side) => median([...chars].flatMap((c) => { const i = by.get(c.codePointAt(0)); const b = i === undefined ? null : box(i); return b ? [r(b[side])] : []; }));
  const script = mainScriptOf(p); const band = headlineBand(p);
  const letters = p.glyphs.flatMap((g, i) => { const cp = g.unicodes.find(c => /\p{L}/u.test(String.fromCodePoint(c))); return !g.removed && cp !== undefined ? [{ i, id: scriptOf(cp) }] : []; }).sort((a, b) => (b.id === script) - (a.id === script)).slice(0, most);
  const seen = []; const tops = []; let looked = 0; const step = Math.max(10, p.upm / 70);
  for (const { i, id } of letters) {
    yield looked; const cs = resolveContours(p, i); const b = exactBounds(cs); if (!b) continue; looked++; if (id === script) tops.push(r(b.yMax));
    thicknessMap(cs, step).rays.forEach((q) => { if (q.w > p.upm * 0.3 || (band && q.y > band.lo - band.thick * 0.6 && q.y < band.hi + band.thick * 0.6)) return; seen.push({ dir: (Math.atan2(q.nx, -q.ny) * 180) / Math.PI, w: q.w }); });
  }
  const stems = commonStems(p, { glyphs: 80 }); const pen = penFrom(seen); const ws = seen.map(q => q.w).sort((a, b) => a - b); const at = (k) => ws[Math.floor(ws.length * k)];
  return {
    upm: p.upm, script, xHeight: of(FLAT.x, 'yMax'), capHeight: of(FLAT.cap, 'yMax'), ascender: of(FLAT.asc, 'yMax'), descender: of(FLAT.desc, 'yMin'),
    headline: band?.hi ?? null, headThick: band?.thick ?? null, body: band?.hi ?? median(tops), stem: stems.x[0]?.w ?? (ws.length ? r(at(0.6)) : null), bar: stems.y.find(q => !band || Math.abs(q.w - band.thick) > p.upm * 0.006)?.w ?? stems.y[0]?.w ?? null,
    contrast: ws.length > 20 ? Math.round((at(0.9) / Math.max(1, at(0.1))) * 10) / 10 : null, pen, looked,
  };
};

/** Heights measured in one font, in the units of another. */
export const inUnits = (m, upm) => { const k = upm / m.upm; const s = (v) => (typeof v === 'number' ? r(v * k) : v); return { ...m, upm, ...Object.fromEntries(['xHeight', 'capHeight', 'ascender', 'descender', 'headline', 'headThick', 'body', 'stem', 'bar'].map(key => [key, s(m[key])])), pen: m.pen && { ...m.pen, wide: s(m.pen.wide), thin: s(m.pen.thin) } }; };

// How high Latin small letters and capitals stand beside the letters of another script, as shares of that script's letter
// height, so that both look one size in a line. Working values, seen in families made for both; to be changed by eye.
const BESIDE = { headline: [0.86, 1.14], rounded: [0.98, 1.34], loop: [0.92, 1.24], joined: [1.05, 1.45], square: [0.86, 1.14], stacked: [0.98, 1.34], syllabic: [0.8, 1.05], boxed: [0.62, 0.84] };
/**
 * Heights for Latin letters beside the main script, or for that script beside Latin.
 * @returns {{ script: string, name: string, from: 'drawn'|'set', body: number, xHeight: number, capHeight: number, now: { xHeight, capHeight }, fits: boolean }|null}  null when the font has one script, or two alphabets of one kind
 */
export const besideLatin = (p, m = null) => {
  const have = new Map(); p.glyphs.forEach((g) => { if (!g.removed) g.unicodes.forEach((cp) => { if (/\p{L}/u.test(String.fromCodePoint(cp))) { const id = scriptOf(cp); have.set(id, (have.get(id) || 0) + 1); } }); });
  const id = [...have].filter(([s, n]) => SCRIPT_BY_ID[s] && s !== 'Latn' && n > 3).sort((a, b) => b[1] - a[1])[0]?.[0]; if (!id || !have.get('Latn')) return null; const share = BESIDE[profileOf(id).family]; if (!share) return null;
  const seen = m && m.script === id ? m : null; const settings = p.design?.settings || {}; const body = seen?.body || settings.headline || (profileOf(id).family === 'boxed' ? r(p.upm * 0.8) : p.os2.sxHeight); if (!body) return null;
  const now = { xHeight: p.os2.sxHeight || 0, capHeight: p.os2.sCapHeight || 0 }; const xHeight = r(body * share[0]); const capHeight = r(body * share[1]);
  return { script: id, name: SCRIPT_BY_ID[id].name, from: seen?.body ? 'drawn' : 'set', body, xHeight, capHeight, now, fits: Math.abs(xHeight - now.xHeight) <= p.upm * 0.02 && Math.abs(capHeight - now.capHeight) <= p.upm * 0.03 };
};
