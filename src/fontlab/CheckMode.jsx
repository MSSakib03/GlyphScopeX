import React, { useEffect, useMemo, useState } from 'react';
import { AlertOctagon, AlertTriangle, Info, CheckCircle2, Wand2, Eye, SlidersHorizontal } from 'lucide-react';
import { Button } from '../components/UIComponents';
import { cn, plural } from '../utils/utils';
import { checkProject, SEVERITY_ORDER, CHECK_GROUPS, fixOutlineIn } from './engine/health';
import { charOf, panelCls } from './labUtils';
import WebPreview from './WebPreview';
import ConjunctCheck from './ConjunctCheck';
import { hasBangla } from './engine/conjuncts';
import { loadPathOps, glyphsWithOverlaps, removeOverlapsIn } from './engine/pathops';

const ICON = { error: AlertOctagon, warning: AlertTriangle, info: Info };
const TONE = {
  error: 'text-red-600 dark:text-red-400',
  warning: 'text-amber-600 dark:text-amber-400',
  info: 'text-brand-600 dark:text-brand-400',
};

/** Problems in the font, each with what it means and a way to fix it. */
const CheckMode = ({ project, apply, onShowGlyphs, family, originalFamily, buffer, onEditGlyph, checksOff = null, setChecksOff }) => {
  const issues = useMemo(() => checkProject(project, { off: checksOff }).sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] || (a.kind === 'outline') - (b.kind === 'outline')), [project, checksOff]);
  const [showInfo, setShowInfo] = useState(true);
  const [settings, setSettings] = useState(false);
  const outline = issues.filter(i => i.kind === 'outline' && i.fixes?.length);
  const fixOutlines = () => apply((p) => outline.reduce((acc, i) => fixOutlineIn(acc, i.glyphs, i.outline), p), 'Fixed the outline problems');
  const recommended = issues.filter(i => i.severity !== 'info' && i.fixes?.length);
  const fixAll = () => apply((p) => recommended.reduce((acc, issue) => {
    // run the check again on the changed font: an earlier fix may have solved this one
    const now = checkProject(acc).find(x => x.id === issue.id);
    return now?.fixes?.[0] ? now.fixes[0].apply(acc) : acc;
  }, p), `Fixed ${plural(recommended.length, 'problem')}`);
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
        <div className="ml-auto flex items-center gap-2">
          {counts.info > 0 && <label className="flex items-center gap-1.5 text-xs text-gray-600 dark:text-gray-300 cursor-pointer"><input type="checkbox" className="rounded text-brand-600" checked={showInfo} onChange={(e) => setShowInfo(e.target.checked)} /> Show notes</label>}
          {outline.length > 1 && <Button size="sm" variant="outline" onClick={fixOutlines} title="Add missing extremes, clean up close points, straighten lines, fix kinks: every outline fix at once"><Wand2 size={14} /> Fix all outlines</Button>}
          {recommended.length > 0 && <Button size="sm" onClick={fixAll}><Wand2 size={14} /> Fix {recommended.length === 1 ? 'it' : `all ${recommended.length}`}</Button>}
          {setChecksOff && <Button size="sm" variant={settings ? 'secondary' : 'ghost'} onClick={() => setSettings(v => !v)} aria-pressed={settings} title="Choose which checks run"><SlidersHorizontal size={14} /> Checks</Button>}
        </div>
        {settings && setChecksOff && (
          <div className="basis-full grid gap-x-6 gap-y-1 sm:grid-cols-2 lg:grid-cols-3 border-t border-gray-100 dark:border-gray-800 pt-3">
            {CHECK_GROUPS.map(c => (
              <label key={c.id} className="flex items-center gap-2 text-xs text-gray-700 dark:text-gray-300 cursor-pointer">
                <input type="checkbox" className="rounded text-brand-600" checked={!checksOff?.has(c.id)} onChange={(e) => { const next = new Set(checksOff || []); if (e.target.checked) next.delete(c.id); else next.add(c.id); setChecksOff(next); }} />
                <span className="text-gray-400">{c.group}:</span> {c.label}
              </label>
            ))}
          </div>
        )}
      </div>

      <ul className="space-y-2">
        {shown.map(issue => {
          const Icon = ICON[issue.severity];
          return (
            <li key={issue.id} className={cn(panelCls, 'p-4 space-y-2')}>
              <div className="flex items-start gap-2.5">
                <Icon size={18} className={cn('shrink-0 mt-0.5', TONE[issue.severity])} />
                <div className="min-w-0 flex-1 space-y-1">
                  <h3 className="text-sm font-semibold text-gray-900 dark:text-white">{issue.title}</h3>
                  <p className="text-xs text-gray-600 dark:text-gray-400">{issue.detail}</p>
                  {issue.glyphs?.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {issue.glyphs.slice(0, 24).map(i => {
                        const ch = charOf(project.glyphs[i]);
                        return (
                          <button key={i} type="button" onClick={() => onEditGlyph?.(i)} title={`Open ${project.glyphs[i].name}`}
                            className="min-w-[2rem] h-8 px-1.5 rounded-md border border-gray-200 dark:border-gray-700 hover:border-brand-400 hover:bg-brand-50 dark:hover:bg-brand-950/40 text-base leading-none text-gray-800 dark:text-gray-100 truncate max-w-[8rem]"
                            style={{ fontFamily: ch && family ? `"${family}"` : undefined }}>
                            {ch || <span className="text-[10px] font-mono">{project.glyphs[i].name}</span>}
                          </button>
                        );
                      })}
                      {issue.glyphs.length > 24 && <span className="self-center text-xs text-gray-500">+{issue.glyphs.length - 24} more</span>}
                    </div>
                  )}
                </div>
              </div>
              {(issue.fixes?.length || issue.glyphs?.length) ? (
                <div className="flex flex-wrap gap-1.5 pl-7">
                  {issue.fixes?.map(fix => <Button key={fix.label} size="sm" variant={issue.severity === 'info' ? 'outline' : 'primary'} onClick={() => apply(fix.apply, fix.label)}><Wand2 size={13} /> {fix.label}</Button>)}
                  {issue.glyphs?.length > 0 && <Button variant="outline" size="sm" onClick={() => onShowGlyphs(issue.glyphs, issue.title)}><Eye size={13} /> Show {issue.glyphs.length === 1 ? 'the glyph' : `the ${issue.glyphs.length} glyphs`}</Button>}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>

      <OverlapNote project={project} apply={apply} onShowGlyphs={onShowGlyphs} family={family} />

      {hasBangla(project) && <ConjunctCheck project={project} apply={apply} buffer={buffer} family={family} onEditGlyph={onEditGlyph} onShowGlyphs={onShowGlyphs} />}

      <div className="space-y-2">
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">On a web page</h3>
        <WebPreview family={family} originalFamily={originalFamily} />
      </div>
    </div>
  );
};

/** Glyphs whose contours overlap: fine for most apps, but some tools and older printers draw them wrongly. */
const OverlapNote = ({ project, apply, onShowGlyphs, family }) => {
  const [found, setFound] = useState(null); // { project, gids }
  useEffect(() => {
    let live = true;
    if (project.gvarInfo) return undefined;
    const t = setTimeout(() => {
      loadPathOps().then(() => { if (live) setFound({ project, gids: glyphsWithOverlaps(project) }); }).catch(() => {});
    }, 400);
    return () => { live = false; clearTimeout(t); };
  }, [project]);
  if (project.gvarInfo || !found || found.project !== project || !found.gids.length) return null;
  const { gids } = found;
  return (
    <div className={cn(panelCls, 'p-4 space-y-2')}>
      <div className="flex items-start gap-2.5">
        <Info size={18} className={cn('shrink-0 mt-0.5', TONE.info)} />
        <div className="min-w-0 flex-1 space-y-1">
          <h3 className="text-sm font-semibold text-gray-900 dark:text-white">{plural(gids.length, 'glyph')} {gids.length === 1 ? 'has' : 'have'} overlapping contours</h3>
          <p className="text-xs text-gray-600 dark:text-gray-400">Shapes drawn over each other are fine in most apps, but some editors, cutting machines and older printers show the overlap as a hole or a dark patch. Removing overlaps joins them into one outline and keeps the look.</p>
          <p className="text-sm text-gray-800 dark:text-gray-200 break-words" style={{ fontFamily: family ? `"${family}"` : undefined }}>{gids.slice(0, 40).map(i => charOf(project.glyphs[i]) || '').filter(Boolean).join(' ')}{gids.length > 40 ? ' …' : ''}</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5 pl-7">
        <Button size="sm" variant="outline" onClick={() => { const r = removeOverlapsIn(project, gids); if (r.changed.length) apply(() => r.project, `Removed overlaps in ${plural(r.changed.length, 'glyph')}`); }}><Wand2 size={13} /> Remove overlaps</Button>
        <Button size="sm" variant="outline" onClick={() => onShowGlyphs(gids, 'Overlapping contours')}><Eye size={13} /> Show the {gids.length === 1 ? 'glyph' : `${gids.length} glyphs`}</Button>
      </div>
    </div>
  );
};

export default CheckMode;
