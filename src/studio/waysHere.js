// Letters that a language writes its own way (engine/localForms.js), in a font that is open: what each language would give in it, and which of them
// the font is for (its sets, chosen when it was made or in its Info).

import { LOCAL_FORMS, formsWanted } from '../fontlab/engine/localForms';
import { ownLocal } from '../fontlab/engine/ownForms';
import { languagesOf } from './glyphSets';

const EVERY = Object.values(LOCAL_FORMS).flatMap(x => x.codes.split(' '));
/** Whether the font joins f and i, or has small capitals: there the Turkish i goes its own way. */
const joinsI = (p) => { const i = p.glyphs.find(g => !g.removed && g.unicodes.includes(0x69))?.name; return !!i && (p.rules || []).some(r => r.kind === 'sub' && !r.lang && Array.isArray(r.input) && ((['liga', 'clig', 'dlig'].includes(r.feature) && r.input.length > 1 && r.input.includes(i)) || (r.feature === 'smcp' && r.input[0] === i))); };
/** @returns {{ gives: { [id of a set]: its letters here }, asked: { [id of a design]: the sets of the font's languages, for its `which` } }} */
export const waysHere = (p) => {
  const cps = new Set(p.glyphs.flatMap(g => (g.removed ? [] : g.unicodes))); const o = { drawn: true, ligatures: joinsI(p), own: (set, ch) => { const gid = p.glyphs.findIndex(g => !g.removed && g.unicodes.includes(ch.codePointAt(0))); return gid >= 0 && ownLocal(p, gid, set.script, set.langs); } }; const mine = new Set((p.design?.targets?.sets || []).flatMap(languagesOf));
  const gives = Object.fromEntries(formsWanted(EVERY, cps, o).map(x => [x.id, x.shows])); const asked = {};
  formsWanted([...mine], cps, o).forEach(({ id, set }) => { const d = `${set.script.toLowerCase()}-forms`; asked[d] = asked[d] ? `${asked[d]}+${id}` : id; });
  return { gives, asked };
};
