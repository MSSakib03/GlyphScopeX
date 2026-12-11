// Reverse map of the GSUB table: for glyphs without a Unicode value (ligatures,
// conjuncts, half forms, alternates…) find the character sequence that produces them.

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
  const result = new Map();
  const gsub = font?.tables?.gsub;
  if (!gsub?.lookups?.length) return result;

  // Strings for glyphs reachable from cmap
  const known = new Map();
  for (let i = 0; i < font.glyphs.length; i++) {
    const g = font.glyphs.get(i);
    const cps = g.unicodes?.length ? g.unicodes : (g.unicode !== undefined ? [g.unicode] : []);
    if (cps.length) known.set(i, String.fromCodePoint(cps[0]));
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

/** Code points of a sequence as "U+0995 U+09CD U+09B7". */
export const seqToCodes = (seq) => Array.from(seq).map(c => `U+${c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}`).join(' ');
