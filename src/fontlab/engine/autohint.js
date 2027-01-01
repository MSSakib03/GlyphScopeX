// A simple automatic hinter for TrueType outlines: at small sizes it lines up the heights that
// matter (baseline, x-height, cap height, ascender, descender, and the Bangla headline) on whole
// pixels and keeps horizontal strokes at least one pixel thick, so text on Windows stays sharp
// and even. It works on the vertical direction only, as ttfautohint's "light" hinting does;
// modern rasterizers ignore horizontal hints anyway.
//
// Each glyph gets a short program: SVTCA[y], then for every point on a height zone MIAP (rounded,
// to that zone's value in the cvt table; round letters' overshoot snaps to it at small sizes,
// where it is less than the control value cut-in), for the point on the other side of a horizontal
// stroke MIRP (minimum distance, rounded, the standard stroke as its cvt), and IUP[y] for the
// rest. prep turns on drop-out control; gasp asks for smoothing at every size.

import { toQuadratic } from './outline';
import { inOneGo } from './pieces';

// TrueType opcodes used here
const SVTCA_Y = 0x00; const IUP_Y = 0x30; const MIAP_R = 0x3F; const MIRP_MIN_R = 0xEC;
const NPUSHB = 0x40; const NPUSHW = 0x41;

/** Bytes that push `values` so that values[0] ends up on top of the stack. */
const pushBytes = (values) => {
  const out = [];
  const list = values.slice().reverse(); // pushed first = used last
  for (let i = 0; i < list.length; i += 255) {
    const chunk = list.slice(i, i + 255);
    if (chunk.every(v => v >= 0 && v <= 255)) { out.push(NPUSHB, chunk.length, ...chunk); }
    else { out.push(NPUSHW, chunk.length); chunk.forEach(v => { const u = v & 0xFFFF; out.push(u >> 8, u & 0xFF); }); }
  }
  return out;
};

/** Heights to line up, measured from the font's own letters where it has them. */
export const findZones = (p) => {
  const byCp = new Map(); p.glyphs.forEach((g, i) => { if (!g.removed) g.unicodes.forEach(cp => { if (!byCp.has(cp)) byCp.set(cp, i); }); });
  const ys = (chars, pick) => {
    const out = [];
    [...chars].forEach(ch => {
      const g = p.glyphs[byCp.get(ch.codePointAt(0))];
      if (!g || g.components?.length || !g.contours.length) return;
      const all = g.contours.flat().filter(pt => pt.on).map(pt => pt.y);
      if (all.length) out.push(pick === 'top' ? Math.max(...all) : Math.min(...all));
    });
    return out;
  };
  const median = (a) => { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
  const zones = [];
  const add = (name, flat, round, kind) => {
    if (flat === null) return;
    if (zones.some(z => Math.abs(z.flat - flat) < p.upm * 0.01)) return;
    zones.push({ name, flat: Math.round(flat), round: round === null ? Math.round(flat) : Math.round(round), kind });
  };
  // the round height is the usual one of the round letters: one that reaches further must not set it
  // bottom zones: points at or just under them snap down
  add('baseline', 0, median(ys('oscOSC০৩', 'bottom')), 'bottom');
  add('descender', median(ys('pqgy', 'bottom')), median(ys('pq', 'bottom')), 'bottom');
  // top zones
  add('x-height', median(ys('xzvw', 'top')) ?? (p.os2.sxHeight || null), median(ys('oesc', 'top')), 'top');
  add('cap height', median(ys('HEFTIZ', 'top')) ?? (p.os2.sCapHeight || null), median(ys('OCSG', 'top')), 'top');
  add('ascender', median(ys('bdhkl', 'top')), null, 'top');
  // zones of other scripts, measured from their own letters
  add('headline', median(ys('কখগঘচজটঠডতদধনপবমযলসহकगतनपबमलसहਕਗਤਨਪਬਮਲਸਹ', 'top')), null, 'top');
  add('Greek and Cyrillic x-height', median(ys('νπτυвгкнпт', 'top')), median(ys('οσо', 'top')), 'top');
  add('Hebrew top', median(ys('בדהחטכמסעפצ', 'top')), null, 'top');
  add('Arabic tooth', median(ys('ـبـسـ', 'top')), null, 'top');
  add('Thai top', median(ys('กคงจนบมรวอ', 'top')), median(ys('อ', 'top')), 'top');
  add('Armenian and Georgian top', median(ys('ամնսვაბგ', 'top')), null, 'top');
  // a round height too far off is no overshoot: the flat one still counts
  return zones.map(z => (Math.abs(z.round - z.flat) < p.upm * 0.04 ? z : { ...z, round: z.flat }));
};

/**
 * The glyph program for one outline (quadratic contours, as they are written).
 * @returns {{ bytes: Uint8Array, stack: number, touched: number }|null}
 */
export const hintGlyph = (contours, zones, cvtOf, stemCvt, upm) => {
  const pts = contours.flat();
  if (pts.length < 3) return null;
  const tol = upm * 0.018;
  const indexOf = new Map(); let k = 0; contours.forEach(c => c.forEach(pt => indexOf.set(pt, k++)));
  // points on a flat edge or at an extreme: candidates for a zone
  const edgeY = [];
  contours.forEach(c => c.forEach((pt, i) => {
    if (!pt.on) return;
    const prev = c[(i - 1 + c.length) % c.length]; const next = c[(i + 1) % c.length];
    const flat = Math.abs(prev.y - pt.y) <= 1 || Math.abs(next.y - pt.y) <= 1;
    const extreme = (pt.y >= prev.y && pt.y >= next.y) || (pt.y <= prev.y && pt.y <= next.y);
    if (flat || extreme) edgeY.push({ pt, i: indexOf.get(pt), flat, top: pt.y >= prev.y && pt.y >= next.y, bottom: pt.y <= prev.y && pt.y <= next.y });
  }));
  const anchored = new Map(); // point index → cvt index
  edgeY.forEach(e => {
    for (const z of zones) {
      const lo = Math.min(z.flat, z.round) - tol; const hi = Math.max(z.flat, z.round) + tol;
      if (e.pt.y < lo || e.pt.y > hi) continue;
      if (z.kind === 'top' && !e.top && !e.flat) continue;
      if (z.kind === 'bottom' && !e.bottom && !e.flat) continue;
      // overshoots go to the flat height too: while the difference is under the control value
      // cut-in (about a pixel) they line up with the flat letters, and above it they keep their place
      anchored.set(e.i, cvtOf(z));
      break;
    }
  });
  if (!anchored.size) return null;
  // the other side of a horizontal stroke: a flat point straight under (top) or over (bottom)
  const used = new Set(anchored.keys());
  const steps = [];
  [...anchored.entries()].sort((a, b) => a[0] - b[0]).forEach(([i, cvt]) => {
    const pt = pts[i];
    steps.push({ op: MIAP_R, args: [cvt, i] });
    const down = pt.y > upm * 0.1; // top zones look down for the stroke's other side, the baseline and descender up
    let best = null;
    edgeY.forEach(e => {
      if (used.has(e.i) || !e.flat) return;
      const d = down ? pt.y - e.pt.y : e.pt.y - pt.y;
      if (d < upm * 0.02 || d > upm * 0.16) return;
      if (Math.abs(e.pt.x - pt.x) > upm * 0.12) return;
      if (!best || d < best.d) best = { e, d };
    });
    if (best) { used.add(best.e.i); steps.push({ op: MIRP_MIN_R, args: [stemCvt, best.e.i] }); }
  });
  const consumed = steps.flatMap(s => s.args);
  const bytes = [SVTCA_Y, ...pushBytes(consumed), ...steps.map(s => s.op), IUP_Y];
  return { bytes: new Uint8Array(bytes), stack: consumed.length, touched: steps.length };
};

/**
 * The project with simple hinting in place of any it had. Not for variable fonts (their
 * hinting would need a cvar table for every style).
 * @returns {{ project, report: { glyphs: number, zones: { name, flat, round }[] } }}
 */
export const autohint = (p) => inOneGo(autohinting(p));
/** The same, giving way after each glyph (`inPieces`). */
export const autohinting = function* (p) {
  if (p.gvarInfo) throw new Error('Hinting can’t be added to a variable font here.');
  const zones = findZones(p);
  // cvt: each zone's flat and round height, then the standard horizontal stroke
  const cvt = [];
  const slot = new Map();
  const cvtOf = (z) => { if (!slot.has(z.flat)) { slot.set(z.flat, cvt.length); cvt.push(z.flat); } return slot.get(z.flat); };
  zones.forEach(z => cvtOf(z));
  const stemCvt = cvt.length;
  cvt.push(measureStem(p));
  let maxStack = 8; let maxSize = 0; let count = 0;
  const hinted = (g) => {
    if (g.removed || g.components?.length) return { ...g, instructions: null };
    const contours = toQuadratic(g.contours).filter(c => c.length).map(c => c.map(pt => ({ ...pt, x: Math.round(pt.x), y: Math.round(pt.y), cubic: undefined })));
    const prog = hintGlyph(contours, zones, cvtOf, stemCvt, p.upm);
    if (!prog) return { ...g, contours, instructions: null };
    maxStack = Math.max(maxStack, prog.stack + 4); maxSize = Math.max(maxSize, prog.bytes.length); count++;
    return { ...g, contours, instructions: prog.bytes };
  };
  const glyphs = []; for (const g of p.glyphs) { glyphs.push(hinted(g)); yield; }
  const cvtBytes = new Uint8Array(cvt.length * 2);
  const dv = new DataView(cvtBytes.buffer); cvt.forEach((v, i) => dv.setInt16(i * 2, v));
  // drop-out control at every size (smart drop-out, mode 4). FreeType (Linux and many apps) takes a font without fpgm
  // whose prep has 7 bytes or fewer for one without hints, and hints it in its own way: a value pushed and taken off again,
  // which changes nothing, makes it longer
  const prep = new Uint8Array([0xB8, 0x01, 0xFF, 0x85, 0xB0, 0x04, 0x8D, 0xB0, 0x00, 0x21]);
  // gasp: smoothing at every size, grid-fitting above 8 ppem
  const gasp = new Uint8Array([0, 1, 0, 2, 0, 8, 0, 0x0A, 0xFF, 0xFF, 0, 0x0F]);
  const raw = { ...p.raw };
  ['fpgm', 'prep', 'cvt ', 'cvar', 'hdmx', 'LTSH', 'VDMX', 'gasp'].forEach(t => delete raw[t]);
  raw['cvt '] = cvtBytes; raw.prep = prep; raw.gasp = gasp;
  const project = {
    ...p, glyphs, raw,
    head: { ...p.head, flags: (p.head.flags || 0) | 0x0008 },
    maxpInstr: { maxZones: 1, maxTwilightPoints: 0, maxStorage: 0, maxFunctionDefs: 0, maxInstructionDefs: 0, maxStackElements: maxStack, maxSizeOfInstructions: maxSize },
    source: 'glyf',
  };
  return { project, report: { glyphs: count, zones: zones.map(({ name, flat, round }) => ({ name, flat, round })) } };
};

/** The usual thickness of horizontal strokes: the bars of H, e, t, f, the headline of Bangla and Devanagari, Cyrillic, Hebrew and Thai bars. */
const measureStem = (p) => {
  const byCp = new Map(); p.glyphs.forEach((g, i) => g.unicodes.forEach(cp => { if (!byCp.has(cp)) byCp.set(cp, i); }));
  const found = [];
  [...'HEeftzকগতনकगतनНнЕеבהทน'].forEach(ch => {
    const g = p.glyphs[byCp.get(ch.codePointAt(0))];
    if (!g || g.components?.length) return;
    // pairs of horizontal edges (flat segments) one above the other
    const flats = [];
    g.contours.forEach(c => c.forEach((pt, i) => { const n = c[(i + 1) % c.length]; if (pt.on && n.on && Math.abs(pt.y - n.y) <= 1 && Math.abs(pt.x - n.x) > p.upm * 0.03) flats.push({ y: pt.y, x0: Math.min(pt.x, n.x), x1: Math.max(pt.x, n.x) }); }));
    flats.forEach(a => flats.forEach(b => {
      const d = a.y - b.y;
      if (d > p.upm * 0.02 && d < p.upm * 0.16 && Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > p.upm * 0.02) found.push(Math.round(d));
    }));
  });
  if (!found.length) return Math.round(p.upm * 0.07);
  found.sort((a, b) => a - b);
  return found[Math.floor(found.length / 2)];
};

/**
 * No glyph programs, but a note for Windows to smooth the letters at every size and to keep thin strokes from dropping out.
 * For variable fonts too: nothing in it moves a point or knows a height, so every style is drawn as it is without hints.
 */
export const smoothOnly = (p) => {
  const raw = { ...p.raw };
  ['fpgm', 'cvt ', 'cvar', 'hdmx', 'LTSH', 'VDMX'].forEach(t => delete raw[t]);
  raw.prep = new Uint8Array([0xB8, 0x01, 0xFF, 0x85, 0xB0, 0x04, 0x8D]);
  raw.gasp = new Uint8Array([0, 1, 0, 1, 0xFF, 0xFF, 0, 0x0A]);
  return {
    ...p, raw, source: 'glyf', glyphs: p.glyphs.map(g => (g.instructions ? { ...g, instructions: null } : g)),
    maxpInstr: { maxZones: 1, maxTwilightPoints: 0, maxStorage: 0, maxFunctionDefs: 0, maxInstructionDefs: 0, maxStackElements: 8, maxSizeOfInstructions: 0 },
  };
};

/** Whether a project carries hinting of its own (instructions, prep or fpgm). */
export const hasHinting = (p) => !!(p.raw.fpgm || p.raw.prep || p.glyphs.some(g => g.instructions?.length));
