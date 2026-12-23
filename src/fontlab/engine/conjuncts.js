// Testing Bangla conjuncts (যুক্তাক্ষর): shape each one with HarfBuzz and see whether the font
// joins it, or shows it broken (the hasanta still visible, a dotted circle, or a missing glyph).

import { SCRIPTS, SCRIPT_BY_ID, scriptOf, isConsonant, consonantsOf, CLUSTER_SEEDS } from './scripts';
import { addNamed, joiningType, joiningSamples, ruleOutputs } from './joining';
import { planLigatures, makeLigatures, nameFor } from './ligature';
import { addParts } from './edits';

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
  const v = joinerOf(script);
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
    const made = makeLigatures(p, plan); return { project: made.project, gid: made.gids[0] };
  }
  // a rule that is there already names the glyph (one that was deleted comes back)
  const had = ruleOutputs(p).get(`pres|${result.glyphs.join(' ')}`); if (byName.has(had)) return { project: p, gid: byName.get(had) };
  let { project: q, gid } = addNamed(p, { name: had || nameFor(p, result.text), advance: 0 }); const { name } = q.glyphs[gid];
  q = addParts(q, gid, ids.filter(g => g !== hasanta).map(g => ({ src: q, gid: g }))).project;
  if (!q.glyphs[gid].advance) q = { ...q, glyphs: q.glyphs.map((g, i) => (i === gid ? { ...g, advance: Math.round(q.upm * 0.6) } : g)) };
  if (!had) q = { ...q, rules: [...(q.rules || []), { kind: 'sub', feature: 'pres', input: result.glyphs, output: name }] };
  return { project: q, gid };
};

/**
 * How a script writes consonant + virama + consonant when there is no conjunct glyph:
 * 'half' (the first letter's half form, Devanagari, Gujarati…), 'below' (the second letter
 * under the first, Khmer, Myanmar, Kannada, Telugu, Odia, Javanese…) or 'visible' (Tamil).
 */
export const CLUSTER_FORM = { Deva: 'half', Gujr: 'half', Beng: 'half', Guru: 'half', Sinh: 'half', Kthi: 'half', Taml: 'visible' };
const ZWJ = 0x200D;
/**
 * Letters that have a form of their own after (or before) the virama:
 * reph  – ra + virama, the hook above the next letter       under – virama + letter, a stroke or small letter below
 * post  – virama + letter, a form that follows the letter   pre   – virama + letter, a form that moves in front of it
 * zwj   – the joined forms are typed with a joiner after the virama (Sinhala)
 * kinzi – the letters that become a small sign above the next one (Myanmar)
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
  Khmr: { pre: [0x179A] },
  Mymr: { kinzi: [[0x1004, 0x103A, 0x1039]] },
};
/** The virama as typed inside a cluster: with a joiner after it where the script asks for one. */
export const joinerOf = (script) => { const v = SCRIPT_BY_ID[script]?.virama; return v ? String.fromCodePoint(...(LETTER_FORMS[script]?.zwj ? [v, ZWJ] : [v])) : ''; };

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
  const has = new Set(project.glyphs.flatMap(g => (g.removed ? [] : g.unicodes))); const cons = consonantsOf(script).filter(cp => has.has(cp));
  const plain = cons.filter(cp => ![own.reph, own.under, own.post, own.pre].some(l => l?.includes(cp))); const ch = (cp) => String.fromCodePoint(cp);
  const tests = []; const add = (suffix, cp, texts) => { if (texts.length) tests.push({ key: `${suffix}|${cp}`, texts }); };
  cons.forEach((cp) => {
    const others = plain.filter(x => x !== cp).slice(0, 4).map(ch);
    if (CLUSTER_FORM[script] === 'half') add('half', cp, [`${ch(cp)}${ch(SCRIPT_BY_ID[script].virama)}\u200D`]);
    if (own.reph?.includes(cp)) add('reph', cp, others.map(x => ch(cp) + v + x));
    ['below', 'post', 'pre'].forEach((suffix) => { if (suffix === 'below' ? own.under?.includes(cp) || CLUSTER_FORM[script] !== 'half' : own[suffix]?.includes(cp)) add(suffix, cp, others.map(x => x + v + ch(cp))); });
  });
  const seen = new Map(testConjuncts(hb, buffer, { ...project, glyphs: has.has(0x200D) ? project.glyphs : project.glyphs.map((g, i) => (i ? g : { ...g, unicodes: [0x200D] })) }, tests.flatMap(x => x.texts)).map(x => [x.text, x.status === 'ok']));
  tests.forEach((x) => { if (x.texts.every(t => seen.get(t))) out.add(x.key); });
  return out;
};

/**
 * The forms consonants take in clusters, as glyphs with their rules: half forms (consonant +
 * virama → consonant.half) or below forms (virama + consonant → consonant.below) for every
 * consonant of a script in the font, and the forms particular letters have (reph, ra-phala,
 * ya-phala, Khmer's coeng ro, Myanmar's kinzi). With them, every pair of consonants shapes without
 * a glyph of its own. The new glyphs are copies of the letter, ready to redraw.
 * `essential` leaves out half forms where a font normally draws whole conjuncts (Bangla, Gurmukhi);
 * `inFont` (from formsInFont) are forms the font has already.
 * @returns {{ project, added: number, rules: number, kind: 'half'|'below' }}
 */
export const makeClusterForms = (p, script, { essential = false, inFont = null } = {}) => {
  const sc = SCRIPT_BY_ID[script];
  const kind = CLUSTER_FORM[script] === 'half' ? 'half' : 'below';
  const none = { project: p, added: 0, rules: 0, kind };
  if (!sc?.virama || CLUSTER_FORM[script] === 'visible') return none;
  const byCp = new Map(); const byName = new Map();
  p.glyphs.forEach((g, i) => { if (!g.removed) { if (!byName.has(g.name)) byName.set(g.name, i); g.unicodes.forEach(cp => { if (!byCp.has(cp)) byCp.set(cp, i); }); } });
  const own = LETTER_FORMS[script] || {};
  if (!byCp.has(sc.virama) || (own.zwj && !byCp.has(ZWJ))) return none;
  const nm = (cp) => p.glyphs[byCp.get(cp)]?.name;
  const join = own.zwj ? [nm(sc.virama), nm(ZWJ)] : [nm(sc.virama)];
  const ruled = ruleOutputs(p);
  let q = p; let added = 0; const rules = [];
  const u = p.upm;
  // how a new form is laid out until it is drawn: [scale x, scale y, x (of the letter's width), y (of the em), width (of the letter's)]
  const LAY = { half: [1, 1, 0, 0, 0.7], below: [0.6, 0.6, -0.8, -0.45, 0], reph: [0.45, 0.45, -0.3, 0.55, 0], post: [0.6, 1, 0, 0, 0.6], pre: [0.4, 1, 0, 0, 0.4], kinzi: [0.45, 0.45, -0.7, 0.55, 0] };
  const under = [0.45, 0.45, -0.6, -0.25, 0];
  const make = (feature, input, cp, suffix, lay = LAY[suffix]) => {
    const key = `${feature}|${input.join(' ')}`; const had = ruled.get(key);
    if ((had && byName.has(had)) || (!had && inFont?.has(`${suffix}|${cp}`))) return;
    const gid = byCp.get(cp); const base = p.glyphs[gid]; const name = had || `${base.name}.${suffix}`;
    if (!byName.has(name)) {
      const [a, d, x, y, w] = lay;
      const made = addNamed(q, { name, advance: Math.round(base.advance * w), components: [{ glyph: gid, a, b: 0, c: 0, d, dx: Math.round(base.advance * x), dy: Math.round(u * y) }] });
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
  if (!(essential && kind === 'half' && leavesHalves(script))) {
    has(consonantsOf(script)).forEach((cp) => {
      // Bangla's ra has no half form; elsewhere it is the "eyelash" ra, typed with a joiner
      if (kind === 'half' && !(script === 'Beng' && own.reph.includes(cp))) make('half', [nm(cp), ...join], cp, 'half');
      if (kind === 'below' && !special.has(cp)) make('blwf', [...join, nm(cp)], cp, 'below');
    });
  }
  if (rules.length) q = { ...q, rules: [...(q.rules || []), ...rules] };
  return { project: q, added, rules: rules.length, kind };
};
