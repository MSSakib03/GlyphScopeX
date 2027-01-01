// Kerning down the line, for text that is written from top to bottom (the 'vkrn' feature): two characters, one under the
// other as a column has them, and the room between them.

import React, { useMemo, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { useT } from '../fontlab/i18n';
import { cn } from '../utils/utils';
import { contoursToPath } from '../fontlab/engine/outline';
import { resolveContours } from '../fontlab/engine/project';
import { hasOwnUpDown, setUpDownPair, standsUpright, upDownPairs, vertOrigin } from '../fontlab/engine/vertical';
import { charOf } from '../fontlab/labUtils';
import { Button } from '../components/UIComponents';
import { Card } from './pageBits';
import NumberField from './NumberField';
import { fieldCls, labelCls } from './styles';

// brackets, commas and stops leave half a square empty: what stands beside them is what is kerned first
const FIRST = ['」「', '。「', '、「', '』『', '）（', '「「', '」」', '」、', '」。', '。」'];

/** Two glyphs as a column sets them; `upm` is the height of a square. */
const Pair = ({ project, gids, value }) => {
  const u = project.upm; const top = vertOrigin(project); const [a, b] = gids.map(g => project.glyphs[g]); const step = (a.meta?.vadvance ?? u) + value; const tall = Math.max(u, step + (b.meta?.vadvance ?? u));
  const wide = Math.max(u, a.advance, b.advance);
  return (
    <svg viewBox={`${-wide / 2} 0 ${wide} ${Math.max(tall, u * 2)}`} className="w-14 h-28 shrink-0 rounded border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950" aria-hidden="true">
      <rect x={-wide / 2} y={0} width={wide} height={a.meta?.vadvance ?? u} className="fill-gray-100 dark:fill-gray-900" />
      {[[a, 0, 0], [b, step, 1]].map(([g, down, i]) => <path key={i} d={contoursToPath(resolveContours(project, gids[i]), 0)} transform={`translate(${-g.advance / 2} ${down + top}) scale(1 -1)`} className="fill-gray-900 dark:fill-gray-100" />)}
    </svg>
  );
};

const VerticalKerning = ({ project, apply }) => {
  const t = useT(); const [typed, setTyped] = useState('');
  const at = useMemo(() => { const cp = new Map(); const name = new Map(); project.glyphs.forEach((g, i) => { if (g.removed) return; if (!name.has(g.name)) name.set(g.name, i); g.unicodes.forEach(c => { if (!cp.has(c)) cp.set(c, i); }); }); return { cp, name }; }, [project]);
  const upright = useMemo(() => standsUpright(project), [project]); const own = useMemo(() => hasOwnUpDown(project), [project]);
  const pairs = upDownPairs(project); const has = new Set(pairs.map(x => `${x.upper} ${x.lower}`));
  // a form in a column is called by the character it stands for
  const sign = useMemo(() => { const of = new Map([...upright].map(([g, form]) => [form, g])); return (name) => { const g = at.name.get(name); return charOf(project.glyphs[of.get(g) ?? g]) || name; }; }, [project, upright, at]);
  /** The two glyphs a column has for two characters, or null. */
  const read = (text) => { const l = [...text.normalize('NFC')].filter(c => c.trim()); if (l.length !== 2) return null; const g = l.map(c => at.cp.get(c.codePointAt(0))); return g.includes(undefined) ? { lacks: l.filter((_, i) => g[i] === undefined) } : { names: g.map(i => project.glyphs[upright.get(i) ?? i].name) }; };
  const now = read(typed); const there = now?.names && has.has(now.names.join(' '));
  const add = (names, text) => { apply(p => setUpDownPair(p, names[0], names[1], -Math.round(p.upm / 4)), `Kerned ${text} down the line`); setTyped(''); };
  const offers = FIRST.filter((x) => { const r = read(x); return r?.names && !has.has(r.names.join(' ')); });
  return (
    <Card title={t('Kerning down the line')} text={t('The room between two characters in a column. Below 0 they stand closer. A web page turns it on with font-feature-settings: "vkrn".')}>
      {own && <p className="text-xs text-gray-600 dark:text-gray-400">{t('This font came with kerning of its own for columns: what you set here is added to it.')}</p>}
      <div className="flex flex-wrap items-end gap-2">
        <label className="block"><span className={cn(labelCls, 'block')}>{t('Two characters')}</span>
          <input value={typed} onChange={e => setTyped(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && now?.names && !there) add(now.names, typed.trim()); }} placeholder="」「" className={cn(fieldCls, 'mt-0.5 !w-28 text-base')} /></label>
        <Button size="sm" disabled={!now?.names || there} onClick={() => add(now.names, typed.trim())}><Plus size={14} /> {t('Add the pair')}</Button>
        {offers.slice(0, 6).map(x => <button key={x} type="button" onClick={() => add(read(x).names, x)} aria-label={t('Add {n}', { n: x })} className="h-8 px-2 rounded-md border border-gray-200 dark:border-gray-700 text-sm text-gray-800 dark:text-gray-100 hover:border-brand-400">{x}</button>)}
      </div>
      {now?.lacks && <p role="status" className="text-xs text-amber-700 dark:text-amber-400">{t('The font has no {n}.', { n: now.lacks.join(' ') })}</p>}
      {there && <p role="status" className="text-xs text-gray-600 dark:text-gray-400">{t('This pair is in the list already.')}</p>}
      {pairs.length > 0 && (
        <ul className="grid gap-2 grid-cols-[repeat(auto-fill,minmax(13rem,1fr))]" data-vkrn={pairs.length}>
          {pairs.map(({ upper, lower, value }) => {
            const text = `${sign(upper)}${sign(lower)}`; const set = (v) => apply(p => setUpDownPair(p, upper, lower, v), `Kerned ${text} down the line`, { merge: `vkrn ${upper} ${lower}` });
            return (
              <li key={`${upper} ${lower}`} className="flex items-center gap-3 rounded-lg border border-gray-200 dark:border-gray-800 p-2">
                <Pair project={project} gids={[at.name.get(upper), at.name.get(lower)]} value={value} />
                <div className="flex-1 min-w-0 space-y-2"><p className="text-sm text-gray-900 dark:text-white truncate" title={`${upper}, ${lower}`}>{text}</p><NumberField label="Room" value={value} min={-2 * project.upm} max={2 * project.upm} onChange={set} /></div>
                <button type="button" onClick={() => apply(p => setUpDownPair(p, upper, lower, null), `Took ${text} off the kerning down the line`)} aria-label={t('Remove {n}', { n: text })} title={t('Remove {n}', { n: text })} className="self-start w-8 h-8 inline-flex items-center justify-center rounded text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800"><X size={14} /></button>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
};

export default VerticalKerning;
