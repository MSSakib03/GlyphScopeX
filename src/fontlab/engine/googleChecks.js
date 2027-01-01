// What Google Fonts asks of a font, as far as the font itself shows it: a list of our own beside the usual checks (health.js), switched on in Problems.
// Only rules that stand in their public guide (googlefonts.github.io/gf-guide: requirements, statics, metrics, onboarding) or in the open checks everybody runs
// before sending a font in (fontspector, which followed FontBakery), and that can be read straight from the font. What needs people, other styles or the web
// (the drawing's quality, the repository, a name that is taken) is not here, nor is what neither of the two says (overlaps: health.js tells those anyway).

import { getName, familyNames } from './tables/name';
import { FS } from './tables/os2';
import { familyName, styleName } from './project';
import { putGlyph, renameFamily, setNames, setOS2, setSpacing, setVerticalMetrics, setVersion } from './edits';
import { WEIGHTS, styleNameOf, styleOf } from './family';
import { LICENCE_BY_ID, chooseLicence, licenceOf } from './licence';
import { needsDrawing } from './drawn';
import { inOneGo } from './pieces';
import { plural } from '../../utils/utils';

const STYLES = new Set(WEIGHTS.flatMap(w => [styleNameOf(w.value, false), styleNameOf(w.value, true)]));
// (as fontspector's: more years may follow, and there is no © or (c))
const COPYRIGHT = /^Copyright \d{4}(-\d{4})?(,\s*\d{4}(-\d{4})?)*,? The .+ Project Authors \(https?:\/\/[^\s)@]+\)/i;
/** Weights that are taken besides the one of the name: old Windows wanted no number below 250. */
const ALSO = { 100: 250, 200: 275 };
/** A font for Chinese, Japanese or Korean: its lines are measured by the em. */
const isCjk = (p) => { let n = 0; for (const g of p.glyphs) if (!g.removed && g.unicodes.some(c => (c >= 0x3040 && c <= 0x30FF) || (c >= 0x3400 && c <= 0x9FFF) || (c >= 0xAC00 && c <= 0xD7A3) || (c >= 0x20000 && c <= 0x3FFFF)) && ++n > 150) return true; return false; };
const ASCII = Array.from({ length: 0x7E - 0x21 + 1 }, (_, i) => 0x21 + i);
const STYLE_BITS = FS.ITALIC | FS.BOLD | FS.REGULAR;
const shown = (cps) => cps.map(c => String.fromCodePoint(c)).join(' ');
const where = 'It is set in Info › Names and licence.';

/** What each check is called when it is passed, in the order they are run. `fixed`: only for fonts with one style. */
const CHECKS = [
  { id: 'gf-family', label: 'Family name', run: (p, { variable }) => {
    const fam = familyName(p); const odd = [...new Set(fam.replace(/[A-Za-z0-9 ]/g, ''))]; const plain = fam.replace(/ SC$/, ''); const long = variable ? 0 : `${fam} ${styleName(p)}`.length; const off = [];
    if (odd.length) off.push(`only A to Z, a to z, digits and spaces are taken, not ${odd.join(' ')}`); else if (!/^[A-Z]/.test(fam)) off.push('it begins with a capital letter');
    if (/[a-z][A-Z]/.test(plain)) off.push('its words stand apart, with a space before the next capital'); if (/[A-Z]{2}/.test(plain)) off.push('capitals in a row are taken for an abbreviation, which needs their leave'); if (/colou?r|colr/i.test(fam)) off.push('it does not say “color”'); if (long > 32) off.push(`with the style it has 32 characters at most, and these are ${long}`);
    return off.length ? { title: odd.length ? `The family name has characters it may not use: ${odd.join(' ')}` : 'The family name is not one they take as it is', detail: `“${fam}”: ${off.join('; ')}. ${where}` } : null;
  } },
  { id: 'gf-style', label: 'Style name', fixed: true, run: (p) => {
    const sty = styleName(p); if (STYLES.has(sty)) return null; const { weight, italic } = styleOf(p); const good = styleNameOf(weight, italic);
    return { title: `“${sty}” is not one of the style names they know`, detail: `A font of one style is called ${WEIGHTS.map(w => w.name).join(', ')}, with Italic behind it when it leans (Regular leaning is Italic).`, fixes: [{ label: `Call it ${good}`, apply: q => renameFamily(q, familyName(q), good) }] };
  } },
  { id: 'gf-link', label: 'Style linking (names 1, 2, 6, 16 and 17, and the style flags)', fixed: true, run: (p) => {
    const [fam, sty] = [familyName(p), styleName(p)]; const { names, bold, italic } = familyNames(fam, sty); const off = [];
    [1, 2, 6, 16, 17].forEach((id) => { if ((id < 16 || names[id]) && getName(p.names, id) !== names[id]) off.push(`name ${id} is “${getName(p.names, id)}”, not “${names[id]}”`); });
    const want = (bold ? FS.BOLD : 0) | (italic ? FS.ITALIC : 0) || FS.REGULAR; if ((p.os2.fsSelection & STYLE_BITS) !== want) off.push('the style flags of OS/2 say another style');
    if (((p.head.macStyle || 0) & 3) !== ((bold ? 1 : 0) | (italic ? 2 : 0))) off.push('the style flags of head say another style');
    return off.length ? { title: 'The style is not linked to its family as apps expect', detail: `For ${fam} ${sty}, ${off.join('; ')}. Word’s B and I buttons and the font lists go by these.`, fixes: [{ label: 'Set names and flags from the family and style', apply: q => renameFamily(q, familyName(q), styleName(q)) }] } : null;
  } },
  { id: 'gf-weight', label: 'Weight class', fixed: true, run: (p) => {
    const sty = styleName(p); if (!STYLES.has(sty)) return null; const { weight } = styleOf(p); const now = p.os2.usWeightClass; if (now === weight || now === ALSO[weight]) return null;
    return { title: `The weight class is ${now}, and ${sty} is ${weight}`, detail: 'Websites and apps choose a style by this number.', fixes: [{ label: `Set it to ${weight}`, apply: q => setOS2(q, { usWeightClass: weight }) }] };
  } },
  { id: 'gf-angle', label: 'Italic angle', fixed: true, run: (p) => {
    const a = p.post?.italicAngle || 0; const { italic } = styleOf(p);
    if (italic && a >= 0) return { title: a ? `The italic angle is ${a}, and leaning to the right is a negative number` : 'The font is italic, but its italic angle is 0', detail: 'Apps slope the text cursor by it. It is set in Info › Names and licence.' };
    return !italic && a ? { title: `The font is upright by name, but its italic angle is ${a}`, detail: 'Either the style is an italic, or the angle should be 0. The style is set in Info › Names and licence, and so is the angle.' } : null;
  } },
  { id: 'gf-copyright', label: 'Copyright line', run: (p) => {
    const line = getName(p.names, 0).trim(); if (COPYRIGHT.test(line)) return null; const year = new Date().getFullYear();
    return { title: line ? 'The copyright line is not in the form they ask for' : 'There is no copyright line', detail: `It has to read: Copyright ${year} The ${familyName(p)} Project Authors (https://github.com/…), with the address of the font’s own repository. ${where}` };
  } },
  { id: 'gf-reserved', label: 'No reserved font name', run: (p) => (p.names.some(n => typeof n.value === 'string' && n.nameID !== 13 && /reserved font name/i.test(n.value)) || /with reserved font name/i.test(getName(p.names, 13))
    ? { title: 'The font keeps a reserved font name', detail: `Fonts with a reserved name are not taken: under it, nobody could serve a smaller copy of the font under its own name. Take those words out. ${where}` } : null) },
  { id: 'gf-licence', label: 'Licence and its address', run: (p) => {
    const ofl = LICENCE_BY_ID.ofl; const [text, url] = [getName(p.names, 13).trim(), getName(p.names, 14).trim()]; if (text === ofl.text && url === ofl.url) return null; const id = licenceOf(p);
    const fix = !id || id === 'ofl' ? { fixes: [{ label: id ? 'Write its usual words and address' : 'Give it the Open Font License', apply: q => chooseLicence(q, 'ofl') }] } : {};
    return { title: !id ? 'The font says nothing about its licence' : id === 'ofl' ? 'The licence is not in the usual words, or its address is another one' : 'The licence is not the SIL Open Font License', detail: `New fonts are taken under the SIL Open Font License 1.1, with “${ofl.url}” as its address.${id && id !== 'ofl' ? ' Another licence is yours to choose, in Info › Names and licence.' : ''}`, ...fix };
  } },
  { id: 'gf-embed', label: 'Embedding allowed (fsType 0)', run: (p) => (p.os2.fsType ? { title: 'The font holds back embedding', detail: `fsType is ${p.os2.fsType}, and it has to be 0: anyone may put the font in documents and pages.`, fixes: [{ label: 'Allow it', apply: q => setOS2(q, { fsType: 0 }) }] } : null) },
  { id: 'gf-version', label: 'Version', run: (p) => {
    const text = getName(p.names, 5); const m = /^Version (\d+\.\d{3})(?!\d)/.exec(text); const rev = p.head.fontRevision ?? 0; const ok = m && +m[1] >= 1 && Math.abs(+m[1] - rev) < 0.0006; if (ok) return null;
    const v = Math.max(1, Math.round((m ? Math.max(+m[1], rev) : rev) * 1000) / 1000);
    return { title: 'The version is not in the form they ask for', detail: `It should read “Version 1.000”, with three digits behind the point, from 1.000 on, and the number in head has to be the same. Now: ${text ? `“${text}”` : 'none'}, and ${rev.toFixed(3)} in head.`, fixes: [{ label: `Make it Version ${v.toFixed(3)}`, apply: q => setNames(setVersion(q, v), /^Version \d+\.\d{3}(?!\d)/.test(getName(setVersion(q, v).names, 5)) ? {} : { 5: `Version ${v.toFixed(3)}` }) }] };
  } },
  { id: 'gf-names', label: 'No stray spaces or line breaks in names', run: (p) => {
    const bad = p.names.filter(n => typeof n.value === 'string' && (n.value !== n.value.trim() || /[\r\n]/.test(n.value))); if (!bad.length) return null; const ids = [...new Set(bad.map(n => n.nameID))];
    return { title: `${plural(ids.length, 'name')} with a space at an end or a line break`, detail: `Name ID ${ids.join(', ')}. ${where}`, fixes: [{ label: 'Clean them', apply: q => ({ ...q, names: q.names.flatMap((n) => { if (typeof n.value !== 'string' || (n.value === n.value.trim() && !/[\r\n]/.test(n.value))) return [n]; const value = n.value.trim().replace(/\s*[\r\n]+\s*/g, ' '); return value ? [{ ...n, value }] : []; }) }) /* (one of blanks alone says nothing: it goes) */ }] };
  } },
  { id: 'gf-lines', label: 'Vertical metrics', run: (p) => {
    const { hhea: h, os2: o } = p; const off = [];
    if (!(o.fsSelection & FS.USE_TYPO_METRICS)) off.push('USE_TYPO_METRICS is off'); if (h.ascender !== o.sTypoAscender || h.descender !== o.sTypoDescender) off.push(`hhea (${h.ascender}, ${h.descender}) and typo (${o.sTypoAscender}, ${o.sTypoDescender}) differ`); if (h.lineGap || o.sTypoLineGap) off.push(`there is a line gap (hhea ${h.lineGap || 0}, typo ${o.sTypoLineGap || 0})`);
    const gap = h.lineGap || 0; const asc = h.ascender + Math.ceil(gap / 2); const desc = h.descender - Math.floor(gap / 2); const high = (asc - desc) / p.upm;
    const size = isCjk(p) || (high >= 1.2 && high <= 2) ? '' : `A line is ${Math.round(high * 100)}% of the em high, and it has to be 120% to 200%: the line spacing is set in Info › Line spacing.`;
    if (!off.length) return size ? { title: 'The lines are not as high as they ask for', detail: size } : null;
    return { title: 'The line spacing is not set the way they ask for', detail: `${off.join('; ').replace(/^./, c => c.toUpperCase())}. The two sets of numbers have to agree, without a gap, and USE_TYPO_METRICS on, so that a line is as high on every system.${size && ` ${size}`}`,
      fixes: [{ label: `Set both to ${asc} / ${desc}, no gap`, apply: q => setVerticalMetrics(q, { ascender: asc, descender: desc, lineGap: 0, sTypoAscender: asc, sTypoDescender: desc, sTypoLineGap: 0, fsSelection: q.os2.fsSelection | FS.USE_TYPO_METRICS }) }] };
  } },
  { id: 'gf-ascii', label: 'Letters, digits and signs of plain English', run: (p) => {
    const at = new Map(); p.glyphs.forEach((g, i) => { if (!g.removed) g.unicodes.forEach(c => at.set(c, i)); }); const none = ASCII.filter(c => !at.has(c)); const blank = ASCII.filter(c => at.has(c) && needsDrawing(p.glyphs[at.get(c)], p)); if (!none.length && !blank.length) return null;
    return { title: `${plural(none.length + blank.length, 'character')} of plain English ${none.length + blank.length === 1 ? 'is' : 'are'} missing`, detail: `Every font, of any script, has U+0021 to U+007E. ${[none.length && `Not in the font: ${shown(none)}`, blank.length && `Not drawn yet: ${shown(blank)}`].filter(Boolean).join('. ')}.`, ...(blank.length && { glyphs: blank.map(c => at.get(c)) }),
      ...(none.length && { fixes: [{ label: `Add ${none.length === 1 ? 'a place' : `${none.length} places`} to draw ${none.length === 1 ? 'it' : 'them'}`, apply: q => none.reduce((acc, c) => (acc.glyphs.some(g => !g.removed && g.unicodes.includes(c)) ? acc : putGlyph(acc, { unicodes: [c] }).project), q) }] }) };
  } },
  { id: 'gf-nbsp', label: 'Space and no-break space', run: (p) => {
    const find = (q, c) => q.glyphs.findIndex(g => !g.removed && g.unicodes.includes(c)); const [s, b] = [find(p, 0x20), find(p, 0xA0)];
    if (s < 0) return { title: 'The font has no space', detail: 'Words can’t be set apart in it.', fixes: [{ label: 'Add one', apply: q => (find(q, 0x20) >= 0 ? q : putGlyph(q, { unicodes: [0x20], name: 'space', advance: Math.round(q.upm / 4) }).project) }] };
    const wide = p.glyphs[s].advance; if (b === s || (b >= 0 && p.glyphs[b].advance === wide)) return null;
    return { title: b < 0 ? 'The font has no no-break space' : 'The space and the no-break space have different widths', detail: `The no-break space (U+00A0) has to be as wide as the space: ${wide}.`, fixes: [{ label: b < 0 ? 'Add it' : `Make it ${wide} wide`, apply: (q) => { const at = find(q, 0xA0); return at < 0 ? putGlyph(q, { unicodes: [0xA0], name: 'uni00A0', advance: wide }).project : setSpacing(q, at, { advance: wide }); } }] };
  } },
];

/**
 * Run them.
 * @returns {Generator<void, { issues: { id, severity: 'warning', title, detail, glyphs?, fixes? }[], passed: string[] }>}  issues as health.js gives them
 */
export const googleChecking = function* (p) {
  const issues = []; const passed = []; const variable = !!p.raw?.fvar || !!p.gvarInfo;
  for (const c of CHECKS) { yield; if (c.fixed && variable) continue; const bad = c.run(p, { variable }); if (bad) issues.push({ id: c.id, severity: 'warning', ...bad }); else if (c.id !== 'gf-weight' || STYLES.has(styleName(p))) passed.push(c.label); }
  return { issues, passed };
};
export const googleChecks = (p) => inOneGo(googleChecking(p));
