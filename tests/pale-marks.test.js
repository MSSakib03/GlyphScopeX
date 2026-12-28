// A mark by itself (Thai, Lao, Arabic, Hebrew) has a pale letter too: on a dotted circle where the font has one, bare where not.
import { beforeAll, describe, expect, it } from 'vitest';
import { hasCircle, modelList } from '../src/fontlab/models.js';
import { ghostText } from '../src/studio/ghost.js';
import { seedsFor, startFont } from '../src/studio/startFont.js';
import { metricsForScripts } from '../src/fontlab/engine/scripts.js';

describe('the pale letter of a mark', () => {
  beforeAll(async () => { await modelList(); });
  it('knows which fonts have the dotted circle', () => {
    expect(hasCircle('mukta|devanagari')).toBe(true); expect(hasCircle('noto-sans-lao-looped|lao')).toBe(true); expect(hasCircle('sarabun|thai')).toBe(false);
    expect(hasCircle('frank-ruhl-libre|hebrew')).toBe(false); expect(hasCircle('nothing')).toBe(false);
  });
});

describe('the text that calls a form up', () => {
  const make = async (lang, script) => (await startFont({ picks: [`lang:${lang}`], metrics: metricsForScripts([script]), clusters: seedsFor([script]) })).project;
  const text = (p, name) => ghostText(p, p.glyphs.find(g => g.name === name));
  it('Sinhala joins its small r and y with the joiner', async () => {
    const p = await make('si', 'Sinh'); expect(text(p, 'uni0DBB.below')).toBe('\u25CC\u0DCA\u200D\u0DBB'); expect(text(p, 'uni0DBA.post')).toBe('\u25CC\u0DCA\u200D\u0DBA'); expect(text(p, 'uni0DBB.reph')).toBe('\u0DBB\u0DCA\u200D\u25CC');
  });
  it('the tall Burmese vowel stands after a letter that makes it tall in every font used', async () => {
    const p = await make('my', 'Mymr'); expect(text(p, 'uni102F.tall')).toBe('\u1020\u102F'); expect(text(p, 'uni1030.tall')).toBe('\u1020\u1030');
  });
});
