// Projects are kept in the browser's storage. A browser may clear that when space runs short, unless it is asked not to.

const ASKED = 'gsx-storage-asked';
/**
 * Ask the browser to keep what is stored here when space runs short. Chrome, Edge and Safari decide by themselves; Firefox asks the person, so there it is
 * asked once when work is kept for the first time, and again only when a backup is made (`pressed`).
 * @returns {Promise<boolean|null>} whether it is kept; null when the browser doesn't say
 */
export const keepStorage = async ({ pressed = false } = {}) => {
  try {
    const s = navigator.storage; if (!s?.persist) return null; if (await s.persisted?.()) return true;
    if (!pressed && /firefox/i.test(navigator.userAgent)) { if (localStorage.getItem(ASKED)) return false; localStorage.setItem(ASKED, '1'); }
    return await s.persist();
  } catch { return null; }
};
