// Spacing links as choices (S9): a side of a glyph can be like the same side of a model letter of
// its script ("= n", "= o"), the mirror of its own other side, or free. The links themselves are the
// text that metricsExpr.js works out ("n", "|"); this file only offers them, says which one a side has
// now, and finds the links that no longer work.

import { hasInk, inkBounds } from '../fontlab/engine/project';
import { setMeta } from '../fontlab/engine/source';
import { setSpacing } from '../fontlab/engine/edits';
import { isLink, linksOff, previewLink, resolveMetrics } from '../fontlab/engine/metricsExpr';
import { spacingRef } from '../fontlab/engine/autoSides';
import { linkParts } from '../fontlab/engine/glyphRefs';
import { setOwnWidth } from './ghost';

export const SIDE_NAME = { l: 'left side', r: 'right side' };
const charOf = (g) => (g.unicodes?.length ? String.fromCodePoint(g.unicodes[0]) : '');
/** How a glyph is written in a link and on a chip: its character when it has one, else its name. */
export const refOf = (g) => charOf(g) || g.name;

/** What a link's text is: 'free', 'mirror' (its own other side), 'like' (the same side of another glyph, as it is) or 'formula' (anything else that was typed). */
export const linkKind = (text) => {
  if (!isLink(text)) return 'free';
  const t = text.trim(); if (t === '|') return 'mirror';
  const m = t.startsWith('=') ? null : linkParts(t);
  return m && !m[2] && m[1] !== '|' ? 'like' : 'formula';
};

/** The glyph a link means, as metricsExpr.js finds it: by its name first, then by any of its characters. */
const finder = (p) => { const ids = new Map(); const put = (key, i) => ids.has(key) || ids.set(key, i); const live = p.glyphs.flatMap((g, i) => (g.removed ? [] : [[g, i]])); live.forEach(([g, i]) => put(g.name, i)); live.forEach(([g, i]) => g.unicodes?.forEach(cp => put(String.fromCodePoint(cp), i))); return (text) => ids.get(text.trim().replace(/^["']|["']$/g, '')); };

/** The two sides of a glyph as they are now, with their links. */
export const sidesOf = (p, gid) => {
  const g = p.glyphs[gid]; const b = inkBounds(p, gid); const m = g.meta?.metrics || {};
  return { lsb: b ? Math.round(b.xMin) : 0, rsb: b ? Math.round(g.advance - b.xMax) : Math.round(g.advance), advance: g.advance, ink: !!b, links: { l: isLink(m.l) ? m.l.trim() : '', r: isLink(m.r) ? m.r.trim() : '', w: isLink(m.w) ? m.w.trim() : '' } };
};

/** The model letters a glyph's sides can follow: the drawn ones of its script's spacing letters (n o H O, ক ব, न ग …), without itself. */
export const modelLetters = (p, gid) => {
  const { letters } = spacingRef(p, gid); const out = [];
  letters.forEach((ch) => { const i = p.glyphs.findIndex(g => hasInk(p, g) && g.unicodes.includes(ch.codePointAt(0))); if (i >= 0 && i !== gid) out.push({ gid: i, ch }); });
  return out;
};

/**
 * The choices for one side, in the order they are shown.
 * @param {'l'|'r'} field
 * @returns {{ id: string, text: string, label: string, hint: string, value: number|null, on: boolean, error?: string }[]}
 *   text: what is kept as the link ('' frees the side); value: what the side would be; on: this is what the side has now
 */
export const linkChoices = (p, gid, field) => {
  const now = sidesOf(p, gid); const link = now.links[field]; const kind = linkKind(link); const other = field === 'l' ? 'r' : 'l';
  const see = (text) => { const r = previewLink(p, gid, field, text); return r?.error ? { value: null, error: r.error } : { value: r ? r.value : null }; };
  const out = modelLetters(p, gid).map(({ ch }) => ({ id: `like ${ch}`, text: ch, label: `= ${ch}`, hint: `The ${SIDE_NAME[field]} of ${ch}, and it follows when ${ch} changes`, on: kind === 'like' && link === ch, ...see(ch) }));
  // a link to some other glyph, made by typing: shown as the chip it is
  if (kind === 'like' && !out.some(c => c.on)) out.push({ id: `like ${link}`, text: link, label: `= ${link}`, hint: `The ${SIDE_NAME[field]} of ${link}`, on: true, ...see(link) });
  if (kind === 'formula') out.push({ id: 'formula', text: link, label: link, hint: 'A link that was typed', on: true, ...see(link) });
  out.push({ id: 'mirror', text: '|', label: 'Mirror', hint: `The same as this glyph’s ${SIDE_NAME[other]}`, on: kind === 'mirror', ...(now.links[other] === '|' ? { value: null, error: 'The other side mirrors this one already' } : see('|')) });
  out.push({ id: 'free', text: '', label: 'Free', hint: 'Its own value, set by hand', on: kind === 'free', value: field === 'l' ? now.lsb : now.rsb });
  return out;
};

/** Link a side (text '' frees it: the side stays where it is). The linked side takes its value at once. */
export const setSideLink = (p, gid, field, text) => {
  const q = setMeta(p, [gid], { metrics: { ...(p.glyphs[gid].meta?.metrics || {}), [field]: text || undefined } });
  return text ? resolveMetrics(q, { only: [gid] }).project : q;
};

/** The links on these fields of a glyph taken off. */
const freed = (p, gid, fields) => { const m = p.glyphs[gid].meta?.metrics; const on = fields.filter(f => isLink(m?.[f])); return on.length ? setMeta(p, [gid], { metrics: { ...m, ...Object.fromEntries(on.map(f => [f, undefined])) } }) : p; };

/**
 * Set a side by a number: a link on it is taken off, as a number typed over a link means. The right side makes the width, so a link
 * on the width goes too: it would put the old side back.
 */
export const setSideValue = (was, gid, field, value) => {
  const p = freed(was, gid, field === 'r' ? ['r', 'w'] : ['l']);
  const now = sidesOf(p, gid);
  const set = setSpacing(p, gid, field === 'l' ? { lsb: value, rsb: now.rsb } : { lsb: now.lsb, rsb: value });
  // its other side may mirror this one: a glyph's own links are worked out here (what follows other glyphs comes with every change)
  return ['l', 'r', 'w'].some(f => isLink(set.glyphs[gid].meta?.metrics?.[f])) ? resolveMetrics(set, { only: [gid] }).project : set;
};

/**
 * What was typed in the glyph's bar at the foot (glyphStatus.js `spacingPatch`) or in the Glyph panel: a width, or both sides with one of them new.
 * The link on what was typed is taken off, or the next "Update spacing links" would put the old value back; the link of the other side stays.
 * A width typed is a right side as well, and the other way round, so one takes the place of the other's link too.
 */
export const typedSides = (p, gid, { advance, lsb, rsb }) => {
  const now = sidesOf(p, gid);
  if (advance !== undefined) {
    const wide = setOwnWidth(freed(p, gid, ['r', 'w']), gid, advance); if (now.links.l !== '|' || !now.ink) return wide;
    return setSpacing(wide, gid, { lsb: Math.floor((advance - (now.advance - now.lsb - now.rsb)) / 2), advance }); // (a left side that mirrors the right one: the ink stands in the middle)
  }
  return lsb !== now.lsb ? setSideValue(p, gid, 'l', lsb) : rsb !== now.rsb ? setSideValue(p, gid, 'r', rsb) : p;
};

/**
 * The letter a linked side really takes its value from (through links of links), and how many sides follow it there, for
 * the question "all of them, or only this one?".
 * @returns {{ gid: number, also: number }|null}  null when the side follows no letter as it is; also: the other glyphs that follow the same side
 */
export const linkedTo = (p, gid, field) => {
  const find = finder(p); const next = (i) => { const t = p.glyphs[i]?.meta?.metrics?.[field]; return linkKind(t) === 'like' ? find(t) : undefined; };
  const root = (i) => { let at = i; for (let k = 0; k < 16; k++) { const to = next(at); if (to === undefined || to === gid) return at; at = to; } return at; };
  const to = root(gid); if (to === gid) return null;
  return { gid: to, also: p.glyphs.filter((g, i) => i !== gid && i !== to && !g.removed && isLink(g.meta?.metrics?.[field]) && root(i) === to).length };
};
/** Set a linked side by changing the letter it follows: that letter and everything like it change together. */
export const setSideOfAll = (p, gid, field, value) => { const to = linkedTo(p, gid, field); return setSideValue(p, to ? to.gid : gid, field, value); };

/** A link that takes the glyph's own other side: "|", "|+5", "=r()+5". */
const OWN_OTHER = { l: /\||\b(rsb|r)\(\s*\)/, r: /\||\b(lsb|l)\(\s*\)/ };
/** Links that do not work now (the glyph they name is gone, they go round in a circle …): gid → { l?: message, r?: message, w?: message }. */
export const brokenLinks = (p) => {
  const out = new Map();
  if (!p.glyphs.some(g => g.meta?.metrics && Object.values(g.meta.metrics).some(isLink))) return out;
  // each linked side that does not work out is asked by itself: one broken link must not hide another, nor make the other side look broken
  new Set(linksOff(p).map(x => x.gid)).forEach((gid) => {
    const m = p.glyphs[gid].meta.metrics; if (p.glyphs[gid].removed) return;
    const round = isLink(m.l) && isLink(m.r) && OWN_OTHER.l.test(m.l) && OWN_OTHER.r.test(m.r); // each side waits for the other
    ['l', 'r', 'w'].forEach((f) => { if (!isLink(m[f])) return; const r = round && f !== 'w' ? { error: 'Both sides mirror each other' } : previewLink(p, gid, f, m[f]); if (r?.error) out.set(gid, { ...(out.get(gid) || {}), [f]: r.error }); });
  });
  return out;
};

/** How many glyphs follow each glyph with a side: gid → count. */
export const followersOf = (p) => {
  const by = new Map(); const find = finder(p);
  p.glyphs.forEach((g, gid) => {
    const m = g.meta?.metrics; if (!m || g.removed) return; const seen = new Set();
    ['l', 'r', 'w'].forEach((f) => { if (linkKind(m[f]) !== 'like') return; const to = find(m[f]); if (to !== undefined && to !== gid) seen.add(to); });
    seen.forEach(to => by.set(to, (by.get(to) || 0) + 1));
  });
  return by;
};

/** The glyphs the Sides list shows: those with ink, filtered. `only`: 'all' | 'linked' | 'broken'; `q`: a character or the start of a name. */
export const sideRows = (p, { q = '', only = 'all', broken = null } = {}) => {
  const bad = broken || brokenLinks(p); const s = q.trim(); const low = s.toLowerCase();
  return p.glyphs.flatMap((g, gid) => {
    if (!gid || !hasInk(p, g)) return [];
    const m = g.meta?.metrics || {}; const linked = ['l', 'r'].some(f => isLink(m[f]));
    if (only === 'linked' && !linked) return []; if (only === 'broken' && !bad.has(gid)) return [];
    if (s && !(g.unicodes?.some(cp => String.fromCodePoint(cp) === s) || g.name === s || ([...s].length > 1 && g.name.toLowerCase().startsWith(low)))) return [];
    return [gid];
  });
};
