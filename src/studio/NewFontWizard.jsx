// A new font in three steps, with a live picture of the font's proportions:
// 1. what it is for (a template), 2. its name and proportions, 3. its characters and how to begin.

import React, { useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import * as opentype from 'opentype.js';
import { ChevronLeft, ChevronRight, Check, Languages, Type, PenLine, Shapes, AlignJustify, Megaphone, BookOpen, FolderUp } from 'lucide-react';
import { Button } from '../components/UIComponents';
import { cn, plural } from '../utils/utils';
import { createFont, METRIC_PRESETS, metricsOf, copyDrawingsFrom } from '../fontlab/engine/newFont';
import { familyName } from '../fontlab/engine/project';
import { addGlyph, setGlyphProps, setNames } from '../fontlab/engine/edits';
import { setSource, sourceOf } from '../fontlab/engine/source';
import { importSvgSet, planLigatures, makeLigatures, COMMON_BANGLA_CONJUNCTS } from '../fontlab/engine/ligature';
import { TARGET_SETS, targetSet } from './glyphSets';
import NumberField from './NumberField';
import { fieldCls, labelCls } from './styles';
import { useT } from '../fontlab/i18n';

const parseCff = (b) => opentype.parse(b);
const readSvgs = (files) => Promise.all(files.filter(f => /\.svg$/i.test(f.name)).map(async f => ({ name: f.name, text: await f.text() })));

const BN = { ...METRIC_PRESETS.bangla, headline: 600 };
const LA = { ...METRIC_PRESETS.latin, headline: 0 };
const TEMPLATES = [
  { id: 'bangla', label: 'Bangla text', icon: Languages, text: 'Body text in Bangla, with English letters, digits and punctuation.', sets: ['bangla', 'latin-kernel'], metrics: BN, conjuncts: true, sample: 'কখগ অআ' },
  { id: 'latin', label: 'Latin text', icon: Type, text: 'English and Western European languages.', sets: ['latin-core'], metrics: LA, sample: 'Hamburg' },
  { id: 'both', label: 'Bangla + Latin', icon: BookOpen, text: 'One family for both scripts, drawn to work side by side.', sets: ['bangla', 'latin-core'], metrics: BN, conjuncts: true, sample: 'Ag কখ' },
  { id: 'handwriting', label: 'Handwriting', icon: PenLine, text: 'Your own hand: draw with the pencil or trace scanned letters.', sets: ['latin-kernel', 'bangla'], metrics: { ...BN, lineGap: 300 }, sample: 'Hello কলম' },
  { id: 'mono', label: 'Monospace', icon: AlignJustify, text: 'Every glyph the same width, for code and tables.', sets: ['latin-kernel'], metrics: LA, mono: 600, sample: 'f(x)=0' },
  { id: 'display', label: 'Display / headline', icon: Megaphone, text: 'Big type for titles and posters: capitals first.', sets: ['latin-kernel'], metrics: { ...LA, capHeight: 750 }, sample: 'POSTER' },
  { id: 'icons', label: 'Icons', icon: Shapes, text: 'Pictograms in private-use code points, one per glyph.', sets: [], metrics: { ascender: 900, descender: -100, lineGap: 0, xHeight: 500, capHeight: 800, winAscent: 1000, winDescent: 100, headline: 0 }, icons: 24, sample: '★ ♥' },
];

const STEPS = ['What are you making?', 'Name and proportions', 'Characters and how to begin'];
const LINES = [['ascender', 'Ascender'], ['capHeight', 'Capitals'], ['headline', 'Headline (matra)'], ['xHeight', 'x-height'], ['descender', 'Descender']];

/** The em box with the font's lines, drawn to scale, and sample letters in a system font. */
const Preview = ({ metrics, upm, sample, bangla }) => {
  const k = upm / 1000;
  const top = Math.max(metrics.ascender, metrics.winAscent || 0) * k + 60 * k;
  const bottom = Math.min(metrics.descender, -(metrics.winDescent || 0)) * k - 40 * k;
  const h = top - bottom;
  const w = h * 1.25;
  const y = (v) => top - v * k;
  const lines = LINES.filter(([key]) => metrics[key]).map(([key, label]) => ({ key, label, v: metrics[key] }));
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-full" aria-label="The font’s proportions">
      <rect x={0} y={y(metrics.ascender)} width={w} height={(metrics.ascender - metrics.descender) * k} className="fill-brand-500/5" />
      {lines.map(l => (
        <g key={l.key}>
          <line x1={0} x2={w} y1={y(l.v)} y2={y(l.v)} className={l.key === 'headline' ? 'stroke-amber-500' : 'stroke-gray-300 dark:stroke-gray-600'} strokeWidth={h / 260} strokeDasharray={l.key === 'headline' ? undefined : `${h / 80} ${h / 120}`} />
          <text x={w - h / 60} y={y(l.v) - h / 90} textAnchor="end" className="fill-gray-400 dark:fill-gray-500" fontSize={h / 30}>{l.label} {Math.round(l.v * k)}</text>
        </g>
      ))}
      <line x1={0} x2={w} y1={y(0)} y2={y(0)} className="stroke-gray-600 dark:stroke-gray-300" strokeWidth={h / 200} />
      <text x={w - h / 60} y={y(0) - h / 90} textAnchor="end" className="fill-gray-500" fontSize={h / 30}>Baseline 0</text>
      <text x={h / 20} y={y(0)} className="fill-gray-800/80 dark:fill-gray-100/80" fontSize={(bangla ? metrics.headline || metrics.xHeight : metrics.capHeight || metrics.ascender * 0.9) * k * (bangla ? 1.55 : 1.4)} fontFamily={bangla ? '"Noto Sans Bengali", "Vrinda", sans-serif' : 'Georgia, serif'}>{sample}</text>
    </svg>
  );
};

const NewFontWizard = ({ fontList = [], openSource, onBack, onCreated }) => {
  const t = useT();
  const [step, setStep] = useState(0);
  const [tpl, setTpl] = useState(TEMPLATES[0]);
  const [family, setFamily] = useState('');
  const [style, setStyle] = useState('Regular');
  const [designer, setDesigner] = useState('');
  const [upm, setUpm] = useState(1000);
  const [metrics, setMetrics] = useState(TEMPLATES[0].metrics);
  const [sets, setSets] = useState(TEMPLATES[0].sets);
  const [extra, setExtra] = useState('');
  const [conjuncts, setConjuncts] = useState('');
  const [begin, setBegin] = useState('empty'); // empty | copy | svg
  const [baseId, setBaseId] = useState('');
  const [svgs, setSvgs] = useState([]);
  const [iconCount, setIconCount] = useState(24);
  const [busy, setBusy] = useState(false);

  const pickTemplate = (t) => {
    setTpl(t); setMetrics(t.metrics); setSets(t.sets);
    setConjuncts(t.conjuncts ? COMMON_BANGLA_CONJUNCTS.split(/\s+/).slice(0, 40).join(' ') : '');
    if (t.icons) setIconCount(t.icons);
  };
  const copyFrom = async (id) => {
    const p = await openSource(id);
    if (!p) return;
    const m = metricsOf(p);
    setMetrics(x => ({ ...m, headline: x.headline }));
    if (p.upm === 1000 || p.upm === 2048) setUpm(p.upm);
    if (!family.trim()) setFamily(`${familyName(p)} New`);
  };
  const cps = useMemo(() => {
    const out = new Set();
    sets.forEach(id => (targetSet(id)?.cps || []).forEach(cp => out.add(cp)));
    [...extra].forEach(ch => { if (ch.trim()) out.add(ch.codePointAt(0)); });
    if (tpl.icons) for (let i = 0; i < iconCount; i++) out.add(0xE000 + i);
    return [...out];
  }, [sets, extra, tpl, iconCount]);
  const bangla = sets.includes('bangla');

  const create = async () => {
    setBusy(true);
    try {
      const fam = family.trim() || 'Untitled';
      const sty = style.trim() || 'Regular';
      const { headline, ...m } = metrics;
      let p = await createFont({ family: fam, style: sty, upm, metrics: m, cps, opentype, parseCff });
      p = setSource(p, { targets: { sets, extra }, settings: { ...sourceOf(p).settings, ...(headline ? { headline: Math.round(headline * upm / 1000) } : {}) } });
      if (designer.trim()) p = setNames(p, { 9: designer.trim() });
      if (tpl.mono) p = p.glyphs.reduce((acc, g, i) => (g.unicodes.length && !/\p{Mn}/u.test(String.fromCodePoint(g.unicodes[0])) ? setGlyphProps(acc, i, { advance: Math.round(tpl.mono * upm / 1000) }) : acc), p);
      let notes = [];
      if (begin === 'copy' && baseId) {
        const src = await openSource(baseId);
        if (src) { const res = copyDrawingsFrom(p, src); p = res.project; notes.push(`${res.copied.toLocaleString()} drawings copied`); }
      }
      if (begin === 'svg' && svgs.length) { const res = importSvgSet(p, svgs); p = res.project; notes.push(`${plural(res.done, 'drawing')} placed`); }
      if (bangla && conjuncts.trim()) {
        planLigatures(p, conjuncts).flatMap(x => x.missing).forEach(ch => { if (!p.glyphs.some(g => g.unicodes.includes(ch.codePointAt(0)))) p = addGlyph(p, { unicodes: [ch.codePointAt(0)] }); });
        const res = makeLigatures(p, planLigatures(p, conjuncts), { fromParts: begin === 'copy' });
        p = res.project; notes.push(`${plural(res.gids.length, 'conjunct')} with their rules`);
      }
      await onCreated(p, { name: `${fam} ${sty}`.replace(/ Regular$/, '') });
      toast.success(`${fam} is ready: ${plural(p.glyphs.length, 'glyph')}${notes.length ? `, ${notes.join(', ')}` : ''}.`);
    } catch (err) { console.error(err); toast.error(`Could not make the font: ${err?.message || err}`); }
    finally { setBusy(false); }
  };

  return (
    <div className="animate-fade-in">
      <div className="flex items-center gap-2 mb-5">
        <button type="button" onClick={onBack} aria-label="Back to the Studio" className="p-1.5 rounded-md text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800"><ChevronLeft size={18} /></button>
        <h1 className="text-lg font-semibold text-gray-900 dark:text-white">{t('New font')}</h1>
        <ol className="ml-auto hidden sm:flex items-center gap-1 text-xs">
          {STEPS.map((s, i) => (
            <li key={s} className="flex items-center gap-1">
              <button type="button" onClick={() => setStep(i)} className={cn('flex items-center gap-1.5 px-2 py-1 rounded-full', i === step ? 'bg-brand-600 text-white' : i < step ? 'text-brand-700 dark:text-brand-300' : 'text-gray-400')}>
                <span className={cn('w-4 h-4 rounded-full flex items-center justify-center text-[10px]', i === step ? 'bg-white/25' : 'bg-gray-100 dark:bg-gray-800')}>{i < step ? <Check size={10} /> : i + 1}</span>{t(s)}
              </button>
              {i < STEPS.length - 1 && <ChevronRight size={12} className="text-gray-300" />}
            </li>
          ))}
        </ol>
      </div>

      <div className="grid lg:grid-cols-[1fr,22rem] gap-6">
        <div className="min-w-0 space-y-5">
          <h2 className="text-base font-semibold text-gray-900 dark:text-white sm:hidden">{step + 1}. {t(STEPS[step])}</h2>
          {step === 0 && (
            <div className="grid sm:grid-cols-2 gap-3">
              {TEMPLATES.map(x => (
                <button key={x.id} type="button" onClick={() => pickTemplate(x)} aria-pressed={tpl.id === x.id}
                  className={cn('text-left p-4 rounded-xl border transition-colors', tpl.id === x.id ? 'border-brand-500 ring-2 ring-brand-500/25 bg-brand-50/60 dark:bg-brand-950/40' : 'border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 hover:border-brand-300')}>
                  <x.icon size={20} className="text-brand-600 dark:text-brand-400" />
                  <span className="block mt-2 text-sm font-semibold text-gray-900 dark:text-white">{t(x.label)}</span>
                  <span className="block text-xs text-gray-500 dark:text-gray-400">{t(x.text)}</span>
                </button>
              ))}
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
                <div className="flex items-center justify-between"><span className={labelCls}>{t('Proportions, in units of 1000')}</span>
                  {fontList.length > 0 && <select value="" onChange={(e) => e.target.value && copyFrom(e.target.value)} aria-label="Copy proportions from an open font" className={cn(fieldCls, 'w-56')}><option value="">Copy from an open font…</option>{fontList.map(f => <option key={f.id} value={String(f.id)}>{f.name}</option>)}</select>}
                </div>
                <div className="mt-2 grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {LINES.filter(([key]) => key !== 'headline' || bangla).map(([key, label]) => <NumberField key={key} label={label} value={metrics[key]} onChange={(v) => setMetrics(m => ({ ...m, [key]: v }))} />)}
                  <NumberField label="Line gap" value={metrics.lineGap} min={0} onChange={(v) => setMetrics(m => ({ ...m, lineGap: v }))} />
                </div>
                {bangla && <p className="mt-2 text-[11px] text-gray-500">The headline (matra) is where the top bar of Bangla letters sits. The Studio draws it as a line and snaps to it.</p>}
              </div>
            </div>
          )}
          {step === 2 && (
            <div className="space-y-5">
              <div>
                <span className={labelCls}>{t('Characters the font covers')}</span>
                <div className="mt-2 grid sm:grid-cols-2 gap-2">
                  {TARGET_SETS.map(t => {
                    const on = sets.includes(t.id);
                    return (
                      <label key={t.id} className={cn('flex items-center gap-2 p-2.5 rounded-lg border cursor-pointer text-sm', on ? 'border-brand-400 bg-brand-50/60 dark:bg-brand-950/40' : 'border-gray-200 dark:border-gray-800')}>
                        <input type="checkbox" checked={on} onChange={() => setSets(s => (on ? s.filter(x => x !== t.id) : [...s, t.id]))} className="rounded text-brand-600" />
                        <span className="flex-1 text-gray-800 dark:text-gray-100">{t.label}</span><span className="text-[11px] text-gray-400 tabular-nums">{t.cps.length}</span>
                      </label>
                    );
                  })}
                </div>
                {tpl.icons && <div className="mt-3 w-40"><NumberField label="Icons (private use)" value={iconCount} min={1} max={2000} onChange={setIconCount} /></div>}
                <label className="block mt-3"><span className={labelCls}>{t('Other characters (type or paste them)')}</span><input value={extra} onChange={(e) => setExtra(e.target.value)} placeholder="৳ € ₹ …" className={cn(fieldCls, 'mt-0.5 text-sm py-2')} /></label>
              </div>
              {bangla && (
                <label className="block"><span className={labelCls}>Conjuncts to start with (each gets a glyph and its rule; more later in Features)</span>
                  <textarea rows={2} value={conjuncts} onChange={(e) => setConjuncts(e.target.value)} placeholder="ক্ষ জ্ঞ ন্ত স্ত" className={cn(fieldCls, 'mt-0.5 text-sm')} />
                </label>
              )}
              <div>
                <span className={labelCls}>{t('Begin with')}</span>
                <div className="mt-2 grid sm:grid-cols-3 gap-2">
                  {[['empty', 'Empty glyphs', 'Draw every letter yourself.'], ['copy', 'Shapes from a font', 'Change a font you have (check its licence).'], ['svg', 'SVG drawings', 'Files named after their letter: ক.svg, a.svg.']].map(([id, title, text]) => (
                    <button key={id} type="button" onClick={() => setBegin(id)} disabled={id === 'copy' && !fontList.length} aria-pressed={begin === id}
                      className={cn('text-left p-3 rounded-lg border disabled:opacity-40', begin === id ? 'border-brand-500 bg-brand-50/60 dark:bg-brand-950/40' : 'border-gray-200 dark:border-gray-800 hover:border-brand-300')}>
                      <span className="block text-sm font-medium text-gray-900 dark:text-white">{t(title)}</span><span className="block text-[11px] text-gray-500">{t(text)}</span>
                    </button>
                  ))}
                </div>
                {begin === 'copy' && <select value={baseId} onChange={(e) => setBaseId(e.target.value)} aria-label="Font to copy from" className={cn(fieldCls, 'mt-2 text-sm')}><option value="">Pick an open font…</option>{fontList.map(f => <option key={f.id} value={String(f.id)}>{f.name}</option>)}</select>}
                {begin === 'svg' && (
                  <label className="mt-2 flex items-center gap-2 text-sm text-brand-700 dark:text-brand-300 cursor-pointer"><FolderUp size={16} /> {svgs.length ? `${plural(svgs.length, 'SVG file')} chosen` : 'Choose SVG files…'}
                    <input type="file" multiple accept=".svg" hidden onChange={async (e) => setSvgs(await readSvgs([...(e.target.files || [])]))} />
                  </label>
                )}
              </div>
            </div>
          )}
        </div>

        <aside className="lg:sticky lg:top-4 self-start rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 space-y-3">
          <div className="aspect-[5/4] rounded-lg bg-gray-50 dark:bg-gray-950 p-2"><Preview metrics={metrics} upm={upm} sample={tpl.sample} bangla={bangla && /[\u0980-\u09FF]/.test(tpl.sample)} /></div>
          <dl className="text-xs grid grid-cols-[auto,1fr] gap-x-3 gap-y-1">
            <dt className="text-gray-500">{t('Kind')}</dt><dd className="text-gray-800 dark:text-gray-200">{t(tpl.label)}</dd>
            <dt className="text-gray-500">Name</dt><dd className="text-gray-800 dark:text-gray-200 truncate">{family.trim() || 'Untitled'} {style}</dd>
            <dt className="text-gray-500">Glyphs</dt><dd className="text-gray-800 dark:text-gray-200">{cps.length.toLocaleString()} characters{bangla && conjuncts.trim() ? ` + ${conjuncts.trim().split(/\s+/).length} conjuncts` : ''}</dd>
          </dl>
        </aside>
      </div>

      <div className="mt-6 pt-4 border-t border-gray-200 dark:border-gray-800 flex items-center gap-2">
        <Button variant="secondary" onClick={() => (step ? setStep(step - 1) : onBack())}><ChevronLeft size={15} /> {t(step ? 'Back' : 'Cancel')}</Button>
        <div className="flex-1" />
        {step < 2 ? <Button onClick={() => setStep(step + 1)}>{t('Next')} <ChevronRight size={15} /></Button>
          : <Button onClick={create} disabled={busy || !cps.length}>{t(busy ? 'Making the font…' : 'Create the font')}</Button>}
      </div>
    </div>
  );
};

export default NewFontWizard;
