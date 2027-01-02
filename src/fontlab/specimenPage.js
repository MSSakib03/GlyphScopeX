// A specimen of the font as one page: an HTML file with the font inside it, to open, send or print. It shows the
// name, a line in falling sizes, text in the scripts the font writes, every character it has and the features it
// carries. Nothing in it is fetched from anywhere.

import { codeLookups } from './engine/codeLookups';
import { familyName, styleName, hasInk } from './engine/project';
import { hasKerning } from './engine/kerning';
import { hasContexts } from './engine/contextKern';
import { readLayoutSummary } from './engine/layout';
import { variationInfo } from './engine/variable';
import { featureLabel } from '../utils/typeTester';
import { buildFontFile, defaultFileStem, projectSamples } from './labExport';

const esc = (t) => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// (a name is written into the style sheet: a "<" in it is written as its number, so that no name can end the sheet)
const cssText = (t) => String(t).replace(/[\\"]/g, c => `\\${c}`).replace(/</g, '\\3c ').replace(/[\n\r]/g, ' ');
const base64 = (buffer) => { const bytes = new Uint8Array(buffer); let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s); };

/** The sizes of the falling line, in points. */
export const WATERFALL = [72, 48, 36, 24, 18, 14, 11, 9];
/** The features a project carries, by tag in the order met: [{ tag, name }]: its own rules, kerning and marks, and what the font it was opened from brought. */
export const featuresOf = (p) => {
  const tags = []; const add = (tag) => { if (tag && !tags.includes(tag)) tags.push(tag); };
  (p.rules || []).forEach(r => add(r.feature)); codeLookups(p).forEach(l => l.uses.forEach(u => add(u.feature))); if (hasKerning(p) || hasContexts(p)) add('kern');
  (p.anchors || []).forEach((c) => { if (Object.keys(c.marks || {}).length && Object.keys(c.bases || {}).length) add(c.kind === 'mark' ? 'mkmk' : 'mark'); });
  ['GSUB', 'GPOS'].forEach((t) => { try { readLayoutSummary(p.raw?.[t]).features.forEach(f => add(f.tag)); } catch { /* damaged: the rest is told */ } });
  return tags.map(tag => ({ tag, name: featureLabel(tag) === tag ? '' : featureLabel(tag) }));
};
/** What a specimen says of a project: its characters with ink, text in its scripts, its features. */
export const specimenOf = (project) => {
  const inked = new Set(project.glyphs.flatMap(g => (g.removed || g.meta?.noExport || !hasInk(project, g) ? [] : g.unicodes)));
  const samples = projectSamples(project, inked);
  const chars = [...inked].sort((x, y) => x - y).map(cp => String.fromCodePoint(cp)).filter(c => /[\p{L}\p{N}\p{P}\p{S}\p{M}\p{Co}]/u.test(c));
  const family = familyName(project); const writes = (text) => [...text].every(c => /\s/.test(c) || inked.has(c.codePointAt(0)));
  // the falling line: the first sample cut to a line, else the font's own name, else its first characters
  const first = samples[0]; const chs = [...(first?.text || '')]; const line = first ? (chs.length > 42 ? chs.slice(0, 43).join('').replace(/\s+\S*$/, '').replace(/[\s,;:.،、。]+$/u, '') : first.text) || first.text : writes(family) && family.trim() ? family : chars.filter(c => !/\p{M}/u.test(c)).slice(0, 24).join('');
  return { family, style: styleName(project), inked, samples, chars, line, rtl: !!first?.rtl, titled: writes(family) && !!family.trim(), features: featuresOf(project), glyphs: project.glyphs.filter(g => !g.removed && !g.meta?.noExport).length, upm: project.upm };
};

/**
 * The page as text. `font`: the font file as base64 (WOFF2), or null for a page without one.
 * @param {{ made?: string }} o  `made`: the day it was made, as text
 */
export const specimenHtml = (project, font, { made = '' } = {}) => {
  const s = specimenOf(project); const fam = `"${cssText(s.family)} specimen"`; const dir = s.rtl ? ' dir="rtl"' : '';
  // a line is as high as the font says, or a script that reaches far down would be cut in the falling line
  const { hhea = {}, os2 = {} } = project; const tall = Math.max((hhea.ascender || 0) - (hhea.descender || 0), (os2.usWinAscent || 0) + (os2.usWinDescent || 0)) / project.upm; const lh = Math.min(3, Math.max(1.25, tall || 0)).toFixed(2);
  const axes = variationInfo(project)?.axes || []; const weight = axes.find(a => a.tag === 'wght'); const italic = !!(project.os2?.fsSelection & 1) || /italic|oblique/i.test(s.style);
  const face = font ? `@font-face{font-family:${fam};src:url("data:font/woff2;base64,${font}") format("woff2");font-weight:${weight ? `${Math.max(1, weight.min)} ${Math.min(1000, weight.max)}` : project.os2?.usWeightClass || 400};font-style:${italic ? 'italic' : 'normal'};font-display:block}` : '';
  // (a falling line shows the words that fit: what goes on to a second line is out of sight, and so is an accent of it that reaches up)
  const css = `${face}
*{box-sizing:border-box}body{font-family:system-ui,sans-serif;color:#14233a;background:#fff;margin:0;line-height:1.5}main{max-width:54rem;margin:0 auto;padding:2.5rem 1.25rem 4rem}
.f{font-family:${fam},sans-serif;overflow-wrap:anywhere;font-weight:${weight ? 'normal' : project.os2?.usWeightClass || 400};font-style:${italic ? 'italic' : 'normal'}}
header{border-bottom:1px solid #14233a;padding-bottom:1rem;margin-bottom:1.5rem}h1{font-size:1rem;margin:0;font-weight:600}header p{margin:.15rem 0 0;font-size:.8rem;color:#5b6678}
header .title{font-size:clamp(2.5rem,9vw,5.5rem);line-height:${Math.max(1.15, Math.min(lh, 1.6))};margin:.5rem 0 0;color:inherit}h2{font-size:.7rem;letter-spacing:.08em;text-transform:uppercase;color:#5b6678;font-weight:600;margin:2.25rem 0 .6rem}
.fall div{display:flex;gap:.75rem;align-items:baseline;border-top:1px solid #e0e3e8;padding:.3rem 0}.fall small{flex:0 0 2.6rem;font-size:.7rem;color:#5b6678;font-variant-numeric:tabular-nums}.fall span{flex:1;min-width:0;overflow:hidden;overflow-wrap:anywhere;line-height:${lh};max-height:${lh}em;color:transparent}.fall span::first-line{color:#14233a}
.named small{flex-basis:7rem}.text p{font-size:1.5rem;line-height:${Math.max(1.5, lh)};margin:0 0 .8rem}.text p.small{font-size:1rem;max-width:38rem}.chars{font-size:1.6rem;line-height:${Math.max(1.9, lh)};word-spacing:.35em;unicode-bidi:bidi-override}
table{border-collapse:collapse;font-size:.8rem}td{padding:.15rem 1rem .15rem 0;vertical-align:top}td:first-child{font-family:ui-monospace,monospace;color:#5b6678}footer{margin-top:2.5rem;border-top:1px solid #e0e3e8;padding-top:.6rem;font-size:.7rem;color:#5b6678}
@page{size:A4;margin:16mm}@media print{main{max-width:none;padding:0}h2{break-after:avoid}.fall div,.text p,tr{break-inside:avoid}header .title{font-size:54pt}}`;
  const fall = s.line ? `<h2>Sizes</h2>\n<div class="fall">\n${WATERFALL.map(pt => `<div><small>${pt} pt</small><span class="f"${dir} style="font-size:${pt}pt">${esc(s.line)}</span></div>`).join('\n')}\n</div>\n` : '';
  // (every style a variable font names, in a row each)
  const named = variationInfo(project)?.instances || []; const place = (at) => esc(Object.entries(at).map(([tag, v]) => `"${cssText(tag)}" ${v}`).join(','));
  const styles = s.line && named.length > 1 ? `<h2>Styles (${named.length})</h2>\n<div class="fall named">\n${named.map(i => `<div><small>${esc(i.name)}</small><span class="f"${dir} style="font-size:22pt;font-variation-settings:${place(i.location)}">${esc(s.line)}</span></div>`).join('\n')}\n</div>\n` : '';
  const text = s.samples.length ? `<h2>Text</h2>\n<div class="text">\n${s.samples.map((x, i) => `<p class="f${i ? ' small' : ''}"${x.rtl ? ' dir="rtl"' : ''}>${esc(x.text)}</p>`).join('\n')}\n</div>\n` : '';
  const chars = s.chars.length ? `<h2>Characters (${s.chars.length.toLocaleString('en')})</h2>\n<p class="f chars"${dir}>${esc(s.chars.map(c => (/\p{M}/u.test(c) ? `\u25CC${c}` : c)).join(' '))}</p>\n` : '';
  const feats = s.features.length ? `<h2>Features</h2>\n<table>\n${s.features.map(f => `<tr><td>${esc(f.tag)}</td><td>${esc(f.name)}</td></tr>`).join('\n')}\n</table>\n` : '';
  const facts = [`${s.glyphs.toLocaleString('en')} glyphs`, `${s.upm} units per em`, ...(axes.length ? [`variable: ${axes.map(a => `${a.tag} ${a.min}–${a.max}`).join(', ')}`] : [])].join(' · ');
  return `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>${esc(s.family)} ${esc(s.style)}: specimen</title>\n<style>${css}</style>\n</head>\n<body>\n<main>\n<header>\n<h1>${esc(s.family)} ${esc(s.style)}</h1>\n<p>${esc(facts)}</p>\n${s.titled ? `<p class="f title">${esc(s.family)}</p>\n` : ''}</header>\n${fall}${styles}${text}${chars}${feats}<footer>${esc(s.family)} ${esc(s.style)}${made ? ` · specimen made ${esc(made)}` : ''} · the font is inside this file: nothing is loaded from elsewhere</footer>\n</main>\n</body>\n</html>\n`;
};

/**
 * The specimen as a file: the page with the font inside as WOFF2.
 * @returns {Promise<{ blob: Blob, fileName: string, html: string }>}
 */
export const buildSpecimenPage = async (project, { stem = defaultFileStem(project), hinting = 'keep', made = new Date().toISOString().slice(0, 10) } = {}) => {
  const woff2 = await buildFontFile(project, { format: 'woff2', hinting, compact: true });
  const html = specimenHtml(project, base64(woff2), { made });
  return { blob: new Blob([html], { type: 'text/html' }), fileName: `${stem}-specimen.html`, html };
};
