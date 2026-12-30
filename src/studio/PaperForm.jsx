// The form of a font on paper (T29): print it, write on it, photograph it, and the letters stand in their places. The other half
// of "A page of cells". The photo stays on the device.

import React, { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import toast from 'react-hot-toast';
import { Camera, Download, Printer } from 'lucide-react';
import { cn, plural } from '../utils/utils';
import { Button } from '../components/UIComponents';
import { useT } from '../fontlab/i18n';
import { verticalFrame } from '../fontlab/labUtils';
import { familyName, hasInk } from '../fontlab/engine/project';
import { setSource, sourceOf } from '../fontlab/engine/source';
import { PER_PAGE, cellFrame, formPages, newForm } from '../fontlab/engine/sheetForm';
import { cellPicture, cellPlace, findForm, greyOf } from '../fontlab/engine/formRead';
import { runTrace } from '../fontlab/traceClient';
import { mainScriptOf, scriptOf } from '../fontlab/engine/scripts';
import { putGlyph } from '../fontlab/engine/edits';
import { Card } from './pageBits';
import { drawGroups } from './drawingOrder';
import { ghostSource, paleText } from './ghost';
import { bringModel, faceCss, modelInfo } from '../fontlab/models';
import { typeScript } from '../fontlab/engine/fontTypes';
import { pixelsOf } from './imageLayer';
import { PDF_ACCEPT, isPdf, pdfPicture } from './pdfFile';
import { ruleLines } from './practice';
import { putTake, putTraced } from './tracedGlyph';
import SheetWall from './SheetWall';
import { staying } from './scriptTools';

const finger = 'max-md:min-h-10 [@media(pointer:coarse)]:min-h-10';
/** The characters a form can hold: letters in the order they are drawn in, those that are still empty first. Marks that stand on a letter have no width to write in. */
const forPaper = (p) => { const all = drawGroups(p, 400).flatMap(q => q.glyphs).filter(x => !/\p{Mn}/u.test(x.ch) && !p.glyphs[x.gid].components?.length); return { empty: all.filter(x => !x.drawn).map(x => x.ch), all: all.map(x => x.ch) }; };
const htmlOf = (pages, title, css = '') => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title.replace(/[&<>]/g, '')}</title><style>${css}@page{size:A4;margin:0}body{margin:0}svg{display:block;width:210mm;height:296.9mm;page-break-after:always}</style></head><body>${pages.join('')}</body></html>`;

const PaperForm = ({ project, apply, onOpen }) => {
  const t = useT(); const have = useMemo(() => forPaper(project), [project]); const [all, setAll] = useState(false); const main = mainScriptOf(project); const chars = useMemo(() => { const l = all || !have.empty.length ? have.all : have.empty; return [...new Set(l)].sort((a, b) => (scriptOf(b.codePointAt(0)) === main) - (scriptOf(a.codePointAt(0)) === main)).slice(0, PER_PAGE * 12); }, [have, all, main]);
  const file = useRef(null); const cam = useRef(null); const [busy, setBusy] = useState(null); const [wall, setWall] = useState(null); const pages = Math.ceil(chars.length / PER_PAGE); const known = sourceOf(project).settings?.forms || {};
  const make = async () => {
    // the pale letters are set in the models: their fonts go along in the page, which is printed or kept by itself
    const by = new Map(); chars.forEach((c) => { const src = ghostSource(project, typeScript(scriptOf(c.codePointAt(0)))); if (src.kind === 'model') by.set(src.key, (by.get(src.key) || '') + c); }); await Promise.all([...by].map(([k, s]) => bringModel(k, s))); const css = (await Promise.all([...by].map(([k, s]) => faceCss(k, s)))).join(''); const credit = [...by.keys()].map(k => modelInfo(k)?.family).filter(Boolean).join(', ');
    const f = verticalFrame(project); const form = newForm(chars, f, known); const L = ruleLines(project); const lines = [{ y: 0, strong: true }, { y: L.body }, { y: L.top }, { y: L.bottom }];
    if (!known[form.id]) apply(p => setSource(p, { settings: { ...(sourceOf(p).settings || {}), forms: { ...(sourceOf(p).settings?.forms || {}), [form.id]: form } } }), 'Made a form', { record: false }); // (the photo is read by what is kept here)
    return htmlOf(formPages(form, { lines, pale: (ch) => { const q = paleText(project, ch); return q?.state !== 'ready' ? null : { font: q.family, size: q.size, rtl: q.rtl }; }, title: `${familyName(project)}: write your letters`, foot: credit && `Pale letters: ${credit} (open fonts, OFL)` }), `${familyName(project)} form`, css);
  };
  const save = async () => { const html = await make(); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([html], { type: 'text/html' })); a.download = `${familyName(project).replace(/[^\p{L}\p{M}\p{N}]+/gu, '-').toLowerCase()}-form.html`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000); };
  const print = async () => { const html = await make(); const f = document.createElement('iframe'); f.style.cssText = 'position:fixed;width:0;height:0;border:0;right:0;bottom:0'; f.title = 'Form to print'; const url = URL.createObjectURL(new Blob([html], { type: 'text/html' })); f.onload = async () => { try { await f.contentDocument?.fonts?.ready; } catch { /* printed as it is */ } try { f.contentWindow.focus(); f.contentWindow.print(); } catch { toast.error(t('This browser does not print from here. Save the form and print the file.')); } setTimeout(() => { f.remove(); URL.revokeObjectURL(url); }, 60000); }; f.src = url; document.body.appendChild(f); };
  const read = async (files) => {
    const got = new Map(); const missed = []; setBusy(t('Looking for the corner marks…')); await new Promise((ok) => { setTimeout(ok, 30); });
    try {
      for (const given of files) {
        const f = isPdf(given) ? await pdfPicture(given) : given; const im = await pixelsOf(f, 3200); const pic = { grey: greyOf(im), width: im.width, height: im.height }; const found = findForm(pic); const form = found && known[found.form];
        if (!found) { missed.push(t('{n}: the four corner marks and the row of squares were not found. Photograph the whole page, flat and in even light.', { n: given.name || t('The photo') })); continue; } if (!form) { missed.push(t('{n}: this form was made in another project. Open that one to read it.', { n: given.name || t('The photo') })); continue; }
        const frame = cellFrame(form); const here = form.chars.slice(found.page * PER_PAGE, (found.page + 1) * PER_PAGE);
        for (let i = 0; i < here.length; i++) { setBusy(t('Reading {a} of {b}', { a: i + 1, b: here.length })); const c = cellPicture(pic, found.at, i); if (!c.inked) continue; const { mask } = await runTrace('mask', { grey: c.grey.slice(), width: c.width, height: c.height, level: c.level, weight: 0, despeckle: true }, { stay: true }); const { contours } = await runTrace('outline', { mask, grey: c.grey, width: c.width, height: c.height, level: c.level, place: cellPlace(c, frame), smooth: 1 }, { stay: true }); if (contours?.length) got.set(here[i], contours); }
      }
      missed.forEach((m, i) => toast.error(m, { id: `form-${i}`, duration: 9000 })); if (!got.size) { if (!missed.length) toast(t('No cell has writing in it.')); return; }
      const put = (p0) => [...got].reduce((p, [ch, contours]) => { const cp = ch.codePointAt(0); let q = p; let gid = q.glyphs.findIndex(g => !g.removed && g.unicodes?.includes(cp)); const added = gid < 0; if (added) ({ project: q, gid } = putGlyph(q, { unicodes: [cp] })); return putTake(q, gid, (x, i) => putTraced(x, i, contours, { cp, added }), hasInk(q, q.glyphs[gid]) ? 'new' : 'replace', { name: 'From the sheet' }).project; }, p0);
      const after = put(project); const at = new Map([...got.keys()].map(ch => [after.glyphs.findIndex(g => !g.removed && g.unicodes?.includes(ch.codePointAt(0))), ch])); const read = staying(project, after, [...at.keys()]).map(i => at.get(i));
      apply(put, `Read ${plural(got.size, 'letter')} from a form`); if (!read.length) return; // (every one has a locked layer and stayed as it was: `apply` said so)
      toast.success(`${plural(read.length, 'letter')} read from the paper.`); setWall(read);
    } catch (err) { console.error(err); toast.error(err?.message || t('Could not read the picture.')); } finally { setBusy(null); }
  };
  const wallGids = (wall || []).map(ch => project.glyphs.findIndex(g => !g.removed && g.unicodes?.includes(ch.codePointAt(0)))).filter(i => i > 0);
  const pick = (e) => { const l = [...(e.target.files || [])]; e.target.value = ''; if (l.length) read(l); };
  return (
    <Card title={t('On paper')} text={t('Print the form, write on it with a dark pen, and photograph it with the phone. The marks in its corners say where the page lies, so a photo taken at an angle is read as well, and every letter stands on its lines at once.')}>
      <div className="space-y-3" data-paper-form>
        {have.empty.length > 0 && have.empty.length < have.all.length && <label className="flex items-center gap-2 text-xs text-gray-700 dark:text-gray-200 [@media(pointer:coarse)]:min-h-10"><input type="checkbox" checked={all} onChange={e => setAll(e.target.checked)} className="accent-brand-600" />{t('Also the letters that are drawn already')}</label>}
        <div className="flex flex-wrap items-center gap-2"><Button size="sm" onClick={print} disabled={!chars.length || !!busy} className={finger}><Printer size={14} /> {t('Print')}</Button><Button size="sm" variant="outline" onClick={save} disabled={!chars.length || !!busy} className={finger}><Download size={14} /> {t('Save as a file')}</Button><span className="text-xs text-gray-600 dark:text-gray-300">{`${plural(chars.length, 'letter')} on ${plural(pages, 'page')}`}</span></div>
        <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-gray-100 dark:border-gray-800"><Button size="sm" onClick={() => file.current?.click()} disabled={!!busy} className={finger}>{busy || t('Read the written pages')}</Button><Button size="sm" variant="outline" onClick={() => cam.current?.click()} disabled={!!busy} className={cn(finger, 'hidden [@media(pointer:coarse)]:inline-flex')}><Camera size={14} /> {t('Take a photo')}</Button><span className="text-xs text-gray-600 dark:text-gray-300">{t('A letter that is drawn already is kept as a version.')}</span></div>
        <input ref={file} type="file" accept={`image/*,${PDF_ACCEPT}`} multiple className="hidden" onChange={pick} /><input ref={cam} type="file" accept="image/*" capture="environment" className="hidden" onChange={pick} />
      </div>
      {wall && wallGids.length > 0 && createPortal(<SheetWall project={project} apply={apply} gids={wallGids} onOpen={onOpen} onClose={() => setWall(null)} />, document.body) /* (over the whole page: inside the card it stood a line lower) */}
    </Card>
  );
};

export default PaperForm;
