import React, { memo, useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { Plus, Trash2, PenTool, ArrowRight, Wand2 } from 'lucide-react';
import { Button } from '../components/UIComponents';
import { cn, plural } from '../utils/utils';
import { addParts, putGlyph } from './engine/edits';
import { hasInk } from './engine/project';
import { codeLookups } from './engine/codeLookups';
import { RULE_FEATURES, RULE_LANGUAGES, buildRuleTables } from './engine/rules';
import { autoFeatureRules } from './engine/autoFeatures';
import { readLayoutSummary } from './engine/layout';
import { shownProject } from './engine/nastaliq';
import { fieldCls, labelCls, panelCls, namesFrom, ruleGlyphName, verticalFrame } from './labUtils';
import { SCRIPT_BY_ID, mainScriptOf, scriptOf } from './engine/scripts';
import { GlyphThumb } from '../studio/FontTab';
import { examplesOf } from '../studio/glyphWords';
import { useLater, useSlices } from '../studio/windowed';

const featureOf = (tag) => RULE_FEATURES.find(f => f.tag === tag);
/** Quick starts per script: the feature and what to type. */
const QUICK = {
  Beng: [
    { label: 'Conjunct ক্ষ', feature: 'akhn', text: 'ক্ষ', name: 'ka_ssa' },
    { label: 'Reph র্', feature: 'rphf', text: 'র্', name: 'reph' },
    { label: 'Ra-phala ্র', feature: 'blwf', text: '্র', name: 'raphala' },
    { label: 'Ya-phala ্য', feature: 'pstf', text: '্য', name: 'yaphala' },
    { label: 'Half form ক্', feature: 'half', text: 'ক্', name: 'ka_half' },
    { label: 'রু', feature: 'pres', text: 'রু', name: 'ra_u' },
  ],
  Deva: [
    { label: 'Conjunct क्ष', feature: 'akhn', text: 'क्ष', name: 'k_ssa-deva' },
    { label: 'Reph र्', feature: 'rphf', text: 'र्', name: 'reph-deva' },
    { label: 'Rakar ्र', feature: 'blwf', text: '्र', name: 'rakar-deva' },
    { label: 'Half form क्', feature: 'half', text: 'क्', name: 'k-deva' },
    { label: 'रु', feature: 'pres', text: 'रु', name: 'ra_u-deva' },
  ],
  Arab: [
    { label: 'Lam-alef لا', feature: 'rlig', text: 'لا', name: 'lam_alef-ar' },
    { label: 'Initial ب', feature: 'init', text: 'ب', name: 'beh-ar.init' },
    { label: 'Medial ب', feature: 'medi', text: 'ب', name: 'beh-ar.medi' },
    { label: 'Final ب', feature: 'fina', text: 'ب', name: 'beh-ar.fina' },
  ],
  Khmr: [
    { label: 'Subscript ្ក', feature: 'blwf', text: '្ក', name: 'coeng_ka-khmer' },
    { label: 'Coeng-ro ្រ', feature: 'pref', text: '្រ', name: 'coeng_ro-khmer' },
  ],
  Mymr: [{ label: 'Stacked ္က', feature: 'blwf', text: '္က', name: 'virama_ka-mymr' }],
  Latn: [
    { label: 'fi', feature: 'liga', text: 'fi', name: 'f_i' },
    { label: 'ffi', feature: 'liga', text: 'ffi', name: 'f_f_i' },
    { label: 'Small cap a', feature: 'smcp', text: 'a', name: 'a.sc' },
    { label: 'Slashed zero', feature: 'zero', text: '0', name: 'zero.zero' },
  ],
  Hang: [{ label: 'Vertical 「', feature: 'vert', text: '「', name: 'uni300C.vert' }],
  Hani: [{ label: 'Vertical 、', feature: 'vert', text: '、', name: 'uni3001.vert' }],
};

/**
 * The Rules view: replacements (ligatures, conjuncts, alternates) and kerning pairs written for
 * this font, kept with the project and joined to the font's own rules when it is built.
 */
/** Rules the Design page makes, which speak of many glyphs at once. */
const MANY = {
  cycle: r => `${plural(r.sets.length, 'letter')}, ${r.sets.length === 1 ? 'its' : 'their'} forms in turn`,
  edge: r => `${plural(r.pairs.length, 'letter')}, ${r.pairs.length === 1 ? 'its' : 'their'} own form at the ${r.where} of a word`,
  fit: r => `${plural(r.cases.length, 'width')}, by the letter it stands over`,
};
/** Features a reader turns on; text gets the others by itself. */
const OPTIONAL = /^(dlig|hlig|hist|salt|ss\d\d|cv\d\d|c?swsh|titl|smcp|c2sc|case|onum|lnum|tnum|pnum|zero|frac|numr|dnom|sups|subs|sinf|ordn|vert|vrt2|fwid|hwid)$/;

/**
 * A new glyph for a rule starts as the letters it stands for, side by side (the virama left out),
 * so that the rule shows at once and there is a shape to redraw.
 */
const startFromLetters = (p, gid, input) => {
  const ids = input.map(n => p.glyphs.findIndex(g => !g.removed && g.name === n)).filter(i => i >= 0 && hasInk(p, p.glyphs[i]));
  const cp = (i) => p.glyphs[i].unicodes[0]; const script = (i) => (cp(i) === undefined ? null : SCRIPT_BY_ID[scriptOf(cp(i))]);
  const letters = ids.filter(i => cp(i) === undefined || script(i)?.virama !== cp(i)); const parts = letters.length ? letters : ids;
  if (parts.some(i => script(i)?.dir === 'rtl')) parts.reverse();
  return parts.length ? addParts(p, gid, parts.map(i => ({ src: p, gid: i }))).project : p;
};

/** What a rule names, a set for each place. A long set is only counted until it is clicked. */
const Places = ({ list, write }) => {
  const [open, setOpen] = useState(false);
  const all = (list || []).map(x => [x].flat());
  return all.map((x, i) => (
    <React.Fragment key={i}>{i > 0 && ' '}{x.length > 8
      ? <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} className="text-left break-words underline decoration-dotted underline-offset-2 hover:text-brand-700 dark:hover:text-brand-300">{open ? `[${write(x)}]` : `any of ${x.length} glyphs`}</button>
      : x.length > 1 ? `[${write(x)}]` : write(x)}</React.Fragment>
  ));
};

const kindOf = (tag) => (featureOf(tag)?.label || tag).replace(/ \(.*|, such as.*/, '');
/** One of your rules. Kept as it is while the list fills in below it, so a font with hundreds of rules never stops the page. */
const RuleRow = memo(({ r, i, problem, look, onRemove, onDraw }) => {
  const { project, charByName, conjunctByName, drawnByName, names, frame } = look;
  const shown = (list) => (list.every(n => charByName.has(n)) ? list.map(n => charByName.get(n)).join('') : list.join(' '));
  const outcome = (n) => charByName.get(n) || conjunctByName.get(n) || n; // a conjunct's glyph has a long name: show the letters it writes
  return (
    <li className="py-2 flex items-center gap-2 text-xs" style={{ contentVisibility: 'auto', containIntrinsicSize: 'auto 48px' }}>
      <span className="w-40 max-sm:w-24 shrink-0 truncate text-gray-500 dark:text-gray-400" title={`${kindOf(r.feature)} (${r.feature})`}>{kindOf(r.feature)}{r.lang && `: ${RULE_LANGUAGES.find(l => l.tag === r.lang.trim())?.label || r.lang}`}</span>
      <span className="min-w-0 flex-1 break-words text-gray-800 dark:text-gray-200">
        <span className="text-sm" title={r.input.join(' ').slice(0, 300)}>{r.kind === 'ctx' ? <Places list={r.input} write={shown} /> : shown(r.input)}</span> <ArrowRight size={11} className="inline text-gray-500 dark:text-gray-400" /> <span className="text-sm" title={[r.output].flat().join(' ').slice(0, 300)}>{MANY[r.kind] ? <span className="text-xs text-gray-600 dark:text-gray-300">{MANY[r.kind](r)}</span> : r.kind === 'kern' ? `${r.value > 0 ? '+' : ''}${r.value}` : r.kind === 'alt' ? `one of ${r.alternates.map(outcome).join(', ')}` : r.outputs?.length > 1 ? r.outputs.map(outcome).join(' ') : Array.isArray(r.output) ? <Places list={[r.output]} write={shown} /> : drawnByName.has(r.output) ? <><GlyphThumb project={project} gid={drawnByName.get(r.output)} frame={frame} className="inline-block w-8 h-8 align-middle" /><span className="ml-2 text-[11px] text-gray-500 dark:text-gray-400">{r.output}</span></> : outcome(r.output)}</span>
        {(r.backtrack?.length > 0 || r.lookahead?.length > 0) && (
          <span className="block mt-0.5 text-[11px] text-gray-500 dark:text-gray-400">
            {r.backtrack?.length > 0 && <>after <Places list={r.backtrack} write={shown} /></>}{r.backtrack?.length > 0 && r.lookahead?.length > 0 && ', '}{r.lookahead?.length > 0 && <>before <Places list={r.lookahead} write={shown} /></>}
          </span>
        )}
        {r.kind === 'sub' && !problem && names.has(r.output) && !drawnByName.has(r.output) && !charByName.has(r.output) && <span className="block text-[11px] text-amber-700 dark:text-amber-400">Not drawn yet: the letters stay as they are until it is.</span>}
        {problem && <span className="block text-[11px] text-amber-700 dark:text-amber-400">{problem.message}</span>}
      </span>
      {r.kind === 'sub' && onDraw && names.has(r.output) && <Button variant="ghost" size="sm" onClick={() => onDraw(r.output)} title={`Draw ${r.output}`}><PenTool size={13} /><span className="hidden sm:inline">Draw</span></Button>}
      <Button variant="ghost" size="icon" onClick={() => onRemove(i)} aria-label={`Remove the rule for ${r.input.slice(0, 6).map(x => [x].flat().slice(0, 6).join(' ')).join(' ')}`}><Trash2 size={14} /></Button>
    </li>
  );
});

const NO_PROBLEMS = [];
const Rules = ({ project, apply, family, buffer, onEditGlyph }) => {
  const [feature, setFeature] = useState('liga');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [value, setValue] = useState(-50);
  const [lang, setLang] = useState('');
  const [sample, setSample] = useState('');
  const [shaped, setShaped] = useState([]);
  const rules = useMemo(() => project.rules || [], [project.rules]); const coded = codeLookups(project).length;
  // what is wrong with a rule is worked out after the page is drawn (the rules are built for it as for a font file)
  const [checked, setChecked] = useState(() => (typeof document === 'undefined' ? { project, problems: buildRuleTables(project, rules).problems } : null));
  useEffect(() => { const id = setTimeout(() => setChecked({ project, problems: buildRuleTables(project, project.rules || []).problems }), 150); return () => clearTimeout(id); }, [project]);
  const problems = checked?.project === project ? checked.problems : NO_PROBLEMS;
  const [namesAsked, setNamesAsked] = useState(false); // the list of names to pick from is made when a field is first used
  const own = useMemo(() => [...new Set(['GSUB', 'GPOS'].flatMap(t => (project.raw[t] && !project.damagedTables?.includes(t) ? readLayoutSummary(project.raw[t]).features.map(f => f.tag) : [])))].sort(), [project.raw, project.damagedTables]);
  const f = featureOf(feature);
  const names = useMemo(() => project.glyphs.filter(g => !g.removed).map(g => g.name), [project.glyphs]);
  // one word written like a glyph name (a.sc, f_i, uni0041) is a name even when the font lacks it; H2O is letters
  const word = from.trim();
  const parsed = /^([A-Za-z][\w-]*[._][\w.-]*|uni[\dA-F]{4,}|u[\dA-F]{4,6})$/.test(word) && !names.includes(word) ? { names: [word], missing: [word] } : namesFrom(project, from);
  const charByName = useMemo(() => new Map(project.glyphs.filter(g => g.unicodes.length && !g.removed).map(g => [g.name, String.fromCodePoint(g.unicodes[0])])), [project.glyphs]);

  // a conjunct's glyph has a long name (uni0995_uni09CD_uni09B7): show the letters it writes
  const conjunctByName = useMemo(() => new Map(project.glyphs.filter(g => g.meta?.conjunct?.text).map(g => [g.name, g.meta.conjunct.text])), [project.glyphs]);
  const frame = useMemo(() => verticalFrame(project), [project]);
  // the hints speak of the font's own letters: a Hindi font is shown a Hindi conjunct, not a Bangla one
  const eg = useMemo(() => { const e = examplesOf(project); const nameOf = (ch) => project.glyphs.find(g => !g.removed && g.unicodes.includes(ch.codePointAt(0)))?.name || ch; return { ligature: e.ligature, names: [...e.ligature.replace(/[\u200c\u200d]/g, '')].map(nameOf).join(' '), pair: e.pair.join(' ') }; }, [project]);
  const drawnByName = useMemo(() => new Map(project.glyphs.map((g, gid) => [g.name, gid]).filter(([, gid]) => { const g = project.glyphs[gid]; return !g.removed && (g.contours?.length || g.components?.length); })), [project.glyphs]);
  const nameSet = useMemo(() => new Set(names), [names]);
  const look = useMemo(() => ({ project, charByName, conjunctByName, drawnByName, names: nameSet, frame }), [project, charByName, conjunctByName, drawnByName, nameSet, frame]);
  const problemAt = useMemo(() => new Map(problems.map(pr => [pr.index, pr])), [problems]);
  const count = useSlices(rules.length, 12); // the first rows at once, the others a few at a time

  const ready = parsed.names.length > 0 && !parsed.missing.length && (f.kind !== 'kern' || !!Number(value)) && (feature !== 'locl' || !!lang);
  const add = () => {
    if (!ready) return;
    if (f.kind === 'kern') {
      if (parsed.names.length !== 2) { toast.error(`A kerning pair is two glyphs, such as ${eg.pair}.`); return; }
      apply((p) => ({ ...p, rules: [...(p.rules || []), { kind: 'kern', feature: 'kern', input: parsed.names, value: Number(value), adds: false }] }), `Added kerning ${parsed.names.join(' ')}`);
    } else {
      const out = (to.trim() || ruleGlyphName(parsed.names, feature, lang)).replace(/\s+/g, '_');
      apply((p) => {
        // a single character as the result means its glyph; anything else is a glyph's name
        const cp = [...out].length === 1 ? out.codePointAt(0) : null;
        const have = p.glyphs.find(g => !g.removed && g.name === out) || (cp !== null && p.glyphs.find(g => !g.removed && g.unicodes.includes(cp)));
        const made = have ? null : putGlyph(p, cp !== null ? { unicodes: [cp] } : { name: out });
        const q = made ? startFromLetters(made.project, made.gid, parsed.names) : p;
        return { ...q, rules: [...(q.rules || []), { kind: 'sub', feature, input: parsed.names, output: (have || q.glyphs[made.gid]).name, ...(feature === 'locl' && { lang }) }] };
      }, `Added a ${feature} rule`);
    }
    setFrom(''); setTo('');
  };
  const fromNames = () => {
    const { rules: found, byFeature } = autoFeatureRules(project);
    if (!found.length) { toast('No glyph names like a.sc, a.ss01 or f_i without a rule.'); return; }
    if (apply((p) => ({ ...p, rules: [...(p.rules || []), ...found] }), `Added ${plural(found.length, 'rule')} from glyph names`) === false) return;
    toast.success(`${plural(found.length, 'rule')} added: ${Object.entries(byFeature).map(([tag, n]) => `${tag} ${n}`).join(', ')}.`);
  };
  const remove = useCallback((i) => apply((p) => ({ ...p, rules: p.rules.filter((_, k) => k !== i) }), 'Removed a rule'), [apply]);

  // the sample, shaped by HarfBuzz with the rules in: which glyphs it becomes
  const places = (r) => [...(r.backtrack || []), ...(r.input || []), ...(r.lookahead || [])].map(x => [x].flat());
  const text = sample || rules.slice(-3).map(r => places(r).map(x => charByName.get(x[0]) || '').join('')).join(' ').trim();
  // rules a reader turns on, or for one language, are turned on when the sample has their glyphs
  const acting = rules.filter(r => !MANY[r.kind] && r.input?.length && r.input.every(x => [x].flat().some(n => charByName.has(n) && text.includes(charByName.get(n)))));
  const turnedOn = [...new Set(acting.map(r => r.feature).filter(tag => OPTIONAL.test(tag)))];
  const features = turnedOn.map(tag => `+${tag}`).join(' ');
  const language = RULE_LANGUAGES.find(l => l.tag === acting.filter(r => r.lang).pop()?.lang?.trim());
  useEffect(() => {
    let live = true;
    if (!buffer || !text) { setShaped([]); return undefined; }
    import('../utils/hb').then(async ({ getHarfBuzz, layoutLine }) => {
      const hb = await getHarfBuzz();
      const line = layoutLine(hb, buffer, text, { fontSize: project.upm, features, language: language?.code || '' });
      if (live) setShaped(line.glyphs.map(g => shownProject(project).glyphs[g.id]?.name || `#${g.id}`));
    }).catch(() => live && setShaped([]));
    return () => { live = false; };
  }, [buffer, text, features, language]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="space-y-4">
      <div className={cn(panelCls, 'p-4 space-y-3')}>
        <div>
          <h3 className="text-sm font-semibold text-gray-900 dark:text-white">Add a rule</h3>
          <p className="text-xs text-gray-500 dark:text-gray-400">Type the characters to replace ({eg.ligature}) or glyph names with spaces between them ({eg.names}). The result can be a glyph already in the font, or a new one: it starts as the letters side by side, for you to redraw.</p>
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Quick starts">
          {(QUICK[mainScriptOf(project)] || QUICK.Latn).map(b => (
            <button key={b.label} type="button" onClick={() => { setFeature(b.feature); setFrom(b.text); setTo(b.name); }} className="px-2.5 py-1 rounded-full text-xs border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:border-brand-400">{b.label}</button>
          ))}
        </div>
        <div className="grid sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_auto_minmax(0,1fr)] gap-2 items-end">
          <label className="block"><span className={labelCls}>Kind</span>
            <select value={feature} onChange={(e) => setFeature(e.target.value)} className={cn(fieldCls, 'mt-0.5')}>
              {[...new Set(RULE_FEATURES.map(x => x.group))].map(gr => <optgroup key={gr} label={gr}>{RULE_FEATURES.filter(x => x.group === gr).map(x => <option key={x.tag} value={x.tag}>{x.label}</option>)}</optgroup>)}
            </select>
          </label>
          <label className="block"><span className={labelCls}>{f.kind === 'kern' ? 'Pair' : 'Replace'}</span>
            <input value={from} onChange={(e) => setFrom(e.target.value)} placeholder={f.kind === 'kern' ? 'A V' : f.indic ? 'ক্ষ' : 'f i'} className={cn(fieldCls, 'mt-0.5 text-sm')} />
          </label>
          <ArrowRight size={14} className="mb-2 text-gray-500 dark:text-gray-400 hidden sm:block" />
          {f.kind === 'kern' ? (
            <label className="block"><span className={labelCls}>Move closer (−) or apart (+), units</span><input type="number" value={value} onChange={(e) => setValue(e.target.value)} className={cn(fieldCls, 'mt-0.5')} /></label>
          ) : (
            <label className="block"><span className={labelCls}>With</span>
              <input value={to} onChange={(e) => setTo(e.target.value)} list="lab-glyph-names" onFocus={() => setNamesAsked(true)} placeholder={parsed.names.length ? ruleGlyphName(parsed.names, feature, lang) : 'f_i'} className={cn(fieldCls, 'mt-0.5 text-sm')} />
              <datalist id="lab-glyph-names">{namesAsked && names.slice(0, 2000).map(n => <option key={n} value={n} />)}</datalist>
            </label>
          )}
        </div>
        {parsed.missing.length > 0 && <p className="text-[11px] text-amber-700 dark:text-amber-400">Not in the font yet: {parsed.missing.join(' ')}. Add them with Add glyphs<span className="for-keys"> (Alt+N)</span> first.</p>}
        {feature === 'locl' && (
          <label className="block sm:w-64"><span className={labelCls}>Only in text marked as</span>
            <select value={lang} onChange={(e) => setLang(e.target.value)} className={cn(fieldCls, 'mt-0.5')}>
              <option value="">Choose a language</option>
              {RULE_LANGUAGES.map(l => <option key={l.tag} value={l.tag}>{l.label}</option>)}
            </select>
          </label>
        )}
        <div className="flex flex-wrap gap-2">
          <Button size="sm" disabled={!ready} onClick={add}><Plus size={14} /> Add the rule</Button>
          <Button size="sm" variant="outline" onClick={fromNames} title="a.sc gets a small capitals rule, a.ss01 a style set, f_i a ligature"><Wand2 size={14} /> Rules from glyph names</Button>
        </div>
      </div>

      <div className={cn(panelCls, 'p-4 space-y-2')}>
        <h3 className="text-sm font-semibold text-gray-900 dark:text-white">Your rules</h3>
        {rules.length === 0 ? <p className="text-xs text-gray-500 dark:text-gray-400">None yet.</p> : (
          <ul className="divide-y divide-gray-100 dark:divide-gray-800">
            {rules.slice(0, count).map((r, i) => <RuleRow key={i} r={r} i={i} problem={problemAt.get(i)} look={look} onRemove={remove} onDraw={onEditGlyph} />)}
            {count < rules.length && <li className="py-2 text-xs text-gray-500 dark:text-gray-400" style={{ height: (rules.length - count) * 48 }}>{(rules.length - count).toLocaleString()} more…</li>}
          </ul>
        )}
        {coded > 0 && <p className="text-[11px] text-gray-500 dark:text-gray-400">{plural(coded, 'lookup')} from your feature code {coded === 1 ? 'acts' : 'act'} too. See and change {coded === 1 ? 'it' : 'them'} under Feature code.</p>}
        {own.length > 0 && <p className="text-[11px] text-gray-500 dark:text-gray-400">The font's own rules stay as they are and come first: {own.join(', ')}.</p>}
      </div>

      <div className={cn(panelCls, 'p-4 space-y-2')}>
        <h3 className="text-sm font-semibold text-gray-900 dark:text-white">Try them</h3>
        <input value={sample} onChange={(e) => setSample(e.target.value)} placeholder={text || 'Type something to shape'} aria-label="Text to shape" dir="auto" className={fieldCls} />
        {text && <div lang={language?.code} className="text-gray-900 dark:text-gray-100 break-words" style={{ fontFamily: family ? `"${family}"` : undefined, fontSize: 48, lineHeight: 1.4, fontFeatureSettings: turnedOn.map(tag => `"${tag}"`).join(', ') || undefined }}>{text}</div>}
        {(turnedOn.length > 0 || language) && <p className="text-[11px] text-gray-500 dark:text-gray-400">Turned on here, as a reader would: {[...turnedOn.map(kindOf), language && `text in ${language.label}`].filter(Boolean).join(', ')}.</p>}
        {shaped.length > 0 && <p className="text-[11px] text-gray-500 dark:text-gray-400 font-mono break-words">{shaped.join(' · ')}</p>}
      </div>
    </div>
  );
};

/** The page: its frame at once, the form and the rules right after, in pieces that leave the page free. */
const RulesMode = (props) => {
  const later = useLater();
  return later ? <Rules {...props} /> : <p className="p-2 text-sm text-gray-500 dark:text-gray-400" aria-busy="true">Rules…</p>;
};

export default RulesMode;
