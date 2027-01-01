// The tour of the Studio: what it points at, in what order, and whether it was taken.

const text = (label, among = '[role=tab]') => (root) => [...root.querySelectorAll(among)].filter(e => (e.innerText || e.textContent || '').trim().split('\n')[0] === label);
const sel = (q) => (root) => [...root.querySelectorAll(q)];
/** The first of them that finds anything: a panel, or the button that opens it while it is folded. */
const first = (...finders) => (root) => finders.map(f => f(root)).find(l => l.length) || [];
const all = (...finders) => (root) => finders.flatMap(f => f(root));
/** The stops: each finds its real controls on the screen. One whose controls are not shown is left out. */
export const TOUR = [
  { id: 'progress', find: text('Progress'), title: 'Progress: what to do next', text: 'The Studio proposes small groups of letters. Draw a few, space them, read them in words, then go on to the next group.' },
  { id: 'font', find: text('Font'), title: 'Font: every glyph', text: 'All the letters of the font. Double-click one to draw it. Pale letters are still waiting to be drawn.' },
  { id: 'tools', find: all(sel('[data-tool]'), sel('button[aria-label="Tools"]')), title: 'The tools', text: 'Brush, Pencil and Pen draw. Contour and Element change what is drawn.' },
  { id: 'options', find: sel('[data-options-row]'), title: 'The tool in hand', text: 'Its main options stand in this strip, at the same place for every tool.' },
  { id: 'panel', find: first(sel('[data-side-tabs]'), sel('button[aria-label="Show the panels"]')), title: 'Everything else about it', text: 'The panel at the right has all its other settings (Alt+] opens and folds it). Beside them are the layers, the glyph, what changes its shape, and its history.' },
  { id: 'pages', find: all(sel('[data-area]'), sel('button[aria-label^="Pages:"]')), title: 'Draw, and the work on the whole font', text: 'Space is for sides and kerning, Forms for what the script needs beyond single letters, Design and Styles for the family, Info for the names in the file. Draw brings you back to your letter.' },
  { id: 'find', find: sel('button[aria-label="Commands and glyphs"]'), title: 'Find anything', text: 'Every command and every glyph, by name. Choose “What does it do?” there to read what a command, a tool or a page is for.' },
  { id: 'help', find: sel('button[aria-label^="Help for this"]'), title: 'Help beside your work', text: 'Explains the tool in hand, or the page you are on, with what the mouse and the keys do there.' },
  { id: 'menu', find: sel('button[aria-label="Menu"]'), title: 'The menus', text: 'Every command of the Studio, by subject: File, Edit, Glyph and the rest. Help is the last of them.' },
  { id: 'undo', find: sel('button[aria-label="Undo"]'), title: 'Nothing is lost', text: 'Every step can be undone, and the project is saved on this device while you work.' },
  { id: 'export', find: sel('button[aria-label="Export"]'), title: 'Export', text: 'When the letters read well in words, download the font: OTF, TTF, or files for a website.' },
];

const shown = (r, view) => r.width > 0 && r.height > 0 && r.right > 0 && r.bottom > 0 && r.left < view.w && r.top < view.h;
/** The box around several boxes. */
export const around = (rects) => { const x0 = Math.min(...rects.map(r => r.left)); const y0 = Math.min(...rects.map(r => r.top)); const x1 = Math.max(...rects.map(r => r.right)); const y1 = Math.max(...rects.map(r => r.bottom)); return { left: x0, top: y0, right: x1, bottom: y1, width: x1 - x0, height: y1 - y0 }; };
/** The stops whose controls are on the screen now, each with the box of its controls: [{ ...stop, box }]. */
export const stopsShown = (root, view, tour = TOUR) => tour.flatMap((s) => { const rects = s.find(root).map(e => e.getBoundingClientRect()).filter(r => shown(r, view)); return rects.length ? [{ ...s, box: around(rects) }] : []; });
/**
 * Where the card of a stop goes: under its controls when there is room, else over them, else in the middle; never off the screen.
 * @returns {{ left: number, top: number }}
 */
export const cardPlace = (box, card, view, gap = 12, edge = 8) => {
  const left = Math.min(Math.max(edge, box.left + box.width / 2 - card.w / 2), Math.max(edge, view.w - card.w - edge));
  const under = box.bottom + gap; const over = box.top - gap - card.h;
  const top = under + card.h + edge <= view.h ? under : over >= edge ? over : Math.max(edge, (view.h - card.h) / 2);
  return { left: Math.round(left), top: Math.round(top) };
};

const KEY = 'gsx.studio.tour';
const read = (store) => { try { return JSON.parse(store.getItem(KEY) || '{}') || {}; } catch { return {}; } };
const write = (store, v) => { try { store.setItem(KEY, JSON.stringify(v)); } catch { /* a full or closed store: the tour is offered again */ } };
/** Whether the tour is still to be offered: once, on the start page; never over a drawing. Help has it whenever it is wanted. */
export const tourOffered = (store) => { const s = read(store); return !s.done && !s.offers; };
export const noteOffer = (store) => { const s = read(store); write(store, { ...s, offers: (s.offers || 0) + 1 }); };
/** The tour was taken to its end, or declined: it is not offered again (Help starts it whenever it is wanted). */
export const noteDone = (store, how = 'taken') => write(store, { ...read(store), done: how });
/** Asked for on the start page: it begins when a font is open, and is still wanted after the page was loaded anew, until it was seen. */
export const tourLater = (store) => write(store, { ...read(store), wanted: true });
export const tourWaits = (store) => { const s = read(store); return !!s.wanted && !s.done; };
export const START_TOUR = 'gsx:tour';
/** Starts the tour from anywhere. */
export const startTour = () => window.dispatchEvent(new CustomEvent(START_TOUR));
