// Chinese, Japanese and Korean in steps (W2): a first set one can finish, then the sets a publisher would ask for. The large ones are
// not kept here: they are read out of the browser's own decoders of the old national encodings, so they cost nothing.

const uniq = (s) => [...new Set([...s].filter(c => c.trim()))].map(c => c.codePointAt(0));
// a hundred characters that hold the strokes and the commonest parts, simple ones first
const FIRST = '永国口十一二三四五六七八九百上下大小人入天土王玉中日月目田白山川水火木本林禾米竹石金刀力又子女儿父母生手足耳心见言走车马鸟鱼虫衣食门雨风云电东西南北左右前后高长多少方正文字书学好明早晚春夏秋冬他你我们是的不在有来去出家';
const FIRST_T = '永國口十一二三四五六七八九百上下大小人入天土王玉中日月目田白山川水火木本林禾米竹石金刀力又子女兒父母生手足耳心見言走車馬鳥魚蟲衣食門雨風雲電東西南北左右前後高長多少方正文字書學好明早晚春夏秋冬他你我們是的不在有來去出家';
const SCHOOL = '一二三四五六七八九十人入力大小上下土千川山口日月目田中火水木本林森金石玉王白百円文字学校先生年早夕名正立休出見左右手足耳女男子犬虫貝花草竹糸車村町天気雨空音赤青';
const span = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const KANA = [...span(0x3041, 0x3094), ...span(0x30A1, 0x30FC), 0x3001, 0x3002, 0x300C, 0x300D, 0x30FB]; const JAMO = span(0x3131, 0x3163); const CJK_SIGNS = uniq('，。、；：？！“”‘’（）《》「」『』—…・〇'); const PLAIN = [0x20, ...span(0x21, 0x7E)];
/** The characters of rows of a two-byte encoding, in its own order. */
const rows = (encoding, from, to, cells) => { const d = new TextDecoder(encoding); const out = []; for (let a = from; a <= to; a++) cells.forEach((b) => { const s = d.decode(new Uint8Array([a, b])); const cp = s.codePointAt(0); if ([...s].length === 1 && cp !== 0xFFFD && cp > 0x7F && !(cp >= 0xE000 && cp < 0xF900)) out.push(cp); }); return out; };
const HIGH = span(0xA1, 0xFE);
/** The steps of a language, smallest first: { id, name, n, about, make }. `n`: how many letters are to be drawn. */
export const STEPS = {
  zh: [{ id: 'first', name: 'First 100', about: 'chosen for their strokes and parts', make: () => uniq(FIRST).slice(0, 100) }, { id: 'gb1', name: '3,755', about: 'enough for most texts (GB 2312, level 1)', make: () => rows('gb2312', 0xB0, 0xD7, HIGH) }, { id: 'gb2', name: '6,763', about: 'names and rarer words too (GB 2312)', make: () => rows('gb2312', 0xB0, 0xF7, HIGH) }],
  'zh-Hant': [{ id: 'first', name: 'First 100', about: 'chosen for their strokes and parts', make: () => uniq(FIRST_T).slice(0, 100) }, { id: 'big5', name: '5,401', about: 'everyday characters (Big5, level 1)', make: () => rows('big5', 0xA4, 0xC6, [...span(0x40, 0x7E), ...HIGH]).filter(cp => cp >= 0x4E00 && cp <= 0x9FFF) }],
  ja: [{ id: 'kana', name: 'Kana only', about: 'hiragana, katakana and their signs', make: () => [] }, { id: 'school1', name: 'Kana and 80 kanji', about: 'the first school year', make: () => uniq(SCHOOL) }, { id: 'jis1', name: '2,965 kanji', about: 'enough for most texts (JIS level 1)', make: () => rows('euc-jp', 0xB0, 0xCF, HIGH) }],
  ko: [{ id: 'jamo', name: '51 jamo', about: 'the syllables are built from them', make: () => [] }, { id: 'ks', name: '2,350 syllables', about: 'everyday Korean (KS X 1001)', make: () => rows('euc-kr', 0xB0, 0xC8, HIGH) }, { id: 'all', name: 'All 11,172 syllables', about: 'every one there is', make: () => span(0xAC00, 0xD7A3) }],
};
STEPS['zh-Hant-HK'] = STEPS['zh-Hant'];
const always = { zh: CJK_SIGNS, 'zh-Hant': CJK_SIGNS, 'zh-Hant-HK': CJK_SIGNS, ja: [...KANA, ...CJK_SIGNS], ko: JAMO };
/** A step as a character set of glyphSets.js, by its id ('step:zh:first'), or null. */
export const stepSet = (id) => {
  const m = /^step:([^:]+):(\w+)$/.exec(id || ''); const s = m && STEPS[m[1]]?.find(x => x.id === m[2]); if (!s) return null;
  const cps = [...new Set([...PLAIN, ...always[m[1]], ...s.make()])].sort((a, b) => a - b); return { id, label: `${{ zh: 'Chinese, simplified', 'zh-Hant': 'Chinese, traditional', 'zh-Hant-HK': 'Chinese, Hong Kong', ja: 'Japanese', ko: 'Korean' }[m[1]]}: ${s.name}`, script: m[1] === 'ja' ? 'Kana' : m[1] === 'ko' ? 'Hang' : 'Hani', lang: m[1], cps };
};
/** The next larger step, as an id, or null. */
export const nextStep = (id) => { const m = /^step:([^:]+):(\w+)$/.exec(id || ''); const l = m && STEPS[m[1]]; const i = l ? l.findIndex(x => x.id === m[2]) : -1; return i >= 0 && l[i + 1] ? `step:${m[1]}:${l[i + 1].id}` : null; };
/** The step a language begins with. */
export const firstStep = (lang) => (STEPS[lang] ? `step:${lang}:${lang === 'ja' ? 'school1' : STEPS[lang][0].id}` : null);
