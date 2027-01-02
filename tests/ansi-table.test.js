// A font of 256 places by the person's own table. The tables here are invented.
import fs from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import * as opentype from 'opentype.js';
import { EXAMPLE_TABLE, codeOfChar, decodeTable, readAnsiTable, unicodeOfCode } from '../src/fontlab/engine/ansiTable.js';
import { ansiSource, buildAnsiFont, nameTrouble, readInto } from '../src/fontlab/ansiExport.js';
import { openProject, familyName, resolveContours, styleName } from '../src/fontlab/engine/project.js';
import { renameFamily, setNames, setOS2, transformGlyphs } from '../src/fontlab/engine/edits.js';
import { buildVariable, guessDesignSpace } from '../src/fontlab/engine/variable.js';
import { buildFontFile } from '../src/fontlab/labExport.js';
import { readSfnt } from '../src/fontlab/engine/sfnt.js';
import { getName, readName } from '../src/fontlab/engine/tables/name.js';
import { inkBounds } from '../src/fontlab/engine/project.js';
import { makeTestFontBuffer } from './fixture.js';

const parseCff = (b) => opentype.parse(b); const open = (b) => openProject(b, { parseCff });
const rows = (t) => readAnsiTable(t).rows.map(r => [r.code, r.text]);

describe('the table', () => {
  it('reads commas, semicolons, tabs, a heading, a BOM, quotes and every line end', () => {
    const want = [[65, 'ক'], [66, 'খ']];
    ['65,ক\n66,খ', '\uFEFFcode,characters\r\n65,ক\r\n66,খ\r\n', '65;ক\r66;খ', 'Code\tLetter\n0x41\tক\n0x42\tখ', '"65","ক"\n"66", "খ"', 'A,ক\nB,খ', '৬৫,ক\n৬৬,খ', 'letter,code\nক,65\nখ,66', 'hex;char\n41;ক\n42;খ', '65,U+0995\n66,U+0996'].forEach(t => expect(rows(t), t).toEqual(want));
    expect(rows('34,"\n35,#\n36,"x"')).toEqual([[34, '"'], [35, '#'], [36, 'x']]); expect(rows('34,""""\n44,","\n59,;')).toEqual([[34, '"'], [44, ','], [59, ';']]); expect(rows(',;ক\n;;খ')).toEqual([[44, 'ক'], [59, 'খ']]);
    expect(rows('65,A\n32," "')).toEqual([[65, 'A'], [32, ' ']]); expect(rows('1,ক\nq,খ')).toEqual([[49, 'ক'], [113, 'খ']]); expect(rows('€,ক\n“,খ')).toEqual([[128, 'ক'], [147, 'খ']]);
  });
  it('tells every line it can’t use, by number', () => {
    const t = readAnsiTable('code,what\n65,ক\n\n300,খ\nA5,গ\nlone\n,ঘ\n65,ঙ\n66,\n0,চ\nক,ছ\n-4,x\n13,y\n67,U+110000\n70,a,b'); expect(t.rows.map(r => r.code)).toEqual([65, 70]);
    expect(t.problems.map(p => p.line)).toEqual([4, 5, 6, 7, 8, 10, 11, 12, 13, 14]); expect(t.problems[1].why).toContain('0xA5'); expect(t.problems[4].why).toContain('line 2'); expect(t.rows[0].again).toEqual([8]);
    expect(t.notes.join(' ')).toMatch(/Line 1 is read as the heading.*other columns.*One line has a code and nothing beside it, and is passed over: 9\./);
    expect(readAnsiTable('65x,ক\n66,খ').problems[0].line).toBe(1); // a bad first line is no heading
  });
  it('a file in UTF-16, and one in neither', () => {
    const s = '65\tক'; const b = new Uint8Array(2 + s.length * 2); b.set([0xFF, 0xFE]); [...s].forEach((c, i) => { b[2 + i * 2] = c.charCodeAt(0) & 255; b[3 + i * 2] = c.charCodeAt(0) >> 8; });
    expect(rows(decodeTable(b).text)).toEqual([[65, 'ক']]); expect(decodeTable(Uint8Array.from([0x36, 0x2C, 0xE9])).guessed).toBe(true);
  });
  it('the codes 128 to 159 are those of Windows, and come back', () => {
    const high = '€\x81‚ƒ„…†‡ˆ‰Š‹Œ\x8DŽ\x8F\x90‘’“”•–—˜™š›œ\x9DžŸ'; for (let c = 0; c < 256; c++) { expect(unicodeOfCode(c)).toBe(c >= 128 && c < 160 ? high.charCodeAt(c - 128) : c); expect(codeOfChar(unicodeOfCode(c))).toBe(c); }
  });
});

/** The area and box of an outline: the same for the same drawing, whichever point it begins with. */
const near = (a, b, by = 1) => { if (!a || !b) { expect(!!a).toBe(!!b); return; } ['xMin', 'yMin', 'xMax', 'yMax'].forEach(k => expect(Math.abs(a[k] - b[k]), k).toBeLessThanOrEqual(by)); };
const points = (p, gid) => resolveContours(p, gid).map(c => c.map(q => [q.x, q.y, !!q.on]));
const byCode = async (buf) => { const p = await open(buf); return { p, at: (code) => p.glyphs.findIndex(g => g.unicodes.includes(unicodeOfCode(code))) }; };
const write = async (project, table, { location, ...o } = {}) => { const font = await ansiSource(project, { location, parseCff }); const read = await readInto(font, table); const buf = await buildAnsiFont(font, read.places, { name: 'Trial ANSI', ...o }); return { font, read, buf, ...await byCode(buf) }; };

describe('the font', () => {
  let kolmi; let got;
  const TABLE = ['code,what', '65,ক', '0x42,ক্ষ', '67,ি', '68,ু', '69,্য', '70,র্', '71,◌া', '72,্র', '73,ো', '74,ক্', '75,ঁ', '130,ন্ত্র', '200,খ', '201,ক', '202,no-such', '203,字', '255,।', '129,৳'].join('\n');
  beforeAll(async () => { const b = fs.readFileSync('fonts/kolmi/dist/Kolmi-Regular.ttf'); kolmi = await open(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); got = await write(kolmi, TABLE); }, 120000);

  it('each code has the drawing and the width of its source', () => {
    const { font, read, p, at } = got; let seen = 0;
    read.places.forEach((x) => {
      const gid = at(x.code); if (x.state !== 'ready') { expect(gid, x.code).toBe(-1); return; } seen++; expect(gid, x.code).toBeGreaterThan(0); expect(p.glyphs[gid].advance).toBe(x.advance);
      const want = x.parts.flatMap(g => points(font.p, g.gid).map(c => c.map(([a, b, on]) => [a + g.x, b + g.y, on]))); expect(points(p, gid), `code ${x.code}`).toEqual(want);
    });
    expect(seen).toBe(got.read.counts.ready); expect(at(65)).toBe(at(201)); // one drawing at two codes is there once
  });
  it('conjuncts and forms are the font’s own glyphs, and signs hang where they do on letters', () => {
    const { places, problems } = got.read; const one = (c) => { const x = places.get(c); expect(x.parts, `${x.text}: ${x.how}`).toHaveLength(1); return got.font.p.glyphs[x.parts[0].gid]; };
    expect(one(66).unicodes).toEqual([]); expect(one(130).unicodes).toEqual([]); expect(one(70).unicodes).toEqual([]); expect(one(69).unicodes).toEqual([]); expect(one(72).unicodes).toEqual([]);
    expect(one(67).unicodes).toContain(0x09BF); expect(places.get(67).how).toContain('before'); expect(one(71).unicodes).toContain(0x09BE);
    // under the letter that was typed before it: left of the pen
    const u = inkBounds(got.p, got.at(68)); expect(u.xMax).toBeLessThanOrEqual(60); expect(got.p.glyphs[got.at(68)].advance).toBe(places.get(68).advance);
    expect(places.get(73).state).toBe('missing'); expect(places.get(73).how).toContain('uni09C7 + uni09BE'); expect(problems.map(x => x.line)).toEqual([10, 16, 17]);
  });
  it('opens in opentype.js, with the maps, code page and names old programs read', () => {
    const f = opentype.parse(got.buf); const { tables } = readSfnt(got.buf); expect([...tables.keys()].sort().filter(t => ['GSUB', 'GPOS', 'GDEF', 'kern', 'fvar'].includes(t))).toEqual([]);
    got.read.places.forEach((x) => { if (x.state === 'ready') expect(f.charToGlyph(String.fromCharCode(unicodeOfCode(x.code))).advanceWidth).toBe(x.advance); });
    const v = new DataView(tables.get('cmap').buffer, tables.get('cmap').byteOffset); expect([v.getUint16(2), v.getUint16(4), v.getUint16(6), v.getUint16(12), v.getUint16(14)]).toEqual([2, 1, 0, 3, 1]);
    expect(f.tables.os2.ulCodePageRange1).toBe(1); expect(f.tables.os2.ulCodePageRange2).toBe(0); expect(f.tables.os2.ulUnicodeRange1).toBe(3); expect(f.tables.os2.fsType).toBe(kolmi.os2.fsType); expect(f.tables.os2.usWinAscent).toBe(kolmi.os2.usWinAscent);
    const names = readName(tables.get('name')); expect(getName(names, 1)).toBe('Trial ANSI'); [0, 13, 14].forEach(i => expect(getName(names, i)).toBe(getName(kolmi.names, i))); expect([...new Set(names.map(r => `${r.platformID} ${r.encodingID}`))].sort()).toEqual(['1 0', '3 1']); expect(names.some(r => r.platformID === 1 && r.nameID === 1 && r.value === 'Trial ANSI')).toBe(true); expect(names.some(r => [1, 3, 4, 6, 16].includes(r.nameID) && /Kolmi|কলমি/.test(r.value))).toBe(false);
  });
  it('the project stays as it is', async () => {
    const before = JSON.stringify(kolmi.glyphs.slice(0, 400)); const { glyphs, names, os2, raw } = kolmi; await write(kolmi, '65,ক্ষ\n66,ু', { hinting: 'auto', removeOverlaps: true });
    expect(kolmi.glyphs).toBe(glyphs); expect(kolmi.names).toBe(names); expect(kolmi.os2).toBe(os2); expect(kolmi.raw).toBe(raw); expect(JSON.stringify(kolmi.glyphs.slice(0, 400))).toBe(before);
  }, 60000);
});

describe('other sources', () => {
  const T = '65,A\n200,fi\n201,AV\n202,/V\n32,B';
  it('PostScript outlines become TrueType ones in the same place', async () => {
    const src = await open(makeTestFontBuffer()); expect(src.source).toBe('cff'); const { p, at, read, buf } = await write(src, T); expect(readSfnt(buf).tables.has('glyf')).toBe(true);
    const of = (n) => src.glyphs.findIndex(g => g.name === n); [[65, 'A'], [200, 'f_i'], [202, 'V'], [32, 'B']].forEach(([c, n]) => { near(inkBounds(p, at(c)), inkBounds(src, of(n))); expect(p.glyphs[at(c)].advance).toBe(src.glyphs[of(n)].advance); });
    const pair = read.places.get(201); expect(pair.parts.map(g => g.x)).toEqual([0, 600]); expect(pair.advance).toBe(1200); expect(read.places.get(32).warning).toBeTruthy();
  });
  it('a variable font at its default or at the chosen place', async () => {
    const light = setOS2(renameFamily(await open(makeTestFontBuffer()), 'Vary', 'Regular'), { usWeightClass: 400 }); const bold = setOS2(transformGlyphs(light, [2, 3, 4], { sx: 1.2 }, { scaleAdvance: true }), { usWeightClass: 700 });
    const { project } = buildVariable([light, bold], { ...guessDesignSpace([light, bold]), instances: [{ name: 'Regular', location: { wght: 400 } }, { name: 'Bold', location: { wght: 700 } }] });
    const a = await write(project, '65,A'); expect(a.p.glyphs[a.at(65)].advance).toBe(600); expect(styleName(a.p)).toBe('Regular');
    const b = await write(project, '65,A', { location: { wght: 700 } }); expect(b.p.glyphs[b.at(65)].advance).toBe(720); expect(styleName(b.p)).toBe('Bold'); expect(b.p.os2.usWeightClass).toBe(700); expect(readSfnt(b.buf).tables.has('fvar')).toBe(false); near(inkBounds(b.p, b.at(65)), inkBounds(bold, 2));
    const m = await write(project, '65,A', { location: { wght: 550 } }); expect(m.p.glyphs[m.at(65)].advance).toBe(660);
  });
  it('a missing space comes from the font, and the name must be its own', async () => {
    const src = await open(makeTestFontBuffer()); const { read, p, at } = await write(src, '65,A'); expect(p.glyphs[at(32)].advance).toBe(250); expect(at(160)).toBe(at(32)); expect(read.counts.asked).toBe(1);
    expect(nameTrouble(familyName(src), src).stop).toBeTruthy(); expect(nameTrouble('', src).stop).toBeTruthy(); expect(nameTrouble('কলমি ANSI', src).warn).toBeTruthy(); expect(nameTrouble('A name that is far too long for them', src).warn).toBeTruthy(); expect(nameTrouble('Test ANSI', src)).toBe(null);
  });
  it('a letter without a drawing is missing, a space is not', async () => {
    const src = await open(makeTestFontBuffer()); const p = { ...src, glyphs: src.glyphs.map(g => (g.name === 'V' ? { ...g, contours: [], edited: true } : g)) }; const { read, at } = await write(p, '65,V\n66,AV\n67," "\n68,A');
    expect([65, 66, 67, 68].map(c => read.places.get(c).state)).toEqual(['missing', 'missing', 'ready', 'ready']); expect(read.problems.map(x => x.line)).toEqual([1, 2]); expect(at(65)).toBe(-1);
  });
  it('the example is read whole', () => { const t = readAnsiTable(EXAMPLE_TABLE.map(r => r.join(',')).join('\n')); expect(t.rows).toHaveLength(EXAMPLE_TABLE.length - 1); expect(t.problems).toEqual([]); });
});

describe('other open fonts', () => {
  const from = async (file) => { const { woff2ToSfnt } = await import('../src/utils/woff2.js'); const b = fs.readFileSync(`public/models/${file}-400-normal.woff2`); return open(await woff2ToSfnt(b.buffer.slice(b.byteOffset, b.byteOffset + b.length))); };
  it('Devanagari: half forms and reph as they stand before a letter, conjuncts whole', async () => {
    const { font, read, p, at } = await write(await from('mukta-devanagari'), '65,क\n66,क्\n67,र्\n68,क्ष\n69,ि\n70,ु\n71,क्\u200C\n72,्र'); expect(read.problems).toEqual([]); const of = (c) => read.places.get(c); const name = (c) => of(c).parts.map(g => font.p.glyphs[g.gid].name).join(' ');
    [66, 67, 68].forEach((c) => { expect(of(c).parts, name(c)).toHaveLength(1); expect(font.p.glyphs[of(c).parts[0].gid].unicodes).toEqual([]); }); expect(of(66).advance).toBeLessThan(of(65).advance); expect(inkBounds(p, at(67)).xMax).toBeLessThanOrEqual(120); expect(of(71).parts.length).toBe(2); expect(of(69).how).toContain('before its letter');
  }, 30000);
  it('Bengali script in two other designs', async () => {
    for (const f of ['atma-bengali', 'galada-bengali']) {
      const { read, p, at, font } = await write(await from(f), '65,ক\n66,ক্ষ\n67,ু\n68,্য\n69,র্\n70,ঁ\n71,ি\n72,ো'); expect(read.problems.map(x => x.line), f).toEqual([8]);
      [66, 68, 69].forEach(c => expect(read.places.get(c).parts, `${f} ${c}`).toHaveLength(1)); const u = inkBounds(p, at(67)); expect((u.xMin + u.xMax) / 2, f).toBeLessThan(0);
    }
  }, 30000);
});
