# FontForge and other editors: feature research for the GlyphScopeX redesign

Scope: every useful FontForge feature, plus features where other editors beat FontLab/FontForge. Each entry is one line covering what it does, how the user does it, and the logic where an algorithm is known.
Legend: **(?)** = uncertain or not verified against a primary source in this pass. `→` = how the user invokes it.
Researched 2026-12-22.

---

## Part A: FontForge

Primary sources:
- https://fontforge.org/docs/ui.html (UI index)
- https://fontforge.org/docs/ui/menus/filemenu.html
- https://fontforge.org/docs/ui/menus/elementmenu.html
- https://fontforge.org/docs/ui/menus/metricsmenu.html
- https://fontforge.org/docs/ui/menus/hintsmenu.html
- https://fontforge.org/docs/ui/menus/encodingmenu.html
- https://fontforge.org/docs/ui/menus/viewmenu.html
- https://fontforge.org/docs/ui/menus/toolsmenu.html
- https://fontforge.org/docs/ui/dialogs/problems.html
- https://fontforge.org/docs/ui/dialogs/validation.html
- https://fontforge.org/docs/ui/dialogs/autowidth.html
- https://fontforge.org/docs/scripting/python/fontforge.html
- https://fontforge.org/docs/faq.html

### A0. Windows and the overall model
- **Font View**: a grid of glyph cells in encoding order. Cells show the glyph and its name, unicode or code point. Colour flags mark changed, empty, worth-outputting and selected glyphs. Double-click opens the Outline (glyph) View. Cell sizes are 32×8, 16×4 and 8×2 grids; the cell outline is drawn at 24, 36, 48, 72 or 96 px.
- **Outline (Glyph) View**: the vector editor for one glyph. It has a tools palette, a layers palette and optional glyph tabs (multiple glyphs open in tabs).
- **Bitmap View**: a pixel editor for one bitmap strike of a glyph.
- **Metrics View**: a text line of glyphs. Edit advance widths, side bearings and kerning by dragging or in a numeric table below. You can also pick the lookups and feature set used to shape the line.
- **Char/Glyph Info, Font Info, Lookups**: modal or non-modal dialogs. Most real configuration lives in these large tabbed dialogs.
- **Layers**: foreground (outlines), background (tracing reference, images), guide layer (font-wide guidelines) and any number of extra quadratic/cubic layers (multi-layer Type 3/SVG fonts).
- **Spline order**: each layer is cubic (PostScript) or quadratic (TrueType). The font-level setting decides what is drawn and what is generated.
- **Python and legacy native scripting**: almost every command is scriptable (`fontforge`/`psMat` modules). There is a Tools menu that scripts populate, and plugins come from File › Configure Plugins.

### A1. File menu
- New → creates an empty font from default preferences (encoding, em, layers).
- Open → opens SFD, SFDIR, UFO 2/3, TTF/OTF/TTC/OTC, dfont, PFA/PFB/PT3, CFF, CID-keyed, SVG font, BDF/PCF/PK/GF, FON/FNT, Mac NFNT/FOND, IK, Glyphs (? limited), PDF (extracts embedded fonts), WOFF/WOFF2, PS/EPS fonts and `.sfd~` backups.
- Recent → reopens recently used files.
- Close / Save → saves the native format SFD (text, diff-friendly), or SFDIR (a directory with one file per glyph, for VCS).
- Save As… → SFD or SFDIR; the dialog can also save the font as UFO.
- Save All → saves every open font.
- Generate Fonts… → the output dialog, see A16.
- Generate Mac Family… → a FOND/NFNT suitcase grouping the open styles.
- Generate TTC… → packs several open fonts into a TrueType Collection, with an option to share glyph tables (?).
- Revert / Revert To Backup / Revert Glyph → reload from disk, from the `.sfd~` backup, or for one glyph only.
- Export… (glyph view) → writes the current glyph as EPS, SVG, PDF, FIG (?), PNG/XBM/BMP (bitmap), Glif (UFO glyph) or PlateFile, using a filename template.
- Import… → see A15. Imports images to the background, EPS/SVG/PDF outlines to the foreground, and bitmap fonts to strikes.
- Merge Feature Info… → loads a `.fea` (Adobe feature file), AFM, TFM, OFM, PFM or mac-binary kerning into the font.
- Print… → see A14.
- Execute Script… → runs Python or legacy FF script text against the current font.
- Script Menu → user-configured script shortcuts.
- Preferences… → many tabs: Generic, New Font, Open/Save, Editing, Interface, Synchronize, TT, Accents, Apps, Fonts (?), PS Hints, MacOS, Hint processing, Features.
- Appearance Editor… → theme colours and fonts for FF's own GDraw UI (added 2020+).
- Configure Plugins… → enable or disable Python plugins and set their load order.
- Quit.

### A2. Edit menu
- Undo / Redo → per-glyph undo stack. There is no global font-level undo, and font-view operations have limited undo.
- Cut / Copy / Paste → glyph-level or contour-level.
  - Copy Reference → puts a component reference on the clipboard.
  - Copy Width / VWidth / LBearing / RBearing → copies just that metric.
  - Copy Lookup Data → copies the selected glyph's lookup data.
  - Paste Into → appends to existing contours.
  - Paste After → pastes into the next glyph slot (?).
  - Same Glyph As → makes the encoding slot point to another glyph.
- Clear / Clear Background / Join → Join connects the open endpoints of selected contours where they coincide.
- Copy Fg To Bg / Copy Layer To Layer → duplicate outlines across layers. Useful as a "save state" before risky edits.
- Select:
  - Select All, Invert Selection, Deselect All.
  - First Point, Next Point, Prev Point, Next Control Point (?).
  - Select by colour, by wildcard name, by script, Select All Instances Of (?).
  - Selection by Lookup Subtable.
  - Select Changed / Select Hinting Needed / Select Autohintable / Select Worth Outputting.
  - Select Points Affected by hint, Select Width/Height (?).
  - Select by Glyph Class (?).
- Find/Replace (Search › Find/Replace) → finds a *shape* (a contour pattern) across the font and replaces it with another shape. Options cover allowing scale, flip, rotate and transform matching.
- Replace with Reference → finds outlines identical to another glyph's outline and replaces them with component references. This is a font-wide automatic componentisation.
- Correct References → splits mixed outline+reference glyphs (fixes TrueType restrictions).
- Unlink Reference → decompose; works on the selected component or on whole glyphs from the font view.
- Remove Undoes → clears the undo history to save memory.
- Copy UTF-8 (?) / Copy glyph name.

### A3. Point menu (glyph view)
- Curve / HVCurve / Corner / Tangent → change the selected point type. HVCurve forces horizontal or vertical handles.
- Add Point / Remove Point → explicit commands (also available as tools).
- Make First → sets the contour start point.
- Can Be Interpolated / Can't Be Interpolated → TrueType implied on-curve points (quadratic).
- Add Anchor → creates a mark/base/ligature/entry/exit anchor at a point for a chosen anchor class.
- Make Arc (?) / Make Line → converts a segment between straight and curved.
- Round Selected / Snap to Grid (?).
- Name Point / Name Contour → names used by TrueType point matching and by scripts.
- Spiro sub-menu (in spiro mode): G4, G2, Corner, Left (prev constraint), Right (next constraint), Make First.

### A4. Drawing tools palette (Outline View)
- **Pointer** → select, move and marquee. Shift adds to the selection; double-click selects the whole contour. Alt-drag on a curve moves the curve segment ("drag curve") (?).
- **Magnify** → click to zoom in, Alt-click to zoom out.
- **Freehand (pencil)** → draws by hand. The raw track is fitted to Béziers (simplified). Options are pressure and width via Expand Stroke settings (?).
- **Scroll (hand)** → pan; the Space key is a temporary hand.
- **Point tools**: Curve point, HVCurve point, Corner point, Tangent point (Bézier mode); click on a segment inserts, click on empty space starts a contour.
- **Spiro point tools** (when Spiro mode is on): G4 curve, G2 curve, corner, left constraint, right constraint.
- **Pen** → classic click-drag Bézier pen. Dragging sets the outgoing handle; clicking the start point closes the contour.
- **Spiro toggle** → switches the glyph view between Bézier editing and Raph Levien's Spiro clothoid editing (see the logic note below).
- **Knife** → drag a line across contours to cut them at the intersections. The cut leaves open paths.
- **Ruler / Measure** → drag to measure distance, angle, and every contour intersection along the line. A live readout shows curvature at points.
- **Scale, Flip, Rotate, Skew, 3D Rotate, Perspective** → each tool transforms the selection around the click origin. Double-click a tool to open the numeric Transform dialog.
- **Rectangle / Rounded Rectangle, Ellipse / Circle, Polygon / Star** → shape tools. Double-click sets corner radius, sides and star ratio; drag from corner or centre.
- **Point info panel** (Get Info on a point) → numeric x/y of the point and each handle, relative and absolute coordinates, handle angle and length, type, name and hint mask.
- Status bar → shows cursor position, the nearest point and the distance from the last click.
- Logic, **Spiro**: Spiro curves are clothoid splines (Levien 2009). The user places only on-curve points and constraint types, and the curve passes smoothly through them with continuous curvature (G2/G4). FF converts them to Béziers on output. Users like it for smooth calligraphic forms, but it is unstable on some inputs (loops) and hard to combine with Bézier precision edits.

### A5. Element menu
**Info and data**
- Font Info → the large tabbed dialog, see A5a.
- Glyph Info (Char Info) → the per-glyph tabbed dialog, see A5b.
- MATH Info → editor for the OpenType MATH table. Covers constants, italic correction, top accent attachment, extended shapes, math kern (per-corner kern curves), glyph variants and glyph construction (assembly parts).
- BDF Info → BDF properties of bitmap strikes.
- Horizontal / Vertical Baselines → BASE table editor: baseline tags (romn, hang, ideo, idtp, math…) per script, default baseline, and per-language min/max extents.
- Justification → JSTF table editor (extender glyphs, shrink and extend lookups per priority).
- Get Info → context-sensitive dialog for a point, image, reference or anchor.
- Show Dependencies › References… → lists the glyphs that use this glyph as a component. Show Dependencies › Substitutions… → lists the lookups that reference it.
- Mass Glyph Rename… → adds a suffix to the selected glyphs (e.g. `.sc`). It can also create a single substitution lookup that maps the original glyphs to the renamed ones.

**Checking**
- Find Problems… → selects the glyphs that have problems; per-check thresholds; see A6.
- Validate… → the non-negotiable error checker with a results window. You can fix items one by one from the list (some have auto-fix). See A6.

**Bitmaps**
- Bitmap Strikes Available… → add or remove pixel sizes for bitmaps and greymaps (2, 4 or 8 bpp).
- Regenerate Bitmap Glyphs… → rasterises outlines (FreeType or its own rasteriser) into the chosen strikes.
- Remove Bitmap Glyphs… → deletes glyphs from strikes.

**Style (Element › Style)**
- Change Weight… → embolden or lighten by N em-units. Methods are LCG (Latin, Cyrillic, Greek), CJK and Auto, with options for counter handling and serif handling. Logic: it offsets contours by half of the delta (expand or contract stroke), then corrects stem-zone heights so x-height, cap height and baseline stay put. The *Squish / Retain / Embolden counters* option controls whether counters shrink or the advance grows; in LCG mode serifs are kept horizontal (?). CJK mode simply expands the outlines.
- Italic… → a real italic transform, not just a slant. It skews, applies condensation, swaps some forms (a→single-storey, f descender, Cyrillic italic forms such as т→m-shaped), changes serifs (removes bottom serifs, adds flicks or tails), handles x-height compression and applies optional "Inline" settings.
- Oblique… → plain skew by an angle.
- Condense / Extend… → scales counters and side bearings independently of stems (stem-preserving horizontal scale). Logic: it detects stems via hints or edges, scales only the non-stem spans by a factor plus an additive amount, and separately scales the side bearings.
- Change X-Height… → moves the x-height zone while preserving stems and serif heights. It applies per-zone vertical scaling between baseline and x-height and shifts the material above it (?).
- Change Glyph… → the general stem-preserving reshaper. It sets a target stem weight (H and V), horizontal and vertical scale, counter widths and side-bearing handling, and handles vertical zones (cap, x, ascender, descender) independently. It is the generic engine behind Condense and Change X-Height.
- Add Small Caps… → generates `.sc` glyphs from caps. It scales caps to small-cap height with stem compensation, sets `smcp`/`c2sc` lookups, and handles symbols and digits optionally.
- Add Subscripts/Superscripts… → creates scaled and shifted glyphs (`.sups`, `.subs`, `.sinf`, `.numr`, `.dnom`) with stem compensation and adds the lookups.
- Outline → hollows the glyph: keeps the stroke outline at N width and removes the interior.
- Inline → an outline with an inset inner line.
- Shadow → offset shadow at an angle and width.
- Wireframe → 3D extruded wireframe effect.

**Transformations**
- Transform… → numeric dialog that stacks up to 6 operations: move, rotate, scale (uniform or xy), flip, skew, 3D rotate, plus a move-to-origin option. Flags choose whether it applies to the background, guides, hints, width, kerning (scale kern pairs) and simple positioning, whether to round to integers, and whether to transform referenced glyphs.
- Point of View Projection → perspective: viewer x/y/distance, vanishing point and tilt.
- Non-Linear Transform… → you type x′ and y′ as expressions in x and y (sin, cos, sqrt, exp, log…), e.g. `x + 50*sin(y/100)`. Optional if built with libmath.
- Bitmap view: Flip H/V, Rotate 90/180, Skew.
- Expand Stroke… → converts open or closed paths to filled outlines. Nibs are circular, calligraphic (rectangular, with angle) or polygonal (any convex contour from the clipboard as the nib). Joins are miter, miter-clip, round, bevel or arcs; caps are butt, round, square or nib. Options include a width/height ratio, remove internal or external contour, remove overlap and simplify. Reimplemented as a "Nib-based" stroker in 2020.
- Tile Path → repeats a copied glyph-fragment along selected paths (left, centre or right aligned, tiled or scaled). Optional build.
- Tile Pattern → fills the layer area with a repeated pattern. Optional build.

**Overlap (path operations)**
- Remove Overlap → boolean union of all contours.
- Intersect → keeps only the overlapping regions.
- Exclude → subtracts the selected contours from the unselected ones (difference).
- Find Intersections → inserts points at contour crossings without merging.
- Notes: FF's own boolean code historically had edge-case failures (coincident points, nearly tangent curves). Users often fall back to skia-pathops via scripts (?).

**Simplify and cleanup**
- Simplify → removes points whose removal keeps the curve within an error threshold.
- Simplify More… → options: error limit (em-units), allow removal of extrema, allow slopes to change, start contours at extrema, smooth curves (snap nearly smooth points to smooth with a tolerance angle), snap to horizontal or vertical, merge lines, and set this as the default. Logic: for each candidate point it tries to refit the two adjacent cubic segments as one cubic (least squares on sampled points, tangent-constrained at the ends). The point is removed if the max deviation is below the error.
- Cleanup Glyph → removes zero-length splines and turns control points on straight lines into true lines.
- Canonical Start Points → each contour starts at its leftmost point (the bottom-most among ties), which is good for interpolation and diffing.
- Canonical Contour Order → orders contours by leftmost point.
- Add Extrema → inserts on-curve points at the horizontal and vertical extremes of curves. Small extrema below a size threshold relative to em are ignored (configurable in prefs).
- Add Points Of Inflection → inserts points where the curvature sign changes.
- Round › To Int / Hundredths / Cluster → rounds coordinates; *Cluster* snaps coordinates within a small delta to one shared value (removes 1-unit misalignments).
- Align › Average Points → selected points share their averaged x or y (whichever axis has less spread).
- Align › Space Points → evenly distribute 3+ points.
- Align › Space Regions → evenly distribute groups of points (regions) along an axis.
- Align › Make Parallel → makes two selected lines parallel.
- Align › Balance → Tunni-style handle balancing that keeps curve area / handle proportions.
- Align › Harmonize → adjusts smooth on-curve points so curvature is continuous across them (G2-ish smoothing).
- Order → move contours or references up and down; it matters for interpolation compatibility.
- Clockwise / Counter-Clockwise / Correct Direction → contour direction; Correct Direction alternates by nesting (PostScript rule: outer counter-clockwise in FF's convention).
- Insert Text Outlines… → typesets a string in a chosen (system or open) font and inserts the outlines into the glyph, optionally along a path (text on path).

**AutoTrace**
- AutoTrace → runs the external `potrace` or `autotrace` on the background image and puts the result in the foreground. Shift-click opens the options. Used to convert scanned or handwritten glyphs.

**Building**
- Build Accented Glyph → creates a precomposed glyph (e.g. é) from base plus mark references using Unicode decomposition. Mark placement uses anchors if they exist, otherwise FF's internal heuristics (centre over the base, accent offsets in Preferences › Accents).
- Build Composite Glyph → also builds non-accent compositions: ligatures such as ﬁ, fractions, ellipsis, Roman numerals and so on.
- Build Duplicate → one glyph encoded at two code points (alternate unicode or a same-glyph reference).

**Font-level**
- Merge Fonts… → copies glyphs from another font into empty slots, including kerning and lookups (optionally the lookups too).
- Interpolate Fonts… → creates a new font that is an X% interpolation or extrapolation between this font and another compatible one.
- Compare Fonts… → diff report of outlines (exact or within a fudge factor), hints, bitmaps, names, GSUB/GPOS and missing glyphs. With "add differences to background" it puts the other font's outlines into the background for visual diffing.
- Compare Layer To Layer… → checks whether two layers in a font match.

### A5a. Font Info dialog (Element › Font Info) tabs
- **PS Names**: FontName, FamilyName, Name for Humans (FullName), Weight, Version, sfnt revision, Base filename, Copyright.
- **General**: Ascent, Descent, Em size (UPM; it can scale outlines when changed), Italic angle (with a Guess button), Underline position and height, Weight class (?), Has vertical metrics, Quadratic/cubic splines toggle, Mixed layers order, Guidelines layer, Interpretation (none, Adobe CJK, …), Font type (Type1, CFF and so on).
- **Layers**: add or remove layers and set each one quadratic or cubic, foreground or background.
- **PS UID**: XUID, UniqueID.
- **PS Private**: BlueValues, OtherBlues, FamilyBlues, BlueScale, BlueShift, BlueFuzz, StdHW/StdVW, StemSnapH/V, ForceBold, LanguageGroup, ExpansionFactor. Each has a Guess button (derived from the glyphs: o, x, H and so on). There is also a Histogram button.
- **OS/2**:
  - Misc: weight class, width class, fsType embedding (installable, restricted, preview and print, editable, no subsetting, bitmap only), vendor ID, IBM family, OS/2 version, USE_TYPO_METRICS, WWS, use-same-as-version.
  - Metrics: Win ascent/descent (as is or offsets), typo ascent/descent/linegap, hhea ascent/descent/linegap, vhea linegap, capHeight, xHeight; values can be "is offset".
  - Sub/Superscript sizes and offsets, strikeout size and position.
  - Panose: all 10 PANOSE digits by family kind (Latin text, hand, decorative, pictorial).
  - Charsets: Unicode ranges and codepage ranges (auto or manual).
- **TTF Names**: name table strings per language. The ID grid covers Copyright, Family, Subfamily, Unique ID, Full name, Version, PostScript name, Trademark, Manufacturer, Designer, Description, Vendor URL, Designer URL, License, License URL, Preferred Family/Subfamily (16/17), Compatible Full, Sample text, WWS family/subfamily. Strings can be inherited from PS names.
- **StyleSet Names**: UI names for `ss01`–`ss20` and `cv01`–`cv99` (?).
- **Grid Fitting (gasp)**: ppem ranges with gridfit, antialias and symmetric smoothing flags; gasp version.
- **TeX**: Text, Math or Math Extension parameters (slant, space, stretch, shrink, xheight, quad, extra space; math sigma params).
- **Size**: the OpenType `size` feature (design size, range, style ID, name).
- **Comment**: free-form font comment.
- **FONTLOG**: changelog text, exported into FONTLOG.txt.
- **Mark Classes**: named groups of marks (used by the lookup flag "process only marks of class").
- **Mark Sets**: GDEF mark filtering sets.
- **Lookups**: GSUB and GPOS lookup lists. You can add, edit, reorder, merge, revert, import from another font, save as `.fea`, add language, remove language, add a DFLT script and sort. Each lookup holds subtables; see A9.
- **WOFF**: major and minor version, metadata XML.
- **Mac**: style bits and feature settings (AAT mapping) (?).
- **Dates**: creation and modification times.
- **Unicode**: a table of Unicode ranges and coverage counts ("this font has N of M chars in Latin Extended-A"). It doubles as a coverage report.

### A5b. Glyph Info dialog tabs
- **Unicode**: glyph name, Unicode value, Set from Name / Set from Value, OpenType Class (automatic, base, ligature, mark, component), Alternate unicode encodings (with variation selectors), Mark as ligature/not.
- **Comment**: free text per glyph.
- **Positionings**: single-position (SinglePos) values for this glyph per lookup subtable.
- **Pairwise Pos**: kerning pairs that start with this glyph, per subtable.
- **Substitutions / Alt Subs / Mult Subs / Ligatures**: per-subtable entries for this glyph; a ligature lists its components.
- **Components**: what the glyph decomposes to (read-only, used by Build Accented).
- **Lig. Carets**: GDEF caret positions for a ligature glyph (N-1 carets).
- **Counters**: hint counter masks (hintmask counters for CJK).
- **Variants / Extended shapes** (MATH): vertical and horizontal size variants and assembly parts with connector lengths.
- **TeX**: height, depth, subscript/superscript positions.
- **Colour**: a flag colour on the glyph in the font view.
- **TileSize** (?): bounding box for pattern tiles.

### A6. Find Problems (every check)
→ Element › Find Problems: tick the checks and thresholds, then OK. FF selects the offending glyphs and, when you step through them, highlights the points involved. The "near" tolerance defaults to 3 em-units.
- **Points**
  - Non-integral coordinates.
  - X near ¤ / Y near ¤: points almost on a value.
  - Y near standard heights: 0, x-height, cap, ascender, descender, but not exactly on them.
  - Control points near horizontal, vertical or italic.
  - Control points beyond spline: handle projects past the next on-curve point.
  - Irrelevant control points: handle shorter than factor × segment.
  - Points too close: overlapping or duplicate points.
  - Points too far: coordinate delta greater than 32767.
  - Points near hint edges.
- **Paths**
  - Open paths.
  - Intersecting paths: self-intersection or overlaps.
  - Edges near horizontal, vertical or italic.
  - Path direction: wrong orientation.
  - Missing extrema.
  - More points than N (default 1500).
- **References**
  - Flipped references.
  - Refs with bad TTF transformation matrices: TrueType allows only a limited range of scale and rotate.
  - Mixed contours and references.
  - Refs with bad PS matrices: PS allows translate only.
  - Refs deeper than N (default 10).
  - Refs with out-of-date point matching.
- **Hints**
  - Hints controlling no points.
  - Hint width near ¤.
  - Almost stem3 hint; show exact stem3.
  - More hints than N (default 96).
  - Overlapped hints.
- **ATT** (OpenType)
  - Missing glyph names in substitutions.
  - Missing scripts in features (lookups that apply to no script).
  - Substitutions that output empty glyphs.
  - Incomplete mark-to-base subtables (a base glyph lacks an anchor for a mark class).
- **CID**: CIDs defined twice; undefined CIDs.
- **BB (bounding box)**: glyph BBox above, below, right of or left of a value; catches stray points.
- **Random**
  - Missing bitmaps.
  - Bitmap/outline advance mismatch.
  - Multiple Unicode (one code point on several glyphs).
  - Multiple names.
  - Unicode/name mismatch (e.g. `A` mapped to U+0042).
  - Check advance = ¤ (monospace check).
  - Check vertical advance = ¤.
- Logic: each check is a direct geometric test per point or segment against a tolerance. Selection in the font view is the "report". It is a filter, not a fixer, apart from the per-item Fix button in Validate.

### A6a. Validate (definite errors)
→ Element › Validate: a window lists each glyph's errors. Click a glyph to open it at the problem; right-click to fix where possible. Results are cached and re-validated on change.
- Open contours.
- Self-intersecting or intersecting paths.
- Wrong contour direction.
- Flipped references.
- Missing extrema (with a small-curve exception).
- Coordinate deltas greater than 32767.
- Substitutions referring to missing glyphs.
- PostScript only: more than 1500 points per glyph, more than 96 hints, and glyph names over 31 chars or not matching [A-Za-z0-9_.].
- TrueType only: non-integer coordinates.
- Missing anchors: a glyph in an anchor subtable lacks some class.
- Duplicate glyph names; duplicate Unicode values.
- Bad OS/2 version.
- Also checks (?): too many points in a TrueType glyph against maxp, overlapping hints, bad blue values (BlueValues count, odd number, overlapping zones).

### A7. Hints menu
- AutoHint → PostScript stem hints (H, V and diagonal stems), with hint substitution and counter hints.
- Hint Substitution Pts → computes hintmask changes.
- Auto Counter → counter hint groups (for CJK and stem3).
- Don't AutoHint → per-glyph flag.
- AutoInstr → generates TrueType instructions from the PS hints (FF's own instructor; quadratic fonts only).
- Edit Instructions… → assembly-like TT instruction editor per glyph, with a parse and validate step.
- Edit fpgm / prep / cvt / maxp → font-level TT program tables; cvt entries can carry comments.
- Debug… → TrueType bytecode debugger built on FreeType. It steps instructions, shows the stack, storage, CVT, points (original vs fitted), twilight zone and graphics state at a chosen ppem and dpi.
- Suggest Deltas… → finds pixels where gridfitting makes "ugly" stray pixels or dropouts at given sizes and suggests DELTAP instructions.
- Remove Instr Tables, Clear Hints, Clear Instructions, Clear HStem/VStem/DStem.
- Add HHint / VHint / DHint (from selected points); Create HHint / VHint (numeric).
- Review Hints → list and edit hints numerically.
- Histograms → HStem, VStem and BlueValues histograms over the selected glyphs, used to choose StdHW/StdVW and blue zones. Click a bar to set it.
- External alternative: users commonly run `ttfautohint` (FF can call it if installed (?)) or `psautohint`/`otfautohint`.

### A8. Encoding menu
- Reencode → ISO-8859-x, Unicode BMP, Unicode full, Adobe Standard, MacRoman, Win, KOI8, JIS, Big5, GB2312, KSC5601, Johab, custom, glyph order and many others.
- Compact → hides empty slots (toggle).
- Force Encoding → renames glyphs to match an encoding without moving them.
- Add Encoding Slots… → extra unencoded slots.
- Remove Unused Slots.
- Detach Glyphs / Detach & Remove Glyphs… → unencode, or unencode and delete.
- Add Encoding Name… → from the iconv database.
- Load Encoding… → user-defined encodings, one-byte only.
- Make from Font… → saves the current ordering as a named encoding.
- Remove Encoding….
- Display by Groups… / Define Groups… → user-defined glyph groups that filter the font view (a saved selection, like FontLab's filters).
- Save NameList of Font… / Load NameList… / Rename Glyphs… → namelists map Unicode to names (AGL, AGLFN, Adobe, production names, uniXXXX, plus user lists).
- Create Named Glyphs… → creates empty glyphs from a text list of names (character-set import).

### A9. Lookups, features, anchors, kerning (OpenType layout)
→ Font Info › Lookups (or Metrics View, Glyph Info). Each lookup has a type, flags (RightToLeft, IgnoreBaseGlyphs, IgnoreLigatures, IgnoreMarks, Mark class filter, Mark set), Feature/Script/Language tags and one or more subtables.
- **GSUB lookup types**:
  - Single (1): one-to-one, e.g. smcp, onum, ss01, with "Default using suffix" to auto-fill from `.sc` names.
  - Multiple (2): one-to-many (decomposition).
  - Alternate (3): one-to-set (aalt, salt) for UI choice.
  - Ligature (4): many-to-one (liga, dlig, rlig).
  - Contextual chaining (6): glyph-, class- or coverage-based rules with backtrack, input and lookahead.
  - Contextual (5) and Reverse chaining single (8) for Arabic/Nastaliq.
  - Extension (7) is handled automatically on output.
- **GPOS lookup types**:
  - Single positioning (1).
  - Pair positioning (2): kerning as glyph pairs or kerning classes (class matrix).
  - Cursive attachment (3): entry and exit anchors (Arabic/Nastaliq joining).
  - Mark-to-base (4), Mark-to-ligature (5, per-component anchors), Mark-to-mark (6).
  - Contextual (7) and chained contextual (8).
- **AAT / Apple** (Mac): `morx` (indic rearrangement, contextual glyph substitution, ligatures, non-contextual, insertion state machines), `kern` state tables, `feat`, `opbd`, `prop`, `lcar` and the state-machine editor; Mac feature setting names.
- **Anchor classes** → defined per mark subtable. Anchors are added in the glyph view with Point › Add Anchor (pick the class and type base, mark, base-ligature with a component index, base-mark, entry or exit). Anchor Control (View) previews any mark on any base and lets you drag the anchor while seeing the combination. "Anchor Glyph at Point" shows the base attached to the mark live.
- **Kerning** (pair subtable dialog) → kerning pairs list, or kerning by classes as a matrix with first-class and second-class columns. Classes can be auto-generated by similarity of side profile ("Guess" / Autokern-built classes with a threshold). Auto Kern fills values. Each subtable can be RTL.
- **Kern Pair Closeup** → a dialog showing one pair enlarged, step through every pair in the font.
- **Ligature carets** → set in Glyph Info › Lig. Carets, or drag the caret lines shown in the glyph view of a ligature glyph (?).
- **Feature-file I/O** → File › Merge Feature Info (import `.fea`), and in the Lookups pane Save Feature File (export `.fea` for all lookups or one).
- **Show ATT** (View) → a tree browser of every GSUB/GPOS/GDEF/morx/kern structure in the font.
- **Display Substitutions** → the font view shows each glyph as transformed by a chosen substitution (preview what `smcp` produces).
- **Combinations** (View) → Kern Pairs, Anchored Pairs and Ligatures listing windows.

### A10. Metrics menu and Metrics View
- Center in Width → equal side bearings. Thirds in Width → LSB:RSB = 1:2 (?).
- Set Width… / Set LBearing… / Set RBearing… → set to a value, increment, scale %, or set from another glyph (?).
- Set Vertical Advance….
- Auto Width… → see the logic note below. Its parameters are Separation and Min/Max sidebearing. It operates per script over the selected glyphs.
- Kern By Classes… → opens the kerning-class subtable chooser. VKern By Classes; VKern From HKern (rotates for vertical text); Remove All Kern Pairs; Remove All VKern Pairs.
- Kern Pair Closeup….
- **Metrics View**:
  - Type text in a field (with `/glyphname` escapes). Choose script, language and the active features (checkbox list), set the size and toggle vertical or RTL mode.
  - Drag a glyph's right edge to change its width; drag the glyph to change its LSB; drag the gap or the kern handle between two glyphs to kern.
  - The table below shows Name, Width, LBearing, RBearing and Kern, all editable; type `=a` to copy.
  - Choose which kerning subtable receives new pairs, and whether they are class or pair kerning.
  - Bitmap or anti-aliased preview (?).
  - Drag-drop of glyphs from the font view.
- Logic, **Auto Width**:
  - Per script, it considers all pairs of selected glyphs and computes an *optical separation*.
  - It sets LSB and RSB so that the optical gap between neighbours equals Separation.
  - Side bearings are clamped by Min/Max.
  - Accented glyphs that are references inherit from their base (do not run it on them directly).
- Logic, **Auto Kern** (now inside the kerning subtable dialog):
  - It estimates the optical separation of the pair by comparing the right profile of glyph 1 and the left profile of glyph 2, sampled in ~1/100-em height bands with the bounding boxes adjacent.
  - It takes a weighted average of the horizontal gaps over the vertically overlapping range. Narrower gaps get more weight via a `denom` term, default em/50.
  - It assumes separation changes linearly with the kern value and solves for the kern that reaches the target separation.
  - A threshold drops small kerns. With "Only kern glyphs closer" it only produces negative kerns (?).
  - `fontforge.registerGlyphSeparationHook` lets Python replace the separation estimator.
  - Class autokerning first groups glyphs whose profiles are within a similarity threshold.

### A11. CID menu (CID-keyed CJK fonts)
- Convert to CID → turns a font into a CID-keyed font with a Registry-Ordering-Supplement such as Adobe-Japan1-6.
- Convert by CMap → converts using a CMap file.
- Flatten / Flatten by CMap → back to a normal font.
- Insert Font / Insert Empty Font / Remove Font → manage sub-fonts (FDArray: Kanji, Kana, Alphabetic…), each with its own private dict (hint zones).
- Change Supplement → bump the supplement number.
- CID Font Info → top-level info versus sub-font info.
- The Font View shows a CID per slot. CID mapping files (cidmap) are needed to show Unicode.

### A12. MM menu (Multiple Master / Apple variations)
- Create MM… → Adobe Multiple Master Type 1: up to 4 axes and 16 masters, axis names and ranges, design-to-normalised mapping, named instances, NDV/CDV PostScript routines.
- MM Validity Check → verifies master compatibility (point counts, hints, references).
- MM Info… → edit axes, masters and instances.
- Blend to New Font… → creates a static instance at given coordinates.
- Change Default Weights… → changes the default instance.
- Apple distortable fonts (TrueType GX `fvar`/`gvar`/`avar`/`cvar`) are supported through the same dialog.
- Limitation: there is no OpenType 1.8 variable-font authoring workflow (designspace, CFF2, `HVAR`, `STAT`) comparable to Glyphs or FontLab. Users export UFOs and run fontmake.

### A13. Window and View menus
- **Window**:
  - New Font Window, New Glyph Window, New Metrics Window.
  - Warnings window (log), Show Python console (?).
  - List of open windows.
- **View**:
  - Fit; Zoom in/out.
  - Next/Prev glyph; Next/Prev defined glyph; Former glyph; Goto (name or unicode).
  - Insert Glyph Before/After (Metrics View); Replace Glyph.
  - Layers.
  - Find In Font View; Show ATT; Display Substitutions; Combinations (kern pairs, anchored pairs, ligatures).
  - Label Glyph By (glyph, name, unicode, encoding hex).
  - View H/V metrics overlays; 32×8, 16×4 and 8×2 cell windows; 24–96 px outline cell size.
  - Anti-alias; Vertical; Fit to Em; Bitmap magnification.
  - Show/Hide Grid; Number Points (none, TrueType point numbers, PS numbers, SVG); Show Grid Fit (live TT rasterisation preview at a ppem); bigger/smaller point size.
  - Show Control Point Info.
  - Mark Extrema; Mark Points of Inflection; Almost horizontal/vertical lines and curves (highlighted in a warning colour); Define "Almost" (angle tolerance).
  - Side bearings (show numbers); Fill (filled preview of the outline); Preview mode.
  - Palettes: Tools, Layers, Shades, Dock Palettes.
  - Glyph Tabs; Rulers.
  - Horizontal/Vertical/Diagonal hints; BlueValues, FamilyBlues and Anchors overlays; Horizontal/Vertical metrics; Snap Outlines to Pixel Grid.

### A14. Print / specimen
→ File › Print:
- Full Font Display → a waterfall of all glyphs.
- Full Glyph Display → each glyph large with metrics.
- Multi Size Glyph Display → one glyph at many sizes.
- Sample Text → your own text, with features and lookups applied, in chosen sizes.
- Output: printer via lp/lpr, PostScript file or PDF file.
- Paper size and orientation.

### A15. Import / export formats
- **Read fonts**:
  - Outline formats: SFD/SFDIR, UFO 2/3 (+ `.designspace` partial (?)), TTF, OTF (CFF), TTC/OTC, WOFF, WOFF2 (if built with it), dfont/suitcase, PFA/PFB, PS Type 0/1/3/42, CFF bare, CID-keyed, SVG font, PDF (extracts embedded fonts), Ikarus IK, Glyphs `.glyphs` (? partial), FON/FNT, OpenType SVG/COLR (only partially; colour layers not editable (?)).
  - Bitmap formats: BDF, PCF, PK/GF (TeX), NFNT, Win FNT/FON, BMAP inside TTF (EBDT/bdat/sbix (?)), X11 PCF.
- **Glyph import**:
  - Images: PNG, JPG, GIF (?), BMP, XBM, XPM, TIFF (?), into the background (template naming `uni*.png` for batch import).
  - Outlines: EPS/PS, SVG, PDF page, FIG, Glif.
- **Glyph export**: EPS, SVG, PDF, PNG/XBM/BMP bitmap, Glif, Plate file, FIG (?).
- **Font output** (Generate Fonts): PS Type 1 (binary or ascii), Type 1 multiple master, Type 3, Type 0, Type 42, CFF bare, CID-keyed (CFF/Type1 (?)), TrueType, TrueType (Symbol), TrueType (Mac dfont), OpenType (CFF), OpenType CID, SVG font, WOFF, WOFF2, UFO 2/3, Unicode Font Object, plus bitmap-only sfnt, BDF, PCF (?), NFNT, Win FNT.

### A16. Generate Fonts options
- Choose the outline format and bitmap format (with the list of pixel sizes); "No outline/bitmap font" is an option.
- Validate before saving → blocks or warns on errors.
- Output AFM, PFM, TFM/ENC, OFM.
- Hints: Round, Hints (include PS hints), Flex hints, Hint substitution, First (?).
- TrueType instructions (output instructions or not).
- Old-style 'kern' table; Apple ('morx' etc.), OpenType (GSUB/GPOS/GDEF) or both; Dummy 'DSIG' table.
- Output glyph map (a `.g2n` file of glyph ID to name); PS glyph names (post table version 2 versus 3); Old-style `os2` versions.
- Embedded TeX table; FontLog; "Don't include font names in output"; Symbol cmap.
- Namelist for production names (rename on output, e.g. uniXXXX); TTC options.
- WOFF metadata; sfnt revision.
- Output to a different encoding (?).
- "Generate for a family" (Mac) / TTC.

### A17. Scripting and automation
- Python API: `fontforge.open/font/glyph/layer/contour/point/selection/lookup/…`, `psMat` for matrices, a standalone module (`import fontforge`), `fontforge -lang=py -script`.
- Legacy FontForge scripting language (`.pe`).
- Plugins (Python), Tools menu entries, `registerMenuItem`, `registerImportExport`, glyph-separation hooks, init scripts.
- Command-line batch conversion, e.g. `fontforge -c 'open(argv[1]).generate(argv[2])'`.
- Logic: most GUI commands map 1:1 to Python methods, so GlyphScopeX's command palette can mirror this model (command ID → function → undoable).

### A18. Limitations and complaints
Sources:
- https://lwn.net/Articles/684970/
- https://lwn.net/Articles/566055/
- https://typedrawers.com/discussion/comment/33839 (freezes)
- https://typedrawers.com/discussion/comment/12192
- https://wiki.ubuntu.com/FontforgeImprovements
- https://fontforge.org/docs/faq.html
- GitHub issues sorted by reactions: https://github.com/fontforge/fontforge/issues?q=is%3Aissue+is%3Aopen+sort%3Areactions-%2B1-desc

**UI and UX**
- Dated, non-native GDraw widget toolkit. The FAQ has entries on why it uses non-standard widgets and on the grey background that "distresses" users. Menus, fonts and dialogs look like 1990s X11.
- No high-DPI support (#2483), no Wayland (#3295; it fails to start on KDE Plasma Wayland, #5368), no native open/save dialogs on Windows (#3987). macOS Gatekeeper refuses the unsigned app (#5112).
- Dozens of floating windows (font view, glyph windows, metrics windows, dialogs); no single-window workspace. Palettes detach and get lost.
- Huge modal dialogs: Font Info has 20+ tabs, and the Lookups/subtable dialogs are notorious. Feature editing requires understanding the lookup → subtable → feature/script/lang model; there is no plain `.fea` code editor as the primary UI.
- Hidden numeric info: you need Get Info to see coordinates. Wishlists asked for point coordinates on the canvas.
- Terminology is inconsistent (Char Info vs Glyph Info, "Element" menu for everything) and commands are buried. For example, Center in Width is under Metrics, and users wanted it under Element › Align (#283).
- Keyboard and mouse conventions differ from Illustrator, FontLab and Glyphs. There is no Space-drag pan in older versions (?) and no configurable shortcuts UI. Undo is per glyph, and dragging floods the undo stack (#2648).
- No onboarding. The documentation is extensive but old (many pages still describe the 2000s UI).

**Stability and performance**
- Crashes and freezes on complex glyphs (TypeDrawers: a newer version freezes on glyphs with many nodes). There are pixman "Invalid rectangle" crashes (#3579) and crashes in boolean ops and Expand Stroke edge cases (?).
- Slow on large CJK fonts. Noto Sans CJK / Source Han Sans cannot be opened properly (#1534); cidmap parsing problems (#1582).
- Recovery prompts appear even for fonts open in other processes (#4530). "Save failed" messages give no detail (#3190).

**Missing or weak features users ask for**
- Colour fonts: COLR/CPAL authoring is the top-voted issue (#677). sbix and CBDT editing is weak; SVG-in-OT is limited.
- Modern variable fonts: OpenType 1.8 (#2882), CFF2 (#3544), designspace, STAT/avar2 editing and a masters/axes UI are missing.
- A pip-installable Python module (#4377); quiet script output (#2028).
- SFD files contain timestamps, which makes VCS diffs noisy (#2711).
- Its idea of a valid PostScript name is wrong (#3941).
- A "force integer values" preference (#365).
- Right-click to add a component (#1211); a multiple-weights workflow (#2280).
- No smart components, corner components, brush strokes or parametric features; no live interpolation preview while editing masters.
- No collaborative or cloud editing, no built-in kerning-class UI comparable to FontLab's Classes panel, no kerning by group in the metrics text with exceptions, and no visual feature-code editor.
- Weak spacing workflow: no HT-Letterspacer-style or metric-key (`=n`, `=|o`) linked side bearings. Metrics keys are not native, though scripts exist (?).
- No anchor propagation to composites with live updates, no automatic glyph-set templates (Google Fonts, Adobe Latin) and no "add missing glyphs from a language list" UI.
- Python 2 → 3 migration broke plugins (historical).

**What is good and worth keeping**
- Breadth: Validate and Find Problems, Change Weight/Italic/Condense, Expand Stroke with arbitrary nibs, the TT debugger, MATH table, BASE/JSTF, CID support, Compare Fonts, shape Find/Replace, Replace with Reference, Show ATT, histograms for blue zones and stems, and Spiro curves.

---

## Part B: Other editors (only features FontLab/FontForge lack or do better)

### B1. Glyphs 3 (macOS)
Sources:
- https://glyphsapp.com/learn
- https://glyphsapp.com/learn/smart-components
- https://glyphsapp.com/learn/creating-corner-components
- https://glyphsapp.com/learn/alternating-glyph-shapes
- https://handbook.glyphsapp.com/

- **Smart Components**: the component glyph has its own internal axes (e.g. "width" or "height") with layers at the axis extremes. Each placed instance gets sliders, so a serif or stem part stretches without distortion. → Glyph › Smart Glyph Settings, then define axes and set Properties per layer.
- **Corner components**: a glyph named `_corner.xxx` is inserted at a node and follows the path angle and stroke (serifs, ink traps, notches). → right-click a node › Add Corner Component. Scale, alignment and origin are adjustable.
- **Cap components** (`_cap.xxx`): replace a stem end (two nodes) with a cap shape such as rounded terminals or serifs.
- **Segment components** (`_segment`): a shape stretched along an open path, e.g. brush texture.
- **Brush components** (`_brush`): a shape repeated along a path.
- **Stroke / Line widths**: paths can be open "strokes" with a width, height and cap. They expand on export as a live, non-destructive stroke.
- **Brace layers** `{wght}` and **bracket layers** `[min ‹ wght]`: an intermediate master for one glyph only (brace), and alternate glyph shapes in part of the design space (bracket: the `$` bar disappears in Bold). These compile to `gvar` plus a `rvrn`/FeatureVariations GSUB.
- **Alternate / colour layers**:
  - Color Palette layers (COLRv0/CPAL), Color layers (COLRv1 gradients), Icon/SVG layers and sbix/CBDT image layers, each authored as layers of the same glyph.
  - The **Palette** sidebar shows the colour index per layer.
  - (Note: the requested "palette" may mean the Glyphs right-side Palette pane, which holds the Dimensions, Fit Curve, Align, Transformations, Variations and Layers panels. These are always-visible, collapsible tool panels instead of modal dialogs.)
- **Text tool / Edit view**: the main editing canvas is a text line. Type any string (with `/name` escapes) and edit any glyph in place within context; double-click switches the active glyph. A Preview area below renders at any size and instance.
- **Kerning UX in Edit view**:
  - Text tool plus Alt/Ctrl+arrow keys kerns the pair at the cursor (group kerning by default, Alt for exceptions).
  - The lock icon marks a pair as a group or an exception.
  - The kerning window lists all pairs with filters.
  - "Show kerning groups" colouring and a kern value bubble show between glyphs.
  - Numbers appear inline under glyphs (sidebearings, width) and are directly editable.
- **Metrics keys**: an LSB or RSB field accepts `=n`, `=|n` (mirror RSB of n), `=o+10` or `=H*1.1`; red highlights mark out-of-sync keys; Glyph › Update Metrics.
- **Automatic Alignment** of components: composites auto-align on anchors and stay in sync with live widths. Anchors are generated from a glyph database (`Glyph › Set Anchors`).
- **Glyph database** (GlyphData.xml): category, subcategory, script, production name, decomposition, anchors and sorting. It drives auto-naming, auto-features, composite building and "Add Glyphs" by name or language (Sidebar language filters show "missing" glyphs per language).
- **Automatic feature code**: `liga`, `smcp`, `c2sc`, `frac`, `onum`, `locl`, `ccmp`, `mark`/`mkmk`, `kern`, `aalt` and more are generated from glyph names and suffixes (`.sc`, `.ss01`, `_f_i`). Manual `.fea` is supported with Glyphs-specific tokens (`$[...]` (?)).
- **Filters** (Filter menu, non-destructive via Custom Parameters):
  - Offset Curve (with position: "make stroke", auto-stroke).
  - Roughen; Round Corners; Hatch outline; Extrude (?).
  - Remove Overlap; Correct Path Direction; Add Extremes; Tidy Up Paths (?).
  - Transformations panel; Interpolation; Fix Compatibility.
  - Plugins such as "Noodler" and "Interpolate Shapes".
  - Any filter can run at export as a Custom Parameter (`Filter` / `PreFilter`) on instances.
- **Instances and Custom Parameters**: export rules per instance (rename glyphs, remove glyphs, add features, `Rename Glyphs`, `Decompose Glyphs`, `Glyph Order`, `Name Table Entry`, autohint settings, axis location), all text-editable.
- **Master compatibility**: the "Show Master Compatibility" overlay colours nodes, and the interpolation preview previews instances live in the Edit view.
- **Variable font export** with STAT, avar, axis mappings, virtual masters and `Axis Location`.
- **Shape-level tools**: Knife, Measurement (live distances along the line), Annotation tool (notes, arrows and circles on the glyph), Primitives (rectangle, ellipse, round corners), Rotate, Scale, Pencil, Fit Curve (handle-tension presets), Tunni lines (handle balancing via a midline), Harmonise, Open Corner/Reconnect nodes (ink traps), Insert extremes.
- **Plugin Manager / Window › Plugin Manager**: one-click install of plugins and scripts from a central list, plus a Python macro panel.
- **Tabs**: multiple Edit-view tabs with text strings and per-tab selected master.
- **Sidebar filters**: by category, language and custom smart filters (stored queries such as "glyphs without anchors").

### B2. RoboFont (macOS, UFO-native)
Sources:
- https://robofont.com/documentation/
- https://robofont.com/documentation/extensions/
- https://extensionstore.robofont.com/
- https://github.com/typemytype/RoboFontExtensions

- **UFO-native**: no proprietary format; files are plain UFO (git-friendly). Generation goes through the ufo2fdk/fontmake-style pipeline (makeotf or ufo2ft).
- **Extensions ecosystem**:
  - Mechanic 2 (an extension manager with an index), the Extension Store (paid) and the RoboFont extension format.
  - Notable extensions:
    - Batch (generate many fonts).
    - Prepolator (pre-interpolation compatibility fixer).
    - MetricsMachine (kerning).
    - Glyph Construction (text recipes for composites).
    - Word-o-Mat (word lists from a glyph set).
    - ShowSparks (?).
    - Outliner (offset curves).
    - Ramsay St. (neighbour glyphs shown in the glyph window).
    - Overlay UFOs.
    - EditThatNextMaster.
    - Designspace Editor / Skateboard / Superpolator (interpolation preview).
    - Speed Punk (curvature combs).
    - Batch Font Renamer (?), Mojo dashboards, GlyphBrowser.
    - Theme Manager.
    - Boolean Glyph.
  - Users rely on this instead of built-in features.
- **Beam**: in the glyph window, a horizontal (or angled) measurement line you drag across the glyph. It shows the distances between all intersections at that height, which is great for checking stem thickness and overshoots. Shift-drag constrains (?).
- **Glyph cell (font overview cell)**: cells show the glyph with configurable markers (mark colour, unicode, template-glyph ghost for missing glyphs, layers). A "template glyph" displays a ghost of a not-yet-created glyph from the character set, and clicking it creates the glyph. Smart Sets (saved queries) group glyphs.
- **Smart Sets**: saved searches (by name, unicode, mark colour or custom query) in a sidebar.
- **Scripting window** with a full Python API (fontParts, mojo), event observers (subscriber API) and custom UI (vanilla, EZUI). Every tool is subclassable (BaseEventTool).
- **Space Center**: a text-spacing window with editable widths and margins inline under each glyph, controls for line height, beam and "show kerning", and multiple lines.
- **Kern Center** (built-in, basic) plus MetricsMachine for serious kerning with groups and exceptions.

### B3. Fontra (browser, open source)
Sources:
- https://fontra.xyz
- https://docs.fontra.xyz
- https://github.com/googlefonts/fontra
- ATypI 2023 talk (slides linked from fontra.xyz)

- **Runs in the browser**: a Python backend serves fonts over a websocket and a JS front end edits them. Fontra Pak bundles it for Mac and Windows; it can also run as a server for teams. Directly relevant architecture reference for GlyphScopeX.
- **Variable-first**: the axis and source model is primary. Any glyph can have **local (glyph-level) axes and sources**, so it can be variable along axes the font doesn't have. Sources can be placed anywhere in design space, and a live slider shows the interpolated result while editing (edit "at" an interpolated location; Fontra asks which source to modify, or makes a new source).
- **Variable components**: components carry transformation *and* axis-location values for the component's own glyph axes, plus a rotation/skew/tCenter transform that can itself vary. Used heavily in RCJK (Chinese, Japanese, Korean) where radicals are variable components. Saved to the `VARC` table (OpenType variable components, proposed for avar2-era specs) (?).
- **Collaboration**: multiple users connected to the same server see each other's edits in real time (change messages broadcast through the backend).
- **Backends**: `.designspace`+UFO, `.glyphs`/`.glyphspackage` (fontra-glyphs), RCJK (fontra-rcjk, Robo-CJK server and git), `.fontra` (its native JSON per-glyph files), and TTF/OTF read-only. Export uses fontra-compile (fast Rust or Python compiler) or fontmake.
- **UI**:
  - Sidebar panels: Glyph search, Designspace navigation (axis sliders), Selection info (numeric point, component and anchor info), Related glyphs & characters, Text entry, Reference font (overlay any system or web font for comparison), Glyph notes, User settings.
  - A canvas text line edits multiple glyphs in context.
  - Edit tools: pointer, pen, knife, shape tools, hand.
  - Font overview, font info and axis editor; Clipboard as SVG/glif/JSON.
- **Undo** is per glyph with change-tracking messages (patches), which suits collaborative OT-like sync.
- **Reference font** panel: drop in any font file and show it behind the glyph. Useful for reworking existing designs.

### B4. Glyphr Studio (browser, free)
Sources:
- https://www.glyphrstudio.com/
- https://github.com/glyphr-studio/Glyphr-Studio-2

- Runs entirely client-side in the browser; v2 (2023+) is a rewrite.
- **Beginner-friendly**: a "Project" start page with templates; a guided first run; a simple left nav with Characters, Ligatures, Components, Kerning, Settings and Export.
- **Components** (called "component roots") with live linking and "Link to Glyph" usage lists.
- **Ligatures page**: create a ligature by typing its sequence, which auto-generates `liga` on export.
- **Kerning page**: simple left/right groups with a value; a live preview string.
- **Live preview panel** (test drive): type text with the font and adjust size, line gap and kerning toggle; updates immediately.
- **Import**: SVG paste or drag onto a glyph; open OTF/TTF/SVG font. **Export**: OTF (via opentype.js) and SVG font.
- **Guides**: per-project guides and a "chooser" for glyph ranges (Unicode block checklists to enable).
- **Contextual characters** (v2 (?)): simple contextual alternates without writing `.fea`.
- Limitations: no hinting, no variable fonts and limited OpenType. Useful as a UX reference for approachability.

### B5. BirdFont (desktop, GPL)
Sources:
- https://birdfont.org/
- https://github.com/johanmattssonm/birdfont

- **Stroke-based drawing**: you draw with stroke width, and it converts to outline on export. Has a "Create outline from stroke" step.
- **Tracing**: auto-trace a background image with a quality slider. A **camera/scan import** splits a sheet of hand-drawn glyphs into glyph backgrounds (?).
- **Spacing classes**: assign glyphs to share sidebearings (e.g. `n` ↔ `h` ↔ `m`), so spacing changes propagate.
- **Kerning tool**: drag pairs in a text line, with automatic class kerning.
- Exports TTF, EOT, SVG font; imports SVG and PDF outlines (Inkscape/Illustrator workflow).
- **Tab interface**: every glyph opens in a tab. Has a simple menu and Overview grid.
- Complaint (LWN 2013): coordinates are not shown anywhere.

### B6. FontStruct (browser, modular)
Sources:
- https://fontstruct.com/
- https://fontstruct.com/help

- **Grid "bricks"**: you paint glyphs on a grid with a palette of modular shapes (squares, quarter circles, slopes, ink-trap pieces). It is a pixel-font-like construction that outputs vector TTF.
- **Brick palette, filled or empty, rotate and flip**; "Composite bricks" and "Expert mode" for custom fine-grid bricks.
- **Clone from another FontStruct**; community sharing, licensing choice (CC), commenting, "Top" lists.
- Live preview; automatic spacing (the advance = grid columns used plus letterspacing setting).
- UX lesson: constraint-based building makes complete fonts achievable for beginners in hours.

### B7. Calligraphr (browser, handwriting)
Sources:
- https://www.calligraphr.com/
- https://www.calligraphr.com/en/help/

- **Template generator**: choose glyph sets (minimal English, Latin extended, punctuation, numbers, ligatures, custom characters), then download a printable PDF/PNG template with one box per character, helper lines (baseline, x-height) and registration marks.
- **Scan and upload**: the system detects the registration marks, crops each box, vectorises it (traces) and assigns it to the glyph. **Multiple variants per character**: the font randomly cycles alternates via `calt` (pseudo-random) to mimic handwriting.
- **Per-glyph edit**: baseline offset, size, erase/draw touch-ups (an editor with brush tools), and spacing settings for the whole font.
- **Ligatures** via the template (two-letter boxes).
- Export TTF/OTF. Paid tier for more glyphs, variants and ligatures.
- UX lesson: "template → scan → font" is the fastest path for non-designers. A browser editor could generate the template PDF and do the auto-slicing and tracing locally (potrace in WASM).

### B8. Type 3.2 (cr8 software, Mac/Win)
Sources:
- https://www.cr8software.net/type.html
- (?) limited online docs

- A **single-window** editor with a font window, glyph editor, OpenType features editor and kerning in one UI. Cheap and beginner-friendly.
- **OpenType feature wizard**: pick features from a list and choose substitutions in a GUI rather than code (?).
- **Auto-kerning with a quality slider** and kerning classes; **auto-spacing** (?).
- **Colour fonts**: SVG-in-OT and COLR authoring (Type 3.2 supports colour glyphs (?)).
- **Hinting via ttfautohint** integration (?).
- **Variable fonts** generation from masters (Type 3.2.x (?)).
- Imports TTF/OTF/PFB/SVG/DXF/EPS; exports TTF/OTF/WOFF/WOFF2/EOT/SVG.

### B9. Prototypo / Metapolator (parametric)
Sources:
- https://github.com/byte-foundry/prototypo
- https://github.com/metapolator/metapolator
- http://metafont.org (background)

- **Prototypo** (2014–2019, now open source):
  - Fonts are generated from skeletons plus parameters.
  - Sliders control x-height, cap height, ascender, descender, width, thickness, contrast, serif width, height, curvature, roundness, overshoot, aperture, slant, spacing and more; all glyphs update live.
  - Individual glyphs can be tweaked by dragging skeleton points.
  - Template families include Elzevir (serif), Grotesk and Fell (?).
  - Exports OTF.
- **Metapolator**: a browser parametric tool built on Metafont/MetaPost concepts. It defines pens and skeletons (centre-line plus width per point, angle) from existing UFO masters and can interpolate and extrapolate whole families with "metapolation" (many masters along parametric axes).
- Relevance: a "Parametric starter" in GlyphScopeX could generate a base Latin from a handful of sliders, as a starting point for new fonts. Stroke-skeleton fonts (centre-line plus nib) are also how monoline, CJK and handwriting fonts are efficiently built.

### B10. Font Bakery / fontspector (QA)
Sources:
- https://github.com/fonttools/fontbakery
- https://font-bakery.readthedocs.io/en/stable/fontbakery/profiles/universal.html
- https://font-bakery.readthedocs.io/en/stable/fontbakery/profiles/googlefonts.html
- https://googlefonts.github.io/gf-guide/qa.html
- https://github.com/fonttools/fontspector (Rust rewrite)

Profiles: `opentype` (spec conformance), `universal` (community best practice, includes opentype), `googlefonts` (largest, includes universal), `adobefonts`, `fontwerk`, `typenetwork`, `microsoft` (?), `iso15008` (in-car legibility). IDs use the `profile/check` form since 0.13 (e.g. `opentype/unitsperem`). The most important checks for an editor's built-in QA panel:
- **Naming / name table**:
  - `name/family_and_style_max_length`, `opentype/family/max_4_fonts_per_family_name`, `name/no_copyright_on_description`, `name/trailing_spaces`, `name/match_familyname_fullfont`.
  - `opentype/postscript_name` (valid chars, ≤63), `googlefonts/name/rfn` (no Reserved Font Name), `name/italic_names`.
  - `fsselection` / `mac_style` consistency with the style name; `opentype/name/postscript_vs_cff`.
- **Metrics**:
  - `opentype/unitsperem` (16–16384, prefer 1000/2048).
  - `family/vertical_metrics` consistent across the family.
  - `linegaps` (hhea/typo linegap = 0 for GF).
  - `vertical_metrics_regressions`; `os2_metrics_match_hhea`.
  - `typoascender_exceeds_Agrave` (?); `win_ascent_and_descent` (cover yMax/yMin, avoid clipping).
  - `opentype/xavgcharwidth`; `monospace` (isFixedPitch / panose / advance consistency).
  - `opentype/caret_slope` (italic angle vs hhea caret).
- **Outlines** (`outline_*`):
  - `outline_alignment_miss` (points just off baseline, x-height, cap; the same idea as FF "Y near standard heights").
  - `outline_short_segments`; `outline_colinear_vectors`; `outline_jaggy_segments` (very sharp angles); `outline_semi_vertical` (near-H/V lines); `outline_direction` (?).
  - `contour_count` (against expected counts for common glyphs, e.g. `o` = 2).
  - `overlapping_path_segments`; `opentype/points_out_of_bounds`; `integer_ppem_if_hinted`.
- **Glyph set and cmap**:
  - `whitespace_glyphs` (space, nbsp present); `whitespace_widths` (space = nbsp); `whitespace_ink` (no ink in spaces).
  - `mandatory_glyphs` (.notdef first, not empty); `valid_glyphnames` (production names); `unique_glyphnames`.
  - `googlefonts/glyph_coverage` (GF Latin Core); `missing_small_caps_glyphs`; `cjk_chws_feature`; `unreachable_glyphs`.
  - `case_mapping` (upper/lower pairs both present); `soft_dotted` (i/j with combining marks); `legacy_accents` (prefer combining marks over spacing ones in composites).
- **OpenType layout**:
  - `gdef_spacing_marks`, `gdef_mark_chars`, `gdef_non_mark_chars` (GDEF class must match Unicode category); `ligature_carets` (carets defined for ligatures); `kerning_for_non_ligated_sequences`.
  - `kern_table` (legacy kern only if format 0, no conflicting); `opentype/layout_valid_feature_tags`, `layout_valid_script_tags`, `layout_valid_language_tags`.
  - `gpos_kerning_info`; `dotted_circle` (and Indic shaping fallback); `arabic_spacing_symbols`; `arabic_high_hamza`.
  - `mark_chars` placement; `stylisticset_description` (ssXX names defined); `smart_dropout`; `tabular_kerning` (no kerning between tabular figures); `alt_caron` (Czech/Slovak caron shape).
- **Variable fonts**:
  - `opentype/fvar/regular_coords_correct`; `varfont/bold_wght_coord`; `fvar/wght_valid_range`, `wdth`, `slnt`, `ital` ranges.
  - `STAT_strings`, `STAT_in_statics`; `googlefonts/STAT/axis_order`; `varfont/same_size_instance_records`; `varfont/consistent_axes`.
  - `avar`/`fvar` axis registration; `varfont_duplicate_instance_names`; `varfont/stat_axis_record_for_each_axis`; `instances_in_names` (?).
- **Hinting and rendering**:
  - `opentype/gasp`; `smart_dropout`; `hinting_impact` (size gain); `integer_ppem_if_hinted`.
  - `googlefonts/hinting/ttfautohint_version`; `freetype_rasterizer` (renders without errors).
  - `ots` (OpenType Sanitizer passes; browsers reject fonts that fail).
- **Meta and licensing**:
  - `googlefonts/license/OFL_copyright`, `OFL_body_text`, `name/license_url`, `fstype` (must be 0, installable, for GF).
  - `vendor_id`; `font_version` (head vs name); `opentype/dsig` (no DSIG needed); `googlefonts/metadata/*` (METADATA.pb).
  - `fontbakery_version`; `required_tables`; `unwanted_tables` (e.g. FFTM, TTFA, prop, MVAR, DSIG); `no_debugging_tables`.
- **Shaping regression**: `shaping/regression`, `shaping/forbidden`, `shaping/collides` (JSON test strings run through HarfBuzz).
- Relevance: the editor's QA panel should run a JS/WASM subset of these on the compiled font (e.g. through fontspector compiled to WASM (?) or local reimplementations).

### B11. fontTools / fontmake / ufo2ft compile pipeline
Sources:
- https://github.com/googlefonts/fontmake
- https://github.com/googlefonts/ufo2ft
- https://fonttools.readthedocs.io/
- https://github.com/googlefonts/fontc (Rust compiler)

The steps, in order:
1. **Source load**: `.glyphs` → glyphsLib → UFO + `.designspace`; or UFO/designspace directly.
2. **Instantiation** (optional): `fontmake -i` interpolates static instances with fontTools.varLib.instancer or ufoProcessor/mutatorMath.
3. **Preprocessing filters** (ufo2ft `filters`, in this order):
   - Decompose components (CFF needs all decomposed; TT keeps simple ones; "flatten nested components").
   - **Remove overlaps** (skia-pathops or booleanOperations).
   - **Cubic → quadratic** conversion (cu2qu with a max error of ~1 unit, compatible across masters).
   - Reverse contour direction (TT needs clockwise outer).
   - Propagate anchors (to composites).
   - Dotted-circle insertion.
   - Transformations, sorting contours.
   - Flatten components, decompose transformed components.
   - Explode color layers (COLR).
4. **Feature compilation**:
   - `.fea` from the source plus **feature writers** that auto-generate `kern` (from groups and kerning, split by script/direction, with `dist`), `mark`/`mkmk` (from anchors: `top`, `_top` and so on), `curs`, `gdef` (GlyphClassDef from categories, ligature carets from `caret_1` anchors).
   - Compiled with `feaLib` into GSUB/GPOS/GDEF.
5. **Outline compile**:
   - `OutlineTTFCompiler` (glyf/loca, maxp, hmtx) or `OutlineOTFCompiler` (CFF/CFF2 with subroutinization via cffsubr).
   - Builds head, hhea, OS/2, name, post, cmap, vhea/vmtx, GDEF, from `fontinfo.plist` with sensible defaults (`fontInfoData` fallbacks).
6. **Variable build** (`fontmake -o variable`): `varLib.build` merges masters into `fvar`, `gvar`/`CFF2`, `HVAR`, `MVAR`, `STAT` (from the designspace `<axes>`/labels), `avar` (from axis maps, avar2 since v5), `GDEF` var store, GPOS variations, and feature variations (`rvrn`) for bracket/rule layers.
7. **Post-processing**:
   - Rename glyphs to production names (`uniXXXX`, from `public.postscriptNames`); set the post table format.
   - Optional `ttfautohint` / `psautohint` (`otfautohint`).
   - Subroutinize CFF; compress WOFF2 (Brotli, glyf transform).
   - `gftools fix-*` for Google Fonts (fix-nonhinting, fix-fsselection, add gasp, fix dsig, fix weight class).
8. **QA**: Font Bakery/fontspector, `diffenator2` (visual and shaping diff between versions), `ots-sanitize`.
- Note: `fontc` (Rust) is the newer, much faster drop-in compiler used by Google Fonts.
- Relevance: GlyphScopeX can mirror these steps in-browser with opentype.js/fontkit or a WASM fontTools via Pyodide (?). Expose them as explicit, visible "Export pipeline" toggles (decompose, remove overlap, cu2qu, autohint, production names, subset).

### B12. Google Fonts glyph sets
Sources:
- https://github.com/googlefonts/glyphsets
- https://googlefonts.github.io/gf-guide/glyphsets (?)
- https://github.com/googlefonts/gflanguages (language → character data)

- **GF Latin Kernel** → the minimum: ASCII plus a few, for basic English.
- **GF Latin Core** → Western European languages plus common symbols (~330 glyphs incl. €, ‰, ligature-free).
- **GF Latin Plus** → ~ every Latin language with >5 M speakers (Pan-African and Vietnamese partly in Plus/Pro (?)).
- **GF Latin Pro** → full extended Latin: Vietnamese, Pan-African, IPA (?).
- **GF Latin African** and **GF Latin Vietnamese** → script-specific add-ons.
- **GF Latin Beyond** (?) → additional historical and phonetic glyphs.
- **GF Cyrillic Core / Plus / Pro / Historical**, **GF Greek Core / Plus / Pro / Expert / AncientMusicalSymbols** (?).
- **GF Arabic Core / Plus**, **GF Hebrew**, **GF Phonetics**, **GF Transcription** (?).
- Other Noto/GF language-based sets for Indic scripts, including **Bengali** (relevant to this project's Bangla users). The gflanguages data defines `exemplar_chars` (base, auxiliary, marks, numerals, punctuation) for every supported language. The `shaperglot` tool checks whether a font *shapes* a language correctly (not only covers the code points). This includes Bengali reph, conjuncts and ya-phala checks.
- Each set ships as a `.nam` file (Unicode list), a `.glyphs`/`.txt` with production names, and definitions of required features.
- Relevance: the new-font wizard should offer "Start from glyph set: GF Latin Core / Plus / Pro + GF Bengali / Cyrillic…". It would create the empty glyphs with correct names and Unicodes and show a coverage meter per set and per language (like Glyphs' language sidebar). `shaperglot`-style per-language checks would run in the QA panel.

---

## Cross-cutting takeaways for GlyphScopeX
1. One window (font overview ↔ text-line glyph editing ↔ spacing ↔ kerning ↔ features), with dockable right-side panels instead of modal dialogs (Glyphs/Fontra model).
2. Command palette plus every action scriptable and undoable (FF model, modern UX).
3. A Validate/Find Problems/Font Bakery-style QA panel with click-to-jump and auto-fix.
4. Metrics keys and auto-generated features (`mark`, `kern`, `liga`, `smcp`) from names and anchors.
5. Glyph-set templates (GF sets, language coverage) in the new-font flow.
6. Smart, corner and variable components plus live interpolation preview.
7. Non-destructive filters (stroke, round corners, remove overlap) applied at export.
8. Handwriting template → scan → auto-slice → trace flow (Calligraphr) entirely in-browser.
