// Other shapes, a page of Design (F15): a second drawing of a letter beside the usual one, in sets with a name that whoever
// uses the font can switch on (stylisticSets.js). The line at the foot is set with the switch as it will be there.

import React, { useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { ArrowLeftRight, PenTool, Plus, Trash2 } from 'lucide-react';
import { cn, plural } from '../utils/utils';
import { Button } from '../components/UIComponents';
import { verticalFrame } from '../fontlab/labUtils';
import { addToSet, dropFromSet, freeSet, nameSet, setsOf, swapShapes } from '../fontlab/engine/stylisticSets';
import { formState } from '../fontlab/engine/conjuncts';
import { Card } from './pageBits';
import { GlyphThumb } from './FontTab';
import { IconBtn } from './ui';
import { sheetLetters } from './toolHelpers';
import { glyphWord } from './glyphWords';
import { fieldCls, labelCls } from './styles';
import { lineFor } from './wordBank';

const finger = 'max-md:min-h-10 [@media(pointer:coarse)]:min-h-10'; const big = 'max-md:w-10 max-md:h-10 [@media(pointer:coarse)]:w-10 [@media(pointer:coarse)]:h-10';

/** Whether the second shape is the first one still: the same outline, and the same parts in the same places. */
const sameDrawing = (a, b) => ['contours', 'components'].every(k => JSON.stringify(a[k] || []) === JSON.stringify(b[k] || []));
const AlternatesPage = ({ project, apply, family, onOpenGlyph }) => {
  const sets = useMemo(() => setsOf(project), [project]); const [tag, setTag] = useState(null); const now = sets.find(s => s.tag === tag) || sets[0] || null; const [typed, setTyped] = useState(''); const [on, setOn] = useState(true); const [text, setText] = useState(null); const [name, setName] = useState({ tag: null, text: '' });
  const frame = useMemo(() => verticalFrame(project), [project]); const free = useMemo(() => freeSet(project), [project]);
  const add = () => {
    const to = now?.tag || free; const { letters } = sheetLetters(project, typed); const gids = [...new Set(letters)].map(c => project.glyphs.findIndex(g => !g.removed && g.unicodes.includes(c.codePointAt(0)))).filter(i => i > 0); if (!gids.length || !to) { toast.error('Type letters the font has.', { id: 'sets' }); return; }
    let res = null; apply((p) => { res = addToSet(p, gids, to); return res.project; }, `Another shape for ${letters.slice(0, 8).join(' ')}`); setTyped(''); setTag(to);
    setTimeout(() => { if (res?.made.length) toast.success(`${plural(res.made.length, 'letter')} with a second shape. It begins as a copy: draw it the other way.`, { id: 'sets' }); else toast('They have one in this set already, or are not drawn yet.', { id: 'sets' }); }, 0);
  };
  const newSet = () => { if (!free) { toast.error('All twenty sets are in use.', { id: 'sets' }); return; } apply(p => nameSet(p, free, ''), 'A new set'); setTag(free); };
  const chars = now ? now.items.map(x => (project.glyphs[x.base].unicodes.length ? String.fromCodePoint(project.glyphs[x.base].unicodes[0]) : '')).filter(Boolean) : []; const usual = chars.slice(0, 3).map(c => lineFor(project, c)).filter(Boolean).join(' ') || chars.join(' '); const line = text ?? usual;
  const shape = (gid, label) => <button type="button" onClick={() => onOpenGlyph(gid)} title={`Draw ${project.glyphs[gid].name}`} className="w-24 rounded-md border border-gray-200 dark:border-gray-700 hover:border-brand-400 p-1 text-center"><GlyphThumb project={project} gid={gid} frame={frame} className="w-full h-16 text-gray-900 dark:text-gray-100" /><span className="block truncate text-[11px] text-gray-600 dark:text-gray-300">{label}</span></button>;
  return (
    <Card title="Other shapes of a letter" text="A second a, a simpler g, an older অ: another drawing of a letter, kept beside the usual one in a set with a name. In Word, InDesign, Figma or CSS the reader switches the set on; until then the usual shapes are used.">
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Sets">
        {sets.map(s => <button key={s.tag} type="button" aria-pressed={s === now} onClick={() => setTag(s.tag)} className={cn('h-8 max-md:h-10 [@media(pointer:coarse)]:h-10 px-3 rounded-full border text-xs font-medium whitespace-nowrap', s === now ? 'border-brand-600 bg-brand-600 text-onpress' : 'border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:border-brand-400')}>{s.name || `Set ${Number(s.tag.slice(2))}`}{s.items.length > 0 && <span className="ml-1.5 opacity-80 tabular-nums">{s.items.length}</span>}</button>)}
        <Button size="sm" variant="outline" onClick={newSet} className={finger}><Plus size={14} /> New set</Button>
      </div>
      {now && <div className="flex flex-wrap items-end gap-2">
        <label className="block flex-1 min-w-[12rem] max-w-sm"><span className={labelCls}>Name of the set, as programs show it</span><input value={name.tag === now.tag ? name.text : now.name} onChange={e => setName({ tag: now.tag, text: e.target.value })} onBlur={() => { if (name.tag === now.tag && name.text !== now.name) apply(p => nameSet(p, now.tag, name.text.trim()), 'Named a set'); setName({ tag: null, text: '' }); }} onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()} placeholder="Single-storey a" className={cn(fieldCls, 'mt-1', finger)} /></label>
        <span className="pb-2 text-xs text-gray-500 dark:text-gray-400">{now.tag}</span>
        {!now.items.length && <Button size="sm" variant="ghost" onClick={() => apply(p => nameSet(p, now.tag, null), 'Took an empty set away')} className={finger}>Take this set away</Button>}
      </div>}
      <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); add(); }}><label className="block w-48"><span className={labelCls}>Letters to give another shape</span><input value={typed} onChange={e => setTyped(e.target.value)} dir="auto" placeholder="a g" className={cn(fieldCls, 'mt-1', finger)} /></label><Button size="sm" type="submit" disabled={!typed.trim() || (!now && !free)} className={finger}><Plus size={14} /> Begin {now ? 'in this set' : 'the first set'}</Button></form>
      {now?.items.length > 0 && <ul className="grid gap-2 sm:grid-cols-2">{now.items.map(({ base, alt }) => { const copy = formState(project, alt) === 'copy' || sameDrawing(project.glyphs[alt], project.glyphs[base]); const word = glyphWord(project, project.glyphs[base]); return (
        <li key={alt} className="flex items-center gap-2 rounded-lg border border-gray-200 dark:border-gray-800 p-2">{shape(base, 'usual')}<ArrowLeftRight size={14} className="text-gray-400 shrink-0" />{shape(alt, copy ? 'still a copy' : 'in the set')}
          <div className="ml-auto flex flex-col gap-1"><IconBtn icon={PenTool} label={`Draw the other ${word}`} onClick={() => onOpenGlyph(alt)} className={big} size={14} /><IconBtn icon={ArrowLeftRight} label={`Make it the usual ${word}: the two change places`} onClick={() => apply(p => swapShapes(p, base, alt), `The two shapes of ${word} changed places`)} className={big} size={14} /><IconBtn icon={Trash2} label={`Take the other ${word} away`} onClick={() => apply(p => dropFromSet(p, now.tag, alt), `Took the other ${word} away`)} className={big} size={14} /></div></li>
      ); })}</ul>}
      {now?.items.length > 0 && <div className="space-y-1.5">
        <label className={cn('flex items-center gap-2 text-xs font-medium text-gray-800 dark:text-gray-100', finger)}><input type="checkbox" role="switch" checked={on} onChange={e => setOn(e.target.checked)} className="rounded text-brand-600 accent-brand-600" /> {now.name || `Set ${Number(now.tag.slice(2))}`} switched {on ? 'on' : 'off'}</label>
        <input value={line} onChange={e => setText(e.target.value)} dir="auto" spellCheck={false} aria-label="Text to try the set in" data-set-line className="w-full px-3 py-2 rounded-md border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 text-5xl leading-relaxed text-gray-950 dark:text-gray-50 focus:outline-none focus:ring-2 focus:ring-brand-500/30" style={{ fontFamily: family ? `"${family}"` : undefined, fontFeatureSettings: on ? `"${now.tag}" 1` : undefined }} />
      </div>}
    </Card>
  );
};

export default AlternatesPage;
