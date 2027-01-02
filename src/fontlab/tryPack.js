// A pack to try the font in apps: the font, a sample text in its own scripts (plain, and as a Word document that is set in
// the font already) and a page that shows how the sample should look, with a short list of what to try on Windows, on a Mac,
// on a phone and in Word. Only what the font can write goes in, and only letters that join in it: what looks otherwise in
// an app is then the app's doing, or a fault worth looking for.

import { familyName, hasInk, openProject } from './engine/project';
import { getName } from './engine/tables/name';
import { breath, breather } from './engine/pieces';
import { SCRIPT_BY_ID, isConsonant, mainScriptOf, scriptOf } from './engine/scripts';
import { everydayClusters, testConjuncts, viramaOf } from './engine/conjuncts';
import { getHarfBuzz } from '../utils/hb';
import { licenceEntries } from './engine/licence';
import { buildFontFile, defaultFileStem, projectSamples, zipFiles } from './labExport';

const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const indic = (block) => [...range(block + 0x3E, block + 0x4C), block + 0x62, block + 0x63, ...range(block + 1, block + 3)];
/** The vowel signs (and the signs that go on a letter as they do) of a script, in the order of the alphabet. */
const SIGNS = {
  Beng: indic(0x0980), Deva: indic(0x0900), Guru: [...indic(0x0A00), 0x0A70, 0x0A71], Gujr: indic(0x0A80), Orya: indic(0x0B00), Taml: indic(0x0B80), Telu: indic(0x0C00), Knda: indic(0x0C80), Mlym: indic(0x0D00),
  Sinh: [...range(0x0DCF, 0x0DDF), 0x0DF2, 0x0DF3, 0x0D82, 0x0D83], Khmr: range(0x17B6, 0x17D1), Mymr: [...range(0x102B, 0x1032), ...range(0x1036, 0x1038)], Thai: [0x0E30, ...range(0x0E31, 0x0E3A), ...range(0x0E47, 0x0E4D)], Laoo: [...range(0x0EB0, 0x0EB9), ...range(0x0EC8, 0x0ECD)],
  Tibt: [0x0F71, 0x0F72, 0x0F74, 0x0F7A, 0x0F7B, 0x0F7C, 0x0F7D, 0x0F7E], Hebr: [...range(0x05B0, 0x05BC), 0x05C1, 0x05C2], Arab: range(0x064B, 0x0652),
};
const BLOCK = { Beng: 0x0980, Deva: 0x0900, Guru: 0x0A00, Gujr: 0x0A80, Orya: 0x0B00, Taml: 0x0B80, Telu: 0x0C00, Knda: 0x0C80, Mlym: 0x0D00 };
const DIGITS = { Beng: 0x09E6, Deva: 0x0966, Guru: 0x0A66, Gujr: 0x0AE6, Orya: 0x0B66, Taml: 0x0BE6, Telu: 0x0C66, Knda: 0x0CE6, Mlym: 0x0D66, Khmr: 0x17E0, Mymr: 0x1040, Thai: 0x0E50, Laoo: 0x0ED0, Tibt: 0x0F20, Arab: 0x0660 };
const ch = (cp) => String.fromCodePoint(cp);

/** Letters with a small form of another below, above or beside them: র্ক ক্র ক্য in the Bengali script, ప్ప in Telugu. */
const smallForms = (script, letters) => {
  const v = SCRIPT_BY_ID[script]?.virama; if (!v) return []; const V = ch(v); const b = BLOCK[script];
  if (['Telu', 'Knda', 'Khmr', 'Mymr'].includes(script)) return letters.map(c => ch(c) + V + ch(c));
  if (!b) return []; const few = letters.slice(0, 6); const ra = ch(b + 0x30);
  return [...(['Beng', 'Deva', 'Gujr', 'Orya'].includes(script) ? few.map(c => ra + V + ch(c)) : []), ...[0x30, 0x2F, 0x35, 0x32, 0x2C].flatMap(o => few.map(c => ch(c) + V + ch(b + o)))];
};

/**
 * What to try, by script: [{ script, name, rtl, rows: [{ label, text }] }], with the font's main script first.
 * `test(texts)` says which clusters come out joined in the font: the others are left out (null: none can be told, so none go in).
 */
export const tryRows = async (project, test = null) => {
  const inked = new Set(project.glyphs.flatMap(g => (g.removed || g.meta?.noExport || !hasInk(project, g) ? [] : g.unicodes))); const drawn = (text) => [...text].every(c => inked.has(c.codePointAt(0)));
  const by = new Map(); inked.forEach((cp) => { const id = scriptOf(cp); if (SCRIPT_BY_ID[id] && /\p{L}/u.test(ch(cp))) by.set(id, [...(by.get(id) || []), cp]); });
  const samples = projectSamples(project, inked); const used = new Set(); const out = [];
  const main = mainScriptOf(project);
  const list = [...by].sort((a, b) => (b[0] === main) - (a[0] === main) || b[1].length - a[1].length);
  for (const [script, cps] of list) {
    await breath();
    const sc = SCRIPT_BY_ID[script]; const rows = []; const add = (label, list, gap = ' ') => { const l = [...new Set(list)].filter(Boolean); if (l.length) rows.push({ label, text: l.join(gap) }); };
    const letters = cps.sort((a, b) => a - b).filter(cp => (sc.consonants ? isConsonant(script, cp) : /\p{Lo}/u.test(ch(cp)))); const first = [...(sc.space || []).map(c => c.codePointAt(0)).filter(cp => letters.includes(cp)), ...letters]; const two = [...new Set(first)].slice(0, 2);
    const text = samples.find(s => !used.has(s) && [...s.text].some(c => scriptOf(c.codePointAt(0)) === script && /\p{L}/u.test(c))); if (text) { used.add(text); add('Text', [text.text]); }
    const signs = (SIGNS[script] || []).filter(cp => inked.has(cp)); add(['Hebr', 'Arab'].includes(script) ? 'Points' : 'Vowel signs', two.flatMap(c => signs.map(s => ch(c) + ch(s))));
    if (test && sc.virama) {
      // (the sign that joins them has often no drawing of its own, and needs none)
      const can = async (list) => { const l = [...new Set(list)].filter(t => drawn([...t].filter(c => c.codePointAt(0) !== viramaOf(t) && !/[\u200C\u200D]/.test(c)).join(''))); const ok = new Set(); for (let i = 0; i < l.length; i += 40) { test(l.slice(i, i + 40)).forEach(t => ok.add(t)); await breath(); } return l.filter(t => ok.has(t)); };
      const small = (await can(smallForms(script, [...new Set(first)]))).slice(0, 36); add('Small forms below, above and beside', small); add('Conjuncts', (await can(everydayClusters(script))).filter(t => !small.includes(t)));
    }
    if (DIGITS[script]) { const d = range(DIGITS[script], DIGITS[script] + 9).filter(cp => inked.has(cp)); add('Figures', d.map(ch), ''); }
    if (!rows.length) add('Letters', cps.slice(0, 60).map(ch));
    out.push({ script, name: script === 'Beng' ? 'Bengali script' : sc.name, rtl: sc.dir === 'rtl', rows });
  }
  const plain = range(0x30, 0x39).filter(cp => inked.has(cp)).map(ch).join(''); const marks = [...'.,;:!?-()“”‘’।॥'].filter(c => inked.has(c.codePointAt(0))).join(' ');
  if (plain || marks) out.push({ script: 'Zyyy', name: 'Figures and signs', rtl: false, rows: [{ label: 'Figures and signs', text: [plain, marks].filter(Boolean).join(' ') }] });
  return out;
};

const esc = (t) => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// (what XML 1.0 can't hold at all is left out)
const xml = (t) => esc(t).replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '');

/** The sample as plain text, with the line ends Windows writes. */
export const tryText = (family, groups) => `\uFEFF${[family, ...groups.flatMap(g => ['', g.name, ...g.rows.flatMap(r => (r.label === g.name ? [r.text] : [r.label, r.text]))])].join('\r\n')}\r\n`;

/** The sample as a Word document with the font set, for scripts of every kind (Word keeps a font for "complex scripts" apart). */
export const tryDocx = async (project, groups) => {
  const { default: JSZip } = await import('jszip'); const zip = new JSZip(); const family = getName(project.names, 1).trim() || familyName(project); const fam = xml(family);
  // a style that sits under Bold or Italic of its family is reached by those buttons
  const sel = project.os2?.fsSelection || 0; const look = `${sel & 32 ? '<w:b/><w:bCs/>' : ''}${sel & 1 ? '<w:i/><w:iCs/>' : ''}`;
  const run = (text, { rtl, size = 32, own = true, cs = false } = {}) => `<w:r><w:rPr>${own ? `<w:rFonts w:ascii="${fam}" w:hAnsi="${fam}" w:eastAsia="${fam}" w:cs="${fam}"/>${look}` : '<w:color w:val="666666"/>'}<w:sz w:val="${size}"/><w:szCs w:val="${size}"/>${rtl ? '<w:rtl/>' : ''}${cs && !rtl ? '<w:cs/>' : ''}</w:rPr><w:t xml:space="preserve">${xml(text)}</w:t></w:r>`;
  const para = (inner, rtl) => `<w:p>${rtl ? '<w:pPr><w:bidi/></w:pPr>' : ''}${inner}</w:p>`; const complex = (g) => ['indic', 'use', 'thai', 'arabic', 'hebrew'].includes(SCRIPT_BY_ID[g.script]?.model);
  const body = [para(run(family, { size: 56 })), ...groups.flatMap(g => g.rows.flatMap(r => [para(run(r.label === g.name || r.label === 'Text' ? g.name : `${g.name}: ${r.label.toLowerCase()}`, { own: false, size: 18 })), para(run(r.text, { rtl: g.rtl, cs: complex(g) }), g.rtl), ...(r.label === 'Text' ? [para(run(r.text, { rtl: g.rtl, cs: complex(g), size: 22 }), g.rtl)] : [])]))].join('');
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  zip.file('[Content_Types].xml', `${head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`);
  zip.file('_rels/.rels', `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`);
  zip.file('word/document.xml', `${head}<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`);
  return zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' });
};

/** What to look at, said for the scripts of the font. */
const looks = (groups) => {
  const has = (...ids) => groups.some(g => ids.includes(g.script)); const joins = groups.some(g => g.rows.some(r => r.label === 'Conjuncts' || r.label.startsWith('Small forms')));
  return [
    'Every line looks as it does on this page: the same letters, in the same order.',
    has('Beng', 'Deva', 'Guru') && 'The headline runs on from letter to letter, without gaps or steps.',
    has(...Object.keys(BLOCK), 'Sinh', 'Khmr', 'Mymr', 'Tibt') && 'Each vowel sign stands where it belongs, and no dotted circle shows.',
    joins && 'The letters of a conjunct join; the sign that joins them does not show.',
    has('Arab', 'Syrc', 'Nkoo', 'Mong') && 'The letters join: first, middle and last forms are right.',
    has('Arab', 'Hebr') && 'The line runs from right to left, also with figures in it.',
    'Nothing is cut off at the top or the bottom of a line.',
    'Small text stays clear, and large text has smooth curves.',
  ].filter(Boolean);
};
const PLACES = [
  { name: 'Windows', steps: ['Open the font file and press Install. Take away an older version first, in Settings › Personalisation › Fonts.', 'Close and open the app if the font is not in its list.', 'Paste the sample text in Notepad and in the apps you use, at a small and a large size.'] },
  { name: 'Mac', steps: ['Open the font file and press Install: it goes into Font Book. Take away an older version there first.', 'Paste the sample text in TextEdit and in Pages.', 'Try one browser and one design app too.'] },
  { name: 'Android', steps: ['Send this page to the phone and open it in Chrome: the font is inside the page, and the phone puts the letters together itself.', 'Most phones can’t add a font for all apps. Try it in an app that takes fonts of your own.', 'Turn the phone on its side and make the page larger: the lines break between words.'] },
  { name: 'Word', steps: ['Install the font, then open the sample document (.docx): it is set in the font already.', 'Choose Bold and Italic: they look right, or are made by Word where the font has no such style.', 'If pairs of letters look loose or ligatures are missing, turn on Kerning and Ligatures under Font › Advanced.', 'Save as PDF and look at the letters there.', 'To send the document on, turn on File › Options › Save › Embed fonts in the file (Word for Windows).'] },
];

/** The page: how the sample should look, and what to try. `font`: the font as base64 WOFF2. */
export const tryPage = (project, groups, font, { files }) => {
  const family = familyName(project); const { hhea = {}, os2 = {} } = project; const tall = Math.max((hhea.ascender || 0) - (hhea.descender || 0), (os2.usWinAscent || 0) + (os2.usWinDescent || 0)) / project.upm; const lh = Math.min(3, Math.max(1.4, tall || 0)).toFixed(2);
  const list = (items) => `<ul>\n${items.map(t => `<li><label><input type="checkbox"> <span>${esc(t)}</span></label></li>`).join('\n')}\n</ul>`;
  return `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>${esc(family)}: try it in apps</title>\n<style>@font-face{font-family:"try-font";src:url("data:font/woff2;base64,${font}") format("woff2");font-weight:1 1000;font-display:block}
*{box-sizing:border-box}body{font-family:system-ui,sans-serif;color:#14233a;background:#fff;margin:0;line-height:1.5}main{max-width:48rem;margin:0 auto;padding:2rem 1.25rem 4rem}h1{font-size:1.5rem;margin:0}h2{font-size:1.05rem;margin:2rem 0 .5rem}h3{font-size:.8rem;color:#5b6678;font-weight:600;margin:1rem 0 .1rem}
.f{font-family:"try-font",sans-serif;font-size:1.75rem;line-height:${lh};margin:0;overflow-wrap:anywhere}ul{list-style:none;margin:0;padding:0}li{margin:.35rem 0}label{display:flex;gap:.6rem;align-items:baseline}input{flex:none}@media print{h2,h3{break-after:avoid}li,.f{break-inside:avoid}}</style>\n</head>\n<body>\n<main>
<h1>${esc(family)}: try it in apps</h1>\n<p>In this ZIP: ${files.map(esc).join(', ')}.</p>\n<h2>How the sample should look</h2>
${groups.map(g => g.rows.map(r => `<h3>${esc(r.label === g.name || r.label === 'Text' ? g.name : `${g.name}: ${r.label.toLowerCase()}`)}</h3>\n<p class="f"${g.rtl ? ' dir="rtl"' : ''}>${esc(r.text)}</p>`).join('\n')).join('\n')}
<h2>What to look at</h2>\n${list(looks(groups))}\n${PLACES.map(p => `<h2>${p.name}</h2>\n${list(p.steps)}`).join('\n')}\n</main>\n</body>\n</html>\n`;
};

/**
 * The pack as a ZIP.
 * @returns {Promise<{ blob: Blob, fileName: string }>}
 */
export const buildTryPack = async (project, { stem = defaultFileStem(project), hinting = 'keep', removeOverlaps = false, parseCff } = {}) => {
  const ttf = await buildFontFile(project, { format: 'ttf', hinting, compact: true, removeOverlaps }); const woff2 = await buildFontFile(project, { format: 'woff2', hinting, compact: true, removeOverlaps });
  // tried in the file as it goes out: what joins there joins in an app
  const made = await openProject(ttf, { parseCff, pause: breather() }); const hb = await getHarfBuzz(); const groups = await tryRows(project, texts => testConjuncts(hb, ttf, made, texts).filter(r => r.status === 'ok').map(r => r.text));
  const enc = (t) => new TextEncoder().encode(t); const licence = await licenceEntries(project); const bytes = new Uint8Array(woff2); let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  const names = [`${stem}.ttf`, 'Sample text.txt', 'Sample text.docx', ...licence.map(l => l.fileName)];
  return { fileName: `${stem}-try.zip`, blob: await zipFiles([
    { fileName: names[0], buffer: ttf }, { fileName: names[1], buffer: enc(tryText(familyName(project), groups)) }, { fileName: names[2], buffer: await tryDocx(project, groups) },
    { fileName: 'Checklist.html', buffer: enc(tryPage(project, groups, btoa(s), { files: names })) }, ...licence,
  ]) };
};
