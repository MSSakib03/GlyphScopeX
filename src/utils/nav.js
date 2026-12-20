// The app's main places and the views that belong to each.
import { LayoutGrid, BarChart3, TextCursorInput, GitCompare, FlaskConical, PencilRuler } from 'lucide-react';

/** The Lab pages that belong to Create font rather than to the Font Lab. */
export const CREATE_SCREENS = ['create', 'new', 'merge', 'variable'];

/** The main places, in the order they show in the menu. */
export const NAV_ITEMS = [
  { id: 'glyphs', label: 'Glyphs', title: 'Glyphs', icon: LayoutGrid, hint: 'Browse, search and export glyphs' },
  { id: 'overview', label: 'Overview', title: 'Overview', icon: BarChart3, hint: 'Coverage, languages, features, kerning and a specimen (O)', needsFont: true },
  { id: 'tester', label: 'Tester', title: 'Type Tester', icon: TextCursorInput, hint: 'Try fonts on your own text (T)' },
  { id: 'compare', label: 'Compare', title: 'Compare fonts', icon: GitCompare, hint: 'Compare fonts side by side (C)' },
  { id: 'lab', label: 'Font Lab', title: 'Font Lab', icon: FlaskConical, hint: 'Fix and edit a font: glyphs, metrics, names, joining rules (L)' },
  { id: 'create', label: 'Create', title: 'Create font', icon: PencilRuler, hint: 'Make a font: start a new one, join two fonts, or make a variable font' },
];

/** Which main place a view belongs to (the Lab's own pages decide between Font Lab and Create). */
export const navOf = (view, labScreen = null) => {
  if (view === 'lab') return CREATE_SCREENS.includes(labScreen) ? 'create' : 'lab';
  return { overview: 'overview', kerning: 'overview', specimen: 'overview', tester: 'tester', compare: 'compare' }[view] || 'glyphs';
};

export const navItem = (id) => NAV_ITEMS.find(n => n.id === id) || NAV_ITEMS[0];
