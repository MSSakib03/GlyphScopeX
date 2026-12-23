// The layers of a colour glyph as SVG paths, plain or with a gradient, in font units.
import React, { useId } from 'react';
import { glyphPath } from '../fontlab/labUtils';

const ColorPaths = ({ project, layers, transform, ...rest }) => {
  const id = useId().replace(/[^\w-]/g, '');
  return (
    <g transform={transform} {...rest}>
      {layers.map((c, k) => {
        const q = c.paint?.line; const Kind = c.paint?.type === 'radial' ? 'radialGradient' : 'linearGradient';
        const place = !q ? {} : c.paint.type === 'radial' ? { cx: q.cx, cy: q.cy, r: q.r } : { x1: q.x0, y1: q.y0, x2: q.x1, y2: q.y1 };
        return (
          <React.Fragment key={k}>
            {q && <Kind id={`${id}-${k}`} gradientUnits="userSpaceOnUse" {...place}><stop offset="0" style={{ stopColor: c.paint.from }} /><stop offset="1" style={{ stopColor: c.paint.toCss }} /></Kind>}
            <path d={glyphPath(project, c.gid)} style={{ fill: q ? `url(#${id}-${k})` : c.fill }} />
          </React.Fragment>
        );
      })}
    </g>
  );
};
export default ColorPaths;
