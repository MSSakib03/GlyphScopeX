// The joining forms of a letter, offered as soon as it is drawn (F8): first, middle and last begin from the letter itself
// (joining.js `startForms`), with the join at the height and thickness of the letters there are.

import { formsOf, joiningType, startForms } from '../fontlab/engine/joining';
import { hasInk, resolveContours } from '../fontlab/engine/project';
import { exactBounds } from '../fontlab/engine/outline';
import { strokeWeight } from '../fontlab/engine/stems';
import { checkJoins } from '../fontlab/engine/joins';

const NAMES = { init: 'first', medi: 'middle', fina: 'last' };
/** Letters among `gids` that are drawn, join, and have a form without a drawing: [{ gid, cp, ch, forms: ['first', …] }]. */
export const lettersWithoutForms = (p, gids) => {
  const by = new Map(p.glyphs.flatMap((g, i) => (g.removed ? [] : [[g.name, i]])));
  return gids.flatMap((gid) => { const g = p.glyphs[gid]; const cp = g?.unicodes?.find(c => joiningType(c) !== 'U'); if (cp === undefined || g.removed || !hasInk(p, g)) return []; const forms = formsOf(cp).filter((f) => { const i = by.get(`${g.name}.${f}`); const x = i === undefined ? null : p.glyphs[i]; return !x || (!x.contours?.length && (!x.components?.length || x.components.some(c => c.glyph === gid))); }); return forms.length ? [{ gid, cp, ch: String.fromCodePoint(cp), forms: forms.map(f => NAMES[f]) }] : []; });
};
/** Where the join runs and how thick it is, from the letters drawn. */
export const joinOf = (p, gid) => { const usual = checkJoins(p, 'joined').usual; if (usual?.thick) return { thick: Math.round(usual.thick), height: Math.round(usual.mid) }; const cs = resolveContours(p, gid); const b = exactBounds(cs); const thick = Math.max(10, Math.round(strokeWeight(cs) || p.upm * 0.08)); return { thick, height: Math.round(b && b.yMin < 0 ? thick / 2 : (b?.yMin || 0) + thick / 2) }; };
/** Begin the missing forms of letters. The shape tools must be ready. @returns {{ project, made: number }} */
export const beginForms = (p, letters) => { const lead = letters[0]; return lead ? startForms(p, letters.map(x => x.cp), joinOf(p, lead.gid)) : { project: p, made: 0 }; };
/** "first, middle and last forms" */
export const formsText = (forms) => `${forms.length > 1 ? `${forms.slice(0, -1).join(', ')} and ${forms[forms.length - 1]}` : forms[0]} form${forms.length > 1 ? 's' : ''}`;
