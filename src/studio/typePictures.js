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

/**
 * What can be added to the basic set of a script, where many languages write it: [a set or several, name] each, the basic one first. They are ticks: one,
 * several or all can be on, the sets are joined and a letter of two counts once. The basic set is always in. Those marked `true` stand under More.
 */
export const PRESETS = {
  Latn: [['lang:en', 'Basic'], ['latin-core', 'Western Europe'], [['latin-plus', 'reach:europe'], 'All of Europe'], ['lang:vi', 'Vietnamese'], ['reach:africa', 'Africa'], ['reach:americas', 'Americas, Pacific']],
  Arab: [['lang:ar', 'Arabic'], ['lang:fa', 'Persian'], ['reach:urdu', 'Urdu, Punjabi'], ['lang:ps', 'Pashto'], ['lang:sd', 'Sindhi'], ['reach:kurdish', 'Kurdish'], ['reach:ajami', 'Africa (Ajami)'],
    ['lang:ks', 'Kashmiri', true], ['lang:ug', 'Uyghur', true], ['reach:jawi', 'Malay (Jawi)', true], ['reach:balochi', 'Balochi', true], ['reach:north-pakistan', 'Northern Pakistan', true], ['reach:arab-central-asia', 'Central Asia', true]],
  Cyrl: [['lang:ru', 'Russian'], ['reach:slavic', 'Slavic'], ['reach:caucasus', 'Caucasus'], ['reach:volga', 'Volga and Urals'], ['reach:central-asia', 'Central Asia'], ['reach:siberia', 'Siberia, Mongolia']], Deva: [['lang:hi', 'Hindi'], ['lang:mr', 'Marathi'], ['lang:ne', 'Nepali']],
  Hebr: [['lang:he', 'Letters'], ['lang+:he', 'With points'], ['lang:yi', 'Yiddish']], Grek: [['lang:el', 'Modern'], ['lang:el-polyton', 'All accents, for older texts']], Mong: [['mong-trad', 'Mongolian'], ['script:Mong', 'Todo, Sibe and Manchu']],
};
/** Han: one of these, since the same character is drawn in another shape. */
export const SHAPES = { Hani: [['zh', 'Simplified'], ['zh-Hant', 'Traditional'], ['zh-Hant-HK', 'Hong Kong']] };
