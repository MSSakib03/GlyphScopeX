// What is known of each script besides its lines and pen (W2): ordinary words and a line to read, letters that share a shape, how
// its letters are spaced, and what its languages want of a font. The word lists of most scripts are data (src/data/scriptTexts.json).

import data from '../../data/scriptTexts.json';
import { langOf, typeScript } from './fontTypes';
import { SCRIPT_BY_ID } from './scripts';

const keysFor = (script, lang) => { const k = [`${script}:${lang}`, script]; return script === 'Hani' && /^zh-Han[t]/.test(lang || '') ? ['Hani:zh-Hant'] : script === 'Hira' ? ['Hira', 'Kana'] : k; };
/** Everyday words of a script, those of the language first: { words: string[] }. */
export const textWords = (script, lang = null) => { const got = keysFor(script, lang).map(k => data.words[k]).filter(Boolean); return { words: [...new Set(got.flatMap(x => x.list.split(' ')))] }; };
/** A line to read in a script or a language, or null. */
export const textLine = (script, lang = null) => data.lines[`${script}:${lang}`] || data.lines[script] || null;
/** Rows of letters that share a shape, the one to draw first at the front of each. */
export const familiesOfLetters = (script) => (data.families[script] || []).map(x => x.split(' '));

// --- spacing ---------------------------------------------------------------------------------------------
const TOUCH = 'The letters hang from one line and touch: give them no white at the headline. Pairs are hardly ever kerned; only after a letter that ends its headline early.';
const SPINE = 'The letters join along the spine: nothing is kerned.';
const SQUARE = 'The signs usually have one width, so the lines stand in columns: this script is spaced, not kerned. Even out the white inside each square instead.';
const ROUND = 'Set the sides by the round and the upright letters. Few pairs need kerning: look at letters with a long arm or tail beside a round one.';
/** How a script is spaced: { how: 'kern' | 'sides' | 'square' | 'touch' | 'join', text }. */
export const spacingRule = (script) => {
  const s = typeScript(script); if (['Beng', 'Deva', 'Guru', 'Tibt'].includes(s)) return { how: s === 'Tibt' ? 'sides' : 'touch', text: s === 'Tibt' ? 'A small dot (tsheg) parts the syllables: set its white first, then the sides of the letters. Pairs are hardly ever kerned.' : TOUCH };
  if (['Hani', 'Kana', 'Hang'].includes(s)) return { how: 'square', text: SQUARE }; if (s === 'Arab') return { how: 'join', text: 'Joined letters have no white between them. Only the letters that do not join onwards (ا د ذ ر ز و) leave a gap: kern those with what follows.' }; if (s === 'Mong') return { how: 'join', text: SPINE };
  if (['Latn', 'Cyrl', 'Grek', 'Armn', 'Hebr'].includes(s)) return { how: 'kern', text: 'First the sides, by n and o and their like; then the pairs with slanted or open letters.' };
  if (['Thai', 'Laoo'].includes(s)) return { how: 'sides', text: 'Set the sides by บ and อ (ບ and ອ). There are no spaces between words, so uneven sides show at once. Marks have no width; pairs are hardly ever kerned.' };
  const model = SCRIPT_BY_ID[script]?.model; if (model === 'arabic') return { how: 'join', text: 'Joined letters have no white between them. Only the letters that do not join onwards leave a gap: kern those with what follows.' }; if (model === 'mongolian') return { how: 'join', text: SPINE }; if (model === 'cjk') return { how: 'square', text: SQUARE };
  return { how: 'sides', text: ROUND };
};

// --- what a language wants -------------------------------------------------------------------------------
/** What a font needs for a language beyond its letters: one or two lines. */
export const LANGUAGE_NOTES = {
  tr: 'İ and ı are letters of their own: i keeps its dot as a capital, and no fi ligature may swallow it. Ş and ş have a cedilla.', az: 'As Turkish: İ and ı are letters of their own, and Ə ə is one more.', ro: 'Ș and Ț have a comma below, not a cedilla.', pl: 'The acute of ć ń ó ś ź stands steeper and further right than the French one. Ł has a stroke, Ą and Ę a tail that grows out of the letter.', vi: 'Two marks on one letter (ấ ầ ẩ ẫ ậ): leave room above, and keep the second mark clear of the first. Ơ and ư have a horn that belongs to the letter.', de: 'ß needs a drawing of its own; its capital ẞ too.', nl: 'The pair ij is one letter; with an accent both carry it.', fr: 'œ and æ are letters, and Ÿ is needed as a capital. Quotes are « ».', cs: 'ď and ť take an apostrophe-like mark beside the letter, not a háček above.', es: '¿ and ¡ hang below the line: their tops stand at about the height of the small letters.', pt: 'ã and õ are among the commonest letters: draw the tilde well.', hu: 'ő and ű have two long strokes, not dots.',
  bg: 'Many small letters have forms of their own (в г д ж з и й к л п т ц ш щ ю). Design, Bulgarian and Serbian forms makes them.', sr: 'б has a form of its own, and so have г д п т in italics.', mk: 'As Serbian: б, and г д п т in italics.', uk: 'Ґ with its upturn, Є, І and Ї. The dots of two ї side by side must not collide.', kk: 'Қ Ң Ғ Ү Ұ Һ Ө Ә І besides the Russian letters.',
  as: 'ৰ and ৱ stand for র and the w-sound; ক্ষ counts as a letter. The rest is as in Bangla.', bn: 'র has a dot below; ৎ is a letter. Most conjuncts of everyday words are in the list the font begins with.', mr: 'ल and श have shapes of their own, ळ is common, and र before य or ह is written as an eyelash (र्‍).', ne: 'अ, झ and the figures ५ ८ ९ are often drawn in Nepali shapes.', sa: 'Many more conjuncts, ऌ, ॡ and the avagraha ऽ.', hi: 'क़ ख़ ग़ ज़ ड़ ढ़ फ़ take a dot below.',
  ar: 'ي usually keeps its two dots at the end of a word; figures are ٠١٢٣٤٥٦٧٨٩.', fa: 'پ چ ژ گ besides the Arabic letters; ی has no dots at the end; figures are ۰۱۲۳۴۵۶۷۸۹ with their own 4, 5 and 6.', ur: 'ٹ ڈ ڑ ں ھ ہ ے besides the Persian letters; 4, 6 and 7 have Urdu shapes. Readers expect Nastaliq.', ps: 'ټ ځ څ ډ ړ ږ ښ ګ ڼ ې ۍ are its own.', sd: 'Many letters have three or four dots: test them at small sizes.', ug: 'Vowels are written as letters: ە ۇ ۆ ۈ ې.', ckb: 'ڕ ڵ ۆ ێ carry a small v.',
  zh: 'The shapes of mainland China. Begin with a hundred characters; 3,755 are enough for most texts.', 'zh-Hant': 'The shapes of Taiwan: many parts are written otherwise than in simplified Chinese.', 'zh-Hant-HK': 'As traditional Chinese, with some shapes of its own.', ja: 'Kana first: they are about half of an ordinary text. The kanji follow in the order of school.', ko: 'Draw the 51 jamo; the syllables are built from them.', ta: 'Every consonant takes the pulli above. Grantha letters (ஜ ஷ ஸ ஹ) are for loan words.', th: 'Tone marks stand above a vowel sign when there is one. There are no spaces between words.', ru: 'Ё and ё with their dots; the feet of д ц щ go below the line.',
};
export const languageNote = (lang) => (LANGUAGE_NOTES[lang] ? { text: LANGUAGE_NOTES[lang] } : null);
/** The language of a project's script, by its character sets. */
export const langIn = (p, script) => langOf(script, p?.design?.targets?.sets || []) || null;
