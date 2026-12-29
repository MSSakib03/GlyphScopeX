// Letters from a PDF (T31): what a drawing program or a scanner saved in one. A small reader for two things only: the filled
// shapes of a page as outlines, and the pictures on it. Text set with a font is not read: its letters belong to that font, and
// a drawing program can turn text into outlines first. Files with a password are refused.

import { boundsOfContours } from './outline';
import { paintedOutline } from './painted';
import { loadPathOps } from './pathops';

const MOST = 60e6; const latin = (b, from = 0, to = b.length) => { let s = ''; for (let i = from; i < to; i += 8192) s += String.fromCharCode(...b.subarray(i, Math.min(to, i + 8192))); return s; };
class Name { constructor(n) { this.name = n; } }
class Ref { constructor(n) { this.num = n; } }
const nameOf = (v) => (v instanceof Name ? v.name : null);

/** Reads values out of PDF text: numbers, names, strings, lists, dictionaries, references; anything else is an operator ({ op }). */
class Reader {
  constructor(s, at = 0) { this.s = s; this.at = at; }
  skip() { const { s } = this; for (;;) { const c = s.charCodeAt(this.at); if (c === 37) { while (this.at < s.length && s[this.at] !== '\n' && s[this.at] !== '\r') this.at++; } else if (c <= 32) this.at++; else return; if (this.at >= s.length) return; } }
  next(depth = 0) {
    this.skip(); const { s } = this; if (this.at >= s.length || depth > 60) return undefined; const c = s[this.at];
    if (c === '/') { const m = /[^\s()<>[\]{}/%]*/y; m.lastIndex = this.at + 1; const n = m.exec(s)[0]; this.at += 1 + n.length; return new Name(n.replace(/#([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))); }
    if (c === '(') { let d = 0; let i = this.at; for (; i < s.length; i++) { if (s[i] === '\\') i++; else if (s[i] === '(') d++; else if (s[i] === ')' && !--d) break; } const v = s.slice(this.at + 1, i); this.at = i + 1; return v; }
    if (c === '<' && s[this.at + 1] === '<') { this.at += 2; const out = new Map(); for (;;) { this.skip(); if (this.at >= s.length) return out; if (s[this.at] === '>') { this.at += 2; return out; } const k = this.next(depth + 1); if (!(k instanceof Name)) { if (k === undefined) return out; continue; } out.set(k.name, this.value(depth + 1)); } }
    if (c === '<') { const e = s.indexOf('>', this.at); const v = s.slice(this.at + 1, e < 0 ? s.length : e); this.at = e < 0 ? s.length : e + 1; return Uint8Array.from((v.replace(/[^0-9a-f]/gi, '').match(/..?/g) || []).map(h => parseInt(h.padEnd(2, '0'), 16))); }
    if (c === '[') { this.at++; const out = []; for (;;) { this.skip(); if (this.at >= s.length) return out; if (s[this.at] === ']') { this.at++; return out; } const v = this.value(depth + 1); if (v === undefined) return out; out.push(v); } }
    if (c === '>' || c === ']' || c === ')' || c === '{' || c === '}') { this.at++; return { op: c }; }
    const m = /[^\s()<>[\]{}/%]+/y; m.lastIndex = this.at; const w = m.exec(s)[0]; this.at += w.length; const n = Number(w); if (/^[-+.\d]/.test(w) && Number.isFinite(n)) return n; return w === 'true' ? true : w === 'false' ? false : w === 'null' ? null : { op: w };
  }
  /** As `next`, with "12 0 R" as one reference. */
  value(depth = 0) { const v = this.next(depth); if (Number.isInteger(v) && v >= 0) { const m = /\s+\d+\s+R(?![^\s()<>[\]{}/%])/y; m.lastIndex = this.at; const got = m.exec(this.s); if (got) { this.at += got[0].length; return new Ref(v); } } return v; }
}

/** Unpacked bytes. What came before a damaged end is kept. */
const inflate = async (bytes) => {
  const open = async (kind) => { const r = new Blob([bytes]).stream().pipeThrough(new DecompressionStream(kind)).getReader(); const parts = []; let n = 0; try { for (;;) { const { done, value } = await r.read(); if (done) break; parts.push(value); n += value.length; if (n > MOST * 4) throw new Error('too large'); } } catch { /* the end is damaged, or followed by a line break */ } const out = new Uint8Array(n); let at = 0; parts.forEach((p) => { out.set(p, at); at += p.length; }); return out; };
  const out = await open('deflate'); return out.length ? out : open('deflate-raw');
};
const predicted = (b, p) => {
  const get = (k, d) => (typeof p?.get(k) === 'number' ? p.get(k) : d); const kind = get('Predictor', 1); if (kind === 2 && get('BitsPerComponent', 8) === 8) { const n = get('Colors', 1); const row = get('Columns', 1) * n; const out = b.slice(); for (let i = 0; i < out.length; i++) if (i % row >= n) out[i] = (out[i] + out[i - n]) & 255; return out; } if (kind < 10) return b; const bpp = Math.max(1, (get('Colors', 1) * get('BitsPerComponent', 8)) >> 3); const w = Math.ceil((get('Columns', 1) * get('Colors', 1) * get('BitsPerComponent', 8)) / 8); const rows = Math.floor(b.length / (w + 1)); const out = new Uint8Array(rows * w);
  for (let y = 0; y < rows; y++) { const t = b[y * (w + 1)]; for (let x = 0; x < w; x++) { const v = b[y * (w + 1) + 1 + x]; const a = x >= bpp ? out[y * w + x - bpp] : 0; const u = y ? out[(y - 1) * w + x] : 0; const c = y && x >= bpp ? out[(y - 1) * w + x - bpp] : 0; const pa = Math.abs(u - c); const pb = Math.abs(a - c); const pc = Math.abs(a + u - 2 * c); out[y * w + x] = (v + (t === 1 ? a : t === 2 ? u : t === 3 ? (a + u) >> 1 : t === 4 ? (pa <= pb && pa <= pc ? a : pb <= pc ? u : c) : 0)) & 255; } } return out;
};
const ascii85 = (s) => { const out = []; let v = 0; let n = 0; for (const ch of s.replace(/^\s*<~/, '')) { if (ch === '~') break; if (/\s/.test(ch)) continue; if (ch === 'z' && !n) { out.push(0, 0, 0, 0); continue; } v = v * 85 + ch.charCodeAt(0) - 33; if (++n === 5) { out.push((v / 16777216) & 255, (v >> 16) & 255, (v >> 8) & 255, v & 255); v = 0; n = 0; } } if (n > 1) { for (let i = n; i < 5; i++) v = v * 85 + 84; [(v / 16777216) & 255, (v >> 16) & 255, (v >> 8) & 255].slice(0, n - 1).forEach(x => out.push(x)); } return Uint8Array.from(out); };

/** The objects of a file, found by looking for them (so a file with a damaged list of them opens as well). */
const openFile = async (bytes) => {
  if (bytes.length > MOST) throw new Error('This PDF is too large to read here.'); const s = latin(bytes); if (!/%PDF-/.test(s.slice(0, 1024))) throw new Error('That is not a PDF.'); const objs = new Map(); const re = /(?:^|[\r\n\s])(\d+)\s+(\d+)\s+obj\b/g; let m;
  while ((m = re.exec(s))) { const r = new Reader(s, re.lastIndex); const v = r.value(); r.skip(); let body = null; if (v instanceof Map && s.startsWith('stream', r.at)) { let a = r.at + 6; if (s[a] === '\r') a++; if (s[a] === '\n') a++; const len = v.get('Length'); let e = typeof len === 'number' && /^\s*endstream/.test(s.slice(a + len, a + len + 20)) ? a + len : s.indexOf('endstream', a); if (e < 0) e = s.length; body = [a, e]; re.lastIndex = e; } else re.lastIndex = Math.max(re.lastIndex, r.at); objs.set(Number(m[1]), { v, body, pos: m.index }); }
  const get = (v, d = 0) => (v instanceof Ref && d < 20 ? get(objs.get(v.num)?.v, d + 1) : v); const streamOf = (v) => (v instanceof Ref ? objs.get(v.num) : null);
  const filters = (v) => { const f = get(v.get('Filter')); const p = get(v.get('DecodeParms')); return (Array.isArray(f) ? f : f ? [f] : []).map((x, i) => [nameOf(get(x)), get(Array.isArray(p) ? p[i] : p)]); };
  /** The bytes of a stream, unpacked as far as this reader can: { bytes, left: the filter it could not undo, or null }. */
  const data = async (o) => { let b = o.raw || bytes.subarray(o.body[0], o.body[1]); for (const [f, p] of filters(o.v)) { if (f === 'FlateDecode' || f === 'Fl') { b = await inflate(b); if (p instanceof Map) b = predicted(b, new Map([...p].map(([k, x]) => [k, get(x)]))); } else if (f === 'ASCII85Decode' || f === 'A85') b = ascii85(latin(b)); else if (f === 'ASCIIHexDecode' || f === 'AHx') b = Uint8Array.from((latin(b).split('>')[0].replace(/\s/g, '').match(/..?/g) || []).map(h => parseInt(h.padEnd(2, '0'), 16))); else return { bytes: b, left: f }; } return { bytes: b, left: null }; };
  if ([...s.matchAll(/trailer\s*<</g)].some(t => new Reader(s, t.index + 7).value()?.has?.('Encrypt')) || [...objs.values()].some(o => o.v instanceof Map && nameOf(o.v.get('Type')) === 'XRef' && o.v.has('Encrypt'))) throw new Error('This PDF is locked with a password. Save it without one first.');
  // (a file saved again has the new objects after the old ones: the last one counts, packed or not)
  for (const o of [...objs.values()].sort((a, b) => a.pos - b.pos)) { if (!(o.v instanceof Map) || nameOf(o.v.get('Type')) !== 'ObjStm' || !o.body) continue; const { bytes: b, left } = await data(o); if (left) continue; const t = latin(b); const r = new Reader(t); const n = get(o.v.get('N')) || 0; const first = get(o.v.get('First')) || 0; const at = Array.from({ length: Math.min(n, 1e5) }, () => [r.next(), r.next()]); at.forEach(([num, off]) => { if (Number.isInteger(num) && Number.isInteger(off) && !(objs.get(num)?.pos > o.pos)) objs.set(num, { v: new Reader(t, first + off).value(), body: null, pos: o.pos }); }); }
  return { objs, get, streamOf, data, filters };
};

const mul = (a, b) => [a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3], a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]];
/** How light a colour is, 0 to 1, by how many numbers it has (grey, RGB, CMYK). */
const lightOf = (n) => (n.length === 1 ? n[0] : n.length === 3 ? n[0] * 0.3 + n[1] * 0.59 + n[2] * 0.11 : n.length === 4 ? (1 - n[3]) * (1 - (n[0] * 0.3 + n[1] * 0.59 + n[2] * 0.11)) : 0);

/** The same in a colour space given by name: inks of their own go from none (0) to full (1), Lab from 0 to 100, a palette is taken as ink. */
const lightIn = (n, kind) => (!n.length || kind === 'Indexed' ? 0 : kind === 'Separation' || kind === 'DeviceN' ? 1 - Math.max(...n) : kind === 'Lab' ? n[0] / 100 : lightOf(n));

const WHITE = [1, 1, 1];
/** A colour as painted.js takes it. What is all but white is the paper. */
const colourOf = (n, light) => (light >= 0.97 ? WHITE : n.length === 3 ? n : n.length === 4 ? n.slice(0, 3).map(v => (1 - v) * (1 - n[3])) : [light, light, light]);

/**
 * The pages of a PDF: outlines as contours with y down from the top of the page (as svgImport.js gives them), and its pictures.
 * @param {Uint8Array} bytes
 * @returns {Promise<{ width, height, turn, contours, strokes: number, text: boolean, pictures: { w, h, jpeg?: Uint8Array, negative?: boolean, rgb?: Uint8Array }[], unread: number }[]>}
 *   contours: what is seen of the shapes painted one over another (painted.js), as a glyph takes them; turn: how far the page is turned clockwise to be read (0, 90, 180, 270): done for the contours, still to do for the pictures; strokes: lines left out because only their stroke is painted; text: there is text, which is not read; unread: pictures packed in a way not read here
 */
export const readPdf = async (bytes, { most = 40 } = {}) => {
  const f = await openFile(bytes); const { get } = f; const pages = []; const seen = new Set();
  const walk = (ref, up) => { const v = get(ref); if (!(v instanceof Map) || seen.has(v) || pages.length >= most) return; seen.add(v); const own = new Map(up); ['Resources', 'MediaBox', 'CropBox', 'Rotate'].forEach((k) => { if (v.has(k)) own.set(k, v.get(k)); }); const kids = get(v.get('Kids')); if (Array.isArray(kids)) kids.forEach(k => walk(k, own)); else pages.push({ v, own }); };
  const root = [...f.objs.values()].map(o => o.v).filter(v => v instanceof Map && nameOf(v.get('Type')) === 'Catalog').at(-1); if (root) walk(root.get('Pages'), new Map()); if (!pages.length) f.objs.forEach((o) => { if (o.v instanceof Map && nameOf(o.v.get('Type')) === 'Page') walk(o.v, new Map()); }); if (!pages.length) throw new Error('No page was found in this PDF.');
  const out = [];
  for (const { v, own } of pages) {
    const box = (get(own.get('CropBox')) || get(own.get('MediaBox')) || [0, 0, 595, 842]).map(x => Number(get(x)) || 0); const [x0, y0, x1, y1] = [Math.min(box[0], box[2]), Math.min(box[1], box[3]), Math.max(box[0], box[2]), Math.max(box[1], box[3])]; const page = { width: x1 - x0, height: y1 - y0, turn: (((Math.round((Number(get(own.get('Rotate'))) || 0) / 90) * 90) % 360) + 360) % 360, contours: [], strokes: 0, text: false, pictures: [], unread: 0 }; const shapes = []; out.push(page);
    let budget = 4e5; const run = async (text, res, ctm0, depth, given = {}) => {
      const r = new Reader(text); let args = []; let g = { m: ctm0, colour: [0, 0, 0], ...given }; const stack = []; let path = []; let cur = null; let clip = false; const xo = get(get(res)?.get?.('XObject')); const spaces = get(get(res)?.get?.('ColorSpace')); const states = get(get(res)?.get?.('ExtGState')); const tint = (n, space) => { const light = lightIn(n, space); g = { ...g, space, colour: colourOf(['Separation', 'DeviceN', 'Lab', 'Indexed'].includes(space) ? [light] : n, light) }; }; const kindOf = (v) => { const x = get(v); return nameOf(x) || (Array.isArray(x) ? nameOf(get(x[0])) : null); };
      const P = (x, y, on = true) => { const [a, b, c, d, e, h] = g.m; const q = { x: a * x + c * y + e - x0, y: y1 - (b * x + d * y + h), on }; if (!on) q.cubic = true; return q; }; let px = 0; let py = 0; const start = (x, y) => { cur = [P(x, y)]; path.push(cur); px = x; py = y; };
      // where it is painted at all: white that is cut off by a window of its own, or shines through, may not hide what it lies on
      const window = () => { if (!clip) return; const c = path.length === 1 && path[0].length === 4 ? path[0] : null; const box = c && boundsOfContours([c]); const square = box && c.every(q => (q.x === box.xMin || q.x === box.xMax) && (q.y === box.yMin || q.y === box.yMax)); g = { ...g, inside: [...(g.inside || []), square ? box : null] }; };
      const hides = (cs) => { const b = boundsOfContours(cs); return !g.pale && !g.veiled && (g.inside || []).every(w => w && w.xMin <= b.xMin + 0.01 && w.xMax >= b.xMax - 0.01 && w.yMin <= b.yMin + 0.01 && w.yMax >= b.yMax - 0.01); };
      const paint = (fill, even = false) => { const contours = []; if (fill) path.forEach((c) => { if (c.length > 1 && c.at(-1).on && c.length > 2 && Math.hypot(c[0].x - c.at(-1).x, c[0].y - c.at(-1).y) < 1e-3) c.pop(); if (c.length > 2) contours.push(c); }); else page.strokes += path.length ? 1 : 0; if (contours.length && (g.colour !== WHITE || hides(contours))) shapes.push({ contours, colour: g.colour, even }); window(); path = []; cur = null; clip = false; };
      for (;;) {
        const t = r.next(); if (t === undefined || budget-- < 0) return; if (t === null || typeof t !== 'object' || !('op' in t)) { args.push(t); if (args.length > 2000) args = []; continue; } const n = args.filter(a => typeof a === 'number'); const a0 = args[0]; const all = args; args = [];
        switch (t.op) {
          case 'q': stack.push(g); g = { ...g }; break; case 'Q': g = stack.pop() || g; break; case 'cm': if (n.length === 6) g = { ...g, m: mul(n, g.m) }; break;
          case 'g': case 'rg': case 'k': tint(n, null); break; case 'sc': case 'scn': tint(n, g.space); break; case 'cs': tint([], kindOf(spaces?.get?.(nameOf(a0)))); break; case 'gs': { const s = get(states?.get?.(nameOf(a0))); if (s instanceof Map) { const ca = get(s.get('ca')); const mask = get(s.get('SMask')); g = { ...g, ...(typeof ca === 'number' && { pale: ca < 0.99 }), ...(mask && { veiled: mask instanceof Map }) }; } break; }
          case 'm': start(n[0], n[1]); break; case 'l': if (!cur) start(n[0], n[1]); else { cur.push(P(n[0], n[1])); px = n[0]; py = n[1]; } break;
          case 'c': if (cur) { cur.push(P(n[0], n[1], false), P(n[2], n[3], false), P(n[4], n[5])); px = n[4]; py = n[5]; } break; case 'v': if (cur) { cur.push(P(px, py, false), P(n[0], n[1], false), P(n[2], n[3])); px = n[2]; py = n[3]; } break; case 'y': if (cur) { cur.push(P(n[0], n[1], false), P(n[2], n[3], false), P(n[2], n[3])); px = n[2]; py = n[3]; } break;
          case 're': path.push([P(n[0], n[1]), P(n[0] + n[2], n[1]), P(n[0] + n[2], n[1] + n[3]), P(n[0], n[1] + n[3])]); cur = null; break; case 'h': cur = null; break;
          case 'f*': case 'B*': case 'b*': paint(true, true); break; case 'f': case 'F': case 'B': case 'b': paint(true); break; case 'S': case 's': paint(false); break; case 'W': case 'W*': clip = true; break; case 'n': window(); path = []; cur = null; clip = false; break;
          case 'Tj': case 'TJ': case "'": case '"': page.text = true; break;
          case 'BI': { const e = /\sEI(?=\s)/g; e.lastIndex = r.at; const hit = e.exec(text); r.at = hit ? hit.index + 3 : text.length; page.unread++; break; }
          case 'Do': { const ref = xo?.get?.(nameOf(a0)); const o = f.streamOf(ref); if (!o || !(o.v instanceof Map)) break; const kind = nameOf(get(o.v.get('Subtype')));
            if (kind === 'Form' && depth < 12) { const mm = get(o.v.get('Matrix')); const { bytes: b, left } = await f.data(o); if (!left) await run(latin(b), o.v.get('Resources') || res, Array.isArray(mm) ? mul(mm.map(x => Number(get(x)) || 0), g.m) : g.m, depth + 1, { colour: g.colour, space: g.space, inside: g.inside, pale: g.pale, veiled: g.veiled }); }
            if (kind === 'Image') { const w = get(o.v.get('Width')); const h = get(o.v.get('Height')); if (page.pictures.length > 30 || !(w > 0 && h > 0)) break; const { bytes: b, left } = await f.data(o); const pic = left === 'DCTDecode' || left === 'DCT' ? jpegPicture(b, w, h, (get(o.v.get('Decode')) || [])[0] === 1) : left ? null : plainPicture(o.v, b, w, h, get, f); const made = pic?.then ? await pic : pic; if (made) page.pictures.push(made); else page.unread++; } break; }
          default: if (all.length > 1000) args = [];
        } if (clip && t.op !== 'W' && t.op !== 'W*') clip = false;
      }
    };
    const c = v.get('Contents'); const list = Array.isArray(get(c)) ? get(c) : [c]; let text = ''; for (const x of list) { const o = f.streamOf(x); if (o?.body) { const { bytes: b, left } = await f.data(o); if (!left) text += `${latin(b)}\n`; } } await run(text, own.get('Resources'), [1, 0, 0, 1, 0, 0], 0);
    // a sheet of colour behind everything is no letter: what is painted first over the whole page is the paper
    const wide = (k) => { if (k.length !== 4) return false; const w = boundsOfContours([k]); return w.xMax - w.xMin > page.width * 0.96 && w.yMax - w.yMin > page.height * 0.96; };
    const drawn = shapes.length > 1 ? shapes.filter(x => x.contours.length > 1 || !wide(x.contours[0])) : shapes; if (drawn.some(x => x.colour !== WHITE)) { if (drawn.length > 1 || drawn[0].contours.length > 1) await loadPathOps().catch(() => {}); page.contours = paintedOutline(drawn, { paper: drawn[0] !== shapes[0] ? shapes[0].colour : WHITE }); if (page.contours.length > 1) page.contours = page.contours.filter(k => !wide(k)); }
    if (page.turn) { const { width: w, height: h, turn } = page; const at = turn === 90 ? q => [h - q.y, q.x] : turn === 180 ? q => [w - q.x, h - q.y] : q => [q.y, w - q.x]; page.contours = page.contours.map(k => k.map((q) => { const [x, y] = at(q); return { ...q, x, y }; })); if (turn !== 180) [page.width, page.height] = [h, w]; }
  } return out;
};
/** The bytes of a string in brackets, its backslashes read. */
const unescaped = (s) => { const out = []; for (let i = 0; i < s.length; i++) { if (s[i] !== '\\') { out.push(s.charCodeAt(i)); continue; } i++; const o = /[0-7]{1,3}/y; o.lastIndex = i; const m = o.exec(s); if (m) { out.push(parseInt(m[0], 8) & 255); i += m[0].length - 1; } else if (s[i] !== '\n' && s[i] !== '\r') out.push({ n: 10, r: 13, t: 9, b: 8, f: 12 }[s[i]] ?? s.charCodeAt(i)); } return Uint8Array.from(out); };
/** A picture packed as JPEG, as it stands. `negative`: light and dark are to change places. A browser takes a JPEG in CMYK for one written upside down, as programs for photos do; in a PDF it is so only where the page says it (`turned`), and any other would come out black: null. */
const jpegPicture = (b, w, h, turned) => {
  let n = 0; for (let i = 2; i + 9 < b.length && b[i] === 0xFF;) { const m = b[i + 1]; if (m >= 0xC0 && m <= 0xCF && ![0xC4, 0xC8, 0xCC].includes(m)) { n = b[i + 9]; break; } i += m === 0xFF ? 1 : 2 + ((b[i + 2] << 8) | b[i + 3]); }
  return n === 4 ? (turned ? { w, h, jpeg: b.slice() } : null) : { w, h, jpeg: b.slice(), ...(turned && { negative: true }) };
};
/** A picture that is not packed as JPEG: one bit, grey, RGB, CMYK or with a palette, as RGB. null when it is something else. */
const plainPicture = async (v, b, w, h, get, f) => {
  if (w * h > 6e7) return null; const bits = get(v.get('ImageMask')) === true ? 1 : get(v.get('BitsPerComponent')) || 8; let cs = get(v.get('ColorSpace')); let palette = null; let n = 1; const count = (c) => { const x = get(c); const k = nameOf(x) || (Array.isArray(x) ? nameOf(get(x[0])) : null); if (k === 'ICCBased') { const s = f.streamOf(x[1]); return get(s?.v?.get('N')) || 3; } return { DeviceRGB: 3, CalRGB: 3, Lab: 3, RGB: 3, DeviceCMYK: 4, CMYK: 4 }[k] || 1; };
  if (Array.isArray(cs) && ['Indexed', 'I'].includes(nameOf(get(cs[0])))) { const s = f.streamOf(cs[3]); const own = get(cs[3]); const raw = s?.body ? (await f.data(s)).bytes : own instanceof Uint8Array ? own : typeof own === 'string' ? unescaped(own) : null; if (!raw) return null; palette = { raw, n: count(cs[1]) }; cs = null; } else n = cs ? count(cs) : 1; if (![1, 2, 4, 8].includes(bits)) return null; const row = Math.ceil((w * n * bits) / 8); if (b.length < row * h * 0.9) return null;
  const flip = (get(v.get('Decode')) || [])[0] === 1; const most = (1 << bits) - 1; const out = new Uint8Array(w * h * 3); const rgb = (l, at) => { if (l.length === 4) { const k = 1 - l[3] / 255; [0, 1, 2].forEach((i) => { out[at + i] = 255 * (1 - l[i] / 255) * k; }); } else [0, 1, 2].forEach((i) => { out[at + i] = l.length === 3 ? l[i] : l[0]; }); };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const l = []; for (let i = 0; i < n; i++) { const k = x * n + i; const raw = bits === 8 ? b[y * row + k] : (b[y * row + ((k * bits) >> 3)] >> (8 - bits - ((k * bits) & 7))) & most; l.push(palette ? raw : ((flip ? most - raw : raw) * 255) / most); } rgb(palette ? Array.from({ length: palette.n }, (_, i) => palette.raw[l[0] * palette.n + i] ?? 0) : l, (y * w + x) * 3); } return { w, h, rgb: out };
};
