// Scripting (FontLab/FontForge Python, here JavaScript): a small `font` object over the same
// edit functions the app uses, so a script's changes are one undo step like any other edit.
// Runs in a worker on a copy of the project (see scriptWorker.js); a script can't touch the page.

import { setSpacing, renameGlyph, putGlyph, setOutline, transformGlyphs, setUnicodes, setGlyphProps } from './edits';
import { inkBounds, glyphBounds, resolveContours } from './project';
import { setMeta, sourceOf } from './source';
import { setKern, validGlyphName, GLYPH_NAME_RULE } from './kerning';
import { buildFromRecipe } from './recipes';
import { ACTIONS, defaultsOf, settingOk } from './effects';
import { actionBeneath, onlyMoved } from './reshape';
import { designsOn, underDesigns } from './designs';
import { keepLean } from './conjunctBuilder';

const MAX_LINES = 2000;
/** A number a script gave, or an error that says what is wrong. */
const number = (v, what) => { const n = typeof v === 'string' && v.trim() ? Number(v) : v; if (typeof n !== 'number' || !Number.isFinite(n)) throw new Error(`${what} must be a number`); return n; };
/** Code points from numbers or characters, one or a list. */
const codes = (list) => [].concat(list ?? []).map((c) => {
  const cp = typeof c === 'string' && [...c].length === 1 ? c.codePointAt(0) : c;
  if (!Number.isInteger(cp) || cp < 0 || cp > 0x10FFFF) throw new Error(`${JSON.stringify(c)} is not a character or a code point`);
  return cp;
});
const named = (name) => { const n = typeof name === 'string' ? name.trim() : name; if (!validGlyphName(n)) throw new Error(`${JSON.stringify(name) ?? 'nothing'} can’t be a name. ${GLYPH_NAME_RULE}`); return n; };
/** Contours a script gave, as the editor keeps them; an error says which one can't be drawn. */
const contoursFrom = (list) => {
  if (!Array.isArray(list) || !list.every(Array.isArray)) throw new Error('setContours needs a list of contours, each a list of points');
  return list.map((c, ci) => {
    const pts = c.map((pt) => { const on = pt?.on !== false; return { x: Math.round(number(pt?.x, 'x of a point')), y: Math.round(number(pt?.y, 'y of a point')), on, ...(!on && pt.cubic ? { cubic: true } : {}), ...(on && pt.smooth ? { smooth: true } : {}) }; });
    const at = (i) => pts[(i + pts.length) % pts.length];
    // a cubic curve: a point, two handles, a point
    const paired = (i) => (at(i + 1).cubic && at(i - 1).on && at(i + 2).on) || (at(i - 1).cubic && at(i - 2).on && at(i + 1).on);
    if (pts.some((p, i) => p.cubic && !paired(i))) throw new Error(`Contour ${ci + 1}: cubic handles come in pairs, between two points on the curve`);
    return pts;
  }).filter(c => c.length);
};
/** Glyphs a font file can't hold would be written as something else without a word: say so instead. */
const checkSizes = (was, p) => p.glyphs.forEach((g, i) => {
  if (g === was.glyphs[i] || g.removed) return;
  if (!(g.advance >= 0 && g.advance <= 0xFFFF)) throw new Error(`${g.name} would be ${g.advance} wide; a font can hold widths from 0 to 65,535`);
  const b = glyphBounds(p, i);
  if (b && !Object.values(b).every(v => Math.abs(v) <= 32767)) throw new Error(`${g.name} would reach further than 32,767 units from its origin, more than a font can hold`);
});

/**
 * Run `code` with `font`, `print` and `selection` in scope.
 * @returns {{ project, output: string[], error: string|null, changed: boolean }}
 */
export const runScript = (project, code, { selection = [] } = {}) => {
  let p = project;
  const output = []; let more = 0; const leaned = new Map(); // slant → the glyphs leaned by it, one after the other
  const fmt = (v) => (typeof v === 'string' ? v : (() => { try { return JSON.stringify(v); } catch { return String(v); } })());
  const print = (...args) => { if (output.length < MAX_LINES) output.push(args.map(fmt).join(' ')); else more++; };
  const idOf = (ref) => {
    if (typeof ref === 'number') return p.glyphs[ref] && !p.glyphs[ref].removed ? ref : -1;
    let i = p.glyphs.findIndex(g => !g.removed && g.name === ref);
    if (i < 0 && typeof ref === 'string' && [...ref].length === 1) i = p.glyphs.findIndex(g => !g.removed && g.unicodes.includes(ref.codePointAt(0)));
    return i;
  };
  const need = (ref) => { const i = idOf(ref); if (i < 0) throw new Error(`No glyph ${ref}`); return i; };
  const nameOf = (ref) => p.glyphs[need(ref)].name;
  // one side of a kerning pair: a glyph, or a kerning group (@kern1.A)
  const side = (ref) => (typeof ref === 'string' && sourceOf(p).groups?.[ref] ? ref : nameOf(ref));
  const copy = (cs) => cs.map(c => c.map(pt => ({ ...pt })));
  const view = (i) => {
    const g = p.glyphs[i]; const b = inkBounds(p, i);
    return {
      id: i, name: g.name, unicodes: [...g.unicodes], char: g.unicodes[0] !== undefined ? String.fromCodePoint(g.unicodes[0]) : '',
      width: g.advance, lsb: b ? Math.round(b.xMin) : null, rsb: b ? Math.round(g.advance - b.xMax) : null, bounds: b,
      contours: copy(g.contours), components: (g.components || []).map(c => ({ glyph: p.glyphs[c.glyph]?.name, dx: c.dx, dy: c.dy })),
      empty: !g.contours.length && !g.components?.length, meta: structuredClone(g.meta || {}),
    };
  };
  const font = {
    get upm() { return p.upm; },
    get count() { return p.glyphs.filter(g => !g.removed).length; },
    names: () => p.glyphs.filter(g => !g.removed).map(g => g.name),
    glyphs: () => p.glyphs.map((g, i) => (g.removed ? null : view(i))).filter(Boolean),
    glyph: (ref) => { const i = idOf(ref); return i < 0 ? null : view(i); },
    outline: (ref) => copy(resolveContours(p, need(ref))),
    setWidth: (ref, w) => { p = setSpacing(p, need(ref), { advance: number(w, 'width') }); },
    setSidebearings: (ref, lsb, rsb) => { p = setSpacing(p, need(ref), { lsb: lsb === null || lsb === undefined ? undefined : number(lsb, 'left side bearing'), rsb: rsb === null || rsb === undefined ? undefined : number(rsb, 'right side bearing') }); },
    // names tell glyphs apart in the saved project, so no two may have the same
    rename: (ref, to) => {
      const i = need(ref); const name = named(to);
      const j = p.glyphs.findIndex((g, k) => k !== i && g.name === name);
      if (j >= 0 && !p.glyphs[j].removed) throw new Error(`There is a glyph ${name} already`);
      // a deleted glyph gives its name up
      if (j >= 0) { let free = `${name}.deleted`; while (p.glyphs.some(g => g.name === free)) free += '.1'; p = setGlyphProps(p, j, { name: free }); }
      p = renameGlyph(p, i, name);
    },
    setUnicodes: (ref, list) => { p = setUnicodes(p, need(ref), codes(list)); },
    setContours: (ref, contours) => {
      p = setOutline(p, need(ref), { contours: contoursFrom(contours), components: [] });
    },
    transform: (ref, spec, opts = {}) => {
      const by = Object.fromEntries(Object.entries(spec || {}).filter(([, v]) => v !== undefined).map(([k, v]) => [k, number(v, k)]));
      const i = need(ref); let g = p.glyphs[i]; const turn = (d) => { g = d.glyphs[i]; return transformGlyphs(d, [i], by, { keepSidebearings: !!opts.keepSidebearings }); };
      p = designsOn(p).length && !onlyMoved(by) ? underDesigns(p, turn).project : turn(p); // (a letter with designs is changed as it was drawn, and gets them again)
      if (by.skewX && Object.entries(by).every(([k, v]) => ['skewX', 'ox', 'oy', 'dx', 'dy'].includes(k) || (k === 'rotate' ? !v : v === 1))) (leaned.get(by.skewX) || leaned.set(by.skewX, new Map()).get(by.skewX)).set(i, [g, p.glyphs[i]]);
    },
    addGlyph: (name, { unicodes = [], width } = {}) => { const made = putGlyph(p, { name: name === undefined || name === null ? undefined : named(name), unicodes: codes(unicodes), advance: width === undefined ? undefined : number(width, 'width') }); p = made.project; return p.glyphs[made.gid].name; },
    setKern: (left, right, value) => {
      if (Math.abs(number(value, 'kerning')) > 32767) throw new Error('kerning can be at most 32,767 units');
      p = setKern(p, side(left), side(right), number(value, 'kerning'));
    },
    addRule: (feature, input, output) => {
      if (!/^[A-Za-z0-9]{4}$/.test(feature)) throw new Error(`${JSON.stringify(feature) ?? 'nothing'} is not a feature: it needs four letters or digits, such as liga or ss01`);
      if (![].concat(input).length) throw new Error('A rule needs at least one glyph to replace');
      p = { ...p, rules: [...(p.rules || []), { kind: 'sub', feature, input: [].concat(input).map(nameOf), output: nameOf(output) }] };
    },
    build: (ref, recipe, opts) => { const r = buildFromRecipe(p, need(ref), recipe, opts); if (r.error) throw new Error(r.error); p = r.project; },
    note: (ref, text) => { p = setMeta(p, [need(ref)], { note: text ? fmt(text) : undefined }); },
    flag: (ref, colour) => { p = setMeta(p, [need(ref)], { flag: colour || undefined }); },
    tag: (ref, ...tags) => { const i = need(ref); p = setMeta(p, [i], { tags: [...new Set([...(p.glyphs[i].meta?.tags || []), ...tags])] }); },
    action: (id, settings = {}, refs = null) => {
      const a = ACTIONS.find(x => x.id === id);
      if (!a) throw new Error(`No action ${id}. Actions: ${ACTIONS.map(x => x.id).join(', ')}`);
      if (a.needsPathOps) throw new Error(`${a.label} isn’t available in scripts yet; use Actions.`);
      const all = { ...defaultsOf(a), ...settings };
      const wrong = (a.settings || []).find(s => !settingOk(s, all[s.key]));
      if (wrong) throw new Error(`${id}: ${JSON.stringify(all[wrong.key]) ?? 'nothing'} can’t be used for ${wrong.key}`);
      const ids = refs === null || refs === undefined ? p.glyphs.map((_, i) => i).filter(i => i > 0) : [].concat(refs).map(need);
      p = actionBeneath(p, a, all, ids).project;
    },
  };
  const sel = selection.map(i => p.glyphs[i]?.name).filter(Boolean);
  let error = null;
  try {
    const fn = new Function('font', 'print', 'selection', `"use strict";\n${code}`);
    fn(font, print, sel);
    // conjuncts leaned with their letters go on following them
    leaned.forEach((list, slant) => { const still = [...list].filter(([i, [, now]]) => p.glyphs[i] === now); const lean = (d) => { const glyphs = d.glyphs.slice(); still.forEach(([i, [was]]) => { glyphs[i] = was; }); return keepLean({ ...d, glyphs }, d, still.map(([i]) => i), slant); }; p = designsOn(p).length ? underDesigns(p, lean).project : lean(p); });
    checkSizes(project, p);
  } catch (e) { error = e?.message || String(e); }
  if (more) output.push(`… ${more.toLocaleString()} more ${more === 1 ? 'line' : 'lines'}`);
  return { project: error ? project : p, output, error, changed: !error && p !== project };
};

/** Example scripts shown in the panel. */
export const SCRIPT_EXAMPLES = [
  { name: 'List the empty glyphs', code: "const empty = font.glyphs().filter(g => g.empty && g.unicodes.length);\nprint(empty.length, 'characters have no drawing:');\nprint(empty.map(g => g.char || g.name).join(' '));" },
  { name: 'Same side bearings for the digits', code: "for (const d of '0123456789') {\n  if (font.glyph(d)) font.setSidebearings(d, 40, 40);\n}\nprint('done');" },
  { name: 'Tag every Bengali conjunct glyph', code: "for (const g of font.glyphs()) {\n  if (/^bn.*_/.test(g.name) || g.name.includes('_')) font.tag(g.name, 'conjunct');\n}" },
  { name: 'Widths of the selected glyphs', code: "for (const n of selection) {\n  const g = font.glyph(n);\n  print(n, 'width', g.width, 'left', g.lsb, 'right', g.rsb);\n}" },
  { name: 'Make .ss01 copies of the selection', code: "for (const n of selection) {\n  const g = font.glyph(n);\n  const copy = font.addGlyph(n + '.ss01', { width: g.width });\n  font.setContours(copy, font.outline(n));\n  font.addRule('ss01', [n], copy);\n}" },
];
