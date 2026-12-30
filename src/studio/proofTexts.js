// Texts for proofing a font in its own script: a line, a paragraph and words to tap. The table
// here is small and local; `sampleFor(project)` is the one place that reads it, so that it can read
// the scripts' own profiles instead once those hold proof texts.

import { SCRIPT_BY_ID, extremeWords, mainScriptOf } from '../fontlab/engine/scripts';
import { needsDrawing } from '../fontlab/engine/drawn';
import { profileOf } from '../fontlab/engine/scriptProfiles';
import { langIn, textLine, textWords } from '../fontlab/engine/scriptTexts';

const PROOF = {
  Latn: {
    line: 'Hamburgefonstiv quickly jumps over the lazy dog',
    paragraph: 'A good text face is quiet. Its letters keep an even rhythm of black and white, so that the eye glides along the line and the words, not the shapes, are what a reader sees. Round letters reach a little over the lines that flat ones sit on; the n and the o set the pace for all the others. Kerning mends the few pairs that spacing alone cannot: To, AV, Ty, r. and their like.',
    words: 'minimum nonillion hobnob Hamburg Tomato Vowel AVATAR Type Wavy fjord quiz jigsaw buzzing Éclair Ångström façade naïve Łódź flight office affluent 1967 2580 “quote” (round) H-bar x/y',
  },
  Beng: {
    line: 'আমার বাংলা হরফ সুন্দর ও স্পষ্ট',
    paragraph: 'ভালো হরফ চোখে আরাম দেয়। মাত্রা এক রেখায় চলে, অক্ষরের ফাঁক সমান থাকে, আর যুক্তাক্ষর পরিষ্কার পড়া যায়। কার চিহ্ন অক্ষরের গায়ে বসে, রেফ ও চন্দ্রবিন্দু মাথার উপরে নিজের জায়গা পায়। ছোট মাপেও শব্দ যেন জট না পাকায়, বড় মাপে রেখার বাঁক যেন মসৃণ থাকে।',
    words: 'কলম বাংলা শিক্ষা বিজ্ঞান স্ত্রী কর্তৃপক্ষ উজ্জ্বল ক্ষুদ্র পৃথিবী ঐতিহ্য দুঃখ চাঁদ বৃষ্টি র্কি র্কী ক্রি ত্রু হৃদয় ঋতু রূপ গুরু শুভ দৌড় কৈ ১২৩৪৫ ৬৭৮৯০ সন্ধ্যা স্পষ্ট ব্রহ্ম লক্ষ্মী',
  },
  Deva: {
    line: 'नमस्ते यह हमारी सुंदर और साफ़ लिपि है',
    paragraph: 'अच्छा अक्षर आँखों को आराम देता है। शिरोरेखा एक सीध में चलती है, अक्षरों के बीच की जगह बराबर रहती है और संयुक्ताक्षर साफ़ पढ़े जाते हैं। मात्राएँ अपने अक्षर से सटकर बैठती हैं, रेफ और चंद्रबिंदु ऊपर अपनी जगह पाते हैं। छोटे आकार में भी शब्द उलझते नहीं।',
    words: 'कमल विज्ञान क्षत्रिय श्री कर्तव्य उज्ज्वल पृथ्वी ऐतिहासिक दुःख चाँद वृष्टि र्कि र्की क्रि त्रु हृदय ऋतु रूप गुरु शुभ दौड़ १२३४५ ६७८९० संध्या स्पष्ट ब्रह्म लक्ष्मी द्वार',
  },
  Arab: {
    line: 'الخط الجميل يريح العين ويوضح المعنى',
    paragraph: 'الخط الجيد هادئ. حروفه تتصل بسلاسة على سطر واحد، والبياض بين الكلمات متساو، والنقاط والحركات في مواضعها لا تصطدم بما فوقها أو تحتها. في الحجم الصغير تبقى الكلمات واضحة، وفي الحجم الكبير تظهر نعومة المنحنيات.',
    words: 'سلام محمد الله كتاب مدرسة شمس قمر لا لأ بسم تحية مستشفى ١٢٣٤٥ ٦٧٨٩٠ يَكْتُبُ مُحَمَّدٌ ظل ضوء غيم ثلج',
  },
  Cyrl: {
    line: 'Хороший шрифт читается легко и спокойно',
    paragraph: 'Хороший текстовый шрифт спокоен. Буквы держат ровный ритм чёрного и белого, взгляд скользит по строке, и читатель видит слова, а не формы. Круглые буквы немного выходят за линии, на которых стоят прямые; буквы н и о задают шаг всем остальным.',
    words: 'минимум шиншилла Гамбург Туда ГАТА Удача объём съезд ёж щука эхо юла Жук Філіжанка їжак 1967 2580',
  },
  Grek: {
    line: 'Η καλή γραφή διαβάζεται εύκολα και ήρεμα',
    paragraph: 'Μια καλή γραμματοσειρά κειμένου είναι ήσυχη. Τα γράμματα κρατούν σταθερό ρυθμό μαύρου και λευκού, το μάτι γλιστρά στη γραμμή και ο αναγνώστης βλέπει λέξεις, όχι σχήματα.',
    words: 'ελάχιστο Αθήνα ΤΑΥΤΑ Υπόγειο ψυχή ξένος ζωή άνθρωπος ΐδιος ϋπνος 1967 2580',
  },
  Hebr: {
    line: 'כתב יפה נקרא בקלות ובנחת',
    paragraph: 'גופן טוב לטקסט הוא שקט. האותיות שומרות על קצב אחיד של שחור ולבן, העין מחליקה לאורך השורה והקורא רואה מילים ולא צורות.',
    words: 'שלום ירושלים ספר מלך דרך לך וי שַׁבָּת בְּרֵאשִׁית 1967',
  },
};

const wordsOf = (text) => (text || '').split(/\s+/).filter(Boolean);

/**
 * The proof texts for a font: of its main script.
 * @returns {{ script: string, rtl: boolean, line: string, paragraph: string, words: string[] }}
 */
export const sampleFor = (project) => {
  const script = mainScriptOf(project); const sc = SCRIPT_BY_ID[script]; const lang = langIn(project, script);
  // a language with a line of its own (Urdu, Persian, Assamese) is read in that; a script without a paragraph gets its line and its everyday words, which hold most of its letters
  const mine = textLine(script, lang); const own = PROOF[script] && !(mine && lang && mine !== textLine(script)) ? PROOF[script] : null; const list = textWords(script === 'Kana' ? 'Hira' : script, lang);
  const fallback = mine || (sc && profileOf(script).line) || sc?.sample || 'Hamburgefonstiv'; const gap = ['Thai', 'Laoo', 'Khmr', 'Hani', 'Hira', 'Kana', 'Tibt'].includes(script) ? '' : ' ';
  const words = [...new Set([...wordsOf(own?.words), ...list.words, ...extremeWords(script), ...wordsOf(sc?.sample)])];
  return { script, rtl: sc?.dir === 'rtl', line: own?.line || fallback, paragraph: own?.paragraph || (list.words.length ? [fallback, ...Array.from({ length: Math.ceil(list.words.length / 7) }, (_, i) => list.words.slice(i * 7, i * 7 + 7).join(gap))].join(gap ? '. ' : ' ') : Array.from({ length: 12 }, () => fallback).join(' ')), words };
};

/** For each word, whether the font can write it: every character has a glyph (`drawn`: one that does not wait for its drawing). */
export const writerOf = (project, { drawn = false } = {}) => {
  const has = new Set(project.glyphs.flatMap(g => (g.removed || (drawn && needsDrawing(g, project)) ? [] : g.unicodes)));
  return (text) => [...new Set(text)].filter(c => !/[\s\u200B-\u200F\u2060]/.test(c) && !has.has(c.codePointAt(0)));
};

/** The words that hold a letter, by where it stands in them: at the start, in the middle, at the end. */
export const wordsWith = (words, ch) => {
  const out = { start: [], middle: [], end: [] }; if (!ch) return out;
  words.forEach((w) => { const cs = [...w]; const first = cs.indexOf(ch); if (first < 0) return; if (first === 0) out.start.push(w); if (cs[cs.length - 1] === ch && cs.length > 1) out.end.push(w); if (cs.slice(1, -1).includes(ch)) out.middle.push(w); });
  return out;
};

export const PROOF_VIEWS = [
  { id: 'waterfall', label: 'Waterfall' },
  { id: 'paragraph', label: 'Paragraph' },
  { id: 'beside', label: 'Beside another font' },
  { id: 'words', label: 'Words' },
];
/** How the font is seen: on a coarse screen, and where reading is hard. */
export const LOOK_VIEWS = [
  { id: 'pixels', label: 'Small on screen' },
  { id: 'legible', label: 'Legibility' },
];
export const WATERFALL = [96, 72, 60, 48, 36, 30, 24, 18, 14, 12, 10, 8];
/** Font units as a CSS length for letter and word spacing: 50 units of a 1000-unit font are 0.05em. */
export const unitsToEm = (units, upm) => `${+(units / upm).toFixed(4)}em`;
