// What the study's table does not say: the group of a type, which are shown first, and the types added on 28 Dec 2026.
export const GROUPS = {
  '*': { sans: 'text', serif: 'text', text: 'text', slab: 'text', mono: 'text', hand: 'hand', script: 'hand', display: 'poster', brush: 'hand', round: 'text', modern: 'text' },
  Latn: { blackletter: 'historic', uncial: 'historic', letterpress: 'historic', oldbook: 'historic', roman: 'historic', gothic: 'historic', wood: 'poster', slabblock: 'poster', block: 'poster', fatface: 'poster', typewriter: 'historic', stencil: 'poster', deco: 'poster', inline: 'poster', pixel: 'poster' },
  Cyrl: { ustav: 'historic', vyaz: 'historic', oldbook: 'historic', slavic: 'historic', block: 'poster', pixel: 'poster' }, Grek: { porson: 'historic', pixel: 'poster' },
  Armn: { bolorgir: 'historic', erkatagir: 'historic', notrgir: 'historic', shghagir: 'historic' }, Geor: { mtavruli: 'poster', khutsuri: 'historic' }, Hebr: { rashi: 'historic', stam: 'historic', block: 'poster', narrow: 'poster' },
  Arab: { ruqah: 'hand', thuluth: 'historic', diwani: 'historic', maghribi: 'historic', shekasteh: 'historic', kufi: 'poster', poster: 'poster', block: 'poster' }, Deva: { calligraphic: 'hand', block: 'poster' }, Beng: { puthi: 'historic', informal: 'hand', poster: 'poster' }, Orya: { karani: 'hand' },
  Thai: { alak: 'historic' }, Khmr: { mul: 'poster', slanted: 'text' }, Mymr: { square: 'historic' }, Tibt: { petsuk: 'historic', drutsa: 'historic', khyug: 'hand' }, Mong: { brush: 'hand', title: 'poster' },
  Hani: { kai: 'hand', xing: 'hand', li: 'historic' }, Kana: { fude: 'hand', kyokasho: 'text', design: 'poster' }, Hang: { gungche: 'hand', talnemo: 'poster', panbon: 'historic', round: 'text', block: 'poster' },
};
/** Shown at once; the others under "More types". */
export const COMMON = {
  Latn: ['sans', 'serif', 'modern', 'slab', 'mono', 'script', 'hand', 'blackletter', 'display'], Cyrl: ['sans', 'serif', 'slab', 'mono', 'script', 'display'], Grek: ['sans', 'didot', 'serif', 'mono'], Armn: ['sans', 'serif'], Geor: ['sans', 'serif', 'mtavruli'], Hebr: ['serif', 'sans', 'hand', 'display'],
  Arab: ['naskh', 'nastaliq', 'kufi', 'modern', 'ruqah', 'display'], Deva: ['sans', 'text', 'calligraphic', 'hand', 'display'], Beng: ['sans', 'text', 'hand', 'brush', 'display'], Guru: ['sans', 'text', 'display'], Gujr: ['sans', 'text', 'display'], Orya: ['sans', 'text', 'display'], Taml: ['sans', 'text', 'hand', 'display'], Telu: ['sans', 'text', 'hand', 'display'], Knda: ['sans', 'text', 'display'],
  Mlym: ['traditional', 'reformed', 'sans', 'hand', 'display'], Sinh: ['text', 'sans', 'display'], Thai: ['looped', 'loopless', 'hand', 'display'], Laoo: ['looped', 'loopless', 'text'], Khmr: ['upright', 'mul', 'display'], Mymr: ['round', 'text'], Tibt: ['uchen', 'petsuk'], Ethi: ['text', 'sans', 'mono'], Hani: ['song', 'hei', 'kai', 'yuan', 'xing'], Kana: ['mincho', 'gothic', 'maru', 'kyokasho', 'fude'], Hang: ['batang', 'dotum', 'round', 'hand'], Tfng: ['neo', 'tuareg'], Mong: ['text'],
};
const t = (id, en, about, model, brush, angle, contrast, features, more = {}) => ({ id, own: more.own || en, en, about, features, pen: { brush, angle, contrast }, model, ...more });
export const ADDED = {
  Latn: [
    t('letterpress', 'Letterpress', 'Old type as it printed: soft edges, ink spread into the corners.', 'im-fell-english|latin', 'fountain', null, 2.2, ['uneven, softened edges', 'corners filled with ink']),
    t('oldbook', 'Old book type', 'The schoolbooks and novels of about 1900.', 'old-standard-tt|latin', 'pointed', null, 4, ['strong upright contrast', 'curled ends']),
    t('typewriter', 'Typewriter', 'One width, struck through a ribbon.', 'special-elite|latin', 'round-marker', null, 1.2, ['one width', 'worn, blotted edges'], { setsKind: 'mono' }),
    t('roman', 'Roman inscription', 'Capitals as cut in stone.', 'cinzel|latin', 'broad', 20, 2, ['classical widths', 'small sharp serifs']),
    t('gothic', 'Gothic (blackletter for titles)', 'A plain blackletter for mastheads and signs. In font names “Gothic” often means a sans serif instead.', 'pirata-one|latin', 'blackletter', 42, 3, ['broken strokes', 'narrow and dark']),
    t('wood', 'Wood type', 'Old wood blocks: posters, saloons, circus bills.', 'rye|latin', 'poster', 0, 2, ['heavy, flared serifs', 'decorated middles']),
    t('slabblock', 'Slab block', 'Very heavy with square feet. Headlines.', 'alfa-slab-one|latin', 'poster', 0, 1.6, ['very heavy', 'square feet']),
    t('block', 'Heavy block', 'Heavy even blocks of one width.', 'rubik-mono-one|latin', 'poster', 0, 1.1, ['very heavy', 'capitals only']),
    t('fatface', 'Fat face', 'Swollen stems and hairlines, the posters of about 1820.', 'abril-fatface|latin', 'pointed', null, 7, ['very heavy stems', 'hairline serifs']),
    t('stencil', 'Stencil', 'Cut to be sprayed: every counter is held by a bridge.', 'stardos-stencil|latin', 'stencil', null, 2, ['bridges through the strokes']),
    t('deco', 'Art deco', 'Cinemas and cocktail bars of the 1920s.', 'limelight|latin', 'poster', 90, 6, ['half filled bowls', 'geometric shapes']),
    t('inline', 'Inline', 'Lines run inside the strokes, like neon tubes.', 'monoton|latin', 'tube', null, 1, ['several lines side by side']),
    t('pixel', 'Pixel', 'Drawn on a coarse grid, as old screens showed letters.', 'vt323|latin', 'kufic', 0, 1, ['square steps', 'one width'], { setsKind: 'mono' }),
  ],
  Cyrl: [
    t('oldbook', 'Old book type', 'Books of about 1900.', 'old-standard-tt|cyrillic', 'pointed', null, 4, ['strong upright contrast']),
    t('slavic', 'Slavic display', 'Titles in the taste of old manuscripts.', 'ruslan-display|cyrillic', 'broad', 30, 2.5, ['shapes of the old book hand', 'heavy']),
    t('block', 'Heavy block', 'Heavy even blocks of one width.', 'rubik-mono-one|cyrillic', 'poster', 0, 1.1, ['very heavy', 'capitals only']),
    t('pixel', 'Pixel', 'Drawn on a coarse grid.', 'press-start-2p|cyrillic', 'kufic', 0, 1, ['square steps'], { setsKind: 'mono' }),
  ],
  Grek: [t('pixel', 'Pixel', 'Drawn on a coarse grid.', 'press-start-2p|greek', 'kufic', 0, 1, ['square steps'], { setsKind: 'mono' })],
  Hebr: [t('block', 'Heavy block', 'Signs and headlines.', 'secular-one|hebrew', 'poster', 0, 1.2, ['heavy, even strokes']), t('narrow', 'Narrow poster', 'Tall and tight, for posters.', 'karantina|hebrew', 'technical', null, 1.2, ['narrow', 'heavy'])],
  Arab: [t('poster', 'Poster hand', 'A heavy hand grown from Ruqah, as on old film posters.', 'rakkas|arabic', 'ruqah', 60, 2, ['heavy', 'short depths']), t('block', 'Poster block', 'Very heavy and flat, for headlines.', 'jomhuria|arabic', 'poster', 0, 1.6, ['very heavy', 'small counters'])],
  Deva: [t('block', 'Heavy block', 'So heavy that the counters are slits.', 'modak|devanagari', 'round-marker', null, 1.1, ['very heavy', 'round corners'])],
  Beng: [t('informal', 'Informal', 'Friendly round letters: cards, comics, children’s books.', 'atma|bengali', 'round-marker', null, 1.2, ['round ends', 'loose shapes']), t('poster', 'Technical poster', 'Squared, even letters for titles.', 'mina|bengali', 'technical', null, 1.1, ['square bowls', 'even strokes'])],
  Hang: [t('block', 'Heavy block', 'Headlines, signs.', 'black-han-sans|korean', 'poster', 0, 1.2, ['very heavy'])],
};
/** One line on a card where something should be known. */
export const NOTES = {
  'Beng:display': 'The model shows the shapes in their usual weight; draw them heavier.', 'Orya:display': 'The model shows the shapes in their usual weight; draw them heavier.', 'Mlym:display': 'The model shows the shapes in their usual weight; draw them heavier.',
  'Beng:hand': 'No open font is a real hand: your device’s font stands behind, or a font of your own.', 'Mlym:traditional': 'More conjuncts, and vowel signs that join the letter.', 'Mlym:reformed': 'Fewer conjuncts; vowel signs stand apart.',
  'Arab:nastaliq': 'Needs far more room above and below. Every word steps down to the line.', 'Hang:talnemo': 'Every part keeps one shape: the whole of Hangul from a few dozen drawings.', 'Geor:mtavruli': 'All of one height, for whole words in headings.',
};
