# Research: a font tool for every writing system

Notes for making the Studio work for every script. Sources are listed at the end.

## Shaping models and what the font must supply

| Model | Scripts | Features, in order | The font must have |
|---|---|---|---|
| Default | Latin, Greek, Cyrillic, Armenian, Georgian, Ethiopic, Cherokee, Canadian syllabics | ccmp, locl, mark, mkmk, kern; liga, calt; smcp, c2sc, case, figures, frac, sups/subs, ordn, zero, ss01–20, cv01–99 | dotless i and j for stacked accents; locl forms (Turkish i, Romanian comma, Catalan l·l, Dutch IJ, Bulgarian and Serbian Cyrillic) |
| Arabic | Arabic, Syriac, N'Ko, Mandaic, Adlam, Mongolian | ccmp, isol, fina, medi, init, rlig, rclt, calt, liga; curs, kern, mark, mkmk | four forms of each dual-joining letter; lam-alef in rlig; kashida U+0640; ZWJ, ZWNJ, ◌ |
| Hebrew | Hebrew, Thaana, Samaritan | ccmp, kern, mark, mkmk | marks that stack (niqqud, cantillation); right to left |
| Indic | Devanagari, Bangla, Gurmukhi, Gujarati, Odia, Tamil, Telugu, Kannada, Malayalam (v2 tags dev2, bng2…) | locl, nukt, akhn, rphf, blwf, half, pstf, vatu, cjct; init, pres, abvs, blws, psts, haln, calt; kern, dist, abvm, blwm | reph, half forms, below and after forms, conjuncts; rules as consonant + virama pairs; ◌, ZWJ, ZWNJ |
| USE | Sinhala, Tibetan, Javanese, Balinese, Sundanese, Tai Tham and about 90 more | locl, ccmp, nukt, akhn, rphf, pref, rkrf, abvf, blwf, half, pstf, vatu, cjct; pres, abvs, blws, psts, haln; dist, abvm, blwm | subjoined letters (Tibetan has deep stacks), split vowels |
| Khmer, Myanmar | Khmer, Myanmar | pref, blwf, abvf, pstf; pres, blws, abvs, psts, clig; dist, blwm, abvm, mkmk | coeng subscripts (Khmer U+17D2), kinzi, medials (Myanmar) |
| Thai | Thai, Lao | ccmp, kern, mark, mkmk | tone marks lower over short letters, a descender-less yo ying and tho than for below vowels; up to 4 stacked levels |
| Hangul | Hangul | ccmp, ljmo, vjmo, tjmo | 11,172 syllables, usually built from positional jamo by a generator |
| CJK | Han, Kana, Bopomofo, Yi | locl (JAN, ZHS, ZHT, KOR), vert, vrt2, fwid, hwid, palt, vpal | ideographic em box (BASE ideo/idtp, for example −120 and 880 at 1000 units), vhea, vmtx |

## Proportions (1000 units)

- Latin: capitals about 700, x-height about 500, ascender 750 to 800, descender −200 to −250.
- Devanagari and Bangla: the headline (matra) near the Latin capital height, about 520 to 720. Reph and upper vowel signs sit about 300 above it, and conjunct stacks reach deep. The whole line is often more than 130% of the em.
- Arabic: alef height, joining line and meem depth are the key lines; the descent holds the yeh-barree and noon tails and the marks below.
- Thai: about three levels of marks above the capitals.
- CJK: the ideographic box from −120 to 880; typo metrics about 940 and −180.
- Google Fonts' rule: line gap 0, hhea equal to typo, ascender + descender about 130% of the em, win values covering every glyph.

## Features from glyph names (the Glyphs convention)

| Feature | Glyph names |
|---|---|
| liga | `f_i`, `f_f_l` (common ones); the rest go to dlig |
| rlig | `lam_alef-ar`, or the `.rlig` suffix |
| smcp, c2sc | `.sc`, `.smcp`, `.c2sc` |
| case | `.case` |
| onum, lnum, tnum, pnum | `.osf`, `.lf`, `.tf`, `.tosf` |
| frac, numr, dnom | `.numr`, `.dnom` |
| sups, subs, sinf | `.sups`, `.subs`, `.sinf`, `*superior`, `*inferior` |
| ss01–ss20, cv01–cv99 | `.ss01`, `.cv01` |
| locl | `.loclTRK`, `.loclSRB` |
| init, medi, fina, isol | `.init`, `.medi`, `.fina`, `.isol` |
| vert | `.vert` |
| Indic | `ka-deva`, half form `k-deva`, conjunct `k_ssa-deva`, `reph-deva` |

## Anchors

- Bases carry `top` and `bottom`; marks carry `_top` and `_bottom`. A mark with both stacks (mkmk). Ligatures use `top_1` and `top_2`.
- Ligature carets come from `caret_1` and `caret_2`. Cursive attachment uses `entry` and `exit`.
- Latin extras: `ogonek`, `horn`, `topright`, `center`.
- Indic: `top`, `bottom` and `nukta`, exported to abvm and blwm.
- Auto-placing: x at the middle (or the stem), y at the x-height or capital height for `top` and at 0 for `bottom`; the Indic `top` sits at the headline.

## Language data

- Unicode CLDR exemplar characters (base, auxiliary, punctuation, numbers) feed both Hyperglot and Google's glyph sets.
- The Studio bundles CLDR's sets for 296 languages, about 160 KB, built by `tools/build-languages.mjs`.

## What users miss in today's tools

1. **No language-first start.** Picking languages should give the glyph set, the coverage and the proportions.
2. **Vertical metrics are hard to follow.** A tool should show the line with the tallest real glyphs and work out win, typo and hhea itself.
3. **Complex-script shaping can't be seen until export.** A tool should test conjuncts, joining forms and mark stacking while you draw.
4. **Formats round-trip badly** (UFO, designspace, .glyphs).
5. **CJK and vertical writing are weak.** BASE, vhea and vmtx and the vert feature should be made for you.
6. **Large syllabaries** (Hangul, Ethiopic, Canadian syllabics) need generators, not 11,000 drawings.

## Sources

- Microsoft OpenType script development specs: https://learn.microsoft.com/en-us/typography/script-development/ (Arabic, Bengali, Thai, Khmer, Hangul, USE)
- OpenType baseline tags: https://learn.microsoft.com/en-us/typography/opentype/spec/baselinetags
- Glyphs handbook: automatic feature generation, anchors and masters: https://handbook.glyphsapp.com/
- Glyphs tutorials: Devanagari and vertical metrics: https://glyphsapp.com/learn
- Google Fonts guide, metrics: https://googlefonts.github.io/gf-guide/metrics.html
- Hyperglot: https://github.com/rosettatype/hyperglot
- Google glyphsets and gflanguages: https://github.com/googlefonts/glyphsets
- FontLab 8 release notes and tutorials: https://help.fontlab.com/fontlab/8/
