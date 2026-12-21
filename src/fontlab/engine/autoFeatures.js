// Features made from glyph names (FontLab and Glyphs "automatic features"): a.ss01 → ss01,
// a.sc → smcp, f_i → liga, one.onum → onum and so on. Only rules the font doesn't already have.

import { readLayout } from './layoutMerge';
import { readCoverage } from './layout';

/** Suffix → feature. */
const SUFFIX = {
  sc: 'smcp', smcp: 'smcp', c2sc: 'c2sc', salt: 'salt', alt: 'salt', swsh: 'swsh', swash: 'swsh',
  onum: 'onum', osf: 'onum', lnum: 'lnum', lf: 'lnum', tnum: 'tnum', tf: 'tnum', pnum: 'pnum',
  sups: 'sups', sup: 'sups', superior: 'sups', subs: 'subs', inferior: 'sinf', sinf: 'sinf',
  numr: 'numr', numerator: 'numr', dnom: 'dnom', denominator: 'dnom', case: 'case', titl: 'titl',
  zero: 'zero', hist: 'hist', ornm: 'ornm', locl: null,
};
const featureFor = (suffix) => {
  if (/^ss(0[1-9]|1\d|20)$/.test(suffix)) return suffix;
  if (/^cv\d\d$/.test(suffix)) return suffix;
  return SUFFIX[suffix] ?? null;
};
export const AUTO_FEATURE_LABELS = {
  smcp: 'Small capitals', c2sc: 'Capitals to small capitals', salt: 'Stylistic alternates', swsh: 'Swashes',
  onum: 'Old-style figures', lnum: 'Lining figures', tnum: 'Tabular figures', pnum: 'Proportional figures',
  sups: 'Superscript', subs: 'Subscript', sinf: 'Scientific inferiors', numr: 'Numerators', dnom: 'Denominators',
  case: 'Case-sensitive forms', titl: 'Titling', zero: 'Slashed zero', hist: 'Historical forms', ornm: 'Ornaments',
  liga: 'Ligatures', dlig: 'Optional ligatures',
};

/** What the font's own GSUB already does: Set of "feature|input names|output". */
const ownSubs = (p) => {
  const out = new Set();
  const bytes = p.raw.GSUB;
  if (!bytes) return out;
  const L = readLayout(bytes, 'GSUB');
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u16 = (q) => v.getUint16(q);
  const name = (g) => p.glyphs[g]?.name;
  L.features.forEach((f) => f.lookups.forEach((li) => {
    const look = L.lookups[li];
    if (!look) return;
    look.subtables.forEach((st) => {
      const fmt = u16(st); const cov = readCoverage(bytes, st + u16(st + 2));
      if (look.type === 1) cov.forEach((g, i) => out.add(`${f.tag}|${name(g)}|${name(fmt === 1 ? (g + v.getInt16(st + 4)) & 0xFFFF : u16(st + 6 + i * 2))}`));
      if (look.type === 3) cov.forEach((g, i) => { const seq = st + u16(st + 6 + i * 2); for (let k = 0; k < u16(seq); k++) out.add(`${f.tag}|${name(g)}|${name(u16(seq + 2 + k * 2))}`); });
      if (look.type === 4) cov.forEach((g, i) => {
        const set = st + u16(st + 6 + i * 2);
        for (let k = 0; k < u16(set); k++) { const lig = set + u16(set + 2 + k * 2); const cc = u16(lig + 2); out.add(`${f.tag}|${[name(g), ...Array.from({ length: cc - 1 }, (_, j) => name(u16(lig + 4 + j * 2)))].join(' ')}|${name(u16(lig))}`); }
      });
    });
  }));
  return out;
};

const LATIN = /^[A-Za-z]+$/;
// ligatures most fonts turn on by default; others go in optional ligatures (dlig)
const COMMON_LIGA = new Set(['ff', 'fi', 'fl', 'ffi', 'ffl', 'fj', 'ffj', 'ft', 'fft', 'fb', 'ffb', 'fh', 'ffh', 'fk', 'ffk']);

/**
 * Rules the glyph names suggest and the font doesn't have yet.
 * @returns {{ rules: object[], byFeature: Record<string, number> }}
 */
export const autoFeatureRules = (p) => {
  const names = new Set(p.glyphs.filter(g => !g.removed).map(g => g.name));
  const have = ownSubs(p);
  (p.rules || []).forEach(r => { if (r.kind === 'sub') have.add(`${r.feature}|${r.input.join(' ')}|${r.output}`); });
  const taken = new Set((p.rules || []).filter(r => r.kind === 'sub' || r.kind === 'alt').map(r => `${r.feature}|${r.input.join(' ')}`));
  const rules = [];
  const add = (feature, input, output) => {
    const key = `${feature}|${input.join(' ')}`;
    if (have.has(`${key}|${output}`) || taken.has(key)) return;
    taken.add(key);
    rules.push({ kind: 'sub', feature, input, output });
  };
  [...names].sort().forEach((n) => {
    if (n.startsWith('.') || n === '.notdef') return;
    // suffixed: base.suffix (the last suffix decides; base may have its own suffixes, like a.sc.ss01)
    const dot = n.lastIndexOf('.');
    if (dot > 0) {
      const base = n.slice(0, dot); const feature = featureFor(n.slice(dot + 1));
      if (feature && names.has(base)) add(feature, [base], n);
      return;
    }
    // ligatures: f_i, f_f_i (Latin letters only; Bangla conjuncts have their own rules)
    if (n.includes('_')) {
      const parts = n.split('_');
      if (parts.length >= 2 && parts.every(x => names.has(x) && LATIN.test(x))) add(COMMON_LIGA.has(parts.join('')) ? 'liga' : 'dlig', parts, n);
    }
  });
  const byFeature = {};
  rules.forEach(r => { byFeature[r.feature] = (byFeature[r.feature] || 0) + 1; });
  return { rules, byFeature };
};
