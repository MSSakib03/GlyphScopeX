// The Progress tab: how far the font is, and what to do next. The character sets the font aims
// for (its targets) show as bars; a checklist walks from drawing to download.

import React, { useMemo, useState } from 'react';
import { PenTool, MoveHorizontal, Columns2, Replace, ShieldCheck, Download, Check, ChevronRight, Target, Languages, Search, Images, Combine, Shapes, Bold } from 'lucide-react';
import { cn, plural } from '../utils/utils';
import { sourceOf, setSource } from '../fontlab/engine/source';
import { TARGET_SETS, LANGUAGES, targetProgress, readLanguages, languageName, largerSet } from './glyphSets';
import { hasDrawing, isBlank, needsDrawing } from '../fontlab/engine/drawn';
import { countDrawn, drawnText } from '../fontlab/engine/counts';
import { featureGaps } from '../fontlab/engine/gaps';
import toast from 'react-hot-toast';
import { rulesStepFor } from './scriptTools';
import BeginLetters from './BeginLetters';
import { beginForms, formsText, lettersWithoutForms } from './formsOffer';
import { loadPathOps } from '../fontlab/engine/pathops';
import { scriptName } from '../fontlab/engine/scripts';
import { useT } from '../fontlab/i18n';
import { verticalFrame } from '../fontlab/labUtils';
import { GlyphThumb } from './FontTab';
import Stand from './Stand';
import { nextToDraw, groupTitle, laterNote, unitWord } from './drawingOrder';
import { readingKerning, ALL_PAIRS } from '../fontlab/engine/varLayout';
import { readLayoutSummary } from '../fontlab/engine/layout';
import { missingJamo } from '../fontlab/engine/hangul';
import { isVariable, hasInk } from '../fontlab/engine/project';
import { formsToDraw, undrawnChars } from './exportTools';
import { draftConjuncts } from '../fontlab/engine/conjunctBuilder';
import { Grid3x3 } from 'lucide-react';
import PageWhat from './PageWhat';
import { useWorked } from './useWorked';

const LATER = '[content-visibility:auto] [contain-intrinsic-size:auto_8rem]'; // (laid out when it comes in view: names and letters of many scripts take long)
const NO_LANGUAGES = { supported: [], toDraw: [], near: [] }; // (until they are counted)

const Bar = ({ done, total }) => (
  <div className="h-2 rounded-full bg-gray-100 dark:bg-gray-800 overflow-hidden">
    <div className={cn('h-full rounded-full', done >= total ? 'bg-emerald-500' : 'bg-brand-500')} style={{ width: `${total ? Math.round((done / total) * 100) : 0}%` }} />
  </div>
);

/** Letters in small groups: draw one group, space it, read it, then the next. */
const Groups = ({ project, groups, onGo, apply }) => {
  const frame = useMemo(() => verticalFrame(project), [project]);
  const now = Math.max(0, groups.findIndex(q => q.done < q.glyphs.length));
  const [open, setOpen] = useState(null);
  const shown = open ?? now;
  const several = new Set(groups.map(q => q.script)).size > 1;
  return (
    <section>
      <h2 className="text-sm font-semibold text-gray-900 dark:text-white flex items-center gap-2"><Shapes size={15} /> {unitWord(groups.map(q => q.script)) === 'characters' ? 'Characters, a few at a time' : 'Letters, a few at a time'}</h2>
      <p className="mt-0.5 mb-2 text-xs text-gray-500 dark:text-gray-400">{unitWord(groups.map(q => q.script)) === 'characters' ? 'Characters' : 'Letters'} in a group share their shapes. Draw a group, space it, read it in a line, then go on to the next.</p>
      <ol className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 divide-y divide-gray-100 dark:divide-gray-800">
        {groups.map((q, i) => {
          const full = q.done >= q.glyphs.length; const left = q.glyphs.find(x => !x.drawn);
          const line = q.glyphs.filter(x => x.drawn).map(x => x.ch).join('');
          return (
            <li key={i}>
              <button type="button" onClick={() => setOpen(shown === i ? -1 : i)} aria-expanded={shown === i} className="w-full flex items-center gap-3 px-4 py-2.5 text-left hover:bg-gray-50 dark:hover:bg-gray-800/60">
                <span className={cn('w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-semibold shrink-0', full ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300' : i === now ? 'bg-brand-600 text-white' : 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300')}>{full ? <Check size={13} /> : i + 1}</span>
                <span className="flex-1 min-w-0 truncate text-sm text-gray-800 dark:text-gray-100">{several && <span className="text-gray-500 dark:text-gray-400">{q.shared ? 'Shared by scripts' : scriptName(q.script)} · </span>}{groupTitle(q)}{'\u200C'}{shown !== i && <bdi className="ml-3 text-gray-500 dark:text-gray-400">{q.glyphs.map(x => (/\p{M}/u.test(x.ch) ? `◌${x.ch}` : x.ch)).join(' \u200C')}</bdi> /* (letters that join must not join the title's, nor each other) */}</span>
                <span className="text-xs tabular-nums text-gray-500 dark:text-gray-400">{q.done}/{q.glyphs.length}</span>
              </button>
              {shown === i && (
                <div className="px-4 pb-3 pl-[3.25rem]">
                  <div className="flex flex-wrap gap-1.5">
                    {q.glyphs.map(x => (
                      <button key={x.gid} type="button" onClick={() => onGo('text', x.gid)} title={project.glyphs[x.gid].name} className={cn('w-14 h-14 p-1 rounded-lg border flex items-center justify-center', x.drawn ? 'border-gray-200 dark:border-gray-700 text-gray-900 dark:text-white hover:border-brand-400' : 'border-dashed border-gray-300 dark:border-gray-700 text-gray-300 dark:text-gray-600 hover:border-brand-400 hover:text-brand-500')}>
                        {x.drawn ? <GlyphThumb project={project} gid={x.gid} frame={frame} className="w-full h-full" /> : <span className="text-2xl leading-none"><Stand>{/\p{M}/u.test(x.ch) ? `◌${x.ch}` : x.ch}</Stand></span>}
                      </button>
                    ))}
                  </div>
                  <BeginLetters project={project} apply={apply} chars={q.glyphs.filter(x => !x.drawn).map(x => x.ch)} onOpen={gid => onGo('text', gid)} className="mt-2.5" />
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {left && <button type="button" onClick={() => onGo('text', left.gid)} className="flex items-center gap-1.5 px-3 h-8 [@media(pointer:coarse)]:h-10 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-medium"><PenTool size={13} /> Draw {/\p{M}/u.test(left.ch) ? `◌${left.ch}` : left.ch}</button>}
                    {(() => { const bare = lettersWithoutForms(project, q.glyphs.filter(x => x.drawn).map(x => x.gid)); return bare.length > 0 && <button type="button" onClick={async () => { try { await loadPathOps(); } catch { toast.error('The shape tools could not load.'); return; } let made = 0; apply((p) => { const r = beginForms(p, bare); made = r.made; return r.project; }, 'Began joining forms'); setTimeout(() => toast[made ? 'success' : 'error'](made ? `${plural(made, 'form')} begun. Words join now; open each form and bend it into shape.` : 'Nothing could be begun.', { id: 'forms' }), 0); }} title={`${bare.map(x => x.ch).join(' ')}: ${formsText([...new Set(bare.flatMap(x => x.forms))])}`} className="flex items-center gap-1.5 px-3 h-8 [@media(pointer:coarse)]:h-10 rounded-lg border border-brand-300 dark:border-brand-800 text-brand-800 dark:text-brand-200 hover:bg-brand-50 dark:hover:bg-gray-800 text-xs font-medium"><Shapes size={13} /> Begin the joining forms of <bdi>{bare.slice(0, 6).map(x => x.ch).join(' \u200C')}</bdi></button>; })()}
                    {line && <button type="button" onClick={() => onGo('line', { text: line, mode: 'space', gid: q.glyphs.find(x => x.drawn).gid })} className="flex items-center gap-1.5 px-3 h-8 [@media(pointer:coarse)]:h-10 rounded-lg border border-gray-300 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:border-brand-400 text-xs font-medium"><MoveHorizontal size={13} /> Space them</button>}
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ol>
      {laterNote(groups) && <p data-later-groups className="mt-2 text-xs text-gray-600 dark:text-gray-300">{laterNote(groups)}</p>}
    </section>
  );
};

/** Forms of drawn letters that still have to be drawn: signs of their own (a reph, a ya-phala), empty, or a small copy of the letter. */
const Copies = ({ project, forms, onGo }) => {
  const frame = useMemo(() => verticalFrame(project), [project]);
  return (
    <section>
      <h2 className="text-sm font-semibold text-gray-900 dark:text-white flex items-center gap-2"><Combine size={15} /> Forms still to draw</h2>
      <p className="mt-0.5 mb-2 text-xs text-gray-500 dark:text-gray-400">Each is empty or only a small copy of its letter for now, and most have a shape of their own. They are used in very many words, so draw them soon after their letters.</p>
      <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-white dark:bg-gray-900 p-3 flex flex-wrap gap-2 [content-visibility:auto] [contain-intrinsic-size:auto_20rem]">
        {forms.slice(0, 60).map(f => (
          <button key={f.gid} type="button" onClick={() => onGo('text', f.gid)} title={`Draw ${f.name}`} className="w-24 p-1 rounded-lg border border-dashed border-amber-300 dark:border-amber-700 text-gray-900 dark:text-white hover:border-brand-400">
            {project.glyphs[f.gid].components?.length ? <GlyphThumb project={project} gid={f.gid} frame={frame} className="w-full h-12 opacity-40" /> : <span className="flex h-12 items-center justify-center text-2xl text-gray-300 dark:text-gray-600">{String.fromCodePoint(f.cp)}</span>}<span className="block truncate text-[11px] text-gray-600 dark:text-gray-300">{f.label}</span>
          </button>
        ))}
        {forms.length > 60 && <span className="self-center text-xs text-gray-500 dark:text-gray-400">and {forms.length - 60} more</span>}
      </div>
    </section>
  );
};

/** Conjuncts that are built from their letters and are better drawn: nothing is wrong with the font, it only reads better. */
const Drafts = ({ project, list, onGo }) => {
  const frame = useMemo(() => verticalFrame(project), [project]);
  return (
    <section>
      <h2 className="text-sm font-semibold text-gray-900 dark:text-white flex items-center gap-2"><Combine size={15} /> Conjuncts better drawn by hand</h2>
      <p className="mt-0.5 mb-2 text-xs text-gray-500 dark:text-gray-400">These are drafts: the Studio put them together from their letters, but readers know them by a shape of their own. The font works with them as they are.</p>
      <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-3 flex flex-wrap gap-2 [content-visibility:auto] [contain-intrinsic-size:auto_20rem]">
        {list.slice(0, 60).map(({ gid, text }) => (
          <button key={gid} type="button" onClick={() => onGo('conjunct', text)} title={`Open ${text}`} className="w-20 p-1 rounded-lg border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-white hover:border-brand-400">
            <GlyphThumb project={project} gid={gid} frame={frame} className="w-full h-12" /><span className="block text-[11px] text-gray-600 dark:text-gray-300">{text}</span>
          </button>
        ))}
        {list.length > 60 && <span className="self-center text-xs text-gray-500 dark:text-gray-400">and {list.length - 60} more</span>}
      </div>
    </section>
  );
};

/** Optional steps gone to from here, by project: nothing in the font tells that one is finished with, so "Next" moves past them. */
const visited = new Map();
const visit = (id, step) => visited.set(id, new Set([...(visited.get(id) || []), step]));
const ONCE = new Set(['space', 'kern', 'features', 'styles']);

const ProgressTab = ({ project, apply, doc, issues, groups = [], onGo, onAddChars }) => {
  const tr = useT();
  const src = sourceOf(project);
  const targets = project.design?.targets || null;
  const rows = useMemo(() => targetProgress(project, targets), [project, targets]);
  const live = project.glyphs.filter((g, i) => i > 0 && !isBlank(g, project) && (hasDrawing(project, g) || needsDrawing(g, project)));
  const copies = useMemo(() => formsToDraw(project), [project]);
  const drafts = useMemo(() => draftConjuncts(project), [project]);
  const tally = useMemo(() => countDrawn(project), [project]);
  const empty = undrawnChars(project).length;
  const pairs = Object.keys(src.kerning || {}).length;
  const rules = (project.rules || []).length;
  // what an opened font brought along in its own tables
  const features = useMemo(() => { try { return new Set(readLayoutSummary(project.raw.GSUB).features.map(f => f.tag ?? f)).size; } catch { return 0; } }, [project.raw]); // tables that can't be read count as none
  const [ownPairs = 0, kernsRead] = useWorked(function* () { try { return (yield* readingKerning(project, { limit: ALL_PAIRS })).size; } catch { return 0; } }, [project.raw]); const came = { pairs: ownPairs, features };
  const problems = issues.filter(i => i.severity === 'error').length; const warnings = issues.filter(i => i.severity === 'warning').length;
  const linked = live.filter(g => g.meta?.metrics && Object.values(g.meta.metrics).some(Boolean)).length;

  // letters keep the width every new glyph starts with until someone spaces them
  const letters = live.filter(g => g.unicodes.length && g.advance > 0 && hasInk(project, g));
  const spaced = !!doc.original || linked > 0 || (letters.length > 0 && letters.filter(g => g.advance === Math.round(project.upm * 0.55)).length < letters.length / 2);

  // a Korean font builds its 11,172 syllables from 51 jamo
  const korean = (src.settings?.scripts || []).includes('Hang') || live.some(g => g.unicodes.some(cp => cp >= 0xAC00 && cp <= 0xD7A3));
  const jamo = korean ? missingJamo(project) : null;
  const jamoLeft = jamo ? new Set([...jamo.l, ...jamo.v, ...jamo.t]).size : 0;
  const syllables = korean ? live.filter(g => g.unicodes.some(cp => cp >= 0xAC00 && cp <= 0xD7A3) && (g.contours?.length || g.components?.length)).length : 0;
  const joins = live.filter(g => g.meta?.conjunct);
  const gaps = useMemo(() => featureGaps(project), [project]); const ruleStep = useMemo(() => rulesStepFor(project), [project]);
  const waiting = joins.filter(g => needsDrawing(g, project)).length;
  const steps = [
    ...(empty ? [{ id: 'pictures', icon: Images, title: 'Bring letters drawn on paper', text: 'Photograph them; the Studio finds the ink and traces it into the glyphs.', done: false, action: 'Upload', go: () => onGo('command', 'pictures') }] : []),
    { id: 'draw', icon: PenTool, title: 'Draw the glyphs', text: empty ? `${plural(empty, 'character')} not drawn yet.` : 'Every character has a drawing.', done: !empty, action: 'Draw', go: () => onGo('font', 'empty') },
    ...(copies.length ? [{ id: 'forms', icon: Combine, title: `Draw ${copies.length === 1 ? 'the form' : 'the forms'} that ${copies.length === 1 ? 'is' : 'are'} still a copy`, text: `${copies.slice(0, 4).map(f => f.label).join(', ')}${copies.length > 4 ? '…' : ''}`, done: false, action: 'Draw', go: () => onGo('text', copies[0].gid) }] : []),
    // (the one sign conjuncts are typed with: until it is drawn none of them forms, here or in the file)
    ...gaps.filter(x => x.sign && x.draw.length).map(x => ({ id: `gap-${x.id}`, icon: PenTool, title: `Draw the ${x.why.replace(/^the | is not drawn$/g, '')}`, text: `${x.what} until it is drawn.`, done: false, action: 'Draw', go: () => onGo('text', x.draw[0]) })),
    ...(korean ? [{ id: 'hangul', icon: Grid3x3, title: 'Build the Hangul syllables', text: jamoLeft ? `Draw ${plural(jamoLeft, 'more jamo', 'more jamo')} first; then the Studio makes the syllables from them.` : `${plural(syllables, 'syllable')} in the font. Build them again after changing a jamo.`, done: !jamoLeft && syllables > 0, action: jamoLeft ? 'Draw' : 'Build', go: () => (jamoLeft ? onGo('font', 'empty') : onGo('command', 'build-hangul')) }] : []),
    ...(joins.length ? [{ id: 'conjuncts', icon: Combine, title: 'Build the conjuncts from the letters', text: waiting ? `${plural(waiting, 'conjunct')} waiting for a letter.` : `${plural(joins.length, 'conjunct')} built. They follow when a letter changes.${drafts.length ? ` ${drafts.length.toLocaleString()} ${drafts.length === 1 ? 'is a draft' : 'are drafts'}, better drawn by hand.` : ''}`, done: !waiting, action: 'Build', go: () => onGo('command', 'conjuncts') }] : []),
    { id: 'space', icon: MoveHorizontal, title: 'Space them', text: linked ? `${plural(linked, 'glyph')} ${linked === 1 ? 'follows' : 'follow'} others through spacing links.` : 'Set the side bearings in Metrics mode, or let the Studio space them (Metrics menu).', done: spaced, action: 'Space', go: () => onGo('space') },
    { id: 'kern', icon: Columns2, title: 'Kern the pairs that need it', text: [pairs && `${plural(pairs, 'pair')} kerned.`, came.pairs && `${plural(came.pairs, 'pair')} came with the font.`].filter(Boolean).join(' ') || (kernsRead ? 'No kerning yet.' : 'Counting the pairs…'), done: pairs + came.pairs > 0, action: 'Kerning', go: () => onGo('kerning') },
    { id: 'features', icon: Replace, title: ruleStep.title, text: [rules && `${plural(rules, 'rule')} made here.`, came.features && `${plural(came.features, 'feature')} came with the font.`].filter(Boolean).join(' ') || ruleStep.text, done: rules + came.features > 0, action: 'Features', go: () => onGo('features') },
    { id: 'check', icon: ShieldCheck, title: 'Fix problems', text: problems ? `${plural(problems, 'problem')} to fix.` : `Nothing serious found${warnings ? `; ${plural(warnings, 'warning')}` : ''}.`, done: !problems, action: 'Problems', go: () => onGo('problems') },
    ...(isVariable(project) ? [] : [{ id: 'styles', icon: Bold, title: 'Make Bold, Italic and other weights', text: 'From the letters you drew, in one step.', done: false, action: 'Styles', go: () => onGo('styles') }]),
    { id: 'export', icon: Download, title: 'Download the font', text: 'As TTF, OTF, WOFF2 or a web kit.', done: false, action: 'Export', go: () => onGo('export') },
  ].map(s => (ONCE.has(s.id) ? { ...s, go: () => { visit(doc.id, s.id); s.go(); } } : s));
  // while letters are missing, the next step is one letter, not the whole list
  const letter = empty ? nextToDraw(groups) : null;
  const sign = letter && (/\p{M}/u.test(letter.ch) ? `◌${letter.ch}` : letter.ch);
  const next = letter ? { id: 'letter', icon: PenTool, title: tr('Draw {n}', { n: sign }), text: empty === 1 ? tr('The last one left to draw.') : tr(unitWord(groups.map(q => q.script)) === 'characters' ? '{n} characters and signs left. Those in one group share their shapes, so each makes the next one easier.' : '{n} letters and signs left. Those in one group share their shapes, so each makes the next one easier.', { n: empty.toLocaleString() }), action: tr('Draw {n}', { n: sign }), go: () => onGo('text', letter.gid) } : steps.find(s => !s.done && s.id !== 'pictures' && !visited.get(doc.id)?.has(s.id)) || steps[steps.length - 1];

  const [coverage = NO_LANGUAGES, counted] = useWorked(() => readLanguages(project), [project]);
  const byScript = useMemo(() => {
    const m = new Map();
    coverage.supported.forEach(l => (m.get(l.script) || m.set(l.script, []).get(l.script)).push(l));
    return [...m].sort((a, b) => b[1].length - a[1].length);
  }, [coverage]);
  const [langQuery, setLangQuery] = useState('');
  const langHits = useMemo(() => {
    const q = langQuery.trim().toLowerCase();
    return q ? LANGUAGES.filter(l => l.name.toLowerCase().includes(q) || languageName(l.code, l.code).toLowerCase().includes(q) || l.code.toLowerCase() === q).slice(0, 8) : [];
  }, [langQuery]);

  const aimed = (id) => !!targets?.sets?.includes(id);
  const toggleSet = (id) => apply((p) => {
    const t = p.design?.targets || { sets: [], extra: '' };
    const sets = t.sets.includes(id) ? t.sets.filter(x => x !== id) : [...t.sets, id];
    return setSource(p, { targets: { ...t, sets } });
  }, 'Changed the character sets');

  return (
    <div className="touch-40 h-full overflow-y-auto custom-scrollbar">
      <div className="max-w-4xl mx-auto p-4 sm:p-6 space-y-6">
        <header>
          <h1 className="text-lg font-semibold text-gray-900 dark:text-white">{doc.name}</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400"><span data-count="drawn">{drawnText(tally)}</span>{tally.empty ? ` · ${tally.empty.toLocaleString()} to draw` : ''} · {project.upm} units per em{doc.sourceName ? ` · from ${doc.sourceName}` : ''}</p>
          <PageWhat page="progress" className="-ml-2" />
        </header>

        <section className="rounded-xl border border-brand-200 dark:border-brand-800 bg-brand-50/60 dark:bg-brand-950/40 p-4 flex items-center gap-4">
          <span className="w-10 h-10 rounded-xl bg-brand-600 text-white flex items-center justify-center shrink-0"><next.icon size={20} /></span>
          <div className="flex-1 min-w-0">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-brand-700 dark:text-brand-300">{tr('Next')}</div>
            <div className="text-sm font-semibold text-gray-900 dark:text-white">{tr(next.title)}</div>
            <div className="text-xs text-gray-600 dark:text-gray-300">{tr(next.text)}</div>
          </div>
          <button type="button" onClick={next.go} className="px-3 py-2 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-sm font-medium">{tr(next.action)}</button>
        </section>

        {groups.length > 0 && <Groups project={project} groups={groups} onGo={onGo} apply={apply} />}
        {copies.length > 0 && <Copies project={project} forms={copies} onGo={onGo} />}
        {drafts.length > 0 && <Drafts project={project} list={drafts} onGo={onGo} />}

        <section>
          <h2 className="text-sm font-semibold text-gray-900 dark:text-white mb-2 flex items-center gap-2"><Target size={15} /> Character sets</h2>
          {rows.length ? (
            <div className="space-y-3">
              {rows.map(r => (
                <div key={r.id} className="rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-3">
                  <div className="flex items-center gap-2 mb-1.5">
                    <span className="flex-1 text-sm text-gray-800 dark:text-gray-100">{r.label}</span>
                    <span className="text-xs tabular-nums text-gray-500 dark:text-gray-400">{r.done} / {r.total}</span>
                    {largerSet(r.id) && !aimed(largerSet(r.id).id) && <button type="button" onClick={() => toggleSet(largerSet(r.id).id)} title="Aim for them as well" className="text-xs text-brand-700 dark:text-brand-300 hover:underline">+ {largerSet(r.id).step ? `the next ${largerSet(r.id).more.toLocaleString('en')}` : largerSet(r.id).words}</button>}
                    {r.done >= r.total && <Check size={14} className="text-emerald-600" />}
                  </div>
                  <Bar done={r.done} total={r.total} />
                  {(r.missing.length > 0 || r.empty.length > 0) && (
                    <div className="mt-2 flex flex-wrap gap-2 text-xs">
                      {r.empty.length > 0 && <button type="button" onClick={() => onGo('font', 'empty')} className="text-brand-700 dark:text-brand-300 hover:underline">{plural(r.empty.length, 'glyph')} to draw</button>}
                      {r.missing.length > 0 && <button type="button" onClick={() => onAddChars(r.missing)} className="text-brand-700 dark:text-brand-300 hover:underline">Add the {plural(r.missing.length, 'missing character')}</button>}
                    </div>
                  )}
                </div>
              ))}
            </div>
          ) : <p className="text-sm text-gray-500 dark:text-gray-400">Pick what the font should cover; the Studio then shows what is missing.</p>}
          <div className={cn('mt-3 flex flex-wrap gap-2', LATER)}>
            {TARGET_SETS.map(t => {
              const on = aimed(t.id);
              return <button key={t.id} type="button" onClick={() => toggleSet(t.id)} aria-pressed={on} className={cn('px-2.5 py-1 rounded-full border text-xs', on ? 'bg-brand-600 border-brand-600 text-white' : 'border-gray-300 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:border-brand-400')}>{on ? '✓ ' : '+ '}{t.label}</button>;
            })}
          </div>
        </section>

        <section>
          <h2 className="text-sm font-semibold text-gray-900 dark:text-white mb-2 flex items-center gap-2"><Languages size={15} /> Languages the font writes</h2>
          <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 space-y-3">
            <p className="text-sm text-gray-800 dark:text-gray-100"><span className="text-2xl font-semibold tabular-nums text-brand-700 dark:text-brand-300 mr-1">{counted || coverage !== NO_LANGUAGES ? coverage.supported.length : '…'}</span> of {LANGUAGES.length} languages have every letter they need{coverage.near.length ? `, and ${coverage.near.length} more ${coverage.near.length === 1 ? 'is' : 'are'} a few letters short` : ''}{coverage.toDraw.length ? `. For ${coverage.toDraw.length} more every letter is in the font, some still to draw` : ''}.</p>
            {byScript.map(([sc, langs]) => (
              <div key={sc} className={LATER}>
                <div className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400 mb-1">{scriptName(sc)} · {langs.length}</div>
                <div className="flex flex-wrap gap-1">{langs.slice(0, 60).map(l => <span key={l.code} className="px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-[11px] text-emerald-800 dark:text-emerald-300" title={l.code}>{l.name}</span>)}{langs.length > 60 && <span className="text-[11px] text-gray-500 dark:text-gray-400">+{langs.length - 60}</span>}</div>
              </div>
            ))}
            {coverage.toDraw.length > 0 && (
              <div className={LATER}>
                <div className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400 mb-1">To draw · {coverage.toDraw.length}</div>
                <div className="flex flex-wrap gap-1">{coverage.toDraw.slice(0, 60).map(l => <span key={l.code} className="px-2 py-0.5 rounded-full bg-gray-100 dark:bg-gray-800 text-[11px] text-gray-700 dark:text-gray-300" title={l.code}>{l.name}</span>)}{coverage.toDraw.length > 60 && <span className="text-[11px] text-gray-500 dark:text-gray-400">+{coverage.toDraw.length - 60}</span>}</div>
              </div>
            )}
            {coverage.near.length > 0 && (
              <div className={LATER}>
                <div className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400 mb-1">Nearly there</div>
                <ul className="grid sm:grid-cols-2 gap-1.5">
                  {coverage.near.slice(0, 24).map(l => (
                    <li key={l.code} className="flex items-center gap-2 text-xs rounded-lg border border-gray-100 dark:border-gray-800 px-2 py-1.5">
                      <span className="flex-1 min-w-0 truncate text-gray-800 dark:text-gray-100">{l.name} <span className="text-gray-500 dark:text-gray-400">needs {l.missing.map(cp => String.fromCodePoint(cp)).join(' ')}</span></span>
                      <button type="button" onClick={() => onAddChars(l.missing)} className="shrink-0 text-brand-700 dark:text-brand-300 hover:underline">Add</button>
                    </li>
                  ))}
                </ul>
                {coverage.near.length > 24 && <p className="mt-1.5 text-[11px] text-gray-500 dark:text-gray-400">and {coverage.near.length - 24} more</p>}
              </div>
            )}
            <div className="relative max-w-sm">
              <Search size={13} className="absolute left-2 top-1/2 -translate-y-1/2 text-gray-500 dark:text-gray-400" />
              <input value={langQuery} onChange={(e) => setLangQuery(e.target.value)} placeholder="Aim for another language…" aria-label="Add a language to aim for" className="w-full pl-7 pr-2 py-1.5 rounded-md border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-xs" />
              {langHits.length > 0 && (
                <ul className="absolute z-10 left-0 right-0 mt-1 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-lg py-1">
                  {langHits.map(l => <li key={l.code}><button type="button" disabled={aimed(`lang:${l.code}`)} onClick={() => { toggleSet(`lang:${l.code}`); setLangQuery(''); }} className="w-full px-3 py-1 text-left text-xs hover:bg-brand-50 dark:hover:bg-gray-800 disabled:text-gray-400">{l.name} <span className="text-gray-500 dark:text-gray-400">{scriptName(l.script)}{aimed(`lang:${l.code}`) && ' · chosen already'}</span></button></li>)}
                </ul>
              )}
            </div>
          </div>
        </section>

        <section>
          <h2 className="text-sm font-semibold text-gray-900 dark:text-white mb-2">{tr('Steps')}</h2>
          <ol className={cn('rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 divide-y divide-gray-100 dark:divide-gray-800', LATER)}>
            {steps.map((st, i) => (
              <li key={st.id}>
                <button type="button" onClick={st.go} className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-gray-50 dark:hover:bg-gray-800/60">
                  <span className={cn('w-7 h-7 rounded-full flex items-center justify-center text-xs font-semibold shrink-0', st.done ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300' : 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300')}>{st.done ? <Check size={14} /> : i + 1}</span>
                  <span className="flex-1 min-w-0"><span className="block text-sm font-medium text-gray-900 dark:text-white">{tr(st.title)}</span><span className="block text-xs text-gray-500 dark:text-gray-400">{tr(st.text)}</span></span>
                  <ChevronRight size={16} className="text-gray-500 dark:text-gray-400" />
                </button>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </div>
  );
};

export default ProgressTab;
