// Files kept in step with a folder of the person's own, for Git: only what changed is written, and nothing that was not written from here is ever
// written over or taken away. What was written is told by a list in the folder itself (LIST: each file with a print of its content), so it goes
// along when the folder is copied or cloned. Line ends that Git turned are no change.

import { breather } from '../fontlab/engine/pieces';
import { safePath } from '../utils/folderWriter';

export const LIST = 'glyphscopex-files.json';
const TEXT = /\.(plist|glif|fea|designspace|txt|json)$/i;
/** Only files of a kind this writes may ever be taken away again, whatever a list says. */
const OURS = /^[^/]+\.ufo\/.+\.(plist|glif|fea|bin)$|^[^/]+\.(designspace|txt)$/i;

const bytesOf = (data) => (typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data));
/** A print of a file's content: 2 × 32 bits and its length. */
export const printOf = (path, data) => {
  const b = bytesOf(data); const text = TEXT.test(path); let [h, k, n] = [0x811c9dc5, 0x9e3779b9, 0];
  for (let i = 0; i < b.length; i++) { const c = b[i]; if (text && c === 13 && b[i + 1] === 10) continue; h = Math.imul(h ^ c, 0x01000193); k = Math.imul(k ^ c, 0x85ebca6b); k ^= k >>> 13; n++; }
  return `${(h >>> 0).toString(36)}.${(k >>> 0).toString(36)}.${n}`;
};
const readList = (bytes) => {
  if (!bytes) return null;
  try { const v = JSON.parse(new TextDecoder().decode(bytes)); if (v?.format !== 'glyphscopex-files' || !v.files || typeof v.files !== 'object') return null; return { files: new Map(Object.entries(v.files).filter(([p, h]) => safePath(p) && OURS.test(p) && typeof h === 'string').map(([p, h]) => [p, h.split(' ')])) }; } catch { return null; }
};
// (one file on a line, in the order of their names: a change of one letter is a change of one line)
/** Paths that are one and the same where capitals do not count (Windows, a Mac). */
const fold = (path) => path.normalize('NFC').toLowerCase();
const listText = (files) => `{\n"format": "glyphscopex-files",\n"about": "Files written by GlyphScopeX. It changes and takes away only what is listed here.",\n"files": {\n${[...files].sort(([a], [b]) => (a < b ? -1 : 1)).map(([p, h]) => `${JSON.stringify(p)}: ${JSON.stringify(h.join(' '))}`).join(',\n')}\n}\n}\n`;

/**
 * Bring the folder to these files.
 * @param {{ path: string, data: string|Uint8Array }[]} files
 * @param w      the writer (folderWriter.js), `place` its folder
 * @param last   the print of the list as this device left it, or null
 * @param sure   ({ changed: paths of ours that something else changed since, elsewhere: the folder was written from another device or project, gone: files that would be taken away, when there are any }) => Promise<boolean>
 * @param onList (print of the list) => Promise: the list is in the folder, before the files are; to be kept as `last` in case it breaks off
 * @param onStep (done, all) => void, while files are read and written
 * @returns {Promise<{ state: 'done', written: number, removed: number, same: number, left: string[], list: string } | { state: 'taken', files: string[] } | { state: 'kept' }>}
 *   'taken': files that are not from here stand in the way, nothing was written; 'kept': the person left the folder as it is; `left`: old files not taken away, as they were changed
 */
export const syncFolder = async (files, { w, place, last = null, sure = async () => true, onStep = null, onList = null }) => {
  const pause = breather(); const raw = await w.read(place, LIST); const was = readList(raw); if (raw && !was) return { state: 'taken', files: [LIST] };
  const known = was?.files || new Map(); const now = new Map(files.map(f => [f.path, printOf(f.path, f.data)]));
  // a file listed under another spelling of capitals is the same file on Windows and another on Linux: it goes first, then the new one is written
  const mine = new Map(files.map(f => [fold(f.path), f.path])); const twins = new Map(); const gone = [];
  for (const p of known.keys()) { if (now.has(p)) continue; const to = mine.get(fold(p)); if (to) twins.set(to, [...(twins.get(to) || []), p]); else gone.push(p); }
  const write = []; const taken = []; const changed = []; const remove = []; const left = []; const first = []; let done = 0; const all = files.length + gone.length;
  const step = async () => { onStep?.(++done, all); await pause(); };
  for (const f of files) {
    const there = await w.read(place, f.path); const h = there && printOf(f.path, there); let same = false;
    for (const t of twins.get(f.path) || []) { const old = await w.read(place, t); if (!old) continue; const o = printOf(t, old); first.push(t); same ||= o === h; if (o !== now.get(f.path) && ![...known.get(t), ...(known.get(f.path) || [])].includes(o)) changed.push(t); }
    if (same) write.push(f); else if (h !== now.get(f.path)) { write.push(f); if (h) { if (!known.has(f.path)) taken.push(f.path); else if (!known.get(f.path).includes(h)) changed.push(f.path); } }
    await step();
  }
  if (taken.length) return { state: 'taken', files: taken };
  for (const p of gone) { const there = await w.read(place, p); if (there) (known.get(p).includes(printOf(p, there)) ? remove : left).push(p); await step(); }
  const elsewhere = !!raw && printOf(LIST, raw) !== last;
  if ((write.length || remove.length || first.length) && (changed.length || elsewhere) && !(await sure({ changed, elsewhere, ...(remove.length && { gone: remove }) }))) return { state: 'kept' };
  const text = listText(new Map([...now].map(([p, h]) => [p, [h]]))); const list = printOf(LIST, text);
  if (write.length || remove.length || first.length || !raw || printOf(LIST, raw) !== list) {
    // both states are listed while the files are on their way: should it break off, all of them are still known as ours the next time
    const both = new Map([...known, ...[...now].map(([p, h]) => [p, [...new Set([...(known.get(p) || []), h])]])]); if (write.length || remove.length || first.length) { const t = listText(both); await w.write(place, LIST, bytesOf(t)); await onList?.(printOf(LIST, t)); }
    for (const p of first) await w.remove(place, p); let k = 0; for (const f of write) { await w.write(place, f.path, bytesOf(f.data)); onStep?.(++k, write.length); await pause(); }
    for (const p of remove) await w.remove(place, p);
    await w.write(place, LIST, bytesOf(text));
  }
  return { state: 'done', written: write.length, removed: remove.length, same: files.length - write.length, left, list };
};
