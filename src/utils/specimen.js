// Printable type specimen: one self-contained HTML document with the font embedded,
// so it can be previewed, printed / saved as PDF, or downloaded and opened anywhere.

import { escapeXml } from './utils';

const SAMPLES = [
  { test: /[ঀ-৿]/, label: 'Bengali', text: 'বাংলা লিপির যুক্তাক্ষর: ক্ষ, জ্ঞ, ন্ত্র, স্ট্র, ঙ্ক্ষ। ঝড়ের পরে নদীর ধারে শান্ত বিকেল নেমে এল, আর মাঝি তার নৌকা ঘাটে বেঁধে রাখল।' },
  { test: /[ऀ-ॿ]/, label: 'Devanagari', text: 'देवनागरी लिपि में संयुक्ताक्षर: क्ष, त्र, ज्ञ, श्र। नदी के किनारे शाम धीरे-धीरे उतर आई।' },
  { test: /[؀-ۿ]/, label: 'Arabic', text: 'نص تجريبي لعرض الحروف العربية وأشكالها المتصلة في بداية الكلمة ووسطها ونهايتها.' },
  { test: /[Ѐ-ӿ]/, label: 'Cyrillic', text: 'Съешь же ещё этих мягких французских булок, да выпей чаю.' },
  { test: /[Ͱ-Ͽ]/, label: 'Greek', text: 'Ξεσκεπάζω την ψυχοφθόρα βδελυγμία.' },
  { test: /[A-Za-z\u00C0-\u024F]/, label: 'Latin', text: 'The quick brown fox jumps over the lazy dog. Sphinx of black quartz, judge my vow! 0123456789 & @ ? ! ( ) “ ” ‘ ’ — –' },
];

const SIZES = [96, 72, 48, 36, 28, 24, 18, 14, 12, 10, 8];

// The embedded font is the same for every rebuild of a specimen: encode it once
const base64Cache = new WeakMap();
const toBase64 = (buffer) => {
  if (base64Cache.has(buffer)) return base64Cache.get(buffer);
  const bytes = new Uint8Array(buffer);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  const out = btoa(s);
  base64Cache.set(buffer, out);
  return out;
};

/**
 * @param {object} p
 * @param {object} p.fontEntry   { name, buffer, fontObj }
 * @param {Array}  p.instances   named instances [{ name, coordinates }]
 * @param {Array<[string,string]>} p.meta  rows of label/value
 * @param {string[]} p.features  OpenType feature tags
 * @param {string} p.customText  extra text from the user (optional)
 */
export const buildSpecimenHtml = ({ fontEntry, instances = [], meta = [], features = [], customText = '' }) => {
  const font = fontEntry.fontObj;
  const family = 'SpecimenFont';
  // Every character the font maps (a glyph can carry several), lowest first, at most 4,000
  const mapped = new Set(Object.keys(font.tables?.cmap?.glyphIndexMap || {}).map(Number));
  if (mapped.size === 0) {
    for (let i = 0; i < font.glyphs.length; i++) {
      const g = font.glyphs.get(i);
      (g.unicodes?.length ? g.unicodes : g.unicode !== undefined ? [g.unicode] : []).forEach(u => mapped.add(u));
    }
  }
  const chars = [...mapped].filter(u => Number.isInteger(u) && u > 32 && !(u >= 0x7F && u <= 0xA0) && u <= 0x10FFFF && !(u >= 0xD800 && u <= 0xDFFF))
    .sort((a, b) => a - b).slice(0, 4000);
  const charText = String.fromCodePoint(...chars);
  // Main script = the one the font covers most (Indic fonts usually also carry Latin)
  const charList = Array.from(charText);
  const samples = SAMPLES
    .map(s => ({ ...s, count: charList.filter(c => s.test.test(c)).length }))
    .filter(s => s.count > 0)
    .sort((x, y) => y.count * (/Bengali|Devanagari/.test(y.label) ? 3 : 1) - x.count * (/Bengali|Devanagari/.test(x.label) ? 3 : 1));
  if (samples.length === 0) samples.push({ label: 'Characters', text: Array.from(charText).slice(0, 120).join(' ') });
  const main = samples[0];
  // Whole words only, so a conjunct is never cut in half
  let headline = 'Aa Gg Rr 123';
  if (main.label !== 'Latin') {
    const words = main.text.split(/[:,।.]/)[0].split(' ');
    headline = words[0];
    for (const w of words.slice(1)) {
      if (Array.from(`${headline} ${w}`).length > 18) break;
      headline += ` ${w}`;
    }
  }
  const fmt = new DataView(fontEntry.buffer).getUint32(0) === 0x4F54544F ? 'opentype' : 'truetype'; // 'OTTO' = CFF
  const isRtl = /^[؀-ۿ]/.test(main.text);

  const esc = escapeXml;
  const section = (title, body) => `<section><h2>${esc(title)}</h2>${body}</section>`;
  const vs = (coords) => Object.entries(coords || {}).map(([k, v]) => `'${k}' ${v}`).join(', ');

  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>${esc(fontEntry.name)}: type specimen</title>
<style>
@font-face { font-family: '${family}'; src: url(data:font/${fmt === 'truetype' ? 'ttf' : 'otf'};base64,${toBase64(fontEntry.buffer)}) format('${fmt}'); }
@page { size: A4; margin: 14mm; }
* { box-sizing: border-box; }
body { margin: 0; padding: 32px; font-family: system-ui, 'Segoe UI', sans-serif; color: #111; background: #fff; }
.f { font-family: '${family}', 'Adobe NotDef'; }
header { border-bottom: 2px solid #111; padding-bottom: 16px; margin-bottom: 24px; }
header .kicker { font-size: 11px; letter-spacing: .12em; text-transform: uppercase; color: #1e3a5f; font-weight: 700; }
header h1 { font-size: 28px; margin: 6px 0 0; }
.hero { font-size: 140px; line-height: 1.05; margin: 8px 0 24px; word-break: break-word; }
section { margin: 28px 0; break-inside: avoid-page; }
h2 { font-size: 11px; letter-spacing: .12em; text-transform: uppercase; color: #666; border-bottom: 1px solid #ddd; padding-bottom: 6px; margin: 0 0 12px; }
table.meta { border-collapse: collapse; font-size: 12px; width: 100%; }
table.meta td { padding: 4px 8px 4px 0; vertical-align: top; border-bottom: 1px solid #f0f0f0; }
table.meta td:first-child { color: #666; width: 160px; }
.wf div { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; line-height: 1.3; }
.wf span.pt { display: inline-block; width: 44px; font: 10px/1 system-ui, sans-serif; color: #999; vertical-align: middle; }
.para { display: grid; grid-template-columns: repeat(3, 1fr); gap: 20px; }
.para div { line-height: 1.5; }
.para small { display: block; font: 10px system-ui, sans-serif; color: #999; margin-bottom: 4px; }
.inst div { font-size: 28px; line-height: 1.35; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.inst small { font: 10px system-ui, sans-serif; color: #999; display: block; margin-top: 8px; }
.chars { display: grid; grid-template-columns: repeat(auto-fill, minmax(38px, 1fr)); border-top: 1px solid #eee; border-left: 1px solid #eee; }
.chars span { border-right: 1px solid #eee; border-bottom: 1px solid #eee; text-align: center; font-size: 22px; line-height: 40px; height: 40px; }
.tags span { display: inline-block; font: 11px ui-monospace, monospace; padding: 2px 8px; margin: 0 4px 4px 0; border: 1px solid #ddd; border-radius: 99px; }
footer { margin-top: 32px; font-size: 10px; color: #999; }
@media (max-width: 640px) { body { padding: 16px; } .hero { font-size: 64px; } .para { grid-template-columns: 1fr; } table.meta td:first-child { width: 90px; } }
@media print { body { padding: 0; } .hero { font-size: 110px; } }
</style></head>
<body>
<header><div class="kicker">Type specimen</div><h1>${esc(fontEntry.name)}</h1></header>
<div class="hero f"${isRtl ? ' dir="rtl"' : ''}>${esc(headline)}</div>
${customText.trim() ? section('Your text', `<div class="f" style="font-size:32px;line-height:1.4">${esc(customText).replace(/\n/g, '<br>')}</div>`) : ''}
${section('Waterfall', `<div class="wf f"${isRtl ? ' dir="rtl"' : ''}>${SIZES.map(s => `<div style="font-size:${s}px"><span class="pt">${s}px</span>${esc(main.text)}</div>`).join('')}</div>`)}
${section('Text', `<div class="para">${[11, 14, 18].map(s => `<div class="f" style="font-size:${s}px"${isRtl ? ' dir="rtl"' : ''}><small>${s}px</small>${esc(samples.map(x => x.text).join(' '))}</div>`).join('')}</div>`)}
${samples.length > 1 ? section('Scripts', samples.map(s => `<div style="margin-bottom:12px"><small style="font:10px system-ui;color:#999">${esc(s.label)}</small><div class="f" style="font-size:24px">${esc(s.text)}</div></div>`).join('')) : ''}
${instances.length > 1 ? section(`Instances (${instances.length})`, `<div class="inst">${instances.map(i => `<small>${esc(i.name)}</small><div class="f" style="font-variation-settings:${esc(vs(i.coordinates))}">${esc(main.text)}</div>`).join('')}</div>`) : ''}
${section(`Character set (${new Set(chars).size}${chars.length >= 4000 ? '+' : ''})`, `<div class="chars f">${Array.from(new Set(chars)).map(u => `<span title="U+${u.toString(16).toUpperCase().padStart(4, '0')}">${esc(String.fromCodePoint(u))}</span>`).join('')}</div>`)}
${features.length ? section('OpenType features', `<div class="tags">${features.map(t => `<span>${esc(t)}</span>`).join('')}</div>`) : ''}
${meta.length ? section('About this font', `<table class="meta">${meta.filter(r => r[1]).map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(String(v))}</td></tr>`).join('')}</table>`) : ''}
<footer>Made with GlyphScopeX</footer>
</body></html>`;
  return html;
};
