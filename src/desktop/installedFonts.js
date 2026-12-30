// The fonts installed on this computer: from the desktop app, or from a browser that can list them (Chrome and Edge, `queryLocalFonts`).
import { desktop, inElectron } from './desktop';

export const canListFonts = () => !!desktop() || (typeof window !== 'undefined' && typeof window.queryLocalFonts === 'function' && !inElectron());

/** Every font: [{ key, family, style, postscript, open }], by family. `open()` gives { name, bytes }. In a browser right after a press: it asks for leave. */
export const listFonts = async () => {
  let list;
  if (desktop()) {
    list = (await desktop().fonts.list()).map((f, i) => ({ key: `${f.id}-${i}`, family: f.family, style: f.style, postscript: f.postscript, open: () => desktop().fonts.read(f.id) }));
  } else {
    const no = () => new Error('the browser was not given leave to list them. Allow “Fonts” for this page in the browser’s site settings, then try again');
    let got; try { got = await window.queryLocalFonts(); } catch (err) { throw ['NotAllowedError', 'SecurityError'].includes(err?.name) ? no() : err; }
    // (some browsers give an empty list in the place of a refusal)
    if (!got.length) throw no();
    list = got.map((f, i) => ({ key: `${f.postscriptName}-${i}`, family: f.family, style: f.style, postscript: f.postscriptName, open: async () => ({ name: f.fullName || f.postscriptName, bytes: new Uint8Array(await (await f.blob()).arrayBuffer()) }) }));
  }
  const by = new Intl.Collator('en', { numeric: true, sensitivity: 'base' }); return list.sort((a, b) => by.compare(a.family, b.family) || by.compare(a.style, b.style));
};

/** Those that hold every word of the search in family or style. */
export const matching = (list, words) => { const l = words.normalize('NFC').toLowerCase().split(/\s+/).filter(Boolean); return l.length ? list.filter((f) => { const s = `${f.family} ${f.style} ${f.postscript}`.normalize('NFC').toLowerCase(); return l.every(w => s.includes(w)); }) : list; };

/** The one font of the list as a file, as if it had been picked. Out of a collection (TTC) comes that font alone. */
export const fontFile = async (font) => {
  const { name, bytes } = await font.open(); const tag = String.fromCharCode(...bytes.subarray(0, 4)); let data = bytes; let end = tag === 'OTTO' ? 'otf' : 'ttf'; let called = name.replace(/\.(ttf|otf|ttc|otc)$/i, '');
  if (tag === 'ttcf') {
    const { decodeFontFile } = await import('../utils/fontLoader'); const { openTypeNames } = await import('./sfntName');
    const faces = await decodeFontFile(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), 'ttc');
    const face = faces.find(f => openTypeNames(f.buffer).postscript === font.postscript) || faces[0]; if (!face) throw new Error('the collection holds no fonts');
    data = new Uint8Array(face.buffer); end = data[0] === 0x4F ? 'otf' : 'ttf'; called = `${font.family} ${font.style}`;
  }
  return new File([data], `${called.replace(/[\\/:*?"<>|]+/g, '-')}.${end}`, { type: `font/${end}` });
};
