// Unicode character names: decoder for the compact table in unicodeNamesData.js.
// Usage: const nameOf = createNameLookup(); nameOf('0041') → 'Latin Capital Letter A'

import { inOneGo } from './fontlab/engine/pieces';
import { PREFIXES, RANGES, NAMES } from './unicodeNamesData';

const HANGUL_L = ['G', 'GG', 'N', 'D', 'DD', 'R', 'M', 'B', 'BB', 'S', 'SS', '', 'J', 'JJ', 'C', 'K', 'T', 'P', 'H'];
const HANGUL_V = ['A', 'AE', 'YA', 'YAE', 'EO', 'E', 'YEO', 'YE', 'O', 'WA', 'WAE', 'OE', 'YO', 'U', 'WEO', 'WE', 'WI', 'YU', 'EU', 'YI', 'I'];
const HANGUL_T = ['', 'G', 'GG', 'GS', 'N', 'NJ', 'NH', 'D', 'L', 'LG', 'LM', 'LB', 'LS', 'LT', 'LP', 'LH', 'M', 'B', 'BS', 'S', 'SS', 'NG', 'J', 'C', 'K', 'T', 'P', 'H'];

const hangulName = (cp) => {
  const i = cp - 0xAC00;
  const n = HANGUL_L[Math.floor(i / 588)] + HANGUL_V[Math.floor((i % 588) / 28)] + HANGUL_T[i % 28];
  return `Hangul Syllable ${n[0]}${n.slice(1).toLowerCase()}`;
};

/** Builds the lookup once (≈60k names); returns hex ("0041", "1F600") → name or undefined. */
export const createNameLookup = () => inOneGo(readNames());
/** The same as a generator, for pieces.js: reading them all takes a slow phone a tenth of a second. */
export const readNames = function* () {
  const map = new Map();
  let cp = 0;
  let start = 0;
  while (start < NAMES.length) {
    let end = NAMES.indexOf('\n', start);
    if (end < 0) end = NAMES.length;
    const tab = NAMES.indexOf('\t', start);
    cp += tab === start ? 1 : parseInt(NAMES.slice(start, tab), 16);
    map.set(cp, NAMES.slice(tab + 1, end));
    start = end + 1;
    if (map.size % 500 === 0) yield map.size;
  }
  const ranges = RANGES.split(';').map(r => {
    const [a, b, p] = r.split(',');
    return [parseInt(a, 16), parseInt(b, 16), PREFIXES[Number(p)]];
  });

  return (hex) => {
    if (!hex) return undefined;
    const c = parseInt(hex, 16);
    const direct = map.get(c);
    if (direct) return direct;
    if (c >= 0xAC00 && c <= 0xD7A3) return hangulName(c);
    let lo = 0, hi = ranges.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const [a, b, prefix] = ranges[mid];
      if (c < a) hi = mid - 1;
      else if (c > b) lo = mid + 1;
      else return `${prefix}-${c.toString(16).toUpperCase().padStart(4, '0')}`;
    }
    return undefined;
  };
};
