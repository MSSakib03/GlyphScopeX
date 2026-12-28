// Nastaliq that steps down: attachment from the strokes, forms before certain letters, dots that keep apart; other fonts are left alone.
import { describe, it, expect, beforeAll } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { compileProject, resolveContours } from '../src/fontlab/engine/project.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { setType } from '../src/fontlab/engine/fontTypes.js';
import { shapeWords } from '../src/fontlab/engine/collisions.js';
import { reachOf, roomSaid, withRoom } from '../src/fontlab/engine/lineRoom.js';
import { WORDS, addedBy, dotWhite, dotsLeft, dotsNear, dotsOf, followEnds, moveEnd, nearName, nearWorth, openTips, shownBesides, tipsToOpen, withNastaliq } from '../src/fontlab/engine/nastaliq.js';
import { buildFontFile } from '../src/fontlab/labExport.js';
import { glyphPath, shownFont } from '../src/fontlab/labUtils.js';
import { layoutEditText } from '../src/editor/textLine.js';
import { layoutLine, getHarfBuzz } from '../src/utils/hb.js';
import { glyphWord } from '../src/studio/glyphWords.js';
import { ghostText } from '../src/studio/ghost.js';
import { pagesFor } from '../src/studio/scriptTools.js';
import NastaliqForms from '../src/studio/NastaliqForms.jsx';
import { inkOf, nastaliqFont } from './nastaliq-hand.js';

let p; let hb; const gidOf = (q, name) => q.glyphs.findIndex(g => !g.removed && g.name === name);
beforeAll(async () => { await loadPathOps(); hb = await getHarfBuzz(); p = await nastaliqFont(); p = followAll(p, openTips(p).project); }, 60000);
const set = (q, words, buffer = compileProject(q)) => { const w = withNastaliq(q); return shapeWords(hb, buffer, words).map(l => l.glyphs.map(g => ({ ...g, name: w.glyphs[g.gid].name, at: w.glyphs[g.gid] }))); };

describe('words that step down', () => {
  it('each letter stands higher than the one after it, exit on entry, and the last on the line', () => {
    set(p, ['نستعلیق', 'محبت', 'بچے', 'تعلیم']).forEach((l) => { // (from the left: the last letter comes first)
      expect(l[0].y).toBe(0); for (let i = 1; i < l.length; i++) expect(l[i].y).toBeGreaterThan(l[i - 1].y);
      for (let i = 1; i < l.length; i++) { const { exit } = l[i].at.meta.curs; const { entry } = l[i - 1].at.meta.curs; expect(Math.abs(l[i].x + exit[0] - l[i - 1].x - entry[0])).toBeLessThanOrEqual(1); expect(Math.abs(l[i].y + exit[1] - l[i - 1].y - entry[1])).toBeLessThanOrEqual(1); }
    });
  });
  it('after a letter that does not join the next group begins again on the line', () => { const [l] = set(p, ['پاکستان']); expect(l.map(g => g.name.split('.').pop())).toEqual(['uni0646', 'fina', 'medi', 'medi', 'init', 'fina', 'init']); expect(l.filter(g => /fina$|^uni0646$/.test(g.name)).map(g => g.y)).toEqual([0, 0, 0]); });
  it('the font file that is saved and the preview set a word the same', async () => {
    const words = ['نستعلیق', 'پاکستان', 'محبت', 'کتاب']; const file = await buildFontFile(p, { format: 'ttf' }).then(x => x.buffer || x.bytes || x); const place = (b) => shapeWords(hb, b, words).map(l => l.glyphs.map(g => [Math.round(g.x), Math.round(g.y)])); expect(place(file)).toEqual(place(await shownFont(p)));
  });
});

describe('where a letter is entered and left', () => {
  it('is proposed from the stroke, goes along with a letter that is moved, and stays where a hand put it', () => {
    const i = gidOf(p, 'uni0633.medi'); const { entry, exit } = p.glyphs[i].meta.curs; expect(entry[0]).toBeGreaterThan(exit[0]); expect(entry[1]).toBeGreaterThan(exit[1]);
    const q = followAll(p, moveEnd(p, i, 'exit', [exit[0] + 7, exit[1] - 9])); expect(q.glyphs[i].meta.curs.exit).toEqual([exit[0] + 7, exit[1] - 9]); expect(q.glyphs[gidOf(q, 'uni0634.medi')].meta.curs.exit).toEqual([exit[0] + 7, exit[1] - 9]); // (ش is built on it)
    const up = (z) => followAll(z, { ...z, glyphs: z.glyphs.map((g, k) => (k === i ? { ...g, contours: g.contours.map(c => c.map(a => ({ ...a, y: a.y + 40 }))) } : g)) }); expect(up(q).glyphs[i].meta.curs.exit).toEqual([exit[0] + 7, exit[1] + 31]);
    expect(followAll(q, moveEnd(q, i, 'exit', null)).glyphs[i].meta.curs.exit).toEqual(exit);
  });
  it('dots written in one go above a letter are no place to enter it', () => {
    const i = gidOf(p, 'uni0639.medi'); const was = p.glyphs[i].meta.curs; const q = followAll(p, inkOf(p, i, [[[40, 480], [180, 500]]])); expect(q.glyphs[i].contours.length).toBeGreaterThan(p.glyphs[i].contours.length); expect(q.glyphs[i].meta.curs.entry).toEqual(was.entry); expect(q.glyphs[i].meta.curs.exit).toEqual(was.exit);
  });
  it('two dots written in one go may be bigger than the tooth they stand over, or under', () => {
    const alone = (name) => { const i = gidOf(p, name); const g = { ...p.glyphs[i], components: [], contours: [], meta: { ...p.glyphs[i].meta, built: undefined, live: undefined, curs: undefined } }; return [i, { ...p, glyphs: p.glyphs.map((q, k) => (k === i ? g : q)) }]; };
    [['uni062A.medi', 300], ['uni06CC.medi', -170]].forEach(([name, y]) => {
      const [i, empty] = alone(name); const tooth = followAll(empty, inkOf(empty, i, [[[224, 160], [170, 60], [102, 30]]])); const was = tooth.glyphs[i].meta.curs; expect(was.entry[0]).toBeGreaterThan(was.exit[0]);
      const dotted = followAll(tooth, inkOf(tooth, i, [[[0, y], [130, y + 8], [260, y + 16]]])); expect(dotted.glyphs[i].contours.length).toBeGreaterThan(tooth.glyphs[i].contours.length); expect(dotted.glyphs[i].meta.curs).toEqual(was);
    });
  });
  it('strokes run on where they join: no tip and no turned pen is left there', async () => { const raw = await nastaliqFont(); expect(tipsToOpen(raw)).toBeGreaterThan(20); expect(tipsToOpen(p)).toBe(0); }, 60000);
  it('goes when the font becomes another type', () => { const q = followAll(p, setType(p, 'Arab', 'naskh')); expect(q.glyphs.some(g => g.meta?.curs)).toBe(false); expect(withNastaliq(q)).toBe(q); });
});

describe('forms before certain letters', () => {
  it('are taken by every letter of the shape, before their group only', () => {
    const first = (w) => set(p, [w])[0].pop().name; expect(first('بر')).toMatch(/^uni0628\.re(\.d\w+)?\.init$/); expect(first('تر')).toMatch(/^uni062A\.re/); expect(first('نژ')).toMatch(/^uni0646\.re/); expect(first('با')).toMatch(/\.tall/); expect(first('بع')).toMatch(/^uni0628(\.d\w+)?\.init$/); expect(first('یس')).toMatch(/\.seen/);
  });
  it('a last ی changes the letter before it, a middle one does not', () => { expect(set(p, ['پتی'])[0][1].name).toMatch(/\.ye\./); expect(set(p, ['پتیب'])[0].some(g => /\.ye\./.test(g.name))).toBe(false); });
  it('a form that is not drawn is not used', async () => { const q = await nastaliqFont('nastaliq', { near: false }); expect(addedBy(q).near).toBe(0); expect(set(q, ['بر'])[0].pop().name).toMatch(/^uni0628(\.d\w+)?\.init$/); }, 60000);
  it('the list has the most useful first, few enough to draw', () => { const l = nearWorth(); expect(l.length).toBeGreaterThan(10); expect(l.length).toBeLessThan(60); expect(l[0].shape).toBe(0x066E); expect(l.every((x, i) => !i || x.worth <= l[i - 1].worth)).toBe(true); });
  it('are called by what they are, and the pale letter shows what follows', () => { const g = p.glyphs[gidOf(p, 'uni066E.re.init')]; expect(nearName(g.name)).toEqual({ root: 'uni066E', group: 're', form: 'init' }); expect(glyphWord(p, g)).toBe('ٮ at the start, before ر'); expect(ghostText(p, g)).toBe('ٮر'); });
});

describe('dots', () => {
  it('keep their white in every everyday word the font can write', () => {
    const has = new Set(p.glyphs.flatMap(g => g.unicodes)); const words = WORDS.filter(w => [...w].every(c => has.has(c.codePointAt(0)))); expect(words.length).toBeGreaterThan(90); const lines = shapeWords(hb, compileProject(p), words);
    expect(dotWhite(p)).toBeGreaterThanOrEqual(15); expect(lines.flatMap(l => dotsNear(p, l).map(x => `${l.text} ${x.a} ${x.b} ${x.white}`))).toEqual([]);
  });
});

describe('dots before a last ے', () => {
  const words = ['پے', 'چے', 'چپے', 'لیے', 'پیے', 'بچے', 'نیچے'];
  it('three dots go below its long tail where there is no room above it, clear of it; two and one, which have room, stay', async () => {
    expect(dotsLeft(p)).toEqual([]); const lines = shapeWords(hb, compileProject(p), words); expect(lines.flatMap(l => dotsNear(p, l).map(x => `${l.text} ${x.a} ${x.b} ${x.white}`))).toEqual([]);
    const low = (q) => ([a, b]) => { const w = withNastaliq(q); const box = (g) => { const y = resolveContours(w, gidOf(w, g.name)).flat().map(q => q.y + g.y); return [Math.min(...y), Math.max(...y)]; }; return box(b)[0] < box(a)[0]; }; // (from the left: ے first)
    expect(set(p, ['پے', 'چے', 'لیے', 'بے']).map(low(p))).toEqual([true, false, false, false]);
    const raw = await nastaliqFont(); expect(dotsLeft(raw).filter(x => x.b === 'uni06D2.fina')).toEqual([]); expect(set(raw, ['پے', 'چے', 'لیے', 'بے']).map(low(raw))).toEqual([true, true, false, false]); // (with tips at the joins the letters stand closer: no room for چ either)
  });
  it('no other pair is moved further than before, and the line that is told counts the low dots', () => {
    const far = withNastaliq(p).rules.filter(r => r.kind === 'near').flatMap(r => r.cases.flatMap(c => c.to.map((n, i) => [n, c.from[i], c.next || c.before]))).filter(([n]) => +(/\.dm?\d+_(\d+)/.exec(n)?.[1] || 0) > 5);
    expect(far.map(([, from, by]) => `${from} ${by}`).sort()).toEqual(['uni067E.init uni06D2.fina', 'uni067E.ye.medi uni06D2.fina']);
    const buffer = compileProject(p); const bottom = (w) => reachOf(p, shapeWords(hb, buffer, [w])).bottom.y; expect(bottom('پے')).toBeLessThan(bottom('لے') - 50); const lines = shapeWords(hb, buffer, words); const r = withRoom(p, roomSaid(p, reachOf(p, lines)).want); expect(roomSaid(r, reachOf(r, lines)).fits).toBe(true); expect(-r.os2.usWinDescent).toBeLessThanOrEqual(reachOf(p, lines).bottom.y);
  });
});

describe('what is a dot, and how far it looks', () => {
  const redraw = (name, strokes, q = p) => { const i = gidOf(q, name); const bare = { ...q, glyphs: q.glyphs.map((g, k) => (k === i ? { ...g, components: [], contours: [], meta: { ...g.meta, built: undefined, live: undefined, curs: undefined } } : g)) }; return [followAll(bare, inkOf(bare, i, strokes)), i]; };
  const TOOTH = [[190, 130], [130, 70], [96, 120], [70, 50], [0, 10]]; const STEM = [[620, 90], [520, 40], [330, 10], [130, 30], [20, 120]]; const UP = [[500, 420], [520, 200], [500, 40]];
  it('the arm of ک and both of گ belong to the letter, loose or joined, long or short', () => {
    ['uni06A9.init', 'uni06A9.medi', 'uni06A9.fina', 'uni06AF.init', 'uni06AF.medi', 'uni06AF.fina'].forEach(n => expect([n, dotsOf(p, gidOf(p, n)).marks.length]).toEqual([n, 0]));
    const loose = [[[790, 640], [660, 570], [560, 500]]]; const second = [[[830, 720], [700, 650], [600, 580]]];
    [[['uni06A9.fina', [STEM, UP, ...loose]]], [['uni06A9.fina', [STEM, UP, [[760, 580], [630, 510], [500, 420]]]]], [['uni06A9.fina', [STEM, UP, [[600, 520], [560, 490]]]]], [['uni06AF.fina', [STEM, UP, ...loose, ...second]]]].flat().forEach(([n, strokes]) => { const [q, i] = redraw(n, strokes); expect(dotsOf(q, i).marks).toEqual([]); expect(withNastaliq(q).glyphs.some(g => /^uni06(A9|AF)\.d.*fina$/.test(g.name))).toBe(false); });
  });
  it('ل before a last ک moves nothing and is not left over', () => { const w = withNastaliq(p); expect(w.glyphs.some(g => /^uni06(A9|AF|44)\..*d\d/.test(g.name))).toBe(false); expect(dotsLeft(p)).toEqual([]); set(p, ['ملک', 'کلک', 'فلک']).forEach(l => expect(l[0].name).toBe('uni06A9.fina')); });
  it('a big dot, two in one go and three in one go are dots', () => {
    [[[[90, 300], [90, 303]], 200], [[[20, 300], [120, 306]], 0], [[[0, 300], [70, 350], [150, 300], [220, 330]], 0]].forEach(([line, fat]) => { const i = gidOf(p, 'uni062A.medi'); const [q] = redraw('uni062A.medi', [TOOTH]); const r = followAll(q, inkOf(q, i, [line], fat || undefined)); const got = dotsOf(r, i); expect(got.marks.length).toBe(1); expect(got.marks[0].yMin).toBeGreaterThan(got.letter.yMax - 60); });
  });
  it('the marks of ٹ ڈ ڑ are marks still, ھ and ہ have none', () => {
    ['uni0679.init', 'uni0688.fina', 'uni0691.fina'].filter(n => gidOf(p, n) > 0 && resolveContours(p, gidOf(p, n)).length).forEach(n => expect([n, dotsOf(p, gidOf(p, n)).marks.length]).toEqual([n, 1]));
    const [q, i] = redraw('uni0637.medi', [[[260, 60], [150, 20], [0, 0]], [[120, 560], [130, 380], [124, 150]]].filter(() => gidOf(p, 'uni0637.medi') > 0)); if (i > 0) expect(dotsOf(q, i).marks).toEqual([]);
  });
  it('dots are kept from letters further on too: چپے in letters that stand close', async () => {
    const raw = await nastaliqFont(); const words = ['چپے', 'اپنے', 'پتے', 'پیے', 'منزل', 'ایک', 'نیچے']; const buffer = compileProject(raw); const lines = shapeWords(hb, buffer, words); expect(lines.flatMap(l => dotsNear(raw, l).map(x => `${l.text} ${x.a} ${x.b} ${x.white}`))).toEqual([]);
    const w = withNastaliq(raw); const last = w.rules.filter(r => r.kind === 'near' && r.cases[0].of); expect(last).toHaveLength(1); expect(last[0].cases.some(c => c.next.length === 2)).toBe(true); expect(last[0].cases.every(c => c.from.length === c.to.length && c.of.length === c.to.length)).toBe(true);
    expect(withNastaliq(p).rules.some(r => r.kind === 'near' && r.cases[0].of)).toBe(false); // (where strokes run on there is nothing for it to do)
  }, 60000);
});

describe('long words, the line of text, the page', () => {
  it('the line that is told holds them', () => { const q = p; const lines = shapeWords(hb, compileProject(q), ['نستعلیق', 'پیچ']); const far = reachOf(q, lines); const said = roomSaid(q, far); expect(far.top.y).toBeGreaterThan(900); expect(said.fits).toBe(false); const r = withRoom(q, said.want); expect(roomSaid(r, reachOf(r, lines)).fits).toBe(true); });
  it('a letter made for the font only is shown as it is and opens what was drawn for it', () => {
    const buffer = compileProject(p); const { items } = layoutEditText([{ type: 'text', text: 'تر' }], p, t => layoutLine(hb, buffer, t, { fontSize: 1000 })); const it0 = items.find(x => x.own !== undefined); expect(p.glyphs[it0.gid].name).toBe('uni066E.re.init'); expect(glyphPath(p, it0.own).length).toBeGreaterThan(glyphPath(p, it0.gid).length); expect(resolveContours(p, it0.own)).toEqual([]); expect(shownBesides(p, 1)).toBe(null);
  });
  it('the page is offered in a Nastaliq font only, and says what there is', () => { expect(pagesFor(p, 'Arab').some(x => x.id === 'nastaliq')).toBe(true); expect(pagesFor(setType(p, 'Arab', 'naskh'), 'Arab').some(x => x.id === 'nastaliq')).toBe(false); const html = renderToString(<NastaliqForms project={p} apply={() => {}} onOpen={() => {}} ready />).replace(/<!-- -->/g, ''); expect(html).toMatch(/\d+ of \d+ drawn/); expect(html).toContain('data-end="entry"'); });
});

describe('every other font', () => {
  it.each(['naskh', 'kufi', 'modern'])('%s gets nothing of this: no places, no glyphs, no rules', async (type) => {
    const q = await nastaliqFont(type, { near: false }); expect(q.glyphs.some(g => g.meta?.curs)).toBe(false); expect(withNastaliq(q)).toBe(q); expect(followEnds(q, { ...q })).toMatchObject({ glyphs: q.glyphs }); const l = shapeWords(hb, compileProject(q), ['نستعلیق', 'محبت']); expect(l.every(w => w.glyphs.every(g => g.y === 0 && g.gid < q.glyphs.length))).toBe(true);
  }, 60000);
});
