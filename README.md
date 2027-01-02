# GlyphScopeX: free online font editor, font maker and glyph viewer

**GlyphScopeX** is a font workshop that runs in your browser. See every glyph of a font and save it as SVG or PNG, test and compare fonts, make subsets and webfonts, or draw a font of your own in the **Studio**, with conjuncts, kerning and OpenType features. It is made with Bangla and other complex scripts in mind, and works just as well for Latin.

### 👉 [Open the web app: glyphscopex.vercel.app](https://glyphscopex.vercel.app/)

Free and open source · no account · nothing is uploaded · works offline once opened

[![CI](https://github.com/MSSakib03/GlyphScopeX/actions/workflows/ci.yml/badge.svg)](https://github.com/MSSakib03/GlyphScopeX/actions/workflows/ci.yml)
[![Latest release](https://img.shields.io/github/v/release/MSSakib03/GlyphScopeX)](https://github.com/MSSakib03/GlyphScopeX/releases/latest)
[![Licence: GPL v3](https://img.shields.io/badge/licence-GPLv3-blue)](LICENSE.md)

![A Bangla letter open for drawing in the Studio](public/guide-img/studio.jpg)

---

## What you can do

| I want to… | Go to | Guide |
| --- | --- | --- |
| Make a Bangla font, with its conjuncts | [Studio](https://glyphscopex.vercel.app/studio) | [English](https://glyphscopex.vercel.app/bangla-font-maker) · [বাংলা](https://glyphscopex.vercel.app/bangla-font-toiri) |
| Turn my handwriting into a font | [Studio](https://glyphscopex.vercel.app/studio) | [Read](https://glyphscopex.vercel.app/handwriting-to-font) |
| Save the glyphs of a font as SVG or PNG | [Glyphs](https://glyphscopex.vercel.app/) | [Read](https://glyphscopex.vercel.app/font-to-svg) |
| Join two fonts, such as Bangla and English | [Studio](https://glyphscopex.vercel.app/studio) | [Read](https://glyphscopex.vercel.app/merge-fonts) |
| Convert TTF to WOFF2, or make a font smaller | [Glyphs](https://glyphscopex.vercel.app/) | [Read](https://glyphscopex.vercel.app/ttf-to-woff2) |
| Try fonts on my own text | [Type Tester](https://glyphscopex.vercel.app/typetester) | |
| Compare two fonts | [Compare](https://glyphscopex.vercel.app/compare) | |

**Opens:** TTF, OTF, WOFF, WOFF2, TTC and OTC, static or variable. The Studio also opens Glyphs files, UFO and designspace.
**Saves:** TTF, OTF, WOFF, WOFF2, UFO, SVG, PNG.

---

## Get it

### 🌐 Web app (recommended)

**[glyphscopex.vercel.app](https://glyphscopex.vercel.app/)** is always the newest version, with nothing to install. After the first visit it also works without a connection. In Chrome and Edge, and in Chrome on Android, an install button in the top bar puts it in a window of its own.

### 🖥️ Windows app

From the **[latest release](https://github.com/MSSakib03/GlyphScopeX/releases/latest)**:

| File | For |
| --- | --- |
| `…-Setup.exe` | Installing it |
| `…-Portable.exe` | Running it without installing |
| `…-Unpacked.zip` | Unpacking it yourself |

The app is not signed, so Windows may show a SmartScreen notice the first time. `SHA256SUMS.txt` in the release has the checksums.

### 📱 Phones

Viewing glyphs, testing, comparing and exporting work well in a phone's browser. The Studio opens there too, but drawing letters is much easier with a mouse or a pen on a bigger screen. There is no separate Android app yet; use the install button in Chrome.

---

## Features

### 💎 Glyphs

![Every glyph of a font in a grid](public/guide-img/glyphs.jpg)

* Every character as a card, by Unicode block. Search by character, text, code, range or name.
* Ligatures, conjuncts and alternates, which have no code of their own: **Show all glyphs** adds them, each with the text that makes it (ক্ষ), and they export under that name.
* Save one glyph, a selection, a block or the whole font as SVG or PNG (1× to 8×), with file names and folders the way you want them.
* An inspector with metrics, points, codes and names. Copy a glyph as SVG, PNG or a React component.
* Move, scale, turn and style glyphs, find those cut off by their canvas and fix them in one go.
* Colour fonts (COLR/CPAL) in colour.

### ✏️ Studio

Make a font from nothing or change one you have. Projects are saved on your device as you work, with undo and redo.

![The letters of a font in the Studio, with scripts and sections at the left](docs/screenshots/studio-font.jpg)

**How a font is made here**

1. **Start.** Choose the languages. The Studio sets up the letters, proportions and rules, and the **Progress** page names the letter to draw next.
2. **Draw.** Open a letter and use the pen, brush, pencil or shapes, or trace a photo. A pale letter behind the drawing shows where things sit. **Ways to draw**, on the drawing itself, changes from one way to another at any time.
3. **Do repeated work once.** On the **Forms** page one shape and one dot become ب ت ث پ, and the joining forms, conjuncts and ligatures of your script are made with their rules.
4. **Space and kern**, one letter at a time or all together.
5. **Check and export.** The Studio lists what is missing or wrong, with a fix for each, and saves TTF, OTF or WOFF2.

Back and Forward in the title bar (`Alt+←`, `Alt+→`, or the browser's own buttons) go one step at a time, to the page and place where you were. The arrow beside them lists the last places. In Metrics and Kerning modes the Alt keys space and kern the letter instead, so use the arrows at the top left or the browser's own there.

![The Forms page: one bowl, one dot, and the Arabic letters made from them](docs/screenshots/studio-forms.jpg)

* **Forms page.** Its tools change with the script, and also appear above the letters when you choose a script or a Unicode block.
  * *Every script:* shared shapes, ligatures typed as they are written, and places for marks.
  * *Arabic, Persian, Urdu and others that join:* one dotless shape with dots, small tah, hamza or madda set on it; drag the dots on one letter or on all of its shape; first, middle and last forms begun from the letter you drew.
  * *Bengali, Devanagari and other Indic and Southeast Asian scripts:* half forms, below forms, reph and phala, and everyday conjuncts.
  * *Korean:* syllables built from the 51 jamo. *Chinese and Japanese:* characters put together from parts (明 = ⿰日月) and vertical forms.

* **Easy to begin.** Pick from 493 languages and 166 scripts; the Studio sets up the letters, proportions, joining forms and places for the marks, and names the letter to draw next.
* **Calligraphy.** More than forty brushes, from a reed pen to an ink brush, each with its own width, angle, edge, ends and answer to pen pressure. Change one and save it as your own.
* **Drawing.** Pen, brush, pencil, shapes, knife, stem tool, tracing, layers, guides and parts, with keys that FontLab users know.
* **A steady hand.** Hold still at the end of a stroke and it becomes a true line, arc or circle, or let every stroke tidy itself. Lay rulers of eight shapes and draw along them, mirror what you draw, and set outlines on a phone by tapping points.
* **Strokes that stay live.** Change the width, angle, brush or path of a painted stroke later, in one letter or the whole font. Ends of strokes, stretching parts and patterns along a path follow in the same way.
* **Design page.** Headline styles, vowel signs as wide as their letter, several forms of a letter in turn, forms for word starts and ends, a check of joins, cursive attachment, kashida, an optical check, ornaments, sliders for flourish, ink and shake, and a poster of your font.
* **Colour.** Layers and gradients, with plain colours inside for apps that cannot show gradients.
* **From paper.** Photograph letters one by one or a whole notebook page, and each becomes an outline in its place.

![A Bangla conjunct beside the letters it is made of](docs/screenshots/studio-conjuncts.jpg)

* **Conjuncts.** Build a conjunct from its letters, with both on screen, or draw it by hand. The joining rule is made for you, and a test tries about 280 everyday Bangla conjuncts.
* **Spacing and kerning.** Space a letter with one key, kern pairs by eye or automatically, for any script.
* **Bold, Italic and other weights.** Made from the letters you drew in one step, from Light to Black, upright or italic. Adjust them, download the family together, or open a style to finish it by hand.
* **OpenType features.** Rules, feature code, kerning of three letters, mark positions, classes and a shaping trace.
* **Every script.** Joining forms for Arabic and others, Indic and Southeast Asian clusters, Hangul syllables from jamo, vertical forms for East Asia.
* **Join two fonts** with their shaping rules and kerning, matched in size.
* **Variable fonts** from static styles, and static fonts from variable ones.
* **Colour fonts**, small caps, and changes to a whole family at once. Scripts in JavaScript and sets of actions, with ready-made ones to start from: figures of one width, dashes from the hyphen, what a text needs that the font lacks.
* **Check and fix.** Finds clipped glyphs, missing characters, broken conjuncts and wrong outlines, with a fix for each. Checks for a font you want to send to Google Fonts can be switched on, and the whole result can be saved as a page.
* **Versions and backups.** Keep versions of a font and compare them side by side, or back up all projects in one ZIP. After an export the Studio tells which letters, spacing and rules have changed since, and writes it in the font log if you like.
* **Your own files.** In Chrome and Edge on a computer, `Ctrl+S` saves the project into the same `.gsx` file each time, a UFO folder for Git gets only the files that changed, and a font installed on the computer opens from a list.
* **Export** as TTF, OTF, WOFF2, a web kit or UFO (all masters with a designspace), with a choice of hinting. Also a specimen page, a pack to try the font in other apps, and a font of 256 places for old programs without Unicode, by a code table you bring. On a phone the file can be shared straight to another app.

### ✍️ Type Tester and 🆚 Compare

![Type Tester with a waterfall of sizes](docs/screenshots/type-tester.png)

* Your own text in several fonts: list, overlay or waterfall, with OpenType features on and off.
* Text is shaped with HarfBuzz, so Bengali and other complex scripts show exactly.
* Two fonts side by side: text, glyphs, coverage, metrics and features, with a report to download.
* Save as SVG or PNG.

### 📊 Overview

* Coverage by language and Unicode block, features, axes, metrics and names.
* Every kerning pair, with a CSV download, and a specimen sheet to print.

### 🛠️ For websites and apps

* Webfont kit: WOFF2, WOFF, CSS and a demo page.
* Subsets with HarfBuzz that keep shaping rules and kerning.
* Icon packs (SVG, sprite, React, CSS) and sprite sheets with JSON.
* A notice when a font's embedding setting restricts these uses.

Press `?` in the app for the keyboard shortcuts.

---

## Privacy

Fonts, drawings and photos are read inside your browser and stay on your device. There is no account, no server that receives them and no tracking. Clearing the browser's data removes saved projects, so keep a project file or a backup of anything you care about.

## How it is built

React and Vite, with opentype.js, HarfBuzz, Skia PathKit and Google's woff2 running locally, much of it as WebAssembly. The Studio has a font engine of its own. [`ARCHITECTURE.md`](ARCHITECTURE.md) explains all of it.

## Contributing

Found a bug, or have an idea? [Open an issue](https://github.com/MSSakib03/GlyphScopeX/issues) or send a pull request. If the tool helps you, a ⭐ helps others find it.

## Licence

[GNU General Public License v3.0](LICENSE.md) or later. Fonts you draw with it are yours. Kolmi, the Bangla font in `fonts/kolmi`, is under the [SIL Open Font License 1.1](fonts/kolmi/OFL.txt).

The order of the conjuncts is counted from the text of Wikipedia ([Wikimedia dumps](https://dumps.wikimedia.org), [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)); only the counts are in `src/data/conjunctCounts.json`, made by `tools/count-conjuncts.py`.

Made by **[MS Sakib](https://github.com/MSSakib03)**
