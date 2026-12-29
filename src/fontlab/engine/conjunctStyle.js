// How the conjuncts of a font are written, all at once or one: one letter above the other, side by side, the first one
// halved, or as separate letters with the joining sign (hasanta, virama) to be seen. A conjunct shown with its sign keeps its
// glyph and its drawing; only the rule that puts it in the place of the letters is laid aside, and comes back with any other style.

import { buildConjunct, lettersOf, oneStem, presetFor } from './conjunctBuilder';
import { toolOnDrawings } from './headStyle';
import { setMeta } from './source';

export const CONJUNCT_STYLES = [
  { id: 'usual', name: 'As each is usually written', about: 'Stacked, one stem for both, or side by side, by the letters' },
  { id: 'stack', name: 'One above the other', about: 'The second letter small under the first' },
  { id: 'shared', name: 'One stem for both', about: 'Two letters that end in an upright stand on the same one; the others as usual' },
  { id: 'side', name: 'Side by side', about: 'Both letters whole, close together' },
  { id: 'half', name: 'Half first letter', about: 'The first letter loses its last stroke' },
  { id: 'visible', name: 'With the sign to be seen', about: 'Separate letters with the joining sign, as in schoolbooks' },
];
const FIXED = new Set(['reph', 'below', 'after']); // reph, ra and ya have one place each: no style moves them

/** The conjuncts a style can change, and those it leaves: { can: gid[], hand: gid[] } (hand: drawn by hand, or its parts were placed by hand). */
export const styledConjuncts = (p, style = 'usual') => {
  const can = []; const hand = [];
  p.glyphs.forEach((g, i) => {
    const c = g.meta?.conjunct; if (g.removed || !c?.text || lettersOf(c.text).length < 2) return; const fixed = FIXED.has(presetFor(c.text));
    if (style === 'visible') { if (!fixed) can.push(i); return; }
    if (fixed) { if (c.aside) can.push(i); return; }
    if ((c.live === false || c.auto === false) && !c.aside) hand.push(i); else can.push(i);
  }); return { can, hand };
};
/** For one shown with its sign: joined again in the arrangement it had. */
export const AS_BEFORE = 'before';
/** The arrangement a style gives a conjunct. */
export const presetIn = (text, style) => (style === 'usual' ? presetFor(text) : style === 'shared' ? oneStem(text) || presetFor(text) : style);
/** The rules that put a conjunct in the place of its letters. */
const rulesOf = (p, name) => (p.rules || []).filter(x => x.kind === 'sub' && x.output === name);
/** Why a conjunct can't be shown with its sign: 'none' (it is not in the font, or not by a rule made here), 'fixed' (a reph or a small ra or ya, which have one place each), or null when it can. */
export const whyNoSign = (p, gid) => {
  const g = p.glyphs[gid]; const c = g?.meta?.conjunct; if (c?.aside) return null; if (!g || g.removed || !c?.text || !rulesOf(p, g.name).length) return 'none'; return lettersOf(c.text).length < 2 || FIXED.has(presetFor(c.text)) ? 'fixed' : null;
};
/** Whether a conjunct is shown with its sign now. */
export const showsSign = (g) => !!g?.meta?.conjunct?.aside;

/**
 * Write conjuncts in a style.
 * @param {string} style  one of CONJUNCT_STYLES, or AS_BEFORE  @param {number[]|null} gids  only these (null: every one the style can change)
 * @returns {{ project, changed: number, left: number }}  left: drawn or placed by hand, and not touched
 */
export const setConjunctStyle = (p, style, gids = null) => toolOnDrawings(p, (d) => {
  const { can, hand } = styledConjuncts(d, style); const only = gids && new Set(gids); let q = d; let changed = 0;
  can.filter(i => !only || only.has(i)).forEach((gid) => {
    const c = q.glyphs[gid].meta.conjunct; const name = q.glyphs[gid].name;
    if (style === 'visible') {
      if (c.aside) return; const rules = rulesOf(q, name); if (!rules.length) return;
      q = setMeta({ ...q, rules: q.rules.filter(x => !rules.includes(x)) }, [gid], { conjunct: { ...c, aside: rules } }); changed++; return;
    }
    const { aside, ...rest } = c; let to = rest;
    if (aside) q = { ...q, rules: [...(q.rules || []), ...aside.filter(x => !(q.rules || []).some(y => y.kind === 'sub' && y.output === x.output && String(y.input) === String(x.input)))] };
    const free = c.live !== false && c.auto !== false && !FIXED.has(presetFor(c.text)); const preset = style === AS_BEFORE ? c.preset : presetIn(c.text, style);
    if (free && c.preset !== preset) to = { ...rest, auto: true, preset }; else if (!aside) return;
    q = free ? buildConjunct(q, gid, to) : setMeta(q, [gid], { conjunct: to }); changed++;
  });
  return { project: q, changed, left: only ? 0 : hand.length };
});
/** The style most of the conjuncts have now, or null when they are mixed. */
export const conjunctStyleNow = (p) => {
  const { can } = styledConjuncts(p, 'usual'); if (!can.length) return null; const all = can.map(i => p.glyphs[i].meta.conjunct); if (all.every(c => c.aside)) return 'visible'; if (all.some(c => c.aside)) return null;
  if (all.every(c => c.preset === presetFor(c.text))) return 'usual'; if (all.every(c => c.preset === presetIn(c.text, 'shared'))) return 'shared'; const one = all[0].preset; return all.every(c => c.preset === one) && CONJUNCT_STYLES.some(s => s.id === one) ? one : null;
};
