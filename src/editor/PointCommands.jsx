import React, { useEffect, useRef, useState } from 'react';
import { Wand2, ChevronDown } from 'lucide-react';
import { Button } from '../components/UIComponents';
import { cn } from '../utils/utils';
import { addExtrema, addInflections, addIntersections, harmonize, balance, cleanUp, setStartPoint, roundPoints, alignPoints, distributePoints, sortContours, offsetContours } from '../fontlab/engine/contourOps';
import { correctDirections } from '../fontlab/engine/outline';
import { cornerPoints } from '../fontlab/engine/drawTools';
import { useT } from '../fontlab/i18n';

const cornerSize = { value: 20 };

/**
 * FontLab's Contour menu and FontForge's Element ▸ Simplify / Add Extrema / Align: clean-up and
 * point commands for the open glyph. They act on the selected points, or the whole glyph.
 * Each entry: run(contours, sel) → { contours, note? } or null when nothing would change.
 */
const GROUPS = [
  {
    title: 'Clean up',
    items: [
      { id: 'extrema', label: 'Add points at extremes', help: 'A point where each curve is highest, lowest, leftmost and rightmost. Fonts render and hint better.', run: (c, s) => { const r = addExtrema(c, s); return r.added ? { contours: r.contours, note: `${r.added} added` } : null; } },
      { id: 'intersections', label: 'Add points where contours cross', help: 'A point on each contour where it crosses another, so you can cut or join them there by hand.', run: (c) => { const r = addIntersections(c); return r.added ? { contours: r.contours, note: `${r.added} added` } : null; } },
      { id: 'inflections', label: 'Add points where curves change direction', help: 'Helps converting to TrueType curves.', run: (c, s) => { const r = addInflections(c, s); return r.added ? { contours: r.contours, note: `${r.added} added` } : null; } },
      { id: 'cleanup', label: 'Remove points that change nothing', help: 'Points in the middle of straight lines, doubled points, curves that are straight.', run: (c) => { const r = cleanUp(c); return r.removed ? { contours: r.contours, note: `${r.removed} removed` } : null; } },
      { id: 'harmonize', label: 'Harmonize smooth points', help: 'Slides each smooth point so the curve bends the same on both sides (G2), for even, flowing curves.', run: (c, s) => { const r = harmonize(c, s); return r.moved ? { contours: r.contours, note: `${r.moved} moved` } : null; } },
      { id: 'balance', label: 'Balance curve handles', help: 'Gives both handles of each curve the same tension without changing their directions.', run: (c, s) => { const r = balance(c, s); return r.changed ? { contours: r.contours, note: `${r.changed} curves` } : null; } },
      { id: 'round', label: 'Round points to whole units', run: (c) => ({ contours: roundPoints(c) }) },
    ],
  },
  {
    title: 'Contours',
    items: [
      { id: 'directions', label: 'Fix contour directions', help: 'Outer shapes clockwise and holes the other way, as TrueType expects.', run: (c) => ({ contours: correctDirections(c) }) },
      { id: 'start', label: 'Set start points', help: 'The selected point starts its contour; with nothing selected, each contour starts at its lowest left point. Matters for variable fonts.', run: (c, s) => ({ contours: setStartPoint(c, s) }) },
      { id: 'sort', label: 'Sort contours from left to right', help: 'The same order in every master keeps a variable font working.', run: (c) => ({ contours: sortContours(c) }) },
      { id: 'grow', label: 'Make contours 10 units bolder', help: 'Moves every point 10 units outwards along the outline.', run: (c) => ({ contours: offsetContours(c, 10) }) },
      { id: 'shrink', label: 'Make contours 10 units lighter', run: (c) => ({ contours: offsetContours(c, -10) }) },
    ],
  },
  {
    title: 'Corners',
    needs: 1,
    corner: true,
    items: [
      { id: 'c-round', label: 'Round the selected corners', help: 'A curve of the size below in each selected corner.', run: (c, s) => ({ contours: cornerPoints(c, s, cornerSize.value, 'round') }) },
      { id: 'c-chamfer', label: 'Cut the corners straight', run: (c, s) => ({ contours: cornerPoints(c, s, cornerSize.value, 'chamfer') }) },
      { id: 'c-trap', label: 'Cut ink traps', help: 'A notch into each selected corner, so ink doesn’t fill it at small sizes or in print.', run: (c, s) => ({ contours: cornerPoints(c, s, cornerSize.value, 'trap') }) },
    ],
  },
  {
    title: 'Selected points',
    needs: 2,
    items: [
      { id: 'al-left', label: 'Line up on the left', run: (c, s) => ({ contours: alignPoints(c, s, 'left') }) },
      { id: 'al-right', label: 'Line up on the right', run: (c, s) => ({ contours: alignPoints(c, s, 'right') }) },
      { id: 'al-top', label: 'Line up at the top', run: (c, s) => ({ contours: alignPoints(c, s, 'top') }) },
      { id: 'al-bottom', label: 'Line up at the bottom', run: (c, s) => ({ contours: alignPoints(c, s, 'bottom') }) },
      { id: 'al-hc', label: 'Line up on a vertical centre line', run: (c, s) => ({ contours: alignPoints(c, s, 'hcenter') }) },
      { id: 'al-vc', label: 'Line up on a horizontal centre line', run: (c, s) => ({ contours: alignPoints(c, s, 'vcenter') }) },
      { id: 'space', label: 'Space evenly (3 or more points)', run: (c, s) => ({ contours: distributePoints(c, s) }), needs: 3 },
    ],
  },
];

const PointCommands = ({ contours, sel, onApply, disabled = false }) => {
  const tr = useT();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', esc); };
  }, [open]);
  const count = sel?.size || 0;
  const [size, setSize] = useState(cornerSize.value);
  const run = (item) => {
    setOpen(false);
    const res = item.run(contours, sel);
    onApply(res, item.label);
  };
  return (
    <div className="relative" ref={ref}>
      <Button variant={open ? 'secondary' : 'ghost'} size="sm" disabled={disabled} onClick={() => setOpen(o => !o)} aria-expanded={open} aria-haspopup="menu" title="Clean up the outline, fix directions, line points up"><Wand2 size={15} /> <span className="hidden sm:inline">{tr('Outline')}</span> <ChevronDown size={13} /></Button>
      {open && (
        <div role="menu" className="absolute z-40 left-0 mt-1 w-[min(20rem,85vw)] max-h-[60vh] overflow-y-auto rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-xl py-1 custom-scrollbar">
          <p className="px-3 pt-1 pb-2 text-[11px] text-gray-500 dark:text-gray-400">{count ? `Acts on the ${count} selected point${count === 1 ? '' : 's'} and their contours.` : 'Acts on the whole glyph. Select points to act on fewer.'}</p>
          {GROUPS.map(gr => (
            <div key={gr.title} className="py-1 border-t border-gray-100 dark:border-gray-800 first:border-t-0">
              <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wide text-gray-400 flex items-center gap-2">{gr.title}
                {gr.corner && <label className="ml-auto flex items-center gap-1 normal-case font-normal tracking-normal">Size <input type="number" min={1} value={size} onChange={(e) => { const v = Math.max(1, Number(e.target.value) || 1); setSize(v); cornerSize.value = v; }} className="w-14 rounded border border-gray-200 dark:border-gray-700 bg-transparent px-1 py-0.5 text-[11px] text-gray-800 dark:text-gray-100" aria-label="Corner size in units" /></label>}
              </div>
              {gr.items.map(it => {
                const need = it.needs || gr.needs || 0;
                const off = count < need;
                return (
                  <button key={it.id} type="button" role="menuitem" disabled={off} onClick={() => run(it)} title={off ? `Select at least ${need} points` : it.help || it.label}
                    className={cn('w-full text-left px-3 py-1.5 text-xs', off ? 'text-gray-300 dark:text-gray-600 cursor-not-allowed' : 'text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800')}>
                    {it.label}
                    {it.help && !off && <span className="block text-[10px] text-gray-400 leading-snug">{it.help}</span>}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default PointCommands;
