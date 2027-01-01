// What a list says about a project: when it was worked on, and how far it has come.
import { plural } from '../utils/utils';

export const when = (time) => {
  if (!time) return '';
  const d = new Date(time); const now = new Date(); const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(); const ago = Math.round((day(now) - day(d)) / 86400000);
  if (ago === 0) return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return ago === 1 ? 'yesterday' : d.toLocaleDateString([], { day: 'numeric', month: 'short', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' });
};
/** "42 of 296 letters drawn", and for a project saved before faces were kept "296 glyphs". */
export const howFar = (pr) => { const f = pr.face; if (!f || f.drawn === null || f.drawn === undefined) return plural(pr.glyphCount || 0, 'glyph'); return f.drawn >= f.of ? `All ${f.of.toLocaleString('en')} drawn` : `${f.drawn.toLocaleString('en')} of ${f.of.toLocaleString('en')} drawn`; };
