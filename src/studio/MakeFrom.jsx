// A letter made from others, by pressing buttons (C3): what it is made of, how each piece stands to the ones before it, and
// whether a piece is mirrored. The recipe is written for the person; the same words can be typed in the inspector.

import React, { useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { FlipHorizontal2, FlipVertical2, Plus, X } from 'lucide-react';
import { Button } from '../components/UIComponents';
import { cn } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import { buildFromRecipe, layoutRecipe } from '../fontlab/engine/recipes';
import { resolveContours, hasInk, uniName } from '../fontlab/engine/project';
import { GLYPH_NAME_RULE, validGlyphName } from '../fontlab/engine/kerning';
import { putGlyph } from '../fontlab/engine/edits';
import { runTool } from './scriptTools';
import { Card } from './pageBits';
import GlyphThumb from './GlyphThumb';
import { fieldCls, labelCls } from './styles';
import { JOINS, recipeText } from './recipeText';

const finger = 'max-md:h-10 [@media(pointer:coarse)]:h-10';
const square = `h-9 w-9 ${finger} max-md:w-10 [@media(pointer:coarse)]:w-10 inline-flex items-center justify-center rounded-md border`;
const blank = () => ({ ref: '', join: '&', x: false, y: false });

const MakeFrom = ({ project, apply, onOpen }) => {
  const t = useT(); const [to, setTo] = useState(''); const [parts, setParts] = useState([blank()]); const [linked, setLinked] = useState(true); const [sure, setSure] = useState(false);
  const change = (i, patch) => { setSure(false); setParts(l => l.map((p, k) => (k === i ? { ...p, ...patch } : p))); };
  const text = recipeText(parts); const lay = useMemo(() => (text ? layoutRecipe(project, text) : null), [project, text]);
  const seen = useMemo(() => (lay && !lay.error ? lay.components.flatMap(c => resolveContours(project, c.glyph).map(k => k.map(q => ({ ...q, x: q.x * (c.a ?? 1) + c.dx, y: q.y * (c.d ?? 1) + c.dy })))) : null), [project, lay]);
  const name = to.trim(); const gid = name ? project.glyphs.findIndex(g => !g.removed && (g.name === name || ([...name].length === 1 && g.unicodes.includes(name.codePointAt(0))))) : -1; const drawn = gid >= 0 && hasInk(project, project.glyphs[gid]);
  const make = () => {
    if (gid < 0 && [...name].length > 1 && !validGlyphName(name)) { toast.error(GLYPH_NAME_RULE, { id: 'forms' }); return; }
    setSure(false);
    runTool(apply, (p) => {
      const one = [...name].length === 1 ? name.codePointAt(0) : null; const to = gid < 0 ? putGlyph(p, { name: one === null ? name : uniName(one), unicodes: one === null ? [] : [one] }) : { project: p, gid };
      const res = buildFromRecipe(to.project, to.gid, text, { linked }); return { project: res.error ? p : res.project, error: res.error, gid: to.gid };
    }, `Built ${name}`, (r) => { if (r.error) toast.error(r.error, { id: 'forms' }); else toast.success(tt => <span className="flex items-center gap-3">{linked ? t('{n} is made. It follows its pieces.', { n: name }) : t('{n} is made.', { n: name })}<button type="button" className="min-h-10 font-semibold text-brand-600 dark:text-brand-300 hover:underline" onClick={() => { toast.dismiss(tt.id); onOpen(r.gid); }}>{t('Open it')}</button></span>, { id: 'forms' }); });
  };
  return (
    <Card title={t('A letter from pieces')} text={t('Turn n into u, set a ring on a letter, or put two letters side by side. Type a character, or the name of a glyph.')}>
      <div className="flex max-sm:flex-col gap-4" data-make-from>
        <div className="flex-1 min-w-0 space-y-2">
          <label className="block w-40"><span className={labelCls}>{t('Letter to make')}</span><input value={to} onChange={e => { setTo(e.target.value); setSure(false); }} aria-label={t('Letter to make from pieces')} className={cn(fieldCls, finger)} /></label>
          {parts.map((p, i) => (
            <div key={i} className="flex flex-wrap items-center gap-1.5 max-sm:gap-1" role="group" aria-label={t('Piece {n}', { n: i + 1 })}>
              {i === 0 ? <span className="w-28 max-sm:w-[5.5rem] text-xs text-gray-600 dark:text-gray-300">{t('Made of')}</span> : <select value={p.join} onChange={e => change(i, { join: e.target.value })} aria-label={t('How piece {n} stands', { n: i + 1 })} className={cn(fieldCls, finger, '!w-28 max-sm:!w-[5.5rem]')}>{JOINS.map(([v, l]) => <option key={v} value={v}>{t(l)}</option>)}</select>}
              <input value={p.ref} onChange={e => change(i, { ref: e.target.value.replace(/\s/g, '') })} aria-label={t('Glyph of piece {n}', { n: i + 1 })} placeholder={i ? '' : 'n'} className={cn(fieldCls, finger, '!w-24 max-sm:!w-16')} />
              {[['x', <FlipHorizontal2 size={15} />, 'Mirror it left to right'], ['y', <FlipVertical2 size={15} />, 'Mirror it top to bottom']].map(([k, icon, l]) => <button key={k} type="button" aria-pressed={p[k]} disabled={i > 0 && p.join === '+'} onClick={() => change(i, { [k]: !p[k] })} title={t(l)} aria-label={`${t(l)}: ${t('piece {n}', { n: i + 1 })}`} className={cn(square, 'disabled:opacity-40', p[k] ? 'border-brand-600 bg-brand-600 text-onpress' : 'border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:border-brand-400')}>{icon}</button>)}
              {parts.length > 1 && <button type="button" onClick={() => { setSure(false); setParts(l => l.filter((_, k) => k !== i)); }} aria-label={t('Take piece {n} away', { n: i + 1 })} className={cn(square, 'border-transparent text-gray-500 hover:text-red-600')}><X size={15} /></button>}
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-2">
            {parts.length < 4 && <Button size="sm" variant="ghost" onClick={() => setParts(l => [...l, blank()])} className="max-md:min-h-10 [@media(pointer:coarse)]:min-h-10"><Plus size={13} /> {t('Another piece')}</Button>}
            <label className="flex items-center gap-2 text-xs text-gray-700 dark:text-gray-200 max-md:min-h-10 [@media(pointer:coarse)]:min-h-10"><input type="checkbox" checked={linked} onChange={e => setLinked(e.target.checked)} className="accent-brand-600" />{t('Follow the pieces when they are redrawn')}</label>
          </div>
          {lay?.error && <p role="status" className="text-xs text-amber-700 dark:text-amber-300">{lay.error}</p>}
          {sure && drawn && <p role="alert" className="text-xs text-amber-700 dark:text-amber-300">{t('{n} has a drawing. It is replaced; Undo brings it back.', { n: name })}</p>}
          <Button size="sm" disabled={!name || !lay || !!lay.error} onClick={() => (drawn && !sure ? setSure(true) : make())} className="max-md:min-h-10 [@media(pointer:coarse)]:min-h-10">{sure && drawn ? t('Replace the drawing') : t('Make it')}</Button>
        </div>
        <div className="sm:w-44 shrink-0"><div className="rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 h-36 p-2 text-gray-950 dark:text-gray-50">{seen ? <GlyphThumb contours={seen} advance={lay.width} label={t('How it will look')} className="w-full h-full" /> : <p className="h-full grid place-items-center text-xs text-center text-gray-500 dark:text-gray-400">{t('It is shown here before it is made.')}</p>}</div>{text && <p className="mt-1 text-[11px] text-gray-500 dark:text-gray-400 break-words font-mono">{text}</p>}</div>
      </div>
    </Card>
  );
};

export default MakeFrom;
