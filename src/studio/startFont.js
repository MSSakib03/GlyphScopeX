// A new font from what was chosen for it: its characters, proportions, conjuncts, joining forms and
// places for marks. The wizard asks; this makes.

import * as opentype from 'opentype.js';
import { plural } from '../utils/utils';
import { createFont, metricsOf, copyDrawingsFrom, makeMonospaced } from '../fontlab/engine/newFont';
import { putGlyph, setNames } from '../fontlab/engine/edits';
import { setSource, sourceOf } from '../fontlab/engine/source';
import { importSvgSet, planLigatures, makeLigatures, kindOf, COMMON_BANGLA_CONJUNCTS } from '../fontlab/engine/ligature';
import { makeJoiningForms } from '../fontlab/engine/joining';
import { SCRIPT_BY_ID, CLUSTER_SEEDS, mainScriptOf } from '../fontlab/engine/scripts';
import { withStartGuides } from '../fontlab/engine/scriptProfiles';
import { REFORMED } from '../fontlab/engine/malayalam';
import { targetSet, linkNukta } from './glyphSets';
import { makingConjuncts, lettersOf } from '../fontlab/engine/conjunctBuilder';
import { viramaOf, makeClusterForms } from '../fontlab/engine/conjuncts';
import { placingMarks, scriptsWithMarks } from '../fontlab/engine/anchors';
import { loadPathOps } from '../fontlab/engine/pathops';
import { composed, dotlessFor, makeSequenceLetters, noCodeLetters } from '../fontlab/engine/sequenceLetters';
import { LOCAL_FORMS } from '../fontlab/engine/localForms';
import { useDesign as putDesign } from '../fontlab/engine/designs';
import { breath, inPieces } from '../fontlab/engine/pieces';

const parseCff = (b) => opentype.parse(b);

/** The scripts of a list of character sets ('lang:bn', 'script:Taml', 'block:…'), in the order chosen. */
export const scriptsOf = (list) => [...new Set(list.map(id => targetSet(id)?.script).filter(Boolean))];
// Malayalam is written in two ways: the reformed one keeps the doubled letters and those with their nasal, the traditional one joins
// many more, and the signs of u and uu grow into the letter
const MALAYALAM = { reformed: REFORMED, traditional: `${CLUSTER_SEEDS.Mlym} ഗ്ഗ ക്ത ശ്ശ സ്ത ത്മ ന്മ ഹ്മ ഗ്ന ഡ്ഡ ണ്ഡ ബ്ധ കു കൂ ഗു ജു ണു തു നു ഭു രു രൂ ശു ഹു` };
/** The conjuncts and clusters a font of these scripts starts with; `types`: the type of each script (Malayalam's two orthographies differ in them). */
export const seedsFor = (ids, types = {}) => ids.map(id => (id === 'Beng' ? COMMON_BANGLA_CONJUNCTS : id === 'Mlym' && MALAYALAM[types.Mlym] ? MALAYALAM[types.Mlym] : CLUSTER_SEEDS[id] || '')).filter(Boolean).join(' ');

// letters a type of design is about that are not among the usual ones of its language: Georgian capitals (Mtavruli), and the two old church alphabets
const span = (...r) => r.flatMap(([a, b = a]) => Array.from({ length: b - a + 1 }, (_, i) => a + i));
const TYPE_CHARS = { 'Geor:mtavruli': span([0x1C90, 0x1CBA], [0x1CBD, 0x1CBF]), 'Geor:khutsuri': span([0x10A0, 0x10C5], [0x2D00, 0x2D25]) };
/** The characters of a new font: its sets, the letters its types are about, what was typed besides, ASCII for code, places for icons. */
export const charsFor = ({ picks = [], extra = '', kind = 'text', iconCount = 24, types = null }) => {
  const out = new Set();
  if (kind !== 'icons' || picks.length) picks.forEach(id => (targetSet(id)?.cps || []).forEach(cp => out.add(cp)));
  Object.entries(types || {}).forEach(([s, t]) => TYPE_CHARS[`${s}:${t}`]?.forEach(cp => out.add(cp)));
  if (kind === 'mono') for (let cp = 0x21; cp < 0x7F; cp++) out.add(cp); // code is written in ASCII, whatever the language
  [...composed(extra)].forEach(ch => { if (ch.trim()) out.add(ch.codePointAt(0)); });
  dotlessFor(noCodeLetters(extra)).forEach(cp => out.add(cp));
  if (kind === 'icons') for (let i = 0; i < iconCount; i++) out.add(0xE000 + i);
  return [...out];
};

const some = (names) => (names.length > 3 ? `${names.slice(0, 3).join(', ')} and ${names.length - 3} more` : names.join(', '));
/** What of a set of SVG files did not come into the font, in a sentence or two, or '' when all did. */
export const svgLeft = ({ skipped, lines }) => [skipped.length && `No filled shape was found in ${some(skipped)}.`, lines.length && `Lines were left out of ${some(lines)}.`, (skipped.length || lines.length) && 'Turn strokes into outlines in your drawing program, and import those drawings again.'].filter(Boolean).join(' ');

/**
 * Make the font. `src`: a font to take the drawings from; `svgs`: [{ name, text }] to place; `touched`: the
 * proportions were set by hand (else a font to start from keeps its own); `localForms`: the languages whose own shapes are made (ids of localForms.js).
 * @returns {Promise<{ project, notes: string[], left: string }>}  left: what of the SVG files did not come in (svgLeft)
 */
export const startFont = async ({ family = 'Untitled', style = 'Regular', upm = 1000, metrics, picks = [], extra = '', kind = 'text', iconCount = 24, clusters = seedsFor(scriptsOf(picks)), joining = true, designer = '', src = null, svgs = [], touched = false, types = null, localForms = [] }) => {
  const scripts = scriptsOf(picks); const cps = charsFor({ picks, extra, kind, iconCount, types }); await breath();
  const viramaScripts = scripts.filter(id => SCRIPT_BY_ID[id]?.virama);
  const joiningScripts = scripts.filter(id => SCRIPT_BY_ID[id]?.model === 'arabic' || SCRIPT_BY_ID[id]?.model === 'mongolian');
  const own = src && !touched ? metricsOf(src) : null; const headline = metrics.headline && (own?.headline || metrics.headline);
  const m = own ? { ...own, headline } : metrics; // its letters fit its own lines
  let p = await createFont({ family, style, upm, metrics: { ...m, lineGap: kind === 'handwriting' ? Math.max(m.lineGap, 200) : m.lineGap }, cps, opentype, parseCff }); await breath();
  p = setSource(p, {
    targets: { sets: picks, extra },
    settings: { ...sourceOf(p).settings, scripts, kind, ...(types && Object.keys(types).length && { types }), ...(headline ? { headline: Math.round(headline * upm / 1000) } : {}) },
  });
  if (designer.trim()) p = setNames(p, { 9: designer.trim() });
  const notes = []; let left = '';
  if (src) { const res = copyDrawingsFrom(p, src); p = res.project; notes.push(`${plural(res.copied, 'drawing')} copied (not the kerning, rules or other glyphs)`); }
  if (svgs.length) { await loadPathOps().catch(() => {}); const res = importSvgSet(p, svgs, { joins: joining }); p = res.project; left = svgLeft(res); notes.push(`${plural(res.done, 'drawing')} placed${res.backgrounds ? ` (without the background of ${res.backgrounds})` : ''}`); }
  p = linkNukta(p);
  if (kind === 'mono') p = makeMonospaced(p, Math.round(600 * upm / 1000));
  if (joining && joiningScripts.length) { const res = makeJoiningForms(p); p = res.project; if (res.added) notes.push(`${plural(res.added, 'joining form')} with their rules`); }
  if (viramaScripts.length && clusters.trim()) {
    planLigatures(p, clusters).flatMap(x => x.missing).forEach(ch => { if (!p.glyphs.some(g => g.unicodes.includes(ch.codePointAt(0)))) p = putGlyph(p, { unicodes: [ch.codePointAt(0)] }).project; });
    // built from the letters: those with a letter still empty fill in once it is drawn
    await loadPathOps().catch(() => {});
    const list = clusters.trim().split(/\s+/);
    const joined = list.filter(c => viramaOf(c) && lettersOf(c).length > 1 && kindOf(c).feature !== 'liga');
    const res = await inPieces(makingConjuncts(p, joined)); await breath();
    const rest = makeLigatures(res.project, planLigatures(res.project, list.filter(c => !joined.includes(c)).join(' ')), { fromParts: !!src });
    p = rest.project; notes.push(`${plural(res.gids.length + rest.gids.length, 'conjunct')} with their rules`);
  }
  // the forms that join letters without a drawing for each pair, and places for the marks
  const formScripts = joining ? viramaScripts : [];
  let forms = 0; for (const id of formScripts) { await breath(); const res = makeClusterForms(p, id, { essential: true }); p = res.project; forms += res.added; }
  if (forms) notes.push(plural(forms, 'half or below form'));
  await breath(); const marked = scriptsWithMarks(p);
  if (marked.length) p = (await inPieces(placingMarks(p, marked))).project;
  await breath();
  // letters with marks that have no code: glyphs of their own, put together now or when their parts are drawn
  const noCode = noCodeLetters(extra); if (noCode.length) { const res = makeSequenceLetters(p, noCode, { wait: true }); p = res.project; if (res.made.length) notes.push(`${plural(res.made.length, 'letter')} without a code, with ${res.made.length === 1 ? 'its rule' : 'their rules'}`); }
  // letters that a chosen language writes its own way
  let ways = 0; [...new Set(localForms.map(id => LOCAL_FORMS[id]?.script).filter(Boolean))].forEach((s) => { const res = putDesign(p, `${s.toLowerCase()}-forms`, { which: localForms.filter(id => LOCAL_FORMS[id]?.script === s).join('+') }); p = res.project; ways += res.made || 0; });
  if (ways) notes.push(`${plural(ways, 'form')} for single languages`);
  // the lines of its script that the font's own lines do not show, as guides on the canvas
  if (kind !== 'icons' && scripts.length) { const before = sourceOf(p).settings?.guides?.length || 0; p = withStartGuides(p); const laid = (sourceOf(p).settings?.guides?.length || 0) - before; if (laid) notes.push(`${plural(laid, 'guide')} for the lines of ${SCRIPT_BY_ID[mainScriptOf(p)]?.name || 'the script'}`); }
  return { project: p, notes, left };
};
