// What a design or a headline style would keep from varying (stopsVarying.js), said before it is put on.

import React from 'react';
import { plural } from '../utils/utils';
import { useT } from '../fontlab/i18n';

/** `got`: what the looking says ({ gids } or { part }), `main`: the name of the main master. Nothing when every letter goes on varying. */
const StopsNote = ({ got, main }) => {
  const t = useT(); if (!got) return null;
  if (!got.gids) return <p className="text-[11px] tabular-nums text-gray-500 dark:text-gray-400" data-stops-looking>{t('Looking which letters go on varying between the masters…')} {Math.round(got.part * 100)}%</p>;
  return got.gids.length ? <p role="status" data-stops={got.gids.length} className="text-[11px] leading-snug text-amber-800 dark:text-amber-300">{t(got.gids.length === 1 ? '{n} would no longer vary between the masters with this: in the variable font it stays as {m} has it. The masters themselves look as they should.' : '{n} would no longer vary between the masters with this: in the variable font they stay as {m} has them. The masters themselves look as they should.', { n: plural(got.gids.length, 'letter'), m: main })}</p> : null;
};
export default StopsNote;
