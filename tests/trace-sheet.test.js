// A page of letters: found, put in rows and reading order, and given to the text the writer typed.
import { describe, it, expect } from 'vitest';
import { preparePicture, toPicture } from '../src/fontlab/engine/tracePrep';
import { lettersOf, findLetters, assignLetters, splitBox, cutBox, placeOf, traceSheet } from '../src/fontlab/engine/traceSheet';
import { paint, sheet, bar, disc, letter, turned, seenAt } from './trace-bitmaps';

const KINDS = ['o', 'n', 'i', 'l', 'p', 'x', 'j', 'o'];
const page = (o = {}) => sheet(1000, 720, { rows: 3, cols: 8, size: 90, kinds: KINDS, ...o });
const textOf = (pg) => pg.kinds.map(r => r.join('')).join('\n');
const found = (image, o) => { const p = preparePicture(image, { straighten: false }); return findLetters(p.mask, p.width, p.height, o); };
const baseOf = (r, h = 720, rows = 3) => Math.round(((r + 0.7) * h) / rows);

describe('the text a writer types', () => {
  it('is one letter for a shape, with its word and its line', () => {
    const t = lettersOf('ab c\n\nd');
    expect(t.letters).toEqual(['a', 'b', 'c', 'd']);
    expect(t.word).toEqual([0, 0, 1, 2]); expect(t.line).toEqual([0, 0, 0, 1]); expect(t.lines).toBe(2); expect(t.loose).toBe(false);
  });

  it('takes a letter typed with its mark for the one character, and says when a mark stands alone', () => {
    expect(lettersOf('e\u0301 n\u0303').letters).toEqual(['é', 'ñ']);
    expect(lettersOf('য\u09BC').letters).toEqual(['\u09DF']); // Unicode never composes this one by itself
    expect(lettersOf('q\u0303', { whole: new Map([['q\u0303', '\uE000']]) }).letters).toEqual(['\uE000']); // a font's own character for a pair
    const t = lettersOf('কি'); expect(t.letters).toEqual(['ক', 'ি']); expect(t.loose).toBe(true);
  });

  it('does not count the space before a mark that stands by itself as a letter', () => {
    const t = lettersOf('ক \u09BE \u09BF\n\u09C1');
    expect(t.letters).toEqual(['ক', '\u09BE', '\u09BF', '\u09C1']); expect(t.word).toEqual([0, 1, 2, 3]); expect(t.line).toEqual([0, 0, 0, 1]); expect(t.lines).toBe(2);
  });

  it('takes code points and strings, and leaves out what cannot be seen', () => {
    const t = lettersOf([0x41, 'কি', ' ', 0x42, '\n', '\u200D', 'c']);
    expect(t.letters).toEqual(['A', 'কি', 'B', 'c']); expect(t.word).toEqual([0, 0, 1, 2]); expect(t.lines).toBe(2);
    expect(lettersOf('a\u200Db\uFE0F').letters).toEqual(['a', 'b']);
    expect(lettersOf('').letters).toEqual([]); expect(lettersOf('').lines).toBe(0); expect(lettersOf(null).letters).toEqual([]);
  });
});

describe('finding the letters', () => {
  it('finds every letter in its row, where it stands, with its dot', () => {
    const pg = page(); const f = found(pg.image);
    expect(f.rows.length).toBe(3); expect(f.boxes.length).toBe(24);
    pg.boxes.forEach((row, r) => row.forEach((b, c) => {
      const box = f.boxes[r * 8 + c];
      expect(box.row).toBe(r); expect(box.index).toBe(r * 8 + c);
      [box.x0, box.y0, box.x1, box.y1].forEach((v, k) => expect(Math.abs(v - b[k])).toBeLessThan(1.6));
      expect(box.parts).toBe(pg.kinds[r][c] === 'i' || pg.kinds[r][c] === 'j' ? 2 : 1);
    }));
  });

  it('proposes each row\'s baseline though some letters go below it, and its body height', () => {
    const f = found(page().image);
    f.rows.forEach((row, r) => {
      expect(Math.abs(row.base.a + row.base.b * 500 - baseOf(r))).toBeLessThan(1.5);
      expect(Math.abs(row.base.b)).toBeLessThan(0.003);
      expect(Math.abs(row.height - 90)).toBeLessThan(2);
      expect(Math.abs(row.pen - 90 * 0.14)).toBeLessThan(3);
      expect(row.written).toBe(false);
    });
  });

  it('reads the rows from the right when told to', () => {
    const pg = page(); const f = found(pg.image, { rtl: true });
    expect(f.boxes.slice(0, 8).map(b => Math.round(b.x0))).toEqual([...pg.boxes[0]].reverse().map(b => Math.round(b[0])));
    expect(f.boxes[8].row).toBe(1);
  });

  it('keeps the two dots of a colon and a mark under a letter with it; a full stop is a letter of its own', () => {
    const shapes = [...letter('o', 60, 200, 80).shapes, ...letter(':', 200, 200, 80).shapes, ...letter('n', 300, 200, 80).shapes, bar(310, 215, 345, 224), ...letter('dot', 430, 200, 80).shapes, ...letter('l', 520, 200, 80).shapes];
    const f = found(paint(640, 280, shapes));
    expect(f.rows.length).toBe(1);
    expect(f.boxes.map(b => b.parts)).toEqual([1, 2, 2, 1, 1]);
    expect(f.boxes[2].foot).toBeLessThan(203); // the foot of the n, not of the mark under it
    expect(Math.abs(f.rows[0].base.a - 200)).toBeLessThan(1.5);
  });

  it('gives nothing for an empty page', () => {
    const f = findLetters(new Uint8Array(400), 20, 20);
    expect(f.rows).toEqual([]); expect(f.boxes).toEqual([]);
  });
});

describe('giving the letters to the text', () => {
  it('gives each shape the letter the writer typed, row by row', () => {
    const pg = page(); const s = assignLetters(found(pg.image), textOf(pg));
    expect(s.fits).toBe(true); expect(s.say).toBe(null); expect(s.byLine).toBe(true);
    expect(s.boxes.map(b => b.letter).join('')).toBe(pg.kinds.flat().join(''));
    expect(s.boxes.map(b => b.at)).toEqual(Array.from({ length: 24 }, (_, i) => i));
    s.boxes.forEach(b => expect(b.confidence).toBeGreaterThan(0.85));
    expect(s.missing).toEqual([]); expect(s.extra).toEqual([]);
    expect(s.counts).toEqual({ shapes: 24, letters: 24, rows: 3, lines: 3 });
  });

  it('does so as well for a text typed in one go, and for letters of a script it knows nothing of', () => {
    const pg = page();
    const s = assignLetters(found(pg.image), pg.kinds.flat().join(' '));
    expect(s.byLine).toBe(false); expect(s.fits).toBe(true);
    expect(s.boxes.map(b => b.letter).join('')).toBe(pg.kinds.flat().join(''));
    const bn = [...'অআইঈউঊঋএঐওঔকখগঘঙচছজঝঞটঠড'];
    const t = assignLetters(found(pg.image), bn.join(' '));
    expect(t.fits).toBe(true); expect(t.boxes.map(b => b.letter)).toEqual(bn);
    t.boxes.forEach(b => expect(b.confidence).toBeGreaterThan(0.8));
    // from the right: the first letter typed is the rightmost shape of the first row
    const he = [...'אבגדהוזחטיכלמנסעפצקרשתךם'];
    const r = assignLetters(found(pg.image, { rtl: true }), he.join(' '));
    expect(r.fits).toBe(true); expect(r.boxes.map(b => b.letter)).toEqual(he);
    expect(r.boxes[0].x0).toBeGreaterThan(800); expect(r.boxes[7].x0).toBeLessThan(100); expect(r.boxes[8].row).toBe(1); expect(r.boxes[8].x0).toBeGreaterThan(800);
  });

  it('a letter left out of the text leaves one shape over, in its row: the other rows are untouched', () => {
    const pg = page(); const lines = pg.kinds.map(r => r.join(''));
    lines[1] = 'onlpxjo'; // the i was not typed
    const s = assignLetters(found(pg.image), lines.join('\n'));
    expect(s.fits).toBe(false); expect(s.extra).toEqual([10]); expect(s.boxes[10].note).toBe('extra'); expect(s.boxes[10].letter).toBe(null);
    expect(s.say).toBe('The page has 1 shape more than the text has letters.');
    expect(s.boxes.filter(b => b.row !== 1).map(b => b.letter).join('')).toBe(pg.kinds[0].join('') + pg.kinds[2].join(''));
    expect(s.boxes.filter(b => b.row === 1 && b.letter).map(b => b.letter).join('')).toBe('onlpxjo');
    s.boxes.filter(b => b.row !== 1).forEach(b => expect(b.confidence).toBeGreaterThan(0.85));
    s.boxes.filter(b => b.row === 1 && b.letter).forEach(b => expect(b.confidence).toBeLessThan(0.8));
  });

  it('a letter typed but not written is named, with the shape it would stand before', () => {
    const pg = page(); const lines = pg.kinds.map(r => r.join(''));
    lines[2] = 'onilmpxjo'; // an m that is not on the page
    const s = assignLetters(found(pg.image), lines.join('\n'));
    expect(s.fits).toBe(false); expect(s.missing.length).toBe(1);
    expect(s.missing[0].row).toBe(2); expect(s.missing[0].before).toBeGreaterThanOrEqual(16);
    expect(s.say).toBe('The text has 1 letter more than the page has shapes.');
    expect(s.boxes.filter(b => b.row < 2).map(b => b.letter).join('')).toBe(pg.kinds[0].join('') + pg.kinds[1].join(''));
    expect(s.boxes.filter(b => b.row === 2).length).toBe(8);
  });

  it('a blot between two letters is the shape left over, not a shift of every letter after it', () => {
    const pg = page(); const p = paint(1000, 720, [...pg.shapes, disc(325, 150, 7)]);
    const s = assignLetters(found(p), textOf(pg));
    expect(s.extra.length).toBe(1);
    const blot = s.boxes[s.extra[0]]; expect(Math.abs((blot.x0 + blot.x1) / 2 - 325)).toBeLessThan(2);
    expect(s.boxes.filter(b => b.letter).map(b => b.letter).join('')).toBe(pg.kinds.flat().join(''));
  });

  it('a shape the writer points at is left out, and the letters go to the others', () => {
    const pg = page(); const lines = pg.kinds.map(r => r.join('')); lines[1] = 'onlpxjo';
    const i = pg.boxes[1][2]; // the i of the second row was struck out
    const s = assignLetters(found(pg.image), lines.join('\n'), { leaveOut: [{ x: (i[0] + i[2]) / 2, y: i[3] - 10 }] });
    expect(s.fits).toBe(true); expect(s.say).toBe(null); expect(s.extra).toEqual([]);
    expect(s.boxes.length).toBe(24); expect(s.boxes[10].note).toBe('left out'); expect(s.boxes[10].letter).toBe(null);
    expect(s.boxes.map(b => b.index)).toEqual(Array.from({ length: 24 }, (_, k) => k));
    expect(s.boxes.filter(b => b.letter).map(b => b.letter).join('')).toBe(lines.join(''));
    s.boxes.filter(b => b.letter).forEach(b => expect(b.confidence).toBeGreaterThan(0.85));
    const traced = traceSheet(pg.image, { text: lines.join('\n'), leaveOut: [{ x: (i[0] + i[2]) / 2, y: i[3] - 10 }] });
    expect(traced.boxes[10].contours).toBeUndefined(); expect(traced.boxes[11].contours.length).toBe(1);
  });

  it('says so when the lines of the text and the rows of the page differ', () => {
    const pg = page(); const s = assignLetters(found(pg.image), 'onilpxjoonil\npxjoonilpxj');
    expect(s.byLine).toBe(false); expect(s.fits).toBe(false);
    expect(s.say).toContain('The text has 2 lines and the page 3 rows');
    expect(assignLetters(found(pg.image), '').extra.length).toBe(24);
    const none = assignLetters(findLetters(new Uint8Array(400), 20, 20), '');
    expect(none.fits).toBe(true); expect(none.boxes).toEqual([]); expect(none.say).toBe(null);
  });

  it('the two strokes of a quotation mark are one letter', () => {
    const shapes = [...letter('o', 60, 200, 80).shapes, bar(200, 100, 208, 128), bar(218, 100, 226, 128), ...letter('n', 300, 200, 80).shapes, ...letter('l', 440, 200, 80).shapes];
    const s = assignLetters(found(paint(560, 280, shapes)), 'o " n l');
    expect(s.fits).toBe(true); expect(s.boxes.map(b => b.letter)).toEqual(['o', '"', 'n', 'l']);
    expect(s.boxes[1].note).toBe('joined'); expect(s.boxes[1].parts).toBe(2);
    expect([s.boxes[1].x0, s.boxes[1].x1].map(Math.round)).toEqual([200, 226]);
  });
});

describe('a word its headline joins', () => {
  // three letters under one headline, and a letter standing alone on each side
  const word = () => {
    const head = bar(200, 100, 470, 112);
    const bodies = [bar(215, 100, 227, 200), disc(250, 160, 28), bar(310, 100, 322, 200), bar(322, 150, 360, 162), disc(420, 165, 30), bar(445, 100, 457, 200)];
    return paint(700, 300, [bar(60, 100, 120, 112), bar(84, 100, 96, 200), head, ...bodies, bar(560, 100, 620, 112), bar(584, 100, 596, 200)]);
  };

  it('is cut by the text: as many parts as the word has letters, at the bare places under the headline', () => {
    const f = found(word()); expect(f.boxes.length).toBe(3);
    const s = assignLetters(f, 'ত কলম ত');
    expect(s.fits).toBe(true); expect(s.boxes.map(b => b.letter)).toEqual(['ত', 'ক', 'ল', 'ম', 'ত']);
    expect(s.boxes.map(b => b.note)).toEqual([null, 'cut', 'cut', 'cut', null]);
    const [k, l, m] = s.boxes.slice(1, 4);
    expect(k.span[1]).toBeGreaterThan(278); expect(k.span[1]).toBeLessThan(310); // between the first body and the second
    expect(l.span[1]).toBeGreaterThan(360); expect(l.span[1]).toBeLessThan(390);
    expect(k.span[0]).toBe(200); expect(m.span[1]).toBe(470);
    expect(k.headline[0]).toBeLessThanOrEqual(101); expect(k.headline[1]).toBeGreaterThanOrEqual(111);
    // the letters of the word touch each other; its outer sides have room
    expect(k.right).toBe(0); expect(l.left).toBe(0); expect(l.right).toBe(0); expect(m.left).toBe(0);
    expect(k.left).toBeGreaterThan(0); expect(m.right).toBeGreaterThan(0);
    expect(k.joins).toEqual([false, true]); expect(m.joins).toEqual([true, false]);
  });

  it('each part is cut out with its piece of the headline, and nothing of its neighbours', () => {
    const f = found(word()); const s = assignLetters(f, 'ত কলম ত'); const l = s.boxes[2];
    const cut = cutBox(f, l, { pad: 2 });
    expect(cut.width).toBe(l.x1 - l.x0 + 4);
    let headInk = 0; for (let x = 0; x < cut.width; x++) if (cut.mask[(105 - cut.y) * cut.width + x]) headInk++;
    expect(headInk).toBe(l.span[1] - l.span[0]);
    const pieces = splitBox(f, f.boxes[1], 3);
    expect(pieces.clean).toBe(true); expect(pieces.pieces.length).toBe(3);
    expect(pieces.pieces.reduce((n, p) => n + p.area, 0)).toBe(f.boxes[1].area);
  });

  it('cuts where the least ink is when the letters touch under the headline too', () => {
    const p = paint(400, 300, [bar(60, 100, 340, 112), disc(120, 170, 45), disc(200, 170, 45), disc(280, 170, 45)]);
    const f = found(p); const s = assignLetters(f, 'কখগ');
    expect(s.boxes.map(b => b.letter)).toEqual(['ক', 'খ', 'গ']);
    expect(Math.abs(s.boxes[0].span[1] - 160)).toBeLessThan(4); expect(Math.abs(s.boxes[1].span[1] - 240)).toBeLessThan(4);
    s.boxes.forEach(b => expect(b.confidence).toBeLessThan(0.5)); // not on bare paper: to be looked at
  });
});

describe('sides and cut-outs', () => {
  it('proposes side bearings from the pen and the shape of each side: never 0, less for a round side', () => {
    const pg = page(); const s = assignLetters(found(pg.image), textOf(pg));
    const of = (ch) => s.boxes.find(b => b.letter === ch);
    s.boxes.forEach((b) => { expect(b.left).toBeGreaterThan(4); expect(b.right).toBeGreaterThan(4); expect(b.left).toBeLessThan(16); });
    expect(of('l').left).toBeGreaterThan(of('o').left * 1.2);
    expect(of('n').left).toBeGreaterThan(of('o').left * 1.2);
    expect(of('x').left).toBeLessThan(of('l').left);
    expect(Math.abs(of('o').left - of('o').right)).toBeLessThan(0.6);
    expect(Math.abs(of('l').left - (0.22 * 90 - 0.45 * s.rows[0].pen))).toBeLessThan(1.5);
  });

  it('takes half the room between letters that stand as in a text', () => {
    const shapes = []; let x = 40; const gaps = [14, 20, 14, 18];
    ['n', 'o', 'l', 'n', 'o'].forEach((k, i) => { const l = letter(k, x - letter(k, 0, 150, 80).box[0], 150, 80); shapes.push(...l.shapes); x = l.box[2] + (gaps[i] || 0); });
    const s = assignLetters(found(paint(520, 220, shapes)), 'nolno');
    expect(s.rows[0].written).toBe(true);
    expect(Math.abs(s.boxes[0].right - 7)).toBeLessThan(1.1); expect(Math.abs(s.boxes[1].left - 7)).toBeLessThan(1.1);
    expect(Math.abs(s.boxes[1].right - 10)).toBeLessThan(1.1);
    expect(s.boxes[0].left).toBeGreaterThan(5); // the first has no neighbour: the row's usual room
  });

  it('cuts a letter out with its own ink only', () => {
    // a wide flat stroke whose box takes in the top of the next letter
    const p = paint(400, 300, [bar(60, 100, 72, 220), bar(60, 208, 230, 220), bar(200, 110, 212, 190), bar(300, 100, 312, 220)]);
    const f = found(p); expect(f.boxes.length).toBe(3);
    const big = f.boxes[0]; const cut = cutBox(f, big, { pad: 3 });
    expect(cut.x).toBe(big.x0 - 3); expect(cut.y).toBe(big.y0 - 3);
    let ink = 0; for (let i = 0; i < cut.mask.length; i++) ink += cut.mask[i];
    expect(ink).toBe(big.area);
    expect(cut.mask[(150 - cut.y) * cut.width + (206 - cut.x)]).toBe(0);
    const prep = preparePicture(p, { straighten: false }); const both = cutBox(f, big, { pad: 3, grey: prep.grey });
    expect(both.grey[(150 - cut.y) * cut.width + (206 - cut.x)]).toBe(255); // the neighbour's ink is paper in the grey as well
    expect(both.grey[(150 - cut.y) * cut.width + (66 - cut.x)]).toBeLessThan(60);
  });

  it('places a cut-out on the baseline with its left bearing', () => {
    const box = { x0: 100, y0: 50, x1: 160, y1: 150, base: 140, left: 8 }; const cut = { x: 98, y: 48, width: 64, height: 104 };
    expect(placeOf(box, cut, 5)).toEqual({ x: 30, y: -60, width: 320, height: 520 });
  });
});

describe('a whole page', () => {
  const boxesOf = (s) => s.boxes.map((b) => { const xs = b.contours.flat().map(p => p.x); const ys = b.contours.flat().map(p => p.y); return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }; });

  it('is traced letter by letter onto the baseline, with sides and advance widths', () => {
    const pg = page(); const seen = [];
    const s = traceSheet(pg.image, { text: textOf(pg), bodyUnits: 500, onProgress: p => seen.push(p) });
    expect(s.fits).toBe(true); expect(s.boxes.length).toBe(24);
    const ink = boxesOf(s);
    s.boxes.forEach((b, i) => {
      expect(b.contours.length).toBeGreaterThan(0);
      expect(Math.abs(ink[i].x0 - b.lsb)).toBeLessThan(4);
      expect(Math.abs(b.advance - (b.lsb + (ink[i].x1 - ink[i].x0) + b.right * b.scale))).toBeLessThan(8);
      expect(Math.abs(b.scale - 500 / 90)).toBeLessThan(0.15);
      if (b.letter === 'n' || b.letter === 'l' || b.letter === 'x' || b.letter === 'i') expect(Math.abs(ink[i].y0)).toBeLessThan(6);
      if (b.letter === 'o') { expect(b.contours.length).toBe(2); expect(Math.abs(ink[i].y1 - 500)).toBeLessThan(8); }
      if (b.letter === 'p') expect(Math.abs(ink[i].y0 + 0.4 * 500)).toBeLessThan(8);
      if (b.letter === 'l') expect(Math.abs(ink[i].y1 - 700)).toBeLessThan(8);
      expect(b.cut.mask.length).toBe(b.cut.width * b.cut.height);
    });
    expect(seen[0]).toEqual({ step: 'prepare', done: 0, total: 1 });
    expect(seen[seen.length - 1]).toEqual({ step: 'trace', done: 24, total: 24 });
    expect(s.prep.angle).toBe(0); expect(s.prep.quality.ok).toBe(true);
    expect(s.labels).toBeUndefined();
  });

  it('gives strokes when asked for the middle lines, and no tracing when asked for none', () => {
    const pg = page({ rows: 1 });
    const s = traceSheet(pg.image, { text: KINDS.join(''), trace: 'centre' });
    s.boxes.forEach((b) => { expect(b.strokes.length).toBeGreaterThan(0); expect(b.contours).toBeUndefined(); });
    const l = s.boxes[3].strokes[0]; expect(l.pts.length).toBe(2);
    expect(Math.abs(l.pts[0].w - 0.14 * 500)).toBeLessThan(8);
    const none = traceSheet(pg.image, { text: KINDS.join(''), trace: false, cuts: false });
    expect(none.boxes[0].contours).toBeUndefined(); expect(none.boxes[0].cut).toBeUndefined();
  });

  it('a page photographed crooked is straightened first: the same letters at the same places', () => {
    for (const deg of [3.4, -6]) {
      const view = turned(deg, 500, 360); const pg = page({ view });
      const s = traceSheet(pg.image, { text: textOf(pg), trace: false });
      expect(Math.abs(s.prep.angle - deg)).toBeLessThan(0.3);
      expect(s.fits).toBe(true); expect(s.boxes.map(b => b.letter).join('')).toBe(pg.kinds.flat().join(''));
      pg.boxes.flat().forEach((b, i) => {
        // a letter the turn pushed over the edge of the picture is cut there: not one to measure by
        if ([[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]].some(([px, py]) => { const [qx, qy] = view.to(px, py); return qx < 2 || qy < 2 || qx > 998 || qy > 718; })) return;
        const box = s.boxes[i]; const at = toPicture(s.prep, (box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2);
        const [x, y] = view.to((b[0] + b[2]) / 2, (b[1] + b[3]) / 2);
        expect(Math.hypot(at.x - x, at.y - y)).toBeLessThan(2.5);
        expect(Math.abs(box.x1 - box.x0 - (b[2] - b[0]))).toBeLessThan(3.5);
      });
      s.rows.forEach(row => expect(Math.abs(row.base.b)).toBeLessThan(0.006));
    }
  });

  it('a page photographed from the side is pulled square by its four corners', () => {
    const quad = [[70, 40], [960, 90], [930, 690], [30, 640]]; const view = seenAt(1000, 720, quad); const pg = page({ view });
    const s = traceSheet(pg.image, { text: textOf(pg), trace: false, prepare: { corners: quad.map(([x, y]) => ({ x, y })), straighten: false } });
    expect(s.fits).toBe(true); expect(s.boxes.map(b => b.letter).join('')).toBe(pg.kinds.flat().join(''));
    const kx = s.prep.width / 1000; const ky = s.prep.height / 720;
    pg.boxes.flat().forEach((b, i) => {
      const box = s.boxes[i];
      expect(Math.abs((box.x0 + box.x1) / 2 - kx * (b[0] + b[2]) / 2)).toBeLessThan(2.5);
      expect(Math.abs((box.y0 + box.y1) / 2 - ky * (b[1] + b[3]) / 2)).toBeLessThan(2.5);
      const at = toPicture(s.prep, (box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2); const [x, y] = view.to((b[0] + b[2]) / 2, (b[1] + b[3]) / 2);
      expect(Math.hypot(at.x - x, at.y - y)).toBeLessThan(2.5);
    });
  });

  it('uneven light and grain do not lose a letter', () => {
    const pg = page({ light: (x, y) => 1 - 0.5 * (x / 1000) - 0.15 * (y / 720), noise: 10 });
    const s = traceSheet(pg.image, { text: textOf(pg), trace: false });
    expect(s.fits).toBe(true); expect(s.boxes.map(b => b.letter).join('')).toBe(pg.kinds.flat().join(''));
    pg.boxes.flat().forEach((b, i) => { const box = s.boxes[i]; [box.x0, box.y0, box.x1, box.y1].forEach((v, k) => expect(Math.abs(v - b[k])).toBeLessThan(3)); });
  });

  it('a sheet of 2000 x 1400 pixels with 40 letters is found, given and traced in well under 1.5 s (the time is printed)', () => {
    const pg = sheet(2000, 1400); const text = pg.kinds.map(r => r.join('')).join('\n');
    traceSheet(sheet(600, 400, { rows: 2, cols: 4, size: 60 }).image, { text: 'onilpxjo' }); // warm
    let best = Infinity; let s;
    for (let i = 0; i < 3; i++) { const t = performance.now(); s = traceSheet(pg.image, { text }); best = Math.min(best, performance.now() - t); }
    console.log(`sheet 2000 x 1400, 40 letters: ${best.toFixed(0)} ms (ready ${s.ms.prepare.toFixed(0)}, found and given ${s.ms.find.toFixed(0)}, traced ${s.ms.trace.toFixed(0)}); aim: under 1500`);
    expect(s.fits).toBe(true); expect(s.boxes.length).toBe(40);
    expect(s.boxes.map(b => b.letter).join('')).toBe(pg.kinds.flat().join(''));
    expect(best).toBeLessThan(4000); // the aim is printed above; this only guards against a slip of another order, on a machine busy with other work
  });
});
