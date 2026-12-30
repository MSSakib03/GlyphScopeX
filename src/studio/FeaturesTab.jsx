// Features: everything that changes which glyphs a text gets and where they sit. One page per job,
// chosen on the left: rules, feature code, classes, marks, glyph classes and carets, the shaping
// trace and the shaping test (clusters of every virama script, joining forms).

import React, { memo, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { lazyPart } from '../components/lazyPart';
import { Check, Download, RotateCcw, AlertTriangle, FolderOpen, Plus, Trash2, Play } from 'lucide-react';
import { Button } from '../components/UIComponents';
import { cn, plural } from '../utils/utils';
import { getHarfBuzz } from '../utils/hb';
import { projectToFea, fontToFea, parseFea, applyFea, filesMissing, joinFiles, joinIncludes, readingFea } from '../fontlab/engine/fea';
import { inPieces } from '../fontlab/engine/pieces';
import { traceShape } from '../fontlab/engine/trace';
import { testConjuncts, testJoining, makeConjunct, clusterScriptsOf, clusterList, CLUSTER_FORM } from '../fontlab/engine/conjuncts';
import { conjunctGlyph, makeConjuncts } from '../fontlab/engine/conjunctBuilder';
import { hasJoiningLetters, makeJoiningForms } from '../fontlab/engine/joining';
import { SCRIPT_BY_ID, mainScriptOf } from '../fontlab/engine/scripts';
import { sourceOf, setGroup, setMeta } from '../fontlab/engine/source';
import { glyphNamesIn, dropKernGroup } from '../fontlab/engine/kerning';
import { GDEF_CLASSES, glyphClassOf, readCarets } from '../fontlab/engine/gdef';
import { readGdef } from '../fontlab/engine/layoutMerge';
import { shownProject } from '../fontlab/engine/nastaliq';
import { verticalFrame } from '../fontlab/labUtils';
import { GlyphThumb } from './FontTab';
import { groupEdge } from './kernPairs';
import { clusterForms, formsMade } from './scriptTools';

const isKernGroup = (n) => n.startsWith('@kern1.') || n.startsWith('@kern2.');
const Thumb = ({ project, gid, size, title }) => (gid < 0 ? null : (
  <span title={title} className="inline-flex items-center justify-center rounded-md bg-gray-50 dark:bg-gray-950 text-gray-800 dark:text-gray-100" style={{ width: size, height: size }}>
    <GlyphThumb project={project} gid={gid} frame={verticalFrame(project)} className="w-full h-full p-0.5" />
  </span>
));
import { fieldCls, labelCls } from './styles';
import { useSlices } from './windowed';
import { oneCode } from '../editor/glyphSearch';

const RulesMode = lazyPart(() => import('../fontlab/RulesMode'));
const AnchorsMode = lazyPart(() => import('../fontlab/AnchorsMode'));

const CODE_FONT = { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace' };
const download = (name, text) => {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  const a = document.createElement('a'); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
const Loading = () => <p className="p-6 text-sm text-gray-500 dark:text-gray-400">Loading…</p>;
const Card = ({ title, text, children, actions }) => (
  <section className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 space-y-3">
    {(title || actions) && (
      <div className="flex flex-wrap items-start gap-2">
        <div className="min-w-0 flex-1 max-sm:basis-full">{title && <h3 className="text-sm font-semibold text-gray-900 dark:text-white">{title}</h3>}{text && <p className="text-xs text-gray-500 dark:text-gray-400">{text}</p>}</div>
        {actions}
      </div>
    )}
    {children}
  </section>
);

// ---------------------------------------------------------------------------
// Feature code
// ---------------------------------------------------------------------------
// `draft`: code that is not applied yet. It stays in the tab, so looking at another page keeps it;
// `base` is the code it was begun from, to tell when rules or kerning were changed elsewhere since.
const madeOf = ({ rules, pairs, marks, lookups }) => {
  const parts = [plural(rules, 'rule'), plural(pairs, 'kerning pair'), ...(marks ? [plural(marks, 'group of marks', 'groups of marks')] : []), ...(lookups ? [plural(lookups, 'lookup')] : [])];
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
};
/** The numbers beside the code: text in one piece (an element for each of thousands of lines is slow to lay out), and those of lines at fault by themselves. */
const lineNumbers = (count, bad) => { const out = []; let run = ''; for (let n = 1; n <= count; n++) { const end = n < count ? '\n' : ''; if (bad.has(n)) { if (run) out.push(run); out.push(n); run = end; } else run += `${n}${end}`; } if (run) out.push(run); return out; };
const CodePage = ({ project, apply, fileBase, draft, base, setDraft }) => {
  const code = useMemo(() => projectToFea(project), [project]);
  const text = draft ?? code;
  const behind = draft !== null && base !== null && base !== code;
  // short code is read at once, long code in pieces, so that typing is never held up; until then the last answer stays, and Apply waits
  const [read, setRead] = useState(null); const long = draft?.length > 4000; const short = useMemo(() => (draft === null || long ? null : parseFea(draft, project)), [draft, long, project]);
  const parsed = draft === null ? null : short || read?.parsed || null; const fresh = !!short || (!!parsed && read.draft === draft && read.project === project);
  useEffect(() => {
    if (!long) return undefined;
    let live = true; inPieces(readingFea(draft, project), { stop: () => !live }).then((r) => { if (live && r) setRead({ draft, project, parsed: r }); });
    return () => { live = false; };
  }, [draft, long, project]);
  const own = useMemo(() => fontToFea(project), [project]);
  const lines = text.split('\n').length;
  const bad = new Set(parsed?.problems.map(p => p.line) || []);
  const save = () => {
    if (apply((p) => applyFea(p, parsed), `Features from code: ${madeOf(parsed.counts)}`) === false) return;
    setDraft(null);
    toast.success(`${madeOf(parsed.counts)} in the font.`);
  };
  const picker = useRef(null);
  const open = async (list) => {
    if (!list.length) return; const files = Object.fromEntries(await Promise.all(list.map(async f => [f.name, await f.text()])));
    // files that the code here asks for are put in; others are what is worked on next
    const asked = draft === null ? [] : filesMissing(draft).map(n => n.split(/[\\/]/).pop()); const wanted = Object.keys(files).some(n => asked.includes(n));
    const next = wanted ? joinIncludes(draft, files) : joinFiles(files); setDraft(next, draft === null || !wanted ? code : base);
    const left = filesMissing(next); if (left.length) toast.error(`The code also asks for ${left.join(', ')}. Open ${left.length === 1 ? 'it' : 'them'} too.`);
  };
  return (
    <div className="space-y-4">
      <Card title="Your features as code" text="Your rules, classes, kerning and marks in OpenType feature code (.fea, as in FontLab, Glyphs and FontForge). Edit, paste or open code; Apply replaces your rules, kerning, classes and lookups, and your marks when the code has any. The font’s own features stay as they are."
        actions={<>
          <input ref={picker} type="file" multiple accept=".fea,.fec,.txt" aria-label="Feature files" className="hidden" onChange={(e) => { const list = [...e.target.files]; e.target.value = ''; open(list); }} />
          <Button size="sm" variant="outline" title="Open a .fea file. Choose the files it includes at the same time." onClick={() => picker.current?.click()}><FolderOpen size={14} /> Open .fea</Button>
          <Button size="sm" variant="outline" onClick={() => download(`${fileBase}.fea`, text)}><Download size={14} /> Save .fea</Button>
        </>}>
        <div className="flex rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 overflow-hidden">
          <div aria-hidden="true" style={CODE_FONT} className="select-none whitespace-pre py-2 pl-2 pr-1.5 text-right text-[11px] leading-5 text-gray-500 dark:text-gray-400 border-r border-gray-200 dark:border-gray-800">
            {lineNumbers(lines, bad).map((x, i) => (typeof x === 'string' ? x : <span key={i} className="text-red-500 font-semibold">{x}</span>))}
          </div>
          <textarea value={text} onChange={(e) => setDraft(e.target.value, draft === null ? code : base)} spellCheck={false} aria-label="Feature code"
            placeholder={'@vowels = [a e i o u];\n\nfeature liga {\n  sub f i by f_i;\n} liga;\n\nfeature kern {\n  pos A V -60;\n} kern;'}
            className="flex-1 resize-y bg-transparent p-2 text-xs leading-5 text-gray-900 dark:text-gray-100 focus:outline-none whitespace-pre" style={{ ...CODE_FONT, height: Math.min(640, Math.max(260, lines * 20 + 20)) }} />
        </div>
        {parsed && (
          <div className="space-y-1 text-xs">
            <p className="text-gray-600 dark:text-gray-300">{madeOf(parsed.counts)} in this code.{parsed.counts.lookups > 0 && ' A lookup does more than the other pages can show: it acts in the font as it is written, and is changed here.'}</p>
            {!parsed.anchors && project.anchors?.length > 0 && <p className="text-gray-600 dark:text-gray-300">This code places no marks, so your marks stay where they are.</p>}
            {parsed.problems.slice(0, 12).map((p, i) => <p key={i} className="flex items-start gap-1.5 text-amber-700 dark:text-amber-300"><AlertTriangle size={12} className="shrink-0 mt-0.5" /> Line {p.line}: {p.message}</p>)}
            {parsed.problems.length > 12 && <p className="text-amber-700 dark:text-amber-300">and {(parsed.problems.length - 12).toLocaleString()} more</p>}
          </div>
        )}
        {behind && <p className="flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-300"><AlertTriangle size={12} className="shrink-0 mt-0.5" /> <span>Your rules, kerning, classes or marks were changed on another page after you began typing here. Applying this code takes those changes away. To keep them, copy your new lines, press Undo my typing and paste them in.</span></p>}
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant={behind ? 'danger' : 'primary'} disabled={!fresh} onClick={save}><Check size={14} /> {behind ? 'Apply and drop the newer changes' : bad.size ? `Apply and leave out ${plural(bad.size, 'line')}` : 'Apply'}</Button>
          <Button size="sm" variant="ghost" disabled={draft === null} onClick={() => setDraft(null)}><RotateCcw size={14} /> Undo my typing</Button>
        </div>
      </Card>
      <Card title="The font’s own features" text="Read from the font’s tables, to look at or copy. They are kept exactly as they are."
        actions={own ? <Button size="sm" variant="outline" onClick={() => download(`${fileBase}-own.fea`, own)}><Download size={14} /> .fea</Button> : null}>
        {own ? <pre style={CODE_FONT} className="max-h-[420px] overflow-auto rounded-lg bg-gray-50 dark:bg-gray-950 p-2 text-[11px] leading-4 text-gray-800 dark:text-gray-200">{own}</pre>
          : <p className="text-xs text-gray-500 dark:text-gray-400">The font has no substitution or positioning rules of its own.</p>}
      </Card>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Classes (OpenType glyph classes and kerning groups)
// ---------------------------------------------------------------------------
// `drafts`: glyph lists typed and not saved yet, by class. They stay in the tab too.
const ClassesPage = ({ project, apply, gridNames, drafts, setDrafts }) => {
  const groups = sourceOf(project).groups || {};
  const names = [...new Set([...Object.keys(groups), ...Object.keys(drafts)])].sort((a, b) => Number(isKernGroup(a)) - Number(isKernGroup(b)) || a.localeCompare(b));
  const [open, setOpen] = useState(names[0] || null);
  const [newName, setNewName] = useState('');
  const cur = open && names.includes(open);
  const members = drafts[open] ?? (groups[open] || []).join(' ');
  const setMembers = (text) => setDrafts({ ...drafts, [open]: text });
  const dropDraft = (n) => { const { [n]: _, ...rest } = drafts; setDrafts(rest); };
  const { names: parsed, unknown } = useMemo(() => glyphNamesIn(project, members), [members, project]);
  const create = () => {
    const n = newName.trim().replace(/^@?/, '@').replace(/\s+/g, '_');
    if (n.length < 2 || names.includes(n)) { toast.error(n.length > 1 ? 'A class with that name exists.' : 'Give the class a name.'); return; }
    if (gridNames.length) apply(p => setGroup(p, n, gridNames), `Made the class ${n}`);
    else setDrafts({ ...drafts, [n]: '' }); // a class needs glyphs: it is made when they are saved
    setOpen(n); setNewName('');
  };
  const save = () => { if (apply(p => setGroup(p, open, parsed), `${groups[open] ? 'Changed' : 'Made'} the class ${open}`) !== false) dropDraft(open); };
  const remove = () => {
    if (groups[open]) apply(p => (isKernGroup(open) ? dropKernGroup(p, open) : setGroup(p, open, null)), isKernGroup(open) ? `Removed the kerning group ${open} and its pairs` : `Removed the class ${open}`);
    dropDraft(open); setOpen(null);
  };
  return (
    <div className="grid md:grid-cols-[16rem,1fr] gap-4">
      <Card title="Classes" text="Named lists of glyphs, used in feature code (@name) and for kerning groups.">
        <div className="flex gap-1.5">
          <input value={newName} onChange={(e) => setNewName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && create()} placeholder="@new_class" aria-label="New class name" className={fieldCls} />
          <Button size="sm" onClick={create} title={gridNames.length ? `From the ${gridNames.length} glyphs selected in the Font tab` : 'Empty for now'} aria-label="Make the class"><Plus size={14} /></Button>
        </div>
        <ul className="max-h-[60vh] overflow-y-auto custom-scrollbar -mx-1">
          {names.map(n => (
            <li key={n}><button type="button" onClick={() => setOpen(n)} className={cn('w-full flex items-center gap-2 px-2 py-1 rounded-md text-left text-xs', open === n ? 'bg-brand-50 text-brand-800 dark:bg-brand-950/50 dark:text-brand-200' : 'text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800')}>
              <span className="flex-1 truncate font-mono">{n}</span>
              {isKernGroup(n) && <span className="text-[11px] text-gray-500 dark:text-gray-400">{groupEdge(project, n, groups[n] || [])} side</span>}
              {drafts[n] !== undefined && <span className="text-[11px] text-amber-700 dark:text-amber-300">not saved</span>}
              <span className="text-[11px] text-gray-500 dark:text-gray-400 tabular-nums">{groups[n]?.length || 0}</span>
            </button></li>
          ))}
          {!names.length && <li className="px-2 py-3 text-xs text-gray-500 dark:text-gray-400">No classes yet.</li>}
        </ul>
      </Card>
      {cur ? (
        <Card title={open} text={isKernGroup(open) ? 'A kerning group: one kerning value for all of these glyphs on this side.' : 'Use it in feature code as ' + open + '.'}
          actions={<Button size="sm" variant="ghost" onClick={remove} title={isKernGroup(open) ? 'The pairs that use the group go with it' : undefined}><Trash2 size={14} /> Delete</Button>}>
          <label className="block"><span className={labelCls}>Glyphs (names, or the characters themselves)</span>
            <textarea rows={4} value={members} onChange={(e) => setMembers(e.target.value)} className={cn(fieldCls, 'mt-0.5 font-mono')} style={CODE_FONT} />
          </label>
          {unknown.length > 0 && <p className="text-xs text-amber-700 dark:text-amber-300">Not in the font: {unknown.slice(0, 10).join(' ')}{unknown.length > 10 && ` and ${unknown.length - 10} more`}</p>}
          <div className="flex flex-wrap gap-1">{parsed.slice(0, 120).map(n => { const gid = project.glyphs.findIndex(g => !g.removed && g.name === n); return <Thumb key={n} project={project} gid={gid} size={36} title={n} />; })}</div>
          <div className="flex gap-2">
            <Button size="sm" onClick={save} disabled={!parsed.length || drafts[open] === undefined}><Check size={14} /> Save</Button>
            {drafts[open] !== undefined && groups[open] && <Button size="sm" variant="ghost" onClick={() => dropDraft(open)}><RotateCcw size={14} /> Undo my typing</Button>}
            {gridNames.length > 0 && <Button size="sm" variant="outline" onClick={() => setMembers(`${members} ${gridNames.join(' ')}`.trim())}><Plus size={14} /> Add the {gridNames.length} selected</Button>}
          </div>
        </Card>
      ) : <div />}
    </div>
  );
};

// ---------------------------------------------------------------------------
// Glyph classes (GDEF) and ligature carets
// ---------------------------------------------------------------------------
const GlyphClassesPage = ({ project, apply }) => {
  const fontClasses = useMemo(() => readGdef(project.raw.GDEF).glyphClasses, [project.raw.GDEF]);
  const fontCarets = useMemo(() => readCarets(project.raw.GDEF), [project.raw.GDEF]);
  const [filter, setFilter] = useState('ligature');
  const [find, setFind] = useState('');
  const rows = useMemo(() => project.glyphs.map((g, gid) => ({ g, gid, cls: glyphClassOf(project, gid, fontClasses) }))
    .filter(r => !r.g.removed && r.g.name !== '.notdef' && (filter === 'all' || r.cls === filter || (filter === 'none' && !r.cls)))
    .filter(r => { const s = find.trim(); return !s || r.g.name.toLowerCase().includes(s.toLowerCase()) || r.g.unicodes.includes(oneCode(project, s)); }), [project, fontClasses, filter, find]);
  const guessLigatures = () => {
    const ids = project.glyphs.map((g, i) => (!g.removed && !g.meta?.gdef && !fontClasses.get(i) && /_/.test(g.name.replace(/^_+/, '')) ? i : -1)).filter(i => i >= 0);
    if (!ids.length) { toast('No unclassed glyphs with a ligature name (like f_i).'); return; }
    apply(p => setMeta(p, ids, { gdef: 'ligature' }), `Classed ${plural(ids.length, 'ligature')}`);
  };
  const setCarets = (gid, text) => {
    const xs = text.split(/[\s,]+/).filter(Boolean).map(Number).filter(Number.isFinite);
    apply(p => setMeta(p, [gid], { carets: xs.length ? xs : undefined }), `Carets of ${project.glyphs[gid].name}`);
  };
  const evenCarets = (gid) => {
    const g = project.glyphs[gid];
    const parts = Math.max(2, g.name.split('_').length);
    setCarets(gid, Array.from({ length: parts - 1 }, (_, i) => Math.round(g.advance * (i + 1) / parts)).join(' '));
  };
  return (
    <Card title="Glyph classes and ligature carets" text="Shapers treat a glyph by its class: marks attach to letters and are skipped by many rules. A ligature’s carets are where the text cursor stops inside it (so f_i can be selected one letter at a time)."
      actions={<Button size="sm" variant="outline" onClick={guessLigatures}>Class ligatures by name</Button>}>
      <div className="flex flex-wrap items-center gap-1 text-xs" role="group" aria-label="Show">
        {[['ligature', 'Ligatures'], ['mark', 'Marks'], ['base', 'Letters'], ['component', 'Parts'], ['none', 'No class'], ['all', 'All']].map(([id, label]) => (
          <button key={id} type="button" onClick={() => setFilter(id)} aria-pressed={filter === id} className={cn('px-2 py-1 rounded-md', filter === id ? 'bg-brand-600 text-white' : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300')}>{label}</button>
        ))}
        <input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find by name or character" aria-label="Find a glyph" className={cn(fieldCls, 'ml-auto w-48')} />
      </div>
      <div className="max-h-[60vh] overflow-y-auto custom-scrollbar divide-y divide-gray-100 dark:divide-gray-800">
        {rows.slice(0, 400).map(({ g, gid, cls }) => (
          <div key={gid} className="flex items-center gap-3 py-1.5">
            <Thumb project={project} gid={gid} size={40} title={g.name} />
            <span className="w-40 truncate text-xs font-mono text-gray-700 dark:text-gray-300">{g.name}</span>
            <select value={g.meta?.gdef || ''} onChange={(e) => apply(p => setMeta(p, [gid], { gdef: e.target.value || undefined }), `Class of ${g.name}`)} aria-label={`Class of ${g.name}`} className={cn(fieldCls, 'w-44')}>
              <option value="">{cls && !g.meta?.gdef ? `${GDEF_CLASSES.find(c => c.id === cls).label} (font)` : 'None'}</option>
              {GDEF_CLASSES.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
            {cls === 'ligature' && (
              <>
                <input key={`${gid}:${(g.meta?.carets || fontCarets.get(gid) || []).join(' ')}`} defaultValue={(g.meta?.carets || fontCarets.get(gid) || []).join(' ')} onBlur={(e) => { const typed = e.target.value; if (typed.trim() === e.target.defaultValue) return; setCarets(gid, typed); if (!/\d/.test(typed) && !g.meta?.carets) e.target.value = e.target.defaultValue; /* (nothing of one's own: the font's stay) */ }} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                  placeholder="Carets, e.g. 320 640" aria-label={`Carets of ${g.name}`} className={cn(fieldCls, 'w-40 tabular-nums')} />
                <button type="button" onClick={() => evenCarets(gid)} className="text-[11px] text-brand-700 dark:text-brand-300 hover:underline">Even</button>
              </>
            )}
          </div>
        ))}
        {!rows.length && <p className="py-6 text-center text-xs text-gray-500 dark:text-gray-400">No glyphs here.</p>}
      </div>
      {rows.length > 400 && <p className="text-xs text-gray-500 dark:text-gray-400">Showing 400 of {rows.length.toLocaleString()}. Type a name to find the others.</p>}
    </Card>
  );
};

// ---------------------------------------------------------------------------
// Shaping trace
// ---------------------------------------------------------------------------
/** One step of the trace. It keeps its drawing while the others come, a slice at a time. */
const TraceStep = memo(({ s, names }) => (
  <li className="flex items-start gap-3 rounded-lg bg-gray-50 dark:bg-gray-950 px-2 py-1.5">
    <span className="w-28 shrink-0 text-gray-500 dark:text-gray-400">{s.table ? `${s.table} ${s.feature ? `‘${s.feature}’` : ''} lookup ${s.lookup}` : 'Start (character map)'}</span>
    <span className="flex flex-wrap gap-1 font-mono">{s.glyphs.map((x, j) => <span key={j} className={cn('px-1 rounded', s.changed.includes(j) ? 'bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200' : 'text-gray-700 dark:text-gray-300')}>{names[x.g] || `#${x.g}`}{s.table === 'GPOS' && (x.dx || x.dy) ? ` (${x.dx || 0},${x.dy || 0})` : ''}</span>)}</span>
  </li>
));
TraceStep.displayName = 'TraceStep';
/** The steps of one trace: the first few at once, the others while the page stays free (a long text has dozens of steps of dozens of glyphs). */
export const TraceSteps = ({ steps, names }) => {
  const n = useSlices(steps.length, 6);
  return (
    <ol className="space-y-1.5 text-xs" aria-busy={n < steps.length}>
      {steps.slice(0, n).map((s, i) => <TraceStep key={i} s={s} names={names} />)}
      {n < steps.length && <li className="px-2 text-gray-500 dark:text-gray-400" role="status">{`${plural(steps.length - n, 'more step')}…`}</li>}
    </ol>
  );
};
const TracePage = ({ project, buffer, family }) => {
  const [text, setText] = useState(() => SCRIPT_BY_ID[mainScriptOf(project)]?.sample || 'office fig');
  const [features, setFeatures] = useState('');
  const [trace, setTrace] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    if (!buffer || !text) return undefined;
    let live = true;
    // (after a pause in the typing: every key would else shape the whole text and draw every step again)
    const timer = setTimeout(() => { getHarfBuzz().then(hb => { if (live) { try { setTrace({ steps: traceShape(hb, buffer, text, { features }).steps, of: `${text}\n${features}` }); setError(null); } catch (err) { setError(err.message); } } }).catch(err => live && setError(err.message)); }, 140);
    return () => { live = false; clearTimeout(timer); };
  }, [buffer, text, features]);
  const names = useMemo(() => (buffer ? shownProject(project).glyphs.map(g => g.name) : []), [project, buffer]); // (with those the font gets besides its own)
  return (
    <Card title="Shaping trace" text="What happens to a piece of text, rule by rule: which lookup changed which glyphs. Use it to find why a conjunct or ligature doesn’t form.">
      <div className="grid sm:grid-cols-[1fr,14rem] gap-2">
        <input value={text} onChange={(e) => setText(e.target.value)} aria-label="Text to shape" dir="auto" className={cn(fieldCls, 'text-base py-2')} style={{ fontFamily: family ? `"${family}"` : undefined }} />
        <input value={features} onChange={(e) => setFeatures(e.target.value)} placeholder="Features: -liga +ss01" aria-label="Features" className={fieldCls} />
      </div>
      {error && <p className="text-xs text-red-600">{error}</p>}
      {trace && buffer && text && <TraceSteps key={trace.of} steps={trace.steps} names={names} />}
    </Card>
  );
};

// ---------------------------------------------------------------------------
// Shaping test: clusters of every virama script, and joining forms
// ---------------------------------------------------------------------------
const ConjunctsPage = ({ project, apply, buffer, onEditGlyph, onConjunct }) => {
  const scripts = useMemo(() => clusterScriptsOf(project), [project]);
  const joins = useMemo(() => hasJoiningLetters(project), [project]);
  const options = [...scripts.map(sc => ({ id: sc.id, label: `${sc.name} clusters` })), ...(joins ? [{ id: 'joining', label: 'Joining forms (init, medi, fina)' }] : [])];
  const [which, setWhich] = useState(null);
  const mode = options.find(o => o.id === which)?.id || options[0]?.id || null;
  const [lists, setLists] = useState({});
  const list = lists[mode] ?? (mode && mode !== 'joining' ? clusterList(project, mode).join(' ') : '');
  const [show, setShow] = useState('problems');
  const [tested, setTested] = useState(null); // { buffer, mode, results }: results go stale when the font changes
  const run = () => getHarfBuzz().then(hb => setTested({ buffer, mode, results: mode === 'joining' ? testJoining(hb, buffer, project) : testConjuncts(hb, buffer, project, [...new Set(list.split(/\s+/).filter(Boolean))]) })).catch(err => { console.error(err); toast.error(`The test didn’t run: ${err?.message || err}`); });
  const results = tested?.buffer === buffer && tested.mode === mode ? tested.results : null;
  const shown = (results || []).filter(r => show === 'all' || r.status !== 'ok');
  const counts = results ? { ok: results.filter(r => r.status === 'ok').length, broken: results.filter(r => r.status === 'broken').length, missing: results.filter(r => r.status === 'missing').length } : null;
  const make = (r) => {
    if (mode === 'joining') { apply(p => makeJoiningForms(p, [r.cp]).project, `Made the joining forms of ${r.text}`); return; }
    let gid = null; let built = false;
    apply(p => {
      gid = null; built = false;
      // built from its letters and following them, as on the Conjuncts page; what that can't build starts as the letters side by side
      const made = makeConjuncts(p, [r.text], { shaped: new Map([[r.text, r]]) });
      if (made.gids.length) { [gid] = made.gids; built = true; return made.project; }
      if (made.kept) { gid = conjunctGlyph(p, r.text); if (gid >= 0) return p; }
      const res = makeConjunct(p, r); if (!res) { gid = null; return p; }
      gid = res.gid; return res.project;
    }, `Made the conjunct ${r.text}`);
    setTimeout(() => { if (gid === null) return; if (built && onConjunct) onConjunct(r.text); else onEditGlyph(gid); }, 0);
  };
  const makeAll = () => apply(p => makeJoiningForms(p, results.filter(r => r.status === 'broken').map(r => r.cp)).project, 'Made the missing joining forms');
  const formKind = mode && mode !== 'joining' ? (CLUSTER_FORM[mode] || 'below') : null;
  const makeForms = () => {
    const res = clusterForms(project, mode);
    if (!res.rules) { toast.error('Every consonant has its form already.'); return; }
    apply(() => res.project, `Made ${formKind === 'own' ? 'conjunct' : formKind} forms`);
    toast.success(formsMade(project, res));
  };
  if (!options.length) {
    return <Card title="Shaping test" text="This font has no letters that join through a virama (Devanagari, Bengali, Tamil, Khmer, Myanmar, Sinhala, Javanese…) or into joining forms (Arabic, Syriac, N’Ko, Mongolian…). Add some, and their test appears here." />;
  }
  return (
    <Card title="Shaping test" text={mode === 'joining' ? 'Shapes every joining letter at the start, middle and end of a word and lists the forms that come out as the lone letter. Make them to get the glyphs (copies of the letter, ready to redraw) and their rules.' : 'Types each cluster with the font and shows the ones that don’t join: a visible virama or a dotted circle. Make one to get its glyph and rule at once.'}
      actions={<Button size="sm" onClick={run} disabled={!buffer}><Play size={14} /> Test</Button>}>
      {options.length > 1 && (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="What to test">
          {options.map(o => <button key={o.id} type="button" onClick={() => setWhich(o.id)} aria-pressed={mode === o.id} className={cn('px-2.5 py-1 rounded-full border text-xs', mode === o.id ? 'border-brand-500 bg-brand-600 text-white' : 'border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-200 hover:border-brand-400')}>{o.label}</button>)}
        </div>
      )}
      {mode !== 'joining' && <textarea rows={2} value={list} onChange={(e) => setLists(l => ({ ...l, [mode]: e.target.value }))} aria-label="Clusters to test" dir="auto" className={cn(fieldCls, 'text-sm')} />}
      {counts && (
        <>
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="text-green-700 dark:text-green-400">{counts.ok} {mode === 'joining' ? 'join in every position' : 'join'}</span>
            <span className="text-amber-700 dark:text-amber-300">{counts.broken} {mode === 'joining' ? 'lack forms' : 'don’t join'}</span>
            {mode !== 'joining' && <span className="text-gray-500 dark:text-gray-400">{counts.missing} wait for a drawing</span>}
            {mode === 'joining' && counts.broken > 0 && <Button size="sm" variant="secondary" onClick={makeAll}>Make all missing forms</Button>}
            {formKind && formKind !== 'visible' && counts.broken > 0 && <Button size="sm" variant="secondary" onClick={makeForms} title={formKind === 'half' ? 'A half form for each consonant (with the rule that uses it before another consonant), so every pair shapes' : formKind === 'own' ? 'The forms some letters take beside others, with their rules' : 'A form under the line for each consonant (with its rule), so every pair stacks'}>{formKind === 'own' ? 'Make the conjunct forms' : `Make ${formKind} forms for every consonant`}</Button>}
            <label className="ml-auto flex items-center gap-1.5 text-gray-600 dark:text-gray-300"><input type="checkbox" checked={show === 'all'} onChange={(e) => setShow(e.target.checked ? 'all' : 'problems')} className="rounded text-brand-600" /> Show all</label>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
            {shown.slice(0, 300).map(r => (
              <div key={r.text} className={cn('rounded-lg border p-2 text-xs', r.status === 'ok' ? 'border-green-200 dark:border-green-900' : r.status === 'broken' ? 'border-amber-300 dark:border-amber-800' : 'border-gray-200 dark:border-gray-800')}>
                <div className="flex items-center gap-2"><span className="text-2xl leading-none">{r.text}</span>
                  {r.status === 'broken' && <button type="button" onClick={() => make(r)} className="ml-auto text-[11px] font-medium text-brand-700 dark:text-brand-300 hover:underline">Make it</button>}
                </div>
                <p className="mt-1 text-[11px] text-gray-500 dark:text-gray-400">{mode === 'joining' ? (r.missing.length ? `No ${r.missing.join(', ')} form` : r.glyphs.join(' ')) : (r.reason || r.glyphs.join(' '))}</p>
              </div>
            ))}
          </div>
          {shown.length > 300 && <p className="text-xs text-gray-500 dark:text-gray-400">Showing 300 of {shown.length.toLocaleString()}.</p>}
        </>
      )}
    </Card>
  );
};

const FeaturesTab = ({ project, apply, compiled, tab, setTab, gridNames = [], onEditGlyph, onConjunct = null, fileBase }) => {
  const page = tab.page || 'rules';
  return (
    <div className="touch-40 h-full flex min-h-0">
      <div className="flex-1 min-w-0 overflow-y-auto custom-scrollbar p-4">
        <div className="max-w-5xl">
          <Suspense fallback={<Loading />}>
            {page === 'rules' && <RulesMode project={project} apply={apply} family={compiled.family} buffer={compiled.buffer} onEditGlyph={(name) => { const gid = project.glyphs.findIndex(x => !x.removed && x.name === name); if (gid >= 0) onEditGlyph(gid); }} />}
            {page === 'code' && <CodePage project={project} apply={apply} fileBase={fileBase} draft={tab.codeDraft ?? null} base={tab.codeBase ?? null} setDraft={(codeDraft, codeBase = null) => setTab({ codeDraft, codeBase })} />}
            {page === 'classes' && <ClassesPage project={project} apply={apply} gridNames={gridNames} drafts={tab.classDrafts || {}} setDrafts={(classDrafts) => setTab({ classDrafts })} />}
            {page === 'marks' && <AnchorsMode project={project} apply={apply} family={compiled.family} start={tab.mark || null} />}
            {page === 'gdef' && <GlyphClassesPage project={project} apply={apply} />}
            {page === 'trace' && <TracePage project={project} buffer={compiled.buffer} family={compiled.family} />}
            {page === 'conjuncts' && <ConjunctsPage project={project} apply={apply} buffer={compiled.buffer} onEditGlyph={onEditGlyph} onConjunct={onConjunct} />}
          </Suspense>
        </div>
      </div>
    </div>
  );
};

export default FeaturesTab;
