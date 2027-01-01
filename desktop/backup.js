// The automatic backup: a ZIP of all projects, made by the page (src/desktop/autoBackup.js), goes into the folder the person chose. Old ones go, but only
// files this app wrote itself and nobody changed since.
const fs = require('fs');
const path = require('path');

const EVERY = [15, 60, 240, 1440]; // minutes
const KEEP = [5, 10, 20, 50];
const DAYS = 7; // besides the newest ones, the last one of each of so many days
const OURS = /^GlyphScopeX automatic backup \d{4}-\d\d-\d\d \d\d\.\d\d\.\d\d\.zip$/;
const two = (n) => String(n).padStart(2, '0');
const nameFor = (d) => `GlyphScopeX automatic backup ${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}.${two(d.getMinutes())}.${two(d.getSeconds())}.zip`;
const dayOf = (t) => { const d = new Date(t); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };

/** Which backups may go: all but the newest `keep` and the last one of each of the past days. `list`: [{ at }], newest first. */
const tooOld = (list, keep, now) => {
  const days = new Set(); const from = now - DAYS * 86400000;
  return list.filter((b, i) => { const day = dayOf(b.at); const lastOfDay = !days.has(day); days.add(day); return i >= keep && !(lastOfDay && b.at >= from); });
};

const makeBackup = ({ store, writer, dialog, shell, documents, now = () => new Date() }) => {
  const own = () => { const b = store.data.backup; if (!b || typeof b !== 'object') store.data.backup = {}; const s = store.data.backup; if (!EVERY.includes(s.every)) s.every = 60; if (!KEEP.includes(s.keep)) s.keep = 10; if (!Array.isArray(s.made)) s.made = []; return s; };
  const there = (dir) => { try { return fs.statSync(dir).isDirectory(); } catch { return false; } };
  const state = () => { const s = own(); const last = s.made.find(m => m.folder === s.folder); return { folder: s.folder || null, there: !!s.folder && there(s.folder), every: s.every, keep: s.keep, last: last ? { at: last.at, name: last.name, size: last.size } : null }; };
  /** Take away what is too old. A file that is not as this app left it stays, and is forgotten here. */
  const clear = async () => {
    const s = own(); const here = s.made.filter(m => m.folder === s.folder);
    for (const m of tooOld(here, s.keep, now().getTime())) {
      const file = path.join(m.folder, m.name); let gone = true;
      try {
        const st = OURS.test(m.name) ? await fs.promises.lstat(file) : null;
        if (st?.isFile() && st.size === m.size && Math.round(st.mtimeMs) === m.modified) await fs.promises.unlink(file);
      } catch (err) { gone = err.code === 'ENOENT'; } // (in use just now: next time)
      if (gone) s.made = s.made.filter(x => x !== m);
    }
    store.save();
  };
  return {
    state,
    choose: async (win) => {
      const s = own(); const { canceled, filePaths } = await dialog.showOpenDialog(win, { title: 'A folder for the automatic backup', defaultPath: s.folder && there(s.folder) ? s.folder : documents(), properties: ['openDirectory', 'createDirectory'] });
      if (canceled || !filePaths?.[0]) return null;
      s.folder = filePaths[0]; store.save(); return state();
    },
    set: ({ every, keep }) => { const s = own(); if (!EVERY.includes(every) || !KEEP.includes(keep)) throw new Error('this can’t be set'); s.every = every; s.keep = keep; store.save(); return state(); },
    /** No more backups; those that are made stay where they are. */
    off: () => { own().folder = null; store.save(); return state(); },
    show: async () => { const s = own(); if (!s.folder || !there(s.folder)) throw Object.assign(new Error('the folder is not there'), { code: 'ENOENT' }); const wrong = await shell.openPath(s.folder); if (wrong) throw new Error(wrong); return true; },
    begin: async () => {
      const s = own(); const { folder } = s; if (!folder) throw new Error('no folder is chosen'); if (!there(folder)) throw Object.assign(new Error('the folder is not there'), { code: 'ENOENT' });
      const at = now(); const name = nameFor(at); const file = path.join(folder, name); if (fs.existsSync(file)) throw new Error('a backup was made this very second');
      return writer.begin(file, async (stamp, { whole }) => {
        s.made = [{ folder, name, at: at.getTime(), ...stamp }, ...s.made]; store.save();
        if (whole) await clear(); // (while a project can't be read, the older backups may be the only ones that hold it)
        return state();
      });
    },
  };
};

module.exports = { makeBackup, tooOld, EVERY, KEEP };
