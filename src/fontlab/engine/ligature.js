// Ligatures and conjuncts made from typed text: ক্ষ, न्त, fi. Each becomes a new glyph (its
// drawing started from the letters it joins) and a rule that puts it in place of the letters.
// Also: matching SVG files to glyphs by their names, for importing many drawings at once.

import { addGlyph, addParts, importDrawing } from './edits';
import { svgToContours } from './svgImport';
import { SCRIPTS, SCRIPT_BY_ID, consonantsOf, scriptOf } from './scripts';
import { addNamed, ruleOutputs } from './joining';

// Scripts shaped by HarfBuzz's Indic shaper, with their virama (hasanta) and letter ra / ya
const INDIC = [
  { script: 'Bengali', virama: 0x09CD, ra: [0x09B0, 0x09F0], ya: 0x09AF },
  { script: 'Devanagari', virama: 0x094D, ra: [0x0930] },
  { script: 'Gurmukhi', virama: 0x0A4D, ra: [0x0A30] },
  { script: 'Gujarati', virama: 0x0ACD, ra: [0x0AB0] },
  { script: 'Oriya', virama: 0x0B4D, ra: [0x0B30] },
  { script: 'Tamil', virama: 0x0BCD, ra: [], visible: true }, // no reph and no half forms: the pulli is seen
  { script: 'Telugu', virama: 0x0C4D, ra: [0x0C30] },
  { script: 'Kannada', virama: 0x0CCD, ra: [0x0CB0] },
  { script: 'Malayalam', virama: 0x0D4D, ra: [0x0D30] },
  // Scripts of the Universal Shaping Engine and Khmer / Myanmar, joined the same way
  { script: 'Sinhala', virama: 0x0DCA, ra: [0x0DBB], ya: 0x0DBA },
  { script: 'Khmer', virama: 0x17D2, ra: [0x179A], below: true },
  { script: 'Myanmar', virama: 0x1039, ra: [0x101B], below: true },
  { script: 'Javanese', virama: 0xA9C0, ra: [0xA9AB] },
  { script: 'Balinese', virama: 0x1B44, ra: [0x1B2D] },
  { script: 'Sundanese', virama: 0x1BAB, ra: [0x1B9B] },
  { script: 'Tai_Tham', virama: 0x1A60, ra: [0x1A41], below: true },
];
// every other script that joins through a virama
SCRIPTS.forEach((s) => { if (s.virama && !INDIC.some(x => x.virama === s.virama)) INDIC.push({ script: s.id, virama: s.virama, ra: [], below: true }); });
const LAM_ALEF = /^\u0644[\u0622\u0623\u0625\u0627\u0671-\u0673\u0675]$/u;
const JOINING_SCRIPT = /[\p{Script=Arabic}\p{Script=Syriac}\p{Script=Nko}\p{Script=Mongolian}\p{Script=Adlam}\p{Script=Mandaic}\p{Script=Phags_Pa}\p{Script=Manichaean}\p{Script=Hanifi_Rohingya}\p{Script=Sogdian}]/u;
const indicOf = (ch) => INDIC.find((s) => { try { s.re ??= new RegExp(`\\p{Script=${s.script}}`, 'u'); } catch { s.re = /(?!)/; } return s.re.test(ch); }) || null;

/** Common Bangla conjuncts, to make many at once. */
export const COMMON_BANGLA_CONJUNCTS = 'ক্ক ক্ট ক্ত ক্ম ক্ল ক্ষ ক্স গ্ধ গ্ন গ্ম গ্ল ঙ্ক ঙ্খ ঙ্গ চ্চ চ্ছ জ্জ জ্ঞ জ্ব ঞ্চ ঞ্ছ ঞ্জ ট্ট ড্ড ণ্ট ণ্ঠ ণ্ড ত্ত ত্থ ত্ন ত্ম দ্দ দ্ধ দ্ব দ্ম ন্ট ন্ড ন্ত ন্থ ন্দ ন্ধ ন্ন ন্ম প্ট প্ত প্ন প্প প্ল ব্জ ব্দ ব্ধ ম্ন ম্প ম্ব ম্ভ ম্ম ল্ক ল্গ ল্ট ল্ড ল্প ল্ল শ্চ শ্ছ ষ্ক ষ্ট ষ্ঠ ষ্ণ ষ্প ষ্ম স্ক স্ট স্ত স্থ স্ন স্প স্ফ স্ম হ্ন হ্ম হ্ল ক্ষ্ম ন্ত্র ন্দ্র স্ত্র';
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
  const cps = [...text].map(ch => ch.codePointAt(0));
  const s = indicOf(text);
  if (!s) {
    if (LAM_ALEF.test(text)) return { feature: 'rlig', label: 'Required ligature (lam-alef)' };
    if (JOINING_SCRIPT.test(text)) return { feature: 'rlig', label: 'Required ligature' };
    return { feature: 'liga', label: 'Ligature' };
  }
  const [a, b] = cps;
  // Khmer, Myanmar and Tai Tham write the second consonant below (a subscript)
  if (s.below && cps.length === 2 && a === s.virama) return { feature: 'blwf', label: 'Subscript (below form)' };
  // a letter and the dot below, typed as two characters: ড + ় → ড় (0x3C in every ISCII-based block)
  if (cps.length === 2 && b >= 0x0900 && b < 0x0D80 && (b & 0x7F) === 0x3C && /\p{Mn}/u.test(String.fromCodePoint(b))) return { feature: 'nukt', label: 'Letter with nukta' };
  if (cps.length === 2 && s.ra.includes(a) && b === s.virama) return { feature: 'rphf', label: 'Reph' };
  if (cps.length === 2 && a === s.virama && s.ra.includes(b)) return { feature: 'blwf', label: 'Below form (ra-phala)' };
  if (cps.length === 2 && a === s.virama && b === s.ya) return { feature: 'pstf', label: 'After form (ya-phala)' };
  if (cps.length === 2 && b === s.virama) return s.visible ? { feature: 'haln', label: 'Letter with its virama' } : { feature: 'half', label: 'Half form', also: 'haln' };
  if (cps.includes(s.virama)) return { feature: 'akhn', label: 'Conjunct' };
  return { feature: 'pres', label: 'Presentation form' };
};

/** The glyph ids that make up a typed sequence (null where a character is missing). */
const glyphsFor = (p, text) => {
  const byCp = new Map(); p.glyphs.forEach((g, i) => { if (!g.removed) g.unicodes.forEach(cp => { if (!byCp.has(cp)) byCp.set(cp, i); }); });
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
  const has = new Set(p.glyphs.flatMap(g => (g.removed ? [] : g.unicodes))); const id = [...text].map(c => scriptOf(c.codePointAt(0))).find(x => SCRIPT_BY_ID[x]?.virama); if (!id) return [];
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
 * @returns {{ project, gids: number[] }}
 */
export const makeLigatures = (p, plan, { fromParts = true } = {}) => {
  let q = p; const gids = [];
  plan.filter(x => !x.missing.length && !x.exists).forEach(x => {
    const ids = glyphsFor(q, x.text); let gid;
    ({ project: q, gid } = addNamed(q, { name: x.name, advance: 0 })); const { name } = q.glyphs[gid];
    const s = indicOf(x.text);
    const parts = ids.filter((id, i) => {
      const ch = [...x.text][i];
      if (s && ch.codePointAt(0) === s.virama) return false;
      return !(/\p{Mn}/u.test(ch) && [...x.text].length > 2);
    }).map(id => ({ src: q, gid: id }));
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
  return { project: q, gids };
};

/**
 * What a drawing's or picture's file name stands for: a code point (A.svg, ক.svg, U+0995.svg, uni0995.svg,
 * 0995.svg, "U+0995 KA.svg"), a sequence for a ligature (ক্ষ.svg, uni0995_uni09CD_uni09B7.svg),
 * or a glyph name.
 * @returns {{ cp?: number, seq?: string, name?: string }}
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
  if ([...stem].some(ch => ch.codePointAt(0) > 0x7F)) return { seq: stem.normalize('NFC') };
  return { name: stem };
};

/** The rule already made for a typed sequence (in either spelling of ড় and its like) whose glyph is in the font, if any. */
export const ruleFor = (p, text) => {
  const live = new Set(p.glyphs.flatMap(g => (g.removed ? [] : [g.name])));
  const one = (s) => {
    const ids = glyphsFor(p, s);
    if (ids.includes(null)) return null;
    const { feature } = kindOf(s);
    const input = ids.map(i => p.glyphs[i].name).join(' ');
    return (p.rules || []).find(r => r.kind === 'sub' && r.feature === feature && r.input.join(' ') === input && live.has(r.output)) || null;
  };
  return one(text) || nuktaSpellings(p, text).map(one).find(Boolean) || null;
};

/**
 * Put many SVG drawings into a font at once, matched by file name. A missing character gets a
 * new glyph; a sequence gets a ligature glyph and its rule.
 * @param {{ name: string, text: string }[]} files
 * @returns {{ project, done: number, skipped: string[], added: number }}
 */
export const importSvgSet = (p, files) => {
  let q = p; let done = 0; let added = 0; const skipped = [];
  files.forEach(({ name, text }) => {
    const what = parseSvgName(name);
    let contours; let viewBox;
    try { ({ contours, viewBox } = svgToContours(text)); } catch { skipped.push(name); return; }
    if (!contours.length) { skipped.push(name); return; }
    let gid;
    if (what.cp !== undefined) {
      gid = q.glyphs.findIndex(g => !g.removed && g.unicodes.includes(what.cp));
      if (gid < 0) { q = addGlyph(q, { unicodes: [what.cp] }); gid = q.glyphs.length - 1; added++; }
    } else if (what.seq) {
      const rule = ruleFor(q, what.seq);
      if (rule) gid = q.glyphs.findIndex(g => !g.removed && g.name === rule.output);
      else {
        // characters the font lacks are added first, then the ligature and its rule
        [...what.seq].forEach(ch => { const cp = ch.codePointAt(0); if (!q.glyphs.some(g => !g.removed && g.unicodes.includes(cp))) { q = addGlyph(q, { unicodes: [cp] }); added++; } });
        const made = makeLigatures(q, planLigatures(q, what.seq), { fromParts: false });
        q = made.project; gid = made.gids[0]; added += made.gids.length;
      }
    } else {
      gid = q.glyphs.findIndex(g => !g.removed && g.name === what.name);
      if (gid < 0) { q = addGlyph(q, { name: safeName(what.name) || 'glyph' }); gid = q.glyphs.length - 1; added++; }
    }
    if (gid === undefined || gid < 0) { skipped.push(name); return; }
    q = importDrawing(q, gid, contours, { fit: viewBox ? 'em' : 'cap', viewBox });
    done++;
  });
  return { project: q, done, skipped, added };
};
