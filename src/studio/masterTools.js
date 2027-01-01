// What the Masters, Styles, Export and Actions pages ask of a project with several masters: names
// and places changed after the fact, one master as a font of its own, and which glyphs vary.

import { checkMasters, nameInstance } from '../fontlab/engine/variable';
import { addMaster, mastersOf, masterAsProject, masterDrawnOut, matchMasterGlyph, fittingProjects, removeMaster, setMasterGlyph, glyphMasterStatus, sameShape } from '../fontlab/engine/masters';
import { setMeta, setSource } from '../fontlab/engine/source';
import { setPost } from '../fontlab/engine/edits';
import { familyName, resolveContours } from '../fontlab/engine/project';
import { forFont } from '../fontlab/engine/layerOps';
import { matchContours, samePoints } from '../fontlab/engine/matchmaker';
import { conjunctsAlone, followingConjuncts, matchConjunct } from '../fontlab/engine/conjunctBuilder';
import { settleBuilt } from '../fontlab/engine/families';
import { layersAlone } from '../fontlab/engine/color';
import { actionById, runActionSet } from '../fontlab/engine/effects';
import { drawnOf, toolOnDrawings } from '../fontlab/engine/headStyle';
import { designsOn, drawnBefore, followTidied, masterWithDesigns, toolUnderDesigns } from '../fontlab/engine/designs';
import { penFor } from '../fontlab/engine/family';
import { inOneGo } from '../fontlab/engine/pieces';
import { penMaster } from '../fontlab/engine/penWeight';
import { contoursToPath } from '../fontlab/engine/outline';

export { samePoints };

/** Where a new master usually sits on each axis, how far the axis may go, and where the main master stands. */
export const PLACES = {
  wght: { at: 700, min: 1, max: 1000, main: 400 }, wdth: { at: 75, min: 1, max: 1000, main: 100 }, ital: { at: 1, min: 0, max: 1, main: 0 },
  slnt: { at: -10, min: -90, max: 90, main: 0 }, opsz: { at: 24, min: 1, max: 2000, main: 12 },
};
/** Where the main master stands on an axis nobody has used yet: what the font says of itself, else the usual place. */
export const mainPlace = (p, tag) => {
  if (tag === 'wght') return p.os2.usWeightClass || 400;
  // (in twentieths of a point; 0 and 0xFFFF say nothing)
  if (tag === 'opsz') { const low = p.os2.usLowerOpticalPointSize; return low >= 20 && low < 0xFFFF ? Math.round(low / 20) : PLACES.opsz.main; }
  return PLACES[tag]?.main ?? 0;
};

/** Give a master (the main one too) another name; its drawings stay with it. */
export const renameMaster = (p, from, to) => {
  const name = String(to || '').trim(); const info = mastersOf(p);
  if (!name) throw new Error('Give the master a name.');
  if (name === from) return p;
  if (info.all.some(m => m.name === name)) throw new Error(`There is already a master called ${name}.`);
  if (info.mainName === from) return setSource(p, { mainMaster: name });
  const q = setSource(p, { masters: info.masters.map(m => (m.name === from ? { ...m, name } : m)) });
  const named = (o) => Object.fromEntries(Object.entries(o).map(([n, m]) => [n === from ? name : n, m]));
  const layersNamed = (o) => (o.layers?.some?.(l => l?.fx?.from?.[from]) ? { layers: o.layers.map(l => (l?.fx?.from?.[from] ? { ...l, fx: { ...l.fx, from: named(l.fx.from) } } : l)) } : {}); // (also the layers that rest under a design or a headline style)
  const renamed = (meta) => {
    const { masters: own, conjunct, headed, designed, layers } = meta; if (!own?.[from] && !conjunct?.masters?.[from] && !headed?.masters?.[from] && !designed?.masters?.[from] && !layers?.some?.(l => l?.fx?.from?.[from])) return meta;
    return { ...meta, ...(own && { masters: named(own) }), ...layersNamed(meta), ...(meta.penMade && { penMade: named(meta.penMade) }), ...(conjunct?.masters && { conjunct: { ...conjunct, masters: named(conjunct.masters) } }), ...(headed?.masters && { headed: { ...headed, ...layersNamed(headed), masters: named(headed.masters) } }), ...(designed?.masters && { designed: { ...designed, ...layersNamed(designed), masters: named(designed.masters) } }) };
  };
  return { ...q, glyphs: q.glyphs.map((g) => {
    if (!g.meta) return g; let meta = renamed(g.meta);
    // the kept versions of a letter have its drawings in every master
    const versions = meta.versions?.map((v) => { const now = v.meta && renamed(v.meta); return now === v.meta ? v : { ...v, meta: now }; }); if (versions?.some((v, i) => v !== meta.versions[i])) meta = { ...meta, versions };
    return meta === g.meta ? g : { ...g, meta };
  }) };
};

/** Put a master (the main one too) at another place on an axis. The axis ends at the outermost master again. */
export const moveMaster = (p, name, tag, value) => {
  const info = mastersOf(p); const main = info.mainName === name;
  if (!Number.isFinite(value)) throw new Error('Type a number.');
  const base = info.axes.map(a => (main && a.tag === tag ? { ...a, default: value } : a));
  const masters = info.masters.map((m) => {
    // a place that was not written down was the main master's; it stays where it was
    const location = Object.fromEntries(info.axes.map(a => [a.tag, m.location[a.tag] ?? a.default]));
    return { ...m, location: m.name === name ? { ...location, [tag]: value } : location };
  });
  const place = (l) => base.map(a => l[a.tag]).join();
  const all = [base.map(a => a.default).join(), ...masters.map(m => place(m.location))];
  if (new Set(all).size < all.length) throw new Error('Another master already sits there.');
  const axes = base.map((a) => {
    const at = [a.default, ...masters.map(m => m.location[a.tag])];
    return { ...a, min: Math.min(...at), max: Math.max(...at) };
  });
  return setSource(p, { axes, masters });
};

/** Glyphs that stay as the main master has them everywhere in the variable font: their points or parts differ, or no other master has them. */
export const stayingGlyphs = (made) => {
  const p = forFont(made); // (what a layer cuts out can have other points in another master)
  const info = mastersOf(p); if (!info.masters.length) return [];
  const stay = new Set(checkMasters(fittingProjects(p)).problems.map(x => x.gid));
  p.glyphs.forEach((g, gid) => {
    if (g.removed) return;
    if (g.contours?.length && !g.components?.length && !info.masters.some(m => g.meta?.masters?.[m.name])) stay.add(gid);
    else if (g.components?.length && Object.values(glyphMasterStatus(p, gid)).includes('differs')) stay.add(gid);
  });
  return [...stay].sort((a, b) => a - b);
};

/** The font without its other masters, in one go. */
const alone = (p) => {
  const names = new Set(mastersOf(p).masters.map(m => m.name)); if (!names.size) return p;
  const bare = setMeta(p, p.glyphs.flatMap((g, i) => (g.meta?.masters ? [i] : [])), { masters: undefined });
  return [...names].reduce(removeMaster, bare);
};

/** What a made master is made from: the main one's letters as drawn. The designs and headline styles that are on go on the new master as on the main one, once it is there. */
export const plainFont = (p) => drawnBefore(drawnOf(alone(p)));
/** A new master (`o` as addMaster takes it) of weight `weight`, the main one's strokes written with a thicker or thinner pen. `from`: the weight of the main one. */
export const addPenMaster = (p, o, weight, from) => {
  const pen = penFor(plainFont(p), weight, from); return masterWithDesigns(p, (q) => { const res = addMaster(q, o); return { ...res, project: penMaster(res.project, o.name.trim(), pen) }; });
};

/** One of the other masters as a static font of its own, named `style` in the family. */
export const masterFont = (p, name, style = name, weight = null) => {
  const info = mastersOf(p); const m = info.masters.find(x => x.name === name); if (!m) return p;
  const own = masterAsProject(p, name, { layout: true }); const raw = { ...own.raw };
  ['fpgm', 'prep', 'cvt ', 'cvar', 'hdmx', 'LTSH', 'VDMX'].forEach(t => delete raw[t]); // hinting of the main master
  const at = Object.fromEntries(info.axes.map(a => [a.tag, m.location[a.tag] ?? a.default]));
  // what was made from other glyphs goes on following them, from where it stands in this master
  const glyphs = layersAlone(p, conjunctsAlone(p, own.glyphs, name));
  let q = alone({ ...own, leans: undefined, raw, glyphs: glyphs.map(g => (g.instructions ? { ...g, instructions: null, edited: true } : g)) });
  q = nameInstance(q, familyName(p), style, { ...(at.wdth !== undefined && { wdth: at.wdth }), wght: weight ?? at.wght ?? p.os2.usWeightClass ?? 400 });
  return settleBuilt(at.slnt ? setPost(q, { italicAngle: at.slnt }) : q);
};

/** Make one glyph fit the main master in another one: its points are put in the same order; a conjunct for which that is not enough is built there by the main drawing, unless it was drawn by hand there. Returns { project, ok, made, why }: `made` when it was built again, `why` it was left ('points', or as matchConjunct says). `anyway`: also over what stands there. */
export const matchGlyph = (p, gid, name, o) => {
  const kept = matchMasterGlyph(p, gid, name); const conj = p.glyphs[gid].meta?.conjunct; if (kept.ok || !conj || conj.live === false) return kept.ok ? kept : { ...kept, why: 'points' };
  const res = matchConjunct(p, gid, name, o); return res.ok ? { ...res, made: true } : { ...kept, why: res.why };
};

const plain = (s) => s.toLowerCase().replace(/[\s-]+/g, '');
/**
 * The masters that are a weight or a slant of the font, and no other kind of change: { name, weight, italic }.
 * @param {{ weight: number, italic: boolean }} now  the style the main master is
 */
export const styleMasters = (p, now) => {
  const { axes, masters } = mastersOf(p);
  return masters.flatMap((m) => {
    const at = (t) => { const a = axes.find(x => x.tag === t); return a ? m.location[t] ?? a.default : null; };
    if (axes.some(a => !['wght', 'ital', 'slnt'].includes(a.tag) && at(a.tag) !== a.default)) return [];
    const wght = axes.find(a => a.tag === 'wght');
    const weight = wght && at('wght') !== wght.default ? Math.round(at('wght')) : now.weight;
    const italic = now.italic || !!at('ital') || !!at('slnt') || /italic|oblique/i.test(m.name);
    return [{ name: m.name, weight, italic }];
  });
};
/** The master somebody drew for a style: the one that sits there, else the one of that name. */
export const masterForStyle = (list, s) => list.find(m => m.weight === s.weight && m.italic === s.italic) || list.find(m => plain(m.name) === plain(s.name) && !list.some(x => x !== m && x.weight === s.weight && x.italic === s.italic)) || null;

/**
 * A list of actions, on glyphs that have other masters too. Points that only came or went on the curves come and go
 * in every master, glyph by glyph. When the actions would leave any glyph with other points than its masters in another way, they are
 * done in every master, on all the glyphs: some slanted there and some upright would be no font. Else in none.
 * What doesn't fit its masters afterwards is told in `lost`.
 * @param {object} p  the font as it is shown  @param {object} [whole]  the project, when another master than the main one is shown
 * @returns {{ project, changed: number[], failed: number[], lost: number[], also?: string[], not?: string[] }} `also`, `not`: the masters the actions were done in and those left as they were
 */
export const runInMasters = (p, steps, gids, whole = p) => {
  if (whole !== p || !steps.some(reshapes) || !designsOn(p).length) return toolOnDrawings(p, d => runDrawn(d, steps, gids, whole === p ? d : drawnOf(whole)));
  // with designs on, letters are made bolder, slanted or larger as they were drawn and get their designs again: done to what is shown, the
  // designs would be in the drawing for good. Points are tidied and sides are set on what is shown.
  const runs = []; steps.forEach((s) => { const deep = reshapes(s); if (runs.at(-1)?.deep === deep) runs.at(-1).list.push(s); else runs.push({ deep, list: [s] }); });
  const all = { changed: new Set(), failed: new Set(), lost: new Set(), also: new Set(), not: new Set() }; let cut = 0; let q = p;
  runs.forEach(({ deep, list }) => {
    const r = deep ? toolUnderDesigns(q, d => onDrawnConjuncts(q, d, list, gids)) : toolOnDrawings(q, d => runDrawn(d, list, gids, d)); q = deep ? r.project : followTidied(q, r.project);
    Object.keys(all).forEach(k => (r[k] || []).forEach(x => all[k].add(x))); cut += r.cut || 0;
  });
  return { project: q, ...Object.fromEntries(Object.entries(all).map(([k, v]) => [k, [...v].filter(x => k !== 'not' || !all.also.has(x))])), ...(cut && { cut }) };
};
/** A conjunct with another drawing, and nothing that says how its letters make it: it is a drawing of its own now, to be given the designs as a letter is. */
const cutOff = (g, was) => { const c = g.meta?.conjunct; return c && c.live !== false && c === was?.meta?.conjunct && g.contours !== was.contours ? { ...g, meta: { ...g.meta, conjunct: { ...c, live: false } } } : g; };
/** An action that takes conjuncts off their letters (Round corners, Shadow …) finds them as the letters without designs (`d`) make them, or a design would stay in them. */
const onDrawnConjuncts = (shown, d, list, gids) => {
  if (!list.some(s => !['slant', 'scale', 'condense', 'weight'].includes(s.id)) || !gids.some(i => d.glyphs[i]?.meta?.conjunct)) return runDrawn(d, list, gids, d);
  const at = inOneGo(followingConjuncts(drawnOf(shown), d)); const r = runDrawn(at, list, gids, at); return { ...r, project: { ...r.project, glyphs: r.project.glyphs.map((g, i) => (g === at.glyphs[i] ? d.glyphs[i] : cutOff(g, at.glyphs[i]))) } };
};
/** Whether an action gives a letter another shape (and does not only tidy its points, or move and space it). */
const reshapes = (s) => { const a = actionById(s.id); return !!a && a.group !== 'Contours' && !['width', 'sides'].includes(a.id); };
const runDrawn = (p, steps, gids, whole) => {
  const res = runActionSet(p, steps, gids); const { masters } = mastersOf(p);
  if (!masters.length) return { ...res, lost: [] };
  // another master is shown: it has to fit the main one, which this change leaves alone
  if (whole !== p) return { ...res, lost: res.changed.filter(i => whole.glyphs[i] && sameShape(whole.glyphs[i].contours, p.glyphs[i].contours) && !sameShape(whole.glyphs[i].contours, res.project.glyphs[i].contours)) };
  const fits = (q, i, name) => glyphMasterStatus(q, i)[name] === 'same';
  // a glyph of parts is drawn there as its parts are, whether or not it has something of its own
  const parts = (i) => p.glyphs[i]?.components?.length > 0; const inks = new Map(); const inkOf = (i, name) => { const k = `${i} ${name}`; if (!inks.has(k)) inks.set(k, masterDrawnOut(p, i, name)); return inks.get(k); };
  const fitted = (i, name) => (parts(i) ? glyphMasterStatus(p, i)[name] !== 'differs' && !!inkOf(i, name)?.contours.length && sameShape(inkOf(i, name).contours, resolveContours(p, i)) : p.glyphs[i]?.contours.length > 0 && fits(p, i, name));
  const outlined = (i) => !parts(i) || !res.project.glyphs[i].components?.length;
  const off = new Map(masters.map(({ name }) => [name, res.changed.filter(i => p.glyphs[i] && outlined(i) && fitted(i, name) && !fits(res.project, i, name))]));
  const names = masters.map(m => m.name);
  // new points go where the main master got them
  const same = new Map(names.map(name => [name, new Map(off.get(name).map((i) => { const want = res.project.glyphs[i].contours; const cs = samePoints(resolveContours(p, i), want, inkOf(i, name).contours); return [i, cs && sameShape(cs, want) ? cs : null]; }))]));
  let q = res.project; const tidy = steps.every(s => !actionById(s.id) || actionById(s.id).group === 'Contours'); // (each shape stays as it is)
  if (names.every(name => [...same.get(name).values()].every(Boolean))) {
    names.forEach(name => same.get(name).forEach((contours, i) => { q = setMasterGlyph(q, i, name, { contours, advance: inkOf(i, name).advance }); }));
    return { ...res, project: q, lost: [], also: [], not: names };
  }
  const lost = new Set(); const failed = new Set(res.failed);
  names.forEach((name) => {
    const own = gids.filter(i => p.glyphs[i]?.meta?.masters?.[name]?.contours?.length || (parts(i) && inkOf(i, name))); if (!own.length) return;
    const there = runActionSet(masterAsProject(p, name), steps, own); there.failed.forEach(i => failed.add(i));
    const touched = new Set(there.changed);
    own.forEach((i) => {
      const now = res.project.glyphs[i]; const was = p.glyphs[i]; const g = there.project.glyphs[i]; const fit = fitted(i, name);
      if (parts(i) && !outlined(i)) { // still parts: where they sit there
        if (g.components?.length === now.components.length) { if (touched.has(i) || now.components !== was.components) q = setMasterGlyph(q, i, name, { contours: [], advance: g.advance, parts: g.components.map(({ dx, dy }) => ({ dx, dy })) }); } else lost.add(i);
        return;
      }
      if (!touched.has(i) && now.contours === was.contours && now.components === was.components) return;
      const want = q.glyphs[i].contours; const drawn = g.components?.length ? resolveContours(there.project, i) : g.contours;
      const twin = same.get(name).get(i); if (tidy && twin) { q = setMasterGlyph(q, i, name, { contours: twin, advance: inkOf(i, name).advance }); return; }
      const matched = () => { const cs = matchContours(want, drawn)?.contours; return cs && sameShape(cs, want) ? cs : null; };
      const contours = !fit || sameShape(drawn, want) ? drawn : twin && !touched.has(i) ? twin : matched() || twin || (tidy && sameShape(inkOf(i, name).contours, want) && inkOf(i, name).contours); // (the main one got no new points: none there either)
      const good = contours && (!fit || sameShape(contours, want)); if (!good) lost.add(i);
      q = setMasterGlyph(q, i, name, { contours: good ? contours : drawn, advance: g.advance });
    });
    res.changed.forEach((i) => { if (p.glyphs[i] && fitted(i, name) && outlined(i) && !fits(q, i, name)) lost.add(i); });
  });
  return { ...res, project: q, failed: [...failed], lost: [...lost], also: names, not: [] };
};

/** The drawings of a word set side by side: { items: { x, d }[], width }. `letters`: { contours, advance } in the order they are read, a space without contours; `rtl`: that order runs to the left. */
export const wordLine = (letters, rtl) => {
  let x = 0; const width = letters.reduce((s, m) => s + m.advance, 0);
  return { width, items: letters.flatMap((m) => { const at = rtl ? width - x - m.advance : x; x += m.advance; return m.contours ? [{ x: at, d: contoursToPath(m.contours, 1) }] : []; }) };
};
