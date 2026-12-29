// What the groups of the Font tab are called: in its list, and in the steps back and forward.

import { FLAGS } from '../editor/editorUtils';
import { sectionInfo } from './glyphSets';

/** The groups every font has, or a font made here. The others are named after what they hold: 'script:Latin', 'tag:done', 'flag:#ef4444'. */
export const GROUP_NAMES = {
  all: 'All glyphs', empty: 'Not drawn yet', hand: 'Drawn by hand', made: 'Made for you', missing: 'Missing characters', changed: 'Changed', components: 'Built from parts', problems: 'Outlines to tidy',
};
/** The name of a group by its id (`main`: the main script of the font, which its sections go by). */
export const groupName = (id, main = null) => {
  if (GROUP_NAMES[id]) return GROUP_NAMES[id];
  const at = id.indexOf(':'); const kind = id.slice(0, at); const what = id.slice(at + 1);
  if (kind === 'section') return sectionInfo(what, main).label;
  return kind === 'flag' ? `${FLAGS.find(f => f.value === what)?.label || ''} flag`.trim() : what;
};
