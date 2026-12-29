// The panel at the right in five parts, each a tab at its top, so that everything in it is one press away and nothing
// waits far down a list: the tool in hand with all its settings, the layers, the glyph itself, what changes its shape, and what was kept of it before.

import { Layers, SlidersHorizontal, Scaling, History, PenTool } from 'lucide-react';

export const SIDE_TABS = [
  { id: 'tool', name: 'Tool', icon: SlidersHorizontal, about: 'Everything the tool in hand can be told' },
  { id: 'layers', name: 'Layers', icon: Layers, about: 'Masters, layers and the shapes in them; the layers of a colour letter' },
  { id: 'glyph', name: 'Glyph', icon: PenTool, about: 'Sides, flag, name; anchors, guides, writing guides' },
  { id: 'edit', name: 'Edit', icon: Scaling, about: 'Selected points, move, scale, rotate; stroke ends, stretching parts, parts library' },
  { id: 'history', name: 'History', icon: History, about: 'Kept versions of the letter, and every step to go back to' },
];
const KEY = 'gsx-studio-side'; const SHOW = 'gsx:side';

/** The tabs there are: no tool and no layers where no letter is being drawn, and no tool on a phone (`held` false), where its settings open from More beside it. */
export const sideTabs = (drawing, held = true) => SIDE_TABS.filter(x => (drawing || !['tool', 'layers'].includes(x.id)) && (held || x.id !== 'tool'));
/** The tab to show: the one chosen last, or the first there is. */
export const sideTab = (chosen, drawing, held = true) => { const all = sideTabs(drawing, held); return (all.find(x => x.id === chosen) || all[0]).id; };
export const chosenSide = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
export const keepSide = (id) => { try { localStorage.setItem(KEY, id); } catch { /* private mode */ } };
/** Bring a tab to the front from elsewhere (a command, a hint). */
export const showSide = (id) => { keepSide(id); window.dispatchEvent(new CustomEvent(SHOW, { detail: id })); };
export const onShowSide = (fn) => { const on = (e) => fn(e.detail); window.addEventListener(SHOW, on); return () => window.removeEventListener(SHOW, on); };
