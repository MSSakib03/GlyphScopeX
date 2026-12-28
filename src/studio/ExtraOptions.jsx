// The options of Push, Line and arc, and Bricks. `part`: 'row' (a phone: one row, all of it under More), 'strip' (over the
// canvas: the few main ones) or 'tab' (the rest, in the Tool tab).

import React from 'react';
import { Blocks, RotateCcw, Trash2 } from 'lucide-react';
import { cn } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import NumberField from './NumberField';
import BarSlider, { WidthSlider } from './BarSlider';
import { Choice } from './AidsPanel';
import { radioKeys } from './tools';
import { contoursToPath } from '../fontlab/engine/outline';
import { pickedContours } from '../fontlab/engine/canvasOps';
import { BRICKS, brickFrom, brickShape } from '../fontlab/engine/bricks';
import { ENDS, arcsOf, bricksOf, cellsOf, changeArc, endsOf, lineBrush, lineWidth, pushOf, putCells, setBricks } from './extraTools';

const keys = radioKeys();
const Num = (props) => <NumberField {...props} className="flex items-center gap-1 shrink-0" inputClassName="!mt-0 !py-0.5 w-[4.2rem]" />;
const Hint = ({ children }) => <span data-hint className="text-[11px] leading-tight text-gray-500 dark:text-gray-400 max-md:hidden">{children}</span>;
const Check = ({ on, onChange, children, ...rest }) => <label {...rest} className="flex items-center gap-1.5 text-[11px] text-gray-700 dark:text-gray-200 shrink-0"><input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} className="accent-brand-600" />{children}</label>;
const btn = 'flex items-center gap-1 h-7 px-2 rounded-md text-[11px] font-medium text-brand-700 dark:text-brand-300 hover:bg-brand-50 dark:hover:bg-gray-800 disabled:opacity-40 shrink-0';

const Push = ({ x, part, fat }) => {
  const t = useT(); const p = pushOf(x); const main = part !== 'tab';
  return <>
    {main && <>{part === 'strip' && <Num label={t('Size')} value={p.size} min={8} max={x.project.upm} onChange={v => x.setTab({ pushSize: v })} />}<WidthSlider fat={fat} least={8} value={p.size} upm={x.project.upm} name={t('Size of the finger')} onChange={v => x.setTab({ pushSize: Math.max(8, v) })} />
      <BarSlider fat={fat} label={t('Strength')} name={t('How much the outline goes along')} min={10} max={100} value={Math.round(p.strength * 100)} says={`${Math.round(p.strength * 100)}%`} onChange={v => x.setTab({ pushStrength: v })} /></>}
    {part === 'strip' && <Hint>{t('Push the outline like clay: what lies under the ring goes along.')}</Hint>}
    {part !== 'strip' && (p.fits ? <span className="text-[11px] text-gray-600 dark:text-gray-300">{t('This letter has other masters: its straight edges stay straight, so that they still fit.')}</span> : <Check data-push-bend on={p.bend} onChange={v => x.setTab({ pushBend: v })} title={t('A straight edge that is pushed in its middle gets a curve')}>{t('Straight edges bend too')}</Check>)}
  </>;
};

const Arc = ({ x, part, fat }) => {
  const t = useT(); const held = arcsOf(x).find(q => q.id === x.pick) || null; const width = held ? held.item.size : lineWidth(x);
  const wide = (v) => { x.setTab({ arcWidth: v }); if (held) changeArc(x, held.id, { size: v }, 'Width of a line', true); };
  const ends = held ? (held.item.brush.id === 'round' && ['round', 'butt'].includes(held.item.brush.cap) ? held.item.brush.cap : 'brush') : endsOf(x);
  return <>
    {part !== 'tab' && <><Choice label="What a drag draws" value={x.tab.arcShape === 'arc' ? 'arc' : 'line'} options={[['line', 'Line', 'A straight line'], ['arc', 'Arc', 'A piece of a circle']]} onChange={v => x.setTab({ arcShape: v })} />
      {part === 'strip' && <Num label={t('Width')} value={width} min={2} max={x.project.upm} onChange={wide} />}<WidthSlider fat={fat} value={width} upm={x.project.upm} name={t('Width of the line')} onChange={wide} /></>}
    {part === 'strip' && <Hint>{t(held ? 'Drag a round handle to move an end, the square one to bend the line.' : 'Drag from one end to the other; Shift for 15° steps.')}</Hint>}
    {part !== 'strip' && <><Choice label="The ends of the line" value={ends} options={ENDS} onChange={(v) => { x.setTab({ arcEnds: v }); if (held) changeArc(x, held.id, { brush: lineBrush(x, v) }, 'Ends of a line'); }} />
      <Check data-arc-flip on={!!x.tab.arcFlip} onChange={v => x.setTab({ arcFlip: v })} title={t('A new arc bends to the other side')}>{t('Arcs bend the other way')}</Check></>}
  </>;
};

const Bricks = ({ x, part }) => {
  const t = useT(); const own = bricksOf(x); const chosen = pickedContours(x.pointSel); const { cells, live } = cellsOf(x);
  const all = [...BRICKS.map(b => ({ ...b, name: t(b.name) })), ...own.map(b => ({ id: b.name, name: b.name, turns: true, own: true }))]; const now = all.find(b => b.id === (x.tab.brick || 'square')) || all[0]; const turn = x.tab.brickTurn || 0;
  const cell = (patch, label) => { x.setTab({ ...(patch.size ? { cellSize: patch.size } : {}), ...(patch.gap !== undefined ? { cellGap: patch.gap } : {}) }); if (live && !x.refuse()) putCells(x, { ...cells, ...patch }, label); };
  const make = () => {
    const from = chosen.length ? chosen.map(i => x.g.contours[i]) : x.own; let name = x.g.name; for (let n = 2; all.some(b => b.id === name); n++) name = `${x.g.name} ${n}`; const made = brickFrom(from, name); if (!made) return;
    setBricks(x, l => [...l, made], `Made a brick: ${name}`); x.setTab({ brick: name, brickTurn: 0 });
  };
  const palette = (
    <span role="radiogroup" aria-label={t('Brick')} data-bricks onKeyDown={keys} className={cn('flex items-center gap-1 shrink-0', part === 'row' && 'max-w-[9.5rem] overflow-x-auto [[data-all]_&]:max-w-none [[data-all]_&]:flex-wrap [[data-all]_&]:shrink')}>
      {all.map(b => <button key={b.id} type="button" role="radio" data-brick={b.id} aria-checked={b.id === now.id} tabIndex={b.id === now.id ? 0 : -1} aria-label={b.name} title={b.name} onClick={() => x.setTab({ brick: b.id, brickRub: false })} className={cn('w-7 h-7 max-md:w-10 max-md:h-10 shrink-0 rounded-md flex items-center justify-center', b.id === now.id ? 'bg-brand-100 dark:bg-brand-800 text-brand-800 dark:text-white' : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800')}>
        <svg width="18" height="18" viewBox="-0.06 -1.06 1.12 1.12" aria-hidden="true"><path d={contoursToPath(brickShape(b.id, own), 3)} transform={`${b.id === now.id && b.turns ? `rotate(${-90 * turn} 0.5 -0.5) ` : ''}scale(1,-1)`} fill="currentColor" /></svg>
      </button>)}
    </span>
  );
  const turnBtn = <button type="button" data-brick-turn disabled={!now.turns} onClick={() => x.setTab({ brickTurn: (turn + 1) % 4 })} title={t('A quarter turn')} className={btn}><RotateCcw size={13} /> {t('Turn')}</button>;
  const rub = <Check data-brick-rub on={!!x.tab.brickRub} onChange={v => x.setTab({ brickRub: v })} title={t('A drag takes bricks away, as with Alt held')}>{t('Take away')}</Check>;
  const size = <Num label={t('Cell')} value={cells.size} min={4} max={2000} onChange={v => cell({ size: v }, 'Size of the cells')} title={t('The side of a cell, in units; the bricks of this letter go along')} />;
  if (part === 'strip') return <>{palette}{turnBtn}{rub}{size}</>;
  const rest = <>
    {part === 'row' && <>{turnBtn}{rub}{size}</>}
    <Num label={t('Gap')} value={Math.round(cells.gap * 100)} min={0} max={60} suffix="%" onChange={v => cell({ gap: v / 100 }, 'Gap between the bricks')} title={t('White between the bricks, in hundredths of a cell')} />
    <button type="button" data-brick-make disabled={!x.own.length} onClick={make} title={t('The chosen shapes, or the whole letter, become a brick for every letter of this font')} className={btn}><Blocks size={13} /> {t(chosen.length ? 'Make a brick of the chosen shapes' : 'Make a brick of this letter')}</button>
    {now.own && <button type="button" data-brick-drop onClick={() => { setBricks(x, l => l.filter(b => b.name !== now.id), `Removed the brick ${now.id}`); x.setTab({ brick: 'square' }); }} title={t('Letters made with it keep their shape')} className={btn}><Trash2 size={13} /> {t('Remove this brick')}</button>}
  </>;
  return <>{part === 'row' && palette}{rest}</>;
};

const ExtraOptions = ({ x, part, fat = false }) => (x.tool === 'push' ? <Push x={x} part={part} fat={fat} /> : x.tool === 'arc' ? <Arc x={x} part={part} fat={fat} /> : <Bricks x={x} part={part} />);
export default ExtraOptions;
