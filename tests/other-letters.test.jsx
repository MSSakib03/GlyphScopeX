// Letters of other languages in Forms: folded by groups, found by language or letter. The forms of single languages on the Design page: several at once.
// Letters without a code in "Add glyphs".
import React from 'react';
import { beforeAll, describe, expect, it } from 'vitest';
import { renderToString } from 'react-dom/server';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';
import { moreLetters } from '../src/fontlab/engine/families.js';
import { startFont } from '../src/studio/startFont.js';
import { findLetters, otherLetters } from '../src/studio/letterGroups.js';
import { waysHere } from '../src/studio/waysHere.js';
import OtherLetters from '../src/studio/OtherLetters.jsx';
import { typedGlyphs, withTyped } from '../src/studio/noCode.js';

beforeAll(() => loadPathOps());
const font = async (picks) => (await startFont({ picks, metrics: METRIC_PRESETS.latin })).project;

describe('letters of other languages', () => {
  it('every one stands in a group, each language once, and nothing is offered twice', async () => {
    const p = await font(['lang:ar']); const all = moreLetters(p); const groups = otherLetters('Arab', all); expect(all.length).toBeGreaterThan(150); expect(new Set(groups.flatMap(g => g.cps))).toEqual(new Set(all)); expect(groups.length).toBeLessThan(16);
    const langs = groups.flatMap(g => g.languages.map(l => l.code)); expect(new Set(langs).size).toBe(langs.length); expect(groups.find(g => g.id === 'reach:urdu').languages.map(l => l.code)).toContain('skr'); expect(groups.find(g => g.id === 'none').languages).toEqual([]);
    expect(findLetters(groups, 'saraiki').map(l => l.code)).toEqual(['skr']); expect(findLetters(groups, 'ݨ').map(l => l.code)).toEqual(expect.arrayContaining(['pa-Arab', 'skr'])); expect(findLetters(groups, 'xyzzy')).toEqual([]);
  }, 30000);
  it('the page shows the groups folded, no letter to press', async () => { const html = renderToString(<OtherLetters project={await font(['lang:ar'])} script="Arab" onMake={() => {}} />); expect(html).toContain('data-group="reach:urdu"'); expect(html).not.toContain('Add this letter'); expect(html).not.toContain('data-language'); }, 30000);
});
it('the Design page knows what each language would give, and ticks those of the font', async () => {
  const { gives, asked } = waysHere(await font(['lang:ar', 'reach:urdu', 'lang:sd', 'lang:en', 'lang:tr'])); expect(gives.urdu).toBe('۴ ۶ ۷'); expect(gives.sindhi).toBe('۴ ۶ ۷ م'); expect(gives.turkish).toBeUndefined(); expect(asked).toEqual({ 'arab-forms': 'urdu+sindhi' });
}, 30000);
it('typed text brings letters without a code with their parts, and nothing of the kind from Bengali syllables', async () => {
  const p = await font(['lang:en']); const { list, noCode, fresh } = typedGlyphs('ɛ̃ i̋ e\u0301', p); expect(list.flatMap(x => x.unicodes).sort((a, b) => a - b)).toEqual([0xE9, 0x131, 0x25B, 0x303, 0x30B]); expect(fresh).toEqual(['ɛ̃', 'i̋']);
  const q = withTyped(p, list, noCode); const own = q.glyphs.slice(p.glyphs.length).filter(g => g.meta?.built); expect(own.map(g => g.meta.built.base)).toEqual([list.find(x => x.unicodes[0] === 0x25B).name, list.find(x => x.unicodes[0] === 0x131).name]); const again = typedGlyphs('ɛ̃ i̋', q); expect([again.list.length, again.fresh.length]).toEqual([0, 0]);
  const bn = typedGlyphs('\u09DF\u09BF \u0995\u09BF', p); expect(bn.noCode).toEqual([]); expect(bn.list.flatMap(x => x.unicodes)).toContain(0x9DF);
}, 30000);
