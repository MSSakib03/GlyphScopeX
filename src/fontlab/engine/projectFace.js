// The face of a project in a list: its first two drawn letters as one small path, its scripts, and how far it has come. It is kept with the
// project's record, so a list of projects needs no font read.
import { boundsOfContours, contoursToPath, transformContours } from './outline';
import { resolveContours } from './project';
import { hasDrawing, isBlank } from './drawn';
import { countDrawn } from './counts';
import { controlLetters } from './scriptProfiles';
import { SCRIPT_BY_ID, scriptOf } from './scripts';

const LETTERS = 2; const MOST_POINTS = 500; const LOOKED_AT = 6000; // (a font of tens of thousands of glyphs is not gone through at each save)
const letter = (g) => { const c = g?.unicodes?.[0]; return c > 0x40 && /^[\p{Lu}\p{Ll}\p{Lt}\p{Lo}]/u.test(String.fromCodePoint(c)) ? c : 0; };
// the letter each script is known by (the one it has in the list of scripts, data/letters)
const KNOWN = { Latn: 'g', Arab: 'ع', Deva: 'क', Hani: '永', Cyrl: 'Ж', Beng: 'ক', Hang: '한', Thai: 'ก', Ethi: 'ሐ', Hebr: 'א', Taml: 'அ', Grek: 'α', Kana: 'あ', Telu: 'అ', Guru: 'ਅ', Gujr: 'ક', Orya: 'ଅ', Knda: 'ಕ', Mlym: 'അ', Sinh: 'අ', Armn: 'Ա', Geor: 'ქ', Laoo: 'ກ', Khmr: 'ក', Mymr: 'က', Tibt: 'ཀ', Tfng: 'ⵣ', Mong: 'ᠮ' };
/** The scripts it is for: those its design names, else those it has more than a few letters of, most letters first and Latin after the others. */
const scriptsIn = (p, some) => {
  const named = (p.design?.settings?.scripts || []).filter(id => SCRIPT_BY_ID[id]); if (named.length) return named;
  const n = new Map(); some.forEach((g) => { const c = !g || g.removed ? 0 : letter(g); if (c) { const s = scriptOf(c); if (SCRIPT_BY_ID[s]) n.set(s, (n.get(s) || 0) + 1); } });
  const many = [...n].filter(([, k]) => k > 9); return (many.length ? many : [...n]).sort((a, b) => (a[0] === 'Latn') - (b[0] === 'Latn') || b[1] - a[1]).map(x => x[0]).slice(0, 8);
};

/**
 * @returns {{ d, w, h, drawn, of, scripts } | null}  path (y down, from 0 0), its room, letters drawn and letters in all; `drawn` is null
 *          in a font too large to count. Null for a font with nothing to draw.
 */
export const projectFace = (p) => {
  const few = p.glyphs.length <= LOOKED_AT; const some = few ? p.glyphs : p.glyphs.slice(0, LOOKED_AT); const all = few ? countDrawn(p) : null; // (the count the status line and Progress show)
  if (all && !all.total) return null;
  // the letter its script is known by, then those one would draw first, of its own script before Latin, then in the order of their codes
  const scripts = scriptsIn(p, some); const first = new Map([...new Set(scripts.flatMap(s => [KNOWN[s], ...controlLetters(s)]).filter(Boolean))].map((ch, i) => [ch.codePointAt(0), i])); const rank = (c) => (c < 0x250 && scripts[0] !== 'Latn' ? 1e8 : 0) + (first.get(c) ?? 1e3 + c);
  const letters = some.map((g, i) => [i, g && !g.removed ? letter(g) : 0]).filter(x => x[1]).sort((a, b) => rank(a[1]) - rank(b[1]));
  const shapes = []; let x = 0;
  for (const [i] of letters) {
    if (shapes.length === LETTERS) break; if (isBlank(p.glyphs[i], p) || !hasDrawing(p, p.glyphs[i])) continue; let cs; try { cs = resolveContours(p, i); } catch { continue; }
    if (!cs.length || cs.reduce((n, c) => n + c.length, 0) > MOST_POINTS) continue; const b = boundsOfContours(cs); if (!b || !(b.xMax > b.xMin) || !(b.yMax > b.yMin)) continue;
    shapes.push([cs, x - b.xMin, b]); x += b.xMax - b.xMin + p.upm * 0.12;
  }
  const count = { drawn: all ? all.total - all.empty : null, of: all ? all.total : p.glyphs.length, scripts }; if (!shapes.length) return { d: '', w: 0, h: 0, ...count };
  const top = Math.max(...shapes.map(s => s[2].yMax)); const low = Math.min(...shapes.map(s => s[2].yMin));
  return { d: shapes.map(([cs, dx]) => contoursToPath(transformContours(cs, [1, 0, 0, -1, dx, top]), 0)).join(''), w: Math.ceil(x - p.upm * 0.12), h: Math.ceil(top - low), ...count };
};
