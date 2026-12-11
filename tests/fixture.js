// A tiny generated test font (no third-party font files in the repo):
// .notdef, space, A, V, B (square), f, i and an unencoded "fi" ligature.
import * as opentype from 'opentype.js';

const box = (x1, y1, x2, y2) => {
  const p = new opentype.Path();
  p.moveTo(x1, y1); p.lineTo(x2, y1); p.lineTo(x2, y2); p.lineTo(x1, y2); p.close();
  return p;
};
const tri = () => {
  const p = new opentype.Path();
  p.moveTo(50, 0); p.lineTo(550, 0); p.lineTo(300, 700); p.close();
  return p;
};

export const makeTestFont = ({ kerning = true } = {}) => {
  const g = (name, unicode, path, advanceWidth = 600) => new opentype.Glyph({ name, unicode, advanceWidth, path });
  const glyphs = [
    g('.notdef', undefined, box(50, 0, 450, 700), 500),
    g('space', 32, new opentype.Path(), 250),
    g('A', 65, tri()),
    g('V', 86, tri()),
    g('B', 66, box(100, 0, 500, 700)),
    g('f', 102, box(100, 0, 250, 700), 350),
    g('i', 105, box(100, 0, 200, 500), 300),
    g('f_i', undefined, box(100, 0, 550, 700), 600),
  ];
  const font = new opentype.Font({ familyName: 'Test Sans', styleName: 'Regular', unitsPerEm: 1000, ascender: 800, descender: -200, glyphs });
  font.substitution.add('liga', { sub: [5, 6], by: 7 });
  if (kerning) font.kerningPairs = { '2,3': -80 };
  return font;
};

export const makeTestFontBuffer = (opts) => makeTestFont(opts).toArrayBuffer();
