import { TOOLS } from './tools';

/** What each held key does that no line of a tool's help begins with. */
const MORE = {
  points: { Shift: ['a point moves level, upright or at 45°'] }, brush: { Shift: ['a straight stroke'], Ctrl: ['drag up or down: a wider or a thinner tip'] }, eraser: { Ctrl: ['drag up or down: a wider or a thinner eraser'] },
  pencil: { Shift: ['a straight stretch'] }, rect: { Alt: ['drawn from the centre'], Shift: ['a square'] }, ellipse: { Alt: ['drawn from the centre'], Shift: ['a circle'] }, polygon: { Alt: ['drawn from the centre'] }, stroke: { Alt: ['a bar’s end moves its own side only'] }, stem: { Alt: ['both edges of the stroke move'], Shift: ['with ↑ ↓: the next stem width used in the font'] },
  select: { Shift: ['a size keeps its proportions; a turn goes in steps of 15°'], Alt: ['a size changes from the centre'] }, scale: { Shift: ['width and height together, or apart'] }, rapid: { Alt: ['a click sets a smooth point'] }, pen: { Alt: ['a click sets a corner'], Shift: ['the next point at 45°'] },
};
/** The lines to show for a tool while a key is held. */
export const heldRows = (tool, held) => {
  const own = MORE[tool]?.[held]; if (own) return own;
  const t = TOOLS.find(x => x.id === tool); if (!t) return [];
  return t.how.filter(([what]) => new RegExp(`^${held}\\b`).test(what)).map(([what, does]) => { const rest = what.replace(new RegExp(`^${held}[-\\s+]*`), ''); return rest ? `${rest}: ${does}` : does; }).slice(0, 2);
};
