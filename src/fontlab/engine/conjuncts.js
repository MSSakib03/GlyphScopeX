// Testing Bangla conjuncts (যুক্তাক্ষর): shape each one with HarfBuzz and see whether the font
// joins it, or shows it broken (the hasanta still visible, a dotted circle, or a missing glyph).

import { planLigatures, makeLigatures, nameFor } from './ligature';
import { addGlyph, addParts } from './edits';

/** About 300 conjuncts in everyday Bangla, by first letter; reph, ra-phala and ya-phala forms included. */
export const BANGLA_CONJUNCTS = [
  'ক্ক ক্ট ক্ট্র ক্ত ক্ত্র ক্ন ক্ব ক্ম ক্য ক্র ক্ল ক্ষ ক্ষ্ণ ক্ষ্ব ক্ষ্ম ক্ষ্য ক্স',
  'খ্য খ্র',
  'গ্গ গ্ধ গ্ধ্য গ্ন গ্ন্য গ্ব গ্ম গ্য গ্র গ্ল',
  'ঘ্ন ঘ্য ঘ্র',
  'ঙ্ক ঙ্ক্ত ঙ্ক্য ঙ্ক্ষ ঙ্খ ঙ্গ ঙ্গ্য ঙ্ঘ ঙ্ঘ্য ঙ্ঘ্র ঙ্ম',
  'চ্চ চ্ছ চ্ছ্ব চ্ছ্র চ্ঞ চ্ব চ্য চ্র',
  'ছ্য ছ্র',
  'জ্জ জ্জ্ব জ্ঝ জ্ঞ জ্ব জ্য জ্র',
  'ঝ্য ঝ্র',
  'ঞ্চ ঞ্ছ ঞ্জ ঞ্ঝ',
  'ট্ট ট্ব ট্ম ট্য ট্র',
  'ঠ্য ঠ্র',
  'ড্ড ড্য ড্র',
  'ঢ্য ঢ্র',
  'ণ্ট ণ্ঠ ণ্ঠ্য ণ্ড ণ্ড্য ণ্ড্র ণ্ঢ ণ্ণ ণ্ব ণ্ম ণ্য',
  'ত্ত ত্ত্ব ত্ত্য ত্থ ত্ন ত্ব ত্ম ত্ম্য ত্য ত্র ত্র্য',
  'থ্ব থ্য থ্র',
  'দ্গ দ্ঘ দ্দ দ্দ্ব দ্ধ দ্ব দ্ভ দ্ভ্র দ্ম দ্য দ্র দ্র্য',
  'ধ্ন ধ্ব ধ্ম ধ্য ধ্র',
  'ন্ট ন্ট্র ন্ঠ ন্ড ন্ড্র ন্ত ন্ত্ব ন্ত্য ন্ত্র ন্ত্র্য ন্থ ন্থ্র ন্দ ন্দ্য ন্দ্ব ন্দ্র ন্ধ ন্ধ্য ন্ধ্র ন্ন ন্ব ন্ম ন্য ন্স',
  'প্ট প্ত প্ন প্প প্য প্র প্র্য প্ল প্স',
  'ফ্য ফ্র ফ্ল',
  'ব্জ ব্দ ব্ধ ব্ব ব্য ব্র ব্ল',
  'ভ্ব ভ্য ভ্র ভ্ল',
  'ম্ন ম্প ম্প্র ম্ফ ম্ব ম্ব্র ম্ভ ম্ভ্র ম্ম ম্য ম্র ম্ল',
  'য্য',
  'র্ক র্খ র্গ র্ঘ র্চ র্ছ র্জ র্ঝ র্ট র্ড র্ণ র্ত র্থ র্দ র্ধ র্ন র্প র্ফ র্ব র্ভ র্ম র্য র্ল র্শ র্ষ র্স র্হ র্ক্য র্চ্য র্জ্য র্ত্য র্ত্র র্দ্র র্ধ্ব র্ব্য র্ম্য র্শ্ব',
  'ল্ক ল্ক্য ল্গ ল্ট ল্ড ল্প ল্ফ ল্ব ল্ভ ল্ম ল্য ল্ল',
  'শ্চ শ্ছ শ্ন শ্ব শ্ম শ্য শ্র শ্ল',
  'ষ্ক ষ্ক্র ষ্ট ষ্ট্য ষ্ট্র ষ্ঠ ষ্ঠ্য ষ্ণ ষ্প ষ্প্র ষ্ফ ষ্ব ষ্ম ষ্য',
  'স্ক স্ক্র স্খ স্ট স্ট্র স্ত স্ত্ব স্ত্য স্ত্র স্থ স্থ্য স্ন স্প স্প্র স্প্ল স্ফ স্ব স্ম স্য স্র স্ল',
  'হ্ণ হ্ন হ্ব হ্ম হ্য হ্র হ্ল',
  'ড়্গ',
].join(' ').split(' ');

const HASANTA = 0x09CD;
const DOTTED_CIRCLE = 0x25CC;

/**
 * Shape each conjunct and say how it came out.
 * @param {object} hb  the harfbuzzjs API
 * @param {ArrayBuffer} buffer  the font
 * @param {object} project  for glyph names and the character map
 * @param {string[]} list
 * @returns {{ text: string, status: 'ok'|'broken'|'missing', reason: string, glyphs: string[] }[]}
 */
export const testConjuncts = (hb, buffer, project, list = BANGLA_CONJUNCTS) => {
  const cmap = new Map();
  project.glyphs.forEach((g, i) => { if (!g.removed) g.unicodes.forEach(cp => { if (!cmap.has(cp)) cmap.set(cp, i); }); });
  const hasanta = cmap.get(HASANTA);
  const dotted = cmap.get(DOTTED_CIRCLE);
  const font = new hb.Font(new hb.Face(new hb.Blob(buffer)));
  const results = list.map(text => {
    const missingChars = [...text].filter(ch => !cmap.has(ch.codePointAt(0)));
    const buf = new hb.Buffer();
    buf.addText(text);
    buf.guessSegmentProperties();
    hb.shape(font, buf);
    const ids = buf.getGlyphInfos().map(i => i.codepoint);
    const glyphs = ids.map(g => project.glyphs[g]?.name || `#${g}`);
    if (missingChars.length) return { text, status: 'missing', reason: `The font has no ${missingChars.join(' ')}`, glyphs };
    if (ids.includes(0)) return { text, status: 'missing', reason: 'A glyph is missing (.notdef)', glyphs };
    if (dotted !== undefined && ids.includes(dotted)) return { text, status: 'broken', reason: 'Shows a dotted circle', glyphs };
    if (hasanta !== undefined && ids.includes(hasanta)) return { text, status: 'broken', reason: 'The hasanta shows: the letters don’t join', glyphs };
    return { text, status: 'ok', reason: '', glyphs };
  });
  return results;
};

/** Whether a project draws Bangla letters (the test is offered only then). */
export const hasBangla = (project) => project.glyphs.some(g => g.unicodes.includes(0x0995));

/**
 * Make a glyph for a conjunct that breaks, and the rule that puts it in place.
 * When the hasanta shows, the rule replaces the glyphs as the font leaves them now (so it also
 * works where the font already joins part of the conjunct), in the presentation stage after
 * the font's own rules; the new glyph starts as those glyphs without the hasanta. Otherwise
 * (a dotted circle) it replaces the typed letters, like any conjunct rule.
 * @returns {{ project, gid: number }|null}
 */
export const makeConjunct = (p, result) => {
  if (result.status !== 'broken') return null;
  const byName = new Map(); p.glyphs.forEach((g, i) => { if (!g.removed && !byName.has(g.name)) byName.set(g.name, i); });
  const hasanta = p.glyphs.findIndex(g => !g.removed && g.unicodes.includes(HASANTA));
  const ids = result.glyphs.map(n => byName.get(n));
  if (!ids.includes(hasanta) || ids.some(g => g === undefined)) {
    const plan = planLigatures(p, result.text).filter(x => !x.missing.length && !x.exists);
    if (!plan.length) return null;
    return { project: makeLigatures(p, plan).project, gid: p.glyphs.length };
  }
  const taken = new Set(p.glyphs.map(g => g.name));
  const stem = nameFor(p, result.text);
  let name = stem; let k = 1;
  while (taken.has(name)) name = `${stem}.${k++}`;
  let q = addGlyph(p, { name, advance: 0 });
  const gid = q.glyphs.length - 1;
  q = addParts(q, gid, ids.filter(g => g !== hasanta).map(g => ({ src: q, gid: g }))).project;
  if (!q.glyphs[gid].advance) q = { ...q, glyphs: q.glyphs.map((g, i) => (i === gid ? { ...g, advance: Math.round(q.upm * 0.6) } : g)) };
  q = { ...q, rules: [...(q.rules || []), { kind: 'sub', feature: 'pres', input: result.glyphs, output: name }] };
  return { project: q, gid };
};
