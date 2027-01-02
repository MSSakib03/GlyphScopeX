// Letters that a language writes its own way under the code its script shares (locl). Each set is made when the person asks for
// it (designs.js, "make"), never by itself. Sources: the Unicode Standard, chapters 7 (kreska, comma below), 9 (tables 9-2 digits,
// 9-9 heh, 9-13 the Sindhi meem, the high hamza of Jawi, the Kyrgyz yeh) and 12 (table 12-8 Marathi and Nepali); SIL's notes on the
// features of Scheherazade New and Charis; the lessons of Glyphs on localising a font (Turkish, Catalan, Dutch, Polish).

import { exactBounds } from './outline';
import { resolveContours } from './project';

const JOINED = ['init', 'medi', 'fina'];
/**
 * script, suffix: `uni06F4.urd`; feature: the stylistic set that gives the forms to any text (none where only the language needs them);
 * langs: OpenType languages; letters: copied, to be redrawn. only: the letters that change by themselves in an upright font.
 * joined: letter → the joining forms that differ too. And for Latin: see `localParts`. codes: the languages in data/languages.json;
 * shows: what is written in its own way, where `letters` does not say it. These, and those with a mark of their own, are put together from drawn letters.
 */
export const LOCAL_FORMS = {
  bulgarian: { label: 'Bulgarian', script: 'Cyrl', feature: 'ss01', suffix: 'bgr', langs: ['BGR'], codes: 'bg', letters: 'вгджзийклпттцчшщъьюДЛФ' },
  serbian: { label: 'Serbian and Macedonian', script: 'Cyrl', feature: 'ss02', suffix: 'srb', langs: ['SRB', 'MKD'], codes: 'sr mk', letters: 'бгдптѓ', only: 'б' },
  marathi: { label: 'Marathi', script: 'Deva', feature: 'ss01', suffix: 'mar', langs: ['MAR'], codes: 'mr', letters: 'लश' },
  nepali: { label: 'Nepali', script: 'Deva', feature: 'ss02', suffix: 'nep', langs: ['NEP'], codes: 'ne', letters: 'अझ५८९' },
  urdu: { label: 'Urdu and Kashmiri', script: 'Arab', feature: 'ss01', suffix: 'urd', langs: ['URD', 'KSH'], codes: 'ur ks', letters: '۴۶۷' },
  sindhi: { label: 'Sindhi', script: 'Arab', feature: 'ss02', suffix: 'snd', langs: ['SND'], codes: 'sd', letters: '۴۶۷م', joined: { م: ['fina'] } },
  kurdish: { label: 'Kurdish', script: 'Arab', feature: 'ss03', suffix: 'kur', langs: ['KUR'], codes: 'ckb ku-Arab', letters: '۴۶۷ھ', joined: { ھ: JOINED } },
  jawi: { label: 'Malay in Jawi', script: 'Arab', feature: 'ss04', suffix: 'mly', langs: ['MLY'], codes: 'ms-Arab', letters: 'ٴ' },
  kyrgyz: { label: 'Kyrgyz', script: 'Arab', feature: 'ss05', suffix: 'kir', langs: ['KIR'], codes: 'ky-Arab', letters: 'ئ', joined: { ئ: JOINED } },
  turkish: { label: 'Turkish, Azerbaijani, Kazakh, Tatar, Crimean Tatar', script: 'Latn', suffix: 'trk', langs: ['TRK', 'AZE', 'KAZ', 'TAT', 'CRT'], codes: 'tr az', letters: '', shows: 'i' },
  romanian: { label: 'Romanian and Moldavian', script: 'Latn', suffix: 'rom', langs: ['ROM', 'MOL'], codes: 'ro', letters: '', instead: { Ş: 'Ș', ş: 'ș', Ţ: 'Ț', ţ: 'ț' } },
  polish: { label: 'Polish', script: 'Latn', suffix: 'plk', langs: ['PLK'], codes: 'pl', letters: 'ĆŃÓŚŹćńóśź', mark: [0x301, 0xB4] },
  catalan: { label: 'Catalan', script: 'Latn', suffix: 'cat', langs: ['CAT'], codes: 'ca', letters: '', shows: 'l·l' },
  dutch: { label: 'Dutch', script: 'Latn', suffix: 'nld', langs: ['NLD'], codes: 'nl', letters: '', shows: 'íj' },
};
/** The sets a choice stands for: one, several ('urdu+sindhi'), or all of the script. */
export const setsOf = (which, script) => { const own = Object.entries(LOCAL_FORMS).filter(([, x]) => x.script === script); const ids = String(which).split('+'); const one = own.filter(([id]) => ids.includes(id)); return (which === 'all' ? own : one.length ? one : own.slice(0, 1)).map(([, x]) => x); };
/**
 * The sets that would give something to draw in a font with these characters, for languages by code: [{ id, set, codes, shows }]. What stands in the
 * font already in the right shape (ș) is left out. `drawn`: the letters have drawings, so forms put together from them can be made too;
 * else those come with `later`. `own`: (set, letter) → the font's own rules have it already. `ligatures`: the font joins f and i, or has small capitals; only there the Turkish i differs.
 */
export const formsWanted = (codes, cps, { drawn = false, ligatures = false, own = null } = {}) => {
  const want = new Set(codes); const has = (c) => cps.has(c.codePointAt(0));
  return Object.entries(LOCAL_FORMS).flatMap(([id, set]) => {
    const mine = set.codes.split(' ').filter(c => want.has(c)); if (!mine.length) return []; if (id === 'turkish' && !ligatures) return [];
    const shows = [...new Set(set.letters)].filter(c => has(c) && !own?.(set, c) && (!set.only || set.only.includes(c))).join(' ') || Object.keys(set.instead || {}).filter(c => has(c) && !own?.(set, c)).join(' ') || (!set.letters && set.shows && [...set.shows].every(has) && !own?.(set, set.shows[0]) ? set.shows : ''); if (!shows) return [];
    return [{ id, set, codes: mine, shows, ...((set.shows || set.mark) && !drawn && { later: true }) }];
  });
};
/** The choices of a script for the list of designs: [id, label]. */
export const choicesOf = (script) => [...Object.entries(LOCAL_FORMS).filter(([, x]) => x.script === script).map(([id, x]) => [id, x.feature ? `${x.label} (set ${Number(x.feature.slice(2))})` : x.label]), ['all', 'All of these']];

const move = (cs, dx, dy) => cs.map(c => c.map(q => ({ ...q, x: Math.round(q.x + dx), y: Math.round(q.y + dy) })));
/** A letter's outline without what stands free over it (the dot of i, the acute of í), and that: [letter, above]. */
const parted = (cs) => {
  const whole = exactBounds(cs); if (!whole || cs.length < 2) return [cs, []]; const box = new Map(cs.map(c => [c, exactBounds([c])]));
  const body = cs.reduce((a, c) => (box.get(c).yMax - box.get(c).yMin > box.get(a).yMax - box.get(a).yMin ? c : a)); const top = box.get(body).yMax; const above = cs.filter(c => c !== body && box.get(c).yMin >= top - 1);
  return [cs.filter(c => !above.includes(c)), above];
};
/** Where the stem of a letter ends at its top: the middle of the ink there, and the height. */
const headOf = (cs) => { const b = exactBounds(cs); const near = cs.flat().filter(q => q.y > b.yMax - (b.yMax - b.yMin) * 0.08).map(q => q.x); return { x: (Math.min(...near) + Math.max(...near)) / 2, y: b.yMax }; };
/** What stands over `from` set over `to` in the same way. */
const headed = (to, from) => { const [body, above] = parted(from); if (!above.length || !to.length) return null; const [bare] = parted(to); const [a, b] = [headOf(body), headOf(bare)]; return [...bare, ...move(above, b.x - a.x, b.y - a.y)]; };

/**
 * The glyphs of a Latin set that are put together from what the font has:
 * [{ name, from: the glyph each master's drawing is asked of, draw: (project of a master) → { contours, advance } | null, link?, rules }]
 */
export const localParts = (p, set) => {
  const at = new Map(); p.glyphs.forEach((g, i) => { if (!g.removed) g.unicodes.forEach((cp) => { if (!at.has(cp)) at.set(cp, i); }); }); const gid = (ch) => at.get(ch.codePointAt(0)); const name = (i) => p.glyphs[i].name; const cs = (m, i) => resolveContours(m, i);
  const locl = (r) => set.langs.map(lang => ({ feature: 'locl', lang, ...r })); const sc = (i, feature) => (p.rules || []).find(r => r.kind === 'sub' && r.feature === feature && !r.lang && r.input.length === 1 && r.input[0] === name(i)); const out = [];
  if (set.suffix === 'trk') {
    const i = gid('i'); if (i === undefined) return []; const own = `${name(i)}.trk`; out.push({ name: own, from: i, link: i, rules: locl({ kind: 'sub', input: [name(i)], output: own }) }); // (i itself under another name: fi does not catch it, and it keeps its dot)
    const small = sc(i, 'smcp'); const s = small ? p.glyphs.findIndex(g => !g.removed && g.name === small.output) : -1; if (s < 0) return out;
    const [dotless, dotted] = [gid('ı'), gid('İ')];
    out.push({ name: `${own}.sc`, from: s, draw: (m) => { const c = headed(cs(m, s), cs(m, i)); return { contours: c || cs(m, s), advance: m.glyphs[s].advance }; }, rules: [{ kind: 'sub', feature: 'smcp', input: [own], output: `${own}.sc` }, ...(dotted !== undefined && !sc(dotted, 'c2sc') && p.rules.some(r => r.feature === 'c2sc') ? [{ kind: 'sub', feature: 'c2sc', input: [name(dotted)], output: `${own}.sc` }] : [])] });
    if (dotless !== undefined && !sc(dotless, 'smcp')) { const n = `${name(dotless)}.trk.sc`; out.push({ name: n, from: s, link: s, rules: [{ kind: 'sub', feature: 'smcp', input: [name(dotless)], output: n }] }); }
  }
  if (set.suffix === 'cat') [['l', ''], ['L', '.case']].forEach(([ch, end]) => { // the point between two l stands in the middle of their height, and takes no room but its own
    const [l, dot] = [gid(ch), gid('·')]; if (l === undefined || dot === undefined) return; const n = `${name(dot)}.cat${end}`;
    out.push({ name: n, from: dot, draw: (m) => { const d = exactBounds(cs(m, dot)); const b = exactBounds(cs(m, l)); return d && b ? { contours: move(cs(m, dot), -d.xMin, (b.yMin + b.yMax - d.yMin - d.yMax) / 2), advance: Math.round(d.xMax - d.xMin) } : { contours: cs(m, dot), advance: m.glyphs[dot].advance }; }, rules: locl({ kind: 'ctx', backtrack: [[name(l)]], input: [[name(dot)]], lookahead: [[name(l)]], output: n }) });
  });
  if (set.suffix === 'nld') [['í', 'j'], ['Í', 'J']].forEach(([first, ch]) => { // an accent on ij goes on both, and j with one has no code
    const [i, j] = [gid(first), gid(ch)]; if (i === undefined || j === undefined) return; const n = `${name(j)}.nld`;
    out.push({ name: n, from: j, draw: (m) => ({ contours: headed(cs(m, j), cs(m, i)) || cs(m, j), advance: m.glyphs[j].advance }), rules: locl({ kind: 'ctx', backtrack: [[name(i)]], input: [[name(j)]], lookahead: [], output: n }) });
  });
  return out;
};
