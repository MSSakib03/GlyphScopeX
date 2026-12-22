// Unicode blocks, for building or growing a font block by block (like FontLab's Font Map or the
// categories of Glyphs' sidebar), for any script. The block list itself lives in src/blocks.js
// (every block of Unicode 16.0 and the newer ones, planes 0 to 16); which code points are
// assigned characters comes from the browser's own Unicode data (\p{Cn}), so no table is needed.

import { UNICODE_BLOCKS as BLOCKS } from '../../blocks';
import { scriptOf } from './scripts';

/** Every Unicode block, in code point order: { name, start, end }. */
export const UNICODE_BLOCKS = BLOCKS.map(b => ({ name: b.name, start: b.start, end: b.end }))
  .sort((a, b) => a.start - b.start);

const BY_NAME = new Map(UNICODE_BLOCKS.map(b => [b.name.toLowerCase(), b]));
const looseName = (s) => String(s || '').toLowerCase().replace(/[\s_-]+/g, '');
const BY_LOOSE = new Map(UNICODE_BLOCKS.map(b => [looseName(b.name), b]));

/** The block a code point is in, or null (binary search). */
export const blockOf = (cp) => {
  let lo = 0; let hi = UNICODE_BLOCKS.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const b = UNICODE_BLOCKS[mid];
    if (cp < b.start) hi = mid - 1;
    else if (cp > b.end) lo = mid + 1;
    else return b;
  }
  return null;
};

/** A block by its name ('Bengali', 'cjk unified ideographs'; spaces, case, - and _ are ignored as Unicode allows). */
export const blockByName = (name) => BY_NAME.get(String(name || '').toLowerCase()) || BY_LOOSE.get(looseName(name)) || null;

/** True for blocks that hold no characters of their own (surrogates) or only private use. */
export const isPrivateBlock = (b) => /Private Use|Surrogates/.test(b?.name || '');

const RE_SKIP = /^[\p{Cn}\p{Cs}\p{Cc}]$/u;
const RE_PRIVATE = /^\p{Co}$/u;
const cache = new Map();

/**
 * The assigned characters of a block, in order: unassigned code points, surrogates and controls are
 * left out, and private use too unless `includePrivate`.
 * @returns {number[]}
 */
export const assignedIn = (block, { includePrivate = false } = {}) => {
  const b = typeof block === 'string' ? blockByName(block) : block;
  if (!b) return [];
  const key = `${b.start}|${includePrivate ? 1 : 0}`;
  if (cache.has(key)) return cache.get(key);
  const out = [];
  if (!/Surrogates/.test(b.name) && (includePrivate || !/Private Use/.test(b.name))) {
    for (let cp = b.start; cp <= b.end; cp++) {
      const ch = String.fromCodePoint(cp);
      if (RE_SKIP.test(ch)) continue;
      if (!includePrivate && RE_PRIVATE.test(ch)) continue;
      out.push(cp);
    }
  }
  cache.set(key, out);
  return out;
};

/** How many characters a block has (assigned, not private use). */
export const blockSize = (block) => assignedIn(block).length;

const scriptCache = new Map();
/** The script most of a block's characters are in ('Beng', 'Arab', 'Hani'), or 'Zyyy' for shared symbols and punctuation. */
export const scriptOfBlock = (block) => {
  const b = typeof block === 'string' ? blockByName(block) : block;
  if (!b) return 'Zyyy';
  if (scriptCache.has(b.start)) return scriptCache.get(b.start);
  const n = new Map();
  const cps = assignedIn(b);
  // a sample is enough for the big blocks
  const step = Math.max(1, Math.floor(cps.length / 48));
  let seen = 0;
  for (let i = 0; i < cps.length; i += step) {
    seen++;
    const id = scriptOf(cps[i]);
    if (id !== 'Zyyy' && id !== 'Zinh' && id !== 'Zzzz') n.set(id, (n.get(id) || 0) + 1);
  }
  // a script owns the block when at least half its characters are in it (else: shared signs)
  const best = [...n.entries()].sort((x, y) => y[1] - x[1])[0];
  const id = best && best[1] * 2 >= seen ? best[0] : 'Zyyy';
  scriptCache.set(b.start, id);
  return id;
};

/**
 * For every block the font has a character in: { block, have, total, missing: cps[] }, in block
 * order. `have` counts the font's characters in the block (private use included in private blocks);
 * `total` and `missing` count the block's assigned characters.
 */
export const blockCoverage = (project) => {
  const byBlock = new Map();
  (project?.glyphs || []).forEach((g) => {
    if (!g || g.removed) return;
    (g.unicodes || []).forEach((cp) => {
      const b = blockOf(cp);
      if (!b) return;
      if (!byBlock.has(b)) byBlock.set(b, new Set());
      byBlock.get(b).add(cp);
    });
  });
  return [...byBlock.entries()].sort((x, y) => x[0].start - y[0].start).map(([block, cps]) => {
    const all = assignedIn(block);
    const missing = all.filter(cp => !cps.has(cp));
    const total = isPrivateBlock(block) ? cps.size : all.length;
    return { block, have: cps.size, total: Math.max(total, cps.size), missing };
  });
};

/** How many of a block's characters a font has: { have, total, missing }. */
export const coverageOfBlock = (project, block) => {
  const b = typeof block === 'string' ? blockByName(block) : block;
  if (!b) return { have: 0, total: 0, missing: [] };
  const has = new Set();
  (project?.glyphs || []).forEach((g) => { if (g && !g.removed) (g.unicodes || []).forEach(cp => { if (cp >= b.start && cp <= b.end) has.add(cp); }); });
  const all = assignedIn(b);
  return { have: has.size, total: Math.max(all.length, has.size), missing: all.filter(cp => !has.has(cp)) };
};

/** U+0980–U+09FF */
export const blockRangeLabel = (b) => `U+${b.start.toString(16).toUpperCase().padStart(4, '0')}–U+${b.end.toString(16).toUpperCase().padStart(4, '0')}`;
