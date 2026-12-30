// Masters (FontLab's Font masters, FontForge's multiple masters): other weights or widths of the
// same design in one project. Each glyph keeps one outline per master; masters with matching
// points vary between each other and make a variable font.

import React, { useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import * as opentype from 'opentype.js';
import { Plus, Trash2, Wand2, Sparkles, Upload } from 'lucide-react';
import { Button } from '../components/UIComponents';
import { cn, plural } from '../utils/utils';
import { mastersOf, addMaster, removeMaster, glyphMasterStatus, buildFromMasters, layoutLeftOut } from '../fontlab/engine/masters';
import { leftOutSay } from '../fontlab/leftOut';
import { masterWithDesigns } from '../fontlab/engine/designs';
import { loadPathOps, pathOpsReady } from '../fontlab/engine/pathops';
import { PLACES, addPenMaster, mainPlace, matchGlyph, moveMaster, plainFont, renameMaster, stayingGlyphs } from './masterTools';
import NumberField from './NumberField';
import AxisLine from './AxisLine';
import { makeStyle, penFor } from '../fontlab/engine/family';
import { fitMade, penShare } from '../fontlab/engine/penWeight';
import { AXIS_NAMES } from '../fontlab/engine/variable';
import { openProject, familyName, styleName } from '../fontlab/engine/project';
import { readyForFont } from '../fontlab/engine/layerOps';
import { decodeFontFile } from '../utils/fontLoader';
import { fieldCls, labelCls } from './styles';
import { breath, inPieces } from '../fontlab/engine/pieces';
import { staying } from './scriptTools';

const parseCff = (b) => opentype.parse(b);
const AXES = Object.entries(AXIS_NAMES);

/** Why a glyph could not be matched. */
const LEFT = {
  points: 'the outlines have different numbers or kinds of points. Give both the same ones.',
  letters: 'the letters they are made of have different points in the two masters. Match those letters first.',
  hand: 'drawn by hand there, so the drawing was left alone.',
  far: 'the drawing there is not what the letters give now, so it may be your own and was left alone.',
};

/** A master's name, to be typed over: Enter or leaving the field gives it, Esc puts the old one back. */
const NameField = ({ name, onName }) => {
  const [text, setText] = useState(name);
  const [was, setWas] = useState(name);
  if (was !== name) { setWas(name); setText(name); }
  const done = () => { const next = text.trim(); if (!next || next === name || !onName(next)) setText(name); };
  return <input value={text} onChange={(e) => setText(e.target.value)} onBlur={done} aria-label={`Name of the master ${name}`} className={cn(fieldCls, 'py-1 font-medium')}
    onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); else if (e.key === 'Escape') { e.preventDefault(); setText(name); } }} />;
};

const MastersPage = ({ project, apply, onOpenProject, onShowGlyphs }) => {
  const info = mastersOf(project);
  const [name, setName] = useState('Bold');
  const [picked, setTag] = useState(info.axes[0]?.tag || 'wght'); const axes = [...AXES, ...info.axes.filter(a => !AXIS_NAMES[a.tag]).map(a => [a.tag, a.name || a.tag])]; // (also the axes of its own that a font has: from the Design page, or a source file)
  const tag = axes.some(([t]) => t === picked) ? picked : 'wght';
  const [value, setValue] = useState(PLACES[tag]?.at ?? '');
  const { min, max } = PLACES[tag] || {};
  const typed = String(value).trim() === '' ? NaN : Number(value);
  const fits = Number.isFinite(typed) && !(typed < min) && !(typed > max);
  const [source, setSource] = useState(null); // { project, file }
  const share = useMemo(() => penShare(project), [project]); const [thick, setThick] = useState(null); const canPen = tag === 'wght' && share > 0 && !source; const byPen = canPen && (thick ?? share > 0.5);
  const [fixes, setFixes] = useState(false); const adjust = fixes && info.masters.length > 0;
  const live = useRef(true); useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  const [busy, setBusy] = useState(false); const [building, setBuilding] = useState(false);
  const [ask, setAsk] = useState(null); // { at, gids }: glyphs that would stay the same, while the person decides
  const asking = ask?.at === project ? ask.gids : null; // after a change they are others
  const [left, setLeft] = useState(null); // { m, why: { reason: gids } }: what “Match points” could not match
  const [fixed, setFixed] = useState(null); // { m, say }: what of the master that came does not change with the style in a variable font
  const fresh = !info.axes.some(a => a.tag === tag); // nobody uses this axis yet: say where the main master stands on it
  const [mainAt, setMainAt] = useState({}); const main = info.axes.find(a => a.tag === tag)?.default ?? mainAt[tag] ?? mainPlace(project, tag);
  /** A change that can be refused (a name or place that is taken): the reason is said, and nothing changes. */
  const change = (fn, label) => { try { fn(project); } catch (err) { toast.error(err.message); return false; } return apply(fn, label) !== false; };

  const status = useMemo(() => {
    const out = Object.fromEntries(info.masters.map(m => [m.name, { same: [], differs: [], none: [] }]));
    project.glyphs.forEach((g, gid) => {
      const built = g.components?.length > 0;
      if (g.removed || (!built && !g.contours.length)) return;
      // a glyph built from parts follows them; it counts only where the master builds it from others
      Object.entries(glyphMasterStatus(project, gid)).forEach(([m, s]) => (!built || s === 'differs') && out[m]?.[s].push(gid));
    });
    return out;
  }, [project, info.masters]);

  // another weight need not start as a copy: Styles can make one from these letters (H4-013)
  const [made, setMade] = useState(true); const canMake = tag === 'wght' && !source && !adjust && !byPen && typed !== main && status !== null && project.glyphs.some(g => !g.removed && g.contours?.length); const byMade = canMake && made;
  const add = async () => {
    let start = null;
    if (byMade) {
      setBusy(true); const id = 'made-master'; toast.loading(`Making ${name.trim()} from your letters…`, { id }); await new Promise((ok) => { setTimeout(ok, 30); });
      try { await loadPathOps(); const plain = plainFont(project); start = (await makeStyle(plain, { weight: typed, from: main }, { stop: () => !live.current }))?.project || null; if (start) start = fitMade(plain, start, penFor(plain, typed, main)); }
      catch (err) { toast.error(err.message, { id }); return; } finally { setBusy(false); toast.dismiss(id); }
      if (!start) return;
    }
    try {
      let res = null;
      if (byPen && !adjust) await loadPathOps(); // (designs and headline styles are put on it)
      const axis = fresh ? { tag, name: AXIS_NAMES[tag], default: main } : null;
      // a master that comes from another font is drawings: the designs that are on are put on them, as on the main one
      apply((p) => { const o = { name, location: { [tag]: typed }, axis, adjust }; if (byPen && !adjust) { res = addPenMaster(p, o, typed, main); return res.project; } const from = adjust ? null : start || source?.project || null; const put = q => addMaster(q, { ...o, source: from }); res = from && pathOpsReady() ? masterWithDesigns(p, put) : put(p); return res.project; }, `Added the master ${name}`);
      setTimeout(() => {
        if (!res) return;
        toast.success(adjust ? `${name} is there. It is what the masters around it give, until you change a letter in it.` : byPen ? `${name} is written with a ${typed > main ? 'thicker' : 'thinner'} pen on your own strokes. Change a stroke in ${info.mainName} and it is written again there.` : start ? `${name.trim()} is made from your letters, ${typed > main ? 'heavier' : 'lighter'}: ${plural(res.matched, 'glyph')} match${res.differs.length ? `, ${res.differs.length} ${res.differs.length === 1 ? 'needs' : 'need'} matching` : ''}. Open a letter and correct what you do not like.` : source ? `${plural(res.matched, 'glyph')} match${res.differs.length ? `, ${res.differs.length} ${res.differs.length === 1 ? 'needs' : 'need'} matching` : ''}${res.missing.length ? `, ${res.missing.length} not in ${source.file}` : ''}.` : `${name} starts as a copy of the main master: draw its glyphs heavier or wider.`);
      }, 0);
      if (res) setSource(null); // after an error (a name in use, say) the chosen file is still there to try again
      if (res && source) { const now = res.project; setFixed(null); breath().then(() => inPieces(layoutLeftOut(now), { stop: () => !live.current })).then((skipped) => { const say = leftOutSay(skipped, mastersOf(now).mainName); if (say && live.current) setFixed({ m: name.trim(), say }); }).catch(err => console.error(err)); }
    } catch (err) { toast.error(err.message); }
  };
  const pickFile = async (file) => {
    if (!file) return;
    try { const [face] = await decodeFontFile(await file.arrayBuffer()); const p = await openProject(face.buffer, { parseCff, fileName: file.name }); setSource({ project: p, file: file.name }); if (name === 'Bold') setName(familyName(p) === familyName(project) ? styleName(p) : name); }
    catch (err) { toast.error(`Could not open ${file.name}: ${err.message}`); }
  };
  /** Match the glyphs that differ in a master, or only `gids`, then built from their letters whatever stands there. */
  const matchAll = async (m, gids = null) => {
    const id = 'match-points'; const list = (gids || status[m].differs).filter(gid => !project.glyphs[gid].components?.length); const say = (i) => toast.loading(`Matching the points of ${m}… ${Math.round((i / Math.max(1, list.length)) * 100)}%`, { id }); setBusy(true); say(0); await new Promise((ok) => { setTimeout(ok, 30); });
    if (!live.current) { toast.dismiss(id); return; } let good = []; const made = []; const why = {}; const built = gids ? 0 : status[m].differs.length - list.length;
    const one = (p, gid) => { const g = p.glyphs[gid]; if (!g || g.name !== project.glyphs[gid].name || !g.meta?.masters?.[m]) return p; const r = matchGlyph(p, gid, m, { anyway: !!gids }); if (r.ok) good.push(gid); else (why[r.why] ||= []).push(gid); if (r.made) made.push([gid, g.meta.conjunct.text]); return r.project; };
    try {
      // a few at a time, so that the page goes on (many conjuncts take a few seconds)
      let done = project; let from = performance.now();
      for (let i = 0; i < list.length; i++) { done = one(done, list[i]); if (performance.now() - from > 12) { say(i + 1); await breath(); if (!live.current) { toast.dismiss(id); return; } from = performance.now(); } }
      const stay = (p, next) => { good = staying(p, next, good); const has = new Set(staying(p, next, made.map(x => x[0]))); made.splice(0, made.length, ...made.filter(x => has.has(x[0]))); return next; };
      apply((p) => { if (p === project) return stay(p, done); good = []; made.length = 0; Object.keys(why).forEach(k => delete why[k]); return stay(p, list.reduce(one, p)); }, `Matched the points of ${m}`); // (changed meanwhile: from what it is now)
      setLeft(Object.keys(why).length ? { m, why } : null);
    } catch (err) { console.error(err); toast.error(`That didn’t work: ${err?.message || err}`, { id }); return; } finally { setBusy(false); }
    setTimeout(() => toast(`${plural(good.length, 'glyph')} of ${gids ? list.length : status[m].differs.length} now match.${made.length ? ` ${plural(made.length, 'conjunct')} ${made.length === 1 ? 'was' : 'were'} built again: ${made.slice(0, 8).map(x => x[1]).join(' ')}${made.length > 8 ? '…' : ''}` : ''}${built ? ` ${plural(built, 'glyph')} ${built === 1 ? 'is' : 'are'} built from other parts there: build ${built === 1 ? 'it' : 'them'} from the same parts in both.` : ''}`, { id, duration: built || made.length ? 8000 : 4000 }), 0);
  };
  const unmatched = left && status[left.m] ? Object.entries(left.why).map(([k, l]) => [k, l.filter(gid => status[left.m].differs.includes(gid))]).filter(([, l]) => l.length) : []; // (those mended since are gone)
  const labelOf = (i) => { const g = project.glyphs[i]; return g.meta?.conjunct?.text || (g.unicodes[0] > 32 ? String.fromCodePoint(g.unicodes[0]) : g.name); };
  const build = async (anyway = false) => {
    setBusy(true); setBuilding(true); setAsk(null);
    await new Promise((ok) => { setTimeout(ok, 30); }); // the button says so first
    try {
      await readyForFont(project);
      const stay = stayingGlyphs(project);
      if (stay.length && !anyway) { setAsk({ at: project, gids: stay }); return; }
      const { project: vf, report } = buildFromMasters(project); const left = leftOutSay(report.layout.skipped, info.mainName);
      if (!(await onOpenProject(vf, { name: `${familyName(project)} Variable` }))) return;
      toast.success(`The variable font is open as a new project${stay.length ? `; ${plural(stay.length, 'glyph')} ${stay.length === 1 ? 'stays' : 'stay'} as in ${info.mainName} in every style` : ''}.${left ? ` ${left}` : ''} To change a master, draw it here and make the font again.`, { duration: left ? 14000 : 8000 });
    } catch (err) { toast.error(err.message); }
    finally { setBusy(false); setBuilding(false); }
  };

  return (
    <div className="touch-40 space-y-4">
      <section className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 space-y-3">
        <div className="flex flex-wrap items-start gap-2">
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-semibold text-gray-900 dark:text-white">Masters</h3>
            <p className="text-xs text-gray-500 dark:text-gray-400">Other weights or widths of this design. To draw one, open a letter and pick the master in the panel Layers under Masters, or in the list at the foot of the window. Glyphs whose points match in every master vary smoothly in the variable font.</p>
          </div>
          {info.masters.length > 0 && <Button size="sm" onClick={() => build()} disabled={busy}><Sparkles size={14} /> {building ? 'Building…' : 'Make the variable font'}</Button>}
        </div>
        {asking && (
          <div role="alert" className="rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 p-3 space-y-2 text-xs text-amber-900 dark:text-amber-200">
            <p>{plural(asking.length, 'glyph')} will stay as in {info.mainName} in every style, because {asking.length === 1 ? 'its' : 'their'} points or parts differ between the masters or no other master has {asking.length === 1 ? 'it' : 'them'}: {asking.slice(0, 12).map(labelOf).join(' ')}{asking.length > 12 ? '…' : ''} The other letters change beside {asking.length === 1 ? 'it' : 'them'}.</p>
            <div className="flex flex-wrap gap-2"><Button size="sm" variant="secondary" onClick={() => onShowGlyphs(asking)}>Show {asking.length === 1 ? 'it' : 'them'}</Button><Button size="sm" onClick={() => build(true)}>Make it anyway</Button><Button size="sm" variant="ghost" onClick={() => setAsk(null)}>Not now</Button></div>
          </div>
        )}
        {fixed && info.masters.some(m => m.name === fixed.m) && (
          <div role="status" className="rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 p-3 space-y-2 text-xs text-amber-900 dark:text-amber-200">
            <p>{fixed.say} {fixed.m} as a font of its own has them as they came.</p>
            <Button size="sm" variant="ghost" onClick={() => setFixed(null)}>Close</Button>
          </div>
        )}
        {unmatched.length > 0 && (
          <div role="status" className="rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 p-3 space-y-2 text-xs text-amber-900 dark:text-amber-200">
            <p>These still differ in {left.m}, and stay as in {info.mainName} in the variable font:</p>
            <ul className="space-y-1.5">{unmatched.map(([k, l]) => (
              <li key={k}><b>{l.slice(0, 20).map(labelOf).join(' ')}{l.length > 20 ? '…' : ''}</b>: {LEFT[k]} <button type="button" onClick={() => onShowGlyphs(l)} className="underline">Show {l.length === 1 ? 'it' : 'them'}</button>
                {(k === 'hand' || k === 'far') && <> · <button type="button" disabled={busy} onClick={() => matchAll(left.m, l)} className="underline">Build {l.length === 1 ? 'it' : 'them'} from {l.length === 1 ? 'its' : 'their'} letters there</button></>}</li>
            ))}</ul>
            <Button size="sm" variant="ghost" onClick={() => setLeft(null)}>Close</Button>
          </div>
        )}
        <ul className="divide-y divide-gray-100 dark:divide-gray-800">
          {info.all.map(m => (
            <li key={m.name} className="flex flex-wrap items-center gap-3 py-2 text-xs">
              <span className="w-36 flex items-center gap-1.5"><NameField name={m.name} onName={(to) => change(p => renameMaster(p, m.name, to), `Renamed the master ${m.name}`)} />{m.main && <span className="text-[11px] text-gray-500 dark:text-gray-400">main</span>}</span>
              {info.axes.length ? info.axes.map(a => (
                <span key={a.tag} className="flex items-center gap-1.5 text-gray-500 dark:text-gray-400">{a.name}
                  <NumberField value={m.location[a.tag] ?? a.default} round={false} min={PLACES[a.tag]?.min} max={PLACES[a.tag]?.max} ariaLabel={`${a.name} of ${m.name}`} className="w-16" onChange={(v) => change(p => moveMaster(p, m.name, a.tag, v), `Moved the master ${m.name}`)} />
                </span>
              )) : <span className="text-gray-500 dark:text-gray-400">No axis yet</span>}
              {m.adjust && status[m.name] && <span className="flex items-center gap-2 ml-auto text-amber-700 dark:text-amber-300">Adjusts {plural(status[m.name].same.length + status[m.name].differs.length, 'letter')}<button type="button" onClick={() => apply(p => removeMaster(p, m.name), `Removed the master ${m.name}`)} aria-label={`Remove the master ${m.name}`} className="p-1 [@media(pointer:coarse)]:p-3 rounded text-gray-500 dark:text-gray-400 hover:text-red-600"><Trash2 size={14} /></button></span>}
              {!m.main && !m.adjust && status[m.name] && (
                <span className="flex items-center gap-2 ml-auto">
                  <span className="text-green-700 dark:text-green-400">{status[m.name].same.length} match</span>
                  {status[m.name].differs.length > 0 && <button type="button" onClick={() => onShowGlyphs(status[m.name].differs)} className="text-amber-700 dark:text-amber-300 hover:underline">{status[m.name].differs.length} differ</button>}
                  {status[m.name].none.length > 0 && <button type="button" onClick={() => onShowGlyphs(status[m.name].none)} className="text-gray-500 dark:text-gray-400 hover:underline">{status[m.name].none.length} not drawn</button>}
                  {status[m.name].differs.length > 0 && <Button size="sm" variant="outline" disabled={busy} onClick={() => matchAll(m.name)}><Wand2 size={13} /> Match points</Button>}
                  <button type="button" onClick={() => apply(p => removeMaster(p, m.name), `Removed the master ${m.name}`)} aria-label={`Remove the master ${m.name}`} className="p-1 rounded text-gray-500 dark:text-gray-400 hover:text-red-600"><Trash2 size={14} /></button>
                </span>
              )}
            </li>
          ))}
        </ul>
      </section>
      <AxisLine project={project} apply={apply} />
      <section className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 space-y-3">
        <h3 className="text-sm font-semibold text-gray-900 dark:text-white">Add a master</h3>
        <div className="grid sm:grid-cols-3 gap-3">
          <label className="block"><span className={labelCls}>Name</span><input value={name} onChange={(e) => setName(e.target.value)} className={cn(fieldCls, 'mt-0.5')} /></label>
          <label className="block"><span className={labelCls}>Axis</span>
            <select value={tag} onChange={(e) => { setTag(e.target.value); setValue(PLACES[e.target.value]?.at ?? ''); }} className={cn(fieldCls, 'mt-0.5')}>{axes.map(([t, n]) => <option key={t} value={t}>{n} ({t})</option>)}</select>
          </label>
          <label className="block"><span className={labelCls}>Where on the axis</span><input type="number" min={min} max={max} step="any" value={value} onChange={(e) => setValue(e.target.value)} className={cn(fieldCls, 'mt-0.5')} /></label>
        </div>
        {fresh && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-gray-600 dark:text-gray-300">{info.mainName} stands at
            <NumberField value={main} round={false} min={min} max={max} ariaLabel={`${AXIS_NAMES[tag]} of ${info.mainName}`} className="w-16" onChange={(v) => setMainAt(old => ({ ...old, [tag]: v }))} />
            {tag === 'opsz' && <span className="text-gray-500 dark:text-gray-400">points: the text size it is drawn for. Browsers and Office pick the drawing by the size of the text.</span>}
          </div>
        )}
        {canMake && <label className="flex items-start gap-2 text-xs text-gray-700 dark:text-gray-200 max-md:min-h-10 [@media(pointer:coarse)]:min-h-10" data-made-master><input type="checkbox" checked={made} onChange={e => setMade(e.target.checked)} className="mt-0.5 accent-brand-600" /><span>{`Begin from a made ${name.trim() || 'one'}`}<span className="block text-[11px] text-gray-500 dark:text-gray-400">As Styles makes it: your letters {typed > main ? 'heavier' : 'lighter'}, point for point, to be corrected by hand. Without it the master begins as a copy of {info.mainName}.</span></span></label>}
        {canPen && !adjust && <label className="flex items-start gap-2 text-xs text-gray-700 dark:text-gray-200 max-md:min-h-10 [@media(pointer:coarse)]:min-h-10"><input type="checkbox" checked={byPen} onChange={e => setThick(e.target.checked)} className="mt-0.5 accent-brand-600" /><span>Write it with another pen on the same strokes<span className="block text-[11px] text-gray-500 dark:text-gray-400">{Math.round(share * 100)}% of the letters were written with the brush: they get a thicker or thinner pen, and follow when a stroke is changed. The others are grown.</span></span></label>}
        {info.masters.length > 0 && <label className="flex items-start gap-2 text-xs text-gray-700 dark:text-gray-200 max-md:min-h-10 [@media(pointer:coarse)]:min-h-10"><input type="checkbox" checked={fixes} onChange={e => setFixes(e.target.checked)} className="mt-0.5 accent-brand-600" /><span>Only for small corrections<span className="block text-[11px] text-gray-500 dark:text-gray-400">Every letter there is worked out from the masters around it; what you change in one stays, and only that is kept. For a letter that goes wrong half way.</span></span></label>}
        <div className="flex flex-wrap items-center gap-3">
          <label className="relative inline-flex items-center gap-1.5 rounded text-xs text-brand-700 dark:text-brand-300 cursor-pointer has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-500"><Upload size={14} /> {source ? `Glyphs from ${source.file}` : 'Take its glyphs from a font file (optional)'}
            <input type="file" accept=".ttf,.otf,.woff,.woff2" className="sr-only" onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; pickFile(file); }} />
          </label>
          {source && <button type="button" onClick={() => setSource(null)} className="text-[11px] text-gray-500 dark:text-gray-400 hover:underline">Copy the main master instead</button>}
          <Button size="sm" className="ml-auto" onClick={add} disabled={!name.trim() || !fits}><Plus size={14} /> Add</Button>
        </div>
      </section>
    </div>
  );
};

export default MastersPage;
