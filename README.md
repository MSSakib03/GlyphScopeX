# GlyphScopeX — Explore & Extract Glyphs!

**GlyphScopeX** is a specialized tool to **extract**, **inspect**, and **export** individual glyphs from font files. It renders every character as a standalone **SVG card**, allowing you to save them as high-quality images (SVG/PNG) individually or in bulk. It is a complete toolkit for designers and developers, offering **font subsetting**, **sprite sheet** generation, **webfont CSS** creation, and precise inspection tools in a fast, browser-based interface.

🌐 **Available as:** Web Application & Standalone Desktop App.
📂 **Supported Formats:** `.ttf`, `.otf`, `.woff`, `.woff2`, and font collections `.ttc` / `.otc` (every face is loaded).
🔒 **Privacy:** 100% Offline & Client-side processing.

---

## 🚀 Getting Started

### 🌐 1. Web Application (Recommended)

The fastest way to use GlyphScopeX. No installation required. This version is always up-to-date with the latest features.

👉 **[Launch GlyphScopeX Web](https://glyphscopex.vercel.app/)**

### 🖥️ 2. Desktop Application (Offline)

If you prefer working offline, you can download the standalone Windows application (**v1.2.0**).

* **[Download Latest Release](https://github.com/MSSakib03/GlyphScopeX/releases/latest)**
* **Available Formats:**
* `Setup.exe` (Installer)
* `Portable.exe` (Run without installing)
* `Unpacked.zip` (For advanced users)



### 👨‍💻 3. Run from Source (For Developers)

If you wish to modify the code or contribute:

```bash
git clone https://github.com/MSSakib03/GlyphScopeX.git
cd GlyphScopeX
npm install
npm run dev            # web app at http://localhost:5173
npm run electron:dev   # desktop window (run while `npm run dev` is running)
npm run lint
npm run electron:build # build the Windows installer / portable app
```

---

## ✨ Key Features

### 💎 Core: Extraction & Smart Navigation

The heart of GlyphScopeX breaks down a font file into its constituent vectors.

* **Visual Glyph Cards:** Every character is rendered as a separate, interactive card using SVG paths.
* **Bulk Extraction:** Download the **entire font**, a block, the search results or a selection as a ZIP of SVG and/or PNG images (PNG at 1×–8×). A single glyph is saved directly, without a ZIP.
* 🗂️ **Organised downloads:** Name files with tokens such as `{hex}`, `{char}`, `{uniname}`, `{glyph}`, `{block}` or pick a preset, with a live preview. Put each Unicode block in its own folder, and optionally add a `manifest.csv` / `manifest.json` listing every file.
* 🔍 **Smart Search:** Type a **character** (`A`), **paste text** (`Hello`, `বাংলা`) to see all its characters, enter **hex codes** (`U+0041`, several at once) or a **range** (`0041-005A`), or search **glyph / Unicode names**.
* 🔎 **Glyph Inspector:** Double-click a glyph (or press `Enter`) to see it with its metric lines, plus code point, Unicode name, HTML/CSS/JS escapes, UTF-8/UTF-16 bytes, advance width and bounding box, all with copy buttons.
* 📊 **Font Overview:** Press `O` for a dashboard of the font: glyph and character counts, a live specimen, **language support** (English, Bengali, Cyrillic, Arabic… with copyable lists of missing characters), **Unicode block coverage** (click to open a block), OpenType features, variation axes, metrics and name records.
* 🧷 **More from the inspector:** Show outline points and curve handles, copy the glyph as a PNG image, an SVG data URI or a ready-to-use React component.
* 🔠 **Adjustable grid:** Make the glyph cards larger or smaller (`+` / `−`). Your settings and preferences are remembered.
* ⌨️ **Keyboard Navigation:** Arrow keys move between glyphs (`Shift` + arrows extends the selection), `Space` toggles selection, `Ctrl+A` selects the current view, `Delete` removes, `Esc` deselects, `Ctrl+F` focuses search, `Ctrl+Z` / `Ctrl+Y` undo/redo, `G` metric guides, `T` Type Tester, `B` sidebar. Press `?` in the app for the full list.

### 🎨 Visual Editor & Automation

Customize glyphs before export to fit your design needs.

* **Transform:** Scale, Rotate, and Position (X/Y) glyphs within their canvas.
* 🖼️ **Auto Canvas Resize:** Automatically adjust glyph canvas dimensions based on **maximum glyph size** or **font metrics** (Ascender/Descender) to ensure nothing gets cut off.
* **Styling:** Toggle between Solid Fill, Outline (Stroke), and Negative modes.
* **Clipping Detection:** Automatically scans and flags characters that are cut off by the bounding box.

### ⚖️ Analysis, Comparison & Testing

Tools for font designers and typographers.

* ⚖️ **Glyph & Font Comparison:** Overlay and compare glyphs from two different fonts to analyze shape and baseline differences precisely.
* ✍️ **Type Tester & Export:** Test fonts with multi-line text and adjustable line height, side by side or overlaid, and export the preview as SVG (text or outlines) or as PNG at up to 4×.
* 🎚️ **Variable Fonts:** Pick any named instance (Light, Bold Condensed, …) or set each axis with a slider. Glyph previews, SVG/PNG exports, sprites, subsets and the CSS snippet all follow the chosen instance, and you can save one or every named instance as a real static font (HarfBuzz instancer: shaping and kerning are kept). The Type Tester applies the weight and width axes.
* 🌗 **Themes:** Light, dark, or follow the system setting.

### 🛠️ Developer & Game Tools

Advanced features for Web and Game Development workflows.

* ✨ **CSS Generator & Webfont kit:** Generate `@font-face` CSS, or download a ready-to-use kit (CSS + WOFF2 + WOFF + TTF + demo page).
* ✂️ **Font Subsetting (HarfBuzz):** Keep only the glyphs you select, or the characters of any text / Unicode ranges you type (e.g. `0980-09FF`). Output as TTF/OTF, **WOFF2** or WOFF. Shaping rules, ligatures, conjuncts, kerning and names are kept, so Bengali and other complex scripts keep working. Variable fonts can stay variable or become a static instance.
* 🔗 **Ligatures & conjuncts traced:** Glyphs without Unicode (ক্ষ, half forms, alternates) show the characters that produce them. They are grouped under their script (e.g. *Bengali · Ligatures & forms*), found by searching for the text (`ক্ষমা` finds ক্ষ), and exported with readable file names (`ক্ষ.svg`).
* 🧬 **Shaped outlines:** The Type Tester's *Path* SVG export is shaped with HarfBuzz, so complex scripts come out exactly as rendered, with no font needed.
* 🖼️ **Advanced Sprite Sheet Export:** Export selected glyphs as a unified **Sprite Sheet** (Texture Atlas) in SVG or PNG formats, along with a **JSON** metadata file for easy mapping in game engines.

---

## 🛠️ Tech Stack

* ⚛️ **Frontend:** React 19, Vite
* 🎨 **Styling:** Tailwind CSS
* 🔤 **Font Engine:** opentype.js 2 (parsing, variable fonts), HarfBuzz via harfbuzzjs (shaping, subsetting, instancing), Google woff2 via wawoff2 (WOFF2). All run locally as WebAssembly: no server, works offline.
* 📦 **File Handling:** JSZip, FileSaver.js
* ✨ **Icons:** lucide-react
* 🖥️ **Desktop Build:** Electron

---

## 📁 Project Structure

```text
src/
├── 📂 assets/           # Static assets
├── 🧩 components/       # UI Components
│   ├── BlockSection.jsx
│   ├── GlyphCard.jsx
│   ├── PaginationControls.jsx
│   ├── Sidebar.jsx
│   ├── TypeTester.jsx
│   └── UIComponents.jsx
├── ⚙️ utils/            # Shared logic (glyph rendering, clipping check, sprite, CSS gen; HarfBuzz shaping/subsetting, WOFF2, GSUB ligature map)
├── 🚀 App.jsx           # Main application logic
├── 📄 blocks.js         # Unicode block definitions
├── 🏷️ unicodeNames.js   # Unicode name mapping
└── 🏁 main.jsx          # Entry point

```

---

## 🤝 Contributing

Contributions are welcome!
🐛 Found a bug? 💡 Have a feature idea?
Feel free to [Open an Issue](https://github.com/MSSakib03/GlyphScopeX/issues) or submit a Pull Request.

---

## 📜 License

Distributed under the **GNU General Public License v3.0 (GPLv3)**. See [`LICENSE.md`](LICENSE.md) for more information.

---

*Created with ❤️ by **MS Sakib***