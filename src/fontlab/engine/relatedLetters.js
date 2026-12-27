// Letters of one script that share a shape: n behind h, ব behind র. While a letter is drawn, one of its relations that is drawn
// already can stand pale behind it (the canvas), and a part of it can be copied. The first of a list is the nearest.

import { metaOf } from './source';
import { recipeOf } from './families';
import { familiesOfLetters } from './scriptTexts';

const TABLE = {
  // Latin
  n: 'hmur', h: 'nmb', m: 'nh', u: 'nv', r: 'nm', b: 'dpqh', d: 'bqpa', p: 'bqd', q: 'dpbg', o: 'ceqd', c: 'oe', e: 'co', a: 'dqo', g: 'qy', i: 'lj', l: 'ih', j: 'iy', t: 'fl', f: 't', v: 'wy', w: 'v', y: 'vu', k: 'hx', x: 'kv', s: 'z', z: 's',
  E: 'FLB', F: 'EP', L: 'EI', P: 'RBF', R: 'PB', B: 'PRE', D: 'OP', O: 'CQGD', C: 'OG', G: 'CO', Q: 'O', H: 'IN', I: 'HL', N: 'HM', M: 'NV', A: 'V', V: 'AW', W: 'VM', T: 'IL', U: 'JH', J: 'U', K: 'RX', X: 'KY', Y: 'VX', S: 'Z', Z: 'S',
  // Cyrillic (what has a Latin twin is drawn anew there, so only its own)
  и: 'йнцш', й: 'и', н: 'ип', п: 'тнл', т: 'пг', г: 'тп', ш: 'щци', щ: 'шц', ц: 'иш', ь: 'ъыв', ъ: 'ьы', ы: 'ьъ', в: 'ьз', з: 'эв', э: 'зє', ж: 'к', к: 'жн', л: 'дмп', д: 'л', м: 'лн', ч: 'н', ю: 'он', я: 'к',
  И: 'ЙНЦШ', Й: 'И', П: 'ГНТ', Г: 'ПТ', Ш: 'ЩЦ', Щ: 'ШЦ', Ц: 'ИШ', Ь: 'ЪЫБВ', Б: 'ЬВ', Л: 'ДМ', Д: 'Л', Э: 'ЗЄ', Ж: 'К', Ю: 'ОН',
  // Greek
  α: 'οδ', ο: 'σθα', σ: 'ο', θ: 'ο', η: 'μν', μ: 'υη', υ: 'νμ', ν: 'υ', Λ: 'ΑΔ', Δ: 'ΛΑ', Π: 'ΓΤ', Γ: 'ΠΤ', Θ: 'Ο', Ω: 'Ο',
  // Bangla
  ব: 'রকধ', র: 'বক', ক: 'বধ', ধ: 'বঝ', ঝ: 'ধব', অ: 'আত', আ: 'অ', ই: 'ঈহ', ঈ: 'ই', উ: 'ঊড', ঊ: 'উড', ঋ: 'খঝ', এ: 'ঐঞ', ঐ: 'এ', ও: 'ঔত', ঔ: 'ও', ত: 'ওভঅ', ভ: 'ত', খ: 'থ', থ: 'খ', গ: 'প', প: 'গষ', ঘ: 'যথ', য: 'য়ষঘ', য়: 'য', ষ: 'যপ', চ: 'ছঢ', ছ: 'চ', ট: 'ঢচ', ঢ: 'ঢ়টচ', ঢ়: 'ঢ', ড: 'ড়উ', ড়: 'ড', ন: 'লণ', ল: 'নণ', ণ: 'নল', ম: 'সষ', স: 'মন', ফ: 'কঝ', হ: 'ই', ৱ: 'বর', ৰ: 'ব',
  // Devanagari
  ब: 'वक', व: 'बक', क: 'वफ', फ: 'पक', प: 'षयफ', ष: 'प', य: 'पथ', थ: 'यघ', घ: 'धथ', ध: 'घथ', म: 'भझ', भ: 'म', न: 'तम', त: 'नल', ट: 'ठढद', ठ: 'टढ', ढ: 'ढ़टद', द: 'टढ', ड: 'ड़ङइ', ङ: 'ड', इ: 'ईड', ई: 'इ', उ: 'ऊ', ऊ: 'उ', ए: 'ऐ', ऐ: 'ए', अ: 'आओऔ', आ: 'अओ', ओ: 'औआ', औ: 'ओआ', ज: 'ज़ञ', ग: 'मन', र: 'स', स: 'रम', च: 'ज', ल: 'त', ह: 'इ',
};
// letters with a vowel or a mark built on another one, where the family rows do not name them
const MORE = { ஜ: 'ஐ', ஔ: 'ஒ', ஃ: '', ำ: 'า', ๆ: 'ฯ', ฯ: 'ๆ', ฦ: 'ฎ', ฅ: 'ด', ঌ: 'ৡ', ৠ: 'ঋ', ऌ: 'ॡ', ऑ: 'आ', ऍ: 'ए', ळ: 'क' };
/** The scripts whose letters come from the rows of scriptTexts.js: each letter is related to the others of its row, the nearest first. */
const FROM_ROWS = ['Hebr', 'Armn', 'Geor', 'Guru', 'Gujr', 'Orya', 'Taml', 'Telu', 'Knda', 'Mlym', 'Sinh', 'Thai', 'Laoo', 'Khmr', 'Mymr', 'Tibt', 'Ethi', 'Hira', 'Kana', 'Hang', 'Tfng', 'Mong'];
const rows = FROM_ROWS.flatMap(id => familiesOfLetters(id)).flatMap(row => row.map((c, i) => [c, row.map((x, k) => [x, Math.abs(k - i)]).filter(([x]) => x !== c).sort((a, b) => a[1] - b[1]).map(([x]) => x)]));
const chars = new Map(Object.entries(TABLE).map(([k, v]) => [k.normalize('NFC'), v.match(/\p{L}\p{M}*/gu) || []]));
[...rows, ...Object.entries(MORE).map(([k, v]) => [k, [...v]])].forEach(([k, l]) => { const at = k.normalize('NFC'); chars.set(at, [...new Set([...(chars.get(at) || []), ...l])]); });
const LINKS = (() => { const m = new Map(); const add = (a, b) => { const x = a.normalize('NFD'); const y = b.normalize('NFD'); if (!m.has(x)) m.set(x, []); if (!m.get(x).includes(y) && x !== y) m.get(x).push(y); }; chars.forEach((l, k) => l.forEach(c => add(k, c))); return m; })();

/** The characters related to one, the nearest first: from the table; a letter with a mark also has its bare letter, and that letter's others. */
export const relatedTo = (ch) => {
  if (!ch) return []; const key = ch.normalize('NFD'); const out = [...(LINKS.get(key) || [])];
  const bare = [...key][0]; if (bare !== key) { out.unshift(bare); (LINKS.get(bare) || []).forEach(c => { if (c !== key && !out.includes(c)) out.push(c); }); }
  return out;
};
const charOf = (g) => (g.unicodes?.length ? String.fromCodePoint(g.unicodes[0]) : '');
const drawn = (g) => !!g && !g.removed && (g.contours?.length > 0 || g.components?.length > 0);
/**
 * The glyphs of the font that are related to this one and drawn already: [{ gid, ch }], the nearest first. Arabic letters come
 * from the shapes they share (families.js); an alternate (a.alt) has its own letter first.
 */
export const relatedGlyphs = (p, gid) => {
  const g = p.glyphs[gid]; if (!g || g.removed) return []; const out = []; const seen = new Set([gid]);
  const at = new Map(); p.glyphs.forEach((x, i) => { if (!x.removed) (x.unicodes || []).forEach(u => { const k = String.fromCodePoint(u).normalize('NFD'); if (!at.has(k)) at.set(k, i); }); });
  const put = (i) => { if (i !== undefined && !seen.has(i) && drawn(p.glyphs[i])) { seen.add(i); out.push({ gid: i, ch: charOf(p.glyphs[i]) || p.glyphs[i].name }); } };
  const stem = String(g.name).split('.')[0]; if (stem && stem !== g.name) put(p.glyphs.findIndex(x => !x.removed && x.name === stem));
  const ch = charOf(g); if (!ch) return out;
  relatedTo(ch).forEach(c => put(at.get(c)));
  const how = (cp) => { try { return recipeOf(cp)?.base ?? null; } catch { return null; } }; const mine = how(ch.codePointAt(0));
  if (mine) p.glyphs.forEach((x, i) => { if (!x.removed && x.unicodes?.length && (x.unicodes[0] === mine || how(x.unicodes[0]) === mine)) put(i); });
  return out;
};
export const hasRelated = (p, gid) => !metaOf(p.glyphs[gid]).conjunct && relatedGlyphs(p, gid).length > 0;
