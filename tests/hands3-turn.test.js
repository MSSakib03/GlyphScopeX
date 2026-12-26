// The turn of one letter (H2-034): a P is a stem and a bowl, with no line of writing to go by. Its stems say how far it is
// turned, and are believed only with a witness, so a letter that leans by design is left as it stands.
import { describe, expect, it } from 'vitest';
import { LETTER_LEAST, LETTER_TURN, findSkew, stemVotes } from '../src/fontlab/engine/tracePrep.js';
import { traceJobs } from '../src/fontlab/engine/traceJobs.js';
import { turnFor } from '../src/studio/traceFlow.js';
import { LETTERS, letterMask } from './trace-letters.js';

const found = (name, deg) => { const m = letterMask(name, deg); return findSkew(m.mask, m.w, m.h); };
const TURNS = [-8, -6.5, -5, -3, 3, 4.2, 5, 7, 8];
// a photo: dark ink on cream paper, as the hands-on test drew it
const photo = (name, deg) => { const { mask, w, h } = letterMask(name, deg); const data = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < w * h; i++) { const ink = mask[i]; data[i * 4] = ink ? 26 : 244; data[i * 4 + 1] = ink ? 26 : 241; data[i * 4 + 2] = ink ? 26 : 234; data[i * 4 + 3] = 255; } return { data, width: w, height: h }; };

describe('the turn of a single letter', () => {
  it('is found from the stems of a P, an n and a b turned by 3 to 8 degrees either way', () => {
    ['testerP', 'P', 'n', 'b'].forEach(name => TURNS.forEach((deg) => {
      const s = found(name, deg); expect(Math.abs(s.angle - deg), `${name} turned ${deg}: found ${s.angle.toFixed(2)}`).toBeLessThan(0.4);
      expect(turnFor(s), `${name} ${deg}`).toBeCloseTo(-deg, 0);
    }));
  });
  it('the dialog opens with "Turn −5.0°" for the P of the hands-on test, not 0.0', () => {
    const look = traceJobs.look({ image: photo('testerP', 5) }); expect(look.angle).toBeGreaterThan(4.6); expect(look.angle).toBeLessThan(5.4);
    expect(turnFor(look)).toBe(-5);
    expect(turnFor(traceJobs.look({ image: photo('testerP', -4) }))).toBe(4);
    // without the stems the level edges of this letter say nothing that can be used
    const m = letterMask('testerP', 5); expect(turnFor(findSkew(m.mask, m.w, m.h, { letter: false }))).toBe(0);
  });
  it('a letter that stands straight is not turned, whatever its bowl suggests', () => {
    Object.keys(LETTERS).forEach(name => expect(turnFor(found(name, 0)), name).toBe(0));
    ['P', 'testerP', 'b'].forEach(name => expect(found(name, 0)).toMatchObject({ angle: 0, by: 'level' }));
  });
  it('an italic letter on a level line is never taken for a turned one: its stems lean, its feet do not', () => {
    ['italicP', 'italicn', 'italicH', 'italicl', 'backslantH'].forEach((name) => { const s = found(name, 0); expect(Math.abs(s.angle), name).toBeLessThan(0.5); expect(turnFor(s), name).toBe(0); });
    // the witnesses: the cut of the stem's foot and the line of two feet are level in the picture, not square to the stems
    const p = letterMask('italicP', 0); const n = letterMask('italicn', 0);
    expect(stemVotes(p.mask, p.w, p.h, 11)).toMatchObject({ square: 0 }); expect(stemVotes(p.mask, p.w, p.h, 11).level).toBeGreaterThan(0);
    expect(stemVotes(n.mask, n.w, n.h, 9)).toMatchObject({ square: 0 }); expect(stemVotes(n.mask, n.w, n.h, 9).level).toBeGreaterThanOrEqual(4);
    // and a roman letter that is turned has them square to its stems
    const t = letterMask('n', 5); expect(stemVotes(t.mask, t.w, t.h, 5).level).toBe(0); expect(stemVotes(t.mask, t.w, t.h, 5).square).toBeGreaterThanOrEqual(4);
    // an italic letter that is turned as well still gets the turn of its feet, not of its stems
    [-5, -3, 3, 5].forEach((deg) => { const s = found('italicn', deg); expect(Math.abs(s.angle - deg), `italic n turned ${deg}`).toBeLessThan(0.5); });
  });
  it('with no witness nothing is turned on the stems’ word: a stroke with round ends, a ring', () => {
    [-8, -5, 5, 8].forEach((deg) => { expect(turnFor(found('brushL', deg)), `round-ended stem ${deg}`).toBe(0); expect(turnFor(found('o', deg))).toBe(0); });
    const m = letterMask('brushL', 8); expect(stemVotes(m.mask, m.w, m.h, 8)).toMatchObject({ square: 0, level: 0 });
  });
  it('keeps to its limits: stems under 2° or over 12° decide nothing', () => {
    expect(LETTER_LEAST).toBe(2); expect(LETTER_TURN).toBe(12);
    const s = found('testerP', 1.2); expect(s.angle).toBe(0);
    expect(found('italicP', 5).by).toBeUndefined(); // 16° of lean: the stems are not asked
  });
});
