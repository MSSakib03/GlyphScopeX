// The collision finder's words and list (S23): what is set, what is found in a font whose letters overlap, how it is sorted and drawn.
import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import * as opentype from 'opentype.js';
import { getHarfBuzz } from '../src/utils/hb.js';
import { createFont, METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';
import { compileProject } from '../src/fontlab/engine/project.js';
import { setOutline, setSpacing } from '../src/fontlab/engine/edits.js';
import { setSource } from '../src/fontlab/engine/source.js';
import { collisionMemory, shapeWords, wordCollisions } from '../src/fontlab/engine/collisions.js';
import { collisionWords, standsApart, newHits, addHits, sortHits, hitText, hitFrame, filterHits } from '../src/studio/collisionWords.js';
import CollisionsPage, { HitPicture } from '../src/studio/CollisionsPage.jsx';

const box = (x0, x1, y0 = 0, y1 = 500) => [[{ x: x0, y: y0, on: true }, { x: x1, y: y0, on: true }, { x: x1, y: y1, on: true }, { x: x0, y: y1, on: true }]];
const gidOf = (p, ch) => p.glyphs.findIndex(g => g.unicodes.includes(ch.codePointAt(0)));
const make = (chars) => createFont({ family: 'Hits', upm: 1000, metrics: METRIC_PRESETS.latin, cps: [...chars].map(c => c.codePointAt(0)), opentype, parseCff: (b) => opentype.parse(b) });
const draw = (p, ch, contours, advance) => { const gid = gidOf(p, ch); return setSpacing(setOutline(p, gid, { contours, components: [] }), gid, { advance }); };
/** r reaches 60 units past its width, j begins 60 units before its own: set together they overlap; n stands clear of both. */
const overlapping = async () => { let p = await make('rjn'); p = draw(p, 'r', box(80, 460), 400); p = draw(p, 'j', box(-60, 200), 300); return draw(p, 'n', box(80, 420), 500); };
const run = async (p, opts = {}) => {
  const hb = await getHarfBuzz(); const words = collisionWords(p, opts); const memory = collisionMemory(p); const hits = newHits();
  shapeWords(hb, compileProject(p), words.map(w => w.text)).forEach((w, i) => addHits(hits, w, wordCollisions(memory, w, { gap: opts.gap || 0, bases: words[i].bases }), words[i].from));
  return { words, rows: sortHits(hits.rows) };
};

describe('the words that are set', () => {
  it('letters that stand apart are set each beside each; typed texts come first', async () => {
    const p = setSource(await overlapping(), { textHistory: ['jar rn'] });
    const words = collisionWords(p, { texts: ['nrn run'] });
    expect(words.slice(0, 2).map(w => [w.text, w.from, w.bases])).toEqual([['nrn', 'typed', true], ['rn', 'typed', true]]); // (run and jar have letters the font lacks)
    const pairs = words.filter(w => w.from === 'pairs').map(w => w.text);
    expect(pairs).toHaveLength(8); expect(pairs).toContain('rj'); expect(pairs).toContain('nn'); expect(pairs).not.toContain('rn'); // (rn was typed already: no word twice)
    expect(new Set(words.map(w => w.text)).size).toBe(words.length);
  });
  it('a script with a headline gets its conjuncts, the reph with every sign and each sign on each letter, not letter beside letter', async () => {
    let p = await make('করি\u09CD\u09C0\u0981'); [...'করি\u09CD\u09C0\u0981'].forEach((ch, i) => { p = draw(p, ch, box(40, 300 + i), 400); });
    const words = collisionWords(p); const texts = words.map(w => w.text);
    expect(standsApart('Beng')).toBe(false); expect(standsApart('Latn')).toBe(true); expect(standsApart('Arab')).toBe(false);
    expect(words.every(w => !w.bases)).toBe(true); expect(words.some(w => w.from === 'pairs')).toBe(false);
    expect(texts).toContain('র্কি'); expect(texts).toContain('র্কী'); expect(texts).toContain('র্ক');
    expect(texts).toContain('কিক'); expect(texts).toContain('রঁক'); expect(texts).toContain('ক্র'); expect(texts).toContain('ক্রি');
    expect(collisionWords(p, { most: 10 })).toHaveLength(10);
  });
});

describe('what is found', () => {
  it('two letters that overlap when set together are found, with the place; letters that stand clear are not', async () => {
    const p = await overlapping(); const { rows, words } = await run(p);
    expect(words.length).toBeGreaterThan(8); expect(words.some(w => /[Hm]/.test(w.text))).toBe(false); // no word with a letter the font lacks
    expect(rows).toHaveLength(1);
    const [r] = rows; const name = (ch) => p.glyphs[gidOf(p, ch)].name;
    expect(r).toMatchObject({ text: 'rj', kind: 'overlap', distance: 0, names: [name('r'), name('j')], from: 'pairs', count: 1, dx: 400, dy: 0 });
    expect(r.x).toBeGreaterThanOrEqual(340); expect(r.x).toBeLessThanOrEqual(460); // where r's ink and j's ink lie on each other
    expect(hitText(r, n => (n === name('r') ? 'r' : 'j'))).toBe('r touches j');
    const f = hitFrame(r, 1000); expect(f.size).toBe(600); expect(r.x).toBeGreaterThan(f.x); expect(r.x).toBeLessThan(f.x + f.size);
  });
  it('a gap lists the near ones too, the touching ones first, a place in several words once', async () => {
    const p = setSource(await overlapping(), { textHistory: ['nrj'] }); const { rows } = await run(p, { gap: 150 });
    expect(rows[0]).toMatchObject({ kind: 'overlap', count: 2 }); // rj, and rj inside nrj
    expect(rows.slice(1).every(r => r.kind === 'near' && r.distance > 0 && r.distance <= 150)).toBe(true); expect(rows.length).toBeGreaterThan(1);
    expect(rows.map(r => r.distance)).toEqual(rows.map(r => r.distance).slice().sort((a, b) => a - b));
    expect(hitText(rows[1])).toMatch(/comes within \d+ of/);
  });
});

describe('the Collisions view', () => {
  it('says what it does before it has looked, and draws the place of a row', async () => {
    const p = await overlapping(); const html = renderToString(<CollisionsPage project={p} />).replace(/<!-- -->/g, '');
    expect(html).toContain('Find collisions'); expect(html).toContain('only touching'); expect(html).toContain('Nothing looked at yet.');
    const { rows } = await run(p); const pic = renderToString(<HitPicture project={p} row={rows[0]} />);
    expect(pic.match(/<path/g)).toHaveLength(2); expect(pic).toContain('translate(400 0)'); expect(pic).toContain('stroke-red-500');
  });
});

describe('finding a row', () => {
  it('keeps the rows with a glyph or a word', () => {
    const rows = [{ text: 'no', names: ['uni006E', 'uni006F'] }, { text: 'রকি', names: ['reph', 'uni09BF'] }];
    const show = (n) => ({ uni006E: 'n', uni006F: 'o', uni09BF: 'ি' }[n] || n);
    expect(filterHits(rows, '', show)).toHaveLength(2); expect(filterHits(rows, 'n', show)).toEqual([rows[0]]);
    expect(filterHits(rows, 'reph', show)).toEqual([rows[1]]); expect(filterHits(rows, 'রকি', show)).toEqual([rows[1]]); expect(filterHits(rows, 're', show)).toEqual([rows[1]]); expect(filterHits(rows, 'x', show)).toEqual([]);
  });
});
