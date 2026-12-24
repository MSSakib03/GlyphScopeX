// Letters in small groups, in the order type designers draw them: a few key letters set the look,
// then letters that share their parts. Each group goes through the whole round (draw, space, read)
// before the next, so mistakes show early.

import { SCRIPT_BY_ID, scriptOf, mainScriptOf } from '../fontlab/engine/scripts';
import { hasDrawing, needsDrawing } from '../fontlab/engine/drawn';
import { keptWhile } from '../fontlab/engine/keep';

const cps = (...list) => String.fromCodePoint(...list);
const ORDER = {
  Latn: [
    ['Key letters', 'noHO'], ['Arches and stems', 'hmuil'], ['Round with a stem', 'bdpqa'], ['Round and open', 'ceg'], ['Short strokes', 'rtfj'], ['Diagonals and s', 'vwyxzks'],
    ['Straight capitals', 'IELFT'], ['Round capitals', 'CGQDUJ'], ['Capitals with bowls', 'BPRS'], ['Diagonal capitals', 'AVWXYZNMK'], ['Figures', '0123456789'], ['Punctuation', '.,:;!?\'"-()'],
  ],
  Beng: [
    ['Key letters', `বকতন${cps(0x9BE)}`], ['Shapes like ব', 'রধঝঋ'], ['Shapes like ত', 'অআওঔভ'], ['Loops and bars', 'মসলণশগপজ'], ['Triangles with a stem', `যষঘখথফ${cps(0x9BC, 0x9DF)}`],
    ['Shapes like ড', `ডঙউঊটঠঢ${cps(0x9DC, 0x9DD)}`], ['Shapes like চ', 'চছদহইঈ'], ['The rest of the letters', 'এঐঞৎ'],
    ['Vowel signs', cps(0x9BF, 0x9C0, 0x9C1, 0x9C2, 0x9C3, 0x9C7, 0x9C8, 0x9CB, 0x9CC, 0x9CD)], ['Signs', cps(0x982, 0x983, 0x981, 0x964)], ['Figures', '০১২৩৪৫৬৭৮৯'],
  ],
  Deva: [
    ['Key letters', `नवकत${cps(0x93E)}`], ['Shapes like व', 'बरखसग'], ['Loops and bars', 'मभझपषफयथधघ'], ['Curves with a stem', 'चजलशह'], ['Without a stem', 'टठढदडङछ'],
    ['Vowels', 'अआओऔइईउऊ'], ['The rest of the letters', 'एऐञणऋ'], ['Vowel signs', cps(0x93F, 0x940, 0x941, 0x942, 0x943, 0x947, 0x948, 0x94B, 0x94C, 0x94D)], ['Signs', cps(0x902, 0x903, 0x901, 0x93C, 0x964)], ['Figures', '०१२३४५६७८९'],
  ],
  Arab: [
    ['Key letters', 'ابهن'], ['Shapes like ب', 'تثپيىئ'], ['Shapes like ح', 'حجخچ'], ['Small curves', 'دذرزژوؤ'], ['Teeth and loops', 'سشصضطظ'], ['Eyes and rings', 'عغفقمة'], ['Tall letters', 'كلأإآکگءی'], ['Figures', '٠١٢٣٤٥٦٧٨٩'],
  ],
  Cyrl: [
    ['Key letters', 'ноНО'], ['Stems', 'пишцщгт'], ['Round', 'сеэюфба'], ['Bowls', 'вьъыяр'], ['Diagonals', 'лдмкхужзчй'], ['Straight capitals', 'ПИШЦЩГТЕЙ'], ['Round capitals', 'СЭЮФБВЬЪЫЯРЗ'], ['Diagonal capitals', 'АЛДМКХУЖЧ'],
  ],
  Grek: [['Key letters', 'νοΗΟ'], ['Round', 'αεσρφθωςδβ'], ['Stems', 'ιηυμπτκλ'], ['The rest', 'γζξχψ'], ['Straight capitals', 'ΕΙΓΠΤΝΜΚ'], ['Round capitals', 'ΘΦΩΒΡΨ'], ['Diagonal capitals', 'ΑΔΛΧΥΖΞΣ']],
  Hebr: [['Key letters', 'הסנא'], ['Shapes like ר', 'רדךוזיח'], ['Shapes like כ', 'כבפםתק'], ['Diagonals', 'עשצץל'], ['The rest', 'גטמןף']],
  Armn: [['Key letters', 'նոհա'], ['Stems and arches', 'ուրիխղըլմպտս'], ['With a bar or tail', 'գդեէթժզքֆջճչ'], ['The rest', 'բկվցփօձյծռ']],
  Geor: [['Key letters', 'ნოთი'], ['Round', 'აბგდევზ'], ['Stems', 'რსტუფქღყ'], ['Loops and hooks', 'კლმპჟშჩც'], ['The rest', 'ძწჭხჯჰ']],
  Ethi: [['Key letters', 'ለሀበመ'], ['Stems', 'ሰተነከደ'], ['Round', 'ወዐፀሠ'], ['With an arm', 'ረፈገየቀ'], ['The rest', 'ሐኀአዘጠጰጸጨፐ'], ['Second to seventh forms of ለ', 'ሉሊላሌልሎ'], ['Second to seventh forms of በ', 'ቡቢባቤብቦ']],
  Guru: [['Key letters', 'ਨਗਰਸ'], ['With a stem', 'ਪਮਥਧਘਖ'], ['Round', 'ਤਕਦਟਠਡਢਣ'], ['The rest', 'ਚਛਜਝਬਭਫਲਵਹਯੜੳਅੲ']],
  Gujr: [['Key letters', 'નગરપ'], ['With a stem', 'સખઘષણધથય'], ['Round', 'તબવલળ'], ['Curves', 'કફડઠટઢદહ'], ['The rest', 'મભચછજઝશઅઆઇઈઉઊએઓ']],
  Orya: [['Key letters', 'ନଗପଠ'], ['Round top', 'ତଡଢଚରଜ'], ['With a stem', 'ଯସଷମଧଥଘ'], ['The rest', 'କଖଛଝଟଣଦଫବଭଲଳଶହ']],
  Taml: [['Key letters', 'நபடவ'], ['Straight', 'மயர'], ['With a loop', 'கசதலளழ'], ['Double loops', 'ஙஞணனற'], ['Vowels', 'அஆஇஈஉஊஎஏஐஒஓ']],
  Telu: [['Key letters', 'నపరగ'], ['Round', 'లవసహదధ'], ['With a tick', 'కతమయబభ'], ['The rest', 'చజటడణళశషఖఘ'], ['Vowels', 'అఆఇఈఉఊఎఏఐఒఓఔ']],
  Knda: [['Key letters', 'ನಪರಗ'], ['Round', 'ಲವಸಹದಧ'], ['With a tick', 'ಕತಮಯಬಭ'], ['The rest', 'ಚಜಟಡಣಳಶಷಖಘ'], ['Vowels', 'ಅಆಇಈಉಊಎಏಐಒಓಔ']],
  Mlym: [['Key letters', 'നപറവ'], ['Arches', 'തരഗശസ'], ['Loops', 'കമയലളഴ'], ['The rest', 'ചജടഡണദധബഭഷഹ'], ['Vowels', 'അആഇഈഉഊഎഏഐഒഓഔ']],
  Sinh: [['Key letters', 'නපරග'], ['Round', 'තහවයම'], ['With a loop', 'කබදලස'], ['The rest', 'චජටඩණධළශෂඛඝථභ'], ['Vowels', 'අආඇඈඉඊඋඌඑඒඔඕ']],
  Thai: [['Key letters', 'นอบก'], ['Shapes like บ', 'ปษยผฝพฟ'], ['Shapes like อ', 'ฮวคศดตฉ'], ['Shapes like ก', 'ถภฤ'], ['Shapes like ข', 'ขฃชซ'], ['Loops below', 'ฎฏฐญณฒฑ'], ['The rest', 'งจทธรลสหฬมฆฌ'], ['Vowels', 'ะาเแโใไ']],
  Laoo: [['Key letters', 'ນອບກ'], ['Shapes like ບ', 'ປຜຝພຟຍ'], ['Round', 'ວດຕຄສຮ'], ['The rest', 'ຂຈຊທຖງມຢຣລຫ'], ['Vowels', 'ະາເແໂໃໄ']],
  Khmr: [['Key letters', 'នអតប'], ['Two stems', 'គពហកភ'], ['Three stems', 'យលសឃម'], ['Round', 'ចដថងទ'], ['The rest', 'ខឆជឈញឋឌឍណធផរវឡ'], ['Vowels in front', 'េែៃោៅ']],
  Mymr: [['Key letters', 'ဝငပဒ'], ['Open rings', 'ဂစခဓဎ'], ['Double rings', 'တကထသဘယလ'], ['With a stem', 'ရနညဉ'], ['The rest', 'ဃဆဇဈဋဌဍဏဖဗမဟဠအ']],
  Tibt: [['Key letters', 'ནཨདབ'], ['With a stem', 'ཀགཏཐཤ'], ['Short stem', 'པཕམལ'], ['The rest', 'ཁངཅཆཇཉཙཚཛཝཞཟའཡརསཧ']],
  Hira: [['Key kana', 'のあいう'], ['Crossing strokes', 'おめぬすむな'], ['Two or three strokes', 'こにたけはほ'], ['One stroke', 'くしつてへそんる'], ['The rest', 'えかきさせちとひふまみもやゆよらりれろわを']],
  Kana: [['Key kana', 'ロアイト'], ['Boxes', 'コユヨエ'], ['Diagonals', 'ノメヌスタク'], ['Dots', 'シツソンミ'], ['The rest', 'ウオカキケサセチテナニネハヒフヘホマムモヤラリルレワヲ']],
  Hang: [['Key jamo', 'ㅁㅇㅏㅗ'], ['Straight consonants', 'ㄱㄴㄷㄹㅂ'], ['Diagonals', 'ㅅㅈㅊㅋㅌㅍㅎ'], ['Vowels', 'ㅑㅓㅕㅛㅜㅠㅡㅣ'], ['Mixed vowels', 'ㅐㅒㅔㅖㅘㅙㅚㅝㅞㅟㅢ'], ['Double consonants', 'ㄲㄸㅃㅆㅉ']],
  Hani: [['Key characters', '永国口十'], ['Level and upright', '一二三王中'], ['Boxes', '日目田回'], ['Sweeps', '人大木水'], ['Parts at the left', '你他们江河'], ['Dense', '酬鹰量書']],
  Mong: [['Key letters', 'ᠠᠨᠮᠯ'], ['Vowels', 'ᠡᠢᠣᠤᠥᠦ'], ['Round', 'ᠪᠬᠭᠫ'], ['The rest', 'ᠰᠱᠲᠳᠴᠵᠶᠷᠸ']],
  Cher: [['Key letters', 'ᏅᎤᎠᏣ'], ['Like Latin capitals', 'ᎡᎢᎪᎫᎬᎻᎷᏚᏢᏦ'], ['Round', 'ᎾᏫᎧᎣᏬᏇ']],
};
const SIZE = 8;
const isDigit = (g) => /^\p{Nd}$/u.test(String.fromCodePoint(g.unicodes[0]));

const letter = (g) => !g.removed && g.unicodes.length && /[\p{L}\p{M}\p{N}]/u.test(String.fromCodePoint(g.unicodes[0]));

/**
 * The font's characters in drawing groups, main script first: the first `most` of them and,
 * once those are drawn in a font with more, the next group with letters left.
 * @returns {{ script, title, glyphs: { gid, ch, drawn }[], done: number }[]}
 */
export const drawGroups = (p, most = 40) => groupsOf(p, most, p.design?.settings?.scripts);
// a letter that came empty in an opened font is not one to draw
const hasDrawnIt = (g, p) => hasDrawing(p, g) || (!!p.opened && !needsDrawing(g, p));
const groupsOf = keptWhile([g => g.unicodes, g => !!g.removed, hasDrawnIt, needsDrawing], (p, most) => {
  const byChar = new Map();
  p.glyphs.forEach((g, gid) => { if (!g.removed) g.unicodes.forEach(cp => { if (!byChar.has(cp)) byChar.set(cp, gid); }); });
  const count = new Map();
  p.glyphs.forEach(g => { if (letter(g)) { const s = scriptOf(g.unicodes[0]); if (SCRIPT_BY_ID[s]) count.set(s, (count.get(s) || 0) + 1); } });
  const main = mainScriptOf(p);
  const scripts = [...count.keys()].sort((a, b) => (b === main) - (a === main) || count.get(b) - count.get(a));
  const used = new Set(); const out = [];
  const add = (script, title, gids) => {
    const glyphs = [...new Set(gids)].filter(gid => gid !== undefined && !used.has(gid)).map((gid) => { used.add(gid); const g = p.glyphs[gid]; return { gid, ch: String.fromCodePoint(g.unicodes[0]), drawn: hasDrawnIt(g, p) }; });
    if (glyphs.length) out.push({ script, title, glyphs, done: glyphs.filter(x => x.drawn).length });
  };
  const figures = (script, gids) => { const ten = gids.filter(gid => isDigit(p.glyphs[gid])); for (let i = 0; i < ten.length; i += 10) add(script, 'Figures', ten.slice(i, i + 10)); };
  scripts.forEach((script) => {
    const table = ORDER[script] || [['Key letters', (SCRIPT_BY_ID[script].space || []).join('')]];
    table.forEach(([title, chars]) => add(script, title, [...chars].map(ch => byChar.get(ch.codePointAt(0)))));
    const left = p.glyphs.map((g, gid) => gid).filter(gid => letter(p.glyphs[gid]) && !used.has(gid) && scriptOf(p.glyphs[gid].unicodes[0]) === script);
    const rest = left.filter(gid => !isDigit(p.glyphs[gid]));
    for (let i = 0; i < rest.length; i += SIZE) add(script, 'More letters', rest.slice(i, i + SIZE));
    figures(script, left);
  });
  figures(main, p.glyphs.map((g, gid) => gid).filter(gid => letter(p.glyphs[gid]) && !used.has(gid) && !SCRIPT_BY_ID[scriptOf(p.glyphs[gid].unicodes[0])]));
  // punctuation, symbols and the like that still wait for a drawing
  const signs = p.glyphs.map((g, gid) => gid).filter(gid => gid > 0 && !used.has(gid) && p.glyphs[gid].unicodes.length && needsDrawing(p.glyphs[gid], p));
  for (let i = 0; i < signs.length; i += SIZE) add(main, 'Signs and punctuation', signs.slice(i, i + SIZE));
  const first = out.slice(0, most); const left = (q) => q.done < q.glyphs.length;
  return first.some(left) ? first : [...first, ...out.slice(most).filter(left).slice(0, 1)];
});

/** The next letter to draw after `gid`: the rest of its group first, then the first unfinished group. */
export const nextToDraw = (groups, gid = null) => {
  const own = groups.find(q => q.glyphs.some(x => x.gid === gid));
  const at = own ? own.glyphs.findIndex(x => x.gid === gid) : -1;
  const inOwn = own && [...own.glyphs.slice(at + 1), ...own.glyphs.slice(0, at)].find(x => !x.drawn);
  return inOwn || groups.flatMap(q => q.glyphs).find(x => !x.drawn && x.gid !== gid) || null;
};
