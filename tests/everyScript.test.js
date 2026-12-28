// Every writing system goes through what the app does for a new font (joining forms, cluster forms,
// places for the marks), then real words are shaped with HarfBuzz: nothing may be missing, show a
// dotted circle or a stray virama, stay unjoined, or print one mark on another.
import { describe, it, expect, beforeAll } from 'vitest';
import * as opentype from 'opentype.js';
import { createFont } from '../src/fontlab/engine/newFont.js';
import { compileProject, inkBounds } from '../src/fontlab/engine/project.js';
import { SCRIPTS, SCRIPT_BY_ID, scriptOf, consonantsOf } from '../src/fontlab/engine/scripts.js';
import { makeJoiningForms, joiningType, joiningSamples } from '../src/fontlab/engine/joining.js';
import { formsWaiting, makeClusterForms, joinerOf, testConjuncts, clusterList, CLUSTER_FORM } from '../src/fontlab/engine/conjuncts.js';
import { markSide, placeMarks, scriptsWithMarks, setAnchors, followMarks } from '../src/fontlab/engine/anchors.js';
import { targetSet } from '../src/studio/glyphSets.js';
import { drawGroups } from '../src/studio/drawingOrder.js';
import { signOf } from '../src/fontlab/engine/scriptProfiles.js';
import { getHarfBuzz } from '../src/utils/hb.js';

const WORDS = {
  Latn: 'Tiếng Việt Yorùbá ẹ̀kọ́ Ǎfrica Łódź j̃ į́ ŋ́', Grek: 'ἄνθρωπος Ὀδυσσεύς ᾳ', Cyrl: 'и́ ѣ Ҡазаҡ ӑ', Armn: 'Հայերեն', Geor: 'საქართველო Ⴀ ᲐᲑ',
  Arab: 'مُحَمَّد لَا إِلٰه پاکستان ٹھیک گھر ۋە ئۇيغۇرچە ڪتاب', Hebr: 'בְּרֵאשִׁית שָׁלוֹם', Syrc: 'ܫܠܳܡܳܐ ܐܰܒܳܐ', Thaa: 'ދިވެހިރާއްޖެ', Nkoo: 'ߒߞߏ ߛߓߍߛߎ߲', Mand: 'ࡌࡀࡍࡃࡀ', Adlm: '𞤆𞤵𞤤𞤢𞤪 𞤀𞤣𞤢𞤥𞤭𞤴𞤢𞤲', Ethi: 'አማርኛ ፩፪', Samr: 'ࠔࠌࠓࠉࠌ',
  Deva: 'क्षत्रिय विद्यार्थी राष्ट्र हिन्दी कर्म प्रकाश ज़रूर मराठी द्ध ट्र ड़ लक्ष्मी र्‍य ऱ्या र्कि', Beng: 'রাষ্ট্র বিদ্যালয় কর্ম প্রথম স্ত্রী হৃদয় র‍্যাব কিংকর্তব্য', Guru: 'ਪ੍ਰਧਾਨ ਸ੍ਵਰ ਪੜ੍ਹ ਪੰਜਾਬੀ ਸਿੱਖ', Gujr: 'ગુજરાતી વિદ્યાર્થી ક્ષત્રિય કર્મ પ્રકાશ', Orya: 'ଓଡ଼ିଆ ରାଷ୍ଟ୍ର କର୍ମ ପ୍ରଥମ ବିଦ୍ୟା ସ୍ତ୍ରୀ',
  Taml: 'தமிழ் கொண்டு கௌ க்ஷ ஸ்ரீ கூ சௌக்கியம்', Telu: 'తెలుగు విద్యార్థి రాష్ట్రం కర్మ ప్రకాశం క్షత్రియ స్త్రీ', Knda: 'ಕನ್ನಡ ವಿದ್ಯಾರ್ಥಿ ರಾಷ್ಟ್ರ ಕರ್ಮ ಪ್ರಕಾಶ ಸ್ತ್ರೀ', Mlym: 'മലയാളം വിദ്യാർത്ഥി രാഷ്ട്രം കർമ്മം പ്രകാശം സ്ത്രീ ക്യ ക്വ ക്ല', Sinh: 'සිංහල ශ්‍රී ලංකා විද්‍යාව කර්‍ම ක්‍රමය ක්ෂ ප්‍රකාශ',
  Thai: 'ที่นี่ ผู้ใหญ่ น้ำ ป่า ปั้น กุ่ ฎุ ญู', Laoo: 'ພາສາລາວ ນ້ຳ ຜູ້ໃຫຍ່ ຫຼື ໜ້າ', Khmr: 'ភាសាខ្មែរ ប្រទេសកម្ពុជា ស្ត្រី ខ្ញុំ ព្រះ សង្គ្រាម រដ្ឋ អង្គ ប្រាំ', Mymr: 'မြန်မာ ဘာသာ သင်္ဘော ကျွန်တော် ကြွ ဥက္ကဋ္ဌ နို့ တွဲ ဗုဒ္ဓ လှူ',
  Bali: 'ᬩᬮᬶ ᬅᬓ᭄ᬱᬭ ᬢ᭄ᬭ', Java: 'ꦗꦮ ꦲꦏ꧀ꦱꦫ ꦏꦿ ꦏꦾ ꦥꦿꦺ', Sund: 'ᮘᮞ ᮞᮥᮔ᮪ᮓ ᮊᮢ ᮊᮣ', Tglg: 'ᜃᜒ ᜃᜓ ᜃ᜔', Cham: 'ꨀꨇꩉ ꨌꩌ ꨆꨴ ꨆꨳ', Tavt: 'ꪎꪳ', Talu: 'ᦎᦷᦟ', Lana: 'ᨽᩣᩈᩣ ᨠᩕ ᨻᩕ ᩈ᩠ᨶ ᨾᩉᩣ', Limb: 'ᤛᤡᤖᤡᤈᤨᤅ ᤁᤩ', Mtei: 'ꯃꯅꯤꯄꯨꯔꯤ ꯀ꯭ꯔ', Olck: 'ᱥᱟᱱᱛᱟᱲᱤ',
  Tibt: 'བོད་སྐད་ རྒྱ་མཚོ་ སྒྲུབ་ ཧཱུྃ་ རྙིང་ བརྒྱུད་', Mong: 'ᠮᠣᠩᠭᠣᠯ ᠬᠡᠯᠡ ᠪᠢᠴᠢᠭ᠌ ᠡᠨᠡ', Hani: '中文 汉字', Hira: 'がぎ か゚ っゃ', Kana: 'ガッー プ', Bopo: 'ㄅㄆ', Yiii: 'ꆈꌠ',
  Cher: 'ᏣᎳᎩ ꭰꭱ', Cans: 'ᐃᓄᒃᑎᑐᑦ', Osge: '𐓀𐓁𐓂',
};
const parseCff = (b) => opentype.parse(b);
const box = (x0, y0, x1, y1) => [[{ x: x0, y: y0, on: true }, { x: x0, y: y1, on: true }, { x: x1, y: y1, on: true }, { x: x1, y: y0, on: true }]];
const isMn = (cp) => cp !== undefined && /\p{Mn}/u.test(String.fromCodePoint(cp));
const QUIET = [0x20, 0x200C, 0x200D];
/** A font of a script with a box for every letter and small boxes for its marks. */
const boxFont = async (id) => {
  const p = await createFont({ family: id, upm: 1000, metrics: { ...SCRIPT_BY_ID[id].metrics }, cps: targetSet(`script:${id}`).cps, opentype, parseCff });
  return { ...p, glyphs: p.glyphs.map((g, i) => {
    const cp = g.unicodes[0];
    if (!i || cp === undefined || g.contours.length || QUIET.includes(cp)) return g;
    if (!isMn(cp)) return { ...g, contours: box(50, 0, 450, 500), advance: 500 };
    return { ...g, advance: 0, contours: markSide(p, i) === 'below' ? box(-40, -160, 60, -60) : box(-40, 620, 60, 720) };
  }) };
};
/** Forms that are signs of their own begin empty: a box for each. */
const drawnForms = (p) => { const waits = new Set(formsWaiting(p).map(f => f.gid)); return { ...p, glyphs: p.glyphs.map((g, i) => (waits.has(i) && !g.components?.length ? { ...g, contours: /\.(post|pre)$/.test(g.name) ? box(20, 0, 180, 500) : /\.(reph|kinzi)$/.test(g.name) ? box(-260, 560, -160, 660) : box(-300, -260, -120, -80) } : g)) }; };
const ready = async (id) => { let p = makeJoiningForms(await boxFont(id)).project; p = drawnForms(makeClusterForms(p, id).project); return placeMarks(p, scriptsWithMarks(p)).project; };

let hb;
beforeAll(async () => { hb = await getHarfBuzz(); });
const shaperOf = (p) => {
  const font = new hb.Font(new hb.Face(new hb.Blob(compileProject(p))));
  return (text) => { const buf = new hb.Buffer(); buf.addText(text); buf.guessSegmentProperties(); hb.shape(font, buf); const pos = buf.getGlyphPositions(); let x = 0; return buf.getGlyphInfos().map((g, i) => { const q = { gid: g.codepoint, name: p.glyphs[g.codepoint]?.name, cl: g.cluster, x: x + pos[i].xOffset, y: pos[i].yOffset }; x += pos[i].xAdvance; return q; }); };
};
const problemsIn = (p, id, shape, word) => {
  const cp = (q) => p.glyphs[q.gid]?.unicodes[0]; const out = []; const run = shape(word);
  if (run.some(q => q.gid === 0)) out.push('missing');
  if (run.some(q => cp(q) === 0x25CC)) out.push('dotted circle');
  // Tamil shows its pulli; Sinhala its al-lakuna unless a joiner follows
  if (!['Taml', 'Sinh'].includes(id) && SCRIPT_BY_ID[id].virama && run.some(q => cp(q) === SCRIPT_BY_ID[id].virama)) out.push('virama shows');
  const marks = run.filter(q => isMn(cp(q)) && inkBounds(p, q.gid));
  marks.forEach((q) => {
    const b = inkBounds(p, q.gid); const c = q.x + (b.xMin + b.xMax) / 2;
    if (!run.some((r) => { const rb = r !== q && r.cl === q.cl && !isMn(cp(r)) && inkBounds(p, r.gid); return rb && c >= r.x + rb.xMin && c <= r.x + rb.xMax; })) out.push(`${q.name} is off its letter`);
  });
  marks.slice(1).forEach((q, i) => { const o = marks[i]; if (o.cl !== q.cl) return; const a = inkBounds(p, q.gid); const b = inkBounds(p, o.gid); if (Math.abs(q.x + a.xMin - o.x - b.xMin) < 60 && Math.abs(q.y + a.yMin - o.y - b.yMin) < 60) out.push(`${q.name} is on ${o.name}`); });
  return out;
};
const IDS = SCRIPTS.map(s => s.id).filter(id => !['Zsym', 'Hang'].includes(id));

describe('every script', () => {
  it.each(IDS)('%s: real words shape well in a new font', async (id) => {
    const p = await ready(id); const shape = shaperOf(p);
    const words = [...new Set(`${WORDS[id] || ''} ${SCRIPT_BY_ID[id].sample}`.split(/\s+/).filter(Boolean))];
    expect(words.flatMap(w => problemsIn(p, id, shape, w).map(x => `${w}: ${x}`))).toEqual([]);
  });
  it('joins every pair of consonants in every script with a virama', async () => {
    const ids = SCRIPTS.filter(s => s.virama && CLUSTER_FORM[s.id] !== 'visible').map(s => s.id);
    expect(ids.length).toBeGreaterThan(35);
    for (const id of ids) {
      const p = await ready(id); const few = consonantsOf(id).filter((_, i, l) => i % Math.ceil(l.length / 7) === 0).map(c => String.fromCodePoint(c));
      // Sinhala joins only the letters with a form of their own
      const pairs = id === 'Beng' ? clusterList(p, id).slice(0, 60) : CLUSTER_FORM[id] === 'own' ? clusterList(p, id).filter(t => /^\u0DBB|[\u0DBA\u0DBB]$/.test(t)) : few.flatMap(a => few.map(b => a + joinerOf(id) + b));
      expect(testConjuncts(hb, compileProject(p), p, pairs).filter(r => r.status !== 'ok').map(r => `${id} ${r.text} ${r.reason}`)).toEqual([]);
    }
  });
  it('knows how every joining letter joins, as the shaper does', async () => {
    for (const { id } of SCRIPTS.filter(s => ['arabic', 'mongolian'].includes(s.model))) {
      const p = makeJoiningForms(await boxFont(id)).project; const shape = shaperOf(p); const wrong = [];
      p.glyphs.forEach((g) => { const c = g.unicodes[0]; if (c === undefined || scriptOf(c) !== id || joiningType(c) === 'U') return; const s = joiningSamples(c); ['init', 'medi', 'fina'].forEach((f) => { if (s[f] && !shape(s[f]).some(q => q.name === `${g.name}.${f}`)) wrong.push(`${g.name}.${f}`); }); });
      expect(wrong).toEqual([]);
    }
  });
  it('writes lam-alef, coeng ro, kinzi and the reph as one', async () => {
    const names = async (id, text) => { const p = await ready(id); return shaperOf(p)(text).map(q => q.name).join(' '); };
    expect(await names('Arab', 'سلام')).toMatch(/uni0644_uni0627\.fina/);
    expect(await names('Arab', 'لا')).toBe('uni0644_uni0627');
    expect(await names('Khmr', 'ប្រ')).toMatch(/^uni179A\.pre /);
    expect(await names('Mymr', 'သင်္ဘော')).toMatch(/kinzi/);
    expect(await names('Deva', 'कर्म')).toMatch(/reph/);
    expect(await names('Deva', 'र्\u200Dय')).toMatch(/uni0930\.half/);
    expect(await names('Beng', 'ক্য')).toMatch(/uni09AF\.post/);
    expect(await names('Sinh', 'ශ්\u200Dරී')).toMatch(/uni0DBB\.below/);
  });
  it('drawing orders only list letters of their script', async () => {
    for (const id of ['Hebr', 'Armn', 'Geor', 'Ethi', 'Guru', 'Gujr', 'Orya', 'Taml', 'Telu', 'Knda', 'Mlym', 'Sinh', 'Thai', 'Laoo', 'Khmr', 'Mymr', 'Tibt', 'Hira', 'Kana', 'Hani', 'Mong', 'Cher']) {
      const groups = drawGroups(await boxFont(id)).filter(g => g.script === id);
      expect(groups[0].title, id).toMatch(/^Key/); expect(groups[0].glyphs.length, id).toBe(signOf(id) ? 5 : 4); // (with the sign conjuncts are typed with, where the script has one)
      expect(groups.filter(g => g.title !== 'More letters').length, id).toBeGreaterThan(2);
    }
  });
});

describe('marks that follow the letters', () => {
  it('move with a redrawn letter, and stay where a hand put them', async () => {
    const p = await ready('Thai'); const ko = p.glyphs.findIndex(g => g.unicodes[0] === 0x0E01); const no = p.glyphs.findIndex(g => g.unicodes[0] === 0x0E19);
    const id = 'auto-Thai-above-base'; const at = (q, i) => q.anchors.find(c => c.id === id).bases[q.glyphs[i].name];
    const held = setAnchors(p, id, 'bases', [[p.glyphs[no].name, [11, 22]]]);
    const taller = { ...held, glyphs: held.glyphs.map((g, i) => (i === ko || i === no ? { ...g, contours: box(50, 0, 650, 800) } : g)) };
    const q = followMarks(held, taller);
    expect(at(p, ko)).toEqual([250, 520]); expect(at(q, ko)).toEqual([350, 820]); expect(at(q, no)).toEqual([11, 22]);
    // placing everything again keeps it too
    expect(at(placeMarks(q, ['Thai']).project, no)).toEqual([11, 22]);
  });
});
