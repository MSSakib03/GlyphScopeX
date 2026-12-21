import React, { useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { Plus, Trash2, PenTool, ArrowRight, Sparkles, ListTree, Code2, Activity, Grid3x3, Boxes } from 'lucide-react';
import { Button } from '../components/UIComponents';
import { cn, plural } from '../utils/utils';
import { addGlyph } from './engine/edits';
import { uniName } from './engine/project';
import { RULE_FEATURES, buildRuleTables } from './engine/rules';
import { readLayoutSummary } from './engine/layout';
import { fieldCls, labelCls, panelCls, namesFrom } from './labUtils';
import { autoFeatureRules, AUTO_FEATURE_LABELS } from './engine/autoFeatures';
import FeaturesCode from '../editor/FeaturesCode';
import FeatureTrace from '../editor/FeatureTrace';
import ConjunctMatrix from '../editor/ConjunctMatrix';
import ClassesPanel from '../editor/ClassesPanel';
import { hasBangla } from './engine/conjuncts';
import { usePref } from './labPrefs';
import { readFeatureNames } from './engine/featureNames';
import { setSource } from './engine/source';

const TABS = [
  { id: 'rules', label: 'Rules', icon: ListTree },
  { id: 'code', label: 'Code', icon: Code2 },
  { id: 'trace', label: 'Step by step', icon: Activity },
  { id: 'conjuncts', label: 'Conjuncts', icon: Grid3x3, bangla: true },
  { id: 'classes', label: 'Classes', icon: Boxes },
];

const featureOf = (tag) => RULE_FEATURES.find(f => f.tag === tag);
/** Quick starts for Bangla: the feature and what to type. */
const BANGLA = [
  { label: 'Conjunct ক্ষ', feature: 'akhn', text: 'ক্ষ', name: 'ka_ssa' },
  { label: 'Reph র্', feature: 'rphf', text: 'র্', name: 'reph' },
  { label: 'Ra-phala ্র', feature: 'blwf', text: '্র', name: 'raphala' },
  { label: 'Ya-phala ্য', feature: 'pstf', text: '্য', name: 'yaphala' },
  { label: 'Half form ক্', feature: 'half', text: 'ক্', name: 'ka_half' },
  { label: 'রু', feature: 'pres', text: 'রু', name: 'ra_u' },
];

/**
 * The Rules view: replacements (ligatures, conjuncts, alternates) and kerning pairs written for
 * this font, kept with the project and joined to the font's own rules when it is built.
 */
const RulesMode = (props) => {
  const [tab, pick] = usePref('gsx.lab.featuresTab', 'rules');
  const { project, apply, buffer, onEditGlyph, onEditGid, family } = props;
  const [traceText, setTraceText] = useState(null);
  const editGid = (gid) => (onEditGid ? onEditGid(gid) : onEditGlyph?.(project.glyphs[gid]?.name));
  return (
    <div className="space-y-4">
      <div role="tablist" aria-label="Features" className="flex w-fit bg-gray-100 dark:bg-gray-800 p-0.5 rounded-lg">
        {TABS.filter(t => !t.bangla || hasBangla(project)).map(({ id, label, icon }) => { const Icon = icon; return (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => pick(id)}
            className={cn('flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium', tab === id ? 'bg-white dark:bg-gray-700 shadow-sm text-brand-700 dark:text-brand-300' : 'text-gray-600 dark:text-gray-300 hover:text-gray-900')}>
            <Icon size={14} /> {label}
          </button>
        ); })}
      </div>
      {tab === 'rules' && <RulesList {...props} />}
      {tab === 'code' && <FeaturesCode project={project} apply={apply} />}
      {tab === 'classes' && <ClassesPanel project={project} apply={apply} />}
      {tab === 'trace' && <FeatureTrace key={traceText || ''} initialText={traceText} project={project} buffer={buffer} onEditGlyph={editGid} />}
      {tab === 'conjuncts' && hasBangla(project) && <ConjunctMatrix project={project} buffer={buffer} apply={apply} family={family} onEditGlyph={editGid} onTrace={(t) => { setTraceText(t); pick('trace'); }} />}
    </div>
  );
};

/** Make features from glyph names: a.ss01 → ss01, f_i → liga, B.sc → smcp. */
const AutoFeatures = ({ project, apply }) => {
  const { rules, byFeature } = useMemo(() => autoFeatureRules(project), [project]);
  if (!rules.length) return null;
  return (
    <div className={cn(panelCls, 'p-4 flex flex-wrap items-center gap-3')}>
      <Sparkles size={16} className="text-brand-600 dark:text-brand-400" />
      <div className="min-w-0 flex-1">
        <h3 className="text-sm font-semibold text-gray-900 dark:text-white">Features from glyph names</h3>
        <p className="text-xs text-gray-500 dark:text-gray-400">{Object.entries(byFeature).map(([t, n]) => `${AUTO_FEATURE_LABELS[t] || t} (${t}): ${n}`).join(' · ')}</p>
      </div>
      <Button size="sm" onClick={() => apply((p) => ({ ...p, rules: [...(p.rules || []), ...autoFeatureRules(p).rules] }), `Added ${plural(rules.length, 'rule')} from glyph names`)}><Plus size={14} /> Add {plural(rules.length, 'rule')}</Button>
    </div>
  );
};

/** Names for stylistic sets (ss01…ss20) that have rules here or in the font. */
const SetNames = ({ project, apply }) => {
  const own = project.design?.featureNames || {};
  const fromFont = useMemo(() => readFeatureNames(project.raw?.GSUB, project.names), [project.raw, project.names]);
  const tags = [...new Set([...(project.rules || []).map(r => r.feature), ...Object.keys(fromFont), ...readLayoutSummary(project.raw?.GSUB || null)?.features?.map?.(f => f.tag || f) || []])].filter(t => /^ss(0[1-9]|1\d|20)$/.test(t)).sort();
  if (!tags.length) return null;
  return (
    <div className={cn(panelCls, 'p-4 space-y-2')}>
      <h3 className="text-sm font-semibold text-gray-900 dark:text-white">Names of stylistic sets</h3>
      <p className="text-xs text-gray-500 dark:text-gray-400">Apps such as Word and InDesign show these names in place of Stylistic Set 1, 2…</p>
      <div className="grid sm:grid-cols-2 gap-2">
        {tags.map(tag => (
          <label key={`${tag}-${own[tag] || ''}`} className="flex items-center gap-2 text-xs"><code className="w-10 text-gray-600 dark:text-gray-300">{tag}</code>
            <input defaultValue={own[tag] || fromFont[tag] || ''} placeholder="For example Single-storey a" aria-label={`Name of ${tag}`} className={cn(fieldCls, 'py-1 text-xs')}
              onBlur={(e) => { const v = e.target.value.trim(); if (v === (own[tag] || '')) return; apply((p) => { const n = { ...(p.design?.featureNames || {}) }; if (v) n[tag] = v; else delete n[tag]; return setSource(p, { featureNames: n }); }, `Named ${tag}`); }} />
          </label>
        ))}
      </div>
    </div>
  );
};

const RulesList = ({ project, apply, family, buffer, onEditGlyph }) => {
  const [feature, setFeature] = useState('liga');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [value, setValue] = useState(-50);
  const [sample, setSample] = useState('');
  const [shaped, setShaped] = useState([]);
  const rules = useMemo(() => project.rules || [], [project.rules]);
  const { problems } = useMemo(() => buildRuleTables(project, rules), [project, rules]);
  const own = useMemo(() => [...new Set(['GSUB', 'GPOS'].flatMap(t => (project.raw[t] ? readLayoutSummary(project.raw[t]).features.map(f => f.tag) : [])))].sort(), [project.raw]);
  const f = featureOf(feature);
  const parsed = namesFrom(project, from);
  const names = useMemo(() => project.glyphs.filter(g => !g.removed).map(g => g.name), [project.glyphs]);
  const charByName = useMemo(() => new Map(project.glyphs.filter(g => g.unicodes.length).map(g => [g.name, String.fromCodePoint(g.unicodes[0])])), [project.glyphs]);
  const shown = (list) => (list.every(n => charByName.has(n)) ? list.map(n => charByName.get(n)).join('') : list.join(' '));

  const add = () => {
    if (!parsed.names.length) return;
    if (f.kind === 'kern') {
      if (parsed.names.length !== 2) { toast.error('A kerning pair is two glyphs, such as A V.'); return; }
      apply((p) => ({ ...p, rules: [...(p.rules || []), { kind: 'kern', feature: 'kern', input: parsed.names, value: Number(value) || 0 }] }), `Added kerning ${parsed.names.join(' ')}`);
    } else {
      const out = to.trim() || parsed.names.join('_');
      apply((p) => {
        let q = p;
        if (!q.glyphs.some(g => g.name === out && !g.removed)) {
          // a single character as the result means its glyph; anything else is a new glyph's name
          const cp = [...out].length === 1 ? out.codePointAt(0) : null;
          q = addGlyph(q, cp !== null ? { unicodes: [cp] } : { name: out.replace(/\s+/g, '_') });
        }
        const outName = [...out].length === 1 ? q.glyphs.find(g => g.unicodes.includes(out.codePointAt(0)))?.name || uniName(out.codePointAt(0)) : out.replace(/\s+/g, '_');
        return { ...q, rules: [...(q.rules || []), { kind: 'sub', feature, input: parsed.names, output: outName }] };
      }, `Added a ${feature} rule`);
    }
    setFrom(''); setTo('');
  };
  const remove = (i) => apply((p) => ({ ...p, rules: p.rules.filter((_, k) => k !== i) }), 'Removed a rule');

  // the sample, shaped by HarfBuzz with the rules in: which glyphs it becomes
  const text = sample || (rules.length ? rules.slice(-3).map(r => r.input.map(n => { const g = project.glyphs.find(x => x.name === n); return g?.unicodes[0] ? String.fromCodePoint(g.unicodes[0]) : ''; }).join('')).join(' ') : '');
  useEffect(() => {
    let live = true;
    if (!buffer || !text) { setShaped([]); return undefined; }
    import('../utils/hb').then(async ({ getHarfBuzz, layoutLine }) => {
      const hb = await getHarfBuzz();
      const line = layoutLine(hb, buffer, text, { fontSize: project.upm });
      if (live) setShaped(line.glyphs.map(g => project.glyphs[g.id]?.name || `#${g.id}`));
    }).catch(() => live && setShaped([]));
    return () => { live = false; };
  }, [buffer, text]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="space-y-4">
      <AutoFeatures project={project} apply={apply} />
      <SetNames project={project} apply={apply} />
      <div className={cn(panelCls, 'p-4 space-y-3')}>
        <div>
          <h3 className="text-sm font-semibold text-gray-900 dark:text-white">Add a rule</h3>
          <p className="text-xs text-gray-500 dark:text-gray-400">Type the characters to replace (ক্ষ, fi) or glyph names with spaces between them (f i). The result can be a glyph already in the font or a new one to draw.</p>
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Bangla quick starts">
          {BANGLA.map(b => (
            <button key={b.label} type="button" onClick={() => { setFeature(b.feature); setFrom(b.text); setTo(b.name); }} className="px-2.5 py-1 rounded-full text-xs border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300 hover:border-brand-400">{b.label}</button>
          ))}
        </div>
        <div className="grid sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_auto_minmax(0,1fr)] gap-2 items-end">
          <label className="block"><span className={labelCls}>Kind</span>
            <select value={feature} onChange={(e) => setFeature(e.target.value)} className={cn(fieldCls, 'mt-0.5')}>
              {RULE_FEATURES.map(x => <option key={x.tag} value={x.tag}>{x.label}</option>)}
            </select>
          </label>
          <label className="block"><span className={labelCls}>{f.kind === 'kern' ? 'Pair' : 'Replace'}</span>
            <input value={from} onChange={(e) => setFrom(e.target.value)} placeholder={f.kind === 'kern' ? 'A V' : f.indic ? 'ক্ষ' : 'f i'} className={cn(fieldCls, 'mt-0.5 text-sm')} />
          </label>
          <ArrowRight size={14} className="mb-2 text-gray-400 hidden sm:block" />
          {f.kind === 'kern' ? (
            <label className="block"><span className={labelCls}>Move closer (−) or apart (+), units</span><input type="number" value={value} onChange={(e) => setValue(e.target.value)} className={cn(fieldCls, 'mt-0.5')} /></label>
          ) : (
            <label className="block"><span className={labelCls}>With</span>
              <input value={to} onChange={(e) => setTo(e.target.value)} list="lab-glyph-names" placeholder={parsed.names.join('_') || 'f_i'} className={cn(fieldCls, 'mt-0.5 text-sm')} />
              <datalist id="lab-glyph-names">{names.slice(0, 2000).map(n => <option key={n} value={n} />)}</datalist>
            </label>
          )}
        </div>
        {parsed.missing.length > 0 && <p className="text-[11px] text-amber-600 dark:text-amber-400">Not in the font yet: {parsed.missing.join(' ')}. Add those characters in Glyphs first.</p>}
        <Button size="sm" disabled={!parsed.names.length || parsed.missing.length > 0} onClick={add}><Plus size={14} /> Add the rule</Button>
      </div>

      <div className={cn(panelCls, 'p-4 space-y-2')}>
        <h3 className="text-sm font-semibold text-gray-900 dark:text-white">Your rules</h3>
        {rules.length === 0 ? <p className="text-xs text-gray-500 dark:text-gray-400">None yet.</p> : (
          <ul className="divide-y divide-gray-100 dark:divide-gray-800">
            {rules.map((r, i) => {
              const problem = problems.find(pr => pr.index === i);
              return (
                <li key={i} className="py-2 flex items-center gap-2 text-xs">
                  <span className="w-12 shrink-0 font-mono text-gray-400">{r.feature}</span>
                  <span className="min-w-0 flex-1 truncate text-gray-800 dark:text-gray-200">
                    {r.kind === 'ctx'
                      ? <span className="font-mono" title="Replaced only between these glyphs">{[...(r.backtrack || []).map(x => shown(x)), ...r.input.map(x => `${shown(x)}’`), ...(r.lookahead || []).map(x => shown(x))].join(' ')}</span>
                      : <span className="font-mono" title={r.input.join(' ')}>{shown(r.input)}</span>} <ArrowRight size={11} className="inline text-gray-400" /> <span className="font-mono">{r.kind === 'kern' ? `${r.value > 0 ? '+' : ''}${r.value}` : r.kind === 'alt' ? `one of ${(r.alternates || []).join(', ')}` : r.kind === 'ctx' ? [].concat(r.output).join(' ') : r.outputs?.length > 1 ? r.outputs.join(' ') : r.output}</span>
                    {r.flag ? <span className="ml-1 text-[10px] text-gray-400">{r.flag & 8 ? 'skips marks' : r.flag & 4 ? 'skips ligatures' : 'with flags'}</span> : null}
                    {problem && <span className="block text-[11px] text-amber-600 dark:text-amber-400">{problem.message}</span>}
                  </span>
                  {r.kind === 'sub' && onEditGlyph && <Button variant="ghost" size="sm" onClick={() => onEditGlyph(r.output)} title={`Draw ${r.output}`}><PenTool size={13} /><span className="hidden sm:inline">Draw</span></Button>}
                  <Button variant="ghost" size="icon" onClick={() => remove(i)} aria-label={`Remove the rule for ${r.input.join(' ')}`}><Trash2 size={14} /></Button>
                </li>
              );
            })}
          </ul>
        )}
        {own.length > 0 && <p className="text-[11px] text-gray-500 dark:text-gray-400">The font's own rules stay as they are and come first: {own.join(', ')}.</p>}
      </div>

      <div className={cn(panelCls, 'p-4 space-y-2')}>
        <h3 className="text-sm font-semibold text-gray-900 dark:text-white">Try them</h3>
        <input value={sample} onChange={(e) => setSample(e.target.value)} placeholder={text || 'Type something to shape'} aria-label="Text to shape" className={fieldCls} />
        {text && <div className="text-gray-900 dark:text-gray-100 break-words" style={{ fontFamily: family ? `"${family}"` : undefined, fontSize: 48, lineHeight: 1.4 }}>{text}</div>}
        {shaped.length > 0 && <p className="text-[11px] text-gray-500 dark:text-gray-400 font-mono break-words">{shaped.join(' · ')}</p>}
      </div>
    </div>
  );
};

export default RulesMode;
