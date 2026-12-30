// A small drawing of contours (font units, y up) with the baseline and the advance, for previews.

import React from 'react';
import { contoursToPath } from '../fontlab/engine/outline';
import { previewBox } from './toolHelpers';
import { cn } from '../utils/utils';

/** `fit`: { contours, advance } to fit the frame to, where two drawings are to be seen at one size. */
const GlyphThumb = ({ contours, advance = 0, fit = null, className, label, guides = true }) => {
  const d = contoursToPath(contours || [], 1);
  return (
    <svg viewBox={previewBox((fit ? fit.contours : contours) || [], fit ? fit.advance : advance)} className={cn('block', className)} role="img" aria-label={label} preserveAspectRatio="xMidYMid meet">
      <g transform="scale(1,-1)">
        {guides && <line x1={-10000} x2={10000} y1={0} y2={0} className="stroke-gray-300 dark:stroke-gray-700" strokeWidth={1} vectorEffect="non-scaling-stroke" />}
        {guides && advance > 0 && <line x1={advance} x2={advance} y1={-10000} y2={10000} className="stroke-gray-200 dark:stroke-gray-800" strokeWidth={1} vectorEffect="non-scaling-stroke" strokeDasharray="3 3" />}
        {guides && <line x1={0} x2={0} y1={-10000} y2={10000} className="stroke-gray-200 dark:stroke-gray-800" strokeWidth={1} vectorEffect="non-scaling-stroke" strokeDasharray="3 3" />}
        {d && <path d={d} className="fill-gray-900 dark:fill-gray-100" fillRule="nonzero" />}
      </g>
    </svg>
  );
};

export default GlyphThumb;
