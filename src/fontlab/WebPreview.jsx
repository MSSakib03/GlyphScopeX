import React, { useState } from 'react';
import { cn } from '../utils/utils';
import { fieldCls, labelCls, panelCls } from './labUtils';

export const DEFAULT_SAMPLE = '১২৩ ৪৫৬ ৭৮৯০ ক্ষ ক্ক র্কি শ্রী রূপ ঋণ ঐ ঔ। Hxgjy 1234 Ýy';

const BOXES = [
  { id: 'normal', label: 'line-height: normal', style: { lineHeight: 'normal' } },
  { id: 'one', label: 'line-height: 1 (lines may overlap)', style: { lineHeight: 1 } },
  { id: 'clip', label: 'One line at line-height: 1 that hides overflow, like a button or badge', style: { lineHeight: 1, overflow: 'hidden', whiteSpace: 'nowrap', height: '1em' } },
];

/**
 * The font as a browser draws it, in the boxes sites put text in. A dashed outline marks each
 * box: anything outside a box with hidden overflow is cut off on a real page.
 */
const WebPreview = ({ family, originalFamily, sample: initial = DEFAULT_SAMPLE }) => {
  const [text, setText] = useState(initial);
  const [size, setSize] = useState(40);
  const fonts = [['Now', family], ...(originalFamily ? [['Before', originalFamily]] : [])];
  return (
    <div className={cn(panelCls, 'p-4 space-y-3')}>
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex-1 min-w-[200px]"><span className={labelCls}>Text</span><input value={text} onChange={(e) => setText(e.target.value)} className={cn(fieldCls, 'mt-0.5 text-sm')} /></label>
        <label className="w-36"><span className={labelCls}>Size {size}px</span><input type="range" min={16} max={96} value={size} onChange={(e) => setSize(Number(e.target.value))} className="w-full accent-brand-600" aria-label="Preview size" /></label>
      </div>
      <div className="space-y-4">
        {BOXES.map(box => (
          <div key={box.id} className="space-y-1">
            <div className={labelCls}>{box.label}</div>
            <div className={cn('grid gap-3', fonts.length > 1 ? 'md:grid-cols-2' : '')}>
              {fonts.map(([label, fam]) => (
                <div key={label} className="min-w-0">
                  {fonts.length > 1 && <div className="text-[10px] text-gray-400 mb-0.5">{label}</div>}
                  <div className="py-3">
                    <div className="break-words bg-brand-50/60 dark:bg-brand-950/30 shadow-[inset_0_0_0_1px] shadow-brand-400/60 text-gray-900 dark:text-gray-100" style={{ fontFamily: fam ? `"${fam}"` : undefined, fontSize: size, ...box.style }}>
                      {fam ? text : '…'}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      <p className="text-[11px] text-gray-500 dark:text-gray-400">Drawn by this browser, as on a web page. The tinted area is the text’s box; in the last row anything outside it is cut off. Line spacing can differ a little on other systems.</p>
    </div>
  );
};

export default WebPreview;
