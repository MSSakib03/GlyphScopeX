# GlyphScopeX Architecture

How GlyphScopeX is put together: where state lives, how fonts flow through the app, and how
each view and export is built.

## 1. Overview

GlyphScopeX is a client-side font tool. It opens TTF, OTF, WOFF, WOFF2 and TTC/OTC files
(static or variable), shows every glyph in a grid, and exports glyphs and fonts in many forms.
Nothing is uploaded: parsing, shaping, subsetting and compression all run in the browser
(or in the Electron renderer), with the WebAssembly modules bundled into the build.

### Main views

The active view is the `viewMode` state in `src/App.jsx`.

| View (`viewMode`) | What it shows | Where |
|---|---|---|
| `all` | Glyph grid grouped by Unicode block, paginated (about 1,000 glyphs a page) | `App.jsx`, `BlockSection`, `GlyphCard` |
| `block` | One Unicode block (large blocks split into pages) | `App.jsx` |
| `errors` | Clipping list: glyphs cut off by their canvas, plus "Fixed this time" and "Fixed earlier" | `App.jsx`, `utils/clipSession.js` |
| `overview` | Font overview: names, metrics, coverage by block, language sets, OpenType features, axes | `components/FontOverview.jsx` |
| `kerning` | Kerning pairs read from GPOS (or legacy `kern`), searchable, downloadable as CSV | `components/KerningView.jsx`, `utils/kerning.js` |
| `specimen` | Printable HTML type specimen in an `<iframe>`, print or download as HTML | `components/SpecimenView.jsx`, `utils/specimen.js` |
| `tester` | Type Tester page at `/typetester` | `components/TypeTester.jsx` |
| `compare` | Compare page at `/compare` | `components/CompareStudio.jsx` |
| `lab` | Font Lab at `/lab`: edit, join and make fonts (see §10) | `fontlab/FontLab.jsx` |

The main menu (`components/AppNav.jsx`) groups these into six places: Glyphs (`all`, `block`,
`errors`), Overview (`overview`, `kerning`, `specimen`), Type Tester, Compare, Font Lab and
Create font (`utils/nav.js` maps a view to its place; Create font is the `lab` view showing one
of the Lab's own pages, which the Lab reports through `onScreenChange`). Before any font is open, the glyph views show
`components/StartPage.jsx` instead.

Beside the views: a glyph inspector (`GlyphInspector`), a floating selection toolbar, a phone
download sheet (`DownloadSheet`), and dialogs for subsets, sprites, CSS, confirmations and
shortcuts. The last six views are "tool views" (`TOOL_VIEWS`): they hide the grid, undo/redo/reset
and grid-only shortcuts.

### Tech stack

| Area | Library |
|---|---|
| UI | React 19 (`StrictMode`), Tailwind CSS 3 (`darkMode: 'class'`), lucide-react icons, react-hot-toast |
| Build | Vite 7 with `@vitejs/plugin-react` and four small custom plugins (see §6) |
| Font parsing | opentype.js 2 |
| Shaping and subsetting | harfbuzzjs (HarfBuzz and hb-subset compiled to WebAssembly) |
| WOFF2 | wawoff2 (Google's woff2 compiled to WebAssembly) |
| Archives and downloads | jszip, file-saver |
| Desktop, tests, lint | Electron 39 + electron-builder 26; Vitest 3; ESLint 9 |

## 2. Repository layout

| Path | Purpose |
|---|---|
| `index.html` | Page shell; mounts `#root` and loads `src/main.jsx` |
| `public/theme-init.js` | Applies the saved dark theme and dark favicon before first paint |
| `public/favicon*.svg`, `apple-touch-icon.png` | Tab and home-screen icons |
| `src/main.jsx` | Creates the React root inside the top-level `ErrorBoundary` |
| `src/App.jsx` | The hub: all app-wide state, font loading, exports, routing, shortcuts, layout |
| `src/index.css` | Tailwind layers, brand colour variables, grid and scrollbar styles |
| `src/blocks.js` | Unicode block table (`UNICODE_BLOCKS`) |
| `src/unicodeNames.js` / `unicodeNamesData.js` | Character name decoder and its compact generated data |
| `src/components/` | Views, sidebar, cards, dialogs and shared UI primitives |
| `src/utils/` | Font I/O, rendering, shaping, export builders and pure helpers |
| `tests/` | Vitest suites and a generated test font (`fixture.js`) |
| `main.js` | Electron main process |
| `vite.config.js` | Vite config, custom plugins, Content Security Policy |
| `vercel.json` | Rewrites for the web deployment |
| `eslint.config.mjs` | Lint rules for browser and Node files |
| `.github/workflows/ci.yml` | Lint, test and build on push and pull request |

### Key source files

| File | Role |
|---|---|
| `components/AppNav.jsx` | Main menu: left rail on wider screens, bottom bar on phones |
| `components/FontList.jsx` | The open fonts: pick, add, remove, font details (main menu pop-over, phone panel) |
| `components/StartPage.jsx` | What shows before a font is open: drop zone and every part of the app |
| `components/Sidebar.jsx` | Side panel with Font, Glyph and Export tabs, resize handle, tool buttons, and portal slots |
| `components/GlyphCard.jsx` | One memoised glyph preview: selection, drag to move, clipping marks |
| `components/BlockSection.jsx` | A (possibly partial) Unicode block of cards with block actions |
| `components/GlyphInspector.jsx` | Details, metrics preview with points, copy as SVG, data URI or React component, single download |
| `components/ExportDialogs.jsx` | `SubsetDialog` and `SpriteDialog` |
| `components/UIComponents.jsx` | `Button`, `Segmented`, `SliderControl`, `Section`, modals, `ShortcutsModal`, focus trapping |
| `components/ErrorBoundary.jsx`, `ViewErrorBoundary.jsx` | App-level and per-view error fallbacks |
| `utils/utils.js` | Shared core: settings defaults, glyph layout, SVG export, clipping geometry, PNG, sprites, WOFF, variable fonts, CSS, prefs |
| `utils/fontLoader.js` | Decode containers and parse each face into a font entry |
| `utils/fontStore.js` | IndexedDB persistence of open fonts |
| `utils/fontEdits.js` | localStorage persistence of per-glyph edits, removed glyphs, clipping fixes and axis positions |
| `utils/fontBuild.js` | Subsets, static instances, licence (fsType) checks |
| `utils/hb.js` | HarfBuzz loading, line layout, outline paths, subsetting |
| `utils/scriptRuns.js` | Script detection, script runs and bidi run order |
| `utils/ligatures.js` | Reverse GSUB map: which characters produce each unencoded glyph |
| `utils/kerning.js` | Binary GPOS pair reader with `kern` fallback |
| `utils/woff2.js` | Lazy WOFF2 encode and decode |
| `utils/iconPack.js`, `utils/specimen.js` | Icon pack ZIP and specimen HTML builders |
| `utils/compare.js`, `utils/typeTester.js` | Pure helpers and saved settings for the Compare page and Type Tester |
| `utils/clipSession.js` | Clipping session and fix history |
| `utils/route.js` | Page addresses for path and hash routing |
| other `utils/` | `codepoints` (PUA, main code point), `testerFaces`, `sidebarWidth`, `favicon` |

## 3. State and data flow

### Where state lives

`App.jsx` holds nearly all shared state in one component (`GlyphScopeX`) with `useState`,
`useMemo` and refs. There is no external store. Child components receive values and callbacks
as props; the Type Tester and Compare page keep their own local state.

| Group | State |
|---|---|
| Fonts | `fontList`, `activeFontIndex`, `compareFontIndex` (overlay font in the grid), `variationsByFont`, `rememberFonts`, `fontsRestored` |
| View | `viewMode`, `activeBlockName`, `currentPage`, `collapsedBlocks`, `cardSize`, `showGuidelines`, `inspectIndex`, `darkMode` |
| Sidebar | `isSidebarOpen`, `sidebarTab`, `sidebarWidth`, `testerTab`, `compareTab`, portal slot elements |
| Search | `searchInput` (passed through `useDeferredValue` as `searchTerm`), `searchConfig` (Unicode/hex, character, name) |
| Selection | `selectedIndices`, `lastSelectedIndex`, `focusedGlyphIndex` |
| Glyph settings | `globalSettings`, `overrides`, `history` |
| Clipping | `errorIndices`, `isScanning`, `clipSession`, `clipHistory` |
| Export | `exportFormat`, `pngScale`, `zipLayout`, `includeManifest`, file name patterns, `exportOptions`, dialog states |

`latestRef` mirrors the newest settings, overrides and glyph lists so that stable callbacks
(drag handlers, keyboard handler) can read current values without re-subscribing.

### Font entries

`parseFontFile` turns one face into an entry:

```text
{ id, name, fileName, fileSize, sourceFormat, color, fontObj (opentype.js), buffer (sfnt),
  glyphs: [{ index, glyph, unicode, alts, name, unicodeName, hex, fontMetrics,
             seq/seqKind/seqFeature (unencoded glyphs), colorLayers/palettes }],
  originalCount, removed? }
```

Unencoded glyphs (ligatures, conjuncts, alternates) get the character sequence that produces
them from `buildGlyphSources` (reverse GSUB). Colour fonts get COLR v0 layers and CPAL palettes.
For variable fonts, `instanceGlyphs` builds glyphs at the chosen axis values with
`createInstanceEntries`; slider changes go through `useDeferredValue` so the UI stays responsive.

### Loading fonts

```mermaid
flowchart LR
  F[File input / drop] --> Q[processFiles: serial load queue]
  Q --> D[decodeFontFile: WOFF, WOFF2, TTC split, sfnt check]
  D --> P[parseFontFile: opentype.js + GSUB sources + COLR]
  P --> E[applyStoredEdits from fontEdits]
  E --> L[fontList state]
  L --> S1[(IndexedDB via fontStore)]
  L --> S2[(localStorage via fontEdits)]
  L --> G[glyphs → search → blocks → pages → cards]
```

Loads run one after another (`loadQueueRef`) behind a busy overlay; files dropped before the
Unicode data arrives are queued. Duplicates are detected by name, size and source format (per
face for collections). Parsing yields every 500 glyphs; damaged files get a readable toast.

### Persistence

| What | Where | Module |
|---|---|---|
| Open fonts (raw sfnt bytes) | IndexedDB `glyphscopex`, store `fonts`, key `fileName|fileSize|sourceFormat` | `utils/fontStore.js` |
| Font order and active font | localStorage `glyphscopex-fonts-v1` | `utils/fontStore.js` |
| Per-glyph overrides, removed glyphs, clipping fixes, axis positions (up to 30 fonts) | localStorage `glyphscopex.fontEdits.v1` | `utils/fontEdits.js` |
| App preferences (glyph settings without moves, export options, sidebar, card size…) | localStorage `glyphscopex-prefs-v1` | `loadPrefs` / `savePrefs` in `utils/utils.js` |
| Theme | localStorage `glyphscopex-theme` (legacy `glyphscopex-dark` still read) | `App.jsx`, `public/theme-init.js` |
| Type Tester settings | localStorage `glyphscopex-tester` (versioned) | `utils/typeTester.js` |
| Compare settings | localStorage `glyphscopex-compare` | `utils/compare.js` |

Font store details: saves are debounced and serialised through a promise queue (an older save
cannot bring back a removed font); removals get their own transaction; each font is written in
its own transaction, so a `QuotaExceededError` affects only that font (`StoreFullError` toast);
a tab deletes only keys it has read or written; `pagehide` triggers a synchronous
`saveStoredFontsNow`; after a failed restore nothing is written until a font is opened; turning
off "Keep fonts" (`rememberFonts`) clears both stores.

Everything read back is validated (`mergeSaved`, `cleanOverrides`, `cleanTesterPrefs`,
`cleanComparePrefs`), so damaged or outdated data falls back to defaults instead of breaking the app.

### Glyph settings, overrides and undo

- `globalSettings` (defaults in `DEFAULT_SETTINGS`) apply to every glyph: scale, padding, move,
  rotation, flips, positioning (`metrics`, `center`, `baseline`), canvas size, colours, stroke,
  render mode, colour layers and palette, overlay colour and opacity. Settings are shared by all
  open fonts.
- `overrides` maps glyph index to a partial settings patch for the active font. A change made while
  glyphs are selected becomes an override for those glyphs. A move made by dragging or typing
  records `dragFrom`, so "Reset position" can undo it.
- Each font's overrides are kept in `overridesByFontRef` while another font is shown.
- Changing the positioning mode goes through `applyPositioning`, which shifts every stored move,
  including those of hidden fonts, so glyphs keep their visual offset.
- `history` is `{ stack, index }` of `{ globalSettings, overrides }` snapshots, capped at 50
  (`HISTORY_LIMIT`). Entries are compared by identity, so continuous slider input is committed
  once (`commitSettingChange`) when it ends. Switching fonts starts a new history.
- Removing glyphs only moves them to the entry's `removed` list. The latest removal is undoable
  with Ctrl/⌘+Z (ahead of older setting changes), from its toast, or via "removed · Restore".

## 4. Routing

Only the Type Tester, the Compare page and the Font Lab have addresses. `utils/route.js` defines them:

| Page | Web path | Hash (file:// build) |
|---|---|---|
| Glyphs (default) | `/` | none |
| Type Tester | `/typetester` | `#typetester` |
| Compare | `/compare` | `#compare` |
| Font Lab | `/lab` | `#lab` |

- `pageOfLocation(location)` reads the page. Under `file:` only the hash counts, because changing
  the path of a local file would break a reload; on the web both the path and the hash are accepted.
- `addressForPage(location, page)` builds the address and keeps the query string.
- `App.jsx` sets the initial `viewMode` from the location, pushes a history entry when the page
  view changes, listens to `popstate` and `hashchange` for Back and Forward, and updates
  `document.title`.
- `isTesterLocation` and `addressFor` are older Type Tester-only helpers still covered by
  `tests/route.test.js`.
- `vercel.json` rewrites `/typetester`, `/compare` and `/lab` to `/index.html` (with `trailingSlash: false`)
  so deep links load the app. Vite uses `base: './'` so the same build works from a server and
  from `file://` in Electron.

## 5. Layout and UI shell

```text
┌ title bar: logo + name · place · search + filters / Overview tabs · clipping · undo · Edit font · theme · downloads ┐
├ AppNav ┬ Sidebar (aside) ──┬ main ─────────────────────────────────────────────┤
│ (panel)│ tab bar · hide ◄  │ font info bar: name, instance, counts, card size  │
│ Fonts  │ tab panel         │ scroll area: start page | grid | tool view        │
│ Glyphs │  (or portal slot) │ pagination · scan progress · floating selection   │
│ Overv. │                   │                                                   │
│ Tester │                   │                                                   │
│ Compare│                   │                                                   │
│ Lab    │ resize handle ►   │                                                   │
│ Create │                   │                                                   │
│ keys   │                   │                                                   │
└────────┴───────────────────┴───────────────────────────────────────────────────┘
        + GlyphInspector panel, DownloadSheet, dialogs, Toaster
```

- **Title bar**: spans the window above the rail; its logo sits over the rail, and the name of the
  current place always shows.
- **Main menu** (`AppNav.jsx`): always shown. From `md` up it is a 72 px rail on the left:
  **Panel** first, only while the side panel is hidden and the place has a panel, then **Fonts**
  (a pop-over with the open fonts, `FontList.jsx`: open, pick, add or remove fonts, and keep them
  after closing; the same list in every place), the six places (they scroll on their own in a
  short window), then the shortcuts button pinned at the bottom. Below `md` it is a bar
  along the bottom with the five places; `main` gets bottom padding for it.
- **Header**: search with a filter menu (the page title on tool pages, Summary / Kerning /
  Specimen tabs on the Overview pages), the clipping badge (or a fix-history button),
  undo/redo/reset, *Edit font* (opens the active font in the Font Lab), the theme button (at every
  size, so it never falls off the bottom of a short window), and downloads.
- **Sidebar** (`Sidebar.jsx`): the side panel of the current place; a button beside its tab bar
  hides it, and the main menu's Panel button shows it again. Only places with panel settings have
  it (`hasPanel` in `App.jsx`: Glyphs, Type Tester and Compare with a font open, and an open Lab
  project); Overview, the Lab's start page, Create font and the start page fill the window, and on
  phones the panel sheet there holds just the open fonts (`fontsOnly`). The open fonts live in the main menu,
  so the Type Tester and Compare need no font list of their own; on phones, where the menu is a
  bottom bar, the same `FontList` sits at the top of the panel sheet. Three tabs (Font, Glyph, Export) with
  arrow-key navigation.
  On the Type Tester it shows Customize and Export tabs; on Compare, Settings and Export.
  Those pages render their own controls into the sidebar with `createPortal` into slot elements
  that the sidebar exposes through ref callbacks (`testerSlotRef`, `testerExportSlotRef`,
  `compareSlotRef`).
- **Resizable width**: on `md` and up the sidebar is dragged by a `role="separator"` handle
  (keyboard: arrows, Shift for larger steps, Home/End; double-click resets). Width is clamped to
  232 to 480 px (default 264) by `utils/sidebarWidth.js` and saved in preferences.
- **Phones**: below `md` (768 px) the sidebar is a fixed drawer over a dimmed backdrop, starts
  closed, and closes after a choice. Downloads move into `DownloadSheet`. Below `lg` (1024 px)
  the inspector floats over the page with its own backdrop.
- **Focus and keys**: focus follows tool views, the inspector and the drawer; a live region
  announces the focused glyph. One `keydown` handler covers search, undo/redo, card size (+/−),
  guides (G), sidebar (B), views (T, O, C, K, L), select all, arrows, Delete and Escape.
- **Theming**: `darkMode` toggles the `dark` class and `color-scheme` on `<html>` and swaps the
  favicon (`utils/favicon.js`). `public/theme-init.js` applies the same rule before first paint to
  avoid a flash. Brand colours are CSS variables (`--brand-50`…`--brand-950`) mapped in
  `tailwind.config.js`; Tailwind's `gray` is mapped to `stone`.
- **Error boundaries**: `ErrorBoundary` wraps the app and offers "Reload" or "Reload without saved
  data" (clears `glyphscopex*` localStorage keys and the font store). `ViewErrorBoundary` wraps
  Kerning, Specimen, Compare and the Type Tester (the first three are `lazy()` + `Suspense`).

## 6. Rendering and export pipeline

### Glyph geometry

All glyph drawing shares one layout path in `utils/utils.js`:

- `computeGlyphLayout(g, settings)` produces SVG path data (or colour layers) and a bounding box
  from the opentype.js outline, metrics, scale, padding, positioning and move.
- `getGlyphTransform` and `getGlyphPaint` add rotation, flips, fill, stroke and background.
- `GlyphCard` renders the same SVG inline, so the card, the export and the clipping check agree.

### Exports

| Export | Builder | Notes |
|---|---|---|
| Single glyph SVG/PNG | `downloadSingleGlyph` → `buildGlyphExport`, `svgToPng` | Used when one glyph is exported with flat layout and no manifest |
| Glyph ZIP | `handleDownload(scope)` in `App.jsx` | Scopes: selection, block, clipping, current page, search results, all. SVG, PNG or both; flat or per-block folders; optional `manifest.json` and `manifest.csv` (UTF-8 BOM, formula-safe cells); case-insensitive unique names |
| SVG options | `DEFAULT_EXPORT_OPTIONS` | Trim to ink (+padding), path precision, optimised markup, `currentColor` (PNG uses a copy with real colours) |
| PNG | `svgToPng` | Draws the SVG on a canvas; `pngScaleFor` lowers the scale to stay within 16,384 px per side and 16.7 MP |
| File names | `buildGlyphFileName` | Token patterns (`FILENAME_TOKENS`, presets), separate pattern for ligatures |
| Sprite sheet | `executeSpriteExport`, `computeSpriteLayout`, `getSpriteCells` | PNG (canvas), SVG and JSON frame map; cells shrink to keep the sheet within 16,000 px; smaller canvas limit on touch devices |
| CSS snippet / webfont kit | `generateCSS`, `downloadWebfontKit` | `@font-face` (with axis ranges and instance class for variable fonts); kit ZIP has CSS, WOFF2, WOFF, TTF/OTF and `demo.html` |
| Subset font | `executeSubsetExport` → `buildSubset` | Source: selection/search/remaining glyphs or typed text plus code point ranges (`parseSubsetCodePoints`); TTF/OTF, WOFF, WOFF2; optional static instance and hinting removal |
| Static instances | `exportStaticInstances` | Current or all named instances; one file or a ZIP |
| Icon pack | `utils/iconPack.js` | ZIP with individual SVGs, `<symbol>` sprite, React components, CSS classes with a WOFF2 subset, JSON index and a demo page |
| Specimen | `utils/specimen.js` | Self-contained HTML with the font embedded, script-aware samples; printed from the iframe or saved as `.html` |
| Kerning list | `KerningView.jsx` | CSV of the extracted pairs |

Exports run one at a time (`beginProcessing` / `endProcessing` guard with a ref) and report
progress with a loading toast. Subsets, webfont kits, icon packs and instances first run a
licence check (`getLicenseProblems` on OS/2 `fsType`) and ask for confirmation when embedding
or subsetting is restricted.

### Font building

`fontBuild.buildSubset` tries HarfBuzz first (`hb.subsetFont`), which keeps all layout features,
name records and languages, glyph names, and can pin variation axes to produce a static instance;
`renameSfnt` then renames the instance. Fonts whose only kerning is a legacy `kern` table keep that
table untouched with retained glyph IDs. If HarfBuzz fails, an opentype.js fallback
(`createSubset`, `getVariedGlyph`) writes outlines only, and the toast says so.

Container conversion: `woffToSfnt` and `sfntToWoff` (in `utils.js`) handle WOFF; `utils/woff2.js`
lazily loads wawoff2's compress or decompress binding as raw source, runs it with its own
`Module` object, and waits for the embedded WASM, so no fetch is needed.

### Bundling WebAssembly

`vite.config.js` adds plugins so the app works offline and from `file://`:

- `wasm-base64`: `import x from '…wasm?base64'` inlines a WASM file as a base64 string.
- `harfbuzz-embedded-wasm`: patches harfbuzzjs so it receives the WASM bytes from
  `globalThis.__glyphscopexHarfBuzz` instead of fetching `harfbuzz.wasm`; the build fails loudly
  if the patched line changes upstream. `harfbuzzjs` is excluded from dependency pre-bundling.
- `content-security-policy`: injects a CSP `<meta>` into the built page (self only, with
  `unsafe-eval` and `wasm-unsafe-eval` for the WASM modules).
- `theme-init`: adds `public/theme-init.js` to the page head.
- `service-worker`: writes `sw.js` from `src/sw-template.js` with every file of the build and of
  `public/` and a cache name from a hash of that list. The worker keeps them all on install,
  answers pages network first (the kept start page offline) and other files from the cache, and
  drops older caches when it takes over. `src/pwa.js` registers it (built site over https or
  localhost only, never the desktop app's `file://`), says once that the app works offline, offers
  a reload when a new version is waiting, and keeps the browser's install prompt for the install
  button in the top bar. `public/manifest.webmanifest` and the 192/512 icons make it installable.
The large chunks (Unicode names, HarfBuzz, WOFF2) load on demand, so `chunkSizeWarningLimit` is raised.

## 7. Text shaping

- `utils/hb.js` loads HarfBuzz once (failures are not cached), caches a HarfBuzz font per buffer,
  and exposes `layoutLine`, `glyphPathData`, `linePathData`, `fontFeatures`, `shapeToPath` and
  `subsetFont`.
- `layoutLine` applies variation coordinates, feature strings (`liga=0 ss01`), letter spacing
  (between clusters, so conjuncts and marks stay together), word spacing and a BCP 47 language.
- `utils/scriptRuns.js` splits text into single-script runs (Common and Inherited characters join
  their neighbours), detects right-to-left paragraphs, and orders runs visually, so mixed text
  such as Latin with Bengali is shaped with the right shaper.
- `utils/ligatures.js` walks GSUB (including lookups nested in contextual lookups) to find the
  input sequence and feature for each unencoded glyph; the grid labels these glyphs as
  Ligature, Variant, Alternate or "Part of", and search by text also finds them.
- `utils/kerning.js` reads pair adjustment lookups (type 2, formats 1 and 2, extension lookups)
  directly from the GPOS binary, since opentype.js does not expose class kerning; it falls back
  to the legacy `kern` table and stops at one million pairs.

## 8. Clipping scan

**Detection.** Whenever the font, the glyph list or a geometry-related setting changes
(`geometryKey`), a debounced scan (400 ms) checks every glyph with `isGlyphClipping`. It works
analytically: `glyphOverflow` transforms the glyph's bounding box (move, positioning, rotation,
flips, stroke reach) and reports overflow per side; more than 1.5 px counts as clipped. Large
fonts are scanned in batches of 2,000 with a progress indicator, and a newer scan cancels an
older one. A dragged glyph is re-checked immediately.

**Fixing.** In the Clipping view, "Move inside" (`moveInside`) and "Shrink to fit" (`fitScale`)
write overrides for the selected clipping glyphs (or all of them) in one undoable step and
report any glyph that cannot be fixed that way. Per-glyph dragging, the sidebar controls and
auto-fit/auto-canvas tools also change clipping.

**Session and history** (`utils/clipSession.js`):

1. Entering the view starts a session with the glyphs that clip now.
2. Each scan advances it: glyphs that stop clipping move to "Fixed this time" and leave the
   selection (after a drag or typed value ends); glyphs that clip again move back up.
3. New fixes join `clipHistory` (font id → glyph indices), saved per font with `fontEdits`;
   deleted glyphs never count as fixed.
4. "Show earlier fixes" lists the history minus this session's fixes and glyphs clipping again.

## 9. Compare and Type Tester

### Type Tester (`TypeTester.jsx`, `utils/typeTester.js`)

- Shows the same text in every open font as a list, an overlay, or a waterfall of sizes.
- Fonts are registered as `FontFace`s (released via `utils/testerFaces.js` when a font closes).
  HarfBuzz lays out and draws each line so features, spacing and axes are exact; canvas text is
  the fallback, with a static instance copy for axes the canvas cannot express.
- Controls: text and pangram, size, line height, alignment, padding, canvas fit mode
  (`none`, `together`, `separate`, `wrap`, `page`), colours, letter and word spacing, language,
  text case, OpenType feature toggles, guides, missing-character warnings.
- Exports per canvas or all as a ZIP: PNG (scale limited by `safeCanvasScale`) and SVG as text
  (font embedded) or outlines.
- Settings: `TESTER_DEFAULTS`, validated by `cleanTesterPrefs`, saved after a 400 ms pause.

### Compare (`CompareStudio.jsx`, `utils/compare.js`)

- Fonts A and B (each at its own instance; optionally every open font for text and reports).
- Modes: Overview, Text (side by side, stacked or overlay; sizes matched by em, x-height or cap
  height), Glyphs (overlay or side by side; filters such as only in A/B, different), Coverage
  (by Unicode block) and Metrics (vertical metrics to scale). Pure helpers in `compare.js`
  compute the sets, metrics, width differences, coverage and the CSV/JSON reports.
- Downloads: text as SVG or PNG, a glyph as SVG, report CSV/JSON, and "only in" character lists.
- Settings: `COMPARE_DEFAULTS`, validated by `cleanComparePrefs`, saved on every change.

Separately, the glyph grid can overlay a second open font on each card (`compareFontIndex`,
matched by code point or glyph name) using the font-wide overlay colour and opacity.

## 10. Font Lab

The Font Lab (`src/fontlab/`) changes the font itself. It does not use opentype.js to write fonts:
`fontlab/engine/` reads and writes the sfnt tables it needs and passes every other table through.

- **Editor v2** (`src/editor/`, from the FontLab and FontForge study in the project notes):
  the project screen is a title row of views, the view, an inspector (`GlyphProps`,
  `KerningPanel`, the project and download panels) and a status bar. `CommandPalette` (Ctrl+K)
  lists the commands built in `FontLab.jsx` and every glyph. Design data that a font file has no
  place for lives in `project.design` (`engine/source.js`: groups, kerning, guides, notes, text
  history) and `glyph.meta` (flag, tags, note, metric links, recipe, background, noExport);
  saved projects keep both in the private `GSXr` table (version 3). `p.source` stays the outline
  format.
  - Metric links: `engine/metricsExpr.js` resolves `n`, `o+10`, `|`, `=lsb("H")` after each change,
    with cycle detection.
  - Draw view: `TextView` lays out the edit text with HarfBuzz and opens `GlyphEditor` in place
    (compact, with neighbours). Kerning: `engine/kerning.js` (UFO-style `@kern1.` / `@kern2.`
    groups, glyph–glyph > glyph–group > group–glyph > group–group), flattened into a PairPos
    lookup by `rules.js`; `engine/spacing.js` measures side profiles for auto spacing and
    optical kerning.
  - Outline checks: `engine/outlineChecks.js` (per glyph, cached by glyph object) feeds
    `health.checkProject(p, { off })`, the red markers in `GlyphEditor` and the inspector;
    `fixOutline` fixes each kind.
  - Features: `engine/fea.js` writes the project's rules and kerning as feature code, reads the
    font's own GSUB (via `ufo.gsubToFea`) and kerning, and parses code back into rules (single,
    ligature, multiple, alternate) and kerning; `engine/trace.js` uses HarfBuzz's
    `shapeWithTrace` for the step-by-step view; `engine/autoFeatures.js` makes rules from names.
  - Building: `engine/recipes.js` (recipes, Unicode decomposition, anchors or centring, detect
    composites, dependents). Masters: `engine/matchmaker.js` reorders, reverses and rotates
    contours to match the default master before `buildVariable`.
  - Actions: `engine/effects.js` (each action maps contours to contours and keeps the side
    bearings; PathKit `stroke` for weight, outline and shadow). Scripts: `engine/scriptApi.js`
    run in `editor/scriptWorker.js` on a structured-clone copy; unchanged glyph objects are kept.
  - OTF: `engine/otf.js` swaps glyf/loca for a CFF table that opentype.js writes from the same
    outlines (cubic, reversed to the PostScript direction), with maxp 0.5 and post 3.
- **Projects**: opening a font makes a project (`engine/project.js`): glyphs with contours or
  components, metrics, names, raw tables and, for variable fonts, per-glyph `gvar` data. Glyph IDs
  never change while editing (removed glyphs are cleared and dropped by hb-subset on export), so
  the layout tables stay valid. Each change is a pure function in `engine/edits.js` that returns a
  new project; `FontLab.jsx` keeps the past and future projects for undo and redo, saves the
  project to IndexedDB (`fontlab/projectStore.js`) a moment after each change, and keeps the open
  project in memory when you leave the Lab so it is there when you come back.
- **Output**: `compileProject` writes TrueType outlines (CFF fonts are converted with cu2qu), new
  `glyf`/`loca`/`hmtx`/`maxp`/`name`/`OS/2`/`post`, and `gvar` when glyphs vary. Projects saved on
  the device keep their own joining rules in a private `GSXr` table; a normal build bakes them
  into GSUB and GPOS.
- **Pages** (`FontLab.jsx`): Lab home (`LabHome`), a project with modes Check (`engine/health.js`),
  Glyphs (`GlyphsMode`, `GlyphEditor`, `editorOps.js`), Metrics, Info, Rules (`engine/rules.js`),
  Marks (`AnchorsMode`, `engine/anchors.js`) and Axes (variable fonts), and three builders that make a new project: `NewFont`
  (`engine/newFont.js`), `MergeBuilder` (`engine/merge.js`, `engine/layoutMerge.js`) and
  `VariableBuilder` (`engine/variable.js`). The rest of the app opens them through a request
  (`labRequest` in `App.jsx`): a font and glyphs to edit, or a builder page.
- **Conjuncts, ligatures and SVG sets** (`engine/ligature.js`): typed sequences become a glyph
  (started from its letters) and a rule whose feature is worked out from the letters (akhn, rphf,
  blwf, pstf, half, pres or liga); SVG file names are read as code points, sequences or glyph
  names, so a folder of drawings lands in the right glyphs in one step.
- **Many fonts at once** (`BatchBuilder`, `engine/batch.js`): `applyBatch` runs the chosen
  changes on each project (Check's recommended fixes, shared line spacing from `familyExtent`,
  `renameFamily` with each font's own style, name records, fsType); overlaps, hinting and the
  formats are applied while each file is built, and the files go out in one ZIP.
- **UFO** (`engine/ufo.js`): `projectToUfo` writes UFO 3 (fontinfo, .glif files with anchors
  from the font's mark attachment and the project's groups, kerning.plist from `readKerning` and
  kern rules, features.fea with GSUB lookup types 1–4 and chained format 3 written as named
  lookups per script and language, lib.plist with the glyph order). Contours are reversed both
  ways, since a UFO runs the PostScript direction; names feature code can't use are renamed
  first. The font's GSUB, GPOS, GDEF and kern go under data/ with a hash of features.fea and the
  rules and anchors in lib.plist, so an untouched UFO comes back without loss. `ufoToProject`
  builds a project from `createFont` and the glyphs; for a UFO from elsewhere, kerning (with
  groups), `top`/`_top` anchors and plain `sub … by …;` rules become the project's own.
- **Hinting** (`engine/autohint.js`): vertical-only hinting written as TrueType bytecode. Zones
  (baseline, descender, x-height, cap height, ascender, Bangla headline) are measured from the
  font's letters into the cvt table; each glyph gets SVTCA[y], MIAP (rounded) for points on a
  zone, MIRP (minimum distance) for the other side of a horizontal stroke with the measured
  stroke as cvt, then IUP[y]. Overshoots use the flat zone, so the cut-in snaps them only at
  small sizes. prep sets drop-out control, gasp asks for smoothing. Static fonts only.
- **Outline operations** (`engine/pathops.js`): Skia PathKit (WebAssembly, its source and WASM
  in a lazy chunk) for union, difference, intersection and simplify under the non-zero rule.
  Results are rounded to units, slivers from rounding dropped, and directions set for TrueType.
  An outline overlaps when simplify changes its contours. Refused for variable fonts.
- **Conjunct test** (`engine/conjuncts.js`, `ConjunctCheck` in Check): each conjunct is shaped
  with HarfBuzz; a visible hasanta, a dotted circle or .notdef marks it broken. The fix makes a
  glyph from the glyphs the font leaves (hasanta left out) and a `pres` rule on those glyphs, so
  it also covers conjuncts the font half joins; a dotted circle gets a rule on the typed letters.
- **Mark positions** (`engine/anchors.js`): anchor groups kept by glyph name in the project
  (and in `GSXr` when saved). Each group becomes a MarkBasePos or MarkMarkPos lookup in
  abvm/blwm/mark or abvm/blwm/mkmk, after the font's own lookups, so it wins for the pairs it
  covers; GDEF gets the marks classed as marks (a new ClassDef appended to the font's GDEF, or a
  GDEF built from the characters when the font has none). The font's own anchors can be read
  back into groups to change them.
- **Glyph editor**: points, pen and shape tools, smooth points, line/curve toggle, transforms of
  the selection, copy and paste across glyphs and fonts, parts from other glyphs (copied or as
  components), a tracing picture and another font's glyph shown behind. Every finished action is
  one undo step.
- **Joining fonts**: the glyphs taken from font B are appended to font A; B's GSUB, GPOS and GDEF
  lookups are moved to the new glyph IDs (and scaled), wrapped in Extension lookups and merged
  feature by feature into A's script and language lists.
- **Variable fonts**: masters are matched glyph by glyph, deltas come from a port of fontTools'
  `VariationModel`, and `fvar`, `STAT` and `gvar` are written (width changes travel in the
  phantom points of `gvar`); statics and
  narrowed ranges are made with hb-subset's instancer.
- **Variation tables** (`engine/varStore.js`, `engine/varLayout.js`): an ItemVariationStore
  writer; HVAR is rebuilt from the gvar phantom points every time a variable project is written
  (so it never goes stale after edits); MVAR holds font-wide metrics that differ between
  masters; avar maps style values to design values. Kerning is read per master by glyph name
  (PairPos 1 and 2 in 'kern', or an old 'kern' table) and added as one more pair lookup whose
  values are 0 plus a VariationIndex device (in GDEF 1.3's store); each mark lookup whose anchors
  differ gets a copy with format 3 anchors placed after it, so it wins.

## 11. Unicode data

- `src/blocks.js` exports `UNICODE_BLOCKS`, a sorted table of `{ start, end, name }`.
  `findBlockIndex` (binary search) assigns glyphs to blocks; unencoded glyphs follow the block of
  their first source character, and the rest go to an "Other" group.
- `src/unicodeNamesData.js` is a generated, compact name table (about 1.8 MB, ignored by ESLint):
  gap-encoded names, prefix ranges for ideographs, and prefixes. `createNameLookup()` in
  `src/unicodeNames.js` decodes it once and computes Hangul syllable names.
- Both are dynamically imported at start-up; if they fail, the app runs without names (with a toast).

## 12. Electron

`main.js`:

- One 1280×800 window (min 900×600), menu bar auto-hidden; sandboxed renderer
  (`nodeIntegration: false`, `contextIsolation: true`, `sandbox: true`).
- Packaged: loads `dist/index.html`; development: `VITE_DEV_SERVER_URL` or `http://localhost:5173`.
- New windows are denied and `http(s)` links open in the system browser; navigation is limited to
  the app's own page (packaged) or the dev server origin.
- Every permission is refused except `clipboard-sanitized-write`. Quits on last window close (not on macOS).

Scripts in `package.json`:

| Script | Action |
|---|---|
| `npm run dev` | Vite dev server |
| `npm run build` / `preview` | Production web build into `dist/` / preview it |
| `npm run electron:dev` | Run Electron against the dev server (start `npm run dev` first) |
| `npm run electron:build` | `vite build`, then electron-builder: Windows NSIS installer and portable exe into `dist_electron/`, packed in asar with `LICENSE.md` as an extra resource |

## 13. Testing and quality

- **Vitest** (`npm test`, `npm run test:watch`) runs `tests/` in Node with the Vite config. The
  suites cover the pure modules: clipping, export SVG and names, PNG scaling, metrics, subsets,
  containers, ligatures, kerning, font edits and positioning, icon pack, specimen, HarfBuzz
  layout, Type Tester and compare helpers, routes, sidebar width, favicon and Unicode names.
  Files named `round6` … `round24`, `audit` and `fixes` hold regression tests.
- `tests/fixture.js` generates a tiny font with opentype.js (`.notdef`, space, A, V, B, f, i and
  an unencoded "fi" ligature), so no third-party font files are needed.
- **ESLint 9** (`npm run lint`, flat config): `@eslint/js` recommended, `eslint-plugin-react-hooks`
  7 recommended and `eslint-plugin-react-refresh` (Vite) for `src/`; Node globals and CommonJS
  for `main.js` and the config files. `no-unused-vars` ignores names starting with a capital or
  underscore. `dist`, `dist_electron`, `node_modules` and the generated names file are ignored.
- **CI** (`.github/workflows/ci.yml`): on pushes to `main` and on pull requests, Node 22,
  `npm ci` (with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`), then lint, test and build. Newer runs on
  the same ref cancel older ones.

## 14. Key workflows

### Opening a font

1. The user drops files or uses the file picker (`handleFileUpload` / `handleDrop`).
2. `processFiles` queues the load; `decodeFontFile` unwraps WOFF/WOFF2 and splits collections.
3. `parseFontFile` builds the entry; stored edits for the same key are applied.
4. The entry joins `fontList`; if it is the first font it becomes active with a fresh history.
5. The store effects save the font to IndexedDB and its edits to localStorage; the clipping scan runs.

### Exporting glyphs

1. Select glyphs, search, or open a block; set format, scale, layout and names in the Export tab.
2. Start a download (header, selection bar, block action or phone sheet) → `handleDownload(scope)`.
3. Each glyph goes through `buildGlyphExport` (and `svgToPng`); JSZip builds the archive.
4. `file-saver` saves the ZIP (or a single file for one glyph).

### Fixing clipping

1. The header badge shows the clipping count; click it to open the Clipping view (a session starts).
2. Select glyphs or act on all: Move inside, Shrink to fit, drag, or adjust settings.
3. Fixed glyphs drop into "Fixed this time" and leave the selection; Undo reverts a step.
4. Fixes are recorded per font and saved; "Show earlier fixes" brings them back later.

### Comparing two fonts

1. Open two or more fonts and press Compare (or C, or go to `/compare`).
2. Pick A and B and their instances in the Fonts tab; choose sample text and matching in Settings.
3. Switch between Overview, Text, Glyphs, Coverage and Metrics.
4. Download reports, images or "only in" character lists from the Export tab.

### Testing type

1. Open the Type Tester (T, the sidebar button, or `/typetester`).
2. Enter text or a pangram, then set size, spacing, language, features and layout in Customize.
3. Pick list, overlay or waterfall; adjust axes for variable fonts.
4. Export a canvas or all canvases as PNG or SVG (text or outlines) from the Export tab.
