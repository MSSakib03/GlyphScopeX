// Small fonts of boxes for the tests of feature code, in Latin, Bengali and Arabic script, and a shaper for them.
import * as opentype from 'opentype.js';
import { createFont } from '../src/fontlab/engine/newFont.js';
import { SCRIPT_BY_ID } from '../src/fontlab/engine/scripts.js';

const box = (x0, y0, x1, y1) => [[x0, y0], [x0, y1], [x1, y1], [x1, y0]].map(([x, y]) => ({ x, y, on: true }));
export const SETS = {
  latn: { cps: 'abcdefgABVT.,’1234\u0301\u0300\u0323', extra: ['a.alt', 'b.alt', 'c.alt', 'f_f', 'a.sc', 'b.sc', 'one.x', 'two.x', 'd.alt'], alpha: 'abcdefgABVT.,12\u0301\u0300\u0323 ' },
  beng: { cps: 'কখরযতষ্\u09BE\u09BF\u09C1\u09C7\u0981\u09BC।12', extra: ['kssa', 'ka.half', 'ra.reph', 'ra.below', 'ya.post', 'ka.alt', 'ikar.wide', 'u.alt', 'one.x'], alpha: 'কখরযতষ্্্\u09BE\u09BF\u09C1\u09C7\u0981 ' },
  arab: { cps: 'ابتلمس\u064E\u0650\u0651،12', extra: ['beh.init', 'beh.medi', 'beh.fina', 'teh.init', 'teh.medi', 'teh.fina', 'lam.init', 'lam.medi', 'lam.fina', 'alef.fina', 'lam_alef', 'beh.alt'], alpha: 'ابتلمس\u064E\u0650\u0651 ' },
};
const NAMES = { ka: 'uni0995', kha: 'uni0996', ra: 'uni09B0', ya: 'uni09AF', ta: 'uni09A4', ssa: 'uni09B7', hasant: 'uni09CD', aakar: 'uni09BE', ikar: 'uni09BF', ukar: 'uni09C1', ekar: 'uni09C7', cbindu: 'uni0981', alef: 'uni0627', beh: 'uni0628', teh: 'uni062A', lam: 'uni0644', meem: 'uni0645', seen: 'uni0633', fatha: 'uni064E', kasra: 'uni0650', shadda: 'uni0651' };
const LATIN = { 0x2E: 'period', 0x2C: 'comma', 0x2019: 'quoteright', 0x31: 'one', 0x32: 'two', 0x33: 'three', 0x34: 'four', 0x301: 'acutecomb', 0x300: 'gravecomb', 0x323: 'dotbelowcomb' };
/** Code with letters by their everyday names, by the names they have in the font. */
export const spelled = (fea) => fea.replace(/(?<![.\w])[a-z]+\b(?!\.)/g, w => NAMES[w] || w);

/** A font of one script: each letter a box, 500 wide and a unit more for each next one; marks take up no room. */
export const boxFont = async (set) => {
  const { cps, extra } = SETS[set]; const p = await createFont({ family: 'T', upm: 1000, metrics: { ...SCRIPT_BY_ID.Latn.metrics }, cps: [...new Set([...cps].map(c => c.codePointAt(0)))], opentype, parseCff: (b) => opentype.parse(b) });
  const draw = (g, i, w) => ({ ...g, contours: [box(20, 0, 300 + i * 7, 500)], advance: w });
  const glyphs = p.glyphs.map((g, i) => (!i || !g.unicodes.length || g.unicodes[0] === 32 ? g : draw(g, i, /\p{Mn}/u.test(String.fromCodePoint(g.unicodes[0])) ? 0 : 500 + i)));
  extra.forEach((name, k) => glyphs.push({ ...draw({ ...glyphs[1], unicodes: [], components: [], meta: undefined }, k, 700 + k), name }));
  return { ...p, glyphs: set === 'latn' ? glyphs.map(g => (g.unicodes[0] > 32 ? { ...g, name: LATIN[g.unicodes[0]] || String.fromCodePoint(g.unicodes[0]) } : g)) : glyphs };
};
/** (text, features, language) → [[glyph id, x advance, y advance, x offset, y offset], …] */
export const shaperOf = (hb, bytes) => {
  const font = new hb.Font(new hb.Face(new hb.Blob(bytes)));
  return (text, features = '', language = '') => {
    const u = new hb.Buffer(); u.addText(text); u.guessSegmentProperties(); if (language) u.setLanguage(language);
    hb.shape(font, u, features ? features.split(',').map(f => hb.Feature.fromString(f)) : undefined); const at = u.getGlyphPositions();
    return u.getGlyphInfos().map((g, i) => [g.codepoint, at[i].xAdvance, at[i].yAdvance, at[i].xOffset, at[i].yOffset]);
  };
};
