import { describe, it, expect, beforeAll } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import StylesTab from '../src/studio/StylesTab.jsx';
import { sampleFor } from '../src/studio/scriptTools.js';
import { draw, fontOf } from './fit-hand.js';

const none = () => {};
let bn; let th; let ta;
beforeAll(async () => { bn = await fontOf(['lang:bn'], ['Beng']); th = await fontOf(['lang:th'], ['Thai']); ta = await fontOf(['lang:ta'], ['Taml']); }, 60000);

describe('Styles samples (H2-013)', () => {
  it('each card keeps 80 px for its sample, where it had 48', () => {
    const html = renderToString(<StylesTab project={draw(bn, 'কতন')} doc={{ id: 'x', project: bn }} apply={none} tab={{ id: 't', type: 'styles' }} setTab={none} onOpenProject={none} />);
    const cards = html.match(/<span class="[^"]*" data-sample="[^"]+"/g) || []; expect(cards.length).toBeGreaterThan(3); cards.forEach(c => { expect(c).toContain('h-20'); expect(c).not.toContain('h-12'); });
  });
  it('the sample is of the font’s own script', () => {
    expect([...sampleFor(draw(th, 'กขคงจฉชซญดตถทธนบปผพฟภมยรลวศษสหอะาิีึืุูเแโใไ่้็์ั'))].every(ch => /\p{Script=Thai}/u.test(ch))).toBe(true);
    expect(sampleFor(draw(th, 'นอ'))).toBe('นอ'); expect(sampleFor(draw(ta, 'தமிழ்')).length).toBeGreaterThan(1);
    expect(sampleFor(draw(bn, 'বাংলা ক্ষমা'))).toBe('বাংলা ক্ষমা');
  });
});
