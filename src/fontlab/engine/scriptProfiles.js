// What a type designer knows about a script before drawing its first letter: the lines its
// letters keep to, the pen it was written with, which letters to draw first, words to try them
// in, the kinds of stroke it is made of and what needs care. scripts.js holds the facts a shaper
// needs (tags, direction, model, the proportions a new font starts from); a profile adds the
// drawing side and reads the proportions from there, so no number is kept twice.
//
// A value marked `approx: true` is a working default that no measured source backs: it is shown
// as "about" and is meant to be changed.
//
// Pen angles follow one rule: the direction of the nib's edge, anticlockwise from the baseline
// (0° the edge lies on the baseline, 90° it stands upright). A stroke along the edge is thin, one
// across it is thick. Brushes are named by id only (the brush set is another module's).

import { SCRIPT_BY_ID, mainScriptOf } from './scripts';
import { handsOf, typeById, typeScript } from './fontTypes';

/** The families of scripts, by how their letters are built. */
export const FAMILIES = {
  headline: { name: 'Letters under a headline', about: 'Letters hang from one line that joins a word.' },
  rounded: { name: 'Round letters without a headline', about: 'Round forms, each letter with its own top.' },
  loop: { name: 'Letters that start with a loop', about: 'A small head begins most letters; marks stack above and below.' },
  stacked: { name: 'Letters that stack', about: 'A second consonant goes below the first.' },
  joined: { name: 'Joined writing', about: 'Letters join along the line and change with their place in the word.' },
  square: { name: 'Square letters', about: 'Letters of one height between two lines, read from the right.' },
  alphabetic: { name: 'Letters on a baseline', about: 'Separate letters with parts above and below a middle zone.' },
  syllabic: { name: 'Syllable signs', about: 'One sign for each syllable, all of one height.' },
  boxed: { name: 'Signs in a square', about: 'Every sign fills the same square.' },
};

// A line: where it is comes from the font's own proportions (`key`), from a share of one of them
// (`k` × `of`), or it is the baseline (`key: 'base'`).
const L = (id, name, key, extra = {}) => ({ id, name, key, ...extra });
const BASE = L('base', 'Baseline', 'base');
const share = (id, name, k, of, extra = {}) => ({ id, name, k, of, approx: true, ...extra });

const HEADLINE_LINES = [L('top', 'Top of the signs above', 'ascender'), L('headline', 'Headline', 'headline'), BASE, share('below', 'Bottom of the signs below', 0.75, 'descender'), L('bottom', 'Lowest point', 'descender')];
const ROUND_LINES = [L('top', 'Top of the signs above', 'ascender'), L('body', 'Top of the letters', 'xHeight'), BASE, share('below', 'Bottom of the letters below', 0.8, 'descender'), L('bottom', 'Lowest point', 'descender')];
const ALPHA_LINES = [L('ascender', 'Ascender line', 'ascender'), L('cap', 'Capital height', 'capHeight'), L('x', 'x-height', 'xHeight'), BASE, L('descender', 'Descender line', 'descender')];
const ARAB_LINES = [L('top', 'Top of alif', 'capHeight'), share('loop', 'Top of the loops', 1, 'xHeight', { approx: false }), share('tooth', 'Top of the teeth', 0.62, 'xHeight'), BASE, share('bowl', 'Bottom of the bowls', 0.75, 'descender'), L('bottom', 'Lowest point', 'descender')];
const THAI_LINES = [L('tone', 'Top of the tone marks', 'ascender'), share('vowel', 'Top of the vowels above', 0.82, 'ascender'), L('body', 'Top of the letters', 'xHeight'), BASE, L('below', 'Bottom of the vowels below', 'descender')];
// the square: the whole of it, the smaller square the ink keeps to, and its middle
const BOX_LINES = [L('boxTop', 'Top of the square', 'ascender'), share('faceTop', 'Top of the ink', 0.93, 'ascender'), { id: 'centre', name: 'Middle of the square', mid: ['ascender', 'descender'] }, BASE, share('faceBottom', 'Bottom of the ink', 0.5, 'descender'), L('boxBottom', 'Bottom of the square', 'descender')];

const P = (brush, angle, extra = {}) => ({ brush, angle, ...extra });
const ROUND_PEN = P('round', null);

/** How the Arabic script is written, by hand: each sets its pen, its lines and the designs that suit it. */
export const ARABIC_KINDS = [
  { id: 'naskh', name: 'Naskh', about: 'The book hand: level baseline, clear round forms.', pen: P('reed', 55, { approx: true }), slope: 0, dot: 'rhombic', alif: 5, sample: 'نص حكيم له سر قاطع' },
  { id: 'nastaliq', name: 'Nastaliq', about: 'Words step down to the line; thin uprights, full level strokes.', pen: P('nastaliq', 65, { approx: true }), slope: 15, dot: 'rhombic', alif: 3, sample: 'اردو ہے جس کا نام', approx: true },
  { id: 'kufi', name: 'Kufi', about: 'Straight and square, drawn as much as written.', pen: P('kufic', 0, { approx: true }), slope: 0, dot: 'square', alif: 5, sample: 'الخط الكوفي', approx: true },
  { id: 'ruqah', name: 'Ruqah', about: 'Quick and compact: short letters, dots run together.', pen: P('ruqah', 60, { approx: true }), slope: 5, dot: 'rhombic', alif: 3, sample: 'خط الرقعة سهل وسريع', approx: true },
  { id: 'thuluth', name: 'Thuluth', about: 'Tall and sweeping, for titles.', pen: P('thuluth', 45), slope: 0, dot: 'rhombic', alif: 7, sample: 'بسم الله الرحمن الرحيم' },
  { id: 'maghribi', name: 'Maghribi', about: 'Even strokes and wide open bowls below the line.', pen: P('round', null, { approx: true }), slope: 0, dot: 'round', alif: 5, sample: 'الخط المغربي', approx: true },
];

const CARE = {
  conjuncts: 'Conjuncts: two or three consonants written as one',
  reph: 'Reph: the r that sits above the next letter',
  matras: 'Vowel signs, some of them in front of the letter',
  marks: 'Marks above and below, which must not collide',
  joining: 'Joining forms: alone, first, middle and last',
  stacking: 'Letters stacked below one another',
  below: 'Forms below the letter',
  kashida: 'Kashida: the stroke that lengthens a join',
  tones: 'Tone marks that move up when a vowel is below them',
  dots: 'Dots: one size and one distance everywhere',
  cases: 'Capitals and small letters that belong together',
  accents: 'Accents on every letter that takes them',
  vertical: 'Vertical lines: forms and spacing turned for them',
  blocks: 'Syllable blocks: the same letter in several sizes and places',
  density: 'Signs of few and of many strokes that look equally dark',
  spacing: 'Even spacing between very different shapes',
  orders: 'Seven forms of every sign, changed in the same way',
};
const care = (...ids) => ids.map(id => ({ id, text: CARE[id] }));

const row = (id, family, pen, lines, first, strokes, cares, extra = {}) => ({ id, family, pen, lines, first, strokes, care: care(...cares), ...extra });

/** The profiles, one for each script that has more than the usual defaults. */
export const PROFILES = [
  // under a headline
  row('Beng', 'headline', P('bangla-reed', 135, { approx: true }), HEADLINE_LINES, `বকতন${String.fromCodePoint(0x9BE)}`, ['headline', 'upright stem', 'bowl towards the left', 'loop', 'knot', 'hook below the line'], ['conjuncts', 'reph', 'matras', 'marks', 'below'],
    { words: ['বাংলা', 'কলম', 'অক্ষর', 'শ্রদ্ধা', 'কৃষ্ণ', 'বিদ্যুৎ'], line: 'আমার সোনার বাংলা, আমি তোমায় ভালোবাসি', traits: ['headline', 'dots', 'knots'] }),
  row('Deva', 'headline', P('deva-reed', 135), HEADLINE_LINES, `नवकत${String.fromCodePoint(0x93E)}`, ['headline', 'upright stem', 'bowl', 'loop', 'knot', 'tail below the line'], ['conjuncts', 'reph', 'matras', 'marks', 'below'],
    { words: ['नमस्ते', 'कमल', 'अक्षर', 'श्रद्धा', 'कृष्ण', 'विद्युत'], line: 'नमस्ते दुनिया, सत्यमेव जयते', traits: ['headline', 'dots', 'knots'] }),
  row('Guru', 'headline', P('deva-reed', 135, { approx: true }), HEADLINE_LINES, 'ਨਗਰਸ', ['headline', 'upright stem', 'open bowl', 'hook'], ['matras', 'marks', 'below'], { traits: ['headline', 'dots'] }),
  // round, without a headline
  row('Gujr', 'rounded', P('deva-reed', 135, { approx: true }), ROUND_LINES, 'નગરપ', ['upright stem', 'open bowl', 'curl at the start', 'loop'], ['conjuncts', 'reph', 'matras', 'marks'], { traits: ['dots', 'curls'] }),
  row('Orya', 'rounded', ROUND_PEN, [L('top', 'Top of the signs above', 'ascender'), L('body', 'Top of the round arch', 'xHeight'), share('arch', 'Where the arch begins', 0.6, 'xHeight'), BASE, L('bottom', 'Lowest point', 'descender')], 'ନଗପଠ', ['round arch over the letter', 'upright stem', 'loop', 'curl'], ['conjuncts', 'matras', 'marks', 'below'], { traits: ['arch', 'curls'] }),
  row('Taml', 'rounded', ROUND_PEN, ROUND_LINES, 'நபடவ', ['upright stem', 'level stroke', 'loop', 'curl that returns'], ['matras', 'marks', 'spacing'], { traits: ['curls', 'dots'] }),
  row('Telu', 'rounded', ROUND_PEN, [L('top', 'Top of the signs above', 'ascender'), L('body', 'Top of the letters, where the tick sits', 'xHeight'), BASE, share('below', 'Bottom of the letters below', 0.8, 'descender'), L('bottom', 'Lowest point', 'descender')], 'నపరగ', ['round bowl', 'tick on top', 'loop', 'curl'], ['below', 'matras', 'marks', 'stacking'], { traits: ['tick', 'curls'] }),
  row('Knda', 'rounded', ROUND_PEN, [L('top', 'Top of the signs above', 'ascender'), L('body', 'Top of the letters, where the tick sits', 'xHeight'), BASE, share('below', 'Bottom of the letters below', 0.8, 'descender'), L('bottom', 'Lowest point', 'descender')], 'ನಪರಗ', ['round bowl', 'tick on top', 'loop', 'curl'], ['below', 'matras', 'marks', 'stacking'], { traits: ['tick', 'curls'] }),
  row('Mlym', 'rounded', ROUND_PEN, ROUND_LINES, 'നപറവ', ['arch', 'loop', 'round bowl', 'curl'], ['conjuncts', 'matras', 'marks', 'below'], { traits: ['curls'] }),
  row('Sinh', 'rounded', ROUND_PEN, ROUND_LINES, 'නපරග', ['round bowl', 'loop', 'curl', 'hook above'], ['conjuncts', 'matras', 'marks'], { traits: ['curls'] }),
  // a loop begins the letter
  row('Thai', 'loop', ROUND_PEN, THAI_LINES, 'นอบก', ['loop at the start', 'upright stem', 'arch', 'tail'], ['marks', 'tones', 'spacing'], { line: 'เป็นมนุษย์สุดประเสริฐเลิศคุณค่า', traits: ['loops'] }),
  row('Laoo', 'loop', ROUND_PEN, THAI_LINES, 'ນອບກ', ['loop at the start', 'upright stem', 'arch', 'tail'], ['marks', 'tones', 'spacing'], { traits: ['loops'] }),
  // stacked
  row('Khmr', 'stacked', P('round', null, { approx: true }), [L('top', 'Top of the signs above', 'ascender'), L('body', 'Top of the letters', 'xHeight'), BASE, share('feet', 'Bottom of the letters below', 0.6, 'descender'), L('bottom', 'Lowest point', 'descender')], 'នអតប', ['hair on top', 'upright stem', 'round bowl', 'foot below'], ['stacking', 'matras', 'marks'], { traits: ['stack'] }),
  row('Mymr', 'stacked', ROUND_PEN, [L('top', 'Top of the signs above', 'ascender'), L('body', 'Top of the letters', 'xHeight'), BASE, share('feet', 'Bottom of the letters below', 0.6, 'descender'), L('bottom', 'Lowest point', 'descender')], 'ဝငပဒ', ['full circle', 'open circle', 'two circles', 'stem'], ['stacking', 'matras', 'marks'], { traits: ['stack', 'circles'] }),
  row('Tibt', 'stacked', P('broad', 110, { approx: true }), [L('top', 'Top of the vowels above', 'ascender'), L('headline', 'Head line', 'headline'), BASE, share('feet', 'Bottom of the first letter below', 0.5, 'descender'), L('bottom', 'Lowest point', 'descender')], 'ནཨདབ', ['head stroke', 'upright that thins', 'shoulder', 'tail'], ['stacking', 'marks'], { traits: ['stack', 'head'] }),
  // joined writing
  row('Arab', 'joined', P('reed', 55, { approx: true }), ARAB_LINES, 'ابهن', ['upright (alif)', 'tooth', 'bowl below the line', 'loop', 'eye', 'tail'], ['joining', 'dots', 'marks', 'kashida'],
    { words: ['سلام', 'كتاب', 'محمد', 'الخط', 'بسم', 'عين'], line: 'نص حكيم له سر قاطع وذو شأن عظيم', kinds: ARABIC_KINDS, kind: 'naskh', traits: ['dots', 'joining', 'bowls'] }),
  row('Syrc', 'joined', P('reed', 55, { approx: true }), ARAB_LINES, 'ܐܒܗܢ', ['upright', 'level stroke on the line', 'loop', 'tail'], ['joining', 'dots', 'marks'], { traits: ['dots', 'joining'] }),
  row('Nkoo', 'joined', P('round', null, { approx: true }), ARAB_LINES, 'ߊߋߓߞ', ['upright', 'level stroke on the line', 'round bowl'], ['joining', 'marks'], { traits: ['joining'] }),
  row('Mong', 'joined', P('brush', null, { approx: true }), [share('reach', 'How far teeth and bows reach from the spine', 1, 'xHeight'), { ...BASE, id: 'spine', name: 'The spine every word hangs on (the letters are drawn lying on their side)' }, share('tail', 'How far tails reach on the other side', 1, 'descender')], 'ᠠᠨᠮᠯ', ['spine', 'tooth', 'belly', 'tail', 'bow'], ['joining', 'vertical'], { traits: ['joining', 'vertical'] }),
  // square and other letters read from the right
  row('Hebr', 'square', P('broad', 65, { approx: true }), [L('ascender', 'Top of lamed', 'ascender'), L('top', 'Top of the letters', 'xHeight'), BASE, L('descender', 'Bottom of the final letters', 'descender')], 'הסנא', ['heavy level stroke on top', 'thin upright', 'base stroke', 'small tag on top'], ['marks', 'dots', 'spacing'], { line: 'דג סקרן שט בים מאוכזב ולפתע מצא חברה', traits: ['dots', 'tags'] }),
  row('Thaa', 'alphabetic', P('reed', 45, { approx: true }), [L('top', 'Top of the signs above', 'ascender'), L('body', 'Top of the letters', 'xHeight'), BASE, L('bottom', 'Bottom of the signs below', 'descender')], 'ހނރބ', ['slanted stroke', 'round bowl', 'hook'], ['marks', 'spacing'], { traits: ['dots'] }),
  // letters on a baseline
  row('Latn', 'alphabetic', P('broad', 30), ALPHA_LINES, 'noHO', ['stem', 'arch', 'bowl', 'diagonal', 'bar', 'tail'], ['cases', 'accents', 'spacing'], { words: ['Hamburgefonstiv', 'minimum', 'adhesion', 'Lynx', 'Quartz'], line: 'The quick brown fox jumps over the lazy dog', traits: ['serifs', 'case', 'dots'] }),
  row('Cyrl', 'alphabetic', P('broad', 30, { approx: true }), ALPHA_LINES, 'ноНО', ['stem', 'bowl', 'diagonal', 'bar', 'tail below the line'], ['cases', 'accents', 'spacing'], { line: 'Съешь же ещё этих мягких французских булок, да выпей чаю', traits: ['serifs', 'case', 'dots'] }),
  row('Grek', 'alphabetic', P('broad', 30, { approx: true }), ALPHA_LINES, 'νοΗΟ', ['stem', 'bowl', 'open curve', 'tail below the line'], ['cases', 'accents', 'spacing'], { line: 'Ξεσκεπάζω την ψυχοφθόρα βδελυγμία', traits: ['serifs', 'case', 'dots'] }),
  row('Armn', 'alphabetic', P('broad', 30, { approx: true }), ALPHA_LINES, 'նոՆՈ', ['stem', 'arch', 'bar through the stem', 'tail below the line'], ['cases', 'spacing'], { traits: ['serifs', 'case'] }),
  row('Geor', 'alphabetic', P('round', null, { approx: true }), [L('ascender', 'Ascender line', 'ascender'), L('x', 'Top of the small letters', 'xHeight'), BASE, L('descender', 'Descender line', 'descender')], 'ნოთი', ['round bowl', 'arch', 'stem above the line', 'tail below the line'], ['spacing'], { traits: [] }),
  row('Cher', 'alphabetic', P('broad', 30, { approx: true }), [L('cap', 'Top of the letters', 'capHeight'), L('x', 'Top of the small letters', 'xHeight'), BASE, L('descender', 'Descender line', 'descender')], 'ᏅᎤᎠᏣ', ['stem', 'bowl', 'curl', 'bar'], ['cases', 'spacing'], { traits: ['serifs', 'case'] }),
  row('Tfng', 'alphabetic', ROUND_PEN, [L('top', 'Top of the letters', 'xHeight'), BASE], 'ⵏⵓⴰⵣ', ['straight line', 'circle', 'dot'], ['spacing', 'dots'], { traits: ['dots'] }),
  // syllable signs
  row('Ethi', 'syllabic', P('broad', 20, { approx: true }), [L('top', 'Top of the signs', 'capHeight'), share('waist', 'Where arms and rings sit', 0.5, 'capHeight'), BASE, L('descender', 'Bottom of the legs that go below', 'descender')], 'ለሀበመ', ['heavy upright leg', 'thin join on top', 'ring', 'foot'], ['orders', 'spacing'], { traits: ['feet'] }),
  // signs in a square
  row('Hang', 'boxed', P('brush', null, { approx: true }), BOX_LINES, 'ㅁㅇㅏㅗ', ['level stroke', 'upright stroke', 'circle', 'slanted stroke'], ['blocks', 'density', 'vertical'], { traits: ['boxed', 'blocks'], blocks: [{ id: 'side', name: 'Consonant beside the vowel', lead: [0.55, 1], approx: true }, { id: 'below', name: 'Consonant above the vowel', lead: [1, 0.55], approx: true }, { id: 'final', name: 'With a consonant at the bottom', lead: [0.55, 0.6], tail: 0.4, approx: true }] }),
  row('Kana', 'boxed', P('brush', null, { approx: true }), BOX_LINES, 'ロアイト', ['level stroke', 'upright stroke', 'sweep to the left', 'hook'], ['density', 'vertical', 'spacing'], { line: 'イロハニホヘト チリヌルヲ', traits: ['boxed', 'brushEnds'] }),
  row('Hani', 'boxed', P('brush', null, { approx: true }), BOX_LINES, '永国口十', ['dot', 'level stroke', 'upright stroke', 'hook', 'rise', 'sweep to the left', 'short sweep', 'press to the right'], ['density', 'vertical', 'spacing'], { line: '天地玄黃宇宙洪荒', traits: ['boxed', 'brushEnds'] }),
];
// Hiragana is written and designed as katakana is
PROFILES.push({ ...PROFILES.find(p => p.id === 'Kana'), id: 'Hira', first: 'のあいう', line: 'いろはにほへと ちりぬるを', strokes: ['round sweep', 'loop', 'level stroke', 'upright stroke', 'hook'] });

const BY_ID = Object.fromEntries(PROFILES.map(p => [p.id, p]));
const fallbackFamily = (s) => ({ arabic: 'joined', mongolian: 'joined', hebrew: 'square', indic: 'rounded', use: 'stacked', thai: 'loop', hangul: 'boxed', cjk: 'boxed' }[s?.model] || 'alphabetic');

// what the sign that takes the vowel off a consonant is called where the script is written
const SIGN_NAMES = { Beng: 'hasant', Deva: 'halant', Guru: 'halant', Gujr: 'halant', Orya: 'halanta', Taml: 'pulli', Mlym: 'chandrakkala', Sinh: 'hal kirima', Khmr: 'coeng', Mymr: 'stacking sign' };
/** The one sign a script's conjuncts and clusters are typed with: { cp, char, name }, or null for a script without. */
export const signOf = (id) => { const cp = SCRIPT_BY_ID[id]?.virama; return cp ? { cp, char: String.fromCodePoint(cp), name: SIGN_NAMES[id] || 'virama' } : null; };
/** Whether consonants of the script join into conjuncts or stacks (Tamil writes its sign out, but for a few). */
export const formsConjuncts = (id) => { const own = BY_ID[id]; return !!SCRIPT_BY_ID[id]?.virama && (!own || own.care.some(c => ['conjuncts', 'stacking', 'below'].includes(c.id))); };

/** Whether a script has a profile of its own (the others get a plain one made from scripts.js). */
export const hasProfile = (id) => !!BY_ID[id];

/**
 * The profile of a script: its own, or a plain one for a script without. `kind` picks one of the
 * script's hands (Arabic: naskh, nastaliq…) and puts that hand's pen and sample in place.
 */
export const profileOf = (id, kind = null) => {
  const s = SCRIPT_BY_ID[id] || SCRIPT_BY_ID.Latn; const own = BY_ID[id];
  const base = own || { id: s.id, family: fallbackFamily(s), pen: { ...ROUND_PEN, approx: true }, lines: s.metrics.headline ? HEADLINE_LINES : ALPHA_LINES, first: (s.space || []).join(''), strokes: [], care: [], traits: [], plain: true };
  const words = base.words || s.sample.split(/\s+/).filter(Boolean); const out = { ...base, name: s.name, dir: s.dir, vertical: !!s.vertical || s.dir === 'ttb', model: s.model, words, line: base.line || s.sample, traits: base.traits || [], sign: signOf(s.id), conjuncts: formsConjuncts(s.id) };
  // the type of design chosen (fontTypes.js) sets the pen; a hand of Arabic says more: its slope, its dot, the height of its alif
  const type = kind ? typeById(id, kind) : null; const hand = out.kinds && (out.kinds.find(k => k.id === kind) || (type ? null : out.kinds.find(k => k.id === out.kind)));
  const typed = type ? { type, kind: type.id, pen: { ...P(type.pen.brush, type.pen.angle), approx: true } } : null;
  return hand ? { ...out, ...typed, kind: hand.id, pen: hand.pen, hand, words: [hand.sample, ...words], approx: !!hand.approx } : { ...out, ...typed };
};

/** The hand a project's script is written in, as chosen in Design (Arabic: 'naskh' until another is chosen). */
export const kindOf = (p, id) => { const k = handsOf(p)[typeScript(id)]; const kinds = BY_ID[id]?.kinds; return kinds?.some(x => x.id === k) || typeById(id, k) ? k : kinds ? BY_ID[id].kind : null; };
/** The profile of a project's script, in the hand chosen for it. */
export const profileIn = (p, id = mainScriptOf(p)) => profileOf(id, kindOf(p, id));

const metricOf = (m, key) => (key === 'base' ? 0 : m?.[key] ?? 0);
/**
 * A profile's lines as heights in font units, highest first: [{ id, name, y, approx }].
 * `metrics`: { ascender, descender, xHeight, capHeight, headline } in the font's own units (a project's, or the script's defaults at 1000).
 */
export const linesOf = (profile, metrics = null, upm = 1000) => {
  const m = metrics || Object.fromEntries(Object.entries((SCRIPT_BY_ID[profile.id] || SCRIPT_BY_ID.Latn).metrics).map(([k, v]) => [k, typeof v === 'number' ? (v * upm) / 1000 : v]));
  const seen = new Set();
  return profile.lines.map((l) => {
    const y = l.mid ? (metricOf(m, l.mid[0]) + metricOf(m, l.mid[1])) / 2 : l.of ? metricOf(m, l.of) * l.k : metricOf(m, l.key);
    return { id: l.id, name: l.name, y: Math.round(y), approx: !!l.approx };
  }).filter((l) => { if ((l.id !== 'base' && l.id !== 'centre' && l.id !== 'spine' && l.y === 0) || seen.has(l.y)) return false; seen.add(l.y); return true; }).sort((a, b) => b.y - a.y);
};
/**
 * A project's own proportions, as linesOf wants them.
 * @param {number|null} headline  where the font's own headline runs, when its letters have one (headlineBand(p).hi)
 * @param {string} id  the script whose usual headline stands in for it
 */
export const metricsIn = (p, headline = null, id = mainScriptOf(p)) => ({ ascender: p.os2?.sTypoAscender || p.hhea?.ascender || p.upm * 0.8, descender: p.os2?.sTypoDescender || p.hhea?.descender || -p.upm * 0.2, xHeight: p.os2?.sxHeight || p.upm * 0.5, capHeight: p.os2?.sCapHeight || p.upm * 0.7, headline: headline ?? ((SCRIPT_BY_ID[id]?.metrics.headline || 0) * p.upm) / 1000 });

/** The pen angle as a brush takes it (−90…90: where the tip's long side points), or null for a round pen. */
export const brushAngle = (angle) => (angle === null || angle === undefined ? null : angle > 90 ? angle - 180 : angle);
/** A profile's pen in words: "Reed pen at about 55°". */
export const penText = (pen) => (pen.angle === null || pen.angle === undefined ? 'A round pen: one thickness everywhere' : `A flat pen held at ${pen.approx ? 'about ' : ''}${pen.angle}°`);

/**
 * Guides for a script's lines, as the canvas and Font info keep a font's guides: { id, y, label, locked } each, with ids
 * that tell them from guides made by hand.
 */
export const guidesFor = (profile, metrics, upm) => linesOf(profile, metrics, upm).filter(l => l.id !== 'base' && l.id !== 'spine').map(l => ({ id: `script-${profile.id}-${l.id}`, y: l.y, label: l.name, locked: true }));
const isScriptGuide = (g) => String(g?.id).startsWith('script-');
const guidesIn = (p) => p.design?.settings?.guides || [];
const withGuides = (p, guides) => ({ ...p, design: { ...(p.design || {}), settings: { ...(p.design?.settings || {}), guides } } });
/** Whether the lines of a script lie in a project as guides. */
export const hasScriptGuides = (p, id = null) => guidesIn(p).some(g => isScriptGuide(g) && (!id || String(g.id).startsWith(`script-${id}-`)));
/** A project with its script's lines as font guides (those of an earlier call are replaced, guides made by hand stay). */
export const withScriptGuides = (p, id = mainScriptOf(p)) => withGuides(p, [...guidesIn(p).filter(g => !isScriptGuide(g)), ...guidesFor(profileIn(p, id), metricsIn(p, null, id), p.upm)]);
// scripts whose new fonts keep only the font's own lines, as before: their flows are measured against those
const OWN_LINES_ONLY = new Set(['Latn']);
/**
 * A new font with the lines of its script that its own lines do not show already (the top of the teeth and the
 * bottom of the bowls in Arabic, the top of the vowels above in Thai, the bottom of the letters below in Tamil).
 * Lines at the ascender, the x-height and the like are there under the font's own names. Design › the script's
 * lines takes them away again or lays all of them.
 */
export const withStartGuides = (p, id = mainScriptOf(p)) => {
  if (!BY_ID[id] || OWN_LINES_ONLY.has(id)) return p;
  const boxed = profileOf(id).family === 'boxed'; // (the canvas shows the em box and the character face of these already: a line a few units from one of them is left out)
  const m = metricsIn(p, null, id); const own = [0, m.ascender, m.descender, m.xHeight, m.capHeight, m.headline, ...(boxed ? [p.upm * 0.88, -p.upm * 0.12, p.upm * 0.835, -p.upm * 0.075] : [])];
  const mine = guidesFor(profileIn(p, id), m, p.upm).filter(g => !own.some(v => Math.abs(v - g.y) < p.upm * (boxed ? 0.03 : 0.012)));
  return mine.length ? withGuides(p, [...guidesIn(p).filter(g => !isScriptGuide(g)), ...mine]) : p;
};
/** The same project without them. */
export const withoutScriptGuides = (p) => (hasScriptGuides(p) ? withGuides(p, guidesIn(p).filter(g => !isScriptGuide(g))) : p);

// a type of capitals begins with capitals, a joined hand with the letters that show the join
const FIRST_BY_TYPE = { 'Latn:display': 'HOEN', 'Latn:block': 'HOEN', 'Latn:roman': 'HOEN', 'Latn:script': 'nuio', 'Latn:hand': 'nuio', 'Latn:mono': 'noiH', 'Latn:pixel': 'noiH', 'Latn:typewriter': 'noiH', 'Latn:blackletter': 'nioa', 'Latn:gothic': 'nioa', 'Cyrl:script': 'инош', 'Cyrl:block': 'НОЕП', 'Arab:kufi': 'ابدك', 'Arab:nastaliq': 'ابجد', 'Hang:talnemo': 'ㄱㄴㅏㅗ', 'Geor:mtavruli': 'ᲜᲝᲗᲘ', 'Geor:khutsuri': 'ႬႭႧႨ' };
/** The letters to draw first in a script, as characters; `type`: those of a type of design where it has others. */
export const controlLetters = (id, type = null) => [...(FIRST_BY_TYPE[`${id}:${type}`] || BY_ID[id]?.first || (SCRIPT_BY_ID[id]?.space || []).join(''))];
/** What a new font of these scripts starts from: its lines, pen, first letters and a line to read, main script first. */
export const startFor = (ids, types = {}) => ids.filter(id => SCRIPT_BY_ID[id]).map((id) => { const p = profileOf(id, types[typeScript(id)] || null); return { id, name: p.name, family: p.family, pen: p.pen, first: controlLetters(id, types[typeScript(id)] || null), line: p.line, lines: linesOf(p) }; });
