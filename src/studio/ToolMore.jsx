// The pieces the settings of the smaller tools are made of (toolParts.jsx).

import React from 'react';
import { Panel } from './ui';
import NumberField from './NumberField';
import { Choice } from './AidsPanel';

export const Num = (props) => <NumberField {...props} className="flex items-center gap-1 shrink-0" inputClassName="!mt-0 !py-0.5 w-[4.2rem]" />;
const BTN = 'h-7 px-2 rounded-md border border-gray-200 dark:border-gray-700 text-[11px] font-medium text-gray-700 dark:text-gray-200 hover:border-brand-400 disabled:opacity-40 shrink-0 tabular-nums';
export const Btn = ({ children, ...rest }) => <button type="button" {...rest} className={BTN}>{children}</button>;
export const Note = ({ children }) => <p data-hint className="basis-full text-[11px] leading-snug text-gray-500 dark:text-gray-400">{children}</p>;
/** A choice as a list where there is no room for its buttons (the one row of a phone). */
export const Pick = ({ label, value, options, onChange, narrow, wraps = false, t }) => (narrow
  ? <select data-pick={label} value={value ?? ''} onChange={(e) => onChange(typeof options[0][0] === 'number' ? Number(e.target.value) : e.target.value)} aria-label={t(label)} className="h-7 max-md:h-10 max-w-[9.5rem] shrink-0 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-2 text-[12px] font-medium text-gray-800 dark:text-gray-100">{!options.some(o => o[0] === value) && <option value="" disabled>{t(label)}</option>}{options.map(([id, name]) => <option key={id} value={id}>{t(name)}</option>)}</select>
  : <Choice label={label} value={value} options={options} onChange={onChange} wraps={wraps} />);

/** The groups as folding panels (the Tool tab), or one after the other (the sheet of a phone). */
export const MoreGroups = ({ list, panels, wrap }) => list.map(([id, title, body]) => (panels ? <Panel key={id} id={id} title={title}>{wrap(body)}</Panel> : <React.Fragment key={id}>{body}</React.Fragment>));
