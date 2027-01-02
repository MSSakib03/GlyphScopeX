// Styles: the font's Bold, Italic and other weights. They are made from the drawn font at once,
// can be adjusted, downloaded together as a family, or opened as projects to finish by hand.

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Download, PenTool, Loader2 } from 'lucide-react';
import { saveAs } from 'file-saver';
import toast from 'react-hot-toast';
import { Button } from '../components/UIComponents';
import { cn, plural } from '../utils/utils';
import { getHarfBuzz, layoutLine, shapeToPath } from '../utils/hb';
import { breath, inPieces } from '../fontlab/engine/pieces';
import { compiling, familyName, isVariable, styleName, openProject } from '../fontlab/engine/project';
import { loadPathOps } from '../fontlab/engine/pathops';
import { penShare } from '../fontlab/engine/penWeight';
import { WEIGHTS, makeStyle, styleNameOf, styleOf } from '../fontlab/engine/family';
import { styleFrom } from '../fontlab/engine/headStyle';
import { styleWithDesigns } from '../fontlab/engine/designs';
import { buildFamilyZip } from '../fontlab/labExport';
import { loadProject } from '../fontlab/projectStore';
import { masterFont, masterForStyle, styleMasters } from './masterTools';
import { undrawnChars, withoutEmptySlots, withoutUndrawn } from './exportTools';
import { mastersOf } from '../fontlab/engine/masters';
import { shownProject } from '../fontlab/engine/nastaliq';
import HintingField from './HintingField';
import { defaultHinting } from './hinting';
import { parseCff } from './useProjectDoc';
import { fieldCls, labelCls } from './styles';
import { sampleFor } from './scriptTools';
import PageWhat from './PageWhat';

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

/** What a style is made from: an italic of a weight that is drawn as a master leans that drawing. */
const startOf = (project, s) => (s.upright ? masterFont(project, s.upright, styleNameOf(s.weight, false), s.weight) : project);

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
        const font = await inPieces(compiling(project)); await breath();
        const gids = new Set(layoutLine(hb, font, text, { fontSize: SIZE }).glyphs.flatMap(g => [g.id, ...(shownProject(project).glyphs[g.id]?.components || []).map(c => c.glyph)]));
        for (const s of JSON.parse(wanted)) {
          await breath();
          if (off) return;
          let next;
          try {
            const made = s.asIs ? { project } : s.master ? { project: masterFont(project, s.master, s.name, s.weight) } : await styleFrom(startOf(project, s), p => styleWithDesigns(p, d => makeStyle(d, s, { gids, stop: () => off })));
            if (!made) return;
            const { d, width } = await shapeToPath(await inPieces(compiling(made.project)).then(async (b) => { await breath(); return b; }), text, { fontSize: SIZE });
            next = { d, width };
          } catch (err) { console.error(err); next = { failed: true }; }
          if (off) return;
          setPaths(all => ({ ...all, [s.key]: next }));
          await breath();
        }
      } catch (err) { console.error(err); }
    }, 200);
    return () => { off = true; clearTimeout(timer); };
  }, [project, text, wanted]);
  return text ? paths : {};
};

const StylesTab = ({ project, doc, projects = [], tab, setTab, onOpenProject, onOpenSaved, onExported = null }) => {
  const now = useMemo(() => styleOf(project), [project]);
  const family = familyName(project);
  const variable = isVariable(project);
  const nowKey = keyOf(now.weight, now.italic);
  // weights and slants drawn as masters of this project are styles already: only the others are made here
  const drawnHere = useMemo(() => styleMasters(project, now), [project, now]);
  const share = useMemo(() => penShare(project), [project]); const byPen = share > 0 && (tab.tune?.pen ?? share > 0.6); // (weights from the strokes of the brush)
  const styles = useMemo(() => {
    const list = shownFor(now.weight).flatMap(w => (now.italic ? [true] : [false, true]).map((italic) => {
      const s = { key: keyOf(w.value, italic), weight: w.value, italic, name: styleNameOf(w.value, italic), asIs: keyOf(w.value, italic) === nowKey };
      const master = s.asIs ? null : masterForStyle(drawnHere, s)?.name || null;
      const upright = !s.asIs && !master && italic && !now.italic && w.value !== now.weight ? masterForStyle(drawnHere, { ...s, italic: false, name: styleNameOf(w.value, false) })?.name || null : null;
      return { ...s, master, upright };
    }));
    // a master between the usual weights has a row of its own
    return [...list, ...drawnHere.filter(m => !list.some(s => s.master === m.name)).map(m => ({ key: `master ${m.name}`, weight: m.weight, italic: m.italic, name: m.name, asIs: false, master: m.name }))]
      .map(s => ({ ...s, strength: tab.tune?.[s.weight] ?? 1, angle: tab.tune?.angle ?? 10, ...(byPen && { pen: true }) }));
  }, [now, nowKey, drawnHere, tab.tune, byPen]);
  const common = [...new Set([...[[400, false], [400, true], [700, false], [700, true]].filter(([, i]) => i || !now.italic).map(([w, i]) => keyOf(w, i)).filter(k => k !== nowKey), ...styles.filter(s => s.master).map(s => s.key)])];
  const picks = tab.picks || common;
  const tune = tab.tune || {}; // { [weight]: strength, angle }
  const angle = tune.angle ?? 10;
  const text = tab.sample ?? sampleFor(project);
  const [focus, setFocus] = useState(common[0]);
  const [format, setFormat] = useState('ttf');
  const [hinting, setHinting] = useState(() => defaultHinting(project));
  const empty = useMemo(() => undrawnChars(project).length, [project]);
  const [leaveOut, setLeaveOut] = useState(!project.opened);
  const [busy, setBusy] = useState(null); // { text, done }
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const previews = usePreviews(variable ? null : project, variable ? '' : text, styles);
  /** A project of this family already on the device, drawn or corrected by hand. */
  const ownOf = (name) => projects.find(pr => pr.id !== doc.id && pr.family === family && pr.style === name);
  const picked = styles.filter(s => !s.asIs && picks.includes(s.key));
  const current = styles.find(s => s.key === focus && !s.asIs) || picked[0] || null;
  const mainName = mastersOf(project).mainName;
  /** Drawn glyphs the master of a style has no drawing for: they are the main master's there. */
  const undrawnIn = (s) => project.glyphs.filter((g, i) => i && !g.removed && g.contours?.length && !g.components?.length && !g.meta?.masters?.[s.master]).length;
  // a ticked style is first shown for adjusting; a second click leaves it out
  const toggle = (key) => { setFocus(key); if (picks.includes(key) && current?.key !== key) return; setTab({ picks: picks.includes(key) ? picks.filter(k => k !== key) : [...picks, key] }); };
  const setTune = (patch) => setTab({ tune: { ...tune, ...patch } });

  const work = async (fn) => {
    try { await loadPathOps(); await fn(); }
    catch (err) { console.error(err); toast.error(`That didn’t work: ${err?.message || err}`); }
    finally { if (alive.current) setBusy(null); }
  };
  const make = (s) => styleFrom(startOf(project, s), p => styleWithDesigns(p, d => makeStyle(d, s, { onProgress: (done) => alive.current && setBusy({ text: `Making ${s.name}`, done }), stop: () => !alive.current }))).then(res => (alive.current ? res : null)); // (the page was left meanwhile)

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
      const res = rec ? { project: await openProject(rec.bytes, { parseCff }) } : s.master ? { project: masterFont(project, s.master, s.name, s.weight) } : await make(s);
      if (!res) return;
      made.push({ project: res.project, name: s.name });
    }
    setBusy({ text: 'Building the files', done: 1 });
    const { blob, fileName } = await buildFamilyZip(made.map(s => ({ ...s, project: leaveOut ? withoutUndrawn(s.project) : withoutEmptySlots(s.project) })), { family, format, hinting });
    saveAs(blob, fileName); await onExported?.(project, fileName);
    toast.success(`${plural(made.length, 'style')} downloaded in ${fileName}.`);
  });

  if (variable) {
    return <div className="p-8 max-w-xl mx-auto text-sm text-gray-600 dark:text-gray-300">This is a variable font, so its weights are already inside it. Export it as one file, and apps list them all.</div>;
  }
  const columns = now.italic ? [true] : [false, true];
  return (
    <div className="touch-40 h-full overflow-y-auto custom-scrollbar">
      <div className="max-w-5xl mx-auto p-4 sm:p-6">
        <header className="mb-4">
          <h1 className="text-lg font-semibold text-gray-900 dark:text-white">Bold, Italic and other weights</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">Made from the letters you drew. Tick the styles you want and download them together; Word’s <b>B</b> and <i>I</i> buttons will find them.</p>
          <PageWhat page="styles" className="-ml-2" />
          {now.weight !== 400 && ownOf('Regular') && <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">You are in {styleName(project)}. New weights usually turn out better from Regular: <button type="button" className="underline text-brand-700 dark:text-brand-300" onClick={() => onOpenSaved(ownOf('Regular').id)}>open Regular</button>.</p>}
        </header>
        <div className="grid lg:grid-cols-[1fr,17rem] gap-5 items-start">
          <div>
            <label className="block mb-3"><span className={labelCls}>Sample</span><input value={text} onChange={(e) => setTab({ sample: e.target.value })} dir="auto" className={cn(fieldCls, 'mt-0.5')} /></label>
            <div className={cn('grid gap-2', columns.length === 2 && 'sm:grid-cols-2')}>
              {styles.map((s) => {
                const on = s.asIs || picks.includes(s.key); const pv = previews[s.key]; const own = !s.asIs && ownOf(s.name);
                return (
                  <button key={s.key} type="button" role="checkbox" aria-checked={on} disabled={s.asIs} onClick={() => toggle(s.key)}
                    className={cn('text-left rounded-lg border px-3 py-2 min-w-0', on ? 'border-brand-400 dark:border-brand-600 bg-brand-50/60 dark:bg-brand-950/40' : 'border-gray-200 dark:border-gray-800 hover:border-gray-300 dark:hover:border-gray-700', current?.key === s.key && 'ring-1 ring-brand-400')}>
                    <span className="flex items-center gap-2 text-xs">
                      <span className={cn('w-4 h-4 rounded border flex items-center justify-center shrink-0', on ? 'bg-brand-600 border-brand-600 text-onpress' : 'border-gray-300 dark:border-gray-600')}>{on && <Check size={12} />}</span>
                      <span className="font-medium text-gray-900 dark:text-white">{s.name}</span><span className="text-gray-500 dark:text-gray-400 tabular-nums">{s.weight}</span>
                      <span className="flex-1" />
                      {(s.asIs || own || s.master) && <span className="text-[11px] text-brand-700 dark:text-brand-300 truncate">{s.asIs ? 'This project' : own ? 'Your own project' : 'Drawn as a master'}</span>}
                    </span>
                    <span className="block h-20 mt-1 overflow-hidden" data-sample={s.key}>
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
                {/* the style large, and the project's own under it: Light, Regular and Medium are told apart side by side */}
                {[current, styles.find(s => s.asIs && s.key !== current.key)].filter(s => s && previews[s.key]?.d).map((s, i) => (
                  <div key={s.key} data-large={s.key}>
                    {i > 0 && <span className="block text-[11px] text-gray-500 dark:text-gray-400">Beside {s.name}, this project</span>}
                    <svg viewBox={`-3 ${-SIZE * 1.12} ${Math.max(previews[s.key].width + 10, 60)} ${SIZE * 1.6}`} preserveAspectRatio="xMinYMid meet" className="block w-full h-28" role="img" aria-label={`${text} in ${s.name}, large`}><path d={previews[s.key].d} className={i ? 'fill-gray-500 dark:fill-gray-400' : 'fill-gray-900 dark:fill-gray-100'} /></svg>
                  </div>
                ))}
                {current.weight !== now.weight && !ownOf(current.name) && !current.master && !current.upright && (
                  <label className="block"><span className={cn(labelCls, 'flex justify-between')}><span>{current.weight > now.weight ? 'How bold' : 'How light'}</span><span className="tabular-nums">{Math.round((tune[current.weight] ?? 1) * 100)}%</span></span>
                    <input type="range" min={0.5} max={1.5} step={0.05} value={tune[current.weight] ?? 1} onChange={(e) => setTune({ [current.weight]: Number(e.target.value) })} className="w-full accent-brand-600" /></label>
                )}
                {share > 0 && !ownOf(current.name) && !current.master && current.weight !== now.weight && <label className="flex items-start gap-2 text-xs text-gray-700 dark:text-gray-200"><input type="checkbox" checked={byPen} onChange={e => setTune({ pen: e.target.checked })} className="mt-0.5 accent-brand-600" /><span>Write the weights with another pen<span className="block text-[11px] text-gray-500 dark:text-gray-400">The strokes of your brush again, thicker or thinner ({Math.round(share * 100)}% of the letters have them). They stay strokes.</span></span></label>}
                {current.italic && !now.italic && !ownOf(current.name) && !current.master && (
                  <label className="block"><span className={cn(labelCls, 'flex justify-between')}><span>Slant of every italic</span><span className="tabular-nums">{angle}°</span></span>
                    <input type="range" min={4} max={20} step={1} value={angle} onChange={(e) => setTune({ angle: Number(e.target.value) })} className="w-full accent-brand-600" /></label>
                )}
                {ownOf(current.name)
                  ? <><p className="text-[11px] text-gray-500 dark:text-gray-400">You have a {current.name} project, so the download uses that one as it is.</p><Button size="sm" variant="secondary" className="w-full" disabled={!!busy} onClick={() => onOpenSaved(ownOf(current.name).id)}><PenTool size={14} /> Open it</Button></>
                  : current.master ? <p className="text-[11px] text-gray-500 dark:text-gray-400">You drew it: the master {current.master} of this project, and the download uses that drawing as it is. To change it, pick {current.master} at the bottom of a text tab.{undrawnIn(current) > 0 && ` ${plural(undrawnIn(current), 'glyph')} it has no drawing for ${undrawnIn(current) === 1 ? 'is' : 'are'} as in ${mainName}.`}</p>
                  : <><Button size="sm" variant="secondary" className="w-full" disabled={!!busy} onClick={() => openOne(current)}><PenTool size={14} /> Finish it by hand</Button><p className="text-[11px] text-gray-500 dark:text-gray-400">Opens {current.name} as its own project. From then on the family uses your corrected letters.</p></>}
              </section>
            )}
            <section className="rounded-lg border border-gray-200 dark:border-gray-800 p-3 space-y-3" aria-label="Download the family">
              <h2 className="text-xs font-semibold text-gray-900 dark:text-white">Download the family</h2>
              <label className="block"><span className={labelCls}>Files</span><select value={format} onChange={(e) => setFormat(e.target.value)} className={cn(fieldCls, 'mt-0.5')}>{FORMATS.map(f => <option key={f.id} value={f.id}>{f.label}</option>)}</select></label>
              <HintingField project={project} value={hinting} onChange={setHinting} format={format} />
              {empty > 0 && <label className="flex items-start gap-2 text-xs text-gray-700 dark:text-gray-300"><input type="checkbox" checked={leaveOut} onChange={(e) => setLeaveOut(e.target.checked)} className="mt-0.5 rounded text-brand-600" /> Leave out the {plural(empty, 'character')} not drawn yet, so that apps show {empty === 1 ? 'it' : 'them'} in another font</label>}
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
