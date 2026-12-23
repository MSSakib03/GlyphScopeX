# GlyphScopeX — Explore, edit & make fonts

**GlyphScopeX** is a font workshop in the browser. It opens a font and shows every glyph as its own card to inspect and export as SVG or PNG, one at a time or in bulk. It tests type, compares fonts, subsets fonts and builds webfont kits, sprite sheets and icon packs. Its **Studio** fixes and edits the font itself, draws glyphs, joins two fonts (such as Bangla and English) with their shaping rules, turns static styles into a variable font and starts new fonts from nothing.

🌐 **Available as:** a web app and a Windows desktop app.
📂 **Formats:** `.ttf`, `.otf`, `.woff`, `.woff2`, and collections `.ttc` / `.otc` (every face is loaded).
🔒 **Privacy:** everything runs in your browser. Fonts never leave your device.

![Glyph grid with the sidebar open](docs/screenshots/glyphs.png)

📖 **Guides:** [Make a Bangla font](https://glyphscopex.vercel.app/bangla-font-maker) · [Turn a font into SVG or PNG](https://glyphscopex.vercel.app/font-to-svg) · [Join two fonts](https://glyphscopex.vercel.app/merge-fonts)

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
* **Main menu:** a rail down the left (a bar along the bottom on phones) with the six places of the app: **Glyphs**, **Overview** (with Kerning and Specimen), **Type Tester**, **Compare** and **Studio**. Its **Fonts** button lists the open fonts, the same in every place: open, pick, add or remove fonts, and keep them after closing. Above it, **Panel** shows the side panel while it is hidden, in the places that have one (Overview and the Studio use the whole window). The theme button is in the title bar. Each place has its own address, so Back, reload and opening one in a new tab work; the book button opens the [guides](https://glyphscopex.vercel.app/guides).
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

### 🧪 Studio

Open it from the main menu, with *Edit in Studio* on any font, or at [`/studio`](https://glyphscopex.vercel.app/studio) (old `/lab` links still work). Its home page starts a new font, edits an open font or opens a file (a font, a UFO or a `.gsx` project). Each font becomes a project, saved on this device as you work, with undo and redo, until you export it or open it with your other fonts.

* **One window:** menus (File, Edit, Glyph, Contour, Metrics, Features, Font, View), a command palette (`Ctrl+K`) that finds every command and glyph, tabs (Progress, Font, Kerning, Features, Info and any number of text tabs) and an inspector.
* **Laid out like FontLab:** a toolbar across the top with the tools in groups (the one in hand shows its name), a Font Map at the left to pick glyphs from, the drawing window in the middle, Layers & Masters and Elements at the right, and a Preview of your own text along the bottom. Nodes have FontLab's shapes and colours (red corner, green smooth, purple tangent, yellow handles), and the keys are FontLab's: `A` contour, `V` element, `M` metrics, `K` kerning, `T` text, `P` pen, `B` brush, `J` knife, `,` and `.` for the previous and next glyph, `Space` for a solid view.
* **Easy to begin:** letters not drawn yet show pale, in the grid and behind the drawing, so you can write over them; the pale letter stays until yours is done. Progress puts the letters in small groups that share shapes (draw a group, space it, read it, go on), and a *Next* button opens the following letter. `F1` shows help for the tool in hand; hold a tool's key to borrow it for a moment.
* **Room to draw:** the app's header steps aside while a project is open, and `F` leaves only the tools and the letter.
* **A steady brush:** strokes lose the shake of the hand and become clean curves with few points. Nearly straight ones turn straight and level ones meet the headline; `Shift` draws straight, a click makes a dot, `[` and `]` change the width, and *Join strokes* makes one outline.
* **Even strokes:** the Stem tool (`G`) finds the strokes in an outline and makes them thicker, thinner or moves them, with the widths your font already uses one click away. Thickness can be shown in colour, and rectangles snap to the usual stem widths.
* **Spacing with one key:** `;` sets both sides of a letter from its shape, or kerns the pair in kerning mode. The Kerning tab shows each pair large, to step through and nudge.
* **Conjuncts from their letters:** both letters stay on the screen beside the result. Pick a shape (one above the other, side by side, half first letter, small below, small after, reph), then drag, resize, turn, flip or cut each letter. Conjuncts build themselves as soon as their letters are drawn, and follow when a letter changes, until you draw one by hand.
* **Letters from paper:** photograph letters drawn in a notebook, one in each picture (named `ক.jpg` they find their glyphs) or a whole page at once. Shadows and ruled lines are left out, and each letter is set at its height in the font. Click a box on the page to leave out what is no letter.
* **A drawing window:** a glyph opens large in its own tab, with tools in groups (pen, rapid pen, pencil, brush; rectangle with round corners, ellipse, polygon and star; rotate, scale, mesh warp, knife, eraser; anchor, measure, picture), floating options that follow the tool and the selection (place and size with a reference point, turning, slanting, flipping, aligning, union / subtract / intersect / exclude), rulers you drag guides out of, a selection box that resizes and turns, the curvature comb, directions, inflections and a grid, and Layers, Anchors, Guides and Parts panels.
* **Tracing:** drop, paste or place a scan, photo or sketch behind a glyph and trace it (automatic threshold), or trace a whole sheet of letters at once, left to right, right to left or in columns; each letter goes to its glyph.
* **Unicode blocks:** start a font from blocks, add a whole block, and see each block's coverage in the Font tab with the missing characters as ghosts.
* **Kerning from the shapes:** pairs measured side to side and kerned so their white matches straight letters, for any script; also actions and effects, JavaScript scripts, small caps and figures, and a parts library with SVG import.
* **Any script, any language:** a new font starts from the languages it writes. Search 296 languages (their letters come from Unicode CLDR) and 60 scripts by name or in their own writing, or take a whole script. The Studio works out the proportions from the scripts (tallest ascender, deepest descender, the headline of Devanagari, Bangla and Gurmukhi), adds what each script's text needs (joiners and the dotted circle, dandas, the kashida, direction marks, Mongolian variation selectors, the zero width space), makes the joining forms of Arabic, Syriac, N'Ko and Mongolian, and the everyday conjuncts of Indic and Southeast Asian scripts. East Asian fonts get full-width ideographs, the em box as guides, vertical metrics and vertical forms; Korean fonts build their 11,172 syllables from the jamo.
* **New font:** one screen: a name, what it writes and how to begin (draw, photos of letters, a notebook page, SVG files or another font). *More settings* opens three steps with a live preview: the languages and the kind of font (text, display, handwriting, monospace, icons), names and proportions (or copied from an open font), then the characters, conjuncts and how to begin.
* **Colour fonts:** a glyph can be a stack of layers in palette colours (COLR/CPAL): add a layer, put each shape in its own colour or add a shadow, for one glyph or all. Edit the palettes, add a second one, and see the real font in colour. Colour fonts you open can be edited the same way.
* **Sources from other apps:** open Glyphs files (`.glyphs`, Glyphs 2 and 3, or a zipped `.glyphspackage`), a UFO or a designspace with its UFOs in a ZIP. Masters, kerning groups, feature code and anchors come along.
* **Vertical text:** a column beside the text tab shows the line top to bottom as Chinese, Japanese, Korean and Mongolian are set, with the font's vertical forms.
* **Coverage:** the Progress tab shows which of the 296 languages the font writes in full, which are a few letters short (with a button to add them), and lets you aim for more.
* **Drawing:** in a text tab, any glyph of the line is drawn in place. Tools: select, points, pen, rapid pen, pencil, eraser, rectangle, ellipse, knife, measure and mesh warp; three modes for drawing (`1`), spacing (`2` or `M`) and kerning (`3` or `K`), right-to-left text included. Saved point selections, a transform panel and the Contour menu (extremes, inflections, points where contours cross, simplify, harmonize, balance handles and more).
* **Kerning:** a pair list and kerning groups, made by hand or for accented letters from their base letters.
* **Features:** rules (with quick starts for the font's script), feature code, glyph classes, mark positions (quick starts for each script's marks, placed from the outlines in one go), GDEF glyph classes and ligature carets, a shaping trace and the shaping test: every consonant pair of a virama script, or every joining letter in every position, with one button for all the half forms, below forms or joining forms. Features are also made from glyph names (`a.ss01`, `f_i`, `beh-ar.init`, `uni3001.vert`, `ka.half`).
* **Info:** names and licence, the font's scripts and guides (main script, headline, lines of your own), line spacing, PANOSE and the IBM family class, masters (for a variable font), design notes and a font log.
* **Recipes:** build accented letters from their parts (Latin, Vietnamese, Greek, Cyrillic, Arabic hamza letters, Indic nukta letters), Hangul syllables from jamo, and find glyphs that are copies of others.

* **Check and fix:** a health check lists clipped glyphs, line heights that cut accents or vowel signs, the characters each script's text needs, digits of unequal width in any script, everyday clusters that don't join, and wrong contour directions, with a fix for each.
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

Arrow keys move between glyphs (`Shift` extends the selection), `Space` selects, `Ctrl+A` selects the view, `Delete` removes, `Esc` deselects, `Ctrl+F` search, `Ctrl+Z` / `Ctrl+Y` undo and redo, `G` metric guides, `T` Type Tester, `O` overview, `K` kerning, `C` compare, `L` Studio, `B` side panel. In the glyph editor: `Ctrl+C` / `Ctrl+X` / `Ctrl+V` copy, cut and paste contours, arrows nudge points (`Shift` for 10 units). Press `?` in the app for the full list.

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
├── studio/                    # Studio: home, new font, editor window, tabs, commands
├── fontlab/                   # Pages the Studio reuses (MetricsMode, InfoMode, RulesMode,
│   │                          # VariableMode, builders)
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
