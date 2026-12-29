import React, { useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { ChevronLeft, Spline, Plus, Trash2, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { Button, OpenFontsButton } from '../components/UIComponents';
import { cn, plural, isVariableFont, getFontFamilyName } from '../utils/utils';
import { compileProject, familyName, styleName, isVariable } from './engine/project';
import { readyForFont } from './engine/layerOps';
import { guessDesignSpace, checkMasters, buildVariable, styleForLocation, WEIGHT_NAMES, WIDTH_CLASS_PERCENT, AXIS_NAMES } from './engine/variable';
import { matchMasters } from './engine/matchmaker';
import { setNames } from './engine/edits';
import { getName, uniqueName } from './engine/tables/name';
import { charOf, fieldCls, labelCls, panelCls, checkRow, checkCls } from './labUtils';
import StaticsNeeded from './StaticsNeeded';
import { useOpenProjects, revOf } from './useOpenProjects';
import { variableFamily } from './builtNames';
import { afterPaint } from '../studio/useWorked';


const PROBLEM_TEXT = {
  missing: 'missing from',
  points: 'drawn with different points in',
  components: 'built from different parts in',
  folds: 'drawn with its points in another order in',
  parts: 'built from a letter that does not match',
};

/**
 * Make a variable font from static fonts of one family (its masters): place each on the axes,
 * check that their glyphs match point for point, pick the named styles, and build.
 */
const VariableBuilder = ({ fontList, openSource, onBuilt, onBack, onOpenFonts }) => {
  const statics = fontList.filter(f => !isVariableFont(f.fontObj));
  // start with the largest family among the open fonts (two or more different files)
  const largestFamily = () => {
    const groups = new Map();
    statics.forEach(f => {
      const fam = getFontFamilyName(f.fontObj, f.name);
      const g = groups.get(fam) || new Map();
      if (!g.has(`${f.fileName}|${f.fileSize}`)) g.set(`${f.fileName}|${f.fileSize}`, String(f.id));
      groups.set(fam, g);
    });
    const best = [...groups.values()].sort((x, y) => y.size - x.size)[0];
    return best && best.size >= 2 ? [...best.values()] : [];
  };
  const [chosen, setChosen] = useState(largestFamily);
  const ids = statics.map(f => String(f.id));
  const [known, setKnown] = useState(ids);
  if (known.join() !== ids.join()) {
    // fonts opened while the page is up: the first family found is ticked, then what belongs to the ticked fonts
    setKnown(ids);
    const familyOf = (f) => getFontFamilyName(f.fontObj, f.name);
    const still = chosen.filter(id => ids.includes(id));
    const families = new Set(statics.filter(f => still.includes(String(f.id))).map(familyOf));
    setChosen(still.length ? [...still, ...statics.filter(f => !known.includes(String(f.id)) && families.has(familyOf(f))).map(f => String(f.id))] : largestFamily());
  }
  const loaded = useOpenProjects(fontList, chosen, openSource); // id → project
  const [busy, setBusy] = useState(false);
  const [space, setSpaceState] = useState(null); // { axes: [{tag,name}], locations: {id: {tag: v}}, defaultId, typed }
  const setSpace = (fn) => setSpaceState(s => ({ ...fn(s), typed: true }));
  const [family, setFamily] = useState('');
  const [familyTyped, setFamilyTyped] = useState(false);
  const [takenTag, setTakenTag] = useState(null); // a tag typed for one axis that another already has
  const [unpicked, setUnpicked] = useState(() => new Set()); // named styles left out, by id
  const [maps, setMaps] = useState({}); // avar: axis tag → [[style value, design value], …]
  const [perMaster, setPerMaster] = useState(true); // kerning and mark positions from every master


  const masters = chosen.map(id => ({ id, entry: fontList.find(f => String(f.id) === id), project: loaded[id] })).filter(m => m.entry && m.project);
  const unreadable = chosen.filter(id => loaded[id] === false).map(id => fontList.find(f => String(f.id) === id)?.name).filter(Boolean);
  const reading = chosen.some(id => loaded[id] === undefined && fontList.some(f => String(f.id) === id));
  const ready = !reading && masters.length >= 2;
  const mastersKey = masters.map(m => `${m.id}:${revOf(m.entry.buffer)}`).join();

  // a first guess at the design space whenever the set of masters changes; what was typed stays,
  // and only the fonts that are new get a place
  const [guessKey, setGuessKey] = useState('');
  if (ready && guessKey !== mastersKey) {
    const g = guessDesignSpace(masters.map(m => m.project));
    setGuessKey(mastersKey);
    if (space?.typed) {
      const own = (m, tag) => (tag === 'wght' ? m.project.os2.usWeightClass || 400 : tag === 'wdth' ? WIDTH_CLASS_PERCENT[m.project.os2.usWidthClass] || 100 : '');
      const placed = Object.fromEntries(masters.filter(m => !space.locations[m.id]).map(m => [m.id, Object.fromEntries(space.axes.map(a => [a.tag, own(m, a.tag)]))]));
      setSpace(s => ({ ...s, locations: { ...s.locations, ...placed }, defaultId: masters.some(m => m.id === s.defaultId) ? s.defaultId : masters[g.defaultIndex].id }));
    } else setSpaceState({ axes: g.axes.map(a => ({ tag: a.tag, name: a.name })), locations: Object.fromEntries(masters.map((m, i) => [m.id, g.locations[i]])), defaultId: masters[g.defaultIndex].id });
    if (!familyTyped) setFamily(variableFamily(familyName(masters[g.defaultIndex].project)));
  }

  // Often only the order of the contours or their first point differs: those are matched here
  const defaultAt = Math.max(0, masters.findIndex(m => m.id === space?.defaultId));
  const matched = useMemo(() => (ready ? matchMasters(masters.map(m => m.project), defaultAt) : null), [ready, mastersKey, defaultAt]); // eslint-disable-line react-hooks/exhaustive-deps

  const design = useMemo(() => {
    if (!ready || !space) return null;
    // an empty box has no value (null), never 0
    const at = (id, tag) => { const v = space.locations[id]?.[tag]; return v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v); };
    const missing = masters.some(m => space.axes.some(a => at(m.id, a.tag) === null));
    const all = space.axes.map(a => {
      const vals = masters.map(m => at(m.id, a.tag)).filter(v => v !== null); if (!vals.length) vals.push(0);
      return { ...a, min: Math.min(...vals), max: Math.max(...vals), default: at(space.defaultId, a.tag) ?? vals[0] };
    });
    // an axis with every font at one value would be a slider that does nothing
    const axes = all.filter(a => a.min < a.max); const flat = all.filter(a => a.min === a.max);
    const defaultIndex = defaultAt;
    const locations = masters.map(m => Object.fromEntries(axes.map(a => [a.tag, at(m.id, a.tag) ?? a.default])));
    // named styles: every master, and the standard weights between them
    const seen = new Set(); const suggestions = [];
    const add = (id, location, name) => { const k = axes.map(a => location[a.tag]).join(); if (seen.has(k)) return; seen.add(k); suggestions.push({ key: id, location, name }); };
    // the location says nothing of italics when every font is one
    const isItalic = (s) => /italic|oblique/i.test(s);
    const italics = masters.every(m => isItalic(styleName(m.project))) && !axes.some(a => a.tag === 'ital' || a.tag === 'slnt');
    const nameAt = (location) => styleForLocation(location, axes, { italic: italics });
    masters.forEach((m, i) => add(`font ${m.id}`, locations[i], axes.length === 1 && axes[0].tag === 'wght' ? nameAt(locations[i]) : styleName(m.project)));
    const w = axes.find(a => a.tag === 'wght');
    if (w) WEIGHT_NAMES.forEach(([v]) => { const location = { ...Object.fromEntries(axes.map(a => [a.tag, a.default])), wght: v }; if (v > w.min && v < w.max) add(`weight ${v}`, location, nameAt(location)); });
    suggestions.sort((a, b) => axes.reduce((d, ax) => d || a.location[ax.tag] - b.location[ax.tag], 0));
    const report = checkMasters(matched.projects, defaultIndex);
    const sameSpot = !missing && locations.some((l, i) => locations.some((o, j) => j > i && axes.every(a => l[a.tag] === o[a.tag])));
    const badTag = all.find(a => !/^[\x20-\x7E]{1,4}$/.test(a.tag));
    return { axes, flat, missing, defaultIndex, locations, suggestions, report, sameSpot, badTag };
  }, [ready, space, mastersKey, matched]); // eslint-disable-line react-hooks/exhaustive-deps

  const picked = design ? design.suggestions.filter(s => !unpicked.has(s.key)) : [];
  const setLoc = (id, tag, v) => setSpace(s => ({ ...s, locations: { ...s.locations, [id]: { ...s.locations[id], [tag]: v } } }));
  const setAxis = (i, patch) => {
    const was = space.axes[i].tag; const tag = patch.tag ?? was;
    // two axes with one tag would share their values
    const clash = space.axes.some((a, k) => k !== i && a.tag === tag);
    setTakenTag(clash ? tag : null);
    if (clash) return;
    const rename = (o) => { const { [was]: v, ...rest } = o; return v === undefined ? rest : { ...rest, [tag]: v }; };
    setSpace(s => ({ ...s, axes: s.axes.map((a, k) => (k === i ? { ...a, ...patch } : a)), locations: tag === was ? s.locations : Object.fromEntries(Object.entries(s.locations).map(([id, l]) => [id, rename(l)])) }));
    if (tag !== was) setMaps(rename);
  };
  const addAxis = () => setSpace(s => {
    const tag = ['wdth', 'opsz', 'slnt', 'XTRA', ...s.axes.map((_, i) => `AXS${i + 2}`)].find(t => !s.axes.some(a => a.tag === t));
    return { ...s, axes: [...s.axes, { tag, name: AXIS_NAMES[tag] || 'Custom' }], locations: Object.fromEntries(Object.entries(s.locations).map(([id, l]) => [id, { ...l, [tag]: tag === 'wdth' ? 100 : 0 }])) };
  });
  const removeAxis = (i) => {
    const { tag } = space.axes[i];
    setTakenTag(null);
    setMaps(m => Object.fromEntries(Object.entries(m).filter(([t]) => t !== tag))); // added again, the axis starts afresh
    setSpace(s => ({ ...s, axes: s.axes.filter((_, k) => k !== i) }));
  };

  const build = async () => {
    setBusy(true); await afterPaint(); // (the button says that it is at work before the work begins)
    try {
      const fam = family.trim() || variableFamily(familyName(masters[design.defaultIndex].project));
      const avar = Object.fromEntries(Object.entries(maps).map(([tag, rows]) => [tag, rows.filter(([u, d]) => u !== '' && d !== '').map(([u, d]) => [Number(u), Number(d)]).filter(([u, d]) => Number.isFinite(u) && Number.isFinite(d))]));
      const { project, report } = buildVariable(matched.projects, { axes: design.axes, locations: design.locations, defaultIndex: design.defaultIndex, instances: picked.map(s => ({ name: s.name, location: s.location })), family: fam, avar, layout: perMaster });
      // the unique ID of the default font belongs to that font
      await readyForFont(project);
      const bytes = compileProject(setNames(project, { 3: uniqueName(project, getName(project.names, 6)) }));
      await onBuilt(bytes, { name: variableFamily(fam), sourceName: masters.map(m => m.entry.fileName).join(', ') });
      const lay = report.layout || {};
      const changes = [lay.kerning && plural(lay.kerning, 'kerning pair'), lay.anchors && plural(lay.anchors, 'mark group'), lay.adjustments && plural(lay.adjustments, 'other adjustment')].filter(Boolean); const parts = changes.length > 1 ? `${changes.slice(0, -1).join(', ')} and ${changes[changes.length - 1]}` : changes[0];
      const kept = lay.skipped?.length ? ` Some positions stay as in the default style, as the fonts do not match there: ${lay.skipped.slice(0, 3).join(', ')}${lay.skipped.length > 3 ? ` and ${lay.skipped.length - 3} more` : ''}.` : '';
      toast.success(`${report.problems.length ? `Built. ${plural(report.problems.length, 'glyph')} ${report.problems.length === 1 ? 'stays' : 'stay'} fixed at the default style.` : 'Built the variable font.'}${parts ? ` ${parts} change with the style.` : ''}${kept}${report.hinting ? ' The hinting of one style does not fit the others, so it was left out.' : ''}`);
    } catch (err) { console.error(err); toast.error(`Could not build it: ${err?.message || err}`); }
    finally { setBusy(false); }
  };

  const nameOf = (m) => `${familyName(m.project)} ${styleName(m.project)}`;
  const sameName = masters.find(m => familyName(m.project).toLowerCase() === family.trim().toLowerCase());
  return (
    <div className="max-w-4xl mx-auto py-2 sm:py-4 space-y-4 animate-fade-in">
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="icon" onClick={onBack} title="Back to the Studio" aria-label="Back to the Studio"><ChevronLeft size={18} /></Button>
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-gray-900 dark:text-white flex items-center gap-2"><Spline size={16} className="text-brand-600 dark:text-brand-400" /> Make a variable font</h2>
          <p className="text-[11px] text-gray-500 dark:text-gray-400">From static fonts of one family, such as Light, Regular and Bold.</p>
        </div>
      </div>

      <div className={cn(panelCls, 'p-4 space-y-2')}>
        <h3 className="text-sm font-semibold text-gray-900 dark:text-white">1. The fonts to join</h3>
        {statics.length >= 2 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5">
            {statics.map(f => (
              <label key={f.id} className={checkRow}>
                <input type="checkbox" className={checkCls} checked={chosen.includes(String(f.id))} onChange={(e) => setChosen(c => (e.target.checked ? [...c, String(f.id)] : c.filter(x => x !== String(f.id))))} />
                <span className="truncate">{f.name}{f.projectId ? ' (edited)' : ''} <span className="text-gray-500 dark:text-gray-400">· {f.fileName}</span></span>
              </label>
            ))}
          </div>
        )}
        <StaticsNeeded fontList={fontList} onOpenFonts={onOpenFonts} first="Open at least two fonts of the same family first, such as Regular and Bold." />
        {chosen.length >= 2 && reading && <p className="text-xs text-gray-500 dark:text-gray-400">Reading the fonts…</p>}
        {unreadable.length > 0 && <p className="text-xs text-amber-700 dark:text-amber-400">{unreadable.join(', ')} can’t be used here and will be left out.</p>}
        {masters.some(m => isVariable(m.project)) && <p className="text-xs text-amber-700 dark:text-amber-400">Pick static fonts only.</p>}
      </div>

      {design && (
        <>
          <div className={cn(panelCls, 'p-4 space-y-3')}>
            <h3 className="text-sm font-semibold text-gray-900 dark:text-white">2. Where each font sits</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left text-gray-500 dark:text-gray-400">
                    <th className="font-medium py-1 pr-2">Font</th>
                    {space.axes.map((a, i) => (
                      <th key={i} className="font-medium py-1 px-1 min-w-[96px]">
                        <div className="flex items-center gap-1">
                          <input value={a.tag} maxLength={4} onChange={(e) => setAxis(i, { tag: e.target.value })} aria-label="Axis tag" className={cn(fieldCls, 'w-14 font-mono py-0.5')} />
                          {space.axes.length > 1 && <button type="button" onClick={() => removeAxis(i)} aria-label={`Remove the ${a.name} axis`} className="text-gray-500 dark:text-gray-400 hover:text-red-600 dark:hover:text-red-400"><Trash2 size={13} /></button>}
                        </div>
                        <input value={a.name} onChange={(e) => setAxis(i, { name: e.target.value })} aria-label="Axis name" className={cn(fieldCls, 'mt-1 py-0.5')} />
                      </th>
                    ))}
                    <th className="font-medium py-1 pl-2">Default</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                  {masters.map(m => (
                    <tr key={m.id}>
                      <td className="py-1.5 pr-2 text-gray-800 dark:text-gray-200 max-w-[180px] truncate" title={m.entry.fileName}>{nameOf(m)}</td>
                      {space.axes.map((a, i) => (
                        <td key={i} className="py-1.5 px-1"><input type="number" value={space.locations[m.id]?.[a.tag] ?? ''} onChange={(e) => setLoc(m.id, a.tag, e.target.value === '' ? '' : Number(e.target.value))} aria-label={`${nameOf(m)}: ${a.name}`} className={cn(fieldCls, 'py-0.5')} /></td>
                      ))}
                      <td className="py-1.5 pl-2"><input type="radio" name="default-master" className="text-brand-600" checked={space.defaultId === m.id} onChange={() => setSpace(s => ({ ...s, defaultId: m.id }))} aria-label={`${nameOf(m)} is the default`} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="ghost" size="sm" onClick={addAxis}><Plus size={14} /> Add an axis</Button>
              <span className="text-[11px] text-gray-500 dark:text-gray-400">Weight uses 100–900 and width uses percent (100 is normal). The default font is the one apps use when they don't ask for a style.</span>
            </div>
            {design.missing && <p className="text-xs text-amber-700 dark:text-amber-400">Give every font a value on every axis.</p>}
            {takenTag !== null && <p className="text-xs text-amber-700 dark:text-amber-400">Another axis already has the tag {takenTag}. Each axis needs its own.</p>}
            {!design.missing && !design.sameSpot && design.flat.length > 0 && <p className="text-xs text-amber-700 dark:text-amber-400">{design.flat.map(a => a.name || a.tag).join(', ')}: every font has the same value, so {design.flat.length === 1 ? 'this axis is' : 'these axes are'} left out of the font.</p>}
            {design.sameSpot && <p className="text-xs text-amber-700 dark:text-amber-400">Two fonts sit at the same place on every axis. Give each its own values.</p>}
            {design.badTag && <p className="text-xs text-amber-700 dark:text-amber-400">An axis tag has to be 1 to 4 plain letters or digits.</p>}
          </div>

          <div className={cn(panelCls, 'p-4 space-y-2')}>
            <h3 className="text-sm font-semibold text-gray-900 dark:text-white">3. Do the glyphs match?</h3>
            {matched.fixed.length > 0 && <p className="text-xs text-gray-600 dark:text-gray-300">{plural(matched.fixed.length, 'glyph')} {matched.fixed.length === 1 ? 'was' : 'were'} matched by reordering {matched.fixed.length === 1 ? 'its' : 'their'} points; the shapes stay the same.</p>}
            {design.report.problems.length === 0 ? (
              <p className="text-xs text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5"><CheckCircle2 size={14} /> All {plural(design.report.varying, 'glyph')} match point for point, so every glyph can change between the styles.</p>
            ) : (
              <>
                <p className="text-xs text-gray-600 dark:text-gray-300 flex items-start gap-1.5"><AlertTriangle size={14} className="text-amber-500 shrink-0 mt-0.5" /> {plural(design.report.varying, 'glyph')} {design.report.varying === 1 ? 'matches' : 'match'}. {plural(design.report.problems.length, 'glyph')} {design.report.problems.length === 1 ? 'doesn’t, so it stays as the default font draws it in every style. Fix it' : 'don’t, so they stay as the default font draws them in every style. Fix them'} in each font's project (same contours, same points, same order) and build again.</p>
                <ul className="text-[11px] text-gray-500 dark:text-gray-400 max-h-40 overflow-y-auto space-y-0.5">
                  {design.report.problems.slice(0, 200).map(pr => (
                    <li key={pr.gid}><span className="text-gray-700 dark:text-gray-300">{charOf(masters[design.defaultIndex].project.glyphs[pr.gid])} <span className="font-mono">{pr.name}</span></span> is {PROBLEM_TEXT[pr.kind]} {pr.masters.map(i => styleName(masters[i].project)).join(', ')}</li>
                  ))}
                </ul>
              </>
            )}
            <label className={checkRow}><input type="checkbox" className={checkCls} checked={perMaster} onChange={(e) => setPerMaster(e.target.checked)} /> Kerning and mark positions from every font (they change with the style)</label>
            <p className="text-[11px] text-gray-500 dark:text-gray-400">Advance widths and line spacing follow every font too. Substitution rules (ligatures, conjuncts) come from the default font.</p>
          </div>

          <div className={cn(panelCls, 'p-4 space-y-3')}>
            <h3 className="text-sm font-semibold text-gray-900 dark:text-white">4. Named styles and family</h3>
            <div className="flex flex-wrap gap-x-4 gap-y-1.5">
              {design.suggestions.map(s => (
                <label key={s.key} className={checkRow}>
                  <input type="checkbox" className={checkCls} checked={!unpicked.has(s.key)} onChange={(e) => setUnpicked(prev => { const n = new Set(prev); if (e.target.checked) n.delete(s.key); else n.add(s.key); return n; })} />
                  {s.name} <span className="text-gray-500 dark:text-gray-400">{Object.values(s.location).join(', ')}</span>
                </label>
              ))}
            </div>
            {!picked.length && <p className="text-xs text-amber-700 dark:text-amber-400">Pick at least one named style.</p>}
            <details className="rounded-xl border border-gray-200 dark:border-gray-800 px-3 py-2">
              <summary className="text-xs font-medium text-gray-700 dark:text-gray-200 cursor-pointer">Styles in between (optional)</summary>
              <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-1">By default a value halfway between two fonts looks halfway between them. To change that, say what a style value should look like: for example, Bold (700) looking like 650 when the fonts are far apart. The lowest, default and highest values stay as they are.</p>
              <div className="mt-2 space-y-2">
                {design.axes.map(a => (
                  <div key={a.tag} className="space-y-1">
                    <span className={labelCls}>{a.name} ({a.min} to {a.max})</span>
                    {(maps[a.tag] || []).map(([u, d], i) => (
                      <div key={i} className="flex items-center gap-1.5 text-xs">
                        <input type="number" value={u} onChange={(e) => setMaps(m => ({ ...m, [a.tag]: m[a.tag].map((r, k) => (k === i ? [e.target.value, r[1]] : r)) }))} aria-label={`${a.name}: style value`} className={cn(fieldCls, 'w-24 py-0.5')} />
                        <span className="text-gray-500 dark:text-gray-400">looks like</span>
                        <input type="number" value={d} onChange={(e) => setMaps(m => ({ ...m, [a.tag]: m[a.tag].map((r, k) => (k === i ? [r[0], e.target.value] : r)) }))} aria-label={`${a.name}: looks like`} className={cn(fieldCls, 'w-24 py-0.5')} />
                        <button type="button" onClick={() => setMaps(m => ({ ...m, [a.tag]: m[a.tag].filter((_, k) => k !== i) }))} aria-label="Remove" className="text-gray-500 dark:text-gray-400 hover:text-red-600 dark:hover:text-red-400"><Trash2 size={13} /></button>
                      </div>
                    ))}
                    <Button variant="ghost" size="xs" onClick={() => setMaps(m => ({ ...m, [a.tag]: [...(m[a.tag] || []), [Math.round((a.default + a.max) / 2), Math.round((a.default + a.max) / 2)]] }))}><Plus size={12} /> Add a value</Button>
                  </div>
                ))}
              </div>
            </details>
            <label className="block max-w-sm"><span className={labelCls}>Family name</span><input value={family} onChange={(e) => { setFamily(e.target.value); setFamilyTyped(true); }} className={cn(fieldCls, 'mt-0.5')} /></label>
            {sameName && <p className="text-xs text-amber-700 dark:text-amber-400">{familyName(sameName.project)} is the name of the fonts it is made from. Installed beside them, one would take the place of the other.</p>}
            <Button disabled={busy || design.missing || design.sameSpot || !!design.badTag || !picked.length} onClick={build}><Spline size={15} /> {busy ? 'Building…' : 'Build the variable font'}</Button>
          </div>
        </>
      )}
    </div>
  );
};

export default VariableBuilder;
