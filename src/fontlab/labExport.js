// Building the font file a project downloads as.

import { compileProject, familyName, styleName } from './engine/project';
import { getName } from './engine/tables/name';
import { sanitizeFileName } from '../utils/utils';

/** The font file for a project, in a format. */
export const buildFontFile = async (project, { format = 'ttf', dropHinting = false, compact = false } = {}) => {
  let buffer = compileProject(project, { dropHinting });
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

