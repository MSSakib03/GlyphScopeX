// Font checks: what's wrong, which glyphs, and how to fix it.

import { scriptOf, SCRIPT_BY_ID } from './scripts';
import { inkBounds, partsFirst } from './project';
import { widthGrid } from './newFont';
import { needsDrawing } from './drawn';
import { undrawnOutputs } from './rules';
import { featureGaps } from './gaps';
import { markReach } from './anchors';
import { setVerticalMetrics, setSpacing, putGlyph, setOS2, setNames, setGlyphProps } from './edits';
import { readGlyphClasses, GLYPH_CLASS } from './layout';
import { unicodeRangeWords, codePageWords } from './unicodeRanges';
import { exactBounds, wrongDirection } from './outline';
import { dottedCircle, rect, notdefBox } from './shapes';
import { getName, psName } from './tables/name';
import { kernsByTable, validGlyphName, GLYPH_NAME_RULE } from './kerning';
import { FS } from './tables/os2';
import { OUTLINE_CHECKS, glyphOutlineProblems } from './outlineChecks';
import { shippedContours } from './layerOps';
import { fixInMasters, holesIn, turnInMasters, wrongWay } from './tidyMasters';
import { masterAsProject, mastersOf } from './masters';
import { styleExtent } from './styleExtent';
import { sourceOf, setSource } from './source';
import { contextsAdrift } from './contextKern';
import { withMinus } from '../../utils/utils';
import { keptWhile } from './keep';
import { inOneGo } from './pieces';
import { closeHeadlines, findOpenHeadlines, headlineEnds } from './sidesAfterStroke';


// kept for each outline, so that after an edit only what changed is measured again
const boundsOf = new WeakMap(); const directions = new WeakMap();
const kept = (store, contours, fn) => { if (!store.has(contours)) store.set(contours, fn(contours)); return store.get(contours); };
const turnedWrong = (p, g) => (g.meta?.layers || !holesIn(p, g) ? wrongWay(g, g.contours, holesIn(p, g)) : kept(directions, g.contours, () => wrongWay(g)));
/**
 * Measure the glyphs of a font in short stretches before its first check, so that a font of many
 * thousand glyphs does not stop the page. Gives the glyph to go on from, or -1 when all are done.
 */
export const measureAhead = (p, from = 0, ms = 12) => {
  const end = performance.now() + ms;
  for (let i = from; i < p.glyphs.length; i++) {
    const g = p.glyphs[i]; if (g.components?.length || !g.contours?.length) continue;
    kept(boundsOf, g.contours, exactBounds); if (!p.raw.fvar) { turnedWrong(p, g); glyphOutlineProblems(g); }
    if (performance.now() > end) return i + 1 < p.glyphs.length ? i + 1 : -1;
  }
  return -1;
};
/** What the checks ask of the characters of a font, kept until a glyph gets others. */
const charsOf = keptWhile([g => g.unicodes], (p) => {
  const cps = new Set(p.glyphs.flatMap(g => g.unicodes)); const perScript = new Map(); const at = new Map();
  cps.forEach(c => { const id = scriptOf(c); if (SCRIPT_BY_ID[id]) perScript.set(id, (perScript.get(id) || 0) + 1); });
  p.glyphs.forEach((g, i) => g.unicodes.forEach((c) => { if (!at.has(c)) at.set(c, i); }));
  // every set of decimal digits: sets follow each other without a gap in places (five of mathematical digits), ten to a set
  const isDigit = (c) => /\p{Nd}/u.test(String.fromCodePoint(c));
  const zeros = [...cps].filter((c) => { if (!isDigit(c)) return false; let first = c; while (isDigit(first - 1)) first--; return (c - first) % 10 === 0; });
  return { cps, perScript, at, zeros, words: unicodeRangeWords(cps) };
});
/** Every glyph's resolved bounds (null for empty glyphs, and for deleted ones, which are in no file). */
export const allBounds = (p) => {
  const cache = new Map();
  return p.glyphs.map((g, i) => (g.removed ? null : g.components?.length ? inkBounds(p, i, cache) : kept(boundsOf, g.meta?.layers ? shippedContours(g) : g.contours, exactBounds))); // (a layer that is cut out or left out of the font is no ink)
};

/** How far each glyph goes up and down in the other masters of a font, a mark also where it stands on letters: [{ gid, yMin, yMax }]. All of them share the lines and limits of the font. */
const reachInMasters = function* (p) {
  const out = [];
  for (const { name } of mastersOf(p).masters) {
    const q = masterAsProject(p, name); yield;
    for (let i = 0; i < q.glyphs.length; i++) { const g = q.glyphs[i]; if (g.removed || g.components?.length || g.meta?.layers) continue; kept(boundsOf, g.contours, exactBounds); if (i % 16 === 15) yield; } // (kept for allBounds)
    const bounds = allBounds(q); bounds.forEach((b, gid) => { if (b) out.push({ gid, yMin: b.yMin, yMax: b.yMax }); }); yield;
    out.push(...markReach(q, i => bounds[i]));
  }
  return out;
};
/** How far the ink of a font goes up and down in all its masters, with marks counted where they stand on their letters; null for a font without ink. */
export const inkReach = (p) => {
  const bounds = allBounds(p); const all = [...bounds.filter(Boolean), ...markReach(p, i => bounds[i]), ...inOneGo(reachInMasters(p))]; if (!all.length) return null;
  return all.reduce((r, b) => ({ yMin: Math.min(r.yMin, b.yMin), yMax: Math.max(r.yMax, b.yMax) }), { yMin: Infinity, yMax: -Infinity });
};

/** Where browsers cut a line with `line-height: 1`: the em box centred on hhea's ascent and descent. */
export const lineHeightOneBox = (p) => {
  const asc = p.hhea.ascender; const desc = p.hhea.descender;
  const half = (asc - desc - p.upm) / 2;
  return { top: asc - half, bottom: desc + half };
};

const listOf = (gids) => gids.slice().sort((a, b) => a - b);
const n = (v) => v.toLocaleString();
const isOff = (off, id) => !!off && off.has(id);

/**
 * Run every check. `waits`: (glyph, project) → whether an empty glyph still needs a drawing.
 * @returns {{ id, severity: 'error'|'warning'|'info', title, detail, glyphs?: number[], fixes?: { label, apply: (p) => p }[] }[]}
 */
export const checkProject = (p, opts) => inOneGo(checking(p, opts));
/** The same as a generator, for pieces.js. */
export const checking = function* (p, { off = null, madeHere = false } = {}) {
  const issues = [];
  const bounds = allBounds(p);
  const { cps, perScript, at, zeros, words } = charsOf(p); const glyphFor = (cp) => at.get(cp) ?? -1;
  const { os2, hhea, upm } = p;
  yield;
  const inked = bounds.map((b, i) => (b ? i : -1)).filter(i => i >= 0);
  // where marks end up on their letters counts as well as each glyph by itself
  const placed = new Map(markReach(p, i => bounds[i]).map(m => [m.gid, m]));
  yield;
  const there = new Map(); (yield* reachInMasters(p)).forEach(({ gid, yMin: lo, yMax: hi }) => { const had = there.get(gid); there.set(gid, { yMin: Math.min(lo, had?.yMin ?? lo), yMax: Math.max(hi, had?.yMax ?? hi) }); });
  yield;
  const topOf = (i) => Math.max(bounds[i].yMax, placed.get(i)?.yMax ?? -Infinity, there.get(i)?.yMax ?? -Infinity); const footOf = (i) => Math.min(bounds[i].yMin, placed.get(i)?.yMin ?? Infinity, there.get(i)?.yMin ?? Infinity);
  const yMax = Math.max(0, ...inked.map(topOf));
  const yMin = Math.min(0, ...inked.map(footOf));
  const measured = (list) => (list.some(i => placed.has(i)) ? ' Marks are measured where they stand on their letters.' : '') + (there.size ? ' The other masters count too.' : '');
  const variable = !!p.raw.fvar;
  const furthest = (q) => { const e = variable && styleExtent(q); return e ? [Math.max(yMax, e.yMax), Math.min(yMin, e.yMin)] : [yMax, yMin]; }; // (worked out when a fix is used: every style of a large variable font takes a while)

  yield; // 1. Cut off on Windows: outside usWinAscent / usWinDescent
  const winTop = os2.usWinAscent ?? hhea.ascender; const winBottom = -(os2.usWinDescent ?? -hhea.descender);
  const winCut = inked.filter(i => topOf(i) > winTop + 1 || footOf(i) < winBottom - 1);
  if (winCut.length) {
    issues.push({
      id: 'win-clip', severity: 'error',
      title: `${n(winCut.length)} glyph${winCut.length === 1 ? ' is' : 's are'} cut off on Windows`,
      detail: `Windows draws nothing above the font's win ascent (${winTop}) or below its win descent (${-winBottom}). Raise the limits, or move or shrink these glyphs.${measured(winCut)}`,
      glyphs: listOf(winCut),
      fixes: [{ label: variable ? 'Raise the limits to fit every style' : `Raise the limits to ${Math.ceil(yMax)} / ${Math.ceil(-yMin)}`, apply: (q) => { const [top, foot] = furthest(q); return setVerticalMetrics(q, { usWinAscent: Math.ceil(Math.max(winTop, top)), usWinDescent: Math.ceil(Math.max(-winBottom, -foot)) }); } }],
    });
  }

  yield; // 2. Taller than the line ("line-height: normal" in browsers uses hhea, or typo with USE_TYPO_METRICS)
  const useTypo = !!(os2.fsSelection & FS.USE_TYPO_METRICS);
  const lineTop = useTypo ? os2.sTypoAscender : hhea.ascender;
  const lineBottom = useTypo ? os2.sTypoDescender : hhea.descender;
  const lineCut = inked.filter(i => topOf(i) > lineTop + 1 || footOf(i) < lineBottom - 1);
  if (lineCut.length) {
    issues.push({
      id: 'line-clip', severity: 'warning',
      title: `${n(lineCut.length)} glyph${lineCut.length === 1 ? ' reaches' : 's reach'} outside the line`,
      detail: `With line-height: normal a line runs from ${lineTop} to ${lineBottom} (${useTypo ? 'typo' : 'hhea'} metrics). In a box that hides overflow, such as a button or a one-line field, these glyphs get cut.${measured(lineCut)}`,
      glyphs: listOf(lineCut),
      fixes: [{
        label: 'Make the line fit every glyph',
        apply: (q) => {
          const [top, foot] = furthest(q); const asc = Math.ceil(Math.max(lineTop, top)); const desc = Math.floor(Math.min(lineBottom, foot));
          // Keep hhea and typo in step when they agreed before
          const same = q.hhea.ascender === q.os2.sTypoAscender && q.hhea.descender === q.os2.sTypoDescender;
          if (useTypo || same) return setVerticalMetrics(q, { sTypoAscender: asc, sTypoDescender: desc, ...(same ? { ascender: asc, descender: desc } : {}) });
          return setVerticalMetrics(q, { ascender: asc, descender: desc });
        },
      }],
    });
  }

  yield; // 2b. A headline that is broken between two letters
  const slits = yield* findOpenHeadlines(p);
  if (slits.length) {
    const can = slits.filter(x => x.open.some(k => headlineEnds(p, x.gid)[k].joins)).map(x => x.gid);
    issues.push({
      id: 'headline-open', severity: 'warning', title: `The headline is broken beside ${n(slits.length)} letter${slits.length === 1 ? '' : 's'}`,
      detail: `A slit of white stands in the headline between ${slits.length === 1 ? 'this letter and its neighbours' : 'these letters and their neighbours'}: the bars have to touch, or lie over each other a little.${can.length < slits.length ? ' Where the headline itself stops short, draw it out to the side.' : ''}`,
      glyphs: listOf(slits.map(x => x.gid)), fixes: can.length ? [{ label: 'Let the headlines meet', apply: (q) => closeHeadlines(q, can) }] : [],
    });
  }

  yield; // 3. line-height: 1
  const one = lineHeightOneBox(p);
  const cutAlready = new Set(lineCut);
  const oneCut = inked.filter(i => (bounds[i].yMax > one.top + 1 || bounds[i].yMin < one.bottom - 1) && !cutAlready.has(i));
  if (oneCut.length) {
    issues.push({
      id: 'lh1-clip', severity: 'info',
      title: `${n(oneCut.length)} ${oneCut.length === 1 ? 'glyph gets' : 'glyphs get'} cut with line-height: 1`,
      detail: `Many sites set line-height: 1 on buttons, badges and headings. The line is then one em tall, from ${Math.round(one.top)} to ${Math.round(one.bottom)} here, and a box that hides overflow cuts anything beyond it.`,
      glyphs: listOf(oneCut),
    });
  }

  yield; // 4. Platforms disagree on line spacing
  const hh = [hhea.ascender, hhea.descender, hhea.lineGap].join(',');
  const ty = [os2.sTypoAscender, os2.sTypoDescender, os2.sTypoLineGap].join(',');
  if (!useTypo && hh !== ty) {
    issues.push({
      id: 'metrics-mismatch', severity: 'warning',
      title: 'Line spacing differs between Windows and Mac',
      detail: `hhea (${hhea.ascender}, ${hhea.descender}, gap ${hhea.lineGap}) and typo (${os2.sTypoAscender}, ${os2.sTypoDescender}, gap ${os2.sTypoLineGap}) metrics differ and USE_TYPO_METRICS is off, so lines are spaced differently on each system.`,
      fixes: [
        { label: 'Use the hhea values everywhere', apply: (q) => setVerticalMetrics(q, { sTypoAscender: q.hhea.ascender, sTypoDescender: q.hhea.descender, sTypoLineGap: q.hhea.lineGap, fsSelection: q.os2.fsSelection | FS.USE_TYPO_METRICS }) },
        { label: 'Use the typo values everywhere', apply: (q) => setVerticalMetrics(q, { ascender: q.os2.sTypoAscender, descender: q.os2.sTypoDescender, lineGap: q.os2.sTypoLineGap, fsSelection: q.os2.fsSelection | FS.USE_TYPO_METRICS }) },
      ],
    });
  }

  yield; // 5. Characters a script needs (counted per script: 20 letters make a script "in" the font)
  const inFont = new Set([...perScript].filter(([, n]) => n >= 20).map(([id]) => id));
  const models = new Set([...inFont].map(id => SCRIPT_BY_ID[id].model));
  const bengali = perScript.get('Beng') || 0;
  const headCp = [0x0995, 0x0915, 0x0A15].find(cp => glyphFor(cp) >= 0);
  const kaBounds = headCp ? bounds[glyphFor(headCp)] : null;
  const headline = kaBounds ? Math.round(kaBounds.yMax) : Math.round(upm * 0.6);
  const space = p.glyphs[glyphFor(0x20)];
  const needed = [];
  const zero = (cp, label) => [cp, label, (q) => putGlyph(q, { unicodes: [cp], name: `uni${cp.toString(16).toUpperCase().padStart(4, '0')}`, advance: 0 }).project];
  const bar = (cp, label, name, bars = 1) => [cp, label, (q) => { const w = Math.round(upm * 0.075); const sb = Math.round(upm * 0.09); const gap = Math.round(upm * 0.1); return putGlyph(q, { unicodes: [cp], name, advance: bars * w + (bars - 1) * gap + 2 * sb, contours: Array.from({ length: bars }, (_, k) => rect(sb + k * (w + gap), 0, sb + k * (w + gap) + w, headline)) }).project; }];
  if (['Deva', 'Beng', 'Guru', 'Gujr', 'Orya'].some(id => inFont.has(id))) needed.push(bar(0x0964, 'Danda (।)', 'danda'), bar(0x0965, 'Double danda (॥)', 'dbldanda', 2));
  if (['indic', 'use', 'thai', 'arabic', 'hebrew', 'mongolian'].some(m => models.has(m))) {
    needed.push(
      [0x25CC, 'Dotted circle (◌), shown under a lone vowel sign or mark', (q) => { const d = dottedCircle(upm, q.os2.sxHeight || headline * 0.75); return putGlyph(q, { unicodes: [0x25CC], name: 'dottedcircle', advance: d.advance, contours: d.contours }).project; }],
      zero(0x200C, 'Zero width non-joiner'), zero(0x200D, 'Zero width joiner'),
    );
  }
  if (models.has('arabic') || models.has('hebrew')) needed.push(zero(0x200E, 'Left-to-right mark'), zero(0x200F, 'Right-to-left mark'));
  if (inFont.has('Arab')) needed.push([0x0640, 'Tatweel (kashida)', (q) => putGlyph(q, { unicodes: [0x0640], name: 'uni0640', advance: Math.round(upm * 0.3), contours: [rect(0, Math.round(upm * 0.05), Math.round(upm * 0.3), Math.round(upm * 0.11))] }).project]);
  if (inFont.has('Mong')) [0x180B, 0x180C, 0x180D, 0x180E].forEach(cp => needed.push(zero(cp, `Mongolian variation selector U+${cp.toString(16).toUpperCase()}`)));
  if (inFont.has('Thai') || inFont.has('Laoo') || inFont.has('Khmr') || inFont.has('Mymr')) needed.push(zero(0x200B, 'Zero width space (marks where lines may break)'));
  if (inFont.size) {
    needed.push([0x20, 'Space', (q) => putGlyph(q, { unicodes: [0x20], name: 'space', advance: Math.round(upm / 4) }).project]);
    needed.push([0xA0, 'No-break space', (q) => putGlyph(q, { unicodes: [0xA0], name: 'uni00A0', advance: space ? space.advance : Math.round(upm / 4) }).project]);
  }
  const scriptLabel = inFont.size === 1 ? SCRIPT_BY_ID[[...inFont][0]].name : 'this';
  const missing = needed.filter(([cp]) => !cps.has(cp));
  if (missing.length) {
    issues.push({
      id: 'missing-chars', severity: missing.some(([cp]) => cp === 0x0964 || cp === 0x20 || cp === 0x25CC) ? 'error' : 'warning',
      title: `${n(missing.length)} character${missing.length === 1 ? '' : 's'} that ${scriptLabel} text needs ${missing.length === 1 ? 'is' : 'are'} missing`,
      detail: `Missing: ${missing.map(([cp, label]) => `${label} U+${cp.toString(16).toUpperCase().padStart(4, '0')}`).join('; ')}. Without them, text falls back to another font or shows boxes. The fix adds simple versions you can reshape later; Add glyphs (Alt+N) makes empty ones to draw yourself.`,
      fixes: [{ label: `Add ${missing.length === 1 ? 'it' : `all ${missing.length}`}`, apply: (q) => missing.reduce((acc, [cp, , add]) => (acc.glyphs.some(g => g.unicodes.includes(cp)) ? acc : add(acc)), q) }] /* (pressed twice, the second time finds them there) */,
    });
  }

  yield; // 6. .notdef
  if (!bounds[0]) {
    issues.push({
      id: 'notdef', severity: 'warning', title: 'The missing-character glyph (.notdef) is empty',
      detail: 'Characters the font lacks then show as nothing at all, which hides the problem. A box makes them visible.',
      glyphs: [0],
      fixes: [{ label: 'Draw a box', apply: (q) => { const b = notdefBox(upm, headline); return setGlyphProps(q, 0, { contours: b.contours, components: [], advance: b.advance, edited: true, vars: null }); } }],
    });
  }

  yield; // 7. Mapped but empty
  const empty = p.glyphs.map((g, i) => (g.unicodes.length && !bounds[i] && needsDrawing(g, p) ? i : -1)).filter(i => i >= 0);
  if (empty.length) {
    if (madeHere) issues.push({ id: 'empty', severity: 'info', title: `${n(empty.length)} character${empty.length === 1 ? ' is' : 's are'} not drawn yet`, detail: 'Here they stay blank in text until you draw them. A download can leave them out, and then apps show them in another font (Export asks). The Progress page shows what to draw next.', glyphs: empty });
    else issues.push({ id: 'empty', severity: 'warning', title: `${n(empty.length)} character${empty.length === 1 ? ' has' : 's have'} no shape`, detail: 'These have a code point but draw nothing, so the character disappears from text.', glyphs: empty });
  }

  yield; // 7b. Rules that wait for a drawing (they are left out until then, see rules.js)
  const awaited = undrawnOutputs(p);
  if (awaited.size) issues.push({ id: 'rules-undrawn', severity: 'info', title: `${n(awaited.size)} glyph${awaited.size === 1 ? '' : 's'} your rules use ${awaited.size === 1 ? 'is' : 'are'} not drawn yet`, detail: 'Their rules do nothing until they are drawn, so the letters stay in the text.', glyphs: p.glyphs.flatMap((g, i) => (!g.removed && awaited.has(g.name) ? [i] : [])) });

  yield; // 7c. What will not work in text though the letters are drawn (gaps.js): the sign conjuncts are typed with, forms of joined letters
  featureGaps(p).forEach((g) => { issues.push({ id: `gap-${g.id}`, severity: 'warning', title: `${g.what}: ${g.why}`, detail: g.id.startsWith('sign') ? `In text the letters stay apart, here and in the downloaded font, until ${g.add ? 'the sign is added and drawn' : 'it is drawn'}. A character without a drawing is left out of the file, so no rule can read it.` : g.text, glyphs: g.draw }); });

  yield; // 8. Marks with width
  const classes = readGlyphClasses(p.raw.GDEF);
  const wideMarks = [...classes.entries()].filter(([gid, c]) => c === GLYPH_CLASS.MARK && p.glyphs[gid] && !p.glyphs[gid].removed && p.glyphs[gid].advance !== 0).map(([gid]) => gid);
  if (wideMarks.length) {
    issues.push({
      id: 'mark-width', severity: 'info', title: `${n(wideMarks.length)} combining mark${wideMarks.length === 1 ? ' has' : 's have'} a width`,
      detail: 'Vowel signs and other marks usually have zero width; with a width they can push the next letter along in some apps.',
      glyphs: listOf(wideMarks),
      fixes: [{ label: 'Set their width to 0', apply: (q) => partsFirst(q, wideMarks).reduce((acc, gid) => setSpacing(acc, gid, { advance: 0 }), q) }],
    });
  }

  yield; // 8b. A font for code: every glyph as wide as the others
  // (glyphs without a character that came with the font can belong to its proportional sister, as in MS Gothic)
  const grid = widthGrid(p); const cell = grid?.cell;
  const offGrid = grid ? listOf(p.glyphs.flatMap((g, i) => (i > 0 && !g.removed && (g.unicodes.length || g.edited) && g.advance && g.advance !== grid.fit(g.advance) && bounds[i] ? [i] : []))) : [];
  if (offGrid.length) {
    issues.push({
      id: 'mono-width', severity: 'warning', title: `${n(offGrid.length)} glyph${offGrid.length === 1 ? ' is' : 's are'} not ${n(cell)} wide, as the others of this monospaced font`,
      detail: 'The font says that all its glyphs have one width, so code editors set them on a grid and these stand out of place.',
      glyphs: offGrid,
      fixes: [{ label: `Make them all ${n(cell)} wide`, apply: (q) => partsFirst(q, offGrid).reduce((acc, gid) => { const b = inkBounds(acc, gid); return b ? setSpacing(acc, gid, { lsb: Math.round((cell - (b.xMax - b.xMin)) / 2), advance: cell }) : setSpacing(acc, gid, { advance: cell }); }, q) }],
    });
  }

  yield; // 9. Digits of different widths
  // every set of decimal digits in the font: Latin, Arabic-Indic, Persian, Devanagari, Bangla, Thai…
  zeros.map(z => [z, z === 0x30 ? 'Latin' : z === 0xFF10 ? 'Full-width' : z >= 0x1D7CE && z < 0x1D800 ? ['Bold', 'Double-struck', 'Sans-serif', 'Sans-serif bold', 'Monospace'][(z - 0x1D7CE) / 10] : SCRIPT_BY_ID[scriptOf(z)]?.name || 'Other']).forEach(([zero, label]) => {
    const ids = Array.from({ length: 10 }, (_, k) => glyphFor(zero + k)).filter(i => i >= 0);
    if (ids.length < 10) return;
    const widths = new Set(ids.map(i => p.glyphs[i].advance));
    if (widths.size > 1) {
      const max = Math.max(...widths);
      issues.push({
        id: `digits-${zero.toString(16)}`, severity: 'info', title: `${label} digits have different widths`,
        detail: 'Numbers in tables and prices won’t line up in columns. Equal widths (tabular figures) fix that; the glyphs are centred in the new width.',
        glyphs: ids,
        fixes: [{ label: `Make them all ${max} wide`, apply: (q) => partsFirst(q, ids).reduce((acc, gid) => { const b = inkBounds(acc, gid); if (!b) return setSpacing(acc, gid, { advance: max }); const lsb = Math.round((max - (b.xMax - b.xMin)) / 2); return setSpacing(acc, gid, { lsb, advance: max }); }, q) }],
      });
    }
  });

  yield; // 10. Contour direction
  if (!variable) {
    const wrong = [];
    for (let i = 0; i < p.glyphs.length; i++) { const g = p.glyphs[i]; if (!g.removed && !g.components?.length && g.contours.length) { if (turnedWrong(p, g).length) wrong.push(i); yield; } }
    if (wrong.length) {
      issues.push({
        id: 'direction', severity: 'info', title: `${n(wrong.length)} glyph${wrong.length === 1 ? ' has' : 's have'} contours drawn the wrong way round`,
        detail: 'Most apps still fill them correctly, but some printers and older systems leave holes or fill counters.',
        glyphs: wrong,
        fixes: [{ label: 'Correct the direction', apply: (q) => turnInMasters(q, wrong) }],
      });
    }
  }

  yield; // 11. OS/2 Unicode ranges (Windows uses them to pick fonts for a script)
  const missingBits = words.some((w, k) => (w & ~(os2.ulUnicodeRange?.[k] || 0)) !== 0);
  if (missingBits) {
    issues.push({
      id: 'unicode-ranges', severity: inFont.size > 1 || bengali >= 20 ? 'warning' : 'info', title: 'The font doesn’t declare all the scripts it covers',
      detail: 'Windows and Office read the OS/2 Unicode range bits to decide whether a font supports a script. If a script’s bit is off, Word may not offer the font for that script’s text.',
      fixes: [{ label: 'Set them from the characters', apply: (q) => setOS2(q, { ulUnicodeRange: unicodeRangeWords(new Set(q.glyphs.flatMap(g => g.unicodes))), ulCodePageRange: codePageWords(new Set(q.glyphs.flatMap(g => g.unicodes)), q.os2.ulCodePageRange) }) }],
    });
  }

  yield; // 12. Names
  const fam = getName(p.names, 1); const sub = getName(p.names, 2); const full = getName(p.names, 4); const ps = getName(p.names, 6);
  const missingNames = [!fam && 'family', !sub && 'style', !full && 'full name', !ps && 'PostScript name'].filter(Boolean);
  const badPs = ps && /^-|[^\x21-\x7E]|[[\](){}<>/%\s]/.test(ps);
  if (missingNames.length || badPs) {
    issues.push({
      id: 'names', severity: 'warning', title: missingNames.length ? `Missing names: ${missingNames.join(', ')}` : 'The PostScript name has characters it may not use',
      detail: 'Apps list and install fonts by these names. Missing or invalid ones can make the font fail to install or show up under the wrong name.',
      fixes: [{
        label: 'Fill them in from the family and style',
        apply: (q) => {
          const f = getName(q.names, 16) || getName(q.names, 1) || 'Untitled'; const s = getName(q.names, 17) || getName(q.names, 2) || 'Regular';
          // names that are fine stay as they are
          return setNames(q, { ...(!fam && { 1: f }), ...(!sub && { 2: s }), ...(!full && { 4: `${f} ${s}`.replace(/ Regular$/, '') || f }), ...((!ps || badPs) && { 6: psName(f, s) }) });
        },
      }],
    });
  }

  yield; // 13. Old tables that go stale
  if (p.raw.kern && p.raw.GPOS && !kernsByTable(p)) {
    issues.push({ id: 'kern-gpos', severity: 'info', title: 'Kerning is stored twice', detail: 'The font has an old kern table as well as GPOS kerning. Most apps use only GPOS and ignore the old table; a few old ones use only the old table, so spacing can differ.' });
  }
  // Colour pictures are kept as they were in the opened font, whatever is drawn here
  const pictures = ['CBDT', 'sbix', 'SVG '].some(t => p.raw[t]) ? listOf(p.glyphs.flatMap((g, i) => (g.edited && !g.removed ? [i] : []))) : [];
  if (pictures.length) issues.push({ id: 'old-pictures', severity: 'warning', title: `${n(pictures.length)} changed glyph${pictures.length === 1 ? '' : 's'} may still show the old colour picture`, detail: 'This font also holds colour pictures of its glyphs, which can’t be changed here. Apps that show colour use a glyph’s picture, if it has one, instead of the outline you changed.', glyphs: pictures });
  yield; // 14. Outline problems, point by point (FontLab FontAudit, FontForge Find Problems)
  if (!variable) {
    const byKind = new Map();
    for (let i = 0; i < p.glyphs.length; i++) {
      yield; const g = p.glyphs[i]; if (g.removed) continue;
      glyphOutlineProblems(g, off).forEach((x) => { if (!byKind.has(x.kind)) byKind.set(x.kind, new Map()); const m = byKind.get(x.kind); m.set(i, (m.get(i) || 0) + 1); });
    }
    OUTLINE_CHECKS.forEach((c) => {
      const m = byKind.get(c.id);
      if (!m) return;
      const gids = listOf([...m.keys()]);
      const spots = [...m.values()].reduce((a, b) => a + b, 0);
      issues.push({
        id: `outline-${c.id}`, severity: 'info', kind: 'outline', outline: c.id,
        title: `${c.label}: ${spots === gids.length ? '' : `${n(spots)} spots in `}${n(gids.length)} glyph${gids.length === 1 ? '' : 's'}`,
        detail: c.detail,
        glyphs: gids,
        fixes: c.fix ? [{ label: c.fix, apply: (q) => fixInMasters(q, gids, c.id) }] : undefined,
      });
    });
  }

  yield; // 15. Glyph names and code points
  if (!isOff(off, 'names')) {
    const seenName = new Map(); const dupNames = new Set();
    p.glyphs.forEach((g, i) => { if (g.removed) return; if (seenName.has(g.name)) { dupNames.add(i); dupNames.add(seenName.get(g.name)); } else seenName.set(g.name, i); });
    if (dupNames.size) {
      issues.push({ id: 'dup-names', severity: 'warning', title: `${n(dupNames.size)} glyphs share a name`, detail: 'Each glyph needs its own name. Rules, kerning and apps that copy text by glyph name pick the wrong one.', glyphs: listOf([...dupNames]),
        fixes: [{ label: 'Number the copies', apply: (q) => { const used = new Set(q.glyphs.flatMap(g => (g.removed ? [] : [g.name]))); const met = new Set(); /* (a copy takes no name that another glyph has) */ return q.glyphs.reduce((acc, g, i) => { if (g.removed) return acc; if (!met.has(g.name)) { met.add(g.name); return acc; } let k = 1; while (used.has(`${g.name}.${k}`)) k++; used.add(`${g.name}.${k}`); return setGlyphProps(acc, i, { name: `${g.name}.${k}` }); }, q); } }] });
    }
    const badNames = p.glyphs.map((g, i) => (i > 0 && !g.removed && g.name && !validGlyphName(g.name) ? i : -1)).filter(i => i >= 0);
    if (badNames.length) issues.push({ id: 'bad-names', severity: 'info', title: `${n(badNames.length)} glyph name${badNames.length === 1 ? ' isn’t' : 's aren’t'} allowed`, detail: `${GLYPH_NAME_RULE} Some tools refuse other names.`, glyphs: badNames });
  }
  if (!isOff(off, 'codes')) {
    const seen = new Map(); const dup = new Set();
    p.glyphs.forEach((g, i) => g.unicodes.forEach((cp) => { if (seen.has(cp) && seen.get(cp) !== i) { dup.add(i); dup.add(seen.get(cp)); } else seen.set(cp, i); }));
    if (dup.size) issues.push({ id: 'dup-codes', severity: 'warning', title: `${n(dup.size)} glyphs share a code point`, detail: 'Only one of them is used when that character is typed; the other is reachable only through rules.', glyphs: listOf([...dup]) });
  }

  yield; // 16. Kerning and groups that name glyphs the font doesn't have
  if (!isOff(off, 'kerning')) {
    const living = (q) => new Set(q.glyphs.filter(g => !g.removed).map(g => g.name));
    const src = sourceOf(p); const names = living(p);
    const groups = src.groups || {};
    const ok = (n) => (n.startsWith('@') ? !!groups[n] : names.has(n));
    const badPairs = [...Object.keys(src.kerning || {}).filter((k) => { const [l, r] = k.split('|'); return !ok(l) || !ok(r); }), ...Object.keys(contextsAdrift(p))];
    const badMembers = Object.entries(groups).filter(([, m]) => m.some(n => !names.has(n)));
    if (badPairs.length || badMembers.length) {
      issues.push({
        id: 'kern-missing', severity: 'warning', title: `Kerning names ${badPairs.length + badMembers.length === 1 ? 'a glyph' : 'glyphs'} the font doesn’t have`,
        detail: `${badPairs.length ? `${n(badPairs.length)} pair${badPairs.length === 1 ? '' : 's'}` : ''}${badPairs.length && badMembers.length ? ' and ' : ''}${badMembers.length ? `${n(badMembers.length)} group${badMembers.length === 1 ? '' : 's'}` : ''} point to glyphs that were deleted or renamed outside the editor. They do nothing.`,
        fixes: [{ label: 'Remove them', apply: (q) => {
          const s = sourceOf(q); const nm = living(q);
          const gr = Object.fromEntries(Object.entries(s.groups || {}).map(([k, m]) => [k, m.filter(n => nm.has(n))]).filter(([, m]) => m.length));
          const good = (n) => (n.startsWith('@') ? !!gr[n] : nm.has(n));
          const kerning = Object.fromEntries(Object.entries(s.kerning || {}).filter(([k]) => { const [l, r] = k.split('|'); return good(l) && good(r); }));
          return setSource(q, { groups: gr, kerning, ...(s.kernIn && { kernIn: Object.fromEntries(Object.entries(s.kernIn).filter(([k]) => k.split('|').every(good))) }) });
        } }],
      });
    }
  }
  return issues.map(x => ({ ...x, title: withMinus(x.title), detail: withMinus(x.detail), ...(x.fixes && { fixes: x.fixes.map(f => ({ ...f, label: withMinus(f.label) })) }) }));
};

export { wrongDirection };
