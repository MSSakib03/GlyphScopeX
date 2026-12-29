// Recipes (FontLab "glyph recipes", Glyphs "components from names"): how a glyph is built from
// others. Written in the glyph's inspector or suggested from Unicode:
//
//   = A + acutecomb        a base and a mark, the mark placed on the base's anchor
//   = f & i                parts side by side, like typed text
//   = A + acutecomb@0,30   a part moved by x,y
//   = f & i ^560           the width
//   = Á                    characters can stand for their glyphs
//   = o +^ dot, = o +_ dot a part put over or under the ink of what is there, in the middle
//   = n*x, = n*y, = n*xy   a part mirrored left to right, top to bottom, or both (turned round)
//
// Building makes components (linked: the glyph follows its parts) or plain outlines.

import { replaceGlyphs, decompose } from './edits';
import { resolveContours, inkBounds, hasInk } from './project';
import { DAGESH, LEFT_SIGNS, NUKTA, SPACING, drawnMark, letterOf, placeOf, spotFor, staysAbove } from './accentSpots';
import { layoutBuilt } from './families';
import { exactBounds } from './outline';
import { leanOf } from './anchors';
import { scriptOf } from './scripts';
import { masterAsProject, masterGlyph, masterProjects, mastersOf } from './masters';
import { designsOn, drawnBefore, partsPlaced, underDesigns, withDesigns } from './designs';
import { drawnOf } from './headStyle';

/** Names of combining marks, for glyphs without a character. */
const MARK_NAMES = { 0x300: 'grave', 0x301: 'acute', 0x302: 'circumflex', 0x303: 'tilde', 0x304: 'macron', 0x306: 'breve', 0x307: 'dotaccent', 0x308: 'dieresis', 0x30A: 'ring', 0x30B: 'hungarumlaut', 0x30C: 'caron', 0x327: 'cedilla', 0x328: 'ogonek', 0x326: 'commaaccent', 0x323: 'dotbelow', 0x312: 'commaturnedabove', 0x31B: 'horn' };
const COMBINING = new Map([...Object.entries(SPACING).map(([m, cp]) => [cp, Number(m)]), [0x2019, 0x2019]]);
const markOfName = (name) => { const root = name.split('.')[0].replace(/comb$/, ''); return Number(Object.keys(MARK_NAMES).find(m => MARK_NAMES[m] === root)) || null; };

const byNameMap = (p) => { const m = new Map(); p.glyphs.forEach((g, i) => { if (!g.removed && !m.has(g.name)) m.set(g.name, i); }); return m; };
/** Names and characters of a font, to pass along when many recipes are worked out. */
const mapsOf = (p) => ({ names: byNameMap(p), codes: byCodeMap(p) });
const byCodeMap = (p) => { const m = new Map(); p.glyphs.forEach((g, i) => { if (!g.removed) g.unicodes.forEach(cp => { if (!m.has(cp)) m.set(cp, i); }); }); return m; };

/** Parse a recipe. Returns { parts: [{ ref, join, dx, dy }], width } or { error }. */
export const parseRecipe = (text) => {
  let s = (text || '').trim();
  if (!s) return { error: 'Empty recipe' };
  if (s.startsWith('=')) s = s.slice(1).trim();
  let width = null;
  const w = /(?<!\+)\^\s*(-?\d+)\s*$/.exec(s);
  if (w) { width = Number(w[1]); s = s.slice(0, w.index).trim(); }
  const parts = [];
  // (+ and & by themselves, where a part is due, are the characters: ± from + and −)
  const joinAt = /(\+[\^_]|[+&])?\s*/y; const partAt = /[+&](?:\*(?:xy|x|y))?(?:@-?\d+,-?\d+)?(?=\s|$)|[^\s+&]+/y;
  let at0 = 0; let first = true;
  while (at0 < s.length) {
    let join = '&'; if (!first) { joinAt.lastIndex = at0; const j = joinAt.exec(s); [, join] = j; at0 += j[0].length; if (!join) return { error: 'Join parts with + (mark on the base) or & (side by side).' }; }
    partAt.lastIndex = at0; const m = partAt.exec(s); if (!m) return { error: 'A part has no name.' }; at0 = partAt.lastIndex; while (/\s/.test(s[at0] || '')) at0++;
    let [ref] = m; let dx = 0; let dy = 0;
    const at = /@(-?\d+),(-?\d+)$/.exec(ref);
    if (at) { dx = Number(at[1]); dy = Number(at[2]); ref = ref.slice(0, at.index); }
    const turned = /^(.+)\*(xy|x|y)$/.exec(ref); if (turned) [, ref] = turned;
    if (!ref) return { error: 'A part has no name.' };
    if (turned && join === '+' && !first) return { error: 'A mirrored part goes over (+^), under (+_) or beside (&) the others.' };
    parts.push({ ref, join: first ? '&' : join, dx, dy, ...(turned && { flip: turned[2] }) });
    first = false;
  }
  if (!parts.length) return { error: 'No parts' };
  return { parts, width };
};

/** The glyph a recipe part names: a glyph name, or one character for its glyph. */
const resolveRef = (p, ref, names, codes) => {
  if (names.has(ref)) return names.get(ref);
  const chars = [...ref];
  if (chars.length === 1) { const g = codes.get(ref.codePointAt(0)); if (g !== undefined) return g; }
  if (/^uni[0-9A-Fa-f]{4,6}$|^u[0-9A-Fa-f]{5,6}$/.test(ref)) { const g = codes.get(parseInt(ref.replace(/^uni|^u/, ''), 16)); if (g !== undefined) return g; }
  return null;
};

/** Where a part joined with + goes on its base: by its character or its name, else by where it is drawn. */
const placeOn = (p, base, gid) => {
  const g = p.glyphs[gid]; const b = p.glyphs[base]; const cp = g.unicodes[0] ?? p.glyphs.find(x => !x.removed && x.name === g.name.split('.')[0])?.unicodes[0];
  const mark = COMBINING.get(cp) ?? (cp !== undefined && /\p{M}/u.test(String.fromCodePoint(cp)) ? cp : markOfName(g.name)); const letter = b.unicodes[0] ?? p.glyphs.find(x => !x.removed && x.name === b.name.split('.')[0])?.unicodes[0] ?? 0;
  if (mark) return placeOf(letter, mark);
  const ink = inkBounds(p, gid); return ink && (ink.yMin + ink.yMax) / 2 < (p.os2.sxHeight || p.upm * 0.5) / 2 ? 'below' : 'above';
};

/** Where the mark's anchor meets the base's: [dx, dy] for the mark, or null with no shared anchor group. Points worked out from the ink are left to accentSpots.js. */
const anchorOffset = (p, baseGid, markGid, kinds = ['base', 'mark']) => {
  const b = p.glyphs[baseGid]?.name; const m = p.glyphs[markGid]?.name;
  for (const c of p.anchors || []) {
    if (!kinds.includes(c.kind)) continue;
    const ba = c.bases?.[b]; const ma = c.marks?.[m];
    if (c.auto && !c.own?.bases?.includes(b) && !c.own?.marks?.includes(m)) continue;
    if (ba && ma) return [ba[0] - ma[0], ba[1] - ma[1]];
  }
  return null;
};

/** A part mirrored within its own width (x) and its own ink (y), as the numbers of a component. */
const mirrorOf = (p, gid, flip) => { if (!flip) return null; const b = inkBounds(p, gid); const x = flip.includes('x'); const y = flip.includes('y'); return { a: x ? -1 : 1, d: y ? -1 : 1, mx: x ? p.glyphs[gid].advance : 0, my: y && b ? Math.round(b.yMin + b.yMax) : 0 }; };
/** The ink of a component where it stands; in a font that leans (`tan`), with all of it stood upright. */
const inkOf = (p, c, tan) => { if (tan) return exactBounds(resolveContours(p, c.glyph).map(l => l.map((q) => { const y = q.y * (c.d ?? 1) + c.dy; return { ...q, x: q.x * (c.a ?? 1) + c.dx - tan * y, y }; }))); const b = inkBounds(p, c.glyph); if (!b) return null; const xs = [b.xMin, b.xMax].map(v => v * (c.a ?? 1) + c.dx); const ys = [b.yMin, b.yMax].map(v => v * (c.d ?? 1) + c.dy); return { xMin: Math.min(...xs), xMax: Math.max(...xs), yMin: Math.min(...ys), yMax: Math.max(...ys) }; };

/**
 * Lay out a recipe: the components with their offsets and the width.
 * @returns {{ components: { glyph, dx, dy }[], width: number, missing: string[], placed: ('anchor'|'centred'|'side')[] } | { error }}
 */
export const layoutRecipe = (p, recipe, { names, codes } = mapsOf(p)) => {
  const r = typeof recipe === 'string' ? parseRecipe(recipe) : recipe;
  if (r.error) return r;
  const missing = []; const tan = leanOf(p);
  const comps = []; const placed = [];
  let x = 0; let base = null; let seat = null; let baseX = 0; let off = [0, 0]; let turned = false; let on = []; // seat: the base's component; off: how far it was moved by hand, which its marks go along with; on: those of the marks it has so far
  const mark = (gid, dx, dy, how) => { const c = { glyph: gid, dx, dy }; comps.push(c); on.push(c); placed.push(how); };
  r.parts.forEach((part) => {
    const gid = resolveRef(p, part.ref, names, codes);
    if (gid === null) { missing.push(part.ref); return; }
    const g = p.glyphs[gid]; const turn = mirrorOf(p, gid, part.flip);
    if (base !== null && (part.join === '+^' || part.join === '+_')) { // over or under the ink of what is there, in its middle
      const there = [seat, ...on].map(c => inkOf(p, c, tan)).filter(Boolean); const c = { glyph: gid, dx: turn?.mx || 0, dy: turn?.my || 0, ...(turn && { a: turn.a, d: turn.d }) }; const own = inkOf(p, c, tan); const gap = Math.round(p.upm * 0.04);
      if (own && there.length) { const l = Math.min(...there.map(b => b.xMin)); const h = Math.max(...there.map(b => b.xMax)); const up = Math.round(part.join === '+^' ? Math.max(...there.map(b => b.yMax)) + gap - own.yMin : Math.min(...there.map(b => b.yMin)) - gap - own.yMax); c.dx += Math.round((l + h) / 2 - (own.xMin + own.xMax) / 2 + tan * up); c.dy += up; }
      c.dx += part.dx; c.dy += part.dy; comps.push(c); on.push(c); placed.push('centred'); return;
    }
    if (part.join === '&' || base === null) {
      seat = { glyph: gid, dx: Math.round(x + part.dx + (turn?.mx || 0)), dy: part.dy + (turn?.my || 0), ...(turn && { a: turn.a, d: turn.d }) }; comps.push(seat);
      placed.push('side');
      base = gid; baseX = x; off = [part.dx, part.dy]; turned = !!turn; on = [];
      x += g.advance;
      return;
    }
    const moved = part.dx || part.dy; // placed by hand, counted from where it stands on the base
    // a second mark: on the anchor of the mark before it
    if (!moved) for (const m of on.slice().reverse()) { const to = anchorOffset(p, m.glyph, gid, ['mark']); if (to) { mark(gid, Math.round(m.dx + to[0]), Math.round(m.dy + to[1]), 'anchor'); return; } }
    const at = turned ? null : anchorOffset(p, base, gid); // (the points of a letter are not where a mirrored one has its top)
    if (at) {
      let mx = Math.round(baseX + off[0] + at[0] + part.dx); let my = Math.round(off[1] + at[1] + part.dy); const at0 = my; const mb = inkBounds(p, gid); const bb = inkBounds(p, base);
      // two marks on one anchor: the second goes clear of the first
      if (!moved && mb && bb) { const up = my + (mb.yMin + mb.yMax) / 2 > off[1] + (bb.yMin + bb.yMax) / 2; const gap = Math.round(p.upm * 0.04); on.map(m => ({ m, b: inkBounds(p, m.glyph) })).filter(({ b }) => b).sort((a, b) => (up ? 1 : -1) * (a.m.dy + a.b.yMin - b.m.dy - b.b.yMin)).forEach(({ m, b }) => {
        if (mx + mb.xMax <= m.dx + b.xMin || mx + mb.xMin >= m.dx + b.xMax || my + mb.yMax <= m.dy + b.yMin || my + mb.yMin >= m.dy + b.yMax) return;
        my = Math.round(up ? m.dy + b.yMax + gap - mb.yMin : m.dy + b.yMin - gap - mb.yMax);
      }); mx += Math.round(tan * (my - at0)); }
      mark(gid, mx, my, 'anchor'); return;
    }
    // else by the ink, clear of the marks there are
    const where = placeOn(p, base, gid); const name = (i) => p.glyphs[i].name; const plain = turned ? resolveContours(p, base).map(c => c.map(q => ({ ...q, x: q.x * seat.a + seat.dx - baseX - off[0], y: q.y * seat.d + seat.dy - off[1] }))) : resolveContours(p, base); const m = resolveContours(p, gid);
    const inBowl = (p.glyphs[base].unicodes.some(cp => scriptOf(cp) === 'Arab') || p.glyphs[gid].unicodes.some(cp => NUKTA.has(cp) || cp === DAGESH)) && !on.length && !turned ? layoutBuilt(p, { base: name(base), mark: name(gid), n: 1, at: where })?.components[1] : null;
    const whole = moved || !on.length ? plain : [...plain, ...on.flatMap(o => resolveContours(p, o.glyph).map(c => c.map(q => ({ ...q, x: q.x + o.dx - baseX - off[0], y: q.y + o.dy - off[1] }))))];
    const letter = turned ? plain : on.length && !moved ? letterOf(p, base, plain, codes) : letterOf(p, base, whole, codes); const { advance } = p.glyphs[base];
    const front = where === 'side' && p.glyphs[gid].unicodes.some(cp => LEFT_SIGNS.has(cp)) ? p.glyphs[gid].advance : 0; // (কি: the letter makes room for the sign before it)
    const s = front ? { dx: 0, dy: 0, by: front, advance } : inBowl ? { ...inBowl, by: 0, advance } : spotFor(p, { whole, letter, advance, mark: m, at: where }) || { dx: 0, dy: 0, by: 0, advance };
    if (s.by) { comps.forEach((c) => { if (c === seat || on.includes(c)) c.dx += s.by; }); baseX += s.by; }
    x = Math.max(x + s.by, baseX - s.by + s.advance + (where === 'side' ? p.glyphs[gid].advance : 0));
    mark(gid, Math.round(baseX - s.by + off[0] + s.dx + part.dx), Math.round(off[1] + s.dy + part.dy), 'centred');
  });
  if (missing.length) return { error: `Not in the font: ${missing.join(', ')}`, missing };
  return { components: comps, width: Math.max(0, r.width ?? Math.round(x)), placed };
};

/** Whether glyph `from` is drawn with glyph `gid` somewhere among its parts. */
const madeOf = (p, from, gid, seen = new Set()) => from === gid || (!seen.has(from) && !!seen.add(from) && (p.glyphs[from]?.components || []).some(c => madeOf(p, c.glyph, gid, seen)));

/** Where the parts of a recipe stand and how wide it is in the other masters, by the drawings there: name → { contours, advance, parts }. A master where it is as in the main one is left out: it goes by that one. */
const placesInMasters = (p, recipe, lay) => {
  const { masters } = mastersOf(p); if (!masters.length) return {}; const there = masterProjects(p); const names = new Set(lay.components.map(c => p.glyphs[c.glyph].name));
  const hand = (p.anchors || []).some(c => c.auto && [...(c.own?.bases || []), ...(c.own?.marks || [])].some(n => names.has(n))); // (a place set by hand is elsewhere there)
  return Object.fromEntries(masters.flatMap(({ name, adjust }, i) => {
    if (adjust) return []; const own = layoutRecipe(hand ? masterAsProject(p, name) : there[i + 1], recipe);
    if (own.error || own.components.length !== lay.components.length || (own.width === lay.width && own.components.every((c, k) => c.dx === lay.components[k].dx && c.dy === lay.components[k].dy))) return [];
    return [[name, { contours: [], advance: own.width, parts: own.components.map(({ dx, dy }) => ({ dx, dy })) }]];
  }));
};

/**
 * Build glyph `gid` from its recipe. Linked keeps components (the glyph follows its parts);
 * otherwise the outlines are copied in. In a font with other masters the parts stand in each as
 * its drawings ask for; a drawing the glyph had there goes with the main one.
 */
export const buildFromRecipe = (p, gid, recipe, { linked = true } = {}) => {
  // with designs on it is put together of the drawings, and goes with the designs like its letters, there and back
  const bare = drawnBefore(p); const lay = layoutRecipe(bare, recipe);
  if (lay.error) return { project: p, error: lay.error };
  if (lay.components.some(c => c.glyph === gid)) return { project: p, error: 'A glyph can’t be built from itself.' };
  const round = lay.components.find(c => madeOf(p, c.glyph, gid));
  if (round) return { project: p, error: `${p.glyphs[round.glyph].name} is itself built from this glyph.` };
  const g = p.glyphs[gid];
  const components = lay.components.map(c => ({ glyph: c.glyph, dx: c.dx, dy: c.dy, a: c.a ?? 1, b: 0, c: 0, d: c.d ?? 1, flags: 0x0004, match: null }));
  const drawn = g.contours?.length ? [] : Object.entries(g.meta?.masters || {}).filter(([, m]) => m.contours.length); const masters = { ...placesInMasters(bare, recipe, lay), ...Object.fromEntries(drawn) };
  const { masters: _, designed: _was, ...rest } = g.meta || {}; const meta = { ...rest, recipe: typeof recipe === 'string' ? recipe.trim() : undefined, ...(Object.keys(masters).length && { masters }) };
  let next = replaceGlyphs(p, new Map([[gid, { ...g, contours: [], components, advance: lay.width, edited: true, instructions: null, vars: null, meta }]]));
  if (bare === p) { if (!linked) next = decompose(next, gid); } else if (linked) next = partsPlaced(next, designsOn(p), [gid]);
  else next = withDesigns(replaceGlyphs(next, new Map([[gid, decompose(drawnBefore(next), gid).glyphs[gid]]])), [gid]).project;
  return { project: next, placed: lay.placed };
};

/** A recipe from the character's Unicode decomposition (Á = A + acute), or from a ligature name (f_i = f & i). */
export const suggestRecipe = (p, gid) => (p.glyphs[gid] ? recipeFor(p, p.glyphs[gid], mapsOf(p)) : null);
const recipeFor = (p, g, { names, codes }) => {
  const nameOf = (cp) => { const i = codes.get(cp); return i === undefined ? null : p.glyphs[i].name; };
  const cp = g.unicodes[0];
  if (cp !== undefined) {
    const nfd = String.fromCodePoint(cp).normalize('NFD');
    const cps = [...nfd].map(c => c.codePointAt(0));
    if (cps.length > 1) {
      const base = nameOf(cps[0]);
      if (!base) return null;
      const marks = cps.slice(1).map(m => drawnMark(cp, m)).map((m) => {
        const own = nameOf(m); if (own) return own;
        const said = MARK_NAMES[m];
        if (names.has(`${said}comb`)) return `${said}comb`;
        if (nameOf(SPACING[m])) return nameOf(SPACING[m]);
        return names.has(said) ? said : null;
      });
      if (marks.some(m => !m)) return null;
      // i and j lose their dot under a mark above
      const above = cps.slice(1).some(staysAbove);
      let b = base;
      if (above && (cps[0] === 0x69 || cps[0] === 0x456)) b = nameOf(0x131) || (names.has('dotlessi') ? 'dotlessi' : base);
      if (above && (cps[0] === 0x6A || cps[0] === 0x458)) b = nameOf(0x237) || (names.has('dotlessj') ? 'dotlessj' : base);
      return `= ${[b, ...marks].join(' + ')}`;
    }
  }
  if (g.name.includes('_') && !g.name.startsWith('_')) {
    const parts = g.name.split('.')[0].split('_');
    if (parts.length > 1 && parts.every(x => names.has(x))) return `= ${parts.join(' & ')}`;
  }
  return null;
};

// Blocks with letters that decompose into a letter and marks (Unicode NFD)
const BUILDABLE = [
  [0xC0, 0x24F], [0x1E00, 0x1EFF], // Latin, Latin Extended, Vietnamese
  [0x0386, 0x03CE], [0x1F00, 0x1FFE], // Greek with tonos and polytonic Greek
  [0x0400, 0x04FF], [0x0500, 0x052F], // Cyrillic
  [0x0622, 0x0626], [0x06C0, 0x06D3], // Arabic letters with madda or hamza
  [0x0929, 0x0934], [0x0958, 0x095F], [0x09DC, 0x09DF], [0x0A33, 0x0A5E], [0x0B5C, 0x0B5D], [0x0B94, 0x0B94], // Indic letters with nukta
];

const buildable = () => BUILDABLE.flatMap(([a, b]) => Array.from({ length: b - a + 1 }, (_, i) => a + i));
/**
 * Letters with accents or marks (Latin, Greek, Cyrillic, Arabic, Indic nukta forms) that this font could build from its own
 * parts: first those that are in the font and not drawn yet (gid), then those that are not in it.
 * @returns {{ cp: number, recipe: string, gid?: number }[]}
 */
export const buildableCharacters = (p) => {
  const maps = mapsOf(p); const { codes } = maps;
  const out = [];
  for (const cp of buildable()) {
    const gid = codes.get(cp); const g = p.glyphs[gid]; if (g && hasInk(p, g)) continue;
    const nfd = String.fromCodePoint(cp).normalize('NFD');
    if ([...nfd].length < 2) continue;
    const recipe = g?.meta?.recipe || recipeFor(p, { name: '', unicodes: [cp] }, maps); // (one written by hand is meant)
    if (!recipe) continue;
    const lay = layoutRecipe(p, recipe, maps);
    if (lay.error) continue;
    // every part must have a drawing
    if (lay.components.some(c => c.glyph === gid || !resolveContours(p, c.glyph).length)) continue;
    out.push(g ? { cp, recipe, gid } : { cp, recipe });
  }
  return [...out.filter(x => x.gid !== undefined), ...out.filter(x => x.gid === undefined)];
};
/** Letters with accents that are in the font and still not drawn, once those that can be built are: a letter or mark of theirs is missing. */
export const waitingAccents = (p, list = buildableCharacters(p)) => { const { codes } = mapsOf(p); const can = new Set(list.map(x => x.cp)); return buildable().filter(cp => codes.has(cp) && !can.has(cp) && !hasInk(p, p.glyphs[codes.get(cp)]) && [...String.fromCodePoint(cp).normalize('NFD')].length > 1); };

/**
 * What such letters wait for: the letters and marks they are made of that are not drawn or not in the font.
 * @returns {{ cp: number, gid: number, lacks: { cp: number, gid?: number }[] }[]} `lacks` is empty when every part is there
 */
export const lacksOfAccents = (p, cps) => {
  const { codes, names } = mapsOf(p); const drawn = (gid) => gid !== undefined && hasInk(p, p.glyphs[gid]);
  return cps.map((cp) => {
    const [base, ...marks] = [...String.fromCodePoint(cp).normalize('NFD')].map(c => c.codePointAt(0)); const lacks = [];
    if (!drawn(codes.get(base))) lacks.push({ cp: base, gid: codes.get(base) });
    marks.map(m => drawnMark(cp, m)).forEach((m) => { // the first there is, as the recipe takes it: the mark itself, else the accent that stands alone
      const has = [codes.get(m), names.get(`${MARK_NAMES[m]}comb`), codes.get(SPACING[m]), names.get(MARK_NAMES[m])].filter(i => i !== undefined);
      if (!drawn(has[0]) && !lacks.some(l => l.cp === m)) lacks.push({ cp: has.length && codes.get(m) === undefined && codes.get(SPACING[m]) === has[0] ? SPACING[m] : m, gid: has[0] });
    });
    return { cp, gid: codes.get(cp), lacks: lacks.map(l => (l.gid === undefined ? { cp: l.cp } : l)) };
  });
};

// ---------------------------------------------------------------------------
// Detect composites: glyphs whose contours are exact copies of other glyphs
// ---------------------------------------------------------------------------

const contourKey = (c) => { const o = c[0]; return c.map(pt => `${pt.x - o.x},${pt.y - o.y},${pt.on ? 1 : 0}`).join(' '); };

/**
 * Glyphs whose whole outline is made of exact, moved copies of other glyphs' outlines
 * (FontLab "Detect composites"). Returns [{ gid, parts: [{ glyph, dx, dy }], masters? }]. None in a variable
 * font: the places of the parts would no longer vary. In a font with other masters it has to be made of the same
 * copies in each (`masters`: where they stand there), or it would vary no more.
 */
export const detectComposites = (shown) => {
  if (shown.gvarInfo) return []; const p = drawnBefore(drawnOf(shown)); // (looked for in the drawings: designs and headline styles are put on afterwards)
  const simple = p.glyphs.map((g, i) => (!g.removed && !g.components?.length && g.contours.length ? i : -1)).filter(i => i >= 0);
  // index: key of a source's first contour → sources
  const byFirst = new Map();
  simple.forEach((i) => { const k = contourKey(p.glyphs[i].contours[0]); (byFirst.get(k) || byFirst.set(k, []).get(k)).push(i); });
  const others = mastersOf(p).masters; const out = [];
  simple.forEach((gid) => {
    const g = p.glyphs[gid];
    if (g.contours.length < 2) return;
    const keys = g.contours.map(contourKey);
    const used = new Array(keys.length).fill(false);
    const parts = [];
    // try sources with more contours first, so Ä is A + dieresis and not four dots
    const candidates = [...new Set(keys.flatMap(k => byFirst.get(k) || []))].filter(s => s !== gid && p.glyphs[s].contours.length < g.contours.length)
      .sort((a, b) => p.glyphs[b].contours.length - p.glyphs[a].contours.length);
    candidates.forEach((s) => {
      const sc = p.glyphs[s].contours; const sk = sc.map(contourKey);
      // every place the first contour matches
      keys.forEach((k, at) => {
        if (used[at] || k !== sk[0]) return;
        const dx = g.contours[at][0].x - sc[0][0].x; const dy = g.contours[at][0].y - sc[0][0].y;
        const hits = [at];
        for (let j = 1; j < sk.length; j++) {
          const hit = keys.findIndex((kk, q) => !used[q] && !hits.includes(q) && kk === sk[j] && g.contours[q][0].x - sc[j][0].x === dx && g.contours[q][0].y - sc[j][0].y === dy);
          if (hit < 0) return;
          hits.push(hit);
        }
        hits.forEach(h => { used[h] = true; });
        parts.push({ glyph: s, dx, dy, hits });
      });
    });
    if (!parts.length || !used.every(Boolean)) return;
    const masters = {}; const same = others.every(({ name, adjust }) => {
      const own = masterGlyph(p, gid, name); if (!own.own) return adjust || parts.every(x => !masterGlyph(p, x.glyph, name).own); if (own.contours.length !== g.contours.length) return false;
      const places = parts.map(({ glyph, hits }) => { const from = masterGlyph(p, glyph, name).contours; const [a, b] = [own.contours[hits[0]][0], from[0]?.[0]]; return b && from.length === hits.length && { dx: a.x - b.x, dy: a.y - b.y }; });
      if (!places.every((at, k) => at && parts[k].hits.every((h, j) => { const [a, b] = [own.contours[h], masterGlyph(p, parts[k].glyph, name).contours[j]]; return contourKey(a) === contourKey(b) && a[0].x - b[0].x === at.dx && a[0].y - b[0].y === at.dy; }))) return false;
      masters[name] = { contours: [], advance: own.advance, parts: places }; return true;
    });
    if (same) out.push({ gid, parts: parts.map(({ glyph, dx, dy }) => ({ glyph, dx, dy })), ...(Object.keys(masters).length && { masters }) });
  });
  return out;
};

/** Replace the outlines of detected glyphs with components. */
export const toComponents = (shown, found) => underDesigns(shown, p => replaceGlyphs(p, new Map(found.map(({ gid, parts, masters }) => [gid, {
  ...p.glyphs[gid], ...(masters && { meta: { ...p.glyphs[gid].meta, masters } }), contours: [], components: parts.map(x => ({ glyph: x.glyph, dx: x.dx, dy: x.dy, a: 1, b: 0, c: 0, d: 1, flags: 0x0004, match: null })), edited: true, instructions: null, vars: null,
}])))).project;
