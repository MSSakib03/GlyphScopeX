// Joined writing on the Forms page: the four forms of the letters of a written hand whose shaper joins nothing by itself.

import React, { useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { Button } from '../components/UIComponents';
import { cn, plural } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import { JOIN_FORMS, cursiveForms, dropJoined, joinDefaults, joinedLetters, joinedRules } from '../fontlab/engine/cursive';
import { resolveContours } from '../fontlab/engine/project';
import { SCRIPT_BY_ID, scriptOf } from '../fontlab/engine/scripts';
import { runTool } from './scriptTools';
import { Card, Range, Sample } from './pageBits';
import GlyphThumb from './GlyphThumb';
import NeighbourGrid from './NeighbourGrid';

const MOST = 60; // letters shown of a long list
const NAMES = { init: 'First', medi: 'Middle', fina: 'Last' };
const CursiveForms = ({ project, apply, script, family, buffer, onOpen, ready, gridNames }) => {
  const t = useT(); const all = useMemo(() => joinedLetters(project).filter(i => project.glyphs[i].unicodes.some(cp => scriptOf(cp) === script)), [project, script]); const usual = useMemo(() => joinDefaults(project), [project]); const [set, setSet] = useState({}); const [every, setEvery] = useState(false); const height = set.height ?? usual.height; const thick = set.thick ?? usual.thick;
  const chosen = useMemo(() => new Set(gridNames), [gridNames]); const some = all.filter(i => chosen.has(project.glyphs[i].name)); const gids = some.length > 1 ? some : all; const at = useMemo(() => new Map(project.glyphs.flatMap((g, i) => (g.removed ? [] : [[g.name, i]]))), [project]); const rules = joinedRules(project);
  const go = () => runTool(apply, p => cursiveForms(p, gids, { height, thick }), 'Made joining forms', r => (r.made ? toast.success(`${plural(r.made, 'form')} made${r.kept ? `; ${r.kept} you drew yourself stay as they are` : ''}`, { id: 'forms' }) : toast(r.kept ? t('Every form there is was drawn by you: they stay.') : t('Draw a few small letters first.'), { id: 'forms' })));
  // words of the letters that are drawn; with few of them, those letters written on in one go, so that the joins are seen
  const words = useMemo(() => { const has = new Set(all.flatMap(i => project.glyphs[i].unicodes.map(c => String.fromCodePoint(c)))); const bank = script === 'Latn' ? 'minimum aloud meadow noon loon mama annual lemon hello nun ill moon alone' : (SCRIPT_BY_ID[script]?.sample || '').toLowerCase(); const fit = bank.split(/\s+/).filter(w => [...w].length > 2 && [...w].every(c => has.has(c))).slice(0, 4); const l = [...has].slice(0, 6); return fit.length > 1 ? fit.join(' ') : [l.join(''), [...l].reverse().join('')].filter(w => [...w].length > 1).join(' '); }, [all, project, script]); const letters = useMemo(() => all.map(i => String.fromCodePoint(project.glyphs[i].unicodes[0])), [all, project]);
  const formed = useMemo(() => all.filter(i => at.has(`${project.glyphs[i].name}.medi`)), [all, at, project]);
  return (
    <>
      <Card title={t('Letters that run into each other')} text={t('Draw each letter once, without its joining strokes. Its first, middle and last forms get them here, all meeting at one height, and the font picks the form by what stands beside a letter. Then open the ones you want to bend by hand: those are never drawn again.')}>
        {!all.length ? <p className="text-xs text-gray-600 dark:text-gray-300">{t('Draw a few small letters first.')}</p> : <>
          <Range label={t('Height of the join')} value={height} min={Math.round(-project.upm * 0.1)} max={Math.round(project.upm * 0.5)} onChange={v => setSet({ ...set, height: v })} /><Range label={t('Its thickness')} value={thick} min={6} max={Math.round(project.upm * 0.2)} onChange={v => setSet({ ...set, thick: v })} />
          <div className="flex flex-wrap gap-2"><Button size="sm" disabled={!ready} onClick={go} className="max-md:min-h-10 [@media(pointer:coarse)]:min-h-10">{rules.length ? t('Draw them again like this') : t('Make the forms')} ({gids.length})</Button>{rules.length > 0 && <Button size="sm" variant="ghost" onClick={() => apply(dropJoined, 'Stopped joining the letters')} className="max-md:min-h-10 [@media(pointer:coarse)]:min-h-10">{t('Stop joining them')}</Button>}</div>
          <Sample key={`${script}${words}`} project={project} family={family} start={words} /></>}
      </Card>
      {rules.length > 0 && <Card title={t('The forms')}><div className="overflow-x-auto"><table className="text-xs"><thead><tr className="text-left text-gray-500 dark:text-gray-400"><th className="pr-3 py-1 font-medium">{t('Letter')}</th>{JOIN_FORMS.map(f => <th key={f} className="pr-2 font-medium">{t(NAMES[f])}</th>)}</tr></thead>
        <tbody>{(every ? formed : formed.slice(0, MOST)).map(i => <tr key={i}><th scope="row" className="pr-3 text-2xl font-normal text-gray-700 dark:text-gray-200">{String.fromCodePoint(project.glyphs[i].unicodes[0])}</th>{JOIN_FORMS.map((f) => { const id = at.get(`${project.glyphs[i].name}.${f}`); return <td key={f} className="pr-2 py-1">{id !== undefined && <button type="button" onClick={() => onOpen(id)} title={t('Open it')} className={cn('block w-20 h-14 rounded-md border border-gray-200 dark:border-gray-700 hover:border-brand-500 p-1 text-gray-900 dark:text-gray-100')}><GlyphThumb contours={resolveContours(project, id)} advance={project.glyphs[id].advance} className="w-full h-full" label={project.glyphs[id].name} /></button>}</td>; })}</tr>)}</tbody></table></div>{formed.length > MOST && !every && <Button size="sm" variant="ghost" onClick={() => setEvery(true)}>{t('Show all {n}', { n: formed.length })}</Button>}</Card>}
      {rules.length > 0 && <NeighbourGrid project={project} buffer={buffer} letters={letters} onOpen={onOpen} />}
    </>
  );
};

export default CursiveForms;
