// The types of design a script is made in: serif and sans, Naskh and Nastaliq, Song and Hei (W1). Each says what follows from it:
// the pen and its angle, how strong the contrast is, heights where they differ, and which open font shows it (its model:
// src/fontlab/models.js). The table is data (src/data/fontTypes.json, written by tools/import-models.mjs); the pens, contrasts and
// heights in it are working values, meant to be changed.
//
// What a project chose is kept in its settings: `types` { Beng: 'text', Latn: 'serif' } and `model` { Beng: { from, id, strength } }.

import table from '../../data/fontTypes.json';

export const TYPES = table.types;
/** The groups in the order they are shown, with what they are called. */
export const TYPE_GROUPS = [['text', 'Text'], ['hand', 'Handwriting'], ['historic', 'Historic'], ['poster', 'Poster']];
/** The letters a model is measured by: [letter, the height of the font it must reach], or 'square' for signs that fill the em. */
export const ALIGN = table.align;
const HOME = { Hira: 'Kana', Jpan: 'Kana', Hans: 'Hani', Hant: 'Hani', Kore: 'Hang' };
/** The script whose types a script is made in (hiragana goes with katakana). */
export const typeScript = (id) => HOME[id] || id;
export const typesOf = (script) => TYPES[typeScript(script)] || [];
export const typeById = (script, id) => typesOf(script).find(x => x.id === id) || null;
/** The types in the order a language wants them: Urdu begins with Nastaliq, Persian with Naskh and the simplified hand. */
export const typesFor = (script, lang = null) => {
  const l = typesOf(script); const first = { ur: ['nastaliq'], ks: ['nastaliq'], fa: ['naskh', 'modern', 'nastaliq'], el: ['sans', 'didot'], yi: ['serif'] }[lang]; if (!first) return l;
  return [...first.map(id => l.find(x => x.id === id)).filter(Boolean), ...l.filter(x => !first.includes(x.id))];
};

const settingsOf = (p) => p?.design?.settings || {};
/** The type chosen for a script of a project, or null where none was. */
export const typeOf = (p, script) => typeById(script, settingsOf(p).types?.[typeScript(script)]);
/** The hands as profiles want them: { Arab: 'nastaliq' }. What a design was told by hand comes before the type. */
export const handsOf = (p) => ({ ...(settingsOf(p).types || {}), ...(settingsOf(p).hands || {}) });
const withSettings = (p, patch) => ({ ...p, design: { ...(p.design || {}), settings: { ...settingsOf(p), ...patch } } });
// the designs that ask for the same thing as a type
const SAME = { Arab: ['hand', ['naskh', 'nastaliq', 'kufi', 'ruqah', 'thuluth', 'maghribi']], Thai: ['loops', ['looped', 'loopless']], Laoo: ['loops', ['looped', 'loopless']] };
/** A project with another type for a script. Nothing drawn is touched, and neither are the heights. */
export const setType = (p, script, id) => {
  const s = settingsOf(p); const key = typeScript(script); const types = { ...(s.types || {}) }; if (id) types[key] = id; else delete types[key];
  const { [key]: _, ...hands } = s.hands || {}; const [name, kinds] = SAME[key] || []; const on = s.designs?.[name] && id ? s.designs[name] : null; const designs = on && (kinds.includes(id) ? { ...s.designs, [name]: { ...on, kind: id } } : Object.fromEntries(Object.entries(s.designs).filter(([k]) => k !== name))); const model = { ...(s.model || {}) }; if (model[key]?.id) { const { id: ID, ...rest } = model[key]; model[key] = rest; } // (a second choice of the old type's models)
  return withSettings(p, { types, ...(s.hands && { hands }), ...(designs && { designs }), ...(s.model && { model }) });
};

/** The language of a character set: 'lang:bn', 'lang+:bn' and the steps of a large one ('step:zh:first') → 'bn', 'zh'. */
export const langOfSet = (id) => /^(?:lang\+?|step):([^:]+)/.exec(id || '')?.[1];
/** Where Chinese characters are read: 'zh-Hans', 'zh-Hant', 'ja' or 'ko', by the languages a project aims at. */
export const regionOf = (sets = []) => { const l = sets.map(x => langOfSet(x)).filter(Boolean); if (l.some(x => /^zh-Han[t]|^yue$/.test(x))) return 'zh-Hant'; if (l.some(x => /^(zh|za|yue-Hans)/.test(x))) return 'zh-Hans'; if (l.includes('ja')) return 'ja'; if (l.includes('ko')) return 'ko'; return 'zh-Hans'; };
/** The model of a type, for a region: a key of src/data/modelFiles.json, or null. */
export const modelOfType = (type, region = 'zh-Hans') => (!type?.model ? null : typeof type.model === 'string' ? type.model : type.model[region] || null);
/** The language the pale letters are set in, so that they take that language's shapes. */
export const langOf = (script, sets = []) => { const l = sets.map(x => langOfSet(x)).filter(Boolean); const own = { Arab: ['ur', 'fa', 'ps', 'sd', 'ug', 'ckb', 'ks', 'ar'], Deva: ['mr', 'ne', 'sa', 'hi'], Beng: ['as', 'bn'], Cyrl: ['bg', 'sr', 'mk', 'uk', 'ru'], Hani: ['zh-Hant-HK', 'zh-Hant', 'zh', 'ja', 'ko'], Kana: ['ja'], Hang: ['ko'], Latn: ['tr', 'nl', 'pl', 'ro', 'vi'] }[typeScript(script)] || []; return own.find(x => l.includes(x)) || { Arab: 'ar', Deva: 'hi', Beng: 'bn', Kana: 'ja', Hang: 'ko', Hani: 'zh', Cyrl: 'ru' }[typeScript(script)] || ''; };

/** The type that goes beside one of another script: [Bangla text, Latin] → serif. */
export const typeBeside = (script, id, other) => {
  const t = typeById(script, id); if (!t) return typesOf(other)[0]?.id || null; const want = t.kind === 'mono' || t.id === 'mono' ? ['mono'] : t.group === 'hand' ? ['hand', 'script', 'fude', 'kai', 'nastaliq'] : t.group === 'poster' ? ['display', 'block'] : t.contrast >= 1.6 ? ['text', 'serif', 'naskh', 'song', 'mincho', 'batang', 'didot', 'looped'] : ['sans', 'modern', 'hei', 'gothic', 'dotum', 'loopless', 'upright', 'round', 'neo'];
  if (typeScript(other) === 'Arab' && want.includes('sans')) return 'modern'; // (Latin's “modern” is the Didone, Arabic's the simplified hand)
  return typesOf(other).find(x => want.includes(x.id) && !(typeScript(other) !== 'Arab' && x.id === 'modern'))?.id || typesOf(other)[0]?.id || null;
};
/** "about 2.5 times as thick as thin", in words. */
export const contrastText = (type) => (type.contrast < 1.3 ? 'Even strokes' : type.contrast < 2 ? 'A little contrast' : type.contrast < 3.5 ? 'Clear thick and thin' : 'Strong contrast: hairlines beside heavy strokes');
/** The script whose types a character set takes ({ lang, script } of glyphSets.js): Japanese has its own, whatever sign its list begins with. */
export const typeScriptOf = (set) => (!set ? null : set.lang === 'ja' ? 'Kana' : set.lang === 'ko' ? 'Hang' : typeScript(set.script));

// which designs (designs.js) are looked at first for a type, by the type's own id or its group
const FIRST = {
  serif: ['serifs', 'contrast', 'x-height'], transitional: ['serifs', 'contrast', 'x-height'], rounded: ['round', 'ends', 'weight'], brushscript: ['slant', 'ends', 'contrast'], marker: ['ends', 'round', 'weight'], modern: ['serifs', 'contrast'], slab: ['serifs', 'weight'], slabblock: ['serifs', 'weight'], fatface: ['contrast', 'serifs', 'weight'], oldbook: ['serifs', 'contrast', 'wear'], letterpress: ['wear', 'corners', 'serifs'], typewriter: ['wear', 'round', 'serifs'], roman: ['serifs', 'contrast'], mono: ['width', 'serifs'], sans: ['round', 'ends', 'weight', 'x-height'], didot: ['contrast', 'tonos'],
  script: ['slant', 'contrast', 'ends'], hand: ['ends', 'round', 'slant'], brush: ['ends', 'head-brush', 'slant', 'brush-ends'], informal: ['ends', 'round'], blackletter: ['pen', 'corners', 'contrast'], gothic: ['pen', 'corners'], uncial: ['pen', 'ends'], wood: ['serifs', 'wear', 'inline'], block: ['weight', 'corners', 'shadow'], stencil: ['stencil', 'serifs'], deco: ['contrast', 'inline', 'hollow'], inline: ['inline', 'hollow', 'round'], pixel: ['corners', 'width'], display: ['weight', 'width', 'shadow', 'head-styles'], poster: ['weight', 'width', 'shadow'],
  text: ['pen', 'head-cut', 'knots', 'contrast', 'feet'], puthi: ['pen', 'head-cut', 'corners'], naskh: ['bowl-depth', 'tooth-height', 'sin-teeth', 'dots'], nastaliq: ['cascade-link', 'pen', 'sin-teeth', 'dots'], kufi: ['corners', 'bowl-depth', 'tooth-height'], ruqah: ['bowl-depth', 'dots', 'pen'], thuluth: ['pen', 'bowl-depth', 'tooth-height'], maghribi: ['bowl-depth', 'round'],
  looped: ['loops', 'round', 'x-height'], loopless: ['loops', 'ends'], song: ['brush-ends', 'contrast', 'face'], mincho: ['brush-ends', 'contrast', 'face'], batang: ['brush-ends', 'contrast', 'blocks'], hei: ['face', 'gravity', 'weight'], gothic_ja: ['face', 'gravity'], dotum: ['blocks', 'face', 'weight'], kai: ['brush-ends', 'slant'], xing: ['brush-ends', 'slant'], fude: ['brush-ends', 'slant'], yuan: ['round', 'face'], maru: ['round', 'face'], talnemo: ['blocks', 'gravity'], traditional: ['loop-size', 'contrast', 'pen'], reformed: ['loop-size', 'contrast'], upright: ['stack-gap', 'round'], mul: ['stack-gap', 'ends', 'weight'], uchen: ['pen', 'contrast', 'stack-gap'], ustav: ['pen', 'corners'], khutsuri: ['pen', 'corners'],
};
/** The designs to offer first for a type: ids of designs.js, the ones a script has no use for are left out there. */
export const designsFor = (script, type) => (!type ? [] : FIRST[typeScript(script) === 'Kana' && type.id === 'gothic' ? 'gothic_ja' : type.id] || (type.group === 'poster' ? FIRST.display : type.group === 'hand' ? FIRST.hand : FIRST.sans));
