// Field and label classes shared by the Studio's forms, and the one scale of all its pages: writing is 11 px (a note, a label), 12 (text-xs, what is
// pressed and read), 14 (text-sm, a heading of a card) or 16 and more (a title, a letter shown); what is pressed is 32 px high with a mouse and 40
// under a finger (`touch-40` on a page, or Button size sm). tests/rest3-scale.test.js holds the pages to it.
export const fieldCls = 'w-full min-h-8 text-xs px-2 py-1.5 rounded-md bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:border-brand-400 focus:ring-2 focus:ring-brand-500/20';
/** A dialog under a top gap of 8vh that keeps inside the window: its header and footer stay, `dialogBody` between them scrolls. */
export const dialogFit = 'flex flex-col max-h-[calc(100dvh-8vh-1rem)]';
export const dialogBody = 'flex-1 min-h-0 overflow-y-auto custom-scrollbar';
export const labelCls = 'text-[11px] font-medium text-gray-500 dark:text-gray-400';
