// Writing into a file the person chose, again and again. Everything that needs it goes through this narrow interface, so that another writer
// (the desktop app's own) can stand in the place of the browser's:
//   can()                 whether files can be written at all
//   choose(name)          the person picks a file, offered under that name → a place, or null when they pick none
//   nameOf(place)         what to call it
//   allow(place)          may it be written now? asks the person where that is needed → true or false
//   stamp(place)          { size, modified } of the file as it is on the disk, or null when it is no longer there
//   write(place, blob)    the whole file anew, all of it or nothing → its new stamp
// A place is whatever the writer likes, as long as IndexedDB can keep it. `choose` and `allow` go right after a press: browsers want that.

const browserWriter = {
  // (the desktop app's window refuses this way of writing: main.js)
  can: () => typeof window !== 'undefined' && typeof window.showSaveFilePicker === 'function' && !/Electron/i.test(navigator.userAgent || ''),
  choose: async (name) => {
    try { return await window.showSaveFilePicker({ suggestedName: name, id: 'gsx', types: [{ description: 'GlyphScopeX project', accept: { 'application/json': ['.gsx'] } }] }); } catch (err) { if (err?.name === 'AbortError') return null; throw err; }
  },
  nameOf: (place) => place.name,
  allow: async (place) => { const how = { mode: 'readwrite' }; return (await place.queryPermission?.(how) ?? 'granted') === 'granted' || await place.requestPermission(how) === 'granted'; },
  stamp: async (place) => { try { const f = await place.getFile(); return { size: f.size, modified: f.lastModified }; } catch (err) { if (err?.name === 'NotFoundError') return null; throw err; } },
  write: async (place, blob) => {
    // (the browser writes beside the file and puts it in its place on close(): until then the old one stands untouched)
    const out = await place.createWritable();
    try { await out.write(blob); } catch (err) { try { await out.abort(); } catch { /* it is given up either way */ } throw err; }
    await out.close(); const now = await browserWriter.stamp(place);
    if (!now || now.size !== blob.size) throw Object.assign(new Error('it did not arrive whole on the disk. Save to another file'), { code: 'cut' });
    return now;
  },
};

let writer = browserWriter;
export const fileWriter = () => writer;
/** Put another writer in its place; without one the browser's is back. */
export const setFileWriter = (w) => { writer = w || browserWriter; };
