/** What a control is called: its tooltip's first line, else its name for a screen reader. Keys in brackets are left off: there are none on a touch screen. */
export const tipOf = (el) => (el?.title || el?.getAttribute?.('aria-label') || '').split('\n')[0].replace(/\s*\([^()]*\)\s*$/, '').trim();
