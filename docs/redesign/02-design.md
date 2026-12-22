# 2. The redesign: how it works

Date: 22 Dec 2026. Input: `01-feature-list.md` (252 rows). Earlier designs were read for ideas only; this one starts from zero.

## 1. What went wrong last time, and the rules that prevent it

| Problem in the earlier attempt | Rule |
|---|---|
| New panels were added beside the old Lab tabs, so the same thing lived in 2–3 places | **One home per feature.** Every capability has exactly one place in the UI (§12 lists them). Menus and the command palette only *point* to that place. |
| The editor was a box inside a scrolling page | **The editor owns the window.** Canvas in the middle, fixed regions around it, nothing scrolls away. |
| Creating a font was one long form | **Making a font is a path, not a form**: a 3-step start, then a Progress tab that always says what to do next. |
| Engine names in the UI ("Rules", "Marks", "Check") | **Task names**: Features, Anchors, Problems; plain words, Bangla translations for all of them. |
| Viewer and editor were two separate apps | **One font, two modes**: any open font can be viewed (Glyphs, Overview, Tester, Compare) or edited (Studio). Studio's results flow back to the viewer with one click. |

Other principles (from the research): never silent (export report, disabled commands say why), text first (edit in a line of shaped text), shaping visible (trace), undo you can trust (history list, versions), touch is first-class, free/offline/private, keep the GlyphScopeX look (ink-blue light theme, deep-green dark theme, IBM Plex Sans, `UIComponents.jsx` controls, stone greys).

## 2. Places in the app

The main menu (rail on desktop, bottom bar on phones) becomes:

| Place | Was | Contents |
|---|---|---|
| Fonts (pop-over) | same | open fonts list |
| Glyphs | same | viewer grid and glyph exports (unchanged) |
| Overview | same | coverage, languages, features, kerning list, specimen |
| Tester | same | Type Tester |
| Compare | same | Compare |
| **Studio** | Font Lab + Create font | the font editor, its home, new-font start, join/variable/batch builders |

Routes: `/studio` (and `#studio`); `/lab` keeps working and opens Studio. The title bar's *Edit font* button opens the active font in Studio. "Create" leaves the rail (its jobs are on the Studio home), so the rail has one place for making fonts.

## 3. Studio home (no project open)

```
┌ Studio ───────────────────────────────────────────────────────────────┐
│  [＋ New font]  [✎ Edit an open font ▾]  [📂 Open file… (font, UFO, .gsx)] │
│                                                                       │
│  Continue                                                             │
│  ┌──────┐ ┌──────┐ ┌──────┐   cards: name, sample "Aa কখ", glyphs     │
│  │ Aa ক │ │ Aa   │ │  ক   │   drawn/total bar, last change, ⋯ menu    │
│  └──────┘ └──────┘ └──────┘   (rename, duplicate, download .gsx, delete)│
│                                                                       │
│  More: Join two fonts · Variable font from fonts · Fix many fonts      │
└───────────────────────────────────────────────────────────────────────┘
```
Drop a font, UFO zip or `.gsx` anywhere on the page to open it.

## 4. Starting a new font (3 steps, one page, live preview)

Left: the steps; right: a live preview that redraws with every choice (metric lines drawn to scale with sample letters from a system font in grey).

1. **What are you making?** Template cards: *Bangla text*, *Latin text*, *Bangla + Latin*, *Handwriting* (opens the sheet flow, §10.6), *Icons* (square em, PUA code points), *Monospace* (fixed width, tabular), *Display / headline*. Each template presets proportions, character sets, spacing strings and features.
2. **Name and proportions.** Family, style (Regular…), designer. A metrics diagram with draggable lines: ascender, cap height, x-height (Bangla: headline / matra line), baseline, descender, with numbers beside them; UPM 1000 / 2048. "Copy proportions from an open font".
3. **Characters and how to begin.** Sets with counts and ticks: Latin (Kernel 95, Core ~330, Plus, Pro), Bangla (Letters & signs 98, Conjuncts: minimal ~60, standard ~180, full ~400), digits, punctuation, currency, extra typed characters. *Begin with*: empty glyphs (draw), shapes from an open font, an SVG folder, pictures to trace, a handwriting sheet.

**Create** → the editor opens on the **Progress** tab (§5.4).

## 5. The editor window

```
┌ ◀ Studio · MyFont Regular ▾ │ File Edit Glyph Contour Metrics Features Font View Help │ master ▾ │ ↶ ↷ │ 🔍 Ctrl+K │ ⚠ 3 │ ▶ Test │ ⬇ Export ┐
├ tabs: [Progress] [Font] [Text: ক/?ক ×] [Text: HH/?HH ×] [+] [Features] [Kerning] [Info]                          ┤
├ tool ┬─────────────────────────────── canvas ──────────────────────────────┬ inspector ───────────┤
│ strip│                                                                     │ Selection (always)   │
│  V   │   Text tab: shaped line, current glyph editable                     │  Glyph / Points /    │
│  A   │   Font tab: glyph grid (+ filters sidebar on the left)              │  Component / Anchor /│
│  P   │                                                                     │  Guide / Pair fields │
│  R   │                                                                     │ ─ panels (fold) ──── │
│  N   │                                                                     │  Transform           │
│  B   │                                                                     │  Layers & masters    │
│  K   │                                                                     │  Anchors             │
│  E   │                                                                     │  Variations          │
│  M   ├──────── preview strip (fold): text at reading size · waterfall ─────┤  History             │
│  T   │                                                                     │                      │
├──────┴──── status: glyph · U+ · W/L/R · selection · zoom · snap ● · saved ✓ ┴──────────────────────┤
└ problems drawer (opens from ⚠ n): list grouped by kind · Show · Fix · Fix all                       ┘
```

- **Title bar**: back to Studio home; project name menu (rename, versions, download `.gsx`, close); menus; master picker (variable projects); undo/redo with labels; Ctrl+K; problems count (opens the drawer); *Test* (opens the compiled font in the Tester, with "Back to Studio"); *Export*.
- **Tabs**: Progress, Font and Info are fixed; Text tabs are user-made (each keeps its text, mode, zoom); Features and Kerning open on demand. Ctrl+T new text tab, Ctrl+W close.
- **Tool strip**: only in Text tabs. Tools (§7.1) with one key each; long-press shows sub-tools.
- **Inspector**: the top section shows the selection's fields; below it, folding panels (Transform, Layers & masters, Anchors, Variations, History). Each panel has one home here, nowhere else. Width 300 px, resizable, hideable (I key).
- **Preview strip**: the compiled font live (HarfBuzz) at reading size, waterfall, or all masters; its own text box; fold away.
- **Status bar**: glyph name, U+, width/LSB/RSB, selection count, zoom, snapping on/off, saved state.
- **Phone (< 768 px)**: title bar shrinks to name + ⋯ + Export; tabs become a select; canvas full screen; tool strip at the bottom; inspector and problems as bottom sheets; nudge pad appears when points are selected; two-finger pan/zoom.

### 5.1 Commands (one registry)
`src/studio/commands.js` holds every command once: `{ id, label, group, keys, when(ctx) → true | 'reason', run(ctx) }`. Menus, the palette, shortcuts, Repeat (Ctrl+R) and help all read it. A command that can't run is shown disabled with its reason ("Select two or more points"). Shortcut overrides live in preferences.

### 5.2 Palette (Ctrl+K)
One list: commands (with keys), glyphs (by character, name, U+, Bangla text), settings, help. Arrow keys + Enter; on phones a search button.

### 5.3 Numbers
`NumberField` everywhere: math (`300*1.2`), metric links where allowed (`n`, `|o`, `o+10`), drag the label to scrub (Shift ×10, Alt ×0.1), ↑↓ ±1 (Shift ±10), Enter applies, Esc reverts.

### 5.4 Progress tab (the path for a new font)
- Sets the project targets (from the start page or Info): a bar per set: "Latin Core 212 / 330", "Bangla letters 98 / 98 ✓", "Conjuncts (standard) 40 / 180"; click a bar to open the Font tab filtered to the missing glyphs.
- A checklist with live state and one button each: **Draw** (n glyphs left) → **Space** (glyphs with default sides) → **Kern** (pairs: 0 → open Kerning) → **Features** (auto features: add) → **Check** (problems: n) → **Test** → **Export**.
- Recent changes, project note, versions.

## 6. Font tab

- **Grid**: virtualised; each cell is a small canvas painted from cached paths (fast at 65k glyphs). Cell: glyph or grey ghost of the expected character (missing), caption (choose: character, name, U+, width, sides, groups, recipe), marks (changed, component, auto glyph, note, not exported, problems), flag colour. Size slider; sections view (Uppercase, Lowercase, Figures, Punctuation, Marks, Bangla consonants, vowels, vowel signs, conjuncts, digits, Other).
- **Sidebar** (left, foldable): Targets (sets with n/total), Scripts → categories with counts, Unicode blocks, Tags, Flags, Saved searches.
- **Search box** with words (`*.ss01`, `is:empty`, `is:missing`, `is:changed`, `is:problem`, `has:components`, `flag:red`, `tag:x`, `width<300`, `group:@O`), characters and Bangla text; "Save search".
- **Grid / list** toggle: the list has sortable, inline-editable columns.
- **Selection**: click, Shift range, Ctrl toggle, drag box, Ctrl+A; typing a character jumps to it; Enter or double-click opens the glyph in the current Text tab.
- **Actions bar** for the selection: Edit, Add glyphs…, Duplicate, Delete (safe, §C16), Flag, Tags, Build from recipes, Actions…, Use in GlyphScopeX.
- Drop SVG/PNG on a cell; paste SVG.

## 7. Text tab (drawing, spacing, kerning)

- **Text box** above the canvas: characters, `/name`, `\uXXXX`, `/?` (current glyph), newlines; history ◀ ▶; presets ▾ per script; before/after strings; features ▾; RTL. Shaped by HarfBuzz on the compiled project, with the current glyph patched live while dragging.
- **Current glyph**: drawn with points and handles; others filled grey. Click a glyph to make it current; Tab/Shift+Tab along the line; Ctrl+[ ] previous/next glyph in the font.
- **Modes** (keys A, M, K, T; toolbar segmented): *Draw*, *Space*, *Kern*, *Type*.
- **Display** (View menu + quick toggles): fill (hold Space), points, handles, point numbers, direction/start point, curvature comb, extrema/inflections, metric lines and Bangla headline zone, guides, grid, background layer, other masters, problems, anchors, coordinates, measurements.

### 7.1 Tools (Draw mode)
| Key | Tool | Behaviour |
|---|---|---|
| V | Select | contours, components, anchors as wholes; box select; frame handles move/scale/rotate |
| A | Points | points and handles; drag segment bends it keeping handle directions; Alt-drag = handles only; Shift constrains 45°; double-click point = smooth/corner; double-click segment = select contour |
| P | Pen | click corner, drag smooth, Alt-drag one-sided handle, click start to close, click an open end to continue, click segment adds point |
| Shift+P | Rapid pen | click a corner, Alt/Shift-click a smooth point; handles worked out through the points; click the first point or Enter closes, Esc cancels |
| N | Pencil | freehand → fitted curves with extremes (`fitFreehand`) |
| K | Knife | drag across contours to cut; Alt = slice into closed shapes |
| Shift+E | Eraser | rub across the outline: a round band of the set width is cut away (`eraseAlong`) |
| M | Measure | drag: distance, angle, crossings; hover gap = thickness; hold G anywhere = stems and counters |
| W | Mesh warp | a 4×4 grid over the selected points (or the whole glyph); drag its nodes to bend the outline (`meshWarp`) |
| U | Shapes | rectangle / rounded / ellipse / polygon / star (long-press to pick); Shift square, Alt from centre; click = numeric box |
| H / Space | Hand | pan |
| Z | Zoom | click in, Alt-click out; Ctrl+wheel zooms at the pointer; Ctrl+0 fit, Ctrl+1 100% |

Hold a tool's key for a temporary switch. Arrows nudge 1, Shift 10, Ctrl 100 (Alt = power nudge: handles follow proportionally). Delete removes points keeping the shape (refit); Alt+Delete breaks the contour.

### 7.2 Contour menu (the commands, one home in the menu + palette, frequent ones also in the inspector's Points section)
Point type (corner/smooth/tangent, S / Shift+S), Add extremes, Add inflections, Add points at crossings, Remove needless points (simplify with tolerance), Harmonize, Balance handles, Tunni lines (toggle, draggable), Line ↔ curve, Set start point, Reverse, Correct directions, Sort contours, Align / Distribute / Make parallel, Round to integers, Join / Break / Close, Remove overlap, Union / Subtract / Intersect / Exclude (selection), Offset contour, Corners (round, chamfer, ink trap), Copy to background, Swap with background.

### 7.3 Inspector sections for Draw
- **Glyph**: name, Unicodes (+ from name), Unicode name, width/LSB/RSB (accept links), recipe, kerning groups L/R, flag, tags, note, export toggle, lock, used in (dependencies).
- **Selection**: points: X, Y (relative/absolute), type; handles: length/angle; contours: count, direction, start; component: glyph, x/y/scale/rotation, decompose, open; anchor: name, x, y; guide: position, angle, name, colour, lock.
- **Transform** panel: move x/y, scale x/y (% or units, keep stems), rotate, slant, flip H/V, origin picker (9 points + baseline), round; applies to points, contours, the glyph, or all glyphs selected in the Font tab.

### 7.4 Space mode (2)
Edge handles at each glyph's left/right; drag them, or drag the glyph inside its width; numbers under every glyph (W, L, R) editable inline with links. Keys: Ctrl+←/→ LSB, Alt+←/→ RSB, Shift ×10, `;` auto-space current glyph, `=` centre. Metric links resolve live; glyphs whose link is out of date get an amber number. Menu Metrics: Auto space (selection/all, method: optical; reference pair per script `n o` / `ক ব`), Link similar glyphs, Set width/sides (batch), Monospace, Tracking.

### 7.5 Kern mode (3)
A badge between each pair (blue negative, amber positive); drag the right glyph or ←/→ ±1 (Shift ±10, Ctrl ±100) on the pair at the cursor; edits go to the group pair; Alt makes an exception (lock icon); `W` swaps the pair; group members as a faint cloud (toggle). Menu Kerning: Autokern (selection, list), Generate groups, Audit (collisions/too close), Pair lists (Latin, Bangla, numbers), Clean/Compress/Flatten.

## 8. Kerning tab
Table of all pairs (left, right, value, kind: group/exception/glyph): filter (`A *`, `* V`, `@O`), sort by value, multi-select relative change, delete; columns for each master. Right side: **Groups** (left/right): list, members as chips, drag glyphs in, generate. A **Review** mode shows each pair big with ←/→ adjust and Enter next (Superkerning-style), suggested pairs from autokern marked "suggested".

## 9. Features tab
Left: features list (by script: Bangla, Latin…; each feature with its lookups); right: three views of the same data:
- **Rules**: readable rows `ক ্ ষ → ক্ষ`, `f i → f_i`, `a → a.ss01`, `context ক [্ য] → ্য.alt`, `A V −80` (pair), mark/anchor lookups; *Add rule* by kind (one→one, one→many, many→one, one→alternatives, in context).
- **Code**: `.fea` of the same data, editable; errors underlined live; unsupported statements kept verbatim.
- **Test**: a text box and **Trace**: step through every lookup with the glyphs that changed highlighted; dotted circle / .notdef / visible hasanta warnings.
- Header actions: *Add automatic features* (from names, anchors, kerning, Bangla parts), *Conjunct matrix* (Bangla consonant × consonant: works / parts / broken; click to trace or build), lookup flags per lookup, stylistic set names, ligature carets (from the Glyph inspector), languagesystems.
- Opened fonts keep their own GSUB/GPOS until a feature is edited, so opening and saving never changes a font's layout.

## 10. Other parts

### 10.1 Info tab
Pages on the left: **Names** (all name IDs, languages), **Style** (weight/width class, italic angle, style linking, fsSelection), **Dimensions** (UPM with "scale everything", ascender, cap, x/headline, descender, line spacing hhea/typo/win with "fit to glyphs" and "same for family"), **Axes & masters** (axes, avar map, masters, instances, STAT), **Licence & embedding** (presets OFL/Apache/CC BY/proprietary, fsType, vendor, URLs), **OS/2 details** (sub/superscript, strikeout, underline, PANOSE with labels, ranges), **Notes** (project note, FONTLOG, lib), **Export defaults**.

### 10.2 Problems drawer
Checks from `health.js` + `outlineChecks.js` + new ones (§Q rows), run after each change (debounced; outline checks only on changed glyphs). Grouped by kind with counts; each item: glyph chip (opens it with the spot marked), message, *Fix*; *Fix all of this kind*; settings (which checks run). Red markers on the canvas when "Show problems" is on.

### 10.3 Components and recipes
Inspector Glyph › Recipe field: `= A + acutecomb@top`, `= f & i`, `= ক + ্ + ষ`; Enter builds; "Keep linked" makes an auto glyph rebuilt when sources change (amber mark when out of date). Glyph menu: Build glyphs… (tabs: Accented, Ligatures & conjuncts, Variants, Small caps & figures), Convert selection to component, Find composites, Show where used, Save to parts library / Insert part.

### 10.4 Layers and masters
Inspector panel *Layers & masters*: masters (name, location, colour, eye, lock, compatibility dot), background layer row (copy/swap/clear). Title bar master picker switches the edited master. Info › Axes & masters adds axes/masters (empty, copy, from open font, interpolated). *Variations* panel: a slider per axis drives the whole Text tab (interpolated live); "Edit all masters" toggle replays point edits (carryEdit); Glyph menu *Match masters* (matchmaker) for an incompatible glyph.

### 10.5 Actions and scripting
Glyph menu › Actions… (dialog: actions grouped, settings, before/after preview of up to 12 glyphs, scope current/selected/all, saved sets). Help › Scripting opens a script editor in a tab (runs in a worker on a copy, applied as one undo step, examples).

### 10.6 Pictures, tracing, handwriting
Background picture per glyph (inspector › Glyph › Picture: opacity, lock, fit), Contour menu › Trace picture (threshold, smoothness, preview). **Handwriting sheet** (new font template or File › Handwriting sheet): make a printable PDF/PNG grid for the target characters with baseline, x-height/headline guides and corner marks → print, write, scan or photograph → drop the image → corners found, cells cut, each cell traced into its glyph, sides set → review grid with accept/redo per glyph.

### 10.7 Export
Dialog with presets on the left: **Web** (WOFF2 + WOFF + CSS + demo page), **Desktop** (OTF CFF or TTF), **Variable** (TTF + WOFF2), **Source** (`.gsx`, UFO zip). Middle: options folded (overlaps merge, directions, hinting, production names, subset, keep editing data, file names). Right: **report** before download: problems found (errors block with "Download anyway"), automatic changes that will happen, file sizes. Last choice remembered per project.

### 10.8 Project file `.gsx`
JSON: `{ format: 'gsx', version: 1, project fields, glyphs (contours, components, advance, meta), design, rules, anchors, raw tables as base64 }`; download/open from the project menu and Studio home; diffable, git friendly.

## 11. Data and engine (kept from the engine branch)
- The project (`engine/project.js`) stays the in-memory model: glyph ids never move; raw tables pass through; `compileProject` writes TTF; `otf.js` writes CFF.
- Source data (`engine/source.js`): `p.design` (guides, groups, kerning, notes, settings, masters) and `glyph.meta` (flag, tags, note, noExport, metrics links, kern groups, recipe, background, guides, locked, gdef, carets, masters).
- Every change is a pure function returning a new project; the editor keeps `past`/`future` with labels (history panel), selection restored on undo. Saved to IndexedDB a moment after each change (existing `projectStore`).
- Compile for preview is debounced; the Text tab shapes with the last compiled font and draws the dragged glyph from its live outline.

## 12. One home per feature (the map)

| Feature | Its home | Also reachable from (links only) |
|---|---|---|
| Glyph properties | Inspector › Glyph | status bar click |
| Point/contour commands | Contour menu | palette, inspector › Selection buttons for the 6 most used |
| Transform | Inspector › Transform | palette |
| Spacing numbers | Text tab Space mode | Font tab list view columns |
| Kerning values | Text tab Kern mode, Kerning tab | — |
| Kerning groups | Kerning tab › Groups | Inspector › Glyph (L/R fields) |
| Features | Features tab | Progress checklist |
| Anchors | Text tab (on canvas) + Inspector › Anchors | — |
| Problems | Problems drawer | Progress, status count, export report |
| Font names/metrics/licence | Info tab | Progress |
| Masters | Info › Axes & masters, Inspector › Layers & masters | title bar picker |
| Export | Export dialog | title bar button only |
| History | Inspector › History | undo/redo buttons |

## 12a. Keys as built

Modes: `1` Draw, `2` Space, `3` Kern. Tabs: `Alt+1` all glyphs (Font tab), `Alt+T` new text tab, `Alt+I` font info, `Ctrl+K` palette. Knife moved to `K` and Measure to `M`, because the modes took the number keys. The interface language (English / Bangla) is switched on the Studio home page or in View.

## 13. Build order (stage 3)

Each step ends with lint, tests and build passing and the app working; committed on `feat/studio`.

| Step | What |
|---|---|
| 1 | Studio shell: route `/studio`, home, open/close/save projects, editor window regions, tabs, commands registry, menus, palette, NumberField, status bar, undo/history |
| 2 | Font tab: virtualised canvas grid, ghosts of missing targets, captions, marks, sidebar with counts, search words, list view, add/duplicate/safe delete, flags/tags/notes |
| 3 | Text tab: shaped line, current glyph, view (zoom/pan/fit), metric lines, select/points/pen/shapes tools, components drawn, guides, snapping, preview strip |
| 4 | Contour menu + inspector selection fields + Transform panel + booleans + background layer |
| 5 | Space mode, metric links, auto space |
| 6 | Kern mode, Kerning tab (table, groups, review), autokern |
| 7 | Info tab (all pages) |
| 8 | Features tab (rules, code, trace, auto features, conjunct matrix) + anchors on canvas |
| 9 | Problems drawer + canvas markers + fixes |
| 10 | Recipes, build glyphs, components workflow, parts, generators, actions, scripting |
| 11 | Masters & layers panel, variations, matchmaker |
| 12 | New font start (3 steps), Progress tab, targets, handwriting sheet, tracing, more tools (rapid, pencil, brush, knife, eraser, measure) |
| 13 | Export dialog (presets, report), `.gsx` |
| 14 | Remove the old Lab screens, Bangla strings, docs (README, ARCHITECTURE), full browser pass (desktop + phone, light + dark) |
