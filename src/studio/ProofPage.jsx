// Proofing: the font as it is now, set as a reader meets it. A waterfall of sizes, a paragraph, the
// same text beside another font, and the script's own words to try, with letter and word spacing to
// test a looser or tighter setting without changing the font.

import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { lazyPart } from '../components/lazyPart';
import { Upload, X } from 'lucide-react';
import { cn } from '../utils/utils';
import { isJoinedText } from '../utils/scriptRuns';
import { Button } from '../components/UIComponents';
import { Card } from './pageBits';
import { fieldCls, labelCls } from './styles';
import TypingHelp from './TypingHelp';
import { typedInto } from './typedInto';
import ProofRange from './ProofRange';
import { LOOK_VIEWS, PROOF_VIEWS, WATERFALL, sampleFor, unitsToEm, wordsWith, writerOf } from './proofTexts';

const chip = (on) => cn('h-8 max-md:h-10 [@media(pointer:coarse)]:h-10 px-3 rounded-full border text-xs font-medium whitespace-nowrap', on ? 'border-brand-600 bg-brand-600 text-onpress' : 'border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:border-brand-400');
const PixelPage = lazyPart(() => import('./PixelPage')); const LegibilityPage = lazyPart(() => import('./LegibilityPage'));
const DOWNWARDS = { id: 'down', label: 'Downwards' };
const paper = 'rounded-md border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950 text-gray-950 dark:text-gray-50';

/**
 * @param {string} family  the CSS family the font as it is now is loaded under
 * @param {string} view  the view to start in (tests)
 */
const ProofPage = ({ project, family, view: startView = 'waterfall' }) => {
  const sample = useMemo(() => sampleFor(project), [project]);
  const lacking = useMemo(() => writerOf(project), [project]);
  const [view, setView] = useState(startView);
  const undrawn = useMemo(() => (view === 'legible' ? writerOf(project, { drawn: true }) : null), [project, view]); // (an empty letter looks like no other)
  const inLine = ['waterfall', 'pixels', 'legible'].includes(view); // (these set one line)
  const [line, setLine] = useState(null); const [para, setPara] = useState(null);
  const [size, setSize] = useState(22); const [leading, setLeading] = useState(150);
  const [letter, setLetter] = useState(0); const [word, setWord] = useState(0);
  const [other, setOther] = useState({ name: '', family: '' }); const [pick, setPick] = useState('');
  const file = useRef(null); const face = useRef(null); const field = useRef(null); const caret = useRef(null);
  // a key of the typing help writes where the caret is (at the end when the field was not used yet); the field itself is not entered, or a phone would open its own keyboard
  const type = (ch) => { const el = field.current; if (!el) return; const used = caret.current?.el === el && caret.current.value === el.value; const n = el.value.length; const [from, to] = used ? caret.current.at : [n, n]; const now = typedInto(el.value, from, to, ch); caret.current = { el, value: now.value, at: [now.at, now.at] }; (inLine ? setLine : setPara)(now.value); };
  const keep = { ref: field, onSelect: (e) => { const el = e.currentTarget; caret.current = { el, value: el.value, at: [el.selectionStart, el.selectionEnd] }; } };
  const gone = useRef(false); useEffect(() => { gone.current = false; return () => { gone.current = true; if (face.current) document.fonts.delete(face.current); }; }, []);
  const down = sample.script === 'Mong' ? 'vertical-lr' : ['Hani', 'Hira', 'Kana', 'Hang', 'Bopo'].includes(sample.script) ? 'vertical-rl' : null;
  const text = line ?? sample.line; const body = para ?? sample.paragraph;
  const dir = sample.rtl ? 'rtl' : 'auto';
  const joined = isJoinedText(['paragraph', 'beside', 'down'].includes(view) ? body : text); // (browsers leave such writing unspaced, or tear it)
  const mine = { fontFamily: family ? `"${family}"` : undefined, letterSpacing: letter && !joined ? unitsToEm(letter, project.upm) : undefined, wordSpacing: word ? unitsToEm(word, project.upm) : undefined };
  const theirs = { ...mine, fontFamily: other.family ? `"${other.family.replace(/["\\]/g, '')}", sans-serif` : 'sans-serif' };
  const lacks = lacking(['paragraph', 'beside', 'down'].includes(view) ? body : text);
  const letters = useMemo(() => [...new Set(sample.words.join(''))].filter(c => /\p{L}/u.test(c) && !lacking(c).length).slice(0, 80), [sample, lacking]);
  const places = useMemo(() => wordsWith(sample.words, pick), [sample, pick]);
  const load = async (f) => {
    if (!f) return;
    try { const name = `Proof beside ${Date.now()}`; const made = await new FontFace(name, await f.arrayBuffer()).load(); if (gone.current) return; if (face.current) document.fonts.delete(face.current); document.fonts.add(made); face.current = made; setOther({ name: f.name, family: name }); } catch { setOther({ name: '', family: '', failed: f.name }); }
  };
  const wordButton = (w) => { const no = lacking(w).length > 0; return <button key={w} type="button" onClick={() => { setLine(w); setView('waterfall'); }} title={no ? 'Some of its letters are not in the font yet' : 'Set this word in every size'} className={cn('px-2.5 py-1 max-md:min-h-10 [@media(pointer:coarse)]:min-h-10 rounded-md border text-2xl leading-snug', no ? 'border-dashed border-gray-300 dark:border-gray-700 text-gray-400 dark:text-gray-500' : 'border-gray-200 dark:border-gray-800 text-gray-950 dark:text-gray-50 hover:border-brand-400')} style={{ fontFamily: mine.fontFamily }} dir={dir}>{w}</button>; };
  const help = <TypingHelp key={sample.script} script={sample.script} lacks={lacking} onType={type} />;
  return (
    <Card title="Proof" text="The font as it is now, as a reader meets it. Nothing here changes the font: the spacing sliders only show what looser or tighter setting would look like.">
      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Proof views">{[...PROOF_VIEWS, ...(down ? [DOWNWARDS] : []), ...LOOK_VIEWS].map(v => <button key={v.id} type="button" role="tab" aria-selected={view === v.id} onClick={() => setView(v.id)} className={chip(view === v.id)}>{v.label}</button>)}</div>
      {!['words', 'pixels', 'legible'].includes(view) && (
        <div className="grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
          {view !== 'waterfall' && <ProofRange label="Size" value={size} onChange={setSize} min={8} max={96} suffix=" px" />}
          {view !== 'waterfall' && <ProofRange label="Line height" value={leading} onChange={setLeading} min={90} max={250} suffix="%" />}
          <ProofRange label="Letter spacing" value={letter} onChange={setLetter} min={-100} max={300} />
          <ProofRange label="Word spacing" value={word} onChange={setWord} min={-200} max={600} />
          {joined && <p className="sm:col-span-2 text-[11px] text-gray-500 dark:text-gray-400">Letter spacing is not used here: the letters of this script join, and a gap would tear its words apart.</p>}
        </div>
      )}
      {inLine && <>
        <label className="block"><span className={labelCls}>The line</span><input {...keep} value={text} onChange={e => setLine(e.target.value)} dir={dir} spellCheck={false} aria-label="The line to set" className={cn(fieldCls, 'mt-1 max-md:h-10 [@media(pointer:coarse)]:h-10')} /></label>
        {help}</>}
      {view === 'pixels' && <Suspense fallback={null}><PixelPage project={project} text={text} rtl={sample.rtl} /></Suspense>}
      {view === 'legible' && <Suspense fallback={null}><LegibilityPage script={sample.script} text={text} dir={dir} style={{ fontFamily: mine.fontFamily }} lacking={undrawn} /></Suspense>}
      {view === 'waterfall' && <>
        <div className={cn(paper, 'divide-y divide-gray-200 dark:divide-gray-800 overflow-hidden')} aria-label="Waterfall">
          {WATERFALL.map(px => <div key={px} className="flex items-baseline gap-3 px-3 py-1.5"><span className="w-7 shrink-0 text-[11px] tabular-nums text-gray-500 dark:text-gray-400 font-sans">{px}</span><span className="min-w-0 flex-1 whitespace-nowrap overflow-hidden" dir={dir} style={{ ...mine, fontSize: px, lineHeight: 1.35 }}>{text}</span></div>)}
        </div>
      </>}
      {view === 'paragraph' && <textarea {...keep} value={body} onChange={e => setPara(e.target.value)} dir={dir} spellCheck={false} rows={8} aria-label="The paragraph to set" className={cn(paper, 'block w-full min-h-[16rem] px-4 py-3 resize-y focus:outline-none focus:ring-2 focus:ring-brand-500/30')} style={{ ...mine, fontSize: size, lineHeight: leading / 100 }} />}
      {view === 'down' && down && <>
        <p className="text-xs text-gray-600 dark:text-gray-400">{down === 'vertical-lr' ? 'Lines run downwards, the columns from left to right.' : 'Lines run downwards, the columns from right to left. Forms, Make the vertical forms gives brackets, dashes and small kana their shapes for this.'}</p>
        <textarea {...keep} value={body} onChange={e => setPara(e.target.value)} spellCheck={false} aria-label="The text to set downwards" className={cn(paper, 'block w-full h-[26rem] px-4 py-3 resize-none overflow-auto focus:outline-none focus:ring-2 focus:ring-brand-500')} style={{ ...mine, writingMode: down, fontSize: size, lineHeight: leading / 100 }} />
      </>}
      {view === 'beside' && <>
        <div className="flex flex-wrap items-end gap-2">
          <label className="block flex-1 min-w-[12rem]"><span className={labelCls}>A font on this device, by its name</span><input value={other.family.startsWith('Proof beside') ? '' : other.family} onChange={e => setOther({ name: '', family: e.target.value })} placeholder="Georgia, Noto Sans Bengali…" spellCheck={false} aria-label="The other font, by name" className={cn(fieldCls, 'mt-1 max-md:h-10 [@media(pointer:coarse)]:h-10')} /></label>
          <input ref={file} type="file" accept=".ttf,.otf,.woff,.woff2,font/*" className="hidden" onChange={e => { load(e.target.files?.[0]); e.target.value = ''; }} />
          <Button size="sm" variant="secondary" onClick={() => file.current?.click()} className="max-md:min-h-10 [@media(pointer:coarse)]:min-h-10"><Upload size={14} /> Choose a font file</Button>
          {other.name && <span className="inline-flex items-center gap-1 text-xs text-gray-700 dark:text-gray-200">{other.name}<button type="button" aria-label="Take the other font away" onClick={() => setOther({ name: '', family: '' })} className="p-1 max-md:p-2.5 [@media(pointer:coarse)]:p-2.5 rounded hover:bg-gray-100 dark:hover:bg-gray-800"><X size={13} /></button></span>}
        </div>
        {other.failed && <p role="alert" className="text-xs text-red-700 dark:text-red-400">{other.failed} could not be read as a font.</p>}
        <p className="text-[11px] text-gray-500 dark:text-gray-400">The file stays on this device and is not added to your font.</p>
        <div className="grid gap-3 md:grid-cols-2">
          {[['This font', mine], [other.name || other.family || 'The device’s own font', theirs]].map(([name, style], i) => <figure key={i} className="min-w-0"><figcaption className={cn(labelCls, 'mb-1 truncate')}>{name}</figcaption><p dir={dir} className={cn(paper, 'px-4 py-3 whitespace-pre-wrap break-words')} style={{ ...style, fontSize: size, lineHeight: leading / 100 }}>{body}</p></figure>)}
        </div>
      </>}
      {view === 'words' && <>
        <p className="text-xs text-gray-600 dark:text-gray-400">Words of this script that test a font: tap one to set it in every size. Words with a dashed border need letters that are not drawn yet.</p>
        <div className="flex flex-wrap gap-1.5" aria-label="Words to try">{sample.words.map(wordButton)}</div>
        {letters.length > 0 && <div className="space-y-2">
          <div className={labelCls}>A letter in its places: at the start, inside and at the end of a word</div>
          <div className="flex flex-wrap gap-1" role="group" aria-label="Letter to look at">{letters.map(c => <button key={c} type="button" aria-pressed={pick === c} onClick={() => setPick(pick === c ? '' : c)} className={cn('min-w-8 h-8 max-md:min-w-10 [@media(pointer:coarse)]:min-w-10 max-md:h-10 [@media(pointer:coarse)]:h-10 px-1.5 rounded-md border text-base', pick === c ? 'border-brand-600 bg-brand-600 text-onpress' : 'border-gray-200 dark:border-gray-700 text-gray-900 dark:text-gray-100 hover:border-brand-400')} style={{ fontFamily: mine.fontFamily }}>{c}</button>)}</div>
          {pick && <dl className="grid gap-2 sm:grid-cols-3">{[['At the start', places.start], ['Inside', places.middle], ['At the end', places.end]].map(([name, list]) => <div key={name} className={cn(paper, 'px-3 py-2 min-w-0')}><dt className={cn(labelCls, 'font-sans')}>{name}</dt><dd dir={dir} className="mt-1 text-2xl leading-relaxed break-words" style={{ fontFamily: mine.fontFamily }}>{list.length ? list.slice(0, 8).join(' ') : <span className="block font-sans text-xs leading-normal text-gray-500 dark:text-gray-400">No word here has it there.</span>}</dd></div>)}</dl>}
        </div>}
      </>}
      {['paragraph', 'down'].includes(view) && help}
      {lacks.length > 0 && view !== 'words' && <p className="text-[11px] text-amber-700 dark:text-amber-300">Not in the font, shown in another one: {lacks.slice(0, 16).join(' ')}</p>}
    </Card>
  );
};

export default ProofPage;
