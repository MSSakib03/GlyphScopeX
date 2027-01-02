// What the kit of the style offers for the letter in hand now, and what pressing a step does (StyleKit.jsx shows it).

import toast from 'react-hot-toast';
import { DESIGN_BY_ID, designMaker, designNow, designsOn, dropDesign, noteDesign, putBy, useDesign as putDesign } from '../fontlab/engine/designs';
import { drawnOf } from '../fontlab/engine/headStyle';
import { rememberBrush } from '../fontlab/engine/brushes';
import { loadPathOps } from '../fontlab/engine/pathops';
import { shapes } from '../fontlab/engine/shapeWorker';
import { forLetter, kitFor, kitLeads, kitSize, kitUnits, toolSet } from './kitHand';
import { typeWords } from './typeWords';

/** Put a finish on the whole font, or take it off, as the page Designs does: worked out beside the page, then one step that can be undone. */
const finish = async (project, apply, step, on, t) => {
  const d = DESIGN_BY_ID[step.design]; if (!d) return; const label = on ? `Design: ${d.name}` : `As drawn: ${d.name}`;
  try {
    await loadPathOps(); let ready = null;
    if (d.how !== 'guided' && d.how !== 'make') { const next = noteDesign(project, d.id, on ? step.set : null); const from = drawnOf(next); const ids = from.glyphs.flatMap((g, i) => (i && !g.removed && (g.contours?.length || g.meta?.designed) ? [i] : [])); ready = await putBy(shapes.run, designMaker(from, designsOn(next)), ids, { key: 'designs' }); }
    apply((p) => { const made = ready && new Map([...ready].filter(([k]) => p.glyphs[k] === project.glyphs[k])); return (on ? putDesign(p, d.id, step.set, made) : dropDesign(p, d.id, made)).project; }, label);
  } catch (err) { console.error(err); toast.error(t('That design could not be made.'), { id: 'design' }); }
};
const sameSet = (now, set) => !!now && Object.entries(set || {}).every(([k, v]) => now[k] === v);

/** What the kit of the letter in hand offers now: { title, steps: [{ …step, on, press }] }, or null where the style has none. */
export const kitNow = ({ project, g, tab, tool, brush, set, onTool, apply, t }) => {
  const { script, type, kit } = kitFor(project, g); if (!kit.length || !apply) return null;
  const units = (v) => kitUnits(v, project, script, type);
  const steps = kit.map((s) => {
    const on = s.brush ? tool === 'brush' && brush?.id === s.brush.id : s.tool ? tool === s.tool.id && Object.entries(toolSet(s.tool, units)).every(([k, v]) => tab[k] === v) : sameSet(designNow(project, s.design), s.set);
    const press = s.brush ? () => { kitLeads(); const size = kitSize(s, project, g, script, type); if (tool !== 'brush') onTool?.('brush'); set({ brushTip: s.brush, brush: size }); rememberBrush(s.brush, size, project.upm); }
      : s.tool ? () => { onTool?.(s.tool.id); set(toolSet(s.tool, units)); } : () => finish(project, apply, s, !on, t);
    return { ...s, on, press };
  });
  return { title: t('For {n}', { n: t(typeWords(script, type)[0]) }), steps };
};
/** Whether the kit has to do with the tool in hand: it does with the brush and with the tools it names. */
export const kitTool = (kit, tool) => !!kit && (tool === 'brush' || kit.steps.some(s => s.tool?.id === tool));
/** The pens of the kit for a stroke that is drawn: pressing one writes the stroke anew with it, as wide as the kit has it for this letter. */
export const kitForStroke = ({ project, g, item, onChange, t }) => {
  const { script, type, kit } = kitFor(project, g); const pens = kit.filter(s => s.brush); if (!pens.length) return null;
  return { title: t('For {n}', { n: t(typeWords(script, type)[0]) }), steps: pens.map(s => ({ ...s, on: item.brush?.id === s.brush.id, press: () => onChange({ brush: forLetter(s.brush, g), size: kitSize(s, project, g, script, type) }) })) };
};
