// The Whole font view of the Kerning tab: how tight the letters stand, how much room is added between letters and
// between words, as sliders over real words. The line is set in a copy of the font with the change in it (shaped, with its
// kerning), and nothing is changed until it is taken. Below: letters to space again now that more of them are drawn, and
// how evenly dark the letters are.

import React, { useDeferredValue, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { cn, plural } from '../utils/utils';
import { Button } from '../components/UIComponents';
import { useCompiledFont } from '../fontlab/labUtils';
import { fixedWidth } from '../fontlab/engine/newFont';
import { SCRIPT_BY_ID } from '../fontlab/engine/scripts';
import { greyOf } from '../fontlab/engine/optical';
import { findWhites, rhythmInMasters, withRhythm, wordSpace } from '../fontlab/engine/rhythm';
import { useWorked } from './useWorked';
import { staleSides, withProposedSides } from '../fontlab/engine/sidesAfterStroke';
import { sourceOf } from '../fontlab/engine/source';
import { editMaster } from './commands';
import { fieldCls } from './styles';
import { glyphWord } from './glyphWords';
import { sampleFor, writerOf } from './proofTexts';
import { lacksIn } from './wordBank';
import WhiteBubbles from './WhiteBubbles';

const finger = 'max-md:h-10 [@media(pointer:coarse)]:h-10';
const stepCls = `h-8 w-9 ${finger} max-md:w-10 [@media(pointer:coarse)]:w-10 shrink-0 rounded-md border border-gray-200 dark:border-gray-700 text-sm font-medium text-gray-700 dark:text-gray-200 hover:border-brand-400 hover:bg-brand-50 dark:hover:bg-gray-800 disabled:opacity-40`;
/** A slider with a step on each side of it, for a finger that cannot place it to one unit. */
const Slide = ({ label, note, value, was, min, max, step = 1, show, onChange, disabled }) => {
  const go = (d) => onChange(Math.max(min, Math.min(max, value + d)));
  return (
    <div className="min-w-0">
      <div className="flex items-baseline justify-between gap-2 text-xs"><span className="font-medium text-gray-800 dark:text-gray-100">{label}</span><span className={cn('tabular-nums', value === was ? 'text-gray-500 dark:text-gray-400' : 'font-semibold text-brand-700 dark:text-brand-300')}>{show(value)}</span></div>
      <div className="mt-1 flex items-center gap-2">
        <button type="button" aria-label={`${label}: less`} disabled={disabled || value <= min} onClick={() => go(-step)} className={stepCls}>−</button>
        <input type="range" aria-label={label} aria-valuetext={show(value)} min={min} max={max} step={step} value={value} disabled={disabled} onChange={e => onChange(Number(e.target.value))} className={cn('flex-1 min-w-0 accent-brand-600', finger)} />
        <button type="button" aria-label={`${label}: more`} disabled={disabled || value >= max} onClick={() => go(step)} className={stepCls}>+</button>
      </div>
      {note && <p className="mt-0.5 text-[11px] text-gray-500 dark:text-gray-400">{note}</p>}
    </div>
  );
};

/** What a group of letters is called in the list of greys. */
const kindName = (g) => { if (g.kind === 'figure') return 'Figures'; const sc = SCRIPT_BY_ID[g.script]?.name || g.script; return g.kind.endsWith(':capital') ? `${sc}, capitals` : g.kind.endsWith(':small') ? `${sc}, small letters` : sc; };

const Greys = ({ project, onOpenGlyph }) => {
  const [groups, setGroups] = useState(null); const now = groups?.of === project.glyphs ? groups.list : null;
  const measure = () => setGroups({ of: project.glyphs, list: greyOf(project) });
  return (
    <section className="rounded-lg border border-gray-200 dark:border-gray-800 p-3 space-y-2" aria-label="How dark the letters are">
      <div className="flex flex-wrap items-center gap-2"><h3 className="flex-1 min-w-[12rem] text-sm font-semibold text-gray-900 dark:text-white">How dark the letters are</h3>{!now && <Button size="sm" variant="outline" onClick={measure} className="max-md:min-h-10 [@media(pointer:coarse)]:min-h-10">{groups ? 'Measure again' : 'Measure'}</Button>}</div>
      <p className="text-xs text-gray-600 dark:text-gray-400">How much of its room each letter fills with ink. A letter far from the others shows as a dark or a pale spot in a page of text: change its strokes, or the room beside it.</p>
      {now && !now.length && <p className="text-xs text-gray-600 dark:text-gray-400">Draw a few letters first.</p>}
      {now?.map(g => (
        <div key={g.kind}>
          <div className="text-xs text-gray-800 dark:text-gray-100"><span className="font-medium">{kindName(g)}</span> <span className="tabular-nums text-gray-600 dark:text-gray-300">{Math.round(g.usual * 100)}% ink{g !== now[0] && g.by ? `, ${Math.abs(g.by)}% ${g.by > 0 ? 'darker' : 'lighter'} than ${kindName(now[0])}` : ''}</span></div>
          <div className="mt-1 flex items-center gap-px h-20 overflow-x-auto no-scrollbar" role="list">
            {[...g.items].sort((a, b) => b.by - a.by).slice(0, 120).map(x => { const far = Math.abs(x.by) > 22; const word = glyphWord(project, project.glyphs[x.gid]); return (
              <button key={x.gid} type="button" role="listitem" disabled={!onOpenGlyph} onClick={() => onOpenGlyph?.(x.gid)} title={`${word}: ${x.by === 0 ? 'the usual' : `${Math.abs(x.by)}% ${x.by > 0 ? 'darker' : 'lighter'}`}${onOpenGlyph ? '. Click to open it' : ''}`} className="relative shrink-0 w-7 max-md:w-10 [@media(pointer:coarse)]:w-10 h-full flex flex-col items-center justify-end rounded hover:bg-gray-100 dark:hover:bg-gray-800">
                <span className={cn('w-3 rounded-sm', far ? 'bg-amber-500' : 'bg-gray-500 dark:bg-gray-400')} style={{ height: `${Math.max(4, Math.min(52, 26 + x.by * 0.5))}px` }} /><span className={cn('text-[11px] leading-5 whitespace-nowrap', far ? 'font-semibold text-amber-800 dark:text-amber-300' : 'text-gray-700 dark:text-gray-200')}>{word}</span>
              </button>
            ); })}
          </div>
        </div>
      ))}
    </section>
  );
};

const RhythmPage = ({ project, apply, compiled = null, onOpenGlyph = null }) => {
  const upm = project.upm; const unit = upm / 1000; const cell = fixedWidth(project); const space = useMemo(() => wordSpace(project), [project]);
  const [tight, setTight] = useState(100); const [letters, setLetters] = useState(0); const [word, setWord] = useState(null); const [hand, setHand] = useState(true);
  const sample = useMemo(() => sampleFor(project), [project]); const lacking = useMemo(() => writerOf(project), [project]);
  const drawn = useMemo(() => new Set(project.glyphs.flatMap(g => (!g.removed && (g.contours?.length || g.components?.length) ? g.unicodes : []))), [project]);
  const words = useMemo(() => sample.words.map(w => ({ w, ok: !lacksIn(project, w) })).sort((a, b) => b.ok - a.ok).slice(0, 24), [sample, project]);
  const own = useMemo(() => { const good = words.filter(x => x.ok).map(x => x.w); if (good.length > 2) return good.slice(0, 6).join(' '); const l = [...drawn].map(c => String.fromCodePoint(c)).filter(c => /\p{L}/u.test(c)).slice(0, 8); return l.length ? [l.join(''), [...l].reverse().join('')].join(' ') : sample.line; }, [words, drawn, sample]);
  const [text, setText] = useState(null); const line = text ?? own; const [before, setBefore] = useState(false);
  const want = useMemo(() => ({ tight: tight / 100, letters, word: word ?? null, hand }), [tight, letters, word, hand]); const changed = tight !== 100 || letters !== 0 || (word !== null && word !== space);
  const late = useDeferredValue(want);
  const got = useMemo(() => (late.tight === 1 && !late.letters && late.word === null ? null : withRhythm(project, late)), [project, late]);
  const trial = useCompiledFont(got ? got.project : null, 60); const nowFont = useCompiledFont(compiled?.family ? null : project, 60);
  const base = compiled?.family || nowFont.family; const family = before || !got ? base : trial.family || base;
  const reset = () => { setTight(100); setLetters(0); setWord(null); };
  const [said, setSaid] = useState('');
  const many = (sourceOf(project).masters || []).length;
  const take = () => {
    const said = [tight !== 100 && `${tight}% white`, letters && `${letters > 0 ? '+' : '−'}${Math.abs(letters)} between letters`, word !== null && word !== space && `space ${word}`].filter(Boolean).join(', ');
    if (apply(p => rhythmInMasters(p, want, (q, name, fn) => editMaster(q, name, fn).project), `Spacing of the whole font: ${said}`) !== false) { reset(); toast.success(`The whole font is spaced again: ${said}. Undo brings it back.`, { id: 'rhythm' }); }
  };
  const [whites = null] = useWorked(() => (cell ? null : findWhites(project)), [project, cell]); const byHand = whites ? [...whites.values()].filter(w => w.hand).length : 0; const joined = whites ? [...whites.values()].filter(w => w.stayL || w.stayR).length : 0;
  const stale = useMemo(() => staleSides(project), [project]); const lacks = lacking(line);
  const again = () => apply(p => withProposedSides(p, stale.map(x => x.gid)).project, `Side bearings set for ${plural(stale.length, 'letter')}`) /* (a proposal by its label, StudioEditor.jsx SIDES_LABEL: it is measured again when more letters are there) */;
  const px = 'text-4xl sm:text-5xl';
  return (
    <div className="h-full overflow-y-auto custom-scrollbar"><div className="max-w-4xl mx-auto p-4 space-y-4">
      <div>
        <div className="flex items-center gap-2 mb-1"><h2 className="flex-1 text-sm font-semibold text-gray-900 dark:text-white">The whole font at once</h2>
          {changed && <button type="button" onPointerDown={() => setBefore(true)} onPointerUp={() => setBefore(false)} onPointerLeave={() => setBefore(false)} onKeyDown={e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); setBefore(true); } }} onKeyUp={() => setBefore(false)} onBlur={() => setBefore(false)} aria-pressed={before} className="h-8 max-md:h-10 [@media(pointer:coarse)]:h-10 px-3 rounded-full border border-gray-200 dark:border-gray-700 text-xs font-medium text-gray-700 dark:text-gray-200 select-none touch-none">Hold: as it was</button>}
        </div>
        <div dir={sample.rtl ? 'rtl' : 'auto'} aria-label="Words in the font with this spacing" className={cn(px, 'min-h-[4.5rem] px-4 py-3 rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 text-gray-950 dark:text-gray-50 leading-normal break-words')} style={{ fontFamily: family ? `"${family}"` : undefined }}>{line}</div>
        {lacks.length > 0 && <p className="mt-1 text-[11px] text-amber-700 dark:text-amber-300">Not in the font, shown in another one: {lacks.slice(0, 12).join(' ')}</p>}
        <div className="mt-2 flex flex-wrap items-center gap-1.5" role="group" aria-label="Words to look at">
          <input value={line} onChange={e => setText(e.target.value)} dir={sample.rtl ? 'rtl' : 'auto'} spellCheck={false} aria-label="Words to look at" className={cn(fieldCls, '!w-56 max-sm:!w-full', finger)} />
          {text !== null && <button type="button" onClick={() => setText(null)} className={cn('h-8 px-2.5 text-xs font-medium text-brand-700 dark:text-brand-300 hover:underline', finger)}>The first words</button>}
          <span className="contents max-sm:flex max-sm:w-full max-sm:gap-1.5 max-sm:overflow-x-auto no-scrollbar">{words.map(({ w, ok }) => <button key={w} type="button" onClick={() => setText(w)} aria-pressed={line === w} title={ok ? 'Set this word' : 'Some of its letters are not drawn yet'} className={cn('h-8 px-2.5 rounded-full border text-xs whitespace-nowrap', finger, line === w ? 'border-brand-600 bg-brand-600 text-white' : ok ? 'border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:border-brand-400' : 'border-dashed border-gray-300 dark:border-gray-700 text-gray-500 dark:text-gray-400', 'shrink-0 min-w-10')}>{w}</button>)}</span>
        </div>
      </div>
      {cell ? <p className="text-sm text-gray-700 dark:text-gray-200">Every letter of this font has the same width ({cell}), so its rhythm is set by that width and not by these sliders.</p> : (
        <section className="rounded-lg border border-gray-200 dark:border-gray-800 p-3 space-y-3" aria-label="Spacing of the whole font">
          <div className="grid gap-x-6 gap-y-3 md:grid-cols-3">
            <Slide label="White beside the letters" value={tight} was={100} min={60} max={150} show={v => (v === 100 ? 'as it is' : `${v}%`)} onChange={setTight} note="Less is tighter. Round, straight and open sides stay even with each other." />
            <Slide label="Between any two letters" value={letters} was={0} min={-Math.round(100 * unit)} max={Math.round(200 * unit)} step={Math.max(1, Math.round(unit))} show={v => (v ? `${v > 0 ? '+' : '−'}${Math.abs(v)} units` : 'nothing added')} onChange={setLetters} note="The same amount everywhere, half on each side." />
            <Slide label="Between words" value={word ?? space ?? 0} was={space ?? 0} min={Math.round(60 * unit)} max={Math.round(700 * unit)} step={Math.max(1, Math.round(5 * unit))} show={v => (space === null ? 'no space in the font' : `${v} units`)} onChange={v => setWord(v === space ? null : v)} disabled={space === null} note="How wide the space is. A quarter of the em is usual." />
          </div>
          {byHand > 0 && <label className="flex items-center gap-2 max-md:min-h-10 [@media(pointer:coarse)]:min-h-10 text-xs text-gray-700 dark:text-gray-200"><input type="checkbox" checked={!hand} onChange={e => setHand(!e.target.checked)} className="rounded text-brand-600 accent-brand-600" /> Leave the {plural(byHand, 'letter')} whose sides you set yourself</label>}
          {(joined > 0 || many > 0) && <p className="text-[11px] text-gray-500 dark:text-gray-400">{joined > 0 && `${plural(joined, 'letter')} with a side that joins its neighbour or follows another letter: that side stays. `}{many > 0 && 'Every master is changed in the same way.'}</p>}
          <div className="flex flex-wrap gap-2"><Button size="sm" onClick={take} disabled={!changed} className="max-md:min-h-10 [@media(pointer:coarse)]:min-h-10">Space the font like this</Button><Button size="sm" variant="outline" onClick={reset} disabled={!changed} className="max-md:min-h-10 [@media(pointer:coarse)]:min-h-10">Back to as it is</Button></div>
        </section>
      )}
      {stale.length > 0 && (
        <section className="rounded-lg border border-brand-200 dark:border-brand-900 bg-brand-50/60 dark:bg-brand-950/30 p-3 space-y-2" aria-label="Letters to space again">
          <p className="text-sm text-gray-800 dark:text-gray-100">{plural(stale.length, 'letter')} got {stale.length === 1 ? 'its' : 'their'} sides when fewer letters were drawn, and would stand differently now: <span className="font-medium">{stale.slice(0, 16).map(x => glyphWord(project, project.glyphs[x.gid])).join(' ')}{stale.length > 16 && ' …'}</span></p>
          <Button size="sm" onClick={again} className="max-md:min-h-10 [@media(pointer:coarse)]:min-h-10">Space {stale.length === 1 ? 'it' : 'them'} again</Button>
        </section>
      )}
      <section className="rounded-lg border border-gray-200 dark:border-gray-800 p-3 space-y-2" aria-label="The white between the letters of this line">
        <h3 className="text-sm font-semibold text-gray-900 dark:text-white">The white between the letters</h3>
        <p className="text-xs text-gray-600 dark:text-gray-400">Each bubble is the white between two letters of the line above, with how many per cent more or less than usual it holds. Drag one sideways to change it: both letters give half, in every word.</p>
        <WhiteBubbles project={project} apply={apply} line={[...line].slice(0, 24).join('')} onSay={setSaid} />
        {said && <p role="status" className="text-xs text-gray-700 dark:text-gray-200">{said}</p>}
      </section>
      <Greys project={project} onOpenGlyph={onOpenGlyph} />
    </div></div>
  );
};

export default RhythmPage;
