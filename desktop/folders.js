// A folder the person chose, for the UFO as files (src/studio/folderSync.js). The page names a file only by its path inside that folder; it is looked at
// here again: nothing outside, nothing of Git's own, only files of the kinds a UFO has, and no way out through a link.
const fs = require('fs');
const path = require('path');

const KIND = /\.(plist|glif|fea|designspace|txt|bin)$/i;
const LIST = 'glyphscopex-files.json'; // the list of what was written (folderSync.js), the only JSON: in such files other programs keep what they run (package.json, tasks.json)
const PART = '~glyphscopex.gsx-part'; // a file on its way: one name, so that one a crash left is written over the next time
const MOST = 256 * 1024 * 1024;
/** Whether a path of the page stays in the folder and is a file of ours to write. (Windows cuts dots and spaces off the end of a name, and gives some names to devices.) */
const goodPath = (p) => typeof p === 'string' && p.length > 0 && p.length <= 1000 && (KIND.test(p) || p === LIST) && !/[\\:*?"<>|]/.test(p) && ![...p].some(c => c < ' ')
  && p.split('/').every(s => s && !/[. ]$/.test(s) && !/^\.git$/i.test(s) && !/^git~\d+$/i.test(s) && !/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(s));

const gone = () => Object.assign(new Error('the folder is not there'), { code: 'ENOENT' });
const missing = (err) => err.code === 'ENOENT' || err.code === 'ENOTDIR';

const makeFolders = ({ store, places, dialog, documents }) => {
  const lines = new Map(); // one thing after another in each folder
  const inLine = (id, task) => { const next = (lines.get(id) || Promise.resolve()).then(task); lines.set(id, next.catch(() => {})); return next; };
  /** Where a file is, and that its folder (as far as it is there) really lies inside the chosen one. */
  const at = async (id, inside) => {
    if (!goodPath(inside)) throw new Error('this file can’t be written here');
    const root = places.pathOf(id, true); let real; try { real = await fs.promises.realpath(root); if (!(await fs.promises.stat(real)).isDirectory()) throw gone(); } catch (err) { throw missing(err) ? gone() : err; }
    const file = path.join(real, ...inside.split('/')); let dir = path.dirname(file);
    for (;;) { try { dir = await fs.promises.realpath(dir); break; } catch (err) { if (!missing(err)) throw err; dir = path.dirname(dir); } }
    const way = path.relative(real, dir); if (way.startsWith('..') || path.isAbsolute(way)) throw new Error('a link leads out of the folder');
    return { file, real };
  };
  return {
    choose: async (win) => {
      const last = store.data.lastUfoFolder && fs.existsSync(store.data.lastUfoFolder) ? store.data.lastUfoFolder : documents();
      const { canceled, filePaths } = await dialog.showOpenDialog(win, { title: 'A folder for the UFO', defaultPath: last, properties: ['openDirectory', 'createDirectory'] });
      if (canceled || !filePaths?.[0]) return null;
      store.data.lastUfoFolder = filePaths[0]; return places.remember(filePaths[0], true);
    },
    read: (id, inside) => inLine(id, async () => {
      const { file } = await at(id, inside);
      try { const s = await fs.promises.lstat(file); if (!s.isFile() || s.size > MOST) throw new Error('this is no file that can be read here'); return new Uint8Array(await fs.promises.readFile(file)); } catch (err) { if (missing(err)) return null; throw err; }
    }),
    write: (id, inside, bytes) => inLine(id, async () => {
      const { file, real } = await at(id, inside); const part = path.join(real, PART); await fs.promises.mkdir(path.dirname(file), { recursive: true });
      try { await fs.promises.rm(part, { force: true }); await fs.promises.writeFile(part, bytes, { flag: 'wx' }); await fs.promises.rename(part, file); } catch (err) { await fs.promises.rm(part, { force: true }).catch(() => {}); throw err; }
      return true;
    }),
    remove: (id, inside) => inLine(id, async () => { const { file } = await at(id, inside); try { await fs.promises.unlink(file); } catch (err) { if (!missing(err)) throw err; } return true; }),
  };
};

module.exports = { makeFolders, goodPath };
