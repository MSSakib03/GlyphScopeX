// Font info, in pages like FontLab's Font Info: names and licence, line spacing, classification
// (PANOSE and the IBM family class), notes, and axes for a variable font.

import React, { lazy, Suspense, useMemo, useState } from 'react';
import { Wand2 } from 'lucide-react';
import { Button } from '../components/UIComponents';
import { cn, plural } from '../utils/utils';
import { setOS2 } from '../fontlab/engine/edits';
import { sourceOf, setSource } from '../fontlab/engine/source';
import { openProject } from '../fontlab/engine/project';
import { parseCff } from './useProjectDoc';
import NumberField from './NumberField';
import { guessPanose } from '../fontlab/engine/panose';
import { useT } from '../fontlab/i18n';
import { SCRIPTS, SCRIPT_BY_ID, scriptOf, mainScriptOf } from '../fontlab/engine/scripts';
import { fieldCls, labelCls } from './styles';
import { palettesOf, setPalettes, addPaletteColor, removePaletteColor, ensurePalette, hasColorGlyphs, keptColorTable, colorMany, splitIntoColorLayers, addShadowLayer, cssColor } from '../fontlab/engine/color';
import toast from 'react-hot-toast';
import PageWhat from './PageWhat';

const TypePage = lazy(() => import('./TypePage'));
const InfoMode = lazy(() => import('../fontlab/InfoMode'));
const MetricsMode = lazy(() => import('../fontlab/MetricsMode'));
const VariableMode = lazy(() => import('../fontlab/VariableMode'));
const MastersPage = lazy(() => import('./MastersPage'));
const MeasurePage = lazy(() => import('./MeasurePage'));
const LineRoom = lazy(() => import('./LineRoom'));

// PANOSE for Latin text (family kind 2): the names of each digit's values, from 2 up (0 any, 1 no fit)
const PANOSE_LATIN = [
  ['Family kind', ['Latin text', 'Latin handwritten', 'Latin decorative', 'Latin symbol']],
  ['Serif style', ['Cove', 'Obtuse cove', 'Square cove', 'Obtuse square cove', 'Square', 'Thin', 'Oval', 'Exaggerated', 'Triangle', 'Normal sans', 'Obtuse sans', 'Perpendicular sans', 'Flared', 'Rounded']],
  ['Weight', ['Very light', 'Light', 'Thin', 'Book', 'Medium', 'Demi', 'Bold', 'Heavy', 'Black', 'Extra black']],
  ['Proportion', ['Old style', 'Modern', 'Even width', 'Extended', 'Condensed', 'Very extended', 'Very condensed', 'Monospaced']],
  ['Contrast', ['None', 'Very low', 'Low', 'Medium low', 'Medium', 'Medium high', 'High', 'Very high']],
  ['Stroke variation', ['No variation', 'Gradual, diagonal', 'Gradual, transitional', 'Gradual, vertical', 'Gradual, horizontal', 'Rapid, vertical', 'Rapid, horizontal', 'Instant, vertical', 'Instant, horizontal']],
  ['Arm style', ['Straight, horizontal', 'Straight, wedge', 'Straight, vertical', 'Straight, single serif', 'Straight, double serif', 'Curved, horizontal', 'Curved, wedge', 'Curved, vertical', 'Curved, single serif', 'Curved, double serif']],
  ['Letterform', ['Normal, contact', 'Normal, weighted', 'Normal, boxed', 'Normal, flattened', 'Normal, rounded', 'Normal, off centre', 'Normal, square', 'Oblique, contact', 'Oblique, weighted', 'Oblique, boxed', 'Oblique, flattened', 'Oblique, rounded', 'Oblique, off centre', 'Oblique, square']],
  ['Midline', ['Standard, trimmed', 'Standard, pointed', 'Standard, serifed', 'High, trimmed', 'High, pointed', 'High, serifed', 'Constant, trimmed', 'Constant, pointed', 'Constant, serifed', 'Low, trimmed', 'Low, pointed', 'Low, serifed']],
  ['x-height', ['Constant, small', 'Constant, standard', 'Constant, large', 'Ducking, small', 'Ducking, standard', 'Ducking, large']],
];
const IBM_CLASSES = [[0, 'No classification'], [1, 'Old style serif'], [2, 'Transitional serif'], [3, 'Modern serif'], [4, 'Clarendon serif'], [5, 'Slab serif'], [7, 'Freeform serif'], [8, 'Sans serif'], [9, 'Ornamental'], [10, 'Script'], [12, 'Symbol']];

const Card = ({ title, text, children, actions }) => (
  <section className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 space-y-3">
    <div className="flex flex-wrap items-start gap-2"><div className="min-w-0 flex-1"><h3 className="text-sm font-semibold text-gray-900 dark:text-white">{title}</h3>{text && <p className="text-xs text-gray-500 dark:text-gray-400">{text}</p>}</div>{actions}</div>
    {children}
  </section>
);


const ClassificationPage = ({ project, apply }) => {
  const pan = project.os2.panose || new Array(10).fill(0);
  const latin = pan[0] === 2 || pan[0] === 0;
  const setDigit = (i, v) => apply(p => { const next = [...(p.os2.panose || new Array(10).fill(0))]; next[i] = v; return setOS2(p, { panose: next }); }, `PANOSE: ${PANOSE_LATIN[i][0]}`);
  const fc = project.os2.sFamilyClass || 0;
  return (
    <div className="space-y-4">
      <Card title="PANOSE" text="Ten numbers that describe how the letters look, so apps can find a similar font when this one is missing. 0 means “any”. Mostly used for Latin fonts."
        actions={<Button size="sm" variant="outline" onClick={() => apply(p => setOS2(p, { panose: guessPanose(p) }), 'PANOSE from the font')}><Wand2 size={14} /> From the font</Button>}>
        <div className="grid sm:grid-cols-2 gap-x-4 gap-y-2">
          {PANOSE_LATIN.map(([label, values], i) => (
            latin || i === 0 ? (
              <label key={label} className="block"><span className={labelCls}>{i + 1}. {label}</span>
                <select value={pan[i] || 0} onChange={(e) => setDigit(i, Number(e.target.value))} className={cn(fieldCls, 'mt-0.5')}>
                  <option value={0}>0 Any</option><option value={1}>1 No fit</option>
                  {values.map((v, j) => <option key={v} value={j + 2}>{j + 2} {v}</option>)}
                  {(pan[i] || 0) > values.length + 1 && <option value={pan[i]}>{pan[i]}</option>}
                </select>
              </label>
            ) : <NumberField key={label} label={`${i + 1}. ${label}`} min={0} max={15} value={pan[i] || 0} onChange={(v) => setDigit(i, v)} />
          ))}
        </div>
        <p className="text-[11px] text-gray-500 dark:text-gray-400 tabular-nums">As numbers: {pan.join(' ')}</p>
      </Card>
      <Card title="Family class" text="An older, coarser classification some apps still read (OS/2 sFamilyClass).">
        <div className="grid sm:grid-cols-2 gap-3">
          <label className="block"><span className={labelCls}>Class</span>
            <select value={fc >> 8} onChange={(e) => apply(p => setOS2(p, { sFamilyClass: Number(e.target.value) << 8 }), 'Changed the family class')} className={cn(fieldCls, 'mt-0.5')}>
              {IBM_CLASSES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
          <NumberField label="Subclass (0–15)" min={0} max={15} value={fc & 0xFF} onChange={(v) => apply(p => setOS2(p, { sFamilyClass: ((p.os2.sFamilyClass || 0) & 0xFF00) | v }), 'Changed the family subclass')} />
        </div>
      </Card>
    </div>
  );
};

/** Text being typed; it goes back to the project's own when that changes (undo). */
const useDraft = (value) => {
  const [text, setText] = useState(value); const [was, setWas] = useState(value);
  if (was !== value) { setWas(value); setText(value); }
  return [text, setText];
};

const NotesPage = ({ project, apply }) => {
  const src = sourceOf(project);
  const [notes, setNotes] = useDraft(src.notes || '');
  const [log, setLog] = useDraft(src.fontlog || '');
  const save = (patch, label) => apply(p => setSource(p, patch), label);
  return (
    <div className="space-y-4">
      <Card title="Design notes" text="For you and the people you work with: decisions, to-dos, sources. Kept in the project, never in the downloaded font.">
        <textarea rows={8} aria-label="Design notes" value={notes} onChange={(e) => setNotes(e.target.value)} onBlur={() => notes !== (src.notes || '') && save({ notes }, 'Changed the notes')} className={cn(fieldCls, 'text-sm')} />
      </Card>
      <Card title="Font log" text="What changed in each version (FONTLOG). Exported with the UFO and the web kit.">
        <textarea rows={8} aria-label="Font log" value={log} onChange={(e) => setLog(e.target.value)} onBlur={() => log !== (src.fontlog || '') && save({ fontlog: log }, 'Changed the font log')} className={cn(fieldCls, 'text-sm')} placeholder={'1.001 – 2027-01-10\n- Added ক্ষ and জ্ঞ\n- Fixed the spacing of digits'} />
      </Card>
    </div>
  );
};

// Level guides from the top down, then the upright ones from left to right
const byPlace = (a, b) => (a.y === undefined) - (b.y === undefined) || (a.y === undefined ? a.x - b.x : b.y - a.y);

// The scripts a font is for and the lines to draw against: they decide the first text, the
// spacing letters, the shaping tests and the guides in the drawing view.
const ScriptsPage = ({ project, apply }) => {
  const src = sourceOf(project);
  const settings = src.settings || {};
  const chosen = (settings.scripts || []).filter(id => SCRIPT_BY_ID[id]);
  const inFont = useMemo(() => {
    const n = new Map();
    project.glyphs.forEach(g => { if (!g.removed && g.unicodes.length) { const id = scriptOf(g.unicodes[0]); if (SCRIPT_BY_ID[id]) n.set(id, (n.get(id) || 0) + 1); } });
    return [...n.entries()].sort((a, b) => b[1] - a[1]);
  }, [project]);
  const [guide, setGuide] = useState({ y: '', label: '' });
  const save = (patch, label) => apply(p => setSource(p, { settings: { ...(sourceOf(p).settings || {}), ...patch } }), label);
  const setScripts = (ids) => save({ scripts: ids }, 'Changed the font’s scripts');
  const guides = settings.guides || [];
  return (
    <div className="space-y-4">
      <Card title="Scripts" text="What the font is for. The first one that isn’t Latin is the main script: it sets the first text, the letters spacing is measured against, and the shaping tests.">
        <div className="flex flex-wrap gap-1.5">
          {chosen.map((id, i) => (
            <span key={id} className={cn('inline-flex items-center gap-1 pl-2.5 pr-1 py-0.5 rounded-full border text-xs', id === mainScriptOf(project) ? 'border-brand-400 bg-brand-50 dark:bg-brand-950/50 text-brand-800 dark:text-brand-200' : 'border-gray-300 dark:border-gray-700 text-gray-700 dark:text-gray-200')}>
              {SCRIPT_BY_ID[id].name}
              {i > 0 && <button type="button" onClick={() => setScripts([id, ...chosen.filter(x => x !== id)])} className="px-1 text-[11px] text-gray-500 dark:text-gray-400 hover:text-brand-700" aria-label={`Make ${SCRIPT_BY_ID[id].name} the first script`} title="Make it the first">↑</button>}
              <button type="button" onClick={() => setScripts(chosen.filter(x => x !== id))} aria-label={`Remove ${SCRIPT_BY_ID[id].name}`} className="px-1 text-gray-500 dark:text-gray-400 hover:text-red-600">×</button>
            </span>
          ))}
          <select value="" onChange={(e) => e.target.value && setScripts([...chosen, e.target.value])} aria-label="Add a script" className={cn(fieldCls, 'w-auto text-xs py-0.5')}>
            <option value="">+ Add a script</option>
            {SCRIPTS.filter(sc => !chosen.includes(sc.id)).map(sc => <option key={sc.id} value={sc.id}>{sc.name}</option>)}
          </select>
        </div>
        {inFont.length > 0 && <p className="text-xs text-gray-500 dark:text-gray-400">In the font: {inFont.map(([id, n]) => `${SCRIPT_BY_ID[id].name} ${n}`).join(' · ')}{inFont.some(([id]) => !chosen.includes(id)) && <> · <button type="button" className="text-brand-700 dark:text-brand-300 hover:underline" onClick={() => setScripts([...chosen, ...inFont.map(([id]) => id).filter(id => !chosen.includes(id) && id !== 'Zsym')])}>add them all</button></>}</p>}
      </Card>
      <Card title="Guides" text="Lines in the drawing view that points snap to. The headline is the top bar of Devanagari, Bangla and Gurmukhi letters; East Asian fonts get the em box on their own.">
        <div className="flex items-end gap-2">
          <NumberField label="Headline" value={settings.headline} onChange={(v) => save({ headline: v }, 'Changed the headline')} className="w-28" />
          {settings.headline !== undefined && <button type="button" onClick={() => save({ headline: undefined }, 'Removed the headline')} aria-label="Remove the headline" className="pb-1.5 text-xs text-gray-500 dark:text-gray-400 hover:text-red-600">Remove</button>}
        </div>
        {guides.length > 0 && (
          <ul className="space-y-1">
            {guides.map((gd, i) => (
              <li key={i} className="flex items-center gap-2 text-xs"><span className="w-24 truncate text-gray-700 dark:text-gray-200">{gd.label || 'Guide'}</span><span className="tabular-nums text-gray-500 dark:text-gray-400">{gd.y === undefined ? `x ${gd.x}` : `y ${gd.y}`}</span>
                <button type="button" aria-pressed={!!gd.locked} title="A locked guide is not taken hold of on the canvas" onClick={() => save({ guides: guides.map((x, k) => (k === i ? { ...x, locked: !x.locked } : x)) }, gd.locked ? 'Unlocked a guide' : 'Locked a guide')} className="ml-auto text-gray-500 dark:text-gray-400 hover:text-brand-700">{gd.locked ? 'Unlock' : 'Lock'}</button>
                <button type="button" onClick={() => save({ guides: guides.filter((_, k) => k !== i) }, 'Removed a guide')} className="text-gray-500 dark:text-gray-400 hover:text-red-600">Remove</button></li>
            ))}
          </ul>
        )}
        <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); const y = Number(guide.y); if (guide.y === '' || !Number.isFinite(y)) return; save({ guides: [...guides, { y: Math.round(y), label: guide.label.trim() || 'Guide' }].sort(byPlace) }, 'Added a guide'); setGuide({ y: '', label: '' }); }}>
          <label><span className={labelCls}>Height</span><input type="number" value={guide.y} onChange={(e) => setGuide(g => ({ ...g, y: e.target.value }))} className={cn(fieldCls, 'w-24 mt-0.5')} /></label>
          <label><span className={labelCls}>Name</span><input value={guide.label} onChange={(e) => setGuide(g => ({ ...g, label: e.target.value }))} placeholder="Overshoot, tooth, accent top…" className={cn(fieldCls, 'w-56 mt-0.5')} /></label>
          <Button size="sm" type="submit" disabled={guide.y === ''}>Add a guide</Button>
        </form>
      </Card>
    </div>
  );
};

/** The palettes of a colour font (CPAL): every palette has the same number of colours; apps can switch palettes. */
const ColorsPage = ({ project, apply, family }) => {
  const pals = palettesOf(project);
  const colored = project.glyphs.filter(g => !g.removed && g.meta?.colorLayers?.length).length;
  const kept = keptColorTable(project);
  const [sample, setSample] = useState('');
  const setColor = (pi, ci, rgb, alpha) => apply(p => setPalettes(p, palettesOf(p).map((pl, i) => (i !== pi ? pl : pl.map((c, j) => (j !== ci ? c : `${(rgb || c.slice(0, 7)).toUpperCase()}${alpha !== undefined ? Math.round(alpha * 255).toString(16).padStart(2, '0').toUpperCase() : c.slice(7, 9)}`))))), `Changed colour ${ci + 1} of palette ${pi + 1}`, { merge: true });
  const all = (make, label) => {
    let n = 0; let left = 0;
    apply((p) => { const r = colorMany(p, p.glyphs.map((_, i) => i), make); n = r.count; left = r.left; return r.project; }, label);
    setTimeout(() => (n ? toast.success(`${plural(n, 'glyph')} ${n === 1 ? 'is' : 'are'} in colour now.${left ? ` ${left.toLocaleString()} ${left === 1 ? 'was' : 'were'} left: in colour already, or a layer of another glyph.` : ''}`) : toast('Every drawn glyph is in colour already.')), 0);
  };
  const text = sample || project.glyphs.filter(g => g.meta?.colorLayers?.length && g.unicodes[0] !== undefined).slice(0, 24).map(g => String.fromCodePoint(g.unicodes[0])).join('') || 'Colour';
  return (
    <div className="space-y-4">
      {kept !== null && kept !== 0 && <p className="rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-800 p-3 text-xs text-amber-800 dark:text-amber-200">This font came with colour version {kept} (gradients and blends). It is kept in the font as it was. Layers you make here replace it with flat colours.</p>}
      <Card title="Colour glyphs" text="A colour glyph is a stack of layers, each filled with a palette colour. Pick a glyph and use the Colour panel of the inspector, or start every glyph at once." actions={<span className="text-xs text-gray-500 dark:text-gray-400 tabular-nums">{colored} in colour</span>}>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => all(splitIntoColorLayers, 'Every shape in a colour')}>Each shape in a colour, every glyph</Button>
          <Button size="sm" variant="outline" onClick={() => all((p, gid) => addShadowLayer(p, gid, { dx: Math.round(p.upm * 0.04), dy: -Math.round(p.upm * 0.04) }), 'A shadow for every glyph')}>A shadow for every glyph</Button>
        </div>
        {(colored > 0 || hasColorGlyphs(project)) && family && (
          <div className="space-y-2">
            <input value={sample} onChange={(e) => setSample(e.target.value)} placeholder="Type to try the colours" aria-label="Sample text" dir="auto" className={fieldCls} />
            {pals.map((_, i) => (
              <div key={i} className="flex items-center gap-3">
                <span className="w-16 text-[11px] text-gray-500 dark:text-gray-400 shrink-0">Palette {i + 1}</span>
                <div className="text-4xl leading-tight text-gray-900 dark:text-gray-100 truncate" style={{ fontFamily: `"${family}"`, fontPalette: i ? `--gsx-palette-${i}` : 'normal' }}>{text}</div>
              </div>
            ))}
            <style>{pals.map((_, i) => (i ? `@font-palette-values --gsx-palette-${i} { font-family: "${family}"; base-palette: ${i}; }` : '')).join('\n')}</style>
          </div>
        )}
      </Card>
      <Card title="Palettes" text="Colours the layers use, by number. A second palette (a dark mode, say) has the same colours in other shades; apps and CSS (font-palette) can switch to it."
        actions={<div className="flex gap-1.5">
          {!pals.length && <Button size="sm" onClick={() => apply(p => ensurePalette(p), 'Made a palette')}>Make a palette</Button>}
          {pals.length > 0 && <Button size="sm" variant="outline" onClick={() => apply(p => addPaletteColor(p, '#888888').project, 'Added a colour')}>+ Colour</Button>}
          {pals.length > 0 && <Button size="sm" variant="outline" onClick={() => apply(p => setPalettes(p, [...palettesOf(p), [...palettesOf(p)[0]]]), 'Added a palette')}>+ Palette</Button>}
        </div>}>
        {!pals.length && <p className="text-xs text-gray-500 dark:text-gray-400">No palette yet. One is made with six colours when you add the first colour layer.</p>}
        {pals.map((pl, pi) => (
          <div key={pi} className="space-y-1">
            <div className="flex items-center gap-2 text-xs"><span className="font-medium text-gray-700 dark:text-gray-200">Palette {pi + 1}</span>{pi === 0 && <span className="text-gray-500 dark:text-gray-400">used by default</span>}
              {pi > 0 && <button type="button" onClick={() => apply(p => setPalettes(p, palettesOf(p).filter((_, i) => i !== pi)), 'Removed a palette')} className="ml-auto text-gray-500 dark:text-gray-400 hover:text-red-600">Remove</button>}</div>
            <div className="flex flex-wrap gap-2">
              {pl.map((c, ci) => (
                <div key={ci} className="flex items-center gap-1 rounded-lg border border-gray-200 dark:border-gray-700 p-1">
                  <span className="text-[11px] text-gray-500 dark:text-gray-400 w-3 text-right tabular-nums">{ci + 1}</span>
                  <input type="color" value={c.slice(0, 7).toLowerCase()} onChange={(e) => setColor(pi, ci, e.target.value)} aria-label={`Palette ${pi + 1}, colour ${ci + 1}`} className="w-7 h-7 p-0 border-0 bg-transparent cursor-pointer" />
                  <NumberField min={0} max={100} value={Math.round(parseInt(c.slice(7, 9), 16) / 2.55)} onChange={(v) => setColor(pi, ci, null, v / 100)} ariaLabel={`Opacity of colour ${ci + 1}`} title="Opacity %" className="w-14" />
                  <span className="w-4 h-4 rounded" style={{ background: cssColor(c) }} />
                  {pi === 0 && pl.length > 1 && <button type="button" onClick={() => apply(p => removePaletteColor(p, ci), 'Removed a colour')} aria-label={`Remove colour ${ci + 1}`} className="text-gray-500 dark:text-gray-400 hover:text-red-600 text-xs px-0.5">×</button>}
                </div>
              ))}
            </div>
          </div>
        ))}
      </Card>
    </div>
  );
};

const PAGES = [
  { id: 'names', label: 'Names and licence', hint: 'Family, style, credits' },
  { id: 'type', label: 'Type of design', hint: 'Serif, Naskh, Mincho…; the pale letter' },
  { id: 'scripts', label: 'Scripts and guides', hint: 'Main script, headline, lines' },
  { id: 'metrics', label: 'Line spacing', hint: 'Ascender, descender, gaps' },
  { id: 'measures', label: 'Measures', hint: 'Heights, strokes, another font’s' },
  { id: 'class', label: 'Classification', hint: 'PANOSE, family class' },
  { id: 'colors', label: 'Colours', hint: 'Palettes, colour glyphs' },
  { id: 'masters', label: 'Masters', hint: 'Weights and widths' },
  { id: 'notes', label: 'Notes', hint: 'Design notes, font log' },
  { id: 'axes', label: 'Axes', hint: 'Variable font', variable: true },
];

const InfoTab = ({ project, apply, compiled, tab, setTab, onOpenProject, onShowGlyphs, onAddFont }) => {
  const t = useT();
  const variable = !!project.raw.fvar;
  const pages = PAGES.filter(p => !p.variable || variable);
  const page = pages.some(p => p.id === tab.page) ? tab.page : 'names'; // the axes page goes when the font stops being variable
  const openBuilt = async (bytes, { name }) => {
    const buffer = bytes instanceof ArrayBuffer ? bytes : bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    if (!(await onOpenProject(await openProject(buffer, { parseCff }), { name, original: buffer.slice(0) }))) throw new Error('this project stayed open');
  };
  const addFonts = async (files) => {
    if (!onAddFont) throw new Error('fonts can’t be opened from here, download them instead');
    for (const f of files) await onAddFont({ buffer: f.buffer, fileName: f.fileName });
  };
  return (
    <div className="touch-40 h-full flex min-h-0">
      <nav aria-label="Font info pages" className="w-48 shrink-0 border-r border-gray-200 dark:border-gray-800 p-2 space-y-0.5 overflow-y-auto bg-gray-50/60 dark:bg-gray-950/40 hidden sm:block">
        <PageWhat page="info" className="mb-1" />
        {pages.map(p => (
          <button key={p.id} type="button" onClick={() => setTab({ page: p.id })} aria-current={page === p.id ? 'page' : undefined}
            className={cn('w-full text-left px-2.5 py-1.5 rounded-md', page === p.id ? 'bg-white dark:bg-gray-900 shadow-sm ring-1 ring-gray-200 dark:ring-gray-800' : 'hover:bg-white/70 dark:hover:bg-gray-900/60')}>
            <span className={cn('block text-xs font-medium', page === p.id ? 'text-brand-700 dark:text-brand-300' : 'text-gray-800 dark:text-gray-200')}>{t(p.label)}</span>
            <span className="block text-[11px] text-gray-500 dark:text-gray-400">{t(p.hint)}</span>
          </button>
        ))}
      </nav>
      <div className="flex-1 min-w-0 overflow-y-auto custom-scrollbar p-4">
        <PageWhat page="info" className="sm:hidden mb-1 -ml-2" />
        <select value={page} onChange={(e) => setTab({ page: e.target.value })} aria-label="Font info page" className={cn(fieldCls, 'sm:hidden mb-3 h-10')}>
          {pages.map(p => <option key={p.id} value={p.id}>{t(p.label)}</option>)}
        </select>
        <div className="max-w-4xl 2xl:max-w-6xl">
          <Suspense fallback={<p className="p-6 text-sm text-gray-500 dark:text-gray-400">Loading…</p>}>
            {page === 'names' && <InfoMode project={project} apply={apply} />}
            {page === 'metrics' && <div className="space-y-4"><LineRoom project={project} apply={apply} buffer={compiled.buffer} /><MetricsMode project={project} apply={apply} family={compiled.family} originalFamily={null} /></div>}
            {page === 'type' && <TypePage project={project} apply={apply} />}
            {page === 'scripts' && <ScriptsPage project={project} apply={apply} />}
            {page === 'measures' && <MeasurePage project={project} apply={apply} />}
            {page === 'class' && <ClassificationPage project={project} apply={apply} />}
            {page === 'colors' && <ColorsPage project={project} apply={apply} family={compiled.family} />}
            {page === 'masters' && <MastersPage project={project} apply={apply} onOpenProject={onOpenProject} onShowGlyphs={onShowGlyphs} />}
            {page === 'notes' && <NotesPage project={project} apply={apply} />}
            {page === 'axes' && variable && <VariableMode project={project} family={compiled.family} buffer={compiled.buffer} onOpenBuilt={openBuilt} onAddFonts={addFonts} />}
          </Suspense>
        </div>
      </div>
    </div>
  );
};

export default InfoTab;
