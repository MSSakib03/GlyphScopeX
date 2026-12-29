// How much of a part of a conjunct is cut away (ConjunctTab.jsx).

const ACROSS = { t: 'b', b: 't', l: 'r', r: 'l' };
/** How much is cut from a side, at `percent`: never up to what is cut from the side across from it, or the piece between them would come back. */
export const cutAt = (crop, side, percent) => Math.max(0, Math.min(percent, 95 - Math.round((crop?.[ACROSS[side]] || 0) * 100))) / 100;
