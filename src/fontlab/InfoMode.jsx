import React, { useState } from 'react';
import { Button } from '../components/UIComponents';
import { cn } from '../utils/utils';
import { setNames, setOS2, setHead, setPost } from './engine/edits';
import { getName } from './engine/tables/name';
import { FS } from './engine/tables/os2';
import { familyName, styleName } from './engine/project';
import { fieldCls, labelCls, panelCls, checkRow, checkCls } from './labUtils';

const NAME_FIELDS = [
  [5, 'Version text'], [0, 'Copyright'], [7, 'Trademark'], [8, 'Maker (foundry)'], [9, 'Designer'],
  [11, 'Maker’s website'], [12, 'Designer’s website'], [13, 'Licence'], [14, 'Licence URL'], [10, 'Description'],
];
const WEIGHTS = [[100, 'Thin'], [200, 'ExtraLight'], [300, 'Light'], [400, 'Regular'], [500, 'Medium'], [600, 'SemiBold'], [700, 'Bold'], [800, 'ExtraBold'], [900, 'Black']];
const WIDTHS = ['', 'UltraCondensed', 'ExtraCondensed', 'Condensed', 'SemiCondensed', 'Normal', 'SemiExpanded', 'Expanded', 'ExtraExpanded', 'UltraExpanded'];
const EMBEDDING = [[0, 'Installable: no restrictions'], [8, 'Editable: may be embedded and edited'], [4, 'Preview & print only'], [2, 'Restricted: may not be embedded']];
const psSafe = (s) => s.replace(/[^\x21-\x7E]|[[\](){}<>/%\s]/g, '').slice(0, 63);
const RIBBI = ['Regular', 'Italic', 'Bold', 'Bold Italic'];

// Keyed by its value by the caller, so a change from elsewhere (undo) shows at once
const FieldInner = ({ label, value, onCommit, multiline = false, type = 'text' }) => {
  const [v, setV] = useState(value ?? '');
  const Tag = multiline ? 'textarea' : 'input';
  return (
    <label className="block min-w-0"><span className={labelCls}>{label}</span>
      <Tag type={multiline ? undefined : type} rows={multiline ? 3 : undefined} value={v} onChange={(e) => setV(e.target.value)} onBlur={() => { if (String(v) !== String(value ?? '')) onCommit(v); }} onKeyDown={(e) => { if (e.key === 'Enter' && !multiline) e.currentTarget.blur(); }} className={cn(fieldCls, 'mt-0.5', multiline && 'resize-y')} />
    </label>
  );
};

const Field = (props) => <FieldInner key={String(props.value ?? '')} {...props} />;

/** Names, style and licence fields. */
const InfoMode = ({ project, apply }) => <InfoForm key={`${familyName(project)}|${styleName(project)}`} project={project} apply={apply} />;

const InfoForm = ({ project, apply }) => {
  const [fam, setFam] = useState(familyName(project));
  const [sty, setSty] = useState(styleName(project));
  const n = (id) => getName(project.names, id);
  const renameAll = () => apply((p) => {
    const ribbi = RIBBI.includes(sty);
    const italic = /italic|oblique/i.test(sty);
    // older apps see four styles per family: the rest get their own family name, keeping Italic
    const legacyFamily = ribbi ? fam : `${fam} ${sty.replace(/\s*(italic|oblique)\s*/i, ' ').trim()}`;
    const legacyStyle = ribbi ? sty : italic ? 'Italic' : 'Regular';
    const bold = /bold/i.test(sty) && !/semi|demi|extra|ultra/i.test(sty);
    let q = setNames(p, {
      1: legacyFamily, 2: legacyStyle, 4: sty === 'Regular' ? fam : `${fam} ${sty}`, 6: psSafe(`${fam}-${sty}`),
      3: `${(p.head.fontRevision || 1).toFixed(3)};${psSafe(p.os2.achVendID || 'NONE')};${psSafe(`${fam}-${sty}`)}`,
      16: ribbi ? '' : fam, 17: ribbi ? '' : sty,
    });
    let sel = q.os2.fsSelection & ~(FS.BOLD | FS.ITALIC | FS.REGULAR);
    if (bold) sel |= FS.BOLD; if (italic) sel |= FS.ITALIC; if (!bold && !italic) sel |= FS.REGULAR;
    q = setOS2(q, { fsSelection: sel });
    q = setHead(q, { macStyle: (bold ? 1 : 0) | (italic ? 2 : 0) });
    return q;
  }, `Renamed the font to ${fam} ${sty}`);

  return (
    <div className="space-y-4">
      <div className={cn(panelCls, 'p-4 space-y-3')}>
        <h3 className="text-sm font-semibold text-gray-900 dark:text-white">Name</h3>
        <div className="grid sm:grid-cols-[1fr_1fr_auto] gap-2 items-end">
          <label className="block"><span className={labelCls}>Family</span><input value={fam} onChange={(e) => setFam(e.target.value)} className={cn(fieldCls, 'mt-0.5')} /></label>
          <label className="block"><span className={labelCls}>Style</span><input value={sty} onChange={(e) => setSty(e.target.value)} className={cn(fieldCls, 'mt-0.5')} /></label>
          <Button size="sm" onClick={renameAll} disabled={!fam.trim() || !sty.trim() || (fam === familyName(project) && sty === styleName(project))}>Rename</Button>
        </div>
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
          <Field label="Vendor ID (4 letters)" value={project.os2.achVendID?.trim()} onCommit={(v) => apply((p) => setOS2(p, { achVendID: (v || 'NONE').slice(0, 4).padEnd(4, ' ') }), 'Changed the vendor ID')} />
          <label className="block"><span className={labelCls}>Embedding</span>
            <select value={project.os2.fsType & 0xE} onChange={(e) => apply((p) => setOS2(p, { fsType: (p.os2.fsType & ~0xE) | Number(e.target.value) }), 'Changed the embedding permission')} className={cn(fieldCls, 'mt-0.5')}>
              {EMBEDDING.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
        </div>
        <p className="text-[11px] text-gray-500 dark:text-gray-400">Embedding says what the licence allows apps and PDFs to do with the font. Change it only if the font’s licence lets you.</p>
      </div>

      <div className={cn(panelCls, 'p-4 space-y-2')}>
        <h3 className="text-sm font-semibold text-gray-900 dark:text-white">Credits and licence</h3>
        <div className="grid sm:grid-cols-2 gap-2">
          {NAME_FIELDS.map(([id, label]) => <Field key={id} label={label} value={n(id)} multiline={id === 0 || id === 13 || id === 10} onCommit={(v) => apply((p) => setNames(p, { [id]: v }), `Changed the ${label.toLowerCase()}`)} />)}
        </div>
      </div>
    </div>
  );
};

export default InfoMode;
