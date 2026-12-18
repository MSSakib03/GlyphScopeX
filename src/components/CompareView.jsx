import React, { useEffect, useMemo, useState } from 'react';
import { GitCompare, X, Copy, ArrowLeftRight } from 'lucide-react';
import toast from 'react-hot-toast';
import { cn, capAndXHeight } from '../utils/utils';
import { findBlockIndex } from '../utils/fontLoader';
import { featureLabel } from '../utils/typeTester';

const codepointsOf = (font) => {
  const set = new Set();
  // Glyph 0 (.notdef) is the missing-glyph box, even where the cmap points characters at it
  for (let i = 1; i < font.glyphs.length; i++) {
    const g = font.glyphs.get(i);
    (g.unicodes?.length ? g.unicodes : g.unicode !== undefined ? [g.unicode] : []).forEach(u => set.add(u));
  }
  return set;
};

const featuresOf = (font) => {
  const tags = new Set();
  ['gsub', 'gpos'].forEach(t => (font.tables[t]?.features || []).forEach(f => tags.add(f.tag)));
  return tags;
};

/** Registers the font file so the browser shapes the preview text (GSUB/GPOS). */
const useFace = (entry) => {
  const [family, setFamily] = useState(null);
  useEffect(() => {
    if (!entry) return undefined;
    let cancelled = false;
    const name = `gsx-cmp-${entry.id}`;
    const face = new FontFace(name, entry.buffer.slice(0));
    // false: the browser refused the file, so the preview is drawn in a system font
    face.load().then(() => { if (!cancelled) { document.fonts.add(face); setFamily(name); } }).catch(() => { if (!cancelled) setFamily(false); });
    return () => { cancelled = true; document.fonts.delete(face); setFamily(null); };
  }, [entry]);
  return family;
};

const Stat = ({ label, value, tone }) => (
  <div className={cn('rounded-xl border px-4 py-3', tone)}>
    <div className="text-2xl font-semibold tabular-nums">{value.toLocaleString()}</div>
    <div className="text-xs mt-0.5 opacity-80">{label}</div>
  </div>
);

/**
 * Text set in the font, with characters the font lacks shown as red boxes (instead of
 * silently borrowing them from a system font). Supported runs stay intact for shaping.
 */
const TextWithMissing = ({ text, cps }) => {
  const runs = [];
  Array.from(text).forEach(ch => {
    const cp = ch.codePointAt(0);
    const ok = /\s/.test(ch) || cps.has(cp) || (cp >= 0x200B && cp <= 0x200D) || (cp >= 0xFE00 && cp <= 0xFE0F);
    const last = runs[runs.length - 1];
    if (last && last.ok === ok) last.text += ch; else runs.push({ ok, text: ch });
  });
  return runs.map((r, i) => (r.ok ? <React.Fragment key={i}>{r.text}</React.Fragment> : (
    <span key={i} title={`Not in this font: ${Array.from(r.text).map(c => `U+${c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}`).join(' ')}`}>
      {Array.from(r.text).map((c, k) => <span key={k} className="inline-block align-baseline w-[0.55em] h-[0.75em] mx-[0.03em] border border-dashed border-red-400 bg-red-50/60 dark:bg-red-950/30 rounded-[2px]" />)}
    </span>
  )));
};

const DEFAULT_TEXT = 'Hamburgefonstiv 0123456789\nবাংলা যুক্তাক্ষর: ক্ষ জ্ঞ ন্ত্র';

const CompareView = ({ fontList, activeId, unicodeBlocks, onClose }) => {
  const others = fontList.filter(f => f.id !== activeId);
  const [aId, setAId] = useState(activeId);
  const [bId, setBId] = useState(others[0]?.id ?? activeId);
  const [text, setText] = useState(DEFAULT_TEXT);
  const [size, setSize] = useState(48);
  const [onlyDiff, setOnlyDiff] = useState(true);
  // A font closed while this view is open: fall back to fonts still open, and never the same one twice
  const a = fontList.find(f => f.id === aId) || fontList.find(f => f.id === activeId) || fontList[0];
  const b = fontList.find(f => f.id === bId && f.id !== a.id) || fontList.find(f => f.id !== a.id) || a;
  const famA = useFace(a);
  const famB = useFace(b);

  const data = useMemo(() => {
    const ca = codepointsOf(a.fontObj);
    const cb = codepointsOf(b.fontObj);
    const onlyA = [...ca].filter(c => !cb.has(c)).sort((x, y) => x - y);
    const onlyB = [...cb].filter(c => !ca.has(c)).sort((x, y) => x - y);
    const shared = ca.size - onlyA.length;
    const rows = [];
    if (unicodeBlocks?.length) {
      const byBlock = new Map();
      const bump = (cp, key) => {
        // Binary search: a linear find() per code point froze the page on CJK fonts
        const bl = unicodeBlocks[findBlockIndex(unicodeBlocks, cp)];
        const name = bl ? bl.name : 'Other';
        if (!byBlock.has(name)) byBlock.set(name, { name, start: bl ? bl.start : Infinity, a: 0, b: 0, onlyA: [], onlyB: [] });
        const r = byBlock.get(name);
        r[key]++;
        return r;
      };
      ca.forEach(cp => { const r = bump(cp, 'a'); if (!cb.has(cp)) r.onlyA.push(cp); });
      cb.forEach(cp => { const r = bump(cp, 'b'); if (!ca.has(cp)) r.onlyB.push(cp); });
      rows.push(...[...byBlock.values()].sort((x, y) => x.start - y.start));
    }
    const fa = featuresOf(a.fontObj), fb = featuresOf(b.fontObj);
    const os2 = (f) => f.tables.os2 || {};
    const metric = (label, get) => [label, get(a.fontObj), get(b.fontObj)];
    const metrics = [
      metric('Glyphs', f => f.glyphs.length),
      metric('Characters', f => (f === a.fontObj ? ca.size : cb.size)),
      metric('Units per em', f => f.unitsPerEm),
      metric('Ascender', f => f.ascender),
      metric('Descender', f => f.descender),
      // Older fonts leave these out of OS/2: measure x and H, as the overview does
      metric('x-height', f => { const v = capAndXHeight(f); return v.xHeight === undefined ? '–' : `${v.xHeight}${v.measured.x ? ' (from x)' : ''}`; }),
      metric('Cap height', f => { const v = capAndXHeight(f); return v.capHeight === undefined ? '–' : `${v.capHeight}${v.measured.cap ? ' (from H)' : ''}`; }),
      metric('Weight class', f => os2(f).usWeightClass || '–'),
      metric('Outlines', f => (f.outlinesFormat === 'cff' ? 'CFF' : 'TrueType')),
      metric('Variable axes', f => (f.tables.fvar?.axes || []).map(x => x.tag).join(', ') || '–'),
    ];
    return {
      ca, cb, onlyA, onlyB, shared, rows, metrics,
      featOnlyA: [...fa].filter(t => !fb.has(t)).sort(),
      featOnlyB: [...fb].filter(t => !fa.has(t)).sort(),
      featShared: [...fa].filter(t => fb.has(t)).sort(),
    };
  }, [a, b, unicodeBlocks]);

  const copyChars = async (cps, label) => {
    try {
      await navigator.clipboard.writeText(cps.map(c => String.fromCodePoint(c)).join(''));
      toast.success(`${cps.length.toLocaleString()} character${cps.length === 1 ? '' : 's'} ${label} copied.`);
    } catch { toast.error('Could not access the clipboard.'); }
  };

  if (fontList.length < 2) {
    return (
      <div className="max-w-xl mx-auto py-24 text-center space-y-3 animate-fade-in">
        <GitCompare size={32} className="mx-auto text-gray-500 dark:text-gray-400" />
        <h2 className="text-lg font-semibold text-gray-900 dark:text-white">Load a second font to compare</h2>
        <p className="text-sm text-gray-500 dark:text-gray-400">Comparison shows the characters, features and metrics that differ between two fonts, and the same text set in both.</p>
        <button type="button" onClick={onClose} className="text-sm font-semibold text-brand-600 dark:text-brand-400 hover:underline">Back to glyphs</button>
      </div>
    );
  }

  // Picking the font the other side shows swaps the two, so A and B are never the same font
  const select = (value, onChange) => (
    <select value={value} onChange={(e) => onChange(fontList.find(f => String(f.id) === e.target.value)?.id)} className="w-full py-1.5 px-2 rounded-lg text-sm bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-gray-100">
      {fontList.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
    </select>
  );
  const rows = onlyDiff ? data.rows.filter(r => r.onlyA.length || r.onlyB.length) : data.rows;

  return (
    <div className="pb-32 max-w-6xl mx-auto space-y-6 animate-fade-in">
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="text-xs font-semibold uppercase tracking-wider text-brand-600 dark:text-brand-400 flex items-center gap-1.5"><GitCompare size={14} /> Compare fonts</div>
          <h2 className="text-2xl font-semibold text-gray-900 dark:text-white mt-1">{a.name} <span className="text-gray-500 dark:text-gray-400 font-normal">vs</span> {b.name}</h2>
        </div>
        <button type="button" onClick={onClose} className="p-2 rounded-lg text-gray-500 dark:text-gray-400 hover:text-gray-700 hover:bg-gray-100 dark:hover:bg-gray-800 dark:hover:text-gray-200" title="Back to glyphs (C)"><X size={18} /></button>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-end gap-3">
        <label className="text-xs text-gray-500 dark:text-gray-400"><span className="font-semibold text-brand-600 dark:text-brand-400">A</span>{select(a.id, (id) => { if (id === b.id) setBId(a.id); setAId(id); })}</label>
        <button type="button" onClick={() => { setAId(b.id); setBId(a.id); }} className="p-2 rounded-lg border border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800 text-gray-500 dark:text-gray-400" title="Swap"><ArrowLeftRight size={15} /></button>
        <label className="text-xs text-gray-500 dark:text-gray-400"><span className="font-semibold text-amber-600">B</span>{select(b.id, (id) => { if (id === a.id) setAId(b.id); setBId(id); })}</label>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Stat label="Characters in both" value={data.shared} tone="border-gray-200 dark:border-gray-800 text-gray-800 dark:text-gray-100" />
        <Stat label={`Only in A (${a.name})`} value={data.onlyA.length} tone="border-brand-200 dark:border-brand-900 bg-brand-50/60 dark:bg-brand-950/30 text-brand-800 dark:text-brand-200" />
        <Stat label={`Only in B (${b.name})`} value={data.onlyB.length} tone="border-amber-200 dark:border-amber-900 bg-amber-50/60 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200" />
      </div>

      <section className="space-y-2">
        <div className="flex items-center gap-3">
          <h3 className="text-sm font-semibold text-gray-900 dark:text-white">Side by side</h3>
          <input type="range" aria-label="Preview size" min={14} max={120} value={size} onChange={(e) => setSize(Number(e.target.value))} className="w-40 accent-brand-600" />
          <span className="text-xs text-gray-500 dark:text-gray-400 tabular-nums">{size}px</span>
        </div>
        <textarea aria-label="Preview text" value={text} onChange={(e) => setText(e.target.value)} rows={2} className="w-full text-sm px-3 py-2 rounded-lg bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-gray-100" />
        <div className="grid md:grid-cols-2 gap-3">
          {[[a, famA, 'brand', data.ca], [b, famB, 'amber', data.cb]].map(([f, fam, tone, cps], i) => (
            <div key={i} className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 overflow-hidden">
              <div className={cn('text-[11px] font-semibold mb-2', tone === 'brand' ? 'text-brand-600 dark:text-brand-400' : 'text-amber-700 dark:text-amber-400')}>{i ? 'B' : 'A'} · {f.name}{fam === false && <span className="ml-1.5 font-normal text-gray-500 dark:text-gray-400">(this browser can't display it, shown in a system font)</span>}</div>
              <div className="text-gray-900 dark:text-gray-100 whitespace-pre-wrap break-words" style={{ fontFamily: fam ? `"${fam}"` : undefined, fontSize: size, lineHeight: 1.3 }}><TextWithMissing text={text} cps={cps} /></div>
            </div>
          ))}
        </div>
      </section>

      <section className="grid md:grid-cols-2 gap-6">
        <div>
          <h3 className="text-sm font-semibold text-gray-900 dark:text-white mb-2">Metrics</h3>
          <table className="w-full text-xs">
            <thead><tr className="text-gray-500 dark:text-gray-400 text-left"><th className="py-1 font-medium"><span className="sr-only">Metric</span></th><th className="py-1 font-medium text-brand-600 dark:text-brand-400">A</th><th className="py-1 font-medium text-amber-600">B</th></tr></thead>
            <tbody>
              {data.metrics.map(([label, va, vb]) => (
                <tr key={label} className="border-t border-gray-100 dark:border-gray-800">
                  <td className="py-1.5 text-gray-500 dark:text-gray-400">{label}</td>
                  <td className={cn('py-1.5 tabular-nums', String(va) !== String(vb) ? 'font-semibold text-gray-900 dark:text-white' : 'text-gray-600 dark:text-gray-400')}>{typeof va === 'number' ? va.toLocaleString() : String(va)}</td>
                  <td className={cn('py-1.5 tabular-nums', String(va) !== String(vb) ? 'font-semibold text-gray-900 dark:text-white' : 'text-gray-600 dark:text-gray-400')}>{typeof vb === 'number' ? vb.toLocaleString() : String(vb)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div>
          <h3 className="text-sm font-semibold text-gray-900 dark:text-white mb-2">OpenType features</h3>
          {[['Only A', data.featOnlyA, 'bg-brand-50 text-brand-700 border-brand-200 dark:bg-brand-950/40 dark:text-brand-300 dark:border-brand-900'],
            ['Only B', data.featOnlyB, 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900'],
            ['Both', data.featShared, 'bg-gray-50 text-gray-600 border-gray-200 dark:bg-gray-800/60 dark:text-gray-300 dark:border-gray-700']].map(([label, tags, tone]) => (
            <div key={label} className="mb-2">
              <div className="text-[11px] text-gray-500 dark:text-gray-400 mb-1">{label} ({tags.length})</div>
              <div className="flex flex-wrap gap-1">{tags.length ? tags.map(t => <span key={t} title={featureLabel(t) !== t ? featureLabel(t) : undefined} className={cn('tabular-nums text-[11px] px-2 py-0.5 rounded-full border', tone)}>{t}</span>) : <span className="text-[11px] text-gray-500 dark:text-gray-400">none</span>}</div>
            </div>
          ))}
        </div>
      </section>

      <section>
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-sm font-semibold text-gray-900 dark:text-white">Coverage by Unicode block</h3>
          <label className="flex items-center gap-1.5 text-xs text-gray-600 dark:text-gray-300 cursor-pointer">
            <input type="checkbox" checked={onlyDiff} onChange={(e) => setOnlyDiff(e.target.checked)} className="rounded text-brand-600 dark:text-brand-400" /> Only blocks that differ
          </label>
        </div>
        <div className="rounded-xl border border-gray-200 dark:border-gray-800 overflow-x-auto">
          <table className="w-full min-w-[28rem] text-xs">
            <thead className="bg-gray-50 dark:bg-gray-800/60 text-gray-500 dark:text-gray-400 text-left">
              <tr><th className="px-3 py-2 font-medium">Block</th><th className="px-3 py-2 font-medium text-brand-600 dark:text-brand-400">A</th><th className="px-3 py-2 font-medium text-amber-600">B</th><th className="px-3 py-2 font-medium">Missing from B</th><th className="px-3 py-2 font-medium">Missing from A</th></tr>
            </thead>
            <tbody>
              {rows.length === 0 && <tr><td colSpan={5} className="px-3 py-6 text-center text-gray-500 dark:text-gray-400">{unicodeBlocks?.length ? 'Both fonts cover exactly the same characters.' : 'The Unicode block list could not be loaded, so coverage by block is not shown.'}</td></tr>}
              {rows.map(r => (
                <tr key={r.name} className="border-t border-gray-100 dark:border-gray-800 align-top">
                  <td className="px-3 py-2 text-gray-700 dark:text-gray-300">{r.name}</td>
                  <td className="px-3 py-2 tabular-nums">{r.a.toLocaleString()}</td>
                  <td className="px-3 py-2 tabular-nums">{r.b.toLocaleString()}</td>
                  {[[r.onlyA, 'missing from B', famA], [r.onlyB, 'missing from A', famB]].map(([cps, label, fam], i) => (
                    <td key={i} className="px-3 py-2">
                      {cps.length > 0 ? (
                        <button type="button" onClick={() => copyChars(cps, label)} className="group text-left" title="Copy these characters">
                          <span className="text-gray-900 dark:text-gray-100 text-sm break-all" style={{ fontFamily: fam ? `"${fam}"` : undefined }}>{cps.slice(0, 24).map(c => String.fromCodePoint(c)).join(' ')}{cps.length > 24 ? ' …' : ''}</span>
                          <span className="ml-1 text-[10px] text-gray-500 dark:text-gray-400 group-hover:text-brand-600 whitespace-nowrap"><Copy size={10} className="inline -mt-0.5" /> {cps.length.toLocaleString()}</span>
                        </button>
                      ) : <span className="text-gray-300 dark:text-gray-600">–</span>}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};

export default CompareView;
