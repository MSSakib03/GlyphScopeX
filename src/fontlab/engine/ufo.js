// UFO 3 (Unified Font Object): the source format Glyphs, FontForge, FontLab, RoboFont and
// fontmake read, so work can go on in them. A UFO is a folder of XML files; here it travels as
// a ZIP holding the .ufo folder.
//
// Written: fontinfo.plist (names, metrics, OS/2), glyphs (outlines, components, widths, code
// points, anchors for mark positions and joins), kerning.plist, features.fea (the font's substitutions
// that can be written as feature code, and the project's own rules), lib.plist (glyph order, and the
// project's source data: guides, notes, masters…), and the font's own GSUB, GPOS and GDEF under
// data/, so a UFO made here comes back without loss.
// Read: all of that, from UFOs made anywhere.

import { breath, breather } from './pieces';
import { followAll } from './follow';
import { pickScript, readGdef, readLayout } from './layoutMerge';
import { readClassDef, readCoverage } from './layout';
import { Reader } from './binary';
import { ligPlaces, readFontAnchors } from './anchors';
import { readKerning, ALL_PAIRS } from './varLayout';
import { getName, plainLetters } from './tables/name';
import { readUvs, writeUvs } from './tables/cmap';
import { vendorTag } from './tables/os2';
import { reverseContour, transformContours } from './outline';
import { setSource, sourceOf, encodeSourceData, applySourceData, cleanMeta, openContour, packContour } from './source';
import { forFont } from './layerOps';
import { isSlanted } from './slantedGuides';
import { projectToFea, parseFea, applyFea, codeAnchors, systemsOf } from './fea';
import { lookupsHere } from './codeLookups';
import { setKerning } from './kerning';
import { asCode, takeContexts } from './contextKern';
import { unicodeRangeWords, codePageWords } from './unicodeRanges';
import { familyName, resolveContours, styleName, uniName, withoutDamaged } from './project';
import { isNastaliq } from './nastaliq';
import { ruleHere } from './rules';
import { categoriesOf, withCategories } from './gdef';
import { renameGlyph, renameFamily, setNames, setVerticalMetrics, setOS2, setHead, setPost } from './edits';

// ---------------------------------------------------------------------------
// XML and property lists
// ---------------------------------------------------------------------------

// (control characters, which some fonts have in their names, are not allowed in XML in any form)
// eslint-disable-next-line no-control-regex
const esc = (s) => String(s).replace(/[\0-\x08\x0B\x0C\x0E-\x1F]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const unesc = (s) => (!s.includes('&') ? s : s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, e) => {
  const k = e.toLowerCase();
  if (k === 'amp') return '&'; if (k === 'lt') return '<'; if (k === 'gt') return '>'; if (k === 'quot') return '"'; if (k === 'apos') return '\'';
  return String.fromCodePoint(k.startsWith('#x') ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10));
}));

/** A small XML reader: { name, attrs, children, text }. */
export const readXml = (text) => {
  const root = { name: '#root', attrs: {}, children: [], text: '' };
  const stack = [root];
  const src = text.replace(/<!--[\s\S]*?-->/g, '').replace(/<\?[\s\S]*?\?>/g, '').replace(/<!DOCTYPE[\s\S]*?>/gi, '');
  const re = /<!\[CDATA\[([\s\S]*?)\]\]>|<(\/?)([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  let m;
  while ((m = re.exec(src))) {
    const top = stack[stack.length - 1];
    if (m[1] !== undefined) { top.text += m[1]; continue; }
    if (m[6] !== undefined) { top.text += unesc(m[6]); continue; }
    if (m[2]) { while (stack.length > 1 && stack.pop().name !== m[3]) { /* unwind */ } continue; }
    const attrs = {};
    if (m[4]) for (const [, k, a, b] of m[4].matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attrs[k] = unesc(a ?? b);
    const el = { name: m[3], attrs, children: [], text: '' };
    top.children.push(el);
    if (!m[5]) stack.push(el);
  }
  return root;
};

const plistValue = (el) => {
  switch (el.name) {
    case 'dict': { const o = {}; for (let i = 0; i + 1 < el.children.length; i += 2) o[el.children[i].text] = plistValue(el.children[i + 1]); return o; }
    case 'array': return el.children.map(plistValue);
    case 'string': return el.text;
    case 'integer': return parseInt(el.text, 10);
    case 'real': return parseFloat(el.text);
    case 'true': return true;
    case 'false': return false;
    case 'data': return el.text.replace(/\s+/g, '');
    case 'date': return el.text;
    default: return null;
  }
};
/** A property list's value. */
export const readPlist = (text) => {
  const root = readXml(text);
  const plist = root.children.find(c => c.name === 'plist') || root;
  return plist.children[0] ? plistValue(plist.children[0]) : null;
};
const plistBody = (v, ind) => {
  const pad = '\t'.repeat(ind);
  if (Array.isArray(v)) return v.length ? `${pad}<array>\n${v.map(x => plistBody(x, ind + 1)).join('')}${pad}</array>\n` : `${pad}<array/>\n`;
  if (v && typeof v === 'object') {
    const keys = Object.keys(v).filter(k => v[k] !== undefined && v[k] !== null);
    return keys.length ? `${pad}<dict>\n${keys.map(k => `${pad}\t<key>${esc(k)}</key>\n${plistBody(v[k], ind + 1)}`).join('')}${pad}</dict>\n` : `${pad}<dict/>\n`;
  }
  if (typeof v === 'boolean') return `${pad}<${v}/>\n`;
  if (typeof v === 'number') return Number.isInteger(v) ? `${pad}<integer>${v}</integer>\n` : `${pad}<real>${+v.toFixed(4)}</real>\n`;
  return `${pad}<string>${esc(v)}</string>\n`;
};
/** A property list file. */
export const writePlist = (v) => `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0">\n${plistBody(v, 0)}</plist>\n`;

// ---------------------------------------------------------------------------
// File names (the UFO 3 rules for glyph files)
// ---------------------------------------------------------------------------

const ILLEGAL = new Set([...'"*+/:<>?[\\]|', '\0']);
const RESERVED = new Set('CON PRN AUX CLOCK$ NUL COM1 COM2 COM3 COM4 COM5 COM6 COM7 COM8 COM9 LPT1 LPT2 LPT3 LPT4 LPT5 LPT6 LPT7 LPT8 LPT9'.split(' '));
/** A file name for a glyph name, unique (ignoring case) among `taken`. */
export const glyphFileName = (name, taken) => {
  let s = [...name].map(ch => (ILLEGAL.has(ch) || ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 0x7F ? '_' : ch !== ch.toLowerCase() ? `${ch}_` : ch)).join('');
  if (s.startsWith('.')) s = `_${s.slice(1)}`;
  s = s.split('.').map(part => (RESERVED.has(part.toUpperCase()) ? `_${part}` : part)).join('.');
  s = s.slice(0, 250);
  let file = `${s}.glif`; let n = 1;
  while (taken.has(file.toLowerCase())) file = `${s}${String(n++).padStart(15, '0')}.glif`;
  taken.add(file.toLowerCase());
  return file;
};

// ---------------------------------------------------------------------------
// Glyphs
// ---------------------------------------------------------------------------

const num = (v) => String(Math.round(v * 1000) / 1000);
/** The scale or turn of a part: as fine as a font file has it (1/16384). */
const scaleNum = (v) => String(+v.toFixed(6));
/** Guides as UFO guidelines: upright, level, or through a point at an angle. */
const guidelinesOf = (guides) => (guides || []).map(gd => (isSlanted(gd) ? { ...gd, x: gd.through[0], y: gd.through[1] } : gd)).map(({ x, y, angle, name, label }) => {
  const has = [x, y].map(Number.isFinite); const title = name || label || undefined;
  if (has[0] && has[1]) return { x, y, angle: ((angle || 0) % 360 + 360) % 360, name: title };
  return has[0] ? { x, name: title } : has[1] ? { y, name: title } : null;
}).filter(Boolean);

/** Where a part stands that is held by a point on a point (a UFO has places only). */
const matchedAt = (p, gid, k) => {
  const g = p.glyphs[gid]; const { a, b, c, d, glyph, dx, dy } = g.components[k]; const q = { ...p, glyphs: p.glyphs.slice() };
  const upTo = (n) => { q.glyphs[gid] = { ...g, components: g.components.slice(0, n) }; return resolveContours(q, gid).flat(); };
  const before = upTo(k).length; const there = upTo(k + 1)[before]; const own = resolveContours(p, glyph).flat()[0];
  return there && own ? { dx: there.x - (a * own.x + c * own.y), dy: there.y - (b * own.x + d * own.y) } : { dx: dx || 0, dy: dy || 0 };
};
/** An outline as a UFO gives it back: whole units, no contour of one point. */
const asRead = (contours) => contours.filter(c => c.length > 1).map(c => packContour(c.map(q => ({ ...q, x: Math.round(q.x), y: Math.round(q.y) }))));
/** A .glif file for one glyph. `anchors`: [{ name, x, y }]; `height`: its advance in vertical text. */
export const writeGlif = (p, gid, anchors = [], height = undefined) => {
  const g = p.glyphs[gid];
  const lines = [`<?xml version="1.0" encoding="UTF-8"?>`, `<glyph name="${esc(g.name)}" format="2">`, `  <advance width="${Math.round(g.advance)}"${height === undefined ? '' : ` height="${Math.round(height)}"`}/>`];
  g.unicodes.forEach(cp => lines.push(`  <unicode hex="${cp.toString(16).toUpperCase().padStart(4, '0')}"/>`));
  if (g.meta?.note) lines.push(`  <note>${esc(g.meta.note)}</note>`);
  guidelinesOf(g.meta?.guides).forEach(d => lines.push(`  <guideline${Object.entries(d).filter(([, v]) => v !== undefined).map(([k, v]) => ` ${k}="${k === 'name' ? esc(v) : num(v)}"`).join('')}/>`));
  anchors.forEach(a => lines.push(`  <anchor x="${num(a.x)}" y="${num(a.y)}" name="${esc(a.name)}"/>`));
  const body = [];
  // a UFO's contours run the PostScript way (outer ones counter-clockwise): the opposite of TrueType
  (g.contours || []).map(reverseContour).forEach(c => {
    if (c.length < 2) return;
    body.push('    <contour>');
    c.forEach((pt, i) => {
      if (!pt.on) { body.push(`      <point x="${num(pt.x)}" y="${num(pt.y)}"/>`); return; }
      const prev = c[(i - 1 + c.length) % c.length];
      const type = prev.on ? 'line' : prev.cubic ? 'curve' : 'qcurve';
      body.push(`      <point x="${num(pt.x)}" y="${num(pt.y)}" type="${type}"${pt.smooth ? ' smooth="yes"' : ''}/>`);
    });
    body.push('    </contour>');
  });
  (g.components || []).forEach((part, k) => {
    const base = p.glyphs[part.glyph]?.name;
    if (!base || p.glyphs[part.glyph].removed) return;
    const c = part.match ? { ...part, ...matchedAt(p, gid, k) } : part;
    const t = [['xScale', c.a ?? 1, 1], ['xyScale', c.b ?? 0, 0], ['yxScale', c.c ?? 0, 0], ['yScale', c.d ?? 1, 1], ['xOffset', c.dx || 0, 0], ['yOffset', c.dy || 0, 0]]
      .filter(([, v, d]) => v !== d).map(([key, v]) => ` ${key}="${/Offset/.test(key) ? num(v) : scaleNum(v)}"`).join('');
    body.push(`    <component base="${esc(base)}"${t}/>`);
  });
  if (body.length) lines.push('  <outline>', ...body, '  </outline>');
  if (height !== undefined && Number.isFinite(g.vorg)) lines.push('  <lib>', '    <dict>', '      <key>public.verticalOrigin</key>', `      <integer>${Math.round(g.vorg)}</integer>`, '    </dict>', '  </lib>');
  lines.push('</glyph>', '');
  return lines.join('\n');
};

/**
 * Read a .glif file. Contours come turned to the TrueType direction; open ones are only counted (`open`).
 * @returns {{ name, advance, unicodes: number[], contours, components: { base, a, b, c, d, dx, dy }[], anchors: { name, x, y }[], open?: number, height?: number, vorg?: number }}
 */
export const readGlif = (text) => {
  const root = readXml(text);
  const g = root.children.find(c => c.name === 'glyph');
  if (!g) throw new Error('Not a glyph file.');
  const out = { name: g.attrs.name, advance: 0, unicodes: [], contours: [], components: [], anchors: [] };
  g.children.forEach(el => {
    if (el.name === 'advance') { out.advance = parseFloat(el.attrs.width || '0') || 0; const h = parseFloat(el.attrs.height); if (h > 0) out.height = h; }
    else if (el.name === 'lib') { const v = el.children[0] && plistValue(el.children[0])?.['public.verticalOrigin']; if (Number.isFinite(v)) out.vorg = v; }
    else if (el.name === 'unicode') { const cp = parseInt(el.attrs.hex, 16); if (Number.isFinite(cp)) out.unicodes.push(cp); }
    else if (el.name === 'anchor') out.anchors.push({ name: el.attrs.name || '', x: parseFloat(el.attrs.x) || 0, y: parseFloat(el.attrs.y) || 0 });
    else if (el.name === 'outline') {
      el.children.forEach(o => {
        if (o.name === 'component') {
          const a = o.attrs; const f = (k, d) => (a[k] !== undefined ? parseFloat(a[k]) : d);
          out.components.push({ base: a.base, a: f('xScale', 1), b: f('xyScale', 0), c: f('yxScale', 0), d: f('yScale', 1), dx: f('xOffset', 0), dy: f('yOffset', 0) });
        } else if (o.name === 'contour') {
          const pts = o.children.filter(x => x.name === 'point').map(x => ({ x: parseFloat(x.attrs.x) || 0, y: parseFloat(x.attrs.y) || 0, type: x.attrs.type || 'offcurve', smooth: x.attrs.smooth === 'yes' }));
          if (pts.length === 1) { if (x0name(o)) out.anchors.push({ name: x0name(o), x: pts[0].x, y: pts[0].y }); return; }
          if (pts.length < 2) return;
          if (pts[0].type === 'move') { out.open = (out.open || 0) + 1; return; }
          const n = pts.length;
          const contour = pts.map((pt, i) => {
            if (pt.type !== 'offcurve') return { x: pt.x, y: pt.y, on: true, ...(pt.smooth && { smooth: true }) };
            // an off-curve point belongs to the segment of the next on-curve point
            let j = (i + 1) % n; while (pts[j].type === 'offcurve' && j !== i) j = (j + 1) % n;
            return pts[j].type === 'curve' ? { x: pt.x, y: pt.y, on: false, cubic: true } : { x: pt.x, y: pt.y, on: false };
          });
          out.contours.push(reverseContour(contour));
        }
      });
    }
  });
  return out;
};
// UFO 2 kept anchors as one-point contours named by their point
const x0name = (contour) => contour.children.find(x => x.name === 'point')?.attrs.name || '';

// ---------------------------------------------------------------------------
// Feature code
// ---------------------------------------------------------------------------

const FEA_NAME = /^[A-Za-z_.][A-Za-z0-9_.-]{0,62}$/;
const KEYWORDS = new Set(['anchor', 'anonymous', 'by', 'contour', 'cursive', 'device', 'enum', 'exclude_dflt', 'feature', 'from', 'ignore', 'include', 'include_dflt', 'language', 'languagesystem', 'lookup', 'lookupflag', 'mark', 'nameid', 'parameters', 'position', 'pos', 'required', 'script', 'substitute', 'sub', 'subtable', 'table', 'useExtension', 'valueRecordDef']);
export const feaGlyph = (n) => (n === '.notdef' ? n : FEA_NAME.test(n) && !/^\./.test(n) ? (KEYWORDS.has(n) ? `\\${n}` : n) : null);
const feaClass = (names) => (names.length === 1 ? names[0] : `[${names.join(' ')}]`);

/** The font's substitutions (GSUB lookup types 1–6) as feature code. */
export const gsubToFea = (p, { systems: more = [] } = {}) => {
  const bytes = p.raw.GSUB;
  if (!bytes) return { text: '', skipped: 0, systems: [] };
  const L = readLayout(bytes, 'GSUB');
  // scripts and languages the font does not name take the features they get from it now, and those added for them
  more.forEach(([s, l]) => {
    const tag = s.padEnd(4); let at = L.scripts.find(x => x.tag === tag); if (!at) { const like = pickScript(L.scripts, tag); at = { tag, dflt: like?.dflt || null, langs: new Map(like?.langs) }; L.scripts.push(at); }
    if (l !== 'dflt' && at.dflt && !at.langs.has(l.padEnd(4))) at.langs.set(l.padEnd(4), at.dflt);
  });
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u16 = (q) => v.getUint16(q);
  const cov = (q) => readCoverage(bytes, q);
  let marks = null; const gdef = () => { if (!marks) { try { marks = readGdef(p.raw.GDEF); } catch { marks = { markAttach: new Map(), markSets: [] }; } } return marks; };
  const lookupFlag = ({ flag, markSet }) => { const f = []; if (flag & 1) f.push('RightToLeft'); if (flag & 2) f.push('IgnoreBaseGlyphs'); if (flag & 4) f.push('IgnoreLigatures'); if (flag & 8) f.push('IgnoreMarks');
    if (flag & 0xFF10) f.push(`${flag & 0x10 ? 'UseMarkFilteringSet' : 'MarkAttachmentType'} [${seenMarks({ flag, markSet }).map(g => feaGlyph(p.glyphs[g].name)).join(' ')}]`); return f.length ? `  lookupflag ${f.join(' ')};\n` : ''; };
  /** The marks a lookup sees, when it goes by a set of them or by their class for attaching. */
  const seenMarks = ({ flag, markSet }) => (flag & 0x10 ? gdef().markSets[markSet] || [] : [...gdef().markAttach].filter(([, c]) => c === flag >> 8).map(([g]) => g)).filter(g => here(g));

  // (glyphs that were deleted: a rule goes with one it needs, a class goes on without it, as in the font that is built; a compiler refuses their names)
  const here = (g) => !!p.glyphs[g] && !p.glyphs[g].removed;

  // the rules of one subtable, or null when it can't be written
  // (`told`: what the lookup has rules for already. The first of them acts and compilers refuse a second one; of ligatures they try the longest first, so one that never comes to act behind a shorter one is left out)
  const ruleLines = (type, st, told) => {
    let bad = false;
    const name = (gid) => { const n = feaGlyph(p.glyphs[gid]?.name || ''); if (!n) bad = true; return n; };
    const out = []; const fmt = u16(st); let size = 0;
    const cls = (gids) => feaClass(gids.map(name)); const first1 = (g) => !told.has(`${g}`) && !!told.add(`${g}`);
    // a rule in context, with the lookups it calls (`count` of them from byte `q`, or as many as stand there); false when one of those can't be written
    const chain = (back, input, ahead, q, count) => {
      if (count === undefined) { count = u16(q); q += 2; } const recs = Array.from({ length: count }, (_, k) => ({ at: u16(q + k * 4), lookup: u16(q + 2 + k * 4) })); if (recs.some(r => !writable(r.lookup))) return false;
      [back, input, ahead] = [back, input, ahead].map(l => l.map(gids => gids.filter(here))); if ([...back, ...input, ...ahead].some(l => !l.length)) return true;
      const inputs = input.map((gids, k) => `${cls(gids)}'${recs.filter(r => r.at === k).map(r => ` lookup L${r.lookup}`).join('')}`);
      // no result at all: this place is left as it is, and later rules don't get to it
      out.push(`${recs.length ? '' : 'ignore '}sub ${[...back.map(cls), ...inputs, ...ahead.map(cls)].join(' ')};`); recs.forEach(r => deps.get(cur).add(r.lookup)); return true;
    };
    if (type === 1) {
      cov(st + u16(st + 2)).forEach((g, i) => { const to = fmt === 1 ? (g + v.getInt16(st + 4)) & 0xFFFF : u16(st + 6 + i * 2); if (here(g) && here(to) && first1(g)) out.push(`sub ${name(g)} by ${name(to)};`); });
    } else if (type === 2 || type === 3) {
      cov(st + u16(st + 2)).forEach((g, i) => {
        const seq = st + u16(st + 6 + i * 2); const n = u16(seq);
        const all = Array.from({ length: n }, (_, k) => u16(seq + 2 + k * 2)); if (!n) { if (type === 3) bad = true; else if (here(g) && first1(g)) out.push(`sub ${name(g)} by NULL;`); return; }
        const to = all.filter(here); if (!here(g) || !to.length || (type === 2 && to.length < n) || !first1(g)) return; const list = to.map(name);
        out.push(type === 2 ? `sub ${name(g)} by ${list.join(' ')};` : `sub ${name(g)} from [${list.join(' ')}];`);
      });
    } else if (type === 4) {
      cov(st + u16(st + 2)).forEach((g, i) => {
        const set = st + u16(st + 6 + i * 2);
        for (let k = 0, n = u16(set); k < n; k++) {
          const lig = set + u16(set + 2 + k * 2); const cc = u16(lig + 2);
          const from = [g, ...Array.from({ length: cc - 1 }, (_, j) => u16(lig + 4 + j * 2))]; if (from.some((_, j) => told.has(from.slice(0, j + 1).join(' ')))) continue; if (![...from, u16(lig)].every(here)) continue; told.add(from.join(' ')); const parts = from.map(name);
          out.push(`sub ${parts.join(' ')} by ${name(u16(lig))};`);
        }
      });
    } else if (type === 6 && fmt === 3) {
      let q = st + 2;
      const read = () => { const n = u16(q); const list = Array.from({ length: n }, (_, k) => cov(st + u16(q + 2 + k * 2))); q += 2 + n * 2; return list; };
      const back = read().reverse(); const input = read(); const ahead = read();
      if (!chain(back, input, ahead, q)) return null;
    } else if (type === 5 && fmt === 3) {
      const n = u16(st + 2); if (!chain([], Array.from({ length: n }, (_, k) => cov(st + u16(st + 6 + k * 2))), [], st + 6 + n * 2, u16(st + 4))) return null;
    } else if (type === 5 || type === 6) {
      // rules by the glyph they begin with (format 1), or by its class (2): each a rule of its own, in the order they are tried
      const first = cov(st + u16(st + 2)); const by = [4, 6, 8].map(k => (fmt === 2 && (type === 6 || k === 4) ? (u16(st + k) ? readClassDef(bytes, st + u16(st + k)) : new Map()) : null)); const sets = st + (fmt === 1 ? 4 : type === 6 ? 10 : 6);
      const members = new Map(); const of = (k, c) => { if (fmt === 1) return [c]; const key = `${k} ${c}`; if (!members.has(key)) members.set(key, p.glyphs.flatMap((g, i) => (here(i) && (by[k].get(i) || 0) === c ? [i] : []))); return members.get(key); };
      const [B, I, A] = type === 6 ? [0, 1, 2] : [0, 0, 0];
      for (let c = 0, n = u16(sets); c < n; c++) {
        const set = u16(sets + 2 + c * 2); if (!set) continue; const begin = fmt === 1 ? [first[c]] : first.filter(g => (by[I].get(g) || 0) === c); if (!begin.length) continue;
        for (let k = 0, m = u16(st + set); k < m; k++) {
          let q = st + set + u16(st + set + 2 + k * 2); const list = (n) => { const l = Array.from({ length: n }, (_, j) => u16(q + j * 2)); q += n * 2; return l; }; const count = () => { q += 2; return u16(q - 2); };
          let back = []; let rest; let ahead = []; let recs;
          if (type === 6) { back = list(count()).reverse(); rest = list(count() - 1); ahead = list(count()); } else { const n5 = count(); recs = count(); rest = list(n5 - 1); }
          const sides = [back.map(x => of(B, x)), [begin, ...rest.map(x => of(I, x))], ahead.map(x => of(A, x))]; if (sides.flat().some(l => !l.length)) continue;
          if (!chain(...sides, q, recs) || (size += sides.flat(2).length) > 60000) return null;
        }
      }
    } else return null;
    return bad ? null : out;
  };
  const cache = new Map(); const deps = new Map(); let cur = -1;
  const linesOf = (li) => {
    if (cache.has(li)) return cache.get(li);
    cache.set(li, null); // a lookup that calls itself is not written
    const look = L.lookups[li];
    let lines = [];
    // (both a class and a set, or marks without a name for code: not to be written)
    if (look.flag & 0xFF10) { const seen = seenMarks(look); if (!seen.length || seen.some(g => !feaGlyph(p.glyphs[g].name)) || ((look.flag & 0x10) && look.flag >> 8)) lines = null; }
    const saved = cur; cur = li; deps.set(li, new Set());
    const told = new Set(); for (const st of lines ? look.subtables : []) { const r = ruleLines(look.type, st, told); if (r === null) { lines = null; break; } lines.push(...r); }
    cur = saved;
    cache.set(li, lines);
    return lines;
  };
  const writable = (li) => !!L.lookups[li] && linesOf(li) !== null;
  L.lookups.forEach((_, li) => linesOf(li));

  // lookups a chained rule calls are written before it
  const blocks = []; const emitted = new Set(); let skipped = 0;
  const emit = (li) => {
    if (emitted.has(li)) return;
    emitted.add(li);
    const lines = cache.get(li);
    if (!lines) { skipped++; blocks.push(`# lookup ${li} (type ${L.lookups[li].type}) is kept in the font's own GSUB under data/, not written here\n`); return; }
    deps.get(li)?.forEach(emit);
    blocks.push(`lookup L${li} {\n${lookupFlag(L.lookups[li])}${lines.map(l => `  ${l}\n`).join('')}} L${li};\n`);
  };
  L.lookups.forEach((_, li) => emit(li));

  // features, per script and language, with the font's own lookup lists
  const byTag = new Map();
  L.scripts.forEach(s => {
    [['dflt', s.dflt], ...s.langs.entries()].filter(([, ls]) => ls).forEach(([lang, ls]) => ls.features.forEach(fi => {
      const f = L.features[fi]; if (!f || f.tag === 'aalt') return; // aalt is built by the compiler from the others
      const list = f.lookups.filter(li => cache.get(li));
      if (list.length) (byTag.get(f.tag) || byTag.set(f.tag, []).get(f.tag)).push({ script: s.tag, lang: lang.trim(), list });
    }));
  });
  // (`script` begins with its default language. Saying `language dflt` as well makes a widespread compiler put the feature under DFLT in a font of one script)
  const feats = [...byTag].map(([tag, uses]) => `feature ${tag} {\n${uses.map(u => `  script ${u.script};\n${u.lang === 'dflt' ? '' : `  language ${u.lang} exclude_dflt;\n`}${u.list.map(li => `    lookup L${li};\n`).join('')}`).join('')}} ${tag};\n`);
  const systems = [...new Set(L.scripts.flatMap(s => ['dflt', ...[...s.langs.keys()].map(l => l.trim())].map(l => `languagesystem ${s.tag} ${l};`)))]
    .sort((a, b) => (a.startsWith('languagesystem DFLT') ? 0 : 1) - (b.startsWith('languagesystem DFLT') ? 0 : 1));
  return { text: [systems.join('\n'), '', ...blocks, ...feats].join('\n'), skipped, systems };
};

/** The project's own substitution rules as feature code (applied after the font's); kerning is in kerning.plist. Without glyphs that were deleted: a compiler takes no name that is not in the font. */
const rulesToFea = (p) => {
  const rules = (p.rules || []).filter(r => r.kind !== 'kern').map(ruleHere(p)).filter(Boolean);
  const lookups = lookupsHere(asCode(p)); if (!rules.length && !lookups.some(l => l.items)) return '';
  // the kerning and the anchors stand in files of their own: the mark tells font compilers to put them in beside positions written here
  let code = projectToFea({ ...p, rules, design: { ...sourceOf(p), groups: {}, kerning: {}, kernIn: undefined, lookups } }, { systems: false, marks: false });
  ['kern', 'mark', 'mkmk', 'abvm', 'blwm', 'curs'].forEach((tag) => { code = code.replace(new RegExp(`^feature ${tag} \\{$`, 'm'), '$&\n  # Automatic Code'); });
  return `# added in GlyphScopeX\n${code}`;
};

/** A path without its "." and ".." steps. */
export const tidyPath = (path) => { const out = []; path.split(/[\\/]/).forEach((x) => { if (x === '..') out.pop(); else if (x && x !== '.') out.push(x); }); return out.join('/'); };
/**
 * Feature code with the files it includes put in.
 * @param {(name: string, from: string) => { text: string, dir: string }|null} find  an included file; `from` is the folder of the one that asks
 * @returns {{ code: string, places: string[], asked: number[], missing: { line: number, message: string }[] }} places: where each line came from; asked: the line of `text` it stands for
 */
export const withIncludes = (text, find) => {
  const asked = []; const code = []; const places = []; const missing = [];
  const add = (src, name, dir, depth, top = 0) => src.replace(/\r\n?/g, '\n').split('\n').forEach((l, i) => {
    const put = (s) => { code.push(s); asked.push(top || i + 1); places.push(`${name ? `${name} ` : ''}line ${i + 1}`); };
    const m = /^(.*?)\binclude\s*\(([^)]*)\)\s*;?(.*)$/.exec(l.replace(/#.*$/, '')); if (!m) { put(l); return; }
    put(m[1]); const want = m[2].trim(); const got = depth < 8 ? find(want, dir) : null;
    if (got) add(got.text, want, got.dir, depth + 1, top || i + 1); else missing.push({ line: code.length, message: `The file ${want} is not here.` });
    if (m[3].trim()) put(m[3]);
  });
  add(text, '', '', 0);
  return { code: code.join('\n'), places, asked, missing };
};
/** What feature code held that could not be read, as one note. `places` names the lines (see withIncludes). */
export const feaNote = (problems, places = null) => {
  if (!problems.length) return [];
  const all = [...new Set(problems.map(x => (places ? `${places[x.line - 1] || `line ${x.line}`}: ${x.message}` : x.message).replace(/[.;]$/, '')))];
  return [`Some of the feature code was left out (${all.slice(0, 5).join('; ')}${all.length > 5 ? `; and ${all.length - 5} more` : ''}).`];
};

// ---------------------------------------------------------------------------
// The whole font
// ---------------------------------------------------------------------------

const FS_BITS = [1, 2, 3, 8, 9];
// the font's own layout tables, kept under data/ for a UFO that comes back here unchanged
const LAYOUT = ['GSUB', 'GPOS', 'GDEF', 'kern'];
// and those of vertical text, with the baselines, and the font's languages
const OTHERS = ['vhea', 'vmtx', 'BASE', 'meta'];
// colours and pictures the Studio keeps as they came, and formulas: they go by glyph number
const BY_NUMBER = ['COLR', 'CPAL', 'sbix', 'CBDT', 'CBLC', 'SVG ', 'MATH'];
const KEPT_NAMES = { COLR: 'colours', sbix: 'pictures', CBDT: 'pictures', 'SVG ': 'pictures', MATH: 'formula data' };
const keptWords = (tags) => [...new Set(tags.map(t => KEPT_NAMES[t]).filter(Boolean))].join(', ').replace(/, ([^,]*)$/, ' and $1');
const binOf = (t) => `data/com.glyphscopex/${t.trim()}.bin`;
/** Each glyph's height in vertical text, or null for a font without vertical metrics. */
const heightsOf = (p) => {
  if (!(p.raw.vhea?.length >= 36) || !p.raw.vmtx) return null;
  const r = new Reader(p.raw.vmtx); const long = new Reader(p.raw.vhea, 34).u16(); let last = p.upm;
  return p.glyphs.map((g, i) => { if (i < long && i * 4 + 2 <= p.raw.vmtx.length) last = r.u16At(i * 4); return g.meta?.vadvance ?? last; });
};
// names with a field of their own in fontinfo.plist; every other name record is listed there as it is
const NAME_FIELDS = new Set([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 18, 19, 21, 22]);
const nameRecords = (names) => names.filter(r => typeof r.value === 'string' && r.value && r.languageID < 0x8000 && (!NAME_FIELDS.has(r.nameID) || (r.platformID === 3 && r.languageID !== 0x409)))
  .map(r => ({ nameID: r.nameID, platformID: r.platformID, encodingID: r.encodingID, languageID: r.languageID, string: r.value }));
const SCRIPT_SIZES = ['Subscript', 'Superscript'].flatMap(k => ['XSize', 'YSize', 'XOffset', 'YOffset'].map(s => k + s)); // of OS/2
const two = (n) => String(n).padStart(2, '0');
/** A date as fontinfo.plist has it, "YYYY/MM/DD HH:MM:SS" in UTC, and back. */
const ufoDate = (ms) => { const d = new Date(ms); return Number.isFinite(d.getTime()) ? `${String(d.getUTCFullYear()).padStart(4, '0')}/${two(d.getUTCMonth() + 1)}/${two(d.getUTCDate())} ${two(d.getUTCHours())}:${two(d.getUTCMinutes())}:${two(d.getUTCSeconds())}` : undefined; };
const dateOf = (s) => { const m = /^(\d{4})\/(\d\d)\/(\d\d) (\d\d):(\d\d):(\d\d)$/.exec(s || ''); return m ? Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]) : NaN; };
const textHash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(16); };

/** JSON with its keys in order, so that a file another app only wrote again counts as the same. */
const steady = (v) => (Array.isArray(v) ? `[${v.map(steady).join()}]` : v && typeof v === 'object' ? `{${Object.keys(v).sort().map(k => `${JSON.stringify(k)}:${steady(v[k])}`).join()}}` : JSON.stringify(v));
const kerningHash = (kerning, groups) => textHash(steady([kerning, groups]));
/** @param {[string, { name, x, y }[]][]} list  each glyph's name and anchors */
const anchorsHash = (list) => textHash(steady(Object.fromEntries(list.filter(([, as]) => as.length).map(([n, as]) => [n, as.map(a => `${a.name} ${num(a.x)} ${num(a.y)}`).sort()]))));

/** Group names here and in a UFO: '@kern1.A' is 'public.kern1.A', a class '@caps' is 'caps'. */
const ufoGroup = (n) => (/^@kern[12]\./.test(n) ? `public.${n.slice(1)}` : n.replace(/^@/, ''));

/**
 * kerning.plist and groups.plist: the font's pairs, the project's pairs and groups, and pairs
 * written as rules. Where the project kerns a pair, by glyph or by group, that replaces the font's.
 */
const kerningFiles = (p, live) => {
  const src = sourceOf(p); const own = readKerning(p, { limit: ALL_PAIRS }); const kern = src.kerning || {}; const kerning = {};
  const groups = Object.fromEntries(Object.entries(src.groups || {}).map(([n, m]) => [n, m.filter(x => live.has(x))]).filter(([, m]) => m.length));
  const put = (l, r, v) => { (kerning[l] ||= {})[r] = Math.round(v); };
  const side = (prefix) => { const of = new Map(); Object.keys(groups).filter(n => n.startsWith(prefix)).forEach(n => groups[n].forEach((x) => { if (!of.has(x)) of.set(x, n); })); return of; };
  const left = side('@kern1.'); const right = side('@kern2.');
  const given = (l, r) => { for (const [a, b] of [[l, r], [l, right.get(r)], [left.get(l), r], [left.get(l), right.get(r)]]) { const v = a && b ? kern[`${a}|${b}`] : undefined; if (v !== undefined) return v; } return undefined; };
  own.forEach((val, key) => {
    const [l, r] = key.split(' '); if (!live.has(l) || !live.has(r)) return;
    const v = given(l, r);
    if (v === undefined) put(l, r, val); else if (src.kernAdds) put(l, r, val + v);
  });
  Object.entries(kern).forEach(([key, v]) => {
    const [l, r] = key.split('|'); const ok = (n) => (n.startsWith('@') ? groups[n] : live.has(n));
    if (ok(l) && ok(r) && kerning[ufoGroup(l)]?.[ufoGroup(r)] === undefined) put(ufoGroup(l), ufoGroup(r), v);
  });
  (p.rules || []).filter(r => r.kind === 'kern' && r.input.length === 2 && r.input.every(n => live.has(n))).forEach((r) => { const [l, rt] = r.input; put(l, rt, r.value + (r.adds || src.kernAdds ? own.get(`${l} ${rt}`) || 0 : 0)); });
  return { kerning, groups: Object.fromEntries(Object.entries(groups).map(([n, m]) => [ufoGroup(n), m])), truncated: !!own.truncated };
};

/** A UFO's kerning and groups as the project's own: groups stay groups, so an exception still wins over its group. */
const kerningFrom = (kerning, groups, names) => {
  const out = { groups: {}, kerning: {} };
  const members = (n) => (Array.isArray(groups[n]) ? groups[n].filter(x => names.has(x)) : []);
  const nameOf = (n, side) => { const m = /^public\.(kern[12]\..+)$/.exec(n); return m ? `@${m[1]}` : `@kern${side}.${n.replace(/^@MMK_[LR]_|^@/, '')}`; };
  Object.keys(groups).forEach((n) => { const m = members(n); if (m.length) { if (/^public\.kern[12]\../.test(n)) out.groups[nameOf(n)] = m; else if (!/^@MMK_[LR]_/.test(n)) out.groups[n] = m; } });
  // UFO 2 groups have any name: the side they are used on says which kind they are
  const ref = (n, side) => { if (names.has(n)) return n; const m = members(n); if (!m.length) return null; const to = nameOf(n, side); out.groups[to] = m; return to; };
  Object.entries(kerning).forEach(([l, rights]) => Object.entries(rights || {}).forEach(([r, v]) => {
    const a = ref(l, 1); const b = ref(r, 2);
    if (a && b && Number.isFinite(v)) out.kerning[`${a}|${b}`] = Math.round(v);
  }));
  return out;
};

/** The font-wide numbers of vertical text, for fontinfo.plist. */
const vheaInfo = (p) => {
  if (!(p.raw.vhea?.length >= 36)) return {};
  const at = (o) => new Reader(p.raw.vhea).i16At(o);
  return { openTypeVheaVertTypoAscender: at(4), openTypeVheaVertTypoDescender: at(6), openTypeVheaVertTypoLineGap: at(8), openTypeVheaCaretSlopeRise: at(18), openTypeVheaCaretSlopeRun: at(20), openTypeVheaCaretOffset: at(22) };
};

/** What readFontAnchors leaves: marks on the letters of ligatures (GPOS type 5) and the places where letters join (type 3), by glyph id. */
const joinAnchors = (gpos) => {
  const marks = []; const joins = new Map(); if (!gpos) return { marks, joins };
  const v = new DataView(gpos.buffer, gpos.byteOffset, gpos.byteLength); const u16 = (q) => v.getUint16(q); const at = (q) => [v.getInt16(q + 2), v.getInt16(q + 4)];
  readLayout(gpos, 'GPOS').lookups.forEach((look, li) => look.subtables.forEach((s, si) => {
    if (look.type === 3 && u16(s) === 1) readCoverage(gpos, s + u16(s + 2)).forEach((g, i) => {
      const [entry, exit] = [u16(s + 6 + i * 4), u16(s + 8 + i * 4)]; if (!joins.has(g)) joins.set(g, { ...(entry && { entry: at(s + entry) }), ...(exit && { exit: at(s + exit) }) });
    });
    if (look.type !== 5 || u16(s) !== 1) return;
    const key = `L${li}${si ? `s${si}` : ''}c`; const n = u16(s + 6); const ma = s + u16(s + 8); const la = s + u16(s + 10);
    readCoverage(gpos, s + u16(s + 2)).forEach((g, i) => marks.push([g, `_${key}${u16(ma + 2 + i * 4)}`, at(ma + u16(ma + 4 + i * 4))]));
    readCoverage(gpos, s + u16(s + 4)).forEach((g, i) => {
      const lig = la + u16(la + 2 + i * 2);
      for (let c = 0, m = u16(lig); c < m; c++) for (let k = 0; k < n; k++) { const off = u16(lig + 2 + (c * n + k) * 2); if (off) marks.push([g, `${key}${k}_${c + 1}`, at(lig + off)]); }
    });
  }));
  return { marks, joins };
};

/** Anchors for every glyph: the font's own mark positions and joins, and the project's. */
const anchorsByGlyph = (p) => {
  const out = new Map();
  const put = (gid, a) => { if (gid === undefined || gid < 0) return; (out.get(gid) || out.set(gid, []).get(gid)).push(a); };
  readFontAnchors(p.raw.GPOS).forEach(s => {
    const key = (cls) => `L${s.lookup}${s.sub ? `s${s.sub}` : ''}c${cls}`;
    s.marks.forEach(({ cls, at }, g) => put(g, { name: `_${key(cls)}`, x: at[0], y: at[1] }));
    s.bases.forEach((list, g) => list.forEach((at, cls) => { if (at) put(g, { name: key(cls), x: at[0], y: at[1] }); }));
  });
  // a copy or a small capital carries the font's marks where its letter does
  const at = new Map(); p.glyphs.forEach((g, i) => { if (!g.removed && !at.has(g.name)) at.set(g.name, i); }); const placed = new Map(out);
  p.glyphs.forEach((g, i) => { const l = !g.removed && g.meta?.like; if (l && !placed.has(i)) placed.get(at.get(l.glyph))?.slice().forEach(a => put(i, { ...a, ...(l.x && { x: Math.round(a.x * l.x[0] + l.x[1]), y: Math.round(a.y * l.y[0] + l.y[1]) }) })); });
  const own = joinAnchors(p.raw.GPOS); own.marks.forEach(([g, name, [x, y]]) => put(g, { name, x, y }));
  p.glyphs.forEach((g, i) => { const c = g.meta?.curs || own.joins.get(i); ['entry', 'exit'].forEach((name) => { if (c?.[name]) put(i, { name, x: c[name][0], y: c[name][1] }); }); });
  const gidOf = new Map(); p.glyphs.forEach((g, i) => { if (!gidOf.has(g.name)) gidOf.set(g.name, i); });
  (p.anchors || []).forEach(c => {
    const nm = (c.name || 'anchor').replace(/[^A-Za-z0-9_.-]+/g, '_');
    Object.entries(c.marks || {}).forEach(([n, at]) => put(gidOf.get(n), { name: `_${nm}`, x: at[0], y: at[1] }));
    Object.entries(c.bases || {}).forEach(([n, a]) => { const each = ligPlaces(c, n); if (each) each.forEach(([x, y], i) => put(gidOf.get(n), { name: `${nm}_${i + 1}`, x, y })); else put(gidOf.get(n), { name: nm, x: a[0], y: a[1] }); });
  });
  return out;
};

/**
 * Names other apps and feature code can use: a glyph whose name is empty, starts with a dot
 * (several unnamed glyphs all called .notdef, say) or has other characters gets uniXXXX for its
 * code point, or glyphN. Rules and anchors follow the new names.
 * @returns {{ project, renamed: number }}
 */
export const usableNames = (p) => {
  const taken = new Set(p.glyphs.map(g => g.name));
  let q = p; let renamed = 0;
  p.glyphs.forEach((g, i) => {
    if (i === 0 ? g.name === '.notdef' : FEA_NAME.test(g.name) && !g.name.startsWith('.')) return;
    let name = i === 0 ? '.notdef' : g.unicodes.length ? uniName(g.unicodes[0]) : `glyph${i}`;
    if (taken.has(name)) name = `glyph${i}`;
    while (taken.has(name)) name = `${name}_`;
    taken.add(name);
    q = renameGlyph(q, i, name); renamed++;
  });
  return { project: q, renamed };
};

/** JSON with a line for each entry, two levels down: a change of one letter is a change of one line, for people and for Git. */
const lined = (v, deep = 2) => {
  if (!deep || !v || typeof v !== 'object') return JSON.stringify(v);
  const items = Array.isArray(v) ? v.map(x => lined(x, deep - 1) ?? 'null') : Object.entries(v).flatMap(([k, x]) => { const t = lined(x, deep - 1); return t === undefined ? [] : [`${JSON.stringify(k)}:${t}`]; });
  const [a, b] = Array.isArray(v) ? '[]' : '{}'; return items.length ? `${a}\n${items.join(',\n')}\n${b}` : a + b;
};
/** The source data that goes along. When a file was last made of the project is no matter of the font. */
const sourceData = (p) => { const s = encodeSourceData(p); return s.design?.exported ? { ...s, design: { ...s.design, exported: undefined } } : s; };

/**
 * A project as UFO 3 files.
 * @returns {{ folder: string, files: { path: string, data: string|Uint8Array }[], notes: string[] }}
 */
export const projectToUfo = (project) => {
  const { project: p, renamed } = usableNames(withoutDamaged(project));
  const base = plainLetters(`${familyName(p)}-${styleName(p)}`).replace(/[^A-Za-z0-9 _.-]+/g, '').replace(/\s+/g, '');
  const folder = `${base && base !== '-' ? base : 'font'}.ufo`;
  const files = []; const notes = [];
  const add = (path, data) => files.push({ path: `${folder}/${path}`, data });
  if (project.damagedTables?.length) notes.push(`The font's own ${project.damagedTables.join(' and ')} could not be read and ${project.damagedTables.length === 1 ? 'is' : 'are'} not in this UFO.`);
  if (renamed) notes.push(`${renamed} glyph${renamed === 1 ? ' had a name' : 's had names'} other apps can't use, so ${renamed === 1 ? 'it was' : 'they were'} renamed.`);
  add('metainfo.plist', writePlist({ creator: 'com.glyphscopex', formatVersion: 3 }));
  // fontinfo
  const n = (id) => getName(p.names, id) || undefined;
  const os2 = p.os2;
  const fsBits = FS_BITS.filter(b => os2.fsType & (1 << b));
  add('fontinfo.plist', writePlist({
    familyName: familyName(p), styleName: styleName(p),
    versionMajor: Math.floor(p.head.fontRevision || 1), versionMinor: Math.round(((p.head.fontRevision || 1) % 1) * 1000),
    copyright: n(0), trademark: n(7),
    unitsPerEm: p.upm, ascender: os2.sTypoAscender || p.hhea.ascender, descender: os2.sTypoDescender || p.hhea.descender,
    xHeight: os2.sxHeight || undefined, capHeight: os2.sCapHeight || undefined, italicAngle: p.post.italicAngle || 0,
    openTypeHeadCreated: ufoDate(p.head.created), openTypeHeadFlags: bitsOf([p.head.flags], 16), openTypeHeadLowestRecPPEM: p.head.lowestRecPPEM,
    openTypeHheaCaretSlopeRise: p.hhea.caretSlopeRise, openTypeHheaCaretSlopeRun: p.hhea.caretSlopeRun, openTypeHheaCaretOffset: p.hhea.caretOffset,
    ...vheaInfo(p),
    openTypeHheaAscender: p.hhea.ascender, openTypeHheaDescender: p.hhea.descender, openTypeHheaLineGap: p.hhea.lineGap,
    openTypeOS2TypoAscender: os2.sTypoAscender, openTypeOS2TypoDescender: os2.sTypoDescender, openTypeOS2TypoLineGap: os2.sTypoLineGap,
    openTypeOS2WinAscent: os2.usWinAscent, openTypeOS2WinDescent: os2.usWinDescent,
    openTypeOS2WeightClass: os2.usWeightClass, openTypeOS2WidthClass: os2.usWidthClass,
    openTypeOS2FamilyClass: os2.sFamilyClass ? [(os2.sFamilyClass >> 8) & 255, os2.sFamilyClass & 255] : undefined,
    openTypeOS2VendorID: (os2.achVendID || '').trim() || undefined, openTypeOS2Type: fsBits,
    openTypeOS2Selection: [7, 8, 9].filter(b => os2.fsSelection & (1 << b)),
    openTypeOS2Panose: os2.panose, openTypeOS2UnicodeRanges: bitsOf(os2.ulUnicodeRange, 128), openTypeOS2CodePageRanges: bitsOf(os2.ulCodePageRange, 64),
    ...Object.fromEntries(SCRIPT_SIZES.map(k => [`openTypeOS2${k}`, os2[`y${k}`]])),
    openTypeOS2StrikeoutSize: os2.yStrikeoutSize, openTypeOS2StrikeoutPosition: os2.yStrikeoutPosition,
    openTypeNameDesigner: n(9), openTypeNameDesignerURL: n(12), openTypeNameManufacturer: n(8), openTypeNameManufacturerURL: n(11),
    openTypeNameLicense: n(13), openTypeNameLicenseURL: n(14), openTypeNameDescription: n(10), openTypeNameVersion: n(5), openTypeNameUniqueID: n(3),
    openTypeNameCompatibleFullName: n(18), openTypeNameSampleText: n(19), openTypeNameWWSFamilyName: n(21), openTypeNameWWSSubfamilyName: n(22),
    openTypeNameRecords: nameRecords(p.names),
    openTypeNamePreferredFamilyName: n(16), openTypeNamePreferredSubfamilyName: n(17),
    guidelines: guidelinesOf([...(sourceOf(p).settings?.guides || []), ...(sourceOf(p).guides || [])]), note: sourceOf(p).notes || undefined,
    styleMapFamilyName: n(1), styleMapStyleName: ({ Regular: 'regular', Bold: 'bold', Italic: 'italic', 'Bold Italic': 'bold italic' })[n(2)] || undefined,
    postscriptFontName: n(6), postscriptUnderlinePosition: p.post.underlinePosition, postscriptUnderlineThickness: p.post.underlineThickness,
    postscriptIsFixedPitch: !!p.post.isFixedPitch,
  }));
  // glyphs
  const taken = new Set(); const contents = {}; const order = [];
  const anchors = anchorsByGlyph(p);
  const seen = new Set(); const heights = heightsOf(p);
  // other apps get what the font has of a letter; the drawing with the layers that are cut out or left out of it is kept beside it
  const shown = forFont(p); const whole = {}; const looks = {};
  p.glyphs.forEach((g, i) => {
    if (g.removed || seen.has(g.name)) return;
    seen.add(g.name);
    const file = glyphFileName(g.name, taken);
    contents[g.name] = file; order.push(g.name);
    if (shown.glyphs[i] !== g) whole[g.name] = { font: asRead(shown.glyphs[i].contours), all: g.contours.map(packContour) };
    if (g.meta?.conjunct && g.meta.conjunct.live !== false) looks[g.name] = lookOf(shown.glyphs[i]);
    add(`glyphs/${file}`, writeGlif(shown, i, anchors.get(i) || [], heights?.[i]));
  });
  add('glyphs/contents.plist', writePlist(contents));
  add('layercontents.plist', writePlist([['public.default', 'glyphs']]));
  const { kerning, groups, truncated } = kerningFiles(p, seen);
  if (truncated) notes.push(`The font has more than ${ALL_PAIRS.toLocaleString('en-GB')} kerning pairs: kerning.plist holds the first of them.`);
  if (Object.keys(kerning).length) add('kerning.plist', writePlist(kerning));
  if (Object.keys(groups).length) add('groups.plist', writePlist(groups));
  // features
  const own = rulesToFea(p); const systems = systemsOf(p);
  const gsub = gsubToFea(p, { systems: own ? systems : [] });
  const fea = [`# Feature code written by GlyphScopeX for ${familyName(p)} ${styleName(p)}.`, gsub.systems?.length ? '' : `${systems.map(([s, l]) => `languagesystem ${s} ${l};`).join('\n')}\n`, gsub.text, own].join('\n');
  add('features.fea', fea);
  if (gsub.skipped) notes.push(`${gsub.skipped} substitution lookup${gsub.skipped === 1 ? '' : 's'} could not be written as feature code; they stay in the font's own tables under data/.`);
  const made = (p.rules || []).filter(r => ['cycle', 'edge', 'fit'].includes(r.kind)).length;
  if (made) notes.push(`${made} rule${made === 1 ? '' : 's'} from the Design page (forms in turn, at the start or end of a word, or fitted) can't be written as feature code: other apps won't see ${made === 1 ? 'it' : 'them'}.`);
  if (isNastaliq(p) && p.glyphs.some(g => !g.removed && g.meta?.curs)) notes.push('Nastaliq: the letters made from the forms before certain neighbours, and those with moved dots, are put together only when a font file is written. They are not in this UFO.');
  if (p.raw.GPOS) notes.push('Kerning is in kerning.plist and mark positions are anchors in the glyphs; the font\'s own GPOS is kept under data/.');
  // the font's own layout tables, for a UFO that comes back here
  [...LAYOUT, ...OTHERS, ...BY_NUMBER].forEach(t => { if (p.raw[t]) add(binOf(t), p.raw[t].slice()); });
  const kept = keptWords(BY_NUMBER.filter(t => p.raw[t]));
  if (kept) notes.push(`The font's ${kept} are kept under data/ for GlyphScopeX: other apps won't see them.`);
  if (p.cmapOptions?.uvs) add('data/com.glyphscopex/uvs.bin', p.cmapOptions.uvs.slice());
  if (p.raw.fvar) notes.push('A UFO holds one style: this one has the variable font\'s default style only.');
  // colour layers as ufo2ft reads them (fontmake builds COLR/CPAL from these)
  const colorLib = {};
  const pals = p.design?.palettes || [];
  const layered = p.glyphs.filter(g => !g.removed && g.meta?.colorLayers?.length);
  if (pals.length && layered.length) {
    colorLib['com.github.googlei18n.ufo2ft.colorPalettes'] = pals.map(pl => pl.map(c => [1, 3, 5, 7].map(i => +(parseInt(c.slice(i, i + 2), 16) / 255).toFixed(4))));
    colorLib['com.github.googlei18n.ufo2ft.colorLayers'] = Object.fromEntries(layered.map(g => [g.name, g.meta.colorLayers.map(l => [l.glyph, l.color >= 0 ? l.color : 0xFFFF])]));
  }
  const hidden = p.glyphs.filter(g => !g.removed && g.meta?.noExport && seen.has(g.name)).map(g => g.name);
  const slots = new Set();
  add('lib.plist', writePlist({
    ...colorLib,
    'public.glyphOrder': order,
    // a UFO has no place for a full name of the font's own, or a style name outside the usual four
    'com.glyphscopex.names': { family: familyName(p), style: styleName(p), 2: n(2), 4: n(4) },
    ...(hidden.length ? { 'public.skipExportGlyphs': hidden } : {}),
    // the tables under data/ count deleted glyphs too: their places are kept as empty names
    'com.glyphscopex.slots': p.glyphs.map((g) => { if (g.removed || slots.has(g.name)) return ''; slots.add(g.name); return g.name; }),
    ...(p.cmapOptions?.symbol ? { 'com.glyphscopex.symbolFont': true } : {}),
    'public.unicodeVariationSequences': sequencesOf(p) || undefined,
    'public.openTypeCategories': categoriesOf(p) || undefined,
    'com.glyphscopex.featuresHash': textHash(fea),
    'com.glyphscopex.tables': LAYOUT.filter(t => p.raw[t]),
    'com.glyphscopex.kerningHash': kerningHash(kerning, groups),
    'com.glyphscopex.anchorsHash': anchorsHash(p.glyphs.map((g, i) => [g.name, g.removed ? [] : anchors.get(i) || []])),
    'com.glyphscopex.source': lined(sourceData(p)),
    'com.glyphscopex.layered': Object.keys(whole).length ? lined(whole, 1) : undefined,
    'com.glyphscopex.conjuncts': Object.keys(looks).length ? lined(looks, 1) : undefined,
    'com.glyphscopex.rules': lined(p.rules || [], 1),
    'com.glyphscopex.anchors': lined(p.anchors || [], 1),
  }));
  return { folder, files, notes };
};
const hexOf = (cp) => cp.toString(16).toUpperCase().padStart(4, '0');
/** The kept versions of glyphs know their parts by number: `slots` are the names by the numbers they had. A version whose part is not here goes. */
const partsRenumbered = (p, slots) => {
  if (!p.glyphs.some(g => g.meta?.versions?.some(v => v.components?.length))) return p;
  const at = new Map(p.glyphs.map((g, i) => [g.name, i])); const now = (gid) => at.get(slots?.[gid]);
  return { ...p, glyphs: p.glyphs.map((g) => {
    if (!g.meta?.versions?.some(v => v.components?.length)) return g;
    const versions = g.meta.versions.filter(v => (v.components || []).every(c => now(c.glyph) !== undefined)).map(v => (v.components ? { ...v, components: v.components.map(c => ({ ...c, glyph: now(c.glyph) })) } : v));
    return { ...g, meta: cleanMeta({ ...g.meta, versions }) || undefined };
  }) };
};
/** What a conjunct looks like, to be known again: [its outline as a short text, its width]. */
const lookOf = (g) => [textHash(JSON.stringify(g.contours.filter(c => c.length > 1).map(c => c.map(q => [Math.round(q.x), Math.round(q.y), q.on ? 1 : q.cubic ? 2 : 0])))), Math.round(g.advance)];
/**
 * Conjuncts are made anew when a letter of theirs changes. One that another app drew on since it was written is a drawing of its own; one
 * that got another width there keeps its sides, as after the same change here. `read`: the glyphs as the UFO has them; `looks`: lookOf by name.
 */
const handMade = (p, read, looks) => {
  let wider = false; const was = p.glyphs.slice();
  const glyphs = p.glyphs.map((g, i) => {
    const conjunct = g.meta?.conjunct; const had = conjunct && conjunct.live !== false && Object.hasOwn(looks, g.name) ? looks[g.name] : null; if (!Array.isArray(had)) return g;
    const now = lookOf(read[i]); if (now[0] !== had[0]) return (was[i] = { ...g, meta: { ...g.meta, conjunct: { ...conjunct, live: false } } });
    if (now[1] !== had[1]) { wider = true; was[i] = { ...g, advance: had[1] }; } return g;
  });
  const q = { ...p, glyphs }; return wider ? followAll({ ...p, glyphs: was }, q) : q;
};
/** The project's variation sequences as lib.plist has them, { FE00: { 0061: glyph name } }, or null. */
const sequencesOf = (p) => {
  let list = []; try { list = p.cmapOptions?.uvs ? readUvs(p.cmapOptions.uvs) : []; } catch { /* damaged: left out */ }
  const usual = new Map(); p.glyphs.forEach(g => g.unicodes.forEach((cp) => { if (!usual.has(cp)) usual.set(cp, g.name); })); const out = {};
  list.forEach(([vs, cp, gid]) => { const g = gid === null ? null : p.glyphs[gid]; const name = gid === null ? usual.get(cp) : g?.removed ? undefined : g?.name; if (name) (out[hexOf(vs)] ||= {})[hexOf(cp)] = name; });
  return Object.keys(out).length ? out : null;
};
/** And back: a cmap subtable for this project's glyphs. */
const sequencesFrom = (p, given) => {
  const ids = new Map(); p.glyphs.forEach((g, i) => { if (!g.removed && !ids.has(g.name)) ids.set(g.name, i); });
  return writeUvs(Object.entries(given).flatMap(([vs, map]) => Object.entries(map || {}).flatMap(([hex, name]) => {
    const cp = parseInt(hex, 16); const gid = ids.get(name); const sel = parseInt(vs, 16);
    return gid === undefined || !Number.isFinite(cp) || !Number.isFinite(sel) ? [] : [[sel, cp, p.glyphs[gid].unicodes.includes(cp) ? null : gid]];
  })));
};
/** The drawings that a UFO made here keeps beside the letters (`layered`: { name: { font, all } }) in their places, for the letters that are as they were written; one that another app changed is one layer. */
const withLayered = (p, source, layered) => {
  const meta = { ...source.meta };
  const glyphs = p.glyphs.map((g) => {
    const had = Object.hasOwn(layered, g.name) ? layered[g.name] : null; if (!had) return g;
    if (JSON.stringify(g.contours.map(packContour)) === JSON.stringify(had.font)) return { ...g, contours: had.all.map(openContour) };
    if (meta[g.name]?.layers) meta[g.name] = { ...meta[g.name], layers: undefined }; return g;
  });
  return [{ ...p, glyphs }, { ...source, meta }];
};
const bitsOf = (words, count) => { const out = []; for (let b = 0; b < count; b++) if ((words?.[b >> 5] >>> (b & 31)) & 1) out.push(b); return out; };
const wordsOf = (bits, count) => { const w = new Array(count / 32).fill(0); (bits || []).forEach(b => { if (b >= 0 && b < count) w[b >> 5] = (w[b >> 5] | (1 << (b & 31))) >>> 0; }); return w; };

/**
 * A UFO's files (paths inside or including the .ufo folder) as a project.
 * @param {Map<string, Uint8Array>} files
 * @param {{ createFont: Function, opentype: object, parseCff?: Function, onProgress?: (share: number) => void }} deps
 *   A large font is read in short stretches, so the page stays alive.
 * @returns {Promise<{ project, notes: string[] }>}
 */
export const ufoToProject = async (files, { createFont, opentype, parseCff, onProgress = null }) => {
  const dec = new TextDecoder(); const rest = breather();
  // the .ufo folder: the one with metainfo.plist
  const meta = [...files.keys()].find(k => /(^|\/)metainfo\.plist$/.test(k));
  if (!meta) throw new Error('No UFO here: metainfo.plist is missing.');
  const root = meta.slice(0, -'metainfo.plist'.length);
  const read = (path) => files.get(root + path);
  const text = (path) => { const b = read(path); return b ? dec.decode(b) : null; };
  const plist = (path) => { const t = text(path); return t ? readPlist(t) : null; };
  const notes = [];
  const info = plist('fontinfo.plist') || {};
  const lib = plist('lib.plist') || {};
  const called = lib['com.glyphscopex.names']; if (called && called.family === info.familyName && called.style === info.styleName) info.openTypeNameRecords = [...[2, 4].filter(id => typeof called[id] === 'string').map(nameID => ({ nameID, platformID: 3, encodingID: 1, languageID: 0x409, string: called[nameID] })), ...(info.openTypeNameRecords || [])];
  await rest();
  // the default layer
  const layers = plist('layercontents.plist');
  const layerDir = (Array.isArray(layers) && layers.find(l => l[0] === 'public.default')?.[1]) || 'glyphs';
  const contents = plist(`${layerDir}/contents.plist`) || {};
  const glifs = new Map();
  let since = Date.now(); const all = Object.entries(contents);
  for (const [i, [name, file]] of all.entries()) {
    const t = text(`${layerDir}/${file}`);
    if (t) { try { glifs.set(name, readGlif(t)); } catch { notes.push(`${name} could not be read.`); } }
    if (Date.now() - since > 12) { onProgress?.((i + 1) / all.length); await breath(); since = Date.now(); }
  }
  if (!glifs.size) throw new Error('This UFO has no glyphs.');
  let order = Array.isArray(lib['public.glyphOrder']) ? lib['public.glyphOrder'].filter(n => glifs.has(n)) : [];
  order = [...new Set([...order, ...glifs.keys()])];
  order = ['.notdef', ...order.filter(n => n !== '.notdef')].filter(n => n !== '.notdef' || glifs.has('.notdef'));
  // a UFO made here, with the same glyphs in the same order: the places of deleted glyphs come back too
  const listed = JSON.stringify(order) === JSON.stringify(lib['public.glyphOrder']);
  const slots = Array.isArray(lib['com.glyphscopex.slots']) ? lib['com.glyphscopex.slots'] : null;
  const gone = new Set();
  if (listed && slots && JSON.stringify(slots.filter(Boolean)) === JSON.stringify(order)) {
    order = slots.map((n, i) => { if (n) return n; let name = `deleted${i}`; while (glifs.has(name)) name += '_'; gone.add(name); glifs.set(name, { unicodes: [], advance: 0, contours: [], components: [], anchors: [] }); return name; });
  }
  // (put in another order, they are not the same: the font's own tables go by number)
  const sameGlyphs = listed && (!slots || (order.length === slots.length && slots.every((n, i) => !n || n === order[i] || !glifs.has(n))));

  await rest(); let p = await partsToProject({ info, order, glifs, notes }, { createFont, opentype, parseCff }); await rest();
  if (gone.size) p = { ...p, glyphs: p.glyphs.map(g => (gone.has(g.name) ? { ...g, removed: true } : g)) };
  const open = [...glifs.values()].reduce((s, g) => s + (g.open || 0), 0);
  if (open) notes.push(`${open} open path${open === 1 ? '' : 's'} (strokes or guides) left out.`);
  // guides, notes, masters and the rest of the source data of a UFO made here
  try { if (lib['com.glyphscopex.source']) { const read = p.glyphs; p = applySourceData(...withLayered(p, JSON.parse(lib['com.glyphscopex.source']), JSON.parse(lib['com.glyphscopex.layered'] || '{}'))); p = handMade(p, read, JSON.parse(lib['com.glyphscopex.conjuncts'] || '{}')); } } catch { notes.push('The guides and notes of this UFO could not be read.'); }
  if (!sameGlyphs) p = partsRenumbered(p, slots);
  await rest();
  if (Array.isArray(lib['public.skipExportGlyphs'])) {
    const skip = new Set(lib['public.skipExportGlyphs']);
    p = { ...p, glyphs: p.glyphs.map(g => (skip.has(g.name) === !!g.meta?.noExport ? g : { ...g, meta: { ...(g.meta || {}), noExport: skip.has(g.name) || undefined } })) };
  }
  // colour layers written by ufo2ft-aware editors
  const pals = lib['com.github.googlei18n.ufo2ft.colorPalettes']; const clayers = lib['com.github.googlei18n.ufo2ft.colorLayers'];
  if (Array.isArray(pals) && pals.length && clayers && typeof clayers === 'object') {
    const h = (x) => Math.round(Math.max(0, Math.min(1, +x || 0)) * 255).toString(16).padStart(2, '0').toUpperCase();
    p = setSource(p, { palettes: pals.map(pl => pl.map(c => `#${h(c[0])}${h(c[1])}${h(c[2])}${h(c[3] ?? 1)}`)) });
    const n = pals[0].length;
    // the gradients of a UFO made here are in its source data, and how a layer is made from its letter: a layer that is still there keeps its own
    p = { ...p, glyphs: p.glyphs.map(g => (Array.isArray(clayers[g.name]) ? { ...g, meta: { ...(g.meta || {}), colorLayers: clayers[g.name].filter(l => Array.isArray(l)).map(([glyph, ci], i) => {
      const color = ci < n ? ci : -1; const list = g.meta?.colorLayers || []; const had = list[i]?.glyph === glyph ? list[i] : list.find(l => l.glyph === glyph); // (they may have another order now)
      return { glyph, color, ...(had?.paint !== undefined && had.color === color && { paint: had.paint }), ...(had?.made && { made: had.made }) };
    }) } } : g)) };
  }

  if (sameGlyphs) {
    [...OTHERS, ...BY_NUMBER].forEach(t => { const b = read(binOf(t)); if (b) p.raw[t] = b.slice(); });
    const uvs = read('data/com.glyphscopex/uvs.bin'); if (uvs) p = { ...p, cmapOptions: { ...p.cmapOptions, uvs: uvs.slice() } };
  } else {
    const lost = keptWords(BY_NUMBER.filter(t => read(binOf(t))));
    if (lost) notes.push(`Glyphs were added, taken out or put in another order in another app, so the font’s own ${lost} no longer fit and were left out.`);
  }
  const sequences = lib['public.unicodeVariationSequences']; await rest();
  if (sequences && typeof sequences === 'object' && steady(sequences) !== steady(sequencesOf(p))) p = { ...p, cmapOptions: { ...p.cmapOptions, uvs: sequencesFrom(p, sequences) } };
  // heights changed in another app, or written there, win over the kept ones
  const heights = heightsOf(p);
  p = { ...p, glyphs: p.glyphs.map((g, i) => { const h = glifs.get(g.name)?.height; return h && Math.round(h) !== (heights ? heights[i] : p.upm) ? { ...g, meta: { ...(g.meta || {}), vadvance: Math.round(h) } } : g; }) };
  if (lib['com.glyphscopex.symbolFont'] === true) p = { ...p, cmapOptions: { ...p.cmapOptions, symbol: true } };

  // layout: the tables a GlyphScopeX UFO carries, while its feature code is as written
  const fea = text('features.fea') || ''; let coded = null; // what the feature code says, when it is read
  // (an app can leave out what lies under data/ and keep the rest as it was: the font's substitutions are in the code then, and its kerning and marks in the files of the UFO)
  const lost = (Array.isArray(lib['com.glyphscopex.tables']) ? lib['com.glyphscopex.tables'] : /^lookup L\d+ \{$/m.test(fea) ? ['GSUB'] : []).filter(t => LAYOUT.includes(t) && !read(binOf(t)));
  const ours = lib['com.glyphscopex.featuresHash'] && lib['com.glyphscopex.featuresHash'] === textHash(fea) && !lost.includes('GSUB');
  if (lost.length) notes.push(`The folder data/ did not come back with this UFO, and the font’s own ${lost.join(', ').replace(/, ([^,]*)$/, ' and $1')} with it: the feature code, the kerning and the anchors of the UFO are used.`);
  const gidByName = new Map(p.glyphs.map((g, i) => [g.name, i]));
  const kerning = plist('kerning.plist') || {};
  const groups = plist('groups.plist') || {}; await rest();
  // kerning or anchors changed in another app win over the tables kept from here
  const was = (key, now) => !lib[key] || lib[key] === now;
  const samePlaces = ours && sameGlyphs && !lost.some(t => t === 'GPOS' || t === 'kern') && was('com.glyphscopex.kerningHash', kerningHash(kerning, groups)) && was('com.glyphscopex.anchorsHash', anchorsHash([...glifs].map(([n, g]) => [n, g.anchors])));
  await rest();
  if (ours && sameGlyphs) {
    LAYOUT.forEach(t => { const b = read(`data/com.glyphscopex/${t}.bin`); if (b && (samePlaces || (t !== 'GPOS' && t !== 'kern'))) p.raw[t] = b.slice(); });
    try { p.rules = JSON.parse(lib['com.glyphscopex.rules'] || '[]'); } catch { p.rules = []; }
    try { p.anchors = JSON.parse(lib['com.glyphscopex.anchors'] || '[]'); } catch { p.anchors = []; }
    if (!samePlaces) p.rules = p.rules.filter(r => r.kind !== 'kern');
    // in older UFOs a kerning rule was added to the font's own pair
    if (!slots) p.rules = p.rules.map(r => (r.kind === 'kern' && r.adds === undefined ? { ...r, adds: true } : r));
  } else {
    // the rules of the feature code, kerning and anchors as the project's own; an included file is
    // looked for from the folder the UFO is in, then from the UFO's own, then beside the file that asks
    const { code, places, missing } = withIncludes(fea, (name, from) => {
      for (const dir of [`${root}../`, root, from]) { const path = tidyPath(dir + name); const key = files.has(path) ? path : files.has(`/${path}`) ? `/${path}` : null; if (key) return { text: dec.decode(files.get(key)), dir: path.slice(0, path.lastIndexOf('/') + 1) }; }
      return null;
    });
    coded = parseFea(code, p); const kerned = Object.keys(kerning).length && Object.keys(coded.kerning).length;
    p = { ...p, rules: applyFea({ ...p, rules: [] }, coded).rules, ...((coded.lookups.length || p.design?.lookups || p.design?.kernIn) && { design: { ...sourceOf(p), lookups: coded.lookups.length ? coded.lookups : undefined, kernIn: undefined } }) };
    notes.push(...feaNote([...missing, ...coded.problems].sort((a, b) => a.line - b.line), places));
    if (kerned) notes.push('The kerning written in the feature code was left out: the one in kerning.plist is used.');
  }
  await rest();
  if (!samePlaces) {
    const { kernAdds, ...design } = sourceOf(p); // eslint-disable-line no-unused-vars
    const found = kerningFrom(kerning, groups, gidByName);
    if (coded) {
      const byCode = !Object.keys(found.kerning).length;
      found.groups = { ...coded.classes, ...(byCode && coded.groups), ...found.groups }; if (byCode) found.kerning = coded.kerning;
    }
    if (Object.keys(found.kerning).length || Object.keys(found.groups).length || p.design) p = setKerning(setSource({ ...p, design }, { groups: found.groups }), found.kerning);
    p.anchors = anchorsFromGlyphs(order, glifs);
    // (marks on letters, or on marks, placed in the feature code: other apps make none of those from the anchors of the glyphs then)
    if (coded?.anchors) p.anchors = codeAnchors(p, coded);
    p = joinsFromGlyphs(p, glifs);
    if (ours && sameGlyphs && (read('data/com.glyphscopex/GPOS.bin') || read('data/com.glyphscopex/kern.bin'))) notes.push('Kerning or anchors were changed in another app: those are used, and the font’s own GPOS and kern tables were left out.');
  }
  p = withCategories(p, lib['public.openTypeCategories']);
  if (coded) p = takeContexts(p); // (now that its kerning groups are there)
  return { project: p, notes };
};

/** A read glyph's contours with its parts drawn out after them. */
export const drawnOut = (glifs, name, depth = 0) => {
  const g = glifs.get(name);
  return !g || depth > 8 ? [] : [...g.contours, ...g.components.flatMap(c => transformContours(drawnOut(glifs, c.base, depth + 1), [c.a, c.b, c.c, c.d, c.dx, c.dy]))];
};

/**
 * The font itself from glyphs and UFO-style font info (shared by the UFO, .glyphs and
 * .designspace readers): glyphs in order, metrics, OS/2, names, post.
 * @param {{ info: object, order: string[], glifs: Map<string, { unicodes, advance, contours, components, anchors }>, notes?: string[] }} parts
 */
export const partsToProject = async ({ info, order, glifs, notes = [] }, { createFont, opentype, parseCff }) => {
  const upm = info.unitsPerEm || 1000;
  const k = 1000 / upm;
  const asc = info.openTypeHheaAscender ?? info.ascender ?? Math.round(upm * 0.8);
  const desc = info.openTypeHheaDescender ?? info.descender ?? -Math.round(upm * 0.2);
  const family = info.familyName || 'Untitled'; const style = info.styleName || 'Regular';
  let p = await createFont({
    family, style, upm, cps: [], opentype, parseCff,
    metrics: { ascender: asc * k, descender: desc * k, lineGap: (info.openTypeHheaLineGap || 0) * k, xHeight: (info.xHeight || upm / 2) * k, capHeight: (info.capHeight || upm * 0.7) * k, winAscent: (info.openTypeOS2WinAscent ?? asc) * k, winDescent: (info.openTypeOS2WinDescent ?? -desc) * k },
  });
  // glyphs, in order; .notdef first (the new font's when the UFO has none)
  const idOf = new Map(order.map((n, i) => [n, glifs.has('.notdef') ? i : i + 1]));
  let mixed = 0;
  const made = order.map(n => {
    let g = glifs.get(n);
    // a font file holds an outline or parts, not both
    if (g.contours.length && g.components.length) { g = { ...g, contours: drawnOut(glifs, n), components: [] }; mixed++; }
    return {
      name: n, unicodes: g.unicodes, advance: Math.round(g.advance),
      contours: g.contours.map(c => c.map(pt => ({ ...pt, x: Math.round(pt.x), y: Math.round(pt.y) }))),
      components: g.components.filter(c => idOf.has(c.base)).map(c => ({ glyph: idOf.get(c.base), dx: Math.round(c.dx), dy: Math.round(c.dy), a: c.a, b: c.b, c: c.c, d: c.d, flags: 0x0004, match: null })),
      overlap: false, instructions: null, vars: null, edited: true, ...(g.vorg !== undefined && { vorg: g.vorg }),
    };
  });
  if (mixed) notes.push(`${mixed} glyph${mixed === 1 ? '' : 's'} with an outline and parts ${mixed === 1 ? 'is' : 'are'} one outline now.`);
  const glyphs = glifs.has('.notdef') ? made : [p.glyphs[0], ...made];
  // a code point belongs to the first glyph that has it
  const used = new Set();
  glyphs.forEach(g => { g.unicodes = g.unicodes.filter(cp => !used.has(cp) && used.add(cp)); });
  const raw = { ...p.raw }; LAYOUT.forEach(t => delete raw[t]);
  p = { ...p, glyphs, originalGlyphCount: glyphs.length, raw, rules: [], anchors: [] };
  p = renameFamily(p, family, style); await breath();

  // metrics, OS/2, names, post
  p = setVerticalMetrics(p, {
    ascender: asc, descender: desc, lineGap: info.openTypeHheaLineGap ?? 0,
    sTypoAscender: info.openTypeOS2TypoAscender ?? info.ascender ?? asc, sTypoDescender: info.openTypeOS2TypoDescender ?? info.descender ?? desc, sTypoLineGap: info.openTypeOS2TypoLineGap ?? 0,
    usWinAscent: info.openTypeOS2WinAscent ?? Math.max(0, asc), usWinDescent: info.openTypeOS2WinDescent ?? Math.max(0, -desc),
    sxHeight: info.xHeight ?? p.os2.sxHeight, sCapHeight: info.capHeight ?? p.os2.sCapHeight,
  });
  // what the font supports, from its characters unless the source says
  const cps = new Set(p.glyphs.flatMap(g => g.unicodes));
  const os2 = { ulUnicodeRange: unicodeRangeWords(cps), ulCodePageRange: codePageWords(cps) };
  if (info.openTypeOS2WeightClass) os2.usWeightClass = info.openTypeOS2WeightClass;
  if (info.openTypeOS2WidthClass) os2.usWidthClass = info.openTypeOS2WidthClass;
  if (vendorTag(info.openTypeOS2VendorID)) os2.achVendID = vendorTag(info.openTypeOS2VendorID);
  if (Array.isArray(info.openTypeOS2FamilyClass)) os2.sFamilyClass = ((info.openTypeOS2FamilyClass[0] & 255) << 8) | (info.openTypeOS2FamilyClass[1] & 255);
  if (Array.isArray(info.openTypeOS2Type)) os2.fsType = info.openTypeOS2Type.reduce((s, b) => s | (1 << b), 0);
  if (Array.isArray(info.openTypeOS2Panose) && info.openTypeOS2Panose.length === 10) os2.panose = info.openTypeOS2Panose;
  if (Array.isArray(info.openTypeOS2UnicodeRanges)) os2.ulUnicodeRange = wordsOf(info.openTypeOS2UnicodeRanges, 128);
  if (Array.isArray(info.openTypeOS2CodePageRanges)) os2.ulCodePageRange = wordsOf(info.openTypeOS2CodePageRanges, 64);
  if (Array.isArray(info.openTypeOS2Selection)) os2.fsSelection = (p.os2.fsSelection & ~(0x380)) | info.openTypeOS2Selection.reduce((s, b) => s | (1 << b), 0);
  SCRIPT_SIZES.forEach((k) => { const v = info[`openTypeOS2${k}`]; if (Number.isFinite(v)) os2[`y${k}`] = v; });
  if (Number.isFinite(info.openTypeOS2StrikeoutSize)) os2.yStrikeoutSize = info.openTypeOS2StrikeoutSize;
  if (Number.isFinite(info.openTypeOS2StrikeoutPosition)) os2.yStrikeoutPosition = info.openTypeOS2StrikeoutPosition;
  p = setOS2(p, os2);
  const STYLES = { regular: 'Regular', bold: 'Bold', italic: 'Italic', 'bold italic': 'Bold Italic' };
  const names = { 1: info.styleMapFamilyName, 2: STYLES[info.styleMapStyleName], 3: info.openTypeNameUniqueID, 16: info.openTypeNamePreferredFamilyName, 17: info.openTypeNamePreferredSubfamilyName, 0: info.copyright, 7: info.trademark, 9: info.openTypeNameDesigner, 12: info.openTypeNameDesignerURL, 8: info.openTypeNameManufacturer, 18: info.openTypeNameCompatibleFullName, 19: info.openTypeNameSampleText, 21: info.openTypeNameWWSFamilyName, 22: info.openTypeNameWWSSubfamilyName, 11: info.openTypeNameManufacturerURL, 13: info.openTypeNameLicense, 14: info.openTypeNameLicenseURL, 10: info.openTypeNameDescription };
  p = setNames(p, Object.fromEntries(Object.entries(names).filter(([, v]) => typeof v === 'string' && v)));
  if (info.postscriptFontName) p = setNames(p, { 6: info.postscriptFontName });
  const rev = (info.versionMajor ?? 1) + (info.versionMinor ?? 0) / 1000;
  p = setNames(setHead(p, { fontRevision: rev }), { 5: info.openTypeNameVersion || `Version ${rev.toFixed(3)}` });
  if (Array.isArray(info.openTypeNameRecords)) {
    const same = (a, b) => ['nameID', 'platformID', 'encodingID', 'languageID'].every(k => a[k] === b[k]);
    const own = info.openTypeNameRecords.filter(r => r && typeof r.string === 'string' && [r.nameID, r.platformID, r.encodingID, r.languageID].every(Number.isInteger)).map(({ string, nameID, platformID, encodingID, languageID }) => ({ platformID, encodingID, languageID, nameID, value: string }));
    p = { ...p, names: [...p.names.filter(r => !own.some(o => same(o, r))), ...own] };
  }
  const { openTypeHeadFlags: headFlags, openTypeHeadLowestRecPPEM: ppem } = info; const created = dateOf(info.openTypeHeadCreated);
  p = setHead(p, { ...(Number.isFinite(created) && { created }), ...(Array.isArray(headFlags) && { flags: headFlags.reduce((s, b) => (b >= 0 && b < 16 ? s | (1 << b) : s), 0) }), ...(Number.isFinite(ppem) && { lowestRecPPEM: ppem }) });
  const caret = { caretSlopeRise: info.openTypeHheaCaretSlopeRise, caretSlopeRun: info.openTypeHheaCaretSlopeRun, caretOffset: info.openTypeHheaCaretOffset };
  p = { ...p, hhea: { ...p.hhea, ...Object.fromEntries(Object.entries(caret).filter(([, v]) => Number.isFinite(v))) } };
  p = setPost(p, { italicAngle: info.italicAngle || 0, ...(typeof info.postscriptIsFixedPitch === 'boolean' ? { isFixedPitch: info.postscriptIsFixedPitch ? 1 : 0 } : {}), ...(Number.isFinite(info.postscriptUnderlinePosition) ? { underlinePosition: info.postscriptUnderlinePosition } : {}), ...(Number.isFinite(info.postscriptUnderlineThickness) ? { underlineThickness: info.postscriptUnderlineThickness } : {}) });

  return p;
};

/** The places where letters join, from anchors called entry and exit. A source without any leaves the project's as they are. */
export const joinsFromGlyphs = (p, glifs) => {
  const of = (name) => { const list = (glifs.get(name)?.anchors || []).filter(a => a.name === 'entry' || a.name === 'exit'); return list.length ? Object.fromEntries(list.map(a => [a.name, [Math.round(a.x), Math.round(a.y)]])) : undefined; };
  if (!p.glyphs.some(g => of(g.name))) return p;
  return { ...p, glyphs: p.glyphs.map((g) => { const curs = of(g.name); return curs || g.meta?.curs ? { ...g, meta: cleanMeta({ ...(g.meta || {}), curs }) || undefined } : g; }) };
};

/** Mark groups from named anchors: "top" on letters with "_top" on marks make one group. */
export const anchorsFromGlyphs = (order, glifs) => {
    // a ligature has top_1, top_2…, one for each letter: kept in `ligs`, with the last letter's as its place in the group
    const wanted = new Set(order.flatMap(n => (glifs.get(n)?.anchors || []).filter(a => a.name.startsWith('_')).map(a => a.name.slice(1)))); const ligs = new Map();
    const anchorsOf = (n) => {
      const list = glifs.get(n)?.anchors || []; const last = new Map(); const each = {};
      list.forEach((a) => { const m = /^([^_].*)_([1-9]\d?)$/.exec(a.name); if (!m || wanted.has(a.name) || !wanted.has(m[1]) || list.some(x => x.name === m[1])) return;
        const [, key, nth] = m; (each[key] ||= [])[nth - 1] = [Math.round(a.x), Math.round(a.y)]; if (!(last.get(key)?.at > +nth)) last.set(key, { at: +nth, a }); });
      if (!last.size) return list;
      Object.entries(each).forEach(([key, l]) => { if (l.length > 1) (ligs.get(key) || ligs.set(key, {}).get(key))[n] = Array.from(l, x => x || null); });
      return [...list, ...[...last].map(([name, { a }]) => ({ ...a, name }))];
    };
    const byName = new Map();
    order.forEach(n => anchorsOf(n).forEach(a => {
      const mark = a.name.startsWith('_'); const key = mark ? a.name.slice(1) : a.name;
      if (!key) return;
      const grp = byName.get(key) || byName.set(key, { marks: {}, bases: {}, baseIsMark: false }).get(key);
      (mark ? grp.marks : grp.bases)[n] = [Math.round(a.x), Math.round(a.y)];
    }));
    const isMark = (n) => glifs.get(n)?.anchors.some(a => a.name.startsWith('_'));
    let id = 0;
    return [...byName].filter(([, g]) => Object.keys(g.marks).length && Object.keys(g.bases).length).flatMap(([key, g]) => {
      const letters = Object.fromEntries(Object.entries(g.bases).filter(([n]) => !isMark(n)));
      const marksAsBases = Object.fromEntries(Object.entries(g.bases).filter(([n]) => isMark(n)));
      const out = [];
      if (Object.keys(letters).length) out.push({ id: `u${id++}`, name: key, kind: 'base', marks: g.marks, bases: letters, ...(ligs.has(key) && { ligs: ligs.get(key) }) });
      if (Object.keys(marksAsBases).length) out.push({ id: `u${id++}`, name: `${key} on marks`, kind: 'mark', marks: g.marks, bases: marksAsBases });
      return out;
    });
};
