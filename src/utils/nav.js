// The app's main places and the views that belong to each.
import { LayoutGrid, BarChart3, TextCursorInput, GitCompare, PenTool } from 'lucide-react';

/** The main places, in the order they show in the menu. */
export const NAV_ITEMS = [
  { id: 'glyphs', label: 'Glyphs', title: 'Glyphs', icon: LayoutGrid, hint: 'Browse, search and export glyphs' },
  { id: 'overview', label: 'Overview', title: 'Overview', icon: BarChart3, hint: 'Coverage, languages, features, kerning and a specimen (O)', needsFont: true },
  { id: 'tester', label: 'Tester', title: 'Type Tester', icon: TextCursorInput, hint: 'Try fonts on your own text (T)' },
  { id: 'compare', label: 'Compare', title: 'Compare fonts', icon: GitCompare, hint: 'Compare fonts side by side (C)' },
  { id: 'lab', label: 'Studio', title: 'Studio', icon: PenTool, hint: 'Make a new font or edit one: draw, space, kern, features, export (L)' },
];

/** Which main place a view belongs to. */
export const navOf = (view) => {
  if (view === 'lab') return 'lab';
  return { overview: 'overview', kerning: 'overview', specimen: 'overview', tester: 'tester', compare: 'compare' }[view] || 'glyphs';
};

/** A page of the website (the guides, a licence); the desktop app opens it in the browser, as it opens no window of its own. */
export const guideUrl = (path = '/guides') => (typeof window !== 'undefined' && window.location.protocol === 'file:' ? `https://glyphscopex.vercel.app${path}` : path);

export const navItem = (id) => NAV_ITEMS.find(n => n.id === id) || NAV_ITEMS[0];
