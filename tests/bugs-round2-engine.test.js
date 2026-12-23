import { describe, it, expect, beforeAll } from 'vitest';
import * as opentype from 'opentype.js';
import { createFont, fixedWidth, makeMonospaced } from '../src/fontlab/engine/newFont.js';
import { setKern, kernFor, validGlyphName } from '../src/fontlab/engine/kerning.js';
import { setKernGroup, setMeta, sourceOf } from '../src/fontlab/engine/source.js';
import { openProject, compileProject } from '../src/fontlab/engine/project.js';
import { addGlyph, clearGlyphs, setSpacing } from '../src/fontlab/engine/edits.js';
import { runScript } from '../src/fontlab/engine/scriptApi.js';
import { deletePoints } from '../src/fontlab/editorOps.js';
import { exactBounds, asLines, signedArea } from '../src/fontlab/engine/outline.js';
import { hasOverlaps, loadPathOps, removeOverlaps } from '../src/fontlab/engine/pathops.js';
import { PATTERNS, paintStroke } from '../src/fontlab/engine/brushes.js';
import { refit } from '../src/fontlab/engine/curveFit.js';
import { splitLetter } from '../src/fontlab/engine/families.js';
import { spacingText } from '../src/fontlab/engine/scripts.js';
import { autoFeatureRules } from '../src/fontlab/engine/autoFeatures.js';
import { checkProject } from '../src/fontlab/engine/health.js';
import { makeConjuncts } from '../src/fontlab/engine/conjunctBuilder.js';
import { makeConjunct } from '../src/fontlab/engine/conjuncts.js';
import { buildHangul } from '../src/fontlab/engine/hangul.js';
import { followAll } from '../src/fontlab/engine/follow.js';
import { checkJoins } from '../src/fontlab/engine/joins.js';
import { inkSpans } from '../src/fontlab/engine/stems.js';
import { traceToContours } from '../src/fontlab/engine/autotrace.js';
import { buildRuleTables } from '../src/fontlab/engine/rules.js';

const pt = (x, y, kind) => ({ x, y, on: !kind, ...(kind === 'c' && { cubic: true }) });
const box = (x0, y0, x1, y1) => [pt(x0, y0), pt(x0, y1), pt(x1, y1), pt(x1, y0)];
const METRICS = { ascender: 800, descender: -200, lineGap: 0, xHeight: 500, capHeight: 700 };
const blank = (text, more = {}) => createFont({ family: 'T', metrics: METRICS, cps: [...text].map(c => c.codePointAt(0)), opentype, ...more });
const drawn = async (text, shape = () => [box(50, 0, 450, 500)]) => { const p = await blank(text); return { ...p, glyphs: p.glyphs.map(g => ([...text].includes(String.fromCodePoint(g.unicodes[0] ?? 0)) ? { ...g, advance: 500, contours: shape(g) } : g)) }; };
const at = (p, ch) => p.glyphs.findIndex(g => !g.removed && g.unicodes.includes(ch.codePointAt(0)));
const nm = (p, ch) => p.glyphs[at(p, ch)].name;
beforeAll(() => loadPathOps());

describe('kerning', () => {
  it('an exception is changed itself, not its groups', async () => {
    let p = await drawn('AVW'); const [A, V] = [nm(p, 'A'), nm(p, 'V')];
    p = setKernGroup(setKernGroup(p, A, 'left', 'A'), V, 'right', 'V');
    p = setKern(setKern(p, A, V, -80), A, V, -20, { exception: true });
    p = setKern(p, A, V, -10);
    expect(kernFor(p, A, V).value).toBe(-10); expect(sourceOf(p).kerning['@kern1.A|@kern2.V']).toBe(-80);
    p = setKern(p, A, V, 0); // stays, or the group would show through
    expect(kernFor(p, A, V)).toEqual({ value: 0, key: `${A}|${V}` });
  });
  it('the font’s own kerning of a glyph without a character is found in its script', async () => {
    let p = await drawn('ABבג'); p = addGlyph(p, { name: 'glyph99', contours: [box(0, 0, 100, 100)] });
    p = setKern(setKern(p, 'glyph99', nm(p, 'ב'), 70), nm(p, 'A'), nm(p, 'B'), -30);
    const q = await openProject(compileProject(p), {}); const ids = q.glyphs.map(g => g.name);
    expect(ids).toContain('glyph99'); expect(kernFor(q, 'glyph99', nm(q, 'ב'))).toEqual({ value: 70, key: null });
  });
});

describe('a new font', () => {
  it('has an underline, sizes for its em, its version and no blank names', async () => {
    const p = await blank('A', { upm: 2048 });
    expect([p.post.underlinePosition, p.post.underlineThickness]).toEqual([-205, 102]);
    expect(p.os2.ySubscriptXSize).toBeGreaterThan(1200); expect(p.os2.yStrikeoutPosition).toBeGreaterThan(480);
    expect(p.names.filter(n => typeof n.value === 'string' && !n.value.trim())).toEqual([]);
    expect(new Set(p.names.filter(n => n.nameID === 5).map(n => n.value))).toEqual(new Set(['Version 1.000']));
  });
});

describe('scripts', () => {
  it('refuse names, outlines and sizes a font can’t hold', async () => {
    const p = await drawn('AV'); const run = (code) => runScript(p, code).error;
    ['font.addGlyph(42)', 'font.addGlyph("a b")', 'font.rename("A", "a|b")', 'font.rename("A", "@x")'].forEach(c => expect(run(c)).toMatch(/can’t be a name/));
    expect(run('font.setContours("A", [[{x:0,y:0},{x:5,y:300,on:false,cubic:true},{x:50,y:50}]])')).toMatch(/Contour 1/);
    expect(run('font.setWidth("A", 70000)')).toMatch(/wide/); expect(run('font.transform("A", {skewX: 90})')).toMatch(/32,767/);
    expect(run('font.addRule("ss1", "A", "V")')).toMatch(/feature/);
    expect(runScript(p, 'font.rename("A", " x "); font.setContours("x", [[]]); print(font.glyph("x").empty)').output).toEqual(['true']);
  });
  it('and the names Problems lists are the names the Inspector refuses', async () => {
    expect(['beh-ar.init', 'A', '_x', '.notdef'].every(validGlyphName)).toBe(true); expect(['1a', 'a b', 'a|b', '', 'x'.repeat(64)].some(validGlyphName)).toBe(false);
    let p = await drawn('A'); p = addGlyph(p, { name: 'beh-ar.init', contours: [box(0, 0, 9, 9)] });
    expect(checkProject(p).some(x => x.id === 'bad-names')).toBe(false);
  });
});

describe('outlines', () => {
  it('deleting the point between a cubic and a quadratic leaves one cubic', () => {
    const c = [pt(0, 0), pt(0, 100, 'c'), pt(50, 200, 'c'), pt(100, 200), pt(150, 200, 'q'), pt(200, 100), pt(200, 0)];
    expect(deletePoints([c], new Set(['0:3']))[0].map(p => (p.on ? 'o' : p.cubic ? 'c' : 'q')).join('')).toBe('occoo');
    const run = [pt(0, 0), pt(0, 100, 'q'), pt(50, 200, 'q'), pt(100, 200), pt(150, 200, 'c'), pt(200, 150, 'c'), pt(200, 0)];
    expect(deletePoints([run], new Set(['0:3']))[0].map(p => (p.on ? 'o' : p.cubic ? 'c' : 'q')).join('')).toBe('oqocco');
    expect(deletePoints([c], new Set(c.map((_, i) => `0:${i}`)))).toEqual([]);
  });
  it('a contour of handles only is measured where it runs', () => {
    const off = (x) => [pt(x, 0, 'q'), pt(x, 400, 'q'), pt(x + 400, 400, 'q'), pt(x + 400, 0, 'q')]; const two = [off(0), off(250)];
    expect(Math.abs(signedArea(asLines(off(0))))).toBeLessThan(150000); expect(exactBounds([[pt(0, 0, 'q'), pt(200, 400, 'q'), pt(400, 0, 'q')]]).yMax).toBeLessThan(400);
    expect(hasOverlaps(two)).toBe(true); expect(removeOverlaps(two).length).toBe(1);
  });
  it('two equal lobes are found', () => { expect(hasOverlaps([[pt(0, 0), pt(400, 500), pt(400, 0), pt(0, 500)]])).toBe(true); });
});

describe('brushes', () => {
  it('leave no specks between units', () => {
    const speck = [pt(277.5625, 214.8125), pt(277.9, 215.1), pt(278.1, 214.7)]; const thin = [pt(0.4, 0.3), pt(60.2, 0.2), pt(60.3, 0.6)];
    const out = refit([box(0.25, 0.25, 300.5, 80.75), speck], 1.5, { always: true }); expect(out.length).toBe(1); expect(out.flat().every(p => Number.isInteger(p.x) && Number.isInteger(p.y))).toBe(true);
    expect(refit([thin], 1.5, { always: true }).flat().every(p => Number.isInteger(p.x) && Number.isInteger(p.y))).toBe(true);
  });
  it('draw a thin pattern without a long wait, with nothing missing', () => {
    const line = Array.from({ length: 81 }, (_, i) => ({ x: (i * 3000) / 80, y: 200 * Math.sin((i / 80) * 18.8) })); const t = performance.now();
    const cs = paintStroke(line, 10, PATTERNS.find(b => b.id === 'pat-rope'), { raw: line });
    expect(performance.now() - t).toBeLessThan(3000); const b = exactBounds(cs); expect(b.xMin).toBeLessThan(5); expect(b.xMax).toBeGreaterThan(2990);
  }, 30000);
});

describe('letters', () => {
  it('strokes that overlap are one shape, only loose pieces are marks', () => {
    const bowl = [box(0, 0, 550, 80), box(0, 0, 60, 250), box(490, 0, 550, 220)];
    expect(splitLetter(bowl)).toBe(null);
    const cut = splitLetter([...bowl, box(250, -120, 310, -60)]); expect(cut.shape.length).toBe(3); expect(cut.marks.length).toBe(1);
    // a dot in the counter is loose, the counter is not
    const ring = [box(0, 0, 400, 400), [...box(50, 50, 350, 350)].reverse(), box(180, 180, 220, 220)]; expect(splitLetter(ring).shape.length).toBe(2);
  });
  it('the first line uses letters the font has', async () => {
    const p = await drawn('ہبا'); expect(spacingText('Arab', p)).not.toContain('ه'); expect(spacingText('Arab', p)).toContain('ہ'); expect(spacingText('Latn', await drawn('noHO'))).toBe(spacingText('Latn'));
  });
  it('glyph names make no ligature of two consonants, and fi is an ordinary one', async () => {
    let p = await drawn('কহমfi'); const [k, f, i] = ['ক', 'f', 'i'].map(c => nm(p, c));
    p = addGlyph(addGlyph(p, { name: `${k}_${k}`, contours: [box(0, 0, 9, 9)] }), { name: `${f}_${i}`, contours: [box(0, 0, 9, 9)] });
    expect(autoFeatureRules(p).rules).toEqual([{ kind: 'sub', feature: 'liga', input: [f, i], output: `${f}_${i}` }]);
    expect(autoFeatureRules({ ...p, rules: autoFeatureRules(p).rules }).rules).toEqual([]);
  });
  it('a rule waits until its glyph is drawn', async () => {
    let p = await drawn('fi'); p = addGlyph(p, { name: 'f_i' }); const rules = [{ kind: 'sub', feature: 'liga', input: [nm(p, 'f'), nm(p, 'i')], output: 'f_i' }];
    expect(buildRuleTables({ ...p, rules }).GSUB).toBe(null); expect(checkProject({ ...p, rules }).some(x => x.id === 'rules-undrawn')).toBe(true);
    const q = { ...p, rules, glyphs: p.glyphs.map(g => (g.name === 'f_i' ? { ...g, contours: [box(0, 0, 9, 9)] } : g)) }; expect(buildRuleTables(q).GSUB).not.toBe(null);
  });
  it('a deleted Hangul syllable and a deleted conjunct come back in their places', async () => {
    let p = await drawn('ㄱㅏ'); const cps = [0xAC00];
    for (let k = 0; k < 3; k++) { p = buildHangul(p, { cps }).project; const names = p.glyphs.map(g => g.name); expect(names.filter(n => n === 'uniAC00').length).toBe(1); expect(p.glyphs[at(p, '가')].name).toBe('uniAC00'); p = clearGlyphs(p, [at(p, '가')]); }
    let q = await drawn('কষ্'); const broken = { status: 'broken', text: 'ক্ষ', glyphs: ['ক', '্', 'ষ'].map(c => nm(q, c)) };
    q = makeConjunct(q, broken); const { name } = q.project.glyphs[q.gid]; q = makeConjunct(clearGlyphs(q.project, [q.gid]), broken);
    expect(q.project.glyphs[q.gid].name).toBe(name); expect(q.project.rules.length).toBe(1);
  });
});

describe('conjuncts', () => {
  const hung = (g) => [box(0, 440, 500, 520), box(380, 0, 440, 480), box(60 + (g.unicodes[0] % 5) * 8, 100, 390, 160), ...(g.unicodes[0] === 0x99F ? [box(100, 500, 150, 640)] : [])];
  const lines = (g) => [0.1, 0.3, 0.6].map(x => inkSpans(g.contours, 'y', g.advance * x).find(s => s[0] < 480 && s[1] > 480)?.map(Math.round));
  it('keep the headline of the letters, however they are put together', async () => {
    const p = await drawn('কখগতনষট', hung); const withV = addGlyph(p, { unicodes: [0x9CD], advance: 0 });
    ['stack', 'shared', 'side'].forEach(preset => ['ক্ত', 'ক্ষ', 'ট্ক'].forEach((text) => {
      const { project, gids } = makeConjuncts(withV, [text], { preset }); lines(project.glyphs[gids[0]]).forEach(l => { expect(l[0]).toBe(440); expect([520, 580, 615]).toContain(l[1]); });
    }));
    const q = makeConjuncts(withV, ['ক্ত', 'ক্ষ', 'ক্ন', 'খ্ত', 'গ্ন']).project; const res = checkJoins(q, 'headline'); expect(Math.round(res.usual.thick)).toBe(80); expect(res.rows).toEqual([]);
  });
  it('follow a letter whose spacing is linked', async () => {
    let p = await drawn('কতন'); p = addGlyph(p, { unicodes: [0x9CD], advance: 0 }); const made = makeConjuncts(p, ['ক্ত']); p = setMeta(made.project, [at(p, 'ত')], { metrics: { l: nm(p, 'ন'), r: nm(p, 'ন') } });
    const wide = p.glyphs[made.gids[0]].advance; const q = followAll(p, setSpacing(p, at(p, 'ন'), { lsb: 150, rsb: 150 }));
    expect(q.glyphs[at(q, 'ত')].advance).toBe(700); expect(q.glyphs[made.gids[0]].advance).toBe(wide + 100); expect(q.glyphs[made.gids[0]].meta.conjunct.live).toBe(true);
  });
  it('are as wide as the rest of a monospaced font', async () => {
    let p = await drawn('কতন'); p = makeMonospaced(addGlyph(p, { unicodes: [0x9CD], advance: 0 }), 600); expect(fixedWidth(p)).toBe(600);
    const { project, gids } = makeConjuncts(p, ['ক্ত']); expect(project.glyphs[gids[0]].advance).toBe(600);
    const off = setSpacing(project, at(p, 'ত'), { advance: 240 }); const issue = checkProject(off).find(x => x.id === 'mono-width'); expect(issue.glyphs).toEqual([at(p, 'ত')]);
    expect(checkProject(issue.fixes[0].apply(off)).some(x => x.id === 'mono-width')).toBe(false);
  });
});

describe('tracing', () => {
  it('a printed corner is one corner point', () => {
    const n = 200; const mask = new Uint8Array(n * n); for (let y = 30; y < 170; y++) for (let x = 30; x < 170; x++) if (y < 70 || (x >= 80 && x < 120)) mask[y * n + x] = 1;
    const [c] = traceToContours(mask, n, n, { x: 0, y: 0, width: 1000, height: 1000 }); expect(c.length).toBe(8); expect(c.every(p => p.on && !p.smooth)).toBe(true);
    const near = (x, y) => c.some(p => Math.hypot(p.x - x, p.y - y) <= 3); [[150, 850], [850, 850], [850, 650], [600, 650], [600, 150], [400, 150], [400, 650], [150, 650]].forEach(([x, y]) => expect(near(x, y)).toBe(true));
  });
});
