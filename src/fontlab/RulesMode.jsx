import React, { useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { Plus, Trash2, PenTool, ArrowRight } from 'lucide-react';
import { Button } from '../components/UIComponents';
import { cn } from '../utils/utils';
import { addGlyph } from './engine/edits';
import { uniName } from './engine/project';
import { RULE_FEATURES, buildRuleTables } from './engine/rules';
import { readLayoutSummary } from './engine/layout';
import { fieldCls, labelCls, panelCls, namesFrom, verticalFrame } from './labUtils';
import { mainScriptOf } from './engine/scripts';
import { GlyphThumb } from '../studio/FontTab';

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
  cycle: r => `${r.sets.length} letters, their forms in turn`,
  edge: r => `${r.pairs.length} letters, their own form at the ${r.where} of a word`,
  fit: r => `${r.cases.length} widths, by the letter it stands over`,
};

const RulesMode = ({ project, apply, family, buffer, onEditGlyph }) => {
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

  // a conjunct's glyph has a long name (uni0995_uni09CD_uni09B7): show the letters it writes
  const conjunctByName = useMemo(() => new Map(project.glyphs.filter(g => g.meta?.conjunct?.text).map(g => [g.name, g.meta.conjunct.text])), [project.glyphs]);
  const outcome = (n) => charByName.get(n) || conjunctByName.get(n) || n;
  const frame = useMemo(() => verticalFrame(project), [project]);
  const drawnByName = useMemo(() => new Map(project.glyphs.map((g, gid) => [g.name, gid]).filter(([, gid]) => { const g = project.glyphs[gid]; return !g.removed && (g.contours?.length || g.components?.length); })), [project.glyphs]);
  const kindOf = (tag) => (featureOf(tag)?.label || tag).replace(/ \(.*|, such as.*/, '');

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
      <div className={cn(panelCls, 'p-4 space-y-3')}>
        <div>
          <h3 className="text-sm font-semibold text-gray-900 dark:text-white">Add a rule</h3>
          <p className="text-xs text-gray-500 dark:text-gray-400">Type the characters to replace (ক্ষ, fi) or glyph names with spaces between them (f i). The result can be a glyph already in the font or a new one to draw.</p>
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
                  <span className="w-40 max-sm:w-24 shrink-0 truncate text-gray-500 dark:text-gray-400" title={`${kindOf(r.feature)} (${r.feature})`}>{kindOf(r.feature)}</span>
                  <span className="min-w-0 flex-1 truncate text-gray-800 dark:text-gray-200">
                    <span className="text-sm" title={r.input.join(' ')}>{shown(r.input)}</span> <ArrowRight size={11} className="inline text-gray-400" /> <span className="text-sm" title={r.output}>{MANY[r.kind] ? <span className="text-xs text-gray-600 dark:text-gray-300">{MANY[r.kind](r)}</span> : r.kind === 'kern' ? `${r.value > 0 ? '+' : ''}${r.value}` : drawnByName.has(r.output) ? <><GlyphThumb project={project} gid={drawnByName.get(r.output)} frame={frame} className="inline-block w-8 h-8 align-middle" /><span className="ml-2 text-[11px] text-gray-400">{r.output}</span></> : outcome(r.output)}</span>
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
