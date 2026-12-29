import React, { useMemo, useState } from 'react';
import { Wand2 } from 'lucide-react';
import { Button } from '../components/UIComponents';
import { cn } from '../utils/utils';
import { setVerticalMetrics } from './engine/edits';
import { allBounds, inkReach } from './engine/health';
import { styleExtent } from './engine/styleExtent';
import { hasMasters, mastersOf } from './engine/masters';
import { SCRIPT_BY_ID, mainScriptOf } from './engine/scripts';
import { FS } from './engine/tables/os2';
import { glyphPath, fieldCls, labelCls, panelCls, checkRow, checkCls } from './labUtils';

const FIELDS = [
  ['hhea', 'Mac and browsers (hhea)', [['ascender', 'Ascender'], ['descender', 'Descender'], ['lineGap', 'Line gap']]],
  ['os2', 'Typo (OS/2)', [['sTypoAscender', 'Ascender'], ['sTypoDescender', 'Descender'], ['sTypoLineGap', 'Line gap']]],
  ['os2', 'Windows clipping (OS/2 win)', [['usWinAscent', 'Top'], ['usWinDescent', 'Bottom (positive)']]],
  ['os2', 'Heights', [['sxHeight', 'x-height'], ['sCapHeight', 'Cap height']]],
];
const LINES = [
  ['usWinAscent', (p) => p.os2.usWinAscent, 'win top', 'stroke-red-500', '#ef4444'],
  ['usWinDescent', (p) => -p.os2.usWinDescent, 'win bottom', 'stroke-red-500', '#ef4444'],
  ['ascender', (p) => p.hhea.ascender, 'hhea ascender', 'stroke-sky-500', '#0ea5e9'],
  ['descender', (p) => p.hhea.descender, 'hhea descender', 'stroke-sky-500', '#0ea5e9'],
  ['sTypoAscender', (p) => p.os2.sTypoAscender, 'typo ascender', 'stroke-emerald-500', '#10b981'],
  ['sTypoDescender', (p) => p.os2.sTypoDescender, 'typo descender', 'stroke-emerald-500', '#10b981'],
  ['sCapHeight', (p) => p.os2.sCapHeight, 'cap height', 'stroke-gray-400', '#9ca3af'],
  ['sxHeight', (p) => p.os2.sxHeight, 'x-height', 'stroke-gray-400', '#9ca3af'],
];

/** Vertical metrics: the numbers, the lines they draw, and presets. */
const MetricsMode = ({ project, apply, family, originalFamily }) => {
  const read = (p) => ({
    ascender: p.hhea.ascender, descender: p.hhea.descender, lineGap: p.hhea.lineGap,
    sTypoAscender: p.os2.sTypoAscender, sTypoDescender: p.os2.sTypoDescender, sTypoLineGap: p.os2.sTypoLineGap,
    usWinAscent: p.os2.usWinAscent, usWinDescent: p.os2.usWinDescent, sxHeight: p.os2.sxHeight || 0, sCapHeight: p.os2.sCapHeight || 0,
  });
  const [draftState, setDraft] = useState(() => ({ base: read(project), values: read(project) }));
  // A change from elsewhere (a fix, undo) replaces what's in the boxes
  const current = read(project);
  const stale = Object.keys(current).some(k => current[k] !== draftState.base[k]);
  const draft = stale ? current : draftState.values;
  if (stale) setDraft({ base: current, values: current });
  const useTypo = !!(project.os2.fsSelection & FS.USE_TYPO_METRICS);
  const commit = (key) => {
    const typed = String(draft[key]).trim() === '' ? NaN : Math.round(Number(draft[key]));
    // The bottom is often typed as a negative number, as in the boxes beside it. Values stay within
    // what the font file can hold, or they would wrap round to something else.
    const v = key === 'usWinDescent' ? Math.min(65535, Math.abs(typed)) : key === 'usWinAscent' ? Math.max(0, Math.min(65535, typed)) : Math.max(-32768, Math.min(32767, typed));
    if (!Number.isFinite(v) || v === current[key]) { setDraft(d => ({ ...d, values: { ...d.values, [key]: current[key] } })); return; }
    apply((p) => setVerticalMetrics(p, { [key]: v }), 'Changed the line metrics');
  };
  const bounds = useMemo(() => allBounds(project), [project]);
  const inked = bounds.map((b, i) => (b ? i : -1)).filter(i => i >= 0);
  const tallest = inked.reduce((a, i) => (a < 0 || bounds[i].yMax > bounds[a].yMax ? i : a), -1);
  const deepest = inked.reduce((a, i) => (a < 0 || bounds[i].yMin < bounds[a].yMin ? i : a), -1);
  const yMax = tallest >= 0 ? Math.ceil(bounds[tallest].yMax) : project.upm;
  const yMin = deepest >= 0 ? Math.floor(bounds[deepest].yMin) : 0;

  const samples = useMemo(() => {
    const pick = (cp) => project.glyphs.findIndex(g => g.unicodes.includes(cp));
    const ids = [0x48, 0x78, 0x67, 0x0995, 0x09B0, 0x09E7].map(pick).filter(i => i >= 0);
    return [...new Set([tallest, deepest, ...ids].filter(i => i >= 0))].slice(0, 7);
  }, [project, tallest, deepest]);

  const top = Math.max(yMax, ...LINES.map(([, f]) => f(project) || 0));
  const bottom = Math.min(yMin, ...LINES.map(([, f]) => f(project) || 0));
  let x = 0;
  const placed = samples.map(gid => { const at = x; x += Math.max(project.glyphs[gid].advance, project.upm * 0.3); return [gid, at]; });
  const width = Math.max(x, project.upm);
  const pad = project.upm * 0.08;

  // Lines at the same height share one label; labels that would touch are pushed apart
  const byY = new Map();
  LINES.forEach(([key, f, label]) => { const y = f(project); if (!y && key !== 'usWinDescent') return; byY.set(y, [...(byY.get(y) || []), label]); });
  const labels = [...byY.keys()].sort((a, b) => b - a).reduce((acc, y) => {
    const prev = acc.length ? acc[acc.length - 1].at : Infinity;
    return [...acc, { y, at: Math.min(y, prev - project.upm * 0.045), text: byY.get(y).join(', ') }];
  }, []);

  // The presets cover marks where they stand on their letters, and every style of a variable font: both can reach
  // further than the glyphs drawn here. Worked out when one is pressed, as it takes a moment.
  const reach = (p) => { const all = [inkReach(p), styleExtent(p)].filter(Boolean); return { yMax: Math.max(yMax, ...all.map(e => Math.ceil(e.yMax))), yMin: Math.min(yMin, ...all.map(e => Math.floor(e.yMin))) }; };
  const presets = [
    {
      label: 'Stop clipping, keep spacing',
      title: 'Windows limits cover every glyph; line spacing stays as it is',
      fn: (p) => { const r = reach(p); return setVerticalMetrics(p, { usWinAscent: Math.max(p.os2.usWinAscent, r.yMax), usWinDescent: Math.max(p.os2.usWinDescent, -r.yMin) }); },
    },
    {
      label: 'Same spacing everywhere',
      title: 'Typo metrics take the hhea values and USE_TYPO_METRICS is turned on, so Windows, Mac and browsers agree',
      fn: (p) => { const r = reach(p); return setVerticalMetrics(p, { sTypoAscender: p.hhea.ascender, sTypoDescender: p.hhea.descender, sTypoLineGap: p.hhea.lineGap, fsSelection: p.os2.fsSelection | FS.USE_TYPO_METRICS, usWinAscent: Math.max(p.os2.usWinAscent, r.yMax, p.hhea.ascender), usWinDescent: Math.max(p.os2.usWinDescent, -r.yMin, -p.hhea.descender) }); },
    },
    {
      label: 'Lines fit every glyph',
      title: 'Ascender and descender reach the tallest and lowest glyph, so nothing can be cut by a line box. Lines get further apart.',
      // the baseline stays inside the line, even when all the ink is above it (icons)
      fn: (p) => { const r = reach(p); const up = Math.max(0, r.yMax); const down = Math.min(0, r.yMin); return setVerticalMetrics(p, { ascender: up, descender: down, lineGap: 0, sTypoAscender: up, sTypoDescender: down, sTypoLineGap: 0, usWinAscent: up, usWinDescent: Math.abs(down), fsSelection: p.os2.fsSelection | FS.USE_TYPO_METRICS }); },
    },
  ];

  const script = mainScriptOf(project);
  const LATIN = 'The quick brown fox jumps over the lazy dog 1234.';
  // long enough to wrap, so the space between lines shows
  const sampleText = script === 'Beng' ? `আমার সোনার বাংলা, আমি তোমায় ভালোবাসি। চিরদিন তোমার আকাশ, তোমার বাতাস, আমার প্রাণে বাজায় বাঁশি। ${LATIN}`
    : [...(script === 'Latn' || !SCRIPT_BY_ID[script]?.sample ? [] : Array(3).fill(SCRIPT_BY_ID[script].sample)), ...(script === 'Latn' || project.glyphs.some(g => g.unicodes.includes(0x61)) ? [LATIN, LATIN] : [])].join(' ');

  return (
    <div className="space-y-4">
      <div className={cn(panelCls, 'p-4 space-y-3')}>
        <div className="flex flex-wrap gap-1.5">
          {presets.map(pr => <Button key={pr.label} variant="outline" size="sm" title={pr.title} onClick={() => apply(pr.fn, pr.label)}><Wand2 size={13} /> {pr.label}</Button>)}
        </div>
        <p className="text-[11px] text-gray-500 dark:text-gray-400">Tallest glyph reaches {yMax}, lowest {yMin}{project.raw.fvar ? ' in the default style; the buttons cover the other styles too' : hasMasters(project) ? ` in ${mastersOf(project).mainName}; the buttons cover the other masters too` : ''}. The buttons count marks where they stand on their letters. {project.upm} units to the em.</p>
      </div>
      <div className={cn(panelCls, 'p-3 overflow-x-auto')}>
        <svg viewBox={`${-pad} ${-top - pad} ${width + pad * 2 + project.upm * 1.6} ${top - bottom + pad * 2}`} className="w-full min-w-[520px] max-h-[360px]" role="img" aria-label="Glyphs against the line metrics">
          {LINES.map(([key, f, , cls]) => {
            const y = f(project); if (!y && key !== 'usWinDescent') return null;
            return <line key={key} x1={-pad} x2={width + pad} y1={-y} y2={-y} className={cls} strokeWidth={project.upm / 300} strokeDasharray={key.startsWith('usWin') ? `${project.upm / 40} ${project.upm / 60}` : undefined} />;
          })}
          {labels.map(({ y, at, text }) => <text key={y} x={width + pad * 1.5} y={-at + project.upm * 0.012} fontSize={project.upm * 0.035} className="fill-gray-500 dark:fill-gray-400">{text} {y}</text>)}
          <line x1={-pad} x2={width + pad} y1={0} y2={0} className="stroke-gray-500" strokeWidth={project.upm / 250} />
          {placed.map(([gid, at]) => <path key={gid} d={glyphPath(project, gid)} transform={`translate(${at} 0) scale(1 -1)`} className="fill-gray-900/85 dark:fill-gray-100/85" />)}
        </svg>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {FIELDS.map(([, title, fields]) => (
          <div key={title} className={cn(panelCls, 'p-3 space-y-2')}>
            <h3 className="text-xs font-semibold text-gray-800 dark:text-gray-200">{title}</h3>
            <div className="grid grid-cols-3 gap-2">
              {fields.map(([key, label]) => (
                <label key={key} className="min-w-0"><span className={labelCls}>{label}</span>
                  <input type="number" value={draft[key]} onChange={(e) => setDraft(d => ({ ...d, values: { ...d.values, [key]: e.target.value } }))} onBlur={() => commit(key)} onKeyDown={(e) => { if (e.key === 'Enter') commit(key); }} className={cn(fieldCls, 'mt-0.5')} />
                </label>
              ))}
            </div>
            {title.startsWith('Typo') && (
              <label className={checkRow}><input type="checkbox" className={checkCls} checked={useTypo} onChange={(e) => apply((p) => setVerticalMetrics(p, { fsSelection: e.target.checked ? p.os2.fsSelection | FS.USE_TYPO_METRICS : p.os2.fsSelection & ~FS.USE_TYPO_METRICS }), e.target.checked ? 'Turned on USE_TYPO_METRICS' : 'Turned off USE_TYPO_METRICS')} /> Use these for line spacing (USE_TYPO_METRICS)</label>
            )}
          </div>
        ))}
      </div>
      <div className={cn(panelCls, 'p-4 space-y-2')}>
        <h3 className="text-xs font-semibold text-gray-800 dark:text-gray-200">Line spacing in a browser</h3>
        <div className={cn('grid gap-4', originalFamily ? 'md:grid-cols-2' : '')}>
          {[['Now', family], ...(originalFamily ? [['Before', originalFamily]] : [])].map(([label, fam]) => (
            <div key={label} className="min-w-0">
              {originalFamily && <div className="text-[11px] text-gray-500 dark:text-gray-400 mb-1">{label}</div>}
              <p className="text-gray-900 dark:text-gray-100 bg-gray-50 dark:bg-gray-800/50 rounded-lg p-2" style={{ fontFamily: fam ? `"${fam}"` : undefined, fontSize: 22, lineHeight: 'normal' }}>
                {sampleText}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export default MetricsMode;
