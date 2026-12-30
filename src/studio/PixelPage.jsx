// The Proof page's view of small sizes on a low-resolution screen: the line at 9 to 24 pixels, pixel for pixel, as it
// looks without hints and with them. The hints are those of the font as it would be downloaded, and are really run (ttInterp.js).

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { cn } from '../utils/utils';
import { PIXEL_SIZES } from '../fontlab/engine/pixelLine';
import { HINTING, defaultHinting, hintingChoices } from './hinting';
import { fieldCls, labelCls } from './styles';

/** The font as it is downloaded, open for drawing: its tables, its lines and its shaping. */
const openBuilt = async (project, hinting) => {
  const [{ buildFontFile }, { readSfnt }, { hintedFont }, hb, { breath }] = await Promise.all([import('../fontlab/labExport'), import('../fontlab/engine/sfnt'), import('../fontlab/engine/ttInterp'), import('../utils/hb'), import('../fontlab/engine/pieces')]);
  const buffer = await buildFontFile(project, { format: 'ttf', hinting }); await breath(); const { tables } = readSfnt(buffer); const letters = hintedFont(tables); if (!letters) return null; await breath();
  return { letters, buffer, hb: await hb.getHarfBuzz(), layoutLine: hb.layoutLine, upm: project.upm, top: project.hhea?.ascender ?? project.upm * 0.8, bottom: project.hhea?.descender ?? -project.upm * 0.2 };
};

/** One row of pixels, `zoom` times as large. */
const Pixels = ({ row, zoom, label }) => {
  const canvas = useRef(null);
  useEffect(() => {
    const c = canvas.current; if (!c || !row) return; c.width = row.width; c.height = row.height; const ctx = c.getContext('2d', { willReadFrequently: true }); if (!ctx) return; // (made without the graphics card, whose start can hold the page for half a second)
    const px = ctx.createImageData(row.width, row.height); for (let i = 0; i < row.ink.length; i++) px.data[i * 4 + 3] = row.ink[i]; ctx.putImageData(px, 0, 0);
  }, [row]);
  return <canvas ref={canvas} role="img" aria-label={label} className="block max-w-none dark:invert" style={{ width: (row?.width || 1) * zoom, height: (row?.height || 1) * zoom, imageRendering: 'pixelated' }} />;
};

const PixelPage = ({ project, text, rtl = false }) => {
  const choices = useMemo(() => hintingChoices(project).filter(id => id === 'keep' || id === 'auto'), [project]); const [own, setOwn] = useState(null);
  const hinting = choices.includes(own) ? own : choices.includes(defaultHinting(project)) ? defaultHinting(project) : choices[0] || 'none';
  const [zoom, setZoom] = useState(2); const [built, setBuilt] = useState(null); const [rows, setRows] = useState({}); const [failed, setFailed] = useState('');
  useEffect(() => {
    let live = true; const id = setTimeout(async () => {
      try { const font = await openBuilt(project, hinting); if (!live) return; setBuilt(font && { ...font, hinting }); setFailed(font ? '' : 'The font has no letters to draw yet.'); } catch (e) { if (live) setFailed(e.message || 'The font could not be made.'); }
    }, 150);
    return () => { live = false; clearTimeout(id); };
  }, [project, hinting]);
  useEffect(() => {
    if (!built) return undefined; let live = true;
    (async () => {
      const [{ pixelLine }, { breath, inPieces }] = await Promise.all([import('../fontlab/engine/pixelLine'), import('../fontlab/engine/pieces')]); if (!live) return;
      const line = built.layoutLine(built.hb, built.buffer, text || ' ', { fontSize: built.upm }); await breath(); const stop = () => !live;
      for (const px of PIXEL_SIZES) {
        const pair = []; for (const hinted of [false, true]) { const at = built.letters.at(px, { hinted }); await breath(); const row = await inPieces(pixelLine(at, line, built, px), { stop }); if (!live || !row) return; pair.push(row); } // (one size after the other, so that the page stays free)
        setRows(r => ({ ...r, [px]: pair }));
      }
    })().catch((e) => { if (live) setFailed(e.message); });
    return () => { live = false; };
  }, [built, text]);
  const plain = !choices.length; const names = plain ? ['As it is'] : ['Without hints', 'With hints'];
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        {!plain && <label className="block"><span className={cn(labelCls, 'block')}>Hinting</span><select value={hinting} onChange={e => setOwn(e.target.value)} disabled={choices.length < 2} className={cn(fieldCls, 'mt-0.5 !w-56 max-md:h-10 [@media(pointer:coarse)]:h-10 disabled:opacity-80')}>{choices.map(id => <option key={id} value={id}>{HINTING[id].label}</option>)}</select></label>}
        <div role="group" aria-label="How large the pixels are"><span className={cn(labelCls, 'block')}>Pixels</span><div className="mt-0.5 flex rounded-md border border-gray-200 dark:border-gray-700 overflow-hidden">{[1, 2, 3, 4, 6].map(z => <button key={z} type="button" aria-pressed={zoom === z} onClick={() => setZoom(z)} className={cn('h-8 max-md:h-10 [@media(pointer:coarse)]:h-10 min-w-10 px-2 text-xs tabular-nums', zoom === z ? 'bg-brand-600 text-white' : 'text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800')}>{z}×</button>)}</div></div>
      </div>
      <p className="text-xs text-gray-600 dark:text-gray-400">{plain ? 'Every square is one pixel of an ordinary screen. This font is downloaded without hints.' : 'Every square is one pixel of an ordinary screen, with the smoothing Windows uses. Hints line up heights with the pixels and leave widths alone. Macs, phones and sharp screens draw the letters without them.'}</p>
      {failed && <p role="alert" className="text-xs text-red-700 dark:text-red-400">{failed}</p>}
      <div aria-label="The line in pixels" aria-busy={!built || Object.keys(rows).length < PIXEL_SIZES.length} className="rounded-md border border-gray-200 dark:border-gray-800 bg-white dark:bg-black text-black dark:text-white divide-y divide-gray-200 dark:divide-gray-800">
        {PIXEL_SIZES.map(px => (
          <div key={px} className="flex items-start gap-3 px-3 py-2">
            <span className="w-6 shrink-0 text-[11px] tabular-nums text-gray-500 dark:text-gray-400">{px}</span>
            <div className="min-w-0 flex-1 overflow-x-auto custom-scrollbar" dir={rtl ? 'rtl' : 'ltr'}>
              {names.map((name, i) => <div key={name} className="py-0.5">{!plain && px === PIXEL_SIZES[0] && <span dir="ltr" className="block text-[11px] text-gray-500 dark:text-gray-400">{name}</span>}{rows[px] ? <Pixels row={rows[px][i]} zoom={zoom} label={`${name}, ${px} pixels`} /> : <div style={{ height: px * 1.4 * zoom }} />}</div>)}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export default PixelPage;
