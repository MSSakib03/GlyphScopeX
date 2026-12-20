// The app's main places and the views that belong to each.

/** Which main menu item a view belongs to. */
export const navOf = (view) => ({ all: 'glyphs', block: 'glyphs', errors: 'glyphs', overview: 'overview', kerning: 'overview', specimen: 'overview', tester: 'tester', compare: 'compare', lab: 'lab' }[view] || 'glyphs');

/** The name of each main place, as the menu shows it. */
export const NAV_LABELS = { glyphs: 'Glyphs', overview: 'Overview', tester: 'Type Tester', compare: 'Compare', lab: 'Font Lab' };
