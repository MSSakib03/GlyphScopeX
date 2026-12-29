// The characters a font for a language gets: whole words of it must come out without boxes.
import { describe, expect, it } from 'vitest';
import { LANGUAGES, targetSet, languageCoverage, largerSet } from '../src/studio/glyphSets.js';
import { SCRIPT_BY_ID, scriptOf } from '../src/fontlab/engine/scripts.js';
import DATA from '../src/data/languages.json';
import { additionsFor } from '../tools/language-additions.mjs';

const lacks = (code, text, set = 'lang') => { const has = new Set(targetSet(`${set}:${code}`).cps); return [...new Set(text)].filter(ch => ch.trim() && !has.has(ch.codePointAt(0)) && !/\p{Cf}/u.test(ch)).join(''); };
const drawn = (cps) => ({ glyphs: cps.map(cp => ({ name: `g${cp}`, unicodes: [cp], contours: [[{ x: 0, y: 0, on: true }]], components: [] })) });

describe('language sets', () => {
  it('can write everyday words', () => {
    const words = {
      ml: 'മലയാളം കൊ അവൻ ഞാൻ അവൾ ദുഃഖം ൠ'.replace(' ൠ', ''), bo: 'བོད་ཡིག། བཀྲ་ཤིས་ ཱི', dz: 'ཨར་ཇེན་ཊི་ན ཀམ་བྷོ་ཌི་ཡ', yi: 'אַפֿגהאַניסטאַן דײַטש פּאָליש שׂ תּ', ug: 'ئەھۋال ئه', so: 'Soomaaliya Muqdisho', km: 'ព័ត៌មាន ធម៌ ផ្សេងៗ ក៏ ១២៣ ៛',
      th: 'ฎ ฤ ๑๒๓ ฿', lo: 'ລາວ ໑໒໓ ₭', gu: '૧૨૩ ₹', mai: 'मैथिली १२३ ँ बृहस्पति', ur: 'زکوٰۃ جمعۃ', ps: 'ۀ ے', mr: 'नेदरलँड', br: 'Arcʼhantina', bem: 'Ichi Hindu', agq: 'Baŋgɨ̀làdɛ̂'.normalize('NFC'), vi: 'www Zalo Facebook ₫', pl: 'Quebec X-Max €'.replace('€', ''), tr: '₺ Wi-Fi', en: '$5=a_b <me@x.org> £ €', bn: '৳ ৫০ ₹', ky: 'Франция Вьетнам', he: '₪ a@b'.replace(/[ab]/g, ''),
    };
    expect(Object.entries(words).map(([code, text]) => [code, lacks(code, text)]).filter(([, l]) => l)).toEqual([]);
  });
  it('has the vowel signs of every script that hangs them on letters, and both halves of the divided ones', () => {
    LANGUAGES.filter(l => ['indic', 'use'].includes(SCRIPT_BY_ID[l.script]?.model) && !['Olck', 'Cakm', 'Tfng', 'Vaii'].includes(l.script)).forEach((l) => {
      const cps = targetSet(`lang:${l.code}`).cps; const signs = cps.filter(cp => scriptOf(cp) === l.script && /\p{M}/u.test(String.fromCodePoint(cp)));
      expect([l.code, signs.length > 4]).toEqual([l.code, true]);
      cps.forEach(cp => /\p{M}/u.test(String.fromCodePoint(cp)) && expect([l.code, lacks(l.code, String.fromCodePoint(cp).normalize('NFD'))]).toEqual([l.code, '']));
    });
    ['as', 'mni', 'ta', 'or'].forEach(c => expect(targetSet(`lang:${c}`).cps).toContain({ as: 0x9D7, mni: 0x9D7, ta: 0xBD7, or: 0xB57 }[c]));
  });
  it('has a to z for Latin languages, their vowels in the strict list, and the signs of a keyboard everywhere', () => {
    LANGUAGES.forEach((l) => {
      expect([l.code, lacks(l.code, '!"#$%&\'()*+,-./0123456789:;<=>?@[\\]^_`{|}~')]).toEqual([l.code, '']);
      if (l.script === 'Latn') { expect([l.code, lacks(l.code, 'abcdefghijklmnopqrstuvwxyzABCXYZ')]).toEqual([l.code, '']); expect([l.code, /a/.test(DATA[l.code][0]) && /[ei]/.test(DATA[l.code][0]) && /[ou]/.test(DATA[l.code][0])]).toEqual([l.code, true]); }
    });
  });
  it('keeps what the build adds to the lists of CLDR in languages.json', () => {
    Object.entries(DATA).forEach(([code, row]) => { const { letters, signs, seqs } = additionsFor(code); expect([code, letters.filter(c => !row[0].includes(c)), signs.filter(c => !row[2].includes(c)), seqs.filter(s => !row[3].split(' ').includes(s))]).toEqual([code, [], [], []]); });
  });
  it('offers Amharic, Malayalam and Sinhala the digits of their own script, beside those of daily use', () => {
    for (const [code, digits] of [['am', '፩፪፫፬፭፮፯፰፱፲፳፴፵፶፷፸፹፺፻፼'], ['ml', '൦൧൨൩൪൫൬൭൮൯'], ['si', '෦෧෨෩෪෫෬෭෮෯']]) {
      const plain = targetSet(`lang:${code}`).cps; const all = targetSet(`lang+:${code}`).cps; const own = [...digits].map(c => c.codePointAt(0));
      expect([code, plain.filter(cp => own.includes(cp))]).toEqual([code, []]); expect([code, own.filter(cp => !all.includes(cp))]).toEqual([code, []]); expect(largerSet(`lang:${code}`).words, code).toContain(`${own.length} digits of its own`);
    }
  });
  it('offers the less common letters, and counts the strict ones only', () => {
    expect(largerSet('lang:he').more).toBeGreaterThan(14); expect(lacks('he', 'שָׁלוֹם', 'lang+')).toBe(''); expect(lacks('fa', 'کِتاب', 'lang+')).toBe(''); expect(largerSet('script:Hebr')).toBe(null);
    const covers = (code, cps) => languageCoverage(drawn(cps)).supported.some(l => l.code === code);
    expect(covers('pl', targetSet('lang:pl').cps.filter(cp => !'qvxQVX'.includes(String.fromCodePoint(cp))))).toBe(true);
    expect(covers('ru', targetSet('lang:ru').cps.filter(cp => cp !== 0x301))).toBe(true);
    expect(covers('yi', targetSet('lang:yi').cps.filter(cp => cp !== 0x5B7))).toBe(false);
    expect(covers('ml', targetSet('lang:ml').cps.filter(cp => cp !== 0xD3E))).toBe(false);
  });
});
