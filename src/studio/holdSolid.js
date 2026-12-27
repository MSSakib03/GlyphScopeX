// The letter as it prints, for as long as something is held: the canvas listens, a button at its edge says when.

export const SOLID_EVENT = 'gsx:solid';
let on = false;
export const holdSolid = (v) => { if (on === !!v) return; on = !!v; window.dispatchEvent(new CustomEvent(SOLID_EVENT, { detail: on })); };
