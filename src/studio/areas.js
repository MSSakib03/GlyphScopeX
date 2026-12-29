// The work areas of the Studio. Draw holds the letters: their tabs, the tools and the panels. Everything that is done to the
// font as a whole stands in an area of its own (Space, Forms, Design, Styles, Info), with its parts in one list at its left.
//
// A page of an area is still a record in the window's state ({ id, type, page, … }), as it was when pages were tabs: so a page
// keeps what was set on it, and a list of tabs written down before still opens. Only the row of tabs shows none of them.

import { PenTool, Columns2, Shapes, Sparkles, Bold, FileText } from 'lucide-react';
import { LINED, headlineBand, signScripts } from '../fontlab/engine/headline';
import { mainScriptOf } from '../fontlab/engine/scripts';
import { hasJoiningLetters } from '../fontlab/engine/joining';
import { FORM_PAGES, pagesFor, scriptsInFont } from './scriptTools';

export const AREAS = [
  { id: 'draw', name: 'Draw', icon: PenTool, about: 'The letters: draw, trace and change them' },
  { id: 'space', name: 'Space', icon: Columns2, about: 'The white between letters: sides, pairs, the whole font, and a proof to read' },
  { id: 'forms', name: 'Forms', icon: Shapes, about: 'What the script needs beyond single letters: joining forms, conjuncts, ligatures, marks and rules' },
  { id: 'design', name: 'Design', icon: Sparkles, about: 'Looks for the whole font, ornaments, sheets to write on' },
  { id: 'styles', name: 'Styles', icon: Bold, about: 'Bold, Italic and other weights from the letters you drew' },
  { id: 'info', name: 'Info', icon: FileText, about: 'Names, licence, line spacing, colours and masters' },
];
const AREA_OF = { kerning: 'space', forms: 'forms', conjunct: 'forms', features: 'forms', design: 'design', styles: 'styles', info: 'info' };
/** The types of page an area holds, the first of them opened first. */
export const TYPES_IN = { space: ['kerning'], forms: ['forms', 'conjunct', 'features'], design: ['design'], styles: ['styles'], info: ['info'] };
export const PAGE_TYPES = Object.keys(AREA_OF);
export const areaOf = (type) => AREA_OF[type] || 'draw';
export const isPage = (t) => !!t && !!AREA_OF[t.type];

export const SPACE_PAGES = [
  { id: 'pairs', label: 'Pairs', hint: 'Kerning: the room between two letters' },
  { id: 'sides', label: 'Sides', hint: 'The white at each side of a letter' },
  { id: 'whole', label: 'Whole font', hint: 'Tighter or looser, all letters at once' },
  { id: 'hits', label: 'Collisions', hint: 'Letters that touch or come too close' },
  { id: 'proof', label: 'Proof', hint: 'Sizes, a paragraph, beside another font' },
];
export const DESIGN_PAGES = [
  { id: 'designs', label: 'Designs', hint: 'Looks for the whole font, by script' },
  { id: 'headline', label: 'Headline', hint: 'Matra: none, broken, wavy…', when: 'band' },
  { id: 'signs', label: 'Sign widths', hint: 'ি and ী as wide as the letter', when: 'signs' },
  { id: 'forms', label: 'Natural writing', hint: 'Several forms of a letter, in turn' },
  { id: 'sets', label: 'Other shapes', hint: 'A second a or g, in sets with a name' },
  { id: 'words', label: 'Word starts and ends', hint: 'Forms for the first and last letter' },
  { id: 'joins', label: 'Joins', hint: 'Do the letters meet as they should?' },
  { id: 'kashida', label: 'Kashida', hint: 'Joins that stretch', when: 'joining' },
  { id: 'wall', label: 'Line up', hint: 'Every letter on its line, one size' },
  { id: 'optical', label: 'Look over', hint: 'What the eye sees and numbers hide' },
  { id: 'axes', label: 'Expressive axes', hint: 'Flourish, ink and shake sliders' },
  { id: 'ornaments', label: 'Ornaments', hint: 'Flowers, dividers, frames, swashes' },
  { id: 'poster', label: 'Poster', hint: 'A picture that shows the font' },
  { id: 'cells', label: 'A page of cells', hint: 'A template to fill, on the screen or on paper' },
  { id: 'practice', label: 'Practice', hint: 'Warm-up strokes, sheets to print' },
];
export const FEATURE_PAGES = [
  { id: 'rules', label: 'Rules', hint: 'Conjuncts, ligatures, alternates' },
  { id: 'marks', label: 'Marks', hint: 'Where marks sit' },
  { id: 'conjuncts', label: 'Shaping test', hint: 'Conjuncts, joining forms' },
  { id: 'trace', label: 'Shaping trace', hint: 'Why a rule works or not' },
  { id: 'classes', label: 'Classes', hint: 'Named glyph lists' },
  { id: 'gdef', label: 'Glyph classes', hint: 'Ligature carets' },
  { id: 'code', label: 'Feature code', hint: '.fea' },
];
export const INFO_PAGES = [
  { id: 'names', label: 'Names and licence', hint: 'Family, style, credits' },
  { id: 'type', label: 'Type of design', hint: 'Serif, Naskh, Mincho…; the pale letter' },
  { id: 'scripts', label: 'Scripts and guides', hint: 'Main script, headline, lines' },
  { id: 'metrics', label: 'Line spacing', hint: 'Ascender, descender, gaps' },
  { id: 'measures', label: 'Measures', hint: 'Heights, strokes, another font’s' },
  { id: 'class', label: 'Classification', hint: 'PANOSE, family class' },
  { id: 'colors', label: 'Colours', hint: 'Palettes, colour glyphs' },
  { id: 'masters', label: 'Masters', hint: 'Weights and widths' },
  { id: 'notes', label: 'Notes', hint: 'Design notes, font log' },
  { id: 'axes', label: 'Axes', hint: 'Variable font', variable: true },
];

const PAGES = { kerning: SPACE_PAGES, forms: FORM_PAGES, features: FEATURE_PAGES, design: DESIGN_PAGES, info: INFO_PAGES };
/** What a page is called in the list of its area (“Line up”), for the steps one has been at; '' for the first one, which has no page set. */
export const pageName = (type, page) => PAGES[type]?.find(x => x.id === page)?.label || '';

export const designPages = (p) => { const has = { band: !!headlineBand(p) || LINED.has(mainScriptOf(p)), signs: signScripts(p).length > 0, joining: hasJoiningLetters(p) }; return DESIGN_PAGES.filter(x => !x.when || has[x.when]); };
export const infoPages = (p) => INFO_PAGES.filter(x => !x.variable || !!p.raw?.fvar);
/** The script the Forms pages are for: the one chosen there, while the font has it. */
export const formsScript = (p, tab) => { const all = scriptsInFont(p); return all.includes(tab?.script) ? tab.script : all[0]; };

const of = (type, list) => list.map(x => ({ type, page: x.id, label: x.label, hint: x.hint }));
/**
 * What an area's list shows: [{ title?, items: [{ type, page, label, hint }] }].
 * @param o  { tab: the page in front, clusters: whether letters of the font join into conjuncts }
 */
export const partsOf = (area, p, { tab = null, clusters = false } = {}) => {
  if (area === 'space') return [{ items: of('kerning', SPACE_PAGES) }];
  if (area === 'design') return [{ items: of('design', designPages(p)) }];
  if (area === 'styles') return [{ items: [{ type: 'styles', page: undefined, label: 'The family', hint: 'Light, Regular, Bold, Italic…' }] }];
  if (area === 'info') return [{ items: of('info', infoPages(p)) }];
  if (area !== 'forms') return [];
  const forms = pagesFor(p, formsScript(p, tab?.type === 'forms' ? tab : null));
  return [
    { title: 'Forms', items: [...of('forms', forms), ...(clusters ? [{ type: 'conjunct', page: undefined, label: 'Build a conjunct', hint: 'From its letters, both in sight' }] : [])] },
    { title: 'Rules of the font', items: of('features', FEATURE_PAGES) },
  ];
};
/** The entry of the list that a page in front is: the one set on it, or the first of its type. */
export const partNow = (groups, tab) => { const all = groups.flatMap(g => g.items).filter(x => x.type === tab?.type); return all.find(x => x.page === tab?.page) || all[0] || null; };

/** Where an old way leads now: the proof stood under Design. */
export const movedPage = (type, patch = {}) => (type === 'design' && patch.page === 'proof' ? ['kerning', { ...patch, page: 'proof' }] : [type, patch]);

/**
 * The window's state after a change, with what the areas need kept in it: the pages behind the tabs in the list, `lastDraw` (the
 * tab to come back to) and `lastIn` (the page each area was left on).
 */
export const settleAreas = (was, now) => {
  let next = now; const front = now.tabs.find(t => t.id === now.active);
  if (now.tabs !== was.tabs) { const pages = now.tabs.filter(isPage); if (pages.length && now.tabs.findIndex(isPage) < now.tabs.length - pages.length) next = { ...next, tabs: [...now.tabs.filter(t => !isPage(t)), ...pages] }; }
  if (now.active !== was.active || !was.tabs) {
    if (isPage(front)) { const area = areaOf(front.type); const before = was.tabs.find(t => t.id === was.active); next = { ...next, lastIn: { ...(now.lastIn || {}), [area]: front.type }, ...(before && !isPage(before) ? { lastDraw: before.id } : {}) }; } else if (front) next = { ...next, lastDraw: front.id };
  }
  return next;
};
/** The tab Draw opens on: the one it was left on, else the letter or the line used last, else Progress. */
export const drawTab = (ui) => { const draws = ui.tabs.filter(t => !isPage(t)); return (draws.find(t => t.id === ui.lastDraw) || draws.find(t => t.id === ui.lastText) || draws[0])?.id; };
