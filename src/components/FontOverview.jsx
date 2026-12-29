import React, { useEffect, useMemo, useState } from 'react';
import { BarChart3, Globe2, Layers, Type, Copy, Check, ChevronRight } from 'lucide-react';
import toast from 'react-hot-toast';
import { buildGlyphSources } from '../utils/ligatures';
import { colorNote, featureLabel } from '../utils/typeTester';
import { cn, capAndXHeight, fontVersion, formatBytes, getFontName, getVariationAxes, getNamedInstances, isVariableFont, formatRange, plural, withMinus } from '../utils/utils';
import { NOTDEF_FAMILY, loadNotdefFace } from '../utils/notdefFont';
import { afterPaint } from '../studio/useWorked';
import StyleChip from './StyleChip';

/** Character sets used for the "language support" check. */
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const chars = (s) => Array.from(s).map(c => c.codePointAt(0));
// Devanagari letters for writing southern languages (short e and o, ऩ ऱ ळ ऴ), which Hindi doesn't use
const SOUTHERN_DEVANAGARI = new Set([0x904, 0x90E, 0x912, 0x929, 0x931, 0x933, 0x934, 0x946, 0x94A]);
const LANGUAGE_SETS = [
  { name: 'English', sample: 'Sphinx of black quartz', cps: [...range(0x41, 0x5A), ...range(0x61, 0x7A), ...range(0x30, 0x39)] },
  { name: 'Western European', cps: chars('ÀÁÂÃÄÅÆÇÈÉÊËÌÍÎÏÑÒÓÔÕÖØÙÚÛÜÝßàáâãäåæçèéêëìíîïñòóôõöøùúûüýÿŒœŸŠšŽž€') }, // Ÿ for French, Š and Ž for Finnish and Estonian
  { name: 'Central European', cps: chars('ĄąĆćČčĎďĘęĚěĹĺĽľŁłŃńŇňŐőŔŕŘřŚśŠšŤťŮůŰűŹźŻżŽž') },
  { name: 'Turkish', cps: chars('ÇçĞğİıÖöŞşÜü') },
  { name: 'Vietnamese', cps: chars('ĂăÂâĐđÊêÔôƠơƯưẠạẢảẤấẦầẨẩẪẫẬậẮắẰằẲẳẴẵẶặẸẹẺẻẼẽẾếỀềỂểỄễỆệỈỉỊịỌọỎỏỐốỒồỔổỖỗỘộỚớỜờỞởỠỡỢợỤụỦủỨứỪừỬửỮữỰựỲỳỴỵỶỷỸỹ') },
  { name: 'Greek', sample: 'Ξεσκεπάζω την ψυχοφθόρα', cps: [0x386, ...range(0x388, 0x38A), 0x38C, ...range(0x38E, 0x3A1), ...range(0x3A3, 0x3CE)] },
  { name: 'Cyrillic (Russian)', sample: 'Съешь же ещё этих', cps: [...range(0x410, 0x44F), 0x401, 0x451] },
  { name: 'Bangla (Bengali)', sample: 'আমার সোনার বাংলা', cps: [...range(0x985, 0x98C), 0x98F, 0x990, ...range(0x993, 0x9A8), ...range(0x9AA, 0x9B0), 0x9B2, ...range(0x9B6, 0x9B9), ...range(0x9BE, 0x9C4), 0x9C7, 0x9C8, 0x9CB, 0x9CC, 0x9CD, 0x981, 0x982, 0x983, 0x9DC, 0x9DD, 0x9DF, ...range(0x9E6, 0x9EF), 0x9CE] },
  { name: 'Devanagari (Hindi)', sample: 'नमस्ते दुनिया', cps: [...range(0x901, 0x903), ...range(0x905, 0x939), 0x93C, ...range(0x93E, 0x94D), ...range(0x966, 0x96F)].filter(c => !SOUTHERN_DEVANAGARI.has(c)) },
  { name: 'Arabic', sample: 'مرحبا بالعالم', cps: [...range(0x621, 0x63A), ...range(0x641, 0x64A), ...range(0x660, 0x669)] },
  { name: 'Hebrew', sample: 'שלום עולם', cps: range(0x5D0, 0x5EA) },
  { name: 'Thai', sample: 'สวัสดีชาวโลก', cps: [...range(0xE01, 0xE2E), ...range(0xE30, 0xE3A), ...range(0xE40, 0xE4E)] },
  { name: 'Punctuation & symbols', cps: chars('‘’“”–—…•€£¥©®™°±×÷¶§†‡‰′″') },
];


const featureTags = (table) => {
  const list = table?.features || [];
  return [...new Set(list.map(f => f.tag).filter(Boolean))].sort();
};


const Stat = ({ label, value, sub }) => (
  <div className="rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 px-4 py-3">
    <div className="text-[11px] font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">{label}</div>
    <div className="text-2xl font-semibold text-gray-900 dark:text-white mt-0.5 tabular-nums">{value}</div>
    {sub && <div className="text-xs text-gray-500 dark:text-gray-400 mt-0.5 line-clamp-2" title={typeof sub === 'string' ? sub : undefined}>{sub}</div>}
  </div>
);

const Bar = ({ pct, tone = 'brand' }) => (
  <div className="h-1.5 rounded-full bg-gray-100 dark:bg-gray-800 overflow-hidden">
    <div className={cn('h-full rounded-full', pct >= 99.95 ? 'bg-brand-600 dark:bg-brand-500' : tone === 'amber' ? 'bg-amber-500' : 'bg-brand-300 dark:bg-brand-800')} style={{ width: `${Math.max(pct, pct > 0 ? 2 : 0)}%` }} />
  </div>
);

const FontOverview = ({ fontEntry, unicodeBlocks, onViewBlock, coords = null, styleLabel = '' }) => {
  const font = fontEntry.fontObj;
  const [showAllBlocks, setShowAllBlocks] = useState(false);
  const [openNames, setOpenNames] = useState({});
  const [copiedMissing, setCopiedMissing] = useState(null);
  const [faceFamily, setFaceFamily] = useState(null);

  // Register the original file so the specimen is shaped by the browser (keeps GSUB/GPOS)
  useEffect(() => {
    let cancelled = false;
    const family = `gsx-ov-${fontEntry.id}`;
    const face = new FontFace(family, fontEntry.buffer.slice(0));
    afterPaint().then(() => Promise.all([face.load(), loadNotdefFace()])).then(() => {
      if (cancelled) return;
      document.fonts.add(face);
      setFaceFamily(family);
    }).catch(() => { if (!cancelled) setFaceFamily(false); }); // the browser refused the file
    return () => { cancelled = true; document.fonts.delete(face); setFaceFamily(null); };
  }, [fontEntry]);

  const data = useMemo(() => {
    const cps = new Set();
    let ligatureLike = 0;
    // Glyph 0 (.notdef) is the missing-glyph box, even where the cmap points characters at it
    for (let i = 1; i < font.glyphs.length; i++) {
      const g = font.glyphs.get(i);
      const list = g.unicodes?.length ? g.unicodes : (g.unicode !== undefined ? [g.unicode] : []);
      if (list.length === 0 && i > 0) ligatureLike++;
      list.forEach(c => cps.add(c));
    }

    const blocks = [];
    if (unicodeBlocks) {
      const counts = new Map();
      const sorted = [...cps].sort((a, b) => a - b);
      let bi = 0;
      sorted.forEach(cp => {
        while (bi < unicodeBlocks.length && unicodeBlocks[bi].end < cp) bi++;
        const b = unicodeBlocks[bi];
        if (b && cp >= b.start && cp <= b.end) counts.set(bi, (counts.get(bi) || 0) + 1);
      });
      counts.forEach((n, i) => {
        const b = unicodeBlocks[i];
        const size = b.end - b.start + 1;
        blocks.push({ ...b, have: n, size, pct: (n / size) * 100 });
      });
      blocks.sort((a, b) => b.have - a.have);
    }

    const languages = LANGUAGE_SETS.map(set => {
      const missing = set.cps.filter(c => !cps.has(c));
      return { ...set, have: set.cps.length - missing.length, missing, pct: ((set.cps.length - missing.length) / set.cps.length) * 100 };
    }).sort((a, b) => b.pct - a.pct);

    const gsub = featureTags(font.tables.gsub);
    const gpos = featureTags(font.tables.gpos);
    const hasKern = gpos.includes('kern') || !!font.tables.kern;

    const t = font.tables;
    const fsType = t.os2?.fsType ?? 0;
    const embedding = (fsType & 0x0002) ? 'Restricted' : (fsType & 0x0004) ? 'Preview & print' : (fsType & 0x0008) ? 'Editable' : 'Installable';

    let identified = 0;
    try { identified = buildGlyphSources(font).size; } catch { /* no usable GSUB */ }

    // Only what the font itself draws: no fallback font stands in for missing characters
    const drawable = [...cps].filter(c => c > 0x20 && !(c >= 0x7F && c <= 0xA0) && !(c >= 0xD800 && c <= 0xDFFF) && !/[\p{Cc}\p{Cf}\p{Z}\p{M}\p{Default_Ignorable_Code_Point}]/u.test(String.fromCodePoint(c))).sort((a, b) => a - b);
    const latinHero = [...'AaGgRr0123'].every(ch => cps.has(ch.codePointAt(0)));
    // Letters first, so a Bengali font doesn't lead with the ASCII punctuation it also has
    const isLetter = (c) => /\p{L}/u.test(String.fromCodePoint(c));
    const hero = latinHero ? 'Aa Gg Rr 0123' : String.fromCodePoint(...[...drawable.filter(isLetter), ...drawable.filter(c => !isLetter(c))].slice(0, 10));
    const specimens = languages.filter(l => l.sample && l.pct >= 95).slice(0, 3).map(l => l.sample);
    if (specimens.length === 0 && drawable.length > 10) specimens.push(String.fromCodePoint(...drawable.slice(10, 50)));

    return {
      identified,
      hero,
      mapped: cps.size,
      ligatureLike,
      blocks,
      languages,
      specimens,
      features: [...new Set([...gsub, ...gpos])].sort(),
      gsub, gpos, hasKern,
      embedding,
      format: font.outlinesFormat === 'cff' ? 'OpenType (CFF outlines)' : 'TrueType outlines',
    };
  }, [font, unicodeBlocks]);

  const names = [
    ['Family', getFontName(font, 'preferredFamily') || getFontName(font, 'fontFamily')],
    ['Style', styleLabel || getFontName(font, 'preferredSubfamily') || getFontName(font, 'fontSubfamily')],
    ['Version', fontVersion(font)],
    ['Designer', getFontName(font, 'designer')],
    ['Manufacturer', getFontName(font, 'manufacturer')],
    ['Licence', getFontName(font, 'license')],
    ['Copyright', getFontName(font, 'copyright')],
  ].filter(([, v]) => v);

  const axes = getVariationAxes(font);
  const instances = isVariableFont(font) ? getNamedInstances(font) : [];
  const blocks = showAllBlocks ? data.blocks : data.blocks.slice(0, 12);

  const copyMissing = async (lang) => {
    const text = lang.missing.map(c => String.fromCodePoint(c)).join(' ');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMissing(lang.name);
      setTimeout(() => setCopiedMissing(null), 1500);
      toast.success(`${plural(lang.missing.length, 'missing character')} copied.`);
    } catch { toast.error('Could not access the clipboard.'); }
  };

  const m = font.tables.os2 || {};
  const vm = capAndXHeight(font);
  const metrics = [
    ['Units per em', font.unitsPerEm],
    ['Ascender', font.ascender],
    ['Descender', font.descender],
    ['Cap height', vm.capHeight === undefined ? '—' : `${vm.capHeight}${vm.measured.cap ? ' (from H)' : ''}`],
    ['x-height', vm.xHeight === undefined ? '—' : `${vm.xHeight}${vm.measured.x ? ' (from x)' : ''}`],
    ['Line gap', font.tables.hhea?.lineGap ?? '—'],
    ['Weight class', m.usWeightClass ?? '—'],
    ['Width class', m.usWidthClass ?? '—'],
    ['Italic angle', font.tables.post?.italicAngle ?? 0],
    ['Embedding', data.embedding],
  ];

  return (
    <div className="pb-32 max-w-6xl mx-auto space-y-6 animate-fade-in">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="text-xs font-semibold uppercase tracking-wider text-brand-600 dark:text-brand-400 flex items-center gap-1.5"><BarChart3 size={14} /> Font overview</div>
          <h2 className="text-2xl md:text-3xl font-semibold text-gray-900 dark:text-white mt-1 flex items-center gap-2 min-w-0"><span className="truncate">{fontEntry.name}</span><StyleChip label={styleLabel} /></h2>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1 truncate">{fontEntry.fileName} · {formatBytes(fontEntry.fileSize)} · {data.format}</p>
          {colorNote(fontEntry) && <p className="text-sm text-amber-700 dark:text-amber-300 mt-1">{colorNote(fontEntry)}</p>}
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="Glyphs" value={font.glyphs.length.toLocaleString()} sub={`${data.ligatureLike.toLocaleString()} without Unicode${data.ligatureLike ? `, ${data.identified.toLocaleString()} traced to characters` : ''}`} />
        <Stat label="Characters" value={data.mapped.toLocaleString()} sub="Unicode code points mapped" />
        <Stat label="Unicode blocks" value={data.blocks.length} sub={data.blocks[0] ? `Largest: ${data.blocks[0].name}` : '—'} />
        <Stat label="OpenType features" value={data.features.length} sub={data.hasKern ? 'Kerning included' : 'No kerning'} />
      </div>

      {/* Specimen */}
      <div className="rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-6 overflow-hidden">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400 mb-2 flex items-center gap-1.5"><Type size={13} /> Specimen</div>
        {faceFamily ? (
          <div style={{ fontFamily: `"${faceFamily}", "${NOTDEF_FAMILY}"`, fontVariationSettings: coords ? Object.entries(coords).map(([tag, v]) => `"${tag}" ${v}`).join(', ') : undefined }} className="text-gray-900 dark:text-white space-y-2">
            {data.hero ? <div className="text-4xl sm:text-6xl md:text-7xl py-[0.12em] -my-[0.12em] truncate" style={{ lineHeight: Math.max(1.25, (font.ascender - font.descender) / font.unitsPerEm) }}>{data.hero}</div> : <div className="text-sm text-gray-500 dark:text-gray-400">This font maps no characters to show.</div>}
            {data.specimens.map(t => <div key={t} className="text-2xl sm:text-3xl leading-snug break-words">{t}</div>)}
          </div>
        ) : faceFamily === false
          ? <div className="text-sm text-gray-500 dark:text-gray-400">This browser can't display the font as text. Its glyphs still show in the grid.</div>
          : <div className="h-28 rounded-xl bg-gray-100 dark:bg-gray-800 animate-pulse" />}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Language support */}
        <section className="rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5">
          <h3 className="text-sm font-semibold text-gray-900 dark:text-white flex items-center gap-2 mb-4"><Globe2 size={16} className="text-brand-500 dark:text-brand-400" /> Language support</h3>
          <ul className="space-y-3">
            {data.languages.map(lang => (
              <li key={lang.name} className="group">
                <div className="flex items-center justify-between text-xs mb-1 gap-2">
                  <span className={cn('font-medium', lang.pct === 0 ? 'text-gray-500 dark:text-gray-400' : 'text-gray-700 dark:text-gray-300')}>{lang.name}</span>
                  <span className="flex items-center gap-2 text-gray-500 dark:text-gray-400 tabular-nums">
                    {lang.missing.length > 0 && lang.have > 0 && (
                      <button type="button" onClick={() => copyMissing(lang)} className="hover-reveal flex items-center gap-1 text-[10px] text-brand-600 dark:text-brand-400 hover:underline" title={`Missing: ${lang.missing.slice(0, 40).map(c => String.fromCodePoint(c)).join(' ')}`}>
                        {copiedMissing === lang.name ? <Check size={11} /> : <Copy size={11} />} {lang.missing.length} missing
                      </button>
                    )}
                    {lang.have.toLocaleString()}/{lang.cps.length.toLocaleString()}
                  </span>
                </div>
                <Bar pct={lang.pct} tone={lang.pct < 100 ? 'amber' : 'brand'} />
              </li>
            ))}
          </ul>
        </section>

        {/* Block coverage */}
        <section className="rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5">
          <h3 className="text-sm font-semibold text-gray-900 dark:text-white flex items-center gap-2 mb-4"><Layers size={16} className="text-brand-500 dark:text-brand-400" /> Unicode block coverage</h3>
          <ul className="space-y-1">
            {blocks.map(b => (
              <li key={b.name}>
                <button type="button" onClick={() => onViewBlock(b.name, b.start, b.end)} className="w-full text-left rounded-lg px-2 py-1.5 hover:bg-gray-50 dark:hover:bg-gray-800/70 group" title={`Open ${b.name}`}>
                  <div className="flex items-center justify-between text-xs mb-1 gap-2">
                    <span className="font-medium text-gray-700 dark:text-gray-300 truncate">{b.name} <span className="tabular-nums text-[10px] text-gray-500 dark:text-gray-400 ml-1">{formatRange(b.start, b.end)}</span></span>
                    <span className="flex items-center gap-1 text-gray-500 dark:text-gray-400 tabular-nums shrink-0">{b.have.toLocaleString()}/{b.size.toLocaleString()}<ChevronRight size={12} className="opacity-0 group-hover:opacity-100" /></span>
                  </div>
                  <Bar pct={b.pct} />
                </button>
              </li>
            ))}
          </ul>
          {data.blocks.length > 12 && (
            <button type="button" onClick={() => setShowAllBlocks(v => !v)} className="mt-3 text-xs font-semibold text-brand-600 dark:text-brand-400 hover:underline">
              {showAllBlocks ? 'Show fewer' : `Show all ${data.blocks.length} blocks`}
            </button>
          )}
        </section>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5">
          <h3 className="text-sm font-semibold text-gray-900 dark:text-white mb-3">OpenType features</h3>
          {data.features.length === 0 ? <p className="text-xs text-gray-500 dark:text-gray-400">This font has no GSUB/GPOS features.</p> : (
            <div className="flex flex-wrap gap-1.5">
              {data.features.map(tag => (
                <span key={tag} title={`${featureLabel(tag)}${data.gsub.includes(tag) ? ' · substitution' : ''}${data.gpos.includes(tag) ? ' · positioning' : ''}`} className="px-2 py-1 rounded-md text-[11px] tabular-nums bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 cursor-help">
                  {tag}{featureLabel(tag) !== tag && <span className="font-sans text-gray-500 dark:text-gray-400 ml-1">{featureLabel(tag)}</span>}
                </span>
              ))}
            </div>
          )}
          {axes.length > 0 && (
            <>
              <h3 className="text-sm font-semibold text-gray-900 dark:text-white mt-5 mb-2">Variation axes</h3>
              <div className="space-y-1">
                {axes.map(a => (
                  <div key={a.tag} className="flex justify-between text-xs"><span className="tabular-nums text-brand-600 dark:text-brand-400">{a.tag}</span><span className="text-gray-500 dark:text-gray-400 tabular-nums">{a.minValue} – {a.maxValue} (default {a.defaultValue})</span></div>
                ))}
              </div>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-2">{instances.length} named instance{instances.length === 1 ? '' : 's'}</p>
            </>
          )}
        </section>

        <section className="rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5">
          <h3 className="text-sm font-semibold text-gray-900 dark:text-white mb-3">Metrics & names</h3>
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5 text-xs mb-4">
            {metrics.map(([k, v]) => (
              <div key={k} className="flex justify-between gap-2 min-w-0"><dt className="text-gray-500 dark:text-gray-400 shrink-0">{k}</dt><dd className="tabular-nums text-gray-800 dark:text-gray-200 min-w-0 truncate" title={String(v)}>{withMinus(v)}</dd></div>
            ))}
          </dl>
          <dl className="space-y-1.5 text-xs border-t border-gray-100 dark:border-gray-800 pt-3">
            {names.map(([k, v]) => (
              <div key={k} className="flex gap-3"><dt className="w-24 shrink-0 text-gray-500 dark:text-gray-400">{k}</dt><dd className="flex-1 min-w-0 text-gray-800 dark:text-gray-200 break-words">{String(v || '').length > 160 ? (
                <button type="button" onClick={() => setOpenNames(o => ({ ...o, [k]: !o[k] }))} aria-expanded={!!openNames[k]} className="text-left w-full">
                  <span className={cn('block', openNames[k] ? 'max-h-64 overflow-y-auto pr-1' : 'line-clamp-3')}>{v}</span>
                  <span className="mt-0.5 block text-[11px] font-medium text-brand-700 dark:text-brand-300">{openNames[k] ? 'Show less' : 'Show all'}</span>
                </button>
              ) : v}</dd></div>
            ))}
          </dl>
        </section>
      </div>
      <p className="text-[11px] text-gray-500 dark:text-gray-400 text-center">Coverage counts code points in each block, including any unassigned ones. Language checks use a core alphabet, not every character a language may need.</p>
    </div>
  );
};

export default FontOverview;
