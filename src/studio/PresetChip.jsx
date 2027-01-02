// New font: one preset of a script's letters as a tick; the languages it is for stand in its tip.

import React from 'react';
import { cn } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import { languageName, languagesOf } from './glyphSets';
import { toggleSets } from './scriptList';
import { chip } from './frontUi';

const MOST = 12;
const PresetChip = ({ f, at, r }) => {
  const t = useT(); const codes = [...new Set(r.sets.flatMap(languagesOf))]; const names = codes.slice(0, MOST).map(c => languageName(c)).join(', '); const tip = codes.length > 1 && !r.sets.some(x => x.startsWith('latin-')) ? (codes.length > MOST ? t('{names} and {n} more', { names, n: codes.length - MOST }) : names) : undefined;
  return <button type="button" role="checkbox" data-set={r.sets.join('+')} aria-checked={r.on} aria-disabled={r.basic || undefined} title={r.basic ? t('Always in the font') : tip} onClick={() => { if (!r.basic) f.setPicks(toggleSets(f.picks, at, r.sets)); }} className={cn(chip(r.on), 'px-2', r.basic && 'cursor-default')}>{t(r.name)}</button>;
};
export default PresetChip;
