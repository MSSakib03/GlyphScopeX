// What the status line (on a desk) and the slim bar (on a phone or tablet) say of the glyph being
// drawn: its character, names and code, the three fields of its sides, the size of its ink; and
// which letter "previous" and "next" mean.

import { SCRIPT_BY_ID, scriptOf } from '../fontlab/engine/scripts';

/** A desk: a mouse or a pen that points exactly, and a window of at least 1024 px. There the glyph's fields are in the status line. */
export const DESK = '(pointer: fine) and (min-width: 1024px)';
export const isDesk = ({ fine, width }) => !!fine && width >= 1024;

const hex = (cp) => `U+${cp.toString(16).toUpperCase().padStart(4, '0')}`;
const r = Math.round;

/**
 * @param g  the glyph
 * @param o  { advance: the width shown (a pale letter lends its own), inkBox: { xMin, xMax, yMin, yMax } | null, charName: 'Bengali letter ka' | '' }
 * @returns {{ char: string, title: string, sub: string, fields: { key: 'lsb'|'advance'|'rsb', label: string, sign: string, value: number, min?: number }[], ink: string|null }}
 */
export const glyphStatus = (g, { advance = null, inkBox = null, charName = '' } = {}) => {
  const cp = g.unicodes?.[0]; const char = cp !== undefined && cp > 0x20 ? String.fromCodePoint(cp) : g.meta?.conjunct?.text || '';
  const title = charName || (g.meta?.conjunct?.text ? `Conjunct ${g.meta.conjunct.text}` : g.name);
  const sub = [title !== g.name && g.name, cp !== undefined && hex(cp)].filter(Boolean).join(' · ') || 'No character';
  const width = advance ?? g.advance;
  const fields = [
    ...(inkBox ? [{ key: 'lsb', label: 'Left side', sign: '⇤', value: r(inkBox.xMin) }] : []),
    { key: 'advance', label: 'Width', sign: '↔', value: width, min: 0 },
    ...(inkBox ? [{ key: 'rsb', label: 'Right side', sign: '⇥', value: r(g.advance - inkBox.xMax) }] : []),
  ];
  return { char, title, sub, fields, ink: inkBox ? `${r(inkBox.xMax - inkBox.xMin)} × ${r(inkBox.yMax - inkBox.yMin)}` : null };
};

/** What a field that was changed asks for: a side keeps the other side, the width is set by itself. */
export const spacingPatch = (key, value, { lsb = null, rsb = null } = {}) => (key === 'advance' ? { advance: value } : key === 'lsb' ? { lsb: value, rsb } : { lsb, rsb: value });

/**
 * The glyph a step forwards or back goes to. A letter that is in the drawing order (the order of Progress)
 * steps along that order, so that the arrows and "Next" agree; any other glyph steps through the font.
 * @param drawing  gids in the order of Progress
 * @param font  gids in the order of the font map
 * @returns {number|undefined}
 */
export const stepIn = (drawing, font, current, by) => {
  const at = drawing.indexOf(current);
  if (at >= 0 && drawing[at + by] !== undefined) return drawing[at + by];
  const i = font.indexOf(current); return i < 0 ? undefined : font[i + by];
};

/** Whether a letter is written from right to left: the letter after it stands at its left, so the arrow to the left goes on. */
export const goesLeft = (g) => { const cp = g?.unicodes?.[0]; return cp !== undefined && SCRIPT_BY_ID[scriptOf(cp)]?.dir === 'rtl'; };
