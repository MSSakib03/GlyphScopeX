import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Printer, X, Download } from 'lucide-react';
import { saveAs } from 'file-saver';
import { getFontName, getNamedInstances, isVariableFont, sanitizeFileName } from '../utils/utils';
import { buildSpecimenHtml } from '../utils/specimen';

const featureTags = (font) => {
  const tags = new Set();
  ['gsub', 'gpos'].forEach(t => (font.tables[t]?.features || []).forEach(f => tags.add(f.tag)));
  return [...tags].sort();
};

const SpecimenView = ({ fontEntry, onClose }) => {
  const font = fontEntry.fontObj;
  const frameRef = useRef(null);
  const [customText, setCustomText] = useState('');
  // The preview reloads the whole document (font included): wait until typing pauses
  const [previewText, setPreviewText] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setPreviewText(customText), 400);
    return () => clearTimeout(t);
  }, [customText]);

  const buildHtml = (text) => buildSpecimenHtml({
    fontEntry,
    instances: isVariableFont(font) ? getNamedInstances(font) : [],
    features: featureTags(font),
    customText: text,
    meta: [
      ['Family', getFontName(font, 'preferredFamily') || getFontName(font, 'fontFamily')],
      ['Style', getFontName(font, 'preferredSubfamily') || getFontName(font, 'fontSubfamily')],
      ['Version', getFontName(font, 'version')],
      ['Designer', getFontName(font, 'designer')],
      ['Manufacturer', getFontName(font, 'manufacturer')],
      ['Glyphs', font.glyphs.length.toLocaleString()],
      ['Units per em', font.unitsPerEm],
      ['License', getFontName(font, 'license')],
      ['Copyright', getFontName(font, 'copyright')],
    ],
  });
  // eslint-disable-next-line react-hooks/exhaustive-deps -- rebuilt only when the font or the (debounced) text changes
  const html = useMemo(() => buildHtml(previewText), [fontEntry, font, previewText]);

  // Printing right after typing waits for the preview to show the new text first
  const printWhenLoaded = useRef(false);
  const printNow = () => {
    const w = frameRef.current?.contentWindow;
    if (!w) return;
    w.focus();
    w.print();
  };
  const print = () => {
    // The page only reloads when its HTML changes (spaces alone add nothing), so print at once otherwise
    if (previewText !== customText && buildHtml(customText) !== html) { printWhenLoaded.current = true; setPreviewText(customText); return; }
    printNow();
  };
  const onFrameLoad = () => {
    if (!printWhenLoaded.current) return;
    printWhenLoaded.current = false;
    printNow();
  };

  return (
    <div className="pb-32 max-w-6xl mx-auto space-y-4 animate-fade-in">
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400 flex items-center gap-1.5"><Printer size={14} /> Specimen</div>
          <h2 className="text-2xl font-semibold text-gray-900 dark:text-white mt-1">{fontEntry.name}</h2>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">A printable specimen sheet. Print it, choose "Save as PDF", or download it as a single HTML file with the font embedded.</p>
        </div>
        <button type="button" onClick={onClose} className="p-2 rounded-lg text-gray-500 dark:text-gray-400 hover:text-gray-700 hover:bg-gray-100 dark:hover:bg-gray-800 dark:hover:text-gray-200" title="Back to glyphs"><X size={18} /></button>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <label className="flex-1 min-w-[240px] text-xs text-gray-500 dark:text-gray-400">Your own text (optional)
          <textarea value={customText} onChange={(e) => setCustomText(e.target.value)} rows={2} dir="auto" placeholder="A headline, a brand name, a sentence…" className="mt-1 w-full text-sm px-3 py-2 rounded-lg bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-gray-100" />
        </label>
        {/* The two buttons wrap as one row, not one under the other */}
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={print} className="flex items-center gap-2 px-4 py-2 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold"><Printer size={15} /> Print / Save as PDF</button>
          <button type="button" onClick={() => saveAs(new Blob([customText === previewText ? html : buildHtml(customText)], { type: 'text/html;charset=utf-8' }), `${sanitizeFileName(fontEntry.name || 'font')} specimen.html`)} className="flex items-center gap-2 px-4 py-2 rounded-lg border border-gray-200 dark:border-gray-700 text-sm font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800"><Download size={15} /> HTML</button>
        </div>
      </div>

      <div className="rounded-xl border border-gray-200 dark:border-gray-800 overflow-hidden bg-white shadow-sm">
        <iframe ref={frameRef} onLoad={onFrameLoad} title="Specimen preview" srcDoc={html} className="w-full bg-white" style={{ height: '75vh' }} />
      </div>
    </div>
  );
};

export default SpecimenView;
