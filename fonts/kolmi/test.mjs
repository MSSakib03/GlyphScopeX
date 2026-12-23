// Checks the finished files: every conjunct shaped by HarfBuzz, and pages of real text as pictures.
import fs from 'fs';
import { pathToFileURL } from 'url';
import * as opentype from 'opentype.js';
import { getHarfBuzz } from '../../src/utils/hb.js';
import { openProject } from '../../src/fontlab/engine/project.js';
import { testConjuncts, BANGLA_CONJUNCTS } from '../../src/fontlab/engine/conjuncts.js';
import { CONJUNCTS } from './conjuncts.mjs';
import { shoot } from './sheet.mjs';

const more = 'ক্ষ্ম্য গ্ণ গ্ধ্র গ্র্য ড্ব ড্ম ঙ্ক্র ম্ভ্য র্ত্ত র্দ্ধ র্জ্জ র্ষ্য র্গ্য র্ঘ্য র্ঙ্গ র্ণ্য র্থ্য র্ধ্য র্ব্ব র্ম্ম র্ষ্ট র্ষ্ণ র্ষ্ট্র র্স্ট র্ভ্য স্ট্য স্প্য স্ম্য ষ্প্য ষ্ণ্য শ্ল্য দ্ভ্য ন্ড্য ন্ন্য ন্ম্য ম্ন্য ল্প্য ল্ব্য ল্ল্য ব্ধ্য জ্ঞ্য চ্ছ্য জ্জ্য ঞ্জ্য ণ্ট্য ত্থ্য দ্ব্য দ্ধ্য স্ক্য স্ক্ল ক্স্য ক্ট্য ক্ত্য ব্দ্য প্ত্য প্ল্য ফ্ট গ্ল্য হ্য হ্র'.split(' ');
export const ALL = [...new Set([...BANGLA_CONJUNCTS, ...more, ...Object.keys(CONJUNCTS)])];
const hb = await getHarfBuzz();
let bad = 0;
for (const ext of ['ttf', 'otf']) {
  const file = fs.readFileSync(`fonts/kolmi/dist/Kolmi-Regular.${ext}`); const buf = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength);
  const p = await openProject(buf, { parseCff: b => (opentype.default || opentype).parse(b) });
  const res = testConjuncts(hb, buf, p, ALL); const no = res.filter(r => r.status !== 'ok'); bad += no.length;
  console.log(ext, `${res.length - no.length}/${res.length} conjuncts join`, no.map(r => `${r.text} (${r.reason}: ${r.glyphs.join(' ')})`).join('\n'));
}
if (process.argv.includes('--pages')) {
  const url = (e) => pathToFileURL(`fonts/kolmi/dist/Kolmi-Regular.${e}`).href;
  const css = (e) => `<style>@font-face{font-family:K;src:url(${url(e)})}body{font-family:K;margin:30px;color:#111;line-height:1.5}h1{font-weight:400;margin:0 0 12px;font-size:64px}p{margin:0 0 14px}</style>`;
  const body = `<h1>কলমি Kolmi</h1><p style="font-size:40px">আমার সোনার বাংলা, আমি তোমায় ভালোবাসি। চিরদিন তোমার আকাশ, তোমার বাতাস, আমার প্রাণে বাজায় বাঁশি॥</p>
<p style="font-size:30px">বিজ্ঞানী ও শিক্ষার্থীরা রাষ্ট্রীয় গ্রন্থাগারে বৈজ্ঞানিক দৃষ্টিভঙ্গি নিয়ে আর্থিক উন্নয়ন, স্বাস্থ্য ও প্রযুক্তি সম্পর্কে আলোচনা করলেন। ‘কর্মী’, “মর্মী”, দুর্গা, কৃষ্ণ, ব্রাহ্মণ, চাঁদ, হৃদয়, গুরু, রূপ, শুভ্র, বন্ধু, উজ্জ্বল, স্ত্রী, দ্বন্দ্ব, লক্ষ্মী, ঊর্ধ্ব, ঐশ্বর্য, ঔষধ, ঋতু, বিঁধ, সিঁড়ি, কৈ, মৌ, শ্রী, ত্রুটি, ভ্রূণ, অ্যাপ, র‍্যাব, ক্‌ষ, হঠাৎ, দুঃখ, বাংলা, ড়, ঢ়, য়, অন্তু, বস্তু, সংস্কৃতি, শত্রু, মূল্য ৳১২৩৪৫৬৭৮৯০!</p>
<p style="font-size:20px">ছোট লেখায়: সকাল বেলা উঠিয়া আমি মনে মনে বলি, সারা দিন আমি যেন ভালো হয়ে চলি। আদেশ করেন যাহা মোর গুরুজনে, আমি যেন সেই কাজ করি ভালো মনে। প্রত্যেক মানুষের শিক্ষা, স্বাধীনতা ও মর্যাদার অধিকার আছে।</p>
<p style="font-size:15px">আরও ছোট: বাংলাদেশের নদী, খাল ও বিলে কলমিলতা জন্মায়; এর ফুল দেখতে ঘণ্টার মতো, রং হালকা বেগুনি। শরৎকালে শাপলা, কাশ আর শিউলি ফোটে (আশ্বিন মাসে)।</p>
<p style="font-size:30px">The quick brown fox jumps over the lazy dog. AVATAR, To Wave & Yes? 0123456789 @ #1 50% [ok] {a+b=c} “Café”</p>`;
  ['ttf', 'otf'].forEach(e => shoot(`text-${e}`, css(e) + body, 1200, 1050));
  const words = [...ALL].map(t => `<span style="display:inline-block;width:82px;text-align:center;font-size:40px;line-height:78px">${t}</span>`).join('');
  shoot('all', css('ttf') + `<div style="line-height:1">${words}</div>`, 1450, 1750);
  const k = 'কখগঘঙচছজঝঞটঠডঢণতথদধনপফবভমযরলশষসহড়ঢ়য়'; const sg = ['া', 'ি', 'ী', 'ু', 'ূ', 'ৃ', 'ে', 'ৈ', 'ো', 'ৌ', '্', 'ঁ', 'ং', 'ঃ', '্র', '্য', '্রু', 'িঁ', 'াঁ', 'ীঁ'];
  shoot('signs', css('ttf') + [...'কগচছজটঠডতদনপভমরলশসহ', 'য়', 'ড়', 'ন্ত', 'ক্ষ', 'ষ্ট'].map(c => `<div style="font-size:34px;line-height:72px;white-space:nowrap">${sg.map(x => `<span style="display:inline-block;width:62px;text-align:center">${c}${x}</span>`).join('')}<span style="display:inline-block;width:62px">র্${c}</span><span style="display:inline-block;width:62px">র্${c}ি</span><span style="display:inline-block;width:62px">র্${c}ী</span></div>`).join(''), 1500, 1850);
}
process.exitCode = bad ? 1 : 0;
