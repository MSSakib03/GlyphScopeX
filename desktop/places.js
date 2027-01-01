// The files the person chose, in a dialog or by a double click. The page knows each by a number only: a path from the page is never taken.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const MOST = 300; // places remembered
// (what Windows does not take in a name, and the ends it cuts off)
const cleanName = (name) => { const s = [...name].map(c => (c < ' ' || '\\/:*?"<>|'.includes(c) ? '-' : c)).join('').replace(/[. ]+$/, '').replace(/^\s+/, ''); return /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(s) ? `_${s}` : s; };

const makePlaces = ({ store, writer, dialog, documents }) => {
  const all = () => { if (!store.data.places || typeof store.data.places !== 'object') store.data.places = {}; return store.data.places; };
  /** `folder`: the number must be that of a folder; else of a file. */
  const pathOf = (id, folder = false) => { const p = all()[id]; if (!p || !!p.folder !== folder) throw Object.assign(new Error('this was not chosen on this computer'), { code: 'ENOENT' }); return p.path; };
  const stampOf = async (file) => { try { const s = await fs.promises.stat(file); return s.isFile() ? { size: s.size, modified: Math.round(s.mtimeMs) } : null; } catch (err) { if (err.code === 'ENOENT' || err.code === 'ENOTDIR') return null; throw err; } };
  /** Remember a file (or a folder) the person chose → { id, name }. The same one keeps its number. */
  const remember = (file, folder = false) => {
    const list = all(); const same = (a) => (process.platform === 'win32' ? a.toLowerCase() === file.toLowerCase() : a === file);
    const id = Object.keys(list).find(k => same(list[k].path) && !!list[k].folder === folder) || crypto.randomBytes(12).toString('hex'); list[id] = { path: file, at: Date.now(), ...(folder && { folder }) };
    const ids = Object.keys(list).sort((a, b) => list[b].at - list[a].at); ids.slice(MOST).forEach(k => delete list[k]);
    store.save(); return { id, name: path.basename(file) || file };
  };
  return {
    remember, pathOf,
    choose: async (win, name) => {
      const last = store.data.lastFolder && fs.existsSync(store.data.lastFolder) ? store.data.lastFolder : documents();
      const own = cleanName(name); const { canceled, filePath } = await dialog.showSaveDialog(win, { title: 'Save the project to a file', defaultPath: path.join(last, /\.gsx$/i.test(own) ? own : `${own || 'project'}.gsx`), filters: [{ name: 'GlyphScopeX project', extensions: ['gsx'] }], properties: ['showOverwriteConfirmation'] });
      if (canceled || !filePath) return null;
      let file = filePath;
      if (!/\.gsx$/i.test(file)) { file += '.gsx'; if (fs.existsSync(file)) throw new Error(`there is a file “${path.basename(file)}” already. Choose it in the list, or give another name`); }
      store.data.lastFolder = path.dirname(file); return remember(file);
    },
    stamp: async (id) => stampOf(pathOf(id)),
    begin: async (id) => writer.begin(pathOf(id)),
  };
};

module.exports = { makePlaces, cleanName };
