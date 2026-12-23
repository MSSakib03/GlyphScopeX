// The hinting choice, the same wherever a font is downloaded.

import React from 'react';
import { cn } from '../utils/utils';
import { HINTING, hintingChoices } from './hinting';
import { fieldCls, labelCls } from './styles';

const HintingField = ({ project, value, onChange, format }) => {
  const otf = format === 'otf';
  return (
    <div>
      <label className="block"><span className={labelCls}>Hinting</span>
        <select value={otf ? 'none' : value} disabled={otf} onChange={(e) => onChange(e.target.value)} className={cn(fieldCls, 'mt-0.5 disabled:opacity-60')}>
          {hintingChoices(project).map(id => <option key={id} value={id}>{HINTING[id].label}</option>)}
        </select>
      </label>
      <p className="mt-1 text-[11px] text-gray-500 dark:text-gray-400">{otf ? 'Apps hint OTF files themselves.' : HINTING[value]?.help}</p>
    </div>
  );
};

export default HintingField;
