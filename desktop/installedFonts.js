// The fonts installed on this computer: those in the two font folders of Windows and those the registry names elsewhere.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { namesInFile } = require('./fontNames');

const FONT = /\.(ttf|otf|ttc|otc)$/i;
const MOST = 256 * 1024 * 1024; // bytes of one file handed to the page

/** `folders`: where to look; `known()`: files named elsewhere ([path]). */
const makeInstalledFonts = ({ folders, known = async () => [] }) => {
  const read = new Map(); // path → { stamp, faces }: a file is read again only when it changed
  const byId = new Map(); // what was listed: the page asks by number
  const key = (file) => (process.platform === 'win32' ? file.toLowerCase() : file);
  const files = async () => {
    const out = new Map(); const add = (f) => { if (FONT.test(f)) out.set(key(f), f); };
    for (const dir of folders()) { try { (await fs.promises.readdir(dir, { withFileTypes: true })).forEach((e) => { if (!e.isDirectory()) add(path.join(dir, e.name)); }); } catch { /* no such folder */ } }
    const first = folders()[0]; (await known().catch(() => [])).forEach((f) => { if (f) add(path.isAbsolute(f) ? path.normalize(f) : path.join(first, f)); });
    return [...out.values()];
  };
  const facesOf = async (file) => {
    try {
      const s = await fs.promises.stat(file); if (!s.isFile()) return null; const stamp = `${s.size}|${s.mtimeMs}`; const had = read.get(file); if (had?.stamp === stamp) return had.faces;
      const faces = await namesInFile(file).catch(() => null); read.set(file, { stamp, faces }); return faces;
    } catch { return null; }
  };
  /** [{ file, faces: [{ family, style, full, postscript, records }] }] */
  const scan = async () => {
    const list = await files(); const out = new Array(list.length); let next = 0;
    await Promise.all(Array.from({ length: 8 }, async () => { while (next < list.length) { const i = next++; const faces = await facesOf(list[i]); if (faces?.length) out[i] = { file: list[i], faces }; } }));
    return out.filter(Boolean);
  };
  return {
    scan,
    /** What the page shows: [{ id, family, style, postscript, fileName }], one for each font of each file. */
    list: async () => {
      const found = await scan(); byId.clear();
      return found.flatMap(({ file, faces }) => {
        const id = crypto.createHash('sha256').update(key(file)).digest('hex').slice(0, 24); byId.set(id, file);
        return faces.map(f => ({ id, family: f.family || path.parse(file).name, style: f.style, postscript: f.postscript, fileName: path.basename(file) }));
      });
    },
    read: async (id) => {
      const file = byId.get(id); if (!file) throw new Error('this font is not in the list');
      const s = await fs.promises.stat(file); if (s.size > MOST) throw new Error('this file is too large');
      return { name: path.basename(file), bytes: new Uint8Array(await fs.promises.readFile(file)) };
    },
  };
};

module.exports = { makeInstalledFonts };
