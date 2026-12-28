// Ordinary words of each script, to see a letter where it is read: at the start, inside and at the end of a word, or
// beside another letter. The words are chosen so that every letter of the script is in some of them; the ones whose
// letters are already drawn come first. The lists are short on purpose: they are for looking at, not for counting.

import { SCRIPT_BY_ID, scriptOf } from '../fontlab/engine/scripts';
import { hasInk } from '../fontlab/engine/project';
import { sampleFor } from './proofTexts';
import { langIn, textWords } from '../fontlab/engine/scriptTexts';

const BANK = {
  Latn: `no on in it an at and ant hat than that not ton into onion nation notion min him men then their mint thin hint mini minimum
    home house hour human humour night light eight letter better butter little middle paddle people apple pepper paper happy hobby rabbit
    bread bird body cloud dream garden window yellow river road rain stone street spring summer sister music magic milk moon mother father
    brother other water winter write written wave woven view voice give live love have even seven five four fox six box next exact text
    quick quiet queen quote equal unique zero zoo lazy crazy puzzle quiz jazz major enjoy joy juice jump object just kind king kitchen
    milk book look walk work week sky monkey yes year away play style system type happy fly try my by ball bell bill club dab rib
    affair office effect fluffy film flame find first fast after gift giraffe egg edge bridge good dog long big gauge large
    Avatar Avenue Away Atlas Alto Tomato Table Tea Time Tower Type Today Vowel Value Voyage Victor Water Wave Winter World Young Year York
    Yes Lyon Hotel London Lava Paris Paper Python River Rome Berlin Boston Cairo Copenhagen Dublin Delhi Europe Edinburgh France Florence
    Geneva Glasgow Hamburg Havana India Istanbul Japan Jakarta Kenya Kyoto Madrid Manila Nairobi Norway Ottawa Oslo Quebec Queen Rio
    Seoul Sydney Tokyo Turin Utrecht Uruguay Vienna Venice Warsaw Xavier Yemen Zagreb Zurich
    AVATAR LATVIA TAVERN WAVE NATIVE TOMATO LAYOUT TYPE VALLEY YACHT PARTY WATER HOTEL`,
  Beng: `আমার আমি আম আকাশ আজ আলো আশা আনন্দ আঁকা আইন আঙুল অনেক অক্ষর অর্থ অন্য ইট ইতিহাস ইচ্ছা ঈদ ঈগল উপর উত্তর উট উৎসব ঊষা ঋতু ঋণ এক একটি এখন এবং ঐক্য
    ঐতিহ্য ওজন ওষুধ ও ঔষধ ঔপন্যাসিক কলম কথা কাজ কাক কালি কবি কবিতা কমলা কৃষক কোথায় কে কী কৌশল খবর খাতা খেলা খুব খোলা সুখ মুখ লেখা দেখা গান গাছ গরম গল্প গ্রাম গোলাপ মেঘ
    ঘর ঘুম ঘড়ি ঘোড়া বাঘ রঙ রঙিন বাঙালি চাঁদ চা চোখ চিঠি চলা বাচ্চা নাচ ছবি ছাতা ছোট ছেলে মাছ গাছ জল জীবন জামা জাহাজ কাজ রাজা ঝড় ঝরনা ঝাল মাঝে বোঝা মিঞা টাকা টেবিল টান
    ছোট মাটি বাটি ঠিক ঠান্ডা কাঠ মাঠ পাঠ ডাল ডাক ডিম ডাব ঢাকা ঢোল ঢেউ বীণা কারণ হরিণ বর্ণ তারা তুমি তিন তাল রাত হাত ভাত মাতা থালা থাকা কথা পথ দিন দেশ দাদা দুধ দরজা নদী চাঁদ ধান
    ধন ধীরে বুধ সাধু নদী নতুন নাম নীল নৌকা মন বন মান পাতা পাখি পানি পথ পৃথিবী পুকুর পাপ রূপ ফল ফুল ফোন কফি বই বাংলা বন বাড়ি বাবা বৃষ্টি বোন সব ভাত ভাষা ভাই ভোর লাভ সভা মা মাটি
    মেঘ মানুষ মধু মৌমাছি নাম আম যাওয়া যদি যুগ যোগ রাত রং রোদ রবি রাজা ঘর আমার লাল লেখা লতা লোক জল কাল ফল শহর শিশু শাক শীত আশা দেশ ষাট ভাষা মানুষ ওষুধ সকাল সূর্য সোনা সুর সাগর
    মাস হাত হাসি হলুদ হরফ হাওয়া গাড়ি বড় পড়া পাহাড় গাঢ় আষাঢ় দৃঢ় সময় হয় মেয়ে নয় জয় হঠাৎ উৎস শরৎ বাংলা রং সিংহ দুঃখ অতঃপর চাঁদ হাঁস পাঁচ বাঁশ শিক্ষা কক্ষ বিজ্ঞান জ্ঞান
    উজ্জ্বল স্ত্রী কর্তৃপক্ষ ক্ষুদ্র স্বাধীন বন্ধু অঙ্ক সঙ্গে পঞ্চাশ ব্যাংক তৈরি শৈশব বৈশাখ প্রথম প্রেম ত্রিশ শ্রম হৃদয় রুটি গুরু শুভ বহু`,
  Deva: `कमल कलम काम कल काल कबूतर एक शक खत खाना खेल सुख लेख गाना गाय गगन आग घर घड़ी मेघ चलना चाय चार नाच छत छाता छोटा जल जगत जीवन आज राज झरना झील सूझ टमाटर टोपी पेट बाट ठंडा ठीक
    पाठ डाल डर डिब्बा ढोल ढाई रण बाण कारण तन तारा तीन रात हाथ थाली कथा पथ दिन दाल देश नाद धन धरती आधा नमस्ते नाम नदी मन वन पानी पत्ता पवन आप फल फूल कफ बस बाल बात सब
    भारत भाषा भाई लाभ मन माता मेला नाम यह यात्रा समय जय रात राजा घर लड़का लाल लोग फल वन वह विद्या नाव शहर शाम आशा षट्कोण भाषा सब साथ सूरज दस हम हाथ हवा वह अनार अब अपना आम आप
    इमली इधर ईख ईमान उधर उत्तर ऊन ऊपर ऋषि ऋतु एकता ऐनक ऐसा ओस ओर औरत और अंगूर हंस चाँद दुःख विज्ञान क्षमा कक्षा त्रिशूल ज्ञान श्री पृथ्वी कृपा सौर कौन मौसम पैर है हैं`,
  Arab: `ا أب أم أخ باب بيت بلد كتاب حب تاج تمر بنت بيوت ثلج ثوب مثل ثلاث جبل جمل ثلج خروج حب بحر صباح ملح خبز نخل شيخ دار ولد عدد ذهب هذا لذيذ رجل نهر بحر زهر خبز موز سلام مسجد شمس
    خمس شمس مشى ريش عش صباح بصل قميص ضوء بيض أرض طير بطل خيط بطاطا ظل نظر حظ عين معلم ربيع شارع غيم لغة بليغ فيل سفر صيف قمر وقت صديق كتاب مكتبة ملك لا ليل قلم جميل محمد مدرسة سلام
    نور بنت لبن هلال نهر وجه مياه ورد يوم دلو يد بيت كرسي مدينة شجرة قهوة على إلى سؤال مئة شيء قرآن`,
  Cyrl: `он она оно нота тон ночь день дом дым мама мир море рама вода ветер город гора друг книга окно огонь рука нога голова глаз зима лето весна осень снег дождь солнце луна звезда
    небо земля поле лес река хлеб молоко чай сахар соль яблоко груша вишня ягода школа урок учитель ученик слово буква язык жизнь живот нож журнал цвет цирк центр улица щука борщ площадь
    эхо поэт это юг юла каюта объём съезд подъезд ёж ёлка мёд фонарь футбол шарф хорошо шкаф бабушка дедушка Гамбург Тула Уфа Украина Рига Город Топаз Аэропорт Тургенев Львов Київ їжа`,
  Grek: `ναι νερό νησί νύχτα άνοιξη άνθρωπος αέρας βουνό βιβλίο γάλα γάτα γράμμα δέντρο δρόμος ήλιος ημέρα θάλασσα θέατρο ιδέα καλός καιρός κόσμος λόγος λευκός μήλο μέλι μουσική ξένος ξύλο οίκος
    όνομα παιδί πόλη ρόδο ράφι σπίτι σελήνη τόπος τρένο ύπνος ύφος φως φίλος χαρά χέρι ψωμί ψυχή ώρα ζωή Αθήνα Αύγουστος Βόλος Γαλλία Τρίπολη Υμηττός Πάτρα Ρόδος Χανιά`,
  Hebr: `אבא אמא אור בית בוקר ספר גשם גן חג דלת דג ילד הר מה זה ורד וו דוד זמן ארז חלב חם לוח טוב עט יום יד מי כלב ככה מלך לחם לילה גדול מים שמש שלום נהר בן ספר כוס עין ידע פה כף ציפור עץ קיץ קול שוק רוח עיר שמש אש תה בית`,
};
const lists = new Map();
/** Whether a script has a list of words. */
const hasBank = (script) => !!BANK[script] || textWords(script).words.length > 0;
/** The words of a script, each once; those of the language first, when it has a list of its own (Urdu, Persian, Assamese, traditional Chinese). */
export const bankOf = (script, lang = null) => { const key = `${script} ${lang || ''}`; if (!lists.has(key)) { const own = textWords(script, lang).words; const all = [...new Set([...own, ...(BANK[script] || '').split(/\s+/)].filter(Boolean))]; lists.set(key, all.length ? all : [...new Set((SCRIPT_BY_ID[script]?.sample || '').split(/\s+/).filter(Boolean))]); } return lists.get(key); };
const INVISIBLE = /[\u200B-\u200F\u2060]|\u094D|\u09CD/; // the sign that joins a conjunct is seldom drawn, and is not seen in it

const LEAD = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'; const VOWEL = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ'; const TAIL = ['', ...'ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ'];
/** The jamo a syllable is built from. */
const jamoOf = (c) => { const n = c.codePointAt(0) - 0xAC00; return n < 0 || n > 11171 ? c : LEAD[Math.floor(n / 588)] + VOWEL[Math.floor((n % 588) / 28)] + TAIL[n % 28]; };
const drawnChars = new WeakMap();
/** The characters that are drawn, as a set. */
const drawnIn = (p) => { if (!drawnChars.has(p.glyphs)) drawnChars.set(p.glyphs, new Set(p.glyphs.flatMap(g => (g.unicodes.length && hasInk(p, g) ? g.unicodes.map(c => String.fromCodePoint(c)) : [])))); return drawnChars.get(p.glyphs); };
/** How many letters of a word are not drawn yet (`besides`: the letter being drawn counts as there). */
export const lacksIn = (p, word, besides = '') => { const has = drawnIn(p); return new Set([...word].filter(c => c !== besides && !has.has(c) && !INVISIBLE.test(c))).size; };

/**
 * Words that hold a character, by where it stands in them; words whose letters are all drawn first, then short ones.
 * @returns {{ start: string[], middle: string[], end: string[] }}
 */
export const wordsHolding = (p, ch, { most = 6 } = {}) => {
  const out = { start: [], middle: [], end: [] }; const cp = ch?.codePointAt(0); if (cp === undefined) return out;
  const own = scriptOf(cp); const words = [...bankOf(hasBank(own) ? own : sampleFor(p).script, langIn(p, own)), ...(hasBank(own) ? [] : sampleFor(p).words)];
  // (Korean words are written in syllables: a jamo is looked for inside them)
  const inside = own === 'Hang' && cp < 0xAC00 ? (c) => jamoOf(c).includes(ch) : (c) => c === ch;
  words.forEach((w) => { const cs = [...w]; const at = cs.flatMap((c, i) => (inside(c) ? [i] : [])); if (!at.length || cs.length < 2) return; if (at[0] === 0) out.start.push(w); else if (at[at.length - 1] === cs.length - 1) out.end.push(w); else out.middle.push(w); });
  const holds = new Set([...out.start, ...out.middle, ...out.end]); const rank = new Map(words.flatMap((w, i) => (holds.has(w) ? [[w, lacksIn(p, w, ch) * 1000 + [...w].length * 10 + i / words.length]] : [])));
  Object.keys(out).forEach((k) => { out[k] = [...new Set(out[k])].sort((a, b) => rank.get(a) - rank.get(b)).slice(0, most); });
  return out;
};

/** Words in which `b` follows `a`; words whose letters are all drawn first. */
export const wordsWithPair = (p, a, b, { most = 5 } = {}) => {
  if (!a || !b) return []; const own = [a, b].map(c => scriptOf(c.codePointAt(0))).find(hasBank); if (!own) return [];
  return bankOf(own, langIn(p, own)).filter(w => w.includes(a + b) && w !== a + b).map((w, i) => ({ w, r: lacksIn(p, w) * 1000 + [...w].length * 10 + i / 1000 })).sort((x, y) => x.r - y.r).slice(0, most).map(x => x.w);
};

/** A line of words that shows a letter at the start, inside and at the end of a word, as far as the script has it there. */
export const lineFor = (p, ch) => { const w = wordsHolding(p, ch, { most: 2 }); const pick = [w.start[0], w.middle[0], w.end[0]].filter(Boolean); if (pick.length < 2) pick.push(...[...w.start, ...w.middle, ...w.end].filter(x => !pick.includes(x)).slice(0, 2)); return pick.join(' '); };

const pieces = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
/** A line cut into what a reader takes for one letter each: a letter with its signs, a conjunct. */
export const lettersOf = (line) => (pieces ? [...pieces.segment(line)].map(x => x.segment) : [...line]);
/** The glyph a letter of a line opens: the conjunct drawn for it, else its first character that has a glyph; −1 when there is none. */
export const glyphOf = (p, cluster) => { const own = p.glyphs.findIndex(g => !g.removed && g.meta?.conjunct?.text === cluster); if (own >= 0) return own; for (const c of cluster) { const i = p.glyphs.findIndex(g => !g.removed && g.unicodes.includes(c.codePointAt(0))); if (i > 0 && !/\s/.test(c)) return i; } return -1; };
/** Whether a letter of a line shows the glyph in hand: its character, or the conjunct it is drawn for. */
export const showsGlyph = (g, cluster) => !!g && (g.meta?.conjunct?.text ? cluster.startsWith(g.meta.conjunct.text) : g.unicodes.some(c => cluster.includes(String.fromCodePoint(c))));
