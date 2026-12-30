// Fonts from other editors' sources: a Glyphs file (.glyphs, Glyphs 2 and 3) and a designspace
// (several UFO masters on axes, as fontmake, FontLab and RoboFont write them).
//
// Both become one project: the first master (or the designspace's default source) is the main
// master, the others are kept as masters on the same axes (see masters.js), kerning and kerning
// groups go into the project's source (editable in the Kerning tab), feature code goes through
// the feature-code reader, and anchors make mark groups.

import { readXml, readGlif, readPlist, partsToProject, anchorsFromGlyphs, joinsFromGlyphs, feaNote, tidyPath, drawnOut } from './ufo';
import { reverseContour, transformContours, applyPoint } from './outline';
import { parseFea, applyFea, codeAnchors } from './fea';
import { setSource } from './source';
import { setKerning } from './kerning';
import { takeContexts } from './contextKern';
import { addMaster, addingMaster, sameShape, setMasterGlyph } from './masters';
import { matchContours, sameStarts } from './matchmaker';
import { breath, inPieces } from './pieces';
import { needsDrawing } from './drawn';
import { AXIS_NAMES, WEIGHT_NAMES, WIDTH_NAMES, WIDTH_CLASS_PERCENT, VariationModel, supportScalar } from './variable';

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
    if (c === '<') { const e = text.indexOf('>', i); if (e < 0) fail('unfinished data'); const s = text.slice(i + 1, e); i = e + 1; return s; }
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

/**
 * A smart part as one component sets it (`piece`: { Height: 80 }): its layers are the ends of its
 * settings, and the drawing is between them. Null when it is the plain drawing, or its layers don't fit.
 */
const smartOutline = (g, piece, masterId, notes) => {
  const axes = list(g?.partsSettings); if (!axes.length || !piece) return null;
  const layers = list(g.layers).filter(l => (l.associatedMasterId || l.layerId) === masterId); const home = layers.find(l => l.layerId === masterId); if (!home) return null;
  const end = (l, a) => num(l.partSelection?.[a.name], 1); // 1: the smallest value, 2: the largest
  const at = Object.fromEntries(axes.map((a) => {
    const low = num(a.bottomValue); const high = num(a.topValue, 100); const t = piece[a.name] === undefined || high === low ? null : Math.max(0, Math.min(1, (num(piece[a.name]) - low) / (high - low)));
    return [a.name, t === null ? 0 : end(home, a) === 2 ? 1 - t : t];
  }));
  if (Object.values(at).every(t => !t)) return null;
  const places = new Map(); // the ends drawn, the glyph's own first
  [home, ...layers.filter(l => l !== home && l.partSelection)].forEach((l) => { const loc = Object.fromEntries(axes.map(a => [a.name, end(l, a) === end(home, a) ? 0 : 1])); const key = JSON.stringify(loc); if (!places.has(key)) places.set(key, { loc, layer: readLayer(l, {}) }); });
  const all = [...places.values()]; const base = all[0].layer; const kinds = (cs) => cs.map(c => c.map(pt => (pt.on ? 'o' : pt.cubic ? 'c' : 'q')).join('')).join('/');
  if (all.length < 2 || all.some(x => x.layer.components.length || kinds(x.layer.contours) !== kinds(base.contours))) { notes.unfit = (notes.unfit || 0) + 1; return null; }
  const model = new VariationModel(all.map(x => x.loc), axes.map(a => a.name)); const deltas = model.getDeltas(all.map(x => x.layer.contours.flat().flatMap(pt => [pt.x, pt.y])));
  const xy = deltas[0].map((_, i) => model.supports.reduce((s, sup, k) => s + supportScalar(at, sup) * deltas[k][i], 0)); let i = 0;
  return base.contours.map(c => c.map((pt) => { const q = { ...pt, x: xy[i], y: xy[i + 1] }; i += 2; return q; }));
};

/** One layer as { advance, contours, components, anchors }; open paths (brush strokes) are left out. `parts`: the file's glyphs by name, for smart parts. */
const readLayer = (layer, notes, parts = null, masterId = layer.layerId) => {
  const contours = []; const components = []; let open = 0;
  const shapes = layer.shapes ? list(layer.shapes) : [...list(layer.paths), ...list(layer.components)];
  shapes.forEach((sh) => {
    if (sh.nodes !== undefined) {
      if (String(sh.closed) === '0') { open++; return; }
      const c = readNodes(sh.nodes); if (c) contours.push(c);
    } else if (sh.ref || sh.name) {
      const c = readComponent(sh); const drawn = parts && smartOutline(parts.get(c.base), sh.piece, masterId, notes);
      if (drawn) contours.push(...transformContours(drawn, [c.a, c.b, c.c, c.d, c.dx, c.dy])); else components.push(c);
    }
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

/** Straight from point to point ([from, to] pairs in order), and on in the same way past the ends. */
const onward = (points, v) => {
  if (points.length < 2) return points.length ? points[0][1] + v - points[0][0] : v;
  const k = Math.max(1, Math.min(points.length - 1, points.findIndex(([a]) => a >= v) < 0 ? points.length - 1 : points.findIndex(([a]) => a >= v)));
  const [a0, b0] = points[k - 1]; const [a1, b1] = points[k];
  return Math.round((b0 + ((b1 - b0) * (v - a0)) / (a1 - a0)) * 1000) / 1000;
};
const plainName = (s) => String(s).toLowerCase().replace(/[^a-z]/g, '').replace('demi', 'semi').replace('heavy', 'black').replace(/^(?:normal|mediumnormal|book)$/, 'regular');
/** The weight or width a style says it has, as a value of the axis (400, 87.5), or null. */
const classValue = (inst, tag) => {
  const [key, names, usual] = tag === 'wght' ? ['weightClass', WEIGHT_NAMES, 400] : tag === 'wdth' ? ['widthClass', WIDTH_NAMES, 100] : []; if (!key) return null;
  const given = param(inst, key) ?? inst[key]; if (given === undefined || given === '') return usual;
  if (Number.isFinite(Number(given))) return tag === 'wght' ? Number(given) : WIDTH_CLASS_PERCENT[Number(given)] ?? null;
  if (tag === 'wdth' && /normal/i.test(given)) return 100;
  return names.find(([, n]) => plainName(n) === plainName(given))?.[0] ?? null;
};
/** One value for each place, both going up; null when they don't. */
const rising = (pairs) => { const out = [...new Map(pairs)].sort((x, y) => x[0] - y[0]); return out.length > 1 && out.every(([, u], i) => !i || u > out[i - 1][1]) ? out : null; };

// axes, where each master and style sits on them in the drawing's own numbers, and what those stand for
const axesOf = (doc, v3) => {
  let axes;
  if (v3) axes = list(doc.axes).map(a => ({ name: a.name, tag: a.tag }));
  else {
    const given = param(doc, 'Axes');
    axes = given ? list(given).map(a => ({ name: a.Name, tag: a.Tag })) : [{ name: 'Weight', tag: 'wght' }, { name: 'Width', tag: 'wdth' }];
  }
  const v2keys = ['weightValue', 'widthValue', 'customValue', 'customValue1', 'customValue2', 'customValue3'];
  const v2styles = ['interpolationWeight', 'interpolationWidth', 'interpolationCustom', 'interpolationCustom1', 'interpolationCustom2', 'interpolationCustom3'];
  const placeIn = (m, keys) => Object.fromEntries(axes.map((a, idx) => [a.tag, v3 ? num(list(m.axesValues)[idx], 0) : num(m[keys[idx]], idx < 2 ? 100 : 0)]));
  const designOf = (m) => placeIn(m, v2keys); const styleAt = (s) => placeIn(s, v2styles);
  const masters = list(doc.fontMaster); const styles = list(doc.instances).filter(s => s.type !== 'variable');
  const maps = {};
  axes.forEach((a) => {
    const said = (m, d) => { const hit = list(param(m, 'Axis Location')).find(x => x.Axis === a.name); return hit ? [[d[a.tag], num(hit.Location)]] : []; };
    const located = masters.flatMap(m => said(m, designOf(m)));
    const spots = masters.map(m => designOf(m)[a.tag]);
    if (located.length) { maps[a.tag] = rising([...styles.flatMap(s => said(s, styleAt(s))), ...located]) || [...new Map(located)].sort((x, y) => x[0] - y[0]); return; }
    // the "Axis Mappings" of the font, written from the values people see to the drawing's, or the other way round
    const pairs = Object.entries(param(doc, 'Axis Mappings')?.[a.tag] || {}).map(([x, y]) => [num(x), num(y)]);
    if (pairs.length > 1) { const known = (i) => spots.filter(s => pairs.some(x => x[i] === s)).length; maps[a.tag] = rising(known(0) > known(1) ? pairs : pairs.map(([x, y]) => [y, x])); }
    // else the weights and widths the styles say they have
    if (!maps[a.tag] && ['wght', 'wdth'].includes(a.tag)) maps[a.tag] = rising(styles.map(s => [styleAt(s)[a.tag], classValue(s, a.tag)]).filter(([, u]) => u !== null));
  });
  const [low, high] = [{ wght: 1, wdth: 1 }, { wght: 1000 }];
  const toUser = (loc) => Object.fromEntries(axes.map(a => [a.tag, maps[a.tag] ? Math.max(low[a.tag] ?? -Infinity, Math.min(high[a.tag] ?? Infinity, onward(maps[a.tag], loc[a.tag]))) : loc[a.tag]]));
  // two masters must not fall on one value
  axes.forEach((a) => { const spots = [...new Set(masters.map(m => designOf(m)[a.tag]))]; if (maps[a.tag] && new Set(spots.map(s => toUser({ [a.tag]: s })[a.tag])).size < spots.length) delete maps[a.tag]; });
  return { axes, designOf, locOf: m => toUser(designOf(m)), styles: styles.filter(s => String(s.exports ?? s.export ?? '1') !== '0').map(s => ({ name: s.name || 'Regular', style: s, design: styleAt(s), location: toUser(styleAt(s)) })), maps };
};

/** A place between masters goes by the axis's own map, not straight: [value, place] pairs for the axis (see masters.js), when that makes a difference. */
const bend = (map, spots) => {
  const at = [...new Map(spots)].sort((x, y) => x[0] - y[0]); if (!map || at.length < 2) return {};
  const pairs = map.map(([u, d]) => [u, Math.round(along(at, d) * 1000) / 1000]).filter(([u]) => u >= at[0][1] && u <= at[at.length - 1][1]);
  return pairs.some(([u, v]) => Math.abs(u - v) > 0.01) ? { map: pairs } : {};
};

/**
 * Anchors as Glyphs hands them on: a letter made of parts has those of its letter, moved along, and
 * where an accent sits on one, the accent's own in its place. Anchors drawn in the letter itself win.
 */
const withPartAnchors = (glifs) => {
  const done = new Map();
  const of = (name, depth = 0) => {
    if (done.has(name)) return done.get(name);
    const g = glifs.get(name); if (!g || depth > 8) return [];
    if (!g.components.length) return g.anchors;
    const parts = g.components.map(c => of(c.base, depth + 1).map((a) => { const [x, y] = applyPoint([c.a, c.b, c.c, c.d, c.dx, c.dy], a.x, a.y); return { ...a, x, y }; }));
    const marks = parts.map(list1 => list1.some(a => a.name.startsWith('_'))); const letters = marks.filter(m => !m).length;
    const out = new Map(); let nth = 0;
    parts.forEach((as, i) => {
      if (!marks[i]) { // each letter of a ligature has its own: top_1, top_2
        nth++; as.forEach((a) => { const joins = a.name === 'entry' || a.name === 'exit'; const key = letters > 1 && !joins ? `${a.name}_${nth}` : a.name; if (a.name !== 'entry' || !out.has(key)) out.set(key, { ...a, name: key }); });
        return;
      }
      const sits = (n) => as.some(a => a.name === `_${n}`);
      as.forEach((a) => {
        if (a.name.startsWith('_')) { if (!letters && !i) out.set(a.name, a); return; }
        const key = letters > 1 && out.has(`${a.name}_${nth}`) ? `${a.name}_${nth}` : a.name;
        if ((!letters && !i) || (out.has(key) && sits(a.name))) out.set(key, { ...a, name: key });
      });
    });
    g.anchors.forEach(a => out.set(a.name, a));
    const list2 = [...out.values()]; done.set(name, list2);
    return list2;
  };
  return new Map([...glifs].map(([name, g]) => [name, { ...g, anchors: of(name) }]));
};

// parameters of the font or a master that have a place in fontinfo.plist
const NUMBER_PARAMS = {
  ...Object.fromEntries(['TypoAscender', 'TypoDescender', 'TypoLineGap', 'WinAscent', 'WinDescent', 'StrikeoutSize', 'StrikeoutPosition', ...['Subscript', 'Superscript'].flatMap(k => ['XSize', 'YSize', 'XOffset', 'YOffset'].map(s => k + s))].map(k => [k[0].toLowerCase() + k.slice(1), `openTypeOS2${k}`])),
  hheaAscender: 'openTypeHheaAscender', hheaDescender: 'openTypeHheaDescender', hheaLineGap: 'openTypeHheaLineGap', underlinePosition: 'postscriptUnderlinePosition', underlineThickness: 'postscriptUnderlineThickness',
};
const CODE_PAGES = { 1252: 0, 1250: 1, 1251: 2, 1253: 3, 1254: 4, 1255: 5, 1256: 6, 1257: 7, 1258: 8, 874: 16, 932: 17, 936: 18, 949: 19, 950: 20, 1361: 21, 869: 48, 866: 49, 865: 50, 864: 51, 863: 52, 862: 53, 861: 54, 860: 55, 857: 56, 855: 57, 852: 58, 775: 59, 737: 60, 708: 61, 850: 62, 437: 63 };
// names a file can give in several languages: [Glyphs 3 property, Glyphs 2 parameter, field of fontinfo.plist, name ID]
const NAMES = [['copyrights', 'copyright', 'copyright', 0], ['trademarks', 'trademark', 'trademark', 7], ['manufacturers', 'manufacturer', 'openTypeNameManufacturer', 8], ['designers', 'designer', 'openTypeNameDesigner', 9], ['descriptions', 'description', 'openTypeNameDescription', 10],
  ['manufacturerURL', 'manufacturerURL', 'openTypeNameManufacturerURL', 11], ['designerURL', 'designerURL', 'openTypeNameDesignerURL', 12], ['licenses', 'license', 'openTypeNameLicense', 13], ['licenseURL', 'licenseURL', 'openTypeNameLicenseURL', 14], ['sampleTexts', 'sampleText', 'openTypeNameSampleText', 19], ['postscriptFontName', 'postscriptFontName', 'postscriptFontName', 6], ['vendorID', 'vendorID', 'openTypeOS2VendorID', null], ['versionString', 'versionString', 'openTypeNameVersion', 5], ['uniqueID', 'uniqueID', 'openTypeNameUniqueID', 3]];
const LANGUAGES = { ARA: 0x401, BGR: 0x402, CAT: 0x403, ZHT: 0x404, CSY: 0x405, DAN: 0x406, DEU: 0x407, ELL: 0x408, ESP: 0x40A, FIN: 0x40B, FRA: 0x40C, IWR: 0x40D, HEB: 0x40D, HUN: 0x40E, ISL: 0x40F, ITA: 0x410, JAN: 0x411, KOR: 0x412, NLD: 0x413, NOR: 0x414, PLK: 0x415, PTG: 0x816, PTB: 0x416, ROM: 0x418, RUS: 0x419, HRV: 0x41A, SKY: 0x41B, SVE: 0x41D, THA: 0x41E, TRK: 0x41F, URD: 0x420, IND: 0x421, UKR: 0x422, SLV: 0x424, ETI: 0x425, LVI: 0x426, LTH: 0x427, FAR: 0x429, VIT: 0x42A, HYE: 0x42B, AZE: 0x42C, KAT: 0x437, HIN: 0x439, KAZ: 0x43F, BEN: 0x845, PAN: 0x446, GUJ: 0x447, ORI: 0x448, TAM: 0x449, TEL: 0x44A, KAN: 0x44B, MLR: 0x44C, MAL: 0x44C, ASM: 0x44D, MAR: 0x44E, NEP: 0x461, SRB: 0xC1A, ZHS: 0x804, ZHH: 0xC04 };
// parameters that say nothing about the font file, or are read elsewhere
const QUIET = new Set([...Object.keys(NUMBER_PARAMS), ...NAMES.map(x => x[1]), 'Axes', 'Axis Location', 'Axis Mappings', 'Variable Font Origin', 'fsType', 'panose', 'unicodeRanges', 'codePageRanges', 'Use Typo Metrics', 'Has WWS Names', 'isFixedPitch', 'note', 'fileName', 'disablesNiceNames', 'disablesAutomaticAlignment', 'DisplayStrings', 'Master Name', 'Master Icon Glyph Name', 'Link Metrics With Master', 'Link Metrics With First Master', 'Disable Last Change', 'Write lastChange', 'Don\u2019t use Production Names', 'Don\'t use Production Names']);
/** Metrics, permissions and names out of a file's parameters and properties, as fontinfo.plist has them. */
const infoOf = (doc, main, v3, style, notes) => {
  const own = (name) => param(main, name) ?? param(doc, name); const out = {}; const yes = (v) => v !== undefined && !/^(?:0|no|false)?$/i.test(String(v));
  Object.entries(NUMBER_PARAMS).forEach(([k, to]) => { const v = parseFloat(own(k)); if (Number.isFinite(v)) out[to] = v; });
  const bits = (k) => (own(k) === undefined ? undefined : list(own(k)).map(Number).filter(Number.isInteger));
  out.openTypeOS2Type = bits('fsType'); if (bits('panose')?.length === 10) out.openTypeOS2Panose = bits('panose');
  out.openTypeOS2UnicodeRanges = bits('unicodeRanges'); out.openTypeOS2CodePageRanges = bits('codePageRanges')?.map(n => CODE_PAGES[n] ?? n).filter(b => b < 64);
  const flags = [['Use Typo Metrics', 7], ['Has WWS Names', 8]].filter(([k]) => yes(own(k))).map(x => x[1]); if (flags.length) out.openTypeOS2Selection = flags;
  if (own('isFixedPitch') !== undefined) out.postscriptIsFixedPitch = yes(own('isFixedPitch'));
  NAMES.forEach(([p3, p2, to]) => { const v = (v3 ? prop(doc, p3) ?? prop(doc, p2) : doc[p2]) ?? param(doc, p2); if (typeof v === 'string' && v) out[to] = v; });
  const when = /^(\d{4}-\d\d-\d\d)[ T](\d\d:\d\d:\d\d)(?: ?([+-]\d\d):?(\d\d))?/.exec(doc.date || ''); const ms = when ? Date.parse(`${when[1]}T${when[2]}${when[3] ? `${when[3]}:${when[4]}` : 'Z'}`) : NaN;
  if (Number.isFinite(ms)) out.openTypeHeadCreated = new Date(ms).toISOString().slice(0, 19).replace(/-/g, '/').replace('T', ' ');
  // the same names in other languages
  const records = []; const strange = new Set(); const four = ['Regular', 'Bold', 'Italic', 'Bold Italic'].includes(style);
  [...NAMES.filter(x => x[3] !== null), ['familyNames', '', '', four ? 1 : 16]].forEach(([p3, , , nameID]) => list(list(doc.properties).find(x => x.key === p3)?.values).forEach(({ language, value }) => {
    if (!value || ['dflt', 'ENG', undefined].includes(language)) return;
    if (LANGUAGES[language]) records.push({ nameID, platformID: 3, encodingID: 1, languageID: LANGUAGES[language], string: value }); else strange.add(language);
  }));
  if (records.length) out.openTypeNameRecords = records;
  if (strange.size) notes.push(`Names in ${[...strange].join(', ')} were left out: this language is not known here.`);
  const unused = [...new Set([...list(doc.customParameters), ...list(main.customParameters)].map(c => c.name).filter(n => n && !QUIET.has(n)))];
  if (unused.length) notes.push(`Custom parameters not used here: ${unused.slice(0, 10).join(', ')}${unused.length > 10 ? ` and ${unused.length - 10} more` : ''}.`);
  return out;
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
  let braces = 0; let coloured = 0; let unknown = 0; const corners = [];
  const parts = new Map(doc.glyphs.map(g => [String(g.glyphname ?? ''), g]));
  doc.glyphs.forEach((g) => {
    const name = String(g.glyphname ?? '');
    if (!name || glifs.has(name)) return;
    const layers = list(g.layers);
    const mainLayer = layers.find(l => l.layerId === main.id) || layers[0];
    if (!mainLayer) return;
    const own = readLayer(mainLayer, counts, parts, main.id);
    if (list(mainLayer.hints).some(h => /^(?:corner|cap|segment|brush)$/i.test(h.type))) corners.push(name);
    glifs.set(name, { ...own, unicodes: codePoints(g, v3) });
    order.push(name);
    if (String(g.export) === '0') counts.noExport = [...(counts.noExport || []), name];
    layers.forEach((l) => {
      if (l === mainLayer) return;
      if (l.associatedMasterId && l.associatedMasterId !== l.layerId) { // a backup needs no word, and the layers of a smart part are read with it
        if (l.attr?.coordinates || l.attr?.axisRules || /[[{][^\]}]*\d[^\]}]*[\]}]/.test(l.name || '')) braces++;
        else if (l.attr?.color || l.attr?.colorPalette !== undefined || l.attr?.sbixSize || l.attr?.svg || /^(?:color(?: \d+)?|sbix|iColor.*|svg)$/i.test(l.name || '')) coloured++;
        return;
      }
      if (byMaster.has(l.layerId)) byMaster.get(l.layerId).set(name, readLayer(l, {}, parts, l.layerId)); else unknown++;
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
    ...infoOf(doc, main, v3, styleOf(main), notes),
  };
  const space = axesOf(doc, v3); const mainAt = space.designOf(main);
  const same = space.styles.find(s => space.axes.every(a => s.design[a.tag] === mainAt[a.tag]));
  const weight = same ? classValue(same.style, 'wght') : space.maps.wght ? space.locOf(main).wght : null; const width = same && classValue(same.style, 'wdth');
  if (weight) info.openTypeOS2WeightClass = Math.round(weight);
  if (width) info.openTypeOS2WidthClass = Math.max(1, WIDTH_CLASS_PERCENT.indexOf(width));
  let p = await partsToProject({ info, order: ord, glifs, notes }, deps);

  // feature code: prefixes, classes, then features, as Glyphs writes them out
  const fea = [
    ...list(doc.featurePrefixes).map(f => f.code || ''),
    ...list(doc.classes).filter(c => String(c.disabled) !== '1').map(c => `@${c.name} = [${String(c.code || '').trim()}];`),
    ...list(doc.features).filter(f => String(f.disabled) !== '1').map(f => { const tag = f.tag || f.name; return tag ? `feature ${tag} {\n${f.code || ''}\n} ${tag};` : ''; }),
  ].join('\n');
  let coded = null;
  if (fea.trim()) {
    const parsed = parseFea(fea, p); coded = parsed;
    p = applyFea(p, { ...parsed, kerning: {}, groups: {} });
    notes.push(...feaNote(parsed.problems));
  }
  // kerning groups and the main master's kerning
  const groups = { ...kern1, ...kern2 };
  const kernAll = v3 ? doc.kerningLTR : doc.kerning;
  const known = new Set(p.glyphs.map(g => g.name));
  const kernOf = (m) => {
    const kerning = {};
    Object.entries(kernAll?.[m.id] || {}).forEach(([l, rights]) => Object.entries(rights || {}).forEach(([r, v]) => {
      const L = kernName(l); const R = kernName(r);
      if ((L.startsWith('@') ? groups[L] : known.has(L)) && (R.startsWith('@') ? groups[R] : known.has(R)) && Number.isFinite(parseFloat(v))) kerning[`${L}|${R}`] = Math.round(num(v));
    }));
    return kerning; // (a pair of 0 counts: it is an exception from what its groups have)
  };
  if (v3 && doc.kerningRTL && Object.keys(doc.kerningRTL).length) notes.push('Right-to-left kerning (kerningRTL) was left out; kern those pairs again in a text tab.');
  const kernMain = kernOf(main); const kernCode = coded && Object.keys(coded.kerning).length > 0; const byCode = kernCode && !Object.keys(kernMain).length;
  if (kernCode && !byCode) notes.push('The kerning written in the feature code was left out: the one of the master is used.');
  p = setKerning(setSource(p, { groups: { ...(p.design?.groups || {}), ...(byCode && coded.groups), ...groups } }), byCode ? coded.kerning : kernMain);
  p = takeContexts(p);
  const placed = withPartAnchors(glifs);
  p.anchors = anchorsFromGlyphs(ord, placed);
  // (marks on letters, or on marks, placed in the feature code take the place of those from anchors)
  if (coded?.anchors) p.anchors = codeAnchors(p, coded);
  p = joinsFromGlyphs(p, placed); const whole = p;
  if (counts.noExport?.length) {
    const ids = new Set(counts.noExport);
    p = { ...p, glyphs: p.glyphs.map(g => (ids.has(g.name) ? { ...g, meta: { ...(g.meta || {}), noExport: true } } : g)) };
  }

  // the other masters, on the file's axes
  const others = masters.filter(m => m !== main);
  if (others.length) {
    const { axes, locOf, designOf, maps, styles } = space;
    const mainLoc = locOf(main);
    const used = axes.filter(a => others.some(m => locOf(m)[a.tag] !== mainLoc[a.tag]));
    p = setSource(p, { mainMaster: styleOf(main), axes: used.map(a => ({ tag: a.tag, name: a.name || AXIS_NAMES[a.tag] || a.tag, min: mainLoc[a.tag], default: mainLoc[a.tag], max: mainLoc[a.tag], ...bend(maps[a.tag]?.map(([d, u]) => [u, d]), masters.map(m => [designOf(m)[a.tag], locOf(m)[a.tag]])) })) });
    const named = used.length ? styles.map(s => ({ name: s.name, location: Object.fromEntries(used.map(a => [a.tag, s.location[a.tag]])) })) : [];
    if (named.length) p = setSource(p, { styles: named });
    const beyond = named.filter(s => used.some((a) => { const all = masters.map(m => locOf(m)[a.tag]); return s.location[a.tag] < Math.min(...all) || s.location[a.tag] > Math.max(...all); })).map(s => s.name);
    if (beyond.length) notes.push(`${beyond.join(', ')}: ${beyond.length === 1 ? 'this style lies' : 'these styles lie'} outside the masters and won't be in the variable font.`);
    const gid = new Map(p.glyphs.map((g, i) => [g.name, i]));
    let added = 0;
    others.forEach((m) => {
      const loc = Object.fromEntries(used.map(a => [a.tag, locOf(m)[a.tag]]));
      let name = styleOf(m); let k = 2;
      while (name === styleOf(main) || (p.design?.masters || []).some(x => x.name === name)) name = `${styleOf(m)} ${k++}`;
      try {
        // the master starts as a copy of the main one; then every glyph it draws its own way replaces the copy
        const own = byMaster.get(m.id); const odd = []; const marks = withPartAnchors(new Map([...glifs, ...own]));
        const layout = joinsFromGlyphs({ ...setKerning(whole, kernOf(m)), anchors: anchorsFromGlyphs(ord, marks) }, marks);
        p = addMaster(p, { name, location: loc, layout }).project;
        own?.forEach((lay, gname) => {
          const i = gid.get(gname); const g = p.glyphs[i];
          if (!g) return;
          const drawing = g.components?.length ? [] : drawnOut(own, gname);
          if (g.components?.length || (!g.contours.length && !drawing.length)) { // parts or a space: its width, and where the parts sit
            if (!g.components?.length && needsDrawing(g, p)) return; // (a letter still to be drawn follows the main master)
            const same = !lay.contours.length && lay.components.length === (g.components?.length || 0) && lay.components.every((c, k) => c.base === p.glyphs[g.components[k].glyph].name && ['a', 'b', 'c', 'd'].every(f => Math.abs(c[f] - g.components[k][f]) < 1e-4));
            if (!same) odd.push(gname);
            p = setMasterGlyph(p, i, name, { contours: [], advance: lay.advance, parts: same && lay.components.length ? lay.components : null });
            return;
          }
          if (drawing.length) p = setMasterGlyph(p, i, name, { contours: drawing.map(c => c.map(pt => ({ ...pt, x: Math.round(pt.x), y: Math.round(pt.y) }))), advance: lay.advance });
        });
        if (odd.length) notes.push(`${name}: ${odd.length} glyph${odd.length === 1 ? ' is' : 's are'} built from other parts than in the main master, so ${odd.length === 1 ? 'it keeps' : 'they keep'} the main master's (${odd.slice(0, 8).join(', ')}${odd.length > 8 ? '…' : ''}).`);
        added++;
      } catch (err) { notes.push(`The master ${name} was left out: ${err.message}`); }
    });
    if (added) notes.push(`${added + 1} masters: ${styleOf(main)} is the main one; the others are in Info › Masters.`);
  }
  if (counts.open) notes.push(`${counts.open} open path${counts.open === 1 ? '' : 's'} (brush or line strokes) left out.`);
  if (braces) notes.push(`${braces} brace or bracket layer${braces === 1 ? '' : 's'} left out.`);
  if (coloured) notes.push(`${coloured} colour layer${coloured === 1 ? '' : 's'} left out.`);
  if (unknown) notes.push(`${unknown} layer${unknown === 1 ? '' : 's'} of masters that are not in the file left out.`);
  if (counts.unfit) notes.push(`${counts.unfit} smart component${counts.unfit === 1 ? '' : 's'} could not be drawn at ${counts.unfit === 1 ? 'its' : 'their'} own settings: the layers of the part don't match.`);
  if (corners.length) notes.push(`${corners.length} glyph${corners.length === 1 ? ' misses its' : 's miss their'} corner, cap, segment or brush components (${corners.slice(0, 8).join(', ')}${corners.length > 8 ? '…' : ''}). Decompose them in Glyphs first to have them here.`);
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
    // an axis given as values (upright or italic) has nothing between them: a font of its own at each
    const values = (a.attrs.values || '').trim().split(/\s+/).filter(Boolean).map(num);
    return { map, toUser, tag: a.attrs.tag, name: a.attrs.name, ...(values.length ? { values, min: Math.min(...values), max: Math.max(...values) } : { min: num(a.attrs.minimum), max: num(a.attrs.maximum) }), default: num(a.attrs.default), designDefault: toDesign(num(a.attrs.default)), toDesign };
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
 * A layer of a UFO that holds some letters only, as a master that adjusts: the letters in it are drawn there, the others are
 * what the masters around it make of them. @returns the project with it, or null when nothing in the layer fits the font
 */
const layerMaster = (p, files, layer, { name, location }) => {
  const dec = new TextDecoder(); const meta = [...files.keys()].find(k => /(^|\/)metainfo\.plist$/.test(k)); const root = meta?.slice(0, -'metainfo.plist'.length);
  const plist = (path) => { const b = files.get(root + path); return b ? readPlist(dec.decode(b)) : null; };
  const list = plist('layercontents.plist'); const dir = Array.isArray(list) && list.find(l => l[0] === layer)?.[1]; const contents = dir && plist(`${dir}/contents.plist`); if (!contents) return null;
  let q = addMaster(p, { name, location, adjust: true }).project; const at = new Map(p.glyphs.map((g, i) => [g.name, i]).filter(([, i]) => !p.glyphs[i].removed)); let n = 0;
  Object.entries(contents).forEach(([glyph, file]) => {
    const gid = at.get(glyph); const data = files.get(`${root}${dir}/${file}`); if (gid === undefined || !data) return;
    const own = readGlif(dec.decode(data)); const g = p.glyphs[gid]; const parts = g.components || [];
    if (parts.length && !own.contours.length && own.components.length === parts.length && own.components.every((c, k) => c.base === p.glyphs[parts[k].glyph]?.name)) { q = setMasterGlyph(q, gid, name, { contours: [], advance: own.advance, parts: own.components.map(c => ({ dx: c.dx, dy: c.dy })) }); n++; return; }
    if (own.components.length || parts.length) return;
    q = setMasterGlyph(q, gid, name, { contours: (sameShape(g.contours, own.contours) ? sameStarts(g.contours, own.contours) : matchContours(g.contours, own.contours)?.contours) || own.contours, advance: own.advance }); n++;
  });
  return n || !Object.keys(contents).length ? q : null;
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
  const { axes, sources: every, instances, rules } = readDesignspace(dec.decode(files.get(dsPath)));
  const notes = [];
  if (rules) notes.push(`${rules} rule${rules === 1 ? '' : 's'} that swap${rules === 1 ? 's' : ''} glyphs along the axes left out.`);
  const atDefault = (s) => axes.every(a => s.location[a.tag] === a.designDefault);
  const mainOf = (list) => list.find(atDefault) || list.find(s => s.copiesInfo) || list[0];
  const start = mainOf(every.filter(s => !s.layer)); const apart = axes.filter(a => a.values && every.some(s => !s.layer && s.location[a.tag] !== start.location[a.tag]));
  const together = (s) => !start || apart.every(a => s.location[a.tag] === start.location[a.tag]);
  const sources = every.filter(together); const others = every.filter(s => !together(s) && !s.layer).map(s => s.name || s.filename);
  if (others.length) notes.push(`Nothing lies between the steps of ${apart.map(a => a.name).join(' and ')}, so each step is a font of its own: ${others.join(', ')} ${others.length === 1 ? 'was' : 'were'} left out. Open ${others.length === 1 ? 'it' : 'them'} separately.`);
  const full = sources.filter(s => !s.layer);
  if (!full.length) throw new Error('The designspace has no sources.');
  const main = mainOf(full);
  const filesOf = (s) => {
    const folder = `${tidyPath(`${dir}${s.filename}`)}/`;
    const out = new Map();
    files.forEach((v, k) => { if (k.startsWith(folder)) out.set(k, v); });
    if (!out.size) throw new Error(`${s.filename} is not in the files given. Put the .designspace and its UFO folders in one ZIP.`);
    files.forEach((v, k) => { if (/\.fea$/i.test(k) && !out.has(k)) out.set(k, v); }); // feature code the UFOs share
    return out;
  };
  const first = await ufoToProject(filesOf(main), deps);
  const { pens, ...plain } = first.project.design || {}; let p = pens ? { ...first.project, design: plain } : first.project;
  notes.push(...first.notes);
  const moving = axes.filter(a => full.some(s => s.location[a.tag] !== main.location[a.tag]));
  const userPlace = (loc) => Object.fromEntries(moving.map(a => [a.tag, a.toUser(loc[a.tag])]));
  const mainLoc = userPlace(main.location);
  // between the masters, the values people see follow the axis's map
  const mapOf = (a) => bend(a.map, full.map(s => [s.location[a.tag], a.toUser(s.location[a.tag])]));
  const styles = instances.filter(together).map(i => ({ name: i.name, location: userPlace(i.location) }));
  p = setSource(p, { mainMaster: main.name || 'Regular', axes: moving.map(a => ({ tag: a.tag, name: a.name, min: mainLoc[a.tag], default: mainLoc[a.tag], max: mainLoc[a.tag], ...mapOf(a) })), ...(styles.length && moving.length ? { styles } : {}) });
  for (const s of full) {
    if (s === main) continue;
    try {
      const { project: src } = await ufoToProject(filesOf(s), deps);
      // two sources can have one style name (the same weight at two widths)
      const called = s.name || `Master ${(p.design?.masters || []).length + 2}`; let name = called; for (let k = 2; name === (main.name || 'Regular') || (p.design?.masters || []).some(x => x.name === name); k++) name = `${called} ${k}`;
      const r = await inPieces(addingMaster(p, { name, location: userPlace(s.location), source: src })); await breath();
      p = r.project; const pen = s.name === name && pens?.[name]; if (pen && ['ratio', 'dx', 'x', 'y', 'top'].every(key => Number.isFinite(pen[key])) && first.project.upm === src.upm) p = setSource(p, { masters: p.design.masters.map(x => (x.name === name ? { ...x, pen } : x)) }); // (it goes on being written with its pen)
      if (r.differs.length) notes.push(`${name}: ${r.differs.length} glyph${r.differs.length === 1 ? ' does' : 's do'} not match the main master's points.`);
      const some = (names) => `${names.slice(0, 8).join(', ')}${names.length > 8 ? '…' : ''}`;
      const missing = r.missing.filter(x => x !== '.notdef'); const has = new Set(p.glyphs.map(g => g.name)); const more = src.glyphs.filter(g => !g.removed && !has.has(g.name)).map(g => g.name);
      if (missing.length) notes.push(`${name}: ${missing.length} glyph${missing.length === 1 ? ' is' : 's are'} not in its UFO and stay${missing.length === 1 ? 's' : ''} as in the main master (${some(missing)}).`);
      if (more.length) notes.push(`${name}: ${more.length} glyph${more.length === 1 ? '' : 's'} the main master doesn't have ${more.length === 1 ? 'was' : 'were'} left out (${some(more)}).`);
    } catch (err) { notes.push(`${s.name || s.filename} was left out: ${err.message}`); }
  }
  // (a master that adjusts stands where it is on the way between the whole ones, and the map stays theirs: letters it does not hold go by the same steps as before)
  const between = (loc) => Object.fromEntries(moving.map((a) => { const d = loc[a.tag]; const at = [...new Map(full.map(s => [s.location[a.tag], a.toUser(s.location[a.tag])]))].sort((x, y) => x[0] - y[0]); return [a.tag, at.length > 1 && d >= at[0][0] && d <= at[at.length - 1][0] ? Math.round(along(at, d) * 1000) / 1000 : a.toUser(d)]; }));
  let skipped = 0;
  for (const s of sources.filter(x => x.layer)) {
    const called = s.name || s.layer; let name = called; for (let k = 2; name === (main.name || 'Regular') || (p.design?.masters || []).some(x => x.name === name); k++) name = `${called} ${k}`;
    try { const q = axes.some(a => !moving.includes(a) && s.location[a.tag] !== main.location[a.tag]) ? null : layerMaster(p, filesOf(s), s.layer, { name, location: between(s.location) }); if (q) p = q; else skipped++; } catch { skipped++; }
  }
  if (skipped) notes.push(`${skipped} sparse layer source${skipped === 1 ? '' : 's'} left out.`);
  const n = (p.design?.masters || []).length;
  if (n) notes.push(`${n + 1} masters on ${moving.map(a => a.name).join(', ')}; they are in Info › Masters.`);
  return { project: p, notes };
};

export { readGlif };
