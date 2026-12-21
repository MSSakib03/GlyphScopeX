import React, { useState } from 'react';
import { Layers3 } from 'lucide-react';
import { Button } from '../components/UIComponents';
import { cn } from '../utils/utils';
import { setNames, setOS2, setHead, setPost, renameFamily } from './engine/edits';
import { getName } from './engine/tables/name';
import { FS } from './engine/tables/os2';
import { familyName, styleName } from './engine/project';
import { fieldCls, labelCls, panelCls, checkRow, checkCls } from './labUtils';
import { mastersOf } from './engine/masters';
import { sourceOf, setSource } from './engine/source';

const NAME_FIELDS = [
  [5, 'Version text'], [0, 'Copyright'], [7, 'Trademark'], [8, 'Maker (foundry)'], [9, 'Designer'],
  [11, 'Maker’s website'], [12, 'Designer’s website'], [13, 'Licence'], [14, 'Licence URL'], [10, 'Description'],
];
const WEIGHTS = [[100, 'Thin'], [200, 'ExtraLight'], [300, 'Light'], [400, 'Regular'], [500, 'Medium'], [600, 'SemiBold'], [700, 'Bold'], [800, 'ExtraBold'], [900, 'Black']];
const WIDTHS = ['', 'UltraCondensed', 'ExtraCondensed', 'Condensed', 'SemiCondensed', 'Normal', 'SemiExpanded', 'Expanded', 'ExtraExpanded', 'UltraExpanded'];
const EMBEDDING = [[0, 'Installable: no restrictions'], [8, 'Editable: may be embedded and edited'], [4, 'Preview & print only'], [2, 'Restricted: may not be embedded']];
const RIBBI = ['Regular', 'Italic', 'Bold', 'Bold Italic'];
const PANOSE = ['Family kind', 'Serif style', 'Weight', 'Proportion', 'Contrast', 'Stroke variation', 'Arm style', 'Letterform', 'Midline', 'x-height'];

// Keyed by its value by the caller, so a change from elsewhere (undo) shows at once
const FieldInner = ({ label, value, onCommit, multiline = false, type = 'text', maxLength }) => {
  const [v, setV] = useState(value ?? '');
  const Tag = multiline ? 'textarea' : 'input';
  return (
    <label className="block min-w-0"><span className={labelCls}>{label}</span>
      <Tag type={multiline ? undefined : type} rows={multiline ? 3 : undefined} maxLength={maxLength} value={v} onChange={(e) => setV(e.target.value)} onBlur={() => { if (String(v) !== String(value ?? '')) onCommit(v); }} onKeyDown={(e) => { if (e.key === 'Enter' && !multiline) e.currentTarget.blur(); }} className={cn(fieldCls, 'mt-0.5', multiline && 'resize-y')} />
    </label>
  );
};

const Field = (props) => <FieldInner key={String(props.value ?? '')} {...props} />;

// Common open licences: the text apps show as the licence (name 13) and its address (name 14)
const LICENCES = [
  { id: 'ofl', label: 'SIL Open Font License 1.1', text: 'This Font Software is licensed under the SIL Open Font License, Version 1.1. This license is available with a FAQ at: https://openfontlicense.org', url: 'https://openfontlicense.org' },
  { id: 'apache', label: 'Apache License 2.0', text: 'Licensed under the Apache License, Version 2.0 (the "License"); you may not use this file except in compliance with the License. You may obtain a copy of the License at http://www.apache.org/licenses/LICENSE-2.0', url: 'http://www.apache.org/licenses/LICENSE-2.0' },
  { id: 'cc-by', label: 'Creative Commons Attribution 4.0', text: 'This font is licensed under the Creative Commons Attribution 4.0 International License.', url: 'https://creativecommons.org/licenses/by/4.0/' },
  { id: 'ubuntu', label: 'Ubuntu Font Licence 1.0', text: 'This Font Software is licensed under the Ubuntu Font Licence, Version 1.0.', url: 'https://ubuntu.com/legal/font-licence' },
];

/** Names, style and licence fields. */
const InfoMode = ({ project, apply, onMasters }) => <InfoForm key={`${familyName(project)}|${styleName(project)}`} project={project} apply={apply} onMasters={onMasters} />;

const InfoForm = ({ project, apply, onMasters }) => {
  const design = sourceOf(project);
  const masters = mastersOf(project);
  const [fam, setFam] = useState(familyName(project));
  const [sty, setSty] = useState(styleName(project));
  const n = (id) => getName(project.names, id);
  const renameAll = () => apply((p) => renameFamily(p, fam, sty), `Renamed the font to ${fam} ${sty}`);
  const pending = fam !== familyName(project) || sty !== styleName(project);

  return (
    <div className="space-y-4">
      {onMasters && (
        <div className={cn(panelCls, 'p-4 flex flex-wrap items-center gap-3')}>
          <Layers3 size={16} className="text-brand-600 dark:text-brand-400" />
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-semibold text-gray-900 dark:text-white">Masters</h3>
            <p className="text-xs text-gray-500 dark:text-gray-400">{masters.masters.length ? `${masters.all.map(m => m.name).join(', ')}, on ${masters.axes.map(a => a.name).join(' and ')}.` : 'One style. Add a Bold or Light master here to draw both in this project and build a variable font.'}</p>
          </div>
          <Button size="sm" variant="outline" onClick={onMasters}>{masters.masters.length ? 'Masters' : 'Add a master'}</Button>
        </div>
      )}
      <div className={cn(panelCls, 'p-4 space-y-3')}>
        <h3 className="text-sm font-semibold text-gray-900 dark:text-white">Name</h3>
        <div className="grid sm:grid-cols-[1fr_1fr_auto] gap-2 items-end">
          <label className="block"><span className={labelCls}>Family</span><input value={fam} onChange={(e) => setFam(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && pending && fam.trim() && sty.trim()) renameAll(); }} className={cn(fieldCls, 'mt-0.5')} /></label>
          <label className="block"><span className={labelCls}>Style</span><input value={sty} onChange={(e) => setSty(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && pending && fam.trim() && sty.trim()) renameAll(); }} className={cn(fieldCls, 'mt-0.5')} /></label>
          <Button size="sm" onClick={renameAll} disabled={!fam.trim() || !sty.trim() || !pending}>Rename</Button>
        </div>
        {pending && <p className="text-[11px] font-medium text-amber-700 dark:text-amber-300">Not changed yet: press Rename (or Enter) to give the font this name.</p>}
        <p className="text-[11px] text-gray-500 dark:text-gray-400">Sets every name apps use (family, style, full name, PostScript name, and the style bits) so they agree. Rename an edited copy so it can be installed next to the original.</p>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[11px]">
          {[[4, 'Full name'], [6, 'PostScript name'], [3, 'Unique ID'], [1, 'Family (old apps)'], [2, 'Style (old apps)']].map(([id, label]) => (
            <React.Fragment key={id}><dt className="text-gray-500 dark:text-gray-400">{label}</dt><dd className="text-gray-800 dark:text-gray-200 truncate">{n(id) || '–'}</dd></React.Fragment>
          ))}
        </dl>
      </div>

      <div className={cn(panelCls, 'p-4 space-y-3')}>
        <h3 className="text-sm font-semibold text-gray-900 dark:text-white">Style</h3>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <label className="block"><span className={labelCls}>Weight</span>
            <select value={project.os2.usWeightClass} onChange={(e) => apply((p) => setOS2(p, { usWeightClass: Number(e.target.value) }), 'Changed the weight')} className={cn(fieldCls, 'mt-0.5')}>
              {!WEIGHTS.some(([w]) => w === project.os2.usWeightClass) && <option value={project.os2.usWeightClass}>{project.os2.usWeightClass}</option>}
              {WEIGHTS.map(([w, l]) => <option key={w} value={w}>{w} {l}</option>)}
            </select>
          </label>
          <label className="block"><span className={labelCls}>Width</span>
            <select value={project.os2.usWidthClass} onChange={(e) => apply((p) => setOS2(p, { usWidthClass: Number(e.target.value) }), 'Changed the width class')} className={cn(fieldCls, 'mt-0.5')}>
              {WIDTHS.map((l, i) => (i ? <option key={i} value={i}>{i} {l}</option> : null))}
            </select>
          </label>
          <Field label="Version number" type="number" value={(project.head.fontRevision || 1).toFixed(3)} onCommit={(v) => { const x = Number(v); if (Number.isFinite(x) && x >= 0) apply((p) => setHead(p, { fontRevision: Math.round(x * 1000) / 1000 }), 'Changed the version'); }} />
          <Field label="Italic angle" type="number" value={project.post.italicAngle || 0} onCommit={(v) => { const x = Number(v); if (Number.isFinite(x)) apply((p) => setPost(p, { italicAngle: x }), 'Changed the italic angle'); }} />
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {[[FS.ITALIC, 'Italic'], [FS.BOLD, 'Bold'], [FS.OBLIQUE, 'Oblique']].map(([bit, label]) => (
            <label key={label} className={checkRow}><input type="checkbox" className={checkCls} checked={!!(project.os2.fsSelection & bit)} onChange={(e) => apply((p) => { let sel = e.target.checked ? p.os2.fsSelection | bit : p.os2.fsSelection & ~bit; sel = (sel & (FS.BOLD | FS.ITALIC)) ? sel & ~FS.REGULAR : sel | FS.REGULAR; return setHead(setOS2(p, { fsSelection: sel }), { macStyle: (sel & FS.BOLD ? 1 : 0) | (sel & FS.ITALIC ? 2 : 0) }); }, `Turned ${e.target.checked ? 'on' : 'off'} ${label}`)} /> {label}</label>
          ))}
        </div>
        <div className="grid sm:grid-cols-2 gap-2">
          <Field label="Vendor ID (4 letters)" maxLength={4} value={project.os2.achVendID?.trim()} onCommit={(v) => apply((p) => setOS2(p, { achVendID: (v || 'NONE').slice(0, 4).padEnd(4, ' ') }), 'Changed the vendor ID')} />
          <label className="block"><span className={labelCls}>Embedding</span>
            <select value={project.os2.fsType & 0xE} onChange={(e) => apply((p) => setOS2(p, { fsType: (p.os2.fsType & ~0xE) | Number(e.target.value) }), 'Changed the embedding permission')} className={cn(fieldCls, 'mt-0.5')}>
              {EMBEDDING.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
        </div>
        <p className="text-[11px] text-gray-500 dark:text-gray-400">Embedding says what the licence allows apps and PDFs to do with the font. Change it only if the font’s licence lets you.</p>
      </div>

      <div className={cn(panelCls, 'p-4 space-y-2')}>
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-sm font-semibold text-gray-900 dark:text-white flex-1">Credits and licence</h3>
          <select aria-label="Fill in a licence" value="" onChange={(e) => { const l = LICENCES.find(x => x.id === e.target.value); if (l) apply((p) => setNames(p, { 13: l.text, 14: l.url }), `Licence: ${l.label}`); }} className={cn(fieldCls, 'w-auto py-1 text-xs')}>
            <option value="">Fill in a licence…</option>
            {LICENCES.map(l => <option key={l.id} value={l.id}>{l.label}</option>)}
          </select>
        </div>
        <div className="grid sm:grid-cols-2 gap-2">
          {NAME_FIELDS.map(([id, label]) => <Field key={id} label={label} value={n(id)} multiline={id === 0 || id === 13 || id === 10} onCommit={(v) => apply((p) => setNames(p, { [id]: v }), `Changed the ${label.toLowerCase()}`)} />)}
        </div>
      </div>

      <div className={cn(panelCls, 'p-4 space-y-3')}>
        <h3 className="text-sm font-semibold text-gray-900 dark:text-white">Notes and FONTLOG</h3>
        <div className="grid sm:grid-cols-2 gap-2">
          <Field label="Project note (start with !!! to show it each time the project opens)" value={design.notes || ''} multiline onCommit={(v) => apply((p) => setSource(p, { notes: v }), 'Changed the project note')} />
          <Field label="FONTLOG: the font's history, goes into UFO downloads" value={design.fontlog || ''} multiline onCommit={(v) => apply((p) => setSource(p, { fontlog: v }), 'Changed the FONTLOG')} />
        </div>
        <LibEditor lib={design.lib || {}} onSet={(lib) => apply((p) => setSource(p, { lib }), 'Changed the custom data')} />
      </div>

      <div className={cn(panelCls, 'p-4 space-y-2')}>
        <h3 className="text-sm font-semibold text-gray-900 dark:text-white">PANOSE</h3>
        <p className="text-[11px] text-gray-500 dark:text-gray-400">Ten numbers that describe the look of the font, used by some apps to suggest a similar font when this one is missing. 0 means any; for Latin text faces the first number is 2.</p>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          {PANOSE.map((label, i) => (
            <Field key={`${i}-${project.os2.panose?.[i] ?? 0}`} label={label} type="number" value={project.os2.panose?.[i] ?? 0} onCommit={(v) => apply((p) => { const pan = [...(p.os2.panose || new Array(10).fill(0))]; pan[i] = Math.max(0, Math.min(255, Math.round(Number(v) || 0))); return setOS2(p, { panose: pan }); }, `Changed PANOSE ${label.toLowerCase()}`)} />
          ))}
        </div>
      </div>
    </div>
  );
};

/** Free key and value pairs kept with the project and written to the UFO lib. */
const LibEditor = ({ lib, onSet }) => {
  const [k, setK] = useState(''); const [v, setV] = useState('');
  const keys = Object.keys(lib);
  return (
    <div className="space-y-1.5">
      <span className={labelCls}>Custom data (key and value, kept in UFO lib)</span>
      {keys.map(key => (
        <div key={key} className="flex items-center gap-2 text-xs">
          <code className="text-gray-700 dark:text-gray-200">{key}</code><span className="min-w-0 flex-1 truncate text-gray-500 dark:text-gray-400">{String(lib[key])}</span>
          <button type="button" className="text-gray-400 hover:text-gray-700 dark:hover:text-gray-200" aria-label={`Remove ${key}`} onClick={() => { const n = { ...lib }; delete n[key]; onSet(n); }}>×</button>
        </div>
      ))}
      <div className="flex items-center gap-2">
        <input value={k} onChange={(e) => setK(e.target.value)} placeholder="com.example.key" aria-label="Key" className={cn(fieldCls, 'w-48 py-1 text-xs')} />
        <input value={v} onChange={(e) => setV(e.target.value)} placeholder="value" aria-label="Value" className={cn(fieldCls, 'py-1 text-xs')} />
        <Button size="xs" variant="outline" disabled={!k.trim()} onClick={() => { onSet({ ...lib, [k.trim()]: v }); setK(''); setV(''); }}>Add</Button>
      </div>
    </div>
  );
};

export default InfoMode;
