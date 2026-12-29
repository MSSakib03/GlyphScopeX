// All projects of this device in one ZIP, each as a .gsx file, and such a ZIP brought back. One project is in hand at a
// time: it is read, written into the ZIP and let go before the next. Nothing that is on the device is ever written over.

import { loadProject, projectIds, saveProject } from '../fontlab/projectStore';
import { familyName, newProjectId, styleName } from '../fontlab/engine/project';
import { readSfnt } from '../fontlab/engine/sfnt';
import { breath, breather } from '../fontlab/engine/pieces';
import { zipEntries, zipWriter } from '../utils/zipParts';
import { fileNameWithEnd } from '../utils/utils';
import { gsxPieces, readGsxFile } from './gsxFile';

/** A file name no other file has yet (as Windows and macOS see it: large and small letters are the same, and so are the two ways to write é). */
export const freeName = (name, taken, end = '.gsx') => {
  const key = (s) => s.normalize('NFC').toLowerCase(); let out = fileNameWithEnd(name || 'project', end);
  for (let k = 2; taken.has(key(out)); k++) out = fileNameWithEnd(name || 'project', ` (${k})${end}`);
  taken.add(key(out)); return out;
};
const pad = (n) => String(n).padStart(2, '0');
export const backupFileName = (d = new Date()) => `GlyphScopeX-backup-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.zip`;
const why = (err) => err?.message || String(err);

/**
 * Every project of this device in one ZIP.
 * @param {{ id: string, name: string }[]} known  the projects as the list shows them: their order, and the name of one that can't be read
 * @param onStep  (number of the project in hand, how many there are) => void
 * @returns {Promise<{ blob: Blob|null, count: number, failed: { name: string, why: string }[] }>}
 */
export const backUpAll = async (known, { onStep = null } = {}) => {
  const ids = await projectIds().catch(() => known.map(p => p.id)); const has = new Set(ids); const first = known.filter(p => has.has(p.id)).map(p => p.id);
  const all = [...first, ...ids.filter(id => !first.includes(id))]; const zip = zipWriter(); const taken = new Set(); const failed = []; let count = 0;
  for (let i = 0; i < all.length; i++) {
    onStep?.(i + 1, all.length); await breath(); let name = known.find(p => p.id === all[i])?.name || 'A project without a name';
    try {
      const rec = await loadProject(all[i]); if (!rec) continue; // (deleted in another tab meanwhile)
      name = rec.name || name; if (!rec.bytes?.byteLength) throw new Error('its font data is missing');
      try { readSfnt(rec.bytes); } catch { throw new Error('its font data is damaged'); }
      const file = freeName(rec.name, taken); await zip.add(file, gsxPieces(rec)); count++;
    } catch (err) { console.error(err); failed.push({ name, why: why(err) }); }
  }
  return { blob: count ? zip.end() : null, count, failed };
};

const isGsx = (e) => /\.gsx$/i.test(e.name) && !/(^|\/)(__MACOSX\/|\._)/.test(e.name);
/** The project files in a ZIP, or null when it holds none (a UFO, a designspace…) or can't be read as a ZIP. */
export const projectsIn = async (blob) => { try { const list = (await zipEntries(blob)).filter(isGsx); return list.length ? list : null; } catch { return null; } };

const sameBytes = (a, b) => { if (!a || !b) return !a && !b; const [x, y] = [new Uint8Array(a), new Uint8Array(b)]; if (x.length !== y.length) return false; for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false; return true; };

/**
 * The projects of a backup, each as a project of its own. One that was here before with the same name and the same content is left as it is; one of a
 * name that is taken by other work gets a name that tells where it is from.
 * @param entries  from `projectsIn`
 * @param {{ id: string, name: string }[]} known  the projects of this device
 * @returns {Promise<{ added: object[], here: number, failed: { name: string, why: string }[] }>}  `added`: the records as the list shows them
 */
export const bringBack = async (entries, known, { parseCff, onStep = null } = {}) => {
  const list = known.map(p => ({ id: p.id, name: p.name })); const added = []; const failed = []; let here = 0;
  for (let i = 0; i < entries.length; i++) {
    onStep?.(i + 1, entries.length); await breath(); const label = entries[i].name.replace(/^.*\//, '').replace(/\.gsx$/i, '');
    try {
      const got = await readGsxFile(await entries[i].read(), { parseCff, pause: breather() }); const { project, bytes } = got; const name = got.name || label;
      const original = got.original && sameBytes(got.original, bytes) ? bytes : got.original; let same = false;
      for (const p of known.filter(x => x.name === name || x.name.startsWith(`${name} (from backup`))) { const rec = await loadProject(p.id).catch(() => null); if (rec && sameBytes(rec.bytes, bytes) && sameBytes(rec.original, original)) { same = true; break; } }
      if (same) { here++; continue; }
      const names = new Set(list.map(p => p.name)); let own = name; for (let k = 1; names.has(own); k++) own = `${name} (from backup${k > 1 ? ` ${k}` : ''})`;
      const now = Date.now(); const at = got.savedAt && got.savedAt < now ? got.savedAt : now; const id = newProjectId();
      const meta = await saveProject({ id, name: own, family: familyName(project), style: styleName(project), sourceName: got.sourceName, sourceKey: '', createdAt: got.createdAt || at, bytes, original, glyphCount: project.glyphs.filter(g => !g.removed).length }, { at });
      added.push(meta); list.push({ id, name: own });
    } catch (err) { console.error(err); failed.push({ name: label, why: ['QuotaExceededError', 'DataError'].includes(err?.name) ? 'there is not enough storage left' : why(err) }); }
  }
  return { added, here, failed };
};
