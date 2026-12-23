// UFO 3 (Unified Font Object): the source format Glyphs, FontForge, FontLab, RoboFont and
// fontmake read, so work can go on in them. A UFO is a folder of XML files; here it travels as
// a ZIP holding the .ufo folder.
//
// Written: fontinfo.plist (names, metrics, OS/2), glyphs (outlines, components, widths, code
// points, anchors for mark positions), kerning.plist, features.fea (the font's substitutions
// that can be written as feature code, and the project's own rules), lib.plist (glyph order, and the
// project's source data: guides, notes, masters…), and the font's own GSUB, GPOS and GDEF under
// data/, so a UFO made here comes back without loss.
// Read: all of that, from UFOs made anywhere.

import { readLayout } from './layoutMerge';
import { readCoverage } from './layout';
import { Reader } from './binary';
import { readFontAnchors } from './anchors';
import { readKerning, ALL_PAIRS } from './varLayout';
import { getName } from './tables/name';
import { reverseContour, transformContours } from './outline';
import { setSource, sourceOf, encodeSourceData, applySourceData } from './source';
import { projectToFea } from './fea';
import { setKerning } from './kerning';
import { unicodeRangeWords, codePageWords } from './unicodeRanges';
import { familyName, styleName, uniName } from './project';
import { renameGlyph, renameFamily, setNames, setVerticalMetrics, setOS2, setHead, setPost } from './edits';

// ---------------------------------------------------------------------------
// XML and property lists
// ---------------------------------------------------------------------------

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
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

const num = (v) => { const r = Math.round(v * 1000) / 1000; return Number.isInteger(r) ? String(r) : String(r); };
/** Guides as UFO guidelines: upright, level, or through a point at an angle. */
const guidelinesOf = (guides) => (guides || []).map(({ x, y, angle, name, label }) => {
  const has = [x, y].map(Number.isFinite); const title = name || label || undefined;
  if (has[0] && has[1]) return { x, y, angle: ((angle || 0) % 360 + 360) % 360, name: title };
  return has[0] ? { x, name: title } : has[1] ? { y, name: title } : null;
}).filter(Boolean);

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
      body.push(`      <point x="${num(pt.x)}" y="${num(pt.y)}" type="${type}"/>`);
    });
    body.push('    </contour>');
  });
  (g.components || []).forEach(c => {
    const base = p.glyphs[c.glyph]?.name;
    if (!base || p.glyphs[c.glyph].removed) return;
    const t = [['xScale', c.a ?? 1, 1], ['xyScale', c.b ?? 0, 0], ['yxScale', c.c ?? 0, 0], ['yScale', c.d ?? 1, 1], ['xOffset', c.dx || 0, 0], ['yOffset', c.dy || 0, 0]]
      .filter(([, v, d]) => v !== d).map(([k, v]) => ` ${k}="${num(v)}"`).join('');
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
          const pts = o.children.filter(x => x.name === 'point').map(x => ({ x: parseFloat(x.attrs.x) || 0, y: parseFloat(x.attrs.y) || 0, type: x.attrs.type || 'offcurve' }));
          if (pts.length === 1) { if (x0name(o)) out.anchors.push({ name: x0name(o), x: pts[0].x, y: pts[0].y }); return; }
          if (pts.length < 2) return;
          if (pts[0].type === 'move') { out.open = (out.open || 0) + 1; return; }
          const n = pts.length;
          const contour = pts.map((pt, i) => {
            if (pt.type !== 'offcurve') return { x: pt.x, y: pt.y, on: true };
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

/** The font's substitutions (GSUB lookup types 1–4 and chained contexts of format 3) as feature code. */
export const gsubToFea = (p) => {
  const bytes = p.raw.GSUB;
  if (!bytes) return { text: '', skipped: 0, systems: [] };
  const L = readLayout(bytes, 'GSUB');
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u16 = (q) => v.getUint16(q);
  const cov = (q) => readCoverage(bytes, q);
  const lookupFlag = (flag) => { const f = []; if (flag & 1) f.push('RightToLeft'); if (flag & 2) f.push('IgnoreBaseGlyphs'); if (flag & 4) f.push('IgnoreLigatures'); if (flag & 8) f.push('IgnoreMarks'); return f.length ? `  lookupflag ${f.join(' ')};\n` : ''; };

  // the rules of one subtable, or null when it can't be written
  const ruleLines = (type, st) => {
    let bad = false;
    const name = (gid) => { const n = feaGlyph(p.glyphs[gid]?.name || ''); if (!n) bad = true; return n; };
    const out = []; const fmt = u16(st);
    if (type === 1) {
      cov(st + u16(st + 2)).forEach((g, i) => { const to = fmt === 1 ? (g + v.getInt16(st + 4)) & 0xFFFF : u16(st + 6 + i * 2); out.push(`sub ${name(g)} by ${name(to)};`); });
    } else if (type === 2 || type === 3) {
      cov(st + u16(st + 2)).forEach((g, i) => {
        const seq = st + u16(st + 6 + i * 2); const n = u16(seq);
        const list = Array.from({ length: n }, (_, k) => name(u16(seq + 2 + k * 2)));
        if (!list.length) { bad = true; return; }
        out.push(type === 2 ? `sub ${name(g)} by ${list.join(' ')};` : `sub ${name(g)} from [${list.join(' ')}];`);
      });
    } else if (type === 4) {
      cov(st + u16(st + 2)).forEach((g, i) => {
        const set = st + u16(st + 6 + i * 2);
        for (let k = 0, n = u16(set); k < n; k++) {
          const lig = set + u16(set + 2 + k * 2); const cc = u16(lig + 2);
          const parts = [name(g), ...Array.from({ length: cc - 1 }, (_, j) => name(u16(lig + 4 + j * 2)))];
          out.push(`sub ${parts.join(' ')} by ${name(u16(lig))};`);
        }
      });
    } else if (type === 6 && fmt === 3) {
      let q = st + 2;
      const read = () => { const n = u16(q); const list = Array.from({ length: n }, (_, k) => cov(st + u16(q + 2 + k * 2))); q += 2 + n * 2; return list; };
      const back = read().reverse(); const input = read(); const ahead = read();
      const recs = Array.from({ length: u16(q) }, (_, k) => ({ at: u16(q + 2 + k * 4), lookup: u16(q + 4 + k * 4) }));
      const cls = (gids) => (gids.length ? feaClass(gids.map(name)) : (bad = true, ''));
      if (recs.some(r => !writable(r.lookup))) return null;
      const inputs = input.map((gids, k) => `${cls(gids)}'${recs.filter(r => r.at === k).map(r => ` lookup L${r.lookup}`).join('')}`);
      // no result at all: this place is left as it is, and later rules don't get to it
      out.push(`${recs.length ? '' : 'ignore '}sub ${[...back.map(cls), ...inputs, ...ahead.map(cls)].join(' ')};`);
      recs.forEach(r => deps.get(cur).add(r.lookup));
    } else return null;
    return bad ? null : out;
  };
  const cache = new Map(); const deps = new Map(); let cur = -1;
  const linesOf = (li) => {
    if (cache.has(li)) return cache.get(li);
    cache.set(li, null); // a lookup that calls itself is not written
    const look = L.lookups[li];
    let lines = [];
    // mark attachment classes and mark filtering sets have no place in plain feature code here
    if (look.flag & 0xFF10) lines = null;
    const saved = cur; cur = li; deps.set(li, new Set());
    for (const st of lines ? look.subtables : []) { const r = ruleLines(look.type, st); if (r === null) { lines = null; break; } lines.push(...r); }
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
    blocks.push(`lookup L${li} {\n${lookupFlag(L.lookups[li].flag)}${lines.map(l => `  ${l}\n`).join('')}} L${li};\n`);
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
  const feats = [...byTag].map(([tag, uses]) => `feature ${tag} {\n${uses.map(u => `  script ${u.script};\n  language ${u.lang}${u.lang === 'dflt' ? '' : ' exclude_dflt'};\n${u.list.map(li => `    lookup L${li};\n`).join('')}`).join('')}} ${tag};\n`);
  const systems = [...new Set(L.scripts.flatMap(s => ['dflt', ...[...s.langs.keys()].map(l => l.trim())].map(l => `languagesystem ${s.tag} ${l};`)))]
    .sort((a, b) => (a.startsWith('languagesystem DFLT') ? 0 : 1) - (b.startsWith('languagesystem DFLT') ? 0 : 1));
  return { text: [systems.join('\n'), '', ...blocks, ...feats].join('\n'), skipped, systems };
};

/** The project's own substitution rules as feature code (applied after the font's); kerning is in kerning.plist. */
const rulesToFea = (p) => {
  const rules = (p.rules || []).filter(r => r.kind !== 'kern');
  return rules.length ? `# added in GlyphScopeX\n${projectToFea({ ...p, rules, design: { ...sourceOf(p), groups: {}, kerning: {} } })}` : '';
};

/** `sub … by …;` rules inside feature blocks of feature code (the simple ones), as project rules. */
export const feaToRules = (text) => {
  const rules = [];
  const src = text.replace(/#[^\n]*/g, '');
  const featRe = /feature\s+(\w{4})\s*\{([\s\S]*?)\}\s*\1\s*;/g;
  let m;
  while ((m = featRe.exec(src))) {
    const tag = m[1];
    m[2].replace(/(?:sub|substitute)\s+([^;]*?)\s+by\s+([^;]+?)\s*;/g, (_, a, b) => {
      if (/['[\]@]/.test(a) || /[[\]@]/.test(b)) return '';
      const input = a.trim().split(/\s+/).map(x => x.replace(/^\\/, ''));
      const output = b.trim().split(/\s+/).map(x => x.replace(/^\\/, ''));
      if (output.length === 1) rules.push({ kind: 'sub', feature: tag, input, output: output[0] });
      return '';
    });
  }
  return rules;
};

// ---------------------------------------------------------------------------
// The whole font
// ---------------------------------------------------------------------------

const FS_BITS = [1, 2, 3, 8, 9];
// the font's own layout tables, kept under data/ for a UFO that comes back here unchanged
const LAYOUT = ['GSUB', 'GPOS', 'GDEF', 'kern'];
// and those of vertical text, with the baselines, and the font's languages
const OTHERS = ['vhea', 'vmtx', 'BASE', 'meta'];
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

/** Anchors for every glyph: the font's own mark positions and the project's groups. */
const anchorsByGlyph = (p) => {
  const out = new Map();
  const put = (gid, a) => { if (gid === undefined || gid < 0) return; (out.get(gid) || out.set(gid, []).get(gid)).push(a); };
  readFontAnchors(p.raw.GPOS).forEach(s => {
    const key = (cls) => `L${s.lookup}${s.sub ? `s${s.sub}` : ''}c${cls}`;
    s.marks.forEach(({ cls, at }, g) => put(g, { name: `_${key(cls)}`, x: at[0], y: at[1] }));
    s.bases.forEach((list, g) => list.forEach((at, cls) => { if (at) put(g, { name: key(cls), x: at[0], y: at[1] }); }));
  });
  const gidOf = new Map(); p.glyphs.forEach((g, i) => { if (!gidOf.has(g.name)) gidOf.set(g.name, i); });
  (p.anchors || []).forEach(c => {
    const nm = (c.name || 'anchor').replace(/[^A-Za-z0-9_.-]+/g, '_');
    Object.entries(c.marks || {}).forEach(([n, at]) => put(gidOf.get(n), { name: `_${nm}`, x: at[0], y: at[1] }));
    Object.entries(c.bases || {}).forEach(([n, at]) => put(gidOf.get(n), { name: nm, x: at[0], y: at[1] }));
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

/**
 * A project as UFO 3 files.
 * @returns {{ folder: string, files: { path: string, data: string|Uint8Array }[], notes: string[] }}
 */
export const projectToUfo = (project) => {
  const { project: p, renamed } = usableNames(project);
  const base = `${familyName(p)}-${styleName(p)}`.replace(/[^A-Za-z0-9 _.-]+/g, '').replace(/\s+/g, '');
  const folder = `${base && base !== '-' ? base : 'font'}.ufo`;
  const files = []; const notes = [];
  const add = (path, data) => files.push({ path: `${folder}/${path}`, data });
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
  p.glyphs.forEach((g, i) => {
    if (g.removed || seen.has(g.name)) return;
    seen.add(g.name);
    const file = glyphFileName(g.name, taken);
    contents[g.name] = file; order.push(g.name);
    add(`glyphs/${file}`, writeGlif(p, i, anchors.get(i) || [], heights?.[i]));
  });
  add('glyphs/contents.plist', writePlist(contents));
  add('layercontents.plist', writePlist([['public.default', 'glyphs']]));
  const { kerning, groups, truncated } = kerningFiles(p, seen);
  if (truncated) notes.push(`The font has more than ${ALL_PAIRS.toLocaleString('en-GB')} kerning pairs: kerning.plist holds the first of them.`);
  if (Object.keys(kerning).length) add('kerning.plist', writePlist(kerning));
  if (Object.keys(groups).length) add('groups.plist', writePlist(groups));
  // features
  const gsub = gsubToFea(p);
  const own = rulesToFea(p);
  const fea = [`# Feature code written by GlyphScopeX for ${familyName(p)} ${styleName(p)}.`, gsub.systems?.length ? '' : 'languagesystem DFLT dflt;\nlanguagesystem latn dflt;\nlanguagesystem bng2 dflt;\nlanguagesystem beng dflt;\n', gsub.text, own].join('\n');
  add('features.fea', fea);
  if (gsub.skipped) notes.push(`${gsub.skipped} substitution lookup${gsub.skipped === 1 ? '' : 's'} could not be written as feature code; they stay in the font's own tables under data/.`);
  const made = (p.rules || []).filter(r => ['cycle', 'edge', 'fit'].includes(r.kind)).length;
  if (made) notes.push(`${made} rule${made === 1 ? '' : 's'} from the Design page (forms in turn, at the start or end of a word, or fitted) can't be written as feature code: other apps won't see ${made === 1 ? 'it' : 'them'}.`);
  if (p.raw.GPOS) notes.push('Kerning is in kerning.plist and mark positions are anchors in the glyphs; the font\'s own GPOS is kept under data/.');
  // the font's own layout tables, for a UFO that comes back here
  [...LAYOUT, ...OTHERS].forEach(t => { if (p.raw[t]) add(`data/com.glyphscopex/${t}.bin`, p.raw[t].slice()); });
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
    ...(hidden.length ? { 'public.skipExportGlyphs': hidden } : {}),
    // the tables under data/ count deleted glyphs too: their places are kept as empty names
    'com.glyphscopex.slots': p.glyphs.map((g) => { if (g.removed || slots.has(g.name)) return ''; slots.add(g.name); return g.name; }),
    ...(p.cmapOptions?.symbol ? { 'com.glyphscopex.symbolFont': true } : {}),
    'com.glyphscopex.featuresHash': textHash(fea),
    'com.glyphscopex.kerningHash': kerningHash(kerning, groups),
    'com.glyphscopex.anchorsHash': anchorsHash(p.glyphs.map((g, i) => [g.name, g.removed ? [] : anchors.get(i) || []])),
    'com.glyphscopex.source': JSON.stringify(encodeSourceData(p)),
    'com.glyphscopex.rules': JSON.stringify(p.rules || []),
    'com.glyphscopex.anchors': JSON.stringify(p.anchors || []),
  }));
  return { folder, files, notes };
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
  const dec = new TextDecoder();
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
  // the default layer
  const layers = plist('layercontents.plist');
  const layerDir = (Array.isArray(layers) && layers.find(l => l[0] === 'public.default')?.[1]) || 'glyphs';
  const contents = plist(`${layerDir}/contents.plist`) || {};
  const glifs = new Map();
  let since = Date.now(); const all = Object.entries(contents);
  for (const [i, [name, file]] of all.entries()) {
    const t = text(`${layerDir}/${file}`);
    if (t) { try { glifs.set(name, readGlif(t)); } catch { notes.push(`${name} could not be read.`); } }
    if (Date.now() - since > 40) { onProgress?.((i + 1) / all.length); await new Promise((ok) => { setTimeout(ok, 0); }); since = Date.now(); }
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
  const sameGlyphs = listed && (!slots || order.length === slots.length);

  let p = await partsToProject({ info, order, glifs, notes }, { createFont, opentype, parseCff });
  if (gone.size) p = { ...p, glyphs: p.glyphs.map(g => (gone.has(g.name) ? { ...g, removed: true } : g)) };
  const open = [...glifs.values()].reduce((s, g) => s + (g.open || 0), 0);
  if (open) notes.push(`${open} open path${open === 1 ? '' : 's'} (strokes or guides) left out.`);
  // guides, notes, masters and the rest of the source data of a UFO made here
  try { if (lib['com.glyphscopex.source']) p = applySourceData(p, JSON.parse(lib['com.glyphscopex.source'])); } catch { notes.push('The guides and notes of this UFO could not be read.'); }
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
    // the gradients of a UFO made here are in its source data: a layer that is still there keeps its own
    p = { ...p, glyphs: p.glyphs.map(g => (Array.isArray(clayers[g.name]) ? { ...g, meta: { ...(g.meta || {}), colorLayers: clayers[g.name].filter(l => Array.isArray(l)).map(([glyph, ci], i) => {
      const color = ci < n ? ci : -1; const had = g.meta?.colorLayers?.[i];
      return { glyph, color, ...(had?.paint !== undefined && had.glyph === glyph && had.color === color && { paint: had.paint }) };
    }) } } : g)) };
  }

  if (sameGlyphs) {
    OTHERS.forEach(t => { const b = read(`data/com.glyphscopex/${t}.bin`); if (b) p.raw[t] = b.slice(); });
    const uvs = read('data/com.glyphscopex/uvs.bin'); if (uvs) p = { ...p, cmapOptions: { ...p.cmapOptions, uvs: uvs.slice() } };
  }
  // heights changed in another app, or written there, win over the kept ones
  const heights = heightsOf(p);
  p = { ...p, glyphs: p.glyphs.map((g, i) => { const h = glifs.get(g.name)?.height; return h && Math.round(h) !== (heights ? heights[i] : p.upm) ? { ...g, meta: { ...(g.meta || {}), vadvance: Math.round(h) } } : g; }) };
  if (lib['com.glyphscopex.symbolFont'] === true) p = { ...p, cmapOptions: { ...p.cmapOptions, symbol: true } };

  // layout: the tables a GlyphScopeX UFO carries, while its feature code is as written
  const fea = text('features.fea') || '';
  const ours = lib['com.glyphscopex.featuresHash'] && lib['com.glyphscopex.featuresHash'] === textHash(fea);
  const gidByName = new Map(p.glyphs.map((g, i) => [g.name, i]));
  const kerning = plist('kerning.plist') || {};
  const groups = plist('groups.plist') || {};
  // kerning or anchors changed in another app win over the tables kept from here
  const was = (key, now) => !lib[key] || lib[key] === now;
  const samePlaces = ours && sameGlyphs && was('com.glyphscopex.kerningHash', kerningHash(kerning, groups)) && was('com.glyphscopex.anchorsHash', anchorsHash([...glifs].map(([n, g]) => [n, g.anchors])));
  if (ours && sameGlyphs) {
    LAYOUT.forEach(t => { const b = read(`data/com.glyphscopex/${t}.bin`); if (b && (samePlaces || (t !== 'GPOS' && t !== 'kern'))) p.raw[t] = b.slice(); });
    try { p.rules = JSON.parse(lib['com.glyphscopex.rules'] || '[]'); } catch { p.rules = []; }
    try { p.anchors = JSON.parse(lib['com.glyphscopex.anchors'] || '[]'); } catch { p.anchors = []; }
    if (!samePlaces) p.rules = p.rules.filter(r => r.kind !== 'kern');
    // in older UFOs a kerning rule was added to the font's own pair
    if (!slots) p.rules = p.rules.map(r => (r.kind === 'kern' && r.adds === undefined ? { ...r, adds: true } : r));
  } else {
    // simple substitutions from the feature code, kerning and anchors as the project's own
    const rules = feaToRules(fea).filter(r => [...r.input, r.output].every(n => gidByName.has(n)));
    if (fea.trim() && /\b(?:sub|substitute|pos|position)\b/.test(fea)) {
      const all = (fea.match(/\b(?:sub|substitute)\b/g) || []).length;
      const left = all - rules.length;
      if (left > 0) notes.push(`${left} rule${left === 1 ? '' : 's'} in features.fea ${left === 1 ? 'is' : 'are'} beyond the simple “sub … by …;” kind and ${left === 1 ? 'was' : 'were'} left out.`);
    }
    p.rules = rules;
  }
  if (!samePlaces) {
    const { kernAdds, ...design } = sourceOf(p); // eslint-disable-line no-unused-vars
    const found = kerningFrom(kerning, groups, gidByName);
    if (Object.keys(found.kerning).length || Object.keys(found.groups).length || p.design) p = setKerning(setSource({ ...p, design }, { groups: found.groups }), found.kerning);
    p.anchors = anchorsFromGlyphs(order, glifs);
    if (ours && sameGlyphs && (read('data/com.glyphscopex/GPOS.bin') || read('data/com.glyphscopex/kern.bin'))) notes.push('Kerning or anchors were changed in another app: those are used, and the font’s own GPOS and kern tables were left out.');
  }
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
  p = renameFamily(p, family, style);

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
  if (info.openTypeOS2VendorID) os2.achVendID = String(info.openTypeOS2VendorID).slice(0, 4).padEnd(4, ' ');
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

/** Mark groups from named anchors: "top" on letters with "_top" on marks make one group. */
export const anchorsFromGlyphs = (order, glifs) => {
    const byName = new Map();
    order.forEach(n => (glifs.get(n)?.anchors || []).forEach(a => {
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
      if (Object.keys(letters).length) out.push({ id: `u${id++}`, name: key, kind: 'base', marks: g.marks, bases: letters });
      if (Object.keys(marksAsBases).length) out.push({ id: `u${id++}`, name: `${key} on marks`, kind: 'mark', marks: g.marks, bases: marksAsBases });
      return out;
    });
};
