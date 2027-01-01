// Handing a file to another app through the share sheet of the phone or computer (navigator.share with files). Only where the browser can: elsewhere
// nothing of it is shown and a file is downloaded as ever. A browser may say it can and still refuse a kind of file: that kind is remembered and not offered again.

const REFUSED = 'gsx-share-refused'; // the endings a browser on this device refused
const endOf = (name) => (/\.([a-z0-9]+)$/i.exec(name)?.[1] || '').toLowerCase();
const refused = () => { try { const v = JSON.parse(localStorage.getItem(REFUSED) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
const noteRefused = (name) => { try { localStorage.setItem(REFUSED, JSON.stringify([...new Set([...refused(), endOf(name)])])); } catch { /* private mode */ } };

const fileFrom = (blob, name) => new File([blob], name, { type: blob.type || 'application/octet-stream' });
/** Whether a file of this name and type can be handed on. (The desktop app has no share sheet.) */
export const canShareFile = (name, type = '') => {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function' || /Electron/i.test(navigator.userAgent || '') || refused().includes(endOf(name))) return false;
  try { return navigator.canShare({ files: [new File(['x'], name, { type: type || 'application/octet-stream' })] }) === true; } catch { return false; }
};

/**
 * Open the share sheet with a file.
 * @param again  this is a press of its own, right before the call: a refusal is then about the file, not about the time that went by
 * @returns {Promise<'shared'|'closed'|'press'|'refused'>}  'closed': the person sent it nowhere; 'press': building took so long that the browser wants another press; 'refused': not this kind of file
 */
export const shareFile = async (blob, name, { again = false } = {}) => {
  if (!again && navigator.userActivation && !navigator.userActivation.isActive) return 'press';
  try { await navigator.share({ files: [fileFrom(blob, name)] }); return 'shared'; } catch (err) {
    if (err?.name === 'AbortError' || err?.name === 'InvalidStateError') return 'closed'; // (InvalidState: a sheet is open already)
    if (err?.name === 'NotAllowedError' && !again) return 'press';
    console.error(err); noteRefused(name); return 'refused';
  }
};
