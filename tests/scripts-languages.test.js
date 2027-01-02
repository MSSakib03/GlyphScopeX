// The languages that CLDR's package leaves out (Saraiki, Balochi, Jawi, Khowar, Ajami, the languages of Russia, Africa,
// the Americas and the Pacific): each row is as the others are, and says where its letters were read.
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import DATA from '../src/data/languages.json';
import { LANGUAGES, languageCoverage, targetSet } from '../src/studio/glyphSets.js';

const MORE = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'tools', 'languages-more.json'), 'utf8'));
const lacks = (code, text) => { const has = new Set(targetSet(`lang:${code}`).cps); return [...new Set(text)].filter(c => c.trim() && !has.has(c.codePointAt(0))).join(''); };
const font = (cps) => ({ glyphs: cps.map(cp => ({ name: `g${cp}`, unicodes: [cp], contours: [[{ x: 0, y: 0, on: true }]], components: [] })) });

describe('languages beyond CLDR’s package', () => {
  it('each has its source, and stands in the data as it was read', () => {
    expect(Object.keys(MORE).length).toBeGreaterThan(190);
    Object.entries(MORE).forEach(([code, { source, row }]) => { expect([code, source.length > 10]).toEqual([code, true]); expect([code, DATA[code]]).toEqual([code, row]); });
  });
  it('each row is made like the others', () => {
    Object.entries(MORE).forEach(([code, { row }]) => {
      expect([code, row.length, row.every(x => typeof x === 'string')]).toEqual([code, 6, true]); expect([code, row[4] !== '']).toEqual([code, true]);
      const wrong = [...row[0] + row[1] + row[2]].filter(c => /[\p{Cn}\p{Co}\p{Cf}\s]/u.test(c)); expect([code, wrong]).toEqual([code, []]);
      expect([code, [...row[0]].filter(c => row[1].includes(c))]).toEqual([code, []]); expect([code, new Set(row[0]).size]).toEqual([code, [...row[0]].length]);
      const l = LANGUAGES.find(x => x.code === code); expect([code, /^(Zyyy|Zinh|Zzzz)$/.test(l.script)]).toEqual([code, false]);
      if (code.endsWith('-Arab')) expect([code, l.script]).toEqual([code, 'Arab']); if (code.endsWith('-Cyrl')) expect([code, l.script]).toEqual([code, 'Cyrl']);
    });
  });
  it('the letters that tell a language from its neighbours are in its set', () => {
    const telling = {
      'pa-Arab': 'ݨࣇںٹڈڑ۴', skr: 'ٻڄݙڳݨ', bal: 'ۆێٹڈڑ', bgn: 'ۆێ', khw: 'ݮݯݰݱځڅ', trw: 'ݲݜڙڇ', gju: 'ݩڵ', bft: 'ݜڗڃݨ', scl: 'ݜڙڇڅ', 'ms-Arab': 'چڠڤݢڽۏ', 'ha-Arab': 'ݑڟݣࣃࣄ', 'wo-Arab': 'ݒݖݧݝ', 'kr-Arab': 'ݖ', 'ff-Arab': 'ࢠݧ', 'rhg-Arab': 'ࢪࢫࢬ', 'ku-Arab': 'ڕڵێۆە', sd: '۴۶۷⹁⁏',
      ab: 'ӷқҟҩҵҽҿԥҳџ', udm: 'ӝӟӥӧӵӜӞӤӦӴ', kjh: 'ғіңӌӧӱ', xal: 'әҗңөүһ', kv: 'іӧ', mrj: 'ӓӧӱӹ', rue: 'ґєії', 'tk-Cyrl': 'җңөү', csb: 'ãëòôù', ve: 'ḓḽṋṱṅ', nv: 'ąįǫł', gn: 'ãẽĩũỹʼ', sms: 'ʒǯǥǧǩ', kbp: 'ɖɛɣɩŋɔʋ', yap: 'äëö', new: 'अआऋङञ।०९',
    };
    expect(Object.entries(telling).map(([code, text]) => [code, lacks(code, text)]).filter(([, l]) => l)).toEqual([]);
  });
  it('a font with the set of one of them writes it, and one without its own letter does not', () => {
    const writes = (code, cps) => languageCoverage(font(cps)).supported.some(l => l.code === code);
    ['skr', 'ms-Arab', 'udm', 'nv', 'new'].forEach((code) => expect([code, writes(code, targetSet(`lang:${code}`).cps)]).toEqual([code, true]));
    expect(writes('pa-Arab', targetSet('lang:pa-Arab').cps.filter(cp => cp !== 0x768))).toBe(false); expect(writes('pa-Arab', targetSet('lang:ur').cps)).toBe(false);
  });
});
