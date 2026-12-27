import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import * as opentype from 'opentype.js';
import { createFont, METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';
import { clearGlyphs } from '../src/fontlab/engine/edits.js';
import { addAnchorClass, newAnchorClass, setAnchors } from '../src/fontlab/engine/anchors.js';
import { pagesFor, runTool } from '../src/studio/scriptTools.js';
import AreaShell from '../src/studio/AreaShell.jsx';
import FormsTab from '../src/studio/FormsTab.jsx';
import DesignTab from '../src/studio/DesignTab.jsx';
import ConjunctTab from '../src/studio/ConjunctTab.jsx';
import PartsPanel from '../src/studio/PartsPanel.jsx';
import AnchorsMode from '../src/fontlab/AnchorsMode.jsx';
import ConjunctCheck from '../src/fontlab/ConjunctCheck.jsx';

const none = () => {}; const compiled = { family: 'F', buffer: null };
const drawn = async (chars) => { const p = await createFont({ family: 'F', upm: 1000, metrics: METRIC_PRESETS.latin, cps: [...chars].map(c => c.codePointAt(0)), opentype, parseCff: (b) => opentype.parse(b) }); return { ...p, glyphs: p.glyphs.map((g, i) => (i && g.unicodes.length ? { ...g, advance: 600, contours: [[[100, 0], [100, 500], [500, 500], [500, 0]].map(([x, y]) => ({ x, y, on: true }))] } : g)) }; };
const texts = { Beng: 'কতমরি\u09CD', Deva: 'कतमरि\u094D', Guru: 'ਕਮਰਿ', Arab: 'بحسلا\u0640', Hang: 'ㄱㅏ가', Hani: '日月明、', Latn: 'aeiíç\u0301', Hebr: 'אבו\u05BC' };

describe('the pages for scripts and design', () => {
  it.each(Object.entries(texts))('draw for %s', async (script, chars) => {
    const project = await drawn(chars);
    pagesFor(project, script).forEach(({ id }) => { const tab = { type: 'forms', script, page: id }; const html = renderToString(<AreaShell area="forms" tab={tab} project={project} onPart={none}><FormsTab project={project} apply={none} compiled={compiled} tab={tab} setTab={none} onOpenGlyph={none} onConjuncts={none} onAnchors={none} /></AreaShell>); expect(html).toContain(`data-part-link="forms:${id}" aria-current="page"`); });
    ['headline', 'signs', 'forms', 'words', 'joins', 'kashida', 'optical', 'axes', 'ornaments', 'poster'].forEach((page) => { expect(renderToString(<DesignTab project={project} apply={none} compiled={compiled} tab={{ page }} setTab={none} onOpenGlyph={none} onShowGlyphs={none} onOpenMasters={none} name="F" />).length).toBeGreaterThan(200); });
    expect(renderToString(<ConjunctTab project={project} apply={none} buffer={null} text="" setText={none} onOpenGlyph={none} onFiles={none} />)).toBeTruthy();
    expect(renderToString(<PartsPanel project={project} apply={none} current={1} />)).toBeTruthy(); expect(renderToString(<ConjunctCheck project={project} apply={none} buffer={null} />)).toBeTruthy();
  });
  it('signs show a sample of the font’s own script', async () => {
    const page = renderToString(<DesignTab project={await drawn(texts.Guru)} apply={none} compiled={compiled} tab={{ page: 'signs' }} setTab={none} onOpenGlyph={none} name="F" />); expect(page).toContain('ਕਿ'); expect(page).not.toContain('কি');
  });
  it('mark positions open when a letter of a group was deleted', async () => {
    let p = await drawn('ab\u0301'); const name = (c) => p.glyphs.find(g => g.unicodes.includes(c.codePointAt(0))).name; const c = newAnchorClass('G', 'base');
    p = setAnchors(setAnchors(addAnchorClass(p, c), c.id, 'marks', [[name('\u0301'), [0, 0]]]), c.id, 'bases', [[name('a'), [0, 0]], [name('b'), [10, 0]]]);
    p = clearGlyphs(p, [p.glyphs.findIndex(g => g.unicodes.includes(0x61))]);
    expect(renderToString(<AnchorsMode project={p} apply={none} family="F" />)).toContain('role="application"');
  });
});

describe('running a tool', () => {
  it('reports only a tool that worked', async () => {
    const got = []; const apply = (fn) => { try { fn({}); } catch { /* apply tells the user */ } };
    runTool(apply, () => ({ project: {}, n: 2 }), 'a', r => got.push(r.n)); runTool(apply, () => { throw new Error('no'); }, 'b', () => got.push('bad'));
    await new Promise(r => { setTimeout(r, 5); }); expect(got).toEqual([2]);
  });
});
