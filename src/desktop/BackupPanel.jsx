// The automatic backup on the Studio's first page: the folder, how often, and how many are kept. In a browser a line that leads to the app stands here.
import React, { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Button } from '../components/UIComponents';
import { cn } from '../utils/utils';
import { desktop } from './desktop';
import DesktopHint from './DesktopHint';
import { BACKED_UP, backUpNow, backupFault, isBackingUp } from './autoBackup';

const EVERY = [[15, '15 minutes'], [60, 'hour'], [240, '4 hours'], [1440, 'day']]; const KEEP = [5, 10, 20, 50];
const pick = 'min-h-8 text-xs px-1.5 py-1 rounded-md bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-gray-100';
const when = (at) => { const d = new Date(at); return d.toDateString() === new Date().toDateString() ? `today at ${d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : `on ${d.toLocaleString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}`; };

const Own = ({ className }) => {
  const [s, setS] = useState(null); const { backup } = desktop();
  const look = useCallback(() => { desktop().backup.state().then(setS).catch(err => console.error(err)); }, []);
  useEffect(() => { look(); window.addEventListener(BACKED_UP, look); return () => window.removeEventListener(BACKED_UP, look); }, [look]);
  const go = async (task) => { try { const next = await task(); if (next?.every) setS(next); return next; } catch (err) { toast.error(`That did not work: ${err.message}`, { id: 'auto-backup' }); return null; } };
  const choose = async () => { if (await go(() => backup.choose())) await backUpNow(); };
  if (!s) return null;
  const busy = isBackingUp(); const wrong = backupFault(); const line = cn('flex flex-wrap items-center gap-x-2 gap-y-1.5 text-xs text-gray-600 dark:text-gray-400', className);
  if (!s.folder) return <div data-auto-backup="off" className={line}><span>Automatic backup: all projects go into a folder of yours by themselves, while you work.</span><Button size="xs" variant="secondary" onClick={choose}>Choose the folder…</Button></div>;
  return (
    <div data-auto-backup="on" className={line}>
      <span className="min-w-0 break-words">Automatic backup into <b className="font-medium text-gray-800 dark:text-gray-200">{s.folder}</b>,</span>
      <label className="inline-flex items-center gap-1">when something changed, at most every <select value={s.every} onChange={(e) => go(() => backup.set({ every: +e.target.value, keep: s.keep }))} className={pick}>{EVERY.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
      <label className="inline-flex items-center gap-1" title="And the last one of each of the past seven days. Only backups GlyphScopeX made here are ever removed.">keeping the newest <select value={s.keep} onChange={(e) => go(() => backup.set({ every: s.every, keep: +e.target.value }))} className={pick}>{KEEP.map(v => <option key={v} value={v}>{v}</option>)}</select></label>
      <span role="status" className={cn('basis-full', wrong && !busy && 'text-red-700 dark:text-red-400')}>{busy ? 'Backing up…' : wrong ? `Last try: ${wrong}.` : ''}{!busy && s.last ? `${wrong ? ' ' : ''}Last backup ${when(s.last.at)}.` : ''}</span>
      <Button size="xs" variant="secondary" disabled={busy} onClick={() => backUpNow()}>Back up now</Button>
      <Button size="xs" variant="ghost" onClick={() => go(() => backup.show())}>Open the folder</Button>
      <Button size="xs" variant="ghost" disabled={busy} onClick={choose}>Another folder…</Button>
      <Button size="xs" variant="ghost" disabled={busy} onClick={() => go(() => backup.off())}>Turn off</Button>
    </div>
  );
};

const BackupPanel = ({ className }) => (desktop() ? <Own className={className} /> : <DesktopHint className={className} text="Automatic backup: all projects go into a folder of yours by themselves, while you work." />);
export default BackupPanel;
