# Users and wishes — what font makers struggle with and ask for

Research for the GlyphScopeX redesign. Audience: Bangla (Bengali) and Latin type makers, many of them beginners, some on phones. Everything is offline and runs in the browser.

**How this was gathered:** web searches and page reads on TypeDrawers, the Glyphs forum and learn pages, the FontLab help, the FontForge docs, the Google Fonts guide, Font Bakery docs, W3C and r12a Bengali notes, the Microsoft Bengali OpenType spec, app store listings, review and roundup sites, and news coverage of Bangla foundries. All text is paraphrased.

**What the search could not reach:** Reddit threads did not come up in any search (the search tool returned TypeDrawers and DaFont posts for the same questions), so Reddit opinion is covered only indirectly. GitHub issue trackers for FontForge, Fontra and Glyphr Studio could not be sorted by votes; issue themes below come from third-party snapshots (ecosyste.ms) and project blogs. No page specific to Omicronlab or Ekushey came up. The "how often" ratings are a judgement from how many separate threads and sources raised each item. They are not counts.

Legend: **(?)** = uncertain or single-source; ★★★ = raised in many places, ★★ = several, ★ = a few.

---

## 1. Pain points for beginners making their first font

A first-time maker typically gets stuck at these steps, in this order:

### 1.1 Setting up (metrics, UPM, font info)
- **Not knowing the vertical lines.** New users ask how to set cap height, x-height, ascender and descender, and a Glyphs forum thread asks for a beginner tutorial on exactly this ([Glyphs forum: more tutorials](https://forum.glyphsapp.com/t/more-tutorials-please/902); [globally adjust baseline/x-height](https://forum.glyphsapp.com/t/globally-adjust-baseline-cap-and-x-height-new-user/15078)).
- **Missing or misplaced guides.** Metric lines show up in tutorials but not in the user's own file. Glyphs on the baseline end up below it. Deleting standard metrics breaks export ([metrics line doesn't show](https://forum.glyphsapp.com/t/metrics-line-doesnt-show-up/22938)).
- **Overshoot confusion.** Beginners measure x-height on round letters, forget overshoot, or get its sign wrong. Glyphs and FontLab both explain these rules. FontLab gives a typical range of a few to about 20 units ([Glyphs Mini font info](https://glyphsapp.com/learn/font-info-settings-in-glyphs-mini); [FontLab: setting letter heights](https://help.fontlab.com/fontlab/8/tutorials/calfonts/3.%20Fitting%20and%20Spacing/03a%20Setting%20Your%20Letter%20Heights/); [FontForge tutorial](https://fontforge.org/docs/tutorial/editexample3.html)).
- **Order of work.** Advice is to draw a few key glyphs first and set metrics from them, not to fix numbers up front ([TypeDrawers: metrics](https://typedrawers.com/discussion/comment/43009)).
- **Vertical metrics for line spacing.** These are badly understood. The Google Fonts guide says not to let the editor compute them automatically, to aim for about 120–130% of UPM, to use the same values across a family and to turn on Use_Typo_Metrics. It also warns that its Latin rules may not fit complex scripts ([GF guide: metrics](https://googlefonts.github.io/gf-guide/metrics.html)). For Bangla, reph and stacked conjuncts push glyphs above and below the Latin limits, so clipping is common **(?)**.

### 1.2 Drawing curves
- Placing Bézier handles is the classic stumbling block. Common advice: put points at extremes and keep handles horizontal or vertical. Beginners also struggle with path direction and overlaps **(?)**.
- Free tools are criticised. FontForge's UI is called dated and hard for newcomers. One reviewer found Glyphr Studio lacking essential vector controls ([TypeDrawers: best free editor](https://typedrawers.com/discussion/comment/69716); [Monotype: intro to type design software](https://www.monotype.com/resources/introduction-software-type-design)).
- Keeping stems the same width, serifs consistent and heights aligned across glyphs is hard without tools for it ([FontForge tutorial ch. 5](https://fontforge.org/docs/tutorial/editexample3.html)).
- Professional editors have a learning curve too. One forum user felt completely lost in Glyphs. Another needed about two years to get comfortable with it. FontLab 6's UI was called messy ([TypeDrawers: FontLab 6 intervention](https://typedrawers.com/discussion/comment/22056); [Glyphs vs RoboFont](https://typedrawers.com/discussion/comment/26297/)).

### 1.3 Spacing
- **Kerning before spacing** is called the most common beginner mistake. Changing spacing later can throw away the kerning ([TypeDrawers: first font critique](https://typedrawers.com/discussion/3710/finished-the-first-draft-of-my-first-ever-font-require-critique); [Kerning for beginners](https://typedrawers.com/discussion/comment/22033)).
- Beginners can't yet *see* spacing problems. Suggested test: put the glyph between control letters such as `nnnXnnn` and `oooXooo` ([TypeDrawers: what's wrong with my kerning](https://typedrawers.com/discussion/comment/36622)).
- One rule of thumb: more than about 1000 kerning pairs points to a spacing problem (same thread).

### 1.4 Kerning
- Beginners don't know about kerning classes or groups and kern pair by pair. They also don't know which pairs matter **(?)**.
- People ask for auto-kerning repeatedly. Answers point to plugins (Kern On), FontCreator's built-in tool and research projects ([TypeDrawers: auto kerning tools](https://typedrawers.com/discussion/comment/37461); [DaFont forum: spacing and kerning problems](https://www.dafont.com/forum/read/379113/spacing-and-kerning-problems)).

### 1.5 OpenType features
- Writing feature code (FEA) is a hurdle. Glyphr Studio's first GitHub request was ligatures, and small caps, superscripts and ordinals are still open requests ([Glyphr blog v1.13](https://www.glyphrstudio.com/blog/2019/05/10/version-1-13-svg-direct-to-canvas-also-some-v1-vs-v2-stuff/); [Glyphr Studio 2 issues snapshot](https://issues.ecosyste.ms/hosts/GitHub/repositories/glyphr-studio%2Fglyphr-studio-2/issues)).
- In Glyphs, glyph *names* drive automatic feature code (e.g. `-deva` / `-beng` suffixes). That is powerful but invisible to beginners, and an outdated glyph data file broke Bengali names for at least one user ([Glyphs: Devanagari tutorial](https://glyphsapp.com/learn/creating-a-devanagari-font); [Glyphs forum: Bengali support](https://forum.glyphsapp.com/t/bengali-support/10168)).
- For Bangla this is the hardest step by far (see §4).

### 1.6 Exporting
- Users must choose between TTF, OTF, WOFF and WOFF2 without knowing the difference **(?)**.
- Name-table mistakes cause clashes once the font is installed ([Microsoft Q&A: fonts in registry not visible](https://learn.microsoft.com/en-us/answers/questions/936980/fonts-are-shown-in-the-windows-10-registry-but-can)).

### 1.7 Testing
- The advice is to proof in real text, at real sizes, in real apps. Inspectors and proofers (Wakamai Fondue, FontDrop, FontGauntlet and others) are a whole category of their own because editors don't do this well ([TypeDrawers: zero-install font editors](https://typedrawers.com/discussion/comment/70775)).
- Checkers such as Font Bakery, Hyperglot and Shaperglot exist, but they are command-line tools for experts ([Font Bakery universal profile](https://font-bakery.readthedocs.io/en/stable/fontbakery/profiles/universal.html); [Shaperglot](https://shaperglot.readthedocs.io); [Hyperglot](https://github.com/rosettatype/hyperglot)).

### 1.8 Installing
- **Windows font cache.** After reinstalling, the old version keeps showing, or the new font does not appear. Fixes are clearing the FontCache folder, renaming the family or copying the file in by hand ([Microsoft Q&A](https://learn.microsoft.com/en-us/answers/a/8058713); [WindowsForum: FontForge fonts not appearing](https://windowsforum.com/windows-software.299/trouble-installing-fonts-with-fontforge-not-appearing-in-control-panel-or-editor.205892/)).
- **Phones.** Android can't install a font system-wide from an app. Users have to export the file and install it some other way ([FontMaker on Google Play](https://play.google.com/store/apps/details?id=co.fontmaker.app)). iPad apps such as Fontself added "Font Install" so fonts work in Pages and Goodnotes ([Fontself iPad 2.0](https://www.fontself.com/blog/redefining-the-art-of-making-fonts-on-the-go)).

---

## 2. Most-wanted features that editors lack

| # | Feature | How often | Evidence / links |
|---|---|---|---|
| 1 | Simpler, modern UI for the free, powerful editor (FontForge) | ★★★ | [TypeDrawers best free editor](https://typedrawers.com/discussion/comment/69716), [Monotype intro](https://www.monotype.com/resources/introduction-software-type-design), [LWN on FontForge](https://lwn.net/Articles/566055/) |
| 2 | Auto-spacing (sidebearings from rules) | ★★★ | [HT Letterspacer](https://letterspacer.huertatipografica.com), [LS Cadencer](https://revolvertype.com/tools/), [TypeFacet Autokern](https://charlesmchen.github.io/typefacet/topics/autokern/index.html) |
| 3 | Auto- or assisted kerning, including class kerning | ★★★ | [TypeDrawers auto kerning](https://typedrawers.com/discussion/comment/37461), [Kern On thread](https://typedrawers.com/discussion/comment/58421) |
| 4 | Built-in proofing and testing (text strings, waterfalls, real-browser rendering) | ★★★ | [zero-install editors](https://typedrawers.com/discussion/comment/70775) |
| 5 | Zero-install / browser editor with no server | ★★ | Fontra still needs installing; Glyphr runs fully in the browser ([zero-install thread](https://typedrawers.com/discussion/comment/70776/), [Fontra repo](https://github.com/googlefonts/fontra), [Glyphr](https://www.glyphrstudio.com/)) |
| 6 | Feature generation without writing code (ligatures, small caps, superscripts, ordinals) | ★★ | [Glyphr Studio 2 issues](https://issues.ecosyste.ms/hosts/GitHub/repositories/glyphr-studio%2Fglyphr-studio-2/issues) |
| 7 | Indic/Bangla shaping support plus conjunct lists | ★★ | [TypeDrawers Indic glyphsets](https://typedrawers.com/discussion/5558/is-there-any-standard-glyphsets-for-indic-languages), [Glyphs forum Bengali](https://forum.glyphsapp.com/t/bengali-support/10168) |
| 8 | Handwriting-to-font covering more languages | ★★ | Calligraphr reviews call language coverage its biggest flaw ([G2 Calligraphr](https://www.g2.com/products/calligraphr/reviews)) |
| 9 | Language-support checking (which languages does my font cover?) | ★★ | [Hyperglot](https://github.com/rosettatype/hyperglot), [Shaperglot](https://shaperglot.readthedocs.io) |
| 10 | Merge or remove-overlap path tools and other vector basics | ★★ | Glyphr issue #230 "merge path points" ([snapshot](https://issues.ecosyste.ms/hosts/GitHub/repositories/glyphr-studio%2Fglyphr-studio-2/issues)) |
| 11 | Version history and diffable sources | ★★ | [TypeDrawers workflow & versioning](https://typedrawers.com/discussion/comment/46454), [RoboFont: Using Git](https://robofont.com/documentation/tutorials/using-git) |
| 12 | Tutorials and onboarding inside the app | ★★ | [Glyphs forum: more tutorials](https://forum.glyphsapp.com/t/more-tutorials-please/902) |
| 13 | Ligature carets for conjuncts (cursor positions inside a ligature) | ★ | Glyphs forum Bengali thread: carets not made for conjuncts with several anchors (later fixed) |
| 14 | Clear handling of missing glyphs (.notdef instead of blank shapes) | ★ | [TypeDrawers text face wish list](https://typedrawers.com/discussion/comment/52416) |
| 15 | Font metadata and licence fields for beginners | ★ | Fontself iPad 2.0 added metadata fields ([blog](https://www.fontself.com/blog/redefining-the-art-of-making-fonts-on-the-go)) |
| 16 | Apple Silicon and modern-platform builds (Glyphs Mini) | ★ | [Setapp Glyphs Mini reviews](https://setapp.com/apps/glyphs-mini/customer-reviews) |

---

## 3. Workflow wishes

### 3.1 Drawing on paper and handwriting to font
- The template workflow is popular (print a grid, write by hand, scan, auto-build) through Calligraphr, FontCrafter and Fontifier ([AlternativeTo: Calligraphr](https://alternativeto.net/software/calligraphr); [Fast Company: FontCrafter](https://www.fastcompany.com/91568447/turn-handwriting-into-font-free?partner=rss)).
- Complaints:
  - Few languages are supported. No Bangla template is mentioned anywhere **(?)**.
  - Connected and cursive writing does not flow.
  - The result never matches the original handwriting exactly.
  - Some app versions are full of ads.
  
  Sources: [G2](https://www.g2.com/products/calligraphr/reviews); [iFontMaker listing](https://apps.apple.com/us/app/id377381670?l=en-us); [iFont reviews](https://apps.apple.com/us/app/id1601776020?l=en-us).
- What this implies for GlyphScopeX: a printable template for **Bangla + Latin**, with cells for conjuncts and matras and headline guides on the grid. After the scan, editable vectors, not just a finished font.

### 3.2 Tracing and sketch import
- Users want to import an image, show it as a background layer, auto-trace it with adjustable threshold and smoothing, then tidy the points. Glyphr v1.13 added direct SVG import to the canvas ([Glyphr blog](https://www.glyphrstudio.com/blog/2019/05/10/version-1-13-svg-direct-to-canvas-also-some-v1-vs-v2-stuff/)). Pasting SVG from Illustrator or Inkscape is a common expectation **(?)**.

### 3.3 Collaboration
- Teams split work by branch (one person on a script, one on kerning) and merge into a dev branch. Glyphs files are said to cause noisy merge conflicts. UFO, with one file per glyph, is easier to diff but needs normalising ([TypeDrawers workflow & versioning](https://typedrawers.com/discussion/comment/46449); [SIL Font Development Best Practices: UFO](https://silnrsi.github.io/FDBP/en-US/UFO.html); [SIL workflow](https://silnrsi.github.io/silfontdev/en-US/Workflow_Overview.html)).
- Real-time co-editing is one of Fontra's goals (it has a server/client design) ([Fontra](https://github.com/googlefonts/fontra)).

### 3.4 Versioning and history
- Users want snapshots ("save version"), a diff per glyph, the ability to restore one glyph from an older version, and export to UFO and git ([RoboFont: Using Git](https://robofont.com/documentation/tutorials/using-git)).
- Some designers don't version at all, so automatic local history matters for beginners ([TypeDrawers](https://typedrawers.com/discussion/comment/46473)).

### 3.5 Testing in real web pages
- Inspector and proofing web tools are popular (Wakamai Fondue, FontDrop, FontGauntlet, Axis Praxis, Samsa, TypeRoof, the Cyreal testing page). That suggests editors should include a "test page": live HTML with CSS controls and toggles for `font-feature-settings` ([TypeDrawers zero-install](https://typedrawers.com/discussion/comment/70775)).
- Browser engines differ on Bangla, for example how letter-spacing splits conjuncts and how `::first-letter` handles conjuncts. Testing in several engines matters ([W3C Bengali gap analysis](https://www.w3.org/TR/beng-gap)).

### 3.6 Phone, tablet and stylus
- iPad apps lead here:
  - **Fontself:** pressure-sensitive Apple Pencil brushes, OpenType export, install on the device.
  - **Font Editor++:** handwriting generator, imports TTF and OTF.
  - **iFontMaker:** liked, but saving is clunky.
  
  Sources: [Fontself App Store](https://apps.apple.com/us/app/fontself-your-own-font-maker/id1512959192); [Font Editor++](https://apps.apple.com/app/id6776475237); [iFontMaker](https://apps.apple.com/au/app/ifontmaker/id377381670).
- Android has few options. FontMaker works offline with no account. The OS can't install fonts system-wide ([Play Store](https://play.google.com/store/apps/details?id=co.fontmaker.app)).
- Glyphs Mini is Mac only, so no professional editor works on a tablet ([App Store](https://apps.apple.com/us/app/glyphs-mini-2/id1175857180?mt=12)).
- What this implies for GlyphScopeX: touch-first controls (big handles, pinch zoom, two-finger pan, long-press menus), a pen mode with pressure brushes that turn into outlines, and an installable offline PWA. The repo already ships offline and installable support (commit #94).

---

## 4. Indic/Bangla-specific needs

### 4.1 Character set and conjunct coverage
- **No agreed minimum set.** A TUGboat paper lists the lack of an agreed minimum glyph set as a core problem in Bangla typesetting ([TUGboat](https://TUG.org/TUGboat/tb40-3/tb126sajib-bangla.pdf)).
  - On TypeDrawers, John Hudson calls Bangla a "conventional" script: every conjunct needs its own form, and lists should be drawn from dictionaries and proofread texts, not noisy web corpora.
  - Simon Cozens points to Noto Bengali, which covers many conjuncts with a fairly small glyphset by reusing components.
  - A maker who started with a component model (Mukti, 2002) later moved to full conjuncts.
  
  Source: [TypeDrawers Indic glyphsets](https://typedrawers.com/discussion/5558/is-there-any-standard-glyphsets-for-indic-languages).
- **Size.** Lipighor's designer says a complete Bangla font needs about 500 shapes. Their submission chart covers vowels, consonants, short forms (aa-kar, ro-fola), joint letters, numerals and punctuation ([Dhaka Tribune on Lipighor](https://www.dhakatribune.com/bangladesh/364698/how-lipighor-is-redefining-bangla-typography)). Commonly quoted conjunct counts run from about 250 to 400+ **(?)**. Professional fonts reach 600–1000+ glyphs **(?)**.
- **Base block.** Unicode has 96 characters in the Bengali block: 33 basic consonants, 3 nukta consonants (ড় ঢ় য়), 10 independent vowels and 9 vowel signs, plus hasanta, khanda ta (ৎ), candrabindu, anusvara, visarga, digits and the currency and Assamese letters ([r12a Bengali orthography](https://r12a.github.io/scripts/beng/bn)).
- **Suggested tiers for the editor (a proposal, not a standard):**
  1. **Minimal:** the base block, ZWJ, ZWNJ, ZWSP, NBSP and a dotted circle (◌, U+25CC). Microsoft recommends all of these ([MS Bengali spec](https://learn.microsoft.com/typography/script-development/bengali)). Add reph, ra-phala, ya-phala, ba-phala, the u/uu/ri vowel-sign variants, and about 100–150 high-frequency conjuncts **(?)**.
  2. **Standard:** about 250–350 conjuncts, including the common three-consonant ones (ন্ত্র, ষ্ট্র, স্ত্র, ক্ষ্ম), u-kar ligatures (রু, রূ, শু, হু, গু, হৃ) and full matra-conjunct forms **(?)**.
  3. **Full:** every orthographically attested conjunct, loanword conjuncts, Assamese letters (ৰ ৱ), and Latin plus punctuation for mixed text.

### 4.2 Shaping model the editor must understand
From the Microsoft spec ([MS Bengali](https://learn.microsoft.com/typography/script-development/bengali)):
- **Order of work:** split text into syllables, reorder characters, apply GSUB, then apply GPOS. Lookups must match the glyph order *after* reordering. Fonts must not try to do the reordering themselves.
- **Font-dependent classification.** The engine applies `rphf` and `half` to Consonant+Halant, and `blwf`, `pstf` and `pref` to Halant+Consonant, one consonant at a time, to learn which consonants have which forms. So whether a half form exists decides where reph and i-kar land (the Ra+H+Da+H+Ka+i-kar example).
- **Base consonant:** found by scanning back from the end of the syllable. An initial Ra+H is excluded when it forms reph.
- **Reph:** only Ra has an above-base form. HarfBuzz's Bengali setting places reph after the subjoined (below-base) forms and forms it implicitly ([HarfBuzz Indic shaper](https://flutter.googlesource.com/third_party/harfbuzz/+/HEAD/src/hb-ot-shaper-indic.cc)). Ra+H+ZWJ stops reph from forming.
- **Matras:**
  - Pre-base i-kar (ি), e-kar (ে) and ai-kar (ৈ) are moved before the whole conjunct.
  - Two-part o-kar (ো) and au-kar (ৌ) are split around the base. Their decomposed forms (09C7+09BE, 09C7+09D7) must look identical to the precomposed ones ([r12a](https://r12a.github.io/scripts/beng/bn)).
- **Hasanta (virama):**
  - ZWNJ after the virama forces a visible hasanta (ফ্‌ল্যাট).
  - Intentional visible virama separates words such as উদ্‌যাপন from উদ্যান ([r12a](https://r12a.github.io/scripts/beng/bn)).
- **Khanda ta:** ৎ (09CE) replaced the old sequence 09A4 09CD 200D. Fonts should still handle the old sequence **(?)**.
- **Nukta:** store it right after the base. NFC does not recompose, so fonts must handle both precomposed and decomposed forms ([r12a](https://r12a.github.io/scripts/beng/bn)).
- **Reph or ya-phala ambiguity (র্য):** Ra+H+Ya can read either way. ZWJ chooses the full-Ra plus ya-phala reading ([Unicode PR-9](https://www.unicode.org/review/pr-9.pdf); [Unicode Bengali FAQ](https://www.unicode.org/faq/bengali.html)).
- **Isolated marks:** NBSP + mark shows a mark without the dotted circle.

### 4.3 OpenType features for `beng` / `bng2`, in order

| Stage | Feature | What the editor should help generate |
|---|---|---|
| Localized | `locl` | Language-specific forms (Assamese `ASM`, Bengali `BEN`, Manipuri) |
| Basic (one at a time) | `nukt` | Consonant + nukta → precomposed form, or position the nukta with `blwm` instead |
| | `akhn` | Required ligatures: ক্ষ (k.ss), জ্ঞ (j.ny) |
| | `rphf` | Ra + H → reph |
| | `blwf` | Below-base forms: ra-phala, ba-phala |
| | `half` | Half forms (Bangla has few distinct ones) |
| | `pstf` | Post-base forms: ya-phala |
| | `vatu` | Consonant/conjunct + ra-phala ligatures |
| | `cjct` | Conjunct ligatures (most Bangla juktakkhor live here) |
| Presentation (all together) | `init` | Word-initial forms (rare) |
| | `pres` | Pre-base conjuncts, i-kar/e-kar variants by width |
| | `abvs` | Reph + candrabindu and above-base conjuncts |
| | `blws` | u-kar, uu-kar and ri-kar ligatures with consonants (রু, শু, হৃ), below-base conjuncts |
| | `psts` | Post-base matra conjuncts |
| | `haln` | Visible-halant forms |
| | `calt` | Contextual alternates |
| Positioning | `kern`, `dist` | Spacing. `dist` always applies, unlike `kern` |
| | `abvm` | Reph, candrabindu and e-kar head marks onto bases (mark-to-base, mark-to-mark) |
| | `blwm` | u-kar, ri-kar, nukta and hasanta below bases |
| | `mark`, `mkmk` | Generic mark attachment (HarfBuzz applies them too) **(?)** |

Source for order and definitions: [MS Bengali spec](https://learn.microsoft.com/typography/script-development/bengali). For backward compatibility, fonts should carry both `bng2` (new) and `beng` (old) script tags **(?)**.

### 4.4 Common shaping bugs seen in the wild
1. I-kar lands in the wrong place in conjuncts, or after a half form, because the font's half/blwf classification is wrong (MS spec example).
2. Reph lands on the wrong consonant, or above the vowel sign instead of the consonant. Bangla puts it on the consonant, unlike Devanagari ([r12a](https://r12a.github.io/scripts/beng/bn)).
3. র্য shows reph when ya-phala was meant, or the reverse ([OpenOffice bug 65334](https://bz.apache.org/ooo/show_bug.cgi?id=65334); [Unicode PR-9](https://www.unicode.org/review/pr-9.pdf)).
4. Dotted circles appear because ZWJ, ZWNJ or ◌ glyphs are missing, or because of an unexpected sequence (MS spec).
5. A wide conjunct takes a single-width i-kar, so the i-kar's top flag doesn't reach the stem it belongs to. Several widths of i-kar and ii-kar, chosen in `pres` or `psts`, are needed **(?)**.
6. A u-kar or ri-kar under a ra-phala conjunct collides with it. Needs `blws` ligatures or `blwm` anchors **(?)**.
7. Letter-spacing in browsers splits half-form conjuncts. Yo-phola after an independent vowel (অ্যা, এ্যা) does not stay one unit ([W3C beng-gap](https://www.w3.org/TR/beng-gap)).
8. Styling part of a syllable (a span inside a word) breaks the shaping (W3C gap #89).
9. Different engines (HarfBuzz, DirectWrite/Uniscribe, CoreText) render differently. Old Uniscribe fonts using the `beng` tag behave differently from `bng2` (MS spec note).
10. Underlines cut through matras and descending conjuncts (W3C gap #90).

### 4.5 Test strings (built into the editor's proof panel)
From [r12a](https://r12a.github.io/scripts/beng/bn), grouped:
- **Stacked:** আস্থা ঝিল্লি রাষ্ট্র স্থ
- **Conjoined:** ক্যাম্পাস উচ্চারণ কম্প্যাক্ট ডিস্ক
- **Ligated:** ডাক্তার অঞ্চল লক্ষ্মী ক্ষুদ্র
- **Ra-phala:** গ্রাম প্রৌঢ় ব্যক্তি
- **Reph:** সূর্য গর্ত অকর্তা কার্য ধর্ম
- **Ya-phala:** হ্যাঁ ব্যাঙ্ক জন্য
- **Khanda ta:** হঠাৎ উৎসব
- **Visible virama:** ফ্‌ল্যাট লান্‌চ উদ্‌যাপন
- **Pre-base matra:** বালতি প্লিজ বিড়ি স্ত্রী ক্ষিপ্র
- **Split matra:** নৌকো অক্টোবর বোন
- **U-ligatures:** রু রূ হৃ গু শু হু
- **Nukta:** ড় ঢ় য় দাওয়াত
- **Spacing control strings:** কককখককক, ককাককিককীক (adapted from the `nnXnn` method **(?)**)
- **Also useful:** a pangram-like sentence covering every letter, and all 33×10 consonant + vowel-sign combinations.

The tools Shaperglot and Hyperglot check behaviour and coverage per language. Their Bengali test strings were not retrieved ([Shaperglot](https://shaperglot.readthedocs.io)).

### 4.6 Unicode vs ANSI/Bijoy legacy encoding
- **How Bijoy works.** Bijoy-era fonts such as SutonnyMJ store Latin/ANSI code points and draw Bangla shapes over them, in *visual* order (i-kar typed before the consonant). There is no OpenType shaping. In a Unicode font, that text looks like gibberish ([bijoy-unicode README](https://cdn.jsdelivr.net/npm/@kovapdf/bijoy-unicode@1.0.1/README.md)).
- **Conversion problems:**
  - conversion run in the wrong direction
  - faulty mapping tables
  - Bijoy Classic and Bijoy 52 mapping differently
  - documents mixing Bijoy and Unicode text
  
  Sources: [conversion errors](https://bijoy.converteraz.com/en/blog/common-bijoy-conversion-errors); [Bijoy 52 guide](https://bijoy.converteraz.com/en/blog/bijoy-52-unicode-guide).
- **Demand for both.** Foundries still publish both ANSI and Unicode versions (Lipighor) because print shops and DTP users rely on Bijoy ([Dhaka Tribune](https://www.dhakatribune.com/bangladesh/364698/how-lipighor-is-redefining-bangla-typography)). One designer claims kerning is practically impossible in Bijoy fonts because of code conflicts ([Behance](https://www.behance.net/gallery/8527295/Bangla-Font)) **(?)**.
- **What the editor needs:**
  - Build an ANSI/Bijoy companion font from the Unicode master: map every pre-shaped glyph (conjunct, matra variant) to its Bijoy slot.
  - Import Bijoy fonts and remap them to Unicode.
  - Convert text in both directions inside the test panel.
  - Warn when a mapping table is incomplete.

### 4.7 Headline (matra / shirorekha) alignment and spacing
- Designers name baseline and x-height (headline) misalignment, uneven letter gaps and unfinished characters as typical flaws in Bangla fonts ([Behance](https://www.behance.net/gallery/8527295/Bangla-Font)).
- Some designs break the headline on purpose: Noort's interrupted headline, Manik's matra-less poster style. So "headline join" must be a design setting, not hard-coded ([TypeTogether: Noort Bengali](https://www.type-together.com/making-of-noort-bengali); [Manik specimen](https://esadtype.esad-amiens.fr/wp-content/uploads/Manik-Specimen.pdf)).
- What the editor needs:
  - A **headline zone guide**: top and bottom of the matra bar, with its thickness.
  - Snapping for headline joins at the sidebearings so bars meet seamlessly with no gap or overlap blob.
  - A check that flags glyphs whose headline doesn't reach the sidebearing.
  - Spacing presets for the no-headline letters (এ ঐ ঋ ঙ ঞ ৎ, and the partial-headline letters খ গ ণ থ ধ প শ **(?)**).
  - Reph and candrabindu clearance above the headline.
  - Separate metrics for Bangla x-height (the headline) and Latin x-height, so mixed text can be balanced in size.
- Mixed-script baseline and size balance is a known gap (W3C gap #96).

---

## 5. Accessibility and UX expectations

- **Shortcuts.** Use the standard tool keys found in Glyphs, FontLab and Illustrator (V select, P pen, Space+drag pan, Cmd/Ctrl +/− zoom). Show a cheat sheet and make shortcuts rebindable. People are frustrated when shortcuts differ between apps **(?)**.
- **Undo.** Unlimited undo for each glyph and for the whole font, plus a visible history panel. Undo must survive autosave. Figma and Adobe forums are full of complaints where autosave broke undo ([Figma forum](https://forum.figma.com/archive-21/feature-request-increase-number-of-undo-or-auto-save-more-often-31351)).
- **Autosave plus recovery.** Browser storage can be wiped. Users need visible "saved" status, export reminders and crash recovery. An offline app must never lose work **(?)**.
- **Dark and light themes.** These are expected. Keep GlyphScopeX's own colour theme and also offer high contrast.
- **Help in context.** Tooltips, explanations of type-design terms (sidebearing, overshoot, reph), short how-to clips and tutorial projects. Forum users repeatedly ask for beginner tutorials ([Glyphs forum](https://forum.glyphsapp.com/t/more-tutorials-please/902)).
- **Bangla UI.** Interface labels and help in Bangla, with English technical terms next to them **(?)**.
- **Discoverability over density.** FontLab and FontForge are faulted for crowded panels. Glyphs is praised for being approachable but still takes time to learn (see §1.2).
- **Error messages that teach.** Explain why a glyph won't export (open path, wrong direction, overlap) and offer a one-click fix.
- **Touch and keyboard access.** Hit targets of at least 44 px, focus outlines, screen-reader labels on panels, and nudging with the arrow keys.
- **Performance.** Smooth with 1000+ glyphs and big conjunct sets on modest phones **(?)**.
- **Privacy and offline.** No account, everything stays on the device. This is also a selling point of the Android FontMaker app ([Play Store](https://play.google.com/store/apps/details?id=co.fontmaker.app)).

---

## 6. The 40 things a browser font editor must get right for these users (ranked)

1. **Never lose work.** Autosave, crash recovery and clear saved status, because browser storage is fragile and beginners don't export often.
2. **Correct Bangla shaping in preview**, using HarfBuzz (WASM) to show real reordering, reph, matras and conjuncts as the user edits. Without it, Bangla makers can't trust anything they see.
3. **A guided new-font wizard** (script(s), style, metrics from a few key glyphs, glyph-set tier), because setup is where beginners first stall.
4. **Visible, editable metric lines**, including a Bangla headline zone and a Latin x-height, because misplaced guides and overshoot confusion are the top early mistakes.
5. **Bangla feature generation without code.** Auto-build `akhn/rphf/blwf/pstf/vatu/cjct/pres/abvs/blws/psts/haln/abvm/blwm` from glyph names and roles, because hand-writing FEA for Bangla is beyond most users.
6. **Conjunct coverage tiers and a progress tracker** (minimal / standard / full) with Unicode sequences, because there is no agreed set and users don't know what they are missing.
7. **Unlimited undo/redo with a history panel**, because beginners experiment constantly.
8. **A friendly pen tool with points on extremes**, smart handles, and live warnings for path direction and overlaps, because drawing curves is the core skill people find hardest.
9. **A spacing-first workflow**, with control strings, spacing before kerning and a "this looks like a spacing problem" hint, because kerning too early is the top beginner mistake.
10. **Auto-spacing** (rule-based, HT Letterspacer-style), because it is one of the most requested missing features.
11. **Class-based kerning plus assisted kerning suggestions**, because kerning pair by pair is slow and leads to bloat.
12. **A test page in a real browser**: an HTML preview with CSS, feature toggles, waterfall and paragraph text, because people already rely on separate web proofers for this.
13. **Built-in Bangla test strings** (stacked, ligated, reph, phala, khanda ta, split matras, visible hasanta), so bugs show up immediately.
14. **Matra variant management**: i-kar and ii-kar widths matched to conjunct widths, and u-kar and ri-kar ligatures, because a misfitting i-kar is the most visible Bangla flaw.
15. **Mark positioning with anchors** (reph, candrabindu, u-kar, nukta, hasanta) through drag-and-drop anchors, because collisions above and below are common bugs.
16. **One-click export to TTF, OTF, WOFF and WOFF2** with sane defaults, plus vertical metrics that fit Bangla's tall stacks, because export choices and clipping confuse beginners.
17. **A pre-export validator** (Font Bakery-style checks explained in plain language, with fix buttons), because failures are otherwise found only after installing.
18. **Name-table helper and install guidance** (unique family names, version bump, how to clear the Windows font cache, how to install on Android or iOS), because "my font won't show up" is a common dead end.
19. **Image and sketch import with auto-trace**, because many users start from paper.
20. **A printable handwriting template for Bangla + Latin**, because existing handwriting tools ignore Bangla.
21. **Touch and stylus editing** (pinch, pan, big handles, pressure brushes that turn into outlines), because some users are on phones and tablets.
22. **Installable offline PWA**, because many users have unreliable internet.
23. **Bijoy/ANSI companion font export plus text converter**, because print and DTP still run on Bijoy.
24. **Components and reusable parts** (headline, stems, phala marks) with live updates, because Bangla's many conjuncts are mostly reused parts.
25. **Headline join snapping and a headline check**, because gaps or blobs where matras meet are a classic Bangla flaw.
26. **Ligature carets for conjuncts**, because text cursors inside juktakkhor otherwise behave badly.
27. **Glyph naming that follows conventions** (`-beng` style plus production names), visible and editable, because names drive features and export.
28. **A languages-supported report** (Hyperglot- and Shaperglot-style), so users can claim Bengali or Assamese support honestly.
29. **Version snapshots and per-glyph restore**, because beginners don't use git but need to go back.
30. **UFO and .glyphs import/export** (plus git-friendly output), so users can move to or collaborate with pro tools.
31. **Remove overlap, merge points, boolean ops, simplify and corner tools**, because these vector basics are repeatedly requested.
32. **Stem and consistency helpers** (measure tool, stem-width check, shared alignment zones), because consistent weights are hard by eye.
33. **Small caps, figures, ligatures, superscripts and ordinals generated for Latin**, because these are common feature wishes.
34. **A contextual help layer** (tooltips, glossary, Bangla UI language), because terminology blocks beginners.
35. **Keyboard shortcuts matching industry norms, with a cheat sheet**, so users moving from FontLab, Glyphs or Illustrator feel at home.
36. **A clean, uncluttered UI that reveals advanced panels progressively**, because crowded UIs are the top complaint about FontForge and FontLab.
37. **Performance with large glyph sets on modest devices**, because full Bangla fonts reach many hundreds of glyphs.
38. **Mixed-script balance tools** (Bangla/Latin size and baseline matching), because bilingual text is the norm and is a known rendering gap.
39. **Font info, licence and metadata fields with OFL presets**, because beginners publish fonts without proper metadata.
40. **Accessibility basics** (contrast themes including the house theme, focus states, screen-reader labels, large hit targets), because the tool should work for everyone and on every screen.

---

### Sources that failed or were thin
- **Reddit** (r/typography, r/typeDesign, r/fonts, r/graphic_design, r/learnart): no threads came up in searches. Not covered directly.
- **Hacker News:** only the 2014 Glyphr launch thread was found ([HN 7344904](https://news.ycombinator.com/item?id=7344904)). No Fontra thread.
- **GitHub issue trackers** (FontForge, Fontra, BirdFont): could not be ranked by votes. Fontra and Glyphr were seen only through ecosyste.ms snapshots.
- **forum.fontlab.com:** not reached. FontLab views came from TypeDrawers and the FontLab help.
- **Omicronlab, Ekushey:** no relevant pages found. Lipighor was covered only through news articles.
- **Noto Bengali issue tracker:** the issue text was not returned ([notofonts/bengali issues](https://www.github.com/notofonts/bengali/issues)).
- **Shaperglot Bengali test definitions:** not retrieved.
- **Google Fonts guide:** only the metrics page was read in depth.
