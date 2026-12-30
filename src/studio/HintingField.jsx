// The hinting choice, the same wherever a font is downloaded.

import React from 'react';
import { cn } from '../utils/utils';
import { HINTING, HINTING_OTF, hintingChoices } from './hinting';
import { fieldCls, labelCls } from './styles';

const HintingField = ({ project, value, onChange, format, joined = false }) => {
  const otf = format === 'otf'; const words = otf ? HINTING_OTF : HINTING;
  // hints of PostScript are written for one drawing: a variable font has none here. What was chosen for TrueType stays chosen until this is changed
  const all = hintingChoices(project, { joined }); const choices = otf ? all.filter(id => HINTING_OTF[id]) : all; const now = choices.includes(value) ? value : 'none';
  return (
    <div>
      <label className="block"><span className={labelCls}>Hinting</span>
        <select value={now} disabled={otf && choices.length < 2} onChange={(e) => onChange(e.target.value)} className={cn(fieldCls, 'mt-0.5 disabled:opacity-60')}>
          {choices.map(id => <option key={id} value={id}>{words[id].label}</option>)}
        </select>
      </label>
      <p className="mt-1 text-[11px] text-gray-500 dark:text-gray-400">{words[now]?.help}</p>
    </div>
  );
};

export default HintingField;
