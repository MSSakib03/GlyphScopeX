// Scripting (FontLab/FontForge Python, here JavaScript): a small `font` object over the same
// edit functions the app uses, so a script's changes are one undo step like any other edit.
// Runs in a worker on a copy of the project (see scriptWorker.js); a script can't touch the page.

import { setSpacing, renameGlyph, addGlyph, setOutline, transformGlyphs, setUnicodes } from './edits';
import { glyphBounds, resolveContours } from './project';
import { setMeta } from './source';
import { setKern } from './kerning';
import { buildFromRecipe } from './recipes';
import { ACTIONS, runAction } from './effects';

/**
 * Run `code` with `font`, `print` and `selection` in scope.
 * @returns {{ project, output: string[], error: string|null, changed: boolean }}
 */
export const runScript = (project, code, { selection = [] } = {}) => {
  let p = project;
  const output = [];
  const fmt = (v) => (typeof v === 'string' ? v : (() => { try { return JSON.stringify(v); } catch { return String(v); } })());
  const print = (...args) => { if (output.length < 2000) output.push(args.map(fmt).join(' ')); };
  const idOf = (ref) => {
    if (typeof ref === 'number') return p.glyphs[ref] ? ref : -1;
    let i = p.glyphs.findIndex(g => !g.removed && g.name === ref);
    if (i < 0 && typeof ref === 'string' && [...ref].length === 1) i = p.glyphs.findIndex(g => !g.removed && g.unicodes.includes(ref.codePointAt(0)));
    return i;
  };
  const need = (ref) => { const i = idOf(ref); if (i < 0) throw new Error(`No glyph ${ref}`); return i; };
  const copy = (cs) => cs.map(c => c.map(pt => ({ ...pt })));
  const view = (i) => {
    const g = p.glyphs[i]; const b = glyphBounds(p, i);
    return {
      id: i, name: g.name, unicodes: [...g.unicodes], char: g.unicodes[0] !== undefined ? String.fromCodePoint(g.unicodes[0]) : '',
      width: g.advance, lsb: b ? b.xMin : null, rsb: b ? g.advance - b.xMax : null, bounds: b,
      contours: copy(g.contours), components: (g.components || []).map(c => ({ glyph: p.glyphs[c.glyph]?.name, dx: c.dx, dy: c.dy })),
      empty: !g.contours.length && !g.components?.length, meta: { ...(g.meta || {}) },
    };
  };
  const font = {
    get upm() { return p.upm; },
    get count() { return p.glyphs.length; },
    names: () => p.glyphs.filter(g => !g.removed).map(g => g.name),
    glyphs: () => p.glyphs.map((g, i) => (g.removed ? null : view(i))).filter(Boolean),
    glyph: (ref) => { const i = idOf(ref); return i < 0 ? null : view(i); },
    outline: (ref) => copy(resolveContours(p, need(ref))),
    setWidth: (ref, w) => { p = setSpacing(p, need(ref), { advance: w }); },
    setSidebearings: (ref, lsb, rsb) => { p = setSpacing(p, need(ref), { lsb: lsb ?? undefined, rsb: rsb ?? undefined }); },
    rename: (ref, name) => { p = renameGlyph(p, need(ref), name); },
    setUnicodes: (ref, list) => { p = setUnicodes(p, need(ref), list); },
    setContours: (ref, contours) => { p = setOutline(p, need(ref), { contours: copy(contours).map(c => c.map(pt => ({ x: Math.round(pt.x), y: Math.round(pt.y), on: pt.on !== false, ...(pt.cubic ? { cubic: true } : {}) }))) }); },
    transform: (ref, spec, opts = {}) => { p = transformGlyphs(p, [need(ref)], spec, { keepSidebearings: !!opts.keepSidebearings }); },
    addGlyph: (name, { unicodes = [], width } = {}) => { p = addGlyph(p, { name, unicodes, advance: width }); return p.glyphs[p.glyphs.length - 1].name; },
    setKern: (left, right, value) => { p = setKern(p, left, right, value); },
    addRule: (feature, input, output) => { p = { ...p, rules: [...(p.rules || []), { kind: 'sub', feature, input: [].concat(input), output }] }; },
    build: (ref, recipe, opts) => { const r = buildFromRecipe(p, need(ref), recipe, opts); if (r.error) throw new Error(r.error); p = r.project; },
    note: (ref, text) => { p = setMeta(p, [need(ref)], { note: text || undefined }); },
    flag: (ref, colour) => { p = setMeta(p, [need(ref)], { flag: colour || undefined }); },
    tag: (ref, ...tags) => { const i = need(ref); p = setMeta(p, [i], { tags: [...new Set([...(p.glyphs[i].meta?.tags || []), ...tags])] }); },
    action: (id, settings = {}, refs = null) => {
      const a = ACTIONS.find(x => x.id === id);
      if (!a) throw new Error(`No action ${id}. Actions: ${ACTIONS.map(x => x.id).join(', ')}`);
      if (a.needsPathOps) throw new Error(`${a.label} isn’t available in scripts yet; use Actions.`);
      const ids = (refs || p.glyphs.map((_, i) => i)).map(r => (typeof r === 'number' ? r : idOf(r))).filter(i => i > 0);
      p = runAction(p, a, { ...Object.fromEntries((a.settings || []).map(s => [s.key, s.value])), ...settings }, ids).project;
    },
  };
  const sel = selection.map(i => p.glyphs[i]?.name).filter(Boolean);
  let error = null;
  try {
    const fn = new Function('font', 'print', 'selection', `"use strict";\n${code}`);
    fn(font, print, sel);
  } catch (e) { error = e?.message || String(e); }
  return { project: error ? project : p, output, error, changed: !error && p !== project };
};

/** Example scripts shown in the panel. */
export const SCRIPT_EXAMPLES = [
  { name: 'List the empty glyphs', code: "const empty = font.glyphs().filter(g => g.empty && g.unicodes.length);\nprint(empty.length, 'characters have no drawing:');\nprint(empty.map(g => g.char || g.name).join(' '));" },
  { name: 'Same side bearings for the digits', code: "for (const d of '0123456789') {\n  if (font.glyph(d)) font.setSidebearings(d, 40, 40);\n}\nprint('done');" },
  { name: 'Tag every Bangla conjunct glyph', code: "for (const g of font.glyphs()) {\n  if (/^bn.*_/.test(g.name) || g.name.includes('_')) font.tag(g.name, 'conjunct');\n}" },
  { name: 'Widths of the selected glyphs', code: "for (const n of selection) {\n  const g = font.glyph(n);\n  print(n, 'width', g.width, 'left', g.lsb, 'right', g.rsb);\n}" },
  { name: 'Make .ss01 copies of the selection', code: "for (const n of selection) {\n  const g = font.glyph(n);\n  const copy = font.addGlyph(n + '.ss01', { width: g.width });\n  font.setContours(copy, font.outline(n));\n  font.addRule('ss01', [n], copy);\n}" },
];
