// What a variable font cannot vary of the kerning, marks and moves of a master is said on the page where the master came in, and when the font is made.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';

const h = vi.hoisted(() => { globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} }; return { cells: [], at: 0, said: [] }; });
vi.mock('react', async (load) => { // a page as a plain function: its hooks keep what they hold in `cells`
  const real = await load(); const cell = (make) => { const i = h.at++; h.cells[i] ??= make(); return h.cells[i]; };
  const hooks = { useState: (v) => { const c = cell(() => { const s = { v: typeof v === 'function' ? v() : v }; s.set = (n) => { s.v = typeof n === 'function' ? n(s.v) : n; }; return s; }); return [c.v, c.set]; }, useRef: v => cell(() => ({ current: v })), useMemo: f => { h.at++; return f(); }, useEffect: () => { h.at++; }, useDeferredValue: v => v, useId: () => 'i' };
  hooks.useCallback = f => hooks.useMemo(() => f); hooks.useLayoutEffect = hooks.useEffect; return { ...real, ...hooks, default: { ...real.default, ...hooks } };
});
vi.mock('react-hot-toast', () => ({ default: Object.assign((m) => { h.said.push(m); }, { error(m) { h.said.push(m); }, success(m) { h.said.push(m); }, loading() {}, dismiss() {} }) }));
import * as opentype from 'opentype.js';
import MastersPage from '../src/studio/MastersPage.jsx';
import { compileProject, openProject } from '../src/fontlab/engine/project.js';
import { applyFea, parseFea } from '../src/fontlab/engine/fea.js';
import { leftOutSay, leftOutWords } from '../src/fontlab/leftOut.js';
import { boxFont, spelled } from './fea-font.helper.js';

const all = (n, out = []) => { if (Array.isArray(n)) n.forEach(x => all(x, out)); else if (n && typeof n === 'object' && n.props) { out.push(n); Object.values(n.props).forEach((v) => { if (v && typeof v === 'object') all(v, out); }); } return out; };
const words = (n) => (n === null || n === undefined || typeof n === 'boolean' ? '' : Array.isArray(n) ? n.map(words).join('') : typeof n === 'object' ? words(n.props?.children) : String(n));
const until = async (ok) => { for (let i = 0; i < 300 && !ok(); i++) await new Promise((go) => { setTimeout(go, 20); }); expect(ok()).toBeTruthy(); };
beforeEach(() => { h.cells = []; h.said.length = 0; });

const MARKS = 'markClass acutecomb <anchor 100 500> @TOP; feature mark { pos base [a A] <anchor 250 520> mark @TOP; } mark;';
/** The page with a project; a master is taken in from a font. */
const page = (p) => {
  const at = { project: p }; const draw = () => { h.at = 0; return all(MastersPage({ project: at.project, apply: (fn) => { at.project = fn(at.project); }, onOpenProject: async () => true, onShowGlyphs() {} })); };
  const press = (label) => draw().find(n => n.props.onClick && words(n.props.children).trim() === label).props.onClick();
  const take = async (bytes) => { draw().find(n => n.type === 'input' && n.props.type === 'file').props.onChange({ target: { files: [{ name: 'Bold.ttf', arrayBuffer: async () => bytes }] } }); await until(() => draw().some(n => /^Glyphs from/.test(words(n.props.children).trim()))); draw().find(n => n.type === 'input' && !n.props.type && n.props.value === 'Regular').props.onChange({ target: { value: 'Bold' } }); press('Add'); expect(at.project.design.masters.map(m => m.name)).toEqual(['Bold']); };
  return { at, draw, press, take, notice: () => draw().find(n => n.props.role === 'status')?.props.children };
};

describe('what stays as in the main master', () => {
  it('is said when the master comes and when the variable font is made', async () => {
    const f = await boxFont('latn'); const file = (p) => { const b = compileProject(p); return b.buffer ? b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) : b; };
    const marked = await openProject(file(applyFea(f, parseFea(spelled(MARKS), f))), { parseCff: b => opentype.parse(b) }); const o = page(marked);
    await o.take(file(f)); await until(o.notice); expect(words(o.notice())).toMatch(/stay as in Regular in every style, because the masters differ there: the places of some marks on their letters\. Bold as a font of its own has them as they came\./);
    h.said.length = 0; o.press('Make the variable font'); await until(() => h.said.length); expect(h.said[0]).toMatch(/The variable font is open.*the places of some marks on their letters\./);
  });
  it('is not said where all of it varies', async () => {
    const f = await boxFont('latn'); const o = page(f); const b = compileProject(f); await o.take(b.buffer ? b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) : b); await new Promise((ok) => { setTimeout(ok, 300); }); expect(o.notice()).toBeUndefined();
  });
  it('is one phrase for things of a kind, without the numbers of lookups', () => {
    expect(leftOutWords(['mark lookup 3', 'mark lookup 4', 'position lookup 2'])).toBe('the places of some marks on their letters and some moves of letters or marks that rules in context make'); expect(leftOutSay([], 'Regular')).toBe(''); expect(leftOutWords(['kerning that moves letters up or down, which has too many pairs'])).toMatch(/^kerning that moves letters up or down/);
  });
});
