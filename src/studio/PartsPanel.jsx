// Parts (FontLab Elements panel): shapes saved in this browser under a name, to drop into any
// glyph of any font; and SVG drawings brought in from a file or pasted.

import React, { useMemo, useRef, useState } from 'react';
import { Plus, Trash2, FileUp, ClipboardPaste } from 'lucide-react';
import toast from 'react-hot-toast';
import { Button } from '../components/UIComponents';
import { cn, plural } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import { freePartName, listParts, partsFull, saveCurrentPart, removePart, restorePart, placePart } from '../fontlab/engine/partsLibrary';
import { svgToContours } from '../fontlab/engine/svgImport';
import { resolveContours } from '../fontlab/engine/project';
import { pickedContours, appendContours, partOrigin, fitSvgToFont } from './toolHelpers';
import GlyphThumb from './GlyphThumb';
import { fieldCls, labelCls } from './styles';

const PartsPanel = ({ project, apply, current, pointSel }) => {
  const t = useT();
  const [parts, setParts] = useState(listParts);
  const [name, setName] = useState('');
  const [pasting, setPasting] = useState(false);
  const [svgText, setSvgText] = useState('');
  const fileRef = useRef(null);

  const g = current !== null && current !== undefined ? project.glyphs[current] : null;
  const hasPoints = !!pointSel?.size;
  // the selected contours, or the whole glyph (components resolved) when no point is picked
  const toSave = useMemo(() => {
    if (!g) return [];
    if (hasPoints) return pickedContours(g.contours, pointSel);
    return resolveContours(project, current).map(c => c.map(pt => ({ ...pt })));
  }, [g, hasPoints, pointSel, project, current]);

  const save = () => {
    if (!name.trim() || !toSave.length) return;
    const before = listParts(); const n = freePartName(name.trim(), before);
    if (partsFull(before)) { toast.error(t('There are {n} parts, as many as fit. Delete one first.', { n: before.length })); return; }
    const after = saveCurrentPart(n, toSave, project.upm); setParts(after);
    if (!after.some(p => p.name === n)) { toast.error(t('The part could not be saved: this browser has no room left or does not allow it.')); return; }
    setName('');
    toast.success(t('Saved “{n}” as a part.', { n }));
  };
  const remove = (part) => {
    const at = listParts().findIndex(p => p.name === part.name); const left = removePart(part.name); setParts(left);
    if (left.some(p => p.name === part.name)) { toast.error(t('The part could not be deleted.')); return; }
    toast(x => <span className="flex items-center gap-3">{t('Deleted “{n}”.', { n: part.name })}<button type="button" className="font-medium text-brand-700 hover:underline" onClick={() => { setParts(restorePart(part, Math.max(0, at))); toast.dismiss(x.id); }}>{t('Undo')}</button></span>, { duration: 8000 });
  };
  const place = (part) => {
    if (!g) { toast(t('Open a glyph to place a part in it.')); return; }
    const { dx, dy } = partOrigin(project, current);
    const cs = placePart(part, project.upm, dx, dy);
    apply((p) => appendContours(p, current, cs), `Placed ${part.name}`);
  };
  const addSvg = (text) => {
    if (!g) { toast(t('Open a glyph to place a part in it.')); return false; }
    let found; let strokes = 0; let background = false;
    try { ({ contours: found, strokes = 0, background = false } = svgToContours(text)); } catch { found = []; }
    const cs = fitSvgToFont(project, found);
    if (!cs.length) { toast.error(strokes > 0 ? t('This drawing has only strokes. Turn them into outlines in your drawing program first.') : t('No filled shapes were found in that SVG.')); return false; }
    apply((p) => appendContours(p, current, cs), 'Imported SVG');
    toast.success(`${plural(cs.length, 'contour')} added.${background ? ' The background was left out.' : ''}`);
    return true;
  };
  const readFile = async (file) => { if (file) addSvg(await file.text()); };

  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <span className={labelCls}>{hasPoints ? t('Save the selected contours as a part') : t('Save this glyph as a part')}</span>
        <div className="flex gap-1.5">
          <input value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') save(); }} placeholder={t('Name, such as dot or stem')} aria-label={t('Part name')} className={cn(fieldCls, 'flex-1 min-w-0')} disabled={!g} />
          <Button size="xs" onClick={save} disabled={!name.trim() || !toSave.length} title={!g ? t('Open a glyph first') : !toSave.length ? t('Nothing is drawn here') : undefined}><Plus size={12} /> {t('Save')}</Button>
        </div>
      </div>

      {parts.length ? (
        <div className="grid grid-cols-3 gap-1.5">
          {parts.map(part => (
            <div key={part.name} className="group relative">
              <button type="button" onClick={() => place(part)} disabled={!g} title={g ? t('Place “{n}” in {g}', { n: part.name, g: g.name }) : t('Open a glyph to place a part in it.')}
                className="w-full rounded-md border border-gray-200 dark:border-gray-700 hover:border-brand-400 disabled:opacity-50 p-1 text-left">
                <GlyphThumb contours={part.contours} guides={false} className="w-full h-12" label={part.name} />
                <span className="block truncate text-[10px] text-gray-600 dark:text-gray-300 text-center">{part.name}</span>
              </button>
              <button type="button" onClick={() => remove(part)} aria-label={t('Delete {n}', { n: part.name })}
                className="absolute top-0.5 right-0.5 p-0.5 rounded bg-white/90 dark:bg-gray-900/90 text-gray-500 dark:text-gray-400 hover:text-red-500 opacity-0 group-hover:opacity-100 focus:opacity-100 [@media(hover:none)]:opacity-100"><Trash2 size={11} /></button>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-[11px] text-gray-500 dark:text-gray-400">{t('No parts yet. Saved parts stay in this browser and work in every font.')}</p>
      )}

      <div className="pt-2 border-t border-gray-100 dark:border-gray-800 space-y-1.5">
        <span className={labelCls}>{t('SVG drawing')}</span>
        <div className="flex gap-1.5">
          <Button size="xs" variant="secondary" onClick={() => fileRef.current?.click()} disabled={!g}><FileUp size={12} /> {t('Import SVG')}</Button>
          <Button size="xs" variant={pasting ? 'secondary' : 'ghost'} onClick={() => setPasting(v => !v)} disabled={!g} aria-pressed={pasting}><ClipboardPaste size={12} /> {t('Paste SVG')}</Button>
          <input ref={fileRef} type="file" accept=".svg,image/svg+xml" className="hidden" onChange={(e) => { readFile(e.target.files?.[0]); e.target.value = ''; }} />
        </div>
        {pasting && (
          <div className="space-y-1.5">
            <textarea value={svgText} onChange={(e) => setSvgText(e.target.value)} rows={4} placeholder="<svg …><path d=&quot;…&quot;/></svg>" aria-label={t('SVG code')} spellCheck={false} className={cn(fieldCls, 'font-mono text-[11px]')} />
            <div className="flex justify-end gap-1.5">
              <Button size="xs" variant="ghost" onClick={() => { setPasting(false); setSvgText(''); }}>{t('Cancel')}</Button>
              <Button size="xs" onClick={() => { if (addSvg(svgText)) { setSvgText(''); setPasting(false); } }} disabled={!svgText.trim()}>{t('Add to the glyph')}</Button>
            </div>
          </div>
        )}
        <p className="text-[10px] text-gray-500 dark:text-gray-400">{t('The drawing sits on the baseline. One much bigger or smaller than the capitals is scaled to their height.')}</p>
      </div>
    </div>
  );
};

export default PartsPanel;
