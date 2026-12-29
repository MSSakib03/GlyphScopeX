// Where the row of open tabs stands on the screen, for the line of words that lies over it on a phone (PhoneWords.jsx).

/** The row of tabs as it stands: the list of tabs itself is an empty element in it. (Lower with a mouse, and on a phone on its side.) */
export const rowOfTabs = () => { const r = document.querySelector('[aria-label="Open views"]')?.parentElement?.getBoundingClientRect(); return r && r.height > 24 ? { top: Math.round(r.top), height: Math.round(r.height) } : { top: 96, height: 48 }; };
