# GlyphScopeX — Explore, edit & make fonts

**GlyphScopeX** is a font workshop in the browser. It opens a font and shows every glyph as its own card to inspect and export as SVG or PNG, one at a time or in bulk. It tests type, compares fonts, subsets fonts and builds webfont kits, sprite sheets and icon packs. Its **Font Lab** fixes and edits the font itself, draws glyphs, joins two fonts (such as Bangla and English) with their shaping rules, turns static styles into a variable font and starts new fonts from nothing.

🌐 **Available as:** a web app and a Windows desktop app.
📂 **Formats:** `.ttf`, `.otf`, `.woff`, `.woff2`, and collections `.ttc` / `.otc` (every face is loaded).
🔒 **Privacy:** everything runs in your browser. Fonts never leave your device.

![Glyph grid with the sidebar open](docs/screenshots/glyphs.png)

---

## 🚀 Getting started

### 🌐 Web app (recommended)

No installation, always up to date.

👉 **[Launch GlyphScopeX](https://glyphscopex.vercel.app/)**

Once opened, the web app also works without a connection. Browsers that can install it (Chrome, Edge, Android) show an install button in the top bar, and it then opens in its own window.

### 🖥️ Desktop app (offline)

Download the Windows app (**v1.2.0**) from the **[latest release](https://github.com/MSSakib03/GlyphScopeX/releases/latest)**:

* `Setup.exe`: installer
* `Portable.exe`: runs without installing
* `Unpacked.zip`: for advanced users

### 👨‍💻 Run from source

```bash
git clone https://github.com/MSSakib03/GlyphScopeX.git
cd GlyphScopeX
npm install
npm run dev            # web app at http://localhost:5173
npm run electron:dev   # desktop window (run while `npm run dev` is running)
npm run lint
npm test               # unit tests (Vitest)
npm run electron:build # Windows installer / portable app
```

Every push and pull request runs lint, the tests and a production build on GitHub Actions (`.github/workflows/ci.yml`).

---

## 📸 Screenshots

| Type Tester | Compare: text |
| --- | --- |
| ![Type Tester waterfall](docs/screenshots/type-tester.png) | ![Compare text view](docs/screenshots/compare-text.png) |

| Compare: overview (dark) | On a phone |
| --- | --- |
| ![Compare overview in dark mode](docs/screenshots/compare-dark.png) | ![Glyph grid on a phone](docs/screenshots/phone.png) |

---

## ✨ Features

### 🧭 Finding your way

* **Title bar:** the logo and name, the place you are in, and that place's own controls (search, downloads, *Edit font*).
* **Main menu:** a rail down the left (a bar along the bottom on phones) with the six places of the app: **Glyphs**, **Overview** (with Kerning and Specimen), **Type Tester**, **Compare**, **Font Lab** and **Create font**. Its **Fonts** button lists the open fonts, the same in every place: open, pick, add or remove fonts, and keep them after closing. Above it, **Panel** shows the side panel while it is hidden, in the places that have one (Overview, the Font Lab's start page and Create font use the whole window). The theme button is in the title bar.
* **Side panel:** the settings and exports of the place you are in, with a button beside its tabs to hide it. On phones the open fonts sit at its top.
* **Start page:** before any font is open, it shows what each part of the app does, with buttons to start a new font, join two fonts or make a variable font straight away.

### 💎 Glyphs

* **Glyph cards:** every character is drawn from the font's outlines as an SVG card.
* **Bulk download:** the whole font, a block, the search results or a selection as a ZIP of SVG and/or PNG (1×–8×). A single glyph is saved directly.
* 🗂️ **Organised files:** name files with tokens such as `{hex}`, `{char}`, `{uniname}`, `{glyph}`, `{block}` or a preset, with a live preview. Put each block in its own folder and add a `manifest.csv` / `manifest.json`.
* 🔍 **Search:** a character (`A`), pasted text (`Hello`, `বাংলা`), hex codes (`U+0041`), a range (`0041-005A`) or glyph and Unicode names.
* 🔎 **Inspector:** double-click a glyph (or press `Enter`) for its metric lines, outline points, code point, Unicode name, escapes, UTF-8/UTF-16 bytes, advance width and bounding box. Copy it as PNG, an SVG data URI or a React component.
* 📊 **Font overview (`O`):** counts, a live specimen, language support with copyable missing characters, Unicode block coverage, OpenType features, variation axes, metrics and name records.
* 🔗 **Ligatures and conjuncts:** glyphs without a code point (ক্ষ, half forms, alternates) show the text that produces them, are grouped under their script and export with readable names (`ক্ষ.svg`).
* 💾 **Fonts kept between visits:** loaded fonts are stored in your browser (IndexedDB, this device only). Untick *Keep these fonts after closing* to forget them.

### 🎨 Editing and clipping

* **Transform:** scale, rotate and move glyphs inside their canvas, per font or per glyph, with undo and redo.
* 🖼️ **Canvas size:** fit the canvas to the largest glyph or to the font's ascender and descender so nothing is cut off.
* **Style:** solid fill, outline or negative.
* ✂️ **Clipping check:** red marks show which edge a glyph is cut off at. *Shrink to fit* makes clipping glyphs just small enough. Fixed glyphs move to a *Fixed this time* section, and the History button lists the fixes made in each font.
* 🌈 **Colour fonts:** COLR/CPAL glyphs are shown and exported in colour, with a palette picker.
* 📐 **Export quality:** trim to ink with padding, SVG precision (0–4 decimals), optimised markup and `currentColor` fills.

### 🧪 Font Lab

Open it from the main menu, with *Edit font* on any font, or at [`/lab`](https://glyphscopex.vercel.app/lab). Making a font rather than changing one starts in **Create font**. Each font you edit becomes a project, saved on this device as you work, with undo and redo, until you download it as TTF, OTF (PostScript outlines), WOFF2, WOFF or a web font kit (WOFF2, WOFF, CSS and a sample page), or open it with your other fonts.

* **A real font editor, laid out like FontLab:** one row of views (**Glyphs**, **Draw**, **Features**, **Marks**, **Line spacing**, **Font info**, **Problems**, **Axes**), an inspector on the right for the glyph, kerning, the project and downloads, a status bar, and **Ctrl+K** to find any command or glyph. Number fields take arithmetic (`40+5`, `+=20`, `120%`) and drag to change.
* **Draw view:** type a word or a Bangla line (`/name` for any glyph) and edit any glyph of it in place, with its neighbours shown; arrows step through the text, Ctrl/Alt+arrows change the side bearings, and the numbers under the glyph show its spacing.
* **Spacing and kerning:** side bearings and widths can link to other glyphs (`n`, `o+10`, `=lsb("H")`) and follow them; auto spacing for a glyph or the whole text; a kerning mode in the Draw view, kerning groups (left and right side), exceptions, a kerning table, and optical auto-kerning of the pairs in the text.
* **Outline tools:** add points at extremes and inflections, clean up, harmonize and balance curves, fix directions, set start points, round, align and space points, make bolder or lighter, and a measure tool that shows stem widths and angles.
* **Problems, point by point:** missing extremes, points too close, near-horizontal lines, curves that are really lines, slight kinks, tiny contours, duplicate names and code points, kerning to missing glyphs. Each is marked in red on the outline, listed in the inspector and in Problems, and fixed with one click, per glyph or for the whole font; choose which checks run.
* **Features as code:** the rules and kerning also show as OpenType feature code (.fea) to edit or paste in (single, ligature, one-to-many and alternate substitutions, classes, kerning groups), and the font's own features show as code to read. **Step by step** shows what HarfBuzz does to a text after every rule, which is the quickest way to see why a conjunct breaks. Features are made from glyph names (`a.ss01`, `B.sc`, `f_i`).
* **Recipes and building glyphs:** `= A + acute`, `= f & i`; accented letters the font lacks are built from its own letters and accents (placed on the anchors), as linked components or outlines; glyphs drawn as copies of others become components; the inspector shows where a glyph is used.
* **Actions:** bolder or lighter, hollow outline, shadow, round corners, roughen, remove overlaps, clean-ups, slant, scale and metrics for the selection or the whole font, with a before and after preview and one undo step.
* **Scripts:** run JavaScript on the font (`font.glyphs()`, `font.setSidebearings(…)`, `font.setKern(…)`, `font.addRule(…)`…) in a worker, with examples and saved scripts.
* **Glyph flags, tags, notes, captions and smart search:** colour flags, tags, notes, a list view, captions (name, code point, side bearings, width) and search words such as `is:empty`, `is:problem`, `tag:done`, `width<500` and `*.ss01`.
* **Background layer and matching masters:** keep a copy of an outline behind the glyph to draw against; when building a variable font, contours are matched across the styles (order, direction, start point) automatically.
* **Check and fix:** a health check lists clipped glyphs, line heights that cut accents or Bangla vowel signs, missing characters and wrong contour directions, with a fix for each.
* **Glyphs:** move, resize, rotate, slant (a quick italic), flip, line up and space many glyphs at once; add, duplicate, remove and rename glyphs.
* **SVG drawings in bulk:** pick many SVG files or a whole folder. Each goes to the glyph its name stands for (`A.svg`, `ক.svg`, `U+0995.svg`, `uni0995.svg`, `0995.svg`, a glyph name), and a name like `ক্ষ.svg` or `uni0995_uni09CD_uni09B7.svg` makes that conjunct with its rule. Missing characters are added.
* **Conjuncts and ligatures:** type what each joins (`ক্ষ ন্ত স্ত্র`, `क्ष`, `fi ffl`), one at a time or a common set at once. Each gets a glyph, its drawing started from its letters, and the rule that puts it in place (conjunct, reph, ra-phala, ya-phala, half form or ligature, worked out from the letters) for Bangla, the other Indic scripts and Latin.
* **Glyph editor:** pen, rectangle and ellipse tools; move, add and delete points; make points smooth; turn lines into curves and back; flip, turn, size or slant the selected points; copy and paste contours between glyphs and fonts; zoom and pan with the mouse or two fingers.
* **Build glyphs from parts:** type characters (`ক ষ`) or glyph names to put other glyphs in, from this font or another open font, copied or kept linked. Useful for Bangla conjuncts.
* **Draw over a picture:** put a PNG or JPG behind the glyph, fade it, size it and move it, then trace it. A glyph from another open font can show behind as a dashed outline.
* **Replace a drawing:** take a glyph from another open font (sized to the em, the capitals or the x-height), from an SVG file or from SVG on the clipboard.
* **Metrics and names:** ascender, descender, line gap, Windows limits, x-height and cap height with a live preview; family, style and every name record.
* **Join and cut outlines:** in the glyph editor, join contours into one, cut one shape out of another or keep only where they overlap; remove overlapping contours in the selected glyphs or, from Check, in every glyph that has them (Skia's path operations).
* **Conjunct test:** about 280 everyday Bangla conjuncts (যুক্তাক্ষর) shaped with the font as it is now; those that break (hasanta showing, dotted circle) are listed with a button that makes the glyph and its rule, ready to draw.
* **Fix many fonts at once:** pick a family's fonts and give them all the Check fixes, the same line spacing (fitted to every glyph, or your values), a family name, version, vendor, designer, licence and embedding, overlap removal and hinting, then download them together as TTF, WOFF2 or WOFF in one ZIP.
* **UFO in and out:** download a font as a UFO (the source format of Glyphs, FontForge, FontLab, RoboFont and fontmake: outlines, anchors, kerning and feature code) to carry on in another app, and open a UFO from them as a ZIP or as its folder.
* **Hinting on download:** keep the font's hinting, remove it, or add simple hinting that puts the baseline, x-height, cap height and the Bangla headline on whole pixels at small sizes, for sharper text on Windows.
* **Mark positions:** drag vowel signs (ু ূ ৃ), chandrabindu, hasanta and accents into place on each letter (GPOS mark-to-base and mark-to-mark), copy one place to every letter, or start from the font's own positions.
* **Joining rules:** add ligatures, conjuncts (`ক্ষ`), ya-phala and other GSUB rules, and kerning pairs, with Bangla quick starts and a live shaping test.
* **Create font:** start from nothing with the characters you pick, or from an open font (its measures, its characters and, if you want, its drawings to change); type the conjuncts and ligatures it needs; and bring in SVG drawings or a folder of them in the same step.
* **Join two fonts:** take characters from one font into another (English letters into a Bangla font, for example), with their shaping rules and kerning, sized to match. Where both fonts have a character, pick which one wins.
* **Variable fonts:** join static styles of one family (Light, Regular, Bold) into one variable font, with each style's advance widths (HVAR), line spacing (MVAR), kerning and mark positions, and optional control over the styles in between (avar); or save named styles and narrowed axis ranges from a variable font.

### ✍️ Type Tester

Open it from the main menu or at [`/typetester`](https://glyphscopex.vercel.app/typetester).

* Several fonts in **list**, **overlay** or **waterfall** view, each line labelled with its font.
* Text presets, line height, letter and word spacing, alignment, case, language and colour.
* Turn OpenType features (ligatures, stylistic sets, figures, small caps…) on or off, show metric lines and see missing characters.
* Text is shaped with HarfBuzz, so Bengali and other complex scripts show exactly.
* Export as SVG (text or outlines) or PNG up to 4×.

### 🆚 Compare

Press `C` with two or more fonts loaded and pick the pair to compare.

* **Overview:** a summary of what differs in coverage, features and metrics.
* **Text:** the same text set in both fonts, side by side or overlaid, with *fit to width*. Missing characters are marked, not borrowed from another font.
* **Glyphs:** glyph by glyph, side by side or overlaid, at the same em or with B scaled to match A's x-height or cap height.
* **Coverage:** characters only in A or only in B, per Unicode block, copyable.
* **Metrics:** vertical metrics and OpenType features next to each other.
* Download a report of the comparison.

### 🎚️ Variable fonts, kerning and specimens

* **Variable fonts:** pick a named instance or set each axis. Previews and exports follow the instance, and you can save instances as static fonts (HarfBuzz instancer).
* 🔤 **Kerning (`K`):** every pair (GPOS, class kerning or the legacy `kern` table) with and without its adjustment. Filter, sort and export as CSV.
* 🖨️ **Specimen:** a printable sheet. Print, save as PDF or download as one HTML file with the font embedded.

### 🛠️ For developers

* **Webfont kit:** `@font-face` CSS, or a kit with CSS, WOFF2, WOFF, TTF and a demo page.
* ✂️ **Subsetting (HarfBuzz):** keep selected glyphs or the characters of a text or Unicode ranges. Output TTF/OTF, WOFF2 or WOFF. Shaping rules, kerning and names are kept.
* 🧩 **Icon pack:** SVG per icon, an SVG `<symbol>` sprite, React components, CSS classes with a subset WOFF2, a JSON index and a demo page.
* 🖼️ **Sprite sheet:** selected glyphs as one SVG or PNG atlas with JSON metadata for game engines.
* ⚖️ **Licence check:** warns when the font's embedding permissions (OS/2 `fsType`) restrict subsetting or webfont use.

### ⌨️ Keyboard

Arrow keys move between glyphs (`Shift` extends the selection), `Space` selects, `Ctrl+A` selects the view, `Delete` removes, `Esc` deselects, `Ctrl+F` search, `Ctrl+Z` / `Ctrl+Y` undo and redo, `G` metric guides, `T` Type Tester, `O` overview, `K` kerning, `C` compare, `L` Font Lab, `B` side panel. In the glyph editor: `Ctrl+C` / `Ctrl+X` / `Ctrl+V` copy, cut and paste contours, arrows nudge points (`Shift` for 10 units). Press `?` in the app for the full list.

### 📱 Phones and themes

The whole app works on a phone, every feature included: the main menu sits along the bottom, the side panel becomes a sheet, the glyph editor takes touch and two-finger zoom, the grid and canvas get smaller, and downloads open in a bottom sheet. Light theme in ink blue, dark theme in deep green.

---

## 🧱 Architecture

[`ARCHITECTURE.md`](ARCHITECTURE.md) explains how the app is built: where state lives, how fonts are loaded and stored, the rendering and export pipeline, text shaping, the clipping scan, routing, the Electron wrapper and the main workflows.

### Tech stack

* ⚛️ React 19, Vite
* 🎨 Tailwind CSS
* 🔤 opentype.js (parsing, variable fonts), HarfBuzz via harfbuzzjs (shaping, subsetting, instancing), Google woff2 via wawoff2. All run locally as WebAssembly.
* 📦 JSZip, FileSaver.js
* ✨ lucide-react
* 🖥️ Electron

### Project structure

```text
src/
├── components/
│   ├── AppNav.jsx             # Main menu: left rail, bottom bar on phones
│   ├── BlockSection.jsx       # One Unicode block of glyph cards
│   ├── CompareStudio.jsx      # Compare: overview, text, glyphs, coverage, metrics
│   ├── DownloadSheet.jsx      # Download options (bottom sheet on phones)
│   ├── ExportDialogs.jsx      # Subset, sprite sheet and other export dialogs
│   ├── FontOverview.jsx
│   ├── GlyphCard.jsx
│   ├── GlyphInspector.jsx
│   ├── KerningView.jsx
│   ├── PaginationControls.jsx
│   ├── Sidebar.jsx            # Fonts, glyph settings, Type Tester settings, export
│   ├── SpecimenView.jsx
│   ├── StartPage.jsx          # What shows before a font is open
│   ├── TypeTester.jsx
│   ├── UIComponents.jsx       # Shared controls
│   └── ErrorBoundary.jsx, ViewErrorBoundary.jsx
├── fontlab/                   # Font Lab: pages (FontLab, LabHome, GlyphsMode, GlyphEditor,
│   │                          # MetricsMode, InfoMode, RulesMode, VariableMode, builders)
│   └── engine/                # Font engine: reads and writes sfnt tables, outlines, gvar,
│                              # variable fonts, joining layout tables, new fonts, rules
├── utils/                     # Rendering and export, HarfBuzz (hb.js), WOFF2, font loading,
│                              # font building, IndexedDB store, kerning, ligatures, compare,
│                              # type tester layout, clipping sessions, routing
├── App.jsx                    # Main application state and layout
├── blocks.js                  # Unicode block definitions
├── unicodeNames.js            # Unicode name lookup
├── unicodeNamesData.js        # Compact name data (lazy-loaded)
└── main.jsx                   # Entry point
main.js                        # Electron main process (desktop app)
tests/                         # Vitest unit tests (they build their own test fonts)
```

---

## 🤝 Contributing

Found a bug or have an idea? [Open an issue](https://github.com/MSSakib03/GlyphScopeX/issues) or send a pull request.

---

## 📜 License

Distributed under the **GNU General Public License v3.0 (GPLv3)**. See [`LICENSE.md`](LICENSE.md).

---

Created with ❤️ by **MS Sakib**
