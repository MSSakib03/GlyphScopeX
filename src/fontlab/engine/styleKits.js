// The kit of a style: the brushes, tools and finishes that draw it (data: src/data/styleKits.js), made ready for the canvas.

import KITS from '../../data/styleKits';
import { brushById, cleanRecord } from './brushSet';
import { typeById, typeScript } from './fontTypes';

const made = new Map();
/** The steps of a type's kit, or none: [{ id, name, for, brush (a clean brush), size (share of the em) } | { …, tool } | { …, design, set }]. */
export const kitOf = (script, id) => {
  const key = `${typeScript(script)}:${id}`; if (made.has(key)) return made.get(key);
  const type = typeById(script, id); const steps = (type && KITS[typeScript(script)]?.[id]) || [];
  const kit = steps.map(s => (s.brush ? { ...s, brush: cleanRecord({ ...(s.brush.base ? brushById(s.brush.base) : null), ...s.brush, version: 2, id: `kit-${typeScript(script)}-${id}-${s.id}`, name: s.name, about: s.for }) } : s));
  made.set(key, kit); return kit;
};
/** The brush of a kit as it comes, by its id ('kit-Latn-serif-main'), or null. */
export const kitBrush = (id) => { const m = /^kit-([A-Za-z]+)-([a-z0-9]+)-(.+)$/.exec(String(id || '')); return m ? kitOf(m[1], m[2]).find(s => s.brush?.id === id)?.brush || null : null; };
/** The step a font of this style begins with: the first that is a brush or a tool. */
export const firstStep = (kit) => kit.find(s => s.brush || s.tool) || null;
/** The step of a kit a brush is, or null. */
export const stepOfBrush = (kit, brush) => kit.find(s => s.brush && s.brush.id === brush?.id) || null;
