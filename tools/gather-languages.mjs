// Writes tools/languages-more.json: the languages that CLDR's own package leaves out, each with the source its letters
// were read from. Run: node tools/gather-languages.mjs <folder>, with the LDML files of
//   <folder>/cldr  github.com/unicode-org/cldr  common/main      (letters checked by people of the language)
//   <folder>/exm   github.com/unicode-org/cldr  exemplars/main   (letters gathered, not yet checked by a second person)
//   <folder>/sldr  github.com/silnrsi/sldr      sldr/<a>/        (SIL Locale Data Repository)
// What SIL's files mark as made by a program and only suspected (every letter of the keyboard) is not taken.
// Alphabets that stand in a printed table only are written out here (BY_HAND), with the name of the table.

import fs from 'node:fs';
import path from 'node:path';
import { join, parseSet } from './exemplars.mjs';

const root = process.argv[2]; if (!root) { console.error('usage: node tools/gather-languages.mjs <folder>'); process.exit(1); }
const SOURCES = { cldr: 'Unicode CLDR, common/main', exm: 'Unicode CLDR, exemplars/main', sldr: 'SIL Locale Data Repository' };
const LISTS = {
  cldr: 'aa ab an ann apc arn ary az_Arab bal bew bgn bm_Nkoo bqi brh bss byn cad cch cho cic co cu dv frr gez gn hnj hrx ht io iu iu_Latn jbo kaa kaa_Latn kaj kcg ken kpe ku_Arab la ltg lzz mdf mhn mic mn_Mong mni_Mtei moh mrh ms_Arab mus myv nr nv ny oka osa pap pi pis rhg rif sat_Deva sdh sgs sid skr sma smj sms ss ssy sus tig tpi trv trw ts ve vo wa wal wbp xdq',
  exm: 'abq dje_Arab dyo_Arab ess_Cyrl ff_Arab fuf_Arab fuv_Arab hop kdh_Arab kr_Arab ky_Arab man_Arab rhg_Arab rif_Arab sav_Arab snk_Arab srr_Arab sw_Arab tk_Arab tk_Cyrl tmh tsg_Arab wo_Arab',
  sldr: 'ada bap bba bci bfy bft bin bwr dag dgr din dyu fon gbm glk gju gux gvr gwc gwt haz hno jml kbp khw kjl kr kri ksd kvx kxp lgg men meu mfq mgp mh mki mos mvy new nup oru ota phl phr rop scl sef sgh_Arab shk shu snk srr taj tem tet thl thq tiv tmh_Arab zza',
};
// names that neither the LDML file nor Node knows
const NAMES = {
  abq: 'Abaza', apc: 'Levantine Arabic', hrx: 'Hunsrik', skr: 'Saraiki',
  bba: 'Baatonum', bwr: 'Bura-Pabir', dyo: 'Jola-Fonyi', fuf: 'Pular', gju: 'Gujari', gux: 'Gourmanchéma', gvr: 'Gurung', gwc: 'Gawri', gwt: 'Gawar-Bati', jml: 'Jumli', kdh: 'Tem', kjl: 'Kham', ksd: 'Kuanua', kvx: 'Parkari Koli', kxp: 'Wadiyara Koli', lgg: 'Lugbara', mki: 'Dhatki', meu: 'Motu', mfq: 'Moba', mgp: 'Eastern Magar', mvy: 'Indus Kohistani', oru: 'Ormuri', phl: 'Palula', phr: 'Pahari-Pothwari', rop: 'Kriol', sav: 'Saafi-Saafi', scl: 'Shina', sgh: 'Shughni', shk: 'Shilluk', shu: 'Chadian Arabic', srr: 'Serer', taj: 'Eastern Tamang', thl: 'Dangaura Tharu', thq: 'Kochila Tharu', tsg: 'Tausug', xdq: 'Kaitag', bap: 'Bantawa', bfy: 'Bagheli', gbm: 'Garhwali', hop: 'Hopi', ess: 'Siberian Yupik', fuv: 'Nigerian Fulfulde', rhg: 'Rohingya', bft: 'Balti', hno: 'Hindko', khw: 'Khowar', haz: 'Hazaragi', glk: 'Gilaki', trw: 'Torwali', bgn: 'Western Balochi', bal: 'Baluchi', dag: 'Dagbani', mhn: 'Mòcheno', sef: 'Cebaara Senoufo', mrh: 'Mara', hnj: 'Hmong Njua',
};
const SCRIPTS = { Arab: 'Arabic', Latn: 'Latin', Cyrl: 'Cyrillic', Deva: 'Devanagari', Mong: 'Mongolian', Mtei: 'Meetei Mayek', Nkoo: 'N’Ko' };
// Signs for a file that has none of its own, and the digits that go with the letters
const EVERYDAY = '!"#%&\'()*+,-./0123456789:;?@[]‐‑–—‘’“”…‰−'; const ARABIC = '!"#%&\'()*+,-./0123456789:[]{}«»،؛؟‐‑–—‘’“”…‰−'; const INDIC = `${EVERYDAY}।॥`;
const digits = (zero) => Array.from({ length: 10 }, (_, i) => String.fromCodePoint(zero + i)).join('');
// Eastern digits (۴۵۶) in Iran, Afghanistan, Pakistan and India, as chapter 9 of the Unicode Standard has it; the others of the Arabic script take ٤٥٦
const EASTERN = new Set('az_Arab bal bft bgn bqi brh glk gju gwc gwt haz hno khw kvx kxp lrc mki mvy oru phl phr scl sgh_Arab tk_Arab trw'.split(' '));
const RUSSIAN = 'абвгдеёжзийклмнопрстуфхцчшщъыьэюя';
const KNAB = 'Institute of the Estonian Language, Letter Database (the alphabets of its Place Names Database)';
/** code: [letters, English name, own name, source, letters of borrowed words]; digraphs are left to the letters they are made of. */
const russian = (more, name, own) => [RUSSIAN + more, name, own, KNAB];
const BY_HAND = {
  av: russian('ӏ', 'Avaric', 'авар мацӏ'), dar: russian('ӏ', 'Dargwa', 'дарган мез'), inh: russian('ӏ', 'Ingush', 'гӏалгӏай мотт'), lbe: russian('ӏ', 'Lak', 'лакку маз'), lez: russian('ӏ', 'Lezghian', 'лезги чӏал'), tab: russian('ӏ', 'Tabasaran', 'табасаран чӏал'),
  krc: russian('ў', 'Karachay-Balkar', 'къарачай-малкъар тил'), kum: russian('', 'Kumyk', 'къумукъ тил'), nog: russian('', 'Nogai', 'ногай тили'), 'crh-Cyrl': russian('', 'Crimean Tatar (Cyrillic)', 'къырымтатар тили'), 'gag-Cyrl': russian('ӓӂӧӱ', 'Gagauz (Cyrillic)', ''),
  alt: russian('јҥӧӱ', 'Southern Altai', 'алтай тил'), kjh: russian('ғіңӌӧӱ', 'Khakas', 'хакас тілі'), xal: russian('әҗңөүһ', 'Kalmyk', 'хальмг келн'), dng: russian('әҗңўү', 'Dungan', 'хуэйзў йүян'),
  kv: russian('іӧ', 'Komi', 'коми кыв'), koi: russian('іӧ', 'Komi-Permyak', 'перем коми кыв'), udm: russian('ӝӟӥӧӵ', 'Udmurt', 'удмурт кыл'), mhr: russian('ҥӧӱ', 'Eastern Mari', 'олык марий йылме'), mrj: russian('ӓӧӱӹ', 'Western Mari', 'кырык мары йӹлмӹ'),
  evn: russian('ӈ', 'Evenki', 'эвэды турэн'), eve: russian('ӈөӫ', 'Even', 'эвэды төрэн'),
  rue: ['абвгґдеєёжзиіыїйклмнопрстуфхцчшщюяьъ', 'Rusyn', 'русиньскый язык', 'BGN/PCGN 2016 System, Romanization of Rusyn (table of the alphabet)'],
  csb: ['aąãbcdeéëfghijklłmnńoòóôprstuùwyzż', 'Kashubian', 'kaszëbsczi jãzëk', KNAB, 'ćęśźqvx'], liv: ['aāäǟbdḑeēfghiījklļmnņoōȯȱõȭprŗsštţuūvzž', 'Livonian', 'līvõ kēļ', KNAB],
  yap: ['aäbcdeëfghiklmnoöprstuwy', 'Yapese', '', KNAB],
  'ha-Arab': ['ابݑثدطڟىفغࣃحهخجكکݣقࢼࣄلضمنتورسصشیؿزذظعَُِْٰٜ', 'Hausa (Arabic)', '', 'Unicode L2/18-094, Proposal to encode additional Arabic script characters for Hausa, table 1a', 'ٻپࢻࢽۑ'],
};

const clean = (chars) => [...chars].filter(c => !/[\p{Cf}\s]/u.test(c)); // (joiners and marks of direction come with the script)
const read = (dir, loc) => {
  const xml = fs.readFileSync(path.join(root, dir, `${loc}.xml`), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
  const set = (type) => { const m = [...xml.matchAll(/<exemplarCharacters([^>]*)>([^<]*)</g)].find(([, a]) => (/type="([^"]*)"/.exec(a)?.[1] || '') === type); return parseSet(!m || m[2].includes('↑') ? '' : m[2].replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')); };
  const [lang, sc] = loc.split('_'); const names = new RegExp(`<language type="${loc}">([^<]+)<`).exec(xml) || new RegExp(`<language type="${lang}">([^<]+)<`).exec(xml); const said = /<sil:name xml:lang="en">([^<]+)</.exec(xml)?.[1];
  return { main: set(''), aux: set('auxiliary'), punct: set('punctuation'), nums: set('numbers'), own: names?.[1]?.includes('►') ? '' : names?.[1] || '', said, sc };
};
const nameOf = (code) => { const [lang] = code.split('-'); let n = code; try { n = new Intl.DisplayNames(['en'], { type: 'language' }).of(code); } catch { /* unknown */ } return n.startsWith(lang) ? '' : n; };
const has = JSON.parse(fs.readFileSync(path.join(root, 'had.json'), 'utf8')); // the codes the package has
const out = {};
Object.entries(LISTS).forEach(([dir, list]) => list.split(' ').forEach((loc) => {
  const code = loc.replace('_', '-'); if (has.includes(code)) { console.log('there already:', code); return; } if (out[code]) { console.log('twice:', code); return; }
  const f = read(dir, loc); const base = new Set(clean(f.main.chars)); const aux = new Set(clean(f.aux.chars).filter(c => !base.has(c))); const text = [...base].join('');
  const arab = /\p{Script=Arabic}/u.test(text); const deva = /\p{Script=Devanagari}/u.test(text); const said = [...clean(f.punct.chars), ...clean(f.nums.chars)];
  const signs = new Set([...(said.length > 20 && /[0-9]/.test(said.join('')) ? said : [...said, ...(arab ? ARABIC : deva ? INDIC : EVERYDAY)])]);
  if (arab && !/[\u0660-\u0669\u06F0-\u06F9]/.test([...signs].join(''))) [...digits(EASTERN.has(loc) ? 0x6F0 : 0x660)].forEach(c => signs.add(c));
  if (deva && !/[\u0966-\u096F]/.test([...signs].join(''))) [...digits(0x966)].forEach(c => signs.add(c));
  const [lang, sc] = code.split('-'); const known = nameOf(code) || f.said || (NAMES[lang] && (sc ? `${NAMES[lang]} (${SCRIPTS[sc]})` : NAMES[lang])); if (!known) console.log('no name:', code);
  const seqs = [...new Set([...f.main.seqs, ...f.aux.seqs])].filter(s => !/[\s\p{Cf}]/u.test(s));
  // a letter with a dot below that is given whole needs the dot by itself too: shapers take it apart
  if (deva) seqs.forEach(s => [...s].forEach((c) => { if (/\p{M}/u.test(c) && !aux.has(c)) base.add(c); }));
  out[code] = { source: `${SOURCES[dir]}/${dir === 'sldr' ? `${loc[0]}/` : ''}${loc}.xml`, row: [join(base), join(aux), join(signs), seqs.join(' '), known || '', f.own === known ? '' : f.own] };
}));
Object.entries(BY_HAND).forEach(([code, x]) => { if (has.includes(code)) return; const [letters, name, own, source, aux = ''] = x; const arab = code.endsWith('-Arab'); out[code] = { source, row: [join(new Set(letters)), join(new Set(aux)), join(new Set(arab ? ARABIC + digits(0x660) : EVERYDAY)), '', name, own] }; });
const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
fs.writeFileSync(path.join(here, 'languages-more.json'), `{\n${Object.keys(out).sort().map(k => `${JSON.stringify(k)}: ${JSON.stringify(out[k])}`).join(',\n')}\n}\n`);
console.log(Object.keys(out).length, 'languages');
