// The Studio's project file (.gsx): one file to keep a project outside this device, move it to
// another computer, or put it in version control. It is JSON with the project's font data
// (everything the Studio keeps, editing data included) and a little about it.

import { saveAs } from 'file-saver';
import { compileProject, openProject } from '../fontlab/engine/project';

const toBase64 = (bytes) => {
  let s = '';
  const u8 = new Uint8Array(bytes);
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return btoa(s);
};
const fromBase64 = (b64) => {
  const s = atob(b64);
  const u8 = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u8[i] = s.charCodeAt(i);
  return u8.buffer;
};

export const writeGsx = (doc) => JSON.stringify({
  format: 'gsx', version: 1, name: doc.name, sourceName: doc.sourceName || '', savedAt: new Date().toISOString(),
  font: toBase64(compileProject(doc.project, { forStorage: true })),
  original: doc.original ? toBase64(doc.original) : undefined,
});

export const downloadGsx = (doc) => {
  const stem = (doc.name || 'project').replace(/[\\/:*?"<>|]+/g, '-');
  saveAs(new Blob([writeGsx(doc)], { type: 'application/json' }), `${stem}.gsx`);
};

/** Read a .gsx file into a project. */
export const readGsx = async (file, { parseCff }) => {
  const data = JSON.parse(await file.text());
  if (data?.format !== 'gsx' || !data.font) throw new Error('this is not a GlyphScopeX Studio project');
  return openProject(fromBase64(data.font), { parseCff });
};
