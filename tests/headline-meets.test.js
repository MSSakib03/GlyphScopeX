// The headline of Bangla letters written with the reed pen: it runs on from letter to letter without a slit, whatever hangs under it.
import { beforeAll, describe, expect, it } from 'vitest';
import * as opentype from 'opentype.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { brushById } from '../src/fontlab/engine/brushes.js';
import { drawPiece, strokePiece } from '../src/fontlab/engine/live.js';
import { createFont, METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';
import { setOutline, setSpacing } from '../src/fontlab/engine/edits.js';
import { setSource, sourceOf } from '../src/fontlab/engine/source.js';
import { inkSpans } from '../src/fontlab/engine/stems.js';
import { autoSides } from '../src/fontlab/engine/autoSides.js';
import { closeHeadlines, openHeadlines, proposeSides, sidesSaid, sidesState, withProposedSides } from '../src/fontlab/engine/sidesAfterStroke.js';

const poly = (pts, n = 10, wob = 0) => { const o = []; for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < n; k++) { const t = k / n; o.push([pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t + wob * Math.sin((i * n + k) * 1.3), pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t + wob * Math.cos((i * n + k) * 1.7)]); } o.push(pts.at(-1)); return o; };
// as a hand wrote them over the pale letters (font units)
const WROTE = {
  ব: [poly([[-20, 495], [450, 497]], 24, 2), poly([[345, 490], [345, 5]], 20, 2), poly([[335, 385], [70, 240], [335, 60]], 14, 1)],
  ক: [poly([[-20, 495], [600, 497]], 26, 2), poly([[320, 490], [320, 5]], 20, 2), poly([[310, 385], [60, 240], [310, 60]], 14, 1), poly([[325, 330], [430, 380], [520, 300], [500, 190], [430, 180]], 8)],
  ত: [poly([[-20, 495], [520, 497]], 24, 2), poly([[230, 200], [300, 240], [270, 310], [180, 300], [110, 180], [220, 50], [380, 90], [440, 250], [400, 400]], 6)],
  ন: [poly([[-20, 495], [480, 497]], 24, 2), poly([[375, 490], [375, 5]], 20, 2), poly([[365, 250], [250, 330], [140, 290], [110, 200], [180, 160], [220, 220]], 8)],
  ম: [poly([[-20, 495], [520, 497]], 24, 2), poly([[410, 490], [410, 5]], 20, 2), poly([[110, 480], [120, 250]], 12, 1), poly([[120, 260], [70, 190], [130, 130], [190, 190], [400, 230]], 8)],
  // the hook of ক and the foot of আ run out past the end of the headline
  আ: [poly([[-20, 495], [640, 497]], 26, 2), poly([[330, 490], [330, 5]], 20, 2), poly([[300, 250], [180, 330], [90, 230], [150, 120], [300, 60], [420, 20], [560, -40], [690, -60]], 8), poly([[600, 490], [600, 5]], 20, 2)],
  ই: [poly([[10, 495], [470, 497]], 24, 2), poly([[240, 490], [120, 380], [330, 300], [130, 160], [400, 60], [500, 160]], 8)],
};
WROTE['ক'] = WROTE['ক'].map((l, i) => (i === 3 ? poly([[325, 330], [470, 380], [620, 300], [640, 190], [560, 150]], 8) : l));
describe('the headline runs on', () => {
  it('Problems says where the headline is broken, and mends it', () => { const p = all('bangla-reed', ['ব', 'ত', 'ন']); const zero = ['ব', 'ত', 'ন'].reduce((q, ch) => setSpacing(q, at(q, ch), { lsb: 0, rsb: 0 }), p); expect(openHeadlines(zero).map(x => x.gid).sort()).toEqual(['ব', 'ত', 'ন'].map(ch => at(p, ch)).sort()); const q = closeHeadlines(zero, openHeadlines(zero).map(x => x.gid)); expect(openHeadlines(q)).toEqual([]); expect(slit(q, 'ত', 'ন')).toBeLessThanOrEqual(0); });
  it('the key for spacing keeps the headline whole', () => { const p = all('bangla-reed', ['ব', 'ত', 'ন']); const q = autoSides(p, ['ত', 'ন'].map(ch => at(p, ch))).project; expect(slit(q, 'ত', 'ন')).toBeLessThanOrEqual(0); });
  let font; const at = (p, ch) => p.glyphs.findIndex(g => g.unicodes.includes(ch.codePointAt(0)));
  const write = (p, ch, lines, brush = 'bangla-reed') => { const i = at(p, ch); return setOutline(p, i, { contours: lines.flatMap(l => drawPiece(p, strokePiece({ line: l.map(([x, y], k) => ({ x, y, t: k * 8 })), size: 80, brush: brushById(brush) }))) }); };
  beforeAll(async () => { await loadPathOps(); font = await createFont({ family: 'B', cps: [...'বকতনমআইগ'].map(c => c.codePointAt(0)), opentype, metrics: METRIC_PRESETS.bangla }); font = setSource(font, { settings: { ...sourceOf(font).settings, headline: 520 } }); });
  /** How wide the white is between two letters set side by side, at the heights where both have their bar: [widest, how many heights]. */
  const slit = (p, a, b) => { const A = p.glyphs[at(p, a)]; const B = p.glyphs[at(p, b)]; let wide = -Infinity; for (let y = 480; y <= 525; y += 3) { const l = inkSpans(A.contours, 'x', y).at(-1); const r = inkSpans(B.contours, 'x', y)[0]; if (l && r) wide = Math.max(wide, r[0] + A.advance - l[1]); } return wide; };
  const all = (brush, only = Object.keys(WROTE)) => only.reduce((p, ch) => { const q = write(p, ch, WROTE[ch], brush); return withProposedSides(q, [at(q, ch)]).project; }, font);
  it('no white between any two letters written with the reed pen, in the order they are drawn', () => {
    const p = all('bangla-reed'); const open = []; Object.keys(WROTE).forEach(a => Object.keys(WROTE).forEach((b) => { const w = slit(p, a, b); if (!(w <= 0)) open.push(`${a}${b} ${w.toFixed(0)}`); })); expect(open).toEqual([]);
    // …and they overlap by no more than the slant of the pen, twice
    Object.keys(WROTE).forEach((ch) => { const s = sidesState(p, at(p, ch)); expect(s.negative, `${ch} ${s.lsb} ${s.rsb}`).toBe(false); expect(s.note).toBe(''); });
  });
  it('a square nib or a round one does as well', () => { ['round-pen', 'broad'].filter(id => brushById(id)?.id === id).forEach((id) => { const p = all(id, ['ব', 'ত', 'ন']); [['ব', 'ত'], ['ত', 'ন'], ['ন', 'ব']].forEach(([a, b]) => expect(slit(p, a, b), `${id} ${a}${b}`).toBeLessThanOrEqual(0)); }); });
  it('গ, open at the left, keeps its white there; a headline that stops in between is said', () => {
    let p = all('bangla-reed', ['ব']); p = write(p, 'গ', [poly([[330, 495], [560, 497]], 12, 1), poly([[470, 490], [470, 5]], 20, 1), poly([[60, 420], [260, 380], [250, 200], [120, 160]], 8)]); const got = proposeSides(p, at(p, 'গ')); expect(got.why.left).not.toBe('headline'); expect(got.lsb).toBeGreaterThan(0); expect(got.why.right).toBe('headline');
    const short = write(p, 'ত', [poly([[-20, 495], [360, 497]], 20, 1), ...WROTE['ত'].slice(1).map(l => l.map(([x, y]) => [x + 60, y]))]); const q = proposeSides(short, at(short, 'ত')); expect(q.unsure).toEqual(['right']); expect(sidesSaid(short, at(short, 'ত'), q)).toMatch(/headline stops short of the right side/); const set = withProposedSides(short, [at(short, 'ত')]).project; expect(sidesState(set, at(set, 'ত')).note).toMatch(/headline/);
  });
});
