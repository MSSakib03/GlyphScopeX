// What a new font is made of, as it is chosen on the page (NewFontWizard.jsx): scripts and their sets, a style for each, names, heights,
// characters, and what to begin from; and the making of it.

import { useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { plural } from '../utils/utils';
import { metricsOf } from '../fontlab/engine/newFont';
import { familyName } from '../fontlab/engine/project';
import { SCRIPT_BY_ID, metricsForScripts, scriptsOfText } from '../fontlab/engine/scripts';
import { typeBeside, typeById, typeScript, typeScriptOf, typesFor, typesOf } from '../fontlab/engine/fontTypes';
import { getPref, setPref } from '../fontlab/labPrefs';
import { largerSet, targetSet } from './glyphSets';
import { startFont, charsFor, scriptsOf, seedsFor } from './startFont';
import { kindOfTypes } from './typeFacts';
import { entryOf, ownWays, withBasics } from './scriptList';

const readSvgs = (files) => Promise.all(files.filter(f => /\.svg$/i.test(f.name)).map(async f => ({ name: f.name, text: await f.text() })));

/** The type of each script: what was chosen, else the usual first one for its language, and beside a script that has one the type that goes with it. */
const typesNow = (ids, own, sets) => {
  const keys = [...new Set([...sets.map(id => typeScriptOf(targetSet(id))), ...ids.map(typeScript)])].filter(s => s && !(s === 'Hani' && sets.some(id => /^(lang\+?|step):(ja|ko)\b/.test(id)) && !sets.some(id => /^(lang\+?|step):zh/.test(id)))).filter(s => typesOf(s).length); const lang = (s) => sets.map(id => targetSet(id)).find(x => x?.lang && typeScriptOf(x) === s)?.lang;
  const main = keys.find(s => own[s]) || keys.find(s => s !== 'Latn') || keys[0]; const first = own[main] || (main && typesFor(main, lang(main))[0].id); return Object.fromEntries(keys.map(s => [s, own[s] || (s === main ? first : typeBeside(main, first, s))]));
};
const heightsOf = (all) => Object.fromEntries(Object.entries(all).flatMap(([s, id]) => { const m = typeById(s, id)?.metrics; return m ? [[s, m]] : []; }));

/** The languages of the last font made here, so a second font starts where the first did. */
const LAST_PICKS = 'gsx.studio.languages';
const lastPicks = () => { const list = getPref(LAST_PICKS, null); const ok = Array.isArray(list) ? list.filter(id => targetSet(id)) : []; return withBasics(ok.length ? ok : ['lang:en']); };

const useNewFont = ({ fontList = [], openSource, onCreated }) => {
  const [start, setStart] = useState(null); // what opens with the font: 'pictures' | 'sheet'
  const [kind, setKind] = useState('text'); const [ownKind, setOwnKind] = useState(false); // chosen by itself in the steps, not with a type
  const [picks, setPicks] = useState(lastPicks);
  const [family, setFamily] = useState('');
  const [style, setStyle] = useState('Regular');
  const [designer, setDesigner] = useState('');
  const [upm, setUpm] = useState(1000);
  const [metrics, setMetrics] = useState(() => metricsForScripts(scriptsOf(picks), heightsOf(typesNow(scriptsOf(picks), {}, picks))));
  const [touched, setTouched] = useState(false);
  const [extra, setExtra] = useState('');
  const [clusters, setClusters] = useState(() => seedsFor(scriptsOf(picks), typesNow(scriptsOf(picks), {}, picks)));
  const [typedClusters, setTypedClusters] = useState(false);
  const [joining, setJoining] = useState(true);
  const [begin, setBegin] = useState('empty'); // empty | copy | svg
  const [baseId, setBaseId] = useState('');
  // the font opened from here to start from is the one that is meant
  const noFont = useRef(!fontList.length);
  useEffect(() => { if (noFont.current && fontList.length && begin === 'copy') setBaseId(id => id || String(fontList[0].id)); noFont.current = !fontList.length; }, [fontList, begin]);
  const [svgs, setSvgs] = useState([]);
  const [iconCount, setIconCount] = useState(24);
  const [busy, setBusy] = useState(false);

  const scripts = useMemo(() => scriptsOf(picks), [picks]);
  // the type of design of each script (fontTypes.js): what was chosen, else the usual first one; beside a script that has one, the type that goes with it
  const [chosenTypes, setChosenTypes] = useState({});
  const types = typesNow(scripts, chosenTypes, picks);
  const chooseType = (s, id) => { const own = { ...chosenTypes, [s]: id }; setChosenTypes(own); const all = typesNow(scripts, own, picks); if (!touched) setMetrics(m => ({ ...metricsForScripts(scripts, heightsOf(all)), lineGap: m.lineGap })); if (!typedClusters) setClusters(seedsFor(scripts, all)); setKind(kindOfTypes(all, s)); setOwnKind(false); };

  const setPickList = (next) => {
    setPicks(next);
    const ids = scriptsOf(next);
    if (!touched) setMetrics(m => ({ ...metricsForScripts(ids, heightsOf(typesNow(ids, chosenTypes, next))), lineGap: m.lineGap }));
    // a list changed by hand stays, with the conjuncts of a script that is new and without those of one that went
    const gone = scripts.filter(id => !ids.includes(id));
    const kept = gone.length ? clusters.split(/\s+/).filter(c => !scriptsOfText(c).some(id => gone.includes(id))).join(' ') : clusters;
    setClusters(typedClusters ? [kept, seedsFor(ids.filter(id => !scripts.includes(id)))].filter(s => s.trim()).join(' ') : seedsFor(ids, typesNow(ids, chosenTypes, next)));
  };
  // in the short form the type says what kind of font it is: with other scripts (or letters after icons) that is another type
  const pickQuick = (sets) => { const next = withBasics(sets); setPickList(next); if (!ownKind || kind === 'icons') setKind(kindOfTypes(typesNow(scriptsOf(next), chosenTypes, next))); };
  const removePick = (id) => pickQuick(picks.filter(x => x !== id));
  // a language's less common letters (Hebrew points, Persian harakat): with them or without
  const moreOf = (id) => {
    const plain = id.replace(/^lang\+:/, 'lang:'); const big = largerSet(plain); if (!big) return null; const on = id === big.id;
    return { on, label: `${on ? '✓ ' : '+ '}${big.more}`, title: big.words || plural(big.more, 'less common letter'), onClick: () => { const to = on ? plain : big.id; setPickList([...new Set(picks.map(x => (x === id ? to : x)))]); } };
  };
  const blockPicks = picks.filter(id => id.startsWith('block:')).map(id => id.slice(6));
  const toggleBlock = (name) => { const id = `block:${name}`; if (picks.includes(id)) removePick(id); else pickQuick([...picks, id]); };
  // a set's name; blocks say that they are one
  const pickLabel = (id) => { const s = targetSet(id); if (!s) return id; return s.block ? `Unicode block: ${s.block}` : s.label; };
  const editMetric = (key, v) => { setTouched(true); setMetrics(m => ({ ...m, [key]: v })); };

  const chooseSvgs = async (files) => setSvgs(await readSvgs(files));

  const copyFrom = async (id) => {
    let p = null;
    try { p = await openSource(id); } catch (err) { console.error(err); }
    if (!p) { toast.error('Could not read that font, so its proportions were not copied.'); return; }
    const m = metricsOf(p);
    setTouched(true);
    setMetrics(x => ({ ...m, headline: x.headline && (m.headline || x.headline) })); // (a script without a headline has none to set)
    if (p.upm === 1000 || p.upm === 2048) setUpm(p.upm);
    if (!family.trim()) setFamily(`${familyName(p)} New`);
  };

  const typesKey = JSON.stringify(types); const cps = useMemo(() => charsFor({ picks, extra, kind, iconCount, types: JSON.parse(typesKey) }), [picks, extra, kind, iconCount, typesKey]);
  // the letters that a chosen language writes its own way: made only where that is ticked, for the script it is ticked at
  const [waysOn, setWaysOn] = useState({}); const waysOf = (s) => (kind === 'icons' ? [] : ownWays(picks, s, cps, begin === 'copy'));
  const viramaScripts = scripts.filter(id => SCRIPT_BY_ID[id]?.virama);
  const joiningScripts = scripts.filter(id => SCRIPT_BY_ID[id]?.model === 'arabic' || SCRIPT_BY_ID[id]?.model === 'mongolian');
  // what must still be chosen before the font can be made
  const lacks = begin === 'copy' && !fontList.length ? 'Open the font to start from first.' : begin === 'copy' && !fontList.some(f => String(f.id) === baseId) ? 'Pick the font to start from first.' : begin === 'svg' && !svgs.length ? 'Choose the SVG files first.' : null;

  const create = async () => {
    if (lacks) { toast.error(lacks); return; }
    setBusy(true);
    try {
      const fam = family.trim() || 'Untitled';
      const sty = style.trim() || 'Regular';
      const src = begin === 'copy' ? await openSource(baseId) : null;
      if (begin === 'copy' && !src) throw new Error('the font to start from could not be read');
      const { project: p, notes, left } = await startFont({ family: fam, style: sty, upm, metrics, picks, extra, kind, iconCount, clusters, joining, designer, src, svgs: begin === 'svg' ? svgs : [], touched, types: kind === 'icons' ? {} : types, localForms: scripts.filter(s => waysOn[s]).flatMap(s => waysOf(s).filter(x => !x.later).map(x => x.id)) });
      if (picks.length) setPref(LAST_PICKS, picks);
      await onCreated(p, { name: `${fam} ${sty}`.replace(/ Regular$/, ''), start: start || (begin === 'empty' ? 'draw' : null) });
      toast.success(window.innerWidth < 640 ? `${fam} is ready.` : `${fam} is ready: ${plural(p.glyphs.length, 'glyph')}${notes.length ? `, ${notes.join(', ')}` : ''}.`); // (on a phone it lies over the tools: a word is enough)
      if (left) toast(left, { id: 'svg-left', duration: 12000 });
    } catch (err) { console.error(err); toast.error(`Could not make the font: ${err?.message || err}`); }
    finally { setBusy(false); }
  };

  /** The scripts as the list shows them, in the order they were chosen. */
  const entries = useMemo(() => (kind === 'icons' ? [] : [...new Set(picks.map(entryOf).filter(s => SCRIPT_BY_ID[s]))]), [picks, kind]);
  const chooseIcons = () => { setKind('icons'); setOwnKind(false); setPickList([]); };
  return {
    fontList, start, setStart, kind, setKind: (k) => { setKind(k); setOwnKind(true); }, picks, setPicks: pickQuick, removePick, moreOf, blockPicks, toggleBlock, pickLabel, entries, chooseIcons, family, setFamily, style, setStyle, designer, setDesigner, upm, setUpm,
    metrics, touched, editMetric, resetMetrics: () => { setTouched(false); setMetrics(metricsForScripts(scripts, heightsOf(types))); }, copyFrom, extra, setExtra, clusters, setClusters: (s) => { setTypedClusters(true); setClusters(s); }, joining, setJoining,
    begin, setBegin, baseId, setBaseId, svgs, chooseSvgs, iconCount, setIconCount, busy, scripts, types, chooseType, cps, waysOf, waysOn, toggleWays: (s) => setWaysOn(o => ({ ...o, [s]: !o[s] })), viramaScripts, joiningScripts, lacks, create,
  };
};

export default useNewFont;
