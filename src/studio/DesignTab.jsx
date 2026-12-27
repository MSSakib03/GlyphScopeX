// The Design page: what gives a font its character beyond single letters. Each tool on the left
// works on the whole font (or the glyphs picked in the font table) in one step that can be undone.

import React, { useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { Download, PenTool } from 'lucide-react';
import { cn, plural } from '../utils/utils';
import { useT } from '../fontlab/i18n';
import { Button } from '../components/UIComponents';
import { loadPathOps } from '../fontlab/engine/pathops';
import { verticalFrame } from '../fontlab/labUtils';
import { contoursToPath, exactBounds } from '../fontlab/engine/outline';
import { hasInk, styleName } from '../fontlab/engine/project';
import { HEADLINE_STYLES, LINED, headlineBand, headlineNow, makeSignWidths, restyleHeadline, setHeadline, signScripts } from '../fontlab/engine/headline';
import { drawnOf, headlineMaker } from '../fontlab/engine/headStyle';
import HeadlineBars from './HeadlineBars';
import PracticePage from './PracticePage';
import DrawTwice from './DrawTwice';
import CellsPage from './CellsPage';
import PaperForm from './PaperForm';
import WallPage from './WallPage';
import TidyWord from './TidyWord';
import AlternatesPage from './AlternatesPage';
import { placesAhead } from '../fontlab/engine/anchors';
import { cycleRule, dropForms, edgeRule, letterGids, makeForms, makeWordForms } from '../fontlab/engine/variants';
import { wordOf } from './glyphWords';
import { cascade, checkJoins, cursFromDrawings, fixJoins, hasCurs, joinGroups, justifyLine, makeKashida, setCurs } from '../fontlab/engine/joins';
import { GROUPS as HEIGHT_GROUPS, heightKernOf, measureHeightKern, setHeightKern } from '../fontlab/engine/heightKern';
import { OPTICAL_KINDS, fixOvershoot, opticalCheck } from '../fontlab/engine/optical';
import { ORNAMENTS, addOrnaments, drawOrnament, ornamentGid } from '../fontlab/engine/ornaments';
import { AXES, addInkAxis, atAxisEnd } from '../fontlab/engine/inkAxis';
import { mastersOf, removeMaster } from '../fontlab/engine/masters';
import { isConsonant, mainScriptOf, scriptOf, SCRIPT_BY_ID } from '../fontlab/engine/scripts';
import { hasJoiningLetters } from '../fontlab/engine/joining';
import { COLOURS, LAYOUTS, SIZES, drawPoster, posterLetters } from './poster';
import { fieldCls, labelCls } from './styles';
import { Card, Range, Row, Sample } from './pageBits';
import { mayReplace, runTool } from './scriptTools';
import KeptScroll from './KeptScroll';
import DesignsPage from './DesignsPage';
import ProofPage from './ProofPage';
import PageWhat from './PageWhat';

const PAGES = [
  { id: 'designs', label: 'Designs', hint: 'Looks for the whole font, by script' },
  { id: 'headline', label: 'Headline', hint: 'Matra: none, broken, wavy…', when: 'band' },
  { id: 'signs', label: 'Sign widths', hint: 'ি and ী as wide as the letter', when: 'signs' },
  { id: 'forms', label: 'Natural writing', hint: 'Several forms of a letter, in turn' },
  { id: 'sets', label: 'Other shapes', hint: 'A second a or g, in sets with a name' },
  { id: 'words', label: 'Word starts and ends', hint: 'Forms for the first and last letter' },
  { id: 'joins', label: 'Joins', hint: 'Do the letters meet as they should?' },
  { id: 'kashida', label: 'Kashida', hint: 'Joins that stretch', when: 'joining' },
  { id: 'wall', label: 'Line up', hint: 'Every letter on its line, one size' },
  { id: 'optical', label: 'Look over', hint: 'What the eye sees and numbers hide' },
  { id: 'axes', label: 'Expressive axes', hint: 'Flourish, ink and shake sliders' },
  { id: 'ornaments', label: 'Ornaments', hint: 'Flowers, dividers, frames, swashes' },
  { id: 'poster', label: 'Poster', hint: 'A picture that shows the font' },
  { id: 'proof', label: 'Proof', hint: 'Sizes, a paragraph, beside another font' },
  { id: 'cells', label: 'A page of cells', hint: 'A template to fill, on the screen or on paper' },
  { id: 'practice', label: 'Practice', hint: 'Warm-up strokes, sheets to print' },
];
const SAMPLE = { Beng: 'আমার বাংলা কলমি ফুল', Deva: 'नमस्ते सुंदर कमल', Guru: 'ਸਤ ਸ੍ਰੀ ਅਕਾਲ', Arab: 'السلام عليكم ورحمة', Latn: 'handwritten banana letters', Cyrl: 'красивые письма', Grek: 'καλλιγραφία' };
const drawnBy = (p, text) => { const by = new Map(); p.glyphs.forEach((g, i) => { if (!g.removed && g.contours?.length) g.unicodes.forEach(cp => by.has(cp) || by.set(cp, i)); }); return [...text].map(c => by.get(c.codePointAt(0))).filter(i => i !== undefined).map(i => p.glyphs[i]); };

const Headline = ({ project, apply, ready, sample, family }) => {
  const t = useT(); const now = useMemo(() => headlineNow(project), [project]); const [style, setStyle] = useState(now); const it = HEADLINE_STYLES.find(s => s.id === style); const [amounts, setAmounts] = useState({}); const amount = amounts[style] ?? it.amount?.[1];
  const drawn = useMemo(() => drawnOf(project), [project]); const band = useMemo(() => headlineBand(drawn), [drawn]); const some = useMemo(() => [cp => /[কমলनमਕ]/.test(String.fromCodePoint(cp)), cp => LINED.has(scriptOf(cp)) && isConsonant(scriptOf(cp), cp)].map(ok => drawn.glyphs.filter(g => !g.removed && g.contours?.length && g.unicodes.some(ok)).slice(0, 3)).find(l => l.length) || [], [drawn]);
  const tiles = useMemo(() => (!ready || !band ? [] : HEADLINE_STYLES.map((s) => { const a = amounts[s.id] ?? s.amount?.[1]; return { ...s, items: some.map((g) => { let cs = null; if (s.id !== 'plain') try { cs = restyleHeadline(g.contours, g.advance, { ...band, upm: project.upm }, s.id, a); } catch { /* shown as drawn */ } return { advance: g.advance, contours: cs || g.contours }; }) }; })), [ready, band, some, amounts, project.upm]);
  const [busy, setBusy] = useState(null); const live = useRef(true); useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  const go = async () => { // a few letters at a time, so that the page never stops
    setBusy(0); await new Promise(ok => setTimeout(ok, 30));
    try {
      const ids = project.glyphs.flatMap((g, i) => (!g.removed && g.contours?.length ? [i] : [])); const put = headlineMaker(project, { style, amount }); const glyphs = project.glyphs.slice(); const done = new Set();
      for (let i = 0, step = 4; i < ids.length;) {
        const from = Date.now(); const part = ids.slice(i, i + step); const got = put(part); got.forEach(([k, g]) => { glyphs[k] = g; done.add(k); }); i += part.length; placesAhead({ ...project, glyphs }, got.map(x => x[0]));
        const took = Date.now() - from; step = Math.max(1, Math.min(200, Math.round(step * (took < 20 ? 2 : took > 60 ? 0.5 : 1))));
        setBusy(i / ids.length); await new Promise(ok => setTimeout(ok)); if (!live.current) return;
      }
      setBusy(1); await new Promise(ok => setTimeout(ok, 30)); if (!live.current) return;
      // letters changed meanwhile are done from what they are now
      const made = (p) => { const late = [...done].filter(k => p.glyphs[k] !== project.glyphs[k]); const r = { ...p, glyphs: p.glyphs.map((g, k) => (done.has(k) && g === project.glyphs[k] ? glyphs[k] : g)) }; return { project: late.length ? setHeadline(r, { style, amount, gids: late }).project : r, changed: done.size }; };
      if (!done.size) { toast(t('Nothing changed.'), { id: 'design' }); return; }
      runTool(apply, made, `Headline: ${it.name}`, r => toast.success(`${plural(r.changed, 'glyph')} changed`, { id: 'design' }));
    } catch (err) { console.error(err); toast.error(`That didn’t work: ${err?.message || err}`, { id: 'design' }); } finally { if (live.current) setBusy(null); }
  };
  if (!band) return <Card title={t('Headline')} text={t('Draw a few letters with a headline first.')} />;
  return (
    <Card title={t('Headline')} text={t('The line letters hang from, in another style across the font. Your drawing is kept: “As drawn” brings it back, and another style starts from it again.')}>
      <div className="grid grid-cols-2 md:grid-cols-3 gap-2">{tiles.map(s => <button key={s.id} type="button" aria-pressed={style === s.id} onClick={() => setStyle(s.id)} className={cn('text-left rounded-lg border p-2', style === s.id ? 'border-brand-500 ring-1 ring-brand-500' : 'border-gray-200 dark:border-gray-800 hover:border-gray-400')}><Row items={s.items} upm={project.upm} className="w-full h-20 text-gray-900 dark:text-gray-100" /><span className="block text-xs font-medium text-gray-800 dark:text-gray-100">{t(s.name)}{now === s.id ? ` · ${t('now')}` : ''}</span><span className="block text-[11px] text-gray-500 dark:text-gray-400">{t(s.about)}</span></button>)}</div>
      {it.amount && <Range label={t(it.amount[0])} value={amount} min={it.amount[2]} max={it.amount[3]} onChange={v => setAmounts(a => ({ ...a, [style]: v }))} />}
      <Button size="sm" className="[@media(pointer:coarse)]:min-h-10" disabled={!ready || busy !== null} onClick={go}>{busy !== null ? `${t('Working…')} ${Math.round(busy * 100)}%` : t('Use it in the whole font')}</Button>
      <Sample project={project} family={family} start={sample} />
    </Card>
  );
};

const SIGN_SAMPLE = { Beng: 'রি কি মি ক্ষি জ্ঞি রী কী মী ক্ষী', Deva: 'रि कि मि क्षि री की मी', Guru: 'ਰਿ ਕਿ ਮਿ ਰੀ ਕੀ ਮੀ', Gujr: 'રિ કિ મિ રી કી મી' };
const signSample = (p) => { const names = signScripts(p); const ids = Object.keys(SIGN_SAMPLE).filter(id => names.includes(SCRIPT_BY_ID[id].name)); const main = mainScriptOf(p); return SIGN_SAMPLE[ids.includes(main) ? main : ids[0]] || ''; };
const Signs = ({ project, apply, family }) => {
  const t = useT(); const [steps, setSteps] = useState(4); const rules = (project.rules || []).filter(r => r.kind === 'fit'); const [short, setShort] = useState([]);
  const go = async () => (await mayReplace(t, project, makeSignWidths(project, { steps }).project)) && runTool(apply, (p) => { const res = makeSignWidths(p, { steps }); return res.made ? res : { ...res, project: p }; }, 'Made sign widths', (res) => { setShort(res.short); if (res.made) toast.success(`${plural(res.made, 'width')} for ${res.signs.join(' ')}`, { id: 'design' }); else toast('No sign needed another width.', { id: 'design' }); });
  return (
    <Card title={t('Signs as wide as their letter')} text={t('The arch of a vowel sign reaches over its letter. These make narrow and wide versions of it and the font picks the one that fits, for conjuncts too.')}>
      <Range label={t('How many widths')} value={steps} min={2} max={8} onChange={setSteps} />
      <Button size="sm" onClick={go}>{rules.length ? t('Make them again') : t('Make the widths')}</Button>
      {short.length > 0 && <p className="text-xs text-amber-700 dark:text-amber-300">{t('Left as they are, because their arch does not reach over the letter')}: {short.join(' ')}</p>}
      <Sample project={project} family={family} start={signSample(project)} />
      {rules.length > 0 && <ul className="text-xs text-gray-600 dark:text-gray-300 space-y-0.5">{rules.map(r => <li key={r.sign}>{r.sign}: {r.cases.map(c => `${c.to} (${plural(c.near.length, 'letter')})`).join(', ')}</li>)}</ul>}
    </Card>
  );
};

const Which = ({ gridNames, only, setOnly }) => { const t = useT(); return gridNames.length > 1 ? <label className="flex items-center gap-1.5 text-xs text-gray-600 dark:text-gray-300"><input type="checkbox" checked={only} onChange={e => setOnly(e.target.checked)} className="accent-brand-600" />{t('Only the {n} glyphs selected in the font table', { n: gridNames.length })}</label> : null; };
const useTargets = (project, gridNames) => { const [only, setOnly] = useState(true); const gids = useMemo(() => { const all = letterGids(project).filter(i => i !== 0); if (!(only && gridNames.length > 1)) return all; const s = new Set(gridNames); return project.glyphs.flatMap((g, i) => (s.has(g.name) && hasInk(project, g) ? [i] : [])); }, [project, gridNames, only]); return { gids, only, setOnly }; };

const Forms = ({ project, apply, gridNames, onOpen, family, sample }) => {
  const t = useT(); const { gids, only, setOnly } = useTargets(project, gridNames); const [count, setCount] = useState(2); const [amount, setAmount] = useState(35); const rule = cycleRule(project);
  const go = (again) => runTool(apply, p => makeForms(p, gids, { count, amount, again }), 'Made more forms of letters', r => (r.made || again ? toast.success(`${plural(r.made, 'new form')} of ${plural(r.letters, 'letter')}`, { id: 'design' }) : toast(t('Those forms are there already.'), { id: 'design' })));
  return (
    <Card title={t('Several forms of a letter, in turn')} text={t('In handwriting no two letters are the same. These copies are a little different, and the font takes the next one each time (contextual alternates, on by default in apps). Open a form to draw it your own way: what you change by hand is never redrawn.')}>
      <Range label={t('More forms of each letter')} value={count} min={1} max={4} onChange={setCount} /><Range label={t('How different')} value={amount} min={5} max={100} onChange={setAmount} />
      <Which {...{ gridNames, only, setOnly }} />
      <div className="flex flex-wrap gap-2"><Button size="sm" disabled={!gids.length} onClick={() => go(false)}>{t('Make them')} ({gids.length})</Button>{rule && <Button size="sm" variant="ghost" onClick={() => go(true)}>{t('Draw them again')}</Button>}{rule && <Button size="sm" variant="ghost" onClick={() => apply(p => dropForms(p, 'cycle'), 'Stopped using forms in turn')}>{t('Stop using them')}</Button>}</div>
      <Sample project={project} family={family} start={sample} />
      {rule && <div className="flex flex-wrap gap-1 max-h-40 overflow-y-auto">{rule.sets.flatMap(s => s.slice(1)).slice(0, 160).map(n => <button key={n} type="button" onClick={() => onOpen(n)} className="px-1.5 py-0.5 rounded text-[11px] bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-200 hover:bg-brand-100 dark:hover:bg-brand-900">{n}</button>)}</div>}
    </Card>
  );
};

const Words = ({ project, apply, gridNames, onOpen, family, sample }) => {
  const t = useT(); const { gids, only, setOnly } = useTargets(project, gridNames);
  const make = (where) => runTool(apply, p => makeWordForms(p, gids, where), where === 'start' ? 'Made forms for word starts' : 'Made forms for word ends', r => (r.made ? toast.success(`${plural(r.made, 'form')} ready to draw`, { id: 'design' }) : toast(t('Those forms are there already.'), { id: 'design' })));
  return (
    <Card title={t('Forms for the start and the end of a word')} text={t('A swash on the first letter, a tail on the last. The forms begin as copies of your letters; redraw the ones you want and the font uses them by itself, whatever stands beside the word.')}>
      <Which {...{ gridNames, only, setOnly }} />{gridNames.length < 2 && <p className="text-xs text-gray-500 dark:text-gray-400">{t('Tip: select a few letters in the font table first (m n r t s…), rather than all.')}</p>}
      {['start', 'end'].map((where) => { const r = edgeRule(project, where); return <div key={where} className="space-y-1.5"><div className="flex flex-wrap items-center gap-2"><Button size="sm" disabled={!gids.length} onClick={() => make(where)}>{where === 'start' ? t('Forms for the start') : t('Forms for the end')} ({gids.length})</Button>{r && <Button size="sm" variant="ghost" onClick={() => apply(p => dropForms(p, 'edge', where), 'Stopped using word forms')}>{t('Stop using them')}</Button>}</div>{r && <div className="flex flex-wrap gap-1 max-h-32 overflow-y-auto">{r.pairs.map(([, n]) => <button key={n} type="button" onClick={() => onOpen(n)} className="px-1.5 py-0.5 rounded text-[11px] bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-200 hover:bg-brand-100 dark:hover:bg-brand-900">{n}</button>)}</div>}</div>; })}
      <Sample project={project} family={family} start={sample} />
    </Card>
  );
};

const JOIN_NAMES = { joined: 'Joined letters (Arabic and others)', latin: 'Small letters of a script hand', headline: 'Letters under one headline' };
const Joins = ({ project, apply, onOpen, family }) => {
  const t = useT(); const groups = useMemo(() => joinGroups(project), [project]); const has = Object.keys(JOIN_NAMES).filter(k => groups[k].length > 2); const [pick, setPick] = useState(null); const group = has.includes(pick) ? pick : has[0]; const res = useMemo(() => (group ? checkJoins(project, group) : null), [project, group]); const [drop, setDrop] = useState(40); const curs = hasCurs(project); const high = heightKernOf(project);
  const say = { gap: () => t('does not reach the side'), height: v => `${Math.abs(v)} ${v > 0 ? t('too high') : t('too low')}`, weight: v => `${Math.abs(v)} ${v > 0 ? t('too thick') : t('too thin')}`, angle: v => `${Math.abs(v)}° ${t('off the usual angle')}` };
  if (!group) return <Card title={t('Joins')} text={t('Draw a few letters that join first.')} />;
  const fix = () => runTool(apply, p => fixJoins(p, group), 'Made the joins meet', r => toast.success(`${plural(r.fixed, 'join')} corrected`, { id: 'design' }));
  return (
    <>
      <Card title={t('Do the letters meet?')} text={t('Every stroke that runs into the next letter should leave and arrive at the same height, thickness and angle.')}>
        {has.length > 1 && <select value={group} onChange={e => setPick(e.target.value)} aria-label={t('Letters to check')} className={cn(fieldCls, 'max-w-xs')}>{has.map(k => <option key={k} value={k}>{t(JOIN_NAMES[k])}</option>)}</select>}
        {group === 'latin' && <p className="text-xs text-gray-500 dark:text-gray-400">{t('Only for a script whose letters touch. In other fonts these are not faults.')}</p>}
        {res.usual && <p className="text-xs text-gray-600 dark:text-gray-300">{t('Usual join: height {y}, thickness {w}. {n} of {all} sides differ.', { y: Math.round(res.usual.mid), w: Math.round(res.usual.thick), n: res.rows.length, all: res.checked })}</p>}
        {res.waiting > 0 && <p className="text-xs text-gray-600 dark:text-gray-300" data-waiting>{t('{n} forms wait for a drawing and are not judged.', { n: res.waiting })} {!res.usual && t('Draw or begin the forms of a letter or two first (Forms, Joining forms).')}</p>}
        {res.rows.length > 0 && <Button size="sm" onClick={fix}>{t('Bend them to the usual join')}</Button>}{res.rows.some(x => x.kind === 'angle') && <p className="text-[11px] text-gray-500 dark:text-gray-400">{t('This sets heights, thickness and gaps. Angles are yours to redraw: click a letter to open it.')}</p>}
        <ul className="grid sm:grid-cols-2 gap-x-4 max-h-72 overflow-y-auto text-xs">{res.rows.slice(0, 200).map((x, i) => <li key={i}><button type="button" onClick={() => onOpen(project.glyphs[x.gid].name)} className="w-full flex gap-2 py-1 text-left hover:bg-gray-50 dark:hover:bg-gray-800 rounded px-1"><span className="font-medium text-gray-800 dark:text-gray-100 truncate" title={project.glyphs[x.gid].name}>{wordOf(project, x.gid)}</span><span className="text-gray-500 dark:text-gray-400">{x.side === 'left' ? t('left') : t('right')} · {say[x.kind](x.by)}</span></button></li>)}</ul>
      </Card>
      {groups.joined.length > 2 && (
        <Card title={t('Letters that step down (Nastaliq)')} text={t('With cursive attachment each letter hangs on the one before it, wherever you drew its ends, and the last one stays on the line.')}>
          <div className="flex flex-wrap gap-2"><Button size="sm" onClick={() => runTool(apply, cursFromDrawings, 'Set joining points', r => toast.success(`${plural(r.count, 'glyph')} joined at their own points`, { id: 'design' }))}>{t('Join them where I drew the ends')}</Button>{curs && <Button size="sm" variant="ghost" onClick={() => apply(p => setCurs(p, p.glyphs.flatMap((g, i) => (g.meta?.curs ? [i] : [])), null), 'Removed joining points')}>{t('Back to one line')}</Button>}</div>
          <Range label={t('Step for each letter')} value={drop} min={5} max={200} onChange={setDrop} /><Button size="sm" variant="ghost" onClick={() => apply(p => cascade(p, drop).project, 'Letters step down')}>{t('Bend the ends so the letters step down')}</Button>
          <Sample project={project} family={family} start="بستهنسمبسم" rtl />
          <div className="pt-3 border-t border-gray-100 dark:border-gray-800 space-y-2" data-height-kern><p className="text-xs text-gray-600 dark:text-gray-400">{t('A long group begins high above the line, so the letter before it can come nearer than beside a short one. This measures how near, for groups of two, three, and four or more letters.')}</p>
            <div className="flex flex-wrap gap-2"><Button size="sm" onClick={() => runTool(apply, p => measureHeightKern(p, verticalFrame(p)), 'Kerned by height', r => (r.rows.length ? toast.success(`${plural(r.rows.length, 'letter')} kerned by height`, { id: 'design' }) : toast(r.step ? t('No pair wants it: the letters stand evenly at every height.') : t('The letters do not step down yet. Join them where you drew the ends first.'), { id: 'design' })))}>{high ? t('Measure the heights again') : t('Kern by height')}</Button>{high && <Button size="sm" variant="ghost" onClick={() => apply(p => setHeightKern(p, null), 'Removed kerning by height')}>{t('Take it out')}</Button>}</div>
            {high && <table className="w-full max-w-md text-xs"><thead><tr className="text-left text-gray-500 dark:text-gray-400"><th className="py-1 font-medium">{t('After')}</th>{HEIGHT_GROUPS.map(n => <th key={n} className="py-1 font-medium">{t(n)}</th>)}</tr></thead><tbody>{high.rows.slice(0, 24).map(x => <tr key={x.left} className="border-t border-gray-100 dark:border-gray-800 text-gray-800 dark:text-gray-100"><td className="py-1">{x.left}</td>{x.by.map((v, i) => <td key={i} className="py-1 tabular-nums">{v}</td>)}</tr>)}</tbody></table>}
          </div>
        </Card>
      )}
    </>
  );
};

const Kashida = ({ project, apply, family, buffer }) => {
  const t = useT(); const [sag, setSag] = useState(12); const [text, setText] = useState('الخط العربي فن جميل'); const [target, setTarget] = useState(130); const [out, setOut] = useState('');
  const go = async () => (await mayReplace(t, project, makeKashida(project, { sag }).project)) && runTool(apply, p => makeKashida(p, { sag }), 'Made kashidas', r => (r.made ? toast.success(r.made > 3 ? 'Tatweel and three long kashidas made' : 'Three long kashidas made; the tatweel you drew is kept', { id: 'design' }) : toast('Draw the joining forms first.', { id: 'design' })));
  const stretch = async () => { try { const { getHarfBuzz, layoutLine } = await import('../utils/hb'); const hb = await getHarfBuzz(); const m = (s) => layoutLine(hb, buffer, s, { fontSize: 100 }).width; setOut(justifyLine(text, (m(text) * target) / 100, m).text); } catch { toast.error(t('The line could not be measured. Check the connection and try again.'), { id: 'design' }); } };
  const copy = async () => { try { await navigator.clipboard.writeText(out); toast.success(t('Copied')); } catch { toast.error(t('The browser did not allow copying. Select the text and copy it yourself.')); } };
  return (
    <Card title={t('Kashida')} text={t('The stroke that lengthens a join. Typed twice, three or four times (ـــ) it becomes one long curve instead of a chain of short lines.')}>
      <Range label={t('How far it sags')} value={sag} min={0} max={60} suffix="%" onChange={setSag} /><Button size="sm" onClick={go}>{t('Make the kashidas')}</Button><Sample project={project} family={family} start="محـمد محــمد محـــمد محــــمد" rtl />
      <div className="pt-3 border-t border-gray-100 dark:border-gray-800 space-y-2"><p className="text-xs text-gray-600 dark:text-gray-400">{t('Lengthen a line for a title: the joins that calligraphers stretch first are stretched first.')}</p>
        <input value={text} onChange={e => setText(e.target.value)} dir="rtl" aria-label={t('Line to lengthen')} className={fieldCls} /><Range label={t('Width of the line')} value={target} min={100} max={250} suffix="%" onChange={setTarget} /><Button size="sm" variant="ghost" disabled={!buffer} onClick={stretch}>{t('Lengthen it')}</Button>
        {out && <><p dir="rtl" className="text-4xl leading-relaxed text-gray-950 dark:text-gray-50" style={{ fontFamily: `"${family}"` }}>{out}</p><button type="button" className="text-xs text-brand-700 dark:text-brand-300 hover:underline" onClick={copy}>{t('Copy the text')}</button></>}</div>
    </Card>
  );
};

const LookOver = ({ project, apply, onOpen, gridNames, onShow }) => {
  const t = useT(); const { gids, only, setOnly } = useTargets(project, gridNames); const [res, setRes] = useState(null); const [busy, setBusy] = useState(null); const live = useRef(true); useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  const go = async () => { // letter by letter for the slow part, so that the page never stops
    setBusy(0);
    try {
      const rows = opticalCheck(project, { only: new Set(gids), parts: ['shape'] }).rows; let last = Date.now();
      for (let i = 0; i < gids.length; i++) { rows.push(...opticalCheck(project, { only: new Set([gids[i]]), parts: ['strokes'] }).rows); if (Date.now() - last > 60) { setBusy(i / gids.length); await new Promise(r => setTimeout(r)); last = Date.now(); if (!live.current) return; } }
      setRes({ rows, at: project, n: gids.length });
    } catch (err) { toast.error(err.message, { id: 'design' }); } finally { if (live.current) setBusy(null); }
  };
  const stale = res && res.at !== project;
  return (
    <Card title={t('Look over the letters')} text={t('Five things a trained eye looks for. They are hints, not faults: a design may want any of them.')}>
      <Which {...{ gridNames, only, setOnly }} /><Button size="sm" disabled={busy !== null || !gids.length} onClick={go}>{busy !== null ? `${t('Looking…')} ${Math.round(busy * 100)}%` : res ? t('Look again') : t('Look them over')}</Button>
      {stale && <p className="text-xs text-amber-700 dark:text-amber-300">{t('The font changed since. Look again to see how it is now.')}</p>}
      {res && OPTICAL_KINDS.map((k) => { const rows = res.rows.filter(x => x.kind === k.id).sort((a, b) => Math.abs(b.by) - Math.abs(a.by)); return <div key={k.id} className="pt-2 border-t border-gray-100 dark:border-gray-800"><div className="flex items-center gap-2 text-xs"><span className="font-semibold text-gray-800 dark:text-gray-100">{t(k.name)}</span><span className="text-gray-500 dark:text-gray-400">{rows.length || t('none')}</span>{rows.length > 0 && <button type="button" onClick={() => onShow(rows.map(x => x.gid))} className="text-brand-700 dark:text-brand-300 hover:underline">{t('Show in the font table')}</button>}{k.fix && rows.length > 0 && !stale && <button type="button" className="text-brand-700 dark:text-brand-300 hover:underline" onClick={() => { apply(p => fixOvershoot(p, rows).project, 'Round letters pass the line'); toast.success(`${plural(rows.length, 'curve')} moved`, { id: 'design' }); }}>{t(k.fix)}</button>}</div><p className="text-[11px] text-gray-500 dark:text-gray-400">{t(k.about)}</p>
        <div className="mt-1.5 flex flex-wrap gap-1">{rows.slice(0, 60).map((x, i) => { const g = project.glyphs[x.gid]; return <button key={i} type="button" title={`${g.name}: ${x.by}${['dark', 'stress'].includes(k.id) ? '%' : ' units'}`} onClick={() => onOpen(g.name)} className="min-w-8 h-8 px-1.5 rounded border border-gray-200 dark:border-gray-700 text-base text-gray-900 dark:text-gray-100 hover:border-brand-500">{g.unicodes[0] ? String.fromCodePoint(g.unicodes[0]) : g.name}</button>; })}</div></div>; })}
    </Card>
  );
};

const Axes = ({ project, apply, sample, onOpenMasters }) => {
  const t = useT(); const [amount, setAmount] = useState(100); const [slide, setSlide] = useState(100); const have = mastersOf(project).masters.map(m => m.name); const some = useMemo(() => drawnBy(project, sample.replace(/\s/g, '')).slice(0, 7), [project, sample]);
  const band = headlineBand(project); const upm = project.upm;
  const go = (ax) => runTool(apply, p => addInkAxis(p, ax.id, { amount }), `Added the ${ax.name} axis`, r => toast.success(`${ax.name}: ${plural(r.glyphs || 0, 'glyph')}`, { id: 'design' }));
  return (
    <Card title={t('Expressive axes')} text={t('Sliders for a variable font, made from the letters you drew. Each adds a master you can redraw; the letters keep their points, so everything between works.')}>
      <Range label={t('Strength at the far end')} value={amount} min={20} max={200} suffix="%" onChange={setAmount} /><Range label={t('Preview the slider')} value={slide} min={0} max={100} onChange={setSlide} />
      {AXES.map(ax => <div key={ax.id} className="rounded-lg border border-gray-200 dark:border-gray-800 p-3"><div className="flex items-center gap-2"><div className="flex-1"><span className="text-xs font-semibold text-gray-800 dark:text-gray-100">{t(ax.name)}</span> <span className="text-xs text-gray-500 dark:text-gray-400">{t(ax.about)}</span></div>{have.includes(ax.name) ? <><Button size="sm" variant="ghost" onClick={() => go(ax)}>{t('Make it again')}</Button><Button size="sm" variant="ghost" onClick={() => apply(p => removeMaster(p, ax.name), `Removed the ${ax.name} axis`)}>{t('Remove')}</Button></> : <Button size="sm" onClick={() => go(ax)}>{t('Add')}</Button>}</div>
        <Row upm={upm} className="w-full h-24 text-gray-900 dark:text-gray-100" items={some.map((g, i) => ({ advance: g.advance, contours: atAxisEnd(ax.id, g.contours, g.advance, { upm, top: band && !g.unicodes.some(cp => cp < 0x250) ? band.hi + 2 : (project.os2?.sxHeight || upm * 0.5) + 10, amount: (amount * slide) / 100, seed: i + 3 }) }))} /></div>)}
      {have.length > 0 && <button type="button" onClick={onOpenMasters} className="text-xs text-brand-700 dark:text-brand-300 hover:underline">{t('Masters: build the variable font')}</button>}
    </Card>
  );
};

const Ornaments = ({ project, apply, ready, onOpen }) => {
  const t = useT(); const [pick, setPick] = useState(new Set()); const tiles = useMemo(() => (ready ? ORNAMENTS.map((o) => { let d = null; try { d = drawOrnament(project, o.id); } catch { /* not shown */ } return d && { ...o, ...d }; }).filter(Boolean) : []), [ready, project]);
  const drawn = useMemo(() => new Map(ORNAMENTS.map(o => [o.id, project.glyphs[ornamentGid(project, o)]]).filter(([, g]) => g?.contours?.length)), [project]);
  const add = (ids) => runTool(apply, p => addOrnaments(p, ids), 'Added ornaments', (r) => { toast.success(`${plural(r.made, 'ornament')} added`, { id: 'design' }); setPick(new Set()); });
  return (
    <Card title={t('Ornaments')} text={t('As heavy as your own strokes. Each lands on its Unicode character, or in the private area when it has none, and is an ordinary glyph you can redraw.')}>
      <div className="grid grid-cols-3 md:grid-cols-4 gap-2">{tiles.map((o) => { const b = exactBounds(o.contours); const on = pick.has(o.id); const there = drawn.get(o.id); return <button key={o.id} type="button" aria-pressed={on} onClick={() => (there ? onOpen(there.name) : setPick((s) => { const n = new Set(s); if (n.has(o.id)) n.delete(o.id); else n.add(o.id); return n; }))} className={cn('rounded-lg border p-2 text-left', on ? 'border-brand-500 ring-1 ring-brand-500' : 'border-gray-200 dark:border-gray-800 hover:border-gray-400')}><svg viewBox={`${b.xMin - 20} ${-b.yMax - 20} ${b.xMax - b.xMin + 40} ${b.yMax - b.yMin + 40}`} className="w-full h-14 text-gray-900 dark:text-gray-100" aria-hidden="true"><path d={contoursToPath(o.contours, 0)} transform="scale(1,-1)" className="fill-current" /></svg><span className="block mt-1 text-[11px] text-gray-700 dark:text-gray-200">{t(o.name)}</span><span className="block text-[11px] text-gray-500 dark:text-gray-400">{there ? t('in the font') : `U+${o.cp.toString(16).toUpperCase()}`}</span></button>; })}</div>
      <div className="flex gap-2"><Button size="sm" disabled={!pick.size} onClick={() => add([...pick])}>{t('Add the chosen ones')} {pick.size ? `(${pick.size})` : ''}</Button><Button size="sm" variant="ghost" disabled={!ready} onClick={() => add(ORNAMENTS.map(o => o.id))}>{t('Add all')}</Button></div>
    </Card>
  );
};

const Poster = ({ project, family, name, sample }) => {
  const t = useT(); const ref = useRef(null); const script = mainScriptOf(project); const rtl = SCRIPT_BY_ID[script]?.dir === 'rtl';
  const [layout, setLayout] = useState('letter'); const [size, setSize] = useState('post'); const [colours, setColours] = useState(COLOURS[0]); const [text, setText] = useState(sample); const [title, setTitle] = useState(name); const [credit, setCredit] = useState('');
  const letters = useMemo(() => posterLetters(project), [project]);
  const opts = { family, layout, size: SIZES.find(s => s.id === size), colours, text, title, credit, note: SCRIPT_BY_ID[script]?.name || styleName(project), letters, rtl };
  useEffect(() => { let on = true; if (!family) return undefined; document.fonts.load(`40px "${family}"`, text || 'A').catch(() => {}).then(() => { if (on && ref.current) drawPoster(ref.current, opts); }); return () => { on = false; }; }); // drawn again after every change
  const save = () => { const c = document.createElement('canvas'); drawPoster(c, { ...opts, scale: 2 }); c.toBlob((b) => { if (!b) return; const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `${name.replace(/[^\p{L}\p{N}]+/gu, '-')}-poster.png`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }, 'image/png'); };
  return (
    <Card title={t('Poster')} text={t('A picture set in your font, for sharing it.')}>
      <div className="flex flex-col md:flex-row gap-4"><div className="md:w-56 shrink-0 space-y-2.5">
        {[['Layout', LAYOUTS, layout, setLayout], ['Size', SIZES, size, setSize]].map(([label, list, v, set]) => <label key={label} className="block"><span className={labelCls}>{t(label)}</span><select value={v} onChange={e => set(e.target.value)} className={fieldCls}>{list.map(o => <option key={o.id} value={o.id}>{t(o.name)}</option>)}</select></label>)}
        <div><span className={labelCls}>{t('Colours')}</span><div className="flex gap-1.5 mt-1">{COLOURS.map((c, i) => <button key={i} type="button" aria-label={`${t('Colours')} ${i + 1}`} aria-pressed={colours === c} onClick={() => setColours(c)} className={cn('w-7 h-7 rounded-full border overflow-hidden', colours === c ? 'ring-2 ring-brand-500 ring-offset-1' : 'border-gray-300')} style={{ background: `linear-gradient(135deg, ${c[0]} 50%, ${c[2]} 50%)` }} />)}</div>
          <div className="flex gap-1.5 mt-2">{['Paper', 'Ink', 'Accent'].map((l, i) => <input key={l} type="color" aria-label={t(l)} title={t(l)} value={colours[i]} onChange={e => setColours(colours.map((c, k) => (k === i ? e.target.value : c)))} className="w-10 h-8 rounded border border-gray-200 dark:border-gray-700 bg-transparent" />)}</div></div>
        <label className="block"><span className={labelCls}>{t('Text')}</span><textarea value={text} onChange={e => setText(e.target.value)} rows={3} dir="auto" className={fieldCls} /></label><label className="block"><span className={labelCls}>{t('Name of the font')}</span><input value={title} onChange={e => setTitle(e.target.value)} className={fieldCls} /></label><label className="block"><span className={labelCls}>{t('Line at the foot (your name, a link)')}</span><input value={credit} onChange={e => setCredit(e.target.value)} className={fieldCls} /></label>
        <Button size="sm" onClick={save}><Download size={14} /> {t('Save as PNG')}</Button></div>
        <canvas ref={ref} role="img" aria-label={t('Poster')} className="min-w-0 max-w-full md:max-w-[calc(100%-15rem)] max-h-[70vh] self-start rounded-md shadow border border-gray-200 dark:border-gray-800" /></div>
    </Card>
  );
};

const DesignTab = ({ project, apply, compiled, tab, setTab, gridNames = [], onOpenGlyph, onShowGlyphs, onOpenMasters, name }) => {
  const t = useT(); const [ready, setReady] = useState(false); useEffect(() => { let on = true; loadPathOps().then(() => on && setReady(true)).catch(() => toast.error('The shape tools could not load.')); return () => { on = false; }; }, []);
  const has = useMemo(() => ({ band: !!headlineBand(project) || LINED.has(mainScriptOf(project)), signs: signScripts(project).length > 0, joining: hasJoiningLetters(project) }), [project]); const pages = PAGES.filter(p => !p.when || has[p.when]); const page = pages.some(p => p.id === tab.page) ? tab.page : pages[0].id;
  const script = mainScriptOf(project); const sample = SAMPLE[script] || drawnBy(project, project.glyphs.filter(g => g.unicodes[0]).map(g => String.fromCodePoint(g.unicodes[0])).join('')).slice(1, 12).map(g => String.fromCodePoint(g.unicodes[0])).join('') || 'Aa';
  const onOpen = (n) => { const gid = project.glyphs.findIndex(g => g.name === n && !g.removed); if (gid >= 0) onOpenGlyph(gid); }; const shared = { project, apply, ready, sample, family: compiled.family, buffer: compiled.buffer, gridNames, onOpen };
  const empty = !project.glyphs.some((g, i) => i && !g.removed && g.contours?.length);
  return (
    <div className="touch-40 h-full flex min-h-0">
      <nav aria-label={t('Design tools')} className="w-48 shrink-0 border-r border-gray-200 dark:border-gray-800 p-2 space-y-0.5 overflow-y-auto bg-gray-50/60 dark:bg-gray-950/40 hidden sm:block"><PageWhat page="design" className="mb-1" />{pages.map(p => <button key={p.id} type="button" onClick={() => setTab({ page: p.id })} aria-current={page === p.id ? 'page' : undefined} className={cn('w-full text-left px-2.5 py-1.5 rounded-md', page === p.id ? 'bg-white dark:bg-gray-900 shadow-sm ring-1 ring-gray-200 dark:ring-gray-800' : 'hover:bg-white/70 dark:hover:bg-gray-900/60')}><span className={cn('block text-xs font-medium', page === p.id ? 'text-brand-700 dark:text-brand-300' : 'text-gray-800 dark:text-gray-200')}>{t(p.label)}</span><span className="block text-[11px] text-gray-500 dark:text-gray-400">{t(p.hint)}</span></button>)}</nav>
      <KeptScroll key={page} id={`design ${page}`} className="flex-1 min-w-0 overflow-y-auto custom-scrollbar p-4"><PageWhat page="design" className="sm:hidden mb-1 -ml-2" /><select value={page} onChange={e => setTab({ page: e.target.value })} aria-label={t('Design tools')} className={cn(fieldCls, 'sm:hidden mb-3 h-10')}>{pages.map(p => <option key={p.id} value={p.id}>{t(p.label)}</option>)}</select>
        <div className={cn('space-y-4', ['designs', 'cells', 'practice', 'wall'].includes(page) ? 'max-w-[110rem]' : 'max-w-4xl 2xl:max-w-6xl')}>
          {page === 'designs' ? <DesignsPage buffer={compiled.buffer} project={project} apply={apply} ready={ready} pages={pages} onPage={id => setTab({ page: id })} /> : page === 'cells' ? <><CellsPage project={project} apply={apply} ready={ready} onOpen={i => onOpen(project.glyphs[i].name)} /><PaperForm project={project} apply={apply} onOpen={onOpenGlyph} /></> : page === 'practice' ? <PracticePage project={project} buffer={compiled.buffer} ready={ready} /> : empty && page !== 'ornaments' ? <Card title={t('Draw a few letters first')} text={t('These tools work on the letters you drew.')}><Button size="sm" onClick={() => onOpenGlyph(Math.max(1, project.glyphs.findIndex(g => g.unicodes.some(cp => /\p{L}/u.test(String.fromCodePoint(cp))))))}><PenTool size={14} /> {t('Draw')}</Button></Card> : <>
            {page === 'headline' && <><HeadlineBars project={project} apply={apply} /><Headline {...shared} /></>}{page === 'signs' && <Signs {...shared} />}{page === 'forms' && <DrawTwice project={project} apply={apply} family={compiled.family} ready={ready} onOpen={onOpenGlyph} />}{page === 'forms' && <Forms {...shared} />}{page === 'words' && <Words {...shared} />}{page === 'joins' && <Joins {...shared} />}{page === 'kashida' && <Kashida {...shared} />}
            {page === 'sets' && <AlternatesPage project={project} apply={apply} family={compiled.family} onOpenGlyph={onOpenGlyph} />}
            {page === 'wall' && <WallPage project={project} apply={apply} onOpenGlyph={onOpenGlyph} />}{page === 'wall' && <TidyWord project={project} apply={apply} />}
            {page === 'optical' && <LookOver {...shared} onShow={onShowGlyphs} />}{page === 'axes' && <Axes {...shared} onOpenMasters={onOpenMasters} />}{page === 'ornaments' && <Ornaments {...shared} />}{page === 'poster' && <Poster {...shared} name={name} />}{page === 'proof' && <ProofPage project={project} family={compiled.family} />}
          </>}
        </div></KeptScroll>
    </div>
  );
};
export default DesignTab;
