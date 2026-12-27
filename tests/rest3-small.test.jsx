// The app's own questions, a curl that keeps the stroke, one stem for two letters, and which letters follow a part.
import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'node:fs';
import React from 'react';
import { renderToString } from 'react-dom/server';
import * as opentype from 'opentype.js';
import { openProject, resolveContours } from '../src/fontlab/engine/project.js';
import { setOutline } from '../src/fontlab/engine/edits.js';
import { loadPathOps } from '../src/fontlab/engine/pathops.js';
import { curl } from '../src/fontlab/engine/curl.js';
import { exactBounds } from '../src/fontlab/engine/outline.js';
import { inkArea } from '../src/fontlab/engine/designOps.js';
import { strokeWeight } from '../src/fontlab/engine/stems.js';
import { addPiece, changePieces, livePieces, partPiece } from '../src/fontlab/engine/live.js';
import { makePart, usePartIn as putPartIn } from '../src/fontlab/engine/sharedParts.js';
import { oneStem, presetFor } from '../src/fontlab/engine/conjunctBuilder.js';
import { presetIn } from '../src/fontlab/engine/conjunctStyle.js';
import { followText } from '../src/studio/followText.js';
import AskWindow from '../src/studio/AskWindow.jsx';

let kolmi; const at = (p, ch) => p.glyphs.findIndex(g => g.unicodes.includes(ch.codePointAt(0)));
beforeAll(async () => { await loadPathOps(); const b = fs.readFileSync(new URL('../fonts/kolmi/dist/Kolmi-Regular.ttf', import.meta.url)); kolmi = await openProject(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), { parseCff: (x) => opentype.parse(x), fileName: 'k.ttf' }); });
const BAR = [[[0, 0], [0, 600], [60, 600], [60, 0]].map(([x, y]) => ({ x, y, on: true }))];

describe('a part curled more or less', () => {
  it('bends, keeps its thickness and its ink, and one end stays', () => { const c = curl(BAR, 90); const b = exactBounds(c); expect(b.xMin).toBeLessThan(-300); expect(Math.abs(inkArea(c) - 36000)).toBeLessThan(900); expect(c.flat().some(q => Math.hypot(q.x, q.y) < 3)).toBe(true); expect(exactBounds(curl(BAR, -90)).xMax).toBeGreaterThan(360); const far = exactBounds(curl(BAR, 60, { far: true })); expect(far.yMax).toBeGreaterThan(598); expect(curl(BAR, 0)).toBe(BAR); expect(strokeWeight(curl(BAR, 30))).toBeGreaterThan(50); });
  it('is kept with the part, and taken back to what it was', () => { const n = at(kolmi, 'র'); let p = addPiece(kolmi, n, partPiece(kolmi, kolmi.glyphs[at(kolmi, 'l')].name, { x: 100, y: 0 })); const plain = p.glyphs[n].contours; p = changePieces(p, [n], it => (it.kind === 'part' ? { ...it, curl: 60 } : it)); expect(p.glyphs[n].contours).not.toEqual(plain); expect(livePieces(p.glyphs[n]).at(-1).item.curl).toBe(60); expect(changePieces(p, [n], it => ({ ...it, curl: undefined })).glyphs[n].contours).toEqual(plain); });
});
describe('one stem for both', () => { it('where two Bangla letters allow it, else as usual', () => { expect(oneStem('ন্ন')).toBe('stack'); expect(oneStem('শ্চ')).toBe('shared'); expect(oneStem('ক্ত')).toBe(null); expect(presetIn('ব্ব', 'usual')).toBe('side'); expect(presetIn('ব্ব', 'shared')).toBe('stack'); expect(presetIn('ক্ত', 'shared')).toBe(presetFor('ক্ত')); }); });
describe('what follows a part', () => {
  it('is said in words', () => { const n = at(kolmi, 'n'); const made = makePart(kolmi, n, [0], 'arch'); let p = made.project; const gid = p.glyphs.findIndex(g => g.name === made.name); expect(followText(p, gid)).toBe('1 letter follows “arch”: n'); p = putPartIn(setOutline(p, at(p, 'h'), { contours: [BAR[0].map(q => ({ ...q, x: q.x - 200 }))], components: [] }), made.name, [at(p, 'h')], n).project; expect(followText(p, gid)).toMatch(/^2 letters follow “arch”: /); expect(followText(p, n)).toBe(null); expect(resolveContours(p, n).length).toBeGreaterThan(0); });
});
describe('a question', () => { it('has a name, a text and the safe answer first', () => { const html = renderToString(<AskWindow title="Delete 3 glyphs?" text="Undo brings them back." yes="Delete" danger onAnswer={() => {}} />); expect(html).toContain('role="alertdialog"'); expect(html.indexOf('Cancel')).toBeLessThan(html.indexOf('Delete</button>')); }); it('no window of the browser is left in the pages', () => { const files = fs.readdirSync(new URL('../src/studio', import.meta.url)).filter(f => /jsx?$/.test(f) && f !== 'StudioEditor.jsx'); files.forEach(f => expect(fs.readFileSync(new URL(`../src/studio/${f}`, import.meta.url), 'utf8')).not.toMatch(/window\.(confirm|prompt|alert)\(/)); }); });
