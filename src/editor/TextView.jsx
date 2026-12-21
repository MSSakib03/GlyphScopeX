import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ListPlus, Ruler, MoveHorizontal, Columns2, Sparkles } from 'lucide-react';
import { Button } from '../components/UIComponents';
import { cn } from '../utils/utils';
import { glyphBounds } from '../fontlab/engine/project';
import { setSpacing } from '../fontlab/engine/edits';
import { pushTextHistory, sourceOf } from '../fontlab/engine/source';
import { glyphPath, verticalFrame, fieldCls, charOf } from '../fontlab/labUtils';
import GlyphEditor from '../fontlab/GlyphEditor';
import { parseEditText, layoutEditText, TEXT_PRESETS } from './textLine';
import { kernFor, setKern } from '../fontlab/engine/kerning';
import { autoSpace, opticalKern } from '../fontlab/engine/spacing';
import NumberField from './NumberField';
import toast from 'react-hot-toast';
import { useT } from '../fontlab/i18n';

const hasBangla = (p) => p.glyphs.some(g => g.unicodes.some(cp => cp >= 0x980 && cp <= 0x9FF));

/**
 * FontLab's Glyph window: a line of text set in the font being made, with one glyph open for
 * drawing and its neighbours around it. Spacing is shown under every glyph and can be changed from
 * the keyboard; kerning shows between glyphs.
 */
const TextView = ({ project, apply, buffer, current, setCurrent, refProject, refOptions, refId, setRefId, family, loadFont, checksOff = null }) => {
  const tr = useT();
  const history = sourceOf(project).textHistory || [];
  const [text, setText] = useState(() => history[0] || (hasBangla(project) ? 'ক/?ক ব/?ব' : 'HH/?HH nn/?nn'));
  const [histAt, setHistAt] = useState(-1);
  const [showMetrics, setShowMetrics] = useState(true);
  const [kerning, setKerning] = useState(false);
  const [exception, setException] = useState(false);
  const [spaceOpen, setSpaceOpen] = useState(false);
  const [shaper, setShaper] = useState(null); // { hb, layoutLine } once HarfBuzz has loaded
  const stripRef = useRef(null);
  useEffect(() => {
    let live = true;
    import('../utils/hb').then(async (m) => { const hb = await m.getHarfBuzz(); if (live) setShaper({ hb, layoutLine: m.layoutLine }); }).catch(() => {});
    return () => { live = false; };
  }, []);

  const names = useMemo(() => new Map(project.glyphs.map((g, i) => [g.name, i])), [project]);
  // Pick a glyph to edit when none is: the first one in the text
  const runs = useMemo(() => parseEditText(text, names, current), [text, names, current]);
  const layout = useMemo(() => {
    const layoutFn = shaper && buffer ? (t) => shaper.layoutLine(shaper.hb, buffer, t, { fontSize: project.upm }) : null;
    return layoutEditText(runs, project, layoutFn);
  }, [runs, project, shaper, buffer]);

  const items = layout.items;
  const curIndex = Math.max(0, items.findIndex(it => it.gid === current));
  useEffect(() => {
    if ((current === null || current === undefined) && items.length) setCurrent(items.find(it => it.gid > 0)?.gid ?? items[0].gid);
  }, [current, items, setCurrent]);

  const frame = useMemo(() => verticalFrame(project), [project]);
  const lineH = frame.top - frame.bottom;

  const commitText = (t) => { apply((p) => pushTextHistory(p, t), 'Remembered the text'); };
  const step = (d) => {
    if (!items.length) return;
    const at = items.findIndex(it => it.gid === current);
    const next = items[(Math.max(0, at) + d + items.length) % items.length];
    if (next) setCurrent(next.gid);
  };
  const space = (gid, side, delta) => {
    const g = project.glyphs[gid];
    const b = glyphBounds(project, gid);
    if (!b) { apply((p) => setSpacing(p, gid, { advance: Math.max(0, g.advance + delta) }), `Changed the width of ${g.name}`); return; }
    const lsb = Math.round(b.xMin); const rsb = Math.round(g.advance - b.xMax);
    if (side === 'l') apply((p) => setSpacing(p, gid, { lsb: lsb + delta, rsb }), `Changed the left side of ${g.name}`);
    else if (side === 'r') apply((p) => setSpacing(p, gid, { lsb, rsb: rsb + delta }), `Changed the right side of ${g.name}`);
    else apply((p) => setSpacing(p, gid, { lsb: lsb + delta, rsb: rsb - delta }), `Moved ${g.name} inside its width`);
  };
  // the pair after the open glyph, for kerning
  const pairAt = items[curIndex] && items[curIndex].gid === current && items[curIndex + 1] && items[curIndex + 1].line === items[curIndex].line ? curIndex : -1;
  const pair = pairAt >= 0 ? { left: project.glyphs[items[pairAt].gid], right: project.glyphs[items[pairAt + 1].gid], shown: items[pairAt].kern } : null;
  const own = pair ? kernFor(project, pair.left.name, pair.right.name) : null;
  const kernBy = (delta) => { if (!pair) return; apply((p) => setKern(p, pair.left.name, pair.right.name, kernFor(p, pair.left.name, pair.right.name).value + delta, { exception }), `Kerned ${pair.left.name} ${pair.right.name}`); };
  const kernTo = (v) => { if (!pair) return; apply((p) => setKern(p, pair.left.name, pair.right.name, v, { exception }), `Kerned ${pair.left.name} ${pair.right.name}`); };
  const refName = hasBangla(project) && project.glyphs.some(g => g.unicodes.includes(0x995)) ? 0x995 : 0x6E;
  const refGid = Math.max(0, project.glyphs.findIndex(g => g.unicodes.includes(refName)) >= 0 ? project.glyphs.findIndex(g => g.unicodes.includes(refName)) : project.glyphs.findIndex(g => g.unicodes.includes(0x48)));
  const autoKernLine = () => {
    const pairs = [];
    for (let i = 0; i < items.length - 1; i++) if (items[i].line === items[i + 1].line && items[i].gid > 0 && items[i + 1].gid > 0) pairs.push([items[i].gid, items[i + 1].gid]);
    if (!pairs.length || refGid <= 0) { toast('Nothing to kern here.'); return; }
    apply((p) => {
      const target = -opticalKern(p, refGid, refGid, { target: 0 }) ;
      let q = p;
      pairs.forEach(([a, b]) => {
        const base = kernFor(q, q.glyphs[a].name, q.glyphs[b].name).value;
        const k = opticalKern(q, a, b, { target }) + base;
        if (Math.abs(k) >= 5) q = setKern(q, q.glyphs[a].name, q.glyphs[b].name, k);
      });
      return q;
    }, 'Kerned the text automatically');
  };
  const autoSpaceGlyphs = (which, factor) => {
    const gids = which === 'one' ? [current] : [...new Set(items.map(it => it.gid))].filter(g => g > 0);
    if (refGid <= 0) { toast.error('The font needs an n, H or ক to space against.'); return; }
    try {
      apply((p) => autoSpace(p, gids, { ref: refGid, factor }).project, which === 'one' ? `Spaced ${project.glyphs[current].name} automatically` : 'Spaced the text automatically');
    } catch (err) { toast.error(err.message); }
    setSpaceOpen(false);
  };
  const onStripKey = (e) => {
    if (current === null) return;
    const k = e.shiftKey ? 10 : 1;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      const d = e.key === 'ArrowLeft' ? -1 : 1;
      if (kerning && (e.ctrlKey || e.metaKey) && pair) { e.preventDefault(); kernBy(d * k); }
      else if ((e.ctrlKey || e.metaKey) && e.altKey) { e.preventDefault(); space(current, 'shift', d * k); }
      else if (e.ctrlKey || e.metaKey) { e.preventDefault(); space(current, 'l', d * k); }
      else if (e.altKey) { e.preventDefault(); space(current, 'r', d * k); }
      else { e.preventDefault(); step(d); }
    }
  };

  // Neighbours of the open glyph in the line, for the drawing area
  const neighbors = useMemo(() => {
    const it = items[curIndex];
    if (!it || it.gid !== current) return null;
    return items.filter((x, i) => x.line === it.line && i !== curIndex && Math.abs(x.x - it.x) < project.upm * 3)
      .map(x => ({ gid: x.gid, x: x.x - it.x, advance: x.advance, path: glyphPath(project, x.gid) }));
  }, [items, curIndex, current, project]);

  // Strip geometry: lines stacked, scaled to fit the height
  const widthOf = (line) => { const l = items.filter(it => it.line === line); return l.length ? Math.max(...l.map(it => it.x + it.advance + it.kern)) : 0; };
  const maxW = Math.max(project.upm, ...Array.from({ length: layout.lines }, (_, i) => widthOf(i)));
  const pad = project.upm * 0.1;
  // text under the glyphs is sized in screen pixels: the strip is about 110 px a line
  const linePx = 130;
  const unitsPerPx = lineH / (linePx - (showMetrics ? 30 : 14));
  const fs = 11 * unitsPerPx;
  const rowH = lineH + (showMetrics ? fs * 2.6 : fs * 1.3);
  const vbH = rowH * layout.lines;
  const stripPx = vbH / unitsPerPx;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <input
          value={text} onChange={(e) => { setText(e.target.value); setHistAt(-1); }}
          onBlur={() => commitText(text)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commitText(text); stripRef.current?.focus(); } }}
          placeholder="Type text; /name for any glyph, /? for the open glyph" aria-label="Text to edit in"
          className={cn(fieldCls, 'flex-1 min-w-[200px] text-base py-1.5')}
        />
        <Button variant="ghost" size="icon" disabled={histAt + 1 >= history.length} onClick={() => { const i = histAt + 1; setHistAt(i); setText(history[i]); }} title="Earlier text" aria-label="Earlier text"><ChevronLeft size={16} /></Button>
        <Button variant="ghost" size="icon" disabled={histAt <= 0} onClick={() => { const i = histAt - 1; setHistAt(i); setText(history[i]); }} title="Later text" aria-label="Later text"><ChevronRight size={16} /></Button>
        <select aria-label="Ready-made texts" value="" onChange={(e) => { if (e.target.value) { setText(e.target.value); commitText(e.target.value); } }} className={cn(fieldCls, 'w-auto max-w-[12rem] py-1.5')}>
          <option value="">{tr('Texts…')}</option>
          {TEXT_PRESETS.filter(t => t.script !== 'beng' || hasBangla(project)).map(t => <option key={t.label} value={t.text}>{t.label}</option>)}
        </select>
        {current !== null && <Button variant="ghost" size="sm" onClick={() => { const n = project.glyphs[current]; const add = charOf(n) || `/${n.name} `; setText(t => `${t}${add}`); }} title="Add the open glyph to the text"><ListPlus size={15} /> <span className="hidden md:inline">{tr('Add glyph')}</span></Button>}
        <Button variant={showMetrics ? 'secondary' : 'ghost'} size="sm" aria-pressed={showMetrics} onClick={() => setShowMetrics(v => !v)} title="Show the spacing under each glyph"><Ruler size={15} /> <span className="hidden md:inline">{tr('Spacing')}</span></Button>
        <Button variant={kerning ? 'secondary' : 'ghost'} size="sm" aria-pressed={kerning} onClick={() => setKerning(v => !v)} title="Kerning: change the space between the open glyph and the next"><Columns2 size={15} /> <span className="hidden md:inline">{tr('Kerning')}</span></Button>
        <div className="relative">
          <Button variant={spaceOpen ? 'secondary' : 'ghost'} size="sm" aria-expanded={spaceOpen} onClick={() => setSpaceOpen(v => !v)} title="Space or kern automatically, by the white space around each glyph"><Sparkles size={15} /> <span className="hidden md:inline">{tr('Auto')}</span></Button>
          {spaceOpen && (
            <div className="absolute right-0 z-40 mt-1 w-72 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-xl p-3 space-y-2 text-xs">
              <p className="text-gray-500 dark:text-gray-400">Measures the white space beside each glyph and matches it to <b className="text-gray-800 dark:text-gray-100">{refGid > 0 ? (charOf(project.glyphs[refGid]) || project.glyphs[refGid].name) : '—'}</b>. Undo puts it back.</p>
              <div className="grid grid-cols-2 gap-1.5">
                <Button size="xs" variant="secondary" disabled={current === null} onClick={() => autoSpaceGlyphs('one', 1)}>Space the open glyph</Button>
                <Button size="xs" variant="secondary" onClick={() => autoSpaceGlyphs('all', 1)}>Space the text</Button>
                <Button size="xs" variant="ghost" onClick={() => autoSpaceGlyphs('all', 0.85)}>Tighter</Button>
                <Button size="xs" variant="ghost" onClick={() => autoSpaceGlyphs('all', 1.15)}>Looser</Button>
              </div>
              <Button size="xs" className="w-full" onClick={() => { setSpaceOpen(false); autoKernLine(); }}>Kern the pairs in the text</Button>
            </div>
          )}
        </div>
      </div>
      {kerning && (
        <div className="flex flex-wrap items-end gap-2 rounded-xl border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-900/60 px-3 py-2 text-xs">
          {pair ? (
            <>
              <span className="self-center text-base text-gray-900 dark:text-gray-100">{charOf(pair.left) || pair.left.name}{charOf(pair.right) || pair.right.name}</span>
              <NumberField className="w-24" label="Kerning" value={own.value} onChange={kernTo} title="Type a value; Ctrl+arrows in the text change it by 1, with Shift by 10" />
              <span className="self-center text-gray-500 dark:text-gray-400">{own.key ? `set on ${own.key.replace(/@kern[12]\./g, 'group ').replace('|', ' + ')}` : 'not kerned yet'}{pair.shown !== own.value ? ` · ${pair.shown} with the font's own kerning` : ''}</span>
              <label className="self-center flex items-center gap-1.5 cursor-pointer"><input type="checkbox" className="rounded text-brand-600" checked={exception} onChange={(e) => setException(e.target.checked)} /> Only these two glyphs (not their groups)</label>
              <Button size="xs" variant="ghost" onClick={() => kernTo(0)} disabled={!own.value}>Remove</Button>
            </>
          ) : <span className="text-gray-500 dark:text-gray-400">Open a glyph that has another glyph after it in the text to kern that pair.</span>}
        </div>
      )}

      {/* the line, shaped by HarfBuzz; click a glyph to open it */}
      <div
        ref={stripRef} tabIndex={0} onKeyDown={onStripKey}
        aria-label="The text. Left and right arrows open the next glyph; Ctrl+arrows change its left side, Alt+arrows its right side, Ctrl+Alt+arrows move it inside its width; Shift for 10 units."
        className="rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 overflow-x-auto custom-scrollbar focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
      >
        <svg viewBox={`${-pad} 0 ${maxW + 2 * pad} ${vbH}`} style={{ height: stripPx, minWidth: '100%', width: `${Math.max(100, (maxW + 2 * pad) / unitsPerPx)}px` }} className="block" role="img" aria-label={`The text set in the font: ${text}`}>
          {items.map((it, i) => {
            const y0 = it.line * rowH;
            const base = y0 + frame.top;
            const on = it.gid === current && i === curIndex;
            const b = glyphBounds(project, it.gid);
            const g = project.glyphs[it.gid];
            return (
              <g key={i} onClick={() => setCurrent(it.gid)} className="cursor-pointer">
                <rect x={it.x} y={y0} width={Math.max(1, it.advance)} height={lineH} className={on ? 'fill-brand-500/10' : 'fill-transparent hover:fill-gray-500/5'} />
                {on && <rect x={it.x} y={y0} width={Math.max(1, it.advance)} height={lineH} className="fill-none stroke-brand-500/60" strokeWidth={project.upm / 200} />}
                <path d={glyphPath(project, it.gid)} transform={`translate(${it.x} ${base - it.y}) scale(1 -1)`} className={on ? 'fill-brand-700 dark:fill-brand-300' : 'fill-gray-900 dark:fill-gray-100'} />
                {it.kern !== 0 && i < items.length - 1 && (
                  <text x={it.x + it.advance + it.kern / 2} y={y0 + lineH + fs} fontSize={fs} textAnchor="middle" className={it.kern < 0 ? 'fill-sky-600 dark:fill-sky-400' : 'fill-amber-600 dark:fill-amber-400'}>{it.kern}</text>
                )}
                {showMetrics && on && (
                  <text x={it.x + it.advance / 2} y={y0 + lineH + fs * 2.2} fontSize={fs * 0.9} textAnchor="middle" className={on ? 'fill-brand-600 dark:fill-brand-300' : 'fill-gray-400 dark:fill-gray-500'}>
                    {b ? `${Math.round(b.xMin)} · ${g.advance} · ${Math.round(g.advance - b.xMax)}` : g.advance}
                  </text>
                )}
              </g>
            );
          })}
          {!items.length && <text x={0} y={frame.top} fontSize={project.upm * 0.12} className="fill-gray-400">Type some text above.</text>}
        </svg>
      </div>
      <p className="flex items-center gap-1.5 text-[11px] text-gray-500 dark:text-gray-400"><MoveHorizontal size={12} className="shrink-0" /> Click a glyph to open it. In the text: arrows open the next glyph; {navigator.platform?.includes('Mac') ? '⌘' : 'Ctrl'}+arrows change its left side, Alt+arrows its right side (Shift for 10). The numbers under the open glyph are its left side · width · right side; blue and amber numbers between glyphs are kerning.</p>

      {current !== null && project.glyphs[current] && (
        <GlyphEditor
          key={current} compact project={project} gid={current} apply={apply} onClose={() => {}} onStep={step}
          neighbors={neighbors} onPickNeighbor={(gid) => setCurrent(gid)} checksOff={checksOff}
          refProject={refProject} refName={refOptions.find(o => o.id === refId)?.name || ''} refOptions={refOptions} refId={refId} setRefId={setRefId} family={family} loadFont={loadFont}
        />
      )}
    </div>
  );
};

export default TextView;
