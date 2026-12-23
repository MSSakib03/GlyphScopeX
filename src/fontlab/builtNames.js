// Family names for fonts made from other fonts. With the name of a source, the file would overwrite it
// and the installed font would take its place.

/** "Arial" and "Kolmi" joined → "Arial Kolmi". */
export const joinedFamily = (a, b) => (a.toLowerCase() === b.toLowerCase() ? `${a} Joined` : `${a} ${b}`);
/** "Bahnschrift" → "Bahnschrift Variable". */
export const variableFamily = (family) => (/\b(variable|VF)$/i.test(family) ? family : `${family} Variable`);
