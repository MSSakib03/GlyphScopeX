// Vertical writing for Chinese, Japanese and Korean: the vhea and vmtx tables (each glyph's
// height and its top side bearing), and vertical forms of punctuation for the 'vert' feature:
// brackets and dashes turn a quarter, the comma, full stop and small kana move to the upper right.
// Kerning down the line (the 'vkrn' feature) is one lookup of code in `design.lookups` (codeLookups.js), so masters, renamed
// glyphs, feature code and UFO have it as they have the others.

import { readLayout } from './layoutMerge';
import { readCoverage } from './layout';
import { addNamed, ruleOutputs } from './joining';
import { laidInMasters } from './masters';
import { setSource } from './source';

const CJK = ['Hani', 'Hira', 'Kana', 'Hang', 'Bopo', 'Yiii'];
/** Whether a font writes vertically: it is for an East Asian script, or already had vertical metrics. */
export const isVerticalFont = (p) => !!p.raw?.vhea || (p.design?.settings?.scripts || []).some(id => CJK.includes(id));

/** The top of the ideographic em box, where vertical lines start: 0.88 em above the baseline. */
export const vertOrigin = (p) => Math.round(p.upm * 0.88);

/**
 * vhea and vmtx for the glyphs as they are: every glyph one em tall unless its meta says
 * otherwise (meta.vadvance), top side bearings from the outlines.
 * @param {object} p the project
 * @param {(Object|null)[]} bounds each glyph's ink box, or null when empty
 * @returns {{ vhea: Uint8Array, vmtx: Uint8Array }}
 */
export const writeVertical = (p, bounds) => {
  const n = p.glyphs.length; const u = p.upm; const top = vertOrigin(p);
  const vmtx = new Uint8Array(n * 4);
  const mv = new DataView(vmtx.buffer);
  let maxAdv = 0; let minTsb = Infinity; let minBsb = Infinity; let yMaxExtent = -Infinity;
  p.glyphs.forEach((g, i) => {
    const adv = Math.max(0, Math.round(g.meta?.vadvance ?? u));
    const b = bounds[i];
    const tsb = b ? Math.round(top - b.yMax) : 0;
    mv.setUint16(i * 4, adv); mv.setInt16(i * 4 + 2, tsb);
    maxAdv = Math.max(maxAdv, adv);
    if (b) {
      minTsb = Math.min(minTsb, tsb);
      minBsb = Math.min(minBsb, Math.round(adv - tsb - (b.yMax - b.yMin)));
      yMaxExtent = Math.max(yMaxExtent, Math.round(tsb + (b.yMax - b.yMin)));
    }
  });
  const vhea = new Uint8Array(36);
  const hv = new DataView(vhea.buffer);
  hv.setUint32(0, 0x00011000); // version 1.1
  hv.setInt16(4, Math.round(u / 2)); // vertTypoAscender: from the centre line
  hv.setInt16(6, -Math.round(u / 2)); // vertTypoDescender
  hv.setInt16(8, 0); // vertTypoLineGap
  hv.setUint16(10, maxAdv);
  hv.setInt16(12, Number.isFinite(minTsb) ? minTsb : 0);
  hv.setInt16(14, Number.isFinite(minBsb) ? minBsb : 0);
  hv.setInt16(16, Number.isFinite(yMaxExtent) ? yMaxExtent : 0);
  hv.setInt16(18, 0); hv.setInt16(20, 1); hv.setInt16(22, 0); // caret: horizontal in vertical text
  hv.setUint16(34, n); // numOfLongVerMetrics (reserved fields and metricDataFormat stay 0)
  return { vhea, vmtx };
};

// Horizontal character → its vertical presentation form (Unicode FE10–FE48), when there is one
const VERT_FORM = {
  0xFF0C: 0xFE10, 0x3001: 0xFE11, 0x3002: 0xFE12, 0xFF1A: 0xFE13, 0xFF1B: 0xFE14, 0xFF01: 0xFE15, 0xFF1F: 0xFE16,
  0x3016: 0xFE17, 0x3017: 0xFE18, 0x2026: 0xFE19, 0x2025: 0xFE30, 0x2014: 0xFE31, 0x2013: 0xFE32, 0xFF3F: 0xFE33,
  0xFF08: 0xFE35, 0xFF09: 0xFE36, 0xFF5B: 0xFE37, 0xFF5D: 0xFE38, 0x3014: 0xFE39, 0x3015: 0xFE3A, 0x3010: 0xFE3B,
  0x3011: 0xFE3C, 0x300A: 0xFE3D, 0x300B: 0xFE3E, 0x3008: 0xFE3F, 0x3009: 0xFE40, 0x300C: 0xFE41, 0x300D: 0xFE42,
  0x300E: 0xFE43, 0x300F: 0xFE44, 0xFF3B: 0xFE47, 0xFF3D: 0xFE48,
};
// Without a presentation form: these turn a quarter (long vowel mark, wave dash, tilde, arrows of
// brackets) and these move to the upper right (small kana). Colons turn and ！ ？ stay upright, as
// Unicode's VerticalOrientation has them
const ROTATE = new Set([...Object.keys(VERT_FORM).map(Number).filter(cp => ![0xFF0C, 0x3001, 0x3002, 0xFF01, 0xFF1F].includes(cp)), 0x30FC, 0x301C, 0xFF5E, 0xFF5F, 0xFF60, 0x2015, 0xFF0D, 0xFF1C, 0xFF1E, 0xFF1D]);
const SHIFT = new Set([0xFF0C, 0x3001, 0x3002, 0xFF0E, 0x3041, 0x3043, 0x3045, 0x3047, 0x3049, 0x3063, 0x3083, 0x3085, 0x3087, 0x308E, 0x3095, 0x3096,
  0x30A1, 0x30A3, 0x30A5, 0x30A7, 0x30A9, 0x30C3, 0x30E3, 0x30E5, 0x30E7, 0x30EE, 0x30F5, 0x30F6, 0x31F0, 0x31F1, 0x31F2, 0x31F3, 0x31F4, 0x31F5, 0x31F6, 0x31F7, 0x31F8, 0x31F9, 0x31FA, 0x31FB, 0x31FC, 0x31FD, 0x31FE, 0x31FF]);

/** The vertical forms an opened font has in its own GSUB: glyph → its form. */
const fontVert = (gsub) => {
  const out = new Map(); if (!gsub) return out; const L = readLayout(gsub, 'GSUB'); const v = new DataView(gsub.buffer, gsub.byteOffset, gsub.byteLength);
  new Set(L.features.filter(f => f.tag === 'vert' || f.tag === 'vrt2').flatMap(f => f.lookups)).forEach((i) => {
    const look = L.lookups[i]; if (look?.type !== 1) return;
    look.subtables.forEach(at => readCoverage(gsub, at + v.getUint16(at + 2)).forEach((g, k) => { if (!out.has(g)) out.set(g, v.getUint16(at) === 1 ? (g + v.getInt16(at + 4)) & 0xFFFF : v.getUint16(at + 6 + k * 2)); }));
  });
  return out;
};

/**
 * Vertical forms with their 'vert' rules for the font's East Asian punctuation, brackets and small
 * kana. A presentation form the font has is used as it is; otherwise a component of the letter,
 * turned or moved, that can be redrawn. Characters the font itself has a vertical form of are left out.
 * @returns {{ project, added: number, rules: number }}
 */
export const makeVerticalForms = (p) => laidInMasters(p, formsAdded);
const formsAdded = (p) => {
  const u = p.upm;
  const byCp = new Map(); const names = new Set();
  p.glyphs.forEach((g, i) => { if (!g.removed) { names.add(g.name); g.unicodes.forEach(cp => { if (!byCp.has(cp)) byCp.set(cp, i); }); } });
  const ruled = ruleOutputs(p); const theirs = fontVert(p.raw?.GSUB);
  const fresh = []; const rules = []; let remade = 0;
  [...byCp.keys()].sort((a, b) => a - b).forEach((cp) => {
    if (!ROTATE.has(cp) && !SHIFT.has(cp) && !VERT_FORM[cp]) return;
    const gid = byCp.get(cp); const base = p.glyphs[gid];
    const had = ruled.get(`vert|${base.name}`); if ((had && names.has(had)) || theirs.has(gid)) return;
    const form = VERT_FORM[cp] !== undefined ? byCp.get(VERT_FORM[cp]) : undefined;
    if (form === undefined && !ROTATE.has(cp) && !SHIFT.has(cp)) return; // upright: it stays as it is
    if (form !== undefined) { rules.push({ kind: 'sub', feature: 'vert', input: [base.name], output: p.glyphs[form].name }); return; }
    let name = had || `${base.name}.vert`; let k = 1;
    while (names.has(name)) name = `${base.name}.vert${k++}`;
    names.add(name);
    // turned: (x, y) → (y, −x), then moved back into the em box; moved: commas over half an em up and right, small kana a little
    const by = Math.round(u * (/\p{L}/u.test(String.fromCodePoint(cp)) ? 0.1 : 0.6));
    const comp = ROTATE.has(cp)
      ? { glyph: gid, a: 0, b: -1, c: 1, d: 0, dx: Math.round(u * 0.12), dy: Math.round(u * 0.88) - Math.round((u - base.advance) / 2) }
      : { glyph: gid, a: 1, b: 0, c: 0, d: 1, dx: by, dy: by };
    fresh.push({ name, advance: base.advance, components: [comp] });
    if (!had) rules.push({ kind: 'sub', feature: 'vert', input: [base.name], output: name }); else remade++;
  });
  if (!rules.length && !remade) return { project: p, added: 0, rules: 0 };
  const q = fresh.reduce((acc, g) => addNamed(acc, g).project, p);
  return { project: { ...q, rules: [...(p.rules || []), ...rules] }, added: fresh.length, rules: rules.length + remade };
};

// ---- kerning down the line --------------------------------------------------

const only = (l) => l.table === 'GPOS' && l.items && l.uses?.length === 1 && l.uses[0].feature === 'vkrn' && !l.uses[0].in && !l.uses[0].not && !l.flag && !l.filter && !l.attach
  && l.items.every(i => i.k === 'pair' && !i.second && !i.classes && i.left.length === 1 && i.right.length === 1 && !i.value.slice(0, 3).some(Boolean));
const lookupOf = (p) => (p.design?.lookups || []).findIndex(only);
/** The pairs kerned down the line: [{ upper, lower, value }] by glyph name; below 0 they stand closer. Glyphs that are gone are left out. */
export const upDownPairs = (p) => {
  const here = new Set(p.glyphs.flatMap(g => (g.removed ? [] : [g.name]))); const seen = new Set(); const items = p.design?.lookups?.[lookupOf(p)]?.items || [];
  // (of a pair told twice the first acts)
  return items.map(i => ({ upper: i.left[0], lower: i.right[0], value: i.value[3] || 0 })).filter((x) => { const k = `${x.upper} ${x.lower}`; if (seen.has(k) || !here.has(x.upper) || !here.has(x.lower)) return false; seen.add(k); return true; });
};
/** The project with the room of a pair down the line changed; `value` null takes the pair away. */
export const setUpDownPair = (p, upper, lower, value) => {
  const lookups = p.design?.lookups || []; const at = lookupOf(p); const items = at < 0 ? [] : lookups[at].items; const is = (i) => i.left[0] === upper && i.right[0] === lower; const old = items.find(is);
  if (value === null ? !old : old && old.value[3] === Math.round(value)) return p;
  const item = { k: 'pair', left: [upper], right: [lower], value: [0, 0, 0, Math.round(value ?? 0)] };
  const next = value === null ? items.filter(i => !is(i)) : old ? items.flatMap(i => (i === old ? [item] : is(i) ? [] : [i])) : [...items, item];
  const names = new Set(lookups.map(l => l.name)); let name = 'vertical_kerning'; for (let k = 2; names.has(name); k++) name = `vertical_kerning_${k}`;
  const list = at < 0 ? [...lookups, { name, table: 'GPOS', uses: [{ feature: 'vkrn' }], items: next }] : lookups.flatMap((l, i) => (i !== at ? [l] : next.length ? [{ ...l, items: next }] : []));
  return setSource(p, { lookups: list.length ? list : undefined });
};
/** Whether an opened font brought kerning down the line of its own: pairs made here come on top of it. */
export const hasOwnUpDown = (p) => { try { return !!p.raw?.GPOS && readLayout(p.raw.GPOS, 'GPOS').features.some(f => f.tag === 'vkrn' && f.lookups.length); } catch { return false; } };
/** What stands in a column for each glyph that has a vertical form: glyph → its form. */
export const standsUpright = (p) => {
  const at = new Map(); p.glyphs.forEach((g, i) => { if (!g.removed && !at.has(g.name)) at.set(g.name, i); }); const out = new Map([...fontVert(p.raw?.GSUB)].filter(([g, to]) => p.glyphs[g] && !p.glyphs[g].removed && p.glyphs[to] && !p.glyphs[to].removed));
  (p.rules || []).forEach((r) => { if (r.kind === 'sub' && r.feature === 'vert' && !r.lang && r.input.length === 1 && at.has(r.input[0]) && at.has(r.output) && !out.has(at.get(r.input[0]))) out.set(at.get(r.input[0]), at.get(r.output)); });
  return out;
};
