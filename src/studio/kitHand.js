// Which brush is in hand: that of the style's kit (styleKits.js) for the script of the letter one draws, until another is chosen for that script.
//
// A font begun here with nothing drawn yet works so from the start; an older one does from the moment its style is chosen anew or a step of
// a kit is pressed, and until then keeps the brush that was used last. What was chosen is remembered for each font and script, on this device.
// A step of the kit that was pressed belongs to its style: with another style the kit of that one leads again. A brush chosen by hand stays.

import { brushOf } from '../fontlab/engine/brushes';
import { scriptOfGlyph } from '../fontlab/engine/autoSides';
import HEIGHTS from '../data/modelHeights';
import { ALIGN, typeOf, typeScript } from '../fontlab/engine/fontTypes';
import { firstStep, kitOf } from '../fontlab/engine/styleKits';
import { serifFor } from '../fontlab/engine/serifEnds';
import { typeWords } from './typeWords';
import { getPref, setPref } from '../fontlab/labPrefs';

const PREF = 'kit-hand'; const MOST = 40;
let now = { key: null, on: false, hand: {}, before: false }; // before: an older font, whose tabs may hold a brush that was chosen by hand
const keep = () => { if (!now.key) return; const all = { ...getPref(PREF, {}) }; delete all[now.key]; const rest = Object.entries(all).slice(-(MOST - 1)); setPref(PREF, Object.fromEntries([...rest, [now.key, { hand: now.hand, ...(now.before ? { before: true } : {}) }]])); };

/** A font is opened: `begun`: it was made here and has nothing drawn yet. */
export const openKit = (key, begun) => { const was = getPref(PREF, {})?.[key]; now = { key, on: !!was || begun, hand: was?.hand || {}, before: !!was?.before }; if (begun && !was) keep(); };
/** The kit leads from now on (a style was chosen, or a step pressed). */
export const kitLeads = () => { if (now.on) return; now = { ...now, on: true, before: true }; keep(); };

/** The script of a glyph, as the styles go by. */
export const scriptInHand = (p, g) => (g ? typeScript(scriptOfGlyph(p, g).id) : null);
/** The style and the kit of the letter in hand: { script, type, kit }, `kit` empty where the script has no style chosen. */
export const kitFor = (p, g) => { const script = scriptInHand(p, g); const type = script && typeOf(p, script); return { script, type: type || null, kit: type ? kitOf(script, type.id) : [] }; };

/**
 * A share of the em of the style's model in units of this font: the pale letter stands as high as the font's own letters do (ghost.js
 * `sizeIn`, small letters and capitals each by their own height), so a pen measured at the model is as much wider or narrower as that letter is.
 */
export const kitUnits = (share, p, script, type, big = false) => {
  const pairs = ALIGN[script] || ALIGN.Latn; const k = big && pairs.length > 1 && HEIGHTS[script]?.[type?.id]?.[1] ? 1 : 0; const by = pairs[k][1]; const tall = HEIGHTS[script]?.[type?.id]?.[k]; if (by === 'square' || !tall) return Math.max(2, Math.round(share * p.upm));
  const cap = p.os2?.sCapHeight || p.upm * 0.7; const own = by === 'headline' ? p.design?.settings?.headline || cap : by === 'capHeight' ? cap : p.os2?.sxHeight || p.upm * 0.5;
  return Math.max(2, Math.round(share * Math.max(p.upm * 0.4, Math.min(p.upm * 2.4, own / tall))));
};
/** How wide a pen of the kit is for this letter: wider for a capital where the style's capitals are heavier. */
export const kitSize = (step, p, g, script, type) => { const c = g?.unicodes?.length ? String.fromCodePoint(g.unicodes[0]) : ''; return kitUnits(step.size * (step.caps && /\p{Lu}/u.test(c) ? step.caps : 1), p, script, type, /[\p{L}\p{N}]/u.test(c) && !/\p{Ll}/u.test(c)); };
/** The brush and its size (units) for the letter in hand. */
export const brushInHand = (tab, p, g) => {
  const plain = brushOf(tab, p.upm); if (!now.on || !g) return plain;
  const { script, type, kit } = kitFor(p, g); const had = now.hand[script];
  const held = had?.auto && had.kit === type?.id ? kit.find(s => s.brush?.id === had.brush.id) : null; if (held) return { brush: had.brush, size: kitSize(held, p, g, script, type) };
  if (had && (!had.kit || had.kit === type?.id)) return { brush: had.brush, size: Math.round(had.size * p.upm) };
  if (now.before && tab.brushTip) return plain;
  const step = kit.find(s => s.brush) || null; return step ? { brush: step.brush, size: kitSize(step, p, g, script, type) } : plain;
};
/** What a tab is told about its brush ({ brushTip, brush: size }) is noted for the script of the letter in hand. */
export const noteBrush = (tab, patch, p, g) => {
  if (!now.on || !g || !(patch.brushTip || patch.brush !== undefined)) return;
  const was = brushInHand(tab, p, g); const { script, type, kit } = kitFor(p, g); const brush = patch.brushTip || was.brush; const size = patch.brush ?? was.size; const step = kit.find(s => s.brush?.id === brush.id); const auto = !!step && size === kitSize(step, p, g, script, type); // (as wide as the kit has it: it goes on with the letters)
  now = { ...now, hand: { ...now.hand, [script]: { brush, size: size / p.upm, ...(auto ? { auto } : {}), ...(type && String(brush.id).startsWith('kit-') ? { kit: type.id } : {}) } } }; keep();
};
/** What a step sets of a tool, in the font's units. */
export const toolSet = (tool, units) => ({ ...(tool.set || {}), ...Object.fromEntries(Object.entries(tool.units || {}).map(([k, v]) => [k, units(v)])) });
/** What a letter of this style begins with: { name, tool, set, begin } with `tool` null for the brush; null where the style has no kit. */
export const beginWith = (p, g) => { const { script, type, kit } = kitFor(p, g); const s = firstStep(kit); return s ? { name: typeWords(script, type)[0], tool: s.tool?.id || null, set: s.tool ? toolSet(s.tool, v => kitUnits(v, p, script, type)) : null, begin: s.begin || null } : null; };
/** The brush as this letter wants it: its serifs for a small letter or a capital. */
export const forLetter = (brush, g) => (brush?.serif?.letter ? { ...brush, serif: serifFor(brush.serif, g?.unicodes?.length ? String.fromCodePoint(g.unicodes[0]) : '') } : brush);
