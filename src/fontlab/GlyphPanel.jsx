import React, { useState } from 'react';
import { Move, Maximize2, FlipHorizontal2, FlipVertical2, AlignVerticalJustifyEnd, AlignVerticalJustifyStart, Shrink, MoveHorizontal, ArrowUp, ArrowDown, ArrowLeft, ArrowRight, Tag, Layers } from 'lucide-react';
import { Button, Segmented, Section } from '../components/UIComponents';
import { cn, plural } from '../utils/utils';
import { glyphBounds, inkBounds } from './engine/project';
import { transformGlyphs, fitInside, alignGlyphs, setSpacing, setGlyphProps, setUnicodes, decompose } from './engine/edits';
import { charOf, glyphPath, hex, verticalFrame, fieldCls, labelCls, checkRow, checkCls } from './labUtils';

const num = (v, fallback = 0) => { const n = Number(v); return Number.isFinite(n) ? n : fallback; };

const NumberField = ({ label, value, onChange, unit, step = 1, ...rest }) => (
  <label className="block min-w-0">
    <span className={labelCls}>{label}</span>
    <div className="relative mt-0.5">
      <input type="number" inputMode="decimal" step={step} value={value} onChange={(e) => onChange(e.target.value)} className={cn(fieldCls, unit && 'pr-7')} {...rest} />
      {unit && <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-gray-400 pointer-events-none">{unit}</span>}
    </div>
  </label>
);

const ORIGINS = [
  { value: 'base', label: 'Baseline', title: 'Scale and rotate about the middle of the glyph on the baseline' },
  { value: 'center', label: 'Centre', title: 'About the centre of the glyph' },
  { value: 'left', label: 'Left', title: 'About the glyph’s left edge on the baseline' },
];
const originOf = (kind, b) => {
  if (!b) return { ox: 0, oy: 0 };
  if (kind === 'center') return { ox: (b.xMin + b.xMax) / 2, oy: (b.yMin + b.yMax) / 2 };
  if (kind === 'left') return { ox: b.xMin, oy: 0 };
  return { ox: (b.xMin + b.xMax) / 2, oy: 0 };
};

/** The sidebar's Glyph tab: change the selected glyphs, in font units. */
const GlyphPanel = ({ project, selection, apply, onSelectAll }) => {
  const ids = [...selection].filter(i => project.glyphs[i]).sort((a, b) => a - b);
  const one = ids.length === 1 ? ids[0] : null;
  const [move, setMove] = useState({ dx: 0, dy: 0 });
  const [scale, setScale] = useState({ x: 100, y: 100, lock: true });
  const [rotate, setRotate] = useState(0);
  const [origin, setOrigin] = useState('base');
  const [keepSpacing, setKeepSpacing] = useState(true);
  const [edge, setEdge] = useState({ bottom: 0, top: project.os2.sCapHeight || Math.round(project.upm * 0.7) });
  const [width, setWidth] = useState('');
  const [bearings, setBearings] = useState({ lsb: '', rsb: '' });
  const winTop = project.os2.usWinAscent; const winBottom = -project.os2.usWinDescent;

  if (!ids.length) {
    return (
      <div className="px-4 py-6 text-center space-y-2">
        <p className="text-xs text-gray-500 dark:text-gray-400">Pick glyphs in the Glyphs view to move, resize, rotate, line them up or change their spacing. Ctrl or Shift picks more than one.</p>
        {onSelectAll && <Button variant="secondary" size="sm" className="mx-auto" onClick={onSelectAll}>Select every glyph</Button>}
      </div>
    );
  }
  const g = one !== null ? project.glyphs[one] : null;
  const b = one !== null ? glyphBounds(project, one) : null;
  const ink = one !== null ? inkBounds(project, one) : null;
  const frame = verticalFrame(project);
  const what = ids.length === 1 ? (charOf(g) || g.name) : plural(ids.length, 'glyph');
  const run = (label, fn) => apply(fn, `${label} ${what}`);
  const xf = (opts) => (bb) => ({ ...opts, ...originOf(origin, bb) });
  const nudge = (dx, dy) => run('Moved', (p) => transformGlyphs(p, ids, { dx, dy }));

  return (
    <div>
      <div className="px-4 pt-3 pb-3 border-b border-gray-100 dark:border-gray-800/80">
        {g ? (
          <div className="flex gap-3 items-center">
            <svg viewBox={`${Math.min(0, b?.xMin ?? 0) - 40} ${-frame.top - 40} ${Math.max(g.advance, b?.xMax ?? 0) - Math.min(0, b?.xMin ?? 0) + 80} ${frame.top - frame.bottom + 80}`} className="w-20 h-20 rounded-lg bg-gray-50 dark:bg-gray-800/60 shrink-0" aria-hidden="true">
              <line x1={-1e4} x2={1e4} y1={0} y2={0} className="stroke-gray-300 dark:stroke-gray-600" strokeWidth={8} />
              <path d={glyphPath(project, one)} transform="scale(1 -1)" className="fill-gray-900 dark:fill-gray-100" />
            </svg>
            <div className="min-w-0 text-[11px] text-gray-500 dark:text-gray-400 space-y-0.5">
              <div className="text-sm font-semibold text-gray-900 dark:text-white truncate">{charOf(g) || g.name}</div>
              <div className="truncate">{g.name}{g.unicodes.length ? ` · ${g.unicodes.map(hex).join(', ')}` : ' · no code point'}</div>
              <div>Width {g.advance}{b ? ` · left ${Math.round(b.xMin)} · right ${Math.round(g.advance - b.xMax)}` : ''}</div>
              {ink && <div>Bottom {Math.round(ink.yMin)} · top {Math.round(ink.yMax)}</div>}
            </div>
          </div>
        ) : (
          <div className="text-sm font-semibold text-gray-900 dark:text-white">{plural(ids.length, 'glyph')} selected</div>
        )}
      </div>

      <Section id="lab-move" title="Move" icon={Move} dense>
        <div className="grid grid-cols-2 gap-2">
          <NumberField label="Across" unit="u" value={move.dx} onChange={(v) => setMove(m => ({ ...m, dx: v }))} />
          <NumberField label="Up" unit="u" value={move.dy} onChange={(v) => setMove(m => ({ ...m, dy: v }))} />
        </div>
        <div className="flex items-center gap-1.5">
          <Button size="sm" className="flex-1" onClick={() => run('Moved', (p) => transformGlyphs(p, ids, { dx: num(move.dx), dy: num(move.dy) }))} disabled={!num(move.dx) && !num(move.dy)}>Move</Button>
          {[[ArrowLeft, -10, 0, 'Left'], [ArrowDown, 0, -10, 'Down'], [ArrowUp, 0, 10, 'Up'], [ArrowRight, 10, 0, 'Right']].map(([icon, dx, dy, l]) => { const Icon = icon; return (
            <Button key={l} variant="outline" size="icon" onClick={() => nudge(dx, dy)} title={`${l} 10 units`} aria-label={`Move ${l.toLowerCase()} 10 units`}><Icon size={14} /></Button>
          ); })}
        </div>
        <p className="text-[10px] text-gray-500 dark:text-gray-400">Units are the font’s own ({project.upm} to the em). Moving across also moves the glyph within its width.</p>
      </Section>

      <Section id="lab-size" title="Size and rotation" icon={Maximize2} dense>
        <div className="grid grid-cols-2 gap-2">
          <NumberField label="Width" unit="%" value={scale.x} onChange={(v) => setScale(s => ({ ...s, x: v, y: s.lock ? v : s.y }))} />
          <NumberField label="Height" unit="%" value={scale.y} onChange={(v) => setScale(s => ({ ...s, y: v, x: s.lock ? v : s.x }))} />
        </div>
        <label className={checkRow}><input type="checkbox" className={checkCls} checked={scale.lock} onChange={(e) => setScale(s => ({ ...s, lock: e.target.checked, y: e.target.checked ? s.x : s.y }))} /> Keep proportions</label>
        <NumberField label="Rotate (clockwise)" unit="°" value={rotate} onChange={setRotate} />
        <div><span className={labelCls}>About</span><div className="mt-0.5"><Segmented size="xs" value={origin} onChange={setOrigin} options={ORIGINS} /></div></div>
        <label className={checkRow}><input type="checkbox" className={checkCls} checked={keepSpacing} onChange={(e) => setKeepSpacing(e.target.checked)} /> Keep the space on each side</label>
        <Button size="sm" className="w-full" disabled={num(scale.x, 100) === 100 && num(scale.y, 100) === 100 && !num(rotate)} onClick={() => run('Resized', (p) => transformGlyphs(p, ids, xf({ sx: num(scale.x, 100) / 100, sy: num(scale.y, 100) / 100, rotate: -num(rotate) }), { keepSidebearings: keepSpacing }))}>Apply</Button>
        <div className="grid grid-cols-2 gap-1.5">
          <Button variant="outline" size="sm" onClick={() => run('Flipped', (p) => transformGlyphs(p, ids, (bb) => ({ sx: -1, ox: bb ? (bb.xMin + bb.xMax) / 2 : 0 })))}><FlipHorizontal2 size={14} /> Flip across</Button>
          <Button variant="outline" size="sm" onClick={() => run('Flipped', (p) => transformGlyphs(p, ids, (bb) => ({ sy: -1, oy: bb ? (bb.yMin + bb.yMax) / 2 : 0 })))}><FlipVertical2 size={14} /> Flip up-down</Button>
        </div>
      </Section>

      <Section id="lab-align" title="Line up and fit" icon={AlignVerticalJustifyEnd} dense>
        <div className="grid grid-cols-[1fr_auto] gap-2 items-end">
          <NumberField label="Put the bottom at" unit="u" value={edge.bottom} onChange={(v) => setEdge(e => ({ ...e, bottom: v }))} />
          <Button variant="outline" size="sm" onClick={() => run('Lined up', (p) => alignGlyphs(p, ids, 'bottom', num(edge.bottom)))}><AlignVerticalJustifyEnd size={14} /> Bottoms</Button>
          <NumberField label="Put the top at" unit="u" value={edge.top} onChange={(v) => setEdge(e => ({ ...e, top: v }))} />
          <Button variant="outline" size="sm" onClick={() => run('Lined up', (p) => alignGlyphs(p, ids, 'top', num(edge.top)))}><AlignVerticalJustifyStart size={14} /> Tops</Button>
        </div>
        {ids.length > 1 && ids.length <= 60 && (
          <label className="block">
            <span className={labelCls}>Or match one of them</span>
            <select value="" onChange={(e) => { const bb = inkBounds(project, Number(e.target.value)); if (bb) setEdge({ bottom: Math.round(bb.yMin), top: Math.round(bb.yMax) }); }} className={cn(fieldCls, 'mt-0.5')}>
              <option value="">Pick a glyph to copy its bottom and top</option>
              {ids.filter(i => glyphBounds(project, i)).map(i => <option key={i} value={i}>{charOf(project.glyphs[i]) || project.glyphs[i].name}</option>)}
            </select>
          </label>
        )}
        <Button variant="secondary" size="sm" className="w-full" onClick={() => run('Fitted', (p) => fitInside(p, ids, winTop, winBottom))} title={`Moves each glyph inside ${winTop} to ${winBottom}; shrinks it only when it is taller than that`}><Shrink size={14} /> Fit inside the Windows limits</Button>
        <p className="text-[10px] text-gray-500 dark:text-gray-400">Limits: top {winTop}, bottom {winBottom}. Change them in Metrics.</p>
      </Section>

      <Section id="lab-spacing" title="Width and side spacing" icon={MoveHorizontal} dense>
        <div className="grid grid-cols-[1fr_auto] gap-2 items-end">
          <NumberField label="Width" unit="u" value={width} placeholder={g ? String(g.advance) : 'e.g. 600'} onChange={setWidth} />
          <Button size="sm" disabled={width === ''} onClick={() => run('Set the width of', (p) => ids.reduce((acc, gid) => setSpacing(acc, gid, { advance: num(width) }), p))}>Set</Button>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <NumberField label="Left space" unit="u" value={bearings.lsb} placeholder={b ? String(Math.round(b.xMin)) : ''} onChange={(v) => setBearings(s => ({ ...s, lsb: v }))} />
          <NumberField label="Right space" unit="u" value={bearings.rsb} placeholder={b ? String(Math.round(g.advance - b.xMax)) : ''} onChange={(v) => setBearings(s => ({ ...s, rsb: v }))} />
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <Button size="sm" disabled={bearings.lsb === '' && bearings.rsb === ''} onClick={() => run('Respaced', (p) => ids.reduce((acc, gid) => setSpacing(acc, gid, { ...(bearings.lsb !== '' ? { lsb: num(bearings.lsb) } : {}), ...(bearings.rsb !== '' ? { rsb: num(bearings.rsb) } : {}) }), p))}>Set spacing</Button>
          <Button variant="outline" size="sm" onClick={() => run('Centred', (p) => ids.reduce((acc, gid) => { const bb = glyphBounds(acc, gid); if (!bb) return acc; const w = acc.glyphs[gid].advance; return setSpacing(acc, gid, { lsb: Math.round((w - (bb.xMax - bb.xMin)) / 2), advance: w }); }, p))}>Centre</Button>
        </div>
      </Section>

      {g && (
        <Section id="lab-identity" title="Name and code point" icon={Tag} dense defaultOpen={false}>
          <IdentityFields key={one} project={project} gid={one} apply={apply} />
          {g.components?.length > 0 && (
            <div className="space-y-1">
              <p className="text-[11px] text-gray-500 dark:text-gray-400 flex items-center gap-1"><Layers size={12} /> Built from {plural(g.components.length, 'part')} of other glyphs.</p>
              <Button variant="outline" size="sm" className="w-full" onClick={() => apply((p) => decompose(p, one), `Separated ${what} from its parts`)}>Make it a plain outline</Button>
            </div>
          )}
        </Section>
      )}
    </div>
  );
};

const IdentityFields = ({ project, gid, apply }) => {
  const g = project.glyphs[gid];
  const [name, setName] = useState(g.name);
  const [codes, setCodes] = useState(g.unicodes.map(c => c.toString(16).toUpperCase().padStart(4, '0')).join(' '));
  const parsed = codes.trim() ? codes.trim().split(/[\s,]+/).map(t => parseInt(t.replace(/^u\+/i, ''), 16)) : [];
  const valid = parsed.every(c => Number.isInteger(c) && c >= 0 && c <= 0x10FFFF);
  const taken = parsed.filter(c => project.glyphs.some((o, i) => i !== gid && o.unicodes.includes(c)));
  return (
    <div className="space-y-2">
      <label className="block"><span className={labelCls}>Glyph name</span><input value={name} onChange={(e) => setName(e.target.value)} className={cn(fieldCls, 'mt-0.5')} /></label>
      <Button variant="outline" size="sm" className="w-full" disabled={!name.trim() || name === g.name} onClick={() => apply((p) => setGlyphProps(p, gid, { name: name.trim() }), `Renamed ${g.name}`)}>Rename</Button>
      <label className="block"><span className={labelCls}>Code points (hex, space between)</span><input value={codes} onChange={(e) => setCodes(e.target.value)} placeholder="0995" className={cn(fieldCls, 'mt-0.5 font-mono')} /></label>
      {taken.length > 0 && <p className="text-[10px] text-amber-700 dark:text-amber-300">{taken.map(hex).join(', ')} {taken.length === 1 ? 'belongs' : 'belong'} to another glyph and will move here.</p>}
      <Button variant="outline" size="sm" className="w-full" disabled={!valid} onClick={() => apply((p) => setUnicodes(p, gid, parsed), `Changed the code points of ${g.name}`)}>Save code points</Button>
    </div>
  );
};

export default GlyphPanel;
