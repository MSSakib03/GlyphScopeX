import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Printer, Download } from 'lucide-react';
import { saveAs } from 'file-saver';
import { fontVersion, getFontName, getNamedInstances, isVariableFont, sanitizeFileName } from '../utils/utils';
import { buildSpecimenHtml } from '../utils/specimen';
import { afterPaint } from '../studio/useWorked';
import StyleChip from './StyleChip';

const CELLS = 300; // characters of the sheet laid out at a time

let ownText = ''; // kept while the app is open, so several fonts can be seen with one sentence

const featureTags = (font) => {
  const tags = new Set();
  ['gsub', 'gpos'].forEach(t => (font.tables[t]?.features || []).forEach(f => tags.add(f.tag)));
  return [...tags].sort();
};

const SpecimenView = ({ fontEntry, coords = null, styleLabel = '' }) => {
  const font = fontEntry.fontObj;
  const frameRef = useRef(null);
  const [customText, setCustomText] = useState(ownText);
  // The preview reloads the whole document (font included): wait until typing pauses
  const [previewText, setPreviewText] = useState(ownText);
  useEffect(() => {
    ownText = customText;
    const t = setTimeout(() => setPreviewText(customText), 400);
    return () => clearTimeout(t);
  }, [customText]);

  const buildHtml = (text) => buildSpecimenHtml({
    fontEntry,
    instances: isVariableFont(font) ? getNamedInstances(font) : [],
    features: featureTags(font),
    customText: text,
    coords: isVariableFont(font) ? coords : null,
    styleLabel,
    meta: [
      ['Family', getFontName(font, 'preferredFamily') || getFontName(font, 'fontFamily')],
      ['Style', styleLabel || getFontName(font, 'preferredSubfamily') || getFontName(font, 'fontSubfamily')],
      ['Version', fontVersion(font)],
      ['Designer', getFontName(font, 'designer')],
      ['Manufacturer', getFontName(font, 'manufacturer')],
      ['Glyphs', font.glyphs.length.toLocaleString()],
      ['Units per em', font.unitsPerEm],
      ['Licence', getFontName(font, 'license')],
      ['Copyright', getFontName(font, 'copyright')],
    ],
  });
  // eslint-disable-next-line react-hooks/exhaustive-deps -- rebuilt only when the font, its style or the (debounced) text changes
  const html = useMemo(() => buildHtml(previewText), [fontEntry, font, coords, previewText]);
  // Shown here, the sheet is laid out once its font is there, and its characters some at a time: thousands at once hold the page up
  const preview = useMemo(() => html.replace('</head>', '<style id="by-parts">body{display:none}</style></head>'), [html]);
  const whole = useRef(false);
  const sheet = useRef(0);
  useLayoutEffect(() => { whole.current = false; sheet.current++; }, [preview]); // another sheet is on its way: what stands there now is the last one, not to be printed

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
    if (previewText !== customText && buildHtml(customText) !== html) { whole.current = false; printWhenLoaded.current = true; setPreviewText(customText); return; }
    if (whole.current) printNow(); else printWhenLoaded.current = true;
  };
  // The preview grows to its full length, so the page scrolls once instead of a box inside a box
  const [frameHeight, setFrameHeight] = useState(null);
  const frameObserver = useRef(null);
  useEffect(() => () => frameObserver.current?.disconnect(), []);
  const fitFrame = () => {
    const body = frameRef.current?.contentDocument?.body;
    if (body) setFrameHeight(Math.ceil(body.scrollHeight));
  };
  const onFrameLoad = async () => {
    const doc = frameRef.current?.contentDocument; const mine = sheet.current; const gone = () => !doc?.defaultView || frameRef.current?.contentDocument !== doc || sheet.current !== mine;
    whole.current = false;
    frameObserver.current?.disconnect();
    if (doc?.body && typeof ResizeObserver !== 'undefined') {
      frameObserver.current = new ResizeObserver(fitFrame);
      frameObserver.current.observe(doc.body);
    }
    try { await Promise.allSettled([...doc?.fonts || []].map(f => f.load())); } catch { /* shown without it */ }
    const parts = gone() ? null : doc.getElementById('by-parts');
    if (parts) {
      const most = Math.max(0, ...[...doc.querySelectorAll('.chars')].map(e => e.childElementCount));
      const parted = doc.querySelectorAll('section').length;
      for (let k = 1; k <= parted; k++) { parts.textContent = `section:nth-of-type(n+${k + 1}), .chars > * { display: none }`; fitFrame(); await afterPaint(); if (gone()) return; }
      for (let n = CELLS + 1; n <= most; n += CELLS) { parts.textContent = `.chars > :nth-child(n+${n}) { display: none }`; fitFrame(); await afterPaint(); if (gone()) return; }
      parts.remove();
    }
    if (gone()) return;
    fitFrame(); whole.current = true;
    if (!printWhenLoaded.current) return;
    printWhenLoaded.current = false;
    printNow();
  };

  return (
    <div className="pb-32 max-w-6xl mx-auto space-y-4 animate-fade-in">
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="text-xs font-semibold uppercase tracking-wider text-brand-600 dark:text-brand-400 flex items-center gap-1.5"><Printer size={14} /> Specimen</div>
          <h2 className="text-2xl font-semibold text-gray-900 dark:text-white mt-1 flex items-center flex-wrap gap-2">{fontEntry.name}<StyleChip label={styleLabel} /></h2>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">A printable sheet. Print it, save it as a PDF, or download one HTML file with the font inside.</p>
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <label className="flex-1 min-w-[240px] text-xs text-gray-500 dark:text-gray-400">Your own text (optional)
          <textarea value={customText} onChange={(e) => setCustomText(e.target.value)} rows={2} dir="auto" placeholder="A headline, a brand name, a sentence…" className="mt-1 w-full text-sm px-3 py-2 rounded-lg bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-gray-100" />
        </label>
        {/* The two buttons wrap as one row, not one under the other */}
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={print} className="flex items-center gap-2 px-4 py-2 rounded-lg bg-brand-600 hover:bg-press/85 text-onpress text-sm font-semibold"><Printer size={15} /> Print / Save as PDF</button>
          <button type="button" onClick={() => saveAs(new Blob([customText === previewText ? html : buildHtml(customText)], { type: 'text/html;charset=utf-8' }), `${sanitizeFileName([fontEntry.name || 'font', styleLabel].filter(Boolean).join(' '))} specimen.html`)} className="flex items-center gap-2 px-4 py-2 rounded-lg border border-gray-200 dark:border-gray-700 text-sm font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800"><Download size={15} /> HTML</button>
        </div>
      </div>

      <div className="rounded-xl border border-gray-200 dark:border-gray-800 overflow-hidden bg-white shadow-sm">
        <iframe ref={frameRef} onLoad={onFrameLoad} title="Specimen preview" srcDoc={preview} className="w-full bg-white" scrolling="no" style={{ height: frameHeight ? `${frameHeight}px` : '75vh' }} />
      </div>
    </div>
  );
};

export default SpecimenView;
