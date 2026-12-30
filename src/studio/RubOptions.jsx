// The options of the Eraser beyond what it takes away and how wide it is: how it is led, its tip, and what is done with the cut.

import React from 'react';
import { useT } from '../fontlab/i18n';
import { Panel } from './ui';
import { Choice } from './AidsPanel';
import BarSlider from './BarSlider';
import NibDial from './NibDial';
import { RUB_TIPS, leadsOf } from '../fontlab/engine/rubTips';
import { rubShows } from './rubAway';

// [degrees, on the button, what it is for]
const SLANTS = [[30, '30°', 'The slant of a Latin pen'], [45, '45°', 'Halfway'], [135, '135°', 'The slant of a Bengali or Devanagari pen']]; const TURNS = [[0, '0°', 'Level: straight cuts across upright stems'], [45, '45°', 'On its corner']];
const Tick = ({ name, checked, onChange, label, title }) => <label {...{ [`data-eraser-${name}`]: '' }} className="flex items-center gap-1 text-[11px] text-gray-500 dark:text-gray-400 shrink-0" title={title}><input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="accent-brand-600" />{label}</label>;

/** `parts`: each in a panel of its own (the Tool tab), or one after the other (the sheet of a phone). */
const RubOptions = ({ tab, set, fixed, fat = false, parts = false }) => {
  const t = useT(); const on = rubShows(tab); const leads = leadsOf(on.way); const tip = tab.eraserTip || 'round'; const angle = tab.eraserAngle ?? (tip === 'flat' ? 45 : 0); const turns = tip === 'flat' || tip === 'square';
  const lead = leads.length > 0 && <Choice label="How the eraser is led" value={on.lead} options={leads} onChange={(v) => set({ eraserLead: v })} />;
  const tips = on.tip && <>
    <Choice label="The eraser’s tip" value={tip} options={RUB_TIPS} onChange={(v) => set({ eraserTip: v, eraserAngle: undefined })} />
    {turns && (parts ? <NibDial size={104} angle={angle} thinness={tip === 'flat' ? 0.12 : 1} onChange={(v) => set({ eraserAngle: v })} chips={tip === 'flat' ? SLANTS : TURNS} /> : <BarSlider fat={fat} label={t('Angle')} name={t('Angle of the eraser’s tip')} min={0} max={180} value={angle} says={`${angle}°`} onChange={(v) => set({ eraserAngle: v })} />)}
    {tip === 'round' && <Choice label="The ends of the rub" value={tab.eraserEnds === 'flat' ? 'flat' : 'round'} options={[['round', 'Round ends', 'The rub begins and ends round'], ['flat', 'Straight ends', 'The rub begins and ends in a straight cut']]} onChange={(v) => set({ eraserEnds: v })} />}
    {on.lead === 'free' && tip !== 'nib' && <Tick name="pressure" checked={!!tab.eraserPressure} onChange={(v) => set({ eraserPressure: v })} label={t('Wider when pressed')} title={t('With a pen that has pressure: press harder to rub wider')} />}
  </>;
  const same = on.wide && <Tick name="fixed" checked={!!fixed} onChange={(v) => set({ eraserFixed: v })} label={t('Same size at any zoom')} title={t('The eraser stays as wide on the screen when you zoom: close up it rubs out less')} />;
  const soft = on.soft && <BarSlider fat={fat} label={t('Round the corners')} name={t('Round the corners the cut makes')} title={t('The corners the cut makes are rounded by so many units; the others stay')} min={0} max={60} value={tab.eraserSoft || 0} says={tab.eraserSoft ? String(tab.eraserSoft) : t('Off')} onChange={(v) => set({ eraserSoft: v })} />;
  const first = on.first && <Tick name="first" checked={!!tab.eraserFirst} onChange={(v) => set({ eraserFirst: v })} label={t('Only the shape I touch first')} title={t('The strokes that lie over or beside it stay whole')} />;
  if (!parts) return <>{lead}{tips}{same}{soft}{first}</>;
  const row = (x) => <div className="flex flex-wrap items-center gap-x-2 gap-y-2">{x}</div>;
  return (
    <>
      {lead && <Panel id="tool-eraser-lead" title="How it is led">{row(lead)}<p className="mt-1.5 text-[11px] leading-snug text-gray-500 dark:text-gray-400">{t(leads.find(l => l[0] === on.lead)[2])}</p></Panel>}
      {(tips || same) && <Panel id="tool-eraser" title={tips ? 'Tip' : 'Width'}>{row(<>{tips}{same}</>)}</Panel>}
      {(soft || first) && <Panel id="tool-eraser-cut" title="The cut">{row(<>{soft}{first}</>)}</Panel>}
    </>
  );
};
export default RubOptions;
