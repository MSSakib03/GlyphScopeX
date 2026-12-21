// Building the font file a project downloads as.

import { compileProject, openProject, familyName, styleName } from './engine/project';
import { nameInstance } from './engine/variable';
import { getName } from './engine/tables/name';
import { sanitizeFileName } from '../utils/utils';

/**
 * The font file for a project, in a format. `hinting`: 'keep' the font's own, 'auto' for simple
 * hinting made here (static fonts), or 'none'. `dropHinting` is the older way to say 'none'.
 */
export const buildFontFile = async (project, { format = 'ttf', dropHinting = false, hinting = dropHinting ? 'none' : 'keep', compact = false } = {}) => {
  let source = project;
  if (hinting === 'auto') { const { autohint } = await import('./engine/autohint'); source = autohint(project).project; }
  dropHinting = hinting === 'none';
  let buffer = compileProject(source, { dropHinting });
  if (compact && project.glyphs.some(g => g.removed)) {
    const { subsetFont } = await import('../utils/hb');
    const unicodes = new Set(project.glyphs.flatMap(g => g.unicodes));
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
