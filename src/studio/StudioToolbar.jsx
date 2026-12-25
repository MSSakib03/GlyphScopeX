// The toolbar across the top, as in FontLab: tools in small groups in the middle, each group one
// button with a menu for the rest; the tool in hand is a pill that says its name. Masters sit on
// the left, the flag, zoom and search on the right.

import React, { memo } from 'react';
import { Type, Combine, Ellipsis, PanelLeft, PanelRight, PanelBottom, Search, ChevronDown, Flag, CircleHelp, Maximize2, Minimize2 } from 'lucide-react';
import { cn } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import { FLAGS } from '../editor/editorUtils';
import { Popover, IconBtn } from './ui';
import { showKeys } from './commands';
import { GlyphThumb } from './FontTab';
import { TOOLS, LINE_TOOLS, keysForCanvas } from './tools';
import { useNarrow } from './useDismiss';

const byGroup = (id) => TOOLS.filter(t => t.group === id);

// with names on, wide screens show each tool's name under its icon
const NAMED = 'xl:h-11 xl:rounded-lg';
const NAMED_BTN = 'xl:h-11 xl:flex-col xl:justify-center xl:gap-0.5 xl:min-w-[3rem] xl:px-1.5';
const NAME = 'hidden xl:block text-[10px] leading-none font-medium whitespace-nowrap';

/** One group: the button takes up the tool last used in it; the arrow lists the others. */
const ToolGroup = ({ tools, last, active, onPick, names, low = false, className }) => {
  const t = useT();
  const on = tools.find(x => x.id === active);
  const shown = on || tools.find(x => x.id === last) || tools[0];
  const Icon = shown.icon;
  return (
    <Popover className="w-72 py-1" menu={t('Tools like {n}', { n: t(shown.name) })} button={({ toggle, aria }) => (
      <div className={cn('flex items-center h-8 rounded-full transition-colors', className, names && NAMED, on ? 'bg-brand-600 text-white dark:bg-brand-500' : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800')}>
        <button type="button" onClick={() => onPick(shown.id)} aria-pressed={!!on} aria-label={t(shown.label)} title={`${t(shown.label)} (${showKeys(shown.keys)})`} className={cn('flex items-center gap-1.5 h-8', on ? 'pl-2.5' : 'pl-2', tools.length > 1 ? 'pr-0.5' : on ? 'pr-3' : 'pr-2', names && NAMED_BTN)}>
          <Icon size={17} />{names && <span className={NAME}>{t(shown.name)}</span>}{on && !low && <span className={cn(names && 'xl:hidden', 'max-sm:hidden text-[11px] font-semibold uppercase tracking-wide whitespace-nowrap')}>{t(shown.name)}</span>}
        </button>
        {tools.length > 1 && <button type="button" onClick={toggle} {...aria} aria-label={t('More tools like {n}', { n: t(shown.name) })} className={cn('h-8 pr-1.5 opacity-60 hover:opacity-100 [@media(pointer:coarse)]:pl-1.5 [@media(pointer:coarse)]:min-w-6', on && 'pr-2', 'max-[359px]:!px-1 max-[359px]:!min-w-0' /* four to a row at 320 px */)}><ChevronDown size={11} /></button>}
      </div>
    )}>
      {({ close }) => tools.map(x => (
        <button key={x.id} type="button" role="menuitemradio" aria-checked={x.id === active} onClick={() => { close(); onPick(x.id); }} className={cn('w-full flex items-center gap-2.5 px-3 py-1.5 text-left text-[13px] hover:bg-brand-50 dark:hover:bg-gray-800', x.id === active ? 'text-brand-700 dark:text-brand-200 font-medium' : 'text-gray-700 dark:text-gray-200')}>
          <x.icon size={16} className="shrink-0" /><span className="flex-1">{t(x.label)}</span><span className="text-[11px] text-gray-500 dark:text-gray-400">{showKeys(x.keys)}</span>
        </button>
      ))}
    </Popover>
  );
};

/** The masters as small drawings of the current glyph; the one being drawn is outlined. */
const MasterStrip = ({ masters, frame, current, onPick }) => (
  <div className="hidden lg:flex items-center gap-1 ml-1" role="radiogroup" aria-label="Masters" onKeyDown={(e) => {
    const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!by || e.altKey || keysForCanvas(e.target)) return;
    e.preventDefault(); e.stopPropagation(); // not for the points on the canvas
    const to = (masters.findIndex(m => m.on) + by + masters.length) % masters.length; onPick(masters[to].main ? null : masters[to].name); e.currentTarget.children[to]?.focus();
  }}>
    {masters.map(m => (
      <button key={m.name} type="button" role="radio" aria-checked={m.on} tabIndex={m.on ? 0 : -1} title={m.name} onClick={() => onPick(m.main ? null : m.name)}
        className={cn('w-8 h-8 rounded-md border p-0.5 text-gray-800 dark:text-gray-100', m.on ? 'border-brand-500 ring-1 ring-brand-500' : 'border-gray-200 dark:border-gray-700 hover:border-gray-400')}>
        <GlyphThumb project={m.project} gid={current} frame={frame} className="w-full h-full" />
      </button>
    ))}
  </div>
);

const MORE = ['change', 'cut', 'image', 'view'];
/** On a phone the tools used less share one button, so that all stand in two rows and leave the screen to the letter. */
const MoreTools = ({ active, onPick, onConjuncts, conjunctsOn }) => {
  const t = useT(); const tools = MORE.flatMap(byGroup); const on = tools.find(x => x.id === active); const Icon = on?.icon || Ellipsis;
  const row = 'w-full flex items-center gap-2.5 px-3 py-2 text-left text-[13px] hover:bg-brand-50 dark:hover:bg-gray-800';
  return (
    <Popover align="right" className="w-72 py-1" menu={t('More tools')} button={({ toggle, aria }) => (
      <button type="button" onClick={toggle} {...aria} aria-label={on ? `${t('More tools')}: ${t(on.name)}` : t('More tools')} title={t('More tools')} className={cn('flex items-center gap-1 h-8 px-2 rounded-full', on || conjunctsOn ? 'bg-brand-600 text-white dark:bg-brand-500' : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800')}><Icon size={17} /><ChevronDown size={11} className="opacity-60" /></button>
    )}>
      {({ close }) => <>
        {tools.map(x => <button key={x.id} type="button" role="menuitemradio" aria-checked={x.id === active} onClick={() => { close(); onPick(x.id); }} className={cn(row, x.id === active ? 'text-brand-700 dark:text-brand-200 font-medium' : 'text-gray-700 dark:text-gray-200')}><x.icon size={16} className="shrink-0" /><span className="flex-1">{t(x.label)}</span></button>)}
        {onConjuncts && <button type="button" role="menuitem" onClick={() => { close(); onConjuncts(); }} className={cn(row, 'text-gray-700 dark:text-gray-200')}><Combine size={16} className="shrink-0" /><span className="flex-1">{t('Conjuncts: build one from its letters')}</span></button>}
      </>}
    </Popover>
  );
};

/** `low`: a window with little height keeps the tools in one row, without the name of the one in hand; on a phone the zoom and the help wait in the menus, and the flag until it is upright. */
const StudioToolbar = ({ names = true, low = false, tool, mode, inText, onTool, onMode, onText, onConjuncts, conjunctsOn, lastTools, masters, frame, current, onMaster, flag, onFlag, canFlag = current !== null, zoom, onZoom, onSearch, panels, why = {}, onPanel, full, onFull }) => {
  const t = useT();
  const active = inText ? (mode === 'draw' ? tool : mode) : null;
  const group = (id) => <ToolGroup key={id} tools={byGroup(id)} last={lastTools[id]} active={active} onPick={onTool} names={names} low={low} />;
  const aside = low && 'max-lg:hidden'; const phone = useNarrow(640);
  const flagColor = FLAGS.find(f => f.value === flag)?.value;
  return (
    <div className="relative z-40 flex items-center gap-1 px-1.5 py-1 min-h-[44px] border-b border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900" role="toolbar" aria-label={t('Tools')}>
      <IconBtn icon={PanelLeft} label="Font map" keys="Alt+[" active={panels.map && !why.map} why={why.map} onClick={() => onPanel('map')} className="hidden md:inline-flex" />
      {masters.length > 1 && current !== null && <MasterStrip masters={masters} frame={frame} current={current} onPick={onMaster} />}
      <div className={cn('flex-1 min-w-0 flex lg:justify-center items-center gap-0.5', low ? 'max-sm:flex-wrap' : 'flex-wrap')}>
        {group('pick')}
        <ToolGroup tools={LINE_TOOLS} last={lastTools.line} active={active} onPick={onMode} names={names} low={low} />
        <button type="button" onClick={onText} title={`${t('Text: type a line to draw in')} (T)`} aria-label={t('Text')} className={cn('flex items-center h-8 px-2 rounded-full text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800', names && NAMED, names && NAMED_BTN)}><Type size={17} />{names && <span className={NAME}>{t('Text')}</span>}</button>
        {/* the tools used most stand side by side where there is room; in a narrow window they share a button */}
        {byGroup('paint').map(x => <ToolGroup key={x.id} tools={[x]} active={active} onPick={onTool} names={names} low={low} className="max-lg:hidden" />)}
        <span className="lg:hidden">{group('paint')}</span>
        {phone ? ['pen', 'shape'].map(group) : ['pen', 'change', 'cut', 'shape', 'image'].map(group)}
        {phone && <MoreTools active={active} onPick={onTool} onConjuncts={onConjuncts} conjunctsOn={conjunctsOn} />}
        {!phone && onConjuncts && (
          <button type="button" onClick={onConjuncts} aria-pressed={conjunctsOn} title={t('Conjuncts: build one from its letters')} className={cn('flex items-center gap-1.5 h-8 px-2.5 rounded-full', names && NAMED, names && NAMED_BTN, conjunctsOn ? 'bg-brand-600 text-white dark:bg-brand-500' : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800')}>
            <Combine size={17} />{names && <span className={NAME}>{t('Conjuncts')}</span>}<span className={cn(names && 'xl:hidden', 'text-[11px] font-semibold uppercase tracking-wide whitespace-nowrap', !conjunctsOn && 'max-2xl:hidden')}>{t('Conjuncts')}</span>
          </button>
        )}
        {!phone && group('view')}
      </div>
      <div className={cn(aside)}><Popover align="right" className="p-2 flex gap-1.5" menu={t('Flag')} across button={({ toggle, aria }) => (
        <button type="button" onClick={toggle} {...aria} disabled={!canFlag} title={t('Flag')} aria-label={t('Flag')} className="hidden sm:flex w-8 h-8 items-center justify-center rounded-md hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-500 dark:text-gray-400 disabled:opacity-40"><Flag size={16} style={flagColor ? { color: flagColor, fill: flagColor } : undefined} /></button>
      )}>
        {({ close }) => (
          <>
            <button type="button" role="menuitemradio" aria-checked={!flag} onClick={() => { onFlag(undefined); close(); }} aria-label={t('No flag')} className="w-5 h-5 rounded-full border border-gray-300 dark:border-gray-600" />
            {FLAGS.map(f => <button key={f.value} type="button" role="menuitemradio" aria-checked={f.value === flag} onClick={() => { onFlag(f.value); close(); }} aria-label={`${f.label} flag`} title={f.label} style={{ background: f.value }} className="w-5 h-5 rounded-full" />)}
          </>
        )}
      </Popover></div>
      {inText && zoom && (
        <div className={cn(aside)}><Popover align="right" className="w-32 py-1" menu={t('Zoom')} button={({ toggle, aria }) => <button type="button" onClick={toggle} {...aria} aria-label={t('Zoom')} className="hidden sm:block h-7 px-2 rounded-full text-[11px] font-semibold tabular-nums bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-200">{Math.round(zoom * 100)}%</button>}>
          {({ close }) => [['fit', t('Fit')], [0.25, '25%'], [0.5, '50%'], [1, '100%'], [2, '200%'], [4, '400%']].map(([z, label]) => <button key={label} type="button" role="menuitem" onClick={() => { onZoom(z); close(); }} className="w-full px-3 py-1 text-left text-[13px] text-gray-700 dark:text-gray-200 hover:bg-brand-50 dark:hover:bg-gray-800">{label}</button>)}
        </Popover></div>
      )}
      <IconBtn icon={Search} label="Commands and glyphs" keys="Ctrl+K" onClick={onSearch} />
      <IconBtn icon={CircleHelp} label="Help for this tool" keys="F1" active={panels.help} onClick={() => onPanel('help')} className={cn('max-sm:hidden', aside)} />
      {full !== null && <IconBtn icon={full ? Minimize2 : Maximize2} label={full ? 'Show the panels again' : 'Full canvas: only the tools and the letter'} keys="F" active={full} onClick={onFull} />}
      <IconBtn icon={PanelBottom} label="Preview" keys="Alt+V" active={panels.preview && !why.preview} why={why.preview} onClick={() => onPanel('preview')} className="hidden md:inline-flex" />
      <IconBtn icon={PanelRight} label={panels.inspector ? 'Hide the panels' : 'Show the panels'} keys="Alt+]" active={panels.inspector && !why.inspector} why={why.inspector} onClick={() => onPanel('inspector')} />
    </div>
  );
};

export default memo(StudioToolbar); // drawn again only when what it is given changes
