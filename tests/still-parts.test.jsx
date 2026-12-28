import { describe, expect, it } from 'vitest';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { saysSame, still } from '../src/studio/still.jsx';
import { AidsParts } from '../src/studio/AidsPanel.jsx';
import { BrushGroups } from '../src/studio/BrushPanel.jsx';
import { nextFrame } from '../src/studio/liveStore.js';
import { BRUSHES } from '../src/fontlab/engine/brushes.js';
import { AIDS } from '../src/fontlab/engine/aids.js';

describe('parts kept still while a letter is drawn (V7p)', () => {
  it('knows when what a part is given says the same', () => {
    const f = () => {};
    expect(saysSame({ value: 3, options: [['a', 'A'], ['b', 'B']], onChange: f }, { value: 3, options: [['a', 'A'], ['b', 'B']], onChange: f })).toBe(true);
    expect(saysSame({ options: [['a', 'A']] }, { options: [['a', 'C']] })).toBe(false);
    expect(saysSame({ options: [['a']] }, { options: [['a'], ['b']] })).toBe(false);
    expect(saysSame({ value: 3 }, { value: 4 })).toBe(false);
    expect(saysSame({ value: 3 }, { value: 3, off: true })).toBe(false);
    expect(saysSame({ value: 3, off: true }, { value: 3 })).toBe(false);
    expect(saysSame({ of: { x: 1 } }, { of: { x: 1 } })).toBe(true);
    expect(saysSame({ children: <b>a</b> }, { children: <b>a</b> })).toBe(false); // (an element may show anything)
  });
  it('gives a part steady functions, and those it draws with as they are', () => {
    const seen = []; const shapeOf = () => 'A'; const onPick = () => {};
    const Part = still((p) => { seen.push(p); return <i>{p.shapeOf?.()}{p.none === null ? 'none' : 'some'}</i>; }, (k) => k === 'shapeOf');
    expect(renderToString(<Part shapeOf={shapeOf} onPick={onPick} none={null} />)).toContain('A');
    expect(seen[0].shapeOf).toBe(shapeOf); expect(seen[0].onPick).not.toBe(onPick); expect(typeof seen[0].onPick).toBe('function'); expect(seen[0].none).toBe(null);
  });
  it('draws the settings of the brush and the aids as before', () => {
    const brush = BRUSHES[0]; const none = () => {};
    const html = renderToString(<BrushGroups brush={brush} onChange={none} shapeOf={none} glyphNames={['A']} size={80} onSize={none} upm={1000} project={null} />);
    expect(html).toContain('type="range"');
    expect(renderToString(<AidsParts panels tool="brush" aids={AIDS} onAids={none} axis={null} middle={() => ({ x: 1, y: 2 })} onAxis={none} rulers={0} lays={[]} onRulerTool={none} onUsual={none} onAgain={none} canAgain />)).toContain('data-panel="tool-font"');
  });
});

describe('large changes, each in a frame of its own (T40)', () => {
  it('goes on after the next frame, and on a hidden page after a moment', async () => {
    let draw = null; let done = false; const p = nextFrame({ frame: (f) => { draw = f; return 1; }, unframe: () => {}, late: 5000 }).then(() => { done = true; });
    await Promise.resolve(); expect(done).toBe(false); draw(); await p; expect(done).toBe(true);
    await nextFrame({ frame: null, late: 5 });
  });
});
