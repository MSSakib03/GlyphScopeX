// The Kerning tab: every pair in a table (filter, change, delete) and the kerning groups.

import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { SPACE_PAGES } from './areas';
import { useLater, useSlices, useWindow } from './windowed';
import toast from 'react-hot-toast';
import { lazyPart } from '../components/lazyPart';
import { Trash2, Eye, Search, Plus, Wand2 } from 'lucide-react';
import { Button } from '../components/UIComponents';
import { cn, plural } from '../utils/utils';
import { sourceOf, setKernGroup } from '../fontlab/engine/source';
import { groupAccented, groupBySides } from '../fontlab/engine/kernGroups';
import { autoKernValues, applyAutoKern } from '../fontlab/engine/autoKern';
import { useT } from '../fontlab/i18n';
import { resolveContours } from '../fontlab/engine/project';
import { scriptOf, scriptOfName, SCRIPT_BY_ID, mainScriptOf } from '../fontlab/engine/scripts';
import { spacingRule } from '../fontlab/engine/scriptTexts';
import { verticalFrame } from '../fontlab/labUtils';

import NumberField from './NumberField';
import PairView, { PairDrawing } from './PairView';
import { typingIn } from './commands';
import { autoPair } from '../fontlab/engine/autoSides';
import { kernFor, setKern, setKerning, glyphNamesIn } from '../fontlab/engine/kerning';
import { dropContext, kernInFor, setKernIn } from '../fontlab/engine/contextKern';
import ContextKern, { ThreeList } from './ContextKern';
import { threeOf, threeRows } from './kernThree';
import { fieldCls } from './styles';
import KernProposals from './KernProposals';
import { examplesOf, searchWord } from './glyphWords';
import { pairRtl } from './kernPairs';
import { worthLooking } from './kernWorth';
import { NO_OWN, ownIsSmall, ownRead, readOwn, readingOwn } from './ownKerning';
import { classesBySide, exceptionTo, groupEdge, keepProposal, keepRow, keptProposal, pairSideOf, pairsToCheck, proposalNote, proposalSig, proposalsFor, rowNames, show, shownRow, withoutGroups, wordGlyphs } from './kernPairs';
import { sheetLetters } from './toolHelpers';
import { LEARN_LEAST, learnKern, ownPairs as ownKerns } from '../fontlab/engine/kernLearn';
import { wordsWithPair } from './wordBank';
import { inPieces } from '../fontlab/engine/pieces';
import GroupPile from './GroupPile';

const ROW = 44; // height of a row of the list: only the rows in view are drawn
const HELD = { merge: true }; // an arrow key held down on a pair is one step for Undo
const order = new Intl.Collator();
const SidesPage = lazyPart(() => import('./SidesPage'));
const CollisionsPage = lazyPart(() => import('./CollisionsPage'));
const RhythmPage = lazyPart(() => import('./RhythmPage'));
const VIEWS = SPACE_PAGES.map(x => [x.id, x.label, x.hint]);
const ProofPage = lazyPart(() => import('./ProofPage'));
/** A row of the list: a pair small, its two sides by name, its value. */
const PairRow = ({ project, row, i, on, ids, value, frame, chars, members, except, onPick, onValue, onShow, onRemove }) => (
  <tr id={`kp-${row.key}`} aria-rowindex={i + 1} style={{ height: ROW }} onClick={() => onPick(row)} aria-selected={on} className={cn('border-t border-gray-100 dark:border-gray-800 cursor-pointer', on ? 'bg-brand-50 dark:bg-brand-950/50' : 'hover:bg-gray-50 dark:hover:bg-gray-900')}>
    <td className="px-3 py-0.5">{ids && <button type="button" onClick={() => onPick(row)} aria-pressed={on} aria-label={`Show ${show(row.left)} ${show(row.right)} large`} className="block rounded"><PairDrawing project={project} {...ids} value={value} frame={frame} className="h-9 w-16 text-gray-900 dark:text-gray-100" /></button>}</td>
    {[row.left, row.right].map((n, k) => <td key={k} className={cn('px-3 py-1 truncate whitespace-nowrap max-w-[10rem]', n.startsWith('@') ? 'text-brand-700 dark:text-brand-300' : 'text-gray-800 dark:text-gray-200')}>{chars[k] && <span className="mr-2 text-sm">{chars[k]}</span>}<span className={cn(chars[k] && 'text-[11px] text-gray-600 dark:text-gray-400')}>{chars[k] && /^u(ni)?[0-9A-F]{4,6}$/.test(n) ? '' : show(n)}</span>{members[k] && <span className="ml-2 text-[11px] text-gray-500 dark:text-gray-400" title={members[k]}>{members[k]}</span>}{k === 1 && except && <span className="ml-2 px-1.5 rounded-full bg-amber-100 dark:bg-amber-950/60 text-[11px] font-medium text-amber-800 dark:text-amber-300" title={`An exception to ${except}`}>exception</span>}</td>)}
    <td className="px-3 py-1"><NumberField value={value} min={-32768} max={32767} onChange={(v) => onValue(row, v)} ariaLabel={`Kerning ${show(row.left)} ${show(row.right)}`} inputClassName="min-w-[4.5rem]" /></td>
    <td className="px-2 py-1 text-right whitespace-nowrap">
      <button type="button" title="Show in a text tab" aria-label="Show in a text tab" onClick={() => onShow(row)} className="p-1.5 max-md:p-[13px] [@media(pointer:coarse)]:p-[13px] rounded text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800"><Eye size={14} /></button>
      {!row.own && <button type="button" title="Remove the pair" aria-label="Remove the pair" onClick={() => onRemove(row.key)} className="p-1.5 max-md:p-[13px] [@media(pointer:coarse)]:p-[13px] rounded text-gray-500 dark:text-gray-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"><Trash2 size={14} /></button>}
    </td>
  </tr>
);

const PairsView = ({ project, apply, onShowPair, gridNames = [], onSay = null, start = '' }) => {
  const src = sourceOf(project);
  const eg = useMemo(() => examplesOf(project), [project]); // the hints speak of the font's own letters
  const kerning = useMemo(() => src.kerning || {}, [src.kerning]);
  const groups = useMemo(() => src.groups || {}, [src.groups]);
  const [q, setQ] = useState(start); const [picked, setPicked] = useState(null); // the row picked in the list
  const look = (text) => { setQ(text); setPicked(null); }; // (another pair is asked for: the row picked before says nothing any more)
  const [sort, setSort] = useState('pair');
  const [gName, setGName] = useState('');
  const [gText, setGText] = useState('');
  const [sides, setSides] = useState({ left: true, right: true });
  const makeGroup = () => {
    const name = gName.trim().replace(/^@/, '').replace(/\s+/g, '_');
    const list = glyphNamesIn(project, gText);
    if (list.unknown.length) { toast.error(`Not in the font: ${list.unknown.slice(0, 10).join(' ')}`); return; }
    const members = gText.trim() ? list.names : gridNames;
    if (!name || !members.length) { toast.error(!name ? 'Give the group a name.' : 'Type the glyphs, or select them in the Font tab.'); return; }
    const on = ['left', 'right'].filter(k => sides[k]);
    apply(p => on.reduce((acc, edge) => members.reduce((a, n) => setKernGroup(a, n, pairSideOf(project, idOf.get(n), edge), name), acc), p), `Kerning group ${name}`);
    setGName(''); setGText('');
  };
  const autoGroups = () => {
    let done = null;
    apply((p) => { const r = groupAccented(p); done = r; return r.project; }, 'Grouped accented letters');
    setTimeout(() => (done?.glyphs ? toast.success(`${plural(done.glyphs, 'glyph side')} put in ${plural(done.groups, 'group')}.`) : toast('No accented letters to group.')), 0);
  };
  const sideGroups = () => {
    let done = null;
    apply((p) => {
      const f = verticalFrame(p);
      const r = groupBySides(p, { scriptOf, rtl: (id) => SCRIPT_BY_ID[id]?.dir === 'rtl', resolve: (q, gid) => resolveContours(q, gid), bottom: f.bottom, top: f.top });
      done = r; return r.project;
    }, 'Grouped letters by their sides');
    setTimeout(() => (done?.glyphs ? toast.success(`${plural(done.glyphs, 'glyph side')} put in ${plural(done.groups, 'group')}.`) : toast('No letters with sides alike enough to group.')), 0);
  };
  // Kerning from the shapes, for the letters typed (by default the font's own letters of its main script)
  const t = useT();
  const defaultLetters = useMemo(() => {
    const main = mainScriptOf(project);
    const out = [];
    project.glyphs.forEach((g) => {
      const cp = g.unicodes[0];
      if (g.removed || cp === undefined || !(g.contours?.length || g.components?.length)) return;
      const ch = String.fromCodePoint(cp);
      if (/\p{L}/u.test(ch) && scriptOf(cp) === main && out.length < 60) out.push(ch);
    });
    return out.join('');
  }, [project]);
  const [akText, setAkText] = useState(null);
  const [akStrength, setAkStrength] = useState(80);
  const [akReplace, setAkReplace] = useState(false);
  const [atWork, setAtWork] = useState(false);
  // what was proposed is kept with the project until it is finished or closed (kernPairs.js): leaving the page or opening the project again loses nothing
  const proposed = useMemo(() => keptProposal(project), [project]);
  const keepProposed = (next) => apply(p => keepProposal(p, next), 'Proposed kerning', { record: false });
  const [taught, setTaught] = useState(''); // what was learned from the pairs made here, in words
  const autoKern = async (learn = false) => {
    // (learning: with no letters typed, those of the script the pairs made here are of)
    const kinOf = (gid) => { const g = project.glyphs[gid]; return g.unicodes.length ? scriptOf(g.unicodes[0]) : scriptOfName(g.name || ''); };
    const count = new Map(); if (learn === true) ownKerns(project).forEach((x) => { const k = kinOf(x.left); count.set(k, (count.get(k) || 0) + 1); });
    const main = [...count].sort((a, b) => b[1] - a[1])[0]?.[0];
    const mine = akText === null && main ? project.glyphs.flatMap(g => (!g.removed && (g.contours?.length || g.components?.length) && g.unicodes.some(c => scriptOf(c) === main && /\p{L}/u.test(String.fromCodePoint(c)) && String.fromCodePoint(c).normalize('NFD').length === 1) ? [String.fromCodePoint(g.unicodes[0])] : [])).slice(0, 80).join('') : null;
    const chars = [...new Set(sheetLetters(project, mine ?? akText ?? defaultLetters).letters)];
    const gids = chars.map(c => project.glyphs.findIndex(g => !g.removed && g.unicodes.includes(c.codePointAt(0)))).filter(i => i >= 0);
    if (gids.length < 2) { toast.error(t('Type at least two letters the font has.')); return; }
    const pairs = gids.flatMap(a => gids.map(b => [a, b]));
    setAtWork(true); await new Promise((ok) => { setTimeout(ok, 30); }); // the button says so first
    try {
      const f = verticalFrame(project);
      const how = { resolve: (q, gid) => resolveContours(q, gid), bottom: f.bottom, top: f.top, rtl: (gid) => pairRtl(project, gid, gid) };
      const learned = learn === true ? learnKern(project, pairs, { ...how, script: kinOf }) : null;
      setTaught(learned ? `Learned from ${plural(learned.from, 'pair')} of yours: you kern at ${Math.round(learned.strength * 100)}% of what the shapes ask for${learned.within === null ? '' : `, and your own pairs are met to within ${learned.within} units on average`}.` : '');
      const vals = learned ? learned.values : autoKernValues(project, pairs, { ...how, strength: akStrength / 100, zeros: akReplace });
      const all = proposalsFor(project, vals, { replace: akReplace }); const worth = learned ? worthLooking(project, all) : null; const list = worth ? worth.list : all;
      if (worth?.left) setTaught(s => `${s} ${plural(list.length, 'pair')} worth a look, those that words have most first; ${worth.left.toLocaleString()} more would change too little, or stand together in hardly any word.`);
      if (list.length) keepProposed({ list, total: list.length, mode: 'groups', replace: akReplace, names: gids.map(i => project.glyphs[i].name), sig: proposalSig(project, gids) }); else toast(t('Every pair already looks even.'));
    } finally { setAtWork(false); }
  };
  // a group taken is one step for Undo; what is left stays proposed
  const takeProposals = (groups) => {
    const items = groups.flatMap(g => g.items); if (!items.length) return;
    const one = groups.length === 1 ? groups[0] : null; const nm = (gid) => charOfName.get(project.glyphs[gid].name) || project.glyphs[gid].name;
    // the pairs and the shorter list are one step: Undo brings the kerning back as it was and the pairs back into the list
    apply(p => keepProposal(applyAutoKern(p, items, { replace: proposed.replace }), { ...proposed, list: withoutGroups(proposed.list, groups) }), one ? (one.items.length > 1 ? `Kerned ${plural(one.items.length, 'pair')} with ${nm(one.gid)}` : `Kerned ${nm(one.worst.left)}${nm(one.worst.right)}`) : `Kerned ${plural(items.length, 'pair')} from the shapes`);
  };
  const leaveProposals = (groups) => keepProposed({ ...proposed, list: withoutGroups(proposed.list, groups) });
  const charOfName = useMemo(() => {
    const m = new Map();
    project.glyphs.forEach(g => { if (!g.removed && g.unicodes[0] !== undefined) m.set(g.name, String.fromCodePoint(g.unicodes[0])); });
    return m;
  }, [project]);
  const idOf = useMemo(() => { const m = new Map(); project.glyphs.forEach((g, i) => { if (!g.removed) { if (!m.has(g.name)) m.set(g.name, i); g.unicodes.forEach(cp => { const ch = String.fromCodePoint(cp); if (!m.has(ch)) m.set(ch, i); }); } }); return m; }, [project]);
  const sample = (name) => {
    if (name.startsWith('@')) { const first = groups[name]?.find(n => idOf.has(n)); return first ? charOfName.get(first) || `/${first} ` : ''; }
    return charOfName.get(name) || `/${name} `;
  };

  // the pairs an opened font came with; one changed here is replaced by the project's
  const { glyphs, raw } = project;
  const [, setRead] = useState(null);
  const ownNow = src.kernAdds ? NO_OWN : ownRead(glyphs, raw) || (ownIsSmall(glyphs, raw) ? readOwn(glyphs, raw) : null);
  useEffect(() => {
    if (ownNow) return undefined;
    // a font that kerns whole classes has hundreds of thousands of pairs: they are read once the page is drawn, a piece at a time
    let off = false; const id = setTimeout(() => { inPieces(readingOwn(glyphs, raw), { stop: () => off }).then((got) => { if (got && !off) setRead(got); }); }, 60);
    return () => { off = true; clearTimeout(id); };
  }, [glyphs, raw, ownNow]);
  const reading = !ownNow;
  const { own, ownCount } = ownNow || NO_OWN;
  const [listOwn, setListOwn] = useState(false);
  const ownShown = listOwn && own.length > 0;

  const [kind, setKind] = useState('all'); const bySide = useMemo(() => classesBySide(groups), [groups]);
  const rows = useMemo(() => {
    // "A V" or just "AV"
    const s = q.trim(); const [l = '', r = ''] = !s.includes(' ') && [...s].length === 2 ? [...s] : s.split(/\s+/);
    // one character means that character; anything longer can be the start of a name
    const is = (name, f) => name === f || charOfName.get(name) === f || (idOf.has(f) && idOf.get(f) === idOf.get(name)); // (a glyph can have several characters: A is also Α and А)
    const m = (name, f) => !f || f === '*' || is(name, f) || (([...f].length > 1 || f === '@') && show(name).toLowerCase().startsWith(f.toLowerCase())) || (name.startsWith('@') && (groups[name] || []).some(n => is(n, f)));
    const list = (ownShown ? own : Object.entries(kerning).map(([key, value]) => { const [left, right] = key.split('|'); return { key, left, right, value }; }))
      .filter(x => m(x.left, l) && m(x.right, r) && (kind === 'all' || ownShown || keepRow(x, kind, kerning, bySide)));
    if (sort === 'value') list.sort((a, b) => a.value - b.value);
    else { // names are put in order once: a font can have hundreds of thousands of pairs
      const used = new Set(); list.forEach((x) => { used.add(x.left); used.add(x.right); });
      const rank = new Map([...used].sort((a, b) => order.compare(show(a), show(b))).map((n, i) => [n, i]));
      list.sort((a, b) => rank.get(a.left) - rank.get(b.left) || rank.get(a.right) - rank.get(b.right));
    }
    return list;
  }, [kerning, own, ownShown, q, sort, charOfName, idOf, groups, kind, bySide]);
  // three letters: a room of their own where a sign stands between two (typed as "T . A", or picked in their list)
  const three = kind === 'three'; const words = q.trim().split(/\s+/).filter(Boolean);
  const trio = useMemo(() => { const s = q.trim(); const parts = /\s/.test(s) ? s.split(/\s+/) : [...s].length === 3 && /[^A-Za-z0-9*]/.test(s) && !idOf.has(s) ? [...s] : []; const ids = parts.map(x => idOf.get(x)); return parts.length === 3 && ids.every(i => i !== undefined) ? ids : null; }, [q, idOf]);
  const threes = useMemo(() => {
    const is = (name, f) => f === '*' || name === f || charOfName.get(name) === f || show(name).toLowerCase() === f.toLowerCase() || (idOf.has(f) && idOf.get(f) === idOf.get(name)) || (name.startsWith('@') && (src.groups?.[name] || []).some(n => n === f || charOfName.get(n) === f));
    return three || trio ? threeRows(project).filter(x => trio || words.every((f, i) => i > 2 || is([x.left, x.between, x.right][i], f))) : [];
  }, [project, three, trio, words.join(' '), charOfName, idOf, src.groups]); // eslint-disable-line react-hooks/exhaustive-deps
  const trioNames = trio && trio.map(i => project.glyphs[i].name); const trioKey = trio && kernInFor(project, ...trioNames).key; const trioAt = trioKey ? threes.findIndex(x => x.key === trioKey) : -1;
  const lookAt = (gids) => look(gids.map(i => searchWord(project, i)).join(' '));
  const stepThree = (d) => { const next = threes[Math.max(0, Math.min(threes.length - 1, trioAt + d))]; const gids = next && threeOf(project, next, idOf); if (gids) lookAt(gids); };
  const [onlyThree, setOnlyThree] = useState(false); const wordsOf = (names) => names.map(n => charOfName.get(n) || show(n)).join(' ');
  const setThree = (value, held = undefined) => { apply(p => setKernIn(p, ...trioNames, value, { exception: onlyThree && !!trioKey?.includes('@') }), `Kerned ${wordsOf(trioNames)}`, held); onSay?.(`${wordsOf(trioNames)}: ${value.join(', ')}`); };
  const removeThree = (key) => apply(p => dropContext(p, key), 'Removed a room of three glyphs');
  const valueOf = (x) => (x.own ? kernFor(project, x.left, x.right).value : x.value);

  // the pair shown large: the row picked, or two characters typed in the search that have none yet
  const frame = useMemo(() => verticalFrame(project), [project]);
  const gidsOf = (row) => { const at = rowNames(project, row, groups, n => idOf.has(n)); if (!at) return null; const [l, r] = at.map(n => idOf.get(n)); return { left: l, right: r, rtl: pairRtl(project, l, r) }; };
  const showRowText = (x) => { const [l, r] = rowNames(project, x, groups, n => idOf.has(n)) || [x.left, x.right]; onShowPair(`${sample(l)}${sample(r)}`.replace(/\s+$/, '')); };
  const typed = trio || three ? null : (() => { const s = q.trim(); const parts = s.includes(' ') ? s.split(/\s+/) : [...s]; if (parts.length !== 2 || (parts.includes('*') && rows.length)) return null; const [l, r] = parts.map(x => idOf.get(x)); return l === undefined || r === undefined ? null : { left: l, right: r }; })();
  // (two glyphs typed whose value comes from a class are shown themselves, not the first letters of the class; the class's row is marked)
  const { row, at: shownAt } = shownRow(project, rows, picked, typed);
  const pair = trio || three ? null : row ? gidsOf(row) && { ...gidsOf(row), value: valueOf(row) } : typed ? { ...typed, rtl: pairRtl(project, typed.left, typed.right), value: kernFor(project, project.glyphs[typed.left].name, project.glyphs[typed.right].name).value } : null;
  const { box: listBox, onScroll: listScroll, show: showRow, ...seen } = useWindow(rows.length, ROW, { head: 30, over: 4 });
  const stage = useSlices(3, typeof document === 'undefined' ? 3 : 1); // the pair first, then the list, then the groups: three short pieces of work instead of a long one
  /** For screen readers: the pair one stepped to, or its new value. */
  const sayPair = (x, value) => onSay?.(`${show(x.left)} ${show(x.right)}: ${Math.round(value) || 0}`);
  const step = (d) => { const next = rows[Math.max(0, Math.min(rows.length - 1, shownAt + d))]; if (!next) return; setPicked(next.key); sayPair(next, valueOf(next)); showRow(rows.indexOf(next)); };
  const names = (l, r) => [project.glyphs[l].name, project.glyphs[r].name]; const kerned = (l, r) => `Kerned ${[l, r].map(n => charOfName.get(n) || show(n)).join(' ')}`;
  // a pair of 0 is kept: it can be an exception to its group. Removing has its own button
  const setValue = (x, value, held = undefined) => apply((p) => (x.own ? setKern(p, x.left, x.right, value) : setKerning(p, { ...sourceOf(p).kerning, [x.key]: Math.round(value) || 0 })), kerned(x.left, x.right), held);
  // a pair set to 0 stays in the list while it is worked on, so stepping goes on from there
  const [only, setOnly] = useState(false); const [word, setWord] = useState(''); const pairBox = useRef(null);
  // where the value of two typed glyphs comes from: a pair between classes can be changed for them alone
  const fromClass = (() => { if (row || !typed) return null; const key = kernFor(project, project.glyphs[typed.left].name, project.glyphs[typed.right].name).key; return key && key.includes('@') ? key.split('|').map(show).join(' ') : null; })();
  const setPair = (value, held = undefined) => {
    if (row) { setPicked(row.key); setValue(row, value, held); }
    else if (typed) apply((p) => setKern(p, project.glyphs[typed.left].name, project.glyphs[typed.right].name, value, { exception: only && !!fromClass }), kerned(...names(typed.left, typed.right)), held);
    sayPair(row || { left: project.glyphs[typed.left].name, right: project.glyphs[typed.right].name }, value);
  };
  const autoOne = () => { if (!pair) return; const v = autoPair(project, pair.left, pair.right, frame); if (v === null) toast('Draw both letters and a straight letter of the script first.', { id: 'kern-auto' }); else setPair(v); };
  useEffect(() => {
    const onKey = (e) => {
      if (typingIn(e) || e.target?.type === 'range' /* (the arrows move the slider) */ || e.ctrlKey || e.metaKey || e.altKey || !pair || proposed /* (the pair is not on the page then) */ || document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      const n = e.shiftKey ? 10 : 1;
      const act = { ArrowUp: () => step(-1), ArrowDown: () => step(1), ArrowLeft: () => setPair(pair.value - n, HELD), ArrowRight: () => setPair(pair.value + n, HELD), ';': autoOne }[e.key];
      if (act) { e.preventDefault(); act(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });


  const wordGids = useMemo(() => (word.trim() ? wordGlyphs(project, word) : []), [project, word]);
  // (the field is filled with the letters, as somebody would type them: "A V", not "uni0041 uni0056")
  const pickPair = (l, r) => { if (!pair || pair.left !== l || pair.right !== r) look(`${searchWord(project, l)} ${searchWord(project, r)}`); };
  const kernPair = (l, r, value, held = undefined) => { apply(p => setKern(p, ...names(l, r), value, { exception: only && !!fromClass }), kerned(...names(l, r)), held); onSay?.(`${names(l, r).join(' ')}: ${Math.round(value) || 0}`); };
  const check = useMemo(() => pairsToCheck(project), [project]); const spacing = spacingRule(mainScriptOf(project)); // (some scripts are spaced and hardly ever kerned)
  const [pl, pr] = pair ? [pair.left, pair.right] : [null, null]; const pairWords = useMemo(() => (pl === null ? [] : wordsWithPair(project, ...[pl, pr].map(i => { const cp = project.glyphs[i]?.unicodes[0]; return cp === undefined ? '' : String.fromCodePoint(cp); }))), [project, pl, pr]);
  const remove = (key) => apply((p) => { const k = { ...sourceOf(p).kerning }; delete k[key]; return setKerning(p, k); }, 'Removed a kerning pair');
  const groupRows = Object.entries(groups).filter(([k]) => k.startsWith('@kern')).sort(([a], [b]) => a.slice(7).localeCompare(b.slice(7)) || a.localeCompare(b));

  return (
    <div className="h-full flex max-lg:flex-col max-lg:overflow-y-auto min-h-0">
      <div className="lg:flex-1 min-w-0 flex flex-col">
        <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-gray-200 dark:border-gray-800">
          <div className="relative flex-1 min-w-[9rem] max-w-sm">
            <Search size={14} className="absolute left-2 top-1/2 -translate-y-1/2 text-gray-500 dark:text-gray-400" />
            <input value={q} onChange={(e) => look(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && (pair || trio)) { e.preventDefault(); pairBox.current?.focus(); } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); (trio || three ? stepThree : step)(e.key === 'ArrowDown' ? 1 : -1); } }} placeholder={`Find or start a pair: ${eg.pair.join('')}, ${eg.pair[0]} * or * ${eg.pair[1]}; three: ${eg.pair[0]} . ${eg.pair[1]}`} aria-label="Find a pair" title="Enter: on to the pair, where the arrow keys kern it" className={cn(fieldCls, 'pl-7 max-md:h-10 [@media(pointer:coarse)]:h-10')} />
          </div>
          <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Order" className={cn(fieldCls, 'w-32 max-md:h-10 [@media(pointer:coarse)]:h-10')}><option value="pair">By pair</option><option value="value">By value</option></select>
          {!ownShown && <select value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Kind of pair" className={cn(fieldCls, 'w-36 max-md:h-10 [@media(pointer:coarse)]:h-10')}><option value="all">All pairs</option><option value="classes">With a class</option><option value="glyphs">Two glyphs</option><option value="exceptions">Exceptions</option><option value="three">Three letters</option></select>}
          {own.length > 0 && <select value={ownShown ? 'own' : 'made'} onChange={(e) => setListOwn(e.target.value === 'own')} aria-label="Which pairs" title="A pair you change replaces the font’s own" className={cn(fieldCls, 'w-40 max-md:h-10 [@media(pointer:coarse)]:h-10')}><option value="made">Made here</option><option value="own">The font’s own</option></select>}
          <span className="text-xs text-gray-500 dark:text-gray-400 tabular-nums">{trio || three ? `${plural(threes.length, 'room')} of three` : plural(rows.length, 'pair')}{!trio && !three && ownShown && ownCount > own.length && ` in the first ${own.length.toLocaleString()} of ${ownCount.toLocaleString()}`}{reading && ' · reading the font’s own pairs…'}</span>
        </div>
        {spacing.how !== 'kern' && stage > 1 && <p className="px-3 py-1.5 border-b border-gray-200 dark:border-gray-800 text-xs text-gray-700 dark:text-gray-200" data-spacing-rule>{t(spacing.text)}</p>}
        {check.length > 0 && stage > 1 && (
          <div className="flex items-center gap-1.5 px-3 py-1.5 border-b border-gray-200 dark:border-gray-800 overflow-x-auto no-scrollbar" role="group" aria-label="Pairs to check first">
            <span className="shrink-0 text-[11px] font-medium text-gray-500 dark:text-gray-400" title="The pairs that most often need kerning in this script">Check first</span>
            {check.map(c => <button key={c.text} type="button" onClick={() => look(`${searchWord(project, c.left)} ${searchWord(project, c.right)}`)} aria-pressed={!!pair && pair.left === c.left && pair.right === c.right} title={c.kerned ? `${c.text}: ${c.value}` : `${c.text}: no kerning yet`} className={cn('shrink-0 inline-flex items-center gap-1 h-8 max-md:h-10 max-md:min-w-10 [@media(pointer:coarse)]:h-10 [@media(pointer:coarse)]:min-w-10 justify-center px-2 rounded-full border text-xs', pair && pair.left === c.left && pair.right === c.right ? 'border-brand-600 bg-brand-600 text-onpress' : c.kerned ? 'border-brand-200 dark:border-brand-900 bg-brand-50 dark:bg-brand-950/50 text-brand-800 dark:text-brand-200' : 'border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:border-brand-400')}><span>{c.text}</span>{c.kerned && <span className="text-[11px] tabular-nums opacity-80">{c.value}</span>}</button>)}
          </div>
        )}
        {pair && !proposed && <PairView words={pairWords} boxRef={pairBox} project={project} pair={pair} gids={wordGids} word={word} onWord={setWord} onKernPair={kernPair} onPickPair={pickPair} from={fromClass} only={only} onOnly={setOnly} onValue={v => setPair(v)} onAuto={autoOne} onStep={step} at={shownAt} total={rows.length} />}
        {trio && !proposed && <ContextKern key={trio.join()} boxRef={pairBox} project={project} gids={trio} frame={frame} onValue={setThree} onStep={stepThree} onRemove={trioKey ? () => removeThree(trioKey) : null} at={trioAt} total={threes.length} from={trioKey?.includes('@') ? trioKey.split('|').map(show).join(' ') : null} only={onlyThree} onOnly={setOnlyThree} nameOf={i => charOfName.get(project.glyphs[i].name) || project.glyphs[i].name} />}
        {proposed && taught && <p role="status" className="px-4 pt-2 text-xs text-gray-700 dark:text-gray-200">{taught}</p>}
        {proposed && <KernProposals project={project} frame={frame} list={proposed.list} total={proposed.total} mode={proposed.mode} onMode={(mode) => keepProposed({ ...proposed, mode })} onAccept={takeProposals} onReject={leaveProposals} onClose={() => keepProposed(null)} onShow={x => onShowPair(`${sample(project.glyphs[x.left].name)}${sample(project.glyphs[x.right].name)}`.replace(/\s+$/, ''))} stale={proposed.stale} note={proposalNote(project, proposed.names.map(n => idOf.get(n)).filter(i => i !== undefined))} charOf={(n) => charOfName.get(n)} rtlOf={(l, r) => pairRtl(project, l, r)} />}
        <div ref={listBox} onScroll={listScroll} className={cn('flex-1 max-lg:flex-none max-lg:max-h-[60vh] overflow-y-auto custom-scrollbar', proposed && 'hidden')}>
          {trio || three ? (threes.length
            ? <ThreeList project={project} rows={threes} picked={trioKey} frame={frame} idOf={idOf} threeOf={threeOf} charOf={n => charOfName.get(n)} onPick={(x, gids) => lookAt(gids)} onRemove={removeThree} />
            : <p className="p-10 text-center text-sm text-gray-500 dark:text-gray-400">{trio ? 'Change a value above and these three join the list.' : `Two letters can need another room when a sign stands between them. Type the three above with spaces, such as ${eg.pair[0]} . ${eg.pair[1]}`}</p>
          ) : !rows.length ? (
            <div className="p-10 text-center text-sm text-gray-500 dark:text-gray-400 space-y-3">
              <p>{typed && pair?.value ? 'This pair has a value already: from the font itself, or from a group. Change it above and it joins the list.' : typed ? 'A new pair: change its value above and it joins the list.' : ownShown || Object.keys(kerning).length ? 'No pair matches.' : own.length ? `The font has ${plural(ownCount, 'kerning pair')} of its own, and none made here yet. They stay as they are; a pair you change replaces the font’s.` : 'No kerning yet. Let the Studio propose the pairs that need it (nothing is changed until you take them), or type two letters above.'}</p>
              {!typed && !ownShown && !Object.keys(kerning).length && <div className="flex flex-wrap justify-center gap-2">{own.length > 0 && <Button variant="outline" onClick={() => setListOwn(true)}>List the font’s own pairs</Button>}<Button onClick={() => autoKern()} disabled={atWork} className="lg:hidden"><Wand2 size={15} /> {atWork ? t('Measuring…') : t('Propose kerning')}</Button></div>}
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-white dark:bg-gray-950 text-[11px] text-gray-500 dark:text-gray-400 text-left"><tr><th className="px-3 py-1.5 font-medium w-24">Pair</th><th className="px-3 py-1.5 font-medium">Left</th><th className="px-3 py-1.5 font-medium">Right</th><th className="px-3 py-1.5 font-medium w-28">Value</th><th className="w-20" /></tr></thead>
              <tbody>
                {seen.before > 0 && <tr aria-hidden="true" style={{ height: seen.before }}><td colSpan={5} /></tr>}
                {stage > 1 && rows.slice(seen.from, seen.to).map((row, k) => <PairRow key={row.key} project={project} row={row} i={seen.from + k} on={seen.from + k === shownAt} ids={gidsOf(row)} value={valueOf(row)} frame={frame} chars={[charOfName.get(row.left), charOfName.get(row.right)]} members={[row.left, row.right].map(n => (n.startsWith('@') ? (groups[n] || []).slice(0, 8).map(x => charOfName.get(x) || x).join(' ') : ''))} except={row.own ? null : exceptionTo(row, kerning, bySide)?.split('|').map(show).join(' ')}
                  onPick={(x) => setPicked(x.key)} onValue={(x, v) => setValue(x, v)} onShow={showRowText} onRemove={remove} />)}
                {seen.after > 0 && <tr aria-hidden="true" style={{ height: seen.after }}><td colSpan={5} /></tr>}
              </tbody>
            </table>
          )}
        </div>
      </div>
      <aside className="lg:w-72 shrink-0 border-t lg:border-t-0 lg:border-l border-gray-200 dark:border-gray-800 lg:overflow-y-auto custom-scrollbar p-3" aria-label="Kerning groups">
        {stage > 2 && <>
        <h3 className="text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400 mb-2">Groups</h3>
        <div className="mb-4 space-y-2 rounded-lg border border-gray-200 dark:border-gray-800 p-2">
          <input value={gName} onChange={(e) => setGName(e.target.value)} placeholder={`Group name, e.g. ${eg.group[0]}`} aria-label="Group name" className={cn(fieldCls, 'max-md:h-10 [@media(pointer:coarse)]:h-10')} />
          <input value={gText} onChange={(e) => setGText(e.target.value)} placeholder={gridNames.length ? `${gridNames.length} selected in the Font tab, or type: ${eg.group.join(' ')}` : `Glyphs: ${eg.group.join(' ')}`} aria-label="Glyphs in the group" className={cn(fieldCls, 'max-md:h-10 [@media(pointer:coarse)]:h-10')} />
          <div className="flex items-center gap-3 text-xs text-gray-600 dark:text-gray-300">
            {[['left', 'Left side'], ['right', 'Right side']].map(([k, label]) => <label key={k} className="flex items-center gap-1"><input type="checkbox" checked={sides[k]} onChange={(e) => setSides(x => ({ ...x, [k]: e.target.checked }))} className="rounded text-brand-600" />{label}</label>)}
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Button size="sm" onClick={makeGroup} disabled={!sides.left && !sides.right} className="max-md:min-h-10 [@media(pointer:coarse)]:min-h-10"><Plus size={14} /> Make</Button>
            <Button size="sm" variant="outline" onClick={autoGroups} title="À Á Â … kern like A" className="max-md:min-h-10 [@media(pointer:coarse)]:min-h-10"><Wand2 size={14} /> Accented letters</Button>
          </div>
          <Button size="sm" variant="outline" onClick={sideGroups} className="max-md:min-h-10 [@media(pointer:coarse)]:min-h-10 max-w-full !whitespace-normal text-left" title="Letters of one script whose sides have the same shape: H I N M on the left, ب ت ث in Arabic, ক ফ in Bengali…"><Wand2 size={14} /> By the shape of the sides (any script)</Button>
          <p className="text-[11px] text-gray-500 dark:text-gray-400">Group glyphs whose sides have the same shape{eg.latin ? ': the left sides of O C G Q, the right sides of O D Q' : `, such as ${eg.group.join(' ')} where their sides are alike`}.</p>
        </div>
        <div className="space-y-1.5 rounded-lg border border-gray-200 dark:border-gray-800 p-2.5">
          <div className="text-xs font-semibold text-gray-800 dark:text-gray-100">{t('Kern automatically')}</div>
          <p className="text-[11px] text-gray-500 dark:text-gray-400">{t('Every pair of these letters is measured against the font’s own rhythm, the sides as you set them. A letter beside itself is never kerned, and no value is larger than a part of the letter’s width. Any script; right-to-left pairs are read right to left.')}</p>
          <textarea value={akText ?? defaultLetters} onChange={(e) => setAkText(e.target.value)} rows={2} aria-label={t('Letters to kern')} dir="auto" className={cn(fieldCls, 'font-normal text-sm')} />
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-gray-600 dark:text-gray-400">
            <label className="flex items-center gap-1">{t('Strength')} <input type="range" min={20} max={120} value={akStrength} onChange={(e) => setAkStrength(Number(e.target.value))} className="w-24 accent-brand-600" /> {akStrength}%</label>
            <label className="flex items-center gap-1"><input type="checkbox" checked={akReplace} onChange={(e) => setAkReplace(e.target.checked)} className="accent-brand-600" /> {t('Replace kerning that is there')}</label>
          </div>
          <Button size="sm" onClick={() => autoKern()} disabled={atWork} className="max-md:min-h-10 [@media(pointer:coarse)]:min-h-10"><Wand2 size={14} /> {atWork ? t('Measuring…') : t('Propose kerning')}</Button>
          <Button size="sm" variant="outline" onClick={() => autoKern(true)} disabled={atWork || Object.keys(kerning).length < LEARN_LEAST} className="max-md:min-h-10 [@media(pointer:coarse)]:min-h-10"><Wand2 size={14} /> Finish from my pairs</Button>
          <p className="text-[11px] text-gray-500 dark:text-gray-400">{Object.keys(kerning).length < LEARN_LEAST ? `Kern ten to thirty pairs by eye first (${Object.keys(kerning).length} so far, ${LEARN_LEAST} at least): the others are then proposed the way you kern.` : 'The other pairs, the way you kerned yours: as strongly, and like the pairs of yours they look like.'}</p>
          <p className="text-[11px] text-gray-500 dark:text-gray-400">Nothing is changed yet: you see each letter’s pairs as they are and as proposed, and take or leave them.</p>
        </div>
        {!groupRows.length && <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">Glyphs with the same shape on one side kern alike. Put them in a group from the inspector (Kern group fields), and kerning one kerns them all.</p>}
        <ul className="space-y-2">
          {groupRows.map(([name, members]) => (
            <li key={name} className="text-xs">
              <div className="font-medium text-gray-800 dark:text-gray-200">{show(name)} <span className="text-gray-500 dark:text-gray-400 font-normal">{groupEdge(project, name, members)} side</span></div>
              <div className="text-gray-500 dark:text-gray-400 break-words">{members.map(n => charOfName.get(n) || n).join(' ')}</div>
              {(() => { const ids = members.map(n => idOf.get(n)).filter(i => i !== undefined && (project.glyphs[i].contours?.length || project.glyphs[i].components?.length)); return ids.length > 1 && <GroupPile project={project} gids={ids} edge={groupEdge(project, name, members)} frame={frame} nameOf={i => charOfName.get(project.glyphs[i].name) || project.glyphs[i].name} onTakeOut={i => apply(p => setKernGroup(p, p.glyphs[i].name, name.startsWith('@kern1.') ? 'left' : 'right', ''), `Took ${charOfName.get(project.glyphs[i].name) || project.glyphs[i].name} out of ${show(name)}`)} />; })()}
            </li>
          ))}
        </ul>
        </>}
      </aside>
    </div>
  );
};

/** The page. Its frame is drawn at once; the list and the pair come in right after, in pieces that leave the page free. */
const KerningTab = (props) => {
  const later = useLater(); const view = VIEWS.some(v => v[0] === props.tab?.page) ? props.tab.page : 'pairs'; const pick = (page) => props.setTab({ page });
  const [start, setStart] = useState({ q: '', n: 0 }); // a pair asked for from another view
  const kernPair = (names) => { setStart(s => ({ q: names.join(' '), n: s.n + 1 })); pick('pairs'); };
  const wait = <div className="p-6 text-sm text-gray-500 dark:text-gray-400" aria-busy="true">{VIEWS.find(v => v[0] === view)?.[1]}…</div>;
  return (
    <div className="touch-40 h-full min-h-0 flex flex-col">
      <div className="flex-1 min-h-0">
        {!later ? wait : view === 'sides' ? <Suspense fallback={wait}><SidesPage project={props.project} apply={props.apply} onOpenGlyph={props.onOpenGlyph} /></Suspense> : view === 'whole' ? <Suspense fallback={wait}><RhythmPage project={props.project} apply={props.apply} compiled={props.compiled} onOpenGlyph={props.onOpenGlyph} /></Suspense> : view === 'hits' ? <Suspense fallback={wait}><CollisionsPage project={props.project} buffer={props.compiled?.of === props.project ? props.compiled.buffer : null} texts={props.texts} onKernPair={kernPair} onShowText={props.onShowPair} /></Suspense> : view === 'proof' ? <Suspense fallback={wait}><div className="h-full overflow-y-auto custom-scrollbar p-4"><div className="max-w-4xl 2xl:max-w-6xl"><ProofPage project={props.project} family={props.compiled?.family} /></div></div></Suspense> : <PairsView key={start.n} start={start.q} {...props} />}
      </div>
    </div>
  );
};

export default KerningTab;
