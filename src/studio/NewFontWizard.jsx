// A new font in three steps, with a live picture of its proportions and its letters:
// 1. the languages and scripts it writes (any language or script) and what kind of
//    font it is, 2. its name and proportions (worked out from the scripts), 3. its characters,
//    clusters and joining forms, and how to begin.

import React, { useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { ChevronLeft, ChevronRight, Check, Type, PenLine, Shapes, AlignJustify, Megaphone, FolderUp, Search, X, Plus, Globe2, Blocks, AlertTriangle } from 'lucide-react';
import { Button, OpenFontsButton } from '../components/UIComponents';
import { cn, plural } from '../utils/utils';
import { metricsOf } from '../fontlab/engine/newFont';
import { familyName } from '../fontlab/engine/project';
import { SCRIPTS, SCRIPT_BY_ID, metricsForScripts, scriptName, scriptsOfText } from '../fontlab/engine/scripts';
import { TARGET_SETS, LANGUAGES, targetSet, largerSet, languageName } from './glyphSets';
import { startFont, charsFor, scriptsOf, seedsFor } from './startFont';
import { kindOfTypes } from './typeFacts';
import { startFor } from '../fontlab/engine/scriptProfiles';
import { typeBeside, typeById, typeScript, typeScriptOf, typesFor, typesOf } from '../fontlab/engine/fontTypes';
import { penScript, usualPenText } from './brushList';
import QuickStart from './QuickStart';
import NumberField from './NumberField';
import BlockPicker from './BlockPicker';
import { fieldCls, labelCls } from './styles';
import { useT } from '../fontlab/i18n';
import { getPref, setPref } from '../fontlab/labPrefs';
import { useBackCloses } from './trail';
import { useDismiss, useNarrow } from './useDismiss';

const readSvgs = (files) => Promise.all(files.filter(f => /\.svg$/i.test(f.name)).map(async f => ({ name: f.name, text: await f.text() })));

const KINDS = [
  { id: 'text', label: 'Text', icon: Type, text: 'For reading: books, screens, everyday use.' },
  { id: 'display', label: 'Display', icon: Megaphone, text: 'Big type for titles and posters.' },
  { id: 'handwriting', label: 'Handwriting', icon: PenLine, text: 'Your own hand: pencil, or trace scans.' },
  { id: 'mono', label: 'Monospace', icon: AlignJustify, text: 'Every glyph the same width, for code.' },
  { id: 'icons', label: 'Icons', icon: Shapes, text: 'Pictograms in private-use code points.' },
];
// Languages offered first, by number of speakers and of people asking for them
const POPULAR = ['en', 'bn', 'hi', 'ar', 'zh', 'es', 'fr', 'ru', 'pt', 'ur', 'id', 'ja', 'de', 'fa', 'ko', 'tr', 'vi', 'ta', 'te', 'mr', 'th', 'gu', 'pa', 'kn', 'ml', 'ne', 'si', 'my', 'km', 'am', 'he', 'el', 'uk', 'sw', 'ha', 'yo'];
const STEPS = ['Languages and kind', 'Name and proportions', 'Characters and how to begin'];
// what each line may be, so that the ascender stays above the descender
const LIMITS = { ascender: { min: 1 }, capHeight: { min: 0 }, headline: { min: 0 }, xHeight: { min: 0 }, descender: { max: 0 } };
const LINES = [['ascender', 'Ascender'], ['capHeight', 'Capitals'], ['headline', 'Headline'], ['xHeight', 'x-height'], ['descender', 'Descender']];
const RTL = new Set(SCRIPTS.filter(s => s.dir === 'rtl').map(s => s.id));

/** The em box with the font's lines drawn to scale, and a line of each script in a system font. */
const Preview = ({ metrics, upm, samples }) => {
  const k = upm / 1000;
  const top = (metrics.ascender + 120) * k;
  const bottom = (metrics.descender - 60) * k;
  const h = top - bottom;
  const w = h * 1.3;
  const y = (v) => top - v * k;
  const lines = LINES.filter(([key]) => metrics[key]).map(([key, label]) => ({ key, label, v: metrics[key] }));
  const size = (metrics.capHeight || 700) * k * 1.3;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-full" aria-label="The font’s proportions">
      <rect x={0} y={y(metrics.ascender)} width={w} height={(metrics.ascender - metrics.descender) * k} className="fill-brand-500/5" />
      {lines.map(l => (
        <g key={l.key}>
          <line x1={0} x2={w} y1={y(l.v)} y2={y(l.v)} className={l.key === 'headline' ? 'stroke-amber-500' : 'stroke-gray-300 dark:stroke-gray-600'} strokeWidth={h / 260} strokeDasharray={l.key === 'headline' ? undefined : `${h / 80} ${h / 120}`} />
          <text x={w - h / 60} y={y(l.v) - h / 90} textAnchor="end" className="fill-gray-500 dark:fill-gray-400" fontSize={h / 32}>{l.label} {Math.round(l.v * k)}</text>
        </g>
      ))}
      <line x1={0} x2={w} y1={y(0)} y2={y(0)} className="stroke-gray-600 dark:stroke-gray-300" strokeWidth={h / 200} />
      <text x={w - h / 60} y={y(0) - h / 90} textAnchor="end" className="fill-gray-500 dark:fill-gray-400" fontSize={h / 32}>Baseline 0</text>
      {samples.slice(0, 1).map(s => (
        <text key={s.id} x={RTL.has(s.id) ? w - h / 20 : h / 20} y={y(0)} textAnchor="start" direction={RTL.has(s.id) ? 'rtl' : 'ltr'} className="fill-gray-800/85 dark:fill-gray-100/85" fontSize={size} fontFamily="system-ui, sans-serif">{s.text}</text>
      ))}
    </svg>
  );
};

const Chip = ({ label, hint, more = null, onRemove }) => (
  <span className="inline-flex items-center gap-1 pl-2.5 pr-1 py-1 rounded-full bg-brand-50 dark:bg-brand-950/60 border border-brand-200 dark:border-brand-800 text-xs text-brand-800 dark:text-brand-200">
    {label}{hint && <span className="text-brand-500/80 tabular-nums">{hint}</span>}
    {more && <button type="button" onClick={more.onClick} aria-pressed={more.on} title={more.title} className={cn('px-1.5 rounded-full border border-brand-300 dark:border-brand-700 hover:bg-brand-100 dark:hover:bg-brand-900', more.on && 'bg-brand-600 border-brand-600 text-white hover:bg-brand-700')}>{more.label}</button>}
    <button type="button" onClick={onRemove} aria-label={`Remove ${label}`} className="p-0.5 rounded-full hover:bg-brand-100 dark:hover:bg-brand-900"><X size={11} /></button>
  </span>
);

/** The type of each script: what was chosen, else the usual first one for its language, and beside a script that has one the type that goes with it. */
const typesNow = (ids, own, sets) => {
  const keys = [...new Set([...sets.map(id => typeScriptOf(targetSet(id))), ...ids.map(typeScript)])].filter(s => s && !(s === 'Hani' && sets.some(id => /^(lang\+?|step):(ja|ko)\b/.test(id)) && !sets.some(id => /^(lang\+?|step):zh/.test(id)))).filter(s => typesOf(s).length); const lang = (s) => sets.map(id => targetSet(id)).find(x => x?.lang && typeScriptOf(x) === s)?.lang;
  const main = keys.find(s => own[s]) || keys.find(s => s !== 'Latn') || keys[0]; const first = own[main] || (main && typesFor(main, lang(main))[0].id); return Object.fromEntries(keys.map(s => [s, own[s] || (s === main ? first : typeBeside(main, first, s))]));
};
const heightsOf = (all) => Object.fromEntries(Object.entries(all).flatMap(([s, id]) => { const m = typeById(s, id)?.metrics; return m ? [[s, m]] : []; }));

/** The languages of the last font made here, so a second font starts where the first did. */
const LAST_PICKS = 'gsx.studio.languages';
const lastPicks = () => { const list = getPref(LAST_PICKS, null); const ok = Array.isArray(list) ? list.filter(id => targetSet(id)) : []; return ok.length ? ok : ['lang:en']; };

const NewFontWizard = ({ fontList = [], onOpenFonts, openSource, onBack, onCreated, long = false }) => {
  const t = useT();
  const [quick, setQuick] = useState(!long); // the one-screen start; the steps are the long way (`long`: begin there)
  const [start, setStart] = useState(null); // what opens with the font: 'pictures' | 'sheet'
  const [step, setStep] = useState(0);
  useBackCloses(!quick && step > 0, () => setStep(0)); // (in the short form there is no step to go back from)
  useBackCloses(!quick && step > 1, () => setStep(1));
  // the last step has no field to begin in: its heading takes the focus and says where one is
  const heading = useRef(null);
  useEffect(() => { if (step === 2) heading.current?.focus(); }, [step]);
  const [kind, setKind] = useState('text'); const [ownKind, setOwnKind] = useState(false); // chosen by itself in the steps, not with a type
  const [picks, setPicks] = useState(lastPicks);
  const [query, setQuery] = useState(''); const phone = useNarrow(640);
  const [showScripts, setShowScripts] = useState(false);
  const [showBlocks, setShowBlocks] = useState(false);
  const [family, setFamily] = useState('');
  const [style, setStyle] = useState('Regular');
  const [designer, setDesigner] = useState('');
  const [upm, setUpm] = useState(1000);
  const [metrics, setMetrics] = useState(() => metricsForScripts(scriptsOf(picks), heightsOf(typesNow(scriptsOf(picks), {}, picks))));
  const [touched, setTouched] = useState(false);
  const [extra, setExtra] = useState('');
  const [clusters, setClusters] = useState(() => seedsFor(scriptsOf(picks), typesNow(scriptsOf(picks), {}, picks)));
  const [typedClusters, setTypedClusters] = useState(false);
  const [joining, setJoining] = useState(true);
  const [begin, setBegin] = useState('empty'); // empty | copy | svg
  const [baseId, setBaseId] = useState('');
  // the font opened from here to start from is the one that is meant
  const noFont = useRef(!fontList.length);
  useEffect(() => { if (noFont.current && fontList.length && begin === 'copy') setBaseId(id => id || String(fontList[0].id)); noFont.current = !fontList.length; }, [fontList, begin]);
  const [svgs, setSvgs] = useState([]);
  const [iconCount, setIconCount] = useState(24);
  const [busy, setBusy] = useState(false);

  const scripts = useMemo(() => scriptsOf(picks), [picks]);
  // the type of design of each script (fontTypes.js): what was chosen, else the usual first one; beside a script that has one, the type that goes with it
  const [chosenTypes, setChosenTypes] = useState({});
  const types = typesNow(scripts, chosenTypes, picks);
  const chooseType = (s, id) => { const own = { ...chosenTypes, [s]: id }; setChosenTypes(own); const all = typesNow(scripts, own, picks); if (!touched) setMetrics(m => ({ ...metricsForScripts(scripts, heightsOf(all)), lineGap: m.lineGap })); if (!typedClusters) setClusters(seedsFor(scripts, all)); setKind(kindOfTypes(all, s)); setOwnKind(false); };

  const setPickList = (next) => {
    setPicks(next);
    const ids = scriptsOf(next);
    if (!touched) setMetrics(m => ({ ...metricsForScripts(ids, heightsOf(typesNow(ids, chosenTypes, next))), lineGap: m.lineGap }));
    // a list changed by hand stays, with the conjuncts of a script that is new and without those of one that went
    const gone = scripts.filter(id => !ids.includes(id));
    const kept = gone.length ? clusters.split(/\s+/).filter(c => !scriptsOfText(c).some(id => gone.includes(id))).join(' ') : clusters;
    setClusters(typedClusters ? [kept, seedsFor(ids.filter(id => !scripts.includes(id)))].filter(s => s.trim()).join(' ') : seedsFor(ids, typesNow(ids, chosenTypes, next)));
  };
  // in the short form the type says what kind of font it is: with other scripts (or letters after icons) that is another type
  const pickQuick = (next) => { setPickList(next); if (!ownKind || kind === 'icons') setKind(kindOfTypes(typesNow(scriptsOf(next), chosenTypes, next))); };
  const addPick = (id) => { if (!picks.includes(id) && targetSet(id)) setPickList([...picks, id]); setQuery(''); };
  const removePick = (id) => setPickList(picks.filter(x => x !== id));
  // a language's less common letters (Hebrew points, Persian harakat): with them or without
  const moreOf = (id) => {
    const plain = id.replace(/^lang\+:/, 'lang:'); const big = largerSet(plain); if (!big) return null; const on = id === big.id;
    return { on, label: `${on ? '✓ ' : '+ '}${big.more}`, title: big.words || plural(big.more, 'less common letter'), onClick: () => { const to = on ? plain : big.id; setPickList([...new Set(picks.map(x => (x === id ? to : x)))]); } };
  };
  const blockPicks = picks.filter(id => id.startsWith('block:')).map(id => id.slice(6));
  const toggleBlock = (name) => { const id = `block:${name}`; if (picks.includes(id)) removePick(id); else addPick(id); };
  // a set's name; blocks say that they are one
  const pickLabel = (id) => { const s = targetSet(id); if (!s) return id; return s.block ? `${t('Unicode block')}: ${s.block}` : s.label; };
  const editMetric = (key, v) => { setTouched(true); setMetrics(m => ({ ...m, [key]: v })); };

  // Search languages by English name, own name, code or script
  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const langs = LANGUAGES.filter(l => l.name.toLowerCase().includes(q) || l.code.toLowerCase() === q || languageName(l.code, l.code).toLowerCase().includes(q) || scriptName(l.script).toLowerCase().includes(q))
      // the language named first, then those whose name starts so, then the rest (matched by their script)
      .map(l => { const n = l.name.toLowerCase(); return [n === q || l.code === q ? 0 : n.startsWith(q) ? 1 : n.includes(q) ? 2 : 3, l]; })
      .sort((a, b) => a[0] - b[0]).slice(0, 24)
      .map(([rank, l]) => ({ rank, id: `lang:${l.code}`, label: l.name, own: languageName(l.code, l.code), script: scriptName(l.script) }));
    const scr = SCRIPTS.filter(s => s.name.toLowerCase().includes(q) || s.id.toLowerCase() === q).map(s => ({ id: `script:${s.id}`, label: `${s.name}: every character`, own: s.sample.split(' ')[0], script: 'Script' }));
    // a whole script after the languages called by name, before those only written in it
    return [...langs.filter(l => l.rank < 3), ...scr, ...langs.filter(l => l.rank === 3)];
  }, [query]);

  const searchBox = useRef(null); const searchField = useRef(null);
  // Esc puts the focus on a result, which goes with the list: back to the field
  useDismiss(results.length > 0, () => { setQuery(''); if (searchBox.current?.contains(document.activeElement)) searchField.current?.focus(); }, searchBox);
  const chooseSvgs = async (files) => setSvgs(await readSvgs(files));

  const copyFrom = async (id) => {
    let p = null;
    try { p = await openSource(id); } catch (err) { console.error(err); }
    if (!p) { toast.error('Could not read that font, so its proportions were not copied.'); return; }
    const m = metricsOf(p);
    setTouched(true);
    setMetrics(x => ({ ...m, headline: x.headline && (m.headline || x.headline) })); // (a script without a headline has none to set)
    if (p.upm === 1000 || p.upm === 2048) setUpm(p.upm);
    if (!family.trim()) setFamily(`${familyName(p)} New`);
  };

  const typesKey = JSON.stringify(types); const cps = useMemo(() => charsFor({ picks, extra, kind, iconCount, types: JSON.parse(typesKey) }), [picks, extra, kind, iconCount, typesKey]);
  const viramaScripts = scripts.filter(id => SCRIPT_BY_ID[id]?.virama);
  const joiningScripts = scripts.filter(id => SCRIPT_BY_ID[id]?.model === 'arabic' || SCRIPT_BY_ID[id]?.model === 'mongolian');
  const samples = scripts.map(id => ({ id, text: SCRIPT_BY_ID[id]?.sample.split(' ').slice(0, 2).join(' ') || '' }));
  const begins = startFor(scripts, types);
  if (!samples.length) samples.push({ id: 'Latn', text: kind === 'icons' ? '★ ♥' : 'Hamburg' });

  // what must still be chosen before the font can be made
  const lacks = begin === 'copy' && !fontList.length ? 'Open the font to start from first.' : begin === 'copy' && !fontList.some(f => String(f.id) === baseId) ? 'Pick the font to start from first.' : begin === 'svg' && !svgs.length ? 'Choose the SVG files first.' : null;

  const create = async () => {
    if (lacks) { toast.error(lacks); return; }
    setBusy(true);
    try {
      const fam = family.trim() || 'Untitled';
      const sty = style.trim() || 'Regular';
      const src = begin === 'copy' ? await openSource(baseId) : null;
      if (begin === 'copy' && !src) throw new Error('the font to start from could not be read');
      const { project: p, notes, left } = await startFont({ family: fam, style: sty, upm, metrics, picks, extra, kind, iconCount, clusters, joining, designer, src, svgs: begin === 'svg' ? svgs : [], touched, types: kind === 'icons' ? {} : types });
      if (picks.length) setPref(LAST_PICKS, picks);
      await onCreated(p, { name: `${fam} ${sty}`.replace(/ Regular$/, ''), start: start || (quick && begin === 'empty' ? 'draw' : null) });
      toast.success(window.innerWidth < 640 ? `${fam} is ready.` : `${fam} is ready: ${plural(p.glyphs.length, 'glyph')}${notes.length ? `, ${notes.join(', ')}` : ''}.`); // (on a phone it lies over the tools: a word is enough)
      if (left) toast(left, { id: 'svg-left', duration: 12000 });
    } catch (err) { console.error(err); toast.error(`Could not make the font: ${err?.message || err}`); }
    finally { setBusy(false); }
  };

  const pickBtn = (id, label, sub) => {
    const on = picks.includes(id);
    return (
      <button key={id} type="button" onClick={() => (on ? removePick(id) : addPick(id))} aria-pressed={on}
        className={cn('px-2.5 py-1 rounded-full border text-xs transition-colors', on ? 'border-brand-500 bg-brand-600 text-white' : 'border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:border-brand-400')}>
        {label}{sub && <span className={cn('ml-1', on ? 'text-white/70' : 'text-gray-500 dark:text-gray-400')}>{sub}</span>}
      </button>
    );
  };

  if (quick) {
    return (
      <QuickStart types={types} setTypes={chooseType} metrics={metrics} onIcons={() => { setKind('icons'); setPickList([]); setQuick(false); setStep(1); }} family={family} setFamily={setFamily} picks={picks} onPicks={pickQuick} begin={begin} setBegin={setBegin} start={start} setStart={setStart}
        fontList={fontList} onOpenFonts={onOpenFonts} baseId={baseId} setBaseId={setBaseId} svgCount={svgs.length} onSvgs={chooseSvgs} busy={busy} count={cps.length} lacks={lacks}
        onCreate={create} onMore={() => setQuick(false)} onBack={onBack} />
    );
  }

  return (
    <div className="animate-fade-in" data-wizard>
      <div className="flex items-center gap-2 mb-5">
        <button type="button" onClick={() => setQuick(true)} aria-label="Back to the short form" className="p-1.5 rounded-md text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800"><ChevronLeft size={18} /></button>
        <h1 className="text-lg font-semibold text-gray-900 dark:text-white">{t('New font')}</h1>
        <ol className="ml-auto hidden sm:flex items-center gap-1 text-xs">
          {STEPS.map((s, i) => (
            <li key={s} className="flex items-center gap-1">
              <button type="button" onClick={() => setStep(i)} aria-current={i === step ? 'step' : undefined} className={cn('flex items-center gap-1.5 px-2 py-1 rounded-full', i === step ? 'bg-brand-600 text-white' : i < step ? 'text-brand-700 dark:text-brand-300' : 'text-gray-500 dark:text-gray-400')}>
                <span className={cn('w-4 h-4 rounded-full flex items-center justify-center text-[11px]', i === step ? 'bg-white/25' : 'bg-gray-100 dark:bg-gray-800')}>{i < step ? <Check size={10} /> : i + 1}</span>{t(s)}
              </button>
              {i < STEPS.length - 1 && <ChevronRight size={12} className="text-gray-300" />}
            </li>
          ))}
        </ol>
      </div>

      <div className="grid lg:grid-cols-[1fr,22rem] gap-6">
        <div className="min-w-0 space-y-5">
          <h2 ref={heading} tabIndex={-1} className="text-base font-semibold text-gray-900 dark:text-white focus:outline-none sm:sr-only">{step + 1}. {t(STEPS[step])}</h2>
          {step === 0 && (
            <div className="space-y-5">
              <section>
                <span className={labelCls}>{t('Languages the font writes')}</span>
                {/* what is chosen stands above the search: the list of what was found opens downwards and must never lie on these chips, or a press on a chip's × lands on a row of the list */}
                <div className="mt-1.5 flex flex-wrap gap-1.5" data-picked>
                  {picks.map(id => <Chip key={id} label={pickLabel(id)} hint={(targetSet(id)?.cps.length || 0).toLocaleString()} more={moreOf(id)} onRemove={() => removePick(id)} />)}
                  {!picks.length && <span className="text-xs text-gray-500 dark:text-gray-400">{t('No language yet: search below or pick one of the common ones.')}</span>}
                </div>
                <div ref={searchBox} className="relative mt-2">
                  <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-500 dark:text-gray-400" />
                  <input ref={searchField} autoFocus value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && results[0]) addPick(results[0].id); }}
                    placeholder={phone ? t('Search a language or script') : t('Search {l} languages and {s} scripts: Arabic, हिन्दी, Yoruba, Thai…', { l: LANGUAGES.length, s: SCRIPTS.length - 1 })} aria-label="Search languages and scripts" className={cn(fieldCls, 'pl-8 text-sm py-2')} />
                  {results.length > 0 && (
                    <ul className="absolute z-20 left-0 right-0 mt-1 max-h-72 overflow-y-auto custom-scrollbar rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-xl py-1" aria-label="Languages and scripts found">
                      {results.map(r => (
                        <li key={r.id}><button type="button" onClick={() => addPick(r.id)} className="w-full flex items-center gap-3 px-3 py-1.5 text-left text-sm hover:bg-brand-50 dark:hover:bg-gray-800">
                          <span className="flex-1 truncate text-gray-800 dark:text-gray-100">{r.label}{r.own && r.own !== r.label && <span className="ml-2 text-gray-500 dark:text-gray-400">{r.own}</span>}</span>
                          <span className="text-[11px] text-gray-500 dark:text-gray-400">{r.script}</span>
                          {picks.includes(r.id) ? <Check size={14} className="text-brand-600" /> : <Plus size={14} className="text-gray-500 dark:text-gray-400" />}
                        </button></li>
                      ))}
                    </ul>
                  )}
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Common languages">
                  {POPULAR.filter(c => targetSet(`lang:${c}`)).map(c => pickBtn(`lang:${c}`, languageName(c), languageName(c, c) !== languageName(c) ? languageName(c, c) : ''))}
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Latin sets">
                  {TARGET_SETS.map(s => pickBtn(s.id, s.label))}
                </div>
              </section>

              <section>
                <button type="button" onClick={() => setShowScripts(v => !v)} aria-expanded={showScripts} className="flex items-center gap-1.5 text-sm font-medium text-brand-700 dark:text-brand-300"><Globe2 size={15} /> {t(showScripts ? 'Hide the scripts' : 'Or a whole script (every character Unicode has for it)')}</button>
                {showScripts && (
                  <div className="mt-2 grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-2">
                    {SCRIPTS.filter(s => s.id !== 'Zsym').map((s) => {
                      const id = `script:${s.id}`; const on = picks.includes(id);
                      return (
                        <button key={s.id} type="button" onClick={() => (on ? removePick(id) : addPick(id))} aria-pressed={on}
                          className={cn('text-left p-2.5 rounded-lg border transition-colors', on ? 'border-brand-500 ring-2 ring-brand-500/25 bg-brand-50/60 dark:bg-brand-950/40' : 'border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 hover:border-brand-300')}>
                          <span className="block text-lg leading-tight truncate text-gray-900 dark:text-white" dir={s.dir === 'rtl' ? 'rtl' : 'ltr'}>{s.sample.split(' ')[0]}</span>
                          <span className="block text-[11px] text-gray-500 dark:text-gray-400 truncate">{s.name}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>

              <section>
                <button type="button" onClick={() => setShowBlocks(v => !v)} aria-expanded={showBlocks} className="flex items-center gap-1.5 text-sm font-medium text-brand-700 dark:text-brand-300"><Blocks size={15} /> {t(showBlocks ? 'Hide the Unicode blocks' : 'Or Unicode blocks (every character of a block, for any script)')}</button>
                {showBlocks && (
                  <div className="mt-2">
                    <p className="mb-1.5 text-[11px] text-gray-500 dark:text-gray-400">{t('Pick as many blocks as you like; their characters join the font’s character set, and the Font tab shows what is still missing in each.')}{blockPicks.length ? ` ${t('Chosen')}: ${blockPicks.length}.` : ''}</p>
                    <BlockPicker selected={blockPicks} onToggle={toggleBlock} listClassName="max-h-72" />
                  </div>
                )}
              </section>

              <section>
                <span className={labelCls}>{t('Kind of font')}</span>
                <div className="mt-1 grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {KINDS.map(k => (
                    <button key={k.id} type="button" onClick={() => { setKind(k.id); setOwnKind(true); }} aria-pressed={kind === k.id}
                      className={cn('text-left p-2.5 rounded-lg border transition-colors', kind === k.id ? 'border-brand-500 ring-2 ring-brand-500/25 bg-brand-50/60 dark:bg-brand-950/40' : 'border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 hover:border-brand-300')}>
                      <k.icon size={16} className="text-brand-600 dark:text-brand-400" />
                      <span className="block mt-1 text-sm font-medium text-gray-900 dark:text-white">{t(k.label)}</span>
                      <span className="block text-[11px] leading-snug text-gray-500 dark:text-gray-400">{t(k.text)}</span>
                    </button>
                  ))}
                </div>
              </section>
            </div>
          )}
          {step === 1 && (
            <div className="space-y-4">
              <div className="grid sm:grid-cols-3 gap-3">
                <label className="block sm:col-span-2"><span className={labelCls}>{t('Family name')}</span><input autoFocus value={family} onChange={(e) => setFamily(e.target.value)} placeholder="My Font" className={cn(fieldCls, 'mt-0.5 text-sm py-2')} /></label>
                <label className="block"><span className={labelCls}>{t('Style')}</span><input value={style} onChange={(e) => setStyle(e.target.value)} placeholder="Regular" className={cn(fieldCls, 'mt-0.5 text-sm py-2')} /></label>
                <label className="block sm:col-span-2"><span className={labelCls}>{t('Designer (optional)')}</span><input value={designer} onChange={(e) => setDesigner(e.target.value)} className={cn(fieldCls, 'mt-0.5 text-sm py-2')} /></label>
                <label className="block"><span className={labelCls}>{t('Units per em')}</span>
                  <select value={upm} onChange={(e) => setUpm(+e.target.value)} className={cn(fieldCls, 'mt-0.5 text-sm py-2')}><option value={1000}>1000 (usual)</option><option value={2048}>2048 (TrueType habit)</option></select>
                </label>
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2 justify-between"><span className={labelCls}>{t('Proportions, in units of 1000')}</span>
                  <div className="flex items-center gap-2">
                    {touched && <button type="button" onClick={() => { setTouched(false); setMetrics(metricsForScripts(scripts, heightsOf(types))); }} className="text-xs text-brand-700 dark:text-brand-300 hover:underline">{t('Back to the scripts’ proportions')}</button>}
                    {fontList.length > 0 && <select value="" onChange={(e) => e.target.value && copyFrom(e.target.value)} aria-label="Copy proportions from an open font" className={cn(fieldCls, 'w-52')}><option value="">Copy from an open font…</option>{fontList.map(f => <option key={f.id} value={String(f.id)}>{f.name}</option>)}</select>}
                  </div>
                </div>
                <div className="mt-2 grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {LINES.filter(([key]) => key !== 'headline' || metrics.headline).map(([key, label]) => <NumberField key={key} label={label} value={metrics[key]} {...LIMITS[key]} onChange={(v) => editMetric(key, v)} />)}
                  <NumberField label="Line gap" value={metrics.lineGap} min={0} onChange={(v) => editMetric('lineGap', v)} />
                </div>
                <p className="mt-2 text-[11px] text-gray-500 dark:text-gray-400">
                  {t('Worked out from the scripts you chose')}: {scripts.map(scriptName).join(', ') || 'Latin'}.
                  {metrics.headline ? ` ${t('The headline is where the top bar of Devanagari, Bangla and Gurmukhi letters sits; the Studio draws it as a line and snaps to it.')}` : ''}
                </p>
              </div>
            </div>
          )}
          {step === 2 && (
            <div className="space-y-5">
              <div>
                <span className={labelCls}>{t('Characters the font covers')}</span>
                <ul className="mt-2 divide-y divide-gray-100 dark:divide-gray-800 rounded-lg border border-gray-200 dark:border-gray-800">
                  {picks.map(id => (
                    <li key={id} className="flex items-center gap-2 px-3 py-2 text-sm"><span className="flex-1 text-gray-800 dark:text-gray-100">{pickLabel(id)}</span><span className="text-[11px] text-gray-500 dark:text-gray-400 tabular-nums">{(targetSet(id)?.cps.length || 0).toLocaleString()}</span>
                      <button type="button" onClick={() => removePick(id)} aria-label={`Remove ${pickLabel(id)}`} className="p-1 rounded text-gray-500 dark:text-gray-400 hover:text-red-600"><X size={13} /></button></li>
                  ))}
                  {!picks.length && <li className="px-3 py-2 text-xs text-gray-500 dark:text-gray-400">{t('No language chosen.')}</li>}
                </ul>
                {cps.length > 3000 && (
                  <p className="mt-2 flex items-start gap-2 p-2.5 rounded-lg bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-200 text-xs">
                    <AlertTriangle size={14} className="shrink-0 mt-0.5" />
                    <span>{t('{n} characters: a big font takes longer to make, save and download. You can start smaller and add blocks later with Add glyphs.', { n: cps.length.toLocaleString() })}</span>
                  </p>
                )}
                {kind === 'icons' && <div className="mt-3 w-40"><NumberField label="Icons (private use)" value={iconCount} min={1} max={2000} onChange={setIconCount} /></div>}
                <label className="block mt-3"><span className={labelCls}>{t('Other characters (type or paste them)')}</span><input value={extra} onChange={(e) => setExtra(e.target.value)} placeholder="€ ₹ ৳ ₺ …" className={cn(fieldCls, 'mt-0.5 text-sm py-2')} /></label>
              </div>
              {joiningScripts.length > 0 && (
                <label className="flex items-start gap-2 p-3 rounded-lg border border-gray-200 dark:border-gray-800 text-sm">
                  <input type="checkbox" checked={joining} onChange={(e) => setJoining(e.target.checked)} className="mt-0.5 rounded text-brand-600" />
                  <span><span className="font-medium text-gray-900 dark:text-white">{t('Make the joining forms')}</span>
                    <span className="block text-[11px] text-gray-500 dark:text-gray-400">{t('Each letter of')} {joiningScripts.map(scriptName).join(', ')} {t('gets its initial, medial and final forms (copies of the letter, ready to redraw) and the rules that pick them.')}</span></span>
                </label>
              )}
              {viramaScripts.length > 0 && (
                <label className="block"><span className={labelCls}>{t('Conjuncts to start with (each gets a glyph and its rule; test them all later in Features)')}</span>
                  <textarea rows={2} value={clusters} onChange={(e) => { setTypedClusters(true); setClusters(e.target.value); }} placeholder="क्ष त्र ক্ষ ন্ত" className={cn(fieldCls, 'mt-0.5 text-sm')} />
                </label>
              )}
              <div>
                <span className={labelCls}>{t('Begin with')}</span>
                <div className="mt-2 grid sm:grid-cols-3 gap-2">
                  {[['empty', 'Empty glyphs', 'Draw every letter yourself.'], ['copy', 'Shapes from a font', 'The letters and widths of a font you have, without its kerning, rules and other glyphs (check its licence).'], ['svg', 'SVG drawings', 'Files named after their letter: a.svg, ক.svg, uni0628.svg.']].map(([id, title, text]) => (
                    <button key={id} type="button" onClick={() => { setBegin(id); setStart(null); }} disabled={id === 'copy' && !fontList.length && !onOpenFonts} aria-pressed={begin === id}
                      className={cn('text-left p-3 rounded-lg border disabled:opacity-40', begin === id ? 'border-brand-500 bg-brand-50/60 dark:bg-brand-950/40' : 'border-gray-200 dark:border-gray-800 hover:border-brand-300')}>
                      <span className="block text-sm font-medium text-gray-900 dark:text-white">{t(title)}</span><span className="block text-[11px] text-gray-500 dark:text-gray-400">{t(text)}{id === 'copy' && !fontList.length && !onOpenFonts && ` ${t('Open a font first.')}`}</span>
                    </button>
                  ))}
                </div>
                {begin === 'copy' && onOpenFonts && !fontList.length && <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-gray-500 dark:text-gray-400">{t('No font is open yet.')} <OpenFontsButton onFiles={onOpenFonts} label={t('Open fonts')} /></div>}
                {begin === 'copy' && fontList.length > 0 && <select value={baseId} onChange={(e) => setBaseId(e.target.value)} aria-label="Font to copy from" className={cn(fieldCls, 'mt-2 text-sm')}><option value="">Pick an open font…</option>{fontList.map(f => <option key={f.id} value={String(f.id)}>{f.name}</option>)}</select>}
                {begin === 'svg' && (
                  <label className="relative mt-2 inline-flex items-center gap-2 rounded has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-500 text-sm text-brand-700 dark:text-brand-300 cursor-pointer"><FolderUp size={16} /> {svgs.length ? `${plural(svgs.length, 'SVG file')} chosen` : 'Choose SVG files…'}
                    <input type="file" multiple accept=".svg" className="sr-only" onChange={(e) => { const files = [...(e.target.files || [])]; e.target.value = ''; chooseSvgs(files); }} />
                  </label>
                )}
              </div>
            </div>
          )}
        </div>

        <aside className="lg:sticky lg:top-4 self-start rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 space-y-3">
          <div className="aspect-[5/4] rounded-lg bg-gray-50 dark:bg-gray-950 p-2"><Preview metrics={metrics} upm={upm} samples={samples} /></div>
          <div className="space-y-0.5">
            {samples.slice(0, 6).map(s => <div key={s.id} dir={RTL.has(s.id) ? 'rtl' : 'ltr'} className="text-sm text-gray-700 dark:text-gray-200 truncate" title={scriptName(s.id)}>{SCRIPT_BY_ID[s.id]?.sample || s.text}</div>)}
          </div>
          <dl className="text-xs grid grid-cols-[auto,1fr] gap-x-3 gap-y-1">
            <dt className="text-gray-500 dark:text-gray-400">{t('Kind')}</dt><dd className="text-gray-800 dark:text-gray-200">{t(KINDS.find(k => k.id === kind).label)}</dd>
            <dt className="text-gray-500 dark:text-gray-400">{t('Scripts')}</dt><dd className="text-gray-800 dark:text-gray-200">{scripts.map(scriptName).join(', ') || '—'}</dd>
            <dt className="text-gray-500 dark:text-gray-400">{t('Name')}</dt><dd className="text-gray-800 dark:text-gray-200 truncate">{family.trim() || 'Untitled'} {style}</dd>
            <dt className="text-gray-500 dark:text-gray-400">{t('Glyphs')}</dt><dd className="text-gray-800 dark:text-gray-200">{cps.length.toLocaleString()} {t('characters')}{viramaScripts.length && clusters.trim() ? ` + ${clusters.trim().split(/\s+/).length} ${t('conjuncts')}` : ''}{joining && joiningScripts.length ? ` + ${t('joining forms')}` : ''}</dd>
          </dl>
          {kind !== 'icons' && begins.length > 0 && (
            <div className="pt-2 border-t border-gray-100 dark:border-gray-800 space-y-1.5" data-start>
              {begins.slice(0, 3).map(b => (
                <p key={b.id} className="text-[11px] leading-relaxed text-gray-500 dark:text-gray-400" data-start-script={b.id}>
                  <span className="text-gray-800 dark:text-gray-200">{b.name}.</span> {t('Draw first:')} <span className="text-sm text-gray-900 dark:text-white" lang={b.id} dir={RTL.has(b.id) ? 'rtl' : 'ltr'}>{b.first.slice(0, 6).join(' ')}</span>. {t('Lines:')} {b.lines.map(l => l.name).join(', ')}. {t('Usual pen:')} {usualPenText(b.pen)}.{b.id === penScript(scripts) ? ` ${t('The font starts with this pen.')}` : ''}
                </p>
              ))}
            </div>
          )}
        </aside>
      </div>

      <div className="mt-6 pt-4 border-t border-gray-200 dark:border-gray-800 flex items-center gap-2">
        <Button variant="secondary" onClick={() => (step ? setStep(step - 1) : setQuick(true))}><ChevronLeft size={15} /> {t('Back')}</Button>
        <span className="flex-1 text-right text-xs text-gray-500 dark:text-gray-400">{step === 2 && lacks ? t(lacks) : ''}</span>
        {step < 2 ? <Button onClick={() => setStep(step + 1)} disabled={!cps.length}>{t('Next')} <ChevronRight size={15} /></Button>
          : <Button onClick={create} disabled={busy || !cps.length || !!lacks}>{t(busy ? 'Making the font…' : 'Create the font')}</Button>}
      </div>
    </div>
  );
};

export default NewFontWizard;
