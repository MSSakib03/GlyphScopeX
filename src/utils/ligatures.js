// Reverse map of the GSUB table: for glyphs without a Unicode value (ligatures,
// conjuncts, half forms, alternates…) find the character sequence that produces them.

import { mainCode } from './codepoints';

const coverageGlyphs = (cov) => {
  if (!cov) return [];
  if (cov.format === 1) return cov.glyphs || [];
  const out = [];
  (cov.ranges || []).forEach(r => { for (let g = r.start; g <= r.end; g++) out.push(g); });
  return out;
};

/** lookup index → feature tags that use it */
const lookupFeatures = (gsub) => {
  const map = new Map();
  (gsub.features || []).forEach(f => {
    (f.feature?.lookupListIndexes || []).forEach(li => {
      if (!map.has(li)) map.set(li, new Set());
      map.get(li).add(f.tag);
    });
  });
  // Lookups called from a contextual lookup (types 5 and 6, as calt uses them) belong to its features too
  const nested = (node, out, depth = 0) => {
    if (!node || typeof node !== 'object' || depth > 8) return out;
    if (Array.isArray(node)) { node.forEach(n => nested(n, out, depth + 1)); return out; }
    if (Number.isInteger(node.lookupListIndex)) out.push(node.lookupListIndex);
    Object.entries(node).forEach(([k, v]) => { if (k !== 'coverage' && typeof v === 'object') nested(v, out, depth + 1); });
    return out;
  };
  const calls = new Map();
  (gsub.lookups || []).forEach((lookup, li) => {
    (lookup?.subtables || []).forEach((raw) => {
      const type = lookup.lookupType === 7 ? raw?.lookupType : lookup.lookupType;
      if (type !== 5 && type !== 6) return;
      const targets = nested(lookup.lookupType === 7 ? raw.extension : raw, []);
      if (targets.length) calls.set(li, [...(calls.get(li) || []), ...targets]);
    });
  });
  for (let pass = 0, changed = true; changed && pass < 4; pass++) {
    changed = false;
    calls.forEach((targets, li) => {
      const tags = map.get(li);
      if (!tags) return;
      targets.forEach((t) => {
        if (!map.has(t)) map.set(t, new Set());
        const set = map.get(t);
        tags.forEach((tag) => { if (!set.has(tag)) { set.add(tag); changed = true; } });
      });
    });
  }
  return map;
};

export const SOURCE_KINDS = {
  ligature: 'Ligature',
  variant: 'Variant',
  alternate: 'Alternate',
  part: 'Part of',
};

/**
 * Returns Map<glyphIndex, { seq, kind, feature }> for glyphs that have no cmap entry but
 * are reachable from characters through GSUB substitutions.
 */
export const buildGlyphSources = (font) => {
  if (!font || !kept.has(font)) { const made = findSources(font); if (!font) return made; kept.set(font, made); }
  return kept.get(font);
};
const kept = new WeakMap(); // (a font that was read does not change)
const findSources = (font) => {
  const result = new Map();
  const gsub = font?.tables?.gsub;
  if (!gsub?.lookups?.length) return result;

  // Strings for glyphs reachable from cmap
  const known = new Map();
  for (let i = 0; i < font.glyphs.length; i++) {
    const g = font.glyphs.get(i);
    const cp = i === 0 ? undefined : mainCode(g, font);
    if (cp !== undefined) known.set(i, String.fromCodePoint(cp));
  }

  const features = lookupFeatures(gsub);
  const featureOf = (li) => {
    const tags = features.get(li);
    return tags ? [...tags].join(', ') : '';
  };

  const set = (glyph, seq, kind, feature) => {
    if (known.has(glyph) || glyph >= font.glyphs.length || !seq) return false;
    known.set(glyph, seq);
    result.set(glyph, { seq, kind, feature });
    return true;
  };

  // Lookups can feed each other (e.g. half form → conjunct), so repeat until stable
  for (let pass = 0; pass < 10; pass++) {
    let changed = false;
    gsub.lookups.forEach((lookup, li) => {
      const feature = featureOf(li);
      (lookup.subtables || []).forEach(raw => {
        const type = lookup.lookupType === 7 ? raw.lookupType : lookup.lookupType;
        const st = lookup.lookupType === 7 ? raw.extension : raw;
        if (!st) return;
        const cov = coverageGlyphs(st.coverage);

        if (type === 1) {
          cov.forEach((g, i) => {
            if (!known.has(g)) return;
            const out = st.substFormat === 1 ? (g + st.deltaGlyphId) & 0xFFFF : st.substitute?.[i];
            if (out !== undefined && set(out, known.get(g), 'variant', feature)) changed = true;
          });
        } else if (type === 2) {
          cov.forEach((g, i) => {
            if (!known.has(g)) return;
            (st.sequences?.[i] || []).forEach(out => { if (set(out, known.get(g), 'part', feature)) changed = true; });
          });
        } else if (type === 3) {
          cov.forEach((g, i) => {
            if (!known.has(g)) return;
            (st.alternateSets?.[i] || []).forEach(out => { if (set(out, known.get(g), 'alternate', feature)) changed = true; });
          });
        } else if (type === 4) {
          cov.forEach((first, i) => {
            if (!known.has(first)) return;
            (st.ligatureSets?.[i] || []).forEach(lig => {
              if (known.has(lig.ligGlyph)) return;
              const comps = lig.components || [];
              if (!comps.every(c => known.has(c))) return;
              const seq = known.get(first) + comps.map(c => known.get(c)).join('');
              if (set(lig.ligGlyph, seq, 'ligature', feature)) changed = true;
            });
          });
        }
      });
    });
    if (!changed) break;
  }
  return result;
};
