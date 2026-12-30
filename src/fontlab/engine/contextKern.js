// Kerning of three glyphs that follow each other: what two letters need more or less than their pair when a certain sign
// stands between them (T . A, ক ু ট), and the sign itself on either side. It is kept in `design.kernIn` as
// { 'left|between|right': [before, after] }: names or groups (@kern1.X on the left, @kern2.X on the right, any class between),
// and the room that comes on top of ordinary kerning before and after the glyph between. A mark takes up no room, so all of it is `before`.
//
// In a font it is a rule in context of the `kern` feature: contextLookups makes it as lookups of code (codeLookups.js), which are
// built and written with the others, and takeContexts knows them again. Of several that fit a place the plainest acts, alone, as with pairs.

import { sourceOf } from './source';
import { formsOf, inGroup, kernFor, ownKern, widePair } from './kerning';
import { readGdef } from './layoutMerge';
import { kernFlags } from './kernFlags';
import { rtlPairs } from './feaNames';
import { tableOf } from './codeLookups';

const contextsOf = (p) => p.design?.kernIn || {};
export const hasContexts = (p) => Object.keys(contextsOf(p)).length > 0;
export const contextKey = (l, m, r) => `${l}|${m}|${r}`;
const isGroup = (n) => n.startsWith('@');

/** The names a side of a key stands for: a class's, each with the forms that stand in for it. */
const sideOf = (p, name, forms) => [...new Set((isGroup(name) ? inGroup(p, name) : [name]).flatMap(n => [n, ...(forms.get(n) || [])]))];
/** Which of two keys decides: single glyphs before groups, the letters before the sign between; lower wins. */
const rankOf = (key) => { const [l, m, r] = key.split('|').map(n => Number(isGroup(n))); return (l + m + r) * 8 + l * 4 + r * 2 + m; };
/** Keys in the order they decide. (A form that stands in for a letter and has a room of its own comes before the letter.) */
const inOrder = (keys, forms) => {
  const isForm = new Set([...forms.values()].flat()); const own = (key) => key.split('|').filter(n => isForm.has(n)).length;
  return keys.sort((a, b) => rankOf(a) - rankOf(b) || own(b) - own(a) || (a < b ? -1 : 1));
};

const known = new WeakMap(); // a project never changes: its rooms are read once, for lists and long words
/** The rooms in the order they decide: { key, sets: what each part stands for }[]. */
const read = (p) => {
  if (!known.has(p)) { const forms = formsOf(p); const side = new Map(); const of = (n) => { if (!side.has(n)) side.set(n, new Set([n, ...sideOf(p, n, forms)])); return side.get(n); }; known.set(p, inOrder(Object.keys(contextsOf(p)), forms).map(key => ({ key, sets: key.split('|').map(of) }))); }
  return known.get(p);
};

/** What three glyphs have on top of their kerning, and the key it comes from: { value: [before, after], key: string|null }. */
export const kernInFor = (p, l, m, r) => {
  const key = hasContexts(p) && read(p).find(({ sets }) => sets[0].has(l) && sets[1].has(m) && sets[2].has(r))?.key;
  return key ? { value: contextsOf(p)[key], key } : { value: [0, 0], key: null };
};
const put = (p, kernIn) => { const { kernIn: _, ...design } = sourceOf(p); void _; return { ...p, design: { ...design, ...(Object.keys(kernIn).length && { kernIn }) } }; };
/** Set a room by its key. [0, 0] takes it away, or stays where a wider one would show through (`names`: the three glyphs it is about). */
export const setContext = (p, key, value, names = null) => {
  const next = { ...contextsOf(p) }; const v = value.map(x => Math.round(x) || 0); delete next[key]; const without = put(p, next);
  if (!v.some(Boolean)) { const forms = formsOf(p); const at = names || key.split('|').map(n => sideOf(p, n, forms)[0]); if (at.some(x => !x) || !kernInFor(without, ...at).value.some(Boolean)) return without; }
  return put(p, { ...next, [key]: v });
};
/** The same for three glyphs: the key that decides now is changed; a new one goes on the kerning groups of the letters. `exception`: for these three alone. */
export const setKernIn = (p, l, m, r, value, { exception = false } = {}) => {
  const [gl, gr] = widePair(p, l, r); const key = exception ? contextKey(l, m, r) : kernInFor(p, l, m, r).key || contextKey(gl, m, gr);
  return setContext(p, key, value, [l, m, r]);
};
/** Take one away. */
export const dropContext = (p, key) => { const { [key]: _, ...rest } = contextsOf(p); void _; return put(p, rest); };
/** Those that name a glyph or a group the font doesn't have, by key. */
export const contextsAdrift = (p) => {
  const here = new Set(p.glyphs.flatMap(g => (g.removed ? [] : [g.name]))); const ok = (n) => (isGroup(n) ? inGroup(p, n).some(x => here.has(x)) : here.has(n));
  return Object.fromEntries(Object.entries(contextsOf(p)).filter(([k]) => !k.split('|').every(ok)));
};

const idsOf = (p) => { const m = new Map(); p.glyphs.forEach((g, i) => { if (!g.removed && !m.has(g.name)) m.set(g.name, i); }); return m; };
const marking = new WeakMap();
/** Whether a glyph between two others is a mark that kerning looks past: it has no room of its own, so the two letters meet. */
export const markBetween = (p, name) => { if (!marking.has(p)) marking.set(p, { ...kernFlags(p), ids: idsOf(p) }); const { any, isMark, ids } = marking.get(p); const at = ids.get(name); return any && at !== undefined && isMark(at); };

/**
 * The rooms as lookups of code. The room before the glyph between and the room after it are a lookup each, for a place in a
 * line can be the one of one rule and the other of the next; so are those with marks, which see just the marks they name.
 */
export const contextLookups = (p) => {
  const all = contextsOf(p); if (!Object.keys(all).length) return [];
  const forms = formsOf(p); const keys = inOrder(Object.keys(all), forms); const { any, isMark } = kernFlags(p); const here = idsOf(p); const rtl = rtlPairs(p); const marks = (s) => s.filter(n => isMark(here.get(n)));
  const rows = keys.flatMap((key) => {
    const sets = key.split('|').map(n => sideOf(p, n, forms).filter(x => here.has(x))); if (sets.some(s => !s.length)) return []; const [before, after] = all[key]; const [l, m, r] = sets;
    // (a class between can hold signs with room of their own and marks: each as it is)
    const over = any ? marks(m) : []; const plain = m.filter(n => !over.includes(n)); const marked = any && marks([...l, ...r]).length > 0;
    return [...(plain.length ? [{ key, sets: [l, plain, r], marked, value: [before, after] }] : []), ...(over.length ? [{ key, sets: [l, over, r], marked: true, value: [before + after, 0] }] : [])];
  });
  const meet = (a, b) => a.sets.every((s, i) => { const o = new Set(b.sets[i]); return s.some(n => o.has(n)); });
  // (a group can hold a mark beside its letters: what meets it goes in the lookups it is in, for only in one lookup does the plainest act alone)
  for (let on = rows.filter(x => x.marked); on.length;) { const more = rows.filter(x => !x.marked && on.some(y => meet(x, y))); more.forEach((x) => { x.marked = true; }); on = more; }
  const taken = new Set((p.design.lookups || []).map(l => l.name)); const name = () => { let k = 1; while (taken.has(`kern_context_${k}`)) k++; taken.add(`kern_context_${k}`); return `kern_context_${k}`; };
  return [false, true].flatMap((marked) => {
    const mine = rows.filter(x => x.marked === marked); const filter = marked ? [...new Set(marks(mine.flatMap(x => x.sets.flat())))].sort((a, b) => here.get(a) - here.get(b)) : null;
    return [0, 1].flatMap((gap) => {
      const items = mine.flatMap((x, i) => {
        // (nothing here, where a wider one below has something: said, so that it does not act)
        const v = x.value[gap]; const held = p.design.kernHeld?.includes(x.key); if (!v && !held && !mine.slice(i + 1).some(y => y.value[gap] && meet(x, y))) return []; const [l, m, r] = x.sets;
        return [{ k: 'chain', back: gap ? [l] : [], input: [gap ? m : l], look: gap ? [r] : [m, r], ...(v || held ? { do: [[{ value: rtl(l[0], r[0]) ? [v, 0, v, 0] : [0, 0, v, 0] }]] } : { ignore: true }) }];
      });
      return items.some(i => !i.ignore) ? [{ name: name(), table: 'GPOS', ...(any && !marked && { flag: 8 }), ...(marked && { filter }), uses: [{ feature: 'kern' }], items }] : [];
    });
  });
};
/** Every lookup of code a font gets, in order: those written as code, then those of the rooms. */
export const lookupsOf = (p) => { const own = p.design?.lookups || []; return hasContexts(p) ? [...own, ...contextLookups(p)] : own; };
/** The project with its rooms as lookups of code: for what knows only those. */
export const asCode = (p) => (hasContexts(p) ? { ...put(p, {}), design: { ...put(p, {}).design, lookups: lookupsOf(p) } } : p);
/** The rooms a variable font needs a rule for in every master: those of the project, and those it had when a master with a table of its own came (`sinces`). */
export const roomsToHold = (p, sinces) => {
  const all = Object.keys({ ...contextsOf(p), ...Object.assign({}, ...sinces.map(s => s?.kernIn)) }); if (!sinces.some(Boolean) || !all.length) return []; const forms = formsOf(p); const ids = idsOf(p);
  return all.filter(key => key.split('|').every(n => sideOf(p, n, forms).some(x => ids.has(x))));
};
/** The project with a rule for each of these, also where it is nothing by now: only what every master has can vary. */
export const withRoomsHeld = (p, keys) => {
  if (!keys.length) return p; const forms = formsOf(p); const ids = idsOf(p); const rooms = { ...contextsOf(p) };
  keys.forEach((key) => { rooms[key] ||= kernInFor(p, ...key.split('|').map(n => sideOf(p, n, forms).find(x => ids.has(x)))).value; }); const q = put(p, rooms); return { ...q, design: { ...q.design, kernHeld: keys } };
};
/** Without the lookups and rooms that place glyphs (for a master whose table has them). */
export const withoutPositions = (p) => { const own = p.design?.lookups || []; const left = own.filter(l => tableOf(l) === 'GSUB'); const q = hasContexts(p) ? put(p, {}) : p; return left.length === own.length ? q : { ...q, design: { ...q.design, lookups: left } }; };

/**
 * What a master with a table of its own gets of the positions of code and the rooms: what came since the master did (`since`:
 * what the project had then); what was there before is in its table, as that has it. `own`: whether its table kerns in context.
 * Without that every room of the project acts there too; with it, by as much as the room was changed. `hold`: rooms to have a rule for in any case (roomsToHold).
 */
export const positionsSince = (p, since, own, hold = []) => {
  const mine = p.design?.lookups || []; const had = new Set((since?.lookups || []).map(l => JSON.stringify(l))); const fresh = mine.filter(l => tableOf(l) === 'GPOS' && !had.has(JSON.stringify(l)));
  const called = new Set(); const call = (l) => (l.items || []).forEach(i => (i.do || []).flat().forEach((c) => { if (!c.lookup || called.has(c.lookup)) return; called.add(c.lookup); mine.filter(x => x.name === c.lookup).forEach(call); })); fresh.forEach(call);
  const lookups = !fresh.some(l => l.items) ? mine.filter(l => tableOf(l) === 'GSUB') : mine.flatMap(l => (tableOf(l) === 'GSUB' || fresh.includes(l) ? [l] : called.has(l.name) ? [{ ...l, uses: [] }] : []));
  const now = contextsOf(p); if (!own) return hold.length ? { lookups, kernIn: withRoomsHeld(p, hold).design.kernIn, kernHeld: hold } : { lookups, kernIn: now }; const then = since?.kernIn || {}; if (!hold.length && JSON.stringify(now) === JSON.stringify(then)) return { lookups, kernIn: {} };
  const forms = formsOf(p); const was = put(p, then); const first = (key) => key.split('|').map(n => sideOf(p, n, forms)[0]); const kernIn = {};
  [...new Set([...Object.keys({ ...then, ...now }), ...hold])].forEach((key) => { const at = first(key); if (at.some(n => !n)) return; const [a, b] = [now[key] || kernInFor(p, ...at).value, then[key] || kernInFor(was, ...at).value]; kernIn[key] = [a[0] - b[0], a[1] - b[1]]; });
  if (hold.length) return { lookups, kernIn, kernHeld: hold };
  return { lookups, kernIn: Object.values(kernIn).some(v => v.some(Boolean)) ? kernIn : {} };
};

/**
 * The project with the lookups of its code that are rooms of three glyphs kept as such: only those that contextLookups would
 * make the same from what they say. The rest stays code. `kept`: rooms that are in no code (their glyphs are not in the font); `before`: those of
 * the project until now, whose names are used again where they stand for the same glyphs.
 */
export const takeContexts = (p, kept = {}, before = {}) => {
  const all = p.design?.lookups || []; const back = () => (Object.keys(kept).length ? put(p, { ...contextsOf(p), ...kept }) : p); const key = (s) => [...s].sort().join(' ');
  const one = (i) => i.k === 'chain' && i.input.length === 1 && (i.back.length ? i.back.length === 1 && i.look.length === 1 : i.look.length === 2) && (i.ignore || (i.do?.length === 1 && i.do[0].length === 1 && !!i.do[0][0].value));
  const fits = (l) => l.items && tableOf(l) === 'GPOS' && l.uses.length === 1 && l.uses[0].feature === 'kern' && !l.uses[0].in && !l.uses[0].not && l.items.every(one); const fitting = all.filter(fits); if (!fitting.length) return back();
  const forms = formsOf(p); const by = new Map(); Object.keys(sourceOf(p).groups || {}).forEach((n) => { const k = `${/^@kern[12]\./.exec(n)?.[0] || '@'}${key(sideOf(p, n, forms))}`; if (!by.has(k)) by.set(k, n); });
  // a set is a glyph (with the forms that stand in for it), or a class: a kerning group of its side for the letters
  const nameOf = (s, side) => { const all = key(s); return s.find((n) => { const one = sideOf(p, n, forms); return one.length === s.length && key(one) === all; }) || by.get(`${side}${all}`) || by.get(`@${all}`); };
  const named = new Map(Object.keys(before).map(k => [k.split('|').map(n => key(sideOf(p, n, forms))).join('|'), k]));
  const said = (list) => JSON.stringify(list.map(l => [l.flag || 0, l.attach || null, l.filter ? key(l.filter) : null, l.items.map(i => [i.back.map(key), key(i.input[0]), i.look.map(key), i.ignore ? null : i.do[0][0].value])]));
  const taken = (mine) => {
    const kernIn = {};
    for (const i of mine.flatMap(l => l.items)) {
      const gap = i.back.length; const sets = gap ? [i.back[0], i.input[0], i.look[0]] : [i.input[0], ...i.look]; const old = named.get(sets.map(key).join('|')); const names = old ? old.split('|') : sets.map((s, n) => nameOf(s, ['@kern1.', '@', '@kern2.'][n])); if (names.some(n => !n)) return null;
      const to = (kernIn[contextKey(...names)] ||= [0, 0]); if (!i.ignore) to[gap] = i.do[0][0].value[2];
    }
    const { lookups: _, ...design } = p.design; void _; const left = all.filter(l => !mine.includes(l)); const q = put({ ...p, design: { ...design, ...(left.length && { lookups: left }) } }, kernIn);
    return said(contextLookups(q)) === said(mine) ? put(q, { ...kernIn, ...kept }) : null;
  };
  // (other code of three glyphs beside them stays code, and does not keep the rooms from being known by their names)
  const ours = fitting.filter(l => /^kern_context_\d+$/.test(l.name)); return taken(fitting) || (ours.length && ours.length < fitting.length && taken(ours)) || back();
};

const setsIn = new WeakMap(); // GDEF bytes → its sets of marks
const markSetsOf = (p) => { const b = p.raw?.GDEF; if (!b) return []; if (!setsIn.has(b)) { let l = []; try { l = readGdef(b).markSets.map(m => new Set(m)); } catch { /* a damaged table */ } setsIn.set(b, l); } return setsIn.get(b); };
/** What the pair of two letters is worth with these glyphs between them: 0 unless all are marks its kerning looks past (a pair the font came with goes by the lookup it has there). */
export const pairAcross = (p, l, between, r) => {
  markBetween(p, l); const { any, isMark, ids } = marking.get(p); const [a, b, ...m] = [l, r, ...between].map(n => ids.get(n)); if (a === undefined || b === undefined || m.some(i => i === undefined || !isMark(i))) return 0;
  const [had, skips, lane] = ownKern(p)?.(a, b) || [0]; const seen = lane?.markSet === null || lane?.markSet === undefined ? null : markSetsOf(p)[lane.markSet];
  return (had ? skips || (seen && !m.some(i => seen.has(i))) : any && !isMark(a) && !isMark(b)) ? kernFor(p, l, r).value : 0;
};
/** Three glyphs as their kerning stands: { mark, pairs: [before, after], value: [before, after], key }. With a mark between (`mark`) the two letters meet: their pair is `pairs[0]`. */
export const kernAcross = (p, l, m, r) => { const mark = markBetween(p, m); return { mark, pairs: mark ? [pairAcross(p, l, [m], r), 0] : [kernFor(p, l, m).value, kernFor(p, m, r).value], ...kernInFor(p, l, m, r) }; };
/** What the glyphs around it add to each gap of a row of glyphs (beside the kerning of its pair): the rooms of three, and the pair of two letters with marks between them, which counts where they meet. A number per gap. */
export const roomsIn = (p, gids) => {
  const out = Array.from({ length: Math.max(0, gids.length - 1) }, () => 0); const names = gids.map(g => p.glyphs[g].name); if (gids.length < 3) return out; markBetween(p, names[0]); const { isMark } = marking.get(p);
  for (let i = 0; i + 2 < gids.length; i++) { let j = i + 1; while (j < gids.length && isMark(gids[j])) j++; if (j > i + 1 && j < gids.length && !isMark(gids[i])) out[j - 1] += pairAcross(p, names[i], names.slice(i + 1, j), names[j]); }
  if (hasContexts(p)) for (let i = 0; i + 2 < gids.length; i++) { const [l, m, r] = names.slice(i, i + 3); const { value } = kernInFor(p, l, m, r); if (markBetween(p, m)) out[i + 1] += value[0] + value[1]; else { out[i] += value[0]; out[i + 1] += value[1]; } }
  return out;
};
