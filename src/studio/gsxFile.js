// The Studio's project file (.gsx): one file to keep a project outside this device, move it to
// another computer, or put it in version control. It is JSON with the project's font data
// (everything the Studio keeps, editing data included) and a little about it.

import { breather, inPieces } from '../fontlab/engine/pieces';
import toast from 'react-hot-toast';
import { saveAs } from 'file-saver';
import { compileProject, compiling, openProject } from '../fontlab/engine/project';
import { readSfnt } from '../fontlab/engine/sfnt';
import { wholeVersions } from '../fontlab/versionStore';

const toBase64 = (bytes) => {
  let s = '';
  const u8 = new Uint8Array(bytes);
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return btoa(s);
};
const PIECE = 0x30000; // bytes at a time: a number that 3 divides, so the pieces of the text make one text
/** The bytes of a text in base64, a piece at a time. `pause` is called between them (pieces.js, `breather`). */
const fromBase64 = async (text, pause) => {
  const b64 = /\s/.test(text) ? text.replace(/\s+/g, '') : text; const step = PIECE / 3 * 4; const got = []; let size = 0;
  for (let i = 0; i < b64.length; i += step) { const s = atob(b64.slice(i, i + step)); const u8 = new Uint8Array(s.length); for (let k = 0; k < s.length; k++) u8[k] = s.charCodeAt(k); got.push(u8); size += s.length; await pause?.(); }
  const all = new Uint8Array(size); let at = 0; for (const u8 of got) { all.set(u8, at); at += u8.length; }
  return all.buffer;
};

const VERSION = 1; // a file of a later version is refused, so nothing in it is lost unseen
export const writeGsx = (doc) => JSON.stringify({
  format: 'gsx', version: VERSION, name: doc.name, sourceName: doc.sourceName || '', savedAt: new Date().toISOString(),
  font: toBase64(compileProject(doc.project, { forStorage: true })),
  original: doc.original ? toBase64(doc.original) : undefined,
});

/** The kept versions of the font (versionStore.js, `wholeVersions`) as the end of such a file, in pieces of text. */
const versionPieces = async function* (versions, pause) {
  if (!versions?.length) return; yield ',"versions":[';
  for (const [k, { bytes, ...about }] of versions.entries()) {
    yield `${k ? ',' : ''}${JSON.stringify(about).slice(0, -1)},"font":"`; const u8 = new Uint8Array(bytes);
    for (let i = 0; i < u8.length; i += PIECE) { yield toBase64(u8.subarray(i, i + PIECE)); await pause(); }
    yield '"}';
  }
  yield ']';
};

/** The same file from a record of the device's store (projectStore.js), in pieces of bytes: nothing is opened or built for it. */
export const gsxPieces = async function* (rec, versions = []) {
  const enc = new TextEncoder(); const pause = breather();
  const head = { format: 'gsx', version: VERSION, name: rec.name, sourceName: rec.sourceName || '', savedAt: new Date(rec.updatedAt || Date.now()).toISOString(), createdAt: rec.createdAt };
  yield enc.encode(JSON.stringify(head).slice(0, -1));
  for (const [key, bytes] of [['font', rec.bytes], ['original', rec.original]]) {
    if (!bytes) continue;
    yield enc.encode(`,"${key}":"`); const u8 = new Uint8Array(bytes);
    for (let i = 0; i < u8.length; i += PIECE) { yield enc.encode(toBase64(u8.subarray(i, i + PIECE))); await pause(); }
    yield enc.encode('"');
  }
  for await (const text of versionPieces(versions, pause)) yield enc.encode(text);
  yield enc.encode('}');
};

export const gsxName = (doc) => `${(doc.name || 'project').replace(/[\\/:*?"<>|]+/g, '-')}.gsx`;
/** The project as such a file, made in pieces. `doc.id`: the project on this device, whose kept versions go in the file too. @returns {{ blob, fileName }} */
export const gsxOf = async (doc) => {
  const bytes = await inPieces(compiling(doc.project, { forStorage: true })); const versions = doc.id ? await wholeVersions(doc.id).catch((err) => { console.error(err); toast.error('The kept versions of the font could not be read: the file holds the font as it is now only.', { id: 'gsx-versions', duration: 9000 }); return []; }) : [];
  const parts = []; for await (const piece of gsxPieces({ name: doc.name, sourceName: doc.sourceName, createdAt: doc.createdAt, bytes, original: doc.original }, versions)) parts.push(piece);
  return { blob: new Blob(parts, { type: 'application/json' }), fileName: gsxName(doc) };
};
export const downloadGsx = async (doc) => { const { blob, fileName } = await gsxOf(doc); saveAs(blob, fileName); };

/** Read a .gsx file: { project, name, sourceName, original, lostOriginal, bytes (the font data as it stands in the file), savedAt, createdAt, versions: [{ name, at, auto, glyphs, bytes }], lostVersions: how many can't be read }. */
export const readGsxFile = async (file, { parseCff, pause = breather() }) => {
  const broken = () => new Error('the file is damaged or was not copied to its end. Download it or copy it again');
  let data = null; const text = await file.text();
  try { data = JSON.parse(text); } catch { if (/^\s*\{\s*"format"\s*:\s*"gsx"/.test(text)) throw broken(); /* else not JSON: said below */ }
  if (data?.format !== 'gsx') throw new Error('this is not a GlyphScopeX Studio project');
  if (data.version > VERSION) throw new Error('it was made by a newer version of the Studio. Reload the page to get the newest one, then open it again');
  let project; let bytes; try { bytes = await fromBase64(data.font || '', pause); project = await openProject(bytes, { parseCff, pause }); } catch (err) { console.error(err); throw broken(); }
  // the drawings are worth more than the font they began from: without that they still open
  let original = null; let lostOriginal = false;
  try { original = data.original ? await fromBase64(data.original, pause) : null; } catch { lostOriginal = true; }
  const versions = []; let lostVersions = 0;
  for (const v of Array.isArray(data.versions) ? data.versions : []) { try { const own = await fromBase64(v.font, pause); readSfnt(own); versions.push({ name: String(v.name || ''), at: +v.at || 0, auto: !!v.auto, glyphs: +v.glyphs || 0, bytes: own }); } catch { lostVersions++; } }
  return { project, versions, lostVersions, name: data.name || '', sourceName: data.sourceName || '', original, lostOriginal, bytes, savedAt: Date.parse(data.savedAt) || 0, createdAt: +data.createdAt || 0 };
};
/** Just the project of a .gsx file. */
export const readGsx = async (file, opts) => (await readGsxFile(file, opts)).project;
