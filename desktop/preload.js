// The only way from the page to the computer: a few named calls, each answered (and checked) by bridge.js in the main process.
// Every call gives { value } or { error: { name, message } }; src/desktop/desktop.js turns that into a value or an Error.
const { contextBridge, ipcRenderer } = require('electron');

const call = (name) => (...given) => ipcRenderer.invoke(`desktop:${name}`, ...given);

contextBridge.exposeInMainWorld('desktop', {
  about: call('about'),
  // the font on trial in the other programs of this computer (trialFonts.js)
  trial: { list: call('trial:list'), name: call('trial:name'), put: call('trial:put'), take: call('trial:take') },
  // a file the person chose, written again and again (places.js)
  files: { choose: call('files:choose'), stamp: call('files:stamp'), begin: call('files:begin') },
  // a folder the person chose, for the UFO as files (folders.js)
  folder: { choose: call('folder:choose'), read: call('folder:read'), write: call('folder:write'), remove: call('folder:remove') },
  // the automatic backup (backup.js)
  backup: { state: call('backup:state'), choose: call('backup:choose'), set: call('backup:set'), off: call('backup:off'), show: call('backup:show'), begin: call('backup:begin') },
  // what goes into a file that was begun by files.begin or backup.begin
  write: { piece: call('write:piece'), end: call('write:end'), drop: call('write:drop') },
  // projects opened by a double click: `on` says that there are some, `take` gives them
  opened: { take: call('opened:take'), on: (fn) => { const hear = () => fn(); ipcRenderer.on('desktop:opened', hear); return () => ipcRenderer.removeListener('desktop:opened', hear); } },
  // the fonts installed on this computer (installedFonts.js)
  fonts: { list: call('fonts:list'), read: call('fonts:read') },
});
