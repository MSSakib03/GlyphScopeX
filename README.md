# GlyphScopeX — Explore & Extract Glyphs!

**GlyphScopeX** opens a font and shows every glyph as its own card. You can inspect each one, fix glyphs that get cut off, and export them as SVG or PNG one at a time or in bulk. It also tests type, compares fonts, subsets fonts and builds webfont kits, sprite sheets and icon packs.

🌐 **Available as:** a web app and a Windows desktop app.
📂 **Formats:** `.ttf`, `.otf`, `.woff`, `.woff2`, and collections `.ttc` / `.otc` (every face is loaded).
🔒 **Privacy:** everything runs in your browser. Fonts never leave your device.

![Glyph grid with the sidebar open](docs/screenshots/glyphs.png)

---

## 🚀 Getting started

### 🌐 Web app (recommended)

No installation, always up to date.

👉 **[Launch GlyphScopeX](https://glyphscopex.vercel.app/)**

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

### ✍️ Type Tester

Open it from the sidebar or at [`/typetester`](https://glyphscopex.vercel.app/typetester).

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

Arrow keys move between glyphs (`Shift` extends the selection), `Space` selects, `Ctrl+A` selects the view, `Delete` removes, `Esc` deselects, `Ctrl+F` search, `Ctrl+Z` / `Ctrl+Y` undo and redo, `G` metric guides, `T` Type Tester, `O` overview, `K` kerning, `C` compare, `B` sidebar. Press `?` in the app for the full list.

### 📱 Phones and themes

The whole app works on a phone: the sidebar becomes a sheet, the grid and canvas get smaller, and downloads open in a bottom sheet. Light theme in ink blue, dark theme in deep green.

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
│   ├── TypeTester.jsx
│   ├── UIComponents.jsx       # Shared controls
│   └── ErrorBoundary.jsx, ViewErrorBoundary.jsx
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
