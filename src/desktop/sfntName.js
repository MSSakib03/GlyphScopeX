import { readSfnt } from '../fontlab/engine/sfnt';
import { getName, readName } from '../fontlab/engine/tables/name';
/** The PostScript name of a font file. */
export const openTypeNames = (buffer) => { try { return { postscript: getName(readName(readSfnt(buffer).tables.get('name')), 6) }; } catch { return { postscript: '' }; } };
