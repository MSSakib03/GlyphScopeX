// What goes in a downloaded font, and what to say before it does (the Export dialog and the family ZIP).

import { openProject, familyName } from '../fontlab/engine/project';
import { clearGlyphs } from '../fontlab/engine/edits';
import { formsWaiting } from '../fontlab/engine/conjuncts';
import { needsDrawing } from '../fontlab/engine/drawn';
import { hasContexts } from '../fontlab/engine/contextKern';
import { blankDots } from '../fontlab/engine/rules';
import { stillBegun } from '../fontlab/engine/counts';
import { breather } from '../fontlab/engine/pieces';
import { sameOutline } from './commands';

/** Characters the font has a glyph for and no drawing: text set in it would show a gap there. */
export const undrawnChars = (p) => p.glyphs.flatMap((g, i) => (i && g.unicodes.length && needsDrawing(g, p) ? [i] : []));
/**
 * Glyphs without a character and without a drawing: the places kept for conjuncts, forms and ligatures nobody
 * drew yet. No rule puts one in the text (rules.js), so in a file they would only be empty weight.
 */
export const emptySlots = (p) => p.glyphs.flatMap((g, i) => (i && !g.unicodes.length && needsDrawing(g, p) ? [i] : []));
/** The font without the characters nobody drew, so that apps take them from another font, and without the empty places. */
export const withoutUndrawn = (p) => {
  const dots = blankDots(p); const gone = [...undrawnChars(p), ...emptySlots(p)].filter(i => !dots.has(p.glyphs[i].name)); const q = gone.length ? clearGlyphs(p, gone) : p;
  // (ড় typed as ড and its dot: the dot stays as a blank of no width, else the drawn letter would not come)
  return dots.size ? { ...q, glyphs: q.glyphs.map(g => (dots.has(g.name) && g.advance ? { ...g, advance: 0 } : g)) } : q;
};
/** The font without the empty places only: the characters without a drawing stay, as blank spaces. */
export const withoutEmptySlots = (p) => { const gone = emptySlots(p); return gone.length ? clearGlyphs(p, gone) : p; };

const FORM_NAMES = { reph: 'reph', below: 'below form', post: 'form after the letter', pre: 'form before the letter', half: 'half form', kinzi: 'kinzi', right: 'form on the right', tall: 'tall form', short: 'short form over another letter' };
const BANGLA = { '2480 reph': 'reph', '2480 below': 'ra-phala', '2479 post': 'ya-phala' };
/** Forms that are empty or still the shrunken copy of their letter, once it is drawn: { gid, label: 'র: reph' }. */
export const formsToDraw = (p) => formsWaiting(p).map(f => ({ ...f, label: `${String.fromCodePoint(f.cp)}: ${BANGLA[`${f.cp} ${f.suffix}`] || FORM_NAMES[f.suffix]}` }));

const BEGUN_FORMS = /\.(init|medi|fina|less)$/;
/** Forms of a letter that were begun for the font maker and are still as they were made: joining forms, Thai letters without the foot. [{ gid, name }] */
export const beginningsLeft = (p) => p.glyphs.flatMap((g, gid) => (!g.removed && BEGUN_FORMS.test(g.name) && stillBegun(g) ? [{ gid, name: g.name }] : []));

const same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);
/** Whether an opened font was changed and still has the name it came with. `original` is the file it came from. */
export const changedUnderOldName = async (doc, parseCff) => {
  if (!doc.original) return false;
  const p = doc.project; const pause = breather();
  const was = await openProject(doc.original, { parseCff, pause });
  if (familyName(was).toLowerCase() !== familyName(p).toLowerCase()) return false;
  if (doc.past?.length || p.glyphs.length !== was.glyphs.length || p.rules?.length || p.anchors?.length || p.design?.lookups?.length || hasContexts(p)) return true;
  if (!same(p.names, was.names) || !same(p.os2, was.os2) || !same(p.hhea, was.hhea) || !same(p.design?.kerning ?? {}, was.design?.kerning ?? {})) return true;
  for (let i = 0; i < p.glyphs.length; i++) {
    const g = p.glyphs[i]; const o = was.glyphs[i]; if (i % 32 === 31) await pause();
    if (!!g.removed !== !!o.removed || g.advance !== o.advance || !sameOutline(g.contours, o.contours) || !same(g.components, o.components) || !same(g.unicodes, o.unicodes)) return true;
  }
  return false;
};
