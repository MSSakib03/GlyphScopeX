# GlyphScopeX — Explore & Extract Glyphs!

**GlyphScopeX** is a specialized tool to **extract**, **inspect**, and **export** individual glyphs from font files. It renders every character as a standalone **SVG card**, allowing you to save them as high-quality images (SVG/PNG) individually or in bulk. It is a complete toolkit for designers and developers, offering **font subsetting**, **sprite sheet** generation, **webfont CSS** creation, and precise inspection tools in a fast, browser-based interface.

🌐 **Available as:** Web Application & Standalone Desktop App.
📂 **Supported Formats:** `.ttf`, `.otf`, `.woff`.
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
* 🎚️ **Variable Fonts:** Pick any named instance (Light, Bold Condensed, …) or set each axis with a slider. Glyph previews, SVG/PNG exports, sprites, subsets and the CSS snippet all follow the chosen instance, and you can save one or every named instance as a static `.otf`. The Type Tester applies the weight and width axes.
* 🌗 **Themes:** Light, dark, or follow the system setting.

### 🛠️ Developer & Game Tools

Advanced features for Web and Game Development workflows.

* ✨ **CSS Generator:** Generate web-ready `@font-face` CSS snippets with utility classes for your subsets instantly.
* ✂️ **Font Subsetting:** Create lightweight OpenType (`.otf`) and WOFF (`.woff`) font files containing *only* the glyphs you select. (Subsets are rebuilt with CFF outlines; OpenType layout features such as ligature rules and kerning are not carried over.)
* 🖼️ **Advanced Sprite Sheet Export:** Export selected glyphs as a unified **Sprite Sheet** (Texture Atlas) in SVG or PNG formats, along with a **JSON** metadata file for easy mapping in game engines.

---

## 🛠️ Tech Stack

* ⚛️ **Frontend:** React 19, Vite
* 🎨 **Styling:** Tailwind CSS
* 🔤 **Font Engine:** opentype.js 2 (with variable font support)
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
├── ⚙️ utils/            # Shared logic (glyph rendering, clipping check, sprite, subset, WOFF, CSS gen)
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