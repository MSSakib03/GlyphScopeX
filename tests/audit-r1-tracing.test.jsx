// What the audit of tracing found: each of these went wrong before.
import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import * as opentype from 'opentype.js';
import { createFont } from '../src/fontlab/engine/newFont.js';
import { modelLine } from '../src/fontlab/engine/modelLine';
import { letterSpan, pageScale } from '../src/fontlab/engine/pictureFit';
import { nextTake, otherTakes } from '../src/fontlab/engine/sheetTakes';
import { keepVersion, MAX_VERSIONS } from '../src/fontlab/engine/versions';
import { preparePicture, toMask } from '../src/fontlab/engine/tracePrep';
import { segmentSheet } from '../src/fontlab/engine/imageTrace';
import { sheetFrom } from '../src/fontlab/engine/traceSheet';
import { newestWins, sliderLevel } from '../src/studio/traceFlow';
import { NO_EDITS, boxKey, columnSheet, isChanged, leaveOutItem, putBackItem, retypeItem, reviewOf, splitItem } from '../src/studio/traceReview';
import { Choice } from '../src/studio/traceUi';
import { letter, paint } from './trace-bitmaps';

const tick = () => new Promise((r) => { setTimeout(r, 0); });
const page = (w, h, rects) => { const m = new Uint8Array(w * h); rects.forEach(([x0, y0, x1, y1]) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) m[y * w + x] = 1; }); return m; };

describe('the ink sliders', () => {
  it('the level that was found is taken over without the ink weight, which is added to it again', () => {
    const l = letter('n', 110, 300, 160); const p = preparePicture(paint(360, 400, l.shapes, { blur: 2 }), { straighten: false, calm: 0 }); const same = (a, b) => a.every((v, i) => v === b[i]);
    for (const weight of [-40, 0, 35]) {
      const auto = toMask(p.grey, p.width, p.height, { level: 'auto', weight }); const byHand = toMask(p.grey, p.width, p.height, { level: sliderLevel(auto.level, weight), weight });
      expect(byHand.level).toBe(auto.level); expect(same(byHand.mask, auto.mask)).toBe(true);
    }
    expect(sliderLevel(300)).toBe(250); expect(sliderLevel(3)).toBe(5);
  });
});

describe('jobs that are no longer wanted', () => {
  it('drop: what waits is not begun, the answer of what runs is not told, and a new one goes on as usual', async () => {
    const q = newestWins(); const got = []; const gates = []; const job = (n) => () => { got.push(`began ${n}`); return new Promise((r) => { gates.push(() => r(n)); }); };
    q.ask(job(1), a => got.push(a)); q.ask(job(2), a => got.push(a)); q.drop(); gates[0](); await tick(); expect(got).toEqual(['began 1']); expect(q.busy()).toBe(false);
    q.ask(job(3), a => got.push(a)); gates[1](); await tick(); expect(got).toEqual(['began 1', 'began 3', 3]);
  });
});

describe('a box of a column or of square signs', () => {
  it('that was left out can be taken in again', () => {
    const seg = segmentSheet(page(100, 300, [[20, 10, 80, 70], [20, 110, 80, 170], [20, 210, 80, 270]]), 100, 300, { direction: 'ttb', square: true }); const see = (e) => reviewOf(columnSheet(seg, ['一', '二'], e.out), e);
    const e = leaveOutItem(NO_EDITS, see(NO_EDITS), 0); const rv = see(e); const it0 = rv.items[0];
    expect(rv.items.map(it => it.letter)).toEqual([null, '一', '二']); expect(it0.out).toBe(true);
    expect(it0.atoms[0].note).not.toBe('left out'); // (the button that takes it in again is closed for a shape the engine itself left out)
    expect(isChanged(it0)).toBe(true); expect(see(putBackItem(e, rv, 0)).items.map(it => it.letter)).toEqual(['一', '二', null]);
  });
});

describe('a box cut twice on a page read from the right', () => {
  it('the letter typed for a part stays with the half that is read first', () => {
    const mask = page(400, 80, [[20, 20, 320, 60]]); const sheet = sheetFrom({ mask, grey: null, width: 400, height: 80, level: 128 }, { text: 'ا', rtl: true, trace: false }); const key = boxKey(sheet.boxes[0]);
    let e = splitItem(NO_EDITS, sheet, reviewOf(sheet), 0, 170); let rv = reviewOf(sheet, e); expect(rv.items.map(it => it.x0)).toEqual([170, 20]);
    e = retypeItem(e, rv, 1, 'ب'); rv = reviewOf(sheet, e); e = splitItem(e, sheet, rv, 1, 90); rv = reviewOf(sheet, e);
    expect(rv.items.map(it => [it.x0, it.letter])).toEqual([[170, 'ا'], [90, 'ب'], [20, null]]); expect(Object.keys(e.typed)).toEqual([`${key}#1`]);
  });
});

describe('another drawing of a letter from the sheet', () => {
  it('comes also when the list of versions is full, and none is lost', () => {
    const sq = (n) => [[{ x: 0, y: 0, on: true }, { x: 0, y: n, on: true }, { x: n, y: n, on: true }]]; let p = { upm: 1000, glyphs: [{ unicodes: [97], advance: 500, contours: sq(100) }] };
    const draw = (n) => { p = { ...p, glyphs: [{ ...p.glyphs[0], contours: sq(n) }] }; };
    p = keepVersion(p, 0, 'Another from the sheet', { now: 1 }).project; for (let i = 1; i < MAX_VERSIONS; i++) { draw(200 + i); p = keepVersion(p, 0, `V${i}`, { now: 1 }).project; } draw(900);
    const q = nextTake(p, 0, { now: 2 }); expect(q.glyphs[0].contours[0][1].y).toBe(100); expect(q.glyphs[0].meta.versions).toHaveLength(MAX_VERSIONS); expect(otherTakes(q.glyphs[0])).toHaveLength(1);
    const back = nextTake(q, 0, { now: 3 }); expect(back.glyphs[0].contours[0][1].y).toBe(900); expect(otherTakes(back.glyphs[0])).toHaveLength(1);
  });
});

describe('where a sign stands', () => {
  it('signs above, on the line and below, as the fonts of each script have them', async () => {
    const p = await createFont({ family: 'T', metrics: { ascender: 900, descender: -300, lineGap: 0, xHeight: 500, capHeight: 700 }, cps: [0x915], opentype }); const { top } = letterSpan(p, 0x915); const of = (ch) => letterSpan(p, ch.codePointAt(0));
    for (const ch of ['\u0947', '\u0948', '\u0945', '\u0A47', '\u0A4B', '\u0A70', '\u0A71', '\u0AC7', '\u0AC8', '\u0B3F', '\u0BCD', '\u0D4D']) expect(of(ch).bottom, ch).toBeGreaterThan(top); // े ै ॅ ੇ ੋ ੰ ੱ ે ૈ ି ் ്
    for (const ch of ['\u0C4D', '\u0CCD']) expect(of(ch).bottom, ch).toBeGreaterThan(top / 2); // ్ ್
    for (const ch of ['\u0BC1', '\u0C41', '\u0CC1']) expect(of(ch), ch).toEqual({ bottom: 0, top }); // ு ు ು stand beside the letter
    for (const ch of ['\u0941', '\u094D', '\u09C1', '\u09CD', '\u0A41', '\u0AC1', '\u0B41']) expect(of(ch).top, ch).toBeLessThan(0); // ु ् ু ্ ੁ ુ ୁ
    expect(of('\u09C7')).toEqual({ bottom: 0, top }); expect(of('\u0D41').bottom).toBeLessThan(0); expect(of('\u0D41').top).toBe(top);
    expect(pageScale(p, [{ cp: 0x947, box: { y0: 0 }, baseline: 200 }])).toBeNull(); // a sign above the letter says nothing of the size of the page
  });
});

describe('a small ring', () => {
  it('with few places is steadied without an end to it', () => {
    for (const n of [8, 10, 12]) { const R = 400; const pts = Array.from({ length: n + 1 }, (_, i) => ({ x: R * Math.cos((2 * Math.PI * i) / n), y: R * Math.sin((2 * Math.PI * i) / n) })); pts[n] = { ...pts[0] }; const out = modelLine(pts, 300); expect(out.length).toBeGreaterThan(5); expect(out.every(q => Number.isFinite(q.x) && Number.isFinite(q.y))).toBe(true); }
  });
});

describe('the choices of a tracing window', () => {
  it('are one stop for Tab: the one that is taken', () => {
    const html = renderToString(<Choice label="Trace as" value="b" onChange={() => {}} options={[{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }]} />);
    expect(html.match(/tabindex="0"/g)).toHaveLength(1); expect(html).toMatch(/aria-checked="true" tabindex="0"/i); expect(html).toMatch(/aria-checked="false" tabindex="-1"/i);
  });
});
