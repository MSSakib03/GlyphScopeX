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
| `tester` | Type Tester at `/typetester` | `components/TypeTester.jsx` |
| `compare` | Compare at `/compare` | `components/CompareStudio.jsx` |
| `lab` | Studio at `/studio`: edit, join and make fonts (see §10) | `studio/Studio.jsx` |

The main menu (`components/AppNav.jsx`) groups these into five places: Glyphs (`all`, `block`,
`errors`), Overview (`overview`, `kerning`, `specimen`), Type Tester, Compare and Studio (`utils/nav.js`
maps a view to its place). Before any font is open, the glyph views show the first page
(`components/Home.jsx`) without the menu and the title bar, and a page that needs a font shows `components/StartPage.jsx`. The Studio has a
window of its own, without them too (`labChrome` in `App.jsx`).

Beside the views: a glyph inspector (`GlyphInspector`), a floating selection toolbar, a phone
download sheet (`DownloadSheet`), and dialogs for subsets, sprites, CSS, confirmations and
shortcuts. The last six views are "tool views" (`TOOL_VIEWS`): they hide the grid, undo/redo/reset
and grid-only shortcuts.

### Tech stack

| Area | Library |
|---|---|
| UI | React 19 (`StrictMode`), Tailwind CSS 3 (`darkMode: 'class'`), lucide-react icons, react-hot-toast |
| Build | Vite 7 with `@vitejs/plugin-react` and small plugins of its own (see §6 and §13) |
| Font parsing | opentype.js 2 |
| Shaping and subsetting | harfbuzzjs (HarfBuzz and hb-subset compiled to WebAssembly) |
| WOFF2 | wawoff2 (Google's woff2 compiled to WebAssembly) |
| Archives and downloads | jszip, file-saver |
| Outline operations | pathkit-wasm (Skia PathKit compiled to WebAssembly) |
| Desktop, tests, lint | Electron 39 + electron-builder 26; Vitest 3; ESLint 9 |

## 2. Repository layout

| Path | Purpose |
|---|---|
| `index.html` | Page shell; mounts `#root` and loads `src/main.jsx` |
| `public/theme-init.js` | Applies the saved dark theme and dark favicon before first paint |
| `public/` icons, `manifest.webmanifest` | Tab and home-screen icons, and what makes the web app installable |
| `public/guide-img/` | Pictures and style of the guide pages |
| `tools/` | Scripts that make the data files (languages, character names, model fonts, type cards, words of the scripts), and `indexnow.mjs` for search engines |
| `docs/screenshots/` | Pictures of the README |
| `site/` | Search and guide pages: `pages.json` (addresses, titles, descriptions), `guides/*.html`, `build.js` (see §13) |
| `src/main.jsx` | Creates the React root inside the top-level `ErrorBoundary` |
| `src/App.jsx` | The hub: all app-wide state, font loading, exports, routing, shortcuts, layout |
| `src/index.css` | Tailwind layers, brand colour variables, grid and scrollbar styles |
| `src/blocks.js` | Unicode block table (`UNICODE_BLOCKS`) |
| `src/unicodeNames.js` / `unicodeNamesData.js` | Character name decoder and its compact generated data |
| `src/components/` | Views, sidebar, cards, dialogs and shared UI primitives |
| `src/studio/` | The Studio: home, new font, editor window with its work areas, panels, commands (see §10) |
| `src/fontlab/` | Pages the Studio reuses, and in `engine/` the font engine itself |
| `src/pwa.js`, `src/sw-template.js` | Offline use, updates and installing |
| `fonts/kolmi/` | Kolmi, a Bangla font drawn by script with the same engine, under the SIL Open Font License (`OFL.txt`) |
| `public/models/` | Open fonts shown pale behind the canvas, one for most types of design, with their licences; East Asian ones in slices. Fetched only when wanted (`src/fontlab/models.js`), never part of a project. Written with `src/data/fontTypes.json` and `modelFiles.json` by `tools/import-models.mjs`; the pictures on the type cards by `tools/type-cards.mjs` |
| `src/utils/` | Font I/O, rendering, shaping, export builders and pure helpers |
| `tests/` | Vitest suites and a generated test font (`fixture.js`) |
| `main.js` | Electron main process |
| `vite.config.js` | Vite config, custom plugins, Content Security Policy |
| `vercel.json` | Addresses, redirects and cache headers of the web app |
| `eslint.config.mjs` | Lint rules for browser and Node files |
| `.github/workflows/ci.yml` | Lint, test and build on push and pull request |
| `.github/workflows/release.yml` | Builds the Windows app and adds it to a published release |
| `.github/workflows/indexnow.yml` | Tells search engines when a new version of the site is live |

### Key source files

| File | Role |
|---|---|
| `components/AppNav.jsx` | Main menu: left rail on wider screens, bottom bar on phones |
| `components/FontList.jsx` | The open fonts: pick, add, remove, font details (main menu pop-over, phone panel) |
| `components/Home.jsx`, `HomeParts.jsx`, `homeLooks.js` | The first page: making fonts and seeing them side by side, a letter of any of twelve scripts on its lines, and along the foot six things one can do with any font. Each of those asks for a font first and then goes there (`taskRef` in `App.jsx`). The bar at the top, the work of the last days and the six tasks are in `HomeParts.jsx` |
| `components/StartPage.jsx` | A page that needs a font (Compare, Overview) while none is open |
| `components/Letter.jsx`, `scriptLetters.js`, `data/letters/` | A letter of each script as an outline, plain or on the lines of its script with its points and handles; made from the open model fonts by `tools/script-letters.mjs`, which writes beside each the font it comes from |
| `ProjectFace.jsx`, `projectWords.js` | A project in a list: its own first letters (`fontlab/engine/projectFace.js`, a small path kept with the project's record when it is saved), how far it has come, when it was worked on |
| `components/Sidebar.jsx` | Side panel with Font, Glyph and Export tabs, resize handle, tool buttons, and portal slots |
| `components/GlyphCard.jsx` | One memoised glyph preview: selection, drag to move, clipping marks |
| `components/BlockSection.jsx` | A (possibly partial) Unicode block of cards with block actions |
| `components/GlyphInspector.jsx` | Details, metrics preview with points, copy as SVG, PNG, data URI or React component, single download |
| `components/ExportDialogs.jsx` | `SubsetDialog` and `SpriteDialog` |
| `components/UIComponents.jsx` | `Button`, `Segmented`, `SliderControl`, `Section`, modals, `ShortcutsModal`, focus trapping |
| `ToastRoom.jsx`, `toasts.js`, `toastPlace.js` | Messages: kept off the buttons of a dialog; `toasts.js` tells other parts which ones stand (only `ToastRoom` may ask react-hot-toast for them) |
| `components/ErrorBoundary.jsx`, `ViewErrorBoundary.jsx` | App-level and per-view error fallbacks |
| `components/lazyPart.js`, `PartBoundary.jsx`, `utils/partLoad.js` | Parts fetched when they are first shown: tried three times, and what is said when one doesn't come stands in its place only |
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
| `utils/nav.js` | The places in the main menu, which views belong to each, and links to the guides |
| other `utils/` | `viewer` (small rules of the glyph viewer: undo steps, keys on other layouts, overlay, closing a font), `codepoints` (PUA, main code point), `testerFaces`, `sidebarWidth`, `favicon` |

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
Their outlines come from `utils/glyfOutlines.js` (glyf, gvar and avar read from the file, checked against
HarfBuzz), because opentype.js interpolates many glyphs wrongly. The same file gives the shift by left side
bearing − xMin that browsers apply to TrueType outlines. A glyph whose outline can't be read is marked
`damaged`.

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
Unicode data arrives are queued. A font that is open already is known by its name, size and source format (per
face for collections); when the bytes differ, the new version takes the place of the open one (`replaceFont`). Parsing goes on a few milliseconds at a time; damaged files get a readable toast.

### Persistence

| What | Where | Module |
|---|---|---|
| Open fonts (raw sfnt bytes) | IndexedDB `glyphscopex`, store `fonts`, key `fileName|fileSize|sourceFormat`, for a font built in the Studio also `|projectId` | `utils/fontStore.js` |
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
off "Keep fonts" (`rememberFonts`) clears both stores. The per-glyph edits are saved with `mergeFontEdits`:
only what changed in this tab since it last read or wrote (`syncedEditsRef`) goes over what is stored, so two tabs
with the same font don't wipe each other's changes.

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
  (`HISTORY_LIMIT`). Continuous slider input is committed once (`commitSettingChange`) when it ends, and
  settings that are the same as in the last entry (`isStep`) add none. Switching fonts starts a new history.
- Removing glyphs only moves them to the entry's `removed` list. The latest removal is undoable
  with Ctrl/⌘+Z (ahead of older setting changes), from its toast, or via "removed · Restore".

## 4. Routing

`utils/route.js` gives each page its address:

| Page | Web path | Hash (`file://` build) |
|---|---|---|
| Glyphs (default) | `/` | none |
| Overview, Kerning, Specimen | `/overview`, `/kerning`, `/specimen` | `#overview`, `#kerning`, `#specimen` |
| Type Tester | `/typetester` | `#typetester` |
| Compare | `/compare` | `#compare` |
| Studio | `/studio` (`/lab` redirects to it) | `#studio` (`#lab` still accepted) |

- `pageOfLocation(location)` reads the page. Under `file:` only the hash counts, because changing
  the path of a local file would break a reload; on the web both the path and the hash are accepted.
- `addressForPage(location, page)` builds the address and keeps the query string. The items of the
  main menu are links to these addresses, so they open in a new tab too; a plain click stays in the app.
- `App.jsx` sets the first `viewMode` from the location, pushes a history entry when the page
  changes, listens to `popstate` and `hashchange` for Back and Forward, and sets
  `document.title` (from `site/pages.json` for the pages search engines list).
- `vercel.json` leads each address to its own HTML file (§13). Every address has a single path
  segment, because Vite uses `base: './'` so that the same build works from a server and from
  `file://` in Electron.
- `isTesterLocation` and `addressFor` are older Type Tester-only helpers.

## 5. Layout and UI shell

```text
┌ title bar: logo + name · place · search + filters / Overview tabs · clipping · undo · Edit in Studio · theme · downloads ┐
├ AppNav ┬ Sidebar (aside) ──┬ main ─────────────────────────────────────────────┤
│ (panel)│ tab bar · hide ◄  │ font info bar: name, instance, counts, card size  │
│ Fonts  │ tab panel         │ scroll area: start page | grid | tool view        │
│ Glyphs │  (or portal slot) │ pagination · scan progress · floating selection   │
│ Overv. │                   │                                                   │
│ Tester │                   │                                                   │
│ Compare│                   │                                                   │
│ Studio │ resize handle ►   │                                                   │
│ guides │                   │                                                   │
│ keys   │                   │                                                   │
└────────┴───────────────────┴───────────────────────────────────────────────────┘
        + GlyphInspector panel, DownloadSheet, dialogs, Toaster
```

- **Title bar**: spans the window above the rail; its logo sits over the rail, and the name of the
  current place always shows.
- **Main menu** (`AppNav.jsx`): always shown. From `md` up it is a 72 px rail on the left:
  **Panel** first, only while the side panel is hidden and the place has a panel, then **Fonts**
  (a pop-over with the open fonts, `FontList.jsx`: open, pick, add or remove fonts, and keep them
  after closing; the same list in every place), the five places (they scroll on their own in a
  short window), then the guides and shortcuts buttons pinned at the bottom. Below `md` it is a bar
  along the bottom with the five places; `main` gets bottom padding for it.
- **Header**: search with a filter menu (the page title on tool pages, Summary / Kerning /
  Specimen tabs on the Overview pages), the clipping badge while glyphs are cut off,
  undo/redo/reset, *Edit in Studio* (opens the active font there), the theme button (at every
  size, so it never falls off the bottom of a short window), and downloads.
- **Sidebar** (`Sidebar.jsx`): the side panel of the current place; a button beside its tab bar
  hides it, and the main menu's Panel button shows it again. Only places with panel settings have
  it (`hasPanel` in `App.jsx`: Glyphs and Compare with fonts open, and the Type Tester); Overview, the Studio and the start
  page fill the window, and on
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
- **Studio window**: an open project asks for the whole window (`onChrome`), so the title bar steps
  aside, and `F` also hides the menu and panels. The toolbar over its glyph grid (`FontTab.jsx`)
  goes by its own width: caption, order and size move into one button when there is little room.
- **Theming**: `darkMode` toggles the `dark` class and `color-scheme` on `<html>` and swaps the
  favicon (`utils/favicon.js`). `public/theme-init.js` applies the same rule before first paint to
  avoid a flash. All colours are CSS variables in `src/index.css`, mapped in
  `tailwind.config.js`: one ink blue and white; the dark theme is a warm black and a deep green. By purpose: `ink`, `quiet`, `side`,
  `edge`, `line`, `wash`, `paper`, `press` with `onpress` (a filled button and its words); the scales `gray` and `brand` are
  made of the same ink. `mark` (orange) is only for the points and handles of an outline, which are told apart by shape.
  `.on-paper` gives what lies on a ground that is white in both themes (a photo, a card's white canvas) the light colours.
  Words on `bg-brand-600` are `text-onpress`, not `text-white`, so that the sheet alone decides both.
- **Error boundaries**: `ErrorBoundary` wraps the app and offers "Reload" or "Reload without saved
  data" (clears the settings kept in localStorage and the font store; Studio projects stay, and the brushes, parts,
  action sets and scripts made there unless their box is ticked). `ViewErrorBoundary` wraps
  Kerning, Specimen, Compare, the Type Tester and the Studio. Whatever is fetched on demand goes through `lazyPart()` (with `Suspense`), never
  through React's `lazy()`, which keeps a failure until the page is reloaded: a part that doesn't come is tried again by
  itself, once the connection is back, and by "Try again"; the Studio and its open project stay.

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
`Module` object, and waits for the embedded WASM, so no fetch is needed. That happens in a worker
(`utils/woff2Worker.js`, which gets the source from the page), as packing a large font takes a
minute and more; where no worker starts it runs on the page. `watchPacking` feeds the toast with Stop.

### Bundling WebAssembly

`vite.config.js` adds plugins so the app works offline and from `file://`:

- `wasm-base64`: `import x from '…wasm?base64'` inlines a WASM file as a base64 string.
- `harfbuzz-embedded-wasm`: patches harfbuzzjs so it receives the WASM bytes from
  `globalThis.__glyphscopexHarfBuzz` instead of fetching `harfbuzz.wasm`; the build fails loudly
  if the patched line changes upstream. `harfbuzzjs` is excluded from dependency pre-bundling.
- `content-security-policy`: injects a CSP `<meta>` into the built page (self only, with
  `unsafe-eval` and `wasm-unsafe-eval` for the WASM modules, and the site's own `/models/` for the East Asian model fonts,
  which the desktop app does not carry).
- `theme-init`: adds `public/theme-init.js` to the page head.
- `service-worker`: writes `sw.js` from `src/sw-template.js` with every file of the build and those that lie in
  `public/` itself, the guide pages with their pictures, and a cache name from a hash of their names and contents. The worker keeps them
  all on install, answers pages network first and other files from the cache, and drops older caches when it
  takes over. A page that has not come after 2.5 s (a network that takes the request and never answers) or
  can't be had at all is answered from the cache: a guide with its own page, any other address with the app. `src/pwa.js` registers it (built site over https or
  localhost only, never the desktop app's `file://`), says once that the app works offline, offers
  a reload when a new version is waiting, and keeps the browser's install prompt for the install
  button in the top bar. `public/manifest.webmanifest` and the 192/512 icons make it installable.
The large chunks (Unicode names, HarfBuzz, WOFF2) load on demand, so `chunkSizeWarningLimit` is raised.

## 7. Text shaping

- `utils/hb.js` loads HarfBuzz once (failures are not cached), caches a HarfBuzz font per buffer,
  and exposes `layoutLine`, `glyphPathData`, `linePathData`, `fontFeatures`, `shapeToPath` and
  `subsetFont`.
- `layoutLine` applies variation coordinates, feature strings (`liga=0 ss01`), letter spacing
  (between clusters, so conjuncts and marks stay together; writing whose letters join, such as Arabic,
  takes none), word spacing and a BCP 47 language. `spacedPieces` and `spacedMarkup` in `utils/typeTester.js`
  do the same for lines the browser draws and for the text of an SVG.
- `utils/scriptRuns.js` splits text into single-script runs (Common and Inherited characters join
  their neighbours), detects right-to-left paragraphs, and orders runs visually, so mixed text
  such as Latin with Bengali is shaped with the right shaper. Directions are resolved with the
  Unicode bidi algorithm (without embeddings and isolates).
- `utils/ligatures.js` walks GSUB (including lookups nested in contextual lookups) to find the
  input sequence and feature for each unencoded glyph; the grid labels these glyphs as
  Ligature, Variant, Alternate or "Part of", and search by text also finds them.
- `utils/kerning.js` reads pair adjustment lookups (type 2, formats 1 and 2, extension lookups)
  directly from the GPOS binary, since opentype.js does not expose class kerning, and stops at one
  million pairs. As in browsers, scripts that GPOS doesn't kern go by the legacy `kern` table
  (`kernAsGpos` in `engine/layoutMerge.js` puts its pairs into GPOS for them).

## 8. Clipping scan

**Detection.** Whenever the font, the glyph list or a geometry-related setting changes
(`geometryKey`), a debounced scan (400 ms) checks every glyph with `isGlyphClipping`. It works
analytically: `glyphOverflow` transforms the glyph's bounding box (move, positioning, rotation,
flips, stroke reach) and reports overflow per side; more than 1.5 px counts as clipped. Large
fonts are scanned a few milliseconds at a time, from 2,000 glyphs on with a progress indicator, and a newer scan cancels an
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
- Settings: `TESTER_DEFAULTS`, validated by `cleanTesterPrefs`, saved after a 400 ms pause. While nothing has
  been typed, a font that can't write the usual text starts with a sample of its own script
  (`ownSample` in `utils/specimen.js`; Compare does the same when neither font can).

### Compare (`CompareStudio.jsx`, `utils/compare.js`)

- Fonts A and B (each at its own instance; optionally every open font for text and reports).
- Modes: Summary, Text (side by side, stacked or overlay; sizes matched by em, x-height or cap
  height), Glyphs (overlay or side by side; filters such as only in A/B, different), Coverage
  (by Unicode block) and Metrics (vertical metrics to scale). Pure helpers in `compare.js`
  compute the sets, metrics, width differences, coverage and the CSV/JSON reports.
- Downloads: text as SVG or PNG, a glyph as SVG, report CSV/JSON, and "only in" character lists.
- Settings: `COMPARE_DEFAULTS`, validated by `cleanComparePrefs`, saved on every change.

Separately, the glyph grid can overlay a second open font on each card (`compareFontIndex`,
matched by code point or glyph name) using the font-wide overlay colour and opacity.

## 10. Studio

The Studio (`src/studio/`, with the engine in `src/fontlab/engine/`) changes the font itself. It does not use opentype.js to write fonts:
`fontlab/engine/` reads and writes the sfnt tables it needs and passes every other table through.

- **Projects**: opening a font makes a project (`engine/project.js`): glyphs with contours or
  components, metrics, names, raw tables and, for variable fonts, per-glyph `gvar` data. Glyph IDs
  never change while editing (removed glyphs are cleared and dropped by hb-subset on export), so
  the layout tables stay valid. Each change is a pure function in `engine/edits.js` that returns a
  new project; `useProjectDoc` keeps the past and future projects for undo and redo, saves the
  project to IndexedDB (`fontlab/projectStore.js`) a moment after each change, and keeps the open
  project in memory when you leave the Studio so it is there when you come back. The last
  twenty steps are kept beside the saved project (`studio/keptSteps.js`: only what each one changed), so
  Undo works after a reload too, also for glyphs that were deleted (their drawings are in the step) and for glyphs that were added.
- **Output**: `compileProject` writes TrueType outlines (CFF fonts are converted with cu2qu), new
  `glyf`/`loca`/`hmtx`/`maxp`/`name`/`OS/2`/`post`, and `gvar` when glyphs vary. Projects saved on
  the device, and `.gsx` files, keep in a private `GSXr` table (`encodeSaved` in `engine/source.js`) what a font file has no
  place for: their own joining rules, which a normal build bakes into GSUB and GPOS, the source data, and every
  outline as it was drawn (cubic curves, smooth points), beside its TrueType form. So the project of a font drawn here is larger
  than the font (Kolmi: 1.0 MB for 0.2), and each master, and a design or a headline style on the whole font, adds its outlines
  once more (there about 2 to 3 MB). What is taken out of the project leaves the file.
- **Backup** (`studio/backup.js`, `utils/zipParts.js`): *Back up all* on the first page puts every project in one ZIP of `.gsx` files,
  straight from the records of the device (nothing is opened or built), one at a time; the ZIP is written and read in Blobs. A ZIP with
  `.gsx` files in it that is opened comes back as projects of their own: none is written over, and one that is there just the same is
  passed over. One that is damaged or was cut off is read by the head of each file in it (`rescue` in `zipEntries`): what is whole comes back, and `torn` says there may have been more.
  `fontlab/keepStorage.js` asks the browser to keep the storage: at the first save of a change, and with every backup
  (the desktop app keeps it anyway: Electron counts all storage as durable, so `main.js` can go on refusing that permission).
- **Versions of the font** (`studio/FontVersions.jsx`, `fontlab/versionStore.js`, `engine/fontVersions.js`): the whole font kept under a name in a database of
  its own (`glyphscopex-versions`), at most 40 for a project; `compareFonts` says which glyphs and what else is different, a piece at a time. Going back is
  one step, and what the font was is kept as a version first (`studio/versionTools.js`); where there is no room for that, Undo alone has it, and this is said. They travel in the `.gsx` file (`versions`, at its end; `gsxFile.js` reads them a slice at a time, as they can be longer than a text may be) and in the backup, and go with the project when it is deleted.
- **Changed since the last export** (`engine/sinceExport.js`, `studio/SinceExport.jsx`, `studio/exportWords.js`): after a download for the web, as TTF, OTF, WOFF2 or
  UFO, and of a family, `design.exported` holds a print of every letter that went in the file and of the font's other parts (`fontParts` in `fontVersions.js`), without any drawing. It is
  no undo step, stays when an older state is put back (`keepExportNote`) and is left behind by a style or master that becomes a project of its own (`openMade`). The words stand in the
  Export window and under File, and can go on top of the font log.
- **Share** (`utils/shareFile.js`, `components/shareOut.jsx`): where the browser hands files to other apps (`navigator.canShare`, not in the desktop app), the Export window, the Poster
  page and File have *Share* beside the download. A file that took long to build asks for one more press; a kind the browser refuses is downloaded and not offered again on that device.
- **Checks for Google Fonts** (`engine/googleChecks.js`, `fontlab/GoogleChecks.jsx`): a list of its own under the problems, off until switched on (kept on the device). The rules are those of the published guide and of the open checks (fontspector), and no others. Each check reads only the
  font, gives an issue as `checkProject` does (`IssueCard.jsx` draws both) and has a fix where one of the edits does it. *Report* writes all that Problems tells into one HTML page (`fontlab/checkReport.js`).
- **UFO as a folder** (`studio/folderSync.js`, `studio/useUfoFolder.jsx`, `utils/folderWriter.js`; `ufoFiles` in `labExport.js`): the UFO, or all masters with their `.designspace`, in a folder of
  the person's own, for Git. `glyphscopex-files.json` in the folder lists what was written with a print of each file: only what differs is written, and only a listed file that is still as it was
  written is changed or taken away without a question. What stands in the way and is not listed stops it before anything is written. A path listed with other capitals is taken as the same file (it is, on Windows and a Mac). The JSON in `lib.plist` has a line for each letter, so that a diff reads.
- **Ready scripts and sets of steps** (`studio/readyScripts.js`): ten scripts and five sets of actions, first in the lists of the Script and the Actions windows. `tests/ready-scripts.test.js` runs each on Kolmi.
- **Save to a file** (`studio/ownFile.js`, `studio/useOwnFile.jsx`, `utils/fileWriter.js`): in browsers with the File System Access API the project is saved into one `.gsx` of the
  person's own, the same each time (Ctrl+S). `fileWriter.js` is the only place that touches the disk, with six calls that another writer can take over (`setFileWriter`). A write is all or nothing, a
  file that something else changed since is asked about, and the browser's store stays the main place. `studio/lastWritten.js` holds what this tab knows of the file (and of the UFO folder), so a tab that is behind asks too. A save pressed while one runs is done after it. `fontlab/placeStore.js` keeps the hold on the file, so it is found again after a reload.
- **Window** (`studio/`): `Studio.jsx` holds the window before the canvas (`StudioHome`: a bar at its side with every way to a font, and one page for the place chosen: your fonts,
  open a file, learn, back up, or a builder) and the new font page (`NewFontWizard`, `engine/newFont.js`); `StudioEditor.jsx` is the editor window: menus and the
  palette from one command list (`commands.js`), the work areas, the inspector and the status bar. The problems
  (`fontlab/CheckMode.jsx`) open under whatever is in front, or over the panel at its right. Masters are drawn through `masterAsProject` and written
  back with `setMasterGlyph`. The builders `MergeBuilder` (`engine/merge.js`, `engine/layoutMerge.js`), `VariableBuilder`
  (`engine/variable.js`) and `BatchBuilder` are pages of the start of the Studio and make new projects or files. The interface is
  English only; `useT` (`fontlab/i18n.js`) just fills `{name}` places in a string. The rest of the app opens the Studio through a request
  (`labRequest` in `App.jsx`): a font and glyphs to edit, or a builder page.
- **Work areas** (`areas.js`, `AreaShell.jsx`): the title row switches between Draw, which holds the letters, and five areas for
  the font as a whole: Space (`KerningTab.jsx`), Forms (`FormsTab.jsx`, `ConjunctTab.jsx`, `FeaturesTab.jsx`), Design (`DesignTab.jsx`),
  Styles (`StylesTab.jsx`) and Info (`InfoTab.jsx`). An area shows one page, with the list of its parts at the left; on a phone a
  button opens the sheet of all pages, and the parts are in a select. What an area lists depends on the font (`partsOf`: no Headline
  without one, no Axes in a static font). A page is still a record in the window's state (`{ id, type, page }`), beside the tabs of Draw
  but never in their row, so it opens as it was left; `settleAreas` keeps the tab to come back to (`lastDraw`) and the page each area
  was left on (`lastIn`), and `movedPage` leads old places to where a page stands now.
- **Tabs of Draw** (`glyphTabs.js`): Progress, Font, and the text tabs where letters are drawn in a line (`TextTab.jsx`, `drawTools.js`),
  up to eight letters each in a tab of its own. They are written down for each project on the device.
- **Steps back and forward** (`trail.js`): the places visited in the Studio (project, tab or area, page,
  group of the font table, glyph) are kept beside the browser's history, so the buttons, Alt+arrows
  and the browser's Back all go one step. `useBackCloses` lets a dialog or a wizard step close on
  Back; `KeptScroll.jsx` and the font table remember how far they were scrolled.
- **Forms page** (`FormsTab.jsx`): `scriptTools.js` says which tools a script gets
  (`pagesFor`). `engine/families.js` builds letters from a shared shape and marks as components and
  keeps the recipe in `meta.built` (its table of Arabic bodies and dots follows the joining groups of Unicode's ArabicShaping.txt);
  `followBuilt` lays them out again after every change. What a letter
  has of its own is kept in the recipe too (marks moved, side bearings set by hand, in a style made from the
  font the places the marks have there) and given back by `putBuilt`.
  A letter from a recipe (`engine/recipes.js`) is laid out once, in each master by the drawings there; one that takes the
  place of a drawing takes it in every master.
  What a tool begins from other glyphs (joining and cluster forms, ligatures, vertical forms) is laid out in each master by the widths
  there (`laidInMasters`).
  `startForms` and `joinedLigature` are in `engine/joining.js`, characters from parts in
  `engine/compose.js`.
- **Editor layout**: `StudioToolbar.jsx` (tools from `tools.js`, grouped), `FontMapPanel.jsx`,
  `PreviewPanel.jsx`, `ElementsPanel.jsx` (masters and shapes) and `CanvasWidgets.jsx` (what floats
  over the canvas in `TextTab.jsx`: glyph and side bearings, small preview, variations, sources of
  a conjunct, the start card of an empty glyph, the right-click menu).
- **New font** (`NewFontWizard.jsx`, its state in `useNewFont.js`): three columns, on a small screen three steps. `ScriptColumn.jsx` lists the scripts (`scriptList.js`: each one
  entry with its usual set; `findScripts` finds them by name or by a language). `StyleColumn.jsx` shows the presets of a script many languages write (`PRESETS` in `typePictures.js`; ticks,
  joined with one another, the basic set always in; `presetsOf`, `toggleAll`, `toggleSets`, `withBasics`), `MoreLetters.jsx` under them (the presets that do not fit in the row, languages, Unicode blocks, an alphabet of one's own, whose letters without a code become glyphs: `noCode.js`, `engine/sequenceLetters.js`), the sizes of a
  large set (`stepSets.js`), and every style with a word in it (`typeWords.js`, `data/typeCards`). `SetUpColumn.jsx` has the name and what to begin from; what is settled already opens in its place (`NewFontPages.jsx`).
  Sets made of several languages are `bengali`, `ethiopic`, `reach:…` and `every:<script>` in `targetSet` (`glyphSets.js`).
- **What draws each style** (`src/data/styleKits.js`): for every type of `fontTypes.json` the steps one takes on the canvas: a brush with its size, a tool, or a design as a finish. Data only: `engine/styleKits.js`
  makes the brushes of it (`kitOf`, `kitBrush`), `kitHand.js` knows which is in hand for the script of the letter that is open (kept for each font and script; a brush chosen by hand stays; `kitUnits` makes a pen as wide as
  the pale letter's stems, by `data/modelHeights.json`; `kitSize` wider for capitals), `kitNow.js` what pressing a step does, `StyleKit.jsx` shows the steps: first in the Tool tab, in the bar while that is folded, first in the sheet of
  brushes. `tests/style-kits.test.js` measures each kit against the letters of its model. A brush sets serifs itself (`serif`: `engine/serifEnds.js`), has an edge as ink leaves it (`worn`: `engine/inkEdge.js`, also in
  the design Worn print), or fills the curve it is given (`filled`).
- **The look** (`frontUi.js` for the pages before the canvas; the colours: §5, Theming): white and one colour, the ink, and what is lighter of it; the dark theme is a warm black and a deep green.
- **Stems** (`engine/stems.js`): `stemAt` finds the stroke under a point (the shorter of the two
  crossings), `moveEdges` moves its edges with their handles, `commonStems` lists the widths the font
  uses (for the Stem tool and for rectangles that snap to them) and `thicknessMap` measures the
  thickness all along the outline for the colour view.
- **The grid** (`onGrid`, `gridCellOf`, `gridShown` in `engine/viewAids.js`; settings `gridSnap`, `gridCell` in `engine/aids.js`): one grid is shown and snapped to.
  `toGrid` in `TextTab.jsx` comes last: a ruler, a slanted guide, then lines, guides and points near by (`snapTo`) catch a place first, each way for itself, and Ctrl in a drag lets go of all of them.
  Points, handles of the pen, shapes, sizing handles and anchors go by it. It holds only while it is shown (`gridHolds`). Its switch and the size of a cell are under *Grid* in what the canvas shows (`ViewList.jsx`, by `GridHold`).
- **Drawing aids** (`engine/aids.js`, on the screen `AidsPanel.jsx` and `CanvasAids.jsx`): `lineFor` says which line a
  stroke is painted along; the first that answers wins: a ruler (`rulers.js`), a straight line asked for, a
  tidy shape (`assist.js`), the hand's own. A tidy stroke is two undo steps, the hand's line and then `swapDrawn`.
  `mirror.js` gives a stroke its other sides. The switches are kept with the view of the device, rulers in
  `design.settings.rulers`, the axis of a mirror in `meta.mirror`, a person's own rulers on the device.
- **Touch** (`engine/touchGuard.js`): a finger that is down for less than 180 ms, or joined by a second one,
  leaves no mark; the side of a hand is passed over. The Pen draws the same three ways with any pointer:
  Easy curve and Straight lines (`easyPenTool.js`, the curve in `engine/easyPen.js`) and Handles (`engine/penTool.js`).
- **Spacing with one key** (`engine/autoSides.js`): `autoSides` spaces glyphs against a straight
  letter of their own script, `autoPair` kerns one pair to the same aim as kerning the whole font.
- **What a new font shows** (`glyphSets.js`): `letterOrder` puts the main script's letters first in
  every grid, `needsDrawing` says which glyphs still wait for a drawing, and `checkProject(p, {
  madeHere })` counts those as progress, not as a problem, in a font made here. A new font opens on
  Progress; `useCharName.js` gives a letter's everyday name.
- **Styles** (`StylesTab.jsx`, `engine/family.js`): Bold, Italic and the other weights of a static
  font. `planStyle` measures the font's stems and works out one change for every glyph: `dx` on
  upright strokes, less (`dy`) on level ones, a vertical scale that keeps the headline or capitals
  at their height, and a lean about a common line. Because all glyphs share it, Bangla headlines
  stay joined, parts keep their places and anchors (`p.anchors` and those in an opened font's GPOS)
  move along. A glyph whose counter would close changes less (`eased`). `makeStyle` works in short
  stretches, and with `gids` for previews. A saved project of the same family and style is used in
  place of a made one when `buildFamilyZip` packs the family.
- **Hinting choices** (`hinting.js`, `HintingField.jsx`): keep, automatic (`autohint`), smooth only
  (`smoothOnly`: a `gasp` and `prep`, no glyph programs) or none. An .otf has automatic (PostScript hints) or none.
- **Help and what comes next**: each tool carries its own help (`how` in `tools.js`, shown by
  `HelpPanel.jsx`); `drawingOrder.js` puts letters in small groups for Progress and the Next button;
  `ghost.js` sizes the pale letter behind an empty glyph; `PairView.jsx` shows a kerning pair large.
- **Headline styles** (`engine/headStyle.js`, the Design page): `g.contours` is what a glyph shows, `meta.headed.base` (and
  `meta.headed.masters[name].base`) the drawing its style was made from. `drawnOf(p)` is the font as drawn, in every master;
  what is made from letters is made from that, and `dress` puts the styles on again. `followAll` first carries a change of a shown
  outline to its drawing (`followHeadline`). A tool for the whole font runs inside `toolOnDrawings`. What is worked out from an
  outline (its lines, stems, thickened parts, the places of marks) is remembered by the outline itself in a `WeakMap`, so an
  edit works again only on what hangs on the changed letter: contours are never changed in place, always made anew. A style
  for the whole font is put on a few glyphs at a time (`headlineMaker`, then `placesAhead` for their marks).
- **Designs** (`engine/designs.js`, the Design page): a look for the whole font is a function of the drawings. `meta.designed.base` is
  the drawing, `design.settings.designs` says which designs are on; `withDesigns` makes every letter again from its drawing. Letters
  built from others follow (`partsPlaced`: how far their parts went is noted in `meta.designed.parts`; `followParts`: made plain
  outlines they keep the drawing under their designs), a copy of a letter takes the letter's note, what is done to the drawings themselves
  (a headline laid by the Studio; letters made larger or put on their lines, `studio/beneathDesigns.js`; the actions that reshape letters, `runInMasters`; Transform, `editShown` with `beneath`; `font.transform` and `font.action` of a script, `engine/reshape.js`; joins bent to meet or to step down) runs inside `underDesigns`, where a letter drawn on since stays as it is shown, and a letter drawn in layers shows one layer where they no longer fit, with its layers kept in the note
  (`engine/layersKept.js`, for headline styles too). A design that hollows a letter or puts something beside it (Hollow, Line inside,
  Shadow) goes on last: a headline style and a conjunct are made without it and get it at the end (`engine/lateDesigns.js`, which also
  keeps what designs made of an outline, so that the same is not made twice).
  New font says which of the chosen languages have such letters and makes them where that is ticked (`ownWays` in `scriptList.js`); on the Designs page `waysHere.js` ticks those of the font's languages.
  Letters that one language writes its own way are made by the designs with `how: 'make'` from `engine/localForms.js` (Turkish i, Polish accents,
  the figures of Urdu and Sindhi…), only when asked for, each with its `locl` rule; `withLocal` in `rules.js` lets every other rule of the letter act on
  that form too, and it is kerned as its letter.
  A design draws each master by itself, so its points are others there: `designedThere` takes the main master's outline to the
  other one, near enough to what the design made there to be the same to the eye (`engine/designThere.js`). A letter where that
  cannot be stops varying: `studio/stopsVarying.js` finds those in the worker, and the Designs page
  and the Headline page say so before a design or a style is put on (`studio/StopsNote.jsx`).
- **Conjuncts from letters** (`engine/conjunctBuilder.js`, `ConjunctTab.jsx`): `meta.conjunct` keeps
  the text, the preset and each part's place, size, turn, flip and cut. The letters are taken as the font has them, without a layer that is
  cut out or left out (`inkChanged` in `engine/layerOps.js` tells when that changed). `buildConjunct` makes the
  contours from it; `followConjuncts` runs inside `apply` and makes a conjunct again when a glyph it
  uses changed, unless the conjunct was drawn by hand (`live: false`). The main master is built from its
  own letters alone; every other master works out its numbers from its letters and takes the main outline
  there point by point (`engine/carry.js`), so it always fits and a change in one master never touches
  another. `conjunct.masters[name]` keeps what was set by hand in one master, `conjunct.slant` how its letters
  lean. A master or a style made a font of its own (`masterFont`, `makeStyle`) goes on following from where it stands.
- **Spacing links** (`engine/metricsExpr.js`): worked out in each master by the sides the letters have there. A side or a width
  given by hand takes its own link off, and the other one that would put it back (`setSideValue`, `typedSides` in `studio/sideLinks.js`).
- **Pictures of letters** (`PicturesDialog.jsx`, `engine/pictureFit.js`, `inkMask` in
  `engine/imageTrace.js`): a threshold that follows the light on the paper, ruled lines and shadows
  dropped, then the ink scaled to where that letter sits (`letterSpan`; `pageScale` for a page).
- **Conjuncts, ligatures and SVG sets** (`engine/ligature.js`): typed sequences become a glyph
  (started from its letters) and a rule whose feature is worked out from the letters (akhn, rphf,
  blwf, pstf, half, pres or liga); SVG file names are read as code points, sequences or glyph
  names, so a folder of drawings lands in the right glyphs in one step.
  When the font is written, `asShaped` (`engine/rules.js`) puts the letters of a rule in the order a shaper has them by then:
  a vowel sign before its letter, a two-part one in two pieces (`engine/signOrder.js`), forms below in place of virama + letter.
- **Letters as SVG** (`studio/letterSvg.js`): *Copy as SVG* and *Download as SVG* for the open letter or the chosen ones, as they are seen: `forFontAt` for layers and designs, `colorDrawing`
  for colours and gradients, the frame from `exactBounds`. Several are one picture on the clipboard and a ZIP as a download.
- **Drawings from other programs** (`engine/svgImport.js`, `engine/pdfRead.js`): the shapes of an SVG or a PDF page go through
  `paintedOutline` (`engine/painted.js`), which gives what they show: shapes of one colour are one, a shape of another colour in
  one is a hole, and the paper's colour takes ink away. PathKit joins them only where they lie across one another.
- **For old programs (ANSI)** (a choice in Export; `studio/AnsiExport.jsx`, `fontlab/ansiExport.js`, `engine/ansiTable.js`, `engine/ansi.js`): a TTF of 256 places
  by a code table (CSV, TSV, or pasted) that the person brings; none is shipped, and the example to download is plain Latin. `readAnsiTable` tells every line it can't use.
  Each entry is set with HarfBuzz in the font as it would be downloaded (`ansiSource`; a variable one pinned to a style): a conjunct is the font's own glyph, or its pieces
  put together; a sign, or a letter with the joining sign, is tried beside the letters of its script (`besideLetters`), and what most of them leave is taken, at the
  middle one of its places, so a sign without width hangs on the letter typed before it. The file's map is Unicode (3,1) at the characters of Windows' page 1252, with
  Mac Roman (1,0) beside it (`writeAnsiCmap`), not a symbol map: text typed already stays text, and programs that ask for a western font find it. OS/2 names page 1252 only,
  the names are for (3,1) and (1,0), and GSUB, GPOS and GDEF are left out. The project is only read; table and name are remembered in this browser (`gsx-ansi-<id>`).
- **To try in apps** (`fontlab/tryPack.js`, a choice in Export): a ZIP with the TTF, a sample in the font's scripts (text and `.docx`) and a page that shows
  how it should look, with a checklist. Clusters go in only when HarfBuzz joins them in the very file that goes out.
- **Many fonts at once** (`BatchBuilder`, `engine/batch.js`): `applyBatch` runs the chosen
  changes on each project (the recommended fixes of `checkProject`, shared line spacing from `familyExtent`,
  `renameFamily` with each font's own style, name records, fsType); overlaps, hinting and the
  formats are applied while each file is built, and the files go out in one ZIP.
- **Feature code** (`engine/fea.js` writes, `engine/feaRead.js` reads, `engine/feaNames.js` has the names both go by):
  reading groups the statements into lookups as font compilers do (by kind and lookup flag, script and language), then settles each
  one: what the project's rules, kerning and marks can hold becomes those, and any other lookup stays as written (so do
  two lookups of one feature that work on each other: as rules they would share one table) in
  `design.lookups` (`engine/codeLookups.js`; the data is described at its top, `engine/compileLookups.js` makes the tables): lookups called from rules in context, contextual
  and single positions, value records, joins, marks with flags of their own, positions for one language, reverse rules. `rules.js` builds both in the order of the code (`inCodeOrder`), and
  `withoutPositions` leaves the positions to a master's own table. Renaming, scaling, saving, UFO and deleted glyphs go through `codeLookups.js`.
  Each block of a feature counts by itself, a named lookup starts with no flag, and statements of one kind that follow each other are one lookup,
  in which the first that fits a place acts alone (`actApart` tells when a lookup for each rule does the same).
  Wider than other compilers on purpose: a feature reaches every script of the font, named by a `languagesystem` or not, and plain
  pairs look past marks, which the written code says with `lookupflag IgnoreMarks`. A pair of classes that an earlier one hides is named (`pairsShadowed`).
  `include` is put in when the files are opened together (`joinFiles`, `joinIncludes`). `tests/fea-lookups.test.js` holds what HarfBuzz makes of
  the same code compiled by fontTools, in Latin, Bengali and Arabic script.
- **Kerning of three glyphs** (`engine/contextKern.js`; on the Kerning page `ContextKern.jsx`, `kernThree.js`): the room two letters need
  when a sign stands between them, on top of their pairs, in `design.kernIn` as `'left|between|right': [before, after]` by glyph or group name.
  `contextLookups` makes it into lookups of code (`kern_context_1` …, behind the kerning), so building, feature code and UFO have one way for both:
  what builds or writes takes `lookupsOf(p)` or `asCode(p)`, never `design.lookups` alone. `takeContexts` knows such lookups again in code that is read, and only
  those that would come out the same. A mark between has no room of its own: all of it is between the letters. `kernFlags.js` tells marks.
- **UFO** (`engine/ufo.js`): `projectToUfo` writes UFO 3 (fontinfo, .glif files with anchors
  from the font's mark attachment and the project's groups, kerning.plist from `readKerning` and
  kern rules, features.fea with GSUB lookup types 1–4 and chained format 3 written as named
  lookups per script and language, lib.plist with the glyph order). Contours are reversed both
  ways, since a UFO runs the PostScript direction; names feature code can't use are renamed
  first. The font's GSUB, GPOS, GDEF and kern go under data/ with a hash of features.fea and the
  rules and anchors in lib.plist, so an untouched UFO comes back without loss. A letter with
  layers cut out or left out goes out as the font has it, with its layers in lib.plist; one that
  another app changed comes back as one layer. A conjunct redrawn there comes back as a drawing of
  its own, no longer built from its letters. `ufoToProject`
  builds a project from `createFont` and the glyphs; for a UFO from elsewhere, kerning (with
  groups), `top`/`_top` anchors and plain `sub … by …;` rules become the project's own.
- **Hinting** (`engine/autohint.js`): vertical-only hinting written as TrueType bytecode. Zones
  (baseline, descender, x-height, cap height, ascender, Bangla headline) are measured from the
  font's letters into the cvt table; each glyph gets SVTCA[y], MIAP (rounded) for points on a
  zone, MIRP (minimum distance) for the other side of a horizontal stroke with the measured
  stroke as cvt, then IUP[y]. Overshoots use the flat zone, so the cut-in snaps them only at
  small sizes. prep sets drop-out control, gasp asks for smoothing. Static fonts only: the heights and the stroke in cvt, and the points that lie on a zone, are
  those of one master; without a cvar they would pull the letters of another to the wrong pixel. Rounding each point's own height instead
  (no cvt) holds in every master, but then nothing brings the overshoot of round letters down to the flat ones, and O stands a pixel over H at
  some sizes. So a variable font has `smoothOnly` or none: its prep and gasp move no point, and glyf and gvar stay byte for byte.
- **PostScript hints** (`engine/cffHints.js`, asked for with `hinting: 'auto'` in an .otf): the CFF table opentype.js wrote is read and written again
  with the same drawing: the zones of `findZones` as BlueValues and OtherBlues, StdHW and StdVW as measured, and in each letter its level
  strokes as hstem. A stroke counts only when both ends of the ink on one line are a flat edge or the turn of a curve; strokes over
  each other are left out, so no hintmask is needed. Heights only.
- **Small sizes in pixels** (`engine/ttInterp.js`, `engine/raster.js`, `engine/pixelLine.js`; the Proof page's `PixelPage.jsx`): the font is built as it
  would be downloaded, its instructions are run and the outlines turned into greys by exact areas, 9 to 24 px, with hints and without.
  The interpreter rounds as FreeType's version 40 does (only heights are fitted; widths stay as drawn); instructions at fault leave the glyph unhinted.
  `tests/fixtures/pixels.json` holds what FreeType draws of two small fonts.
- **Legibility** (`LegibilityPage.jsx`, `lookAlikes.js`): the proof line blurred, small and pale, and the letters of the script that are
  surely taken for each other, side by side. `greyFor` turns a contrast ratio into a grey.
- **Outline operations** (`engine/pathops.js`): Skia PathKit (WebAssembly, its source and WASM
  in a lazy chunk) for union, difference, intersection and simplify under the non-zero rule.
  Results are rounded to units, slivers from rounding dropped, and directions set for TrueType.
  An outline overlaps when simplify changes its contours. Refused for variable fonts.
- **Every script** (`engine/scripts.js`, with the rarer ones in `engine/moreScripts.js`): a table of
  166 scripts by ISO 15924 id with their
  OpenType tags, direction, shaping model (simple, arabic, hebrew, indic, use, thai, hangul, cjk,
  mongolian), virama, vowel and consonant ranges, default proportions, a sample and the letters
  spacing is measured against. `scriptOf(cp)` reads a character's script from the JS regex
  property `\p{Script=…}` (no data file), `scriptOfName` from a glyph name; `mainScriptOf(p)` is
  the first chosen script that isn't Latin. Languages come from `data/languages.json`, the CLDR
  exemplar characters of 296 languages with their names (`tools/build-languages.mjs`), and 197 more that its
  package leaves out, each with its source in `tools/languages-more.json` (`tools/gather-languages.mjs`), read by
  `studio/glyphSets.js` as target sets (`lang:xx`, `lang+:xx` with auxiliary letters,
  `script:Xxxx`) and for the coverage report (`languageCoverage`).
- **Joining scripts** (`engine/joining.js`): joining types (D, R, U) of Arabic, Syriac, N'Ko,
  Mandaic, Mongolian and Adlam; `makeJoiningForms` adds `.init/.medi/.fina` copies with their rules,
  and `testJoining` checks each letter in each position with HarfBuzz. A form that is still a copy, and a ligature still made of its
  letters side by side, take new widths from their letters in every master (`followJoined`).
- **Half and below forms** (`makeClusterForms` in `engine/conjuncts.js`): `CLUSTER_FORM` says how a
  script writes consonant + virama + consonant without a conjunct glyph (half form, below form, or
  a visible virama for Tamil); one call makes the forms of every consonant (and the reph and the
  ra below for half-form scripts), so every pair shapes.
- **Which conjunct first** (`engine/conjunctOrder.js`, the Conjuncts page): `src/data/conjunctCounts.json` holds how often each conjunct stands in
  running text, counted by `tools/count-conjuncts.py` from pieces of Wikimedia's dumps; source, date and licence stand in the file and on the page.
  `conjunctToDraw` takes off the reph, ra-phala and ya-phala, which are drawn once; the list goes by what is left. How far the font has come is what
  HarfBuzz joins of the counted conjuncts, by how often each stands there. A script without counts keeps its list as it was.
- **East Asia**: `engine/hangul.js` builds Hangul syllables from jamo as components (layout by the
  vowel's shape and whether there is a final); `engine/vertical.js` writes vhea and vmtx (in
  `compileProject` for East Asian fonts) and makes vertical forms with `vert` rules.
  `layoutColumn` in `utils/hb.js` shapes a column top to bottom for the vertical column of the
  text tab (`VerticalColumn.jsx`). Kerning down the line (`VerticalKerning.jsx` on the same page as the vertical forms) is one lookup of
  code for `vkrn` in `design.lookups`. The bundled HarfBuzz is built without vertical metrics and advances: `uprightOf` in `hb.js` reads
  the heights from vmtx and has it hand back vertical values as widths.
- **Colour** (`engine/color.js`): palettes in `design.palettes`, layers in `glyph.meta.colorLayers`
  (glyph names, back to front, palette index or -1 for the text colour). `compileProject` writes
  COLR v0 and CPAL from them (COLR v1 when a layer has a gradient, `colorGradients.js`); `openProject` turns a font's COLR v0/CPAL back into layers
  (`adoptColorTables`), and a COLR of another version stays raw. UFOs carry them in ufo2ft's lib keys.
- **Masters as sources** (`engine/designspace.js`, `buildDesignspaceZip`): every master as a UFO and a `.designspace` with axes, maps, sources and
  instances, in one ZIP; adjustment masters are layers of the main UFO. `engine/glyphsFile.js` reads it back with the same drawings, kerning and axes.
- **Sources** (`engine/glyphsFile.js`): an OpenStep plist reader, `.glyphs`/`.glyphspackage` and
  `.designspace` to a project through `partsToProject` (shared with the UFO reader in `ufo.js`);
  the other masters go to `masters.js`, kerning to the source's groups and kerning.
- **Licence** (`engine/licence.js`, `LicenceChoice` in Info): a choice sets the copyright line, the licence, its address and the embedding value in
  one step; `licenceEntries` puts the text in every ZIP that holds a font, `licencesOf` in one that holds several (many fonts at once), each licence once. The official texts are in `data/licences`, word for word; CC0 is only linked to.
- **Kerning groups** (`engine/kernGroups.js`): `groupAccented` for decomposable letters and
  `groupBySides` for any script, from the ink's distance to each edge at 40 heights.
- **Conjunct test** (`engine/conjuncts.js`, `ConjunctCheck` in the problems, Forms › Shaping test):
  each cluster of any virama script is shaped with HarfBuzz; a visible virama, a dotted circle or
  .notdef marks it broken. The fix makes a
  glyph from the glyphs the font leaves (hasanta left out) and a `pres` rule on those glyphs, so
  it also covers conjuncts the font half joins; a dotted circle gets a rule on the typed letters.
- **Mark positions** (`engine/anchors.js`): anchor groups kept by glyph name in the project
  (and in `GSXr` when saved). Each group becomes a MarkBasePos or MarkMarkPos lookup in
  abvm/blwm/mark or abvm/blwm/mkmk, after the font's own lookups, so it wins for the pairs it
  covers; GDEF gets the marks classed as marks (a new ClassDef appended to the font's GDEF, or a
  GDEF built from the characters when the font has none). The font's own anchors can be read
  back into groups to change them.
  Where an accent goes on a Latin, Greek or Cyrillic letter is worked out in one place,
  `engine/accentSpots.js`, for the letters built from parts (`families.js`, `recipes.js`) and for these groups
  alike; an ogonek, a cedilla and a horn have groups of their own. Which side a mark is on is told there too, for every script;
  a stroke over a letter (o̸) or a ring round it goes in the group of the dagesh, *inside*, and a tie between two letters (t͡s) in none.
  In Bangla the reph, the ra-phala and the chandrabindu after ি have automatic groups of their own
  (`auto.place`, `engine/signSpots.js`), with ী and ৗ carrying the reph after their arch as glyphs of parts.
  Places that follow the outlines are worked out again on the drawings of each master (`placesThere`); one moved by hand is as far from its place in each.
  The same goes for a design: it moves with the letter, and comes back with the drawing (`followMarks`). A layer that is left out of the font counts for no
  place, accent, link or padlock (`inkChanged`). Thai and Lao marks by the right stem are `stem` groups (`stemPoints` in `engine/scriptHelp.js`).
  How far the letters lean is told by `leanOf`: the font's slant, that of a master on a slant axis (`leans`, `masterProjects`) and the design Lean.
- **Glyph editor**: points, pen and shape tools, smooth points, line/curve toggle, transforms of
  the selection, copy and paste across glyphs and fonts, parts from other glyphs (copied or as
  components), a tracing picture and another font's glyph shown behind. Every finished action is
  one undo step.
- **Joining fonts**: the glyphs taken from font B are appended to font A; B's GSUB, GPOS and GDEF
  lookups are moved to the new glyph IDs (and scaled), wrapped in Extension lookups and merged
  feature by feature into A's script and language lists. A script whose letters both fonts have is never taken by
  itself: the page lets the person choose whose letters stay. `StaticsNeeded.jsx` (also on the Variable font page)
  makes a static font from an open variable one.
- **Variable fonts**: `matchMasters` reorders contours and first points where that is all that differs, masters
  are matched glyph by glyph, deltas come from a port of fontTools'
  `VariationModel`, and `fvar`, `STAT` and `gvar` are written (width changes travel in the
  phantom points of `gvar`); statics and
  narrowed ranges are made with hb-subset's instancer.
- **Variation tables** (`engine/varStore.js`, `engine/varLayout.js`): an ItemVariationStore
  writer; HVAR is rebuilt from the gvar phantom points every time a variable project is written
  (so it never goes stale after edits); MVAR holds font-wide metrics that differ between
  masters; avar maps style values to design values. Kerning is read per master by glyph name
  (PairPos 1 and 2 in 'kern', or an old 'kern' table) and added as one more pair lookup
  for each way of looking past marks that the fonts' own lookups have (and for each set of languages that has kerning of its own,
  `layoutLanguages.js`), whose
  values are 0 plus a VariationIndex device (in GDEF 1.3's store); a mark lookup whose anchors
  differ keeps its number and gets format 3 anchors, since contextual lookups may call it.

- **Drawing without waiting**: what a gesture shows is painted by hand on canvases over the scene (`draft.js`,
  `inkDraft.js`, `DraftLayer.jsx`), so nothing of React runs while the pointer moves. When the hand lifts, the outline is
  worked out in a worker that stays (`engine/shapeWorker.js`, its tasks in `shapeJobs.js`), and `lifts.js` lets the results land in
  the order in which they were drawn, also when the next stroke has begun. `still.jsx` keeps the panels as they are during that.
- **Long work in pieces** (`engine/pieces.js`): a generator yields after each letter and the page draws and answers in
  between; the same generator run in one go gives the same result. `useWorked.js` is the hook for a figure on a page, `Held.jsx`
  shows a new page once it is ready, `perFont.js` keeps an answer about a whole font as long as its glyphs are the same,
  `components/nearView.js` fills only the cards near the screen. The aim is that nothing holds the page for more than 50 ms. A generator may also hand
  a job to the worker (it yields `{ ask }` and is given the answer); run all at once it does the job itself.
- **After a change** (`afterChange.js`): the changed letter is on the page at once; conjuncts, headline styles and marks that hang on
  it follow in pieces and belong to the same undo step. `engine/lockedLayers.js` runs there too and gives a locked layer its drawing
  back, whatever changed it, and `engine/equal.js` lets a change that changes nothing be no step.
- **Room and turning**: `viewStart.js` says which panels stand open at first in a window of a size; `TurnControl.jsx` turns the
  canvas (`viewTurn.js`) without touching the drawing.
- **Words beside the drawing**: `engine/foresee.js` says what an aid is about to do, `engine/quietWord.js` names the one thing
  that agrees least with the rest of the font, `canvasWords.js` tells a screen reader what happened on the canvas.
- **Keys** (`keySet.js`, `KeysDialog.jsx`): every shortcut is asked for here, so a changed key shows in menus, tips and help.
  `keyboards.js` and `TypingHelp.jsx` show which key gives which letter on the usual keyboards of a script.
- **Opened Arabic fonts** (`engine/ownForms.js`): joining forms are found by the font's own GSUB, not by their names.
- **A master's table in another order** (`engine/layoutOrder.js`): a master from a font whose glyphs stand in another order has
  its GPOS written again with the project's glyph numbers (`layoutInOrder`), and the sets of marks its lookups name, which are
  kept with it as `layout.sets` and `layout.attach`, are added to GDEF (`marksThere`).
- **Rules in context that not every master has** (`engine/roomLayers.js`): such a master gets a layer in the variable font, a copy
  of its rules with every value 0, which grows to its own there while the default's go to 0. What cannot vary is in
  `report.layout.skipped`; `leftOut.js` puts it in plain words, for the Masters page (also when a master comes from a file:
  `layoutLeftOut`), Export and `VariableBuilder`.
- **Adjustments that vary** (`engine/varAdjust.js`): single and contextual positions and cursive joins differ from master to
  master beside plain kerning and marks. What kerning moves up, down or of a second glyph varies in lookups of its own (`varyingRest`).
  A form that a rule puts in the place of a letter takes the letter's kerning and marks with their variations (`placedAlike`).
  The forms a Nastaliq letter has before certain others are made in every master before the tables are written (`nearInMasters`),
  and the joins changed since a master came go into its own table. A made or thicker-penned master starts from the drawings
  (`plainFont`, `addPenMaster` in `masterTools.js`), never from letters that wear a headline style or a design. Tables that
  can't be read are left out, not carried on (`withoutDamaged`).
- **Fixes of Problems** (`engine/tidyMasters.js`): what adds, drops or turns points is done in every master at once, on the drawing
  under a headline style, and a letter that would stop varying is left as it is. `wrongToTurn` (`engine/outline.js`) names only contours
  that can be turned while the letter shows the same. `engine/layerRuns.js` says which contours are not cut out or left out by a layer.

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
- A second start hands the `.gsx` it was given to the window that is there. Windows opens `.gsx` files with the app (`fileAssociations`; the
  installer sets it, the portable exe and the ZIP don't).

**What the page may ask of the computer** goes through `desktop/preload.js`: `window.desktop` with a few named calls and nothing else.
`desktop/bridge.js` answers them; it takes calls from the app's own page only, checks every argument, and never takes a path from the computer: the page knows a
file by a number that main gave it when the person chose the file in a dialog or opened it by a double click.

| Module | Work |
|---|---|
| `desktop/store.js`, `writer.js` | What is remembered between two starts (`desktop.json` in the app's data folder); files written beside their place and put there when whole, half ones cleared at the next start |
| `desktop/places.js` | The files and folders the person chose, by number |
| `desktop/folders.js` | The UFO as files in a chosen folder: a path inside it is checked again here (no way out, nothing of Git's own, only the kinds of files a UFO has and the app's own list, no JSON of other programs, no link to a file elsewhere) |
| `desktop/backup.js` | The automatic backup: names, the newest ones and the last of each of seven days kept; only files that it wrote and nobody changed are removed, and none while a project can't be read |
| `desktop/trialFonts.js`, `windowsFonts.js`, `fontNames.js` | A font on trial in the other programs: per person, in the font folder and the `Fonts` key of HKCU, by one fixed PowerShell script that gets its data as JSON on stdin. Refused unless every name says "Trial" and no installed font has it. What a crash left is known by its file name. Before the first one since the start main asks in a box of Windows' own (`askTrial` in `bridge.js`): the page alone can put none in. Taking away asks nothing |
| `desktop/installedFonts.js` | The fonts of the computer, read by name; the page asks for one by number |

In the page `src/desktop/desktop.js` says whether the app is there (`desktop()` is null in a browser; `setDesktop` stands in for tests). Beside it:
`trialFont.js` / `TrialFonts.jsx` (Export › Try on this computer), `autoBackup.js` / `BackupPanel.jsx` (first page of the Studio), `installedFonts.js` /
`FontsHere.jsx` (in Chrome and Edge by `queryLocalFonts`), `writers.js` (stands in `fileWriter.js` and `folderWriter.js` for *Save to a file* and the UFO folder; a `.gsx`
opened by a double click is saved back into itself, unless a part of it could not be read: `src/studio/tieToFile.js`, which also tells `lastWritten.js` how the file stands now) and `DesktopHint.jsx`, the line that leads
from a browser to the app. `release.js` holds the version that can do all this (`DESKTOP_SINCE`): the hints show once `version` in `package.json` is
that or later, so raising it for the release brings them out.

Scripts in `package.json`:

| Script | Action |
|---|---|
| `npm run dev` | Vite dev server |
| `npm run build` / `preview` | Production web build into `dist/` / preview it |
| `npm run electron:dev` | Run Electron against the dev server (start `npm run dev` first) |
| `npm run electron:build` | `vite build`, then electron-builder: Windows installer, portable exe and ZIP into `dist_electron/`, packed in asar with `LICENSE.md` as an extra resource |

## 13. Search and guide pages

A single-page app looks like one page to a search engine. `site/build.js`, run by the `site-pages`
plugin in `vite.config.js`, gives it one HTML file for each address people may search for.

- **`site/pages.json`** is the one list of these pages: address, title, description, heading and
  text of the app's pages, and the guides with their date, language and translation. The app reads
  its tab titles and the start page's guide links from it too.
- **App pages** (`typetester.html`, `compare.html`, `studio.html`) are copies of the built
  `index.html` with their own title, description, canonical address, link preview and text. That
  text stands inside `#root` until React replaces it, so a first visit has something to read at once
  and a crawler without scripts sees what the page is. `theme-init.js` hides it for people who have
  used the app before, and in the desktop app.
- **Guides** (`site/guides/*.html`) are plain pages without scripts. A guide with a translation
  names it with `alternate`, which writes `hreflang` both ways.
- **Structured data** (JSON-LD): `WebSite` and `WebApplication` on the app's pages, `TechArticle`
  and `BreadcrumbList` on the guides.
- **`sitemap.xml`, `robots.txt`, `llms.txt`, `404.html`** and the IndexNow key file are written as well.
  Overview, Kerning and Specimen show the open font, so they are not listed and their canonical
  address is `/`.
- **`vercel.json`** leads addresses to files, sends old and doubled addresses (`/lab`,
  `/studio.html`) to the one that counts, and lets browsers keep `/assets/` for a year, since those
  names change with their content.
- Of these files the service worker keeps only the guides and their pictures: offline, every other address opens the app.

To add a guide: write `site/guides/name.html`, add it to `guides` in `pages.json`, and add its
address in `vercel.json` (rewrite and `.html` redirect). `tests/sitePages.test.js` fails if one is
missing, a title is doubled or too long, or a link leads nowhere.

## 14. Testing and quality

- **Vitest** (`npm test`, `npm run test:watch`) runs `tests/` in Node with the Vite config. The
  suites cover the pure modules: clipping, export SVG and names, PNG scaling, metrics, subsets,
  containers, ligatures, kerning, font edits and positioning, icon pack, specimen, HarfBuzz
  layout, Type Tester and compare helpers, routes, sidebar width, favicon and Unicode names, the
  Studio's engine (outlines, conjuncts, joining, merging, variable fonts, UFO, hinting, colour) and
  the search pages.
  Files named `round…`, `bugs-round…`, `audit…` and `fixes` hold regression tests.
- `tests/fixture.js` generates a tiny font with opentype.js (`.notdef`, space, A, V, B, f, i and
  an unencoded "fi" ligature), so no third-party font files are needed.
- **ESLint 9** (`npm run lint`, flat config): `@eslint/js` recommended, `eslint-plugin-react-hooks`
  7 recommended and `eslint-plugin-react-refresh` (Vite) for `src/`; Node globals and CommonJS
  for `main.js` and the config files. `no-unused-vars` ignores names starting with a capital or
  underscore. `dist`, `dist_electron`, `node_modules` and the generated names file are ignored.
- **CI** (`.github/workflows/ci.yml`): on pushes to `main` and on pull requests, Node 22,
  `npm ci` (with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`), then lint, test and build. Newer runs on
  the same ref cancel older ones.
- **Desktop releases** (`.github/workflows/release.yml`): publishing a release on GitHub starts a
  Windows run that tests, builds the installer, portable exe and ZIP, and adds them to that release
  with their checksums. Raise `version` in `package.json` first, since the file names carry it.

## 15. Key workflows

### Opening a font

1. The user drops files or uses the file picker (`handleFileUpload` / `handleDrop`).
2. `processFiles` queues the load; `decodeFontFile` unwraps WOFF/WOFF2 and splits collections.
3. `parseFontFile` builds the entry; stored edits for the same key are applied.
4. The entry joins `fontList` and becomes the font shown. A newer version of an open font takes its place
   and its `id` (`replaceFont`); `rev` goes up, and what is worked out per font is keyed by `faceId`.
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
2. Pick A and B at the top of the page; choose their instances, sample text and matching in Settings.
3. Switch between Summary, Text, Glyphs, Coverage and Metrics.
4. Download reports, images or "only in" character lists from the Export tab.

### Testing type

1. Open the Type Tester (T, Tester in the main menu, or `/typetester`).
2. Enter text or a pangram, then set size, spacing, language, features and layout in Customize.
3. Pick list, overlay or waterfall; adjust axes for variable fonts.
4. Export a canvas or all canvases as PNG or SVG (text or outlines) from the Export tab.
