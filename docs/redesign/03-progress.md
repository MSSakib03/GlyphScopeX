# 3. Progress: where the Studio stands

Branch `feat/studio`. Each line is a commit; lint, tests (78 files, 426 tests) and the build pass at each.

## Done

| Part | What works |
|---|---|
| Shell | `/studio` (old `/lab` and `#lab` links still open it); home page with projects; one editor window: menus, Ctrl+K palette, tabs, inspector, status bar, undo history with labels |
| New font | 3 steps on one page with a live preview: languages (296 from CLDR, searchable by name, own name, code or script) or whole scripts, and the kind → names and proportions worked out from the scripts → characters, joining forms, conjuncts and how to begin (empty, a font's shapes, SVG) |
| Every script | `engine/scripts.js` and `engine/moreScripts.js` (166 scripts: OpenType tags, direction, shaping model, virama, metrics, samples, spacing letters), `engine/joining.js` (joining types and forms), `data/languages.json` (built by `tools/build-languages.mjs`); research notes in `research/universal-scripts.md` |
| Shaping | shaping test for every virama script (half forms, below forms, reph) and joining script; cluster checks in Problems; automatic features from glyph names for all scripts; rule and mark quick starts per script; marks placed from the outlines |
| East Asia | Hangul syllables from jamo (`engine/hangul.js`), vhea and vmtx, vertical forms with vert rules (`engine/vertical.js`), em box guides, full-width ideographs |
| Coverage | Progress: languages written in full, nearly there (add the missing letters), aim for another |
| Colour | COLR v0 and CPAL from layers and palettes (`engine/color.js`): Colour panel in the inspector (copy, empty, each shape in a colour, shadow), Font info → Colours (palettes, opacity, more palettes, live preview with `font-palette`), colour in the text tab and the grid; colour fonts opened become editable; ufo2ft colour keys in UFOs |
| Sources | `.glyphs` (Glyphs 2 and 3) and `.glyphspackage`, `.designspace` with its UFOs (`engine/glyphsFile.js`): outlines, components, metrics, names, kerning groups and kerning, feature code, anchors, masters on their axes |
| Kerning | Groups by the shape of each side for any script (`groupBySides`), the meeting side of right-to-left scripts on the left |
| Vertical | A vertical column beside the text tab, shaped top to bottom by HarfBuzz (`layoutColumn`); Hangul step in Progress |
| Drawing window | FontLab-like glyph window, grouped tool palette (brush, polygon and star, rotate, scale, anchor, picture), control bar, rulers and guides, selection box that resizes and turns, pathfinder, align, view aids, Layers / Anchors / Guides / Parts panels (`ControlBar.jsx`, `Rulers.jsx`, `GlyphPanels.jsx`, `engine/canvasOps.js`) |
| Tracing | pictures behind a glyph traced into contours, sheets of letters traced into many glyphs (`engine/imageTrace.js`, `TraceSheetDialog.jsx`) |
| Unicode blocks | new fonts, Add glyphs and the Font tab by block (`engine/unicodeBlocks.js`, `BlockPicker.jsx`) |
| Brought back | actions and effects, scripts, generated small caps and figures, parts library and SVG import |
| Auto kerning | pairs kerned from the shapes of their sides, any script (`engine/autoKern.js`) |
| Font tab | glyph grid with missing characters as ghosts, groups by script and section, flags, tags, notes, search, list view |
| Text tab | Draw (select, points, pen, rapid pen, pencil, eraser, shapes, knife, measure, mesh warp, hand, zoom), Space and Kern modes, right-to-left pairs |
| Contour | extremes, inflections, points at crossings, simplify, harmonize, balance, start point, reverse, directions, align, round, overlap, background |
| Kerning tab | pair list, group making (left side / right side), accented letters into their base's groups |
| Features tab | rules, feature code, classes, marks, glyph classes and ligature carets (GDEF), shaping trace, shaping test |
| Info tab | names and licence, scripts and guides, line spacing, PANOSE and IBM family class, masters, notes and font log, axes |
| Recipes | build accented letters from parts, rebuild from recipes, find glyphs made of copies |
| Masters | add a master from a font file or a copy, match points, draw any master in the text tabs, make the variable font |
| Selections | save and recall point selections per glyph |
| Files | export, `.gsx` project file (save and open) |
| Bangla | the interface was also available in Bangla; taken out in December 2026, the Studio is English only |
| Phone | the window fits; the inspector slides over and starts closed |
| Old Lab | removed; side panel and glyph viewer buttons say "Edit in Studio" |

The full account in Bangla, with a comparison against FontLab, Glyphs, FontForge, RoboFont and fontmake, is in `04-redesign-bn.md`.

## Left for later

- Brush tool (pressure stroke to outline).
- More of the Bangla dictionary: problem messages, toasts and some dialogs are still English.
- Docs: README and ARCHITECTURE still describe the Font Lab in places.
- COLR version 1 (gradients) drawn in the Studio; such fonts keep their table as it came.
- Glyphs files: brace and bracket layers, colour layers, right-to-left kerning; designspace: sparse layers and per-master kerning.
- Editing in the vertical column itself (it previews and picks glyphs; drawing stays in the line).

## Resuming

`git switch feat/studio`, `npm install`, `npm run dev`, open `/studio`. The design is in `02-design.md`; the feature list is in `01-feature-list.md`.
