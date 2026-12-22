// Testing Bangla conjuncts (যুক্তাক্ষর): shape each one with HarfBuzz and see whether the font
// joins it, or shows it broken (the hasanta still visible, a dotted circle, or a missing glyph).

import { SCRIPTS, SCRIPT_BY_ID, scriptOf, isConsonant, consonantsOf, CLUSTER_SEEDS } from './scripts';
import { joiningType, joiningSamples } from './joining';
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

/** The virama (hasanta, halant, coeng) of the script a text is in, or null. */
export const viramaOf = (text) => {
  for (const ch of text) { const sc = SCRIPT_BY_ID[scriptOf(ch.codePointAt(0))]; if (sc?.virama) return sc.virama; }
  return null;
};

/** Scripts of a font that join letters through a virama: [{ id, name, virama }]. */
export const clusterScriptsOf = (project) => {
  const ids = new Set();
  project.glyphs.forEach(g => { if (!g.removed) g.unicodes.forEach(cp => { const sc = SCRIPT_BY_ID[scriptOf(cp)]; if (sc?.virama && isConsonant(sc.id, cp)) ids.add(sc.id); }); });
  return SCRIPTS.filter(sc => ids.has(sc.id));
};

/** Everyday clusters of a script, for the Problems check: Bangla's long list, others' common ones. */
export const everydayClusters = (script) => (script === 'Beng' ? BANGLA_CONJUNCTS : (CLUSTER_SEEDS[script] || '').split(/\s+/).filter(Boolean));

/**
 * Clusters to test for a script: the everyday Bangla list, or every pair of the font's
 * consonants joined by the virama (and the font's own consonant + virama + ra / ya, for reph and
 * the below and after forms).
 */
export const clusterList = (project, script) => {
  if (script === 'Beng') return BANGLA_CONJUNCTS;
  // Tamil writes most clusters with a visible pulli: only its few real conjuncts are tested
  if (CLUSTER_FORM[script] === 'visible') return everydayClusters(script);
  const sc = SCRIPT_BY_ID[script];
  if (!sc?.virama) return [];
  const has = new Set(project.glyphs.filter(g => !g.removed).flatMap(g => g.unicodes));
  const cons = consonantsOf(script).filter(cp => has.has(cp));
  const v = String.fromCodePoint(sc.virama);
  const out = [];
  cons.forEach(a => cons.forEach(b => out.push(String.fromCodePoint(a) + v + String.fromCodePoint(b))));
  return out;
};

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
    const virama = cmap.get(viramaOf(text) ?? HASANTA);
    if (virama !== undefined && ids.includes(virama)) return { text, status: 'broken', reason: 'The virama shows: the letters don’t join', glyphs };
    return { text, status: 'ok', reason: '', glyphs };
  });
  return results;
};

/** Whether a project draws Bangla letters. */
export const hasBangla = (project) => project.glyphs.some(g => g.unicodes.includes(0x0995));

/**
 * Test the joining forms of every joining letter (Arabic, Syriac, N'Ko, Mongolian…): shaped
 * first, middle and last, a form that comes out as the lone letter is missing.
 * @returns {{ text: string, cp: number, status: 'ok'|'broken', missing: string[], glyphs: string[] }[]}
 */
export const testJoining = (hb, buffer, project) => {
  const font = new hb.Font(new hb.Face(new hb.Blob(buffer)));
  const quiet = new Set([0]);
  project.glyphs.forEach((g, i) => { if (g.unicodes.some(cp => cp === 0x20 || cp === 0x200D || cp === 0x200C)) quiet.add(i); });
  // The glyph the letter became (the joiners around it are left out by their position)
  const letterGlyph = (text, cp) => {
    const at = text.indexOf(String.fromCodePoint(cp));
    const buf = new hb.Buffer(); buf.addText(text); buf.guessSegmentProperties(); hb.shape(font, buf);
    // HarfBuzz merges the joiner into the letter's cluster and draws it with the space glyph
    const info = buf.getGlyphInfos().find(i => i.cluster === at && !quiet.has(i.codepoint));
    return info ? info.codepoint : 0;
  };
  const out = [];
  project.glyphs.forEach((g) => {
    if (g.removed) return;
    const cp = g.unicodes.find(c => joiningType(c) !== 'U');
    if (cp === undefined) return;
    const forms = joiningSamples(cp);
    const lone = letterGlyph(forms.isol, cp);
    const missing = []; const glyphs = [];
    ['init', 'medi', 'fina'].forEach((f) => {
      if (!forms[f]) return;
      const id = letterGlyph(forms[f], cp);
      glyphs.push(project.glyphs[id]?.name || `#${id}`);
      if (id === lone) missing.push(f);
    });
    out.push({ text: String.fromCodePoint(cp), cp, status: missing.length ? 'broken' : 'ok', missing, glyphs });
  });
  return out;
};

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
  const v = viramaOf(result.text) ?? HASANTA;
  const hasanta = p.glyphs.findIndex(g => !g.removed && g.unicodes.includes(v));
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

/**
 * How a script writes consonant + virama + consonant when there is no conjunct glyph:
 * 'half' (the first letter's half form, Devanagari, Gujarati…), 'below' (the second letter
 * under the first, Khmer, Myanmar, Kannada, Telugu, Sinhala, Javanese…) or 'visible' (Tamil).
 */
export const CLUSTER_FORM = {
  Deva: 'half', Gujr: 'half', Beng: 'half', Guru: 'half', Orya: 'half', Tirh: 'half', Kthi: 'half', Mahj: 'half', Shrd: 'half', Sidd: 'half', Modi: 'half', Nand: 'half', Gong: 'half',
  Taml: 'visible',
};
const RA_OFFSET = 0x30; // ra sits at the same offset in each ISCII-based block; its half form is the reph

/**
 * Half forms (consonant + virama → consonant.half, feature half) or below forms (virama +
 * consonant → consonant.below, feature blwf) for every consonant of a script in the font: with
 * them, every pair of consonants shapes without a glyph of its own. The new glyphs are copies of
 * the letter, ready to redraw.
 * @returns {{ project, added: number, rules: number, kind: 'half'|'below' }}
 */
export const makeClusterForms = (p, script) => {
  const sc = SCRIPT_BY_ID[script];
  const kind = CLUSTER_FORM[script] === 'half' ? 'half' : 'below';
  if (!sc?.virama || CLUSTER_FORM[script] === 'visible') return { project: p, added: 0, rules: 0, kind };
  const byCp = new Map(); const byName = new Map();
  p.glyphs.forEach((g, i) => { if (!g.removed) { if (!byName.has(g.name)) byName.set(g.name, i); g.unicodes.forEach(cp => { if (!byCp.has(cp)) byCp.set(cp, i); }); } });
  const vg = byCp.get(sc.virama);
  if (vg === undefined) return { project: p, added: 0, rules: 0, kind };
  const virama = p.glyphs[vg].name;
  const feature = kind === 'half' ? 'half' : 'blwf';
  const ruled = new Set((p.rules || []).filter(r => r.kind === 'sub' && r.feature === feature).map(r => r.input.join(' ')));
  let q = p; let added = 0; const rules = [];
  consonantsOf(script).forEach((cp) => {
    const gid = byCp.get(cp);
    if (gid === undefined) return;
    if (kind === 'half' && script !== 'Guru' && (cp & 0x7F) === RA_OFFSET) return; // ra + virama is the reph
    const base = q.glyphs[gid];
    const input = kind === 'half' ? [base.name, virama] : [virama, base.name];
    if (ruled.has(input.join(' '))) return;
    const name = `${base.name}.${kind}`;
    let fid = byName.get(name);
    if (fid === undefined) {
      const m = kind === 'half'
        ? { glyph: gid, a: 1, b: 0, c: 0, d: 1, dx: 0, dy: 0 }
        : { glyph: gid, a: 0.6, b: 0, c: 0, d: 0.6, dx: Math.round(-base.advance * 0.8), dy: Math.round(-q.upm * 0.45) };
      q = addGlyph(q, { name, advance: kind === 'half' ? Math.round(base.advance * 0.7) : 0, components: [m] });
      fid = q.glyphs.length - 1; byName.set(name, fid); added++;
    }
    rules.push({ kind: 'sub', feature, input, output: name });
  });
  // half-form scripts: ra + virama is the reph above the next letter, virama + ra the stroke below
  const raCp = (sc.virama & ~0x7F) | RA_OFFSET;
  const ra = byCp.get(raCp);
  if (kind === 'half' && script !== 'Guru' && ra !== undefined && /\p{L}/u.test(String.fromCodePoint(raCp))) {
    const raName = q.glyphs[ra].name; const adv = q.glyphs[ra].advance;
    const extra = [
      ['rphf', [raName, virama], `${raName}.reph`, { glyph: ra, a: 0.45, b: 0, c: 0, d: 0.45, dx: Math.round(-adv * 0.3), dy: Math.round(q.upm * 0.55) }],
      ['blwf', [virama, raName], `${raName}.below`, { glyph: ra, a: 0.45, b: 0, c: 0, d: 0.45, dx: Math.round(-adv * 0.6), dy: Math.round(-q.upm * 0.25) }],
    ];
    const ruledAny = new Set((q.rules || []).filter(r => r.kind === 'sub').map(r => `${r.feature}|${r.input.join(' ')}`));
    extra.forEach(([feat, input, name, comp]) => {
      if (ruledAny.has(`${feat}|${input.join(' ')}`)) return;
      if (!byName.has(name)) { q = addGlyph(q, { name, advance: 0, components: [comp] }); byName.set(name, q.glyphs.length - 1); added++; }
      rules.push({ kind: 'sub', feature: feat, input, output: name });
    });
  }
  if (rules.length) q = { ...q, rules: [...(q.rules || []), ...rules] };
  return { project: q, added, rules: rules.length, kind };
};
