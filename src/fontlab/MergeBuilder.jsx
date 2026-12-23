import { SCRIPT_BY_ID, mainScriptOf } from './engine/scripts';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import * as opentype from 'opentype.js';
import { ChevronLeft, Combine, ArrowLeftRight } from 'lucide-react';
import { Button, Segmented, OpenFontsButton } from '../components/UIComponents';
import { cn, plural, isVariableFont } from '../utils/utils';
import { compileProject, familyName, styleName, isVariable } from './engine/project';
import { groupCharacters, matchHeight, matchScale, mergeFonts } from './engine/merge';
import { glyphPath, hex, fieldCls, labelCls, panelCls, checkRow, checkCls } from './labUtils';
import { useOpenProjects } from './useOpenProjects';
import { joinedFamily } from './builtNames';

const parseCff = (b) => opentype.parse(b);
const SIZES = [
  { value: 'em', label: 'Em' },
  { value: 'cap', label: 'Capitals' },
  { value: 'x', label: 'x-height' },
];
const SHOWN = 120;


/** Two small drawings of one character, from each font, and which one the joined font uses. */
const Pair = ({ cp, a, b, gidA, gidB, useB, onToggle }) => {
  const box = (p, gid, on) => {
    const top = p.hhea.ascender; const h = top - p.hhea.descender;
    const w = Math.max(p.glyphs[gid]?.advance || p.upm / 2, h * 0.4);
    return (
      <svg viewBox={`0 ${-top} ${w} ${h}`} className={cn('w-9 h-9 rounded-md', on ? 'bg-brand-50 dark:bg-brand-950/60 ring-1 ring-brand-400' : 'opacity-40')} aria-hidden="true">
        <path d={glyphPath(p, gid)} transform="scale(1 -1)" className="fill-gray-900 dark:fill-gray-100" />
      </svg>
    );
  };
  return (
    <button type="button" onClick={onToggle} title={`${hex(cp)}: ${useB ? 'the second font’s' : 'the first font’s'} drawing. Click to switch.`} aria-pressed={useB}
      className="flex items-center gap-0.5 p-1 rounded-lg border border-gray-200 dark:border-gray-700 hover:border-brand-400">
      {box(a, gidA, !useB)}{box(b, gidB, useB)}
    </button>
  );
};

/**
 * Join two fonts: take characters from a second font into a first one (Latin into an Arabic,
 * Devanagari or Bangla font, any script into a Latin font), sized to fit, with the rules that shape and position them.
 */
const MergeBuilder = ({ fontList, openSource, onBuilt, onBack, onOpenFonts }) => {
  const statics = fontList.filter(f => !isVariableFont(f.fontObj));
  const [aId, setAId] = useState(statics[0] ? String(statics[0].id) : '');
  const [bId, setBId] = useState(statics[1] ? String(statics[1].id) : '');
  const [picked, setPicked] = useState(null); // Set of group ids
  const [keepA, setKeepA] = useState(() => new Set()); // characters in both where the first font's drawing stays
  const [size, setSize] = useState('em');
  const [percent, setPercent] = useState(100);
  const [dy, setDy] = useState(0);
  const [family, setFamily] = useState('');
  const [sample, setSample] = useState('');
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState({ family: null, error: null, report: null });

  const projects = useOpenProjects(fontList, [aId, bId], openSource);

  // a font closed while the page is up is no longer chosen
  const isOpen = (id) => fontList.some(f => String(f.id) === id);
  if (aId && !isOpen(aId)) setAId('');
  if (bId && !isOpen(bId)) setBId('');

  const a = projects[aId]; const b = projects[bId];
  // a height one of the fonts doesn't have can't be matched
  const sizes = useMemo(() => SIZES.map((s) => { const no = s.value === 'em' ? null : [a, b].find(p => p && !matchHeight(p, s.value)); return no ? { ...s, disabled: true, title: `${familyName(no)} has no ${s.value === 'cap' ? 'capitals' : 'x-height'} to measure` } : s; }), [a, b]);
  const unreadable = [...new Set([aId, bId])].filter(id => projects[id] === false).map(id => fontList.find(f => String(f.id) === id)?.name).filter(Boolean);
  const pairKey = `${aId}|${bId}`;
  const [seenPair, setSeenPair] = useState('');
  const groups = useMemo(() => (a && b && aId !== bId ? groupCharacters(a, b) : []), [a, b, aId, bId]);
  if (a && b && seenPair !== pairKey) {
    // a new pair of fonts: take what the first font mostly lacks
    setSeenPair(pairKey);
    // a first guess: what the first font mostly lacks, adding only the characters it doesn't have
    const auto = groups.filter(g => g.shared.length < g.cps.length / 2);
    setPicked(new Set(auto.map(g => g.id)));
    setKeepA(new Set(auto.flatMap(g => g.shared)));
    setFamily(joinedFamily(familyName(a), familyName(b)));
  }
  const pickedGroups = groups.filter(g => picked?.has(g.id));
  const take = pickedGroups.flatMap(g => g.cps).filter(cp => !keepA.has(cp));
  const shared = pickedGroups.flatMap(g => g.shared);
  const pct = Math.max(25, Math.min(400, Number(percent) || 100)); // the box holds what was typed, and may be blank
  const scale = a && b ? matchScale(a, b, size) * (pct / 100) : 1;
  const bufferB = fontList.find(f => String(f.id) === bId)?.buffer || null;
  const problem = !a || !b ? null : aId === bId ? 'Pick two different fonts.' : isVariable(a) || isVariable(b) ? 'Pick static fonts. A variable font can make static ones in its Axes view.' : null;
  const gidOf = (p) => { const m = new Map(); p.glyphs.forEach((g, i) => g.unicodes.forEach(cp => m.set(cp, i))); return m; };
  const mapA = useMemo(() => (a ? gidOf(a) : new Map()), [a]);
  const mapB = useMemo(() => (b ? gidOf(b) : new Map()), [b]);

  // a live preview of the joined font
  const faceRef = useRef(null);
  const key = JSON.stringify([pairKey, take.length, [...keepA].sort().join(), size, pct, dy, picked ? [...picked].sort().join() : '']);
  useEffect(() => {
    if (problem || !a || !bufferB || !take.length) return undefined;
    let cancelled = false;
    const t = setTimeout(async () => {
      try {
        const { subsetFont } = await import('../utils/hb');
        const { project, report } = await mergeFonts(a, bufferB, { take, scale, dy: Number(dy) || 0, parseCff, subsetFont });
        const face = new FontFace(`GSXJoin${Date.now()}`, compileProject(project));
        await face.load();
        if (cancelled) return;
        document.fonts.add(face);
        if (faceRef.current) { const old = faceRef.current; setTimeout(() => document.fonts.delete(old), 1000); }
        faceRef.current = face;
        setPreview({ family: face.family, error: null, report });
      } catch (err) { if (!cancelled) setPreview({ family: null, error: err?.message || String(err), report: null }); }
    }, 500);
    return () => { cancelled = true; clearTimeout(t); };
  }, [key, a, bufferB]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { if (faceRef.current) document.fonts.delete(faceRef.current); }, []);

  // a sample in each font's main script, then Latin
  const sampleText = sample || [...new Set([a, b].filter(Boolean).map(mainScriptOf))].map(id => SCRIPT_BY_ID[id]?.sample).filter(Boolean).concat('Hamburgefonstiv 0123 “AVA”').join(' — ');

  const build = async () => {
    setBusy(true);
    try {
      const { subsetFont } = await import('../utils/hb');
      const { project, report } = await mergeFonts(a, bufferB, { take, scale, dy: Number(dy) || 0, family: family.trim() || joinedFamily(familyName(a), familyName(b)), parseCff, subsetFont });
      const bytes = compileProject(project);
      const map = gidOf(project);
      const both = shared.filter(cp => !keepA.has(cp)).map(cp => map.get(cp)).filter(g => g !== undefined);
      await onBuilt(bytes, { name: `${familyName(a)} + ${familyName(b)}`, sourceName: `${fontList.find(f => String(f.id) === aId)?.fileName}, ${fontList.find(f => String(f.id) === bId)?.fileName}`, glyphs: both });
      toast.success(`Joined: ${plural(report.characters, 'character')} from ${familyName(b)}.${report.colours ? ` ${plural(report.colours, 'glyph')} lost ${report.colours === 1 ? 'its' : 'their'} colours.` : ''}${report.taller ? ' The height limits were raised so nothing is cut off on Windows.' : ''}`);
    } catch (err) { console.error(err); toast.error(`Could not join them: ${err?.message || err}`); }
    finally { setBusy(false); }
  };

  const sameName = a && b && [a, b].find(p => familyName(p).toLowerCase() === family.trim().toLowerCase());
  const fontSelect = (value, onChange, label) => (
    <label className="block min-w-0"><span className={labelCls}>{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} className={cn(fieldCls, 'mt-0.5 text-sm')}>
        <option value="">Choose a font</option>
        {statics.map(f => <option key={f.id} value={String(f.id)}>{f.name}{f.projectId ? ' (edited)' : ''} · {f.fileName}</option>)}
      </select>
    </label>
  );

  return (
    <div className="max-w-4xl mx-auto py-2 sm:py-4 space-y-4 animate-fade-in">
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="icon" onClick={onBack} title="Back to the Studio" aria-label="Back to the Studio"><ChevronLeft size={18} /></Button>
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-gray-900 dark:text-white flex items-center gap-2"><Combine size={16} className="text-brand-600 dark:text-brand-400" /> Join two fonts</h2>
          <p className="text-[11px] text-gray-500 dark:text-gray-400">Take characters from a second font into a first one, with the rules that shape and position them.</p>
        </div>
      </div>

      <div className={cn(panelCls, 'p-4 space-y-3')}>
        {statics.length < 2 ? <div className="flex flex-wrap items-center gap-2"><p className="text-xs text-gray-500 dark:text-gray-400">Open at least two static fonts first.</p>{onOpenFonts && <OpenFontsButton onFiles={onOpenFonts} />}</div> : (
          <div className="grid sm:grid-cols-[1fr_auto_1fr] gap-2 items-end">
            {fontSelect(aId, setAId, 'First font: keeps its names, line spacing and its own characters')}
            <Button variant="ghost" size="icon" onClick={() => { setAId(bId); setBId(aId); }} title="Swap the fonts" aria-label="Swap the fonts" className="justify-self-center"><ArrowLeftRight size={16} /></Button>
            {fontSelect(bId, setBId, 'Second font: characters come from here')}
          </div>
        )}
        {statics.length >= 2 && onOpenFonts && <OpenFontsButton onFiles={onOpenFonts} label="Open more fonts" />}
        {problem && <p className="text-xs text-amber-600 dark:text-amber-400">{problem}</p>}
        {unreadable.length > 0 && <p className="text-xs text-amber-600 dark:text-amber-400">{unreadable.join(' and ')} can’t be used here. Choose another font.</p>}
        {(aId && a === undefined) || (bId && b === undefined) ? <p className="text-xs text-gray-500 dark:text-gray-400">Reading the fonts…</p> : null}
      </div>

      {a && b && !problem && (
        <>
          <div className={cn(panelCls, 'p-4 space-y-3')}>
            <h3 className="text-sm font-semibold text-gray-900 dark:text-white">What to take from {familyName(b)}</h3>
            <div className="space-y-1.5">
              {groups.map(g => (
                <label key={g.id} className={checkRow}>
                  <input type="checkbox" className={checkCls} checked={!!picked?.has(g.id)} onChange={(e) => {
                    const on = e.target.checked;
                    setPicked(s => { const n = new Set(s); if (on) n.add(g.id); else n.delete(g.id); return n; });
                    // a group picked by hand comes with the second font's drawings
                    if (on) setKeepA(s => { const n = new Set(s); g.shared.forEach(cp => n.delete(cp)); return n; });
                  }} />
                  <span className="font-medium">{g.label}</span>
                  <span className="text-gray-400">{plural(g.cps.length, 'character')}{g.shared.length ? `, ${g.shared.length.toLocaleString()} also in ${familyName(a)}` : ''}</span>
                </label>
              ))}
            </div>
            <p className="text-[11px] text-gray-500 dark:text-gray-400">Ligatures, alternates, kerning and mark positions of the taken characters come with them. Joiners, the dotted circle and dandas go with the font that shapes Bangla or another Indic script.</p>
          </div>

          {shared.length > 0 && (
            <div className={cn(panelCls, 'p-4 space-y-2')}>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-semibold text-gray-900 dark:text-white flex-1">In both fonts: {plural(shared.length, 'character')}</h3>
                <Button variant="ghost" size="sm" onClick={() => setKeepA(new Set())}>Use all from {familyName(b)}</Button>
                <Button variant="ghost" size="sm" onClick={() => setKeepA(new Set(shared))}>Keep all from {familyName(a)}</Button>
              </div>
              <p className="text-[11px] text-gray-500 dark:text-gray-400">Click a pair to choose its drawing: left is {familyName(a)}, right is {familyName(b)}. To draw a new one or upload an SVG, join first; these characters then open in the Studio.</p>
              <div className="flex flex-wrap gap-1.5">
                {shared.slice(0, SHOWN).map(cp => (
                  <Pair key={cp} cp={cp} a={a} b={b} gidA={mapA.get(cp)} gidB={mapB.get(cp)} useB={!keepA.has(cp)} onToggle={() => setKeepA(s => { const n = new Set(s); if (n.has(cp)) n.delete(cp); else n.add(cp); return n; })} />
                ))}
                {shared.length > SHOWN && <span className="text-[11px] text-gray-400 self-center">and {(shared.length - SHOWN).toLocaleString()} more</span>}
              </div>
            </div>
          )}

          <div className={cn(panelCls, 'p-4 space-y-3')}>
            <h3 className="text-sm font-semibold text-gray-900 dark:text-white">Size and place</h3>
            <div className="flex flex-wrap items-end gap-3">
              <div><span className={labelCls}>Match the size by</span><div className="mt-0.5 w-64 max-w-full"><Segmented ariaLabel="Match the size by" options={sizes} value={size} onChange={setSize} /></div></div>
              <label className="block w-24"><span className={labelCls}>Then scale</span><input type="number" value={percent} min={25} max={400} onChange={(e) => setPercent(e.target.value)} onBlur={() => setPercent(pct)} className={cn(fieldCls, 'mt-0.5')} /></label>
              <label className="block w-28"><span className={labelCls}>Raise (units)</span><input type="number" value={dy} onChange={(e) => setDy(e.target.value)} className={cn(fieldCls, 'mt-0.5')} /></label>
              <span className="text-[11px] text-gray-500 dark:text-gray-400 pb-1.5">{Math.round(scale * (a.upm / b.upm) * 1000) / 10}% of {familyName(b)}’s size</span>
            </div>
            <input value={sample} onChange={(e) => setSample(e.target.value)} placeholder={sampleText} aria-label="Preview text" className={fieldCls} />
            <div className="min-h-[72px] text-gray-900 dark:text-gray-100 break-words leading-normal" style={{ fontFamily: preview.family ? `"${preview.family}"` : undefined, fontSize: 36 }}>
              {preview.family && take.length ? sampleText : <span className="text-xs text-gray-400">{!take.length ? 'Pick something to take.' : preview.error ? `Preview failed: ${preview.error}` : 'Making a preview…'}</span>}
            </div>
          </div>

          <div className={cn(panelCls, 'p-4 space-y-3')}>
            <label className="block max-w-sm"><span className={labelCls}>Family name of the joined font</span><input value={family} onChange={(e) => setFamily(e.target.value)} placeholder={joinedFamily(familyName(a), familyName(b))} className={cn(fieldCls, 'mt-0.5')} /></label>
            {sameName && <p className="text-xs text-amber-600 dark:text-amber-400">{familyName(sameName)} is the name of one of the two fonts. Installed on a computer that has it, the joined font would take its place or not show.</p>}
            <p className="text-[11px] text-gray-500 dark:text-gray-400">It keeps {familyName(a)} {styleName(a)}’s line spacing. Its check shows anything the new characters push outside the line.</p>
            <Button disabled={busy || !take.length || !bufferB} onClick={build}><Combine size={15} /> {busy ? 'Joining…' : `Join ${plural(take.length, 'character')}`}</Button>
          </div>
        </>
      )}
    </div>
  );
};

export default MergeBuilder;
