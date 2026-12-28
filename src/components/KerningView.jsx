import React, { useMemo, useState } from 'react';
import { Columns2, Download, Search } from 'lucide-react';
import { saveAs } from 'file-saver';
import { cn, getVariedGlyph, pathToD, plural, toHex, sanitizeFileName } from '../utils/utils';
import StyleChip from './StyleChip';
import { findingKerningPairs, MAX_PAIRS } from '../utils/kerning';
import { mainCode } from '../utils/codepoints';
import { scriptOf } from '../utils/scriptRuns';
import { useWorked } from '../studio/useWorked';

const PAGE = 240;
// Right-to-left only between letters: Arabic-Indic digits still run left to right
const isRtlLetter = (ch) => !!ch && /\p{L}/u.test(ch) && !!scriptOf(ch)?.rtl;

/** Two glyphs drawn with (solid) and without (red outline) their kerning. */
const PairPreview = ({ font, coords, left, right, value, showGhost, rtl = false }) => {
  const d = useMemo(() => {
    const upm = font.unitsPerEm;
    // In a right-to-left pair the first glyph stands on the right
    const gl = getVariedGlyph(font, font.glyphs.get(rtl ? right : left), coords);
    const gr = getVariedGlyph(font, font.glyphs.get(rtl ? left : right), coords);
    const size = upm;
    const base = font.ascender;
    const kerned = pathToD(gl.getPath(0, base, size), 0) + pathToD(gr.getPath((gl.advanceWidth || 0) + value, base, size), 0);
    const ghost = pathToD(gr.getPath(gl.advanceWidth || 0, base, size), 0);
    const width = (gl.advanceWidth || 0) + Math.max(0, value) + (gr.advanceWidth || 0);
    return { kerned, ghost, width, height: font.ascender - font.descender };
  }, [font, coords, left, right, value, rtl]);
  const pad = font.unitsPerEm * 0.08;
  return (
    <svg viewBox={`${-pad} ${-pad} ${d.width + pad * 2} ${d.height + pad * 2}`} className="w-full h-full" aria-hidden="true">
      {showGhost && <path d={d.ghost} fill="none" stroke="#ef4444" strokeWidth={font.unitsPerEm / 120} strokeDasharray={`${font.unitsPerEm / 50} ${font.unitsPerEm / 80}`} />}
      <path d={d.kerned} fill="currentColor" />
    </svg>
  );
};

/** A pair as text; a space keeps a glyph name apart from what is beside it. */
const pairLabel = (p) => (p.aName || p.bName ? `${p.a} ${p.b}` : `${p.a}${p.b}`);

/** The list by a number of each pair, the smallest first; those of the same number stay as they were. (Quicker than comparing pair with pair.) */
const inOrderOf = (list, key) => {
  const by = new Map(); list.forEach((p) => { const k = key(p); if (by.has(k)) by.get(k).push(p); else by.set(k, [p]); });
  return [...by.keys()].sort((a, b) => a - b).flatMap(k => by.get(k));
};

const NONE = { pairs: [], waiting: true };
const KerningView = ({ fontEntry, coords = null, styleLabel = '' }) => {
  const font = fontEntry.fontObj;
  const [found] = useWorked(function* () {
    // The text of each glyph: its character, or the characters that make a ligature or conjunct
    const seqOf = new Map([...fontEntry.glyphs, ...(fontEntry.removed || [])].filter(g => g.seq).map(g => [g.index, g.seq]));
    const res = yield* findingKerningPairs(font, fontEntry.buffer, (g) => seqOf.get(g));
    const labels = new Map();
    const labelOf = (gid) => {
      if (!labels.has(gid)) {
        const glyph = font.glyphs.get(gid); const u = mainCode(glyph, font);
        const text = u !== undefined ? String.fromCodePoint(u) : seqOf.get(gid);
        labels.set(gid, { text: text ?? (glyph.name || `glyph ${gid}`), isName: text === undefined, encoded: u !== undefined });
      }
      return labels.get(gid);
    };
    // Worked out once: fonts can have hundreds of thousands of pairs
    let unencoded = 0; let n = 0;
    for (const p of res.pairs) {
      const a = labelOf(p.left), b = labelOf(p.right);
      p.a = a.text; p.b = b.text; p.aName = a.isName; p.bName = b.isName;
      if (!a.encoded || !b.encoded) unencoded++;
      if (++n % 512 === 0) yield;
    }
    return { ...res, unencoded, texts: [...labels.values()].map(x => x.text) };
  }, [font, fontEntry]);
  const data = found || NONE; const [filter, setFilter] = useState('');
  const [sort, setSort] = useState('strongest');
  // Alphabetical order: each character's place, worked out once, as comparing the pairs' text takes far longer
  const places = useMemo(() => {
    if (sort !== 'alpha' || !data.texts) return null;
    const { compare } = new Intl.Collator();
    return new Map([...new Set(data.texts)].sort(compare).map((c, i) => [c, i]));
  }, [data, sort]);
  const [showGhost, setShowGhost] = useState(true);
  const [limit, setLimit] = useState(PAGE);

  const filtered = useMemo(() => {
    const text = filter.trim();
    const typed = Array.from(text);
    const chars = new Set(typed.filter(c => c.trim()));
    let list = data.pairs;
    if (typed.length === 2 && typed.every(c => c.trim())) {
      // "AV" (or a doubled pair such as "ff"): exactly that pair
      const [a, b] = typed;
      list = list.filter(p => p.a === a && p.b === b);
    } else if (chars.size) {
      // a conjunct (ক্ষ) or a glyph name is one glyph; other text is the letters it holds
      const whole = typed.length > 1 ? data.pairs.filter(p => p.a === text || p.b === text) : [];
      list = whole.length ? whole : list.filter(p => chars.has(p.a) || chars.has(p.b));
    }
    if (sort === 'strongest') return inOrderOf(list, p => -Math.abs(p.value));
    if (sort === 'tightest') return inOrderOf(list, p => p.value);
    if (sort === 'loosest') return inOrderOf(list, p => -p.value);
    return places ? inOrderOf(list, p => places.get(p.a) * places.size + places.get(p.b)) : list;
  }, [data, places, filter, sort]);

  const exportCsv = () => {
    const rows = [['left', 'right', 'left_codepoint', 'right_codepoint', 'left_glyph', 'right_glyph', 'value_units']];
    filtered.forEach(p => {
      const gl = font.glyphs.get(p.left), gr = font.glyphs.get(p.right);
      const code = (g) => { const u = mainCode(g, font); return u === undefined ? '' : `U+${toHex(u)}`; };
      rows.push([p.aName ? '' : p.a, p.bName ? '' : p.b, code(gl), code(gr), gl.name || p.left, gr.name || p.right, p.value]);
    });
    const csv = rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\r\n');
    saveAs(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }), `${sanitizeFileName(fontEntry.name || 'font')} kerning.csv`);
  };

  return (
    <div className="pb-32 max-w-6xl mx-auto space-y-5 animate-fade-in">
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="text-xs font-semibold uppercase tracking-wider text-brand-600 dark:text-brand-400 flex items-center gap-1.5"><Columns2 size={14} /> Kerning</div>
          <h2 className="text-2xl font-semibold text-gray-900 dark:text-white mt-1 flex items-center flex-wrap gap-2">{fontEntry.name}<StyleChip label={styleLabel} /></h2>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
            {data.pairs.length ? <>{data.pairs.length.toLocaleString()} pair{data.pairs.length === 1 ? '' : 's'} from {data.source}{data.truncated ? ` (the first ${MAX_PAIRS.toLocaleString()})` : ''}{data.unencoded ? `, ${plural(data.unencoded, 'pair')} of them with a glyph that has no character of its own` : ''}. Values are in font units ({font.unitsPerEm} per em).{data.partial ? ' The table is damaged and could not be read in full, so pairs may be missing.' : ''}{styleLabel ? ` They are those of the font’s default style; the letters are drawn in ${styleLabel}.` : ''}</> : data.waiting ? 'Reading the kerning…' : 'This font has no kerning.'}
          </p>
        </div>
      </div>

      {data.pairs.length > 0 && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[10rem] sm:flex-none">
              <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-500 dark:text-gray-400" />
              <input value={filter} onChange={(e) => { setFilter(e.target.value); setLimit(PAGE); }} aria-label="Filter kerning pairs" placeholder="Letters, e.g. A or AV" className="pl-8 pr-3 py-1.5 rounded-lg text-sm bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 w-full sm:w-52" />
            </div>
            <select aria-label="Sort kerning pairs" value={sort} onChange={(e) => { setSort(e.target.value); setLimit(PAGE); }} className="flex-1 sm:flex-none min-w-[9rem] py-1.5 px-2 rounded-lg text-sm bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700">
              <option value="strongest">Strongest first</option>
              <option value="tightest">Tightest (most negative)</option>
              <option value="loosest">Loosest (positive)</option>
              <option value="alpha">Alphabetical</option>
            </select>
            <label className="flex items-center gap-1.5 text-xs text-gray-600 dark:text-gray-300 cursor-pointer">
              <input type="checkbox" checked={showGhost} onChange={(e) => setShowGhost(e.target.checked)} className="rounded text-brand-600 dark:text-brand-400" /> Show unkerned position
            </label>
            <span className="text-xs text-gray-500 dark:text-gray-400 ml-auto">{filtered.length.toLocaleString()} pair{filtered.length === 1 ? '' : 's'}</span>
            <button type="button" onClick={exportCsv} disabled={filtered.length === 0} title={filter ? 'Download the matching pairs as CSV' : 'Download every pair as CSV'} className="flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-40 disabled:pointer-events-none"><Download size={13} /> CSV</button>
          </div>

          {filtered.length === 0 && <p className="text-sm text-gray-500 dark:text-gray-400 py-8 text-center">No kerning pairs match “{filter}”.</p>}
          <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))' }}>
            {filtered.slice(0, limit).map(p => (
              <div key={`${p.left}-${p.right}`} className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 overflow-hidden" title={`${font.glyphs.get(p.left).name || p.left} + ${font.glyphs.get(p.right).name || p.right}`}>
                <div className="h-20 p-2 text-gray-900 dark:text-gray-100"><PairPreview font={font} coords={coords} left={p.left} right={p.right} value={p.value} showGhost={showGhost} rtl={!p.aName && !p.bName && isRtlLetter(p.a) && isRtlLetter(p.b)} /></div>
                <div className="px-2 py-1 border-t border-gray-100 dark:border-gray-800 flex justify-between text-[11px]">
                  <span className="font-medium text-gray-700 dark:text-gray-300 min-w-0 truncate mr-1">{pairLabel(p)}</span>
                  <span className={cn('tabular-nums', p.value < 0 ? 'text-brand-600 dark:text-brand-400' : 'text-amber-700 dark:text-amber-400')}>{p.value > 0 ? '+' : p.value < 0 ? '\u2212' : ''}{Math.abs(p.value)}</span>
                </div>
              </div>
            ))}
          </div>
          {filtered.length > limit && (
            <div className="text-center"><button type="button" onClick={() => setLimit(l => l + PAGE)} className="text-sm font-semibold text-brand-600 dark:text-brand-400 hover:underline">Show more ({(filtered.length - limit).toLocaleString()} left)</button></div>
          )}
        </>
      )}
    </div>
  );
};

export default KerningView;
