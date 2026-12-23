// Fonts from other editors' sources: a Glyphs file (.glyphs, Glyphs 2 and 3) and a designspace
// (several UFO masters on axes, as fontmake, FontLab and RoboFont write them).
//
// Both become one project: the first master (or the designspace's default source) is the main
// master, the others are kept as masters on the same axes (see masters.js), kerning and kerning
// groups go into the project's source (editable in the Kerning tab), feature code goes through
// the feature-code reader, and anchors make mark groups.

import { readXml, readGlif, partsToProject, anchorsFromGlyphs, drawnOut } from './ufo';
import { reverseContour } from './outline';
import { parseFea, applyFea } from './fea';
import { setSource } from './source';
import { setKerning } from './kerning';
import { addMaster, setMasterGlyph } from './masters';
import { AXIS_NAMES } from './variable';

// ---------------------------------------------------------------------------
// OpenStep property lists (the .glyphs format)
// ---------------------------------------------------------------------------

const BARE = /[A-Za-z0-9_.$/:+\-*]/;

/**
 * Read an old-style (OpenStep) property list. Dictionaries become objects, arrays arrays, and every
 * other value a string (numbers too: "0041" is a code point in hex in Glyphs 2, so the reader can't
 * guess), except that a bare token that looks like a number in a tuple stays a string as well.
 */
export const readOpenStep = (text) => {
  let i = 0;
  const n = text.length;
  const ws = () => {
    for (;;) {
      while (i < n && /\s/.test(text[i])) i++;
      if (text[i] === '/' && text[i + 1] === '/') { while (i < n && text[i] !== '\n') i++; continue; }
      if (text[i] === '/' && text[i + 1] === '*') { const e = text.indexOf('*/', i + 2); i = e < 0 ? n : e + 2; continue; }
      return;
    }
  };
  const fail = (what) => { throw new Error(`The Glyphs file could not be read (${what} at character ${i}).`); };
  const str = () => {
    i++; // "
    let out = '';
    while (i < n && text[i] !== '"') {
      if (text[i] !== '\\') { out += text[i++]; continue; }
      i++;
      const c = text[i];
      if (c === 'n') { out += '\n'; i++; } else if (c === 't') { out += '\t'; i++; } else if (c === 'r') { out += '\r'; i++; }
      else if (c === 'U' || c === 'u') { const h = /^[0-9A-Fa-f]{4}/.exec(text.slice(i + 1, i + 5)); if (h) { out += String.fromCharCode(parseInt(h[0], 16)); i += 5; } else { out += c; i++; } }
      else if (/[0-7]/.test(c)) { const o = /^[0-7]{1,3}/.exec(text.slice(i, i + 3))[0]; out += String.fromCharCode(parseInt(o, 8)); i += o.length; }
      else { out += c; i++; }
    }
    if (text[i] !== '"') fail('an unfinished string');
    i++;
    return out;
  };
  const bare = () => { const s = i; while (i < n && BARE.test(text[i])) i++; if (s === i) fail(`"${text[i]}"`); return text.slice(s, i); };
  const value = () => {
    ws();
    const c = text[i];
    if (c === '{') {
      i++; const obj = {};
      for (;;) {
        ws();
        if (text[i] === '}') { i++; return obj; }
        const key = text[i] === '"' ? str() : bare();
        ws(); if (text[i] !== '=') fail('a missing "="'); i++;
        obj[key] = value();
        ws(); if (text[i] === ';') i++;
      }
    }
    if (c === '(') {
      i++; const arr = [];
      for (;;) {
        ws();
        if (text[i] === ')') { i++; return arr; }
        arr.push(value());
        ws(); if (text[i] === ',') i++;
      }
    }
    if (c === '"') return str();
    if (c === '<') { const e = text.indexOf('>', i); const s = text.slice(i + 1, e); i = e + 1; return s; }
    return bare();
  };
  const v = value();
  return v;
};

const num = (v, d = 0) => { const x = parseFloat(v); return Number.isFinite(x) ? x : d; };
const nums = (s) => String(s || '').replace(/[{}()]/g, ' ').split(/[\s,]+/).filter(Boolean).map(Number);
const list = (v) => (Array.isArray(v) ? v : v === undefined || v === null || v === '' ? [] : [v]);
const param = (obj, name) => list(obj?.customParameters).find(c => c.name === name)?.value;

// ---------------------------------------------------------------------------
// Glyphs file → project
// ---------------------------------------------------------------------------

/** A path's nodes as a TrueType-direction contour. Glyphs 2: "x y LINE SMOOTH"; Glyphs 3: (x,y,l) or (x,y,cs). */
const readNodes = (nodes) => {
  const pts = list(nodes).map((nd) => {
    if (Array.isArray(nd)) {
      const t = String(nd[2] || 'l');
      const type = { l: 'line', c: 'curve', o: 'offcurve', q: 'qcurve' }[t[0]] || 'line';
      return { x: num(nd[0]), y: num(nd[1]), type, smooth: t.endsWith('s') };
    }
    const parts = String(nd).trim().split(/\s+/);
    return { x: num(parts[0]), y: num(parts[1]), type: (parts[2] || 'LINE').toLowerCase(), smooth: parts[3] === 'SMOOTH' };
  });
  if (pts.length < 2) return null;
  const n = pts.length;
  const contour = pts.map((pt, i) => {
    if (pt.type !== 'offcurve') return { x: pt.x, y: pt.y, on: true, ...(pt.smooth ? { smooth: true } : {}) };
    let j = (i + 1) % n; while (pts[j].type === 'offcurve' && j !== i) j = (j + 1) % n;
    return pts[j].type === 'curve' ? { x: pt.x, y: pt.y, on: false, cubic: true } : { x: pt.x, y: pt.y, on: false };
  });
  return reverseContour(contour);
};

/** A component's matrix from Glyphs 2's transform "{a, b, c, d, x, y}" or Glyphs 3's pos/slant/angle/scale. */
const readComponent = (c) => {
  if (c.transform) { const [a = 1, b = 0, cc = 0, d = 1, dx = 0, dy = 0] = nums(c.transform); return { base: c.name, a, b, c: cc, d, dx, dy }; }
  const [dx = 0, dy = 0] = nums(c.pos); const [sx = 1, sy = 1] = c.scale !== undefined ? nums(c.scale) : [1, 1];
  const t = num(c.angle) * Math.PI / 180; const cos = Math.cos(t); const sin = Math.sin(t);
  const r = (x) => Math.round(x * 1e6) / 1e6;
  const [lean = 0, rise = 0] = c.slant !== undefined ? nums(c.slant).map(x => Math.tan(x * Math.PI / 180)) : [];
  const [a, b, cc, d] = [sx * cos, sx * sin, -sy * sin, sy * cos];
  return { base: c.ref || c.name, a: r(a + lean * b), b: r(b + rise * a), c: r(cc + lean * d), d: r(d + rise * cc), dx, dy };
};

/** One layer as { advance, contours, components, anchors }; open paths (brush strokes) are left out. */
const readLayer = (layer, notes) => {
  const contours = []; const components = []; let open = 0;
  const shapes = layer.shapes ? list(layer.shapes) : [...list(layer.paths), ...list(layer.components)];
  shapes.forEach((sh) => {
    if (sh.nodes !== undefined) {
      if (String(sh.closed) === '0') { open++; return; }
      const c = readNodes(sh.nodes); if (c) contours.push(c);
    } else if (sh.ref || sh.name) components.push(readComponent(sh));
  });
  if (open) notes.open = (notes.open || 0) + open;
  const anchors = list(layer.anchors).map(a => { const [x = 0, y = 0] = nums(a.pos ?? a.position); return { name: a.name || '', x, y }; });
  return { advance: num(layer.width), contours, components, anchors };
};

const codePoints = (g, v3) => {
  const u = g.unicode;
  if (u === undefined || u === '') return [];
  if (Array.isArray(u)) return u.map(x => (v3 ? parseInt(x, 10) : parseInt(x, 16))).filter(Number.isFinite);
  return String(u).split(',').map(x => (v3 && /^\d+$/.test(x.trim()) ? parseInt(x, 10) : parseInt(x, 16))).filter(Number.isFinite);
};

// font-wide metrics of a master: Glyphs 2 keeps them on the master, Glyphs 3 in metricValues
const masterMetrics = (doc, m) => {
  const opt = (v) => (v === undefined ? undefined : num(v));
  if (!m.metricValues) return { ascender: opt(m.ascender), descender: opt(m.descender), xHeight: opt(m.xHeight), capHeight: opt(m.capHeight), italicAngle: opt(m.italicAngle) };
  const out = {};
  list(doc.metrics).forEach((def, idx) => {
    const v = num(list(m.metricValues)[idx]?.pos, 0);
    if (def.filter) return; // metrics for some glyphs only
    const key = { ascender: 'ascender', descender: 'descender', 'x-height': 'xHeight', 'cap height': 'capHeight', 'italic angle': 'italicAngle' }[def.type];
    if (key && out[key] === undefined) out[key] = v;
  });
  return out;
};

// a Glyphs 3 property (familyNames, copyrights, designer…): the default language's value
const prop = (doc, key) => {
  const p = list(doc.properties).find(x => x.key === key);
  if (!p) return undefined;
  if (p.value !== undefined) return p.value;
  const vals = list(p.values);
  return (vals.find(v => v.language === 'dflt' || v.language === 'ENG') || vals[0])?.value;
};

// axes and where each master sits on them (the "Axis Location" parameter when given)
const axesOf = (doc, v3) => {
  let axes;
  if (v3) axes = list(doc.axes).map(a => ({ name: a.name, tag: a.tag }));
  else {
    const given = param(doc, 'Axes');
    axes = given ? list(given).map(a => ({ name: a.Name, tag: a.Tag })) : [{ name: 'Weight', tag: 'wght' }, { name: 'Width', tag: 'wdth' }];
  }
  const v2keys = ['weightValue', 'widthValue', 'customValue', 'customValue1', 'customValue2', 'customValue3'];
  const locOf = (m) => {
    const out = {};
    const given = list(param(m, 'Axis Location'));
    axes.forEach((a, idx) => {
      const hit = given.find(x => x.Axis === a.name);
      if (hit) out[a.tag] = num(hit.Location);
      else if (v3) out[a.tag] = num(list(m.axesValues)[idx], 0);
      else out[a.tag] = num(m[v2keys[idx]], idx === 0 ? 100 : idx === 1 ? 100 : 0);
    });
    return out;
  };
  return { axes, locOf };
};

const kernName = (k) => (k.startsWith('@MMK_L_') ? `@kern1.${k.slice(7)}` : k.startsWith('@MMK_R_') ? `@kern2.${k.slice(7)}` : k);

/**
 * A Glyphs file as a project.
 * @param {string|object} text  the .glyphs file, or one already read (see readGlyphsPackage)
 * @param {{ createFont: Function, opentype: object, parseCff?: Function }} deps
 * @returns {Promise<{ project, notes: string[] }>}
 */
export const glyphsToProject = async (text, deps) => {
  const doc = typeof text === 'string' ? readOpenStep(text) : text;
  if (!doc || typeof doc !== 'object' || !Array.isArray(doc.glyphs)) throw new Error('This is not a Glyphs file.');
  const v3 = String(doc['.formatVersion'] || '') === '3';
  const notes = []; const counts = {};
  const masters = list(doc.fontMaster);
  if (!masters.length) throw new Error('This Glyphs file has no masters.');
  // the main master: the one named as the variable font's origin, else the first
  const originName = param(doc, 'Variable Font Origin');
  const main = masters.find(m => m.id === originName || m.name === originName) || masters[0];
  const metrics = masterMetrics(doc, main);
  const upm = num(doc.unitsPerEm, 1000);
  const family = (v3 ? prop(doc, 'familyNames') : undefined) || doc.familyName || 'Untitled';
  const styleOf = (m) => m.name || [m.weight, m.width, m.custom].filter(x => x && x !== 'Regular').join(' ') || 'Regular';

  const order = []; const glifs = new Map(); const byMaster = new Map(masters.map(m => [m.id, new Map()]));
  const kern1 = {}; const kern2 = {};
  let skippedLayers = 0;
  doc.glyphs.forEach((g) => {
    const name = String(g.glyphname ?? '');
    if (!name || glifs.has(name)) return;
    const layers = list(g.layers);
    const mainLayer = layers.find(l => l.layerId === main.id) || layers[0];
    if (!mainLayer) return;
    const own = readLayer(mainLayer, counts);
    glifs.set(name, { ...own, unicodes: codePoints(g, v3) });
    order.push(name);
    if (String(g.export) === '0') counts.noExport = [...(counts.noExport || []), name];
    layers.forEach((l) => {
      if (l === mainLayer) return;
      if (l.associatedMasterId && l.associatedMasterId !== l.layerId) { skippedLayers++; return; }
      byMaster.get(l.layerId)?.set(name, readLayer(l, {}));
    });
    // Glyphs names a glyph's groups by side: the right group is what it shows on its right
    const right = v3 ? g.kernRight : g.rightKerningGroup; const left = v3 ? g.kernLeft : g.leftKerningGroup;
    if (right) (kern1[`@kern1.${right}`] ||= []).push(name);
    if (left) (kern2[`@kern2.${left}`] ||= []).push(name);
  });
  if (!glifs.size) throw new Error('This Glyphs file has no glyphs.');
  const ord = ['.notdef', ...order.filter(n => n !== '.notdef')].filter(n => n !== '.notdef' || glifs.has('.notdef'));

  const info = {
    familyName: family, styleName: styleOf(main), unitsPerEm: upm,
    ascender: metrics.ascender, descender: metrics.descender, xHeight: metrics.xHeight, capHeight: metrics.capHeight, italicAngle: -num(metrics.italicAngle, 0) || 0,
    versionMajor: num(doc.versionMajor, 1), versionMinor: num(doc.versionMinor, 0),
    copyright: (v3 ? prop(doc, 'copyrights') : doc.copyright) || undefined,
    openTypeNameDesigner: (v3 ? prop(doc, 'designers') || prop(doc, 'designer') : doc.designer) || undefined,
    openTypeNameDesignerURL: (v3 ? prop(doc, 'designerURL') : doc.designerURL) || undefined,
    openTypeNameManufacturer: (v3 ? prop(doc, 'manufacturers') || prop(doc, 'manufacturer') : doc.manufacturer) || undefined,
    openTypeNameManufacturerURL: (v3 ? prop(doc, 'manufacturerURL') : doc.manufacturerURL) || undefined,
    openTypeNameLicense: (v3 ? prop(doc, 'licenses') : param(doc, 'license')) || undefined,
    openTypeOS2VendorID: param(doc, 'vendorID') || (v3 ? prop(doc, 'vendorID') : undefined),
  };
  let p = await partsToProject({ info, order: ord, glifs, notes }, deps);

  // feature code: prefixes, classes, then features, as Glyphs writes them out
  const fea = [
    ...list(doc.featurePrefixes).map(f => f.code || ''),
    ...list(doc.classes).filter(c => String(c.disabled) !== '1').map(c => `@${c.name} = [${String(c.code || '').trim()}];`),
    ...list(doc.features).filter(f => String(f.disabled) !== '1').map(f => { const tag = f.tag || f.name; return tag ? `feature ${tag} {\n${f.code || ''}\n} ${tag};` : ''; }),
  ].join('\n');
  if (fea.trim()) {
    const parsed = parseFea(fea, p);
    p = applyFea(p, { ...parsed, kerning: {}, groups: {} });
    if (parsed.problems.length) notes.push(`${parsed.problems.length} line${parsed.problems.length === 1 ? '' : 's'} of the feature code could not be read and ${parsed.problems.length === 1 ? 'was' : 'were'} left out.`);
  }
  // kerning groups and the main master's kerning
  const groups = { ...kern1, ...kern2 };
  const kernAll = v3 ? doc.kerningLTR : doc.kerning;
  const kernMain = kernAll?.[main.id] || {};
  const known = new Set(p.glyphs.map(g => g.name));
  const kerning = {};
  Object.entries(kernMain).forEach(([l, rights]) => Object.entries(rights || {}).forEach(([r, v]) => {
    const L = kernName(l); const R = kernName(r);
    if ((L.startsWith('@') ? groups[L] : known.has(L)) && (R.startsWith('@') ? groups[R] : known.has(R)) && num(v)) kerning[`${L}|${R}`] = Math.round(num(v));
  }));
  const otherKern = masters.filter(m => m !== main && Object.values(kernAll?.[m.id] || {}).some(x => Object.keys(x || {}).length)).length;
  if (otherKern) notes.push(`Kerning is ${styleOf(main)}'s: the kerning of ${otherKern === 1 ? 'the other master' : `${otherKern} other masters`} was left out.`);
  if (v3 && doc.kerningRTL && Object.keys(doc.kerningRTL).length) notes.push('Right-to-left kerning (kerningRTL) was left out; kern those pairs again in a text tab.');
  p = setKerning(setSource(p, { groups: { ...(p.design?.groups || {}), ...groups } }), kerning);
  p.anchors = anchorsFromGlyphs(ord, glifs);
  if (counts.noExport?.length) {
    const ids = new Set(counts.noExport);
    p = { ...p, glyphs: p.glyphs.map(g => (ids.has(g.name) ? { ...g, meta: { ...(g.meta || {}), noExport: true } } : g)) };
  }

  // the other masters, on the file's axes
  const others = masters.filter(m => m !== main);
  if (others.length) {
    const { axes, locOf } = axesOf(doc, v3);
    const mainLoc = locOf(main);
    const used = axes.filter(a => others.some(m => locOf(m)[a.tag] !== mainLoc[a.tag]));
    p = setSource(p, { mainMaster: styleOf(main), axes: used.map(a => ({ tag: a.tag, name: a.name || AXIS_NAMES[a.tag] || a.tag, min: mainLoc[a.tag], default: mainLoc[a.tag], max: mainLoc[a.tag] })) });
    const gid = new Map(p.glyphs.map((g, i) => [g.name, i]));
    let added = 0;
    others.forEach((m) => {
      const loc = Object.fromEntries(used.map(a => [a.tag, locOf(m)[a.tag]]));
      let name = styleOf(m); let k = 2;
      while (name === styleOf(main) || (p.design?.masters || []).some(x => x.name === name)) name = `${styleOf(m)} ${k++}`;
      try {
        // the master starts as a copy of the main one; then every glyph it draws its own way replaces the copy
        p = addMaster(p, { name, location: loc }).project;
        const own = byMaster.get(m.id); const odd = [];
        own?.forEach((lay, gname) => {
          const i = gid.get(gname); const g = p.glyphs[i];
          if (!g) return;
          if (g.components?.length || !g.contours.length) { // parts or a space: its width, and where the parts sit
            const same = !lay.contours.length && lay.components.length === (g.components?.length || 0) && lay.components.every((c, k) => c.base === p.glyphs[g.components[k].glyph].name && ['a', 'b', 'c', 'd'].every(f => Math.abs(c[f] - g.components[k][f]) < 1e-4));
            if (!same) odd.push(gname);
            p = setMasterGlyph(p, i, name, { contours: [], advance: lay.advance, parts: same && lay.components.length ? lay.components : null });
            return;
          }
          const drawing = drawnOut(own, gname);
          if (drawing.length) p = setMasterGlyph(p, i, name, { contours: drawing.map(c => c.map(pt => ({ ...pt, x: Math.round(pt.x), y: Math.round(pt.y) }))), advance: lay.advance });
        });
        if (odd.length) notes.push(`${name}: ${odd.length} glyph${odd.length === 1 ? ' is' : 's are'} built from other parts than in the main master, so ${odd.length === 1 ? 'it keeps' : 'they keep'} the main master's (${odd.slice(0, 8).join(', ')}${odd.length > 8 ? '…' : ''}).`);
        added++;
      } catch (err) { notes.push(`The master ${name} was left out: ${err.message}`); }
    });
    if (added) notes.push(`${added + 1} masters: ${styleOf(main)} is the main one; the others are in Font info → Masters.`);
  }
  if (counts.open) notes.push(`${counts.open} open path${counts.open === 1 ? '' : 's'} (brush or line strokes) left out.`);
  if (skippedLayers) notes.push(`${skippedLayers} brace or bracket layer${skippedLayers === 1 ? '' : 's'} left out.`);
  return { project: p, notes };
};

/**
 * A .glyphspackage folder (Glyphs 3's one-file-per-glyph format) as one Glyphs document:
 * fontinfo.plist holds the font, glyphs/*.glyph the glyphs, order.plist their order.
 * @param {Map<string, Uint8Array>} files
 */
export const readGlyphsPackage = (files) => {
  const dec = new TextDecoder();
  const info = [...files.keys()].find(k => /\.glyphspackage\/fontinfo\.plist$/i.test(k));
  if (!info) return null;
  const root = info.slice(0, -'fontinfo.plist'.length);
  const doc = readOpenStep(dec.decode(files.get(info)));
  const glyphs = [...files.keys()].filter(k => k.startsWith(`${root}glyphs/`) && k.endsWith('.glyph')).map(k => readOpenStep(dec.decode(files.get(k))));
  const orderFile = files.get(`${root}order.plist`);
  const order = orderFile ? list(readOpenStep(dec.decode(orderFile))) : [];
  const rank = new Map(order.map((n, i) => [n, i]));
  glyphs.sort((a, b) => (rank.get(a.glyphname) ?? 1e9) - (rank.get(b.glyphname) ?? 1e9));
  return { ...doc, glyphs };
};

// ---------------------------------------------------------------------------
// Designspace → project
// ---------------------------------------------------------------------------

/** Straight between the given [from, to] points; the ends stay. */
const along = (points, v) => {
  if (!points.length) return v;
  if (v <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) if (v <= points[i][0]) { const [a0, b0] = points[i - 1]; const [a1, b1] = points[i]; return b0 + (b1 - b0) * (v - a0) / (a1 - a0 || 1); }
  return points[points.length - 1][1];
};

/**
 * Read a .designspace: axes (with their maps), sources and named styles. Locations are design
 * values; an axis's toUser and toDesign turn them into the values people see and back.
 */
export const readDesignspace = (text) => {
  const root = readXml(text).children.find(c => c.name === 'designspace');
  if (!root) throw new Error('This is not a designspace file.');
  const kids = (el, name) => (el?.children || []).filter(c => c.name === name);
  const axesEl = kids(root, 'axes')[0];
  const axes = kids(axesEl, 'axis').map((a) => {
    const map = kids(a, 'map').map(m => [num(m.attrs.input), num(m.attrs.output)]).sort((x, y) => x[0] - y[0]);
    const toDesign = (u) => along(map, u);
    const back = map.map(([u, d]) => [d, u]).sort((x, y) => x[0] - y[0]);
    const toUser = (d) => Math.round(along(back, d) * 1000) / 1000;
    return { map, toUser, tag: a.attrs.tag, name: a.attrs.name, min: num(a.attrs.minimum), default: num(a.attrs.default), max: num(a.attrs.maximum), designDefault: toDesign(num(a.attrs.default)), toDesign };
  });
  const placeOf = (s) => {
    const loc = {};
    kids(kids(s, 'location')[0], 'dimension').forEach((d) => { const ax = axes.find(a => a.name === d.attrs.name); if (ax) loc[ax.tag] = d.attrs.xvalue !== undefined ? num(d.attrs.xvalue) : ax.toDesign(num(d.attrs.uservalue)); });
    axes.forEach(a => { if (loc[a.tag] === undefined) loc[a.tag] = a.designDefault; });
    return loc;
  };
  const instances = kids(kids(root, 'instances')[0], 'instance').map(s => ({ name: s.attrs.stylename || s.attrs.name || '', location: placeOf(s) })).filter(s => s.name);
  const rules = kids(kids(root, 'rules')[0], 'rule').length;
  const sources = kids(kids(root, 'sources')[0], 'source').map((s) => {
    const loc = placeOf(s);
    return { filename: s.attrs.filename || '', name: s.attrs.stylename || s.attrs.name || '', layer: s.attrs.layer || null, location: loc, copiesInfo: kids(s, 'info').some(i => i.attrs.copy === '1') };
  });
  return { axes, sources, instances, rules };
};

/**
 * A designspace and its UFOs as one project with masters.
 * @param {Map<string, Uint8Array>} files  paths of the .designspace and the UFO folders next to it
 * @param {Function} ufoToProject  the UFO reader (passed in to keep this module light)
 */
export const designspaceToProject = async (files, ufoToProject, deps) => {
  const dec = new TextDecoder();
  const dsPath = [...files.keys()].find(k => /\.designspace$/i.test(k));
  if (!dsPath) throw new Error('No .designspace file here.');
  const dir = dsPath.includes('/') ? dsPath.slice(0, dsPath.lastIndexOf('/') + 1) : '';
  const { axes, sources, instances, rules } = readDesignspace(dec.decode(files.get(dsPath)));
  const notes = [];
  if (rules) notes.push(`${rules} rule${rules === 1 ? '' : 's'} that swap${rules === 1 ? 's' : ''} glyphs along the axes left out.`);
  const full = sources.filter(s => !s.layer);
  if (sources.length > full.length) notes.push(`${sources.length - full.length} sparse layer source${sources.length - full.length === 1 ? '' : 's'} left out.`);
  if (!full.length) throw new Error('The designspace has no sources.');
  const atDefault = (s) => axes.every(a => s.location[a.tag] === a.designDefault);
  const main = full.find(atDefault) || full.find(s => s.copiesInfo) || full[0];
  const filesOf = (s) => {
    const path = []; `${dir}${s.filename}`.split(/[\\/]/).forEach((x) => { if (x === '..') path.pop(); else if (x && x !== '.') path.push(x); });
    const folder = `${path.join('/')}/`;
    const out = new Map();
    files.forEach((v, k) => { if (k.startsWith(folder)) out.set(k, v); });
    if (!out.size) throw new Error(`${s.filename} is not in the files given. Put the .designspace and its UFO folders in one ZIP.`);
    return out;
  };
  const first = await ufoToProject(filesOf(main), deps);
  let p = first.project;
  notes.push(...first.notes);
  const moving = axes.filter(a => full.some(s => s.location[a.tag] !== main.location[a.tag]));
  const userPlace = (loc) => Object.fromEntries(moving.map(a => [a.tag, a.toUser(loc[a.tag])]));
  const mainLoc = userPlace(main.location);
  // between the masters, the values people see follow the axis's map
  const mapOf = (a) => {
    const at = [...new Map(full.map(s => [s.location[a.tag], a.toUser(s.location[a.tag])]))].sort((x, y) => x[0] - y[0]);
    const pairs = a.map.map(([u, d]) => [u, Math.round(along(at, d) * 1000) / 1000]).filter(([u]) => u >= at[0][1] && u <= at[at.length - 1][1]);
    return pairs.some(([u, v]) => Math.abs(u - v) > 0.01) ? { map: pairs } : {};
  };
  const styles = instances.map(i => ({ name: i.name, location: userPlace(i.location) }));
  p = setSource(p, { mainMaster: main.name || 'Regular', axes: moving.map(a => ({ tag: a.tag, name: a.name, min: mainLoc[a.tag], default: mainLoc[a.tag], max: mainLoc[a.tag], ...mapOf(a) })), ...(styles.length && moving.length ? { styles } : {}) });
  let kerned = 0;
  for (const s of full) {
    if (s === main) continue;
    try {
      const { project: src } = await ufoToProject(filesOf(s), deps);
      if (Object.keys(src.design?.kerning || {}).length) kerned++;
      const name = s.name || `Master ${(p.design?.masters || []).length + 2}`;
      const r = addMaster(p, { name, location: userPlace(s.location), source: src });
      p = r.project;
      if (r.differs.length) notes.push(`${name}: ${r.differs.length} glyph${r.differs.length === 1 ? ' does' : 's do'} not match the main master's points.`);
    } catch (err) { notes.push(`${s.name || s.filename} was left out: ${err.message}`); }
  }
  if (kerned) notes.push(`Kerning is the main master's: the kerning of ${kerned === 1 ? 'the other master' : `${kerned} other masters`} was left out.`);
  const n = (p.design?.masters || []).length;
  if (n) notes.push(`${n + 1} masters on ${moving.map(a => a.name).join(', ')}; they are in Font info → Masters.`);
  return { project: p, notes };
};

export { readGlif };
