// Faults found by going through the Studio's window, its commands, the font table and the new-font pages line by line.
import { describe, expect, it, vi } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import * as opentype from 'opentype.js';
import { makeTestFontBuffer } from './fixture.js';
import { openProject } from '../src/fontlab/engine/project.js';
import { putGlyph, setOutline } from '../src/fontlab/engine/edits.js';
import { placeMarks, scriptsWithMarks } from '../src/fontlab/engine/anchors.js';
import { setMeta } from '../src/fontlab/engine/source.js';
import { addMaster, masterAsProject, setMasterGlyph } from '../src/fontlab/engine/masters.js';
import { addLayer, layersOf, onGlyph } from '../src/fontlab/engine/layers.js';
import { clearBackground, commandForKey, emptyGlyph, enterTaken } from '../src/studio/commands.js';
import { simplifyOutline, smoothCurves, tidyOutline } from '../src/studio/pointEdits.js';
import { packTabs, restoreTabs } from '../src/studio/glyphTabs.js';
import { arrowStep } from '../src/studio/windowed.js';
import { noPanelOn } from '../src/studio/viewStart.js';
import { kindOfTypes } from '../src/studio/typeFacts.js';
import { typesOf } from '../src/fontlab/engine/fontTypes.js';
import AreaShell from '../src/studio/AreaShell.jsx';
import QuickStart from '../src/studio/QuickStart.jsx';
import FontTab from '../src/studio/FontTab.jsx';
import FontMapPanel from '../src/studio/FontMapPanel.jsx';

vi.mock('../src/studio/trail', () => ({ trail: { back() {}, forward() {}, list: () => [], record() {} }, useTrail: () => ({ behind: null, ahead: null }), useBackCloses() {} }));

const font = () => openProject(makeTestFontBuffer(), { parseCff: b => opentype.parse(b) });
const box = (x, y, s) => [{ x, y, on: true }, { x, y: y + s, on: true }, { x: x + s, y: y + s, on: true }, { x: x + s, y, on: true }];
const letterA = (p) => p.glyphs.findIndex(g => g.unicodes.includes(0x41));

describe('the outline commands on TrueType curves', () => {
  // a round shape of quadratic curves, with a needless point on its upper side
  const round = [{ x: 0, y: 250, on: true }, { x: 0, y: 500, on: false }, { x: 200, y: 500, on: true }, { x: 250, y: 500, on: true }, { x: 300, y: 500, on: true }, { x: 500, y: 500, on: false }, { x: 500, y: 250, on: true }, { x: 500, y: 0, on: false }, { x: 250, y: 0, on: true }, { x: 0, y: 0, on: false }];
  it('Tidy and Simplify work on them: they stopped with an error', () => {
    const res = tidyOutline([round]); expect(res.contours[0].filter(q => q.on).length).toBe(5); expect(res.removed).toBe(1);
    expect(simplifyOutline([round], null, 30).after).toBe(5);
  });
  it('Harmonise leaves them alone, and says that nothing had to change', () => { const cs = [round]; const res = smoothCurves(cs); expect(res.contours).toBe(cs); expect(res.moved).toBe(0); });
  it('Harmonise still balances a contour that has both kinds of curves', () => {
    const mixed = [{ x: 0, y: 0, on: true }, { x: 0, y: 90, on: false, cubic: true }, { x: 80, y: 100, on: false, cubic: true }, { x: 100, y: 100, on: true }, { x: 200, y: 100, on: false }, { x: 200, y: 0, on: true }];
    const res = smoothCurves([mixed]); expect(res.moved).toBeGreaterThan(0); expect(res.contours[0]).toHaveLength(mixed.length);
  });
});

describe('Empty this glyph and Clear the background', () => {
  it('a letter that is emptied is empty in every master', async () => {
    let p = await font(); const A = letterA(p); p = setOutline(p, A, { contours: [box(0, 0, 100)] });
    p = addMaster(p, { name: 'Bold', location: { wght: 700 }, axis: { tag: 'wght', name: 'Weight', default: 400 } }).project; p = setMasterGlyph(p, A, 'Bold', { contours: [box(0, 0, 200)], advance: 700 });
    const q = emptyGlyph(p, A).project; expect(q.glyphs[A].contours).toEqual([]); expect(masterAsProject(q, 'Bold').glyphs[A].contours).toEqual([]);
  });
  it('the background that goes is one that holds a drawing and is not locked', async () => {
    let p = await font(); const A = letterA(p);
    p = onGlyph(p, A, g => addLayer(g, { kind: 'sketch' })); p = onGlyph(p, A, g => addLayer(g, { kind: 'sketch', contours: [box(1, 1, 50)] })); // an empty sketch lies under the drawn one
    const after = layersOf(clearBackground(p.glyphs[A])).filter(l => l.kind === 'sketch'); expect(after).toHaveLength(1); expect(after[0].contours).toHaveLength(0);
    const g = p.glyphs[A]; const locked = { ...g, meta: { ...g.meta, layers: g.meta.layers.map(l => (l.kind === 'sketch' ? { ...l, lock: true } : l)) } }; expect(clearBackground(locked)).toBe(locked);
  });
});

describe('Place the marks on every letter', () => {
  it('works while a letter that others are built from is empty: it stopped without a word', async () => {
    let p = await font(); const A = letterA(p); p = setOutline(p, A, { contours: [box(0, 0, 500)] });
    const acute = putGlyph(p, { unicodes: [0x301] }); p = setOutline(acute.project, acute.gid, { contours: [box(200, 550, 60)] });
    const both = putGlyph(p, { unicodes: [0xC1] }); const part = (glyph, dx = 0) => ({ glyph, dx, dy: 0, a: 1, b: 0, c: 0, d: 1 });
    p = setMeta(setOutline(both.project, both.gid, { contours: [], components: [part(A), part(acute.gid)] }), [both.gid], { recipe: 'A+acute' });
    expect(placeMarks(p, scriptsWithMarks(p)).bases).toBeGreaterThan(0);
    const q = emptyGlyph(p, A).project; expect(placeMarks(q, scriptsWithMarks(q)).bases).toBeGreaterThan(0);
  });
});

describe('keys', () => {
  const field = { tagName: 'INPUT', type: 'text' };
  const cmds = [{ id: 'pictures', keys: 'Alt+U' }, { id: 'snap', keys: 'Alt+S' }, { id: 'map', keys: 'Alt+[' }, { id: 'own-tab', keys: 'Ctrl+Enter' }];
  const key = (k, code, more = {}) => ({ key: k, code, altKey: true, ctrlKey: false, metaKey: false, shiftKey: false, target: field, ...more });
  it('Option writes characters in a text on a Mac', () => {
    [['ß', 'KeyS'], ['“', 'BracketLeft'], ['Dead', 'KeyU']].forEach(([k, code]) => expect(commandForKey(cmds, key(k, code), true)).toBe(null));
    expect(commandForKey(cmds, key('ß', 'KeyS', { target: { tagName: 'BODY' } }), true)?.id).toBe('snap'); // on the canvas it is the command
    expect(commandForKey(cmds, key('s', 'KeyS'), false)?.id).toBe('snap'); // and on a PC in a text too
  });
  it('Ctrl+Enter is a command on every page, Enter alone only in the table of glyphs', () => {
    const on = (target, ctrlKey) => ({ key: 'Enter', ctrlKey, metaKey: false, target }); const canvas = { tagName: 'svg', closest: () => null }; const button = { tagName: 'BUTTON', closest: () => ({}) };
    expect(enterTaken(on(canvas, true), false)).toBe(false); expect(enterTaken(on(field, true), false)).toBe(true);
    expect(enterTaken(on(canvas, false), false)).toBe(true); expect(enterTaken(on(canvas, false), true)).toBe(false); expect(enterTaken(on(button, false), true)).toBe(true);
  });
  it('Alt with an arrow is not a step in the font table', () => {
    expect(arrowStep({ key: 'ArrowLeft', altKey: true }, 9)).toBe(0); expect(arrowStep({ key: 'ArrowLeft' }, 9)).toBe(-1); expect(arrowStep({ key: 'ArrowDown' }, 9)).toBe(9); expect(arrowStep({ key: 'a' }, 9)).toBe(0);
  });
});

describe('panels and tabs', () => {
  it('the preview is refused only where the problems take its place', () => {
    expect(noPanelOn('text').preview).toBe(null); expect(noPanelOn('text', { problems: true }).preview).toBe('close the problems first'); expect(noPanelOn('text', { low: true }).preview).toMatch(/too low/);
    expect(noPanelOn('kerning').map).toBeTruthy(); expect(noPanelOn('text').map).toBe(null); expect(noPanelOn('font').inspector).toBe(null);
  });
  it('the tab Draw comes back to is kept over a reload', async () => {
    const p = await font(); const A = letterA(p); const fixed = [{ id: 'progress', type: 'progress' }, { id: 'font', type: 'font' }];
    const ui = { active: 'kerning', current: A, tool: 'pen', lastDraw: 'g1', tabs: [...fixed, { id: 'g1', type: 'text', text: '/?', mode: 'draw', glyphWindow: true, gid: A, pinned: true }, { id: 'kerning', type: 'kerning' }] };
    const o = { glyphs: p.glyphs, fixed, pages: ['kerning'], tools: ['pen'] };
    expect(restoreTabs(packTabs(ui, p.glyphs), o).lastDraw).toBe('g1'); expect(restoreTabs({ ...packTabs(ui, p.glyphs), lastDraw: 'gone' }, o).lastDraw).toBe(undefined);
  });
  it('a phone can choose the script the forms are for', async () => {
    const html = renderToString(<AreaShell area="forms" tab={{ id: 'forms', type: 'forms' }} project={await font()} clusters={false} onPart={() => {}} onPages={() => {}} head={<b>which script</b>}>page</AreaShell>);
    expect(html.split('which script')).toHaveLength(3); // once in the list at the left, once in the row of a phone
  });
});

describe('the font table and the font map', () => {
  it('a group that is gone leaves all glyphs, not an empty table', async () => {
    const p = await font(); const order = p.glyphs.map((_, i) => i); const html = (group) => renderToString(<FontTab project={p} tab={{ id: 'font', type: 'font', group }} setTab={() => {}} sel={new Set()} setSel={() => {}} current={null} order={order} onOpen={() => {}} />);
    ['missing', 'flag:#ef4444', 'tag:gone'].forEach((g) => { const out = html(g); expect(out).not.toContain('No glyph matches.'); expect(out).toContain('data-glyph="1"'); });
  });
  it('the letter in view is named as such in the font map', async () => {
    const p = await font(); const order = p.glyphs.map((_, i) => i); const html = renderToString(<FontMapPanel project={p} order={order} current={2} onPick={() => {}} />);
    expect(html.match(/aria-current="true"/g)).toHaveLength(1);
  });
});

describe('a new font', () => {
  it('Latin beside another script does not make both monospaced', () => {
    expect(typesOf('Latn').find(x => x.id === 'mono').kind).toBe('mono');
    expect(kindOfTypes({ Latn: 'mono' })).toBe('mono'); expect(kindOfTypes({ Latn: 'mono', Beng: typesOf('Beng')[0].id })).toBe('text'); expect(kindOfTypes({})).toBe('text');
  });
  it('the samples of the scripts are in a language a browser knows', () => {
    const html = renderToString(<QuickStart family="" setFamily={() => {}} picks={['lang:en']} onPicks={() => {}} setTypes={() => {}} begin="empty" setBegin={() => {}} setStart={() => {}} fontList={[]} count={1} />);
    expect(html).toContain('lang="zh-Hant"'); expect(html).toContain('lang="ja"'); expect(html).not.toMatch(/lang="(step:|mong-trad)/);
  });
});
