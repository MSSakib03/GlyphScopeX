// The style of every conjunct of the font (conjunctStyle.js) as five pictures made of the font's own letters.

import React, { useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { cn, plural } from '../utils/utils';
import { composeConjunct, lettersOf, newConjunct, presetFor } from '../fontlab/engine/conjunctBuilder';
import { viramaOf } from '../fontlab/engine/conjuncts';
import { CONJUNCT_STYLES, conjunctStyleNow, setConjunctStyle, styledConjuncts } from '../fontlab/engine/conjunctStyle';
import { resolveContours } from '../fontlab/engine/project';
import { Card, Row } from './pageBits';
import { runTool } from './scriptTools';

const ConjunctStyles = ({ project, apply, ready }) => {
  const { can, hand } = useMemo(() => styledConjuncts(project, 'usual'), [project]); const now = useMemo(() => conjunctStyleNow(project), [project]); const [busy, setBusy] = useState(null);
  // two conjuncts of the font to show the styles on
  const shown = useMemo(() => can.map(i => project.glyphs[i].meta.conjunct.text).filter(x => lettersOf(x).length === 2 && newConjunct(project, x) && composeConjunct(project, newConjunct(project, x))).slice(0, 2), [can, project]);
  const pictures = useMemo(() => { const glyphOf = (cp) => { const gid = project.glyphs.findIndex(g => !g.removed && g.unicodes.includes(cp)); return gid < 0 ? null : { contours: resolveContours(project, gid), advance: project.glyphs[gid].advance }; };
    return Object.fromEntries(CONJUNCT_STYLES.map(s => [s.id, shown.flatMap((x) => { if (s.id === 'visible') { const [a, b] = lettersOf(x); return [a.codePointAt(0), viramaOf(x), b.codePointAt(0)].map(glyphOf).filter(Boolean); } const made = composeConjunct(project, newConjunct(project, x, s.id === 'usual' ? presetFor(x) : s.id)); return made ? [{ contours: made.contours, advance: made.advance }] : []; })])); }, [project, shown]);
  if (!can.length) return null;
  const use = async (s) => { setBusy(s.id); await new Promise((ok) => { setTimeout(ok, 40); }); runTool(apply, p => setConjunctStyle(p, s.id), `Conjuncts: ${s.name.toLowerCase()}`, r => (r.changed ? toast.success(`${plural(r.changed, 'conjunct')} changed${r.left ? `; ${r.left} drawn or placed by hand left as they are` : ''}.`, { id: 'forms' }) : toast('They are written like that already.', { id: 'forms' }))); setBusy(null); };
  return (
    <Card title="How the conjuncts of the whole font are written" text={`One press changes ${can.length === 1 ? 'the conjunct' : `all ${can.length}`} the Studio built. Reph and the small signs of ra and ya stay in their places${hand.length ? `, and the ${hand.length} you drew or placed by hand stay as they are` : ''}. A single conjunct has the same choices in the conjunct builder.`}>
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-2">
        {CONJUNCT_STYLES.map(s => <button key={s.id} type="button" disabled={!ready || !!busy} aria-pressed={now === s.id} onClick={() => use(s)} className={cn('text-left rounded-lg border p-2 disabled:opacity-60', now === s.id ? 'border-brand-500 ring-1 ring-brand-500' : 'border-gray-200 dark:border-gray-800 hover:border-gray-400')}>
          <Row items={pictures[s.id]} upm={project.upm} className="w-full h-20 text-gray-900 dark:text-gray-100" />
          <span className="block text-xs font-medium text-gray-800 dark:text-gray-100">{busy === s.id ? 'Working…' : s.name}{now === s.id && ' · now'}</span><span className="block text-[11px] text-gray-500 dark:text-gray-400">{s.about}</span>
        </button>)}
      </div>
    </Card>
  );
};

export default ConjunctStyles;
