// Font checks: what's wrong, which glyphs, and how to fix it.

import { glyphBounds, inkBounds, resolveContours } from './project';
import { setVerticalMetrics, setSpacing, addGlyph, setOS2, setNames, setGlyphProps, setOutline } from './edits';
import { readGlyphClasses, GLYPH_CLASS } from './layout';
import { unicodeRangeWords, codePageWords } from './unicodeRanges';
import { wrongDirection } from './outline';
import { dottedCircle, rect, notdefBox } from './shapes';
import { getName } from './tables/name';
import { FS } from './tables/os2';
import { OUTLINE_CHECKS, glyphOutlineProblems, fixOutline } from './outlineChecks';
import { sourceOf, setSource } from './source';

const isFormat = (cp) => /[\p{Cf}\p{Zs}\p{Cc}]/u.test(String.fromCodePoint(cp));

/** Every glyph's resolved bounds (null for empty glyphs). */
export const allBounds = (p) => {
  const cache = new Map();
  return p.glyphs.map((_, i) => inkBounds(p, i, cache));
};

/** Where browsers cut a line with `line-height: 1`: the em box centred on hhea's ascent and descent. */
export const lineHeightOneBox = (p) => {
  const asc = p.hhea.ascender; const desc = p.hhea.descender;
  const half = (asc - desc - p.upm) / 2;
  return { top: asc - half, bottom: desc + half };
};

const glyphFor = (p, cp) => p.glyphs.findIndex(g => g.unicodes.includes(cp));
const listOf = (gids) => gids.slice().sort((a, b) => a - b);
const isOff = (off, id) => !!off && off.has(id);

/** Fix one kind of outline problem in the given glyphs. */
export const fixOutlineIn = (p, gids, kind) => gids.reduce((acc, gid) => {
  const g = acc.glyphs[gid];
  if (!g || g.components?.length) return acc;
  const contours = fixOutline(g.contours, kind);
  return contours === g.contours ? acc : setOutline(acc, gid, { contours });
}, p);

/** Checks the user can turn off (outline kinds and a few font-wide groups). */
export const CHECK_GROUPS = [
  ...OUTLINE_CHECKS.map(c => ({ id: c.id, label: c.label, group: 'Outlines' })),
  { id: 'names', label: 'Glyph names', group: 'Glyphs' },
  { id: 'codes', label: 'Code points used twice', group: 'Glyphs' },
  { id: 'kerning', label: 'Kerning to missing glyphs', group: 'Spacing' },
];

/**
 * Run every check.
 * @returns {{ id, severity: 'error'|'warning'|'info', title, detail, glyphs?: number[], fixes?: { label, apply: (p) => p }[] }[]}
 */
export const checkProject = (p, { off = null } = {}) => {
  const issues = [];
  const bounds = allBounds(p);
  const cps = new Set(p.glyphs.flatMap(g => g.unicodes));
  const { os2, hhea, upm } = p;
  const inked = bounds.map((b, i) => (b ? i : -1)).filter(i => i >= 0);
  const yMax = Math.max(0, ...inked.map(i => bounds[i].yMax));
  const yMin = Math.min(0, ...inked.map(i => bounds[i].yMin));
  const variable = !!p.raw.fvar;

  // 1. Cut off on Windows: outside usWinAscent / usWinDescent
  const winTop = os2.usWinAscent ?? hhea.ascender; const winBottom = -(os2.usWinDescent ?? -hhea.descender);
  const winCut = inked.filter(i => bounds[i].yMax > winTop + 1 || bounds[i].yMin < winBottom - 1);
  if (winCut.length) {
    issues.push({
      id: 'win-clip', severity: 'error',
      title: `${winCut.length} glyph${winCut.length === 1 ? ' is' : 's are'} cut off on Windows`,
      detail: `Windows draws nothing above the font's win ascent (${winTop}) or below its win descent (${-winBottom}). Raise the limits, or move or shrink these glyphs.`,
      glyphs: listOf(winCut),
      fixes: [{ label: `Raise the limits to ${Math.ceil(yMax)} / ${Math.ceil(-yMin)}`, apply: (q) => setVerticalMetrics(q, { usWinAscent: Math.ceil(Math.max(winTop, yMax)), usWinDescent: Math.ceil(Math.max(-winBottom, -yMin)) }) }],
    });
  }

  // 2. Taller than the line ("line-height: normal" in browsers uses hhea, or typo with USE_TYPO_METRICS)
  const useTypo = !!(os2.fsSelection & FS.USE_TYPO_METRICS);
  const lineTop = useTypo ? os2.sTypoAscender : hhea.ascender;
  const lineBottom = useTypo ? os2.sTypoDescender : hhea.descender;
  const lineCut = inked.filter(i => bounds[i].yMax > lineTop + 1 || bounds[i].yMin < lineBottom - 1);
  if (lineCut.length) {
    issues.push({
      id: 'line-clip', severity: 'warning',
      title: `${lineCut.length} glyph${lineCut.length === 1 ? ' reaches' : 's reach'} outside the line`,
      detail: `With line-height: normal a line runs from ${lineTop} to ${lineBottom} (${useTypo ? 'typo' : 'hhea'} metrics). In a box that hides overflow, such as a button or a one-line field, these glyphs get cut.`,
      glyphs: listOf(lineCut),
      fixes: [{
        label: 'Make the line fit every glyph',
        apply: (q) => {
          const asc = Math.ceil(Math.max(lineTop, yMax)); const desc = Math.floor(Math.min(lineBottom, yMin));
          // Keep hhea and typo in step when they agreed before
          const same = q.hhea.ascender === q.os2.sTypoAscender && q.hhea.descender === q.os2.sTypoDescender;
          if (useTypo || same) return setVerticalMetrics(q, { sTypoAscender: asc, sTypoDescender: desc, ...(same ? { ascender: asc, descender: desc } : {}) });
          return setVerticalMetrics(q, { ascender: asc, descender: desc });
        },
      }],
    });
  }

  // 3. line-height: 1
  const one = lineHeightOneBox(p);
  const oneCut = inked.filter(i => bounds[i].yMax > one.top + 1 || bounds[i].yMin < one.bottom - 1).filter(i => !lineCut.includes(i));
  if (oneCut.length) {
    issues.push({
      id: 'lh1-clip', severity: 'info',
      title: `${oneCut.length} glyph${oneCut.length === 1 ? '' : 's'} get cut with line-height: 1`,
      detail: `Many sites set line-height: 1 on buttons, badges and headings. The line is then one em tall, from ${Math.round(one.top)} to ${Math.round(one.bottom)} here, and a box that hides overflow cuts anything beyond it.`,
      glyphs: listOf(oneCut),
    });
  }

  // 4. Platforms disagree on line spacing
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

  // 5. Characters a script needs
  const bengali = [...cps].filter(c => c >= 0x0980 && c <= 0x09FF).length;
  const latin = [...cps].filter(c => (c >= 0x41 && c <= 0x5A) || (c >= 0x61 && c <= 0x7A)).length;
  const kaBounds = bounds[glyphFor(p, 0x0995)];
  const headline = kaBounds ? Math.round(kaBounds.yMax) : Math.round(upm * 0.6);
  const space = p.glyphs[glyphFor(p, 0x20)];
  const needed = [];
  if (bengali >= 20) {
    needed.push(
      [0x0964, 'Danda (।)', (q) => { const w = Math.round(upm * 0.075); const sb = Math.round(upm * 0.09); return addGlyph(q, { unicodes: [0x0964], name: 'danda', advance: w + 2 * sb, contours: [rect(sb, 0, sb + w, headline)] }); }],
      [0x0965, 'Double danda (॥)', (q) => { const w = Math.round(upm * 0.075); const sb = Math.round(upm * 0.09); const gap = Math.round(upm * 0.1); return addGlyph(q, { unicodes: [0x0965], name: 'dbldanda', advance: 2 * w + gap + 2 * sb, contours: [rect(sb, 0, sb + w, headline), rect(sb + w + gap, 0, sb + 2 * w + gap, headline)] }); }],
      [0x25CC, 'Dotted circle (◌), shown under a lone vowel sign', (q) => { const d = dottedCircle(upm, q.os2.sxHeight || headline * 0.75); return addGlyph(q, { unicodes: [0x25CC], name: 'dottedcircle', advance: d.advance, contours: d.contours }); }],
      [0x200C, 'Zero width non-joiner', (q) => addGlyph(q, { unicodes: [0x200C], name: 'uni200C', advance: 0 })],
      [0x200D, 'Zero width joiner', (q) => addGlyph(q, { unicodes: [0x200D], name: 'uni200D', advance: 0 })],
    );
  }
  if (bengali >= 20 || latin >= 20) {
    needed.push([0x20, 'Space', (q) => addGlyph(q, { unicodes: [0x20], name: 'space', advance: Math.round(upm / 4) })]);
    needed.push([0xA0, 'No-break space', (q) => addGlyph(q, { unicodes: [0xA0], name: 'uni00A0', advance: space ? space.advance : Math.round(upm / 4) })]);
  }
  const missing = needed.filter(([cp]) => !cps.has(cp));
  if (missing.length) {
    issues.push({
      id: 'missing-chars', severity: missing.some(([cp]) => cp === 0x0964 || cp === 0x20) ? 'error' : 'warning',
      title: `${missing.length} character${missing.length === 1 ? '' : 's'} that ${bengali >= 20 ? 'Bangla' : 'this'} text needs ${missing.length === 1 ? 'is' : 'are'} missing`,
      detail: `Missing: ${missing.map(([cp, label]) => `${label} U+${cp.toString(16).toUpperCase().padStart(4, '0')}`).join('; ')}. Without them, text falls back to another font or shows boxes. The fix adds simple versions you can reshape later, or you can bring them in from another font in Glyphs.`,
      fixes: [{ label: `Add ${missing.length === 1 ? 'it' : `all ${missing.length}`}`, apply: (q) => missing.reduce((acc, [, , add]) => add(acc), q) }],
    });
  }

  // 6. .notdef
  if (!bounds[0]) {
    issues.push({
      id: 'notdef', severity: 'warning', title: 'The missing-character glyph (.notdef) is empty',
      detail: 'Characters the font lacks then show as nothing at all, which hides the problem. A box makes them visible.',
      glyphs: [0],
      fixes: [{ label: 'Draw a box', apply: (q) => { const b = notdefBox(upm, headline); return setGlyphProps(q, 0, { contours: b.contours, components: [], advance: b.advance, edited: true, vars: null }); } }],
    });
  }

  // 7. Mapped but empty
  const empty = p.glyphs.map((g, i) => (g.unicodes.length && !bounds[i] && !g.unicodes.every(isFormat) ? i : -1)).filter(i => i >= 0);
  if (empty.length) {
    issues.push({ id: 'empty', severity: 'warning', title: `${empty.length} character${empty.length === 1 ? ' has' : 's have'} no shape`, detail: 'These have a code point but draw nothing, so the character disappears from text.', glyphs: empty });
  }

  // 8. Marks with width
  const classes = readGlyphClasses(p.raw.GDEF);
  const wideMarks = [...classes.entries()].filter(([gid, c]) => c === GLYPH_CLASS.MARK && p.glyphs[gid] && p.glyphs[gid].advance !== 0).map(([gid]) => gid);
  if (wideMarks.length) {
    issues.push({
      id: 'mark-width', severity: 'info', title: `${wideMarks.length} combining mark${wideMarks.length === 1 ? ' has' : 's have'} a width`,
      detail: 'Vowel signs and other marks usually have zero width; with a width they can push the next letter along in some apps.',
      glyphs: listOf(wideMarks),
      fixes: [{ label: 'Set their width to 0', apply: (q) => wideMarks.reduce((acc, gid) => setSpacing(acc, gid, { advance: 0 }), q) }],
    });
  }

  // 9. Digits of different widths
  [[0x30, 'Latin'], [0x09E6, 'Bangla']].forEach(([zero, label]) => {
    const ids = Array.from({ length: 10 }, (_, k) => glyphFor(p, zero + k)).filter(i => i >= 0);
    if (ids.length < 10) return;
    const widths = new Set(ids.map(i => p.glyphs[i].advance));
    if (widths.size > 1) {
      const max = Math.max(...widths);
      issues.push({
        id: `digits-${label}`, severity: 'info', title: `${label} digits have different widths`,
        detail: 'Numbers in tables and prices won’t line up in columns. Equal widths (tabular figures) fix that; the glyphs are centred in the new width.',
        glyphs: ids,
        fixes: [{ label: `Make them all ${max} wide`, apply: (q) => ids.reduce((acc, gid) => { const b = glyphBounds(acc, gid); if (!b) return setSpacing(acc, gid, { advance: max }); const lsb = Math.round((max - (b.xMax - b.xMin)) / 2); return setSpacing(acc, gid, { lsb, advance: max }); }, q) }],
      });
    }
  });

  // 10. Contour direction
  if (!variable) {
    const wrong = p.glyphs.map((g, i) => (!g.components?.length && g.contours.length && wrongDirection(g.contours).length ? i : -1)).filter(i => i >= 0);
    if (wrong.length) {
      issues.push({
        id: 'direction', severity: 'info', title: `${wrong.length} glyph${wrong.length === 1 ? ' has' : 's have'} contours drawn the wrong way round`,
        detail: 'Most apps still fill them correctly, but some printers and older systems leave holes or fill counters.',
        glyphs: wrong,
        fixes: [{ label: 'Correct the direction', apply: (q) => wrong.reduce((acc, gid) => { const g = acc.glyphs[gid]; const bad = new Set(wrongDirection(g.contours)); return setGlyphProps(acc, gid, { contours: g.contours.map((c, k) => (bad.has(k) ? [c[0], ...c.slice(1).reverse()] : c)), edited: true }); }, q) }],
      });
    }
  }

  // 11. OS/2 Unicode ranges (Windows uses them to pick fonts for a script)
  const words = unicodeRangeWords(cps);
  const missingBits = words.some((w, k) => (w & ~(os2.ulUnicodeRange?.[k] || 0)) !== 0);
  if (missingBits) {
    issues.push({
      id: 'unicode-ranges', severity: bengali >= 20 ? 'warning' : 'info', title: 'The font doesn’t declare all the scripts it covers',
      detail: 'Windows and Office read the OS/2 Unicode range bits to decide whether a font supports a script. If the Bengali bit is off, Word may not offer the font for Bangla text.',
      fixes: [{ label: 'Set them from the characters', apply: (q) => setOS2(q, { ulUnicodeRange: unicodeRangeWords(new Set(q.glyphs.flatMap(g => g.unicodes))), ulCodePageRange: codePageWords(new Set(q.glyphs.flatMap(g => g.unicodes)), q.os2.ulCodePageRange) }) }],
    });
  }

  // 12. Names
  const fam = getName(p.names, 1); const sub = getName(p.names, 2); const full = getName(p.names, 4); const ps = getName(p.names, 6);
  const missingNames = [!fam && 'family', !sub && 'style', !full && 'full name', !ps && 'PostScript name'].filter(Boolean);
  const badPs = ps && /[^\x21-\x7E]|[[\](){}<>/%\s]/.test(ps);
  if (missingNames.length || badPs) {
    issues.push({
      id: 'names', severity: 'warning', title: missingNames.length ? `Missing names: ${missingNames.join(', ')}` : 'The PostScript name has characters it may not use',
      detail: 'Apps list and install fonts by these names. Missing or invalid ones can make the font fail to install or show up under the wrong name.',
      fixes: [{
        label: 'Fill them in from the family and style',
        apply: (q) => {
          const f = getName(q.names, 16) || getName(q.names, 1) || 'Untitled'; const s = getName(q.names, 17) || getName(q.names, 2) || 'Regular';
          return setNames(q, { 1: getName(q.names, 1) || f, 2: getName(q.names, 2) || s, 4: `${f} ${s}`.replace(/ Regular$/, '') || f, 6: `${f}-${s}`.replace(/[^\x21-\x7E]|[[\](){}<>/%\s]/g, '').slice(0, 63) });
        },
      }],
    });
  }

  // 13. Old tables that go stale
  if (p.raw.kern && p.raw.GPOS) {
    issues.push({ id: 'kern-gpos', severity: 'info', title: 'Kerning is stored twice', detail: 'The font has an old kern table as well as GPOS kerning. Most apps use only GPOS and ignore the old table; a few old ones use only the old table, so spacing can differ.' });
  }
  // 14. Outline problems, point by point (FontLab FontAudit, FontForge Find Problems)
  if (!variable) {
    const byKind = new Map();
    p.glyphs.forEach((g, i) => {
      glyphOutlineProblems(g, off).forEach((x) => { if (!byKind.has(x.kind)) byKind.set(x.kind, new Map()); const m = byKind.get(x.kind); m.set(i, (m.get(i) || 0) + 1); });
    });
    OUTLINE_CHECKS.forEach((c) => {
      const m = byKind.get(c.id);
      if (!m) return;
      const gids = listOf([...m.keys()]);
      const spots = [...m.values()].reduce((a, b) => a + b, 0);
      issues.push({
        id: `outline-${c.id}`, severity: 'info', kind: 'outline', outline: c.id,
        title: `${c.label}: ${spots === gids.length ? '' : `${spots} spots in `}${gids.length} glyph${gids.length === 1 ? '' : 's'}`,
        detail: c.detail,
        glyphs: gids,
        fixes: c.fix ? [{ label: c.fix, apply: (q) => fixOutlineIn(q, gids, c.id) }] : undefined,
      });
    });
  }

  // 15. Glyph names and code points
  if (!isOff(off, 'names')) {
    const seenName = new Map(); const dupNames = new Set();
    p.glyphs.forEach((g, i) => { if (seenName.has(g.name)) { dupNames.add(i); dupNames.add(seenName.get(g.name)); } else seenName.set(g.name, i); });
    if (dupNames.size) {
      issues.push({ id: 'dup-names', severity: 'warning', title: `${dupNames.size} glyphs share a name`, detail: 'Each glyph needs its own name. Rules, kerning and apps that copy text by glyph name pick the wrong one.', glyphs: listOf([...dupNames]),
        fixes: [{ label: 'Number the copies', apply: (q) => { const used = new Set(); return q.glyphs.reduce((acc, g, i) => { if (!used.has(g.name)) { used.add(g.name); return acc; } let k = 1; while (used.has(`${g.name}.${k}`)) k++; used.add(`${g.name}.${k}`); return setGlyphProps(acc, i, { name: `${g.name}.${k}` }); }, q); } }] });
    }
    const badNames = p.glyphs.map((g, i) => (i > 0 && g.name && (!/^[A-Za-z_.][A-Za-z0-9_.]*$/.test(g.name) || g.name.length > 63) && g.name !== '.notdef' ? i : -1)).filter(i => i >= 0);
    if (badNames.length) issues.push({ id: 'bad-names', severity: 'info', title: `${badNames.length} glyph name${badNames.length === 1 ? ' has' : 's have'} characters that aren’t allowed`, detail: 'Glyph names should use only A–Z, a–z, 0–9, dot and underscore, start with a letter, and be at most 63 long. Some tools refuse other names.', glyphs: badNames });
  }
  if (!isOff(off, 'codes')) {
    const seen = new Map(); const dup = new Set();
    p.glyphs.forEach((g, i) => g.unicodes.forEach((cp) => { if (seen.has(cp) && seen.get(cp) !== i) { dup.add(i); dup.add(seen.get(cp)); } else seen.set(cp, i); }));
    if (dup.size) issues.push({ id: 'dup-codes', severity: 'warning', title: `${dup.size} glyphs share a code point`, detail: 'Only one of them is used when that character is typed; the other is reachable only through rules.', glyphs: listOf([...dup]) });
  }

  // 16. Kerning and groups that name glyphs the font doesn't have
  if (!isOff(off, 'kerning')) {
    const src = sourceOf(p); const names = new Set(p.glyphs.map(g => g.name));
    const groups = src.groups || {};
    const ok = (n) => (n.startsWith('@') ? !!groups[n] : names.has(n));
    const badPairs = Object.keys(src.kerning || {}).filter((k) => { const [l, r] = k.split('|'); return !ok(l) || !ok(r); });
    const badMembers = Object.entries(groups).filter(([, m]) => m.some(n => !names.has(n)));
    if (badPairs.length || badMembers.length) {
      issues.push({
        id: 'kern-missing', severity: 'warning', title: `Kerning names ${badPairs.length + badMembers.length === 1 ? 'a glyph' : 'glyphs'} the font doesn’t have`,
        detail: `${badPairs.length ? `${badPairs.length} pair${badPairs.length === 1 ? '' : 's'}` : ''}${badPairs.length && badMembers.length ? ' and ' : ''}${badMembers.length ? `${badMembers.length} group${badMembers.length === 1 ? '' : 's'}` : ''} point to glyphs that were deleted or renamed outside the editor. They do nothing.`,
        fixes: [{ label: 'Remove them', apply: (q) => {
          const s = sourceOf(q); const nm = new Set(q.glyphs.map(g => g.name));
          const gr = Object.fromEntries(Object.entries(s.groups || {}).map(([k, m]) => [k, m.filter(n => nm.has(n))]).filter(([, m]) => m.length));
          const good = (n) => (n.startsWith('@') ? !!gr[n] : nm.has(n));
          const kerning = Object.fromEntries(Object.entries(s.kerning || {}).filter(([k]) => { const [l, r] = k.split('|'); return good(l) && good(r); }));
          return setSource(q, { groups: gr, kerning });
        } }],
      });
    }
  }
  return issues;
};

export { wrongDirection };
export const SEVERITY_ORDER = { error: 0, warning: 1, info: 2 };
export { resolveContours };
