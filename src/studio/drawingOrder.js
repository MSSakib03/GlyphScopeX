// Letters in small groups, in the order type designers draw them: a few key letters set the look,
// then letters that share their parts. Each group goes through the whole round (draw, space, read)
// before the next, so mistakes show early.

import { BY_TYPE, MORE_ORDER } from './typeOrder';
import { handsOf, typeScript } from '../fontlab/engine/fontTypes';
import { SCRIPT_BY_ID, scriptOf, mainScriptOf } from '../fontlab/engine/scripts';
import { hasDrawing, needsDrawing } from '../fontlab/engine/drawn';
import { keptWhile } from '../fontlab/engine/keep';
import { controlLetters, signOf } from '../fontlab/engine/scriptProfiles';
import { charName } from '../editor/charNames';

const cps = (...list) => String.fromCodePoint(...list);
// what follows a script's key letters (those are in its profile: scriptProfiles.js)
const KEY_TITLE = { Hira: 'Key kana', Kana: 'Key kana', Hang: 'Key jamo', Hani: 'Key characters' };
const ORDER = {
  Latn: [
    ['Arches and stems', 'hmuil'], ['Round with a stem', 'bdpqa'], ['Round and open', 'ceg'], ['Short strokes', 'rtfj'], ['Diagonals and s', 'vwyxzks'],
    ['Straight capitals', 'IELFT'], ['Round capitals', 'CGQDUJ'], ['Capitals with bowls', 'BPRS'], ['Diagonal capitals', 'AVWXYZNMK'], ['Figures', '0123456789'], ['Punctuation', '.,:;!?\'"-()'],
  ],
  Beng: [
    ['Shapes like ব', 'রধঝঋ'], ['Shapes like ত', 'অআওঔভ'], ['Loops and bars', 'মসলণশগপজ'], ['Triangles with a stem', `যষঘখথফ${cps(0x9BC, 0x9DF)}`],
    ['Shapes like ড', `ডঙউঊটঠঢ${cps(0x9DC, 0x9DD)}`], ['Shapes like চ', 'চছদহইঈ'], ['The rest of the letters', 'এঐঞৎ'],
    ['Vowel signs', cps(0x9BF, 0x9C0, 0x9C1, 0x9C2, 0x9C3, 0x9C7, 0x9C8, 0x9CB, 0x9CC, 0x9CD)], ['Signs', cps(0x982, 0x983, 0x981, 0x964)], ['Figures', '০১২৩৪৫৬৭৮৯'],
  ],
  Deva: [
    ['Shapes like व', 'बरखसग'], ['Loops and bars', 'मभझपषफयथधघ'], ['Curves with a stem', 'चजलशह'], ['Without a stem', 'टठढदडङछ'],
    ['Vowels', 'अआओऔइईउऊ'], ['The rest of the letters', 'एऐञणऋ'], ['Vowel signs', cps(0x93F, 0x940, 0x941, 0x942, 0x943, 0x947, 0x948, 0x94B, 0x94C, 0x94D)], ['Signs', cps(0x902, 0x903, 0x901, 0x93C, 0x964)], ['Figures', '०१२३४५६७८९'],
  ],
  Arab: [
    ['Shapes like ب', 'تثپيىئ'], ['Shapes like ح', 'حجخچ'], ['Small curves', 'دذرزژوؤ'], ['Teeth and loops', 'سشصضطظ'], ['Eyes and rings', 'عغفقمة'], ['Tall letters', 'كلأإآکگءی'], ['Figures', '٠١٢٣٤٥٦٧٨٩'],
  ],
  Cyrl: [
    ['Stems', 'пишцщгт'], ['Round', 'сеэюфба'], ['Bowls', 'вьъыяр'], ['Diagonals', 'лдмкхужзчй'], ['Straight capitals', 'ПИШЦЩГТЕЙ'], ['Round capitals', 'СЭЮФБВЬЪЫЯРЗ'], ['Diagonal capitals', 'АЛДМКХУЖЧ'],
  ],
  Grek: [['Round', 'αεσρφθωςδβ'], ['Stems', 'ιηυμπτκλ'], ['The rest', 'γζξχψ'], ['Straight capitals', 'ΕΙΓΠΤΝΜΚ'], ['Round capitals', 'ΘΦΩΒΡΨ'], ['Diagonal capitals', 'ΑΔΛΧΥΖΞΣ']],
  Hebr: [['Shapes like ר', 'רדךוזיח'], ['Shapes like כ', 'כבפםתק'], ['Diagonals', 'עשצץל'], ['The rest', 'גטמןף']],
  Armn: [['Stems and arches', 'ուրիխղըլմպտս'], ['With a bar or tail', 'գդեէթժզքֆջճչ'], ['The rest', 'բկվցփօձյծռ']],
  Geor: [['Round', 'აბგდევზ'], ['Stems', 'რსტუფქღყ'], ['Loops and hooks', 'კლმპჟშჩც'], ['The rest', 'ძწჭხჯჰ']],
  Ethi: [['Stems', 'ሰተነከደ'], ['Round', 'ወዐፀሠ'], ['With an arm', 'ረፈገየቀ'], ['The rest', 'ሐኀአዘጠጰጸጨፐ'], ['Second to seventh forms of ለ', 'ሉሊላሌልሎ'], ['Second to seventh forms of በ', 'ቡቢባቤብቦ']],
  Guru: [['With a stem', 'ਪਮਥਧਘਖ'], ['Round', 'ਤਕਦਟਠਡਢਣ'], ['The rest', 'ਚਛਜਝਬਭਫਲਵਹਯੜੳਅੲ']],
  Gujr: [['With a stem', 'સખઘષણધથય'], ['Round', 'તબવલળ'], ['Curves', 'કફડઠટઢદહ'], ['The rest', 'મભચછજઝશઅઆઇઈઉઊએઓ']],
  Orya: [['Round top', 'ତଡଢଚରଜ'], ['With a stem', 'ଯସଷମଧଥଘ'], ['The rest', 'କଖଛଝଟଣଦଫବଭଲଳଶହ']],
  Taml: [['Straight', 'மயர'], ['With a loop', 'கசதலளழ'], ['Double loops', 'ஙஞணனற'], ['Vowels', 'அஆஇஈஉஊஎஏஐஒஓ']],
  Telu: [['Round', 'లవసహదధ'], ['With a tick', 'కతమయబభ'], ['The rest', 'చజటడణళశషఖఘ'], ['Vowels', 'అఆఇఈఉఊఎఏఐఒఓఔ']],
  Knda: [['Round', 'ಲವಸಹದಧ'], ['With a tick', 'ಕತಮಯಬಭ'], ['The rest', 'ಚಜಟಡಣಳಶಷಖಘ'], ['Vowels', 'ಅಆಇಈಉಊಎಏಐಒಓಔ']],
  Mlym: [['Arches', 'തരഗശസ'], ['Loops', 'കമയലളഴ'], ['The rest', 'ചജടഡണദധബഭഷഹ'], ['Vowels', 'അആഇഈഉഊഎഏഐഒഓഔ']],
  Sinh: [['Round', 'තහවයම'], ['With a loop', 'කබදලස'], ['The rest', 'චජටඩණධළශෂඛඝථභ'], ['Vowels', 'අආඇඈඉඊඋඌඑඒඔඕ']],
  Thai: [['Shapes like บ', 'ปษยผฝพฟ'], ['Shapes like อ', 'ฮวคศดตฉ'], ['Shapes like ก', 'ถภฤ'], ['Shapes like ข', 'ขฃชซ'], ['Loops below', 'ฎฏฐญณฒฑ'], ['The rest', 'งจทธรลสหฬมฆฌ'], ['Vowels', 'ะาเแโใไ']],
  Laoo: [['Shapes like ບ', 'ປຜຝພຟຍ'], ['Round', 'ວດຕຄສຮ'], ['The rest', 'ຂຈຊທຖງມຢຣລຫ'], ['Vowels', 'ະາເແໂໃໄ']],
  Khmr: [['Two stems', 'គពហកភ'], ['Three stems', 'យលសឃម'], ['Round', 'ចដថងទ'], ['The rest', 'ខឆជឈញឋឌឍណធផរវឡ'], ['Vowels in front', 'េែៃោៅ']],
  Mymr: [['Open rings', 'ဂစခဓဎ'], ['Double rings', 'တကထသဘယလ'], ['With a stem', 'ရနညဉ'], ['The rest', 'ဃဆဇဈဋဌဍဏဖဗမဟဠအ']],
  Tibt: [['With a stem', 'ཀགཏཐཤ'], ['Short stem', 'པཕམལ'], ['The rest', 'ཁངཅཆཇཉཙཚཛཝཞཟའཡརསཧ']],
  Hira: [['Crossing strokes', 'おめぬすむな'], ['Two or three strokes', 'こにたけはほ'], ['One stroke', 'くしつてへそんる'], ['The rest', 'えかきさせちとひふまみもやゆよらりれろわを']],
  Kana: [['Boxes', 'コユヨエ'], ['Diagonals', 'ノメヌスタク'], ['Dots', 'シツソンミ'], ['The rest', 'ウオカキケサセチテナニネハヒフヘホマムモヤラリルレワヲ']],
  Hang: [['Straight consonants', 'ㄱㄴㄷㄹㅂ'], ['Diagonals', 'ㅅㅈㅊㅋㅌㅍㅎ'], ['Vowels', 'ㅑㅓㅕㅛㅜㅠㅡㅣ'], ['Mixed vowels', 'ㅐㅒㅔㅖㅘㅙㅚㅝㅞㅟㅢ'], ['Double consonants', 'ㄲㄸㅃㅆㅉ']],
  Hani: [['Level and upright', '一二三王中'], ['Boxes', '日目田回'], ['Sweeps', '人大木水'], ['Parts at the left', '你他们江河'], ['Dense', '酬鹰量書']],
  Mong: [['Vowels', 'ᠡᠢᠣᠤᠥᠦ'], ['Round', 'ᠪᠬᠭᠫ'], ['The rest', 'ᠰᠱᠲᠳᠴᠵᠶᠷᠸ']],
  Cher: [['Like Latin capitals', 'ᎡᎢᎪᎫᎬᎻᎷᏚᏢᏦ'], ['Round', 'ᎾᏫᎧᎣᏬᏇ']],
};
/** The groups of a script in the order for the type that was chosen: the type's own first, then the usual ones and the rare letters. */
const orderOf = (script, type) => [...(BY_TYPE[`${script}:${type}`] || []), ...(ORDER[script] || []), ...(MORE_ORDER[script] || [])];
/** The letter whose shape a letter shares: the one its group is named after ("Shapes like ব"), or null. */
export const parentOf = (ch) => { const row = (ORDER[scriptOf(ch.codePointAt(0))] || []).find(([title, chars]) => /^Shapes? like \S+$/.test(title) && [...chars].includes(ch)); const parent = row ? row[0].split(' ').pop() : null; return parent && parent !== ch ? parent : null; };
// the kanji of the first school year in Japan, in the order they are taught by shape: few strokes first
const FIRST_KANJI = '一二三四五六七八九十人入力大小上下土千川山口日月目田中火水木本林森金石玉王白百円文字学校先生年早夕名正立休出見左右手足耳女男子犬虫貝花草竹糸車村町天気雨空音赤青';
const SIZE = 8;
// what is left of a script after its named groups, by what it is: a vowel sign is not "more letters"
const REST = ['letter', 'syllable', 'vowel', 'tone', 'mark'];
const REST_TITLE = { vowel: 'Vowel signs', tone: 'Tone marks', mark: 'Signs and marks', syllable: 'Syllables (built from the jamo)' };
const MARKS_TITLE = { Arab: 'Vowel marks', Syrc: 'Vowel marks', Hebr: 'Points', Thaa: 'Vowel marks' };
const LETTERS_TITLE = { Hani: 'More characters', Hira: 'More kana', Kana: 'More kana', Hang: 'More jamo', Ethi: 'More syllable signs' };
const kindOfChar = (cp) => {
  if (cp >= 0xAC00 && cp <= 0xD7A3) return 'syllable';
  if (!/\p{M}/u.test(String.fromCodePoint(cp))) return 'letter';
  const name = charName(cp);
  if ((cp >= 0xE48 && cp <= 0xE4B) || /\btone\b/.test(name)) return 'tone'; // (the Thai tone marks are called "mai ek" and the like)
  return /\bvowel\b|\bsara\b|mai han-akat/.test(name) ? 'vowel' : 'mark';
};
// a font with kana or Hangul begins with those: Chinese characters come after
const BEFORE_HAN = ['Hira', 'Kana', 'Hang', 'Bopo']; const beforeHan = (id) => BEFORE_HAN.includes(id);
// kana beyond the plain ones, by what they are: が and ぱ are voiced (a plain kana with two dots or a ring), ぁ and っ are small
const kanaKind = (cp) => (/[\u3099\u309A]/.test(String.fromCodePoint(cp).normalize('NFD')) ? 'voiced' : /\bsmall\b/.test(charName(cp)) ? 'small' : 'plain');
const KANA_TITLE = { voiced: 'Voiced kana (with dots or a ring)', small: 'Small kana' };
const isDigit = (g) => /^\p{Nd}$/u.test(String.fromCodePoint(g.unicodes[0]));

const letter = (g) => !g.removed && g.unicodes.length && /[\p{L}\p{M}\p{N}]/u.test(String.fromCodePoint(g.unicodes[0]));

/**
 * The font's characters in drawing groups, main script first: the first `most` of them and,
 * once those are drawn in a font with more, the next group with letters left.
 * The list carries `later`: how much comes after it ({ groups, glyphs, toDraw, scripts }), for the page to say so.
 * @returns {{ script, title, part?: [number, number], glyphs: { gid, ch, drawn }[], done: number }[]}
 */
export const drawGroups = (p, most = 40) => groupsOf(p, most, p.design?.settings?.scripts, JSON.stringify(handsOf(p)));
/** The same worked out in pieces, before `drawGroups` is asked. */
export const readyGroups = (p, most = 40) => groupsOf.ahead(p, most, p.design?.settings?.scripts, JSON.stringify(handsOf(p)));
// a letter that came empty in an opened font is not one to draw
const hasDrawnIt = (g, p) => hasDrawing(p, g) || (!!p.opened && !needsDrawing(g, p));
const groupsOf = keptWhile([g => g.unicodes, g => !!g.removed, hasDrawnIt, needsDrawing], function* (p, most, _scripts, types) {
  const typed = types ? JSON.parse(types) : {};
  const byChar = new Map();
  p.glyphs.forEach((g, gid) => { if (!g.removed) g.unicodes.forEach(cp => { if (!byChar.has(cp)) byChar.set(cp, gid); }); });
  yield;
  // the letters with their script, asked once
  const letters = []; const count = new Map();
  for (let gid = 0; gid < p.glyphs.length; gid++) {
    const g = p.glyphs[gid]; if (gid % 64 === 63) yield;
    if (letter(g)) { const script = scriptOf(g.unicodes[0]); letters.push({ gid, script, digit: isDigit(g) }); if (SCRIPT_BY_ID[script]) count.set(script, (count.get(script) || 0) + 1); }
  }
  const main = mainScriptOf(p);
  const sorted = [...count.keys()].sort((a, b) => (b === main) - (a === main) || count.get(b) - count.get(a));
  const scripts = sorted.includes('Hani') && sorted.some(beforeHan) ? [...BEFORE_HAN.filter(id => sorted.includes(id)), ...sorted.filter(id => !beforeHan(id))] : sorted;
  const japanese = count.has('Hira') || count.has('Kana');
  const used = new Set(); const out = [];
  const add = (script, title, gids) => {
    const glyphs = [...new Set(gids)].filter(gid => gid !== undefined && !used.has(gid)).map((gid) => { used.add(gid); const g = p.glyphs[gid]; return { gid, ch: String.fromCodePoint(g.unicodes[0]), drawn: hasDrawnIt(g, p) }; });
    if (glyphs.length) out.push({ script, title, glyphs, done: glyphs.filter(x => x.drawn).length });
  };
  const figures = (script, gids) => { const ten = gids.filter(gid => isDigit(p.glyphs[gid])); for (let i = 0; i < ten.length; i += 10) add(script, 'Figures', ten.slice(i, i + 10)); };
  for (const script of scripts) {
    yield;
    // (the sign conjuncts are typed with is among the first: without it none of them forms)
    const table = [[KEY_TITLE[script] || 'Key letters', `${controlLetters(script, typed[typeScript(script)]).join('')}${signOf(script)?.char || ''}`], ...orderOf(script, typed[typeScript(script)]), ...(script === 'Hani' && japanese ? Array.from({ length: Math.ceil([...FIRST_KANJI].length / SIZE) }, (_, i) => ['Kanji of the first school year', [...FIRST_KANJI].slice(i * SIZE, i * SIZE + SIZE).join('')]) : [])];
    table.forEach(([title, chars]) => add(script, title, [...chars].map(ch => byChar.get(ch.codePointAt(0)))));
    const mine = letters.filter(x => x.script === script && !used.has(x.gid)); const left = mine.map(x => x.gid);
    const kinds = new Map(REST.map(kind => [kind, []])); let n = 0;
    for (const x of mine) { if (++n % 64 === 0) yield; if (!x.digit) kinds.get(kindOfChar(p.glyphs[x.gid].unicodes[0])).push(x.gid); }
    const kana = script === 'Hira' || script === 'Kana';
    for (const kind of REST) {
      const of = kinds.get(kind);
      const title = (kind === 'mark' && MARKS_TITLE[script]) || REST_TITLE[kind] || LETTERS_TITLE[script] || 'More letters';
      const sets = kana && kind === 'letter' ? ['voiced', 'small', 'plain'].map(k => [KANA_TITLE[k] || title, of.filter(gid => kanaKind(p.glyphs[gid].unicodes[0]) === k)]) : [[title, of]];
      for (const [name, gids] of sets) for (let i = 0; i < gids.length; i += SIZE) { add(script, name, gids.slice(i, i + SIZE)); if (i % 128 === 0) yield; }
    }
    figures(script, left);
  }
  figures(main, letters.filter(x => !used.has(x.gid) && !SCRIPT_BY_ID[x.script]).map(x => x.gid));
  yield;
  // punctuation, symbols and the like that still wait for a drawing
  const signs = p.glyphs.map((g, gid) => gid).filter(gid => gid > 0 && !used.has(gid) && p.glyphs[gid].unicodes.length && needsDrawing(p.glyphs[gid], p));
  // the script's own signs (৳) apart from those every script uses: a full stop is no Bangla letter, and is not listed as one
  const ownSigns = main === 'Latn' ? [] : signs.filter(gid => scriptOf(p.glyphs[gid].unicodes[0]) === main); add(main, 'More signs', ownSigns);
  add(main, 'Signs and punctuation', signs); // one group: they share little, and eight at a time made the same name six times over
  if (out.length && out[out.length - 1].title === 'Signs and punctuation') out[out.length - 1].shared = true;
  // two groups of figures: the script's own are called by its name ("Tamil figures"), 0 to 9 stay "Figures"
  const figureGroups = out.filter(q => q.title === 'Figures');
  if (figureGroups.length > 1) figureGroups.forEach((q) => { const s = scriptOf(q.glyphs[0].ch.codePointAt(0)); if (!/^[0-9]/.test(q.glyphs[0].ch) && SCRIPT_BY_ID[s]) q.title = `${SCRIPT_BY_ID[s].name} figures`; });
  // a name that still comes more than once says which of them it is: `part` = [2, 6] is shown as "2 of 6"
  const same = new Map(); out.forEach((q) => { const k = `${q.script} ${q.title}`; same.set(k, [...(same.get(k) || []), q]); });
  same.forEach((list) => { if (list.length > 1) list.forEach((q, i) => { q.part = [i + 1, list.length]; }); });
  const first = out.slice(0, most); const left = (q) => q.done < q.glyphs.length;
  const shown = first.some(left) ? first : [...first, ...out.slice(most).filter(left).slice(0, 1)];
  // what the list leaves out is said, never passed over: a Japanese font lists 40 groups of its 300
  const later = out.filter(q => !shown.includes(q));
  shown.later = { groups: later.length, glyphs: later.reduce((n, q) => n + q.glyphs.length, 0), toDraw: later.reduce((n, q) => n + q.glyphs.length - q.done, 0), scripts: [...new Set(later.map(q => q.script))] };
  return shown;
});

/** The next letter to draw after `gid`: the rest of its group first, then the first unfinished group. */
/** A group's name as it is shown: "More kana · 2 of 6" where several groups share a name. */
export const groupTitle = (q) => (q.part ? `${q.title} · ${q.part[0]} of ${q.part[1]}` : q.title);
/** What to call the things a font of these scripts is made of: Chinese characters are not letters. */
export const unitWord = (scripts = []) => (scripts.length && scripts.every(s => s === 'Hani' || s === 'Hira' || s === 'Kana' || s === 'Hang' || s === 'Bopo') ? 'characters' : 'letters');
/**
 * The line under the list of groups about what it does not show, or null when it shows everything.
 * @returns {string|null}
 */
export const laterNote = (groups) => {
  const l = groups?.later; if (!l || !l.groups) return null;
  const what = unitWord(l.scripts); const n = l.glyphs.toLocaleString('en-GB');
  return `${n} more ${what} in ${l.groups.toLocaleString('en-GB')} more ${l.groups === 1 ? 'group' : 'groups'} come after these${l.toDraw < l.glyphs ? ` (${(l.glyphs - l.toDraw).toLocaleString('en-GB')} of them drawn)` : ''}. The list shows the first ${groups.length} groups; when these are drawn, the next group takes its place at the end. Every one of them is in “All glyphs” at any time.`;
};

export const nextToDraw = (groups, gid = null) => {
  const own = groups.find(q => q.glyphs.some(x => x.gid === gid));
  const at = own ? own.glyphs.findIndex(x => x.gid === gid) : -1;
  const inOwn = own && [...own.glyphs.slice(at + 1), ...own.glyphs.slice(0, at)].find(x => !x.drawn);
  return inOwn || groups.flatMap(q => q.glyphs).find(x => !x.drawn && x.gid !== gid) || null;
};
