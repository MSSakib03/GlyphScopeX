// The model fonts: open fonts whose letters stand pale behind the canvas. They lie beside the app (public/models), each comes only
// when it is wanted, and stays on this device after that, in a store of its own. East Asian fonts come in slices of about a
// hundred signs: only the slice with the letter in hand, then those of the next letters.
//
// Nothing here runs while the hand draws: a font is made ready after the gesture (gesture.js). The letters are only ever shown as
// text; no outline of a model gets into a project.

import { useSyncExternalStore } from 'react';
import { afterGesture } from './gesture';

const STORE = 'gsx-models-1'; // (not "glyphscopex-…": a new version of the app clears those)
const SITE = 'https://glyphscopex.vercel.app/'; // the desktop app carries the small files; slices come from the site and stay in the browser's own store
const local = () => typeof location !== 'undefined' && location.protocol === 'file:';
const urlOf = (path) => new URL(`models/${path}`, local() && path.includes('/') && !path.endsWith('.json') ? SITE : document.baseURI).href;

let FILES = null; let filesComing = null;
/** The list of models: each with its file, licence and characters. Comes with the first model. */
export const modelList = () => (filesComing ||= import('../data/modelFiles.json').then((m) => { FILES = m.default; if (!bringing) tell(); return FILES; }).catch((e) => { filesComing = null; throw e; }));
let bringing = 0; // (a font is on its way: the page is told once, when it is there, not for the list as well)
export const modelInfo = (key) => FILES?.[key] || null;

// --- who listens ---------------------------------------------------------------------------------------
let version = 0; const ears = new Set(); let telling = false;
const tell = () => { if (telling) return; telling = true; afterGesture(() => { telling = false; version++; ears.forEach(f => f()); }); };
const listen = (f) => { ears.add(f); return () => ears.delete(f); };
/** A number that changes whenever a model has come (or could not come). */
export const useModels = () => useSyncExternalStore(listen, () => version, () => 0);
export const modelsVersion = () => version;

// --- files ---------------------------------------------------------------------------------------------
const kept = async () => { try { return await globalThis.caches?.open(STORE); } catch { return null; } };
/** A file of the models, from this device or else from the site; kept once it came. */
const fileOf = async (path, priority = 'auto') => {
  const url = urlOf(path); const store = await kept(); const had = await store?.match(url).catch(() => null); if (had) return had;
  const res = await fetch(url, { priority }); if (!res.ok) throw new Error(`${path}: ${res.status}`);
  if (store) await store.put(url, res.clone()).catch(() => { /* no room left: it is used all the same */ }); return res;
};
/** Whether a file is on this device already. */
const isKept = async (path) => { const s = await kept(); return !!(await s?.match(urlOf(path)).catch(() => null)); };

const ranges = new Map(); // a packed list → [[from, to], …]
const unpack = (text) => { let r = ranges.get(text); if (!r) { r = text.split(',').map((x) => { const [a, b = a] = x.split('-'); return [parseInt(a, 36), parseInt(b, 36)]; }); ranges.set(text, r); } return r; };
const inRanges = (r, cp) => { let lo = 0; let hi = r.length - 1; while (lo <= hi) { const m = (lo + hi) >> 1; if (cp < r[m][0]) hi = m - 1; else if (cp > r[m][1]) lo = m + 1; else return true; } return false; };
const passes = (c) => { const n = c.codePointAt(0); return n <= 32 || n === 0xA0 || n === 0x25CC || (n >= 0x200B && n <= 0x200F) || (n >= 0x2060 && n <= 0x2064) || (n >= 0xFE00 && n <= 0xFE0F); }; // (nothing a font must have)
const lettersOf = (text) => [...new Set(text)].filter(c => !passes(c)).map(c => c.codePointAt(0));

const faces = new Map(); // key or "key/slice" → { state: 'coming' | 'ready' | 'failed', at }
/** The files of accents a text needs besides the font's main file (latin-ext, vietnamese): [[id, file, ranges], …]; null when one of its letters is in none. */
const morePartsFor = (key, text) => { const f = FILES[key]; const main = unpack(f.has); const need = new Set(); for (const cp of lettersOf(text)) { if (inRanges(main, cp)) continue; const part = f.more?.find(m => inRanges(unpack(m.has), cp)); if (!part) return null; need.add(part); } return [...need].map(m => [`${key}/${m.file}`, m.file, m.has]); };
const slices = new Map(); // key → [[slice, ranges], …] once its table is here
/** The name a model has as a font of the page. */
export const familyOf = (key) => `gsx-model-${key.replace(/[^a-z0-9]+/g, '-')}`;

const makeFace = async (id, key, path, range) => {
  const had = faces.get(id); if (had && (had.state !== 'failed' || Date.now() - had.at < 15000)) return had.coming; const row = { state: 'coming', at: Date.now() }; faces.set(id, row);
  row.coming = (async () => {
    let made = null;
    try {
      const own = {}; if (range) own.unicodeRange = unpack(range).map(([a, b]) => (a === b ? `U+${a.toString(16)}` : `U+${a.toString(16)}-${b.toString(16)}`)).join(',');
      if (local()) made = await new FontFace(familyOf(key), `url("${urlOf(path)}")`, own).load();
      else { const blob = URL.createObjectURL(await (await fileOf(path)).blob()); try { made = await new FontFace(familyOf(key), `url("${blob}")`, own).load(); } finally { URL.revokeObjectURL(blob); } }
      await new Promise((ok) => { afterGesture(ok); }); document.fonts.add(made); row.state = 'ready';
    } catch { row.state = 'failed'; row.at = Date.now(); } tell();
  })(); return row.coming;
};
const tableOf = async (key) => {
  if (slices.has(key)) return slices.get(key); const f = FILES[key]; const list = (await (await fileOf(`${f.dir}/slices.json`)).json()).map(([n, r]) => [n, r, unpack(r)]); slices.set(key, list); return list;
};
const slicesFor = (list, text) => { const need = new Set(); lettersOf(text).forEach((cp) => { const s = list.find(x => inRanges(x[2], cp)); if (s) need.add(s); }); return [...need]; };

/** Bring what a text needs of a model. Resolves when it is there, or when it cannot come. */
export const bringModel = async (key, text = '') => {
  bringing++;
  try {
    await modelList(); const f = FILES[key]; if (!f) return false; if (f.file) {
      const more = morePartsFor(key, text) || []; await Promise.all([makeFace(key, key, f.file, f.more && f.has), ...more.map(([id, path, has]) => makeFace(id, key, path, has))]); return [key, ...more.map(m => m[0])].every(id => faces.get(id)?.state === 'ready');
    }
    const need = slicesFor(await tableOf(key), text); await Promise.all(need.map(([n, r]) => makeFace(`${key}/${n}`, key, `${f.dir}/${n}.woff2`, r))); return need.every(([n]) => faces.get(`${key}/${n}`)?.state === 'ready');
  } catch { if (!faces.has(key)) faces.set(key, { state: 'failed', at: Date.now() }); tell(); return false; } finally { bringing--; }
};
/**
 * How a text stands with a model: 'ready'; 'coming'; 'failed' (not on this device, and it could not be fetched); 'lacks' (the
 * font has no such letter); 'asleep' (nobody asked for it yet).
 */
export const modelState = (key, text) => {
  const f = FILES?.[key]; if (!f) return filesComing ? 'coming' : 'asleep'; const cps = lettersOf(text);
  if (f.file) { const more = morePartsFor(key, text); if (!more) return 'lacks'; const all = [key, ...more.map(m => m[0])].map(id => faces.get(id)?.state || 'asleep'); return ['failed', 'asleep', 'coming'].find(s => all.includes(s)) || 'ready'; }
  const list = slices.get(key); if (!list) return faces.get(key)?.state === 'failed' ? 'failed' : 'asleep';
  if (cps.some(cp => !list.some(x => inRanges(x[2], cp)))) return 'lacks'; const states = slicesFor(list, text).map(([n]) => faces.get(`${key}/${n}`)?.state || 'asleep');
  return ['failed', 'asleep', 'coming'].find(s => states.includes(s)) || 'ready';
};

/** The letters of a text that a model has not. */
export const lackedBy = (key, text) => { const f = FILES?.[key]; if (!f) return ''; const has = f.file ? [f.has, ...(f.more || []).map(m => m.has)].map(unpack) : (slices.get(key) || []).map(x => x[2]); return lettersOf(text).filter(cp => !has.some(r => inRanges(r, cp))).map(cp => String.fromCodePoint(cp)).join(' '); };

/** Whether a model has the dotted circle a mark stands on. */
export const hasCircle = (key) => { const f = FILES?.[key]; return !!f && (f.file ? inRanges(unpack(f.has), 0x25CC) : (slices.get(key) || []).some(x => inRanges(x[2], 0x25CC))); };

// --- ahead of need -------------------------------------------------------------------------------------
/** A line that is paid by the byte, or a slow one: only what is asked for is fetched. */
export const sparing = () => { const c = globalThis.navigator?.connection; return !!c && (c.saveData || /(^|-)[23]g$/.test(c.effectiveType || '')); };
const idle = () => new Promise((ok) => { (globalThis.requestIdleCallback || ((f) => setTimeout(f, 200)))(() => afterGesture(ok), { timeout: 4000 }); });
let line = Promise.resolve(); const asked = new Set();
/** Put files on this device, one after another while nothing else happens. `text`: for sliced fonts, the letters that will be wanted. */
export const fetchAhead = (keys, text = '') => {
  line = line.then(async () => {
    try { await modelList(); } catch { return; }
    for (const key of keys) {
      const f = FILES[key]; if (!f) continue; let paths = f.file ? [f.file, ...(text && morePartsFor(key, text) || []).map(m => m[1])] : []; if (f.dir) { if (!text) continue; try { paths = slicesFor(await tableOf(key), text).map(([n]) => `${f.dir}/${n}.woff2`); } catch { return; } }
      for (const p of paths) { if (asked.has(p)) continue; asked.add(p); await idle(); try { if (!(await isKept(p))) await (await fileOf(p, 'low')).arrayBuffer(); } catch { asked.delete(p); return; /* offline: it comes when it is asked for */ } }
    }
  }); return line;
};
/** The few that come by themselves once the page has nothing to do: Latin, Bangla and Devanagari. */
export const FIRST_MODELS = ['source-sans-3|latin', 'eb-garamond|latin', 'hind-siliguri|bengali', 'tiro-bangla|bengali', 'mukta|devanagari'];
export const startModels = () => { if (local() || sparing() || !globalThis.caches) return; setTimeout(() => fetchAhead(FIRST_MODELS), 6000); };

// --- a font of one's own as the model ------------------------------------------------------------------
const OWN = 'own/';
/** Keep a font of the user's on this device as a model: { id, name }. It never leaves the device and is not put into the project. */
export const keepOwnModel = async (file) => {
  const bytes = await file.arrayBuffer(); const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].slice(0, 8).map(b => b.toString(16).padStart(2, '0')).join(''); const id = `${OWN}${hash}`;
  const face = await new FontFace(familyOf(id), bytes.slice(0)).load(); document.fonts.add(face); faces.set(id, { state: 'ready', at: Date.now() }); const store = await kept(); await store?.put(urlOf(id), new Response(bytes)).catch(() => { /* for this visit only */ }); tell(); return { id, name: file.name.replace(/\.(ttf|otf|woff2?|ttc)$/i, '') };
};
/** Bring a kept font of one's own back; false when it is not on this device. */
export const bringOwnModel = async (id) => {
  if (faces.get(id)) return faces.get(id).state === 'ready'; faces.set(id, { state: 'coming', at: Date.now() });
  try { const had = await (await kept())?.match(urlOf(id)); if (!had) throw new Error('not here'); const face = await new FontFace(familyOf(id), await had.arrayBuffer()).load(); await new Promise((ok) => { afterGesture(ok); }); document.fonts.add(face); faces.set(id, { state: 'ready', at: Date.now() }); } catch { faces.set(id, { state: 'failed', at: Date.now() }); }
  tell(); return faces.get(id).state === 'ready';
};
export const ownState = (id) => faces.get(id)?.state || 'asleep';
/** For tests. */
export const setModelFiles = (files) => { FILES = files; filesComing = Promise.resolve(files); };

/** The faces a text needs of a model as CSS with the fonts inside, for a page that is printed or saved by itself. */
export const faceCss = async (key, text) => {
  try {
    await modelList(); const f = FILES[key]; const css = (has) => unpack(has).map(([a, b]) => `U+${a.toString(16)}-${b.toString(16)}`).join(','); const list = f.file ? [[f.file, null], ...(morePartsFor(key, text) || []).map(([, path, has]) => [path, css(has)])] : slicesFor(await tableOf(key), text).map(([n, r]) => [`${f.dir}/${n}.woff2`, css(r)]);
    return (await Promise.all(list.map(async ([path, range]) => { const bytes = new Uint8Array(await (await fileOf(path)).arrayBuffer()); let s = ''; for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192)); return `@font-face{font-family:"${familyOf(key)}";src:url(data:font/woff2;base64,${btoa(s)}) format("woff2")${range ? `;unicode-range:${range}` : ''}}`; }))).join('');
  } catch { return ''; }
};
