// Help beside the drawing (F1): what the tool in hand is for and what the mouse and keys do with
// it. It follows the tool, the mode and the page, so there is nothing to look up.

import React, { useState } from 'react';
import { CircleHelp, Compass, GraduationCap, Search, X } from 'lucide-react';
import { setTips, tipsAgain, tipsOn } from './hints';
import { startBasics } from './basicsStart';
import SideDock from './SideDock';
import { cn } from '../utils/utils';
import ScriptHelp from './ScriptHelp';
import { fingerOnly, touchRows } from './traceFlow';
import { IconBtn, Kbd } from './ui';
import { keyText, showKeys } from './commands';
import { TOOLS, LINE_TOOLS, PAGE_HELP, EVERYWHERE } from './tools';
import { openHelpSearch } from './helpList';
import { startTour } from './tour';
import toast from 'react-hot-toast';

const more = 'w-full flex items-center gap-2 h-8 [@media(pointer:coarse)]:h-10 px-2 rounded-md text-xs font-medium text-brand-700 dark:text-brand-300 hover:bg-brand-50 dark:hover:bg-gray-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500';

const Rows = ({ rows }) => (
  <dl className="space-y-2">
    {rows.map(([act, does]) => (
      <div key={act}><dt className="text-xs font-medium text-gray-900 dark:text-white">{keyText(act)}</dt><dd className="text-xs leading-snug text-gray-500 dark:text-gray-400">{keyText(does)}</dd></div>
    ))}
  </dl>
);

const HelpPanel = ({ page, tool, mode, onClose, project = null, current = null, phone = false }) => {
  const drawing = page === 'text'; const [tips, setShown] = useState(tipsOn);
  const it = drawing ? (mode === 'draw' ? TOOLS.find(x => x.id === tool) : LINE_TOOLS.find(x => x.id === mode)) : PAGE_HELP[page];
  if (!it) return null;
  const Icon = it.icon || CircleHelp; const finger = fingerOnly(); const how = finger ? touchRows(it.how) : it.how; // (no keys are named where there are none)
  // over the panel at the right, or a sheet under the letter on a phone: the letter stays in sight and keeps its place
  const body = (beside) => (
    <aside data-help={beside ? 'beside' : phone ? 'sheet' : 'side'} className={cn('flex flex-col bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-800', beside ? 'flex-1 min-h-0' : phone ? 'z-30 shrink-0 h-[44%] border-t rounded-t-2xl shadow-[0_-6px_24px_rgba(0,0,0,0.18)]' : 'w-60 shrink-0 border-l')} aria-label="Help">
      <div className="flex items-center h-8 pl-3 pr-1 text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400"><span className="flex-1">Help</span><IconBtn icon={X} label="Close the help" of="help" keys="F1" onClick={onClose} className="w-7 h-7" size={14} /></div>
      <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar px-3 pb-4 space-y-4">
        <div className="flex items-center gap-2.5"><span className="w-9 h-9 shrink-0 rounded-lg bg-brand-600 text-onpress flex items-center justify-center"><Icon size={18} /></span>
          <span className="flex-1 text-sm font-semibold text-gray-900 dark:text-white">{it.name}</span>{it.keys && !finger && <Kbd>{showKeys(it.keys)}</Kbd>}</div>
        <p className="text-sm leading-snug text-gray-700 dark:text-gray-200">{keyText(it.about)}</p>
        {how.length > 0 && <Rows rows={how} />}
        <div className="pt-3 border-t border-gray-100 dark:border-gray-800 space-y-0.5">
          <button type="button" className={more} onClick={openHelpSearch}><Search size={14} aria-hidden="true" />Search all the help</button>
          <button type="button" className={more} onClick={() => { if (window.innerWidth < 768) onClose(); startTour(); }}><Compass size={14} aria-hidden="true" />Take the tour of the Studio</button>
          <button type="button" className={more} onClick={startBasics}><GraduationCap size={14} aria-hidden="true" />Learn the basics by doing</button>
          <label className={more}><input type="checkbox" checked={tips} onChange={(e) => { setTips(e.target.checked); setShown(e.target.checked); }} className="rounded text-brand-600 accent-brand-600" />Tips while I work</label>
          {tips && <button type="button" className={more} onClick={() => { tipsAgain(); toast('The tips you have seen come again when they fit.', { id: 'tip-off' }); }}><CircleHelp size={14} aria-hidden="true" />Show me the tips again</button>}
        </div>
        {project && <ScriptHelp project={project} current={drawing ? current : null} />}
        {drawing && <div className="pt-3 border-t border-gray-100 dark:border-gray-800 space-y-2"><h3 className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">With every tool</h3><Rows rows={(finger ? touchRows(EVERYWHERE) : EVERYWHERE).filter(([act]) => !how.some(row => row[0] === act))} /></div>}
      </div>
    </aside>
  );
  return phone ? body(false) : <SideDock>{body}</SideDock>;
};

export default HelpPanel;
