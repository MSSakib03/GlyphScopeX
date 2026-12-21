import React, { useState } from 'react';
import { Link2, Flag, Tag, StickyNote, EyeOff, TriangleAlert, Hammer } from 'lucide-react';
import toast from 'react-hot-toast';
import { cn } from '../utils/utils';
import NumberField from './NumberField';
import { glyphBounds } from '../fontlab/engine/project';
import { setSpacing, renameGlyph, setUnicodes } from '../fontlab/engine/edits';
import { setMeta, kernGroupOf, setKernGroup } from '../fontlab/engine/source';
import { isLink, previewLink } from '../fontlab/engine/metricsExpr';
import { fieldCls, labelCls, hex } from '../fontlab/labUtils';
import { FLAGS } from './editorUtils';
import { OUTLINE_CHECKS, glyphOutlineProblems } from '../fontlab/engine/outlineChecks';
import { fixOutlineIn } from '../fontlab/engine/health';
import { suggestRecipe, buildFromRecipe, dependentsOf } from '../fontlab/engine/recipes';
import { readCarets } from '../fontlab/engine/anchors';

const TextField = ({ label, value, onCommit, placeholder, ariaLabel, mono = false, multiline = false }) => {
  const [v, setV] = useState(value || '');
  const [was, setWas] = useState(value);
  if (was !== value) { setWas(value); setV(value || ''); }
  const go = () => { if ((v || '') !== (value || '')) onCommit(v); };
  const Comp = multiline ? 'textarea' : 'input';
  return (
    <label className="block min-w-0">
      {label && <span className={labelCls}>{label}</span>}
      <Comp
        value={v} placeholder={placeholder} aria-label={ariaLabel || label} rows={multiline ? 2 : undefined}
        onChange={(e) => setV(e.target.value)} onBlur={go}
        onKeyDown={(e) => { if (e.key === 'Enter' && !(multiline && e.shiftKey)) { e.preventDefault(); go(); e.currentTarget.blur(); } else if (e.key === 'Escape') { setV(value || ''); e.currentTarget.blur(); } }}
        className={cn(fieldCls, 'mt-0.5 py-1', mono && 'font-mono', multiline && 'resize-y min-h-[2.5rem]')}
      />
    </label>
  );
};

/**
 * The selected glyph's own fields, at the top of the inspector: name, code points, spacing with
 * links to other glyphs, kerning groups, flag, tags, note and whether it is exported.
 */
const GlyphProps = ({ project, gid, apply, checksOff = null }) => {
  const g = project.glyphs[gid];
  if (!g) return null;
  const meta = g.meta || {};
  const links = meta.metrics || {};
  const b = glyphBounds(project, gid);
  const lsb = b ? Math.round(b.xMin) : 0;
  const rsb = b ? Math.round(g.advance - b.xMax) : g.advance;
  const what = g.name;

  const setLink = (field, text) => apply((p) => setMeta(p, [gid], { metrics: { ...(p.glyphs[gid].meta?.metrics || {}), [field]: text || undefined } }), text ? `Linked the ${field === 'l' ? 'left side' : field === 'r' ? 'right side' : 'width'} of ${what} to ${text}` : `Unlinked ${what}`);
  const setNum = (field, v) => apply((p) => {
    let q = p;
    if (isLink(q.glyphs[gid].meta?.metrics?.[field])) q = setMeta(q, [gid], { metrics: { ...q.glyphs[gid].meta.metrics, [field]: undefined } });
    return setSpacing(q, gid, field === 'l' ? { lsb: v } : field === 'r' ? { rsb: v } : { advance: v });
  }, `Changed the ${field === 'l' ? 'left side' : field === 'r' ? 'right side' : 'width'} of ${what}`);

  const unicodeText = g.unicodes.map(cp => hex(cp).slice(2)).join(' ');
  const setCodes = (t) => {
    const cps = t.split(/[\s,]+/).filter(Boolean).map(s => parseInt(s.replace(/^(u\+|0x|uni)/i, ''), 16)).filter(n => Number.isFinite(n) && n >= 0 && n <= 0x10FFFF);
    apply((p) => setUnicodes(p, gid, cps), `Changed the code points of ${what}`);
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <TextField label="Name" value={g.name} mono onCommit={(v) => { const n = v.trim(); if (n && n !== g.name && !project.glyphs.some((x, i) => i !== gid && x.name === n)) apply((p) => renameGlyph(p, gid, n), `Renamed ${what} to ${n}`); }} />
        <TextField label="Code points (hex)" value={unicodeText} placeholder="none" mono onCommit={setCodes} />
      </div>
      <div className="grid grid-cols-3 gap-2">
        {[['l', 'Left', lsb], ['w', 'Width', g.advance], ['r', 'Right', rsb]].map(([k, label, v]) => (
          <NumberField
            key={k} label={label} value={v} allowLink link={isLink(links[k]) ? links[k] : ''}
            linkHint={isLink(links[k]) ? previewLink(project, gid, k, links[k]) : null}
            onChange={(n) => setNum(k, n)} onLink={(t) => setLink(k, t)}
            min={k === 'w' ? 0 : -Infinity}
            title={`${label}: type a number, arithmetic such as 40+5, or a link to another glyph: n, o+10, | (this glyph's other side), =lsb("H")`}
          />
        ))}
      </div>
      {(isLink(links.l) || isLink(links.r) || isLink(links.w)) && <p className="text-[10px] text-gray-500 dark:text-gray-400 flex items-center gap-1"><Link2 size={11} /> Linked fields follow the other glyph whenever it changes. Clear a field to unlink it.</p>}
      <div className="grid grid-cols-2 gap-2">
        <TextField label="Kerning group, left side" value={kernGroupOf(project, g.name, 'right')} placeholder="none" onCommit={(v) => apply((p) => setKernGroup(p, g.name, 'right', v), `Kerning group of ${what}`)} ariaLabel="Kerning group used when this glyph is on the right of a pair (its left side)" />
        <TextField label="Kerning group, right side" value={kernGroupOf(project, g.name, 'left')} placeholder="none" onCommit={(v) => apply((p) => setKernGroup(p, g.name, 'left', v), `Kerning group of ${what}`)} ariaLabel="Kerning group used when this glyph is on the left of a pair (its right side)" />
      </div>
      <div>
        <span className={cn(labelCls, 'flex items-center gap-1')}><Flag size={11} /> Flag</span>
        <div className="mt-1 flex items-center gap-1.5 flex-wrap" role="radiogroup" aria-label="Flag colour">
          <button type="button" role="radio" aria-checked={!meta.flag} onClick={() => apply((p) => setMeta(p, [gid], { flag: undefined }), `Removed the flag of ${what}`)} className={cn('w-6 h-6 rounded-full border border-dashed border-gray-300 dark:border-gray-600 text-[10px] text-gray-400', !meta.flag && 'ring-2 ring-brand-500 ring-offset-1 dark:ring-offset-gray-900')} title="No flag">–</button>
          {FLAGS.map(f => (
            <button key={f.value} type="button" role="radio" aria-checked={meta.flag === f.value} aria-label={f.label} title={f.label} onClick={() => apply((p) => setMeta(p, [gid], { flag: f.value }), `Flagged ${what} ${f.label.toLowerCase()}`)} className={cn('w-6 h-6 rounded-full', meta.flag === f.value && 'ring-2 ring-brand-500 ring-offset-1 dark:ring-offset-gray-900')} style={{ background: f.value }} />
          ))}
        </div>
      </div>
      <TextField label={<span className="flex items-center gap-1"><Tag size={11} /> Tags</span>} ariaLabel="Tags, separated by spaces or commas" value={(meta.tags || []).join(', ')} placeholder="such as: done, check, conjunct" onCommit={(v) => apply((p) => setMeta(p, [gid], { tags: [...new Set(v.split(/[\s,]+/).filter(Boolean))] }), `Tags of ${what}`)} />
      <TextField label={<span className="flex items-center gap-1"><StickyNote size={11} /> Note</span>} ariaLabel="Note" multiline value={meta.note || ''} placeholder="A note to yourself about this glyph" onCommit={(v) => apply((p) => setMeta(p, [gid], { note: v.trim() || undefined }), `Note on ${what}`)} />
      <label className="flex items-center gap-2 text-xs text-gray-700 dark:text-gray-300 cursor-pointer select-none">
        <input type="checkbox" className="rounded text-brand-600 dark:text-brand-400 focus:ring-brand-500" checked={!meta.noExport} onChange={(e) => apply((p) => setMeta(p, [gid], { noExport: !e.target.checked || undefined }), e.target.checked ? `${what} goes into downloads` : `${what} stays out of downloads`)} />
        <EyeOff size={12} className="text-gray-400" /> Include in downloaded fonts
      </label>
      <RecipeField project={project} gid={gid} apply={apply} />
      <CaretField project={project} gid={gid} apply={apply} />
      <UsedIn project={project} gid={gid} />
      <GlyphProblems project={project} gid={gid} apply={apply} checksOff={checksOff} />
    </div>
  );
};

/** How the glyph is built from others: = A + acute, = f & i. */
/** Ligature carets: where a text cursor stops inside a ligature (GDEF). */
const CaretField = ({ project, gid, apply }) => {
  const g = project.glyphs[gid];
  const own = (g.meta?.carets || []).join(', ');
  const fromFont = own ? null : readCarets(project.raw?.GDEF)?.get(gid);
  const looksLigature = /_|\.liga|^f_/.test(g.name) || g.unicodes.length === 0;
  const [v, setV] = useState(own || (fromFont || []).join(', '));
  const [was, setWas] = useState(own);
  if (was !== own) { setWas(own); setV(own); }
  if (!looksLigature && !own && !fromFont?.length) return null;
  const save = () => {
    const xs = v.split(/[\s,]+/).map(Number).filter(Number.isFinite).map(Math.round);
    if (xs.join(', ') === own) return;
    apply((p) => setMeta(p, [gid], { carets: xs.length ? xs : undefined }), xs.length ? `Set the ligature carets of ${g.name}` : `Removed the ligature carets of ${g.name}`);
  };
  return (
    <label className="block">
      <span className={labelCls}>Ligature carets (x positions)</span>
      <input value={v} onChange={(e) => setV(e.target.value)} onBlur={save} onKeyDown={(e) => { if (e.key === 'Enter') save(); }} placeholder={`For example ${Math.round(g.advance / 2)}`} aria-label="Ligature caret positions"
        className={cn(fieldCls, 'mt-0.5 py-1 text-sm')} title="Where the text cursor can stop inside this ligature, in font units from its left edge, separated by commas. Shown as dashed lines in Draw." />
    </label>
  );
};

const RecipeField = ({ project, gid, apply }) => {
  const g = project.glyphs[gid];
  const own = g.meta?.recipe || '';
  const suggested = own ? null : suggestRecipe(project, gid);
  const [v, setV] = useState(own);
  const [was, setWas] = useState(own);
  if (was !== own) { setWas(own); setV(own); }
  const text = v.trim() || suggested || '';
  const build = (linked) => {
    const r = buildFromRecipe(project, gid, text, { linked });
    if (r.error) { toast.error(r.error); return; }
    apply(() => r.project, `Built ${g.name} from ${text.replace(/^=\s*/, '')}`);
  };
  return (
    <div className="space-y-1">
      <label className="block">
        <span className={cn(labelCls, 'flex items-center gap-1')}><Hammer size={11} /> Recipe</span>
        <input value={v} onChange={(e) => setV(e.target.value)} placeholder={suggested || '= A + acute, = f & i'} aria-label="Recipe: how this glyph is built from others"
          onKeyDown={(e) => { if (e.key === 'Enter' && text) { e.preventDefault(); build(true); } }}
          className={cn(fieldCls, 'mt-0.5 py-1 text-sm')} title="Parts joined by + (a mark on the base, placed by anchors) or & (side by side). Add @x,y to move a part and ^width at the end." />
      </label>
      {text && (
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
          <button type="button" className="font-medium text-brand-700 dark:text-brand-300 hover:underline" onClick={() => build(true)} title="Use the parts as components: this glyph follows them when they change">Build, linked</button>
          <button type="button" className="text-gray-600 dark:text-gray-300 hover:underline" onClick={() => build(false)} title="Copy the parts' outlines in, to edit freely">Build as outlines</button>
          {v.trim() && v.trim() !== own && <button type="button" className="text-gray-600 dark:text-gray-300 hover:underline" onClick={() => apply((p) => setMeta(p, [gid], { recipe: v.trim() }), `Recipe for ${g.name}`)}>Save the recipe only</button>}
        </div>
      )}
    </div>
  );
};

/** Where this glyph is used, so a change here doesn't surprise. */
const UsedIn = ({ project, gid }) => {
  const d = dependentsOf(project, gid);
  const parts = [
    d.components.length && `${d.components.length} glyph${d.components.length === 1 ? '' : 's'} as a part (${d.components.slice(0, 4).map(i => project.glyphs[i].name).join(', ')}${d.components.length > 4 ? ', …' : ''})`,
    d.rules && `${d.rules} rule${d.rules === 1 ? '' : 's'}`,
    d.kerning && `${d.kerning} kerning pair${d.kerning === 1 ? '' : 's'}`,
    d.groups.length && `group${d.groups.length === 1 ? '' : 's'} ${d.groups.join(', ')}`,
    d.anchors.length && `mark group${d.anchors.length === 1 ? '' : 's'} ${d.anchors.join(', ')}`,
  ].filter(Boolean);
  if (!parts.length) return null;
  return <p className="text-[11px] text-gray-500 dark:text-gray-400"><span className="font-medium text-gray-600 dark:text-gray-300">Used in:</span> {parts.join(' · ')}</p>;
};

/** Outline problems in this glyph, each kind with its fix. */
const GlyphProblems = ({ project, gid, apply, checksOff }) => {
  const g = project.glyphs[gid];
  const problems = glyphOutlineProblems(g, checksOff);
  if (!problems.length) return null;
  const kinds = OUTLINE_CHECKS.filter(c => problems.some(x => x.kind === c.id));
  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-300"><TriangleAlert size={11} /> In this outline</div>
      <ul className="space-y-1">
        {kinds.map((c) => {
          const n = problems.filter(x => x.kind === c.id).length;
          return (
            <li key={c.id} className="flex items-center gap-2 text-xs text-gray-700 dark:text-gray-300" title={c.detail}>
              <span className="min-w-0 flex-1">{c.label}{n > 1 ? ` (${n})` : ''}</span>
              {c.fix && <button type="button" className="shrink-0 font-medium text-brand-700 dark:text-brand-300 hover:underline" onClick={() => apply((p) => fixOutlineIn(p, [gid], c.id), `${c.fix} in ${g.name}`)}>{c.fix}</button>}
            </li>
          );
        })}
      </ul>
    </div>
  );
};

export default GlyphProps;
