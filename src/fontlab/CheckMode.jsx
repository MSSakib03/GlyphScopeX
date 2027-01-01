import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Info, CheckCircle2, FileDown, Wand2, Eye } from 'lucide-react';
import toast from 'react-hot-toast';
import { Button } from '../components/UIComponents';
import { cn, plural, sanitizeFileName } from '../utils/utils';
import { checkProject } from './engine/health';
import { fixAllProblems } from './engine/batch';
import { accentsToLook, inOrder, progressOf, scriptsWithLetters } from './engine/fixList';
import { familyName, styleName } from './engine/project';
import { bankOf } from '../studio/wordBank';
import { TONE, lettersOf, panelCls } from './labUtils';
import WebPreview from './WebPreview';
import ConjunctCheck from './ConjunctCheck';
import IssueCard from './IssueCard';
import GoogleChecks from './GoogleChecks';
import { getPref, setPref } from './labPrefs';
import { clusterScriptsOf, everydayClusters, testConjuncts } from './engine/conjuncts';
import { extremesText } from './engine/scripts';
import { findOverlaps, loadPathOps, overlapsInGlyph, pathOpsReady, removeOverlapsIn } from './engine/pathops';
import { hasMasters, joinInMasters } from './engine/masters';

const looked = new Map(); // font → what was found so far, while the app is open
const fontKey = (p) => `${familyName(p)}|${styleName(p)}`; // (each style of a family has a list of its own)
const GOOGLE_PREF = 'gsx.lab.googleChecks';

/** Problems in the font, each with what it means and a way to fix it. */
const CheckMode = ({ project, apply, onShowGlyphs, family, originalFamily, buffer, onEditGlyph, madeHere = false }) => {
  // looked at in a pause: the list may be a moment behind the drawing
  const [seen, setSeen] = useState(project);
  useEffect(() => { if (seen === project) return undefined; const t = setTimeout(() => setSeen(project), 350); return () => clearTimeout(t); }, [project, seen]);
  const words = useMemo(() => scriptsWithLetters(seen).slice(0, 2).flatMap(s => bankOf(s)).slice(0, 400), [seen]);
  const accents = useMemo(() => { const l = accentsToLook(seen); const say = [['touch', 'touch the letter'], ['far', 'stand far off it'], ['line', 'reach out of the line']].flatMap(([k, s]) => { const n = l.filter(x => x.why === k).length; return n ? [`${n} ${s}`] : []; }); return l.length ? [{ id: 'accents', severity: 'info', title: `${plural(l.length, 'accented letter')} to look at`, detail: `Built from a letter and its accent, and worth a look: ${say.join(', ')}. The others sit as they should.`, glyphs: l.map(x => x.gid) }] : []; }, [seen]);
  const issues = useMemo(() => inOrder(seen, [...checkProject(seen, { madeHere }), ...accents], words), [seen, madeHere, words, accents]);
  // how far one is: what was found since this font was first looked at, and what of it is solved
  const [, again] = useState(0); const progress = useMemo(() => { const k = fontKey(seen); const next = progressOf(looked.get(k), issues); looked.set(k, next); return next; }, [issues, seen]);
  const [showInfo, setShowInfo] = useState(true);
  const recommended = issues.filter(i => i.severity !== 'info' && i.fixes?.length);
  const fixAll = () => apply(p => fixAllProblems(p, { madeHere }), `Fixed ${plural(recommended.length, 'problem')}`);
  const use = (issue, fix) => {
    let left = []; let was = null; apply((p) => { const q = fix.apply(p); was = p; if (issue.outline) left = issue.glyphs.filter(i => p.glyphs[i] && q.glyphs[i].contours === p.glyphs[i].contours); return q; }, fix.label);
    if (!left.length) return; const styled = left.filter(i => was.glyphs[i].meta?.headed).length; const others = left.length - styled;
    toast([others && `${plural(others, 'glyph')} left as drawn: without these points ${others === 1 ? 'it' : 'they'} would look different in another master, or no longer fit it.`, styled && `${plural(styled, 'glyph')} left: the points come with the headline style that is on.`].filter(Boolean).join(' '), { id: 'fix-left', duration: 6000 });
  };
  const [google, setGoogle] = useState(() => getPref(GOOGLE_PREF, false) === true);
  // everything this page tells, in one file: worked out for the font as it is now
  const [writing, setWriting] = useState(false);
  const report = async () => {
    setWriting(true);
    try {
      const [{ reportHtml }, { saveAs }, { breath, inPieces }, { googleChecking }] = await Promise.all([import('./checkReport'), import('file-saver'), import('./engine/pieces'), import('./engine/googleChecks'), loadPathOps().catch(() => {})]); const all = [...issues];
      if (!seen.gvarInfo && pathOpsReady()) { const gids = await inPieces(findOverlaps(seen)); if (gids.length) all.push({ id: 'overlap', severity: 'info', title: `${plural(gids.length, 'glyph')} ${gids.length === 1 ? 'has' : 'have'} overlapping contours`, detail: 'Fine in most apps; some editors, cutting machines and older printers show the overlap as a hole or a dark patch.', glyphs: gids }); }
      const scripts = clusterScriptsOf(seen).filter(sc => everydayClusters(sc.id).length); const hb = scripts.length && buffer ? await (await import('../utils/hb')).getHarfBuzz() : null;
      const conjuncts = [];
      if (hb) for (const sc of scripts) { const list = everydayClusters(sc.id); const rows = []; for (let i = 0; i < list.length; i += 24) { await breath(); rows.push(...testConjuncts(hb, buffer, seen, list.slice(i, i + 24))); } conjuncts.push({ script: sc.name, rows }); }
      const html = reportHtml(seen, { issues: all, google: google ? await inPieces(googleChecking(seen)) : null, conjuncts });
      saveAs(new Blob([html], { type: 'text/html;charset=utf-8' }), `${sanitizeFileName(`${familyName(seen)} ${styleName(seen)}`)} - font check.html`);
    } catch (err) { console.error(err); toast.error(`The report could not be made: ${err?.message || err}`); } finally { setWriting(false); }
  };
  const counts = { error: 0, warning: 0, info: 0 };
  issues.forEach(i => { counts[i.severity]++; });
  const shown = showInfo ? issues : issues.filter(i => i.severity !== 'info');
  return (
    <div className="space-y-4">
      <div className={cn(panelCls, 'p-4 flex flex-wrap items-center gap-3')}>
        {issues.length === 0 ? (
          <div className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300"><CheckCircle2 size={18} className="text-green-600" /> No problems found.</div>
        ) : (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            {counts.error > 0 && <span className={cn('font-semibold', TONE.error)}>{plural(counts.error, 'problem')}</span>}
            {counts.warning > 0 && <span className={cn('font-semibold', TONE.warning)}>{plural(counts.warning, 'warning')}</span>}
            {counts.info > 0 && <span className={TONE.info}>{plural(counts.info, 'note')}</span>}
          </div>
        )}
        <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
          {counts.info > 0 && <label className="flex items-center gap-1.5 text-xs text-gray-600 dark:text-gray-300 cursor-pointer"><input type="checkbox" className="rounded text-brand-600" checked={showInfo} onChange={(e) => setShowInfo(e.target.checked)} /> Show notes</label>}
          <Button size="sm" variant="outline" disabled={writing} onClick={report} title="Everything this page tells, as a page to keep, print or send"><FileDown size={14} /> {writing ? 'Writing…' : 'Report'}</Button>
          {recommended.length > 0 && <Button size="sm" onClick={fixAll}><Wand2 size={14} /> Fix {recommended.length === 1 ? 'it' : `all ${recommended.length}`}</Button>}
        </div>
        {progress.total > 0 && (
          <div className="w-full flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-700 dark:text-gray-200" data-fix-progress>
            <span className="font-medium tabular-nums">{progress.done === progress.total ? `All ${progress.total} solved` : `${progress.done} of ${progress.total} solved`}</span>
            <div className="flex-1 min-w-[6rem] max-w-md h-1.5 rounded-full bg-gray-200 dark:bg-gray-800 overflow-hidden" role="progressbar" aria-label="Problems solved" aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.done}><div className="h-full rounded-full bg-emerald-600 motion-safe:transition-all" style={{ width: `${(progress.done / progress.total) * 100}%` }} /></div>
            {progress.done > 0 && <><span className="min-w-0 text-gray-600 dark:text-gray-400">Solved: {progress.solved.slice(0, 4).join(' · ')}</span><button type="button" className="text-brand-700 dark:text-brand-300 hover:underline max-md:min-h-10 [@media(pointer:coarse)]:min-h-10" onClick={() => { looked.delete(fontKey(seen)); again(n => n + 1); setSeen({ ...seen }); }}>Count anew</button></>}
          </div>
        )}
      </div>

      <ul className="space-y-2">
        {shown.map(issue => <IssueCard key={issue.id} issue={issue} project={seen} family={family} use={use} onShowGlyphs={onShowGlyphs} />)}
      </ul>

      <OverlapNote project={project} apply={apply} onShowGlyphs={onShowGlyphs} family={family} />

      <GoogleChecks on={google} setOn={(v) => { setGoogle(v); setPref(GOOGLE_PREF, v); }} project={seen} family={family} use={use} onShowGlyphs={onShowGlyphs} />

      {clusterScriptsOf(project).filter(sc => everydayClusters(sc.id).length).map(sc => <ConjunctCheck key={sc.id} script={sc.id} project={project} apply={apply} buffer={buffer} family={family} onEditGlyph={onEditGlyph} onShowGlyphs={onShowGlyphs} />)}

      <div className="space-y-2">
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">On a web page</h3>
        <WebPreview family={family} originalFamily={originalFamily} sample={extremesText(project)} />
      </div>
    </div>
  );
};

const overlaps = new WeakMap(); // glyph → whether its contours overlap (an edit makes a new one)

/** Glyphs whose contours overlap: fine for most apps, but some tools and older printers draw them wrongly. */
const OverlapNote = ({ project, apply, onShowGlyphs, family }) => {
  const [found, setFound] = useState(null); // { project, gids }
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    if (project.gvarInfo) return undefined;
    // a few glyphs at a time, so a large font doesn't hold up the page
    const check = async () => {
      await loadPathOps();
      const gids = []; let from = performance.now();
      for (let i = 0; i < project.glyphs.length && live; i++) {
        const g = project.glyphs[i];
        if (g.removed || g.components?.length || !g.contours.length) continue;
        if (!overlaps.has(g)) {
          if (performance.now() - from > 12) { await new Promise((next) => { setTimeout(next, 0); }); from = performance.now(); }
          overlaps.set(g, overlapsInGlyph(g));
        }
        if (overlaps.get(g)) gids.push(i);
      }
      if (live) { setFound({ project, gids }); setFailed(false); }
    };
    const t = setTimeout(() => { check().catch((err) => { console.error(err); if (live) setFailed(true); }); }, 400);
    return () => { live = false; clearTimeout(t); };
  }, [project]);
  if (failed) return <p className={cn(panelCls, 'p-4 flex items-center gap-2.5 text-xs text-gray-600 dark:text-gray-400')}><AlertTriangle size={18} className={cn('shrink-0', TONE.warning)} /> Overlaps could not be checked: the outline tools did not load. Reload the page to try again.</p>;
  if (project.gvarInfo || !found || found.project !== project || !found.gids.length) return null;
  const { gids } = found;
  const join = () => {
    const r = hasMasters(project) ? joinInMasters(project, gids) : removeOverlapsIn(project, gids); const left = r.left?.length || 0;
    if (r.changed.length) apply(() => r.project, `Removed overlaps in ${plural(r.changed.length, 'glyph')}`);
    if (left) toast(`${plural(left, 'glyph')} left as drawn: joined, ${left === 1 ? 'its' : 'their'} masters would no longer fit each other.`, { id: 'overlap', duration: 6000 });
  };
  return (
    <div className={cn(panelCls, 'p-4 space-y-2')}>
      <div className="flex items-start gap-2.5">
        <Info size={18} className={cn('shrink-0 mt-0.5', TONE.info)} />
        <div className="min-w-0 flex-1 space-y-1">
          <h3 className="text-sm font-semibold text-gray-900 dark:text-white">{plural(gids.length, 'glyph')} {gids.length === 1 ? 'has' : 'have'} overlapping contours</h3>
          <p className="text-xs text-gray-600 dark:text-gray-400">Shapes drawn over each other are fine in most apps, but some editors, cutting machines and older printers show the overlap as a hole or a dark patch. Removing overlaps joins them into one outline and keeps the look.</p>
          <p className="text-sm text-gray-800 dark:text-gray-200 break-words" style={{ fontFamily: family ? `"${family}"` : undefined }}>{lettersOf(project, gids)}</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5 pl-7">
        <Button size="sm" variant="outline" onClick={join}><Wand2 size={13} /> Remove overlaps</Button>
        <Button size="sm" variant="outline" onClick={() => onShowGlyphs(gids, 'Overlapping contours')}><Eye size={13} /> Show the {gids.length === 1 ? 'glyph' : `${gids.length} glyphs`}</Button>
      </div>
    </div>
  );
};

export default CheckMode;
