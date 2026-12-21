import React, { useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { Check, Download, RotateCcw, AlertTriangle, ChevronRight } from 'lucide-react';
import { Button } from '../components/UIComponents';
import { cn, plural } from '../utils/utils';
import { panelCls } from '../fontlab/labUtils';
import { projectToFea, fontToFea, parseFea, applyFea } from '../fontlab/engine/fea';

// real fixed-width letters for code (the app's own mono font is its sans font)
const CODE_FONT = { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace' };

const download = (name, text) => {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  const a = document.createElement('a'); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

/**
 * The rules and kerning as feature code (.fea), editable. The same data as the Rules list:
 * applying the code replaces the rules, the kerning pairs and the kerning groups.
 */
const FeaturesCode = ({ project, apply, fileBase = 'features' }) => {
  const code = useMemo(() => projectToFea(project), [project]);
  const [draft, setDraft] = useState(null);
  const [showOwn, setShowOwn] = useState(false);
  const text = draft ?? code;
  const parsed = useMemo(() => (draft === null ? null : parseFea(draft, project)), [draft, project]);
  const own = useMemo(() => (showOwn ? fontToFea(project) : ''), [showOwn, project]);
  const lines = text.split('\n').length;
  const bad = new Set(parsed?.problems.map(p => p.line) || []);

  const save = () => {
    if (!parsed) return;
    apply((p) => applyFea(p, parsed), `Features from code: ${plural(parsed.counts.rules, 'rule')}, ${plural(parsed.counts.pairs, 'kerning pair')}`);
    setDraft(null);
    toast.success(`${plural(parsed.counts.rules, 'rule')} and ${plural(parsed.counts.pairs, 'kerning pair')} in the font.`);
  };

  return (
    <div className="space-y-3">
      <div className={cn(panelCls, 'p-4 space-y-3')}>
        <div className="flex flex-wrap items-start gap-2">
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-semibold text-gray-900 dark:text-white">Your features as code</h3>
            <p className="text-xs text-gray-500 dark:text-gray-400">The same rules and kerning as the Rules list, in OpenType feature code (.fea, as in FontLab, Glyphs and FontForge). Edit or paste code here; Apply replaces your rules, kerning pairs and kerning groups. The font’s own features stay as they are.</p>
          </div>
          <Button size="sm" variant="outline" onClick={() => download(`${fileBase}.fea`, text)}><Download size={14} /> .fea</Button>
        </div>
        <div className="relative flex rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-950 overflow-hidden">
          <div aria-hidden="true" style={CODE_FONT} className="select-none py-2 pl-2 pr-1.5 text-right font-mono text-[11px] leading-5 text-gray-400 border-r border-gray-200 dark:border-gray-800">
            {Array.from({ length: lines }, (_, i) => <div key={i} className={bad.has(i + 1) ? 'text-red-500 font-semibold' : ''}>{i + 1}</div>)}
          </div>
          <textarea value={text} onChange={(e) => setDraft(e.target.value)} spellCheck={false} aria-label="Feature code"
            placeholder={'feature liga {\n  sub f i by f_i;\n} liga;\n\nfeature kern {\n  pos A V -60;\n} kern;'}
            className="min-h-[260px] flex-1 resize-y bg-transparent p-2 font-mono text-[12px] leading-5 text-gray-900 dark:text-gray-100 focus:outline-none whitespace-pre" style={{ ...CODE_FONT, height: Math.min(640, Math.max(260, lines * 20 + 20)) }} />
        </div>
        {parsed && (
          <div className="space-y-1.5">
            <p className="text-xs text-gray-600 dark:text-gray-300">{plural(parsed.counts.rules, 'rule')} and {plural(parsed.counts.pairs, 'kerning pair')} in this code.</p>
            {parsed.problems.length > 0 && (
              <ul className="space-y-0.5 text-xs text-amber-700 dark:text-amber-300">
                {parsed.problems.slice(0, 12).map((p, i) => <li key={i} className="flex items-start gap-1.5"><AlertTriangle size={12} className="shrink-0 mt-0.5" /> Line {p.line}: {p.message}</li>)}
                {parsed.problems.length > 12 && <li>… and {parsed.problems.length - 12} more</li>}
              </ul>
            )}
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <Button size="sm" disabled={!parsed} onClick={save}><Check size={14} /> Apply</Button>
          <Button size="sm" variant="ghost" disabled={draft === null} onClick={() => setDraft(null)}><RotateCcw size={14} /> Undo my typing</Button>
        </div>
      </div>
      <div className={cn(panelCls, 'p-4 space-y-2')}>
        <button type="button" onClick={() => setShowOwn(v => !v)} aria-expanded={showOwn} className="flex items-center gap-1.5 text-sm font-semibold text-gray-900 dark:text-white">
          <ChevronRight size={15} className={cn('transition-transform', showOwn && 'rotate-90')} /> The font’s own features
        </button>
        {showOwn && (
          own ? (
            <>
              <p className="text-xs text-gray-500 dark:text-gray-400">Read from the font’s tables, to look at or copy. They are kept exactly as they are when you save.</p>
              <pre style={CODE_FONT} className="max-h-[480px] overflow-auto rounded-lg bg-gray-50 dark:bg-gray-950 p-2 font-mono text-[11px] leading-4 text-gray-800 dark:text-gray-200">{own}</pre>
              <Button size="sm" variant="outline" onClick={() => download(`${fileBase}-own.fea`, own)}><Download size={14} /> Download</Button>
            </>
          ) : <p className="text-xs text-gray-500 dark:text-gray-400">The font has no substitution or kerning rules of its own.</p>
        )}
      </div>
    </div>
  );
};

export default FeaturesCode;
