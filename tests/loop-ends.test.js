// A stroke that comes back to its own beginning (e, ব in one go) keeps all of its line when its ends are calmed.
import { expect, it } from 'vitest';
import { calmEnds } from '../src/fontlab/engine/strokeEnds.js';

it('an e whose bar begins on its own curve keeps its loop', () => {
  const e = [[752, 497], [736, 503], [720, 506], [704, 506], [688, 504], [672, 498], [656, 485], [645, 469], [638, 453], [636, 437], [635, 421], [636, 405], [639, 389], [646, 373], [658, 357], [674, 345], [690, 340], [706, 339], [722, 341], [738, 349], [751, 365], [757, 381], [760, 397], [761, 413], [748, 418], [732, 418], [716, 418], [700, 418], [684, 418], [668, 418], [652, 418], [636, 418], [635, 419]].map(([x, y]) => ({ x, y }));
  [e, [...e].reverse()].forEach(line => [6, 12, 20].forEach((reach) => { const got = calmEnds(line, reach); expect(Math.min(...got.map(p => p.y))).toBeLessThan(345); expect(got.length).toBeGreaterThan(25); }));
});
