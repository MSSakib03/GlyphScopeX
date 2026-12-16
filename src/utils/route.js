// The Type Tester has its own address: /typetester on the web, #typetester when the app runs
// from a file (the desktop build), where a path can't be changed without breaking a reload.

export const TESTER_PATH = '/typetester';
export const TESTER_HASH = '#typetester';

/** Whether a location (window.location or the like) is the Type Tester's address. */
export const isTesterLocation = (loc) => {
  if (!loc) return false;
  if (loc.protocol === 'file:') return loc.hash === TESTER_HASH;
  return loc.pathname.replace(/\/+$/, '') === TESTER_PATH || loc.hash === TESTER_HASH;
};

/** The address to show for the main app or the Type Tester, keeping the query. */
export const addressFor = (loc, tester) => {
  const search = loc.search || '';
  if (loc.protocol === 'file:') return `${loc.pathname}${search}${tester ? TESTER_HASH : ''}`;
  return `${tester ? TESTER_PATH : '/'}${search}`;
};
