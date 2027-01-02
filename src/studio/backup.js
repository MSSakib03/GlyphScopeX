// All projects of this device in one ZIP, each as a .gsx file, and such a ZIP brought back. One project is in hand at a
// time: it is read, written into the ZIP and let go before the next. Nothing that is on the device is ever written over.

import { loadProject, projectIds, saveProject } from '../fontlab/projectStore';
import { addMissing, addVersions, wholeVersions } from '../fontlab/versionStore';
import { projectFace } from '../fontlab/engine/projectFace';
import { familyName, newProjectId, styleName } from '../fontlab/engine/project';
import { readSfnt } from '../fontlab/engine/sfnt';
import { sameBytes } from '../fontlab/engine/binary';
import { breath, breather } from '../fontlab/engine/pieces';
import { freeName, zipEntries, zipWriter } from '../utils/zipParts';
import { gsxPieces, readGsxFile } from './gsxFile';

const pad = (n) => String(n).padStart(2, '0');
export const backupFileName = (d = new Date()) => `GlyphScopeX-backup-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.zip`;
const why = (err) => err?.message || String(err);

/**
 * Every project of this device in one ZIP.
 * @param {{ id: string, name: string }[]} known  the projects as the list shows them: their order, and the name of one that can't be read
 * @param onStep  (number of the project in hand, how many there are) => void
 * @returns {Promise<{ blob: Blob|null, count: number, failed: { name: string, why: string }[], partly: { name, why }[] }>}  `partly`: in the ZIP, but without their kept versions
 */
export const backUpAll = async (known, { onStep = null } = {}) => {
  const ids = await projectIds().catch(() => known.map(p => p.id)); const has = new Set(ids); const first = known.filter(p => has.has(p.id)).map(p => p.id);
  const all = [...first, ...ids.filter(id => !first.includes(id))]; const zip = zipWriter(); const taken = new Set(); const failed = []; const partly = []; let count = 0;
  for (let i = 0; i < all.length; i++) {
    onStep?.(i + 1, all.length); await breath(); let name = known.find(p => p.id === all[i])?.name || 'A project without a name';
    try {
      const rec = await loadProject(all[i]); if (!rec) continue; // (deleted in another tab meanwhile)
      name = rec.name || name; if (!rec.bytes?.byteLength) throw new Error('its font data is missing');
      try { readSfnt(rec.bytes); } catch { throw new Error('its font data is damaged'); }
      const file = freeName(rec.name, taken); await zip.add(file, gsxPieces(rec, await wholeVersions(rec.id).catch((err) => { partly.push({ name, why: why(err) }); return []; }))); count++;
    } catch (err) { console.error(err); failed.push({ name, why: why(err) }); }
  }
  return { blob: count ? zip.end() : null, count, failed, partly };
};

/** What the list shows of a project: its letters and how far it is. One that can't be told does not keep the project out. */
const faceOf = (p) => { try { return projectFace(p); } catch (err) { console.error(err); return null; } };
const isGsx = (e) => /\.gsx$/i.test(e.name) && !/(^|\/)(__MACOSX\/|\._)/.test(e.name);
/** The project files in a ZIP, or null when it holds none (a UFO, a designspace…) or can't be read as a ZIP. `torn` on the list: the ZIP is damaged or was cut off, these are the ones still found in it. */
export const projectsIn = async (blob) => { try { const all = await zipEntries(blob, { rescue: true }); const list = all.filter(isGsx); return list.length ? Object.assign(list, { torn: !!all.torn }) : null; } catch { return null; } };

/** The id of the project of this device with this name (or that name with "from backup") that holds just what a .gsx file does, or null. `got`: from `readGsxFile`. */
export const sameHere = async (got, name, known) => {
  const original = got.original && sameBytes(got.original, got.bytes) ? got.bytes : got.original;
  for (const p of known.filter(x => x.name === name || x.name.startsWith(`${name} (from backup`))) { const rec = await loadProject(p.id).catch(() => null); if (rec && sameBytes(rec.bytes, got.bytes) && sameBytes(rec.original, original)) return p.id; }
  return null;
};

/**
 * The projects of a backup, each as a project of its own. One that was here before with the same name and the same content is left as it is; one of a
 * name that is taken by other work gets a name that tells where it is from.
 * @param entries  from `projectsIn`
 * @param {{ id: string, name: string }[]} known  the projects of this device
 * @returns {Promise<{ added: object[], here: number, failed: { name: string, why: string }[], partly: { name, why }[] }>}  `partly`: here, but some of their kept versions are not; `added`: the records as the list shows them
 */
export const bringBack = async (entries, known, { parseCff, onStep = null } = {}) => {
  const list = known.map(p => ({ id: p.id, name: p.name })); const added = []; const failed = []; const partly = []; let here = 0;
  for (let i = 0; i < entries.length; i++) {
    onStep?.(i + 1, entries.length); await breath(); const label = entries[i].name.replace(/^.*\//, '').replace(/\.gsx$/i, '');
    try {
      const got = await readGsxFile(await entries[i].read(), { parseCff, pause: breather() }); const { project, bytes } = got; const name = got.name || label;
      const original = got.original && sameBytes(got.original, bytes) ? bytes : got.original; const same = await sameHere(got, name, known);
      // (the project counts, whatever becomes of its versions)
      const kept = async (task) => { try { if (got.versions.length) await task(); if (got.lostVersions) throw new Error('some are damaged in the file'); } catch (err) { console.error(err); partly.push({ name, why: why(err) }); } };
      if (same) { here++; await kept(() => addMissing(same, got.versions)); continue; }
      const names = new Set(list.map(p => p.name)); let own = name; for (let k = 1; names.has(own); k++) own = `${name} (from backup${k > 1 ? ` ${k}` : ''})`;
      const now = Date.now(); const at = got.savedAt && got.savedAt < now ? got.savedAt : now; const id = newProjectId();
      const meta = await saveProject({ id, name: own, family: familyName(project), style: styleName(project), sourceName: got.sourceName, sourceKey: '', createdAt: got.createdAt || at, bytes, original, glyphCount: project.glyphs.filter(g => !g.removed).length, face: faceOf(project) }, { at });
      added.push(meta); list.push({ id, name: own }); await kept(() => addVersions(id, got.versions));
    } catch (err) { console.error(err); failed.push({ name: label, why: ['QuotaExceededError', 'DataError'].includes(err?.name) ? 'there is not enough storage left' : why(err) }); }
  }
  return { added, here, failed, partly };
};
