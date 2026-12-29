// A PDF where a picture is asked for: its page as a picture file. A scan is taken as it is; a page of drawn shapes is painted
// dark on white, large enough to be traced.

import { readPdf } from '../fontlab/engine/pdfRead';
import { contoursToPath } from '../fontlab/engine/outline';

export const isPdf = (f) => !!f && (f.type === 'application/pdf' || /\.pdf$/i.test(f.name || ''));
export const PDF_ACCEPT = 'application/pdf,.pdf';
/** What a page holds that can be used here, or why it cannot, in words. */
export const pdfTrouble = (pages) => (pages.some(p => p.contours.length || p.pictures.length) ? null : pages.some(p => p.text) ? 'This PDF holds only text set in a font. Turn the text into outlines in the program that made it, and save it again.' : pages.some(p => p.strokes) ? 'This PDF holds only lines. Turn the strokes into outlines in your drawing program first.' : pages.some(p => p.unread) ? 'The picture in this PDF is packed in a way that cannot be read here. Save it as a PNG or JPEG.' : 'Nothing drawn was found in this PDF.');
const SIDE = 2400; const canvasOf = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
const toFile = (c, name) => new Promise((ok, no) => c.toBlob(b => (b ? ok(new File([b], name, { type: 'image/png' })) : no(new Error('The page could not be made into a picture.'))), 'image/png'));
/** A picture turned clockwise by 0, 90, 180 or 270 degrees, as its page is. `negative`: with light and dark changed about. */
const turned = (from, turn, negative = false) => { const c = turn % 180 === 0 ? canvasOf(from.width, from.height) : canvasOf(from.height, from.width); const x = c.getContext('2d'); x.translate(c.width / 2, c.height / 2); x.rotate((turn * Math.PI) / 180); x.drawImage(from, -from.width / 2, -from.height / 2); if (negative) { x.globalCompositeOperation = 'difference'; x.fillStyle = '#fff'; x.fillRect(-c.width, -c.height, 2 * c.width, 2 * c.height); } return c; };
/** The first page with something on it, as a picture file. Throws in plain words. */
export const pdfPicture = async (file) => {
  const pages = await readPdf(new Uint8Array(await file.arrayBuffer())); const why = pdfTrouble(pages); if (why) throw new Error(why); const page = pages.find(p => p.pictures.length || p.contours.length); const base = (file.name || 'page').replace(/\.pdf$/i, '');
  const pic = page.pictures.slice().sort((a, b) => b.w * b.h - a.w * a.h)[0]; if (pic && !(page.contours.length > 3 && pic.w * pic.h < 4e4)) { if (pic.jpeg) { const jpeg = new File([pic.jpeg], `${base}.jpg`, { type: 'image/jpeg' }); return page.turn || pic.negative ? toFile(turned(await createImageBitmap(jpeg), page.turn, pic.negative), `${base}.png`) : jpeg; } const c = canvasOf(pic.w, pic.h); const d = new ImageData(pic.w, pic.h); for (let i = 0; i < pic.w * pic.h; i++) { d.data[i * 4] = pic.rgb[i * 3]; d.data[i * 4 + 1] = pic.rgb[i * 3 + 1]; d.data[i * 4 + 2] = pic.rgb[i * 3 + 2]; d.data[i * 4 + 3] = 255; } c.getContext('2d').putImageData(d, 0, 0); return toFile(page.turn ? turned(c, page.turn) : c, `${base}.png`); }
  const k = SIDE / Math.max(page.width, page.height); const c = canvasOf(Math.round(page.width * k), Math.round(page.height * k)); const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.scale(k, k); x.fillStyle = '#000'; x.fill(new Path2D(contoursToPath(page.contours, 3))); return toFile(c, `${base}.png`);
};
