// Fixes that add, drop or turn the points of an outline, in every master of a letter at once: done in the main master
// alone, the letter would have other points there than in the Bold, and would no longer vary between the two.

import { glyphMasterStatus, mastersOf, sameShape, setMasterGlyph } from './masters';
import { samePoints } from './matchmaker';
import { fixOutline } from './outlineChecks';
import { explicitImplied } from '../editorOps';
import { ptAt, toSegments } from './contourOps';
import { reverseContour, wrongToTurn } from './outline';
import { distanceTo } from './carry';
import { setOutline } from './edits';
import { keepLinks } from './conjunctBuilder';
import { onDrawings } from './headStyle';
import { plainContours } from './layerRuns';
import { formOf, livePieces } from './live';
import { setMeta } from './source';

const FAR = 0.002; // of the em: so far an outline may move when points go
const lined = (cs) => cs.map(c => toSegments(c).flatMap(s => (s.kind === 'line' ? [s.P[0]] : Array.from({ length: 24 }, (_, k) => ({ ...ptAt(s, k / 24), on: true })))));
const looksAs = (a, b, upm) => { const [x, y] = [lined(a), lined(b)]; return [[x, y], [y, x]].every(([m, n]) => { const far = distanceTo(n); return m.every(c => c.every(q => far(q) <= upm * FAR)); }); };

/**
 * One kind of outline problem fixed in a drawing and in those that have the same points.
 * @returns {{ contours, others }|null}  null when the others would look different without the points that go, or nothing changes
 */
const fixAcross = (contours, others, kind, upm) => {
  const made = fixOutline(contours, kind); if (made === contours) return null; if (sameShape(made, contours)) return { contours: made, others }; // (only moved: the other masters keep their places)
  const all = contours.map((c, ci) => explicitImplied(c).map((q, i) => ({ ...q, from: [ci, i] }))); const theirs = others.map(o => o.map(explicitImplied));
  for (const keep of kind === 'straight' || kind === 'kink' ? [false, true] : [false]) { // (keep: with every point that may be left out, as those can stand elsewhere in the others)
    const next = fixOutline(all, kind, { keep }); const want = next.map(c => c.map((q) => { const { from: _, ...rest } = q; return rest; })); const known = next.every(c => c.length && c.every(q => q.from));
    const stays = new Set(next.map(c => c[0]?.from?.[0])); const gone = known ? contours.flatMap((_, ci) => (stays.has(ci) ? [] : [ci])) : [];
    const there = others.map((o, k) => {
      const cs = known ? next.map(c => c.map(q => theirs[k][q.from[0]][q.from[1]])) : samePoints(contours, want, o);
      return cs && sameShape(cs, want) && !fixOutline(gone.map(ci => o[ci]), 'tiny').length && looksAs(cs, o.filter((_, ci) => !gone.includes(ci)), upm) ? cs : null;
    });
    if (there.every(Boolean)) return { contours: want, others: there };
  }
  return null;
};

/** The strokes and shapes of a letter known by the outlines they have now: each can go on being changed, and is then drawn anew. Undefined when the shapes are not the same ones. */
const stillLive = (g, contours) => {
  if (!g.meta?.live?.length || contours.length !== g.contours.length) return undefined;
  const now = new Map(livePieces(g).map(({ item, idx, dx, dy }) => [item, idx.map((i) => { const [form, x, y] = formOf(contours[i]); return [form, x - dx, y - dy]; })]));
  return g.meta.live.map(item => (now.has(item) ? { ...item, at: now.get(item) } : item));
};
/** `across(contours, the same letter in the masters that fit it, gid)` → { contours, others } or null, for each of these glyphs. */
const inEachMaster = (p, gids, across) => {
  const names = mastersOf(p).masters.map(m => m.name);
  return gids.reduce((q, gid) => {
    const g = p.glyphs[gid]; if (!g || g.removed || g.components?.length || !g.contours.length) return q;
    const fits = names.length ? glyphMasterStatus(p, gid) : {}; const own = names.filter(n => fits[n] === 'same');
    const res = across(g.contours, own.map(n => g.meta.masters[n].contours), gid); if (!res) return q; const live = stillLive(g, res.contours);
    return own.reduce((out, n, k) => { const was = g.meta.masters[n]; return res.others[k] === was.contours ? out : setMasterGlyph(out, gid, n, { contours: res.others[k], advance: was.advance }); }, setMeta(setOutline(q, gid, { contours: res.contours }), [gid], live ? { live } : {}));
  }, p);
};

/** (conjuncts go on following their letters: each shape stays as it was) */
const linked = (p, q, gids) => keepLinks(p, q, gids.filter(i => q.glyphs[i] !== p.glyphs[i]), { tidy: true });

/** Fix one kind of outline problem in these glyphs (under a headline style: in the drawing it is made from); a letter that would stop varying stays as it is. */
export const fixInMasters = (p, gids, kind) => onDrawings(p, d => linked(d, inEachMaster(d, gids, (cs, others) => fixAcross(cs, others, kind, p.upm)), gids));

const turned = (cs, wrong) => cs.map((c, i) => (wrong.has(i) ? reverseContour(c) : c));
/** The contours of a glyph that run the wrong way round and can be turned (a shape that is cut out of it stands in it like a hole, and is none). `holes`: see wrongToTurn. */
export const wrongWay = (g, contours = g.contours, holes = true) => { const n = plainContours(g); return wrongToTurn(n < g.contours.length ? contours.slice(0, n) : contours, { holes }); };
/** Whether a shape inside another can be a hole that was drawn the wrong way: not in a letter of an opened font, which is as its maker meant it until it is changed here. */
export const holesIn = (p, g) => !(p.opened && !g.edited);
/** Turn the contours that run the wrong way round. `shown`: the master that is looked at, when it is not the main one; `asked`: for these glyphs by name, so also holes in a letter that came with the font. */
export const turnInMasters = (all, gids, { shown = null, asked = false } = {}) => onDrawings(all, (p) => {
  const alone = shown ? gids.filter(i => glyphMasterStatus(p, i)[shown] === 'differs') : []; // (drawn with other points there: the others have nothing to do with it)
  const there = alone.reduce((q, i) => { const m = p.glyphs[i].meta.masters[shown]; const wrong = new Set(wrongWay(p.glyphs[i], m.contours, asked || holesIn(p, p.glyphs[i]))); return wrong.size ? setMasterGlyph(q, i, shown, { contours: turned(m.contours, wrong), advance: m.advance }) : q; }, p);
  return linked(p, inEachMaster(there, gids.filter(i => !alone.includes(i)), (cs, others, gid) => {
    const wrong = new Set(wrongWay(p.glyphs[gid], (shown && p.glyphs[gid].meta?.masters?.[shown]?.contours) || cs, asked || holesIn(p, p.glyphs[gid]))); return wrong.size ? { contours: turned(cs, wrong), others: others.map(l => turned(l, wrong)) } : null;
  }), gids);
});
