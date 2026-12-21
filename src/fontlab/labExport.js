// Building the font file a project downloads as.

import { compileProject, openProject, familyName, styleName } from './engine/project';
import { nameInstance } from './engine/variable';
import { getName } from './engine/tables/name';
import { sanitizeFileName } from '../utils/utils';
import { clearGlyphs, decompose } from './engine/edits';

/** Glyphs marked "not in downloads" are left out; glyphs built from them get their outlines instead. */
export const withoutHidden = (project) => {
  const hidden = new Set(project.glyphs.map((g, i) => (g.meta?.noExport && i > 0 && !g.removed ? i : -1)).filter(i => i > 0));
  if (!hidden.size) return project;
  let p = project;
  p.glyphs.forEach((g, i) => { if (!hidden.has(i) && g.components?.some(c => hidden.has(c.glyph))) p = decompose(p, i); });
  return clearGlyphs(p, [...hidden]);
};

/**
 * The font file for a project, in a format. `hinting`: 'keep' the font's own, 'auto' for simple
 * hinting made here (static fonts), or 'none'. `dropHinting` is the older way to say 'none'.
 */
export const buildFontFile = async (project, { format = 'ttf', dropHinting = false, hinting = dropHinting ? 'none' : 'keep', compact = false } = {}) => {
  let source = withoutHidden(project);
  if (source !== project) compact = true;
  if (hinting === 'auto') { const { autohint } = await import('./engine/autohint'); source = autohint(project).project; }
  dropHinting = hinting === 'none';
  let buffer = compileProject(source, { dropHinting });
  if (compact && source.glyphs.some(g => g.removed)) {
    const { subsetFont } = await import('../utils/hb');
    const unicodes = new Set(source.glyphs.flatMap(g => g.unicodes));
    buffer = await subsetFont(buffer, { unicodes, glyphIds: [0], dropHinting });
  }
  if (format === 'woff') { const { sfntToWoff } = await import('../utils/utils'); buffer = await sfntToWoff(buffer); }
  if (format === 'woff2') { const { sfntToWoff2 } = await import('../utils/woff2'); buffer = await sfntToWoff2(buffer); }
  return buffer;
};

export const defaultFileStem = (project) => sanitizeFileName(getName(project.names, 6) || `${familyName(project)}-${styleName(project)}`).replace(/\s+/g, '-') || 'font';


/**
 * One static font from a variable font: HarfBuzz pins the axes, then the names, weight and width
 * classes and style flags are set for the new style.
 * @returns {Promise<{ buffer: ArrayBuffer, fileName: string, name: string }>}
 */
export const makeStaticFont = async (variableBuffer, { location, name, family }, { format = 'ttf' } = {}) => {
  const { subsetFont } = await import('../utils/hb');
  const pinned = await subsetFont(variableBuffer, { all: true, pin: location });
  const project = nameInstance(await openProject(pinned), family, name, location);
  const buffer = await buildFontFile(project, { format });
  return { buffer, fileName: `${defaultFileStem(project)}.${format}`, name: `${family} ${name}`.replace(/ Regular$/, '') };
};

/** A variable font with some axes narrowed (ranges) or fixed (pin); the rest stay as they are. */
export const limitAxes = async (variableBuffer, { ranges = {}, pin = {} }) => {
  const { subsetFont } = await import('../utils/hb');
  return subsetFont(variableBuffer, { all: true, ranges, pin });
};

/** Several files in one ZIP. */
export const zipFiles = async (files) => {
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  files.forEach(f => zip.file(f.fileName, f.buffer));
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
};

/**
 * The project as a UFO (the source format of Glyphs, FontForge, FontLab, RoboFont and fontmake),
 * in a ZIP holding the .ufo folder.
 * @returns {Promise<{ blob: Blob, fileName: string, notes: string[] }>}
 */
export const buildUfoZip = async (project) => {
  const [{ default: JSZip }, { projectToUfo }] = await Promise.all([import('jszip'), import('./engine/ufo')]);
  const { folder, files, notes } = projectToUfo(project);
  const zip = new JSZip();
  files.forEach(f => zip.file(f.path, f.data));
  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  return { blob, fileName: `${folder.replace(/\.ufo$/, '')}.ufo.zip`, notes };
};

/**
 * A project from a UFO: a ZIP holding the .ufo folder, or the folder's files (picked as a folder).
 * @param {File[]} picked
 * @returns {Promise<{ project, notes: string[], name: string }>}
 */
export const readUfo = async (picked, { createFont, opentype, parseCff }) => {
  const { ufoToProject } = await import('./engine/ufo');
  const files = new Map();
  const zips = picked.filter(f => /\.(zip|ufoz)$/i.test(f.name));
  if (zips.length) {
    const { default: JSZip } = await import('jszip');
    const zip = await JSZip.loadAsync(await zips[0].arrayBuffer());
    await Promise.all(Object.values(zip.files).filter(f => !f.dir && !f.name.startsWith('__MACOSX/')).map(async f => files.set(f.name, await f.async('uint8array'))));
  } else {
    await Promise.all(picked.map(async f => files.set(f.webkitRelativePath || f.name, new Uint8Array(await f.arrayBuffer()))));
  }
  const { project, notes } = await ufoToProject(files, { createFont, opentype, parseCff });
  return { project, notes, name: `${familyName(project)} ${styleName(project)}`.replace(/ Regular$/, '') };
};
