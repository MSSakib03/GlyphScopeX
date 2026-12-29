// The Measures page of Info: this font, and any other, measured from the drawings (measureFont.js), side by side; what is
// liked is taken over with one press. And heights for Latin letters beside another script.

import React, { useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { Upload } from 'lucide-react';
import { cn } from '../utils/utils';
import { Button } from '../components/UIComponents';
import { setOS2 } from '../fontlab/engine/edits';
import { openProject, familyName } from '../fontlab/engine/project';
import { sourceOf, setSource } from '../fontlab/engine/source';
import { SCRIPT_BY_ID } from '../fontlab/engine/scripts';
import { besideLatin, inUnits, measuring } from '../fontlab/engine/measureFont';
import { inPieces } from '../fontlab/engine/pieces';
import { useWorked } from './useWorked';
import { BRUSHES, rememberBrush, saveOwnBrush } from '../fontlab/engine/brushes';
import { decodeFontFile } from '../utils/fontLoader';
import { parseCff } from './useProjectDoc';
import { Card } from './pageBits';

const finger = 'max-md:min-h-10 [@media(pointer:coarse)]:min-h-10';
const pen = (m) => (m.pen ? `${m.pen.wide} wide, ${m.pen.thin} thin, held at ${m.pen.angle}°` : 'even strokes: no angle to read');
const ROWS = [
  ['x-height', m => m.xHeight, 'x'], ['Capitals', m => m.capHeight, 'cap'], ['Tall small letters (b d h)', m => m.ascender], ['Below the line (p g)', m => m.descender],
  ['Headline, its top', m => m.headline, 'head'], ['Headline, how thick', m => m.headThick, 'thick'], ['Upright stroke', m => m.stem], ['Level stroke', m => m.bar], ['Thick against thin', m => (m.contrast ? `${m.contrast} to 1` : null)], ['Pen', pen, 'pen'],
];

const MeasurePage = ({ project, apply }) => {
  const [mine = null] = useWorked(() => measuring(project), [project]); const [other, setOther] = useState(null); const [busy, setBusy] = useState(false); const file = useRef(null);
  const theirs = useMemo(() => (other ? inUnits(other.m, project.upm) : null), [other, project.upm]); const beside = useMemo(() => (mine ? besideLatin(project, mine) : null), [project, mine]);
  const load = async (f) => { if (!f) return; setBusy(true); await new Promise((ok) => { setTimeout(ok, 30); }); try { const [face] = await decodeFontFile(await f.arrayBuffer()); const p = await openProject(face.buffer, { parseCff }); setOther({ name: familyName(p) || f.name, m: await inPieces(measuring(p)) }); } catch (err) { console.error(err); toast.error(`${f.name} could not be read as a font.`); } finally { setBusy(false); } };
  const settings = (p, patch) => setSource(p, { settings: { ...(sourceOf(p).settings || {}), ...patch } });
  const take = { x: v => apply(p => setOS2(p, { sxHeight: v }), `x-height ${v}`), cap: v => apply(p => setOS2(p, { sCapHeight: v }), `Capital height ${v}`), head: v => apply(p => settings(p, { headline: v }), `Headline at ${v}`), thick: v => apply(p => settings(p, { headThick: v }), `Headline ${v} thick`),
    pen: () => { const made = saveOwnBrush(`Pen of ${other.name}`, { ...BRUSHES.find(b => b.id === 'broad'), thin: Math.max(4, Math.round((theirs.pen.thin / theirs.pen.wide) * 100)), angle: theirs.pen.angle > 90 ? theirs.pen.angle - 180 : theirs.pen.angle }); if (!made) { toast.error('The brush could not be kept in this browser.'); return; } rememberBrush(made, theirs.pen.wide, project.upm); toast.success(`“${made.name}” is among your own brushes, ${theirs.pen.wide} units wide.`); } };
  const cell = 'px-2 py-1.5 text-xs tabular-nums text-gray-800 dark:text-gray-100';
  return (
    <div className="space-y-4">
      <Card title="Measured from the drawings" text="What the letters really keep to, whatever the font’s numbers say. Open another font beside yours and take over what you like: heights become your guides, the pen becomes a brush of yours. The other font’s letters are not copied.">
        <input ref={file} type="file" accept=".ttf,.otf,.woff,.woff2,font/*" className="hidden" onChange={(e) => { load(e.target.files?.[0]); e.target.value = ''; }} />
        <div className="flex flex-wrap items-center gap-2"><Button size="sm" onClick={() => file.current?.click()} disabled={busy} className={finger}><Upload size={14} /> {busy ? 'Measuring…' : other ? 'Measure another font' : 'Measure a font beside it'}</Button>{mine && !mine.looked && <span className="text-xs text-gray-600 dark:text-gray-300">Nothing is drawn in your font yet: the other font’s heights are a good start.</span>}</div>
        <div className="overflow-x-auto"><table className="w-full text-left" aria-label="Measures">
          <thead><tr className="text-[11px] text-gray-500 dark:text-gray-400"><th className="px-2 py-1 font-medium" /><th className="px-2 py-1 font-medium">Yours</th>{theirs && <th className="px-2 py-1 font-medium">{other.name}</th>}{theirs && <th className="w-24" />}</tr></thead>
          <tbody>{ROWS.map(([name, f, key]) => { const a = mine ? (mine.looked ? f(mine) : null) : '…'; const b = theirs ? f(theirs) : null; if (a === null && b === null) return null; const can = theirs && key && b !== null && (key === 'pen' ? !!theirs.pen : a !== b); return (
            <tr key={name} className="border-t border-gray-100 dark:border-gray-800"><th scope="row" className="px-2 py-1.5 text-xs font-medium text-gray-600 dark:text-gray-300">{name}</th><td className={cell}>{a ?? '–'}</td>{theirs && <td className={cell}>{b ?? '–'}</td>}
              {theirs && <td className="px-2 py-1 text-right">{can && <Button size="xs" variant="outline" onClick={() => take[key](b)} aria-label={`Take over: ${name}`} className={cn('ml-auto', finger)}>{key === 'pen' ? 'Keep as a brush' : 'Take over'}</Button>}</td>}</tr>
          ); })}</tbody>
        </table></div>
        {theirs && <p className="text-[11px] text-gray-500 dark:text-gray-400">In units of your font ({project.upm} to the em); {theirs.looked} letters of {SCRIPT_BY_ID[theirs.script]?.name || 'its script'} were looked at.</p>}
      </Card>
      {beside && (
        <Card title={`Latin letters beside ${beside.name}`} text={`Both should look one size in a line. ${beside.name} letters stand ${beside.body} high here${beside.from === 'drawn' ? ', measured from the drawings' : ' by the line set for them'}; small Latin letters look as large at about ${beside.xHeight}, capitals at about ${beside.capHeight}. A starting point, to be judged by eye.`}>
          <svg viewBox={`0 ${-beside.capHeight * 1.15} ${project.upm * 3} ${beside.capHeight * 1.3}`} className="w-full max-w-md h-24" role="img" aria-label="The heights against each other">
            {[[0, beside.body, beside.name], [1, beside.xHeight, 'x-height'], [2, beside.capHeight, 'Capitals']].map(([i, h, name]) => <g key={name}><rect x={i * project.upm + 40} y={-h} width={project.upm - 120} height={h} className={i ? 'fill-brand-500/25' : 'fill-gray-400/50'} /><text x={i * project.upm + project.upm / 2 - 20} y={-h / 2} textAnchor="middle" fontSize={project.upm * 0.13} className="fill-gray-900 dark:fill-gray-100">{name} {h}</text></g>)}
            {[beside.now.xHeight, beside.now.capHeight].map((h, i) => h > 0 && <line key={i} x1={(i + 1) * project.upm + 20} x2={(i + 2) * project.upm - 60} y1={-h} y2={-h} strokeWidth={project.upm / 70} className="stroke-amber-500" />)}
            <line x1="0" x2={project.upm * 3} y1="0" y2="0" strokeWidth={project.upm / 120} className="stroke-gray-500" />
          </svg>
          <div className="flex flex-wrap items-center gap-2 text-xs text-gray-700 dark:text-gray-200">{beside.fits ? <span>Your heights ({beside.now.xHeight} and {beside.now.capHeight}) fit.</span> : <><span>Now {beside.now.xHeight} and {beside.now.capHeight} (the amber lines).</span><Button size="sm" onClick={() => apply(p => setOS2(p, { sxHeight: beside.xHeight, sCapHeight: beside.capHeight }), 'Latin heights beside the main script')} className={finger}>Use {beside.xHeight} and {beside.capHeight}</Button></>}</div>
        </Card>
      )}
    </div>
  );
};

export default MeasurePage;
