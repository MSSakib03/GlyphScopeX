# 3. Progress: where the Studio stands

Branch `feat/studio`. Each line is a commit; lint, tests (67 files, 368 tests) and the build pass at each.

## Done

| Part | What works |
|---|---|
| Shell | `/studio` (old `/lab` and `#lab` links still open it); home page with projects; one editor window: menus, Ctrl+K palette, tabs, inspector, status bar, undo history with labels |
| New font | 3 steps on one page with a live preview of the metric lines: kind (Bangla, Latin, both, handwriting, mono, display, icons) → names, units per em, proportions (or copied from an open font) → characters, conjuncts and how to begin (empty, a font's shapes, SVG) |
| Font tab | glyph grid with missing characters as ghosts, groups by script and section, flags, tags, notes, search, list view |
| Text tab | Draw (select, points, pen, rapid pen, pencil, eraser, shapes, knife, measure, mesh warp, hand, zoom), Space and Kern modes, right-to-left pairs |
| Contour | extremes, inflections, points at crossings, simplify, harmonize, balance, start point, reverse, directions, align, round, overlap, background |
| Kerning tab | pair list, group making (left side / right side), accented letters into their base's groups |
| Features tab | rules, feature code, classes, marks, glyph classes and ligature carets (GDEF), shaping trace, conjunct test |
| Info tab | names and licence, line spacing, PANOSE and IBM family class, masters, notes and font log, axes |
| Recipes | build accented letters from parts, rebuild from recipes, find glyphs made of copies |
| Masters | add a master from a font file or a copy, match points, draw any master in the text tabs, make the variable font |
| Selections | save and recall point selections per glyph |
| Files | export, `.gsx` project file (save and open) |
| Bangla | the whole Studio interface in Bangla, switched on the home page or in View |
| Phone | the window fits; the inspector slides over and starts closed |
| Old Lab | removed; side panel and glyph viewer buttons say "Edit in Studio" |

## Left for later

- Brush tool (pressure stroke to outline).
- More of the Bangla dictionary: problem messages, toasts and some dialogs are still English.
- Docs: README and ARCHITECTURE still describe the Font Lab in places.

## Resuming

`git switch feat/studio`, `npm install`, `npm run dev`, open `/studio`. The design is in `02-design.md`; the feature list is in `01-feature-list.md`.
