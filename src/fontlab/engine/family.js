// The other styles of a family, made from one drawn font: lighter and bolder weights, and a
// slanted italic. Every glyph changes in the same way, so what lines up in the drawn font (the
// headline of Bangla letters, marks on their letters, the parts of an accented letter) still
// lines up in the new one. It is a starting point a designer can correct, like FontForge's
// "Change Weight" and "Italic", but for the whole font at once.

import { movePlaces } from './codeLookups';
import { breath } from './pieces';
import { penGlyph, penPlan } from './penWeight';
import { boundsOfContours, exactBounds, transformContours } from './outline';
import { combine, joinedOutline, offsetOutline } from './pathops';
import { decompose, setOS2, setPost } from './edits';
import { familyName, isVariable, resolveContours, styleName, withoutDamaged } from './project';
import { shippedContours } from './layerOps';
import { inOneLayer } from './layers';
import { mastersOf, removeMaster } from './masters';
import { commonStems, inkSpans } from './stems';
import { endKind } from './optical';
import { stemWidth } from './effects';
import { findZones } from './autohint';
import { nameInstance } from './variable';
import { mergeLayout, readLayout } from './layoutMerge';
import { readFontAnchors, readLigAnchors } from './anchors';
import { variableMarkSubtables } from './varLayout';
import { readCoverage } from './layout';
import { slantSum } from './conjunctBuilder';
import { followColours, followingLayers, shapeCount } from './color';
import { settleBuilt } from './families';
import { headedBase, headedMeta, headlineBand } from './headline';
import { shapeKey } from './variants';
import { barLap } from './sidesAfterStroke';
import { sourceOf, setSource } from './source';

const r = Math.round;

/** The weights a family usually has; `ratio` is how thick a stroke is beside the Regular's. */
export const WEIGHTS = [
  { value: 100, name: 'Thin', ratio: 0.4 },
  { value: 200, name: 'ExtraLight', ratio: 0.55 },
  { value: 300, name: 'Light', ratio: 0.75 },
  { value: 400, name: 'Regular', ratio: 1 },
  { value: 500, name: 'Medium', ratio: 1.18 },
  { value: 600, name: 'SemiBold', ratio: 1.36 },
  { value: 700, name: 'Bold', ratio: 1.58 },
  { value: 800, name: 'ExtraBold', ratio: 1.8 },
  { value: 900, name: 'Black', ratio: 2 },
];

/** 'Regular', 'Italic', 'SemiBold Italic'… */
export const styleNameOf = (weight, italic) => {
  const w = WEIGHTS.find(x => x.value === weight)?.name || String(weight);
  if (!italic) return w;
  return weight === 400 ? 'Italic' : `${w} Italic`;
};

/** The weight and slant a project has now. */
export const styleOf = (p) => {
  const name = styleName(p);
  const near = (v) => WEIGHTS.reduce((a, b) => (Math.abs(b.value - v) < Math.abs(a.value - v) ? b : a)).value;
  const plain = name.replace(/[\s-]|italic|oblique/gi, '').toLowerCase();
  const named = WEIGHTS.find(w => w.name.toLowerCase() === plain);
  return { weight: named ? named.value : near(p.os2?.usWeightClass || 400), italic: /italic|oblique/i.test(name) || !!((p.os2?.fsSelection || 0) & 1) };
};

/** How thick upright (x) and level (y) strokes usually are. */
export const fontStems = (p) => {
  const middle = (list) => { const s = list.filter(v => v > p.upm * 0.01 && v < p.upm * 0.3).sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : null; };
  const common = commonStems(p, { glyphs: 80 });
  const drawn = p.glyphs.filter((g, i) => i && !g.removed && g.contours?.length).slice(0, 80);
  // the straight stems when there are enough of them; handwriting has none, so any stroke counts there
  const usual = (list) => (list[0]?.n >= Math.max(3, drawn.length * 0.1) ? list[0].w : null);
  const x = usual(common.x) ?? middle(drawn.map(g => stemWidth(g.contours))) ?? p.upm * 0.08;
  const turned = () => middle(drawn.map(g => stemWidth(g.contours.map(c => c.map(q => ({ ...q, x: q.y, y: q.x }))))));
  const y = usual(common.y) ?? turned() ?? x * 0.85;
  return { x: r(x), y: r(Math.min(y, x * 1.3)) };
};

/** The height that has to stay where it is: the headline, else the capitals. */
export const topOf = (p) => {
  const zones = findZones(p); const z = (n) => zones.find(q => q.name === n)?.flat;
  // consonants of Devanagari, Bangla and Gurmukhi hang from one line
  const tops = p.glyphs.filter(g => !g.removed && g.contours?.length && g.unicodes.some(cp => [0x0915, 0x0995, 0x0A15].some(a => cp >= a && cp <= a + 0x24)))
    .map(g => boundsOfContours(g.contours).yMax).sort((a, b) => a - b);
  return tops[Math.floor(tops.length / 2)] || z('cap height') || p.os2?.sCapHeight || p.upm * 0.7;
};

const holes = (contours) => contours.reduce((n, c) => {
  const a = c.reduce((s, q, i) => { const t = c[(i + 1) % c.length]; return s + (q.x * t.y - t.x * q.y); }, 0);
  return n + (a > 0 ? 1 : 0); // TrueType: outer shapes run clockwise
}, 0);

/** Thicker or thinner by dx on each side of upright strokes and dy on each side of level ones. `contours`: with their overlaps joined. */
const embolden = (contours, dx, dy) => {
  if (!dx) return contours;
  const k = Math.max(0.2, Math.min(5, dy / dx || 0.2));
  const tall = transformContours(contours, [1, 0, 0, 1 / k, 0, 0]);
  return transformContours(offsetOutline(tall, dx, { joined: true }), [1, 0, 0, k, 0, 0]);
};

/**
 * The change of one glyph's outline, held back where it would close a counter or eat a stroke. A weight is a
 * change of the letter as it looks: strokes drawn over each other are joined first (once for each drawing, see
 * joinedOutline), or every stroke would be thinned by itself and the places where they cross cut open.
 */
export const changeWeight = (contours, dx, dy) => {
  const area = boundsOfContours(contours);
  if (!area || !dx) return { contours, eased: false };
  const plain = joinedOutline(contours);
  const before = dx > 0 ? holes(plain) : plain.length;
  let best = null;
  for (const k of [1, 0.8, 0.6, 0.4]) {
    let out;
    try { out = embolden(plain, dx * k, dx > 0 && k >= 0.8 ? dy : dy * k); } catch { continue; }
    if (!out?.length) continue;
    const now = dx > 0 ? holes(out) : out.length;
    if (dx > 0 ? now >= before : now === before) return { contours: out, eased: k < 1 };
    if (dx > 0) best = best || out; // a pinhole that closes at every step is better closed
    else best = out; // thinner: the gentlest step loses least
  }
  return { contours: best || contours, eased: true };
};

/**
 * Every anchor inside a GPOS table moved by `move(gid, x, y)`; the table's layout stays as it is. Where a font keeps one record
 * for a letter and a mark that now go different ways, that part of the table is written anew, with a record for each.
 */
export const moveFontAnchors = (gpos, move) => {
  if (!gpos) return gpos;
  const b = gpos.slice(); const v = new DataView(b.buffer, b.byteOffset, b.byteLength); const was = new DataView(gpos.buffer, gpos.byteOffset, gpos.byteLength);
  const u16 = (p) => v.getUint16(p);
  const done = new Map(); const parted = new Set(); let here = '';
  const at = (p, gid) => {
    const [x, y] = move(gid, was.getInt16(p + 2), was.getInt16(p + 4)).map(r);
    if (done.has(p)) { if (done.get(p) !== `${x} ${y}`) parted.add(here); return; }
    done.set(p, `${x} ${y}`);
    v.setInt16(p + 2, x); v.setInt16(p + 4, y);
  };
  readLayout(b, 'GPOS').lookups.forEach((look, li) => look.subtables.forEach((p, si) => {
    here = `${li} ${si}`;
    if (u16(p) !== 1) return;
    if (look.type === 3) {
      readCoverage(b, p + u16(p + 2)).forEach((g, i) => [0, 2].forEach((k) => { const off = u16(p + 6 + i * 4 + k); if (off) at(p + off, g); }));
      return;
    }
    if (![4, 5, 6].includes(look.type)) return;
    const classes = u16(p + 6); const ma = p + u16(p + 8); const ba = p + u16(p + 10);
    readCoverage(b, p + u16(p + 2)).forEach((g, i) => { const off = i < u16(ma) && u16(ma + 4 + i * 4); if (off) at(ma + off, g); });
    readCoverage(b, p + u16(p + 4)).forEach((g, i) => {
      if (i >= u16(ba)) return;
      if (look.type === 5) {
        const lig = ba + u16(ba + 2 + i * 2);
        for (let c = 0; c < u16(lig) * classes; c++) { const off = u16(lig + 2 + c * 2); if (off) at(lig + off, g); }
      } else for (let c = 0; c < classes; c++) { const off = u16(ba + 2 + (i * classes + c) * 2); if (off) at(ba + off, g); }
    });
  }));
  if (!parted.size) return b;
  const place = (g, a) => a && { at: move(g, a[0], a[1]).map(r), inner: null };
  const anew = new Map([...readFontAnchors(gpos), ...readLigAnchors(gpos)].filter(s => parted.has(`${s.lookup} ${s.sub}`)).map(s => [`${s.lookup} ${s.sub}`, variableMarkSubtables(new Map([...s.marks].map(([g, m]) => [g, { cls: m.cls, ...place(g, m.at) }])), new Map([...s.bases].map(([g, list]) => [g, list.map(a => place(g, a))])), s.classCount, s.kind === 'lig')]));
  return mergeLayout('GPOS', null, b, { glyphOffset: 0, expand: (_, s, li, si) => anew.get(`${li} ${si}`) || null });
};

/**
 * What a style needs, worked out once: how much each stroke grows, and where points go.
 * `strength` (1 = the usual) makes the change of weight smaller or larger.
 */
/** How thick the strokes of a weight are beside Regular's, also between two of the usual weights. */
const ratioAt = (w) => { const l = WEIGHTS.slice().sort((a, b) => a.value - b.value); const i = l.findIndex(x => x.value >= w); if (i <= 0) return (i < 0 ? l[l.length - 1] : l[0]).ratio; const [a, b] = [l[i - 1], l[i]]; return a.ratio + ((b.ratio - a.ratio) * (w - a.value)) / (b.value - a.value); };
export const planStyle = (p, { weight = 400, italic = false, strength = 1, angle = 10, pen = false, from = null } = {}) => {
  if (isVariable(p)) throw new Error('A variable font already holds its styles. Make static fonts from it instead.');
  const now = from === null ? styleOf(p) : { ...styleOf(p), weight: from }; // (`from`: the weight these letters stand for, where the font says another)
  const ratioOf = ratioAt;
  const ratio = 1 + (ratioOf(weight) / ratioOf(now.weight) - 1) * strength;
  const stems = fontStems(p);
  const hold = (d, stem) => Math.max(d, -0.36 * stem);
  const dx = weight === now.weight ? 0 : hold((stems.x * (ratio - 1)) / 2, stems.x);
  // level strokes thicken less, or letters fill up from inside
  const dy = weight === now.weight ? 0 : hold(((stems.y * (ratio - 1)) / 2) * (ratio > 1 && !pen ? 0.75 : 1), stems.y); // (a pen is as much thicker both ways, and what is no stroke goes with it)
  const top = topOf(p);
  const ky = top / (top + 2 * dy);
  // an upright font leans; one that leans already is left as it is
  const lean = italic && !now.italic ? Math.max(0, Math.min(30, Number(angle) || 0)) : 0;
  const tan = Math.tan((lean * Math.PI) / 180);
  const pivot = top / 2;
  // wide glyphs grow by dx on both sides; a mark without a width stays in the middle of what it sits on
  // (round ends of a headline lie further over each other, or a thicker line would show a slit between two letters)
  const lap = dy ? barLap(p, (stems.y + 2 * dy) / stems.y) : () => ({ left: 0, right: 0 });
  const shift = (g) => (g.advance > 0 ? dx - lap(g.name).left : -dx);
  const wide = (g) => { if (!(g.advance > 0)) return g.advance; const { left, right } = lap(g.name); return Math.max(1, r(g.advance + 2 * dx - left - right)); };
  const slant = (x, y) => x + tan * (y - pivot);
  const write = pen && dx ? { ...penPlan({ stems, top, dx, ratio: (stems.x + 2 * dx) / stems.x, slant, shift }), grow: dx } : null; // `write`: strokes of the brush are written again with a thicker or thinner pen (penWeight.js)
  return { weight, italic: italic || now.italic, dx, dy, ky, lean, tan, pivot, shift, wide, stems, write,
    point: (g, x, y, up = dy) => { const v = (y + up) * (up === dy ? ky : top / (top + 2 * up)); return [slant(x + shift(g), v), v]; } }; // `up`: how much this letter grew at its level strokes
};

const blank = (g) => !g.contours?.length && !g.components?.length;

/**
 * What a letter wants of a change of weight beside a plain stem: a round one a little more at its sides (a curve as thick as
 * a stem looks thinner), one with three or more level strokes over each other (e, a, s, z, B, E, ই) less of each, or it fills
 * up and turns darker than its neighbours. Letters that hang from a headline (`band`, headlineBand) all take the whole change:
 * the line runs through a word, and must be as thick over every letter of it.
 * @returns {{ x: number, y: number }}  shares of the change for upright and level strokes
 */
export const balanceOf = (contours, upm, band = null) => {
  const b = boundsOfContours(contours); if (!b) return { x: 1, y: 1 }; const w = b.xMax - b.xMin; const h = b.yMax - b.yMin; if (w < upm * 0.12 || h < upm * 0.2) return { x: 1, y: 1 };
  const levels = [0.4, 0.5, 0.6].map(k => inkSpans(contours, 'y', b.xMin + w * k).filter(([a, c]) => c - a < h * 0.4).length).sort((a, c) => a - c)[1]; const tol = upm * 0.02; const round = endKind(contours, 'top', tol) === 'round' && endKind(contours, 'bottom', tol) === 'round';
  return { x: round ? 1.05 : 1, y: levels < 3 || hangs(contours, b, upm, band) ? 1 : levels >= 4 ? 0.72 : 0.84 };
};
/** Whether a piece of the font's headline is in a letter: a level stroke about as thick, with its upper edge on the line. */
const hangs = (contours, b, upm, band) => !!band && [0.05, 0.15, 0.3, 0.5, 0.7, 0.85, 0.95].some(k => inkSpans(contours, 'y', b.xMin + (b.xMax - b.xMin) * k).some(([lo, hi]) => Math.abs(hi - band.hi) <= upm * 0.015 && Math.abs(hi - lo - band.thick) <= Math.max(upm * 0.02, band.thick * 0.6)));

/** One glyph in the new style. */
const styleGlyph = (p, gid, plan) => {
  const g = p.glyphs[gid];
  const { dx, dy, ky, tan, shift, wide, point } = plan;
  if (g.removed || blank(g)) return { glyph: g, eased: false };
  const advance = wide(g);
  const next = { ...g, advance, edited: true, instructions: null, vars: null };
  if (g.components?.length) {
    // each part has changed in its own glyph already; its place follows
    next.components = g.components.map((c) => {
      const y = c.dy * ky;
      return { ...c, dx: r(c.dx + shift(g) - shift(p.glyphs[c.glyph]) + tan * y), dy: r(y) };
    });
    return { glyph: next, eased: false };
  }
  const again = plan.write && !g.meta?.layers && !headedBase(g) ? penGlyph(p, g, plan.write) : null;
  if (again) { const { madeAs, ...meta } = g.meta || {}; return { glyph: { ...next, contours: again.contours, meta: { ...meta, live: again.live, ...(madeAs !== undefined && madeAs === shapeKey(g.contours) && { madeAs: shapeKey(again.contours) }) } }, eased: false }; }
  const own = dx && !plan.write ? balanceOf(g.contours, p.upm, headlineBand(p)) : { x: 1, y: 1 };
  const drawn = (from) => { const { contours, eased } = changeWeight(from, dx * own.x, dy * own.y); return { eased, contours: contours.map(c => c.map((q) => { const [x, y] = point(g, q.x, q.y, dy * own.y); return { ...q, x: r(x), y: r(y) }; })) }; };
  // what the font has of the glyph: its layers together, one cut out of another or left out (the same as for export)
  const ink = g.meta?.layers ? shippedContours(g) : g.contours;
  const { contours, eased } = drawn(ink); next.contours = contours;
  // the new outline is one drawing: the layers and the live strokes it was made from stay in the font it came from
  if (g.meta?.layers) next.meta = inOneLayer(next).meta;
  if (next.meta?.live) { const { live: _, ...rest } = next.meta; next.meta = rest; }
  // what was made from a drawing stays so: another form of a letter, and a headline style with the drawing it came from
  const { madeAs } = g.meta || {}; const base = headedBase(g);
  if (madeAs !== undefined && madeAs === shapeKey(g.contours)) next.meta = { ...next.meta, madeAs: shapeKey(contours) };
  if (base && contours.length) next.meta = { ...next.meta, headed: headedMeta(g.meta.headed, drawn(base).contours, contours) };
  return { glyph: next, eased };
};

const lapping = new WeakMap(); // a glyph of parts → whether they lie on each other, for the parts it was asked with
/** Whether parts of a glyph lie on each other (more than by a touch), so that they are one shape to the eye. */
const partsOverlap = (p, g) => {
  const parts = g.components.map(c => p.glyphs[c.glyph]); const had = lapping.get(g);
  if (had && had.parts.length === parts.length && had.parts.every((x, i) => x === parts[i])) return had.over;
  const inks = g.components.map((c) => { const cs = resolveContours(p, c.glyph); const b = boundsOfContours(cs); return cs.length ? { cs: transformContours(cs, [1, 0, 0, 1, c.dx || 0, c.dy || 0]), box: [b.xMin + (c.dx || 0), b.yMin + (c.dy || 0), b.xMax + (c.dx || 0), b.yMax + (c.dy || 0)] } : null; }).filter(Boolean);
  let over = false;
  for (let i = 0; i < inks.length && !over; i++) for (let j = i + 1; j < inks.length && !over; j++) {
    const a = inks[i]; const b = inks[j]; if (a.box[0] >= b.box[2] || b.box[0] >= a.box[2] || a.box[1] >= b.box[3] || b.box[1] >= a.box[3]) continue;
    try { const both = boundsOfContours(combine(a.cs, b.cs, 'intersect')); over = !!both && both.xMax - both.xMin > 2 && both.yMax - both.yMin > 2; } catch { /* parts as they are */ }
  }
  lapping.set(g, { parts, over });
  return over;
};
/**
 * Parts that are turned or resized can't just be moved: those glyphs become plain outlines first. So do, for a
 * lighter weight, glyphs whose parts lie on each other (`some`: only among these glyphs): thinned one by one they
 * would part where they meet. (Made bolder they grow into each other as the whole does, and stay parts.)
 */
const readyFor = (p, { thinner = false, some = null } = {}) => p.glyphs.reduce((q, g, gid) => {
  if (g.removed || !g.components?.length) return q;
  if (g.components.some(c => c.a !== 1 || c.b || c.c || c.d !== 1)) return decompose(q, gid);
  return thinner && (!some || some.has(gid)) && g.components.length > 1 && partsOverlap(q, g) ? decompose(q, gid) : q;
}, p);

/** Conjuncts go on following their letters: how they lean now, and where parts and sides set by hand are. */
const linked = (g, { dy, ky, lean, pivot }) => {
  const conj = g.meta?.conjunct; if (!conj || conj.live === false || !g.contours?.length || (!lean && !dy)) return g;
  const slant = slantSum(conj.slant, lean, ky); const stays = conj.slant ? (lean || conj.pivot === undefined ? undefined : (conj.pivot + dy) * ky) : pivot; const { pivot: _, ...rest } = conj; const b = exactBounds(g.contours);
  return { ...g, meta: { ...g.meta, conjunct: { ...rest, ...((slant || conj.slant) && { slant }), ...(slant && stays !== undefined && { pivot: stays }), ...(dy && { parts: conj.parts.map(x => ({ ...x, y: r((x.y + dy) * ky) })) }),
    ...(conj.lsb != null && { lsb: r(b.xMin) }), ...(conj.rsb != null && { rsb: r(g.advance - b.xMax) }) } } };
};

/** Names, flags, anchors and numbers of the style; the outlines are done glyph by glyph. */
const finish = (p, glyphs, plan) => {
  const { weight, italic, ky, dy, lean, tan, point } = plan;
  // colour layers made from a glyph are made again from what it has become
  // (one changed by hand since is a drawing of its own, and takes the style as every glyph does; so do those of a letter whose shapes grew into one, which would lose a colour)
  const layers = followingLayers(p, null, (g, i) => glyphs[i].contours !== g.contours && shapeCount(glyphs[i].contours) !== shapeCount(g.contours)); const made = (g, i) => { const was = p.glyphs[i]; return layers.has(i) && was.contours !== g.contours ? was : linked(g, plan); };
  let q = mastersOf(p).masters.reduce((acc, m) => removeMaster(acc, m.name), { ...p, glyphs: glyphs.map(made) });
  if (layers.size) q = followColours(p, q);
  const said = sourceOf(q).settings?.slant; if (said) q = setSource(q, { settings: { ...sourceOf(q).settings, slant: slantSum(said, lean, ky) } });
  const byName = new Map(p.glyphs.map(g => [g.name, g]));
  const moved = (list) => Object.fromEntries(Object.entries(list || {}).map(([n, a]) => { const g = byName.get(n); return [n, g ? point(g, a[0], a[1]).map(r) : a]; }));
  if (q.anchors?.length) q = { ...q, anchors: q.anchors.map(c => ({ ...c, marks: moved(c.marks), bases: moved(c.bases), ...(c.ligs && { ligs: Object.fromEntries(Object.entries(c.ligs).map(([n, list]) => { const g = byName.get(n); return [n, g ? list.map(a => a && point(g, a[0], a[1]).map(r)) : list]; })) }) })) };
  if (q.design?.lookups) q = setSource(q, { lookups: movePlaces(q.design.lookups, (n, a) => { const g = byName.get(n); return g ? point(g, a[0], a[1]).map(r) : a; }) });
  // so do the points where cursive letters join and the cursor's places inside ligatures (at the baseline)
  q = { ...q, glyphs: q.glyphs.map((g, gid) => {
    const { curs, carets } = g.meta || {}; const from = p.glyphs[gid];
    if ((!curs && !carets?.length) || g.removed || !from || blank(from)) return g;
    const at = (a) => (Array.isArray(a) ? point(from, a[0], a[1]).map(r) : a);
    return { ...g, meta: { ...g.meta, ...(curs && { curs: { ...curs, entry: at(curs.entry), exit: at(curs.exit) } }), ...(carets?.length && { carets: carets.map(x => r(point(from, x, 0)[0])) }) } };
  }) };
  const raw = { ...q.raw };
  ['fpgm', 'prep', 'cvt ', 'cvar', 'hdmx', 'LTSH', 'VDMX'].forEach(t => delete raw[t]); // hinting of the old outlines
  if (raw.GPOS) raw.GPOS = moveFontAnchors(raw.GPOS, (gid, x, y) => (p.glyphs[gid] ? point(p.glyphs[gid], x, y) : [x, y]));
  q = nameInstance({ ...q, raw }, familyName(p), styleNameOf(weight, italic), { wght: weight });
  const height = (h) => (h ? r((h + 2 * dy) * ky) : h);
  const panose = q.os2.panose ? q.os2.panose.slice() : null;
  if (panose && panose[0] === 2) panose[2] = Math.min(11, Math.max(2, r(weight / 100) + 1));
  q = setOS2(q, { sxHeight: height(q.os2.sxHeight), sCapHeight: height(q.os2.sCapHeight), ...(panose ? { panose } : {}) });
  if (lean) {
    q = setPost(q, { italicAngle: -lean });
    q = { ...q, hhea: { ...q.hhea, caretSlopeRise: 1000, caretSlopeRun: r(1000 * tan) } };
  }
  return q;
};

/**
 * The font in another style.
 * @param {object} p  a static font's project, with the outline tools loaded (loadPathOps)
 * @param {{ weight, italic, strength, angle }} style
 * @param {{ gids?: Iterable<number>, onProgress?: (done: number) => void, stop?: () => boolean }} [opts]
 *   `gids`: only these glyphs (for a preview). Works in short stretches, so the page stays alive.
 * @returns {Promise<{ project, eased: number[] } | null>}  `eased`: glyphs changed less than the
 *   rest, to keep them open; null when stopped
 */
export const makeStyle = async (given, style, { gids = null, onProgress = null, stop = null } = {}) => {
  const p = withoutDamaged(given); const plan = planStyle(p, style);
  const want = gids ? new Set(gids) : null;
  // a glyph's parts come with it
  if (want) [...want].forEach(function add(gid) { p.glyphs[gid]?.components?.forEach(c => { if (!want.has(c.glyph)) { want.add(c.glyph); add(c.glyph); } }); });
  const src = readyFor(p, { thinner: plan.dx < 0, some: want });
  const glyphs = src.glyphs.slice(); const eased = [];
  const list = want ? [...want].filter(gid => src.glyphs[gid]) : glyphs.map((_, gid) => gid);
  let since = Date.now();
  for (let i = 0; i < list.length; i++) {
    const res = styleGlyph(src, list[i], plan);
    glyphs[list[i]] = res.glyph;
    if (res.eased) eased.push(list[i]);
    if (Date.now() - since > 12) {
      onProgress?.((i + 1) / list.length);
      await breath();
      if (stop?.()) return null;
      since = Date.now();
    }
  }
  const made = finish(src, glyphs, plan); return { project: want ? made : settleBuilt(made), eased };
};

/** The pen of a master at a weight, for penWeight.js penMaster: how much thicker than the main one, by the usual weights of a family. */
export const penFor = (p, weight, from = styleOf(p).weight) => {
  const at = ratioAt;
  const stems = fontStems(p); const ratio = Math.max(0.3, at(weight) / at(from)); return { ratio: Math.round(ratio * 1000) / 1000, dx: r((stems.x * (ratio - 1)) / 2), x: stems.x, y: stems.y, top: topOf(p) };
};
