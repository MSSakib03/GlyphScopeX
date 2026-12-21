import React, { useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { Hammer, Puzzle, X } from 'lucide-react';
import { Button } from '../components/UIComponents';
import { cn, plural } from '../utils/utils';
import { panelCls } from '../fontlab/labUtils';
import { addGlyph } from '../fontlab/engine/edits';
import { buildableCharacters, suggestRecipe, buildFromRecipe, detectComposites, toComponents } from '../fontlab/engine/recipes';

/**
 * Build glyphs from others (FontLab "Generate glyphs"): accented letters the font is missing,
 * empty glyphs that have a recipe, and drawn glyphs that are really copies of others.
 */
const BuildGlyphs = ({ project, apply, onDone, onClose, family }) => {
  const missing = useMemo(() => buildableCharacters(project), [project]);
  const empties = useMemo(() => project.glyphs.map((g, i) => {
    if (g.removed || i === 0 || g.components?.length || g.contours.length) return null;
    const recipe = g.meta?.recipe || suggestRecipe(project, i);
    return recipe ? { gid: i, recipe } : null;
  }).filter(Boolean).filter(x => buildFromRecipe(project, x.gid, x.recipe).error === undefined), [project]);
  const composites = useMemo(() => detectComposites(project), [project]);
  const [off, setOff] = useState(() => new Set());
  const [linked, setLinked] = useState(true);
  const items = [...missing.map(m => ({ key: `c${m.cp}`, label: String.fromCodePoint(m.cp), recipe: m.recipe, cp: m.cp })), ...empties.map(e => ({ key: `g${e.gid}`, label: project.glyphs[e.gid].name, recipe: e.recipe, gid: e.gid }))];
  const chosen = items.filter(x => !off.has(x.key));

  const build = () => {
    let p = project; const made = []; const failed = [];
    chosen.forEach((x) => {
      let gid = x.gid;
      if (gid === undefined) { p = addGlyph(p, { unicodes: [x.cp] }); gid = p.glyphs.length - 1; }
      const r = buildFromRecipe(p, gid, x.recipe, { linked });
      if (r.error) failed.push(x.label); else { p = r.project; made.push(gid); }
    });
    if (made.length) apply(() => p, `Built ${plural(made.length, 'glyph')}`);
    if (failed.length) toast.error(`Couldn’t build ${failed.slice(0, 8).join(', ')}`);
    else toast.success(`Built ${plural(made.length, 'glyph')}${linked ? ' from linked parts' : ''}.`);
    onDone?.(made);
  };

  return (
    <div className={cn(panelCls, 'p-4 space-y-3')}>
      <div className="flex items-start gap-2">
        <Hammer size={16} className="mt-0.5 text-brand-600 dark:text-brand-400" />
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold text-gray-900 dark:text-white">Build glyphs from parts</h3>
          <p className="text-xs text-gray-500 dark:text-gray-400">Accented letters from a letter and an accent (placed on the anchors in Marks, or centred), and empty glyphs that have a recipe. Linked glyphs follow their parts when you redraw them.</p>
        </div>
        <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close"><X size={15} /></Button>
      </div>
      {items.length === 0 ? <p className="text-xs text-gray-500 dark:text-gray-400">Nothing to build: draw the base letters and accents first (for example A and acute), or write a recipe in a glyph’s inspector.</p> : (
        <>
          <div className="flex flex-wrap gap-1 max-h-48 overflow-y-auto">
            {items.map(x => (
              <button key={x.key} type="button" aria-pressed={!off.has(x.key)} title={x.recipe}
                onClick={() => setOff(s => { const n = new Set(s); if (n.has(x.key)) n.delete(x.key); else n.add(x.key); return n; })}
                className={cn('min-w-[2.2rem] h-9 px-1.5 rounded-md border text-base', !off.has(x.key) ? 'border-brand-400 bg-brand-50 text-brand-800 dark:bg-brand-950/40 dark:text-brand-200' : 'border-gray-200 dark:border-gray-700 text-gray-400 line-through')}
                style={{ fontFamily: x.cp && family ? `"${family}"` : undefined }}>
                {x.cp ? x.label : <span className="text-[11px] font-mono">{x.label}</span>}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-1.5 text-xs text-gray-700 dark:text-gray-300 cursor-pointer"><input type="checkbox" className="rounded text-brand-600" checked={linked} onChange={(e) => setLinked(e.target.checked)} /> Keep them linked to their parts</label>
            <Button size="sm" disabled={!chosen.length} onClick={build}><Hammer size={14} /> Build {plural(chosen.length, 'glyph')}</Button>
          </div>
        </>
      )}
      {composites.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-t border-gray-100 dark:border-gray-800 pt-3">
          <Puzzle size={14} className="text-gray-500" />
          <p className="min-w-0 flex-1 text-xs text-gray-600 dark:text-gray-300">{plural(composites.length, 'glyph')} {composites.length === 1 ? 'is' : 'are'} drawn as exact copies of other glyphs ({composites.slice(0, 6).map(c => project.glyphs[c.gid].name).join(', ')}{composites.length > 6 ? ', …' : ''}). As components they stay in step and make the font smaller.</p>
          <Button size="sm" variant="outline" onClick={() => { apply((p) => toComponents(p, detectComposites(p)), `Made ${plural(composites.length, 'glyph')} from components`); }}>Use components</Button>
        </div>
      )}
    </div>
  );
};

export default BuildGlyphs;
