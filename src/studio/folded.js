/** Which panels are folded on this device ("id"), and which of those that begin folded are open ("+id"). */
export const folded = (() => { try { return new Set(JSON.parse(localStorage.getItem('gsx-studio-folded') || '[]')); } catch { return new Set(); } })();

export const PANEL_OPEN = 'gsx:open-panel';
/** Unfold a panel from elsewhere and bring it into view (a button of the options row that leads to its settings). */
export const openPanel = (id) => { folded.delete(id); folded.add(`+${id}`); window.dispatchEvent(new CustomEvent(PANEL_OPEN, { detail: id })); };
