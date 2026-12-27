// Shapes and pictures out of a PDF: plain, packed, in a form, with a list of objects packed together, by a drawing program and by Word.
import { describe, it, expect } from 'vitest';
import { deflateSync } from 'node:zlib';
import { readPdf } from '../src/fontlab/engine/pdfRead.js';
import { pdfTrouble, isPdf } from '../src/studio/pdfFile.js';

const bytes = (parts) => Uint8Array.from(Buffer.concat(parts.map(p => (typeof p === 'string' ? Buffer.from(p, 'latin1') : Buffer.from(p)))));
/** A PDF of objects: { n: 'dictionary text' } or { n: [dictionary text without >>, stream bytes] }. */
const pdf = (objs, tail = 'trailer << /Root 1 0 R >>\n%%EOF') => bytes(['%PDF-1.5\n', ...Object.entries(objs).flatMap(([n, o]) => (Array.isArray(o) ? [`${n} 0 obj\n${o[0]} /Length ${o[1].length} >>\nstream\n`, o[1], '\nendstream\nendobj\n'] : [`${n} 0 obj\n${o}\nendobj\n`])), tail]);
const page = (content, { res = '', extra = {}, packed = true } = {}) => pdf({ 1: '<< /Type /Catalog /Pages 2 0 R >>', 2: '<< /Type /Pages /Kids [3 0 R] /Count 1 /MediaBox [0 0 200 300] >>', 3: `<< /Type /Page /Parent 2 0 R /Contents 4 0 R /Resources << ${res} >> >>`, 4: packed ? ['<< /Filter /FlateDecode', deflateSync(Buffer.from(content))] : ['<<', Buffer.from(content)], ...extra });
const box = (c) => [Math.min(...c.map(q => q.x)), Math.min(...c.map(q => q.y)), Math.max(...c.map(q => q.x)), Math.max(...c.map(q => q.y))].map(v => Math.round(v * 100) / 100);

describe('shapes of a PDF', () => {
  it('filled ones with y from the top, curves as curves, and moved by the matrix', async () => {
    const [p] = await readPdf(page('q 2 0 0 2 10 20 cm 0 g 0 0 m 10 0 l 10 5 5 10 0 10 c h f Q 50 50 20 10 re f')); expect([p.width, p.height]).toEqual([200, 300]); expect(p.contours).toHaveLength(2); expect(p.contours[0].filter(q => q.cubic)).toHaveLength(2); expect(p.contours[0][0]).toMatchObject({ x: 10, y: 280, on: true }); expect(box(p.contours[1])).toEqual([50, 240, 70, 250]); expect(pdfTrouble([p])).toBe(null);
  });
  it('white shapes, lines, a cut and the paper behind are left out', async () => { const [p] = await readPdf(page('1 g 0 0 9 9 re f 0.5 g 0 0 200 300 re f 0 0 0 1 k 10 10 30 30 re f 0 0 m 5 5 l S 1 1 5 5 re W n', { packed: false })); expect(p.contours).toHaveLength(1); expect(p.strokes).toBe(1); });
  it('in a form, and with objects packed together', async () => {
    const [p] = await readPdf(page('q 1 0 0 1 100 0 cm /F1 Do Q', { res: '/XObject << /F1 5 0 R >>', extra: { 5: ['<< /Type /XObject /Subtype /Form /Matrix [1 0 0 1 0 50] /BBox [0 0 10 10] /Filter /FlateDecode', deflateSync(Buffer.from('0 0 10 10 re f'))] } })); expect(box(p.contours[0])).toEqual([100, 240, 110, 250]);
    const inner = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /MediaBox [0 0 100 100] >>', '<< /Type /Page /Contents 4 0 R >>']; let off = 0; const head = inner.map((s, i) => { const h = `${i + 1} ${off}`; off += s.length + 1; return h; }).join(' '); const all = `${head} ${inner.join(' ')}`; const [q] = await readPdf(pdf({ 9: [`<< /Type /ObjStm /N 3 /First ${head.length + 1} /Filter /FlateDecode`, deflateSync(Buffer.from(all))], 4: ['<<', Buffer.from('10 10 5 5 re f')] }, '%%EOF')); expect(box(q.contours[0])).toEqual([10, 85, 15, 90]);
  });
  it('text is not read, and that is said', async () => { const pages = await readPdf(page('BT /F1 12 Tf (abc) Tj ET')); expect(pages[0].text).toBe(true); expect(pdfTrouble(pages)).toMatch(/text into outlines/); });
  it('a locked file, one that is none, and nonsense are refused in plain words', async () => { await expect(readPdf(pdf({ 1: '<< /Type /Catalog >>' }, 'trailer << /Encrypt 7 0 R /Root 1 0 R >>'))).rejects.toThrow(/password/); await expect(readPdf(bytes(['hello']))).rejects.toThrow('That is not a PDF.'); await expect(readPdf(bytes(['%PDF-1.4 1 0 obj << /A [[[[ (( << >> endobj']))).rejects.toThrow(/No page/); expect(isPdf({ name: 'a.PDF', type: '' })).toBe(true); });
});
describe('pictures of a PDF', () => {
  const img = (dict, data) => page('/I Do', { res: '/XObject << /I 5 0 R >>', extra: { 5: [`<< /Subtype /Image ${dict}`, data] } });
  it('a JPEG as it is; grey, one bit and a palette as RGB', async () => {
    const jpeg = Buffer.from([255, 216, 255, 1, 2, 3]); expect((await readPdf(img('/Width 2 /Height 2 /Filter /DCTDecode', jpeg)))[0].pictures[0].jpeg).toEqual(Uint8Array.from(jpeg));
    expect([...(await readPdf(img('/Width 2 /Height 1 /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode', deflateSync(Buffer.from([0, 200])))))[0].pictures[0].rgb]).toEqual([0, 0, 0, 200, 200, 200]); expect([...(await readPdf(img('/Width 3 /Height 1 /ColorSpace /DeviceGray /BitsPerComponent 1', Buffer.from([0b10100000]))))[0].pictures[0].rgb]).toEqual([255, 255, 255, 0, 0, 0, 255, 255, 255]); expect([...(await readPdf(img('/Width 2 /Height 1 /ColorSpace [/Indexed /DeviceRGB 1 <010203040506>] /BitsPerComponent 8', Buffer.from([1, 0]))))[0].pictures[0].rgb]).toEqual([4, 5, 6, 1, 2, 3]);
    expect([...(await readPdf(img('/Width 2 /Height 2 /ColorSpace /DeviceGray /BitsPerComponent 8 /DecodeParms << /Predictor 15 /Columns 2 >> /Filter /FlateDecode', deflateSync(Buffer.from([1, 10, 5, 2, 1, 1])))))[0].pictures[0].rgb].filter((_, i) => i % 3 === 0)).toEqual([10, 15, 11, 16]);
  });
  it('one packed for fax is counted as not read', async () => { const pages = await readPdf(img('/Width 2 /Height 1 /Filter /CCITTFaxDecode', Buffer.from([0]))); expect(pages[0].unread).toBe(1); expect(pdfTrouble(pages)).toMatch(/PNG or JPEG/); });
});
