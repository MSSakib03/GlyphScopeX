# 1. Feature list: everything a font tool needs

Date: 22 Dec 2026. Inputs: `00-current-tool.md` (what GlyphScopeX has), `research/fontlab.md` (FontLab 7/8/9, ~900 features), `research/fontforge-and-others.md` (FontForge, Glyphs 3, RoboFont, Fontra, Glyphr, BirdFont, FontStruct, Calligraphr, Type 3.2, Prototypo, Font Bakery, fontmake, GF glyph sets), `research/users-and-wishes.md` (beginner pain points, most-wanted features, Bangla needs).

Each row is one capability, merged across tools (the same idea in FontLab and FontForge is one row).

- **From**: FL FontLab · FF FontForge · G Glyphs · R RoboFont · Fo Fontra · O other tool · FB Font Bakery · U users/forums
- **Now** (in GlyphScopeX `main` + the engine carried onto `feat/studio`): ✓ has it · ◐ partly · E engine exists, no UI · ✗ missing
- **Plan**: K keep as is · A adopt the tools' way · B build a better way (see `02-design.md`) · S skip (reason in §Z)

## A. App shell and everyday UX

| ID | Capability | From | Now | Plan |
|---|---|---|---|---|
| A01 | One window for the whole job (font grid ↔ text editing ↔ spacing ↔ kerning ↔ features), no floating window soup | G, Fo, U (FF's #1 complaint) | ✗ (Lab is a page of tabs) | B |
| A02 | Tabs for open views (font, several text tabs, features, kerning list) | FL, G, O | ✗ | A |
| A03 | Context inspector (properties of what is selected: glyph, node, component, anchor, guide, pair) | FL property bar, G palette | ◐ | B |
| A04 | Collapsible panel dock on the right, panels pinnable, one-line summary when collapsed | FL8.3 | ✗ | A |
| A05 | Workspaces (Draw, Space & kern, Features, Variable, Production), user-saved | FL | E (prefs) | A |
| A06 | Command palette: every command, glyph, setting and help topic by typing (Ctrl+K) | FL Ctrl+Shift+P, FF→script model | ✗ | B |
| A07 | Menus (File, Edit, Glyph, Contour, Metrics, Font, View, Help) so nothing is palette-only | FL, FF | ✗ | A |
| A08 | Single-key tools, hold-key temporary tool | FL | ✗ | A |
| A09 | Shortcut editor, export/import as JSON, physical-key mode for Bangla keyboards | FL | E | A |
| A10 | Repeat last command (Ctrl+R) | FL | ✗ | A |
| A11 | Number fields with arithmetic, drag-to-scrub, ↑↓ ±1/±10, lever (fine) drag | FL8 | E (numberMath) | A |
| A12 | Undo/redo across the project, keeps selection; history list with named steps; jump back | FL, U | ◐ (list exists in side panel) | B |
| A13 | Per-glyph history: compare and restore earlier states of one glyph | FL9 | ✗ | A |
| A14 | Autosave, saved status always visible, crash recovery, versions (named snapshots) | U #1, FL complaint | ◐ (autosave) | B |
| A15 | Light (ink blue) and dark (deep green) themes, IBM Plex Sans | GSX | ✓ | K |
| A16 | Density: comfortable / compact | U | ✗ | A |
| A17 | Help card on hover / long-press, F1 opens the help page, in-app manual | FL F1, U | ✗ | B |
| A18 | Onboarding: first-run tour, sample project, "what's next" checklist per project | U, Glyphr | ✗ | B |
| A19 | Bangla interface (all strings), English default (taken out in December 2026) | U | E (i18n, partial strings) | B |
| A20 | Phone and tablet: one region at a time, bottom sheets, 44 px targets, nudge pad, two-finger zoom, stylus pressure | U | ◐ (viewer only) | B |
| A21 | Keyboard focus always visible; never type a tool key into a field (FL complaint) | FL complaint | ◐ | B |
| A22 | Output/messages panel (warnings, compile errors, unresolved links) | FL, FF | ✗ | A |
| A23 | Works offline, installable, desktop app, no account, nothing uploaded | GSX | ✓ | K |
| A24 | Preferences with search (editing distances, nudge steps, snapping, display, export defaults) | FL | E | A |

## B. Projects and files

| ID | Capability | From | Now | Plan |
|---|---|---|---|---|
| B01 | Open TTF, OTF, WOFF, WOFF2, TTC/OTC, variable fonts as editable projects | FL, FF | ✓ | K |
| B02 | Open UFO (file/folder/zip), DesignSpace + UFOs | FL, FF, R | ◐ (UFO) | A |
| B03 | Open .glyphs / .glyphspackage, .vfj (FontLab JSON) | FL, Fo | ✗ | S (later) |
| B04 | Native project file (`.gsx`, JSON, one file, diffable) to save/load anywhere | FL vfj, FF sfd, U git | ✗ (IndexedDB only) | B |
| B05 | Projects list on the device: open, rename, duplicate, delete, size, last change | GSX | ✓ | K |
| B06 | Several projects open at once (family work), copy glyphs between them | FL, FF | ◐ | A |
| B07 | Project notes shown on open, FONTLOG | FL, FF | E | A |
| B08 | Templates to start from (Bangla, Latin, Bangla+Latin, Handwriting, Icons, Monospace, Display) | U, Glyphr | ✗ | B |
| B09 | Start from glyph sets: GF Latin Kernel/Core/Plus/Pro, Bangla minimal/standard/full, digits, currency | G, GF, U | ◐ (4 sets) | B |
| B10 | Start from an existing font (copy shapes, metrics) | GSX | ✓ | K |
| B11 | Join two fonts (with layout) | FF Merge Fonts, GSX | ✓ | K |
| B12 | Variable font from separate fonts | GSX | ✓ | K (folded into masters) |
| B13 | Batch: many fonts at once (family line spacing, names, licence, fixes) | GSX | ✓ | K |

## C. Font window (glyph grid)

| ID | Capability | From | Now | Plan |
|---|---|---|---|---|
| C01 | Grid of every glyph; fast for 65k glyphs (virtualised, canvas cells) | FL, FF | ◐ (DOM, paged) | B |
| C02 | Missing glyphs shown as empty "ghost" cells of the target set, click to create | FL prospective filters, R template glyphs | ✗ | A |
| C03 | Cell captions: name, character, U+, width, LSB, RSB, groups, tags, recipe | FL, FF | E (captions) | A |
| C04 | Cell marks: changed, component, auto glyph, note, not exported, problems, hinting, colour flag | FL | E | A |
| C05 | Cell size slider and proportions | FL, FF | ◐ | A |
| C06 | Sections view (Uppercase, Lowercase, Figures, Marks, Bangla consonants, vowels, signs, conjuncts) | FL | ✗ | B |
| C07 | Sidebar: scripts, categories with "52 / 61 ✓" counts, languages, blocks, tags, flags, saved searches | FL, G, R | ✗ | B |
| C08 | Language coverage (which languages the font supports, what's missing per language) | G, Hyperglot, U | ◐ (Overview) | B |
| C09 | Search box with words: `*.ss01`, `is:empty`, `has:components`, `flag:red`, `tag:x`, `width<300`, Bangla text | FL, G | E (glyphSearch) | A |
| C10 | Saved searches / smart sets / bookmarks | FL, R | ✗ | A |
| C11 | Sort by order, name, Unicode, script, width, flag, changed | FL | ✗ | A |
| C12 | List (table) view, sortable, inline editable columns | FL | E | A |
| C13 | Reorder glyphs (real glyph order) by drag; sort permanently | FL, FF | ✗ | A |
| C14 | Type a character to jump to it | FL | ✗ | A |
| C15 | Add glyphs: by names/Unicodes/ranges, from catalog (blocks, sets), with suffix (.ss01/.sc/.alt) | FL9 catalog, FF | ◐ | B |
| C16 | Safe delete: unmap, remove from rules, kerning, groups; decompose users first | FL8, FF | ✗ | A |
| C17 | Duplicate, copy/paste glyphs across projects; Paste Special (contours, metrics, anchors, groups) | FL | ◐ | A |
| C18 | Generate names from Unicode / Unicodes from names; production names on export | FL, FF | ✗ | A |
| C19 | Mass rename (add/remove suffix, find/replace in names) with rules updated | FF | ✗ | A |
| C20 | Colour flags, tags, notes, "don't export" per glyph | FL, FF | E | A |
| C21 | Drop SVG/PNG on a cell; paste SVG | U, Glyphr | ◐ (import set) | A |
| C22 | Show the glyph as substituted by a feature (preview `smcp` in the grid) | FF Display Substitutions | ✗ | A |
| C23 | Glyph progress per set: drawn / total, ✓ when complete | U | ✗ | B |

## D. Text (edit) view

| ID | Capability | From | Now | Plan |
|---|---|---|---|---|
| D01 | Edit glyphs inside a line of shaped text; click a glyph to make it current | FL, G, Fo | E (textLine) | A |
| D02 | `/name`, `\uXXXX`, `/?` or `\@` = current glyph, newlines | FL, G | E | A |
| D03 | Before/after context strings; presets per script (Bangla `ক/?ক`, `/?া`; Latin `HH/?HH`) | FL, R | E | A |
| D04 | Text history back/forward; phrases list; words containing the current letter | FL | E | A |
| D05 | HarfBuzz shaping with feature toggles, script and language | FL9, GSX | ✓ (viewer) | K |
| D06 | Tab / Shift+Tab or [ ] through the line; Ctrl+[ ] next glyph in font | FL | ✗ | A |
| D07 | Edit across glyphs (select points in several glyphs) | FL | ✗ | A |
| D08 | RTL and bidi, wrap modes | FL | ◐ | A |
| D09 | Same glyph at several masters/locations in one line | FL8.4 | ✗ | A |
| D10 | Lock inactive glyphs | FL | ✗ | A |
| D11 | Glyphs strip (one-row grid under the canvas) | FL | ✗ | A |
| D12 | Preview panel: text at reading size, waterfall, instances | FL, Glyphr | ◐ (Tester) | B |

## E. Drawing tools

| ID | Capability | From | Now | Plan |
|---|---|---|---|---|
| E01 | Select tool: contours, components, anchors; box and lasso; free transform frame | FL, FF | ◐ | A |
| E02 | Points tool: click, Shift-add, double-click contour, drag segment (keeps handle directions), Alt = handles only | FL Contour tool | ◐ | A |
| E03 | Pen: corner click, smooth drag, Alt one-sided handle, close on first point, continue open end | FL, FF | ◐ | A |
| E04 | Rapid: click = corner, double-click = smooth with automatic handles (Hobby curves) | FL | ✗ | B |
| E05 | Pencil (freehand → fitted curves, lines/rects detected) | FL, FF | E (fitFreehand) | A |
| E06 | Brush with pressure, nib size/angle/roundness; stroke stays editable, expands on export | FL, G, BirdFont | E (brush, part) | B |
| E07 | Knife (cut contours along a line); Alt = slice into closed parts | FL, FF | E (knifeCut) | A |
| E08 | Scissors (cut at a point) | FL | ✗ | A |
| E09 | Eraser (delete points, close smoothly) | FL | E | A |
| E10 | Shapes: rectangle, rounded rectangle, ellipse, polygon, star; numeric box | FL, FF | ◐ | A |
| E11 | Measure / ruler: distance, angle, every crossing; hover shows thickness | FL, FF | E | A |
| E12 | Quick measurement (hold G) / AutoMeter: stems, counters, angles, tensions | FL8/9 | ✗ | A |
| E13 | Beam: horizontal line that shows distances at a height | R | ✗ | A |
| E14 | Stem tool: hover highlights a stem; move, thicken, rotate it with contours following | FL9 | ✗ | B |
| E15 | Fill tool: click an area to fill/unfill | FL | ✗ | A |
| E16 | Magnet (pull points softly) | FL | ✗ | S |
| E17 | Hand (Space), zoom (Ctrl+wheel at pointer), fit, 100% | FL, FF | ◐ | A |
| E18 | Guides: glyph and font guides, angled, named, coloured, locked; drag from rulers | FL, FF, G | E | A |
| E19 | Snapping (one toggle, choose targets: points, guides, metrics, zones, grid, smart alignment, stems) | FL | E | A |
| E20 | Grid (spacing, subdivisions, slant) | FL, FF | E | A |
| E21 | Rulers, scoreboard (big live value while dragging), coordinates of points | FL, FF | ✗ | A |
| E22 | Spiro / clothoid curves | FF | ✗ | S |
| E23 | Sigma tool (non-linear interpolation paths) | FL9 | ✗ | S |
| E24 | Annotation tool (notes and arrows on the glyph) | G | ✗ | A |
| E25 | Text tool (type in the line) | FL, G | E | A |

## F. Point and contour operations

| ID | Capability | From | Now | Plan |
|---|---|---|---|---|
| F01 | Node types: corner, smooth, tangent; S / Shift+S keys; double-click toggles | FL, FF | ◐ | A |
| F02 | Delete point keeping the shape (refit) vs break | FL | ✗ | A |
| F03 | Insert point on segment; at X/Y; at extremes; at inflections | FL, FF | E | A |
| F04 | Harmonize (G2), super-harmonize (G3), balance, Tunni lines with drag, tension field | FL, G, FF | E | A |
| F05 | Retract / equalize handles; line ↔ curve; make arc | FL, FF | ◐ | A |
| F06 | Align points (left, right, top, bottom, centre), distribute (space points/regions), make parallel, collapse | FL, FF | E | A |
| F07 | Nudge 1/10/100; power nudge (move handles proportionally); slide along curve | FL | ◐ | A |
| F08 | Set start point, reverse, correct directions (TrueType/PostScript), canonical start points & order | FL, FF | E | A |
| F09 | Round to integer / cluster near values | FF | E | A |
| F10 | Simplify with tolerance + preview; clean up (redundant points, zero handles, collinear) | FL, FF | E | A |
| F11 | Join / break contours, close open paths, merge points | FL, FF | ◐ | A |
| F12 | Copy, paste, paste in place, paste across glyphs and projects; paste SVG | FL | ◐ | A |
| F13 | Find intersections (add points at crossings) | FF | E | A |
| F14 | Lock glyph / lock contour | FL | E | A |
| F15 | Saved selections (named) | FL8 | E | A |
| F16 | Contour order sort | FF | E | A |
| F17 | Offset / parallel contour | FL, FF | E | A |

## G. Transform, booleans and effects

| ID | Capability | From | Now | Plan |
|---|---|---|---|---|
| G01 | Transform panel: move, scale (% or units, keep stems), rotate, slant, flip, 9-point origin, round, on points/contours/glyph/many glyphs | FL, FF | ◐ (two copies) | B (one panel) |
| G02 | Perspective, non-linear transform by expression, mesh/envelope warp | FF, FL9 | ✗ | A (later for mesh) |
| G03 | Remove overlap, union, subtract, intersect, exclude | FL, FF | ✓ (PathKit) | K |
| G04 | Keep overlaps while drawing, merge on export (per-glyph flag) | FL Fusion, U | ◐ (export option) | B |
| G05 | Smart corners: radius, ink trap, chamfer, stored on the point, live | FL | E (corners) | B |
| G06 | Change weight (bolder/lighter keeping heights) | FF, FL | E | A |
| G07 | Italic / oblique with correction | FF, FL | ◐ (slant) | A |
| G08 | Condense / extend keeping stems; change x-height keeping stems | FF | E | A |
| G09 | Outline, inline, shadow, round corners, roughen, extrude | FF, FL, G | E (some) | A |
| G10 | Expand stroke with nibs (round, calligraphic, polygon), caps and joins | FF, FL | E (stroke) | A |
| G11 | Live (non-destructive) filters applied on export | FL, G | ✗ | B |
| G12 | Insert text outlines from a font | FF | ✗ | A |
| G13 | Tile path / pattern | FF | ✗ | S |

## H. Components, recipes, building glyphs

| ID | Capability | From | Now | Plan |
|---|---|---|---|---|
| H01 | Components: add, move/scale/rotate/flip, decompose, open source glyph | FL, FF, G | ◐ | A |
| H02 | Convert selection to a component / detect composites and replace (Replace with Reference) | FL, FF | E | A |
| H03 | Recipes per glyph (`= A + acutecomb@top`, `= f & i`, `= ক + ্ + ষ`), live auto glyphs | FL, G Glyph Construction | E | B |
| H04 | Build glyphs dialog: accented, ligatures/conjuncts, variants, fractions, Roman numerals | FL, FF | E | B |
| H05 | Show dependencies (components, rules, kerning using this glyph) | FF, FL | E | A |
| H06 | Parts library (save a shape, drop it into other glyphs) | FL gallery | E | A |
| H07 | Small caps, superscripts, subscripts, fractions, figures generators with stem compensation | FF, FL | E | A |
| H08 | Anchors propagate to composites | G, fontmake | ✗ | A |
| H09 | Smart components (part with its own axes) | G | ✗ | S (later) |
| H10 | Corner / cap components (serifs inserted at nodes) | G | ✗ | S (later) |
| H11 | Variable components | Fo, FL | ✗ | S |
| H12 | Bangla parts: build conjuncts from half forms and full forms | GSX | ✓ | K |

## I. Layers, masters, variable fonts

| ID | Capability | From | Now | Plan |
|---|---|---|---|---|
| I01 | Background (mask) layer per glyph: copy, swap, clear | FL, FF, G | E | A |
| I02 | Masters inside one project (axes, locations, per-master outlines/metrics/kerning) | FL, G | E (masters) | B |
| I03 | Layers & masters panel with visibility, lock, colour, compatibility dot | FL | ✗ | A |
| I04 | Variations panel: sliders drive the edit view; 2-axis map; play across an axis | FL, G, Fo | ✗ | A |
| I05 | Matchmaker: show/fix contour order, start points, direction; match masters automatically | FL, FF | E | A |
| I06 | Edit across masters / match edits (point add/remove replayed) | FL | E (carryEdit) | A |
| I07 | Add master: empty, copy, from open font, interpolated/extrapolated | FL, FF | E | A |
| I08 | Axes editor, avar map, instances table, STAT | FL, G | ✓ (builder) | B |
| I09 | Intermediate (brace) and alternate (bracket) layers | G, FL9 | ✗ | S (later) |
| I10 | Interpolate two fonts into a new one | FF | E | A |
| I11 | Open variable font as masters | FL | E | A |

## J. Metrics and spacing

| ID | Capability | From | Now | Plan |
|---|---|---|---|---|
| J01 | Metrics mode in the text view: drag sidebearings, drag glyph in its width, fields under each glyph | FL, FF Metrics View, R Space Center | ✗ | A |
| J02 | Keys: Ctrl/Alt+arrows for LSB/RSB, centre, `;` auto-space | FL | ✗ | A |
| J03 | Metric links: `n`, `|o`, `o+10`, `=lsb("H")`, `=width(zero)`; cycle detection; out-of-sync warning | FL, G | E | A |
| J04 | Auto space (optical profiles, reference pair per script incl. Bangla) | FF, FL, U | E | B |
| J05 | Link similar glyphs (pick key glyphs by profile, write links) | FL | ✗ | A |
| J06 | Spacing classes (glyphs share sides) | BirdFont | ✗ | B (via links) |
| J07 | Batch: set width/LSB/RSB, add, %, centre, monospace, tracking | FL, FF | ◐ | A |
| J08 | Spacing strings (control strings) per script | U, R | E | A |
| J09 | Import/export metrics JSON/CSV | FL | ✗ | A |
| J10 | Font dimensions: UPM change scaling everything, ascender, descender, x, cap, line spacing (hhea/typo/win), safe top/bottom | FL, FF | ✓ | K |

## K. Kerning

| ID | Capability | From | Now | Plan |
|---|---|---|---|---|
| K01 | Kerning mode in the text view: drag, arrows ±1/±10/±100, value badge, colour by sign | FL, G | E (part) | A |
| K02 | Group kerning by default, Alt = exception, lock icon | FL, G | E | A |
| K03 | Group members shown as a faint cloud | FL | ✗ | A |
| K04 | Kerning table: filter (`A *`, `* V`, group), sort, inline edit, multi-select relative change, delete | FL, FF | E (panel) | A |
| K05 | Compress (repeated pairs → group pair), flatten, clean (exceptions within n) | FL | ✗ | A |
| K06 | Generate groups by side shape and name base | FL, FF | ✗ | A |
| K07 | Autokern (optical) for selected pairs or a list, threshold, max | FL, FF | E | A |
| K08 | Kerning audit: collisions, too close, missing typical pairs | FL, FB | ✗ | A |
| K09 | Superkerning-style review list (stored + suggested pairs, keyboard review) | FL9 | ✗ | B |
| K10 | Pair lists and phrases (spacing/kerning text generators) | FL | ✗ | A |
| K11 | RTL kerning, kerning per master | FL, FF | ◐ (per master) | A |
| K12 | Read the font's kerning (GPOS, kern) into editable data | FL | ✓ (read) | B |
| K13 | No kerning between tabular figures (check) | FB | ✗ | A |

## L. Classes

| ID | Capability | From | Now | Plan |
|---|---|---|---|---|
| L01 | Classes panel: kerning groups (left/right) and OpenType classes, drag glyphs in | FL, FF | ✗ | A |
| L02 | Classes from names/suffixes (`.sc` → `@smcp`) | FL, G | ✗ | A |
| L03 | Mark classes / mark filtering sets | FF | ✗ | A |

## M. OpenType features

| ID | Capability | From | Now | Plan |
|---|---|---|---|---|
| M01 | Rules list (readable: `ক ্ ষ → ক্ষ`, `f i → f_i`, `a → a.ss01`) | GSX | ✓ (ligatures) | B |
| M02 | Feature code view (.fea) with colouring, autocomplete, live errors | FL, G | E (parser) | B |
| M03 | All GSUB types: single, multiple, alternate, ligature, contextual, chaining, reverse | FL, FF | ◐ (1/2/4 + chain) | A |
| M04 | GPOS: single, pair, cursive, mark-to-base, mark-to-ligature, mark-to-mark, contextual | FL, FF | ◐ (pair, marks) | A |
| M05 | Lookup flags, mark classes, mark sets; stylistic set names | FL, FF | ✗ | A |
| M06 | Auto features from names (liga, smcp, c2sc, onum, ssXX, salt, frac, Bangla conjunct features) | G, FL | E | A |
| M07 | Decompile the font's GSUB/GPOS into rules/code; keep raw until edited | FL | E | A |
| M08 | Shaping trace (step through every lookup) | FL9 | E | A |
| M09 | Bangla conjunct matrix (consonant × consonant: works / parts / broken) | U, GSX | E | B |
| M10 | Visual lookup browser | FL9, FF | ✗ | A |
| M11 | Ligature carets | FF, FL, U | ✗ | A |
| M12 | Language systems from glyph scripts; `locl` | G | ✗ | A |
| M13 | Feature variations (`rvrn`) | G | ✗ | S (later) |
| M14 | Import/export `.fea` | FL, FF | E | A |

## N. Marks and anchors

| ID | Capability | From | Now | Plan |
|---|---|---|---|---|
| N01 | Anchors in the glyph editor (add, drag, name, lock) | FL, FF, G | ◐ (Marks tab) | B |
| N02 | Anchor preview: any mark on any base while dragging | FF Anchor Control | ◐ | A |
| N03 | Anchors panel (list, expression) | FL | ✗ | A |
| N04 | Set anchors automatically (from a database per script: top, bottom, Bangla matra positions) | G | ◐ (spread) | A |
| N05 | Mark-to-ligature anchors per component | FF | ✗ | A |
| N06 | Cursive entry/exit | FF | ✗ | S (no target script) |

## O. Hinting

| ID | Capability | From | Now | Plan |
|---|---|---|---|---|
| O01 | TrueType autohint (vertical) | FL, GSX | ✓ | K |
| O02 | Keep/remove existing hints; gasp | FL, FF | ✓ | K |
| O03 | Hint zones and stems settings (blue zones, standard stems) | FL, FF | ◐ (zones measured) | A |
| O04 | PostScript hints; visual TT hinting; TT debugger | FL, FF | ✗ | S |

## P. Font info

| ID | Capability | From | Now | Plan |
|---|---|---|---|---|
| P01 | Names (family, style, full, PostScript, version, designer, vendor, URLs, description, sample text), per language | FL, FF | ✓ | K |
| P02 | Style linking (RIBBI), weight/width class, italic angle, fsSelection | FL, FF | ◐ | A |
| P03 | OS/2: embedding, vendor, sub/superscript, strikeout, underline, PANOSE editor | FL, FF | ◐ | A |
| P04 | Unicode ranges and code pages (auto) | FF | ✓ | K |
| P05 | Licence presets (OFL, Apache, CC BY, proprietary) | FL | E | A |
| P06 | Dates, version from today, FONTLOG | FF | ✗ | A |
| P07 | WOFF metadata | FF | ✗ | A |
| P08 | Axes, masters, instances pages | FL | ◐ | A |
| P09 | Copy font info from another font | FL | ✗ | A |

## Q. Checks (quality)

| ID | Capability | From | Now | Plan |
|---|---|---|---|---|
| Q01 | Live problems panel with Show, Fix, Fix all of this kind; settings per check | FL FontAudit, FF Validate | ◐ (Check tab) | B |
| Q02 | Outline: open contour, direction, self-intersection, overlaps, missing extrema, points too close, short segments, collinear handles, kinks, flat curves, near H/V lines, handles beyond spline, too many points, non-integer | FF, FL, FB | E | A |
| Q03 | Points near metrics lines (baseline, x, cap) | FF, FB | ✗ | A |
| Q04 | Glyph: empty with Unicode, flipped/deep components, mixed contours+components, width out of range, duplicate names/Unicodes, invalid names, name/Unicode mismatch | FF, FB | ◐ | A |
| Q05 | Font: missing characters for the target set, vertical metrics, names, fsType, glyph count, whitespace glyphs, .notdef | FB, GSX | ✓ | K |
| Q06 | Layout: substitution to missing glyph, kerning to missing glyph, base without anchor, script without features, rule never fires, Bangla conjunct broken, GDEF classes vs Unicode | FF, FB, GSX | ◐ | A |
| Q07 | Variable: incompatible masters, kinks across the axis | FL, FB | ◐ | A |
| Q08 | Red markers on the outline at problems | FL | E | A |
| Q09 | Contour counts against expected (o = 2) | FB | ✗ | A |
| Q10 | Checks run before export, listed in the export report | FF, FL | E | A |

## R. Testing and proofing

| ID | Capability | From | Now | Plan |
|---|---|---|---|---|
| R01 | Type Tester (list, overlay, waterfall, features, axes) | GSX | ✓ | K |
| R02 | Real-page test (paragraphs, CSS features, inputs, side by side with another font) | U | ◐ | B |
| R03 | Specimen print/PDF/HTML | FF, GSX | ✓ | K |
| R04 | Compare two fonts / project vs original | FF, GSX | ✓ | K |
| R05 | Proof texts: pangrams per language, Bangla test strings (conjuncts, reph, matras) | U, r12a | ◐ | B |
| R06 | Notepad (specimen documents saved with the project) | FL9 | ✗ | A |

## S. Export

| ID | Capability | From | Now | Plan |
|---|---|---|---|---|
| S01 | TTF, OTF (CFF), WOFF, WOFF2, UFO, variable TTF | FL, FF | ✓/E (OTF engine) | A |
| S02 | Export profiles/presets: Web, Desktop, Variable, Source; saved | FL, U | ✗ | B |
| S03 | Visible pipeline steps: decompose, remove overlaps, cu2qu, directions, autohint, production names, subset | fontmake | ◐ | B |
| S04 | Export report: what changed automatically, problems, sizes | U, FL | ◐ | B |
| S05 | Web kit (WOFF2 + WOFF + CSS + demo) | GSX | ✓ | K |
| S06 | Static instances from a variable font | GSX | ✓ | K |
| S07 | Glyph images (SVG/PNG/sprite/icon pack) | GSX | ✓ | K |
| S08 | `.gsx` project download / open | U | ✗ | B |
| S09 | CFF2, Type 1, SVG font, EOT, bitmap formats | FF | ✗ | S |

## T. Images, tracing and handwriting

| ID | Capability | From | Now | Plan |
|---|---|---|---|---|
| T01 | Background picture per glyph (move, scale, opacity, lock) | FL, FF | ✓ | K |
| T02 | Autotrace (threshold, smoothness) to outlines | FL, FF, U | E | A |
| T03 | Handwriting sheet: printable template (Bangla + Latin, headline guides), scan, detect cells, trace into glyphs | Calligraphr, U | ✗ | B |
| T04 | Import SVG folder named by character/name | GSX | ✓ | K |
| T05 | Paste from Illustrator/Figma (SVG on clipboard) | U | ◐ | A |

## U. Colour fonts

| ID | Capability | From | Now | Plan |
|---|---|---|---|---|
| U01 | Read and show COLR v0 / CPAL | GSX | ✓ | K |
| U02 | Edit colour layers and palettes (COLR v0) | FL, G, FF#677 | ✗ | S (later) |
| U03 | COLR v1, SVG, sbix/CBDT | FL, G | ✗ | S |

## V. Automation

| ID | Capability | From | Now | Plan |
|---|---|---|---|---|
| V01 | Actions dialog: batch actions with scope, preview, saved sets | FL | E | A |
| V02 | Scripting panel (JavaScript, runs in a worker on a copy, one undo step), examples | FL, FF, R | E | A |
| V03 | AI helper | FL9 Aidus | ✗ | S |

## W. Bangla and Indic specifics (cross-cutting)

| ID | Capability | From | Now | Plan |
|---|---|---|---|---|
| W01 | Headline (matra) zone as a metrics line, snapping, check of headline alignment | U | ◐ | B |
| W02 | Conjunct tiers (minimal / standard / full) with progress | U | ◐ (list) | B |
| W03 | Auto rules for akhn, rphf, blwf, half, pstf, vatu, cjct, init, pres, abvs, blws, psts, haln | U, GSX | ◐ | B |
| W04 | Reph, ya-phala, ra-phala, i-kar width variants, u-kar/ri-kar ligatures | U | ◐ | B |
| W05 | Mark positions (chandrabindu, hasanta, u-kar, nukta) by anchors | U, GSX | ✓ | K |
| W06 | Bangla proof strings and shaping test (dotted circle, visible hasanta) | U, GSX | ✓ | K |
| W07 | Bijoy (ANSI) ↔ Unicode text converter for testing legacy text | U | ✗ | A |

## X. Viewer features that stay (the "Scope" half)
Glyph grid browse/search/select, clipping scan and fixes, glyph inspector, SVG/PNG/sprite/icon pack/CSS/subset exports, Overview (coverage, languages, features, kerning list), Type Tester, Compare, Specimen: all **K**, reachable from any open font, and from a Studio project through "Use in GlyphScopeX".

## Z. Skipped, and why
- **B03 .glyphs / .vfj import**: large formats with little use among our users; UFO covers the exchange.
- **E16 Magnet, G13 tile path**: rare; the same results come from other tools.
- **E22 Spiro, E23 Sigma, H09–H11 smart/corner/variable components, I09 brace/bracket layers, M13 feature variations**: powerful but complex; they need a stable masters model first. Marked "later", not "never".
- **N06 cursive attachment**: no target script among our users (Arabic/Nastaliq).
- **O04 PostScript hints, visual TrueType hinting, TT debugger**: web fonts and modern rasterisers rarely need them; light autohinting exists.
- **S09 legacy/bitmap formats** (Type 1/3/42, CFF2 writing, SVG font, EOT, BDF): obsolete or not used by browsers.
- **U02/U03 colour layer editing**: planned after the editor; reading COLR v0 stays.
- **V03 AI helper**: needs a paid key and sends font data off the device, against principle "private and offline".
- **FF CID-keyed fonts, MATH/BASE/JSTF tables, TeX tables, AAT (morx), Multiple Master Type 1**: specialist areas far from our users.

Counts: 252 rows. Now: ✓ 32, ◐ 54, E 72, ✗ 94. Plan: K 28, A 157, B 51, S 16 (some S are "later").
