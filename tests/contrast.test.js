// The colours text is set in outside the drawing: measured, so that a change of the palette shows here.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';

const css = fs.readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');
const [light, dark] = css.split(/\.dark\s*\{/);
const tone = (block, name) => block.match(new RegExp(`--${name}:\\s*(\\d+)\\s+(\\d+)\\s+(\\d+)`)).slice(1).map(Number);
const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const src = (f) => fs.readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');

describe('text on the colour of what is chosen', () => {
  // (in the dark theme a filled button is white with words in the ink, as on the first page: its words are `onpress`, never white)
  it('the words of a filled button read on brand 600 and on press in both themes (4.5 to 1 or more)', () => {
    for (const block of [light, dark]) for (const on of ['brand-600', 'press']) expect(contrast(tone(block, 'onpress'), tone(block, on))).toBeGreaterThanOrEqual(4.5);
  });
  it('no class list sets white words on brand 500 or 600, or on press: in the dark theme these are white themselves', () => {
    const files = fs.readdirSync(new URL('../src', import.meta.url), { recursive: true }).filter(f => /\.jsx?$/.test(f)).map(f => f.replaceAll('\\', '/'));
    const bad = files.flatMap(f => (src(f).match(/'[^'\n]*'|"[^"\n]*"/g) || []).filter(c => /(^|[\s'"])!?bg-(brand-[56]00|press)(?=[\s'"])/.test(c) && /(^|[\s'"])!?text-white(?=[\s'"])/.test(c)).map(c => `${f}: ${c.slice(0, 80)}`));
    expect(files.length).toBeGreaterThan(200); expect(bad).toEqual([]);
  });
  it('the red of a button that deletes reads on its pale ground', () => {
    const red700 = [185, 28, 28]; const red50 = [254, 242, 242]; expect(contrast(red700, red50)).toBeGreaterThanOrEqual(4.5); expect(src('components/UIComponents.jsx')).toMatch(/danger: "bg-red-50 text-red-700/);
  });
});

describe('a finger gets 40 px in the windows and on the Forms page', () => {
  it('the rule is there for a touch screen, and the export window, the box of commands, the versions window and Forms ask for it', () => {
    expect(css).toMatch(/@media \(pointer: coarse\)[^{]*\{\s*\.touch-40 button[^}]*min-height: 40px/);
    for (const f of ['studio/ExportDialog.jsx', 'studio/CommandPalette.jsx', 'studio/VersionsPanel.jsx', 'studio/FormsTab.jsx']) expect(src(f), f).toMatch(/touch-40 /);
  });
  it('the versions window is drawn in the page, not inside the side panel (on a phone that panel lies under the bars)', () => {
    const v = src('studio/VersionsPanel.jsx'); expect(v).toMatch(/return createPortal\(\(/); expect(v).toMatch(/\), document\.body\);/);
  });
});
