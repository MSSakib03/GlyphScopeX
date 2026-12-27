// The recipe of a letter as the buttons of "A letter from pieces" say it.

/** How a piece stands to the ones before it, as a recipe writes it. */
export const JOINS = [['&', 'Beside'], ['+^', 'On top'], ['+_', 'Underneath'], ['+', 'As its mark']];
/** The recipe the buttons say: "= n*x +^ dot". */
export const recipeText = (parts) => { const l = parts.filter(p => p.ref.trim()); return l.length ? `= ${l.map((p, i) => `${i ? `${p.join} ` : ''}${p.ref.trim()}${(p.x || p.y) && !(i && p.join === '+') ? `*${p.x ? 'x' : ''}${p.y ? 'y' : ''}` : ''}`).join(' ')}` : ''; };
