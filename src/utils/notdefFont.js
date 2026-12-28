// A very small font with one glyph, an empty box, for every visible character. Named after a font in a
// CSS font list, it stops the browser from drawing the characters that font lacks in some other font.

import * as opentype from 'opentype.js';
import { readSfnt, writeSfnt } from '../fontlab/engine/sfnt';
import { breath } from '../fontlab/engine/pieces';

export const NOTDEF_FAMILY = 'GSX NotDef';

// All but the controls, the spaces and the characters that never show; nor the Arabic presentation forms and private codes,
// or shaping would join every Arabic word into one box
const COVERED = [[0x21, 0x7E], [0xA1, 0xAC], [0xAE, 0x1FFF], [0x2010, 0x2027], [0x2030, 0x205E], [0x2070, 0x2FFF], [0x3001, 0xD7FF], [0xF900, 0xFB4F], [0xFE10, 0xFE6F], [0xFF00, 0xFFEF], [0x10000, 0xDFFFF], [0xF0000, 0x10FFFD]];

/** The character map: format 13, which gives a whole range one glyph. */
const cmapTable = () => {
  const v = new DataView(new ArrayBuffer(12 + 16 + COVERED.length * 12));
  v.setUint16(2, 1); v.setUint16(4, 3); v.setUint16(6, 10); v.setUint32(8, 12);
  v.setUint16(12, 13); v.setUint32(16, 16 + COVERED.length * 12); v.setUint32(24, COVERED.length);
  COVERED.forEach(([from, to], i) => { const at = 28 + i * 12; v.setUint32(at, from); v.setUint32(at + 4, to); v.setUint32(at + 8, 1); });
  return new Uint8Array(v.buffer);
};

let made = null;
/** @returns {ArrayBuffer} */
export const notdefFont = () => {
  if (made) return made;
  const box = () => {
    const p = new opentype.Path();
    [[60, 0, 540, 700], [110, 50, 490, 650]].forEach(([x1, y1, x2, y2], i) => {
      p.moveTo(x1, y1);
      (i ? [[x1, y2], [x2, y2], [x2, y1]] : [[x2, y1], [x2, y2], [x1, y2]]).forEach(([x, y]) => p.lineTo(x, y));
      p.close();
    });
    return p;
  };
  const font = new opentype.Font({ familyName: NOTDEF_FAMILY, styleName: 'Regular', unitsPerEm: 1000, ascender: 800, descender: -200, glyphs: [
    new opentype.Glyph({ name: '.notdef', advanceWidth: 600, path: box() }),
    new opentype.Glyph({ name: 'box', unicode: 0x25A1, advanceWidth: 600, path: box() }),
  ] });
  const { tables, flavor } = readSfnt(font.toArrayBuffer());
  tables.set('cmap', cmapTable());
  made = writeSfnt(tables, flavor);
  return made;
};

let loading = null;
/** Makes the box font known to this page; a browser that refuses it goes on as before. */
export const loadNotdefFace = () => {
  loading ||= breath().then(notdefFont).then(async (b) => { await breath(); return new FontFace(NOTDEF_FAMILY, b.slice(0)).load(); }).then((face) => { document.fonts.add(face); }).catch((e) => { console.warn('The box font could not be loaded', e); });
  return loading;
};
