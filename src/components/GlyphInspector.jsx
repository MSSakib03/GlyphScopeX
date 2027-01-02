import React, { useMemo, useState } from 'react';
import { X, ChevronLeft, ChevronRight, Copy, Check, Download, CheckSquare, Square, Type, Image as ImageIcon, Code2, Link2, FlaskConical } from 'lucide-react';
import toast from 'react-hot-toast';
import { cn, isDamagedGlyph, getGlyphInfo, buildGlyphExport, pathToD, svgToPng, toHex, hasUnicode, glyphPathAt, isLightColor, withMinus } from '../utils/utils';
import { Button } from './UIComponents';

const CopyValue = ({ value, disabled }) => {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error('Could not access the clipboard.');
    }
  };
  if (disabled) return null;
  return (
    <button type="button" onClick={copy} className="hover-reveal p-1.5 rounded text-gray-500 dark:text-gray-400 hover:text-brand-600 hover:bg-brand-50 dark:hover:bg-brand-900/40 transition" title="Copy">
      {copied ? <Check size={12} className="text-gray-700 dark:text-gray-200" /> : <Copy size={12} />}
    </button>
  );
};

/** Outline drawn in font units with its metric lines and advance box. */
const MetricsPreview = ({ g, showMetrics, showPoints }) => {
  const data = useMemo(() => {
    const m = g.fontMetrics;
    const upm = m.unitsPerEm;
    const path = glyphPathAt(g, 0, 0, upm); // all colour layers; baseline at y = 0, y grows downwards
    const bbox = path.commands.length ? path.getBoundingBox() : { x1: 0, y1: 0, x2: 0, y2: 0 };
    const adv = g.glyph.advanceWidth || 0;
    const top = Math.min(-m.ascender, bbox.y1);
    const bottom = Math.max(-m.descender, bbox.y2);
    const left = Math.min(0, bbox.x1);
    const right = Math.max(adv, bbox.x2, upm * 0.3);
    const pad = upm * 0.12;
    const side = upm * 0.4; // (room for the names of the lines beside the letter; the same on both sides, and with the lines off, so that the letter stands still)
    // On-curve points, off-curve control points and their handles
    const on = [];
    const off = [];
    const handles = [];
    let last = null;
    path.commands.forEach(c => {
      if (c.type === 'Q') { off.push([c.x1, c.y1]); if (last) handles.push([last, [c.x1, c.y1]]); handles.push([[c.x1, c.y1], [c.x, c.y]]); }
      if (c.type === 'C') { off.push([c.x1, c.y1], [c.x2, c.y2]); if (last) handles.push([last, [c.x1, c.y1]]); handles.push([[c.x2, c.y2], [c.x, c.y]]); }
      if (c.x !== undefined) { if (c.type !== 'Z') on.push([c.x, c.y]); last = [c.x, c.y]; }
    });
    return {
      on, off, handles,
      d: pathToD(path, 1),
      adv, m,
      viewBox: `${left - side} ${top - pad} ${right - left + side * 2} ${bottom - top + pad * 2}`,
      x1: left - side, x2: right + side,
      sw: upm / 400,
    };
  }, [g]);

  const metricLines = [
    [-data.m.ascender, '#10b981', 'ascender', true],
    data.m.capHeight !== undefined && [-data.m.capHeight, '#f97316', 'cap height', true],
    data.m.xHeight !== undefined && [-data.m.xHeight, '#8b5cf6', 'x-height', true],
    [0, '#3b82f6', 'baseline', false],
    [-data.m.descender, '#ef4444', 'descender', true],
  ].filter(Boolean);

  return (
    <svg viewBox={data.viewBox} className="w-full h-full">
      {showMetrics && (
        <g>
          <rect x={0} y={-data.m.ascender} width={data.adv} height={data.m.ascender - data.m.descender} fill="currentColor" className="text-brand-500/5" />
          <line x1={0} x2={0} y1={-data.m.ascender} y2={-data.m.descender} className="stroke-brand-400" strokeWidth={data.sw} />
          <line x1={data.adv} x2={data.adv} y1={-data.m.ascender} y2={-data.m.descender} className="stroke-brand-400" strokeWidth={data.sw} />
          {metricLines.map(([y, color, label, dashed]) => (
            <line key={label} x1={data.x1} x2={data.x2} y1={y} y2={y} stroke={color} strokeWidth={data.sw} strokeDasharray={dashed ? `${data.sw * 6} ${data.sw * 4}` : undefined} />
          ))}
        </g>
      )}
      <path d={data.d} fill="currentColor" className={showPoints ? 'text-gray-900/15 dark:text-gray-100/15' : 'text-gray-900 dark:text-gray-100'} style={{ stroke: showPoints ? 'rgb(var(--brand-500))' : 'none' }} strokeWidth={data.sw * 1.5} />
      {showPoints && (
        <g>
          {data.handles.map(([a, b], i) => <line key={`h${i}`} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} className="stroke-mark/60" strokeWidth={data.sw} />)}
          {data.off.map(([x, y], i) => <circle key={`o${i}`} cx={x} cy={y} r={data.sw * 4} className="fill-paper stroke-mark" strokeWidth={data.sw * 1.2} />)}
          {data.on.map(([x, y], i) => <circle key={`p${i}`} cx={x} cy={y} r={data.sw * 4.5} className="fill-mark" />)}
        </g>
      )}
      {/* Labels go on top of the outline, with a halo in the panel colour so they stay readable */}
      {showMetrics && metricLines.map(([y, , label]) => (
        <text key={label} x={data.x1 + data.sw * 6} y={y - data.sw * 6} fontSize={data.sw * 26} fontFamily={"\"IBM Plex Sans\", ui-sans-serif, system-ui"} strokeWidth={data.sw * 5} strokeLinejoin="round" paintOrder="stroke" className="fill-quiet stroke-gray-50 dark:stroke-gray-900">{label}</text>
      ))}
    </svg>
  );
};

const GlyphInspector = ({
  g, settings, position, total, isSelected, onClose, onPrev, onNext, onToggleSelect, onDownload, exportOptions, onEditInLab,
}) => {
  const [showMetrics, setShowMetrics] = useState(true);
  const [showPoints, setShowPoints] = useState(false);
  const info = useMemo(() => getGlyphInfo(g), [g]);
  const exported = useMemo(() => buildGlyphExport(g, settings, exportOptions), [g, settings, exportOptions]);
  const exportPreview = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(exported.rasterSvg)}`;

  const copyText = async (text, what) => {
    try { await navigator.clipboard.writeText(text); toast.success(`${what} copied.`); }
    catch { toast.error('Could not access the clipboard.'); }
  };

  /** Copy the export PNG as an image, ready to paste into Figma, Word, chats… */
  const copyPng = async () => {
    try {
      // Hand the clipboard a promise: Safari only allows the write while the click is
      // still "active", which an await before clipboard.write() would end.
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': svgToPng(exported.rasterSvg, exported.width, exported.height, 2) })]);
      toast.success('PNG image copied (2x).');
    } catch {
      toast.error('This browser cannot copy images. Use Download instead.');
    }
  };

  // (a picture by its address has no CSS colour to follow: the chosen colours are written out, as in the preview)
  const svgDataUri = () => `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(exported.rasterSvg)))}`;

  const componentName = () => {
    const base = hasUnicode(g) ? `Glyph${toHex(g.unicode)}` : `Glyph${(g.name || g.index).toString().replace(/[^A-Za-z0-9]/g, '')}`;
    return base.replace(/^[^A-Za-z]/, 'G');
  };

  /** A small React component with the glyph as inline SVG. */
  const reactComponent = () => {
    const svg = exported.svg
      .replace(/<\?xml[^>]*>\s*/, '')
      .replace(/\s([a-z]+)-([a-z]+)=/g, (m, a, b) => ` ${a}${b[0].toUpperCase()}${b.slice(1)}=`) // JSX attribute names
      .replace(/\sxmlns:xlink="[^"]*"/, '')
      .replace(/<svg ([^>]*)>/, '<svg $1 {...props}>'); // last, so width / height / className passed in win
    return `export const ${componentName()} = (props) => (\n  ${svg}\n);\n`;
  };

  // Checkerboard behind the export preview: dark when the glyph is light, so a white glyph stays visible
  const darkChecker = settings.renderMode !== 'negative' && isLightColor(settings.color);
  const [checkA, checkB] = darkChecker ? ['rgb(var(--gray-700))', 'rgb(var(--gray-800))'] : ['#e4e6ea', '#ffffff'];
  const checkerStyle = {
    backgroundImage: `linear-gradient(45deg,${checkA} 25%,transparent 25%,transparent 75%,${checkA} 75%),linear-gradient(45deg,${checkA} 25%,transparent 25%,transparent 75%,${checkA} 75%)`,
    backgroundSize: '12px 12px', backgroundPosition: '0 0,6px 6px', backgroundColor: checkB,
  };

  return (
    <aside tabIndex={-1} className="outline-none w-[22rem] max-w-[92vw] shrink-0 h-full border-l border-gray-200 dark:border-gray-800 bg-white/95 dark:bg-gray-900/95 backdrop-blur flex flex-col fixed lg:relative inset-y-0 right-0 z-50 lg:z-30 shadow-2xl lg:shadow-none animate-slide-in" aria-label="Glyph inspector">
      <div className="h-14 px-3 flex items-center gap-1 border-b border-gray-100 dark:border-gray-800 shrink-0">
        <Button variant="ghost" size="icon" onClick={onPrev} disabled={position <= 0} title="Previous glyph (←)"><ChevronLeft size={18} /></Button>
        <div className="flex-1 min-w-0 text-center">
          <div className="text-sm font-semibold tabular-nums text-gray-900 dark:text-white truncate">{g.hex}</div>
          <div className="text-[10px] text-gray-500 dark:text-gray-400 tabular-nums">{(position + 1).toLocaleString()} / {total.toLocaleString()}</div>
        </div>
        <Button variant="ghost" size="icon" onClick={onNext} disabled={position >= total - 1} title="Next glyph (→)"><ChevronRight size={18} /></Button>
        <Button variant="ghost" size="icon" onClick={onClose} title="Close (Esc)"><X size={18} /></Button>
      </div>

      <div className="flex-1 overflow-y-auto custom-scrollbar">
        <div className="p-3 sm:p-4 space-y-4">
          <div className="relative w-full max-w-[42vh] sm:max-w-none mx-auto rounded-2xl border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-950/60 aspect-square p-3">
            <MetricsPreview g={g} showMetrics={showMetrics} showPoints={showPoints} />
            <div className="absolute top-2 right-2 flex gap-1">
              {[['Metrics', showMetrics, setShowMetrics, 'Metric lines (ascender, baseline…)'], ['Points', showPoints, setShowPoints, 'Outline points and curve handles']].map(([label, on, set, title]) => (
                <button key={label} type="button" title={title} aria-pressed={on} onClick={() => set(v => !v)} className={cn("text-[10px] font-semibold px-2.5 py-1.5 rounded-md border transition", on ? "bg-brand-600 text-onpress border-brand-600" : "bg-white dark:bg-gray-800 text-gray-500 dark:text-gray-300 border-gray-200 dark:border-gray-700")}>{label}</button>
              ))}
            </div>
          </div>

          <div>
            <h3 className="text-sm font-semibold text-gray-900 dark:text-white leading-snug">{g.unicodeName}</h3>
            {isDamagedGlyph(g) && <p className="text-xs text-red-600 dark:text-red-400 mt-0.5">The outline of this glyph is damaged in the font file, so it is shown empty.</p>}
            {g.name && g.name !== g.unicodeName && <p className="text-xs text-gray-500 dark:text-gray-400 tabular-nums mt-0.5">{g.name}</p>}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" size="sm" onClick={() => onDownload(g, 'svg')}><Download size={13} /> SVG</Button>
            <Button variant="outline" size="sm" onClick={() => onDownload(g, 'png')}><Download size={13} /> PNG</Button>
            <Button variant="outline" size="sm" onClick={() => copyText(exported.svg, 'SVG code')}><Copy size={13} /> SVG code</Button>
            <Button variant="outline" size="sm" onClick={() => copyText(info.char, 'Character')} disabled={!info.char}><Type size={13} /> Character</Button>
            <Button variant="outline" size="sm" onClick={copyPng} title="Copy the PNG image to the clipboard"><ImageIcon size={13} /> Copy PNG</Button>
            <Button variant="outline" size="sm" onClick={() => copyText(svgDataUri(), 'Data URI')} title="SVG as a data: URI for CSS or HTML"><Link2 size={13} /> Data URI</Button>
            <Button variant="outline" size="sm" className="col-span-2" onClick={() => copyText(reactComponent(), 'React component')} title="Inline SVG wrapped in a React component"><Code2 size={13} /> Copy as React component</Button>
            {onEditInLab && <Button variant="outline" size="sm" className="col-span-2" onClick={onEditInLab} title="Draw, space and kern this glyph in the Studio"><FlaskConical size={13} /> Edit in Studio</Button>}
          </div>
          <Button variant={isSelected ? 'primary' : 'secondary'} size="sm" className="w-full" onClick={onToggleSelect}>
            {isSelected ? <CheckSquare size={14} /> : <Square size={14} />} {isSelected ? 'Selected' : 'Add to selection'}
          </Button>

          <section>
            <h4 className="text-[11px] font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-1.5">Character</h4>
            <dl className="rounded-xl border border-gray-100 dark:border-gray-800 divide-y divide-gray-100 dark:divide-gray-800 overflow-hidden">
              {info.rows.map(([label, value, copyable]) => (
                <div key={label} className="group flex items-center gap-2 px-3 py-1.5 text-xs">
                  <dt className="w-24 shrink-0 text-gray-500 dark:text-gray-400">{label}</dt>
                  <dd className="flex-1 min-w-0 flex items-center gap-2 tabular-nums text-gray-800 dark:text-gray-200">
                    <span className="flex-1 min-w-0 break-all">{value || '—'}</span>
                    <CopyValue value={value} disabled={!copyable || !value || value === '—'} />
                  </dd>
                </div>
              ))}
            </dl>
          </section>

          <section>
            <h4 className="text-[11px] font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-1.5">Metrics (font units)</h4>
            <dl className="rounded-xl border border-gray-100 dark:border-gray-800 divide-y divide-gray-100 dark:divide-gray-800 overflow-hidden">
              {info.metrics.map(([label, value]) => (
                <div key={label} className="flex items-center gap-2 px-3 py-1.5 text-xs">
                  <dt className="w-28 shrink-0 text-gray-500 dark:text-gray-400">{label}</dt>
                  <dd className="flex-1 tabular-nums text-gray-800 dark:text-gray-200">{withMinus(value)}</dd>
                </div>
              ))}
            </dl>
          </section>

          <section>
            <h4 className="text-[11px] font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-1.5">Export preview ({exported.width}×{exported.height})</h4>
            <div className="rounded-xl border border-gray-100 dark:border-gray-800 p-3 flex justify-center" style={checkerStyle}>
              <img src={exportPreview} alt={`Export preview of ${g.hex}`} className="max-h-32 w-auto" style={{ aspectRatio: `${exported.width}/${exported.height}` }} />
            </div>
          </section>
        </div>
      </div>
    </aside>
  );
};

export default GlyphInspector;
