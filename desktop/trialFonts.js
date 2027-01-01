// A font on trial in the other programs of this Windows: put in for this person alone, without an administrator, and taken away again. Its files are known by
// their name, so that nothing has to be remembered: what a crash or another copy of the app left behind is found in the folder and in the registry.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { namesInBytes, namesInFile } = require('./fontNames');

const OURS = /^GlyphScopeX-trial-([0-9a-f]{16})\.(?:ttf|otf)$/;
const TRIAL = /\bTrial(?: \d+)?$/;
const MOST = 64 * 1024 * 1024;
const LONGEST = 31; // letters in a family name: Windows cuts off what is longer
const same = (s) => s.normalize('NFC').trim().toLowerCase();

/** A folder as Windows itself writes it: it may be reached by a short name (MYNAME~1) or through a link, another time by another. */
const realDir = (dir) => { let d = path.resolve(dir); try { d = fs.realpathSync.native(d); } catch { /* not there: as it is written */ } return d.toLowerCase(); };

/** @param allow  (the font's name) => Promise<boolean>: the person's word that it may be put in, asked before anything is done */
const makeTrialFonts = ({ folder, windows, installed, allow }) => {
  let line = Promise.resolve(); const inLine = (task) => { const next = line.then(task); line = next.catch(() => {}); return next; };
  const oursAt = (file) => { const m = OURS.exec(path.basename(file)); return m && realDir(path.dirname(file)) === realDir(folder()) ? m[1] : null; };

  /** What is here of ours: `fonts` stand in Windows and on the disk; `values` are all values of ours in the registry. */
  const look = async (own = null) => {
    let names = []; try { names = (await fs.promises.readdir(folder())).filter(n => OURS.test(n)); } catch (err) { if (err.code !== 'ENOENT') throw err; }
    const values = (own || (await windows.list()).own).filter(v => v.file && oursAt(v.file)); const by = new Map(values.map(v => [oursAt(v.file), v])); const fonts = []; const loose = [];
    for (const n of names) {
      const file = path.join(folder(), n); const id = OURS.exec(n)[1]; const value = by.get(id);
      if (!value) { loose.push(file); continue; } // (put in halfway, or taken away while a program still held it)
      const [f] = (await namesInFile(file).catch(() => null)) || []; const s = await fs.promises.stat(file).catch(() => null);
      fonts.push({ id, value, family: f?.family || value.name.replace(/ \(TrueType\)$/, ''), style: f?.style || '', at: s ? Math.round(s.mtimeMs) : 0 });
    }
    const here = new Set(names.map(n => OURS.exec(n)[1]));
    return { fonts, loose, dead: values.filter(v => !here.has(oursAt(v.file))) };
  };
  const erase = async (files) => { let held = 0; for (const f of files) { if (!oursAt(f)) continue; try { await fs.promises.rm(f, { force: true }); } catch { held++; } } return held; };
  /** Clear what is half there, then say what is on trial. `held`: files a program still holds; they go another time. */
  const swept = async (own = null) => {
    const now = await look(own); const held = await erase(now.loose); if (now.dead.length) await windows.change({ take: now.dead });
    return { fonts: now.fonts, held };
  };
  const shown = ({ fonts, held }) => ({ fonts: fonts.map(({ id, family, style, at }) => ({ id, family, style, at })).sort((a, b) => b.at - a.at), held });
  /** The names of every font of this computer that is not one of ours. */
  const others = async () => new Set((await installed.scan()).filter(f => !oursAt(f.file)).flatMap(f => f.faces.flatMap(x => x.records.filter(r => [1, 4, 6, 16, 18, 21].includes(r.id)).map(r => same(r.value)))));
  const free = (names, family) => ![...names].some(n => n === same(family) || n.startsWith(`${same(family)} `));

  return {
    list: () => inLine(async () => shown(await swept())),
    /** The family name a font goes on trial under: its own with "Trial" behind it, and a number where a font of that name is installed. `room`: letters its style takes in the name. */
    name: async (family, room) => {
      const names = await others(); const base = family.replace(/\s+/g, ' ').trim() || 'Font';
      for (let k = 1; k < 1000; k++) {
        const end = k > 1 ? ` Trial ${k}` : ' Trial'; const chars = [...base]; while (chars.join('').length > Math.max(1, LONGEST - end.length - room)) chars.pop();
        const name = `${chars.join('').trim()}${end}`; if (free(names, name)) return name;
      }
      throw new Error('no free name was found');
    },
    /** null: the person did not want it, and nothing was done. */
    put: (bytes) => inLine(async () => {
      if (bytes.length > MOST) throw new Error('the font is too large');
      const faces = await namesInBytes(bytes).catch(() => null); const f = faces?.length === 1 ? faces[0] : null; if (!f || !f.family) throw new Error('this is not a font');
      // nothing goes in that another program could take for a font that is installed
      const plain = f.records.filter(r => [1, 4, 16, 18, 21].includes(r.id)); const names = await others();
      if (!TRIAL.test(f.family) || !plain.every(r => r.value === f.family || r.value.startsWith(`${f.family} `)) || !f.records.filter(r => [3, 6, 20, 25].includes(r.id)).every(r => /Trial/.test(r.value))) throw new Error('its names do not say that it is on trial');
      if (!free(names, f.family) || f.records.some(r => [4, 6].includes(r.id) && names.has(same(r.value)))) throw new Error('a font of this name is installed already');
      if (!(await allow(f.style && f.style !== 'Regular' ? `${f.family} ${f.style}` : f.family))) return null;
      const before = await swept(); const old = before.fonts.filter(x => same(x.family) === same(f.family) && same(x.style) === same(f.style));
      const id = crypto.randomBytes(8).toString('hex'); const file = path.join(folder(), `GlyphScopeX-trial-${id}.${bytes[0] === 0x4F ? 'otf' : 'ttf'}`);
      await fs.promises.mkdir(folder(), { recursive: true });
      const value = { name: `${f.full || `${f.family} ${f.style}`} (TrueType)`, file }; let told; let own;
      try { await fs.promises.writeFile(file, bytes, { flag: 'wx' }); ({ told, own } = await windows.change({ take: old.map(x => x.value), put: value })); }
      catch (err) {
        // its value may stand all the same: no value may be left without its file. Where that can't be made sure, the file stays, and the list shows it to be taken away
        const clear = await windows.change({ take: [value] }).then(() => true, () => !err.unsure); if (clear) await fs.promises.rm(file, { force: true }).catch(() => {}); throw err;
      }
      return { ...shown(await swept(own)), id, told, again: old.length > 0 };
    }),
    /** Take away the fonts of these numbers, or all of them (null). */
    take: (ids) => inLine(async () => {
      const { fonts, held } = await swept(); const go = fonts.filter(f => !ids || ids.includes(f.id));
      return shown(go.length ? await swept((await windows.change({ take: go.map(f => f.value) })).own) : { fonts, held });
    }),
  };
};

module.exports = { makeTrialFonts, TRIAL };
