// Parts (FontLab Elements panel): shapes saved in this browser under a name, to drop into any
// glyph of any font; and SVG drawings brought in from a file or pasted.

import React, { useMemo, useState } from 'react';
import { Plus, Trash2, FileUp, RotateCw, FlipHorizontal2, FlipVertical2, Link2, PenTool, Unlink } from 'lucide-react';
import { createPortal } from 'react-dom';
import toast from 'react-hot-toast';
import { Button } from '../components/UIComponents';
import { cn, plural } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import { freePartName, listParts, partsFull, saveCurrentPart, removePart, restorePart, placePart } from '../fontlab/engine/partsLibrary';
import { resolveContours } from '../fontlab/engine/project';
import { pickedContours, appendContours, partOrigin } from './toolHelpers';
import { ask as askFirst } from './ask';
import GlyphThumb from './GlyphThumb';
import { fieldCls, labelCls } from './styles';
import { IconBtn } from './ui';
import { readyParts, turnPart } from './readyParts';
import { makePart, letGoPart, sharedParts, usePartIn as putPartIn } from '../fontlab/engine/sharedParts';
import { contoursOfSelection } from '../fontlab/editorOps';
import { sheetLetters } from './toolHelpers';
import { wordOf } from './glyphWords';
import PartEnds from './PartEnds';
import ImportDrawing from './ImportDrawing';
import { runTool, staying } from './scriptTools';

/** `main`: the main master is the one shown (a letter follows a shared part there; the other masters have drawings only). */
const PartsPanel = ({ project, apply, current, pointSel, onOpenGlyph = null, main = true }) => {
  const t = useT();
  const [parts, setParts] = useState(listParts);
  const [name, setName] = useState('');

  const g = current !== null && current !== undefined ? project.glyphs[current] : null;
  const built = !!g?.components?.length; const closed = !g ? t('Open a glyph to place a part in it.') : built ? t('This glyph is built of other letters') : ''; // (it shows those letters: a shape put in it would be seen nowhere)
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
  const [way, setWay] = useState({ turn: 0, flipX: false, flipY: false }); const asSet = !way.turn && !way.flipX && !way.flipY; // how the next part is laid: turned and flipped by the three buttons
  const place = (part) => {
    if (closed) { toast(closed); return; }
    const { dx, dy } = partOrigin(project, current);
    const cs = turnPart(placePart(part, project.upm, dx, dy), way);
    apply((p) => appendContours(p, current, cs), `Placed ${part.name}`);
  };
  const ready = useMemo(() => readyParts(project), [project]);
  const tile = (part, onPlace) => (
    <button type="button" onClick={onPlace} disabled={!!closed} title={closed || t('Place “{n}” in {g}', { n: part.name, g: g?.name })} className="w-full rounded-md border border-gray-200 dark:border-gray-700 hover:border-brand-400 disabled:opacity-50 p-1 text-left">
      <GlyphThumb contours={turnPart(part.contours, way)} guides={false} className="w-full h-12" label={part.name} /><span className="block truncate text-[11px] text-gray-600 dark:text-gray-300 text-center">{part.name}</span>
    </button>
  );
  // parts shared by letters of this font: they follow the part when it is redrawn
  const shared = useMemo(() => sharedParts(project), [project]); const [into, setInto] = useState({}); const [sharedName, setSharedName] = useState('');
  const picked = hasPoints && g?.contours?.length ? contoursOfSelection(g.contours, pointSel) : [];
  const share = () => { let made = null; apply((p) => { const res = makePart(p, current, picked, sharedName); made = res.name; return res.project; }, `Made a part of ${wordOf(project, current)}`); setSharedName(''); setTimeout(() => { if (made) toast.success(t('“{n}” is a part now. Type the letters it goes into below; they follow when it is redrawn.', { n: made.replace(/^part\./, '') }), { id: 'part' }); }, 0); };
  const spread = (part) => {
    const { letters } = sheetLetters(project, into[part.name] || ''); const gids = [...new Set(letters)].map(c => project.glyphs.findIndex(x => !x.removed && x.unicodes.includes(c.codePointAt(0)))).filter(i => i > 0); if (!gids.length) { toast(t('Type letters the font has.'), { id: 'part' }); return; }
    const like = part.used.includes(current) ? current : part.used[0] ?? null; setInto(s => ({ ...s, [part.name]: '' }));
    runTool(apply, (p) => { const res = putPartIn(p, part.name, gids, like); return { ...res, now: staying(p, res.project, res.changed) }; }, `Used ${part.label} in ${plural(gids.length, 'letter')}`, ({ changed, now }) => { toast[now.length ? 'success' : 'error'](now.length ? `${part.label} stands in ${now.map(i => wordOf(project, i)).join(' ')} now.${changed.length < gids.length ? ' The others have it already, or are built of other letters.' : ''}` : t('They have it already, or are built of other letters.'), { id: 'part' }); });
  };
  const [importing, setImporting] = useState(false);

  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <span className={labelCls}>{hasPoints ? t('Save the selected contours as a part') : t('Save this glyph as a part')}</span>
        <div className="flex gap-1.5">
          <input value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') save(); }} placeholder={t('Name, such as dot or stem')} aria-label={t('Part name')} className={cn(fieldCls, 'flex-1 min-w-0')} disabled={!g} />
          <Button size="xs" onClick={save} disabled={!name.trim() || !toSave.length} title={!g ? t('Open a glyph first') : !toSave.length ? t('Nothing is drawn here') : undefined}><Plus size={12} /> {t('Save')}</Button>
        </div>
      </div>

      <div className="flex items-center gap-1" role="group" aria-label={t('How the next part is laid')}>
        <span className={cn(labelCls, 'flex-1')}>{asSet ? t('Placed as it is') : t('Placed {w}', { w: [way.turn && `turned ${way.turn * 90}°`, way.flipX && 'flipped across', way.flipY && 'flipped over'].filter(Boolean).join(', ') })}</span>
        <IconBtn icon={RotateCw} label="Turn a quarter" active={!!way.turn} onClick={() => setWay(w => ({ ...w, turn: (w.turn + 1) % 4 }))} className="[@media(pointer:coarse)]:w-10 [@media(pointer:coarse)]:h-10" size={15} /><IconBtn icon={FlipHorizontal2} label="Flip across" active={way.flipX} onClick={() => setWay(w => ({ ...w, flipX: !w.flipX }))} className="[@media(pointer:coarse)]:w-10 [@media(pointer:coarse)]:h-10" size={15} /><IconBtn icon={FlipVertical2} label="Flip over" active={way.flipY} onClick={() => setWay(w => ({ ...w, flipY: !w.flipY }))} className="[@media(pointer:coarse)]:w-10 [@media(pointer:coarse)]:h-10" size={15} />
      </div>
      <div><span className={labelCls}>{t('Ready, as thick as your letters')}</span><div className="mt-1 grid grid-cols-3 gap-1.5" data-ready-parts>{ready.map(part => <React.Fragment key={part.id}>{tile(part, () => { const { dx } = partOrigin(project, current); const cs = turnPart(part.contours, way).map(c => c.map(q => ({ ...q, x: q.x + dx }))); apply(p => appendContours(p, current, cs), `Placed ${part.name.toLowerCase()}`); })}</React.Fragment>)}</div></div>
      <span className={labelCls}>{t('Your own')}</span>
      {parts.length ? (
        <div className="grid grid-cols-3 gap-1.5">
          {parts.map(part => (
            <div key={part.name} className="group relative">
              {tile(part, () => place(part))}
              <button type="button" onClick={() => remove(part)} aria-label={t('Delete {n}', { n: part.name })}
                className="absolute top-0.5 right-0.5 p-0.5 rounded bg-white/90 dark:bg-gray-900/90 text-gray-500 dark:text-gray-400 hover:text-red-500 opacity-0 group-hover:opacity-100 focus:opacity-100 [@media(hover:none)]:opacity-100"><Trash2 size={11} /></button>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-[11px] text-gray-500 dark:text-gray-400">{t('No parts yet. Saved parts stay in this browser and work in every font.')}</p>
      )}

      <div className="pt-2 border-t border-gray-100 dark:border-gray-800 space-y-1.5" data-shared-parts>
        <span className={labelCls}><Link2 size={11} className="inline mr-1" />{t('Shared by letters of this font')}</span>
        {!main ? <p className="text-[11px] text-gray-500 dark:text-gray-400">{t('Letters follow a shared part in the main master. Show it at the bottom of the text tab to make or use one.')}</p> : <>
        <div className="flex gap-1.5"><input value={sharedName} onChange={e => setSharedName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && picked.length) share(); }} placeholder={picked.length ? t('Name, such as arch') : t('Select points of a shape first')} disabled={!picked.length} aria-label={t('Name of the shared part')} className={cn(fieldCls, 'flex-1 min-w-0')} /><Button size="xs" onClick={share} disabled={!picked.length} title={t('The selected contours become a part that other letters can have too')}>{t('Share')}</Button></div>
        {!shared.length && <p className="text-[11px] text-gray-500 dark:text-gray-400">{t('Select an arch or a stem, share it, and use it in other letters: redraw it once and they all change.')}</p>}
        {shared.filter(x => !(project.glyphs[x.gid].meta?.tags || []).includes('part end')).map(part => { const mine = part.used.includes(current); return (
          <div key={part.name} className={cn('rounded-md border p-1.5 space-y-1', mine ? 'border-brand-300 dark:border-brand-800' : 'border-gray-200 dark:border-gray-700')}>
            <div className="flex items-center gap-1.5"><GlyphThumb contours={project.glyphs[part.gid].contours} guides={false} className="w-10 h-9 shrink-0" label={part.label} /><span className="flex-1 min-w-0 text-[11px] text-gray-700 dark:text-gray-200"><span className="block font-medium truncate">{part.label}</span><span className="block truncate text-gray-500 dark:text-gray-400">{part.used.length ? `in ${part.used.slice(0, 12).map(i => wordOf(project, i)).join(' ')}` : 'in no letter now'}</span></span>
              {onOpenGlyph && <IconBtn icon={PenTool} label={`Redraw it for all ${part.used.length || ''}`.trim()} onClick={async () => { if (part.used.length < 2 || await askFirst({ title: t('Redraw {n} for all its letters?', { n: part.label }), text: `${plural(part.used.length, 'letter')} follow it and change with it: ${part.used.slice(0, 24).map(i => wordOf(project, i)).join(' ')}${part.used.length > 24 ? ' …' : ''}${mine ? `. To change only ${wordOf(project, current)}, press the broken link beside the pen instead.` : '.'}`, yes: t('Redraw it') })) onOpenGlyph(part.gid); }} className="[@media(pointer:coarse)]:w-10 [@media(pointer:coarse)]:h-10" size={14} />}{mine && <IconBtn icon={Unlink} label="Only here from now on: this letter keeps the shape and follows no more" onClick={() => apply(p => letGoPart(p, current, part.name), `${wordOf(project, current)} no longer follows ${part.label}`)} className="[@media(pointer:coarse)]:w-10 [@media(pointer:coarse)]:h-10" size={14} />}</div>
            <div className="flex gap-1.5"><input value={into[part.name] || ''} onChange={e => setInto(s => ({ ...s, [part.name]: e.target.value }))} onKeyDown={(e) => { if (e.key === 'Enter') spread(part); }} placeholder={t('Use it in: h m r')} aria-label={t('Letters to use {n} in', { n: part.label })} className={cn(fieldCls, 'flex-1 min-w-0')} /><Button size="xs" variant="secondary" onClick={() => spread(part)} disabled={!(into[part.name] || '').trim()}>{t('Use')}</Button></div>
            <PartEnds project={project} apply={apply} part={part} onOpenGlyph={onOpenGlyph} />
          </div>
        ); })}</>}
      </div>

      <div className="pt-2 border-t border-gray-100 dark:border-gray-800 space-y-1.5">
        <span className={labelCls}>{t('A drawing from another program')}</span>
        <Button size="xs" variant="secondary" onClick={() => setImporting(true)} disabled={!!closed} title={closed || undefined}><FileUp size={12} /> {t('Import SVG or PDF')}</Button>
        {importing && g && createPortal(<ImportDrawing project={project} apply={apply} gid={current} onClose={() => setImporting(false)} />, document.body)}
        <p className="text-[11px] text-gray-500 dark:text-gray-400">{t('You are asked which lines it reaches, with the likely ones for this letter first.')}</p>
      </div>
    </div>
  );
};

export default PartsPanel;
