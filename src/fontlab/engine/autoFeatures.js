// Features made from glyph names (FontLab and Glyphs "automatic features"): a.ss01 → ss01,
// a.sc → smcp, f_i → liga, one.onum → onum and so on. Only rules the font doesn't already have.

import { readLayout } from './layoutMerge';
import { readCoverage } from './layout';
import { isConsonant, scriptOf, scriptOfName, SCRIPT_BY_ID } from './scripts';

/** Suffix → feature. */
const SUFFIX = {
  sc: 'smcp', smcp: 'smcp', c2sc: 'c2sc', salt: 'salt', alt: 'salt', swsh: 'swsh', swash: 'swsh',
  onum: 'onum', osf: 'onum', lnum: 'lnum', lf: 'lnum', tnum: 'tnum', tf: 'tnum', pnum: 'pnum',
  sups: 'sups', sup: 'sups', superior: 'sups', subs: 'subs', inferior: 'sinf', sinf: 'sinf',
  numr: 'numr', numerator: 'numr', dnom: 'dnom', denominator: 'dnom', case: 'case', titl: 'titl',
  zero: 'zero', hist: 'hist', ornm: 'ornm', locl: null,
  // joining scripts (Arabic, Syriac, N'Ko, Mongolian…), vertical CJK, Indic forms
  init: 'init', medi: 'medi', fina: 'fina', isol: 'isol', vert: 'vert', vrt2: 'vert',
  half: 'half', haln: 'haln', blwf: 'blwf', abvs: 'abvs', blws: 'blws', pstf: 'pstf', pref: 'pref', rphf: 'rphf', nukt: 'nukt',
  hwid: 'hwid', fwid: 'fwid', pwid: 'pwid', halt: 'halt', jp78: 'jp78', jp83: 'jp83', trad: 'trad', smpl: 'smpl', ruby: 'ruby',
};
/** Forms a letter takes together with a sign typed beside it: whether the letter comes first (ক + ্ → ক.half) or the sign (্ + র → র.blwf). */
const WITH_SIGN = { half: true, haln: true, rphf: true, nukt: true, blwf: false, pstf: false, pref: false };
const featureFor = (suffix) => {
  if (/^ss(0[1-9]|1\d|20)$/.test(suffix)) return suffix;
  if (/^cv\d\d$/.test(suffix)) return suffix;
  if (/^locl[A-Z]{3}$/.test(suffix)) return 'locl';
  return SUFFIX[suffix] ?? null;
};
export const AUTO_FEATURE_LABELS = {
  smcp: 'Small capitals', c2sc: 'Capitals to small capitals', salt: 'Stylistic alternates', swsh: 'Swashes',
  onum: 'Old-style figures', lnum: 'Lining figures', tnum: 'Tabular figures', pnum: 'Proportional figures',
  sups: 'Superscript', subs: 'Subscript', sinf: 'Scientific inferiors', numr: 'Numerators', dnom: 'Denominators',
  case: 'Case-sensitive forms', titl: 'Titling', zero: 'Slashed zero', hist: 'Historical forms', ornm: 'Ornaments',
  liga: 'Ligatures', dlig: 'Optional ligatures', rlig: 'Required ligatures', locl: 'Local forms',
  init: 'Initial forms', medi: 'Medial forms', fina: 'Final forms', isol: 'Isolated forms', vert: 'Vertical forms',
  half: 'Half forms', haln: 'Halant forms', blwf: 'Below-base forms', abvs: 'Above-base substitutions', blws: 'Below-base substitutions',
  pstf: 'Post-base forms', pref: 'Pre-base forms', rphf: 'Reph', nukt: 'Nukta forms', hwid: 'Half widths', fwid: 'Full widths',
  pwid: 'Proportional widths', halt: 'Alternate half widths', jp78: 'JIS78 forms', jp83: 'JIS83 forms', trad: 'Traditional forms', smpl: 'Simplified forms', ruby: 'Ruby forms',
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
// a name of letters of any script: Glyphs-style lam-ar, alef-ar; uni0915; or a character name
const PART = /^(?:[A-Za-z][A-Za-z0-9]*(?:-[a-z]{2,4})?|uni[0-9A-F]{4,6}|u[0-9A-F]{5,6})$/;
// ligatures most fonts turn on by default; others go in optional ligatures (dlig)
const COMMON_LIGA = new Set(['ff', 'fi', 'fl', 'ffi', 'ffl', 'fj', 'ffj', 'ft', 'fft', 'fb', 'ffb', 'fh', 'ffh', 'fk', 'ffk']);

/**
 * Rules the glyph names suggest and the font doesn't have yet.
 * @returns {{ rules: object[], byFeature: Record<string, number> }}
 */
export const autoFeatureRules = (p) => {
  const names = new Set(p.glyphs.filter(g => !g.removed).map(g => g.name));
  const have = ownSubs(p);
  const taken = new Set((p.rules || []).filter(r => r.kind === 'sub' || r.kind === 'alt').map(r => `${r.feature}${r.lang || ''}|${r.input.join(' ')}`));
  const rules = [];
  // glyphs that several others become already, and conjuncts, which have rules of their own
  const joined = new Set([...(p.rules || []).filter(r => r.kind === 'sub' && r.input.length > 1).map(r => r.output), ...[...have].filter(x => x.split('|')[1].includes(' ')).map(x => x.split('|')[2]), ...p.glyphs.filter(g => g.meta?.conjunct).map(g => g.name)]);
  const charOf = new Map(p.glyphs.flatMap(g => (g.removed || !g.unicodes.length ? [] : [[g.name, g.unicodes[0]]])));
  const nameOf = new Map(p.glyphs.flatMap(g => (g.removed ? [] : g.unicodes.map(cp => [cp, g.name]))));
  /** The virama (or the dot below) of the script a letter is written in, as the font calls it; none when it has no such sign. */
  const signOf = (feature, base) => {
    const virama = SCRIPT_BY_ID[charOf.has(base) ? scriptOf(charOf.get(base)) : scriptOfName(base)]?.virama;
    return virama && nameOf.get(feature === 'nukt' ? virama - 0x11 : virama); // (the Indic blocks are laid out alike)
  };
  const add = (feature, input, output, lang) => {
    const key = `${feature}${lang || ''}|${input.join(' ')}`;
    if (have.has(`${feature}|${input.join(' ')}|${output}`) || taken.has(key)) return;
    taken.add(key);
    rules.push({ kind: 'sub', feature, input, output, ...(lang && { lang }) });
  };
  [...names].sort().forEach((n) => {
    if (n.startsWith('.') || n === '.notdef') return;
    // suffixed: base.suffix (the last suffix decides; base may have its own suffixes, like a.sc.ss01)
    const dot = n.lastIndexOf('.');
    if (dot > 0) {
      const base = n.slice(0, dot); const feature = featureFor(n.slice(dot + 1));
      if (feature in WITH_SIGN) { // without the sign in the rule it would stay in the text, beside the new form
        const sign = names.has(base) && signOf(feature, base);
        if (sign) add(feature, WITH_SIGN[feature] ? [base, sign] : [sign, base], n);
      } else if (feature && names.has(base)) add(feature, [base], n, feature === 'locl' ? n.slice(-3) : undefined);
      return;
    }
    // ligatures: f_i, f_f_i (Latin letters only; Bangla conjuncts have their own rules)
    if (n.includes('_') && !joined.has(n)) {
      const parts = n.split('_'); const chars = parts.map(x => charOf.get(x)); const known = chars.every(cp => cp !== undefined);
      const scripts = chars.map(cp => (cp === undefined ? null : scriptOf(cp)));
      // two consonants side by side are two letters: a conjunct is typed with the virama between them
      if (chars.some((cp, i) => i && SCRIPT_BY_ID[scripts[i]]?.virama && scripts[i - 1] === scripts[i] && isConsonant(scripts[i], cp) && isConsonant(scripts[i], chars[i - 1]))) return;
      if (parts.length >= 2 && parts.every(x => names.has(x)) && known && scripts.every(s => s === 'Latn')) add(COMMON_LIGA.has(String.fromCodePoint(...chars)) ? 'liga' : 'dlig', parts, n);
      else if (parts.length >= 2 && parts.every(x => names.has(x) && LATIN.test(x))) add(COMMON_LIGA.has(parts.join('')) ? 'liga' : 'dlig', parts, n);
      // lam_alef-ar and other non-Latin pairs: required in joining scripts, else optional
      else if (parts.length >= 2 && parts.every(x => names.has(x) && PART.test(x))) add(/-(ar|syr|nko|mong)$/.test(n) || /^lam/.test(n) || (known && scripts.every(s => SCRIPT_BY_ID[s]?.model === 'arabic')) ? 'rlig' : 'dlig', parts, n);
    }
  });
  const byFeature = {};
  rules.forEach(r => { byFeature[r.feature] = (byFeature[r.feature] || 0) + 1; });
  return { rules, byFeature };
};
