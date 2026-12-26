// The colours text is set in outside the drawing: measured, so that a change of the palette shows here.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';

const css = fs.readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');
const [light, dark] = css.split(/\.dark\s*\{/);
const tone = (block, name) => block.match(new RegExp(`--${name}:\\s*(\\d+)\\s+(\\d+)\\s+(\\d+)`)).slice(1).map(Number);
const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const WHITE = [255, 255, 255];
const src = (f) => fs.readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');

describe('text on the colour of what is chosen', () => {
  it('white reads on brand 600 in both themes (4.5 to 1 or more)', () => {
    expect(contrast(WHITE, tone(light, 'brand-600'))).toBeGreaterThanOrEqual(4.5); expect(contrast(WHITE, tone(dark, 'brand-600'))).toBeGreaterThanOrEqual(4.5);
  });
  it('white does not read well enough on the dark theme’s brand 500, so no chosen row is set on it', () => {
    expect(contrast(WHITE, tone(dark, 'brand-500'))).toBeLessThan(4.5);
    for (const f of ['studio/ElementsPanel.jsx', 'studio/FontMapPanel.jsx', 'studio/ConjunctTab.jsx', 'studio/CommandPalette.jsx', 'studio/VersionsPanel.jsx', 'studio/StudioTour.jsx', 'studio/PageWhat.jsx']) expect(src(f)).not.toMatch(/text-white dark:bg-brand-500/);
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
