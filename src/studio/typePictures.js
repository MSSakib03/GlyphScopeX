// The pictures on the cards of types (tools/type-cards.mjs): outlines of one word in each type, a small file for each script.

import { useEffect, useState } from 'react';

const files = import.meta.glob('../data/typeCards/*.json', { import: 'default' }); const here = new Map();
const load = async (script) => { if (!here.has(script)) here.set(script, await (files[`../data/typeCards/${script}.json`]?.() || {})); return here.get(script); };
/** The pictures of a script's types: { [type id]: { d, box } }, null until they are there. */
export const useTypeCards = (script) => {
  const [cards, setCards] = useState(() => (here.has(script) ? { script, list: here.get(script) } : null));
  useEffect(() => { let on = true; load(script).then((list) => { if (on) setCards({ script, list }); }).catch(() => { if (on) setCards({ script, list: {} }); }); return () => { on = false; }; }, [script]);
  return cards?.script === script ? cards.list : null;
};
/** For tests. */
export const loadTypeCards = load;

/** What a new font can write, as the cards of the first step show it: [picks, name, a sample, right to left]. */
export const FIRST_SCRIPTS = [
  [['lang:bn'], 'Bangla', 'অ ক খ'], [['lang:en'], 'English', 'A B a'], [['lang:bn', 'lang:en'], 'Bangla and English', 'ক A'], [['lang:hi'], 'Hindi', 'अ क ख'], [['lang:ar'], 'Arabic', 'ا ب ج', 1], [['lang:ur'], 'Urdu', 'اردو', 1],
];
export const MORE_SCRIPTS = [
  [['lang:as'], 'Assamese (Bengali script)', 'অ ৰ ৱ'], [['lang:fa'], 'Persian', 'فارسی', 1], [['lang:ru'], 'Russian (Cyrillic)', 'А Б я'], [['lang:el'], 'Greek', 'Α Β γ'], [['lang:he'], 'Hebrew', 'א ב ג', 1], [['lang:hy'], 'Armenian', 'Ա Բ ա'], [['lang:ka'], 'Georgian', 'ა ბ გ'],
  [['lang:pa'], 'Punjabi (Gurmukhi)', 'ਅ ਕ ਖ'], [['lang:gu'], 'Gujarati', 'અ ક ખ'], [['lang:or'], 'Odia', 'ଅ କ ଖ'], [['lang:ta'], 'Tamil', 'அ க ச'], [['lang:te'], 'Telugu', 'అ క ఖ'], [['lang:kn'], 'Kannada', 'ಅ ಕ ಖ'], [['lang:ml'], 'Malayalam', 'അ ക ഖ'], [['lang:si'], 'Sinhala', 'අ ක ග'],
  [['lang:th'], 'Thai', 'ก ข ค'], [['lang:lo'], 'Lao', 'ກ ຂ ຄ'], [['lang:km'], 'Khmer', 'ក ខ គ'], [['lang:my'], 'Burmese', 'က ခ ဂ'], [['lang:bo'], 'Tibetan', 'ཀ ཁ ག'], [['lang:am'], 'Amharic (Ethiopic)', 'ሀ ለ ሐ'],
  [['step:zh:first'], 'Chinese, simplified', '永国书'], [['step:zh-Hant:first'], 'Chinese, traditional', '永國書'], [['step:ja:school1'], 'Japanese', 'あア永'], [['step:ko:jamo'], 'Korean (Hangul)', '가 나 한'], [['lang:zgh'], 'Amazigh (Tifinagh)', 'ⴰ ⴱ ⴳ'], [['mong-trad'], 'Mongolian (traditional)', 'ᠠ ᠪ ᠭ'],
];
/** Languages of one script whose letters, shapes or usual types differ: chosen in one press on the page of types. */
export const LANGUAGE_CHOICES = {
  Latn: [['en', 'English'], ['fr', 'French'], ['de', 'German'], ['es', 'Spanish'], ['pt', 'Portuguese'], ['tr', 'Turkish'], ['pl', 'Polish'], ['ro', 'Romanian'], ['vi', 'Vietnamese'], ['latin-plus', 'Most of Europe']],
  Arab: [['ar', 'Arabic'], ['fa', 'Persian'], ['ur', 'Urdu'], ['ps', 'Pashto'], ['sd', 'Sindhi'], ['ug', 'Uyghur'], ['ckb', 'Kurdish']], Beng: [['bn', 'Bangla'], ['as', 'Assamese']], Deva: [['hi', 'Hindi'], ['mr', 'Marathi'], ['ne', 'Nepali'], ['sa', 'Sanskrit']],
  Cyrl: [['ru', 'Russian'], ['uk', 'Ukrainian'], ['bg', 'Bulgarian'], ['sr', 'Serbian'], ['mk', 'Macedonian'], ['be', 'Belarusian'], ['kk', 'Kazakh'], ['mn', 'Mongolian']], Hani: [['zh', 'Simplified'], ['zh-Hant', 'Traditional'], ['zh-Hant-HK', 'Hong Kong']], Hebr: [['he', 'Hebrew'], ['lang+:he', 'Hebrew with points'], ['yi', 'Yiddish']], Tibt: [['bo', 'Tibetan'], ['dz', 'Dzongkha']], Ethi: [['am', 'Amharic'], ['ti', 'Tigrinya']], Grek: [['el', 'Greek'], ['el-polyton', 'Greek with all accents']],
};
