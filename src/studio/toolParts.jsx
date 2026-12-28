// The settings of the smaller tools: Knife, Measure, Rotate, Scale, Mesh, Anchor and Stem. Each gives `row` (what stands in the
// options row) and `groups` (the folding panels of the Tool tab; on a phone they follow the row in the sheet). What they do is
// engine/toolMore.js; the canvas hands over `more` (TextTab.jsx).

import React from 'react';
import BarSlider from './BarSlider';
import { Choice } from './AidsPanel';
import { Btn, Note, Num, Pick } from './ToolMore';
import { BENDS, KNIFE_KEEPS, LINE_WAYS, STEM_FROM } from '../fontlab/engine/toolMore';

const TURN_STEPS = [[0, 'Free', 'Any angle; Shift holds it to 15°'], [1, '1°'], [5, '5°'], [15, '15°'], [45, '45°']];
const SIZE_STEPS = [[0, 'Free', 'Any size'], [5, '5%'], [10, '10%'], [25, '25%']];
const SIZES = [50, 75, 90, 110, 125, 150, 200];

/** { row, groups } of a tool, or null when it has nothing here. `narrow`: one row on a phone; `sheet`: all of it stands open there; `where`: the picker of the nine places. */
export const toolMore = ({ tool, tab, set, t, more, narrow = false, sheet = false, fat = false, where = null, chosen = false }) => {
  const tight = narrow && !sheet;
  if (tool === 'knife') return {
    row: <><Num label={t('Gap')} value={tab.knifeGap || 0} min={0} max={400} onChange={(v) => set({ knifeGap: v })} title={t('So much ink is taken out along the cut; 0 only cuts')} /><Pick t={t} label="What stays" value={tab.knifeKeep || 'both'} options={KNIFE_KEEPS} onChange={(v) => set({ knifeKeep: v })} narrow={tight} /></>,
    groups: [['tool-knife', 'Several cuts at once', <><Num label={t('Cuts')} value={tab.knifeCount || 1} min={1} max={12} onChange={(v) => set({ knifeCount: v })} /><Num label={t('Apart')} value={tab.knifeApart || 40} min={1} max={1000} disabled={(tab.knifeCount || 1) < 2} onChange={(v) => set({ knifeApart: v })} title={t('From one cut to the next, in units')} /><Note>{t('The line you draw is the middle one. With a gap they make stripes, as in a stencil or an inline letter.')}</Note></>]],
  };
  if (tool === 'measure') return {
    row: <Pick t={t} label="The way of the line" value={tab.measureWay || 'free'} options={LINE_WAYS} onChange={(v) => set({ measureWay: v })} narrow={tight} />,
    groups: [['tool-measured', 'What the line crosses', more.measured?.length ? <ul data-measured className="w-full text-[11px] tabular-nums">{more.measured.map((x, i) => <li key={i} className="flex items-center gap-2 h-6 border-b border-gray-100 dark:border-gray-800 last:border-0"><span aria-hidden className={x.ink ? 'w-2.5 h-2.5 rounded-sm bg-gray-800 dark:bg-gray-200' : 'w-2.5 h-2.5 rounded-sm border border-gray-400'} /><span className="flex-1 text-gray-600 dark:text-gray-300">{t(x.ink ? 'Ink' : 'White')}</span><span className="font-semibold text-gray-900 dark:text-white">{x.w}</span></li>)}<li className="flex items-center gap-2 h-6 text-gray-500 dark:text-gray-400"><span className="flex-1">{t('From the first ink to the last')}</span><span>{Math.round(more.measured.reduce((s, x) => s + x.w, 0) * 10) / 10}</span></li></ul> : <Note>{t('Drag across the letter: the ink and the white it crosses stand here, one by one.')}</Note>]],
  };
  if (tool === 'rotate') return {
    row: <>{[[90, '↺ 90°', 'A quarter turn to the left'], [-90, '↻ 90°', 'A quarter turn to the right'], [180, '180°', 'A half turn']].map(([deg, name, about]) => <Btn key={deg} data-turn={deg} onClick={() => more.onTurn(deg)} title={t(about)} disabled={!more.some}>{name}</Btn>)}<Pick t={t} label="Turns in steps of" value={tab.turnStep || 0} options={TURN_STEPS} onChange={(v) => set({ turnStep: v })} narrow={tight} /></>,
    groups: [...(chosen || !where ? [] : [['tool-about', 'Turned about', where]]),
      ['tool-copies', 'Copies all round', <><Num label={t('In all')} value={tab.copies || 6} min={2} max={72} onChange={(v) => set({ copies: v })} /><Btn data-copies onClick={() => more.onCopies(tab.copies || 6)} disabled={!more.some}>{t('Make the copies')}</Btn><Note>{t('The chosen shapes again and again about the place marked on the canvas: petals, an asterisk, a star. Take the foot of a petal as that place.')}</Note></>]],
  };
  if (tool === 'scale') return {
    row: null,
    groups: [...(chosen || !where ? [] : [['tool-about', 'Sized from', where]]),
      ['tool-sizes', 'Quick sizes', <>{SIZES.map(v => <Btn key={v} data-size={v} onClick={() => more.onSize(v / 100)} disabled={!more.some}>{v}%</Btn>)}</>],
      ['tool-size-steps', 'Sizes in steps of', <Choice label="Sizes in steps of" value={tab.sizeStep || 0} options={SIZE_STEPS} onChange={(v) => set({ sizeStep: v })} />]],
  };
  if (tool === 'warp') { const kind = more.bent; const much = tab.bendMuch ?? 40; return {
    row: <><Pick t={t} label="Ready bends" value={kind} options={BENDS} onChange={(v) => more.onBend(v, much, true)} narrow={tight} wraps={narrow} /><BarSlider fat={fat} data-bend-much label={t('Strength')} name={t('Strength of the bend')} min={-100} max={100} value={much} says={String(much)} onChange={(v) => { set({ bendMuch: v }); if (kind) more.onBend(kind, v, false); }} onEnd={() => { if (kind) more.onBend(kind, much, true); }} /></>,
    groups: [['tool-bend', 'Ready bends', <Note>{t(kind ? BENDS.find(b => b[0] === kind)[2] : 'Press a bend, then set its strength; below 0 it goes the other way.')} {t('Another bend takes the place of the one just made. To bend further on top of it, pull a node of the mesh, or choose the points again.')}</Note>]],
  }; }
  if (tool === 'anchor') return {
    row: <><Pick t={t} label="What the anchor is for" value={tab.anchorRole || 'auto'} options={[['auto', 'By the letter', 'A letter gets a place for marks; a mark gets the place it holds on by'], ['bases', 'Place for marks', 'Marks sit here on this letter'], ['marks', 'The mark’s own', 'This glyph is a mark and holds on here']]} onChange={(v) => set({ anchorRole: v === 'auto' ? null : v })} narrow={tight} /><label data-anchor-middle className="flex items-center gap-1 text-[11px] text-gray-600 dark:text-gray-300 shrink-0" title={t('Wherever you click, a new anchor stands over the middle of the letter')}><input type="checkbox" checked={!!tab.anchorMiddle} onChange={(e) => set({ anchorMiddle: e.target.checked })} className="accent-brand-600" />{t('Over the middle')}</label></>,
    groups: [],
  };
  if (tool === 'stem') return {
    row: null,
    groups: [['tool-stem', 'When the thickness changes', <Pick t={t} label="Which side stays" value={tab.stemFrom || 'centre'} options={STEM_FROM} onChange={(v) => set({ stemFrom: v })} narrow={tight} wraps />],
      ['tool-stems', 'The other stems of the letter', <><Btn data-even-stems onClick={more.onEvenStems} disabled={!more.stem}>{t('Make them as thick as this one')}</Btn><Note>{t(more.stem ? 'Those that run the same way and are up to a third thicker or thinner.' : 'Click a stroke first.')}</Note></>]],
  };
  return null;
};
