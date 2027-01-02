// Printable type specimen: one self-contained HTML document with the font embedded,
// so it can be previewed, printed / saved as PDF, or downloaded and opened anywhere.

import { cssQuoted, drawnBy, escapeXml } from './utils';
import { glyphIdOf, mappedCodes } from './codepoints';
import { NOTDEF_FAMILY, notdefFont } from './notdefFont';
import { TESTER_DEFAULTS } from './typeTester';
import { SCRIPTS } from '../fontlab/engine/scripts';

// weight: how much one character of the script counts when picking the main script. A font made for an
// Indic script or Thai carries a short block beside Latin; a Latin font with Arabic or Cyrillic stays Latin
const SAMPLES = [
  { test: /[ঀ-৿]/, label: 'Bengali', weight: 3, text: 'বাংলা লিপির যুক্তাক্ষর: ক্ষ, জ্ঞ, ন্ত্র, স্ট্র, ঙ্ক্ষ। ঝড়ের পরে নদীর ধারে শান্ত বিকেল নেমে এল, আর মাঝি তার নৌকা ঘাটে বেঁধে রাখল।' },
  { test: /[ऀ-ॿ]/, label: 'Devanagari', weight: 3, text: 'देवनागरी लिपि में संयुक्ताक्षर: क्ष, त्र, ज्ञ, श्र। नदी के किनारे शाम धीरे-धीरे उतर आई।' },
  { test: /[\u0A80-\u0AFF]/, label: 'Gujarati', weight: 3, text: 'ગુજરાતી લિપિનો નમૂનો: નદી કિનારે સાંજ ધીમે ધીમે ઊતરી આવી.' },
  { test: /[\u0A00-\u0A7F]/, label: 'Gurmukhi', weight: 3, text: 'ਗੁਰਮੁਖੀ ਲਿਪੀ ਦਾ ਨਮੂਨਾ: ਨਦੀ ਦੇ ਕੰਢੇ ਸ਼ਾਮ ਹੌਲੀ ਹੌਲੀ ਉਤਰ ਆਈ।' },
  { test: /[\u0B80-\u0BFF]/, label: 'Tamil', weight: 3, text: 'தமிழ் எழுத்துகளின் மாதிரி: ஆற்றங்கரையில் மாலை மெல்ல இறங்கியது.' },
  { test: /[\u0E00-\u0E7F]/, label: 'Thai', weight: 3, text: 'เป็นมนุษย์สุดประเสริฐเลิศคุณค่า กว่าบรรดาฝูงสัตว์เดรัจฉาน' },
  { test: /[؀-ۿ]/, label: 'Arabic', rtl: true, weight: 1, text: 'نص تجريبي لعرض الحروف العربية وأشكالها المتصلة في بداية الكلمة ووسطها ونهايتها.' },
  { test: /[\u0590-\u05FF]/, label: 'Hebrew', rtl: true, weight: 2, text: 'דג סקרן שט בים מאוכזב ולפתע מצא חברה.' },
  { test: /[\u0530-\u058F]/, label: 'Armenian', weight: 2, text: 'Հայերեն գրերի նմուշ. գետի ափին երեկոն կամաց իջավ։' },
  { test: /[\u10A0-\u10FF]/, label: 'Georgian', weight: 2, text: 'ქართული დამწერლობის ნიმუში. მდინარის ნაპირზე საღამო ნელა დადგა.' },
  { test: /[\uAC00-\uD7AF]/, label: 'Korean', weight: 1, text: '다람쥐 헌 쳇바퀴에 타고파.' },
  { test: /[\u3040-\u30FF]/, label: 'Japanese kana', weight: 20, text: 'いろはにほへと ちりぬるを わかよたれそ つねならむ' },
  // The same characters in Simplified and Traditional Chinese
  { test: /\p{Script=Han}/u, label: 'Chinese', weight: 1, text: '山高月小，水落石出。日出而作，日入而息。' },
  { test: /[Ѐ-ӿ]/, label: 'Cyrillic', weight: 1, text: 'Съешь же ещё этих мягких французских булок, да выпей чаю.' },
  { test: /[Ͱ-Ͽ]/, label: 'Greek', weight: 1, text: 'Ξεσκεπάζω την ψυχοφθόρα βδελυγμία.' },
  { test: /[A-Za-z\u00C0-\u024F]/, label: 'Latin', weight: 1, text: 'The quick brown fox jumps over the lazy dog. Sphinx of black quartz, judge my vow! 0123456789 & @ ? ! ( ) “ ” ‘ ’ — –' },
];

// Every other script, with its sample from the script table (before Latin, which comes last)
const COVERED = new Set(['Beng', 'Deva', 'Gujr', 'Guru', 'Taml', 'Thai', 'Arab', 'Hebr', 'Armn', 'Geor', 'Hang', 'Hira', 'Kana', 'Hani', 'Cyrl', 'Grek', 'Latn']);
SCRIPTS.filter(sc => sc.sample && !COVERED.has(sc.id)).forEach((sc) => {
  let test;
  try { test = new RegExp(`\\p{Script=${sc.id}}`, 'u'); } catch { return; }
  SAMPLES.splice(SAMPLES.length - 1, 0, { test, label: sc.name, rtl: sc.dir === 'rtl', weight: 3, text: sc.sample });
});

/** Share of a sample's own letters that the font maps: a stray π doesn't make a Greek font. */
const coverage = (text, mapped) => {
  const letters = Array.from(text).filter(c => /[\p{L}\p{M}]/u.test(c));
  return letters.length ? letters.filter(c => mapped.has(c.codePointAt(0))).length / letters.length : 0;
};


const SIZES = [96, 72, 48, 36, 28, 24, 18, 14, 12, 10, 8];

// The embedded font is the same for every rebuild of a specimen: encode it once
const base64Cache = new WeakMap();
const toBase64 = (buffer) => {
  if (base64Cache.has(buffer)) return base64Cache.get(buffer);
  const bytes = new Uint8Array(buffer);
  let out;
  if (bytes.toBase64) out = bytes.toBase64(); // (newer browsers: many times quicker)
  else { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); out = btoa(s); }
  base64Cache.set(buffer, out);
  return out;
};

/** Every character the font maps (not those pointed at .notdef, which draw the missing-glyph box). */
const mappedCharacters = (font) => {
  const mapped = mappedCodes(font);
  if (mapped.size === 0) {
    for (let i = 1; i < font.glyphs.length; i++) {
      const g = font.glyphs.get(i);
      (g.unicodes?.length ? g.unicodes : g.unicode !== undefined ? [g.unicode] : []).forEach(u => mapped.add(u));
    }
  }
  return mapped;
};

/** Sample texts of the scripts the font covers, the main one first: { label, text, rtl }. Its own letters where it covers none. */
export const sampleTexts = (font, mapped = mappedCharacters(font)) => {
  // Main script = the one the font covers most (Indic fonts usually also carry Latin)
  const allChars = [...mapped].filter(u => Number.isInteger(u) && u >= 0 && u <= 0x10FFFF && !(u >= 0xD800 && u <= 0xDFFF)).sort((a, b) => a - b).map(u => String.fromCodePoint(u));
  // Han with kana or Hangul: the OS/2 code pages say whether the font is Japanese, Chinese or Korean
  const pages = font.tables?.os2?.ulCodePageRange1 || 0;
  // Only when one language is named: pan-CJK fonts set them all
  const named = [[1 << 17, 'Japanese kana'], [(1 << 18) | (1 << 20), 'Chinese'], [(1 << 19) | (1 << 21), 'Korean']].filter(([bits]) => pages & bits);
  const cjk = named.length === 1 ? named[0][1] : null;
  const samples = SAMPLES
    .map(s => ({ ...s, count: allChars.filter(c => s.test.test(c)).length }))
    .map(s => (cjk && s.label === cjk && s.count > 0 ? { ...s, weight: 1e6 } : s))
    .filter(s => s.count > 0 && coverage(s.text, mapped) >= 0.95)
    .sort((x, y) => y.count * y.weight - x.count * x.weight);
  if (samples.length === 0) {
    // Letters first: a font of capitals only shouldn't open with punctuation
    const all = allChars.filter(c => !/[\p{C}\p{Z}]/u.test(c) || /\p{Co}/u.test(c)); const isLetter = (c) => /\p{L}/u.test(c);
    samples.push({ label: 'Characters', text: [...all.filter(isLetter), ...all.filter(c => !isLetter(c))].slice(0, 120).join(' ') });
  }
  return samples;
};

/** What a page starts with when the font can't write its usual `text`: the sample of the font's own script; null when it can. */
export const ownSample = (font, text) => {
  // a letter of a font still being drawn may have a place and no shape yet
  const drawn = (cp) => { const id = glyphIdOf(font, cp); const g = id ? font.glyphs?.get?.(id) : null; return !g || (g.path?.commands?.length ?? 1) > 0 || drawnBy(font, id)[0] !== id; };
  const mapped = mappedCharacters(font);
  if (coverage(text, new Set(Array.from(text, c => c.codePointAt(0)).filter(cp => (mapped.has(cp) || glyphIdOf(font, cp)) && drawn(cp)))) >= 0.95) return null;
  const shown = new Set([...mapped].filter(drawn));
  return sampleTexts(font, shown.size ? shown : mapped)[0].text || null;
};

/** The sample of the font's main script, for the Type Tester. */
export const fontSample = (font) => ownSample(font, TESTER_DEFAULTS.text) || sampleTexts(font)[0].text || TESTER_DEFAULTS.text;
/** The settings the Type Tester begins with. Nothing typed yet, and the font can't write the usual text: a sample of its own script. */
export const startWith = (kept, mainFont) => {
  if (!mainFont) return kept;
  if (kept.pangramKey === 'font') return { ...kept, text: fontSample(mainFont.fontObj) };
  const usual = TESTER_DEFAULTS.text; const own = kept.pangramKey === 'english' && kept.text === usual && ownSample(mainFont.fontObj, usual);
  return own ? { ...kept, text: own, pangramKey: 'font' } : kept;
};

/**
 * @param {object} p
 * @param {object} p.fontEntry   { name, buffer, fontObj }
 * @param {Array}  p.instances   named instances [{ name, coordinates }]
 * @param {Array<[string,string]>} p.meta  rows of label/value
 * @param {string[]} p.features  OpenType feature tags
 * @param {string} p.customText  extra text from the user (optional)
 * @param {object|null} p.coords  axis values a variable font is set to
 * @param {string} p.styleLabel   the name of that style, shown with the font's
 */
export const buildSpecimenHtml = ({ fontEntry, instances = [], meta = [], features = [], customText = '', coords = null, styleLabel = '' }) => {
  const title = [fontEntry.name, styleLabel].filter(Boolean).join(' · ');
  const font = fontEntry.fontObj;
  const family = 'SpecimenFont';
  // Every character the font maps, lowest first, at most 4,000
  const mapped = mappedCharacters(font);
  const shown = [...mapped].filter(u => Number.isInteger(u) && u > 32 && !(u >= 0x7F && u <= 0xA0) && u <= 0x10FFFF && !(u >= 0xD800 && u <= 0xDFFF))
    .sort((a, b) => a - b);
  const chars = shown.slice(0, 4000);
  const samples = sampleTexts(font, mapped);
  const main = samples[0];
  // Whole words only, so a conjunct is never cut in half
  let headline = 'Aa Gg Rr 123';
  if (main.label !== 'Latin') {
    const words = main.text.split(/[:,।.，。]/)[0].split(' ');
    // A first word with no spaces (Thai, Chinese) is cut by whole characters as they are drawn
    const graphemes = (w) => (typeof Intl !== 'undefined' && Intl.Segmenter ? [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(w)].map(x => x.segment) : Array.from(w));
    headline = graphemes(words[0]).slice(0, 12).join('');
    for (const w of words.slice(1)) {
      if (Array.from(`${headline} ${w}`).length > 18) break;
      headline += ` ${w}`;
    }
  }
  const fmt = new DataView(fontEntry.buffer).getUint32(0) === 0x4F54544F ? 'opentype' : 'truetype'; // 'OTTO' = CFF
  const isRtl = !!main.rtl;

  const esc = escapeXml;
  const section = (title, body) => `<section><h2>${esc(title)}</h2>${body}</section>`;
  const vs = (coords) => Object.entries(coords || {}).map(([k, v]) => `'${cssQuoted(k)}' ${v}`).join(', ');

  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>${esc(title)}: type specimen</title>
<style>
@font-face { font-family: '${family}'; src: url(data:font/${fmt === 'truetype' ? 'ttf' : 'otf'};base64,${toBase64(fontEntry.buffer)}) format('${fmt}'); }
@font-face { font-family: '${NOTDEF_FAMILY}'; src: url(data:font/otf;base64,${toBase64(notdefFont())}) format('opentype'); }
@page { size: A4; margin: 14mm; }
* { box-sizing: border-box; }
body { margin: 0; padding: 32px; font-family: system-ui, 'Segoe UI', sans-serif; color: #14233a; background: #fff; }
.f { font-family: '${family}', '${NOTDEF_FAMILY}';${coords ? ` font-variation-settings: ${vs(coords)};` : ''} }
header { border-bottom: 2px solid #14233a; padding-bottom: 16px; margin-bottom: 24px; }
header .kicker { font-size: 11px; letter-spacing: .12em; text-transform: uppercase; color: #14233a; font-weight: 700; }
header h1 { font-size: 28px; margin: 6px 0 0; }
.hero { font-size: 140px; line-height: 1.05; margin: 8px 0 24px; word-break: break-word; }
section { margin: 28px 0; break-inside: avoid-page; }
h2 { font-size: 11px; letter-spacing: .12em; text-transform: uppercase; color: #5b6678; border-bottom: 1px solid #c4c9d0; padding-bottom: 6px; margin: 0 0 12px; }
table.meta { border-collapse: collapse; font-size: 12px; width: 100%; }
table.meta td { padding: 4px 8px 4px 0; vertical-align: top; border-bottom: 1px solid #e0e3e8; }
table.meta td:first-child { color: #5b6678; width: 160px; }
.wf div { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; line-height: 1.3; }
.wf span.pt { display: inline-block; width: 44px; font: 10px/1 system-ui, sans-serif; color: #5b6678; vertical-align: middle; }
.para { display: grid; grid-template-columns: repeat(3, 1fr); gap: 20px; }
.para div { line-height: 1.5; }
.para small { display: block; font: 10px system-ui, sans-serif; color: #5b6678; margin-bottom: 4px; }
.inst div { font-size: 28px; line-height: 1.35; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.inst small { font: 10px system-ui, sans-serif; color: #5b6678; display: block; margin-top: 8px; }
.chars { display: grid; grid-template-columns: repeat(auto-fill, minmax(38px, 1fr)); border-top: 1px solid #e0e3e8; border-left: 1px solid #e0e3e8; }
.chars span { border-right: 1px solid #e0e3e8; border-bottom: 1px solid #e0e3e8; text-align: center; font-size: 22px; line-height: 40px; height: 40px; }
.tags span { display: inline-block; font: 11px ui-monospace, monospace; padding: 2px 8px; margin: 0 4px 4px 0; border: 1px solid #c4c9d0; border-radius: 99px; }
footer { margin-top: 32px; font-size: 10px; color: #5b6678; }
@media (max-width: 640px) { body { padding: 16px; } .hero { font-size: 64px; } .para { grid-template-columns: 1fr; } table.meta td:first-child { width: 90px; } }
@media print { body { padding: 0; } .hero { font-size: 110px; } }
</style></head>
<body>
<header><div class="kicker">Type specimen</div><h1>${esc(title)}</h1></header>
<div class="hero f"${isRtl ? ' dir="rtl"' : ''}>${esc(headline)}</div>
${customText.trim() ? section('Your text', `<div class="f" dir="auto" style="font-size:32px;line-height:1.4">${esc(customText).replace(/\n/g, '<br>')}</div>`) : ''}
${section('Waterfall', `<div class="wf f"${isRtl ? ' dir="rtl"' : ''}>${SIZES.map(s => `<div style="font-size:${s}px"><span class="pt">${s}px</span>${esc(main.text)}</div>`).join('')}</div>`)}
${section('Text', `<div class="para">${[11, 14, 18].map(s => `<div class="f" style="font-size:${s}px"${isRtl ? ' dir="rtl"' : ''}><small>${s}px</small>${esc(samples.map(x => x.text).join(' '))}</div>`).join('')}</div>`)}
${samples.length > 1 ? section('Scripts', samples.map(s => `<div style="margin-bottom:12px"><small style="font:10px system-ui;color:#5b6678">${esc(s.label)}</small><div class="f" style="font-size:24px"${s.rtl ? ' dir="rtl"' : ''}>${esc(s.text)}</div></div>`).join('')) : ''}
${instances.length > 1 ? section(`Instances (${instances.length})`, `<div class="inst">${instances.map(i => `<small>${esc(i.name)}</small><div class="f"${isRtl ? ' dir="rtl"' : ''} style="font-variation-settings:${esc(vs(i.coordinates))}">${esc(main.text)}</div>`).join('')}</div>`) : ''}
${section(`Character set (${new Set(chars).size}${shown.length > chars.length ? '+' : ''})`, `<div class="chars f">${Array.from(new Set(chars)).map(u => `<span title="U+${u.toString(16).toUpperCase().padStart(4, '0')}">${esc(String.fromCodePoint(u))}</span>`).join('')}</div>`)}
${features.length ? section('OpenType features', `<div class="tags">${features.map(t => `<span>${esc(t)}</span>`).join('')}</div>`) : ''}
${meta.length ? section('About this font', `<table class="meta">${meta.filter(r => r[1]).map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(String(v))}</td></tr>`).join('')}</table>`) : ''}
<footer>Made with GlyphScopeX</footer>
</body></html>`;
  return html;
};
