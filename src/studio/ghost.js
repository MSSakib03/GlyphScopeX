// The pale letter behind an empty glyph, to write over: the character in a font of the type that was chosen for its script
// (fontTypes.js, models.js), sized so that a letter of that script reaches the font's own line. Forms without a character of
// their own (beh.init, half ka, the reph) are shown through the letters that call them. It stays while the letter is drawn over
// it (meta.guide keeps where it stood), and never becomes part of the drawing.

import { setMeta, sourceOf } from '../fontlab/engine/source';
import { setSpacing } from '../fontlab/engine/edits';
import { followerOf, nearName } from '../fontlab/engine/nastaliq';
import { ALIGN, langOf, modelOfType, regionOf, typeOf, typeScript, typesOf } from '../fontlab/engine/fontTypes';
import { SCRIPT_BY_ID, consonantsOf, isConsonant, mainScriptOf, scriptOf } from '../fontlab/engine/scripts';
import { bringModel, bringOwnModel, familyOf, fetchAhead, hasCircle, lackedBy, modelInfo, modelState, modelsVersion, ownState, sparing } from '../fontlab/models';

export const GHOST_FONT = '"Noto Sans Bengali", "Noto Sans Devanagari", "Nirmala UI", "Bangla Sangam MN", "Segoe UI", system-ui, sans-serif';
/** Types without an open font whose letters no other font has: the device's font would show other shapes, so nothing stands behind. */
const NOTHING = { Tibt: ['petsuk', 'drutsa', 'khyug'] };

// --- what is to be shown --------------------------------------------------------------------------------
const RA = { Beng: 'র', Deva: 'र', Gujr: 'ર', Orya: 'ର', Telu: 'ర', Knda: 'ರ', Mlym: 'ര' };
const ZWJ = '\u200D'; const names = new WeakMap();
const byName = (p) => { let m = names.get(p.glyphs); if (!m) { m = new Map(p.glyphs.filter(g => !g.removed).map(g => [g.name, g])); names.set(p.glyphs, m); } return m; };
const cpOf = (p, name) => { const g = byName(p).get(name); if (g?.unicodes?.length) return g.unicodes[0]; if (/^[A-Za-z]$/.test(name)) return name.charCodeAt(0); const m = /^(?:uni([0-9A-F]{4})|u([0-9A-F]{5,6}))$/.exec(name); return m ? parseInt(m[1] || m[2], 16) : undefined; };
const KHMER_LEFT = { 0x17BE: '\u17C1', 0x17BF: '\u17C1', 0x17C0: '\u17C1', 0x17C4: '\u17C1', 0x17C5: '\u17C1' };
/** What stands before the glyph in the text that calls it up and is no part of it: of a Khmer vowel on both sides only the right part is drawn, of a tall Burmese one not the letter that makes it tall. */
const beforeIt = (g) => { if (/^uni(102F|1030)\.tall$/.test(g?.name || '')) return '\u1020'; const m = /^uni(17B[EF]|17C[045])\.right$/.exec(g?.name || ''); return m ? `\u25CC${KHMER_LEFT[parseInt(m[1], 16)]}` : ''; };
/** The text that calls a glyph up: its character, its conjunct, or its letter with the neighbours that make it take this form. '' when it cannot be told. */
export const ghostText = (p, g) => {
  if (!g) return ''; if (g.unicodes?.length) { const c = g.unicodes[0]; return c > 32 && !(c >= 0x7F && c < 0xA1) && !(c >= 0xE000 && c < 0xF900) ? String.fromCodePoint(c) : ''; }
  if (g.meta?.conjunct?.text) return g.meta.conjunct.text; const dot = g.name.indexOf('.'); const root = dot > 0 ? g.name.slice(0, dot) : g.name; const form = dot > 0 ? g.name.slice(dot + 1) : '';
  const cps = byName(p).get(root)?.unicodes?.length ? [byName(p).get(root).unicodes[0]] : root.split('_').map(n => cpOf(p, n)); if (!cps.length || cps.some(c => c === undefined)) return ''; const own = scriptOf(cps[0]); const v = SCRIPT_BY_ID[own]?.virama; const sign = v ? String.fromCodePoint(v) : '';
  // the parts of a conjunct are named without the sign that joins them (uni0915_uni0937 is क्ष)
  const text = cps.map((c, i) => (i > 0 && sign && c !== v && cps[i - 1] !== v && isConsonant(own, c) && isConsonant(own, cps[i - 1]) ? sign : '') + String.fromCodePoint(c)).join('');
  const near = nearName(g.name); if (near?.group && own === 'Arab') return `${near.form === 'medi' ? ZWJ : ''}${text}${followerOf(near.group)}`;
  if (form === 'short' && own === 'Mymr') return `${text}${sign}\u1010`; // (shown over a တ, which is cut off)
  if (form === 'right' && beforeIt(g)) return `\u25CC${text}`; if (form === 'tall' && beforeIt(g)) return `${beforeIt(g)}${text}`; if (form === 'init') return text + ZWJ; if (form === 'medi') return ZWJ + text + ZWJ; if (form === 'fina') return ZWJ + text; if (!form || form === 'isol') return dot > 0 || cps.length > 1 ? text : '';
  if (sign && form === 'reph' && !isConsonant(own, cps[0])) return `${RA[own] || ''}${sign}\u25CC${text}`; // (a vowel sign that carries the reph)
  if (sign && form === 'half') return text + sign + ZWJ; if (sign && ['below', 'post', 'pre'].includes(form)) return `\u25CC${sign}${own === 'Sinh' ? ZWJ : ''}${text}`; if (sign && ['reph', 'kinzi'].includes(form)) return `${text}${form === 'kinzi' ? '\u103A' : ''}${sign}${own === 'Sinh' ? ZWJ : ''}\u25CC`;
  return /^(ss\d\d|cv\d\d|alt\d*|swsh|salt|sc|smcp|vert|vrt2|tf|tnum|lnum|onum|loclb?\w*|right|tall|high|low|short|long)$/.test(form) ? (/^(sc|smcp)$/.test(form) ? text.toUpperCase() : text) : '';
};
const isSmallCap = (g) => /\.(sc|smcp)$/.test(g?.name || '') && !g.unicodes?.length;

/** The script a text belongs to: signs and figures go with the main script of the font. */
const scriptFor = (p, text) => { for (const c of text) { const s = typeScript(scriptOf(c.codePointAt(0))); if (typesOf(s).length) return s; } return typeScript(mainScriptOf(p)); };
const setsOf = (p) => sourceOf(p).targets?.sets || [];
/** What was chosen to stand behind the letters of a script: { from: 'type' | 'own' | 'system' | 'none', id, name, strength }. */
export const modelChoice = (p, script) => ({ from: 'type', strength: 15, ...(sourceOf(p).settings?.model?.[typeScript(script)] || {}) });

/**
 * Where the pale letters of a script come from now: { kind: 'model' | 'own' | 'system' | 'none', key, family, name, lacks }.
 * `lacks`: there is no open font of the type that was chosen; the device's font stands there and is called so, or nothing.
 */
export const ghostSource = (p, script) => {
  const s = typeScript(script); const pick = modelChoice(p, s); if (pick.from === 'none') return { kind: 'none' }; if (pick.from === 'system') return { kind: 'system', family: GHOST_FONT }; if (pick.from === 'own' && pick.id) return { kind: 'own', key: pick.id, family: `"${familyOf(pick.id)}"`, name: pick.name };
  const region = s === 'Kana' ? 'ja' : regionOf(setsOf(p)); if (s === 'Hani' && !typeOf(p, s) && ['ja', 'ko'].includes(region) && (typeOf(p, 'Kana') || typeOf(p, 'Hang'))) return ghostSource(p, region === 'ja' ? 'Kana' : 'Hang'); // (the kanji of a Japanese font are of its kana's type)
  const type = typeOf(p, s) || typesOf(s)[0]; if (!type) return { kind: 'system', family: GHOST_FONT }; const direct = modelOfType(type, region);
  if (direct) return { kind: 'model', key: direct, family: `"${familyOf(direct)}"`, type };
  return NOTHING[s]?.includes(type.id) ? { kind: 'none', type, lacks: true } : { kind: 'system', family: GHOST_FONT, type, lacks: true };
};

// --- how large it stands --------------------------------------------------------------------------------
const measured = new Map(); // "font text" → [advance, xMin, xMax, yMin, yMax] as parts of the font size
let canvas = null;
const measure = (font, text, lang = '') => {
  const key = `${font}\n${lang}\n${text}`; if (measured.has(key)) return measured.get(key); let m = null;
  try { canvas ||= document.createElement('canvas').getContext('2d'); canvas.font = `1000px ${font}`; if ('lang' in canvas) canvas.lang = lang || 'inherit'; canvas.direction = /[\u0590-\u08FF]/.test(text) ? 'rtl' : 'ltr'; canvas.textAlign = 'left'; const q = canvas.measureText(text); m = [q.width, -q.actualBoundingBoxLeft, q.actualBoundingBoxRight, -q.actualBoundingBoxDescent, q.actualBoundingBoxAscent].map(v => v / 1000); } catch { /* no canvas */ }
  // a canvas loses the joiners at the ends of a text and parts a dotted circle from its sign: letters set by their neighbours are
  // measured as the page itself sets them
  if (m && [...text].length > 1) { const wide = lengthOf(font, text, lang); if (wide > 0 && Math.abs(wide - m[0]) > 0.01) m = [wide, 0, wide, m[3], m[4]]; }
  // (so the height of a reph or a form below is taken over a letter: with the circle it would be that of the letters side by side)
  const own = m && text.includes('\u25CC') && /\p{L}/u.exec(text)?.[0]; const letter = own && consonantsOf(scriptOf(own.codePointAt(0)))[0]; const on = letter ? measure(font, text.replace('\u25CC', String.fromCodePoint(letter)), lang) : null; if (on) { m[3] = on[3]; m[4] = on[4]; }
  if (m && !m[0] && /^\p{M}+$/u.test(text)) m[0] = m[1] + m[2] || 0.001; // (a bare mark: a width that sets the middle of its ink where the mark stands)
  m = m && m.every(Number.isFinite) && (m[0] > 0 || /^\p{M}+$/u.test(text)) ? m : null; measured.set(key, m); return m;
};
/** How far the box of a line of text reaches above the baseline, in parts of the font size. */
const heightOver = (font) => { try { canvas.font = `1000px ${font}`; return (canvas.measureText('\u0D9A').fontBoundingBoxAscent || 0) / 1000; } catch { return 0; } };
const lowerThan = (font) => { try { canvas.font = `1000px ${font}`; return (canvas.measureText('\u1014').fontBoundingBoxDescent || 0) / 1000; } catch { return 0; } };
let ruler = null;
const lengthOf = (font, text, lang) => {
  try {
    if (!ruler) { const NS = 'http://www.w3.org/2000/svg'; const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('aria-hidden', 'true'); svg.style.cssText = 'position:absolute;left:-9999px;top:0;width:10px;height:10px;overflow:hidden;visibility:hidden;contain:strict'; ruler = document.createElementNS(NS, 'text'); ruler.setAttribute('font-size', '1000'); svg.append(ruler); document.body.append(svg); }
    ruler.style.fontFamily = font; ruler.setAttribute('direction', /[\u0590-\u08FF\u07C0-\u07FF]/.test(text) ? 'rtl' : 'ltr'); if (lang) ruler.setAttribute('lang', lang); else ruler.removeAttribute('lang'); ruler.textContent = text; const v = ruler.getComputedTextLength() / 1000; ruler.textContent = ''; return v;
  } catch { return 0; }
};
const metric = (p, name) => { const s = sourceOf(p).settings || {}; const cap = p.os2?.sCapHeight || p.upm * 0.7; const x = p.os2?.sxHeight || p.upm * 0.5; return name === 'headline' ? s.headline || cap : name === 'capHeight' ? cap : x; };
/** Font size, in font units, that sets a text of a script to the project's proportions: small letters by the x-height, capitals by theirs. */
const sizeIn = (p, script, font, text, small = false) => {
  const pairs = ALIGN[script] || ALIGN.Latn; if (pairs[0][1] === 'square') return p.upm; const c = [...text].find(ch => /\p{L}|\p{N}/u.test(ch)) || ''; const big = pairs.length > 1 && !/\p{Ll}/u.test(c) ? pairs[1] : pairs[0]; const m = measure(font, big[0]);
  const size = m && m[4] > 0.05 ? metric(p, small ? 'xHeight' : big[1]) / m[4] : p.upm; return Math.max(p.upm * 0.4, Math.min(p.upm * 2.4, size));
};


let last = null;
/**
 * The pale letter of a glyph: null when nothing is to be shown, else
 * { state: 'ready' | 'coming', text, family, size, lang, rtl, box: { advance, xMin, xMax, yMin, yMax }, strength, say, model, script }.
 * `say`: one line on what it is, when that is not the type that was chosen. Asks for the font when it is not here yet.
 */
export const paleOf = (p, g) => {
  if (!g) return null; if (last && last.p === p && last.g === g && last.v === modelsVersion()) return last.pale;
  const pale = make(p, g); last = { p, g, v: modelsVersion(), pale }; return pale;
};
const make = (p, g) => {
  let text = ghostText(p, g); if (!text.trim()) return null; const script = scriptFor(p, text); const src = ghostSource(p, script); const lang = langOf(script, setsOf(p)); const { strength } = modelChoice(p, script); const base = { text, script, lang, strength, rtl: SCRIPT_BY_ID[script]?.dir === 'rtl', model: src.key || null, source: src };
  // a mark by itself has no width: it stands on a dotted circle, or bare where the font has none
  if (/^\p{M}+$/u.test(text) && (src.kind !== 'model' || hasCircle(src.key))) base.text = text = `\u25CC${text}`;
  if (src.key === 'abhaya-libre|sinhala') base.text = text = text.replace(/^\u25CC(\u0DCA\u200D\u0DBB)$/, '\u0D9A$1'); // (it joins that sign to a letter only)
  const system = (say) => boxed(p, { ...base, state: 'ready', family: GHOST_FONT, model: null, say }, g);
  if (src.kind === 'none') return null; if (src.kind === 'system') return system(src.lacks ? 'There is no open font of this type: this is your device’s font, not the type' : 'Your device’s font, not the type that was chosen');
  if (src.kind === 'own') { const s = ownState(src.key); if (s === 'asleep') bringOwnModel(src.key); if (s === 'ready') return boxed(p, { ...base, state: 'ready', family: `${src.family}, ${GHOST_FONT}`, say: src.name }, g); return s === 'failed' ? system(`${src.name || 'Your font'} is not on this device: your device’s font instead`) : { ...base, state: 'coming' }; }
  const s = modelState(src.key, text);
  if (s === 'ready') { if (modelInfo(src.key)?.dir) nextOnes(p, g, src.key); return boxed(p, { ...base, state: 'ready', family: src.family, say: null }, g); }
  if (s === 'lacks') {
    // a line in letters that stand alone: what the font has is set in it, only the rest in the device's font
    if (g.line && ['Latn', 'Cyrl', 'Grek'].includes(script)) { const no = lackedBy(src.key, text); const rest = [...text].filter(c => !no.includes(c)).join(''); const q = rest.trim() ? modelState(src.key, rest) : 'failed'; if (q === 'ready') return { ...base, state: 'ready', family: `${src.family}, ${GHOST_FONT}`, say: `${modelInfo(src.key)?.family} has no ${no}: from your device’s font` }; if (q === 'asleep') bringModel(src.key, rest); if (q !== 'failed') return { ...base, state: 'coming' }; }
    // an accented letter the font lacks: its plain letter stands there (a Latin one comes whole from the device's font: ğ is not g); figures and signs may be in the Latin model
    const plain = text.normalize('NFD').replace(/\p{M}+/gu, ''); if (plain && plain !== text && [...plain].length === 1 && script !== 'Arab' && script !== 'Latn') { const q = modelState(src.key, plain); if (q === 'ready') return boxed(p, { ...base, text: plain, state: 'ready', family: src.family, say: `${modelInfo(src.key)?.family} has no ${text}: its plain letter` }, g); if (q !== 'lacks') { if (q === 'asleep') bringModel(src.key, plain); if (q !== 'failed') return { ...base, state: 'coming' }; } }
    if (!/\p{L}/u.test(text) && script !== 'Latn') { const latin = ghostSource(p, 'Latn'); if (latin.kind === 'model') { const q = modelState(latin.key, text); if (q === 'ready') return boxed(p, { ...base, script: 'Latn', model: latin.key, state: 'ready', family: latin.family, say: null }, g); if (q === 'asleep') bringModel(latin.key, text); if (q === 'asleep' || q === 'coming') return { ...base, state: 'coming' }; } }
    return system(`${modelInfo(src.key)?.family || 'The model'} has no ${text}: this letter comes from your device’s font`);
  }
  if (s === 'failed') return system('The model is not on this device yet; it comes when you are online. Your device’s font until then'); if (s === 'asleep') bringModel(src.key, text); return { ...base, state: 'coming' };
};
/** Of a font that comes in slices: the slices of the next ten letters in the order of drawing, and of the words the font is tried in, while nothing else happens. */
const asked = new Set();
const nextOnes = (p, g, key) => {
  const cp = g.unicodes?.[0]; if (cp === undefined || typeof window === 'undefined' || sparing() || asked.has(`${key}${cp}`)) return; asked.add(`${key}${cp}`);
  setTimeout(() => import('./drawingOrder').then(({ drawGroups }) => { const order = drawGroups(p).flatMap(q => q.glyphs.map(x => x.ch)); const at = order.indexOf(String.fromCodePoint(cp)); const words = asked.has(key) ? '' : SCRIPT_BY_ID[mainScriptOf(p)]?.sample || ''; asked.add(key); fetchAhead([key], `${order.slice(at + 1, at + 11).join('')}${words}`); }).catch(() => { /* they come when they are asked for */ }), 1500);
};
const boxed = (p, pale, g) => { if (g?.line) return pale; const size = sizeIn(p, pale.script, pale.family, pale.text, isSmallCap(g)); const m = measure(pale.family, pale.text, pale.lang); if (!m) return { ...pale, size, box: null };
  const before = beforeIt(g); if (before) { const cut = Math.round((measure(pale.family, before, pale.lang)?.[0] || 0) * size); const advance = Math.max(1, Math.round(m[0] * size) - cut); return { ...pale, size, cut, box: { advance, xMin: 0, xMax: advance, yMin: Math.round(m[3] * size), yMax: Math.round(m[4] * size) } }; }
  // a letter before a certain neighbour (Nastaliq): the neighbour hangs out at the left, outside the width of the form
  const near = nearName(g?.name); if (near?.group && pale.script === 'Arab') { const w = Math.round((measure(pale.family, ZWJ + followerOf(near.group), pale.lang)?.[0] || 0) * size); const [advance, xMin, xMax, yMin, yMax] = m.map(v => Math.round(v * size)); return { ...pale, size, shift: w, say: `Draw only the first letter: ${followerOf(near.group)} shows what follows`, box: { advance: Math.max(1, advance - w), xMin: xMin - w, xMax: xMax - w, yMin, yMax } }; }
  // a form before or after its letter, shown at a dotted circle: the width is that of the form alone, the circle lies outside it
  // Abhaya's sign below is shown under a letter, of which only what lies below the line is seen
  if (/^\u0D9A\u0DCA\u200D\u0DBB$/.test(pale.text) && /\.below$/.test(g?.name || '')) return { ...pale, size, cutTop: Math.round(heightOver(pale.family) * size), box: { advance: Math.round(m[0] * size), xMin: Math.round(m[1] * size), xMax: Math.round(m[2] * size), yMin: Math.round(m[3] * size), yMax: 0 } };
  // a letter that is short over another: only what stands on the line is seen, and the letter below it is not
  if (/^.\u1039\u1010$/u.test(pale.text) && /\.short$/.test(g?.name || '')) return { ...pale, size, cutLow: Math.round((lowerThan(pale.family) - 0.03) * size), box: { advance: Math.round(m[0] * size), xMin: Math.round(m[1] * size), xMax: Math.round(m[2] * size), yMin: 0, yMax: Math.round(m[4] * size) } };
  const side = /\.(pre|post)$/.exec(g?.name || '')?.[1]; const round = side && /^\u25CC./u.test(pale.text) ? Math.round((measure(pale.family, '\u25CC', pale.lang)?.[0] || 0) * size) : 0; const wide = Math.round(m[0] * size) - round;
  if (round && wide > 20) { const shift = side === 'post' ? round : 0; return { ...pale, size, shift, box: { advance: wide, xMin: 0, xMax: wide, yMin: Math.round(m[3] * size), yMax: Math.round(m[4] * size) } }; }
  const [advance, xMin, xMax, yMin, yMax] = m.map(v => Math.round(v * size)); return { ...pale, size, box: { advance, xMin, xMax, yMin, yMax } }; };

// --- the same for a text -------------------------------------------------------------------------------
const asGlyph = new Map(); const glyphFor = (text) => { if (!asGlyph.has(text)) asGlyph.set(text, { name: `text ${text}`, meta: { conjunct: { text } } }); return asGlyph.get(text); };
/** The pale letter of a text (a cell, a printed form, the line under the canvas). */
export const paleText = (p, text) => (text?.trim() ? make(p, glyphFor(text)) : null);
/** The same for a line that is only read: the font and its state, without measuring. */
export const paleLine = (p, text) => (text?.trim() ? make(p, { name: 'line', line: true, meta: { conjunct: { text } } }) : null);
/** Font size, in font units, that sets the ghost of `text` to the project's proportions. */
export const ghostSize = (p, text) => paleText(p, text)?.size || sizeIn(p, scriptFor(p, text), GHOST_FONT, text);
/** The ghost's width and reach in font units: { advance, xMin, xMax, yMin, yMax } from its origin; null while its font is coming. */
export const ghostBox = (p, text) => paleText(p, text)?.box || null;
/** The font it is set in. */
export const ghostFont = (p, text) => paleText(p, text)?.family || GHOST_FONT;

/** Whether a glyph still has the width every new glyph starts with: then it takes the ghost's. */
export const hasStartWidth = (p, g) => !g.meta?.widthSet && [0.5, 0.55].some(k => g.advance === Math.round(p.upm * k));

/** A width given by hand. An empty glyph may be given the very width new glyphs have: that is noted, so drawing keeps it. */
export const setOwnWidth = (p, gid, advance) => {
  const q = setSpacing(p, gid, { advance }); const g = q.glyphs[gid];
  return !g.contours?.length && !g.components?.length && hasStartWidth(q, g) ? setMeta(q, [gid], { widthSet: true }) : q;
};

/** The width a glyph shows: an empty one that was never spaced has its pale letter's width. */
export const shownAdvance = (p, g) => {
  if (!g || g.contours?.length || g.components?.length || !hasStartWidth(p, g)) return g?.advance ?? 0;
  const text = ghostText(p, g); return (/^\p{M}/u.test(text) ? null : paleOf(p, g)?.box?.advance) ?? g.advance;
};
