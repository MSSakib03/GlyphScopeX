// The rest of Unicode's writing systems: historic ones and those of smaller communities. One
// short row each: id, name, direction, shaping model, the first letter (a test line is made from
// the letters that follow it) and, for scripts that join consonants, the joining sign, the
// consonants and the independent vowels (a range, or a list of ranges).

const ROWS = [
  // Europe and the Mediterranean, ancient and modern
  ['Glag', 'Glagolitic', 'ltr', 'simple', 0x2C00], ['Goth', 'Gothic', 'ltr', 'simple', 0x10330], ['Ital', 'Old Italic', 'ltr', 'simple', 0x10300], ['Perm', 'Old Permic', 'ltr', 'simple', 0x10350],
  ['Hung', 'Old Hungarian', 'rtl', 'simple', 0x10C80], ['Elba', 'Elbasan', 'ltr', 'simple', 0x10500], ['Aghb', 'Caucasian Albanian', 'ltr', 'simple', 0x10530], ['Vith', 'Vithkuqi', 'ltr', 'simple', 0x10570], ['Todr', 'Todhri', 'ltr', 'simple', 0x105C0],
  ['Lyci', 'Lycian', 'ltr', 'simple', 0x10280], ['Cari', 'Carian', 'ltr', 'simple', 0x102A0], ['Lydi', 'Lydian', 'rtl', 'simple', 0x10920], ['Lina', 'Linear A', 'ltr', 'simple', 0x10600], ['Linb', 'Linear B', 'ltr', 'simple', 0x10000],
  ['Cprt', 'Cypriot Syllabary', 'rtl', 'simple', 0x1080A], ['Cpmn', 'Cypro-Minoan', 'ltr', 'simple', 0x12F90], ['Dsrt', 'Deseret', 'ltr', 'simple', 0x10400], ['Shaw', 'Shavian', 'ltr', 'simple', 0x10450], ['Dupl', 'Duployan shorthand', 'ltr', 'simple', 0x1BC00],
  // The ancient Near East, Iran and Central Asia
  ['Xsux', 'Cuneiform', 'ltr', 'simple', 0x12000], ['Ugar', 'Ugaritic', 'ltr', 'simple', 0x10380], ['Xpeo', 'Old Persian', 'ltr', 'simple', 0x103A0], ['Egyp', 'Egyptian Hieroglyphs', 'ltr', 'simple', 0x13000], ['Hluw', 'Anatolian Hieroglyphs', 'ltr', 'simple', 0x14400],
  ['Mero', 'Meroitic Hieroglyphs', 'rtl', 'simple', 0x10980], ['Merc', 'Meroitic Cursive', 'rtl', 'simple', 0x109A0], ['Phnx', 'Phoenician', 'rtl', 'simple', 0x10900], ['Armi', 'Imperial Aramaic', 'rtl', 'simple', 0x10840], ['Palm', 'Palmyrene', 'rtl', 'simple', 0x10860],
  ['Nbat', 'Nabataean', 'rtl', 'simple', 0x10880], ['Hatr', 'Hatran', 'rtl', 'simple', 0x108E0], ['Elym', 'Elymaic', 'rtl', 'simple', 0x10FE0], ['Sarb', 'Old South Arabian', 'rtl', 'simple', 0x10A60], ['Narb', 'Old North Arabian', 'rtl', 'simple', 0x10A80],
  ['Avst', 'Avestan', 'rtl', 'simple', 0x10B00], ['Prti', 'Inscriptional Parthian', 'rtl', 'simple', 0x10B40], ['Phli', 'Inscriptional Pahlavi', 'rtl', 'simple', 0x10B60], ['Phlp', 'Psalter Pahlavi', 'rtl', 'arabic', 0x10B80], ['Mani', 'Manichaean', 'rtl', 'arabic', 0x10AC0],
  ['Sogo', 'Old Sogdian', 'rtl', 'simple', 0x10F00], ['Sogd', 'Sogdian', 'rtl', 'arabic', 0x10F30], ['Ougr', 'Old Uyghur', 'rtl', 'arabic', 0x10F70], ['Chrs', 'Chorasmian', 'rtl', 'arabic', 0x10FB0], ['Orkh', 'Old Turkic', 'rtl', 'simple', 0x10C00],
  ['Yezi', 'Yezidi', 'rtl', 'hebrew', 0x10E80], ['Rohg', 'Hanifi Rohingya', 'rtl', 'arabic', 0x10D00],
  // Africa
  ['Osma', 'Osmanya', 'ltr', 'simple', 0x10480], ['Bass', 'Bassa Vah', 'ltr', 'simple', 0x16AD0], ['Medf', 'Medefaidrin', 'ltr', 'simple', 0x16E40], ['Mend', 'Mende Kikakui', 'rtl', 'simple', 0x1E800], ['Gara', 'Garay', 'rtl', 'simple', 0x10D50],
  // South Asia: joined through a virama
  ['Brah', 'Brahmi', 'ltr', 'use', 0x11013, 0x11046, [0x11013, 0x11037], [0x11005, 0x11012]], ['Khar', 'Kharoshthi', 'rtl', 'use', 0x10A10, 0x10A3F, [0x10A10, 0x10A35]], ['Kthi', 'Kaithi', 'ltr', 'use', 0x1108D, 0x110B9, [0x1108D, 0x110AF], [0x11083, 0x1108C]],
  ['Shrd', 'Sharada', 'ltr', 'use', 0x11191, 0x111C0, [0x11191, 0x111B2], [0x11183, 0x11190]], ['Tirh', 'Tirhuta', 'ltr', 'use', 0x1148F, 0x114C2, [0x1148F, 0x114AF], [0x11481, 0x1148E]], ['Sidd', 'Siddham', 'ltr', 'use', 0x1158E, 0x115BF, [0x1158E, 0x115AE], [0x11580, 0x1158D]],
  ['Modi', 'Modi', 'ltr', 'use', 0x1160E, 0x1163F, [0x1160E, 0x1162F], [0x11600, 0x1160D]], ['Newa', 'Newa', 'ltr', 'use', 0x1140E, 0x11442, [0x1140E, 0x11434], [0x11400, 0x1140D]], ['Gran', 'Grantha', 'ltr', 'use', 0x11315, 0x1134D, [0x11315, 0x11339], [0x11305, 0x11314]],
  ['Tutg', 'Tulu-Tigalari', 'ltr', 'use', 0x11392, 0x113D0, [0x11392, 0x113B5], [0x11380, 0x11391]], ['Nand', 'Nandinagari', 'ltr', 'use', 0x119AE, 0x119E0, [0x119AE, 0x119D0], [0x119A0, 0x119AD]], ['Takr', 'Takri', 'ltr', 'use', 0x1168A, 0x116B6, [0x1168A, 0x116AA], [0x11680, 0x11689]],
  ['Dogr', 'Dogra', 'ltr', 'use', 0x1180A, 0x11839, [0x1180A, 0x1182B], [0x11800, 0x11809]], ['Khoj', 'Khojki', 'ltr', 'use', 0x11208, 0x11235, [0x11208, 0x1122B], [0x11200, 0x11207]], ['Sind', 'Khudawadi', 'ltr', 'use', 0x112BA],
  ['Mult', 'Multani', 'ltr', 'simple', 0x11280], ['Mahj', 'Mahajani', 'ltr', 'simple', 0x11150], ['Bhks', 'Bhaiksuki', 'ltr', 'use', 0x11C0E, 0x11C3F, [0x11C0E, 0x11C2E], [0x11C00, 0x11C0D]], ['Gonm', 'Masaram Gondi', 'ltr', 'use', 0x11D0C, 0x11D45, [0x11D0C, 0x11D30], [0x11D00, 0x11D0B]],
  ['Gong', 'Gunjala Gondi', 'ltr', 'use', 0x11D6C, 0x11D97, [0x11D6C, 0x11D89], [0x11D60, 0x11D6B]], ['Saur', 'Saurashtra', 'ltr', 'use', 0xA892, 0xA8C4, [0xA892, 0xA8B3], [0xA882, 0xA891]], ['Sylo', 'Syloti Nagri', 'ltr', 'use', 0xA807, 0xA806, [[0xA807, 0xA80A], [0xA80C, 0xA822]], [[0xA800, 0xA801], [0xA803, 0xA805]]], ['Cakm', 'Chakma', 'ltr', 'use', 0x11107, 0x11133, [0x11107, 0x11126], [0x11103, 0x11106]],
  ['Diak', 'Dives Akuru', 'ltr', 'use', 0x1190C, 0x1193E, [0x1190C, 0x1192F], [0x11900, 0x11909]], ['Lepc', 'Lepcha', 'ltr', 'use', 0x1C00], ['Sora', 'Sora Sompeng', 'ltr', 'simple', 0x110D0], ['Wara', 'Warang Citi', 'ltr', 'simple', 0x118A0], ['Mroo', 'Mro', 'ltr', 'simple', 0x16A40],
  ['Nagm', 'Nag Mundari', 'ltr', 'simple', 0x1E4D0], ['Onao', 'Ol Onal', 'ltr', 'simple', 0x1E5D0], ['Toto', 'Toto', 'ltr', 'simple', 0x1E290], ['Wcho', 'Wancho', 'ltr', 'simple', 0x1E2C0], ['Sunu', 'Sunuwar', 'ltr', 'simple', 0x11BC0], ['Gukh', 'Gurung Khema', 'ltr', 'use', 0x16100], ['Krai', 'Kirat Rai', 'ltr', 'simple', 0x16D43], ['Tnsa', 'Tangsa', 'ltr', 'simple', 0x16A70],
  // Southeast Asia
  ['Ahom', 'Ahom', 'ltr', 'use', 0x11700], ['Kawi', 'Kawi', 'ltr', 'use', 0x11F12, 0x11F42, [0x11F12, 0x11F33], [0x11F04, 0x11F10]], ['Batk', 'Batak', 'ltr', 'use', 0x1BC0], ['Bugi', 'Buginese (Lontara)', 'ltr', 'use', 0x1A00], ['Maka', 'Makasar', 'ltr', 'use', 0x11EE0], ['Rjng', 'Rejang', 'ltr', 'use', 0xA930],
  ['Hano', 'Hanunoo', 'ltr', 'use', 0x1723], ['Buhd', 'Buhid', 'ltr', 'use', 0x1743], ['Tagb', 'Tagbanwa', 'ltr', 'use', 0x1763], ['Kali', 'Kayah Li', 'ltr', 'simple', 0xA90A], ['Lisu', 'Lisu', 'ltr', 'simple', 0xA4D0], ['Tale', 'Tai Le', 'ltr', 'simple', 0x1950],
  ['Hmng', 'Pahawh Hmong', 'ltr', 'simple', 0x16B00], ['Hmnp', 'Nyiakeng Puachue Hmong', 'ltr', 'simple', 0x1E100], ['Plrd', 'Miao (Pollard)', 'ltr', 'simple', 0x16F00], ['Pauc', 'Pau Cin Hau', 'ltr', 'simple', 0x11AC0],
  // Tibet, Mongolia and China
  ['Marc', 'Marchen', 'ltr', 'use', 0x11C72], ['Phag', 'Phags-pa', 'ttb', 'mongolian', 0xA840], ['Zanb', 'Zanabazar Square', 'ltr', 'use', 0x11A0B, 0x11A47, [0x11A0B, 0x11A32]], ['Soyo', 'Soyombo', 'ltr', 'use', 0x11A5C, 0x11A99, [0x11A5C, 0x11A83]],
  ['Tang', 'Tangut', 'ltr', 'cjk', 0x17000], ['Kits', 'Khitan Small Script', 'ttb', 'cjk', 0x18B00], ['Nshu', 'Nüshu', 'ltr', 'cjk', 0x1B170],
];

const METRICS = {
  simple: [800, -200, 500, 700], hebrew: [850, -300, 500, 650], arabic: [850, -400, 450, 700], use: [950, -450, 500, 650], mongolian: [880, -120, 500, 700], cjk: [880, -120, 500, 733],
};
const lettersFrom = (cp, n) => Array.from({ length: n }, (_, i) => String.fromCodePoint(cp + i)).filter(ch => /\p{L}/u.test(ch));

const ranges = (l) => (Array.isArray(l[0]) ? l : [l]);

export const MORE_SCRIPTS = ROWS.map(([id, name, dir, model, first, virama, consonants, vowels]) => {
  const [ascender, descender, xHeight, capHeight] = METRICS[model];
  return {
    id, name, ot: [id.toLowerCase()], dir, model, metrics: { ascender, descender, xHeight, capHeight, lineGap: 0, ...(model === 'cjk' && { ideographic: true }) },
    sample: lettersFrom(first, 7).join(''), space: lettersFrom(first, 2), rare: true,
    ...(virama && { virama, consonants: ranges(consonants) }), ...(vowels && { vowels: ranges(vowels) }), ...(id === 'Kits' && { vertical: true }),
  };
});
