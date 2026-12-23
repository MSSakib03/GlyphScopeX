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

// Pages with an address of their own. Overview, Kerning and Specimen show the open font, so only
// the others are listed for search engines (site/pages.json)
export const PAGES = Object.freeze({
  tester: { path: TESTER_PATH, hash: TESTER_HASH },
  compare: { path: '/compare', hash: '#compare' },
  overview: { path: '/overview', hash: '#overview' },
  kerning: { path: '/kerning', hash: '#kerning' },
  specimen: { path: '/specimen', hash: '#specimen' },
  lab: { path: '/studio', hash: '#studio', legacy: ['/lab', '#lab'] },
});

/** Which page a location shows ('tester', 'overview', 'lab'…), or null for the glyphs. */
export const pageOfLocation = (loc) => {
  if (!loc) return null;
  const path = loc.pathname.replace(/\/+$/, '');
  for (const [page, { path: p, hash, legacy = [] }] of Object.entries(PAGES)) {
    if (loc.protocol === 'file:' ? loc.hash === hash || legacy.includes(loc.hash) : path === p || loc.hash === hash || legacy.includes(path) || legacy.includes(loc.hash)) return page;
  }
  return null;
};

/** The address of a page (null: the glyphs), keeping the query. */
export const addressForPage = (loc, page) => {
  const search = loc.search || '';
  const target = page ? PAGES[page] : null;
  if (loc.protocol === 'file:') return `${loc.pathname}${search}${target ? target.hash : ''}`;
  return `${target ? target.path : '/'}${search}`;
};
