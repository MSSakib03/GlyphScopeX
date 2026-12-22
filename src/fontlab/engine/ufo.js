// UFO 3 (Unified Font Object): the source format Glyphs, FontForge, FontLab, RoboFont and
// fontmake read, so work can go on in them. A UFO is a folder of XML files; here it travels as
// a ZIP holding the .ufo folder.
//
// Written: fontinfo.plist (names, metrics, OS/2), glyphs (outlines, components, widths, code
// points, anchors for mark positions), kerning.plist, features.fea (the font's substitutions
// that can be written as feature code, and the project's own rules), lib.plist (glyph order),
// and the font's own GSUB, GPOS and GDEF under data/, so a UFO made here comes back without loss.
// Read: all of that, from UFOs made anywhere.

import { readLayout } from './layoutMerge';
import { readCoverage } from './layout';
import { readFontAnchors } from './anchors';
import { readKerning } from './varLayout';
import { getName } from './tables/name';
import { reverseContour } from './outline';
import { setSource } from './source';
import { familyName, styleName, uniName } from './project';
import { renameGlyph, renameFamily, setNames, setVerticalMetrics, setOS2, setHead, setPost } from './edits';

// ---------------------------------------------------------------------------
// XML and property lists
// ---------------------------------------------------------------------------

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const unesc = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, e) => {
  const k = e.toLowerCase();
  if (k === 'amp') return '&'; if (k === 'lt') return '<'; if (k === 'gt') return '>'; if (k === 'quot') return '"'; if (k === 'apos') return '\'';
  return String.fromCodePoint(k.startsWith('#x') ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10));
});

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
    m[4].replace(/([\w:.-]+)\s*=\s*("([^"]*)"|'([^']*)')/g, (_, k, __, a, b) => { attrs[k] = unesc(a ?? b); return ''; });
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

/** A .glif file for one glyph. `anchors`: [{ name, x, y }]. */
export const writeGlif = (p, gid, anchors = []) => {
  const g = p.glyphs[gid];
  const lines = [`<?xml version="1.0" encoding="UTF-8"?>`, `<glyph name="${esc(g.name)}" format="2">`, `  <advance width="${Math.round(g.advance)}"/>`];
  g.unicodes.forEach(cp => lines.push(`  <unicode hex="${cp.toString(16).toUpperCase().padStart(4, '0')}"/>`));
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
    if (!base) return;
    const t = [['xScale', c.a ?? 1, 1], ['xyScale', c.b ?? 0, 0], ['yxScale', c.c ?? 0, 0], ['yScale', c.d ?? 1, 1], ['xOffset', c.dx || 0, 0], ['yOffset', c.dy || 0, 0]]
      .filter(([, v, d]) => v !== d).map(([k, v]) => ` ${k}="${num(v)}"`).join('');
    body.push(`    <component base="${esc(base)}"${t}/>`);
  });
  if (body.length) lines.push('  <outline>', ...body, '  </outline>');
  lines.push('</glyph>', '');
  return lines.join('\n');
};

/**
 * Read a .glif file. Contours come turned to the TrueType direction.
 * @returns {{ name, advance, unicodes: number[], contours, components: { base, a, b, c, d, dx, dy }[], anchors: { name, x, y }[] }}
 */
export const readGlif = (text) => {
  const root = readXml(text);
  const g = root.children.find(c => c.name === 'glyph');
  if (!g) throw new Error('Not a glyph file.');
  const out = { name: g.attrs.name, advance: 0, unicodes: [], contours: [], components: [], anchors: [] };
  g.children.forEach(el => {
    if (el.name === 'advance') out.advance = parseFloat(el.attrs.width || '0') || 0;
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
      out.push(`sub ${[...back.map(cls), ...inputs, ...ahead.map(cls)].join(' ')};`);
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

/** The project's own substitution rules as feature code (applied after the font's). */
const rulesToFea = (p) => {
  const subs = (p.rules || []).filter(r => r.kind === 'sub' || r.kind === 'alt');
  if (!subs.length) return '';
  const byFeature = new Map();
  subs.forEach(r => {
    const input = r.input.map(feaGlyph);
    const outs = (r.kind === 'alt' ? r.alternates : r.outputs?.length ? r.outputs : [r.output]).map(feaGlyph);
    if (input.some(x => !x) || !outs.length || outs.some(x => !x)) return;
    (byFeature.get(r.feature) || byFeature.set(r.feature, []).get(r.feature)).push(r.kind === 'alt' ? `sub ${input[0]} from [${outs.join(' ')}];` : `sub ${input.join(' ')} by ${outs.join(' ')};`);
  });
  return [...byFeature].map(([tag, lines]) => `feature ${tag} {\n  # added in GlyphScopeX\n${lines.map(l => `  ${l}\n`).join('')}} ${tag};\n`).join('\n');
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
const textHash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(16); };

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
    openTypeHheaAscender: p.hhea.ascender, openTypeHheaDescender: p.hhea.descender, openTypeHheaLineGap: p.hhea.lineGap,
    openTypeOS2TypoAscender: os2.sTypoAscender, openTypeOS2TypoDescender: os2.sTypoDescender, openTypeOS2TypoLineGap: os2.sTypoLineGap,
    openTypeOS2WinAscent: os2.usWinAscent, openTypeOS2WinDescent: os2.usWinDescent,
    openTypeOS2WeightClass: os2.usWeightClass, openTypeOS2WidthClass: os2.usWidthClass,
    openTypeOS2VendorID: (os2.achVendID || '').trim() || undefined, openTypeOS2Type: fsBits,
    openTypeOS2Selection: [7, 8, 9].filter(b => os2.fsSelection & (1 << b)),
    openTypeOS2Panose: os2.panose, openTypeOS2UnicodeRanges: bitsOf(os2.ulUnicodeRange, 128), openTypeOS2CodePageRanges: bitsOf(os2.ulCodePageRange, 64),
    openTypeOS2StrikeoutSize: os2.yStrikeoutSize, openTypeOS2StrikeoutPosition: os2.yStrikeoutPosition,
    openTypeNameDesigner: n(9), openTypeNameDesignerURL: n(12), openTypeNameManufacturer: n(8), openTypeNameManufacturerURL: n(11),
    openTypeNameLicense: n(13), openTypeNameLicenseURL: n(14), openTypeNameDescription: n(10), openTypeNameVersion: n(5), openTypeNameUniqueID: n(3),
    openTypeNamePreferredFamilyName: n(16), openTypeNamePreferredSubfamilyName: n(17),
    styleMapFamilyName: n(1), styleMapStyleName: ({ Regular: 'regular', Bold: 'bold', Italic: 'italic', 'Bold Italic': 'bold italic' })[n(2)] || undefined,
    postscriptFontName: n(6), postscriptUnderlinePosition: p.post.underlinePosition, postscriptUnderlineThickness: p.post.underlineThickness,
    postscriptIsFixedPitch: !!p.post.isFixedPitch,
  }));
  // glyphs
  const taken = new Set(); const contents = {}; const order = [];
  const anchors = anchorsByGlyph(p);
  const seen = new Set();
  p.glyphs.forEach((g, i) => {
    if (g.removed || seen.has(g.name)) return;
    seen.add(g.name);
    const file = glyphFileName(g.name, taken);
    contents[g.name] = file; order.push(g.name);
    add(`glyphs/${file}`, writeGlif(p, i, anchors.get(i) || []));
  });
  add('glyphs/contents.plist', writePlist(contents));
  add('layercontents.plist', writePlist([['public.default', 'glyphs']]));
  // kerning: the font's pairs and the project's
  const kerning = {};
  readKerning(p).forEach((val, key) => { const [l, r] = key.split(' '); if (seen.has(l) && seen.has(r)) (kerning[l] ||= {})[r] = val; });
  (p.rules || []).filter(r => r.kind === 'kern' && r.input.length === 2).forEach(r => { const [l, rt] = r.input; (kerning[l] ||= {})[rt] = ((kerning[l] || {})[rt] || 0) + Math.round(r.value); });
  if (Object.keys(kerning).length) add('kerning.plist', writePlist(kerning));
  // features
  const gsub = gsubToFea(p);
  const own = rulesToFea(p);
  const fea = [`# Feature code written by GlyphScopeX for ${familyName(p)} ${styleName(p)}.`, gsub.systems?.length ? '' : 'languagesystem DFLT dflt;\nlanguagesystem latn dflt;\nlanguagesystem bng2 dflt;\nlanguagesystem beng dflt;\n', gsub.text, own].join('\n');
  add('features.fea', fea);
  if (gsub.skipped) notes.push(`${gsub.skipped} substitution lookup${gsub.skipped === 1 ? '' : 's'} could not be written as feature code; they stay in the font's own tables under data/.`);
  if (p.raw.GPOS) notes.push('Kerning is in kerning.plist and mark positions are anchors in the glyphs; the font\'s own GPOS is kept under data/.');
  // the font's own layout tables, for a UFO that comes back here
  LAYOUT.forEach(t => { if (p.raw[t]) add(`data/com.glyphscopex/${t}.bin`, p.raw[t].slice()); });
  if (p.raw.fvar) notes.push('A UFO holds one style: this one has the variable font\'s default style only.');
  // colour layers as ufo2ft reads them (fontmake builds COLR/CPAL from these)
  const colorLib = {};
  const pals = p.design?.palettes || [];
  const layered = p.glyphs.filter(g => !g.removed && g.meta?.colorLayers?.length);
  if (pals.length && layered.length) {
    colorLib['com.github.googlei18n.ufo2ft.colorPalettes'] = pals.map(pl => pl.map(c => [1, 3, 5, 7].map(i => +(parseInt(c.slice(i, i + 2), 16) / 255).toFixed(4))));
    colorLib['com.github.googlei18n.ufo2ft.colorLayers'] = Object.fromEntries(layered.map(g => [g.name, g.meta.colorLayers.map(l => [l.glyph, l.color >= 0 ? l.color : 0xFFFF])]));
  }
  add('lib.plist', writePlist({
    ...colorLib,
    'public.glyphOrder': order,
    'com.glyphscopex.featuresHash': textHash(fea),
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
 * @param {{ createFont: Function, opentype: object, parseCff?: Function }} deps
 * @returns {Promise<{ project, notes: string[] }>}
 */
export const ufoToProject = async (files, { createFont, opentype, parseCff }) => {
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
  Object.entries(contents).forEach(([name, file]) => { const t = text(`${layerDir}/${file}`); if (t) { try { glifs.set(name, readGlif(t)); } catch { notes.push(`${name} could not be read.`); } } });
  if (!glifs.size) throw new Error('This UFO has no glyphs.');
  let order = Array.isArray(lib['public.glyphOrder']) ? lib['public.glyphOrder'].filter(n => glifs.has(n)) : [];
  order = [...order, ...[...glifs.keys()].filter(n => !order.includes(n))];
  order = ['.notdef', ...order.filter(n => n !== '.notdef')].filter(n => n !== '.notdef' || glifs.has('.notdef'));

  let p = await partsToProject({ info, order, glifs }, { createFont, opentype, parseCff });
  // colour layers written by ufo2ft-aware editors
  const pals = lib['com.github.googlei18n.ufo2ft.colorPalettes']; const clayers = lib['com.github.googlei18n.ufo2ft.colorLayers'];
  if (Array.isArray(pals) && pals.length && clayers && typeof clayers === 'object') {
    const h = (x) => Math.round(Math.max(0, Math.min(1, +x || 0)) * 255).toString(16).padStart(2, '0').toUpperCase();
    p = setSource(p, { palettes: pals.map(pl => pl.map(c => `#${h(c[0])}${h(c[1])}${h(c[2])}${h(c[3] ?? 1)}`)) });
    const n = pals[0].length;
    p = { ...p, glyphs: p.glyphs.map(g => (Array.isArray(clayers[g.name]) ? { ...g, meta: { ...(g.meta || {}), colorLayers: clayers[g.name].filter(l => Array.isArray(l)).map(([glyph, ci]) => ({ glyph, color: ci < n ? ci : -1 })) } } : g)) };
  }

  // layout: the tables a GlyphScopeX UFO carries, while its feature code is as written
  const fea = text('features.fea') || '';
  const ours = lib['com.glyphscopex.featuresHash'] && lib['com.glyphscopex.featuresHash'] === textHash(fea);
  const gidByName = new Map(p.glyphs.map((g, i) => [g.name, i]));
  const sameGlyphs = ours && order.length && JSON.stringify(order) === JSON.stringify(lib['public.glyphOrder']);
  if (ours && sameGlyphs) {
    LAYOUT.forEach(t => { const b = read(`data/com.glyphscopex/${t}.bin`); if (b) p.raw[t] = b.slice(); });
    try { p.rules = JSON.parse(lib['com.glyphscopex.rules'] || '[]'); } catch { p.rules = []; }
    try { p.anchors = JSON.parse(lib['com.glyphscopex.anchors'] || '[]'); } catch { p.anchors = []; }
  } else {
    // simple substitutions from the feature code, kerning and anchors as the project's own
    const rules = feaToRules(fea).filter(r => [...r.input, r.output].every(n => gidByName.has(n)));
    if (fea.trim() && /\b(?:sub|substitute|pos|position)\b/.test(fea)) {
      const all = (fea.match(/\b(?:sub|substitute)\b/g) || []).length;
      if (all > rules.length) notes.push(`${all - rules.length} rules in features.fea are beyond the simple “sub … by …;” kind and were left out.`);
    }
    const kerning = plist('kerning.plist') || {};
    const groups = plist('groups.plist') || {};
    const members = (n) => (groups[n] ? groups[n] : [n]);
    let pairs = 0;
    Object.entries(kerning).forEach(([l, rights]) => Object.entries(rights || {}).forEach(([r, val]) => {
      members(l).forEach(a => members(r).forEach(b => { if (gidByName.has(a) && gidByName.has(b) && val && pairs < 50000) { rules.push({ kind: 'kern', feature: 'kern', input: [a, b], value: val }); pairs++; } }));
    }));
    p.rules = rules;
    p.anchors = anchorsFromGlyphs(order, glifs);
  }
  return { project: p, notes };
};

/**
 * The font itself from glyphs and UFO-style font info (shared by the UFO, .glyphs and
 * .designspace readers): glyphs in order, metrics, OS/2, names, post.
 * @param {{ info: object, order: string[], glifs: Map<string, { unicodes, advance, contours, components, anchors }> }} parts
 */
export const partsToProject = async ({ info, order, glifs }, { createFont, opentype, parseCff }) => {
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
  const made = order.map(n => {
    const g = glifs.get(n);
    return {
      name: n, unicodes: g.unicodes, advance: Math.round(g.advance),
      contours: g.contours.map(c => c.map(pt => ({ ...pt, x: Math.round(pt.x), y: Math.round(pt.y) }))),
      components: g.components.filter(c => idOf.has(c.base)).map(c => ({ glyph: idOf.get(c.base), dx: Math.round(c.dx), dy: Math.round(c.dy), a: c.a, b: c.b, c: c.c, d: c.d, flags: 0x0004, match: null })),
      overlap: false, instructions: null, vars: null, edited: true, lsbDelta: 0,
    };
  });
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
  const os2 = {};
  if (info.openTypeOS2WeightClass) os2.usWeightClass = info.openTypeOS2WeightClass;
  if (info.openTypeOS2WidthClass) os2.usWidthClass = info.openTypeOS2WidthClass;
  if (info.openTypeOS2VendorID) os2.achVendID = String(info.openTypeOS2VendorID).slice(0, 4).padEnd(4, ' ');
  if (Array.isArray(info.openTypeOS2Type)) os2.fsType = info.openTypeOS2Type.reduce((s, b) => s | (1 << b), 0);
  if (Array.isArray(info.openTypeOS2Panose) && info.openTypeOS2Panose.length === 10) os2.panose = info.openTypeOS2Panose;
  if (Array.isArray(info.openTypeOS2UnicodeRanges)) os2.ulUnicodeRange = wordsOf(info.openTypeOS2UnicodeRanges, 128);
  if (Array.isArray(info.openTypeOS2CodePageRanges)) os2.ulCodePageRange = wordsOf(info.openTypeOS2CodePageRanges, 64);
  if (Array.isArray(info.openTypeOS2Selection)) os2.fsSelection = (p.os2.fsSelection & ~(0x380)) | info.openTypeOS2Selection.reduce((s, b) => s | (1 << b), 0);
  if (Number.isFinite(info.openTypeOS2StrikeoutSize)) os2.yStrikeoutSize = info.openTypeOS2StrikeoutSize;
  if (Number.isFinite(info.openTypeOS2StrikeoutPosition)) os2.yStrikeoutPosition = info.openTypeOS2StrikeoutPosition;
  p = setOS2(p, os2);
  const names = { 0: info.copyright, 7: info.trademark, 9: info.openTypeNameDesigner, 12: info.openTypeNameDesignerURL, 8: info.openTypeNameManufacturer, 11: info.openTypeNameManufacturerURL, 13: info.openTypeNameLicense, 14: info.openTypeNameLicenseURL, 10: info.openTypeNameDescription };
  p = setNames(p, Object.fromEntries(Object.entries(names).filter(([, v]) => typeof v === 'string' && v)));
  if (info.postscriptFontName) p = setNames(p, { 6: info.postscriptFontName });
  const rev = (info.versionMajor ?? 1) + (info.versionMinor ?? 0) / 1000;
  p = setNames(setHead(p, { fontRevision: rev }), { 5: info.openTypeNameVersion || `Version ${rev.toFixed(3)}` });
  p = setPost(p, { italicAngle: info.italicAngle || 0, ...(Number.isFinite(info.postscriptUnderlinePosition) ? { underlinePosition: info.postscriptUnderlinePosition } : {}), ...(Number.isFinite(info.postscriptUnderlineThickness) ? { underlineThickness: info.postscriptUnderlineThickness } : {}) });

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
