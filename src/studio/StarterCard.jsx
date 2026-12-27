// Begin a font from drafts (starters.js): choose a pen and its thickness, see a few letters written with it, and have every
// letter that is still empty written. On the Progress page; later it says which letters are still a draft.

import React, { useDeferredValue, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { cn, plural } from '../utils/utils';
import { Button } from '../components/UIComponents';
import { useT } from '../fontlab/i18n';
import { brushById } from '../fontlab/engine/brushSet';
import { brushOf, paintStroke } from '../fontlab/engine/brushes';
import { dropDrafts, draftsLeft } from '../fontlab/engine/drafts';
import { kindOf, profileOf } from '../fontlab/engine/scriptProfiles';
import { SCRIPT_BY_ID, mainScriptOf } from '../fontlab/engine/scripts';
import { contoursToPath } from '../fontlab/engine/outline';
import { loadPathOps } from '../fontlab/engine/pathops';
import { ask } from './ask';

const EG = { Beng: 'কবশঞ', Latn: 'nagR' };
const StarterCard = ({ project, apply, onOpen }) => {
  const t = useT(); const [kit, setKit] = useState(null); useEffect(() => { let on = true; Promise.all([import('../fontlab/engine/starters'), loadPathOps()]).then(([m]) => { if (on) setKit(m); }).catch(() => { /* no drafts then */ }); return () => { on = false; }; }, []);
  const all = useMemo(() => (kit ? kit.draftable(project) : []), [kit, project]); const left = useMemo(() => draftsLeft(project), [project]); const main = mainScriptOf(project);
  const scripts = useMemo(() => (kit ? kit.DRAFT_SCRIPTS.filter(s => kit.draftable(project, s).length > 5).sort((a, b) => (b === main) - (a === main)) : []), [kit, project, main]); const [only, setOnly] = useState(null); const script = only && scripts.includes(only) ? only : scripts[0];
  const pens = useMemo(() => { const own = brushById(profileOf(main, kindOf(project, main)).pen.brush); const now = brushOf({}, project.upm).brush; return [[own, t('The pen of {n}', { n: SCRIPT_BY_ID[main]?.name || main })], [brushById('round'), t('Round pen')], [now, t('The brush in hand')]].filter(([b], i, l) => b && l.findIndex(x => x[0]?.id === b.id) === i); }, [project, main, t]);
  const [pick, setPick] = useState(null); const brush = (pens.find(([b]) => b.id === pick) || pens[0])?.[0]; const [size, setSize] = useState(() => Math.round(project.upm * 0.074)); const late = useDeferredValue(size);
  const rows = useMemo(() => { if (!kit || !script) return []; return pens.map(([b, name]) => { let x = 0; const d = [...(EG[script] || EG.Latn)].flatMap((ch) => { const l = kit.draftLines(project, ch, late); if (!l) return []; const at = x; x += l.advance + project.upm * 0.04; return l.strokes.map((s) => { try { return contoursToPath(paintStroke(s.line.map((q, i) => ({ x: q.x + at, y: q.y, t: i * 8 })), s.size, s.dot ? brushById('round') : b, { tolerance: 3 }), 0); } catch { return ''; } }); }); return { b, name, d, wide: x }; }); }, [kit, script, pens, late, project]);
  if (kit && !kit.DRAFTS_OFFERED && !left.length) return null;
  if (!all.length && !left.length) return null; if (all.length < 12 && !left.length) return null;
  const list = script ? kit?.draftable(project, script) || [] : [];
  const go = () => { let n = 0; apply((p) => { const r = kit.withDrafts(p, kit.draftable(p, script).map(x => x.gid), { brush, size }); n = r.made; return r.project; }, 'Put in the drafts'); setTimeout(() => toast.success(`${plural(n, 'letter')} written as drafts. Change them one by one: a letter you touch is yours.`, { duration: 7000 }), 0); };
  const out = async () => { if (await ask({ title: t('Take the drafts out?'), text: t('{n} letters nobody changed are emptied again. Letters you changed stay. Undo brings them back.', { n: left.length }), yes: t('Take them out'), danger: true })) apply(dropDrafts, 'Took the drafts out'); };
  const top = project.hhea.ascender; const h = top - project.hhea.descender;
  return (
    <section className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 space-y-3" aria-label={t('Begin from drafts')} data-starter>
      {left.length > 0 && <div className="space-y-2"><h3 className="text-sm font-semibold text-gray-900 dark:text-white">{t('{n} letters are still drafts', { n: left.length })}</h3><p className="text-xs text-gray-600 dark:text-gray-300">{t('They were written for you and are the same for everybody. Open one, bend its strokes or draw it anew: then it is yours, and it leaves this list.')}</p>
        <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto custom-scrollbar">{left.slice(0, 200).map(i => <button key={i} type="button" onClick={() => onOpen(i)} className="min-w-8 h-8 px-1.5 rounded-md border border-dashed border-amber-500 text-base text-gray-900 dark:text-gray-100 hover:bg-amber-50 dark:hover:bg-amber-950/40">{String.fromCodePoint(project.glyphs[i].unicodes[0])}</button>)}</div><Button size="sm" variant="outline" onClick={out}>{t('Take the drafts out')}</Button></div>}
      {script && list.length >= 12 && <div className={cn('space-y-3', left.length > 0 && 'pt-3 border-t border-gray-100 dark:border-gray-800')}>
        <div><h3 className="text-sm font-semibold text-gray-900 dark:text-white">{t('Begin from drafts')}</h3><p className="mt-0.5 text-xs text-gray-600 dark:text-gray-300">{t('Not an empty page: every letter is written for you with the pen you choose, as strokes to bend and change. They are honest drafts, not a finished font, and are marked until you change them.')}</p></div>
        {scripts.length > 1 && <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('Which letters')}>{scripts.map(s => <button key={s} type="button" aria-pressed={s === script} onClick={() => setOnly(s)} className={cn('h-8 px-3 rounded-full border text-xs font-medium', s === script ? 'border-brand-600 bg-brand-600 text-white' : 'border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200')}>{SCRIPT_BY_ID[s].name}</button>)}</div>}
        <div className="grid sm:grid-cols-3 gap-2" role="radiogroup" aria-label={t('The pen')}>{rows.map(({ b, name, d, wide }) => <button key={b.id} type="button" role="radio" aria-checked={b.id === brush.id} onClick={() => setPick(b.id)} className={cn('rounded-lg border p-2 text-left', b.id === brush.id ? 'border-brand-500 ring-1 ring-brand-500' : 'border-gray-200 dark:border-gray-800 hover:border-gray-400')}><svg viewBox={`${-project.upm * 0.06} ${-top} ${wide + project.upm * 0.1} ${h}`} className="w-full h-20 text-gray-950 dark:text-gray-50" aria-hidden="true">{d.map((q, i) => <path key={i} d={q} transform="scale(1 -1)" fill="currentColor" />)}</svg><span className="block text-xs font-medium text-gray-800 dark:text-gray-100">{name}</span></button>)}</div>
        <label className="flex items-center gap-2 text-xs text-gray-700 dark:text-gray-200"><span className="shrink-0">{t('Thickness')}</span><input type="range" min={Math.round(project.upm * 0.03)} max={Math.round(project.upm * 0.15)} value={size} onChange={e => setSize(Number(e.target.value))} aria-label={t('Thickness of the pen')} className="flex-1 min-w-0 max-w-xs accent-brand-600 [@media(pointer:coarse)]:h-10" /><span className="w-10 text-right tabular-nums">{size}</span></label>
        <Button size="sm" onClick={go}>{t('Write {n} letters as drafts', { n: list.length })}</Button></div>}
    </section>
  );
};

export default StarterCard;
