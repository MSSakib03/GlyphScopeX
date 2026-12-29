// Testing Bangla conjuncts (যুক্তাক্ষর): shape each one with HarfBuzz and see whether the font
// joins it, or shows it broken (the hasanta still visible, a dotted circle, or a missing glyph).

import { SCRIPTS, SCRIPT_BY_ID, scriptOf, isConsonant, consonantsOf, EVERYDAY_CLUSTERS } from './scripts';
import { addNamed, joiningType, joiningSamples, ruleOutputs } from './joining';
import { laidInMasters } from './masters';
import { planLigatures, makeLigatures, nameFor, placesIn, ruleFor, conjunctHalves } from './ligature';
import { hasDrawing, needsDrawing, showsNothing } from './drawn';
import { addParts } from './edits';
import { hasInk, inkBounds } from './project';
import { COPY_PLACES } from './ownForms';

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
export const everydayClusters = (script) => (script === 'Beng' ? BANGLA_CONJUNCTS : (EVERYDAY_CLUSTERS[script] || '').split(/\s+/).filter(Boolean));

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
  const v = joinerOf(script);
  const pair = (a, b) => String.fromCodePoint(a) + v + String.fromCodePoint(b);
  // Sinhala joins the letters that have a form of their own, and the pairs that have a conjunct
  if (CLUSTER_FORM[script] === 'own') { const own = LETTER_FORMS[script]; return [...new Set([...everydayClusters(script), ...[...own.under, ...own.post].flatMap(b => cons.map(a => pair(a, b))), ...own.reph.flatMap(a => cons.map(b => pair(a, b)))])]; }
  // three letters, and vowel signs, meet other rules than two letters do
  const first = sc.consonants[0][0]; const like = first >= 0x0900 && first < 0x0D80 ? (first & ~0x7F) - 0x0900 : null;
  const longer = like === null ? [] : LONGER_CLUSTERS.map(t => [...t].map(ch => String.fromCodePoint(ch.codePointAt(0) + like)).join('')).filter(t => [...t].every(ch => has.has(ch.codePointAt(0))));
  return [...cons.flatMap(a => cons.map(b => pair(a, b))), ...longer];
};
// (in Devanagari; the other scripts of India have the same letters at the same places)
const LONGER_CLUSTERS = 'क्ष्म क्ष्य त्र्य ज्ज्व त्त्व न्त्र न्त्र्य न्द्र ष्ट्र स्त्र स्त्री क्षि क्ष्मी'.split(' ');

/**
 * Shape each conjunct and say how it came out. One that waits for a drawing, of a letter or of its
 * own glyph, is 'missing' that; `joined` says whether the font's rules join it all the same.
 * @param {object} hb  the harfbuzzjs API
 * @param {ArrayBuffer} buffer  the font
 * @param {object} project  for glyph names and the character map
 * @param {string[]} list
 * @returns {{ text: string, status: 'ok'|'broken'|'missing', reason: string, glyphs: string[], joined: boolean }[]}
 */
export const testConjuncts = (hb, buffer, project, list = BANGLA_CONJUNCTS) => {
  const cmap = new Map();
  project.glyphs.forEach((g, i) => { if (!g.removed) g.unicodes.forEach(cp => { if (!cmap.has(cp)) cmap.set(cp, i); }); });
  const dotted = cmap.get(DOTTED_CIRCLE);
  const empty = new Map(); // glyph id → whether it leaves a gap (in an opened font too: a conjunct is never meant to be empty)
  const waits = (id) => { if (!empty.has(id)) { const g = project.glyphs[id]; empty.set(id, !!g && showsNothing(g, project)); } return empty.get(id); };
  const font = new hb.Font(new hb.Face(new hb.Blob(buffer)));
  const results = list.map(text => {
    const missingChars = [...text].filter(ch => !cmap.has(ch.codePointAt(0)));
    const buf = new hb.Buffer();
    buf.addText(text);
    buf.guessSegmentProperties();
    hb.shape(font, buf);
    const ids = buf.getGlyphInfos().map(i => i.codepoint);
    const glyphs = ids.map(g => project.glyphs[g]?.name || `#${g}`);
    const as = (status, reason, joined = false) => ({ text, status, reason, glyphs, joined });
    if (missingChars.length) return as('missing', `The font has no ${missingChars.join(' ')}`);
    if (ids.includes(0)) return as('missing', 'A glyph is missing (.notdef)');
    const v = viramaOf(text) ?? HASANTA; const virama = cmap.get(v);
    const joined = !(dotted !== undefined && ids.includes(dotted)) && !(virama !== undefined && ids.includes(virama));
    const undrawn = [...new Set(text)].filter(ch => ch.codePointAt(0) !== v && waits(cmap.get(ch.codePointAt(0))));
    if (undrawn.length) return as('missing', `${undrawn.join(' ')} ${undrawn.length === 1 ? 'is' : 'are'} not drawn yet`, joined);
    if (joined) { const blank = ids.filter(id => id !== virama && waits(id)); return blank.length ? as('missing', `${glyphs[ids.indexOf(blank[0])]} has no drawing yet`, true) : as('ok', '', true); }
    const own = conjunctGlyph(project, text);
    if (own >= 0 && waits(own)) return as('broken', `Its glyph, ${project.glyphs[own].name}, has no drawing yet`);
    return as('broken', dotted !== undefined && ids.includes(dotted) ? 'Shows a dotted circle' : 'The virama shows: the letters don’t join');
  });
  return results;
};

/** The glyph a conjunct has in this font: built here, or the output of its rule. -1 with none. */
export const conjunctGlyph = (p, text) => {
  const at = placesIn(p); const own = at.byText.get(text);
  if (own !== undefined) return own;
  const rule = ruleFor(p, text);
  return rule ? at.byName.get(rule.output) ?? -1 : -1;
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
 * Make a glyph for a conjunct that breaks, and the rule that puts it in place. A glyph that is
 * waiting for its drawing already is given back as it is.
 * When the hasanta shows, the rule replaces the glyphs as the font leaves them now (so it also
 * works where the font already joins part of the conjunct), in the presentation stage after
 * the font's own rules; the new glyph starts as those glyphs without the hasanta. Otherwise
 * (a dotted circle) it replaces the typed letters, like any conjunct rule.
 * @returns {{ project, gid: number }|null}
 */
export const makeConjunct = (p, result) => (conjunctAdded(p, result) ? laidInMasters(p, q => conjunctAdded(q, result)) : null);
const conjunctAdded = (p, result) => {
  if (result.status !== 'broken') return null;
  const own = conjunctGlyph(p, result.text); if (own >= 0 && !hasInk(p, p.glyphs[own])) return { project: p, gid: own };
  const byName = new Map(); p.glyphs.forEach((g, i) => { if (!g.removed && !byName.has(g.name)) byName.set(g.name, i); });
  const v = viramaOf(result.text) ?? HASANTA;
  const hasanta = p.glyphs.findIndex(g => !g.removed && g.unicodes.includes(v));
  const ids = result.glyphs.map(n => byName.get(n));
  if (!ids.includes(hasanta) || ids.some(g => g === undefined)) {
    const plan = planLigatures(p, result.text).filter(x => !x.missing.length && !x.exists);
    if (!plan.length) return null;
    const made = makeLigatures(p, plan); return { project: made.project, gid: made.gids[0] };
  }
  // a rule that is there already names the glyph (one that was deleted comes back)
  const had = ruleOutputs(p).get(`pres|${result.glyphs.join(' ')}`); if (byName.has(had)) return { project: p, gid: byName.get(had) };
  // drawn, but its own rule never gets the letters: the new rule puts it in place
  if (own >= 0 && !had) return { project: { ...p, rules: [...(p.rules || []), { kind: 'sub', feature: 'pres', input: result.glyphs, output: p.glyphs[own].name }] }, gid: own };
  let { project: q, gid } = addNamed(p, { name: had || nameFor(p, result.text), advance: 0 }); const { name } = q.glyphs[gid];
  q = addParts(q, gid, ids.filter(g => g !== hasanta).map(g => ({ src: q, gid: g }))).project;
  if (!q.glyphs[gid].advance) q = { ...q, glyphs: q.glyphs.map((g, i) => (i === gid ? { ...g, advance: Math.round(q.upm * 0.6) } : g)) };
  if (!had) q = { ...q, rules: [...(q.rules || []), { kind: 'sub', feature: 'pres', input: result.glyphs, output: name }] };
  return { project: q, gid };
};

/**
 * How a script writes consonant + virama + consonant when there is no conjunct glyph:
 * 'half' (the first letter's half form, Devanagari, Gujarati…), 'below' (the second letter
 * under the first, Khmer, Myanmar, Kannada, Telugu, Odia, Javanese…), 'visible' (Tamil), or 'own'
 * (Sinhala: only the letters with a form of their own join, others show the virama).
 */
export const CLUSTER_FORM = { Deva: 'half', Gujr: 'half', Beng: 'half', Guru: 'half', Sinh: 'own', Kthi: 'half', Taml: 'visible' };
const ZWJ = 0x200D;
/**
 * Letters that have a form of their own after (or before) the virama:
 * reph  – ra + virama, the hook above the next letter       under – virama + letter, a stroke or small letter below
 * post  – virama + letter, a form that follows the letter   pre   – virama + letter, a form that moves in front of it
 * zwj   – the joined forms are typed with a joiner after the virama (Sinhala)
 * kinzi – the letters that become a small sign above the next one (Myanmar)
 * right – vowel signs on both sides of a letter, whose left part the shaper writes by itself: the glyph there is the
 *         right part, a sign of its own (ោ → ា) where there is one
 * low   – marks above that go below, as another sign, under a vowel sign above (ស៊ី)
 * tall  – vowel signs below that stand at the right of a letter with something under it, or with a tail
 * short – letters whose tail gives way to a letter standing below (န in န္တ)
 */
const LETTER_FORMS = {
  Deva: { reph: [0x0930], under: [0x0930] },
  Gujr: { reph: [0x0AB0], under: [0x0AB0] },
  Beng: { reph: [0x09B0, 0x09F0], under: [0x09B0, 0x09F0], post: [0x09AF] },
  Guru: { under: [0x0A30, 0x0A35, 0x0A39], post: [0x0A2F] },
  Orya: { reph: [0x0B30], post: [0x0B2F, 0x0B5F] },
  Knda: { reph: [0x0CB0] },
  Mlym: { pre: [0x0D30, 0x0D31], post: [0x0D2F, 0x0D35] },
  Sinh: { reph: [0x0DBB], under: [0x0DBB], post: [0x0DBA], zwj: true },
  Khmr: { pre: [0x179A], right: [[0x17BE, 0x17B8], [0x17BF], [0x17C0], [0x17C4, 0x17B6], [0x17C5]], low: { marks: [0x17C9, 0x17CA], to: 0x17BB, under: [0x17B7, 0x17B8, 0x17B9, 0x17BA, 0x17BE, 0x17D0] } },
  Mymr: { short: [0x1014], kinzi: [[0x1004, 0x103A, 0x1039]], tall: { signs: [0x102F, 0x1030], after: [0x103B, 0x103D, 0x103E, 0x1014, 0x1009, 0x100A, 0x100B, 0x100C, 0x101B], front: 0x103C, over: [0x102D, 0x102E, 0x1032, 0x1036, 0x103A] } },
};
/** The virama as typed inside a cluster: with a joiner after it where the script asks for one. */
export const joinerOf = (script) => { const v = SCRIPT_BY_ID[script]?.virama; return v ? String.fromCodePoint(...(LETTER_FORMS[script]?.zwj ? [v, ZWJ] : [v])) : ''; };

// The letters whose form below is the letter itself made smaller, as fonts of the script draw it (measured: below form laid over the
// letter, in two to four fonts each). Every other form below has a shape of its own. A script that is not here was not measured.
const SAME_BELOW = {
  Telu: 'ఖఙజఞణఱఴౙౚ', Knda: 'ಙಜಞಣಱೞ', Orya: 'ଖଗଘଙଚଛଝଟଠଡଣଦଧପଫଭଶଷସହ', Mymr: 'ကခဂဃငစဆဇဎဏတထဒဓပဖဗဘမယလဝသဟအ', Khmr: '',
};
/** Whether the form a letter takes in a cluster can begin as a copy of it. A reph, a kinzi, a form before or after and most forms below are signs of their own: those begin empty, over their pale letter. */
export const beginsAsCopy = (script, cp, suffix) => (suffix === 'below' ? !(LETTER_FORMS[script]?.under || []).includes(cp) && (SAME_BELOW[script]?.includes(String.fromCodePoint(cp)) ?? !(script === 'Mlym' && cp === 0x0D32)) : !['reph', 'kinzi', 'pre', 'post'].includes(suffix) && !(suffix === 'half' && LETTER_FORMS[script]?.reph?.includes(cp))); // (ra's half form, the "eyelash", is a sign too)

/** How a glyph stands: 'drawn', put together from 'parts', a 'copy' of one letter waiting to be redrawn, or 'empty'. */
export const formState = (p, gid) => {
  const g = p.glyphs[gid]; if (!g || g.removed || !hasInk(p, g)) return 'empty';
  if (g.contours?.length || !g.components?.length) return 'drawn';
  return g.meta?.built || g.components.length > 1 || !g.name.startsWith(`${p.glyphs[g.components[0].glyph]?.name}.`) ? 'parts' : 'copy';
};
/**
 * The forms letters take in clusters that wait for their drawing though the letter is drawn: empty ones, and those
 * that are still the untouched copy of their letter (a small র where the reph should be, in a font begun earlier).
 * @returns {{ gid: number, name: string, suffix: 'reph'|'below'|'post'|'pre'|'half'|'kinzi'|'right'|'tall'|'short', cp: number }[]}  `cp`: the letter
 */
const isShort = (name, p) => p.glyphs.some(g => !g.removed && g.name === name.slice(0, -6) && g.unicodes.some(cp => LETTER_FORMS[scriptOf(cp)]?.short?.includes(cp)));
export const formsWaiting = (p) => { const byName = new Map(); p.glyphs.forEach((g, i) => { if (!g.removed && !byName.has(g.name)) byName.set(g.name, i); }); return p.glyphs.flatMap((g, gid) => {
  const suffix = !g.removed && !g.unicodes.length && /\.(reph|below|post|pre|half|kinzi|right|tall|short)$/.exec(g.name)?.[1]; if (suffix === 'short' && !isShort(g.name, p)) return [];
  const state = suffix && formState(p, gid); if (!suffix || !(state === 'copy' || (state === 'empty' && needsDrawing(g, p)))) return [];
  const base = p.glyphs[state === 'copy' ? g.components[0].glyph : byName.get(g.name.slice(0, -suffix.length - 1))]; const cp = base?.unicodes[0];
  return cp !== undefined && hasDrawing(p, base) && g.name.startsWith(`${base.name}.`) ? [{ gid, name: g.name, suffix, cp }] : [];
}); };

/** Whether half forms are left out of the forms a script needs most (it draws whole conjuncts instead). */
export const leavesHalves = (script) => ['Beng', 'Guru'].includes(script);
/** The characters a script's cluster forms are typed with that the font lacks: the virama and, in Sinhala, the joiner. */
export const missingJoiners = (p, script) => [...joinerOf(script)].map(c => c.codePointAt(0)).filter(cp => !p.glyphs.some(g => !g.removed && g.unicodes.includes(cp)));

/**
 * The cluster forms a font makes by its own rules, so that no second one is added: "suffix|code
 * point" for every letter whose half, below or other form comes out without a visible virama
 * beside several other letters.
 */
export const formsInFont = (hb, buffer, project, script) => {
  const own = LETTER_FORMS[script] || {}; const v = joinerOf(script); const out = new Set(); if (!v) return out;
  const has = new Set(project.glyphs.flatMap(g => (g.removed ? [] : g.unicodes))); const cons = consonantsOf(script).filter(cp => has.has(cp)); const half = CLUSTER_FORM[script] === 'half'; const stacks = !half && CLUSTER_FORM[script] !== 'own';
  const plain = cons.filter(cp => ![own.reph, own.under, own.post, own.pre].some(l => l?.includes(cp))); const ch = (cp) => String.fromCodePoint(cp);
  const tests = []; const add = (suffix, cp, texts) => { if (texts.length) tests.push({ key: `${suffix}|${cp}`, texts }); };
  cons.forEach((cp) => {
    const others = plain.filter(x => x !== cp).slice(0, 4).map(ch);
    if (half) add('half', cp, [`${ch(cp)}${ch(SCRIPT_BY_ID[script].virama)}\u200D`]);
    if (own.reph?.includes(cp)) add('reph', cp, others.map(x => ch(cp) + v + x));
    ['below', 'post', 'pre'].forEach((suffix) => { if (suffix === 'below' ? own.under?.includes(cp) || stacks : own[suffix]?.includes(cp)) add(suffix, cp, others.map(x => x + v + ch(cp))); });
  });
  const seen = new Map(testConjuncts(hb, buffer, { ...project, glyphs: has.has(0x200D) ? project.glyphs : project.glyphs.map((g, i) => (i ? g : { ...g, unicodes: [0x200D] })) }, tests.flatMap(x => x.texts)).map(x => [x.text, x.joined]));
  tests.forEach((x) => { if (x.texts.every(t => seen.get(t))) out.add(x.key); });
  // a sign whose own glyph no longer comes out where another belongs is swapped by the font
  const swaps = [...(own.right || []).map(([cp]) => [`right|${cp}`, cp, ch(cp)]), ...(own.low?.marks || []).map(cp => [`low|${cp}`, cp, ch(cp) + ch(own.low.under[1])]), ...(own.tall?.signs || []).map(cp => [`tall|${cp}`, cp, ch(own.tall.after[2]) + ch(cp)])].filter(([, , t]) => plain.length && [...t].every(c => has.has(c.codePointAt(0))));
  const nameOf = (cp) => project.glyphs.find(g => !g.removed && g.unicodes.includes(cp))?.name;
  // (a letter shortened over another: its own glyph does not come out there)
  const over = (own.short || []).filter(cp => has.has(cp) && plain.some(x => x !== cp)); testConjuncts(hb, buffer, project, over.map(cp => ch(cp) + v + ch(plain.find(x => x !== cp)))).forEach((x, i) => { if (x.joined && !x.glyphs.includes(nameOf(over[i]))) out.add(`short|${over[i]}`); });
  testConjuncts(hb, buffer, project, swaps.map(([, , t]) => ch(plain[0]) + t)).forEach((x, i) => { if (!x.glyphs.includes(nameOf(swaps[i][1]))) out.add(swaps[i][0]); });
  return out;
};

/**
 * The forms consonants take in clusters, as glyphs with their rules: half forms (consonant +
 * virama → consonant.half) or below forms (virama + consonant → consonant.below) for every
 * consonant of a script in the font, and the forms particular letters have (reph, ra-phala,
 * ya-phala, Khmer's coeng ro, Myanmar's kinzi and tall u), and the half forms of its conjuncts. With them, every pair of consonants shapes without
 * a glyph of its own. A new glyph is a copy of the letter where the form is the letter made smaller, and else empty (beginsAsCopy).
 * `essential` leaves out half forms where a font normally draws whole conjuncts (Bangla, Gurmukhi);
 * `inFont` (from formsInFont) are forms the font has already.
 * @returns {{ project, added: number, rules: number, kind: 'half'|'below'|'own' }}
 */
export const makeClusterForms = (p, script, o) => laidInMasters(p, q => formsAdded(q, script, o));
const formsAdded = (p, script, { essential = false, inFont = null } = {}) => {
  const sc = SCRIPT_BY_ID[script];
  const kind = ['half', 'own'].includes(CLUSTER_FORM[script]) ? CLUSTER_FORM[script] : 'below';
  const none = { project: p, added: 0, rules: 0, kind };
  if (!sc?.virama || CLUSTER_FORM[script] === 'visible') return none;
  const byCp = new Map(); const byName = new Map();
  p.glyphs.forEach((g, i) => { if (!g.removed) { if (!byName.has(g.name)) byName.set(g.name, i); g.unicodes.forEach(cp => { if (!byCp.has(cp)) byCp.set(cp, i); }); } });
  const own = LETTER_FORMS[script] || {};
  if (!byCp.has(sc.virama) || (own.zwj && !byCp.has(ZWJ))) return none;
  const nm = (cp) => p.glyphs[byCp.get(cp)]?.name;
  const join = own.zwj ? [nm(sc.virama), nm(ZWJ)] : [nm(sc.virama)];
  const ruled = ruleOutputs(p);
  let q = p; let added = 0; const rules = []; let tallAfter = null; let shortOver = null;
  const u = p.upm;
  // how a new form is laid out until it is drawn: [scale x, scale y, x (of the letter's width), y (of the em), width (of the letter's)]
  const LAY = { half: [1, 1, COPY_PLACES.half[0], 0, COPY_PLACES.half[1]], below: [0.6, 0.6, COPY_PLACES.below[0], -0.45, COPY_PLACES.below[1]], reph: [0.45, 0.45, -0.3, 0.55, 0], post: [0.6, 1, 0, 0, 0.6], pre: [0.4, 1, 0, 0, 0.4], kinzi: [0.45, 0.45, -0.7, 0.55, 0], right: [1, 1, 0, 0, 1], tall: [1, 1, 0, 0, 1] };
  const under = [0.45, 0.45, -0.6, -0.25, 0];
  const make = (feature, input, cp, suffix, lay = LAY[suffix]) => {
    const key = `${feature}|${input.join(' ')}`; const had = ruled.get(key);
    if ((had && byName.has(had)) || (!had && inFont?.has(`${suffix}|${cp}`))) return;
    const gid = byCp.get(cp); const base = p.glyphs[gid]; const name = had || `${base.name}.${suffix}`;
    if (!byName.has(name)) {
      const [a, d, x, y, w] = lay;
      const made = addNamed(q, { name, advance: Math.round(base.advance * w), components: !beginsAsCopy(script, cp, suffix) ? [] : [{ glyph: gid, a, b: 0, c: 0, d, dx: Math.round(base.advance * x), dy: Math.round(u * y) }] });
      q = made.project; byName.set(name, made.gid); added++;
    }
    if (had) return;
    ruled.set(key, name); rules.push({ kind: 'sub', feature, input, output: name });
  };
  const has = (list) => (list || []).filter(cp => byCp.has(cp));
  // a letter with a dot below reaches the shaper as two characters: put its own glyph back, so its forms are found
  has(consonantsOf(script)).forEach((cp) => {
    const two = [...String.fromCodePoint(cp).normalize('NFD')].map(ch => ch.codePointAt(0));
    if (two.length !== 2 || !two.every(c => byCp.has(c)) || ruled.has(`nukt|${two.map(nm).join(' ')}`)) return;
    const pair = two.map(nm); ruled.set(`nukt|${pair.join(' ')}`, nm(cp)); rules.push({ kind: 'sub', feature: 'nukt', input: pair, output: nm(cp) });
    // from now on conjuncts that begin with the two (ড়্গ) meet the one glyph: their rules take it too
    (p.rules || []).filter(x => x.kind === 'sub' && x.feature !== 'nukt' && x.input.length > 2).forEach((x) => {
      const input = x.input.reduce((l, n) => (n === pair[1] && l[l.length - 1] === pair[0] ? [...l.slice(0, -1), nm(cp)] : [...l, n]), []); const key = `${x.feature}|${input.join(' ')}`;
      if (input.length < x.input.length && !ruled.has(key)) { ruled.set(key, x.output); rules.push({ ...x, input }); }
    });
  });
  // the letters with forms of their own come first: a shaper looks for them before the rest
  has(own.reph).forEach(cp => make('rphf', [nm(cp), ...join], cp, 'reph'));
  (own.kinzi || []).filter(seq => seq.every(cp => byCp.has(cp))).forEach(seq => make('rphf', seq.map(nm), seq[0], 'kinzi'));
  has(own.pre).forEach(cp => make('pref', [...join, nm(cp)], cp, 'pre'));
  has(own.post).forEach(cp => make('pstf', [...join, nm(cp)], cp, 'post'));
  has(own.under).forEach(cp => make('blwf', [...join, nm(cp)], cp, 'below', under));
  const special = new Set([...(own.pre || []), ...(own.post || []), ...(own.under || [])]);
  (own.right || []).filter(([cp]) => byCp.has(cp)).forEach(([cp, same]) => {
    if (!byCp.has(same)) { make('psts', [nm(cp)], cp, 'right'); return; }
    if (!inFont?.has(`right|${cp}`) && !ruled.has(`psts|${nm(cp)}`)) rules.push({ kind: 'sub', feature: 'psts', input: [nm(cp)], output: nm(same) });
  });
  // rules in context, each only once
  const inContext = (r) => { if (![...(p.rules || []), ...rules].some(x => x.kind === 'ctx' && JSON.stringify([x.feature, x.backtrack, x.input, x.lookahead]) === JSON.stringify([r.feature, r.backtrack, r.input, r.lookahead]))) rules.push({ kind: 'ctx', ...r }); };
  if (own.low && byCp.has(own.low.to)) {
    const marks = has(own.low.marks).filter(cp => !inFont?.has(`low|${cp}`)); const above = has(own.low.under);
    if (marks.length && above.length) inContext({ feature: 'blws', backtrack: [], input: [marks.map(nm)], lookahead: [above.map(nm)], output: nm(own.low.to) });
  }
  if (own.tall) {
    const signs = has(own.tall.signs).filter(cp => !inFont?.has(`tall|${cp}`)); const names = signs.map(cp => `${nm(cp)}.tall`);
    signs.forEach((cp, i) => { if (byName.has(names[i])) return; const g = p.glyphs[byCp.get(cp)]; const made = addNamed(q, { name: names[i], advance: Math.max(g.advance, Math.round(u * 0.25)), components: [{ glyph: byCp.get(cp), a: 1, b: 0, c: 0, d: 1, dx: Math.round(Math.max(0, -(inkBounds(p, byCp.get(cp))?.xMin ?? 0)) + u * 0.04), dy: 0 }] }); q = made.project; byName.set(names[i], made.gid); added++; });
    tallAfter = () => {
      const low = [...byName.keys()].filter(n => /\.below$/.test(n) && has(consonantsOf(script)).some(cp => n === `${nm(cp)}.below`)); const after = [...has(own.tall.after).map(nm), ...low]; const over = has(own.tall.over).map(nm);
      const spots = [[after], ...(byCp.has(own.tall.front) ? [[[nm(own.tall.front)], has(consonantsOf(script)).map(nm)]] : [])];
      if (signs.length && after.length) spots.flatMap(b => [b, ...(over.length ? [[...b, over]] : [])]).forEach(backtrack => inContext({ feature: 'blws', backtrack, input: [signs.map(nm)], lookahead: [], output: names }));
    };
  }
  const shorts = has(own.short).filter(cp => !inFont?.has(`short|${cp}`));
  if (shorts.length) {
    shorts.forEach((cp) => { const name = `${nm(cp)}.short`; if (byName.has(name)) return; const made = addNamed(q, { name, advance: p.glyphs[byCp.get(cp)].advance, components: [{ glyph: byCp.get(cp), a: 1, b: 0, c: 0, d: 1, dx: 0, dy: 0 }] }); q = made.project; byName.set(name, made.gid); added++; });
    shortOver = () => { const low = has(consonantsOf(script)).map(cp => `${nm(cp)}.below`).filter(n => byName.has(n)); if (low.length) inContext({ feature: 'blws', backtrack: [], input: [shorts.map(nm)], lookahead: [low], output: shorts.map(cp => `${nm(cp)}.short`) }); };
  }
  if (kind !== 'own' && !(essential && kind === 'half' && leavesHalves(script))) {
    has(consonantsOf(script)).forEach((cp) => {
      // Bangla's ra has no half form; elsewhere it is the "eyelash" ra, typed with a joiner
      if (kind === 'half' && !(script === 'Beng' && own.reph.includes(cp))) make('half', [nm(cp), ...join], cp, 'half');
      if (kind === 'below' && !special.has(cp)) make('blwf', [...join, nm(cp)], cp, 'below');
    });
  }
  tallAfter?.(); shortOver?.(); // (the below forms are made by now)
  if (rules.length) q = { ...q, rules: [...(q.rules || []), ...rules] };
  const halves = conjunctHalves(q); // क्ष + ् → the half form of the conjunct, for क्ष्म
  return { project: halves.project, added: added + halves.gids.length, rules: rules.length + halves.gids.length, kind };
};
