// The order of drawing beyond the usual groups of a script (drawingOrder.js): the letters a language adds or that are rare, and what
// a type of design changes. A hand begins with the strokes that join, a face of one width with the letters that are hard to fit,
// a face of capitals with capitals.

/** What the study of the scripts found missing: rarer letters, and the ones a language adds. */
export const MORE_ORDER = {
  Beng: [['Rare letters', 'ঌৠৡঽ']], Deva: [['With a dot below', String.fromCodePoint(0x958, 0x959, 0x95A, 0x95B, 0x95C, 0x95D, 0x95E)], ['Letters of Marathi and Sanskrit', 'ळऌऽॐ'], ['Vowels of loan words', 'ऍऑ']], Grek: [['With an accent', 'άέήίόύώΐΰϊϋ'], ['Capitals with an accent', 'ΆΈΉΊΌΎΏΪΫ']], Armn: [['Joined and late letters', 'ահշև'], ['Capitals with an arch', 'ՈՍՌՐՆՄԱՏ'], ['Capitals with a bar', 'ԵԷԸԳԴՂՊ'], ['Capitals with a tail', 'ՀԻԽԼԲՔ'], ['The other capitals', 'ԶԹԺԾԿՁՃՅՇՉՋՎՑՒՓՕՖ']], Guru: [['Vowels', 'ਆਇਈਉਊਏਐਓਔ'], ['Rare letters', 'ਙਞੴ']], Gujr: [['Rare letters', 'ઋઍઐઑઔઙઞઽૐૠ']],
  Orya: [['Vowels', 'ଅଆଇଈଉଊଋଏଐଓଔ'], ['Rare letters', 'ଙଞଵୟୱ']], Taml: [['Letters for loan words', 'ஜஷஸஹ'], ['Rare letters', 'ஔஃ']], Telu: [['Aspirated and rare letters', 'ఛఝఠఢథఫఱఋఙఞఌౠౡ']], Knda: [['Aspirated and rare letters', 'ಛಝಠಢಥಫಱಋಙಞಌಽೠೡ']], Mlym: [['Final letters', 'ൺൻർൽൾൿ'], ['Aspirated and rare letters', 'ഖഘഛഝഠഢഥഫങഞഋ']], Sinh: [['With a nasal before', 'ඟඬඳඹඦ'], ['Rare letters', 'ඍඓඖඞඡඣඤඥඨඪඵෆ']],
  Thai: [['Rare signs', 'ำๅๆฯฤฦฃฅ']], Laoo: [['Pairs and signs', 'ໜໝຳຽໆຯ']], Khmr: [['Vowels that stand alone', 'ឥឦឧឩឪឫឬឭឮឯឰឱឲឳ'], ['Signs', 'ៗ']], Mymr: [['Vowels that stand alone', 'ဣဤဥဦဧဩဪဿ']], Tibt: [['For Sanskrit', 'ཊཋཌཎཥཪ']],
  Geor: [['Bowls and arches', 'ნოთი'], ['Old letters', 'ჱჲჳჴჵჶჷჸჹჺჽჾჿ'], ['Old letters, capitals', 'ᲱᲲᲳᲴᲵᲶᲷᲸᲹᲺᲽᲾᲿ']],
  Tfng: [['Lines', 'ⵏⵍⵎⵡⵓ'], ['Circles', 'ⵔⴰⴱⵙⵀ'], ['Crosses', 'ⵜⵅⴳⴽⵢ'], ['With a stroke (emphatic)', 'ⵕⵚⵟⴹⵥ'], ['Dots and the rest', 'ⵂⵖⵇⵃⵄⴷⴻⴼⵉⵊⵛⵣⵯ']],
};
const CAPS_FIRST = [['Straight capitals', 'HIELFT'], ['Round capitals', 'OCGQDUJ'], ['Capitals with bowls', 'BPRS'], ['Diagonal capitals', 'AVWXYZNMK'], ['Figures', '0123456789']];
const PEN_HAND = [['Down and up', 'uitwr'], ['Arches', 'mnhpkv'], ['Ovals', 'oacdqge'], ['Loops above and below', 'lbfjyz'], ['The rest', 'sx']];
const ONE_WIDTH = [['Narrow letters made wide', 'iljrtf1'], ['Wide letters made narrow', 'mwMW'], ['The usual widths', 'hubdpqaceg']];
const BROKEN = [['Upright strokes', 'umrtvw'], ['With a broken bowl', 'bdpqhga'], ['Broken curves', 'ceszx'], ['Tall letters', 'lkfjy']];
const EIGHT = [['The eight strokes', '永十人木'], ['Dots and sweeps', '心火水大'], ['Hooks', '小子手月'], ['Turning strokes', '口日五力']];
/** The groups a type puts in front, by "script:type". */
export const BY_TYPE = {
  'Latn:display': CAPS_FIRST, 'Latn:block': CAPS_FIRST, 'Latn:roman': CAPS_FIRST, 'Latn:script': PEN_HAND, 'Latn:hand': PEN_HAND, 'Latn:mono': ONE_WIDTH, 'Latn:typewriter': ONE_WIDTH, 'Latn:pixel': ONE_WIDTH, 'Latn:blackletter': BROKEN, 'Latn:gothic': BROKEN,
  'Cyrl:script': [['Down and up', 'иншщцптг'], ['Ovals', 'оасдбеюф'], ['Loops', 'вуярзэьъы'], ['The rest', 'лмкжхч']], 'Cyrl:block': [['Straight capitals', 'НПИШЦЩГТЕЙ'], ['Round capitals', 'ОСЭЮФБВЬЪЫЯРЗ'], ['Diagonal capitals', 'АЛДМКХУЖЧ']],
  // Nastaliq is learnt by other movements than naskh: the full stroke first, then the hook, the falling letters, the teeth
  'Arab:nastaliq': [['The line and the full stroke', 'اب'], ['Hook and eye', 'جع'], ['Falling letters', 'درو'], ['Teeth and long strokes', 'سصف'], ['Round endings', 'نقیلم'], ['Urdu’s own letters', 'ٹڈڑںھہےگچپ']],
  'Arab:kufi': [['Level with a corner', 'بتثنيپى'], ['Boxes', 'دذكگطظ'], ['Rings', 'وفقمهة'], ['Teeth', 'سشصض'], ['The rest', 'حجخچعغرزژلءأإآ']], 'Arab:ruqah': [['Short strokes', 'بتثپى'], ['Strokes that fall', 'درزوذژ'], ['Hooks', 'حجخچعغ'], ['The rest', 'سشصضطظفقكلمنهةي']],
  'Geor:mtavruli': [['Round, capitals', 'ᲐᲑᲒᲓᲔᲕᲖ'], ['Stems, capitals', 'ᲠᲡᲢᲣᲤᲥᲦᲧ'], ['Loops and hooks, capitals', 'ᲙᲚᲛᲞᲟᲨᲩᲪ'], ['The rest, capitals', 'ᲫᲬᲭᲮᲯᲰᲜᲗᲘᲝ']], 'Geor:khutsuri': [['Asomtavruli, first letters of the alphabet', 'ႠႡႢႣႤႥႦႧ'], ['Asomtavruli, second letters of the alphabet', 'ႨႩႪႫႬႭႮႯ'], ['Asomtavruli, third letters of the alphabet', 'ႰႱႲႳႴႵႶႷ'], ['Asomtavruli, fourth letters of the alphabet', 'ႸႹႺႻႼႽႾႿ'], ['Asomtavruli, last letters of the alphabet', 'ჀჁჂჃჄჅ'], ['Nuskhuri, first letters of the alphabet', 'ⴀⴁⴂⴃⴄⴅⴆⴇ'], ['Nuskhuri, second letters of the alphabet', 'ⴈⴉⴊⴋⴌⴍⴎⴏ'], ['Nuskhuri, third letters of the alphabet', 'ⴐⴑⴒⴓⴔⴕⴖⴗ'], ['Nuskhuri, fourth letters of the alphabet', 'ⴘⴙⴚⴛⴜⴝⴞⴟ'], ['Nuskhuri, last letters of the alphabet', 'ⴠⴡⴢⴣⴤⴥ']],
  'Hani:kai': EIGHT, 'Hani:xing': EIGHT, 'Hang:talnemo': [['Each drawn once', 'ㄱㄴㄷㄹㅁㅂㅅㅇㅈㅊㅋㅌㅍㅎ'], ['Vowels, each drawn once', 'ㅏㅑㅓㅕㅗㅛㅜㅠㅡㅣ']],
};
