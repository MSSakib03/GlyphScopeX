// The download for programs without Unicode: the font as it would be downloaded, its letters put where the person's table says
// (engine/ansi.js), and a TrueType file with the character maps such programs read.

import { breather, inPieces } from './engine/pieces';
import { familyName, isVariable, openProject, styleName } from './engine/project';
import { ansiFont, ansiProject, placing } from './engine/ansi';
import { readAnsiTable } from './engine/ansiTable';
import { renameFamily, setNames } from './engine/edits';
import { MAC_ROMAN, familyNames, getName, psName, uniqueName } from './engine/tables/name';
import { writeAnsiCmap } from './engine/tables/cmap';
import { readSfnt, writeSfnt } from './engine/sfnt';
import { nameInstance, styleForLocation, variationInfo } from './engine/variable';
import { buildFontFile } from './labExport';

/**
 * The font the codes are looked up in. `out`: the project as it would be exported (it is only read). `location`: where on its
 * axes a variable font is taken, { wght: 600 }; its own default without it.
 */
export const ansiSource = async (out, { location = null, parseCff } = {}) => {
  const { getHarfBuzz, subsetFont } = await import('../utils/hb'); const hb = await getHarfBuzz();
  let buffer = await buildFontFile(out, { format: 'ttf', compact: true }); let named = null;
  if (isVariable(out)) {
    const { axes, instances, italic } = variationInfo(out); const pin = Object.fromEntries(axes.map(a => [a.tag, Math.min(a.max, Math.max(a.min, location?.[a.tag] ?? a.default))]));
    buffer = await subsetFont(buffer, { all: true, pin }); const stop = instances.find(i => axes.every(a => i.location[a.tag] === pin[a.tag]));
    named = { pin, style: stop?.name || styleForLocation(pin, axes, { italic }) };
  }
  let p = await openProject(buffer, { parseCff, pause: breather() }); if (named) p = nameInstance(p, familyName(out), named.style, named.pin);
  return ansiFont(hb, buffer, p);
};

/** The table's text in a font: { places, problems, notes, counts }, the problems in the order of their lines. */
export const readInto = async (font, text, { stop } = {}) => {
  const table = readAnsiTable(text); const got = await inPieces(placing(font, table.rows), { stop }); if (!got) return null; const all = [...got.places.values()];
  return { places: got.places, notes: table.notes, problems: [...table.problems, ...got.problems].sort((a, b) => a.line - b.line), counts: {
    ready: all.filter(x => x.state === 'ready').length, missing: all.filter(x => x.state === 'missing').length, doubled: all.filter(x => x.again.length).length,
    asked: table.rows.length } };
};

/** The longest font name Windows gives to old programs: 32 signs with the one that ends it. */
const ROOM = 31;
/** What is wrong with a name for the font, { stop } when it can't be used and { warn } when it may not do; null when it is right. */
export const nameTrouble = (name, p) => {
  const n = name.trim(); if (!n) return { stop: 'Give the font a name.' };
  if (n.toLowerCase() === familyName(p).toLowerCase()) return { stop: `It needs a name of its own: with “${n}” it would take the place of your Unicode font.` };
  if (/[^\x20-\x7E]/.test(n)) return { warn: 'Old programs show names in plain Latin letters only: with others the list of fonts may show question marks.' };
  const long = familyNames(n, styleName(p)).names[1]; return long.length > ROOM ? { warn: `Old programs take names of up to ${ROOM} letters. In their lists this one is “${long}”, with ${long.length}.` } : null;
};

/** The names in the two kinds the character maps are of, as Windows wants it: all of them for Windows, and for old Macs those that Mac Roman can write. */
const oldNames = (p) => ({ ...p, names: [...p.names.filter(r => r.platformID === 3).map(r => ({ ...r, encodingID: 1 })), ...[...new Set(p.names.map(r => r.nameID))].filter(id => getName(p.names, id) && !p.names.some(r => r.platformID === 3 && r.nameID === id)).map(id => ({ platformID: 3, encodingID: 1, languageID: 0x409, nameID: id, value: getName(p.names, id) })), ...[0, 1, 2, 3, 4, 5, 6, 13, 14].flatMap((id) => {
  const has = getName(p.names, id); if (!has) return []; const value = [...has].every(c => MAC_ROMAN.includes(c)) ? has : [1, 4].includes(id) ? getName(p.names, 6) : ''; return value ? [{ platformID: 1, encodingID: 0, languageID: 0, nameID: id, value }] : [];
})] });

/**
 * The font file. Codes sit at the characters that Windows' western code page gives them (3,1), not in a symbol map: text that is
 * already typed stays plain text, and a program that asks for a western font is offered this one.
 * @returns {Promise<ArrayBuffer>}
 */
export const buildAnsiFont = async (font, places, { name, hinting = 'keep', removeOverlaps = false }) => {
  const { project } = ansiProject(font, places); let p = renameFamily(project, name.trim(), styleName(project)); const ps = psName(name.trim(), styleName(project));
  p = oldNames(setNames(p, { 3: uniqueName(p, ps), 18: '', 20: '', 21: '', 22: '', 25: '' }));
  const { tables, flavor } = readSfnt(await buildFontFile(p, { format: 'ttf', hinting, removeOverlaps })); const map = new Map(); p.glyphs.forEach((g, i) => g.unicodes.forEach(c => map.set(c, i)));
  ['GSUB', 'GPOS', 'GDEF', 'DSIG'].forEach(t => tables.delete(t)); tables.set('cmap', writeAnsiCmap(map)); return writeSfnt(tables, flavor);
};
