// Styles: the font's Bold, Italic and other weights. They are made from the drawn font at once,
// can be adjusted, downloaded together as a family, or opened as projects to finish by hand.

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Download, PenTool, Loader2 } from 'lucide-react';
import { saveAs } from 'file-saver';
import toast from 'react-hot-toast';
import { Button } from '../components/UIComponents';
import { cn, plural } from '../utils/utils';
import { getHarfBuzz, layoutLine, shapeToPath } from '../utils/hb';
import { compileProject, familyName, isVariable, styleName, openProject } from '../fontlab/engine/project';
import { loadPathOps } from '../fontlab/engine/pathops';
import { WEIGHTS, makeStyle, styleNameOf, styleOf } from '../fontlab/engine/family';
import { buildFamilyZip } from '../fontlab/labExport';
import { loadProject } from '../fontlab/projectStore';
import HintingField from './HintingField';
import { defaultHinting } from './hinting';
import { parseCff } from './useProjectDoc';
import { fieldCls, labelCls } from './styles';

const SHOWN = WEIGHTS.filter(w => w.value >= 300);
/** The weights offered: the usual ones, and a Thin or ExtraLight project's own. */
const shownFor = (weight) => WEIGHTS.filter(w => SHOWN.includes(w) || w.value === weight);
const keyOf = (weight, italic) => `${weight}${italic ? 'i' : ''}`;
const FORMATS = [
  { id: 'ttf', label: 'TTF: computers, phones, Office' },
  { id: 'otf', label: 'OTF: print and design apps' },
  { id: 'web', label: 'WOFF2 with CSS: websites' },
];
const SIZE = 30;

/** Letters to show the styles with: some the font really has. */
const sampleFor = (project) => {
  const has = new Set(project.glyphs.filter(g => !g.removed && g.contours?.length).flatMap(g => g.unicodes));
  const known = ['বাংলা ক্ষমা', 'आकाश क्ष', 'Hamburg', 'العربية', 'Привет', 'ελληνικά'].find(t => [...t].every(ch => ch === ' ' || has.has(ch.codePointAt(0))));
  return known || [...has].filter(cp => /\p{L}/u.test(String.fromCodePoint(cp))).slice(0, 8).map(cp => String.fromCodePoint(cp)).join('');
};

/** Previews, one after the other: only the sample's own glyphs are changed, so each is quick. */
const usePreviews = (project, text, styles) => {
  const [paths, setPaths] = useState({});
  const wanted = JSON.stringify(styles);
  useEffect(() => {
    if (!text) return undefined;
    let off = false;
    const timer = setTimeout(async () => {
      try {
        const [hb] = await Promise.all([getHarfBuzz(), loadPathOps()]);
        const gids = new Set(layoutLine(hb, compileProject(project), text, { fontSize: SIZE }).glyphs.map(g => g.id));
        for (const s of JSON.parse(wanted)) {
          if (off) return;
          let next;
          try {
            const made = s.asIs ? { project } : await makeStyle(project, s, { gids, stop: () => off });
            if (!made) return;
            const { d, width } = await shapeToPath(compileProject(made.project), text, { fontSize: SIZE });
            next = { d, width };
          } catch (err) { console.error(err); next = { failed: true }; }
          if (off) return;
          setPaths(all => ({ ...all, [s.key]: next }));
          await new Promise((ok) => { setTimeout(ok, 0); });
        }
      } catch (err) { console.error(err); }
    }, 200);
    return () => { off = true; clearTimeout(timer); };
  }, [project, text, wanted]);
  return text ? paths : {};
};

const StylesTab = ({ project, doc, projects = [], tab, setTab, onOpenProject, onOpenSaved }) => {
  const now = useMemo(() => styleOf(project), [project]);
  const family = familyName(project);
  const variable = isVariable(project);
  const nowKey = keyOf(now.weight, now.italic);
  const common = [[400, false], [400, true], [700, false], [700, true]].filter(([, i]) => i || !now.italic).map(([w, i]) => keyOf(w, i)).filter(k => k !== nowKey);
  const picks = tab.picks || common;
  const tune = tab.tune || {}; // { [weight]: strength, angle }
  const angle = tune.angle ?? 10;
  const text = tab.sample ?? sampleFor(project);
  const [focus, setFocus] = useState(common[0]);
  const [format, setFormat] = useState('ttf');
  const [hinting, setHinting] = useState(() => defaultHinting(project));
  const [busy, setBusy] = useState(null); // { text, done }
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const styles = useMemo(() => shownFor(now.weight).flatMap(w => (now.italic ? [true] : [false, true]).map(italic => ({
    key: keyOf(w.value, italic), weight: w.value, italic, name: styleNameOf(w.value, italic), strength: tune[w.value] ?? 1, angle,
    asIs: keyOf(w.value, italic) === nowKey,
  }))), [now.italic, now.weight, nowKey, tab.tune]); // eslint-disable-line react-hooks/exhaustive-deps
  const previews = usePreviews(variable ? null : project, variable ? '' : text, styles);
  /** A project of this family already on the device, drawn or corrected by hand. */
  const ownOf = (name) => projects.find(pr => pr.id !== doc.id && pr.family === family && pr.style === name);
  const picked = styles.filter(s => !s.asIs && picks.includes(s.key));
  const current = styles.find(s => s.key === focus && !s.asIs) || picked[0] || null;
  // a ticked style is first shown for adjusting; a second click leaves it out
  const toggle = (key) => { setFocus(key); if (picks.includes(key) && current?.key !== key) return; setTab({ picks: picks.includes(key) ? picks.filter(k => k !== key) : [...picks, key] }); };
  const setTune = (patch) => setTab({ tune: { ...tune, ...patch } });

  const work = async (fn) => {
    try { await loadPathOps(); await fn(); }
    catch (err) { console.error(err); toast.error(`That didn’t work: ${err?.message || err}`); }
    finally { if (alive.current) setBusy(null); }
  };
  const make = (s) => makeStyle(project, s, { onProgress: (done) => alive.current && setBusy({ text: `Making ${s.name}`, done }), stop: () => !alive.current });

  const openOne = (s) => work(async () => {
    setBusy({ text: `Making ${s.name}`, done: 0 });
    const made = await make(s);
    if (!made) return;
    if (!(await onOpenProject(made.project, { name: `${family} ${s.name}` }))) return; // the person stayed in this project
    toast.success(`${family} ${s.name} is open as its own project.${made.eased.length ? ` Look at ${plural(made.eased.length, 'tight glyph')} first: ${made.eased.length === 1 ? 'it' : 'they'} changed less, to stay open.` : ''}`, { duration: 8000 });
  });

  const download = () => work(async () => {
    const made = [{ project, name: styleName(project) }];
    for (const s of picked) {
      setBusy({ text: `Making ${s.name}`, done: 0 });
      const own = ownOf(s.name);
      const rec = own && await loadProject(own.id);
      const res = rec ? { project: await openProject(rec.bytes, { parseCff }) } : await make(s);
      if (!res) return;
      made.push({ project: res.project, name: s.name });
    }
    setBusy({ text: 'Building the files', done: 1 });
    const { blob, fileName } = await buildFamilyZip(made, { family, format, hinting });
    saveAs(blob, fileName);
    toast.success(`${plural(made.length, 'style')} downloaded in ${fileName}.`);
  });

  if (variable) {
    return <div className="p-8 max-w-xl mx-auto text-sm text-gray-600 dark:text-gray-300">This is a variable font, so its weights are already inside it. Export it as one file, and apps list them all.</div>;
  }
  const columns = now.italic ? [true] : [false, true];
  return (
    <div className="h-full overflow-y-auto custom-scrollbar">
      <div className="max-w-5xl mx-auto p-4 sm:p-6">
        <header className="mb-4">
          <h1 className="text-lg font-semibold text-gray-900 dark:text-white">Bold, Italic and other weights</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">Made from the letters you drew. Tick the styles you want and download them together; Word’s <b>B</b> and <i>I</i> buttons will find them.</p>
          {now.weight !== 400 && ownOf('Regular') && <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">You are in {styleName(project)}. New weights usually turn out better from Regular: <button type="button" className="underline text-brand-700 dark:text-brand-300" onClick={() => onOpenSaved(ownOf('Regular').id)}>open Regular</button>.</p>}
        </header>
        <div className="grid lg:grid-cols-[1fr,17rem] gap-5 items-start">
          <div>
            <label className="block mb-3"><span className={labelCls}>Sample</span><input value={text} onChange={(e) => setTab({ sample: e.target.value })} className={cn(fieldCls, 'mt-0.5')} /></label>
            <div className={cn('grid gap-2', columns.length === 2 && 'sm:grid-cols-2')}>
              {styles.map((s) => {
                const on = s.asIs || picks.includes(s.key); const pv = previews[s.key]; const own = !s.asIs && ownOf(s.name);
                return (
                  <button key={s.key} type="button" role="checkbox" aria-checked={on} disabled={s.asIs} onClick={() => toggle(s.key)}
                    className={cn('text-left rounded-lg border px-3 py-2 min-w-0', on ? 'border-brand-400 dark:border-brand-600 bg-brand-50/60 dark:bg-brand-950/40' : 'border-gray-200 dark:border-gray-800 hover:border-gray-300 dark:hover:border-gray-700', current?.key === s.key && 'ring-1 ring-brand-400')}>
                    <span className="flex items-center gap-2 text-xs">
                      <span className={cn('w-4 h-4 rounded border flex items-center justify-center shrink-0', on ? 'bg-brand-600 border-brand-600 text-white' : 'border-gray-300 dark:border-gray-600')}>{on && <Check size={12} />}</span>
                      <span className="font-medium text-gray-900 dark:text-white">{s.name}</span><span className="text-gray-500 dark:text-gray-400 tabular-nums">{s.weight}</span>
                      <span className="flex-1" />
                      {(s.asIs || own) && <span className="text-[11px] text-brand-700 dark:text-brand-300 truncate">{s.asIs ? 'This project' : 'Your own project'}</span>}
                    </span>
                    <span className="block h-12 mt-1 overflow-hidden">
                      {pv?.d ? <svg viewBox={`-3 ${-SIZE * 1.12} ${Math.max(pv.width + 10, 60)} ${SIZE * 1.6}`} preserveAspectRatio="xMinYMid meet" className="h-full max-w-full block" role="img" aria-label={`${text} in ${s.name}`}><path d={pv.d} className="fill-gray-900 dark:fill-gray-100" /></svg>
                        : <span className="text-[11px] text-gray-500 dark:text-gray-400">{pv ? (pv.failed ? 'No preview for this text' : '') : text ? 'Drawing…' : ''}</span>}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <aside className="space-y-4 lg:sticky lg:top-0">
            {current && (
              <section className="rounded-lg border border-gray-200 dark:border-gray-800 p-3 space-y-3" aria-label={`Adjust ${current.name}`}>
                <h2 className="text-xs font-semibold text-gray-900 dark:text-white">{current.name}</h2>
                {current.weight !== now.weight && !ownOf(current.name) && (
                  <label className="block"><span className={cn(labelCls, 'flex justify-between')}><span>{current.weight > now.weight ? 'How bold' : 'How light'}</span><span className="tabular-nums">{Math.round((tune[current.weight] ?? 1) * 100)}%</span></span>
                    <input type="range" min={0.5} max={1.5} step={0.05} value={tune[current.weight] ?? 1} onChange={(e) => setTune({ [current.weight]: Number(e.target.value) })} className="w-full accent-brand-600" /></label>
                )}
                {current.italic && !now.italic && !ownOf(current.name) && (
                  <label className="block"><span className={cn(labelCls, 'flex justify-between')}><span>Slant of every italic</span><span className="tabular-nums">{angle}°</span></span>
                    <input type="range" min={4} max={20} step={1} value={angle} onChange={(e) => setTune({ angle: Number(e.target.value) })} className="w-full accent-brand-600" /></label>
                )}
                {ownOf(current.name)
                  ? <><p className="text-[11px] text-gray-500 dark:text-gray-400">You have a {current.name} project, so the download uses that one as it is.</p><Button size="sm" variant="secondary" className="w-full" disabled={!!busy} onClick={() => onOpenSaved(ownOf(current.name).id)}><PenTool size={14} /> Open it</Button></>
                  : <><Button size="sm" variant="secondary" className="w-full" disabled={!!busy} onClick={() => openOne(current)}><PenTool size={14} /> Finish it by hand</Button><p className="text-[11px] text-gray-500 dark:text-gray-400">Opens {current.name} as its own project. From then on the family uses your corrected letters.</p></>}
              </section>
            )}
            <section className="rounded-lg border border-gray-200 dark:border-gray-800 p-3 space-y-3" aria-label="Download the family">
              <h2 className="text-xs font-semibold text-gray-900 dark:text-white">Download the family</h2>
              <label className="block"><span className={labelCls}>Files</span><select value={format} onChange={(e) => setFormat(e.target.value)} className={cn(fieldCls, 'mt-0.5')}>{FORMATS.map(f => <option key={f.id} value={f.id}>{f.label}</option>)}</select></label>
              <HintingField project={project} value={hinting} onChange={setHinting} format={format} />
              <Button className="w-full" disabled={!!busy || !picked.length} onClick={download}>{busy ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />} {busy ? `${busy.text}${busy.done > 0 && busy.done < 1 ? ` ${Math.round(busy.done * 100)}%` : '…'}` : `Download ${plural(picked.length + 1, 'style')}`}</Button>
            </section>
            <p className="text-[11px] text-gray-500 dark:text-gray-400">These styles are a good start, not a type designer’s last word. In the heaviest weights look at crowded conjuncts, and in italics at round letters.</p>
          </aside>
        </div>
      </div>
    </div>
  );
};

export default StylesTab;
