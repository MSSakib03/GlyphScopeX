// Messages of the app never lie on the buttons of a wizard or a dialog (H4-012): while one is open they stand above its buttons,
// and what can wait (such as "works offline now") waits until it is closed.

const OPEN = '[role="dialog"],[data-wizard]';
const shown = (el) => { const q = el.getBoundingClientRect(); return q.width > 0 && q.height > 0 ? q : null; };
/** Whether a dialog or a wizard is open. */
export const dialogOpen = (root = document) => [...root.querySelectorAll(OPEN)].some(shown);
/** Say something once nothing is open that needs the screen. */
export const whenQuiet = (say, wait = 1500, busy = () => false) => { const go = () => { if (typeof document !== 'undefined' && (dialogOpen() || busy())) setTimeout(go, wait); else say(); }; go(); };
/** On a phone a message lies over the tools and the letter: is a font open in the Studio? */
export const drawingOnPhone = (win = window) => win.innerWidth < 640 && !!win.document.querySelector('#studio-view');

/**
 * How far from the foot of the window a message must stand so that it covers no button of what is open.
 * @param {{ left, right, top, bottom }[]} buttons  @param {{ w: number, h: number }} win  @param {{ w: number, h: number, foot: number }} box the message, and where it stands otherwise
 */
export const footOver = (buttons, win, box) => {
  const left = win.w - box.w - 16; let foot = box.foot; const hit = (f) => buttons.filter(q => q.right > left && q.left < win.w - 16 && q.bottom > win.h - f - box.h && q.top < win.h - f);
  for (let i = 0; i < 24; i++) { const under = hit(foot); if (!under.length) return foot; foot = win.h - Math.min(...under.map(q => q.top)) + 8; if (foot + box.h > win.h - 8) return box.foot; } return foot;
};
/** The place for the message that is on the screen now, in px from the foot, or 0 when nothing is open. */
export const roomNow = (el, foot = 64) => { const all = [...document.querySelectorAll(OPEN)].filter(shown); if (!all.length) return 0; const buttons = all.flatMap(d => [...d.querySelectorAll('button,a[href],input,select,textarea')]).map(shown).filter(Boolean); const q = el?.getBoundingClientRect(); return footOver(buttons, { w: window.innerWidth, h: window.innerHeight }, { w: Math.max(200, q?.width || 320), h: Math.max(44, q?.height || 60), foot }); };
