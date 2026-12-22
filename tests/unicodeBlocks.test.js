import { describe, it, expect } from 'vitest';
import { UNICODE_BLOCKS, blockOf, blockByName, assignedIn, blockCoverage, coverageOfBlock, scriptOfBlock, blockRangeLabel } from '../src/fontlab/engine/unicodeBlocks.js';
import { targetSet, glyphListForCps } from '../src/studio/glyphSets.js';

describe('Unicode blocks', () => {
  it('lists every block, in order, without overlaps', () => {
    expect(UNICODE_BLOCKS.length).toBeGreaterThanOrEqual(338);
    for (let i = 1; i < UNICODE_BLOCKS.length; i++) {
      expect(UNICODE_BLOCKS[i].start, UNICODE_BLOCKS[i].name).toBeGreaterThan(UNICODE_BLOCKS[i - 1].end);
      expect(UNICODE_BLOCKS[i].end).toBeGreaterThanOrEqual(UNICODE_BLOCKS[i].start);
    }
    expect(new Set(UNICODE_BLOCKS.map(b => b.name)).size).toBe(UNICODE_BLOCKS.length);
  });

  it('finds the block of a code point in any plane', () => {
    expect(blockOf(0x0995).name).toBe('Bengali');
    expect(blockOf(0x0628).name).toBe('Arabic');
    expect(blockOf(0x4E2D).name).toBe('CJK Unified Ideographs');
    expect(blockOf(0x1820).name).toBe('Mongolian');
    expect(blockOf(0xAC00).name).toBe('Hangul Syllables');
    expect(blockOf(0x1E900).name).toBe('Adlam');
    expect(blockOf(0x20000).name).toBe('CJK Unified Ideographs Extension B');
    expect(blockOf(0x41).name).toBe('Basic Latin');
    expect(blockOf(0x2FE0)).toBeNull(); // between blocks
  });

  it('finds a block by name, loosely', () => {
    expect(blockByName('Bengali').start).toBe(0x0980);
    expect(blockByName('latin-1 supplement').start).toBe(0x0080);
    expect(blockByName('Latin_1_Supplement').start).toBe(0x0080);
    expect(blockByName('nope')).toBeNull();
    expect(blockRangeLabel(blockByName('Bengali'))).toBe('U+0980–U+09FF');
  });

  it('gives the assigned characters of a block', () => {
    const bn = assignedIn(blockByName('Bengali'));
    expect(bn).toContain(0x0995);
    expect(bn).not.toContain(0x0984); // unassigned
    expect(bn.length).toBeGreaterThan(90);
    expect(bn.length).toBeLessThan(128);
    const latin = assignedIn(blockByName('Basic Latin'));
    expect(latin.length).toBe(95); // controls left out
    expect(latin[0]).toBe(0x20);
    expect(assignedIn(blockByName('High Surrogates'))).toEqual([]);
    expect(assignedIn(blockByName('Private Use Area'))).toEqual([]);
    expect(assignedIn(blockByName('Private Use Area'), { includePrivate: true }).length).toBe(6400);
    expect(assignedIn(blockByName('Hangul Syllables')).length).toBe(11172);
    expect(assignedIn('Adlam')).toContain(0x1E900);
  });

  it('knows the script of a block', () => {
    expect(scriptOfBlock(blockByName('Bengali'))).toBe('Beng');
    expect(scriptOfBlock(blockByName('Arabic'))).toBe('Arab');
    expect(scriptOfBlock(blockByName('Mongolian'))).toBe('Mong');
    expect(scriptOfBlock(blockByName('General Punctuation'))).toBe('Zyyy');
  });

  it('measures what a font has of each block', () => {
    const project = {
      glyphs: [
        { name: '.notdef', unicodes: [] },
        { name: 'A', unicodes: [0x41] },
        { name: 'ka', unicodes: [0x0995] },
        { name: 'kha', unicodes: [0x0996] },
        { name: 'ga', unicodes: [0x0997], removed: true },
        { name: 'beh', unicodes: [0x0628] },
      ],
    };
    const rows = blockCoverage(project);
    expect(rows.map(r => r.block.name)).toEqual(['Basic Latin', 'Arabic', 'Bengali']);
    const bn = rows.find(r => r.block.name === 'Bengali');
    expect(bn.have).toBe(2);
    expect(bn.total).toBe(assignedIn('Bengali').length);
    expect(bn.missing).toContain(0x0997); // removed glyphs don't count
    expect(bn.missing).not.toContain(0x0995);
    expect(bn.missing.length).toBe(bn.total - 2);
    expect(coverageOfBlock(project, 'Basic Latin').have).toBe(1);
    expect(coverageOfBlock(project, 'Thai').have).toBe(0);
  });

  it('makes a target set and new glyphs from a block', () => {
    const t = targetSet('block:Bengali');
    expect(t.script).toBe('Beng');
    expect(t.cps).toContain(0x0995);
    const list = glyphListForCps([0x0995, 0x0996, 0x41], { glyphs: [{ name: 'A', unicodes: [0x41] }] });
    expect(list.map(g => g.unicodes[0])).toEqual([0x0995, 0x0996]);
  });
});
