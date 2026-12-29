// Which glyphs show something and which still wait for a drawing: one rule for the lists, Progress, the checks, the rules and Export.

import { hasInk } from './project';
import { isBlank as drawsNothing } from './newFont';
import { colorGlyphs } from './colorGradients';

const viewOf = (b) => new DataView(b.buffer, b.byteOffset, b.byteLength);
// the glyph numbers each table of pictures has something for
const READ = {
  'COLR': (b) => colorGlyphs(b),
  'SVG ': (b) => { const v = viewOf(b); const at = v.getUint32(2); return Array.from({ length: v.getUint16(at) }, (_, i) => [v.getUint16(at + 2 + i * 12), v.getUint16(at + 4 + i * 12)]).flatMap(([a, z]) => Array.from({ length: Math.max(0, z - a + 1) }, (_, k) => a + k)); },
  'sbix': (b) => {
    const v = viewOf(b); const out = [];
    for (let i = 0; i < v.getUint32(4); i++) { const s = v.getUint32(8 + i * 4); const n = v.getUint32(s + 4) / 4 - 2; for (let g = 0; g < n; g++) if (v.getUint32(s + 8 + g * 4) > v.getUint32(s + 4 + g * 4) + 8) out.push(g); }
    return out;
  },
  'CBLC': (b) => {
    const v = viewOf(b); const out = [];
    for (let i = 0; i < v.getUint32(4); i++) {
      const at = 8 + i * 48; const arr = v.getUint32(at);
      for (let k = 0; k < v.getUint32(at + 8); k++) {
        const [a, z, st] = [v.getUint16(arr + k * 8), v.getUint16(arr + k * 8 + 2), arr + v.getUint32(arr + k * 8 + 4)]; const kind = v.getUint16(st);
        if (kind === 4 || kind === 5) { const [from, step] = kind === 4 ? [st + 12, 4] : [st + 24, 2]; for (let j = 0, n = v.getUint32(from - 4); j < n; j++) out.push(v.getUint16(from + j * step)); } else for (let g = a; g <= z; g++) {
          const size = kind === 1 ? v.getUint32(st + 12 + (g - a) * 4) - v.getUint32(st + 8 + (g - a) * 4) : kind === 3 ? v.getUint16(st + 10 + (g - a) * 2) - v.getUint16(st + 8 + (g - a) * 2) : 1;
          if (size > 0) out.push(g);
        }
      }
    }
    return out;
  },
};
const ofFont = new WeakMap(); // the font's own tables → glyph numbers with a picture
const inTables = (raw) => {
  if (!raw) return [];
  if (!ofFont.has(raw)) ofFont.set(raw, [...new Set(Object.entries(READ).flatMap(([tag, read]) => { try { return raw[tag] ? [...read(raw[tag])] : []; } catch { return []; } }))]); // a damaged table shows nothing
  return ofFont.get(raw);
};
const ofGlyphs = new WeakMap();
const pictured = (p) => {
  let had = ofGlyphs.get(p.glyphs);
  if (!had || had.raw !== p.raw) { had = { raw: p.raw, set: new Set(inTables(p.raw).map(i => p.glyphs[i])) }; ofGlyphs.set(p.glyphs, had); }
  return had.set;
};

/** Characters that never have a drawing: spaces, invisible characters, the dotted circle (the Studio draws it), and the space of a symbol font (`p`). */
export const isBlank = (g, p = null) => g.unicodes?.length > 0 && (g.unicodes[0] === 0x25CC || drawsNothing(g.unicodes[0]) || (!!p?.cmapOptions?.symbol && g.unicodes[0] >= 0xF000 && g.unicodes[0] <= 0xF020));
/** Whether a glyph shows something: an outline, colour layers, or a picture that came with the font. */
export const hasDrawing = (p, g) => hasInk(p, g) || (!!g && !g.removed && (!!g.meta?.colorLayers?.length || pictured(p).has(g)));
/** Whether text shows a gap where this glyph should show something. */
export const showsNothing = (g, p) => !g.removed && !isBlank(g, p) && !hasDrawing(p, g);
/**
 * Whether a glyph still waits for a drawing. One that came empty in an opened font (`p.opened`) is as its maker
 * meant it, until it is changed here (another width alone is no such change).
 */
export const needsDrawing = (g, p = null) => (p ? showsNothing(g, p) && !(p.opened && (!g.edited || g.edited === 'width')) : !g.removed && !isBlank(g) && !g.contours?.length && !g.components?.length);
