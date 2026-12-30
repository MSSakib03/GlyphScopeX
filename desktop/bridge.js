// The calls of the page (preload.js), each with a check of what comes in. The page is asked for numbers, names and bytes; inside a folder the person chose it names files by their path there
// (folders.js), else it never names one.
const path = require('path');
const fs = require('fs');
const { openStore } = require('./store');
const { makeWriter } = require('./writer');
const { makePlaces } = require('./places');
const { makeFolders, goodPath } = require('./folders');
const { makeBackup } = require('./backup');
const { makeInstalledFonts } = require('./installedFonts');
const { makeTrialFonts } = require('./trialFonts');
const { windowsFonts } = require('./windowsFonts');

const PIECE = 16 * 1024 * 1024; // bytes in one call
const MOST_OPENED = 1024 * 1024 * 1024;

// what may come in
const text = (most) => (v) => typeof v === 'string' && v.length > 0 && v.length <= most;
const number = (most) => (v) => Number.isSafeInteger(v) && v >= 0 && v <= most;
const flag = (v) => typeof v === 'boolean';
const bytes = (most) => (v) => v instanceof Uint8Array && v.byteLength > 0 && v.byteLength <= most;
const id = (n) => (v) => typeof v === 'string' && v.length === n && /^[0-9a-f]+$/.test(v);
const orNone = (test) => (v) => v === null || test(v);
const listOf = (test, most) => (v) => Array.isArray(v) && v.length <= most && v.every(test);
const shape = (keys) => (v) => !!v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === Object.keys(keys).length && Object.entries(keys).every(([k, test]) => Object.hasOwn(v, k) && test(v[k]));

// the names the page knows a fault by are those a browser gives
const FAULTS = { ENOSPC: 'QuotaExceededError', EDQUOT: 'QuotaExceededError', EACCES: 'NotAllowedError', EPERM: 'NotAllowedError', EROFS: 'NotAllowedError', EBUSY: 'NoModificationAllowedError', ENOENT: 'NotFoundError', ENOTDIR: 'NotFoundError' };
const faultOf = (err) => ({ name: FAULTS[err?.code] || 'Error', message: String(err?.message || err).slice(0, 400) });

/** The project files among what the app was started with (a double click on a .gsx gives its path). */
const projectsAmong = (argv, folder) => argv.slice(1).filter(a => typeof a === 'string' && !a.startsWith('-') && /\.gsx$/i.test(a)).map(a => path.resolve(folder || '.', a)).filter((f) => { try { return fs.statSync(f).isFile(); } catch { return false; } });

/**
 * Whether a font may go on trial into the other programs. Asked by Windows' own box, which the page can't press, before the first one since the app was started; a yes holds
 * until it is closed. The name comes out of the font: letters that can't be seen or turn the line round are left out, and it is cut.
 */
const askTrial = ({ dialog, getWindow }) => {
  let yes = false;
  return async (name) => {
    if (yes) return true; const shown = [...name.replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '')].slice(0, 80).join('');
    const { response } = await dialog.showMessageBox(getWindow(), { type: 'question', title: 'GlyphScopeX', message: `Put the font “${shown}” into the other programs of this computer?`, detail: 'Word and the others can use it until you take it away again: Export › Try on this computer. GlyphScopeX asks this once, until it is closed.', buttons: ['Put it in', 'Cancel'], defaultId: 1, cancelId: 1, noLink: true });
    yes = response === 0; return yes;
  };
};

/** Where things are on this Windows. (Another place, and other registry keys, when it is only tried out.) */
const realPlaces = (app) => {
  const local = process.env.LOCALAPPDATA || path.join(app.getPath('home'), 'AppData', 'Local'); const own = path.join(local, 'Microsoft', 'Windows', 'Fonts');
  return { trialFolder: own, fontFolders: [path.join(process.env.SystemRoot || 'C:\\Windows', 'Fonts'), own], windows: windowsFonts() };
};

/**
 * @param trusted  (event) => whether a call comes from the app's own page
 * @param getWindow  () => the window, for the dialogs and to tell the page of projects to open
 * @param places  see `realPlaces`
 */
const startBridge = ({ app, ipcMain, dialog, shell, trusted, getWindow, places = realPlaces(app), platform = process.platform }) => {
  const store = openStore(path.join(app.getPath('userData'), 'desktop.json')); const documents = () => { try { return app.getPath('documents'); } catch { return app.getPath('home'); } };
  const writer = makeWriter(store); try { writer.clear(); } catch (err) { console.error(err); }
  const files = makePlaces({ store, writer, dialog, documents }); const folders = makeFolders({ store, places: files, dialog, documents }); const backup = makeBackup({ store, writer, dialog, shell, documents });
  const onWindows = platform === 'win32';
  const installed = makeInstalledFonts({ folders: () => places.fontFolders, known: async () => { const { own, machine } = await places.windows.list({ machine: true }); return [...machine, ...own].map(v => v.file); } });
  const trial = makeTrialFonts({ folder: () => places.trialFolder, windows: places.windows, installed, allow: askTrial({ dialog, getWindow }) });
  const forWindows = (fn) => (...a) => { if (!onWindows) throw new Error('this is for Windows only'); return fn(...a); };
  const waiting = []; // paths of projects to open

  const calls = {
    about: [[], () => ({ version: app.getVersion(), windows: onWindows })],
    'trial:list': [[], forWindows(() => trial.list())],
    'trial:name': [[text(400), number(24)], forWindows((family, room) => trial.name(family, room))],
    'trial:put': [[bytes(64 * 1024 * 1024)], forWindows((b) => trial.put(b))],
    'trial:take': [[orNone(listOf(id(16), 1000))], forWindows((ids) => trial.take(ids))],
    'files:choose': [[text(400)], (name) => files.choose(getWindow(), name)],
    'files:stamp': [[id(24)], (place) => files.stamp(place)],
    'files:begin': [[id(24)], (place) => files.begin(place)],
    'folder:choose': [[], () => folders.choose(getWindow())],
    'folder:read': [[id(24), goodPath], (place, inside) => folders.read(place, inside)],
    'folder:write': [[id(24), goodPath, (v) => v instanceof Uint8Array && v.byteLength <= 256 * 1024 * 1024], (place, inside, b) => folders.write(place, inside, b)],
    'folder:remove': [[id(24), goodPath], (place, inside) => folders.remove(place, inside)],
    'backup:state': [[], () => backup.state()],
    'backup:choose': [[], () => backup.choose(getWindow())],
    'backup:set': [[shape({ every: number(1e6), keep: number(1000) })], (s) => backup.set(s)],
    'backup:off': [[], () => backup.off()],
    'backup:show': [[], () => backup.show()],
    'backup:begin': [[], () => backup.begin()],
    'write:piece': [[id(24), bytes(PIECE)], async (token, b) => { await writer.piece(token, b); return true; }],
    'write:end': [[id(24), number(Number.MAX_SAFE_INTEGER), shape({ whole: flag })], (token, size, about) => writer.end(token, size, about)],
    'write:drop': [[id(24)], async (token) => { await writer.drop(token); return true; }],
    'opened:take': [[], async () => {
      const out = [];
      for (const file of waiting.splice(0)) {
        try {
          const s = await fs.promises.stat(file); if (s.size > MOST_OPENED) throw new Error('it is too large');
          out.push({ place: files.remember(file), name: path.basename(file), bytes: new Uint8Array(await fs.promises.readFile(file)), stamp: { size: s.size, modified: Math.round(s.mtimeMs) } });
        } catch (err) { out.push({ name: path.basename(file), error: faultOf(err) }); }
      }
      return out;
    }],
    'fonts:list': [[], forWindows(() => installed.list())],
    'fonts:read': [[id(24)], forWindows((font) => installed.read(font))],
  };
  for (const [name, [checks, fn]] of Object.entries(calls)) {
    ipcMain.handle(`desktop:${name}`, async (event, ...given) => {
      try {
        if (!trusted(event)) throw new Error('this page may not ask for this');
        if (given.length !== checks.length || !checks.every((ok, i) => ok(given[i]))) throw new Error(`the call ${name} was given something else than it takes`);
        return { value: await fn(...given) };
      } catch (err) { console.error(`desktop:${name}`, err?.message || err); return { error: faultOf(err) }; }
    });
  }
  return {
    /** What the app was started with, here or by a second start: projects among it are opened. */
    open: (argv, folder) => { const list = projectsAmong(argv, folder); if (!list.length) return; waiting.push(...list); getWindow()?.webContents.send('desktop:opened'); },
    /** The page is gone (loaded again, or its window closed): what it was writing is given up. */
    pageGone: () => { writer.dropAll().catch(() => {}); },
  };
};

module.exports = { startBridge, projectsAmong, realPlaces };
