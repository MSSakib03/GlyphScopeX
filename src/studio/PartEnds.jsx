// The sliders of a shared part (partSliders.js): each has a second drawing of the part, its other end. Made, drawn and taken away here;
// how far a letter goes towards it is set on the letter (Live strokes and parts).

import React, { useState } from 'react';
import { PenTool, SlidersHorizontal, Trash2 } from 'lucide-react';
import { Button } from '../components/UIComponents';
import { cn } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import { addSlider, dropSlider, matchSlider, slidersOf } from '../fontlab/engine/partSliders';
import GlyphThumb from './GlyphThumb';
import { fieldCls } from './styles';
import { IconBtn } from './ui';

const touch = '[@media(pointer:coarse)]:w-10 [@media(pointer:coarse)]:h-10';
const PartEnds = ({ project, apply, part, onOpenGlyph }) => {
  const t = useT(); const [name, setName] = useState(null); const ends = slidersOf(project, part.name);
  const add = () => { const said = (name || '').trim(); if (!said) return; let gid = -1; apply((p) => { const r = addSlider(p, part.name, said); gid = r.gid; return r.project; }, `Slider ${said} of ${part.label}`); setName(null); setTimeout(() => { if (gid > 0) onOpenGlyph?.(gid); }, 0); };
  return (
    <div className="space-y-1" data-part-ends>
      {ends.map(s => (
        <div key={s.glyph} className="flex items-center gap-1.5 pl-2 border-l-2 border-gray-200 dark:border-gray-700">
          <GlyphThumb contours={project.glyphs[s.gid].contours} guides={false} className="w-8 h-7 shrink-0" label={s.name} />
          <span className="flex-1 min-w-0 text-[11px] text-gray-700 dark:text-gray-200"><span className="block truncate">{s.name}</span>{!s.fits && <span className="block text-amber-700 dark:text-amber-300">{t('Other points than the part')}</span>}</span>
          {!s.fits && <Button size="xs" variant="secondary" onClick={() => apply(p => matchSlider(p, part.name, s.gid), `Matched ${s.name}`)}>{t('Match')}</Button>}
          {onOpenGlyph && <IconBtn icon={PenTool} label={t('Draw the other end of {n}', { n: s.name })} onClick={() => onOpenGlyph(s.gid)} className={touch} size={14} />}
          <IconBtn icon={Trash2} label={t('Take the slider {n} away', { n: s.name })} onClick={() => apply(p => dropSlider(p, part.name, s.glyph), `Took the slider ${s.name} away`)} className={touch} size={14} />
        </div>
      ))}
      {name === null
        ? <button type="button" onClick={() => setName('')} className="flex items-center gap-1 min-h-8 [@media(pointer:coarse)]:min-h-10 text-[11px] font-medium text-brand-700 dark:text-brand-300 hover:underline"><SlidersHorizontal size={12} /> {t('Give it a slider')}</button>
        : <div className="space-y-1"><p className="text-[11px] text-gray-500 dark:text-gray-400">{t('A copy opens. Move its points to the other end, such as a longer tail; every letter then has a slider between the two.')}</p><div className="flex gap-1.5"><input autoFocus value={name} onChange={e => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') add(); if (e.key === 'Escape') { e.stopPropagation(); setName(null); } }} placeholder={t('Name, such as tail')} aria-label={t('Name of the slider')} className={cn(fieldCls, 'flex-1 min-w-0')} /><Button size="xs" onClick={add} disabled={!name.trim()}>{t('Make it')}</Button></div></div>}
    </div>
  );
};

export default PartEnds;
