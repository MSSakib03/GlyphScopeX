// Files are written beside the place they go to and take it only when they are whole: until then the old file stands untouched.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const MOST_OPEN = 4;

/** @param store  remembers the unfinished files, so that those a crash left are cleared at the next start */
const makeWriter = (store) => {
  const open = new Map(); // token → { handle, temp, target, done, size, line }
  let coming = 0; let page = 0; // files being begun just now; how often the page went
  const left = () => { if (!Array.isArray(store.data.unfinished)) store.data.unfinished = []; return store.data.unfinished; };
  const forget = (temp) => { store.data.unfinished = left().filter(f => f !== temp); store.save(); };
  const get = (token) => { const w = open.get(token); if (!w) throw new Error('nothing is being written under this number'); return w; };
  /** One thing after another for each file, whatever the page sends at the same time. */
  const inLine = (w, task) => { const next = w.line.then(task); w.line = next.catch(() => {}); return next; };

  const drop = async (token) => {
    const w = open.get(token); if (!w) return; open.delete(token);
    await inLine(w, async () => { await w.handle.close().catch(() => {}); await fs.promises.rm(w.temp, { force: true }); forget(w.temp); });
  };
  return {
    /** `done(stamp, about)` is called when the file is in its place; what it gives is what `end` gives. */
    begin: async (target, done = (stamp) => stamp) => {
      if (open.size + coming >= MOST_OPEN) throw new Error('too many files are being written at once'); const mine = page; coming++;
      const token = crypto.randomBytes(12).toString('hex'); const temp = path.join(path.dirname(target), `~${token}.gsx-part`);
      left().push(temp); store.save();
      let handle; try { handle = await fs.promises.open(temp, 'wx'); } catch (err) { forget(temp); throw err; } finally { coming--; }
      open.set(token, { handle, temp, target, done, size: 0, line: Promise.resolve() });
      if (mine !== page) { await drop(token); throw new Error('the page that asked for it is gone'); }
      return token;
    },
    piece: (token, bytes) => { const w = get(token); return inLine(w, async () => { for (let at = 0; at < bytes.length;) at += (await w.handle.write(bytes, at)).bytesWritten; w.size += bytes.length; }); },
    end: async (token, size, about) => {
      const w = get(token);
      try {
        return await inLine(w, async () => {
          if (w.size !== size) throw new Error('not all of it arrived');
          await w.handle.sync(); await w.handle.close(); await fs.promises.rename(w.temp, w.target);
          open.delete(token); forget(w.temp);
          const s = await fs.promises.stat(w.target); return w.done({ size: s.size, modified: Math.round(s.mtimeMs) }, about);
        });
      } catch (err) { await drop(token).catch(() => {}); throw err; }
    },
    drop,
    dropAll: () => { page++; return Promise.all([...open.keys()].map(t => drop(t).catch(() => {}))); },
    /** At the start: what a crash left. A folder that is not there now (a drive taken out) is tried again next time. */
    clear: () => {
      const stay = left().filter((f) => { if (!/^~[0-9a-f]{24}\.gsx-part$/.test(path.basename(f))) return false; try { fs.rmSync(f, { force: true }); return !fs.existsSync(path.dirname(f)); } catch { return true; } });
      if (stay.length !== left().length) { store.data.unfinished = stay; store.save(); }
    },
  };
};

module.exports = { makeWriter };
