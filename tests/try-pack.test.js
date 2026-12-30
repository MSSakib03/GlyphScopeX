// The pack for trying a font in apps: what it holds, that its sample is only what the font writes and joins, and that Word can read its document.
import fs from 'node:fs';
import { beforeAll, describe, it, expect } from 'vitest';
import * as opentype from 'opentype.js';
import JSZip from 'jszip';
import { compileProject, openProject } from '../src/fontlab/engine/project.js';
import { chooseLicence } from '../src/fontlab/engine/licence.js';
import { buildTryPack, tryDocx, tryRows, tryText } from '../src/fontlab/tryPack.js';
import { makeTestFontBuffer } from './fixture.js';

const parseCff = (b) => opentype.parse(b); const row = (groups, script, label) => groups.find(g => g.script === script)?.rows.find(r => r.label === label)?.text || '';
let kolmi; beforeAll(async () => { const b = Buffer.from(JSON.parse(fs.readFileSync('fonts/kolmi/dist/Kolmi.gsx', 'utf8')).font, 'base64'); kolmi = await openProject(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), { parseCff }); });

describe('A pack to try the font in apps', () => {
  it('holds the font, the sample as text and for Word, the checklist and the licence', async () => {
    const { blob, fileName } = await buildTryPack(chooseLicence(kolmi, 'ofl', { owner: 'A', year: 2026 }), { stem: 'Kolmi', parseCff }); expect(fileName).toBe('Kolmi-try.zip');
    const zip = await JSZip.loadAsync(await blob.arrayBuffer()); expect(Object.keys(zip.files).sort()).toEqual(['Checklist.html', 'Kolmi.ttf', 'OFL.txt', 'Sample text.docx', 'Sample text.txt']);
    const font = await openProject(await zip.file('Kolmi.ttf').async('arraybuffer'), { parseCff }); const has = new Set(font.glyphs.flatMap(g => g.unicodes));
    const text = await zip.file('Sample text.txt').async('string'); const bn = [...text].filter(c => c >= '\u0980' && c <= '\u09FF'); expect(bn.length).toBeGreaterThan(200); expect(bn.filter(c => !has.has(c.codePointAt(0)))).toEqual([]);
    expect(text).toContain('কি'); expect(text).toContain('র্ক'); expect(text).toContain('ক্ষ'); expect(text).toContain('Vowel signs\r\n'); expect(text).toContain('০১২৩৪৫৬৭৮৯');
    expect(text.indexOf('Bengali script')).toBeLessThan(text.indexOf('Latin'));
    const page = await zip.file('Checklist.html').async('string'); ['Windows', 'Mac', 'Android', 'Word'].forEach(n => expect(page).toContain(`<h2>${n}</h2>`)); expect(page).toContain('ক্ষ'); expect(page).not.toMatch(/https?:\/\//); expect(page).toContain('headline runs on');
    const doc = await JSZip.loadAsync(await zip.file('Sample text.docx').async('arraybuffer')); const xml = await doc.file('word/document.xml').async('string'); expect(xml).toContain('w:cs="Kolmi"'); expect(xml).toContain('ক্ষ'); expect(xml).toContain('<w:cs/>');
  }, 60000);
  it('leaves out clusters that do not join, and says nothing of conjuncts when none can be told', async () => {
    const groups = await tryRows(kolmi, texts => texts.filter(t => t === 'ক্ষ')); expect(row(groups, 'Beng', 'Conjuncts')).toBe('ক্ষ'); expect(row(groups, 'Beng', 'Small forms below, above and beside')).toBe('');
    expect((await tryRows(kolmi)).flatMap(g => g.rows.map(r => r.label))).not.toContain('Conjuncts');
  });
  it('is short for a font of a few Latin letters, and a name with signs in it breaks neither the page nor the document', async () => {
    const p = await openProject(makeTestFontBuffer(), { parseCff }); const groups = await tryRows(p, t => t); expect(groups[0].script).toBe('Latn'); expect(groups[0].rows).toHaveLength(1); expect(tryText('X', groups).startsWith('\uFEFFX\r\n')).toBe(true);
    const odd = { ...p, names: p.names.map(n => ([1, 16].includes(n.nameID) ? { ...n, value: 'A & <B> "C"' } : n)) }; const xml = await (await JSZip.loadAsync(await tryDocx(odd, groups))).file('word/document.xml').async('string');
    expect(xml).toContain('A &amp; &lt;B&gt; &quot;C&quot;'); expect(xml).not.toContain('<B>'); const open = (xml.match(/<w:[a-zA-Z]+[^>]*[^/]>|<w:[a-z]>/g) || []).length; expect((xml.match(/<\/w:/g) || []).length).toBe(open); expect(compileProject(p).byteLength).toBeGreaterThan(0);
  });
});
