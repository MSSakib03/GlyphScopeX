// The joining forms an opened font puts in by its own rules. Arial's first ب is uniFE91, and only its GSUB says so: the name
// tells nothing. A font made here names its forms (uni0628.init), and there the name is what counts.

import { readLayout } from './layoutMerge';
import { readCoverage } from './layout';
import { perFont } from './perFont';
import { SCRIPT_BY_ID } from './scripts';

const FORMS = ['init', 'medi', 'fina'];
const NOTHING = { forms: new Map(), from: new Map(), ligatures: new Set(), local: new Map() };
/** The swaps of one lookup: glyph → glyph, and for a letter taken apart (ب into its bowl and its dot) the first of its pieces. */
const swapsOf = (bytes, v, look) => {
  const u16 = (q) => v.getUint16(q); const out = new Map(); if (look?.type !== 1 && look?.type !== 2) return out;
  look.subtables.forEach((st) => readCoverage(bytes, st + u16(st + 2)).forEach((g, i) => {
    if (out.has(g)) return; if (look.type === 1) { out.set(g, u16(st) === 1 ? (g + v.getInt16(st + 4)) & 0xFFFF : u16(st + 6 + i * 2)); return; }
    const seq = st + u16(st + 6 + i * 2); if (u16(seq)) out.set(g, u16(seq + 2));
  }));
  return out;
};
const read = (bytes) => {
  const L = readLayout(bytes, 'GSUB'); const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength); const kept = new Map(); const swaps = (i) => { if (!kept.has(i)) kept.set(i, swapsOf(bytes, v, L.lookups[i])); return kept.get(i); };
  const forms = new Map(); const from = new Map();
  // one script after the other, each as its usual language has it: their letters are not the same
  L.scripts.forEach((s) => {
    const sys = s.dflt || [...s.langs.values()][0]; if (!sys) return; const use = [...new Set([...(sys.required !== 0xFFFF ? [sys.required] : []), ...sys.features])].map(i => L.features[i]).filter(Boolean);
    const steps = (tag) => [...new Set(use.filter(f => f.tag === tag).flatMap(f => f.lookups))].sort((a, b) => a - b).map(swaps); const first = [...steps('ccmp'), ...steps('locl')]; const run = (g, list) => list.reduce((x, m) => m.get(x) ?? x, g);
    FORMS.forEach((form) => {
      const list = steps(form); if (!list.length) return; const starts = new Set(list.flatMap(m => [...m.keys()])); first.forEach(m => m.forEach((to, g) => { if (starts.has(run(to, first))) starts.add(g); }));
      starts.forEach((g) => { const key = `${form}|${g}`; const to = run(run(g, first), list); if (forms.has(key) || to === g) return; forms.set(key, to); if (!from.has(to)) from.set(to, []); from.get(to).push({ form, letter: g }); });
    });
  });
  // what a language changes by itself: script|language → the letters
  const local = new Map(); L.scripts.forEach(s => s.langs.forEach((sys, lang) => { const use = sys.features.map(i => L.features[i]).filter(f => f?.tag === 'locl'); local.set(`${s.tag.trim()}|${lang.trim()}`, new Set(use.flatMap(f => f.lookups).flatMap(i => [...swaps(i)].filter(([g, to]) => to !== g).map(([g]) => g)))); }));
  const ligatures = new Set(); const u16 = (q) => v.getUint16(q);
  L.lookups.forEach((look) => { if (look.type === 4) look.subtables.forEach(st => readCoverage(bytes, st + u16(st + 2)).forEach((g, i) => { const set = st + u16(st + 6 + i * 2); for (let k = 0; k < u16(set); k++) { const lig = set + u16(set + 2 + k * 2); ligatures.add([g, ...Array.from({ length: u16(lig + 2) - 1 }, (_, j) => u16(lig + 4 + j * 2))].join(' ')); } })); });
  return { forms, from, ligatures, local, scripts: new Set(L.scripts.map(s => s.tag.trim())) };
};
const tables = new WeakMap();
/** What the font's own GSUB says, read once: `forms` "init|glyph" → glyph, `from` form → the letters it stands for, `ligatures` "glyph glyph". */
const ownOf = (p) => {
  const bytes = p.raw?.GSUB; if (!bytes) return NOTHING;
  if (!tables.has(bytes)) { let own = NOTHING; try { own = read(bytes); } catch { /* damaged rules say nothing */ } tables.set(bytes, own); }
  return tables.get(bytes);
};

/** Where a form that is made here as a copy of its letter stands, and how wide it is, in parts of the letter's width: [x, width]. The others stand as the letter does. */
export const COPY_PLACES = { half: [0, 0.7], below: [-0.8, 0] };
const byName = perFont((p) => { const m = new Map(); p.glyphs.forEach((g, i) => { if (!g.removed && !m.has(g.name)) m.set(g.name, i); }); return m; });
const ruled = new WeakMap(); // rules → "init|letter" → the name of the form a rule of the project puts there
const byRule = (rules, form, name) => {
  if (!ruled.has(rules)) { const m = new Map(); rules.forEach((r) => { if (r.kind !== 'sub' || r.lang || !FORMS.includes(r.feature) || r.input.length !== 1 || r.outputs?.length > 1) return; const k = `${r.feature}|${r.input[0]}`; if (!m.has(k)) m.set(k, r.output); }); ruled.set(rules, m); }
  return ruled.get(rules).get(`${form}|${name}`);
};
/** The glyph that stands for a letter as its `form` ('init', 'medi', 'fina'): what the font's own rules put there, else a rule of the project, else the one named for it. */
export const formOf = (p, gid, form) => {
  const own = ownOf(p).forms.get(`${form}|${gid}`); if (own !== undefined && p.glyphs[own] && !p.glyphs[own].removed) return own;
  const { name } = p.glyphs[gid] || {}; const at = byName(p); return (p.rules && at.get(byRule(p.rules, form, name))) ?? at.get(`${name}.${form}`);
};
/** The letters a glyph is a joining form of by the font's own rules: [{ form, letter }]. */
export const formsFrom = (p, gid) => (p.glyphs[gid]?.removed ? [] : (ownOf(p).from.get(gid) || []).filter(x => p.glyphs[x.letter] && !p.glyphs[x.letter].removed));
/** Whether the font's own rules already put a shape of these languages (OpenType tags) for a letter of this script: they come first, and a rule of the project for it would never be met. */
export const ownLocal = (p, gid, script, langs) => { const own = ownOf(p); if (!own.local.size) return false; const tag = SCRIPT_BY_ID[script]?.ot?.find(x => own.scripts.has(x)); return !!tag && langs.every(l => own.local.get(`${tag}|${l}`)?.has(gid)); };
/** Whether the font's own rules make one glyph of these. */
export const ownLigature = (p, gids) => ownOf(p).ligatures.has(gids.join(' '));
