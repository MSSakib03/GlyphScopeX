# FontLab 7 / 8 / 9 — complete feature inventory for the GlyphScopeX redesign

Purpose: a full list of what FontLab does, how each feature works for the user, and the logic behind it where FontLab documents it. It is input for the GlyphScopeX browser font editor redesign.

Conventions
- One line per feature: **Name**: how the user invokes it (gesture, key or dialog) → what it does / the logic.
- `(?)` = from general knowledge of FontLab or unclear in the sources. Check it before relying on it.
- Keys are written for Windows (Ctrl, Alt). On macOS Ctrl is usually Cmd, and Alt is Option. FontLab sometimes means the physical Control key; the text says so where it matters.
- FL7 = FontLab 7, FL8 = FontLab 8 (8.0–8.4), FL9 = FontLab 9 (released 2026, help at help.fontlab.com/fontlab/9).

Main sources (listed again per section)
- FL9 manual: https://help.fontlab.com/fontlab/9/ (Volume One, chapters m01–m10)
- FL8 what's new: https://help.fontlab.com/fontlab/8/whats-new/ and release notes https://help.fontlab.com/fontlab/8/whats-new/release-notes/
- FL7 manual: https://help.fontlab.com/fontlab/7/manual/
- FL9 product page: https://fontlab.com/VI (it currently serves the FontLab 9 announcement)

---

## 1. App shell, workspace and panels

Sources: https://help.fontlab.com/fontlab/7/manual/ (Appendices: UI, Panels), https://help.fontlab.com/fontlab/8/whats-new/whats-new-01-explore-prepare/, https://help.fontlab.com/fontlab/9/articles/customizing-the-workspace/index.html, https://help.fontlab.com/fontlab/9/articles/commands-and-shortcuts/index.html

### Windows and tabs
- **Font window**: one per open font. Shows the glyph grid or list. Several fonts open as tabs or as separate windows.
- **Glyph window**: an editing canvas with a text line, opened by double-clicking a glyph cell. Each window can hold several tabs.
- **Glyph window tabs**: Window > New Tab. Each tab keeps its own text and mode. New Metrics Tab and New Kerning Tab open a tab already in that mode.
- **Fonts window / Fonts panel**: lists all open fonts. Select several fonts to export them together or run family-wide operations.
- **Sketchboard window**: a free drawing and specimen canvas that is not tied to any glyph (see §21).
- **Welcome dialog**: shown at start. New font, open recent, tutorials, news.
- **Font tab path**: hover a font tab to see its file path. Cmd/Ctrl-click the title shows a path menu.

### Workspace and panels
- **Panels**: Window > Panels > … Each panel can float, dock or stack into tabs.
- **Infinite panel dock (FL8.3+)**: a vertical, scrollable dock that holds many panels in one column. Each panel collapses to its header.
- **Workspaces**: save and switch whole layouts (panels, positions, toolbars) per task such as drawing, spacing, features or proofing. Predefined workspaces ship with the app.
- **Toolbar**: tool buttons. It docks vertically at a side or horizontally at the top or bottom. **Compact mode** groups related tools behind popups; double-click an empty area of the toolbar to switch modes.
- **Toolboxes (FL8)**: double-click a tool button to open its toolbox of sub-tools and options. Examples: Pen/Rapid sub-tools, Soft Pencil/Soft Brush, and Stem Move/Thickness/Rotate.
- **Property bar**: a context bar whose centre changes with the active tool and selection. It shows glyph name and metrics, or node X/Y, element transforms and so on.
- **Control bars**: View > Control Bars toggles the Text Bar, Glyphs Bar and Property bar.
- **Glyph window widgets (FL8)**: small movable canvas panels. Examples: Contextual widget (X/Y and W/H of the selection), Glyph widget, Variations widget and Metrics widget. Show only the ones a task needs.
- **Context menus (FL8.4)**: the right-click menu lists operations relevant to the active tool, plus a Help entry.
- **Commands & Shortcuts palette**: Ctrl+Shift+P. Searchable list of every command, where you also customise shortcuts.
- **Repeat last command**: Ctrl+R.
- **Dark and light UI themes**: FL8 refined the light theme.
- **Slider-based numeric input (FL8)**: numeric fields accept arithmetic (for example `120*2`) and can be dragged like sliders. (?) for the exact gesture.
- **Lever dragging (FL8)**: a precision drag where moving the pointer changes the value by a fraction. On macOS hold Cmd while dragging. It works for points, metrics and kerning.
- **Undo/Redo**: global undo across glyphs. FL8.2 made undo keep the selection, and selection changes can be undone separately.
- **History panel**: a list of undo steps. Click a step to go back to it. (?) for the per-glyph scope.
- **Autosave and backups**: periodic backup files. FL VI users complained that old backups were never deleted (see §24).
- **Preferences**: pages include General, Glyph Window, Font Window, Editing, Distances, Spacing, Texts, FontAudit, Variations, Export, Python and Aidus (FL9).
- **Distances preferences**: hit-distance for nodes (default 3 px) and guides (default 4 px), snap distance (default 5 px), and nudge steps (1/10/100 units).
- **Non-English keyboard shortcuts**: single-key shortcuts can follow physical key positions instead of layout characters.
- **Temporary tool by holding its key**: hold a tool's key to switch to it, release to return. Example: hold A for the Contour tool.
- **F1 contextual help**: F1 over a control opens its help. Shift+F1 is help mode. F1 over a metrics field shows the expression syntax.
- **Output panel**: messages, errors and warnings, such as unresolved metrics expressions or compile errors.
- **User data folder**: editable data files (`alias.dat`, encodings, `.nam` name tables, glyph-generation tables) that override the app's defaults.
- **Performance (FL8.3)**: claimed up to 8× faster, and up to 2× faster on Mac in FL8.4.

### Panel catalogue (Window > Panels)
- **Anchors & Pins panel**: lists the glyph's anchors and pins with name, position and expression. Add, rename, lock and delete them.
- **Brush panel**: brush nib size, angle and shape for Power Brush strokes.
- **Classes panel**: glyph classes, kerning classes and OpenType classes (see §11).
- **Color panel**: fill and stroke colour for elements (colour fonts).
- **Elements panel**: elements in the glyph, element references, contours per element, and total points and nodes (FL8.2).
- **Features panel**: the OpenType feature code editor (see §12).
- **FontAudit panel**: live list of outline problems with Fix, Fix Similar and Fix All (see §16).
- **Font Info panel**: a dockable version of some Font Info values. (?)
- **Font Map panel**: a mini Font window grid inside the Glyph window. Drag cells into the canvas.
- **Fonts panel**: all open fonts, for family operations and batch export.
- **Gallery panel**: a library of reusable shapes or elements to drag in. (?)
- **Glyph panel**: name, Unicode, tags, flag, kerning classes (FL8.2), note, export flag, and the glyph's metrics fields.
- **Guideline panel**: properties of the selected guide: position, angle, expression, colour, name, measurement flag.
- **History panel**: undo history.
- **Image panel**: properties of the background or placed image: brightness, contrast, threshold, autotrace settings.
- **Kerning panel**: table of stored kerning pairs with filtering and batch operations (see §10).
- **Layers & Masters panel**: layers of the current glyph with visibility, lock, service/mask, wireframe, master and colour (see §8).
- **Lookups panel (FL9)**: a visual OpenType lookup browser and debugger (see §12).
- **Measurements panel**: distances and angles between selected points. (?)
- **Metrics panel**: metrics fields and expressions for the current glyph(s). (?)
- **Node panel**: X/Y, node type, smart-corner radius, ink-trap width and corner tension for the selected node.
- **Output panel**: log and errors.
- **Pairs & Phrases panel**: sample text lists, kerning pair lists and phrase generators for the text line.
- **Preview panel**: live text preview, waterfall and variation samples (see §17).
- **Scripting panel**: Python console and editor with a debugger (FL9).
- **Selections panel (FL8)**: stores named selections. Selections persist when you switch master.
- **Source panel**: serialised source (JSON) of the active object, editable directly.
- **Stroke panel**: Power Stroke / stroke filter settings: width, caps, joins and distribution.
- **Superkerning panel (FL9)**: combined review of stored and suggested pairs (see §10).
- **Swatches panel**: colour swatches and palettes for colour fonts.
- **Tables panel**: view and edit compiled tables (name, OS/2, hhea, etc.). (?)
- **Transform panel**: numeric move, scale, rotate, slant, mirror and align with a reference point. % or units through one dropdown (FL8.2).
- **Variations panel**: axes sliders, master locations and an interpolation preview (see §8).
- **View panel / View sets (FL9)**: toggles for every display detail, saved as named view sets.
- **Notepad (FL9)**: styled specimens stored with the font (see §17).
- **Aidus Chat (FL9)**: AI chat panel (see §23).

---

## 2. Font window

Sources: https://help.fontlab.com/fontlab/9/articles/m02-overview-the-font-window-and-the-glyph-set/index.html, https://help.fontlab.com/fontlab/9/articles/font-window-anatomy/index.html, https://help.fontlab.com/fontlab/7/manual/ (Font Window, Glyph Cell Marks)

### Layout
- **Title bar**: font name; for multi-master fonts, also the active master.
- **Property bar**: sidebar toggle, Font Info button, layer/master selector, Hide unfiltered glyphs, Cell Caption, Filter type and Filter, Sort, Color Flag, Search.
- **Content area: Table view**: a scrollable grid of glyph cells. Empty cells show expected glyphs that are missing.
- **Content area: List view**: sortable, editable rows with configurable columns (name, Unicode, width, LSB/RSB, classes, tags, …). Columns dialog.
- **Table + List side by side**: buttons at the far right of the status bar.
- **Status bar**: glyph name, Unicode, advance width and sidebearings, kerning classes, tags, recipe field, and selected/filtered/total counts.
- **Cell size**: fixed column count or Flex (slider plus smaller/larger buttons). Zoom the grid with a keyboard shortcut. (?)
- **Cell proportions**: Tall, Square, Wide or Extra Wide (Preferences > Font Window), applied globally.
- **View as Sections**: collapsible groups such as Uppercase, Lowercase, Figures, Punctuation, Marks, Symbols and scripts. Display only; glyph order is unchanged.
- **Character placeholders**: grey reference images of expected characters drawn from a system font. You choose the source font in preferences.

### Cell captions (Cell Caption menu)
- **Caption: Glyph name**.
- **Caption: Unicode**.
- **Caption: Character**.
- **Caption: Index / GID**. (?)
- **Caption: Advance width**.
- **Caption: LSB / RSB**.
- **Caption: Kerning classes**.
- **Caption: Metrics expressions**. (?)
- **Caption: Tags / note text**. (?)
- **Caption: Recipe**. (?)

### Cell marks and indicators
- **Modified mark**: a line on the upper edge for a modified glyph or layer.
- **Name/Unicode mismatch**: a red or yellow caption line for an unrecognised name or a name that does not match its Unicode.
- **Composite symbol**: grey for components only; darker for components mixed with drawn contours.
- **Auto layer mark**: a blue block when the content is generated from a recipe.
- **TrueType hinting mark**: a blue or dark-yellow T for imported binary or editable TT hints.
- **FontAudit mark**: a red mark when the glyph has audit issues.
- **Note icon**: glyph has a note; larger cells show the note text.
- **Advance shading**: the advance width is shown as a shaded region.
- **No-export mark**: the glyph is excluded from export (FL8).
- **Color flag**: the cell background is tinted with the glyph's flag colour.
- **Show in cell preferences**: toggle each mark on or off. Hiding a mark does not change the data.

### Sidebar (filters and navigation)
- **Basics**: starting glyph sets for coverage planning (for example Latin Basic, Latin-1).
- **Categories**: Unicode categories (letters, marks, punctuation…), case, tags, and layer-related views.
- **Scripts**: coverage by writing system, showing existing and missing glyphs.
- **Encodings / Code pages / Unicode ranges**: filter by encoding file, code page or Unicode block. (?) for exact group names.
- **Languages**: filter glyphs needed for a language. (?)
- **Search History**: recent filters.
- **Bookmarks**: saved, named filters.
- **Smart Filters (FL9)**: describe a glyph set in natural language; Aidus turns it into a reusable filter.
- **Hide unfiltered glyphs**: show only matches, or show all glyphs with the matches highlighted.
- **Filter Type**: decides how the collection is organised (font order, encoding, Unicode, etc.).
- **Prospective filters**: show target glyphs not yet in the font as empty cells; select them and choose Create to add them.

### Search, sort and select
- **Search field**: type a condition such as a name suffix (`.ss01`), a tag, Unicode, or a width threshold; it builds a view.
- **Find Glyphs dialog**: advanced search by name, Unicode, tag, flag, layer properties and so on. (?)
- **Sort Cells**: by index (font order), name, Unicode, script, category, width, flag colour, or last-modified (?). Sorting changes only the view.
- **Reorder glyphs**: drag cells to change the actual glyph order (in the Index view).
- **Select glyphs**: click, Shift-click for a range, Ctrl-click to toggle, marquee drag, select all.
- **Current vs selected glyph**: the current glyph is the focus; selected glyphs are the scope for batch commands.
- **Type to jump**: typing a character in the Font window selects that glyph (M selects m; tool keys do not apply here).

### Glyph identity and metadata
- **Glyph name, index and Unicode(s)**: a glyph can carry several Unicodes.
- **Generate Names**: Glyph > Generate Names creates names from Unicode using the standard or a custom `.nam` table.
- **Generate Unicodes**: creates Unicode values from glyph names (AGL-style parsing such as `uni0041` and `u1F600`).
- **Font-specific `.nam` mapping**: a per-font name table that overrides the default table.
- **Rename glyph**: from the Glyph panel or status bar. FL8 can rename a glyph together with its suffixed alternates.
- **Export names**: choose production vs friendly names for export while keeping working names in the source.
- **Tags**: several tags per glyph, a tag can be shared by many glyphs, and you can filter by tag.
- **Color flags**: mark cells with colour flags for review and workflow. Filter and sort by flag.
- **Glyph notes**: free text per glyph. `#!` in a recipe also stores a note.
- **Exclude from export (FL8)**: a per-glyph flag.
- **Glyph properties**: Unicode, name, tags, note, flag, kerning classes, export flag and recipe, edited in the Glyph panel or status bar.

### Editing the glyph set
- **Create glyphs from filter**: select empty prospective cells and use Glyph > Create (or double-click an empty cell (?)).
- **Add Glyphs dialog**: type glyph names or Unicodes (list or range) and create them.
- **Add Glyphs from Catalog (FL9)**: pick Unicode glyphs from a catalog and create them in batch.
- **Create glyphs with suffix (FL8)**: Duplicate or Create alternates with common suffixes (`.ss01`, `.sc`, `.alt`, …).
- **Duplicate glyph**: Paste Special/Duplicate can copy kerning class membership (FL8.2).
- **Remove glyphs**: delete after checking references. FL8 cleans up the deleted glyphs' class membership.
- **Copy/paste glyphs**: between fonts. Paste either adds new glyphs or replaces the selected destinations.
- **Paste Special**: choose what to paste (contours, metrics, anchors, guides, kerning class membership…).
- **Drag-and-drop cells**: move or reorder within a font; copy to another font (with Alt for a copy (?)).
- **Encoding files**: save or load an ordered glyph collection (`.enc`) for reuse and exchange.
- **Compare fonts**: compare two fonts' glyph sets and contours. (?) for the exact UI.
- **Print Font window / glyph map**: print a glyph overview.

---

## 3. Glyph window and edit view

Sources: https://help.fontlab.com/fontlab/9/articles/m03-overview-drawing-and-spacing-glyphs/index.html, https://help.fontlab.com/fontlab/9/articles/glyph-window-anatomy/index.html, https://help.fontlab.com/fontlab/9/articles/text-in-the-glyph-window/index.html, https://help.fontlab.com/fontlab/7/manual/Text-tool/

### Text line and glyph text
- **Edit view across glyphs**: the canvas shows a line of text. Each glyph is editable in place, and you click a glyph to make it current.
- **Text Bar**: a text field at the top (View > Control Bars > Text Bar). It holds characters plus glyph-text notation.
- **Glyph-text `/name`**: `/a.ss01` addresses a glyph by name; `/A/Aacute` gives several glyphs. Put a space after a name before literal text.
- **Unicode escape**: `\u0041` inserts the glyph for that code point.
- **Current-glyph repeater**: `\@` is replaced by whichever glyph is current, so `n\@n\@` keeps the context while you browse.
- **Explicit space**: `/space`.
- **Glyph lookup**: in Text mode, `/` opens a name lookup and `#` opens a code-point lookup, then inserts the glyph.
- **Glyphs Bar**: a one-row strip of glyph cells. Return or double-click makes a glyph current.
- **Content sidebar**: text field, predefined strings, before/after strings, simulated tracking and leading, Features toggle, and case conversion.
- **Before/after strings**: constant context such as `nn` + glyph + `nn` placed around every glyph in the sample.
- **Predefined texts**: Preferences > Texts. Choose from a dropdown; Text > Next/Previous Phrase cycles through them.
- **Text wrap**: Manual, Auto (wrap to the column) or Table (glyph cells). Wrap > Apply converts the wrapping into hard breaks.
- **Text history**: Back/Forward buttons beside the text field.
- **Bidirectional text**: mixed LTR/RTL text shown in visual order with shaping.
- **Features preview in text**: switch on OpenType features to see substitutions in the edit text (HarfBuzz).
- **Multiple masters in one line (FL8.4)**: the same glyph repeats at different masters or variation locations, each with its own display.
- **Smart content generation**: build proof text from words that contain the current letter, spacing strings, or glyphs with a given property.
- **Cousins**: related glyphs shown faintly as visual references. (?) for the details.
- **Echo text**: a secondary view that follows another view's text.
- **Edit Across Glyphs**: Edit > Edit Across > Glyphs lets selection and editing span several glyphs in the line. Inactive glyphs must be unlocked.
- **Edit Across Layers / Masters**: editing applies to all visible master layers (see §8).
- **Lock inactive glyphs**: protects neighbouring glyphs from accidental edits.

### Modes (set by the active tool)
- **Edit mode**: Contour and drawing tools. Outlines are editable.
- **Metrics mode**: Metrics tool (M). Spacing controls, sidebearing fields and the metrics table.
- **Kerning mode**: Kerning tool (K). Kerning widgets between glyphs and the classes cloud.
- **Text mode**: Text tool (T). Type and edit the text. It turns into Auto Preview after a few seconds of inactivity.
- **TT Hinting mode**: TrueType Hinting tool with a pixel preview.
- **Sigma mode (FL9)**: interpolation trajectory editing.

### View and navigation
- **Zoom**: Ctrl+scroll, Z/X keys in preview, View > Zoom > Fit Selection (Ctrl+4), fit glyph, 100% / actual size. (?) for some keys.
- **Pan**: hold Space and drag, or scroll.
- **Instant preview**: hold the backtick (`) to see a high-quality filled preview without nodes.
- **Detailed / Inactive / Preview views**: how much drawing detail shows for active glyphs, inactive glyphs and preview.
- **Outline appearance**: filled, outlined, or both; colours; fill for inactive glyphs; node size.
- **Show nodes / handles / coordinates**: toggles, including coordinates for key nodes only (FL8).
- **Show curvature comb**: View > Show > Curvature. Equal comb heights on both sides of a node mean G2.
- **Rulers**: Ctrl+Shift+R. Font units, zero at the baseline, advance interval.
- **Grid**: a configurable design grid with spacing, subdivisions, colour and slant (italic grid).
- **Slanted metrics view**: sidebearings shown at the italic angle.
- **Vertical metrics lines**: ascender, descender, caps height, x-height, baseline, Safe Top/Bottom, and font guides.
- **Zones display**: PS alignment zones shaded.
- **Metrics table**: a numeric strip under the text with width, LSB, RSB and kerning per glyph. Editable.
- **Scoreboard**: enlarged on-screen readout of the current drag value, such as coordinates, thickness or angle.
- **Snapping**: View > Snap toggles snapping to nodes, guides, grid, metrics, zones and hints. Hold Ctrl while dragging to suspend it.
- **Extended snapping (FL8)**: snaps to continuation lines, perpendicular lines and centrelines.
- **Suggestions (FL8)**: Suggest Distance shows snappable offsets at set X/Y distances; Suggest Stems snaps to standard stems.
- **Follow italic angle**: Contour > Coordinates > Follow Italic Angle. Vertical moves follow the slant.
- **Mask layer display**: shows the mask as a reference outline.
- **Show FontAudit overlay**: Ctrl+Shift+F.
- **Show kerning classes cloud**: View > Metrics & Kerning > Kerning Classes. Class members appear as a faint cloud.
- **Show anchors, pins and guides**: separate toggles.
- **View sets (FL9)**: save combinations of display details and switch between them.
- **Glyph window background colour per mode**: for example a different background in Kerning mode.

### Measurement
- **Guides tool measuring**: click-drag measures the distance between objects (like the FLS5 Meter tool).
- **Quick Measurement (FL8/9)**: hold G temporarily; measurements follow the pointer.
- **AutoMeter (FL8)**: automatic labels for stem widths, counters, segment lengths, curve tensions and corner angles.
- **Relative node offsets (FL8)**: shows dx/dy between neighbouring nodes.
- **Measurement line**: a persistent measurement line in the glyph, as in FL7 Basics ("Measurement Line"). (?)

---

## 4. Drawing and editing tools

Sources: https://help.fontlab.com/fontlab/7/manual/Contour-tool/, Pen-tool, Rapid-tool, Pencil-tool, Brush-tool, Knife-tool, Eraser-tool, Scissors-tool, Magnet-tool, Fill-tool, Element-tool, Guides-tool, Matchmaker-tool, Text-tool (all under https://help.fontlab.com/fontlab/7/manual/), https://help.fontlab.com/fontlab/9/articles/the-stem-tool/index.html, https://help.fontlab.com/fontlab/9/articles/the-sigma-tool/index.html, https://help.fontlab.com/fontlab/8/whats-new/whats-new-02-draft-draw/

### Contour tool (A; hold A for a temporary switch)
- **Click node**: select it.
- **Shift-click node**: add to the selection. Segments between selected nodes are selected too.
- **Alt-click or Ctrl-click selected node**: remove it from the selection.
- **Click segment**: select only that segment.
- **Drag empty area**: rectangle marquee. Add Shift to add or remove.
- **Alt-drag empty area**: lasso marquee.
- **Marquee skips handles**: the default; a preference changes it.
- **Double-click contour / Alt-click near it**: select the whole contour.
- **Shift-double-click segment**: add or remove the whole contour.
- **Click empty canvas**: deselect.
- **PgUp/PgDn**: move the selection to the next or previous node.
- **Drag node**: moves the node with its handles and snaps to visible objects.
- **Shift-drag node**: constrain to horizontal or vertical.
- **Alt-drag node**: move the node and keep its handles where they are.
- **Alt-drag smooth node**: the node slides on the line between its handles.
- **Alt+Ctrl(Cmd)-drag smooth node**: move while keeping curvature optimised (all four control points adjust).
- **Ctrl+Alt-drag node**: move and proportionally nudge the handles of both adjacent segments (Power Nudge-like).
- **Alt+Shift-drag single node**: slide the node along its curve; the handles are recalculated so the shape is kept.
- **Shift-double-click nearly aligned point**: snap it to exact horizontal or vertical alignment with its neighbour.
- **Drag unselected segment**: grabs a temporary point on the curve and reshapes it (handles change).
- **Drag handle**: move it. The opposite handle of a smooth node stays collinear.
- **Shift-drag single handle**: change its length and keep its angle.
- **Alt-drag handle**: the opposite handle moves too, mirroring the angle (and the length on smooth nodes).
- **Shift+Alt-click handle**: retract (delete) the handle.
- **Double-click handle on a sharp node**: align its angle to the opposite handle.
- **Shift-double-click handle**: snap the handle angle to the nearest horizontal or vertical.
- **Alt-double-click handle on a smooth node**: slide the node to the nearest extremum.
- **Double-click node**: toggle sharp/smooth. A corner between a line and a curve becomes tangent.
- **Ctrl-click (physical Control) / right-click node**: context menu of node types and operations.
- **Alt-double-click sharp node**: normalise the corner (reset the handles to a natural corner).
- **Shift+Alt-double-click sharp node**: convert it to a Smart Corner.
- **Alt-double-click smooth node**: Harmonize (make it G2).
- **Shift+Alt-double-click smooth node**: convert it to a Genius node (always G2).
- **Ctrl+Alt-click line**: convert it to a curve.
- **Ctrl+Alt-click curve**: balance its handles.
- **Ctrl+Alt-click segment**: add a node.
- **Shift+Ctrl+Alt-click segment**: add a node at the extremum if one is missing.
- **Alt-drag selected segment**: duplicate it.
- **Backspace on node**: delete the node and keep the contour closed (the shape is approximated).
- **Delete on node**: break the contour at the node. A second Delete removes the segments (preference).
- **Backspace with segment(s) selected**: merge the adjacent nodes, keeping the path.
- **Delete with a single segment**: delete the segment and keep its end nodes (opens the contour).
- **Backspace with handle selected**: convert the curve to a line.
- **Arrow keys**: nudge by 1 unit; Shift+Arrow by 10; Ctrl/Cmd+Arrow by 100 (Windows uses Shift+Ctrl+Alt+Arrow).
- **Hold Ctrl while dragging**: no snapping.
- **Shift+C (tap)**: toggle Power Nudge. Hold C to turn it on temporarily while dragging.
- **L (tap)**: toggle Tunni Lines.
- **Sub-tools (FL8)**: Nudge, Slide (arrow keys move a node along its curve), harmonised drag, and Lever precision drag.
- **Slanted selections (FL8)**: marquee selection follows the italic angle.
- **Persistent selections (FL8)**: the selection carries to corresponding nodes when you switch masters; selections can be stored in the Selections panel.
- **Drag sidebearings with the Contour tool (FL8.2)**: optional; larger sidebearing fields appear in the property bar.

### Pen tool (P)
- **Click**: start a contour with a line node.
- **Press-drag**: make a curve node; the drag sets the handle.
- **Click the start node**: close the contour. Drag there to set the closing handles.
- **Click a segment**: add a node.
- **Click the end node of an open contour**: continue drawing from it.
- **Click an existing node**: delete it (or remove its handles).
- **Drag from a corner node**: convert it to smooth.
- **Alt-drag handle**: move one handle independently, making a cusp.
- **Shift**: constrain to 45°.
- **Esc**: stop drawing and leave the contour open.
- **Pen and Rapid sub-tools (FL8)**: switch between pen styles from the toolbox.

### Rapid tool (FL7 key 5 (?), Pen toolbox in FL8)
- **Click**: add a straight (corner) node.
- **Double-click or Ctrl-click**: add a smooth node.
- **Ctrl+Alt-click**: add a tangent node.
- **Alt-click**: add a control point instead of a node; consecutive control points make the tool insert the intermediate nodes.
- **Click-drag**: reposition the point just placed.
- **Double-click placed node**: toggle straight/smooth.
- **Drag Rapid handle**: change that segment's tension. **Double-click handle**: reset to the font default tension (Font Info > Curve Tension).
- **"Remembers last state" preference**: keep adding the same node type until toggled.
- **Logic**: curves come from node positions plus a global tension, like a Spiro or Hobby spline, so no handle dragging is needed. Output converts to cubic Béziers when you change tool.

### Pencil tool (N)
- **Drag**: freehand contour, fitted to Béziers.
- **Alt while drawing**: straight lines. **Alt+Shift**: horizontal or vertical lines.
- **Return to the start (blue circle)**: closes the contour.
- **Continue on contour (preference)**: start or end on an existing contour to insert into it, or replace a section between two points.
- **Ctrl**: force a new contour even when starting on an existing one.
- **Soft Pencil (FL8)**: smoothing and simplification setting in the toolbox.
- **Smoothness / Simplify parameter**: in the property bar. (?)

### Brush tool (B (?))
- **Drag**: paint a stroke. **Ctrl-drag**: resize the brush.
- **Simple Stroke mode**: converts straight to outlines.
- **Smart Stroke mode (default)**: a skeleton path plus a live Power Brush filter. Its own element; edit the path with the Contour tool.
- **Brush shape**: nib width, height, angle, roundness (Brush panel).
- **Remove filter / Expand**: remove the brush, or bake it into outlines (Element > Expand Filters).
- **Soft Brush (FL8)**: pressure or speed-sensitive brush. (?)

### Power Stroke / Power Brush / Thickness tool (FL8)
- **Power Stroke**: a live stroke filter on open or closed paths with width, caps, joins and left/right distribution; adjustable later.
- **Power Brush**: a calligraphic nib along the path. Width varies with direction for broad-nib forms.
- **Thickness tool**: drag on a skeleton stroke to create swells or tapers at a point, shift the stroke to one side, or vary the nib along the path.
- **Thickness modifiers (FL8.2)**: Shift, Alt and Shift+Alt change scope or rotation; it snaps to distances, stems and guides (Ctrl disables). No 300-unit cap any more.
- **Merge Stroke**: merges the outside stroke portion into the body contour.

### Knife tool (J)
- **Click on a contour**: insert a node.
- **Shift-click**: insert a node at the nearest extremum.
- **Drag across**: add nodes where the line crosses the outline.
- **Shift-drag**: constrain the cut line to 90° steps.
- **Alt-drag across a contour**: add nodes and break the contour into two open contours.
- **Ctrl-drag across a contour**: cut one closed contour into two closed contours.
- **Slice sub-tool / Ctrl between two nodes (FL8.2)**: slice the contour between two existing nodes.

### Scissors tool
- **Marquee around a joint**: splits connected stems into overlapping parts.
- **Drag node to node**: splits a stem into two overlapping contours. A green indicator means OK; red warns of a bad result.
- **Click corner node**: splits it into two nodes and opens the contour while keeping the fill.
- **Ink trap and looped corner creation**: per FL9, Scissors also builds ink traps and looped corners.

### Eraser tool (Q)
- **Click/drag over nodes**: removes nodes and handles; the curve is re-fitted.
- **Shift**: keep "strategic" nodes such as extrema.
- **Ctrl-drag**: resize the eraser.
- **Ctrl-click node, then click another on the same contour**: simplify the path between the two.
- **FL8 Eraser**: erases a region of the artwork. (?) for whether the FL9 version is area-based.

### Rectangle and Ellipse tools
- **Drag**: draw a rectangle or ellipse. **Shift**: square or circle. **Alt**: draw from the centre (?).
- **Numeric dimensions**: enter width and height in the property bar.
- **Polygons and stars (FL8)**: the Rectangle toolbox draws polygons and stars with a side or point count.
- **Rounded rectangle**: corner radius via smart corners. (?)

### Fill tool (F)
- **Click inside a region**: fill it (makes a closed region; contour direction is reversed as needed).
- **Alt-click**: unfill.
- **Hover**: highlights the region that will be affected.
- **Build filled regions (FL8)**: creates filled regions from overlapping open or closed boundaries (Illustrator-style Shape Builder).
- **Reverse contours with Fill (FL8)**: reverses the direction of the clicked contour.

### Magnet tool (U)
- **Drag from a node to a guide, metric line or zone**: links the node (a green dotted arrow) and turns the target into a Power Guide; moving the guide moves the node.
- **Drag from a node to empty space**: remove that node's links.
- **Glyph > Disconnect Power Guides**: remove all links.

### Guides tool (G)
- **Drag from a ruler**: glyph (local) guide.
- **Shift-drag from a ruler**: font (global) guide.
- **Alt-drag in the canvas**: element guide that moves with its element. Shift constrains it.
- **Shift-click**: create an anchor, auto-named top/bottom/left/right/center by position.
- **Alt-click**: create a pin.
- **Click-drag**: measure.
- **Guide properties**: name, colour, angle, expression, measurement flag, and lock (Guideline panel).
- **Power guides / guide expressions**: guide position from an expression, such as midway between two heights.
- **Hold G (FL8)**: temporary Guides tool with quick measurements and master relations.

### Element tool (E (?))
- **Click**: select an element. **Shift-click**: multi-select.
- **Drag**: move the element.
- **Alt-drag**: create a reference (linked copy).
- **Press, hold, then drag**: drag an unlinked copy, possibly into a Font Map cell.
- **Ctrl-click / right-click**: element context menu.
- **Transform frame**: scale, rotate and slant handles around the selection. (?)
- **Element > Edit Element**: edit the element contents in isolation.
- **Option "drag inactive element"**: drag without selecting it first.

### Text, Metrics and Kerning tools
- **Text tool (T)**: type in the canvas. After inactivity it becomes Auto Preview. Click a thumbnail to insert or replace a glyph.
- **Metrics tool (M)**: enters Metrics mode (see §9).
- **Kerning tool (K)**: enters Kerning mode (see §10).

### Stem tool (FL9, key 6)
- **Hover**: detected stems highlight and show their thickness. The shading means thickness only, not pass or fail.
- **Click / Shift-click / marquee / Alt-lasso**: select stems; Shift toggles.
- **Move**: drag a stem perpendicular to its direction (verticals move in x, crossbars in y, diagonals perpendicular). Thickness is kept and connected contours adjust.
- **Thickness**: drag to change the distance between the stem's two sides.
- **Rotate**: Shift-drag, or the Rotate sub-tool. The end farther from where you start the drag stays fixed.
- **Alt at drag start**: swap Move and Thickness.
- **Numeric**: Move = displacement; Thickness = absolute value or `+n`/`-n` relative; Rotate = degrees of change.
- **Arrows**: Move steps 1/10 projected onto each stem's normal. In Thickness mode, Shift+Arrow jumps to the next standard stem of the master.
- **Double-click (Rotate)**: align a vertical stem to the italic angle.
- **Double-click (Move/Thickness)**: split the join into overlapping parts (the reverse of Remove Overlap).
- **Keep sidebearings when editing stems**: an option; metrics expressions are recalculated.
- **Edit Across Glyphs**: select stems in several glyphs; locked, auto and instance layers are skipped.

### Sigma tool (FL9)
- **Click link / node / segment**: select its interpolation trajectory between two masters on one axis.
- **Path type**: Linear, Quadratic or Cubic. Double-click or Alt-click a link to cycle.
- **Drag trajectory control**: bends how the point travels between the masters. The masters themselves are unchanged.
- **Handle-following**: None, Move or Nudge for the neighbouring handle controls.
- **Preview**: seven samples between the masters in the Preview panel.
- **Logic**: a non-linear trajectory per point; the effect is zero at the masters and strongest mid-interval. Exported as "Sigma" in variable TT/CFF2.

### Matchmaker tool
- **Drag the blue handle at the zero point**: change the view angle across masters so matching nodes line up.
- **Marquee nodes at one end of a segment, then the other (blue/orange groups)**: click a group and FontLab adds nodes so the segment matches in all masters.
- **Match masters width**: compensates for width differences.
- **Allow to clean up segments**: may also remove nodes.
- **Match Masters (Ctrl+M)**: automatic matching of the whole glyph.
- **Clean Up All Masters**: runs Contour > Clean Up on every master.
- **Green/red status**: masters compatible or not.

### Other tools
- **Hand tool (H / Space)**: pan.
- **Zoom tool (Z)**: click or marquee to zoom.
- **TrueType Hinting tool**: see §14.
- **Measure / Meter**: the Guides tool's drag, or quick measurement.
- **Text shapes (FL8)**: place scaled words or phrases from the font as shapes inside a glyph.

---

## 5. Node and contour operations

Sources: https://help.fontlab.com/fontlab/7/manual/Harmonize/, https://help.fontlab.com/fontlab/9/articles/harmonizing-curves-and-smart-nodes/index.html, https://help.fontlab.com/fontlab/9/articles/basic-node-and-handle-operations/index.html, https://help.fontlab.com/fontlab/9/articles/contour-effects/index.html, https://help.fontlab.com/fontlab/9/articles/smart-corners-and-ink-traps/index.html, https://help.fontlab.com/fontlab/9/articles/overlaps-and-boolean-operations/index.html, https://help.fontlab.com/fontlab/8/whats-new/whats-new-03-edit-refine/

### Node types and smoothness
- **Sharp (corner) node**: handles are independent.
- **Smooth node**: handles are collinear (G1) and can differ in length.
- **Tangent node**: smooth join between a line and a curve; the handle follows the line direction.
- **Genius node**: stays G2 automatically; it is re-harmonised after every move.
- **Servant nodes**: nodes whose position depends on others. (?) FL9 "Convert Nodes" action clears Genius and Servant properties.
- **Harmonize**: Contour > Harmonize or Alt-double-click a smooth node → moves the node between its handles so curvature is equal on both sides (G2). One-time.
- **Harmonize handles / Super-harmonize (FL7+)**: also adjusts handle lengths so both sides match while keeping the node. (?) for the exact logic.
- **Harmonised dragging (FL8)**: smooth nodes stay harmonised while you drag.
- **Balance**: Contour > Balance or Ctrl+Alt-click a curve → evens the two handles' proportions (the Tunni balance point), keeping the curve's overall tension.
- **Tunni Lines (L)**: shows the line between the two handle ends. Drag the Tunni point to change both handles together (tension); double-click the Tunni line to balance. (?)
- **Numeric curve tension (FL8)**: enter a tension % for the selected segment.
- **Curve Tension / Corner Tension defaults**: Font Info values used by Rapid and smart corners.
- **Normalise corner**: Alt-double-click a sharp node.
- **Convert segment line ↔ curve**: Ctrl+Alt-click, or Contour > Convert.
- **PS ↔ TT curves**: Contour > Convert to TrueType / PostScript curves; quadratic editing is supported natively.
- **TrueType editing**: edit quadratic off-curve points directly, including implied on-curve points.

### Node structure
- **Add node**: Knife click, Pen click on a segment, or Ctrl+Alt-click.
- **Delete node, keeping shape**: Backspace (the curve is re-fitted).
- **Add nodes at extremes**: Contour > Add Nodes at Extremes; Shift+Ctrl+Alt-click for one segment.
- **Remove node (audit)**: removes nodes that do not contribute.
- **Set start point**: Contour > Set Start Point (FL8: across all masters).
- **Reverse contour**: Contour > Reverse (FL8: across all masters; also with the Fill tool).
- **Correct direction**: Contour > Set direction PS (counter-clockwise outer) or TT (clockwise outer). (?)
- **Break contour**: Delete on a node.
- **Join / connect contours**: select two end nodes and Contour > Join (or drag an end node onto another (?)).
- **Close contour**: Contour > Close, or Pen click on the start point.
- **Unlink corners**: split a corner into an overlap ("Unlink Corners" in FL7).
- **Collapse points (FL8)**: merge the selected nodes into one.
- **Replace segment with corner (FL8)**: turn a selected segment into a sharp corner.
- **Sort contours (FL8)**: reorder contours, for example to make masters compatible.
- **Paste to replace (FL8)**: paste over the selected contour(s), keeping position.

### Alignment and distribution
- **Align Points**: Contour > Align Points or the Transform panel. Left/Right/Top/Bottom/Center/Vertical centre.
- **Align whole contours**: Left/Right to the sidebearings, Bottom to the baseline, Top to caps height, Auto = centre in the advance.
- **Same width / same height**: scale whole contours to a common size.
- **Align to guides / to mask (FL8.2)**.
- **Distribute**: equal spacing of selected nodes or contours. (?)
- **Align to italic angle**: Stem tool double-click, or the Follow Italic Angle mode.
- **Italic-angle-aware centring and alignment (FL8.4)**.
- **Round coordinates**: Contour > Round to integers. Coordinate precision is a setting (fractional allowed).

### Nudging (Power Nudge family)
- **Power Nudge (Shift+C toggle, hold C)**: moving a node also moves its handles and the neighbouring handles proportionally so the curve shape is kept.
- **Nudge sub-tool (FL8)**: arrow-key moves behave like Power Nudge without a modifier.
- **Slide (FL8.2)**: arrow keys move the node along its curve, keeping the curve shape.
- **Handle Nudge**: nudge handles proportionally.
- **Match Moves (FL8.4)**: a move of one point is repeated on the corresponding point in all masters.

### Transformations
- **Free Transform**: Ctrl+T (?) → a frame with scale, rotate, slant and move handles; Alt scales from the centre, Shift keeps proportions (?).
- **Transform panel**: numeric move, scale (% or units), rotate, slant and flip, with a 9-point reference origin.
- **Rotate 90°**: Shift+R.
- **Flip horizontal / vertical**: Contour > Transform > Flip. (?)
- **Scale, keeping stroke weight**: the "Change width/height" action can keep vertical stems.
- **Contextual widget**: X/Y/W/H of the selection with a reference point.

### Booleans and overlaps
- **Remove Overlap**: Contour > Remove Overlap → merges overlapping contours of an element into one boundary.
- **Make Overlap / Create Overlaps**: turns a joint into overlapping parts (the reverse).
- **Boolean operations**: Contour > Union, Subtract, Intersect, Exclude (?) on the selected contours.
- **Fusion (FL8)**: a live, non-destructive Boolean of stacked elements (union, subtract, intersect, exclude) that keeps the elements editable.
- **Clipping groups (FL8)**: one shape masks the visible area of other elements, non-destructively.
- **Remove looped corners on export**: Font Info > Font Dimensions > Unfill loops, together with the export profile.

### Derived contours
- **Create Parallel Contour**: Contour > Create Parallel Contour… → offset Left, Right or Both, with separate or linked X/Y offset, optionally replacing the original.
- **Expand Contour**: Contour > Expand Contour… → stroke a path to an outline with a distance (width), joins (Round/Bevel/Miter with a limit) and caps (Butt/Round/Square).
- **Outline effect**: repeated parallel outlines (action).
- **Find Outline**: detects the outline of an image or shape. (?)

### Cleanup and quality
- **Simplify**: Contour > Simplify → removes nodes within a tolerance and re-fits curves.
- **Clean Up**: Contour > Clean Up → removes duplicate nodes, zero-length handles, collinear nodes, and so on.
- **Curvature comb**: diagnoses continuity (G0/G1/G2/G3).
- **Smart Corners**: select a corner and choose Contour > Add Smart Corner (or Shift+Alt-double-click). Drag the blue handle inward to round, outward for an ink trap.
- **Smart corner parameters**: radius (signed; negative = ink trap), corner tension %, ink-trap width. Defaults live in Font Info > Font Dimensions, with per-node overrides in the Node panel.
- **Apply / Remove Smart Corner**: right-click the handle. Element > Expand Filters bakes all of them.
- **Fine-tune individual ink traps and smart corners (FL8)**.
- **Rewind / Record (FL7)**: record a drawing state and later blend between the recorded and current outline (Rewind).
- **Glyph history (FL9)**: compare with and restore earlier states.

---

## 6. Elements, components, references and live filters

Sources: https://help.fontlab.com/fontlab/9/articles/m04-overview-composition-and-reuse/index.html, https://help.fontlab.com/fontlab/9/articles/m05-overview-advanced-font-development-techniques/index.html, https://help.fontlab.com/fontlab/7/manual/ (Elements, Components, Element Stickers)

### Elements
- **Element model**: a glyph layer holds elements; each element holds contours. Elements are created automatically while drawing.
- **Element transformation**: each element occurrence has its own matrix (move, scale, rotate, slant, mirror). The content is unchanged.
- **Element references**: the same element content shared by several glyphs (Alt-drag, or Paste as Reference). Editing one updates all.
- **Unlink reference**: Element > Unlink → becomes a local copy.
- **Element stickers**: labels on elements showing the element name or reference count. (?)
- **Detect element references**: Element > Detect References → finds identical contours across glyphs and links them.
- **Combine contours to element / Split element**: Element > Combine / Break apart.
- **Contour selection → element or component (FL8.4)**: one command converts selected contours.
- **Detach serifs (FL8.4)**: make serifs separate reusable parts.
- **Pins**: points that attach elements to each other, so placement stays relative.
- **Same width/height scaling of elements and components (FL8.4)**.
- **Remove empty elements**: an action.

### Components
- **Component**: a reference to another glyph with its own transform.
- **Add Component**: Glyph > Add Component → choose a glyph, with optional anchor placement.
- **Decompose**: Element > Decompose (or the action) → turns references into plain contours.
- **Flatten components / glyph**: actions that reduce nesting.
- **Go to source glyph**: double-click a component to open its base glyph. (?)
- **Nonspacing property**: whether a component counts toward the metric bounds (for marks).
- **Metrics links in composites**: the composite's spacing follows the base letter.
- **Components in Mask (FL8.4)**: use components as a visual reference in the mask layer.
- **Variable components (FL8)**: a component points to a named source layer or a designspace location (smart, live-interpolated instances).
- **Per-glyph variation axes (FL8)**: custom axes inside one glyph, used by smart components.
- **CJK variable components and Unicode Variation Selector sequences (FL8.4)**.
- **Nested composites**: allowed. The TTF export option "Allow nested composites" flattens them when off.

### Live filters (non-destructive)
- **Live filters**: element-level filters with editable source geometry. Element > Expand Filters bakes them.
- **Power Brush filter**: a calligraphic nib.
- **Power Stroke / Stroke filter**: width, caps, joins, distribution.
- **Smart Corner filter**: rounded corners and ink traps.
- **Glue filter (FL8)**: attaches a detail (a serif) to a larger outline. Both stay editable and update live.
- **Skin filter (FL8)**: applies a drawing from a named glyph to selected nodes or segments (serifs, terminals, dash patterns, motif along a path). Modes: segment, dash, corner, cap (.glyphs-compatible).
- **Delta filter (FL8)**: move key coordinates; the rest is interpolated, with adjustable strength.
- **Mesh filter (FL9)**: envelope or mesh warp of an element by dragging its corners and handles (arch, taper).
- **Engrave filter**: hatching with angle, thickness and gap, kept live.
- **Fusion**: a live Boolean (see §5).
- **Clipping**: a live mask (see §5).
- **Filters under variation**: check that filter output interpolates sensibly between masters.

---

## 7. Recipes, auto layers and Build Glyphs

Sources: https://help.fontlab.com/fontlab/9/articles/using-recipes-for-composite-building/index.html, https://help.fontlab.com/fontlab/9/articles/auto-layers/index.html, https://help.fontlab.com/fontlab/9/articles/anchors-and-carets-in-ligature-recipes/index.html

- **Build Glyphs dialog**: Font > Build Glyphs… with tabs Custom, Characters, Ligature, Variants and Precomposed, plus a preview list.
- **Custom tab**: one construction per line, for example `Aringacute = A + ringcomb@center,top + acutecomb@center,top`.
- **Build options**: Use anchors, Link as references, Rebuild existing glyphs, Create auto layers, All masters / Active master, Flag new glyphs, Open new glyphs.
- **Recipe field in the status bar / Glyph panel**: type a recipe for the current glyph; Enter builds it.
- **Implicit recipes (`alias.dat`)**: built-in constructions for common glyphs (aacute = a + acutecomb…). A user override replaces the file, it does not merge.
- **Generate Glyphs**: create missing accented glyphs from the implicit recipes. (?) for the exact menu name.
- **Glyph Construction syntax** (default):
  - `dest = construction` assigns.
  - `+` attaches a mark to its base (no added width).
  - `&` places the next group after the previous advance (no kerning); `&\` includes kerning.
  - `@` placement: `@center,top`, numeric `@200,100`, a target `@A:center,top`, or anchors.
  - `left`/`right` put the component outside the reference edge; `innerLeft`/`innerRight` align the edges.
  - `^ 600` sets the advance; `^ 40,50` sets LSB,RSB.
  - `#` comment; `#!` glyph note.
  - `|` Unicode suffix; `!` colour (flag) suffix.
  - RTL recipes list the pieces in visual (reverse) order.
- **Legacy FLS5 syntax** (option "Use simple syntax"): `a+acutecomb=aacute`, `f_i=f_i`. `_` concatenates horizontally, `&` binds more strongly, `+` adds a mark; numeric shifts are per mille of UPM; quote names that contain underscores.
- **Not supported**: GlyphConstruction `$variable` preprocessing and a leading `?`.
- **Auto layers**: the layer content is generated live from the recipe and rebuilds when sources change (blue mark in the cell).
- **Copy recipe to masters (FL8.2)**: one click copies an auto-layer recipe to all masters.
- **Ligature recipes**: build ligatures with anchors and caret positions.
- **Ligature carets**: caret positions stored for GDEF, set in ligature recipes or as caret anchors. (?) for the exact anchor naming.
- **Anchors**: named attachment points (top, bottom, _top for marks, …). Created with Shift-click in the Guides tool or in the Anchors panel.
- **Anchor expressions**: anchor position from an expression (for example relative to the bbox or a guide).
- **Named anchors (FL8.4)**: receiving/attaching name pairs used by recipes.
- **Anchor clouds / mark preview**: the property bar shows mark attachment in the edit view.
- **Remove anchors / anchor expressions**: actions.

---

## 8. Layers, masters and variations

Sources: https://help.fontlab.com/fontlab/9/articles/m06-overview-variation-and-the-designspace/index.html, https://help.fontlab.com/fontlab/9/articles/the-sigma-tool/index.html, https://help.fontlab.com/fontlab/8/whats-new/whats-new-07-families-variation/, https://help.fontlab.com/fontlab/7/manual/Matchmaker-tool/

### Layers
- **Layers & Masters panel**: lists the glyph's layers. Columns: visibility, lock, service, wireframe, mask, export, colour.
- **Add / duplicate / delete layer**: panel buttons; "new layer as copy".
- **Mask layer**: a reference layer per glyph layer. Copy to mask, swap with mask, compare.
- **Service layers**: helper layers that are not exported. (?)
- **Wireframe display**: shows a layer as an outline only.
- **Visual layer grouping (FL8)**: group layers visually.
- **Layer colour**: a colour per layer for overlay display.
- **Copy layer content**: Copy to layer / Paste to layer; content categories can be chosen.
- **Remove layer content (action)**: clear contours, metrics expressions, masks, guides, anchors or hints.
- **Bracket layers (FL9)**: alternate designs that take over in an axis range, with each side interpolating its own layers.

### Masters and axes
- **Masters**: font-level source designs. A master is registered as a layer name present across glyphs.
- **Font Info > Axes**: name, short code, tag (wght/wdth/ital/slnt/opsz or custom), visible in apps, min/max/default, axis mapping.
- **Font Info > Masters**: default master (blue dot), interpolation toggle, add master (from scratch, copy, or instance (?)), location per axis.
- **Axis mapping (avar)**: map user values to design values. Extrapolation beyond the masters is possible.
- **Virtual masters**: masters that exist only in some glyphs, or that act as local correctors placed anywhere in the designspace. (?) The FL9 text calls them "local corrective sources".
- **Switch master**: layer/master selector, keyboard shortcuts (?), and the Variations panel.
- **Edit across masters**: make several master layers visible; edits apply to all.
- **Synchronise edits / Match edits**: supported operations are repeated on the corresponding structure in the other masters.
- **Match Moves (FL8.4)**: one point move is mirrored in all masters.
- **Shared start points and reversal (FL8)**: Set Start Point and Reverse apply in all masters.
- **Persistent selection across masters (FL8)**.
- **Separate horizontal/vertical interpolation (FL9)**: a different blend per direction for a static result.

### Compatibility
- **Interpolation compatibility check**: green or red status; incompatible glyphs flagged in the Font window.
- **Matchmaker tool**: semi-automatic node matching (see §4).
- **Match Masters (Ctrl+M)**: automatic: sorts contours and start nodes and adds missing nodes.
- **Auto-matching options**: "Sort contours and start nodes when auto-matching" and "Check masters' geometry".
- **Kink in variation (FontAudit)**: smooth joins that lose smoothness between masters.
- **Previewing the designspace**: the Variations panel interpolation preview plus a glyph instance at any location.

### Variations panel
- **Axis sliders**: preview any location live in the Glyph window and Preview panel.
- **Designspace map**: a 2D map of masters and instances on two axes. (?)
- **Interpolation vector**: preview the glyph along a path between masters.
- **Instance layer**: an interpolated, non-editable display layer. "Generate as layer" makes it editable.

### Instances and family
- **Font Info > Instances**: name, location per axis, style group, typographic names. Create From Axes / From Masters.
- **Generate instances**: export static instances or create new fonts or masters from instances.
- **Adjust by variation (FL8)**: replace the contours with an instance at another location ("variation-based contour replacement").
- **Make variable font from static fonts (FL8)**: Fonts > combine open fonts into masters with axes.
- **Add master from open font**: import another font as a master. (?)
- **Smart variable components**: see §6.
- **Sigma**: non-linear interpolation trajectories (see §4).
- **Conditional substitution (`rvrn` / `rclt`)**: glyph swap inside a region of the designspace, using `~` and `^` tag syntax (FL8.2).
- **Kerning across masters**: per-master kerning. Match Kerning equalises the pairs across masters.

---

## 9. Metrics and spacing

Sources: https://help.fontlab.com/fontlab/9/articles/relational-spacing/index.html, https://help.fontlab.com/fontlab/9/articles/autospacing-glyphs/index.html, https://help.fontlab.com/fontlab/9/articles/the-metrics-workspace/index.html, https://help.fontlab.com/fontlab/8/whats-new/release-notes/8.2.0.8458

### Metrics mode
- **Metrics mode (M)**: sidebearings and advance widths are drawn on the canvas, with handles below each glyph.
- **Drag a sidebearing**: changes LSB or RSB; the drawing moves within the advance. Lever drag gives fine steps.
- **Drag the whole glyph**: changes LSB and RSB together, keeping the advance. (?)
- **Arrow keys in Metrics mode**: Left/Right adjust the bearing next to the cursor; Shift for 10. (?) for the exact mapping.
- **Fields**: LSB, Width, RSB in the property bar, the Metrics table or the Glyph panel; they accept numbers or expressions.
- **Spacing Controls toggle (FL8.2 in toolbar)**: show or hide the drag handles. Reduced spacing controls (FL8) cut distraction.
- **Metrics table**: values for each glyph in the text line, editable inline.
- **Simulated tracking and leading**: display only, to test.
- **Apply Kerning toggle**: show text with or without kerning while spacing.
- **Metrics line / beam**: sidebearings measured at a chosen height (the "measurement line"). Set Sidebearings can use "the metrics line" (FL8.2).
- **Optical offset (FL8.2)**: global left/right optical-bound values in Font Info for `lfbd`/`rtbd`. Per-glyph `ol`/`or` guides override them.
- **Optical bounds in waterfall**: the Preview panel shows optical margins at line edges.

### Expressions (metrics links)
- **Plain glyph name**: `n` in the LSB field = this glyph's LSB equals n's LSB (the same metric as the field).
- **Offset**: `o+10`, `H-5`.
- **Opposite side**: `|n` = use n's opposite bearing (for symmetric shapes, like `|o` in RSB).
- **Extended form**: starts with `=`; arithmetic and parentheses allowed.
- **Current glyph functions**: `l()`, `r()`, `b()` (bbox width), `w()` (advance).
- **Named glyph functions**: `lsb("n")`, `rsb("n")`, `width("n")`. Example: `=(lsb("n")+lsb("o"))/2`.
- **Character identifiers**: a Unicode character can stand for its glyph; names work for unencoded glyphs.
- **Layer reference**: `:Regular` links to another layer of the same glyph.
- **Numeric bind**: `=50` stores a fixed value (bound).
- **Resolution logic**: expressions are re-evaluated live (Font > Live Update > Live Metrics) or with Font > Update Glyphs. Cycles and unresolved names are reported in Output. Typing a plain number replaces the formula. Dragging a linked bearing changes its offset.
- **Three-field rule**: don't put independent expressions in LSB, RSB and Width together; they must agree.
- **Bind sidebearings**: Bind left/right buttons → keeps the clearance while the outline changes, by moving the drawing and adjusting the advance.
- **Link Glyph Metrics…**: Font > Metrics > Link Glyph Metrics finds glyphs with equal values or optically similar sides (within a tolerance) and creates links. The option "Respect script of key glyphs" avoids cross-script links.
- **Remove metrics links**: an action.
- **Guide/location expressions**: a separate language for guide and anchor positions.

### Autospacing
- **Auto Space**: `;` in Metrics mode for the current glyph; Font > Metrics > Auto Space for a selection.
- **Optical method**: analyses the glyph's shape (side profile area) to estimate bearings. (?) for the exact algorithm.
- **Neural method**: a trained model, best for basic Latin upper and lower case.
- **Tight method**: both bearings 0.
- **Custom method**: both bearings = n% of UPM.
- **Link to key glyphs**: autospacing may create links to reference glyphs.
- **One-click auto-space and auto-kern (FL8)**.

### Metrics actions and dialogs
- **Set Sidebearings**: set, increase, decrease or auto per side; "Set equal to" a glyph; at the metrics line.
- **Set Width**: with positioning (left, centre, right, proportional).
- **Adjust metrics**: add or subtract a value.
- **Tracking**: add the same value to all bearings.
- **Center layer**: centre the drawing in the advance.
- **Match metrics across masters**.
- **Nonspacing operations**: set marks to zero width.
- **Import/Export metrics**: copy metrics from another font, or to and from text/CSV (?).
- **Copy metrics between fonts and masters**: Paste Special metrics.
- **Fixed-pitch / monospace support**: Font Info isFixedPitch (?) and Set Width for all.

---

## 10. Kerning

Sources: https://help.fontlab.com/fontlab/9/articles/kerning-visually/index.html, https://help.fontlab.com/fontlab/9/articles/reviewing-pairs-with-superkerning/index.html, https://help.fontlab.com/fontlab/9/articles/managing-and-automating-kerning-pairs/index.html, https://help.fontlab.com/fontlab/8/whats-new/release-notes/8.2.0.8458, https://help.fontlab.com/fontlab/9/articles/right-to-left-kerning/index.html

### Kerning mode
- **Kerning mode (K)**: click the second glyph of a pair and drag it, or drag the kerning thumb below the pair.
- **Kerning field / widget**: type an exact value. The FL8.3 widget sits between the two glyphs and shows the pair members and their classes.
- **Left/Right**: ±1 (metrics step). **Shift**: ±10. **Cmd+Arrow (mac)**: ±100.
- **Lever drag**: precision drag (FL8). Shift-drag moves directly.
- **Exception modifiers**: hold Ctrl = left glyph vs right class; Alt = left class vs right glyph; Ctrl+Alt = glyph vs glyph. You only need the modifier for the first change.
- **Swap pair (W or |)**: show the reversed pair.
- **Backspace**: delete the current exception, revealing the class value.
- **Zero vs delete**: a 0 exception overrides a class pair; deleting falls back to the class.
- **Ctrl/Alt + Up/Down (FL8.2)**: swap the class's representative (key) glyph.
- **Colour indicator**: green = negative, yellow = positive, white = none.
- **Kerning classes cloud**: shows class members faintly; it disappears on the side where an exception modifier is held.
- **Kerning mode background colour**: separate preference.
- **Apply kerning toggle**: in text and preview.

### Classes and storage
- **Left/right kerning classes (FL8.2)**: renamed from 1st/2nd. A glyph is in at most one left and one right class.
- **Key glyph**: the class representative shown in Kerning mode.
- **Assign classes**: in the Glyph panel, the Font window status bar, or the Set Kerning Class dialog (new or existing class).
- **Class copy/paste between fonts or masters (FL8)**.
- **Paste Special / Duplicate copies class membership (FL8.2)**.
- **Visual-order storage**: all kerning is stored internally in visual order. RTL pairs are shown and edited visually (FL8.2).
- **RTL kerning import/export**: OpenType, VFB, .glyphs and UFO, with heuristic order conversion.

### Kerning panel
- **Pair table**: left, right, value, per master. Filter by glyph or class.
- **Show All Combinations**: expands class pairs to member pairs.
- **Batch change**: select pairs and apply a value or a relative change.
- **Delete pairs, remove zero pairs, flatten classes** (panel menu). (?) for the exact names.
- **Match Kerning (FL8.2)**: convert class kerning to flat, sync classes from the main master, equalise pairs across masters.
- **Import kerning**: from AFM/.kern/UFO/another font or compiled GPOS. **Export kerning**: to a file.
- **Kerning to GPOS `kern` feature + optional legacy `kern` table** on export.

### Autokern
- **Autokern**: `;` with pairs selected, or one-click auto-kern (FL8). It works on pairs from the current text or the Pairs & Phrases lists.
- **K2 autokerning (FL8)**: algorithm reached from the Pairs & Phrases panel; it measures the optical gap between profiles. (?) for the exact maths.
- **Autokern logic**: computes the pair distance from the facing glyph profiles at several heights against a target gap. Results are a starting point. (?)
- **Pairs & Phrases panel**: kerning pair lists such as "Latin pairs", "UC-lc" and custom lists, plus phrase generators. Click a line to load it into the Glyph window.

### Superkerning (FL9)
- **Superkerning panel**: Window > Panels > Superkerning. Lists stored and suggested pairs together for the current master.
- **Suggested pairs**: proposals from a chosen text list. They are not saved until edited. Toggle "Show suggested pairs".
- **Views**: Table (Left, Value, Right), Simple preview (pair in context), Detailed preview (pair plus a semi-transparent cloud of class members).
- **Find pairs**: filter by glyph name or class member. Sort by column.
- **Keys**: Space = temporary clean preview; Left/Right = small steps; Shift = large steps; drag horizontally; Esc cancels; `;` autokerns the selected rows; double-click Value for an exact number.
- **Multi-row relative change**: each pair keeps its own start value; one undo for all.

### Kerning audit and QA
- **Kerning audit**: check for collisions or extreme values. (?) No dedicated FL feature was confirmed; Superkerning plus previews serve this.
- **Kerning across masters**: check the interpolated kerning at instances.

---

## 11. Classes panel

Sources: https://help.fontlab.com/fontlab/9/articles/glyph-classes/index.html, https://help.fontlab.com/fontlab/7/manual/ (Classes panel, Glyph Tags and Classes)

- **Classes panel**: list of classes with type (OpenType/glyph class, left kerning, right kerning) and members.
- **Create class**: + button, name it, then drag glyphs in or paste names.
- **Add selected glyphs**: from the Font window selection.
- **Key glyph**: marked for kerning classes. (?) The FL7 apostrophe convention `'a` marks the key. (?)
- **Member order matters**: order is significant for positional substitutions such as `sub @a by @b`.
- **Class from tag or filter**: build a class from the glyphs matching a filter or tag. (?)
- **Auto kerning classes**: generate kerning classes automatically from shape similarity, or from Link Glyph Metrics. (?)
- **Classes used in features**: classes are exported as `@name` in the feature code.
- **Class cleanup on glyph removal (FL8)**.
- **Copy/paste classes between fonts or masters (FL8)**.
- **Import/export classes**: `.flc` class files. (?)

---

## 12. OpenType features and layout

Sources: https://help.fontlab.com/fontlab/9/articles/m07-overview-opentype-layout/index.html, https://help.fontlab.com/fontlab/9/articles/debugging-opentype-layout/index.html, https://help.fontlab.com/fontlab/9/articles/the-features-panel/index.html

### Features panel (code)
- **Features panel**: an AFDKO FEA code editor with a list of features (tags) and a prefix section.
- **Edit → Compile → check diagnostics → test** loop. Compile errors go to Output.
- **Auto features / Generate features**: generate code from glyph-name suffixes (`.sc` → smcp, `.ss01` → ss01, `f_i` → liga, `.sups`, `.numr/.dnom` → frac, …).
- **Per-feature auto toggle**: keep auto-generated or manual code. (?)
- **Import / export `.fea` files**: keeps the include dependencies.
- **Feature preview**: switch features on in the Glyph window text, Preview panel or Text mode (HarfBuzz shaping).
- **Mark features generation**: `mark`/`mkmk` are generated from anchors on export (profile option).
- **Kerning `kern` feature**: generated from the kerning data on export.
- **Optical bounds `lfbd`/`rtbd`**: generated from the optical offset (FL8.2).
- **Conditional substitution `rvrn`/`rclt`**: `~` and `^` glyph-name tags.
- **Script and language system**: defined in the FEA code; preview Script/Language selectors.

### Lookups panel (FL9, visual)
- **Lookups panel**: choose script, language and feature; follow its lookups down to individual rules; compare input and output visually.
- **Edit lookup rules visually**: edit rule operands (glyphs, classes, context) with a before/after preview.
- **Exchange**: import from the Features code into Lookups and back. The most recent successful compile (Lookups or Features) decides which feeds previews and export.
- **Compile in Lookups**: makes the visual document the active layout source.

### Debugger / trace (FL9)
- **Debugger**: button in the Lookups panel. Check the features to test, type text (or `/f/i`), press Enter.
- **Step through**: forward, back and play through each lookup execution. Grey rows made no change. Double-click a row to open the lookup.
- **Result**: final shaping output, including positioning.
- **Script shaping toggle**: include or exclude the script's default and required features to isolate the tested ones.
- **Metrics display**: glyph/ID, input position, advance X/Y and offset X/Y per glyph at each step.
- **Contextual callers**: shows the caller and the child lookups it actually invoked.
- **Engine**: HarfBuzz runs on a private build; tracing does not change export.

### Other layout
- **Mark attachment**: anchors → mark-to-base, mark-to-mark, mark-to-ligature. Preview attachments in the property bar.
- **Cursive attachment**: entry/exit anchors → `curs`.
- **GDEF classes and ligature carets**: from glyph categories and caret anchors. (?)
- **Microsoft VOLT integration**: export to or import from VOLT for complex scripts.
- **Import layout from a compiled font**: keeps the binary GSUB/GPOS ("retained tables") when the source is not editable.

---

## 13. Hinting

Sources: https://help.fontlab.com/fontlab/9/articles/m08-overview-hinting/index.html, https://help.fontlab.com/fontlab/7/manual/Font-Info-Dialog-Box/, https://help.fontlab.com/fontlab/8/whats-new/release-notes/8.2.0.8458

### PostScript
- **Alignment zones**: Font Info > Zones (top and bottom zones per master). Shown on the canvas.
- **Standard stems**: Font Info > Stems (horizontal and vertical). FL8.2 adds "Add horizontal/vertical stem" buttons.
- **Glyph hints**: manual horizontal and vertical stem hints and ghost hints. Drag from the ruler or add them from the selection. (?) for the gesture.
- **PS Autohint**: Tools > Actions > Autohint, or automatically on export. Uses zones and stems; the min and max stem range is in UPM units (FL8.2).
- **Hint replacement**: automatic. (?)
- **BlueScale, BlueShift, BlueFuzz, ForceBold**: Font Info > Other Values.
- **Remove hints**: an action.

### TrueType
- **TrueType Hinting tool**: a visual instruction workspace with a pixel preview at chosen ppem and rendering modes (B/W, grayscale, ClearType (?)).
- **Align (to zone)**: attach a point to a TT zone.
- **Link (distance)**: a distance between two points, rounded to a stem.
- **Interpolate**: place a point between two gridfitted references.
- **Delta**: a pixel correction at a specific ppem (final or middle delta).
- **Single and double links, anchor**: visual commands drawn as arrows.
- **TT zones and stems (font level)**: named zones and stems. Reassign TT stems and zones actions.
- **Point names**: keep instructions attached to points across outline edits ("Reassign node names").
- **TT Autohint**: FontLab's own engine or ttfautohint (choice in Font Info). The result is a starting point.
- **Visual TT hinting editing (FL8)**: improved visual editing.
- **Gasp / smoothing**: Font Info > Other Values: "No smoothing up to PPM" and "Horizontal smoothing up to PPM".
- **Imported TT instructions**: kept as binary (blue T) or converted to editable visual instructions (dark-yellow T).
- **Hinting at export**: the profile keeps, regenerates or removes PS and TT hints.

---

## 14. Font Info (all pages)

Sources: https://help.fontlab.com/fontlab/7/manual/Font-Info-Dialog-Box/, https://help.fontlab.com/fontlab/9/articles/completing-font-metadata/index.html, https://help.fontlab.com/fontlab/9/articles/m09-overview-family-building-and-font-production/index.html

- **Font Info dialog**: a sidebar of pages with an Apply button. Many values are per master.
- **Names**: Family name (typographic), Weight class (+ number), Width class, Slope class, Other, Style name (+ Auto), Full name, PostScript name, Styling group name, Style link (Regular/Italic/Bold/Bold Italic), Build Names button, Master name.
- **Family Dimensions**: UPM (with "Scale glyphs and metrics to new UPM"), Ascender, Descender, Line Gap, Safe Top, Safe Bottom, BBox top/bottom.
- **Font Dimensions**: Caps Height, x-Height, Italic Angle, Slope, Caret Offset (+ Auto), Curve Tension, Corner Tension, Ink-trap Width, Underline position and thickness, Unfill loops (FL9).
- **Note**: designer notes (not exported).
- **Stems**: standard PS stems (H/V) per master.
- **Zones**: alignment zones per master.
- **Parameters**: named variables and parameters, plus font guidelines, with value sliders. They can be used in expressions.
- **Other Values**: subscript, superscript and strikeout sizes and offsets; PS hinting values (ForceBold, BlueScale, BlueShift, BlueFuzz); TT hinting engine (FontLab / TTFAutohint / none); smoothing ppem.
- **Creator**: Vendor code (achVendID), Vendor name, Vendor URL, Designer, Designer URL, Creation date, Version (+ Auto), Description.
- **Legal**: Copyright, Trademark, License URL, License text, Embedding (fsType: installable, editable, preview & print, restricted).
- **Codepages**: supported code pages (Auto/Add/Remove/Reset), with direct CodePageRange1/2 fields.
- **Unicode Ranges**: OS/2 ulUnicodeRange checkboxes, with Auto and Reset.
- **Axes**: axes with name, code, tag, visibility, min/max/default and mapping; auto-matching options.
- **Masters**: default master, interpolation toggle, locations.
- **Instances**: list with location, style name and style group; From Axes / From Masters / Reset.
- **Classification (FL9)**: PANOSE, IBM family class (sFamilyClass) and similar classification fields. (?) for exactly which fields appear.
- **Optical offset (FL8.2)**: global lfbd/rtbd values.
- **Text decoration metrics**: underline and strikeout position and thickness.
- **Language coverage declaration**: supported character sets and languages (meta table?) (?).
- **Font and master libraries (lib)**: font-wide and per-master metadata dictionaries (UFO lib).
- **OS/2, hhea and typo metrics**: derived from the Family Dimensions; USE_TYPO_METRICS (?) and win/hhea settings (?) may be on a separate page.
- **Version and unique ID auto-build**.

---

## 15. FontAudit (every check)

Sources: https://help.fontlab.com/fontlab/9/articles/font-audit/index.html, https://help.fontlab.com/fontlab/8/whats-new/release-notes/8.2.0.8458

- **FontAudit panel**: a live list of findings for the current glyph, each with Fix. Panel buttons: Fix Similar and Fix All.
- **Overlay**: View > Contours > FontAudit (Ctrl+Shift+F). Red markers on the canvas; click a marker for a popup with a Fix button.
- **Batch**: Tools > FontAudit > Check Glyphs or Fix Problems on the selected glyphs. FL8 adds batch fixes across glyphs and masters.
- **Select tests**: gear menu or Preferences > FontAudit. Ignoring a test disables the whole category.
- **Stem tolerance**: default 2 units; reference stems come from the zones and stems.
- **Inflection**: a curve changes bending direction (possibly unwanted).
- **Two inflections**: two direction changes on one curve.
- **Weak inflection**: a slight inflection; the fix adjusts handles.
- **Cusp**: a sharp turn inside a curve. (?) for the definition.
- **Loop**: the curve folds over itself.
- **Collinear lines**: consecutive lines on one line; a redundant node.
- **Flat curve**: a curve that is effectively a line; replace it with a line.
- **Nearly flat curve**: almost flat; the fix may alter the shape.
- **Nearly smooth**: a corner that is almost smooth; make it smooth. (?)
- **Short segment**: very short segments. FL8.2: those below the ink-trap width.
- **Empty line / Empty curve**: zero-length segments.
- **Empty contour**: a contour with no area or points.
- **Closepath**: a redundant closing segment. (?)
- **Remove node**: a node that does not contribute.
- **Orphan node**: a single-point contour.
- **Zero-length handles**: handles that coincide with their node.
- **Open contour**: an unclosed contour.
- **Nearly closed contour**: endpoints close together but not joined.
- **Duplicated contour**: the same contour twice.
- **Unbalanced**: handle proportions out of balance (relates to Balance).
- **Curvature**: a join that is not G2 (relates to Harmonize).
- **Not vertical / Not horizontal**: nearly but not exactly axis-aligned lines or handles.
- **Extremum**: a missing extreme point; the fix adds a node.
- **Weak extremum**: an extremum that is nearly but not exactly at a node. (?)
- **Irregular stem**: a stem close to, but not equal to, a standard stem (within tolerance).
- **Uncommon stem**: a stem width that matches no standard stem.
- **Invalid component**: a reference to a missing or unusable glyph.
- **Kink in variation**: a smooth join that loses smoothness between masters; no auto-fix.
- **Skip rules**: extremum and axis tests are skipped for rotated or slanted elements.

---

## 16. Preview, text and proofing

Sources: https://help.fontlab.com/fontlab/9/articles/the-preview-panel/index.html, https://help.fontlab.com/fontlab/9/articles/text-mode/index.html, https://help.fontlab.com/fontlab/9/articles/composing-proofs-in-notepad/index.html, https://help.fontlab.com/fontlab/9/articles/printing-and-visual-proofs/index.html

- **Preview panel**: mirrors the current Glyph window text or holds its own sample. Updates live while you edit.
- **Waterfall**: several sizes in a row.
- **Variation preview**: the same text at several masters or instances; FL9 Sigma shows seven samples.
- **Preview options**: size, line height, alignment, inverted colours, Apply Kerning, features, show optical bounds.
- **Print from Preview (FL8)**: print waterfalls or interpolations.
- **Text mode (FL9)**: a HarfBuzz-shaped passage; formatting applies to the whole passage.
- **Notepad (FL9)**: styled specimens stored in the font (passages, waterfalls, variation comparisons).
- **Pairs & Phrases panel**: text lists (pangrams, spacing strings, kerning lists) and generators.
- **Smart content**: words that contain the current glyph, spacing strings, and so on.
- **Printing**: glyph map, text specimen, editing diagram (glyph with metrics and nodes), individual glyph artwork.
- **Artwork Collection export (FL8.2)**: each selected glyph as PDF, SVG or PNG.
- **Install / test font in system**: no live OS install in FL; export and install. (?)
- **Compare fonts side by side**: several fonts in one Glyph window text (font selector per line). (?)

---

## 17. Actions and Batch

Sources: https://help.fontlab.com/fontlab/9/articles/actions/index.html, https://help.fontlab.com/fontlab/9/articles/action-sets/index.html, https://help.fontlab.com/fontlab/7/manual/ (Actions: Basic, Contour, Metrics, Effects, Hinting)

- **Actions dialog**: Tools > Actions. A category list, parameters, a live preview, and a scope (current glyph, selected glyphs, all masters / current master).
- **Action sets (FL8)**: an ordered list of actions saved as JSON; run in one go and share.
- **`run_actions()` (FL8.2)**: run action sets from Python.
- **Basic → Scale**: from an origin, by % (x/y).
- **Basic → Shift**: move by dx/dy.
- **Basic → Slant**: skew by an angle (with an origin).
- **Basic → Rotate**: by degrees around an origin.
- **Basic → Decompose**.
- **Basic → Remove overlap**.
- **Basic → Flatten glyph**.
- **Basic → Flatten components**.
- **Contour → Node cleanup / detection**.
- **Contour → Set direction**.
- **Contour → PS/TT conversion**.
- **Contour → Simplify**.
- **Contour → Harmonize**.
- **Contour → Balance**.
- **Contour → Nodes at extremes**.
- **Contour → Align to grid**.
- **Contour → Make overlap**.
- **Contour → Remove empty elements**.
- **Contour → Convert Nodes**: clear Genius and Servant properties.
- **Contour → FontAudit fixes**.
- **Metrics → Adjust metrics**.
- **Metrics → Set width**.
- **Metrics → Set sidebearings**.
- **Metrics → Tracking**.
- **Metrics → Center layer**.
- **Metrics → Bind sidebearings**.
- **Metrics → Match metrics**.
- **Metrics → Remove metrics links**.
- **Metrics → Nonspacing operations**.
- **Adjust → Change width/height**: optionally keeping vertical stems.
- **Adjust → Adjust stems**: batch stem thickness (FL8).
- **Adjust → Change weight**.
- **Adjust → Adjust by variation**.
- **Adjust → Smart Corner**.
- **Adjust → Ink-trap operations**.
- **Adjust → Round / sharp corners**.
- **Adjust → Remove layer content**.
- **Effects → Smooth**.
- **Effects → Blur**.
- **Effects → Add Nodes**.
- **Effects → Distort**.
- **Effects → Outline**.
- **Effects → Perspective**.
- **Effects → Shadow**.
- **Effects → 3D Extrude**.
- **Effects → Engrave**.
- **Effects → Scribble / Scribble & Strokes**.
- **Effects → Warp**: preset shape (arc, bulge, …) and strength (FL8.2).
- **Guide & Anchor → Add power guides**.
- **Guide & Anchor → Unlink power guides**.
- **Guide & Anchor → Remove guides**.
- **Guide & Anchor → Remove anchors**.
- **Guide & Anchor → Remove anchor expressions**.
- **Hinting → Autohint (PS)**.
- **Hinting → Remove hints**.
- **Hinting → TT Autohint**.
- **Hinting → Remove TT hints**.
- **Hinting → Reassign TT stems**.
- **Hinting → Reassign TT zones**.
- **Hinting → Reassign node names**.
- **Batch FontAudit fixes (FL8)**.
- **Batch export (FL8)**: many fonts into many formats (see §19).

---

## 18. Scripting, macros and AI

Sources: https://help.fontlab.com/fontlab/9/articles/python-scripting/index.html, https://help.fontlab.com/fontlab/9/articles/ai-assisted-automation/index.html, https://fontlabcom.github.io/fontlab-python-docs/

- **Python 3 scripting (FL8+)**: the Scripting panel has a console and an editor.
- **Scripts menu**: user scripts from the scripts folder appear as menu items.
- **Python API**: high-level `fontlab` (flPackage, flGlyph, flLayer, …), the low-level `fontgate` engine, and the FL5-compatible `FL` layer; external libraries such as fontTools work too.
- **TypeRig library (FL8)**: a third-party toolkit for global transformations and delta machines (bundled or supported).
- **Script debugger (FL9)**: breakpoints and stepping in the Scripting panel.
- **Startup / init scripts**: hooks run at launch.
- **Source panel**: edit the serialised JSON of the current object.
- **Macros**: no separate macro recorder. Action sets and scripts fill that role. (?)
- **fontpr CLI and MCP (FL9)**: tool interfaces so scripts or external assistants can inspect or edit fonts.
- **Aidus (FL9, beta)**: an AI integration with Chat (questions and operations), Smart Filters (natural language → filter) and glyph generation (image model → starting outlines).
- **Aidus config**: Preferences > Aidus. Router API base and key (stored in the OS credential store); providers OpenAI, OpenRouter, Anthropic, Gemini, DeepSeek; default route `openrouter/free`.
- **External MCP clients**: the preference "Allow external MCP clients to control FontLab".
- **Git-friendly workflows (FL8.4)**: `.glyphspackage` open/export with post-processing hooks (file organisation, QA, extra builds, git push).

---

## 19. Import, export and file formats

Sources: https://help.fontlab.com/fontlab/7/manual/Font-Formats/, https://help.fontlab.com/fontlab/9/articles/export-profiles/index.html, https://help.fontlab.com/fontlab/8/whats-new/whats-new-11-formats/

### Open / import
- **VFC**: native FontLab binary.
- **VFJ**: native FontLab JSON, git-friendly.
- **VFB**: FontLab Studio 5 classic.
- **UFO / UFOZ**: Unified Font Object, versions 2 and 3.
- **DesignSpace + UFO**: multi-master projects.
- **.glyphs / .glyphspackage**: Glyphs 2 and 3.
- **SFD**: FontForge (FL8).
- **OTF (CFF / CFF2), TTF, TTC (?), variable TTF/OTF**: compiled fonts, including variable fonts and colour fonts.
- **WOFF / WOFF2 / EOT**: web fonts.
- **PFB/PFM, Mac Type 1 suitcases**: PostScript Type 1.
- **BDF**: bitmap fonts (FL8).
- **FOG (Fontographer 4/5), PHF (Photofont), XFO**: legacy formats.
- **Images**: PNG/JPG/BMP/TIFF/PDF/EPS/AI/SVG placed in glyphs, or a whole artwork collection (one glyph per file).
- **Multi-flavour colour fonts**: SVG, COLR (v0/v1), sbix and CBDT on open (FL8).
- **Paste from Illustrator and other vector apps**: clipboard vector paste. (?)
- **Import features, kerning, classes, metrics**: from .fea, .flc, AFM and other fonts (File > Import > …). (?)

### Export
- **File > Export Font / Export Font As**: choose a profile and destination; batch export for several fonts, masters and instances.
- **Export profiles**: OpenType TT, OpenType PS, FontLab VFC, FontLab JSON, UFO Package, FontLab Classic (VFB), PostScript Type 1, DesignSpace + UFO, OpenType Variations, Web TT, Web PS, Glyphs, colour fonts.
- **Custom profiles**: duplicate and edit a profile, then save it with a descriptive name.
- **Profile → Outlines**: curve conversion, direction, remove overlap, add extrema, cleanup, rounding, open contours, remove looped corners.
- **Profile → Compression**: keep TT composites, CFF subroutinisation, nested composites.
- **Profile → Hinting**: keep or regenerate PS/TT hints; engine (FontLab TTH / ttfautohint); use imported instructions.
- **Profile → Glyph organisation**: required glyphs (.notdef, NULL, CR), glyph order, production names.
- **Profile → Features and kerning**: keep or replace the feature code, generate mark/mkmk, legacy kern table.
- **Profile → Web**: WOFF, WOFF2, EOT, with optional sample HTML/CSS.
- **Profile → Colour**: SVG, COLR/CPAL (v0/v1), sbix, CBDT.
- **Profile → Variations**: export Sigma (default on).
- **Profile → Font names**: export Mac (1,0) names.
- **Instances export**: static instances from the axes, or a variable font.
- **Exclude glyphs from export (FL8)**.
- **Experimental cubic `glyf` (FL8.2)**.
- **Code signing (FL9)**: optionally sign the exported font, then verify.
- **Export artwork**: glyphs as SVG/PDF/PNG (Artwork Collection); Sketchboard to SVG/PDF.
- **Export to Glyphs / RoboFont / FontForge workflows**: interchange through .glyphs, UFO and SFD.
- **Inspect & repair compiled fonts (FL9)**: inspect table data in the exported font.

---

## 20. Images, autotrace and Sketchboard

Sources: https://help.fontlab.com/fontlab/7/manual/Using-Sketchboard, https://help.fontlab.com/fontlab/9/articles/tracing-a-source-image/index.html, https://help.fontlab.com/fontlab/9/articles/batch-tracing-bitmap-images/index.html, https://help.fontlab.com/fontlab/9/articles/the-sketchboard/index.html

- **Place image in glyph**: drag a file onto the canvas or use File > Import > Image (?). The image becomes an image element on a layer.
- **Image transform**: scale or move it to fit the metrics, with the Element tool or the Image panel.
- **Bitmap effects**: brightness, contrast, threshold, blur, invert (Image panel). (?) for the exact list.
- **Autotrace**: Element > Autotrace (?) → editable contours from an image. Parameters: curve fit tolerance, corner threshold, minimum area, smoothing.
- **Batch tracing**: apply the settings from one glyph to many bitmaps.
- **Create glyphs from an image collection**: import a sheet or folder of images, cut and align them, and create one glyph per piece (filename → glyph name).
- **SVG import → contours**: converts vector geometry directly.
- **Sketchboard**: a free canvas with drawing tools and live text frames from open fonts. Stage artwork, copy shapes into glyphs, and arrange specimens.
- **Sketchboard import/export (FL8.2)**: VFJ, VFC, SVG, PDF.
- **Preparing bitmap artwork**: guidance on resolution and scanning.

---

## 21. Colour fonts

Sources: https://help.fontlab.com/fontlab/9/articles/color-fonts/index.html, https://help.fontlab.com/fontlab/8/whats-new/whats-new-09-color/, https://help.fontlab.com/fontlab/7/manual/ (Color Glyphs, Color Font Formats)

- **Coloured elements**: each element gets a fill (solid or gradient) and a stroke. Colour panel and Swatches panel.
- **Gradients (FL8)**: linear and radial gradients for COLRv1, editable on the canvas. (?) for the handle gesture.
- **Copy/paste fill and stroke between glyphs (FL8)**.
- **Import drawings with gradients (FL8)**: from SVG.
- **SVG colour images**: place SVG art directly as glyph content (OpenType-SVG).
- **Bitmap colour images**: PNG content for sbix/CBDT, with a resolution per strike. (?)
- **Overlay fonts / layers into colour (FL8)**: combine several fonts or layers into COLR layers (a layered colour font).
- **Palettes**: CPAL palettes; FL8 exports an automatic dark-mode palette.
- **Export**: OpenType+SVG, COLRv0, COLRv1 (variable, with gradients, FL8.2 beta), sbix, CBDT, WOFF2 colour.
- **Fallback**: a monochrome outline is kept for apps without colour support.

---

## 22. FontLab 9 — new features (2026)

Sources: https://fontlab.com/VI, https://help.fontlab.com/fontlab/9/, the articles linked in §4, §8, §10, §12 and §18

- **Stem tool**: detects stems and moves, thickens or rotates them while the connected contours adjust (see §4).
- **Sigma tool**: non-linear interpolation trajectories per point between masters (see §4).
- **Superkerning panel**: stored and suggested pairs in Table, Simple or Detailed preview with class clouds; `;` autokerns rows (see §10).
- **Lookups panel**: a visual GSUB/GPOS editor (see §12).
- **OpenType debugger**: a HarfBuzz trace stepping through each lookup execution (see §12).
- **Aidus AI**: Chat, Smart Filters, AI glyph generation, MCP server, `fontpr` (see §18).
- **Smart Filters**: natural-language glyph filters in the Font window sidebar.
- **Mesh filter**: envelope warp of elements.
- **Bracket layers**: alternate designs in axis ranges.
- **Separate horizontal/vertical interpolation**.
- **Local corrective sources**: correction masters at chosen designspace locations.
- **View sets and View panel**.
- **Notepad**: specimen documents stored in the font.
- **Text mode with HarfBuzz**.
- **Glyph history**: compare and restore earlier glyph states.
- **Python script debugger**.
- **Code signing for exported fonts**.
- **Add Glyphs from Catalog**.
- **Unicode 18 support** (the product page also says "Unicode 15" elsewhere; unclear).
- **Neural autospacing method**.
- **Unfill loops setting**: Font Dimensions value that controls removal of looped corners at export.
- **Manual reorganised into two volumes**: Volume One (concepts, workflows) and Volume Two (reference).

---

## 23. FontLab 8.x highlights not listed above (for version context)

Sources: https://help.fontlab.com/fontlab/8/whats-new/, https://help.fontlab.com/fontlab/8/whats-new/release-notes/8.2.0.8458

- **Kerning widgets placed between the two glyphs (FL8.3)**.
- **Glyph, component and selection property widgets (FL8.4)**.
- **Truly variable previews with glyph repeats (FL8.4)**.
- **Visually adjustable variable components (FL8.4)**.
- **Better Skin filter for complex glyphs (FL8.4)**.
- **Undo keeps the selection (FL8.2)**.
- **Text tool no longer uses 100% CPU (FL8.2.1 fix)**.
- **Panel colour and icon uniformity (FL8.2)**.
- **Memory and speed work for large fonts (FL8.2)**.
- **Shadows, extrusions, engravings, repeated outlines (FL8)**.
- **Easier stem adding and autohinting range (FL8.2)**.

---

## 24. Limitations and complaints

Sources: https://typedrawers.com/discussion/comment/41449 (FontLab VI thread), https://typedrawers.com/discussion/4022/fontlab-vs-glyphs, https://typedrawers.com/discussion/comment/52301, https://support.fontlab.com/support/solutions/articles/33000275179-what-makes-fontlab-crash, https://forum.glyphsapp.com/t/kerning-too-slow-using-arrows/8633, https://www.itechguides.com/products/fontlab-8/, https://help.fontlab.com/fontlab/9/articles/ai-assisted-automation/index.html

### Stability and data safety
- **Unreliable undo (FL VI era)**: undo could revert many steps at once; redo could run out of order; some actions were not recorded. FL8.2 "streamlined Undo", but undo fixes still appear in FL8.4.1 notes (Thickness tool, metrics revert).
- **Global undo, not per glyph**: confusing when editing across glyphs.
- **Autosave clutter**: backups pile up and are never deleted (FL VI).
- **Crash triggers (official support page)**: quitting right after saving; Contour > Simplify on some data; hibernation or an external display (fixed in 8.0).
- **Mac instability history**: the FL5 Mac version's instability drove a "mass exodus" to Glyphs (TypeDrawers).
- **CPU use**: the Text tool used 100% CPU until 8.2.1.

### UI and learning curve
- **Steep learning curve**: reviews cite the depth of features. The element/component/reference copy-paste model is "hard to learn" (nesting, when to use what).
- **Too many concepts for one thing**: elements vs components vs references vs auto layers vs variable components; users can't tell what is shared across masters.
- **Panel clutter**: many panels with overlapping roles; FL8 added the scrollable dock and uniform colours to reduce noise. Glyphs users call Glyphs "less cluttered" and "more focused".
- **Focus ambiguity**: unclear which panel has keyboard focus, so single-key tool shortcuts fail or type into a field.
- **Same key, different meaning by context**: K selects the Kerning tool in a Glyph window but glyph `k` in the Font window; M likewise.
- **Unresponsive fields (FL VI)**: some fields need several clicks to focus; double-clicks need 3–4 clicks; the width field only accepts clicks exactly on its text.
- **Zoom ignores the mouse position**: Ctrl+scroll zoom ignored the pointer; Alt+scroll also activated the menu bar on Windows (FL VI).
- **Coordinates for off-curve points**: absolute instead of relative to their node (FL VI). FL8 added relative offsets.
- **Selection sync**: inserting an element reference selected it on the canvas but not in the Elements panel (FL VI).
- **Layer copy didn't work (FL VI)**: copying a layer into another failed; workaround: new layer as copy.
- **Paste as reference created `.1` duplicates (FL VI)**.
- **Naming of fonts and styles**: family/style naming in Font Info "drove me crazy" (TypeDrawers).
- **Export and auto OpenType features feel less automatic than in Glyphs**.
- **Modifier soup**: many behaviours sit behind Alt/Ctrl/Shift and double-click combinations (see §4), which are hard to discover.
- **Documentation gaps**: the help pages often give concepts without exact keys; community answers are sparse ("searching 'X not working in FontLab' returns little"); a forum thread was marked solved without an answer.
- **Kerning with arrow keys is slow for large values**: a Glyphs forum user praised the old FontLab mouse-drag kerning; FL8 added Lever and drag.
- **Recipes**: two grammars (FLS5 vs Glyph Construction) with different operator meanings confuse users.
- **Zero vs delete kerning confusion**: a zero exception still overrides a class (documented caution).

### Business and platform
- **Price**: $499 lifetime licence (1 user, 3 computers); paid major upgrades. Starter and student plans exist. Reviews list the "high upfront cost".
- **Paid early-access beta (FL VI)**: users questioned its value.
- **Desktop only**: macOS and Windows; no Linux, no browser version, no real-time collaboration.
- **AI features need your own provider account**, send font data to third parties, and are slow (FL9 Aidus docs).

### Missing or weak (relative to user requests)
- **Real-time collaboration and cloud sync**: not available.
- **Native git diffing**: only through VFJ, UFO or .glyphspackage.
- **Plugin ecosystem**: smaller than Glyphs (scripts exist; few installable plugins).
- **Autokern quality**: results are "a starting point"; several manual review loops are still needed (FL docs themselves).
- **Spacing automation**: the Optical method is opaque; the Neural method covers mainly basic Latin.

---

## 25. UX patterns worth copying (why FontLab feels easy)

Sources: synthesis of the sections above, with FL9 manual chapters m03 and m10.

- **Edit across glyphs in a text line**: you draw inside real words; any glyph in the line becomes current with one click; neighbours give live context. This is the single biggest usability win.
- **`\@` current-glyph repeater with before/after strings**: one spacing string such as `nn\@nn` works for every glyph while you browse.
- **Modes tied to tools, same canvas**: switching Edit, Metrics or Kerning is one key (A, M, K) on the same text; no new window.
- **Contextual property bar**: shows exactly what the active tool and selection need (node X/Y, metrics, stem thickness); fields accept arithmetic and expressions.
- **Floating canvas widgets**: X/Y/W/H next to the selection; kerning value between the pair; values sit where the eye is.
- **Single-key tools, plus hold-to-temporary**: hold A to tweak a node while in Pen, release to return.
- **Lever / precision drag and multi-step nudges (1/10/100)**: fine control without zooming.
- **Smart, live, non-destructive constructions**: smart corners, filters, Fusion, auto layers and metrics links keep the "recipe", not just the result.
- **Recipes in a status-bar field**: type `A + acutecomb@center,top` and press Enter; batch the same syntax in Build Glyphs.
- **Metrics expressions in fields**: `o`, `|o`, `n+10` are tiny, memorable links.
- **Colour feedback**: kerning colours (green, yellow, white), the FontAudit red overlay, the compatibility green/red dot, and cell marks.
- **Prospective filters**: missing glyphs appear as empty cells, so coverage planning is visual and creating them is one click.
- **Sidebar of scripts, categories and bookmarks**: coverage by script, saved views and smart filters.
- **Hover highlight before action**: Fill tool regions, Stem tool stems, Scissors green/red preview — you see the result before you click.
- **Scoreboard and AutoMeter**: live numbers for drags, stems, angles and tensions.
- **Commands palette (Ctrl+Shift+P)**: every command is searchable; shortcuts are editable and exportable as JSON.
- **Workspaces and the scrollable panel dock**: task-specific layouts, collapsible panels.
- **Pairs & Phrases and Superkerning previews**: pair lists in context with class clouds; keyboard-driven review (`;` autokern, arrows, Space for a clean view).
- **Batch actions with preview and scope**: no-code batch operations with a live preview and saved action sets.
- **Undo keeps the selection**: small detail, big comfort.
- **Visual OT debugger**: step-by-step trace makes features understandable.

---

## 26. Ten most important things for a browser editor (GlyphScopeX)

1. **Edit view across glyphs** with a text line, `/name` and `\@` syntax, before/after context, and click-to-make-current.
2. **The Contour tool's modifier set**, simplified: drag, Shift constrain, Alt "keep handles", double-click smooth/sharp, Backspace that keeps the shape, 1/10/100 nudges, Power Nudge and Slide, Tunni/balance, curvature comb and harmonize.
3. **Three modes on one canvas** (Edit / Metrics / Kerning, keys A/M/K) with on-canvas sidebearing and kerning handles, plus a metrics table.
4. **Metrics expressions** (`n`, `|o`, `=lsb("n")+10`) with live resolution, cycle detection and binding.
5. **Kerning with classes and exceptions** (Ctrl/Alt modifiers), the class cloud, pair lists, colour indicators, and an autokern starting point.
6. **Recipes and Build Glyphs** (Glyph Construction syntax with anchors) plus auto layers, so accents and ligatures rebuild themselves.
7. **Non-destructive smart corners, ink traps and Remove Overlap / Fusion**, expanded on export.
8. **Font window with prospective filters** (scripts, categories, missing glyphs as empty cells), cell marks, captions, flags, tags, notes and a list view.
9. **FontAudit-style live checks** with one-click fixes, and an **Export profile** model (OTF/TTF/WOFF2/UFO/variable) with clear options.
10. **Masters, axes and instances** with a compatibility indicator, auto-match, Variations sliders and edit-across-masters; then the features editor with a live HarfBuzz preview and a step-by-step debugger.

---

## 27. Source notes

- FL7 tool pages need lower-case "-tool" URLs (`/fontlab/7/manual/Contour-tool/`). `Contour-Tool/`, `Rapid-Tool/` and `Pen-Tool/` returned 404.
- https://help.fontlab.com/fontlab/8/manual/ only links out (no table of contents); FL8 detail came from the what's-new pages and release notes.
- No Reddit (r/typography, r/typeDesign) threads or forum.fontlab.com posts came up in search; complaints come from TypeDrawers, the FontLab support site, review aggregators and the Glyphs forum.
- The public issue tracker github.com/Fontlab/fl was referenced but not read (vote counts unknown).
- The FL9 "Font Audit", "Actions", "Stem tool", "Sigma", "Superkerning", "Debugger", "Recipes", "Relational spacing", "Autospacing", "Export profiles" and "Aidus" articles were fetched and are the most reliable sections. Lines marked (?) are from general knowledge or are ambiguous in the sources.
- The autokern and Optical autospacing algorithms are not documented by FontLab; only behaviour is known.
