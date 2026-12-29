// The two orthographies of Malayalam in feature code: what only the traditional one joins is left out for text marked as reformed (MLR).
import { describe, it, expect } from 'vitest';
import { METRIC_PRESETS } from '../src/fontlab/engine/newFont.js';
import { seedsFor, startFont } from '../src/studio/startFont.js';
import { applyFea, parseFea, projectToFea } from '../src/fontlab/engine/fea.js';

const font = async (type) => (await startFont({ family: 'M', metrics: METRIC_PRESETS.latin, picks: ['lang:ml'], clusters: seedsFor(['Mlym'], { Mlym: type }), types: { Mlym: type } })).project;
/** What a compiler gives each language system, by the rules of the feature file language: feature → { 'script lang': statements }. */
const read = (code) => {
  const systems = [...code.matchAll(/^languagesystem (\S+) (\S+);/gm)].map(m => `${m[1]} ${m[2]}`); const out = {}; const looks = {};
  for (const [, tag, body] of code.matchAll(/^feature (\w+) \{\n([\s\S]*?)^\} \1;/gm)) {
    const at = {}; let to = systems.slice(); to.forEach((s) => { at[s] = []; }); let script = null; let inside = null;
    body.split('\n').map(l => l.trim()).filter(Boolean).forEach((l) => {
      let m; const add = (x) => to.forEach(s => at[s].push(...x));
      if ((m = /^lookup (\w+) \{$/.exec(l))) { inside = m[1]; looks[inside] = []; } else if (inside && l === `} ${inside};`) { add(looks[inside]); inside = null; } else if (inside) looks[inside].push(l);
      else if ((m = /^lookup (\w+);$/.exec(l))) add(looks[m[1]]); else if ((m = /^script (\w+);$/.exec(l))) { script = m[1]; to = [`${script} dflt`]; at[to[0]] ||= []; } else if ((m = /^language (\w+)( exclude_dflt)?;$/.exec(l))) { to = [`${script} ${m[1]}`]; at[to[0]] = m[2] ? [] : [...(at[`${script} dflt`] || [])]; } else add([l]);
    });
    out[tag] = at;
  }
  return out;
};
const joins = (at, sys) => Object.entries(at).filter(([t]) => t !== 'kern').flatMap(([, x]) => x[sys] || []).filter(l => l.startsWith('sub '));

describe('Malayalam in feature code', () => {
  it('traditional: every script gets all joins, MLR only the shared ones, and MAL is named beside it', async () => {
    const code = projectToFea(await font('traditional')); const at = read(code); expect(code.startsWith('languagesystem DFLT dflt;\nlanguagesystem mlm2 dflt;')).toBe(true);
    for (const s of ['mlm2', 'mlym']) { const all = joins(at, `${s} dflt`); const mal = joins(at, `${s} MAL`); const mlr = joins(at, `${s} MLR`); expect(all.length).toBeGreaterThan(40); expect(mal).toEqual(all); expect(mlr.length).toBeGreaterThan(10); expect(mlr.length).toBeLessThan(all.length); expect(mlr.every(l => all.includes(l))).toBe(true);
      const has = (l, chars) => l.some(x => x.startsWith(`sub ${[...chars].map(c => `uni${c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}`).join(' ')} by`)); expect(has(all, 'ക്ത')).toBe(true); expect(has(mlr, 'ക്ത')).toBe(false); expect(has(mlr, 'ക്ക')).toBe(true); }
    Object.entries(at).filter(([t]) => t !== 'kern').forEach(([, x]) => expect(Object.keys(x)).toEqual(expect.arrayContaining(['mlm2 MLR', 'mlm2 MAL', 'mlym MLR', 'mlym MAL'])));
  }, 30000);
  it('read back, it is the same rules, each once', async () => { const p = await font('traditional'); const parsed = parseFea(projectToFea(p), p); expect(parsed.problems).toEqual([]); const key = (r) => JSON.stringify([r.kind, r.feature, r.input, r.output, r.lang || '']); expect(applyFea(p, parsed).rules.map(key).sort()).toEqual(p.rules.map(key).sort()); }, 30000);
  it('the reformed orthography is written without languages', async () => { const code = projectToFea(await font('reformed')); expect(code).toMatch(/^languagesystem mlm2 dflt;$/m); expect(code).not.toMatch(/language |MLR/); }, 30000);
});
