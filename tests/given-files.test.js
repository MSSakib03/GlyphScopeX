// What the tool gives away beside the font itself: the specimen page, the web kit's page and CSS, and tables for a spreadsheet.
import fs from 'node:fs';
import { describe, it, expect, beforeAll } from 'vitest';
import * as opentype from 'opentype.js';
import JSZip from 'jszip';
import { createFont } from '../src/fontlab/engine/newFont.js';
import { openProject } from '../src/fontlab/engine/project.js';
import { renameFamily, setOutline } from '../src/fontlab/engine/edits.js';
import { setKern } from '../src/fontlab/engine/kerning.js';
import { featuresOf, specimenHtml, specimenOf } from '../src/fontlab/specimenPage.js';
import { buildWebKit } from '../src/fontlab/labExport.js';
import { cssQuoted } from '../src/utils/utils.js';
import { csvCell, toCsv } from '../src/utils/csv.js';

const parseCff = b => opentype.parse(b); const metrics = { ascender: 900, descender: -350, lineGap: 0, xHeight: 500, capHeight: 700 };
const box = [[{ x: 50, y: 0, on: true }, { x: 50, y: 600, on: true }, { x: 450, y: 600, on: true }, { x: 450, y: 0, on: true }]];
const drawn = async (cps, family = 'T') => { let p = await createFont({ family, metrics, cps, opentype, parseCff }); p.glyphs.forEach((g, i) => { if (g.unicodes.some(c => c > 32)) p = setOutline(p, i, { contours: box }); }); return p; };
let kolmi; let latin;
beforeAll(async () => {
  const b = fs.readFileSync('fonts/kolmi/dist/Kolmi-Regular.ttf'); kolmi = await openProject(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), { parseCff });
  latin = await drawn([32, ...Array.from({ length: 26 }, (_, i) => 97 + i), ...Array.from({ length: 26 }, (_, i) => 65 + i), 0x2E]);
}, 60000);

describe('The specimen page', () => {
  it('names the kerning, and the features the opened font brought', () => {
    expect(featuresOf(latin)).toEqual([]); expect(featuresOf(setKern(latin, 'A', 'V', -50)).map(f => f.tag)).toEqual(['kern']);
    expect(featuresOf(kolmi).map(f => f.tag)).toEqual(expect.arrayContaining(['akhn', 'rphf', 'mark', 'kern']));
  });
  it('sets only what the font can draw: no sign and no word of another font', () => {
    const [{ text }] = specimenOf(latin).samples; expect(text).toBe('The quick brown fox jumps over the lazy dog. Sphinx of black quartz judge my vow');
  });
  it('is as high in a line as the font is, and lists the characters of a right-to-left font from the right', async () => {
    const html = specimenHtml(kolmi, null); const lh = +/\.fall span\{[^}]*line-height:([\d.]+)/.exec(html)[1]; expect(lh * kolmi.upm).toBeGreaterThanOrEqual(Math.min(3 * kolmi.upm, kolmi.hhea.ascender - kolmi.hhea.descender) - 6);
    const he = await drawn([...'אבגדהוזחטיכלמנסעפצקרשתםןףץך'].map(c => c.codePointAt(0))); expect(specimenHtml(he, null)).toContain('<p class="f chars" dir="rtl">'); expect(html).toContain('<p class="f chars">');
  });
  it('a name with quotes, brackets and the end of a comment stays a name', () => {
    const html = specimenHtml(renameFamily(latin, 'O"N </style> & \\ */ <b>', 'Regular'), 'AAAA'); expect(html.match(/<\/style>/g)).toHaveLength(1); expect(html).toContain('<h1>O&quot;N &lt;/style&gt; &amp; \\ */ &lt;b&gt; Regular</h1>');
  });
});

it('the web kit: a name that would end a comment does not spoil the CSS', async () => {
  const { blob } = await buildWebKit(renameFamily(latin, 'A */ B', 'Regular'), { stem: 'kit #1' }); const zip = await JSZip.loadAsync(await blob.arrayBuffer()); const css = await zip.file('kit #1.css').async('string'); const html = await zip.file('index.html').async('string');
  expect(css.replace(/\/\*[\s\S]*?\*\//, '').trim().startsWith('@font-face')).toBe(true); expect(css).toContain('font-family: "A */ B"'); expect(css).toContain('url("kit%20%231.woff2")'); expect(html).toContain('href="kit%20%231.css"'); expect(html).not.toContain('judge my vow!');
}, 30000);

describe('Tables for a spreadsheet', () => {
  it('no cell is run as a formula, and numbers and lone signs stay', () => {
    expect(['=1+1', '+A', '-foo', '@x', '\tx'].map(v => csvCell(v))).toEqual(["'=1+1", "'+A", "'-foo", "'@x", "'\tx"]);
    expect([-50, '-50', '+3.5', '=', '-', '@', 0, null, undefined, 'ক্ষ'].map(v => csvCell(v))).toEqual(['-50', '-50', '+3.5', '=', '-', '@', '0', '', '', 'ক্ষ']);
  });
  it('quotes what a comma, a quote or a line end would break', () => {
    expect(toCsv([['a', 'b,c', 'd"e', 'f\rg', 'h\ni']])).toBe('a,"b,c","d""e","f\rg","h\ni"'); expect(toCsv([['"', -5]], { always: true })).toBe('"""","-5"');
  });
});

it('a name in CSS stays inside its quotes and inside the style sheet', () => { expect(cssQuoted("O'N </style>\\ x\ny")).toBe("O\\'N \\3c /style>\\\\ x y"); });
