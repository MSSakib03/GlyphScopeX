// The headline for letters that were drawn without one (matraBar.js): a card of the Headline page that shows which letters
// they are, how thick the line will be, and which of them leave their top open at the left.

import React, { useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { cn, plural } from '../utils/utils';
import { Button } from '../components/UIComponents';
import { barLine, barPlaces, barredLetters, findBareless, layBars, liftBars, openBar } from '../fontlab/engine/matraBar';
import { inEveryMaster } from '../fontlab/engine/masters';
import { keepLocked } from '../fontlab/engine/lockedLayers';
import { drawnOf } from '../fontlab/engine/headStyle';
import { drawnBefore, underDesigns } from '../fontlab/engine/designs';
import { Card, Row } from './pageBits';
import { editMaster } from './commands';
import { wordOf } from './glyphWords';
import { useWorked } from './useWorked';

const NONE = [];

/** The same change in the main master and in every other: `fn(font, name of the other master, or null)`. */
const everywhere = (p, fn) => { let at = null; return inEveryMaster(p, x => fn(x, at), (q, name, f) => { at = name; const out = editMaster(q, name, f).project; at = null; return out; }); };
const finger = 'max-md:min-h-10 [@media(pointer:coarse)]:min-h-10';

const HeadlineBars = ({ project, apply }) => {
  // (what a headline style or a design makes of a letter says nothing about its drawing: one without a line now may well have been drawn with one)
  const drawn = useMemo(() => drawnBefore(drawnOf(project)), [project]); const line = useMemo(() => barLine(drawn), [drawn]); const [found = NONE] = useWorked(() => findBareless(drawn), [drawn]); const bare = useMemo(() => found.filter(i => project.glyphs[i] && !project.glyphs[i].removed), [found, project]); /* (while new ones are looked for the last ones stand: a step back can have taken a letter away) */ const barred = useMemo(() => barredLetters(project), [project]);
  const [thick, setThick] = useState(null); const [open, setOpen] = useState(true); const size = thick ?? Math.round(line.hi - line.lo); const most = Math.round(project.upm * 0.16);
  const seen = useMemo(() => { const gids = [...bare, ...barred].slice(0, 7); const q = layBars(drawn, gids, { thick: size, open }).project; return gids.map(i => ({ contours: q.glyphs[i].contours, advance: q.glyphs[i].advance })); }, [drawn, bare, barred, size, open]);
  if (!bare.length && !barred.length) return null;
  const lay = (gids) => {
    let short = []; let back = new Set(); /* (letters with a locked layer: apply gives them back as they were, and says so) */ const ok = apply((p) => { const made = underDesigns(p, (d) => { short = layBars(d, gids, { thick: size, open }).short; const places = barPlaces(d); const share = size / Math.round(line.hi - line.lo); return everywhere(d, (x, name) => layBars(x, gids, name ? { share, open, places } : { thick: size, open }).project); }).project; back = new Set(keepLocked(p, made).kept.map(k => k.gid)); return made; }, gids === barred ? 'Changed the headline of letters' : `Headline on ${plural(gids.length, 'letter')}`);
    const n = gids.filter(i => !back.has(i)).length; short = short.filter(i => !back.has(i)); if (ok !== false && n) toast[short.length ? 'error' : 'success'](short.length ? `The headline is on, but ${plural(short.length, 'letter')} end${short.length === 1 ? 's' : ''} below it: ${short.slice(0, 8).map(i => wordOf(project, i)).join(' ')}. Draw ${short.length === 1 ? 'its' : 'their'} strokes up to the line.` : `${plural(n, 'letter')} hang${n === 1 ? 's' : ''} from the headline now.`, { id: 'bars', duration: short.length ? 8000 : 4000 });
  };
  const gap = (i) => project.glyphs[i].meta?.matra?.open;
  return (
    <Card title={bare.length ? `A headline for ${plural(bare.length, 'letter')} without one` : 'The headline the Studio laid'} text="One straight line from edge to edge of each letter. When the room beside a letter changes, its line follows, so the letters go on meeting.">
      {seen.length > 0 && <Row items={seen} upm={project.upm} className="w-full h-24 text-gray-900 dark:text-gray-100" />}
      {bare.length > 0 && <p className="text-xs text-gray-700 dark:text-gray-200">Without a headline: <span className="font-medium">{bare.slice(0, 40).map(i => wordOf(project, i)).join(' ')}</span></p>}
      <label className="flex flex-wrap items-center gap-2 text-xs text-gray-700 dark:text-gray-200"><span className="w-20">Thickness</span><input type="range" min={6} max={most} value={Math.min(most, size)} onChange={e => setThick(Number(e.target.value))} className={cn('flex-1 min-w-[8rem] max-w-xs accent-brand-600', finger)} /><span className="tabular-nums">{size} units{line.from === 'letters' ? `, ${size === Math.round(line.hi - line.lo) ? 'as in your letters' : `your letters have ${Math.round(line.hi - line.lo)}`}` : ''}</span></label>
      <label className={cn('flex items-center gap-2 text-xs text-gray-700 dark:text-gray-200', finger)}><input type="checkbox" checked={open} onChange={e => setOpen(e.target.checked)} className="rounded text-brand-600 accent-brand-600" /> Leave the top of letters such as খ গ প শ open at the left</label>
      <div className="flex flex-wrap gap-2">
        {bare.length > 0 && <Button size="sm" onClick={() => lay(bare)} className={finger}>Lay the headline on {bare.length === 1 ? 'it' : `these ${bare.length}`}</Button>}
        {barred.length > 0 && <Button size="sm" variant="outline" onClick={() => lay(barred)} className={finger}>Use this thickness on the {barred.length} laid here</Button>}
        {barred.length > 0 && <Button size="sm" variant="outline" onClick={() => apply(p => underDesigns(p, d => { const places = barPlaces(d); return everywhere(d, (x, name) => liftBars(x, barred, name && places)); }).project, 'Took the laid headlines off')} className={finger}>Take them off</Button>}
      </div>
      {barred.length > 0 && <div><p className="text-[11px] text-gray-500 dark:text-gray-400">Open at the left, or all the way. Press a letter to change it:</p><div className="mt-1 flex flex-wrap gap-1.5">{barred.map(i => <button key={i} type="button" aria-pressed={!!gap(i)} title={gap(i) ? 'Its top is open at the left. Press for a line all the way' : 'Its line runs all the way. Press to open it at the left'} onClick={() => apply(p => underDesigns(p, d => { const places = barPlaces(d); return everywhere(d, (x, name) => openBar(x, i, !gap(i), name && places)); }).project, `${gap(i) ? 'Closed' : 'Opened'} the headline of ${wordOf(project, i)}`)} className={cn('min-w-9 h-8 px-2 rounded-md border text-base', finger, 'max-md:min-w-10 [@media(pointer:coarse)]:min-w-10', gap(i) ? 'border-brand-600 bg-brand-50 dark:bg-brand-950/50 text-brand-800 dark:text-brand-200' : 'border-gray-200 dark:border-gray-700 text-gray-800 dark:text-gray-100')}>{wordOf(project, i)}</button>)}</div></div>}
    </Card>
  );
};

export default HeadlineBars;
