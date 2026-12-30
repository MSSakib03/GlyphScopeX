// A slider of the Proof page: it gives way on a narrow screen, its value always in view.

import React from 'react';

const ProofRange = ({ label, value, onChange, min, max, step = 1, suffix = '' }) => <label className="min-w-0 flex items-center gap-2 text-xs text-gray-600 dark:text-gray-300"><span className="w-24 shrink-0">{label}</span><input type="range" min={min} max={max} step={step} value={value} onChange={e => onChange(Number(e.target.value))} className="flex-1 min-w-0 max-md:h-10 [@media(pointer:coarse)]:h-10 accent-brand-600" /><span className="w-14 shrink-0 tabular-nums text-right">{value}{suffix}</span></label>;

export default ProofRange;
