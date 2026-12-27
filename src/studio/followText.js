// Which letters follow a shared part, in words (C8).

import { plural } from '../utils/utils';
import { sharedParts } from '../fontlab/engine/sharedParts';
import { glyphWord } from './glyphWords';

/** The letters that follow a glyph used as a part, in words, or null. */
export const followText = (project, gid) => {
  const part = gid === null || gid === undefined || !project.glyphs[gid] ? null : sharedParts(project).find(x => x.gid === gid); if (!part?.used.length) return null;
  return `${plural(part.used.length, 'letter')} ${part.used.length === 1 ? 'follows' : 'follow'} “${part.label}”: ${part.used.slice(0, 12).map(i => glyphWord(project, project.glyphs[i])).join(' ')}${part.used.length > 12 ? ' …' : ''}`;
};
