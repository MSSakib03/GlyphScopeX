# 0. GlyphScopeX today: every feature, and what is wrong with the layout

Date: 22 Dec 2026. Source: `main` at 32b54c6 (PR #94), read from the code, ARCHITECTURE.md and the running app.
The unmerged `feat/editor-v2` branch is described at the end (§9); it is not in `main`.

## 1. App shell

| Feature | Where |
|---|---|
| Title bar: logo, current place name, search, clipping badge, undo/redo/reset, Edit font, theme, Download | `App.jsx` |
| Main menu: rail (desktop) / bottom bar (phone): Panel, Fonts, Glyphs, Overview, Tester, Compare, Font Lab, Create, Shortcuts | `AppNav.jsx` |
| Open fonts list (pick, add, remove, details, keep after closing) | `FontList.jsx` |
| Start page with drop zone and links to every part | `StartPage.jsx` |
| Side panel (Font / Glyph / Export tabs), resizable 232–480 px, drawer on phones | `Sidebar.jsx` |
| Light (ink blue) and dark (deep green) themes, IBM Plex Sans, brand colour variables | `index.css`, `tailwind.config.js` |
| Works offline (service worker), installable (PWA), Electron desktop build | `sw-template.js`, `pwa.js`, `main.js` |
| Fonts and edits kept on the device (IndexedDB, localStorage) | `fontStore.js`, `fontEdits.js` |
| Routes: `/`, `/typetester`, `/compare`, `/lab` (hash under file://) | `route.js` |
| Error boundaries with "reload without saved data" | `ErrorBoundary.jsx` |
| Keyboard shortcuts dialog, live region for screen readers | `UIComponents.jsx` |

## 2. Opening fonts
TTF, OTF (CFF), WOFF, WOFF2, TTC/OTC (each face), static and variable; drag and drop or picker; queue; duplicate detection; Unicode names for every character; ligature/conjunct/alternate glyphs traced back to the characters that make them (reverse GSUB); COLR v0 colour layers and CPAL palettes.

## 3. Glyphs (viewer and export)
- Grid grouped by Unicode block, pages of ~1,000, collapsible blocks, card size slider, one block view.
- Search: character, pasted text, U+hex, ranges, names; filters.
- Selection: click, Shift range, Ctrl toggle, select all, keyboard arrows; floating selection bar.
- Per-glyph and global settings: scale, padding, move (drag on the card), rotate, flip, positioning (metrics/centre/baseline), canvas size presets, colours, stroke, render mode, colour palette, compare overlay of another font; undo/redo 50 steps.
- Clipping scan with Fix (move inside, shrink to fit), session list and history.
- Glyph inspector: metric lines, points and handles, code point details, escapes, UTF-8/16, copy PNG/SVG/data URI/React.
- Remove glyphs (undoable).
- Export: SVG, PNG (1–8×), both; ZIP by scope (selection, block, page, search, clipping, all); flat or per-block folders; file-name tokens and presets; manifest JSON/CSV; trim, precision, optimise, currentColor; sprite sheet (PNG/SVG + JSON); CSS @font-face; web font kit; subset (text, ranges, selection; TTF/WOFF/WOFF2; pin instance; drop hinting); static instances; icon pack (SVGs, symbol sprite, React components, CSS + WOFF2, demo); licence (fsType) warning.

## 4. Overview, Kerning, Specimen
Names, metrics, glyph/character counts, coverage by block, language support with missing lists, OpenType features, axes, name records; kerning pairs from GPOS/kern (search, CSV); printable specimen (print / HTML).

## 5. Type Tester
Text and pangrams, list / overlay / waterfall, size, line height, alignment, spacing, language, case, feature toggles, axes, guides, missing-character warnings, canvas fit modes, PNG and SVG (text or outlines) export, HarfBuzz layout with script runs and bidi.

## 6. Compare
Two fonts (or all) at their instances: overview, text (side by side, stacked, overlay; matched by em, x-height, cap height), glyphs (overlay, differences, only in A/B), coverage, metrics; CSV/JSON reports and images.

## 7. Font Lab (edit a font)
Lab home: edit an open font, open another font, open a UFO (file or folder), projects on this device (list, open, rename, delete), Fix many fonts at once, link to Create.

Project page with six tabs and a header (back, undo/redo, Tools side panel, Download):

| Tab | Features |
|---|---|
| Check | 12 checks: unicode-ranges, line-clip, lh1-clip, win-clip, metrics-mismatch, missing-chars, notdef, empty, names, direction, mark-width, kern-gpos; overlaps; tabular digits (Latin, Bangla); Fix it per item and "Fix it" all; Bangla conjunct test with fix |
| Glyphs | Add glyphs, New ligatures/conjuncts, Import SVGs, SVG folder; search; All/Changed/Selected; size; grid; double-click opens the editor |
| Glyph editor (inside Glyphs) | Tools: select/points, pen, rectangle, ellipse, hand; zoom, fit; Add parts (copies or components), tracing Picture, copy/paste across glyphs and fonts; Fill toggle; background font; metric lines; double-click to add a point; smooth/corner, line↔curve; whole-outline strip: flip, rotate, size %, turn, slant, Apply, align, reverse, split…; side bearings and width fields; previous/next glyph |
| Metrics | Units per em, ascender/descender/line gap (hhea, typo, win), x-height, cap height, fit to glyphs, same line spacing |
| Info | Family/style/full names, version, designer, licence, vendor, fsType, weight/width class, name records |
| Rules | Joining rules (ligature/conjunct) by feature and script; add/remove |
| Marks | Anchor classes (mark-to-base, mark-to-mark), read the font's anchors, spread, place by drag |
| Axes (variable only) | Axes, instances, limit axes, static instances |

Tools side panel (Project / Glyph / Export tabs): Move, Size/rotation/slant, Line up and fit, Flip, Changes list, overlaps (remove), outline export options, hinting on download, formats (TTF, WOFF, WOFF2, UFO), "for other font apps / use in GlyphScopeX".

Create font page: Start a new font (blank or from an open font, family/style, UPM 1000/2048, Bangla/English proportions, ascender/descender/x-height/cap height/line gap, character sets: English, Western European, Bangla, quotes and taka, extra typed characters, conjuncts and ligatures typed, SVG drawings), Join two fonts (merge with layout), Make a variable font (masters → fvar/gvar/STAT/HVAR/MVAR/avar, kerning and marks per master), Carry on with (recent projects).

Engine (reused by everything above): sfnt read/write, glyf/loca/cmap/head/hhea/maxp/post/name/OS/2 writers, cu2qu, gvar read/write, varStore (HVAR/MVAR/avar), fvar/STAT, layout read/merge/write (GSUB 1/2/4, GPOS 2, mark lookups, GDEF), ligature planning, conjunct test, anchors, autohint (TrueType vertical), PathKit booleans, SVG import, UFO 3 read/write, batch fixes, projects in IndexedDB.

## 8. What is wrong (why it feels "hijibiji")
1. **Two separate halves.** Viewing (Glyphs, Overview, Tester, Compare) and making (Font Lab, Create) are separate places with their own glyph grids, their own search, their own download buttons and two different ideas of an "open font".
2. **The same control in several places.** Move/size/rotate/slant/flip are in the Tools side panel *and* in the strip under the canvas. Download is in the title bar, the Lab header and the Tools panel's Export tab. Glyph grids exist three times (viewer, Lab Glyphs, Create).
3. **The editor is a box inside a page.** The canvas is ~60% of the window, under the project header and tab row, with fields under it that scroll away. FontLab gives the glyph the whole window with panels at the side.
4. **No text-in-context editing.** One glyph at a time; spacing and kerning can't be seen against neighbours (FontLab's edit view).
5. **Creating a font is a long form.** No templates, no guide through the steps (draw → space → kern → features → test → export), no progress per character set, no handwriting/sheet route.
6. **Missing whole areas**: kerning editor, spacing tools, feature code, layers/masters inside one project, guides, snapping, measuring, point commands (harmonize, extrema…), components workflow, glyph recipes, problem markers on the outline, OTF (CFF) output, scripting, preview panel, history panel.
7. **Tabs named after the engine** ("Rules", "Marks", "Check") rather than the task.

## 9. The earlier attempt (`feat/editor-v2`, not merged)
Added ~7,800 lines: engine modules with tests (source data v3, metric expressions, contour operations, outline checks with fixes, spacing/autospace, kerning with groups, FEA parse/write, auto features, shaping trace, recipes, generators, matchmaker, masters in one project, effects, autotrace, OTF, scripting API, parts library, draw tools: knife/pencil/brush/eraser, view aids) and UI panels (command palette, number field, text view, inspector, actions dialog, masters dialog, settings, Bangla strings). The UI was added on top of the old Lab tabs and side panel, so old and new controls live side by side. **Decision**: reuse its engine modules and tests where they pass review; design the UI again from zero; remove the old Lab screens that the new editor replaces.
