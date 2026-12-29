// Ligatures and conjuncts made from typed text: ক্ষ, न्त, fi. Each becomes a new glyph (its
// drawing started from the letters it joins) and a rule that puts it in place of the letters.
// Also: matching SVG files to glyphs by their names, for importing many drawings at once.

import { addParts, importDrawing } from './edits';
import { svgToContours } from './svgImport';
import { SCRIPTS, SCRIPT_BY_ID, consonantsOf, scriptOf } from './scripts';
import { asSet } from './signOrder';
import { addNamed, joinedLigature, makeJoiningForms, makeLamAlef, ruleOutputs } from './joining';
import { laidInMasters } from './masters';

// Scripts shaped by HarfBuzz's Indic shaper, with their virama (hasanta) and letter ra. The letters that stand after the virama in a
// way of their own: `post` after the letter, `under` below it (as ra does), `pre` in front of it; `below`: all the others go below.
// `noReph`: ra + virama is no reph there; `zwj`: these forms are typed with a joiner after the virama.
const INDIC = [
  { script: 'Bengali', virama: 0x09CD, ra: [0x09B0, 0x09F0], post: [0x09AF] },
  { script: 'Devanagari', virama: 0x094D, ra: [0x0930] },
  { script: 'Gurmukhi', virama: 0x0A4D, ra: [0x0A30], under: [0x0A35, 0x0A39], post: [0x0A2F] },
  { script: 'Gujarati', virama: 0x0ACD, ra: [0x0AB0] },
  { script: 'Oriya', virama: 0x0B4D, ra: [0x0B30], post: [0x0B2F, 0x0B5F], below: true },
  { script: 'Tamil', virama: 0x0BCD, ra: [], visible: true }, // no reph and no half forms: the pulli is seen
  { script: 'Telugu', virama: 0x0C4D, ra: [0x0C30], noReph: true, below: true },
  { script: 'Kannada', virama: 0x0CCD, ra: [0x0CB0], below: true },
  { script: 'Malayalam', virama: 0x0D4D, ra: [0x0D30], noReph: true, pre: [0x0D30, 0x0D31], post: [0x0D2F, 0x0D35], below: true },
  // Scripts of the Universal Shaping Engine and Khmer / Myanmar, joined the same way
  { script: 'Sinhala', virama: 0x0DCA, ra: [0x0DBB], post: [0x0DBA], zwj: true },
  { script: 'Khmer', virama: 0x17D2, ra: [0x179A], pre: [0x179A], below: true },
  { script: 'Myanmar', virama: 0x1039, ra: [0x101B], below: true },
  { script: 'Javanese', virama: 0xA9C0, ra: [0xA9AB], below: true },
  { script: 'Balinese', virama: 0x1B44, ra: [0x1B2D], below: true },
  { script: 'Sundanese', virama: 0x1BAB, ra: [0x1B9B], below: true },
  { script: 'Tai_Tham', virama: 0x1A60, ra: [0x1A41], below: true },
];
// every other script that joins through a virama
SCRIPTS.forEach((s) => { if (s.virama && !INDIC.some(x => x.virama === s.virama)) INDIC.push({ script: s.id, virama: s.virama, ra: [], below: true }); });
const LAM_ALEF = /^[\u0644\u06B5-\u06B8\u076A\u08A6][\u0622\u0623\u0625\u0627\u0671-\u0673\u0675\u0773\u0774]$/u;
const JOINING_SCRIPT = /[\p{Script=Arabic}\p{Script=Syriac}\p{Script=Nko}\p{Script=Mongolian}\p{Script=Adlam}\p{Script=Mandaic}\p{Script=Phags_Pa}\p{Script=Manichaean}\p{Script=Hanifi_Rohingya}\p{Script=Sogdian}]/u;
const indicOf = (ch) => INDIC.find((s) => { try { s.re ??= new RegExp(`\\p{Script=${s.script}}`, 'u'); } catch { s.re = /(?!)/; } return s.re.test(ch); }) || null;

/** Common Bangla conjuncts, to make many at once: with the reph, ra-phala and ya-phala they join all of everyday Bangla. */
export const COMMON_BANGLA_CONJUNCTS = 'ক্ক ক্ট ক্ত ক্ন ক্ব ক্ম ক্ল ক্ষ ক্ষ্ণ ক্ষ্ব ক্ষ্ম ক্স গ্গ গ্ধ গ্ন গ্ব গ্ম গ্ল ঘ্ন ঙ্ক ঙ্ক্ত ঙ্ক্ষ ঙ্খ ঙ্গ ঙ্ঘ ঙ্ম চ্চ চ্ছ চ্ছ্ব চ্ঞ চ্ব জ্জ জ্জ্ব জ্ঝ জ্ঞ জ্ব ঞ্চ ঞ্ছ ঞ্জ ঞ্ঝ ট্ট ট্ব ট্ম ড়্গ ড্ড ণ্ট ণ্ঠ ণ্ড ণ্ঢ ণ্ণ ণ্ব ণ্ম ত্ত ত্ত্ব ত্থ ত্ন ত্ব ত্ম থ্ব দ্গ দ্ঘ দ্দ দ্দ্ব দ্ধ দ্ব দ্ভ দ্ম ধ্ন ধ্ব ধ্ম ন্ট ন্ঠ ন্ড ন্ত ন্ত্ব ন্ত্র ন্থ ন্দ ন্দ্ব ন্দ্র ন্ধ ন্ন ন্ব ন্ম ন্স প্ট প্ত প্ন প্প প্ল প্স ফ্ল ব্জ ব্দ ব্ধ ব্ব ব্ল ভ্ব ভ্ল ম্ন ম্প ম্ফ ম্ব ম্ভ ম্ম ম্ল ল্ক ল্গ ল্ট ল্ড ল্প ল্ফ ল্ব ল্ভ ল্ম ল্ল শ্চ শ্ছ শ্ন শ্ব শ্ম শ্ল ষ্ক ষ্ট ষ্ঠ ষ্ণ ষ্প ষ্ফ ষ্ব ষ্ম স্ক স্খ স্ট স্ত স্ত্ব স্ত্র স্থ স্ন স্প স্প্ল স্ফ স্ব স্ম স্ল হ্ণ হ্ন হ্ব হ্ম হ্ল';
/** Common Latin ligatures. */
export const COMMON_LATIN_LIGATURES = 'fi fl ff ffi ffl';

/**
 * What kind of rule a typed sequence needs, and a name for its glyph.
 * Indic: र्/র্ alone is a reph, virama + ra a below form, virama + ya (Bangla) an after form,
 * a letter + virama a half form, letters joined by a virama a conjunct, anything else a
 * presentation form (such as রু). Every other script: a ligature. `also`: a second feature the rule
 * goes in (a shaper asks for half forms only before another consonant; at a word's end it is haln).
 * @returns {{ feature: string, label: string, also?: string }}
 */
export const kindOf = (text) => {
  let cps = [...text].map(ch => ch.codePointAt(0));
  const s = indicOf(text);
  if (!s) {
    if (LAM_ALEF.test(text)) return { feature: 'rlig', label: 'Required ligature (lam-alef)' };
    if (JOINING_SCRIPT.test(text)) return { feature: 'rlig', label: 'Required ligature' };
    return { feature: 'liga', label: 'Ligature' };
  }
  if (s.zwj && cps.length === 3 && (cps[0] === s.virama || s.ra.includes(cps[0]))) cps = cps.filter(cp => cp !== 0x200D);
  const [a, b] = cps; const after = cps.length === 2 && a === s.virama;
  if (after && s.pre?.includes(b)) return { feature: 'pref', label: 'Before form' };
  if (after && s.post?.includes(b)) return { feature: 'pstf', label: s.script === 'Bengali' ? 'After form (ya-phala)' : 'After form' };
  // Khmer, Myanmar, Telugu and others write the second consonant below (a subscript)
  if (after && (s.below || s.under?.includes(b))) return { feature: 'blwf', label: 'Subscript (below form)' };
  // a letter and the dot below, typed as two characters: ড + ় → ড় (0x3C in every ISCII-based block)
  if (cps.length === 2 && b >= 0x0900 && b < 0x0D80 && (b & 0x7F) === 0x3C && /\p{Mn}/u.test(String.fromCodePoint(b))) return { feature: 'nukt', label: 'Letter with nukta' };
  if (cps.length === 2 && !s.noReph && s.ra.includes(a) && b === s.virama) return { feature: 'rphf', label: 'Reph' };
  if (after && s.ra.includes(b)) return { feature: 'blwf', label: 'Below form (ra-phala)' };
  if (cps.length === 2 && b === s.virama) return s.visible ? { feature: 'haln', label: 'Letter with its virama' } : { feature: 'half', label: 'Half form', also: 'haln' };
  if (cps.includes(s.virama)) return { feature: 'akhn', label: 'Conjunct' };
  return { feature: 'pres', label: 'Presentation form' };
};

const tables = new WeakMap(); const ruleTables = new WeakMap();
/** Where each character, name and conjunct is among the glyphs of a font, looked up once: a list of conjuncts asks it hundreds of times. */
export const placesIn = (p) => {
  if (!tables.has(p.glyphs)) {
    const byCp = new Map(); const byName = new Map(); const byText = new Map(); const first = (m, k, i) => { if (!m.has(k)) m.set(k, i); };
    p.glyphs.forEach((g, i) => { if (g.removed) return; g.unicodes.forEach(cp => first(byCp, cp, i)); first(byName, g.name, i); if (g.meta?.conjunct?.text !== undefined) first(byText, g.meta.conjunct.text, i); });
    tables.set(p.glyphs, { byCp, byName, byText });
  }
  return tables.get(p.glyphs);
};
const rulesFor = (rules, feature, input) => {
  if (!ruleTables.has(rules)) { const m = new Map(); rules.forEach((r) => { if (r.kind !== 'sub') return; const k = `${r.feature}|${r.input.join(' ')}`; if (m.has(k)) m.get(k).push(r); else m.set(k, [r]); }); ruleTables.set(rules, m); }
  return ruleTables.get(rules).get(`${feature}|${input}`) || [];
};
/** The glyph ids that make up a typed sequence (null where a character is missing). */
const glyphsFor = (p, text) => {
  const { byCp } = placesIn(p);
  return [...text].map(ch => (byCp.has(ch.codePointAt(0)) ? byCp.get(ch.codePointAt(0)) : null));
};

const safeName = (s) => s.replace(/[^A-Za-z0-9._]/g, '').slice(0, 60);

/** A readable glyph name for a sequence: its letters' names joined by "_", the virama left out. */
export const nameFor = (p, text) => {
  const s = indicOf(text);
  const ids = glyphsFor(p, text);
  const parts = [...text].map((ch, i) => {
    const cp = ch.codePointAt(0);
    if (s && cp === s.virama && [...text].length > 2) return null;
    const g = ids[i] !== null ? p.glyphs[ids[i]] : null;
    return g ? g.name : `u${cp.toString(16).toUpperCase().padStart(4, '0')}`;
  }).filter(Boolean);
  return safeName(parts.join('_')) || 'lig';
};

/** Bangla ড় and its like are typed as one character or as a letter and a dot, and a shaper keeps them apart: the same text in the other ways the font can write it. */
export const nuktaSpellings = (p, text) => {
  const has = placesIn(p).byCp; const id = [...text].map(c => scriptOf(c.codePointAt(0))).find(x => SCRIPT_BY_ID[x]?.virama); if (!id) return [];
  const pairs = consonantsOf(id).map(cp => [String.fromCodePoint(cp), String.fromCodePoint(cp).normalize('NFD')]).filter(([, two]) => [...two].length === 2);
  const one = pairs.reduce((s, [a, two]) => s.replaceAll(two, a), text); const two = pairs.reduce((s, [a, b]) => s.replaceAll(a, b), text);
  return [one, two].filter(s => s !== text && [...s].every(c => has.has(c.codePointAt(0))));
};

/**
 * Plan glyphs and rules for typed sequences, separated by spaces or new lines.
 * @returns {{ text, name, feature, label, missing: string[], exists: boolean }[]} exists: its rule is there, and the glyph it gives
 */
export const planLigatures = (p, input) => {
  const seen = new Set();
  const ruled = ruleOutputs(p); const live = new Set(p.glyphs.flatMap(g => (g.removed ? [] : [g.name])));
  return input.split(/\s+/).filter(t => [...t].length > 1 && !seen.has(t) && seen.add(t)).map(text => {
    const ids = glyphsFor(p, text);
    const missing = [...text].filter((_, i) => ids[i] === null);
    const { feature, label, also } = kindOf(text);
    const had = missing.length ? undefined : ruled.get(`${feature}|${ids.map(i => p.glyphs[i].name).join(' ')}`);
    return { text, name: had || nameFor(p, text), feature, label, ...(also ? { also } : {}), missing, exists: live.has(had) };
  });
};

/**
 * Make the glyphs and rules for planned sequences. Each new glyph starts as the letters it joins,
 * side by side in the direction of the script (marks and the virama left out), unless `fromParts` is false.
 * @returns {{ project, gids: number[], halves: number[] }}  halves: the half forms the new conjuncts got as well
 */
export const makeLigatures = (p, plan, o) => laidInMasters(p, q => ligaturesAdded(q, plan, o));
const ligaturesAdded = (p, plan, { fromParts = true } = {}) => {
  let q = p; const gids = [];
  plan.filter(x => !x.missing.length && !x.exists).forEach(x => {
    let gid; ({ project: q, gid } = addNamed(q, { name: x.name, advance: 0 })); const { name } = q.glyphs[gid];
    const s = indicOf(x.text);
    // (a sign that is written before its letter stands before it here too)
    const { byCp } = placesIn(q); const set = asSet([...x.text].map(ch => ch.codePointAt(0)), cp => byCp.has(cp));
    const parts = set.filter(cp => !(s && cp === s.virama) && !(/\p{Mn}/u.test(String.fromCodePoint(cp)) && [...x.text].length > 2)).map(cp => ({ src: q, gid: byCp.get(cp) }));
    if ([...x.text].map(ch => SCRIPT_BY_ID[scriptOf(ch.codePointAt(0))]?.dir).find(Boolean) === 'rtl') parts.reverse();
    if (fromParts && parts.length) q = addParts(q, gid, parts.map(part => ({ ...part, src: q }))).project;
    if (!q.glyphs[gid].advance) q = { ...q, glyphs: q.glyphs.map((g, i) => (i === gid ? { ...g, advance: Math.round(q.upm * 0.6) } : g)) };
    const ruled = ruleOutputs(q); const rules = [];
    [x.text, ...nuktaSpellings(q, x.text)].forEach((text) => {
      const kind = kindOf(text); if (text !== x.text && kind.feature !== x.feature) return;
      const input = glyphsFor(q, text).map(i => q.glyphs[i].name);
      [x.feature, x.also].filter(Boolean).forEach((feature) => { if (!ruled.has(`${feature}|${input.join(' ')}`)) rules.push({ kind: 'sub', feature, input, output: name }); });
    });
    if (rules.length) q = { ...q, rules: [...(q.rules || []), ...rules] };
    gids.push(gid);
  });
  // (only theirs: a half form not drawn yet would change words that the older conjuncts are in)
  const made = gids.length ? conjunctHalves(q, new Set(gids.map(i => q.glyphs[i].name))) : { project: q, gids: [] };
  return { project: made.project, gids, halves: made.gids };
};

/**
 * In a script whose letters have half forms, a conjunct needs one too: a conjunct takes its letters
 * first, and the virama after it would be left standing (क्ष + ् + म). Made for every conjunct that
 * has none (or those named in `only`), as a copy ready to redraw, once the font has half forms of letters.
 * @returns {{ project, gids: number[] }}
 */
export const conjunctHalves = (p, only = null) => {
  const halves = (p.rules || []).filter(r => r.kind === 'sub' && r.feature === 'half' && r.input.length === 2); if (!halves.length) return { project: p, gids: [] };
  const viramas = new Set(halves.map(r => r.input[1])); const has = new Set(halves.map(r => r.input[0])); const at = new Map(p.glyphs.flatMap((g, i) => (g.removed ? [] : [[g.name, i]])));
  let q = p; const gids = []; const rules = [];
  p.rules.forEach((r) => {
    if (r.kind !== 'sub' || r.feature !== 'akhn' || r.input.length < 3 || viramas.has(r.input[r.input.length - 1]) || !at.has(r.output) || has.has(r.output) || (only && !only.has(r.output))) return;
    const virama = r.input.find(n => viramas.has(n)); if (!virama) return;
    has.add(r.output); const name = `${r.output}.half`; const glyph = at.get(r.output);
    const made = addNamed(q, { name, advance: Math.round(p.glyphs[glyph].advance * 0.7), components: [{ glyph, a: 1, b: 0, c: 0, d: 1, dx: 0, dy: 0 }] }); q = made.project; gids.push(made.gid);
    rules.push({ kind: 'sub', feature: 'half', input: [r.output, virama], output: q.glyphs[made.gid].name });
  });
  return { project: rules.length ? { ...q, rules: [...q.rules, ...rules] } : q, gids };
};

/** Signs that can't be in a file name, or are easier to say: their plain names. */
const SIGN_NAMES = Object.assign(Object.create(null), Object.fromEntries(Object.entries({
  '?': 'question', '!': 'exclam exclamation', ',': 'comma', ':': 'colon', ';': 'semicolon', '.': 'period dot fullstop', '"': 'quotedbl quote', "'": 'quotesingle apostrophe',
  '/': 'slash', '\\': 'backslash', '*': 'asterisk star', '%': 'percent', '@': 'at', '#': 'numbersign hash', $: 'dollar', '&': 'ampersand', '+': 'plus', '-': 'hyphen minus', '=': 'equal equals',
  '<': 'less', '>': 'greater', '(': 'parenleft', ')': 'parenright', '[': 'bracketleft', ']': 'bracketright', _: 'underscore', '|': 'bar pipe',
}).flatMap(([ch, names]) => names.split(' ').map(n => [n, ch]))), { 'full stop': '.' });

/**
 * What a drawing's or picture's file name stands for: a code point (A.svg, ক.svg, U+0995.svg, uni0995.svg,
 * 0995.svg, "U+0995 KA.svg"), a sequence for a ligature (ক্ষ.svg, uni0995_uni09CD_uni09B7.svg),
 * or a glyph name.
 * @returns {{ cp?: number, seq?: string, name?: string, named?: string }} named: the word a sign was given by, which may be a glyph's name after all
 */
export const parseSvgName = (fileName) => {
  const assigned = (cp) => !/[\p{Cn}\p{Cs}\p{Co}]/u.test(String.fromCodePoint(cp)); const lone = (cp) => cp >= 0xD800 && cp <= 0xDFFF;
  const stem = fileName.replace(/^.*[\\/]/, '').replace(/\.(svg|png|jpe?g|webp|gif|bmp|avif)$/i, '').trim();
  const uniSeq = /^uni([0-9a-f]{4}(?:_?(?:uni)?[0-9a-f]{4})+)$/i.exec(stem);
  if (uniSeq) {
    const cps = uniSeq[1].replace(/_|uni/gi, '').match(/.{4}/g).map(h => parseInt(h, 16));
    if (!cps.some(lone)) return { seq: String.fromCodePoint(...cps) };
  }
  const code = /^(u\+|uni|u)?([0-9a-f]{4,6})(?:[\s_-].*)?$/i.exec(stem);
  if (code) {
    const cp = parseInt(code[2], 16); const bare = code[2];
    // without U+ or uni in front an ordinary name (face1, ade2, add12) must not pass for a code
    if (cp <= 0x10FFFF && !lone(cp) && (code[1] || (/\d/.test(bare) && assigned(cp) && (bare.length > 4 || /^\d/.test(bare) || bare === bare.toUpperCase())))) return { cp };
  }
  // (a Mac writes é in a file name as e and its accent)
  const whole = [stem, stem.normalize('NFC')].find(s => [...s].length === 1);
  if (whole) return { cp: whole.codePointAt(0) };
  // A and a can't lie in one folder on Windows and Mac, nor ? : / in a file name: A_.jpg, 'A (1).jpg', 'capital a.jpg', question.jpg
  const again = /^(.)(?:_+|\s*\(\d+\))$/u.exec(stem.normalize('NFC'));
  if (again) return { cp: again[1].codePointAt(0) };
  const cased = /^(cap|capital|upper|uppercase|small|lower|lowercase)[\s_-]?([a-z])$/i.exec(stem);
  if (cased) return { cp: (/^[cu]/i.test(cased[1]) ? cased[2].toUpperCase() : cased[2].toLowerCase()).codePointAt(0) };
  const sign = SIGN_NAMES[stem.toLowerCase()];
  if (sign) return { cp: sign.codePointAt(0), named: stem };
  if ([...stem].some(ch => ch.codePointAt(0) > 0x7F)) return { seq: stem.normalize('NFC') };
  return { name: stem };
};

/** The rule already made for a typed sequence (in either spelling of ড় and its like) whose glyph is in the font, if any. */
export const ruleFor = (p, text) => {
  const live = placesIn(p).byName;
  const one = (s) => {
    const ids = glyphsFor(p, s);
    if (ids.includes(null)) return null;
    const { feature } = kindOf(s);
    const input = ids.map(i => p.glyphs[i].name).join(' ');
    return p.rules ? rulesFor(p.rules, feature, input).find(r => live.has(r.output)) || null : null;
  };
  return one(text) || nuktaSpellings(p, text).map(one).find(Boolean) || null;
};

/** A ligature of joined letters (لمح, لا): the shaper has put their joining forms in by then, so its rules name those. gids: the one that stands alone. */
const joinedAs = (p, text) => {
  const cps = [...text].map(ch => ch.codePointAt(0)); const made = LAM_ALEF.test(text) ? makeLamAlef(makeJoiningForms(p, cps).project) : joinedLigature(p, text, { feature: 'rlig' }); const q = made.project; const { byName } = placesIn(q);
  const letters = glyphsFor(q, text).map(i => q.glyphs[i].name).join(' ');
  const alone = (q.rules || []).find(r => r.kind === 'sub' && byName.has(r.output) && r.input.map(n => n.replace(/\.(init|medi|fina)$/, '')).join(' ') === letters && !/\.(medi|fina)$/.test(r.input[0]) && !/\.(init|medi)$/.test(r.input[r.input.length - 1]));
  const gid = alone ? byName.get(alone.output) : made.gids?.[0]; return { project: q, gids: gid === undefined ? [] : [gid] };
};
/**
 * Put many SVG drawings into a font at once, matched by file name. A missing character gets a
 * new glyph; a sequence gets a ligature glyph and its rule (of joined letters: on their joining forms, unless `joins` is false).
 * @param {{ name: string, text: string }[]} files
 * @returns {{ project, done: number, skipped: string[], lines: string[], added: number, backgrounds: number }} skipped: files with no filled shape;
 *   lines: files whose strokes were left out beside their shapes; backgrounds: drawings whose light sheet behind was left out
 */
export const importSvgSet = (p, files, { joins = true } = {}) => {
  let q = p; let done = 0; let added = 0; let backgrounds = 0; const skipped = []; const lines = [];
  files.forEach(({ name, text }) => {
    let what = parseSvgName(name);
    if (what.named && !q.glyphs.some(g => !g.removed && g.unicodes.includes(what.cp))) what = { name: what.named }; // star.svg among icons is an icon
    let contours; let viewBox; let background; let strokes;
    try { ({ contours, viewBox, background, strokes } = svgToContours(text)); } catch { skipped.push(name); return; }
    if (!contours.length) { skipped.push(name); return; }
    let gid;
    if (what.cp !== undefined) {
      gid = q.glyphs.findIndex(g => !g.removed && g.unicodes.includes(what.cp));
      if (gid < 0) { ({ project: q, gid } = addNamed(q, { unicodes: [what.cp] })); added++; }
    } else if (what.seq) {
      const rule = ruleFor(q, what.seq);
      if (rule) gid = q.glyphs.findIndex(g => !g.removed && g.name === rule.output);
      else {
        // characters the font lacks are added first, then the ligature and its rule
        [...what.seq].forEach(ch => { const cp = ch.codePointAt(0); if (!q.glyphs.some(g => !g.removed && g.unicodes.includes(cp))) { q = addNamed(q, { unicodes: [cp] }).project; added++; } });
        const made = joins && kindOf(what.seq).feature === 'rlig' ? joinedAs(q, what.seq) : makeLigatures(q, planLigatures(q, what.seq), { fromParts: false });
        q = made.project; gid = made.gids[0]; added += made.gids.length;
      }
    } else {
      gid = q.glyphs.findIndex(g => !g.removed && g.name === what.name);
      if (gid < 0) { ({ project: q, gid } = addNamed(q, { name: safeName(what.name) || 'glyph' })); added++; }
    }
    if (gid === undefined || gid < 0) { skipped.push(name); return; }
    q = importDrawing(q, gid, contours, { fit: viewBox ? 'em' : 'cap', viewBox });
    done++; if (background) backgrounds++; if (strokes) lines.push(name);
  });
  return { project: q, done, skipped, lines, added, backgrounds };
};
