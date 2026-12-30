const { app, BrowserWindow, shell, session, ipcMain, dialog } = require('electron');
const { fileURLToPath } = require('url');
const path = require('path');
const { startBridge } = require('./desktop/bridge');

const DEV_SERVER_URL = process.env.VITE_DEV_SERVER_URL || 'http://localhost:5173';

const APP_PAGE = path.join(__dirname, 'dist', 'index.html');
// Whether an address is the app's own page. Compared as paths: Node writes some characters of one (~ [ ] ^ |)
// in another way than the window does, and the portable app often runs from a folder such as C:\Users\MYNAME~1
const isAppPage = (url) => {
  try { return path.relative(APP_PAGE, fileURLToPath(url.split(/[?#]/)[0])) === ''; } catch { return false; }
};

const sameOrigin = (a, b) => {
  try { return new URL(a).origin === new URL(b).origin; } catch { return false; }
};

const isOwn = (url) => (app.isPackaged ? isAppPage(url) : sameOrigin(url, DEV_SERVER_URL));
let bridge = null; // the page's few named calls (desktop/)

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    title: 'GlyphScopeX',
    icon: path.join(__dirname, 'favicon.ico'),
    autoHideMenuBar: true,
    webPreferences: {
      // The renderer is a plain web app: it needs no Node.js access. What it may ask of the computer is in preload.js.
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      preload: path.join(__dirname, 'desktop', 'preload.js'),
    },
  });

  // Open external links in the user's browser instead of a new Electron window.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    // Only the app's own page: not any other file on the computer
    if (!isOwn(url)) {
      event.preventDefault();
      if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    }
  });

  win.webContents.on('did-navigate', () => bridge?.pageGone());
  win.on('closed', () => bridge?.pageGone());

  if (app.isPackaged) {
    win.loadFile(APP_PAGE);
  } else {
    win.loadURL(DEV_SERVER_URL);
  }
}

// One window on a profile: a second copy could not open the projects and fonts the first one holds
if (!app.requestSingleInstanceLock()) app.quit();
else app.whenReady().then(() => {
  // Electron grants every permission (camera, microphone, location, notifications…) unless
  // told otherwise. The app needs none of them, apart from writing to the clipboard.
  const allowedPermissions = new Set(['clipboard-sanitized-write']);
  session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => callback(allowedPermissions.has(permission)));
  session.defaultSession.setPermissionCheckHandler((_wc, permission) => allowedPermissions.has(permission));
  bridge = startBridge({
    app, ipcMain, dialog, shell, getWindow: () => BrowserWindow.getAllWindows()[0] || null,
    // only the page itself, not a frame in it, and only the app's own
    trusted: ({ senderFrame }) => !!senderFrame && !senderFrame.parent && isOwn(senderFrame.url),
  });
  bridge.open(process.argv, process.cwd());
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

// A second start (a double click on a project while the app is open) hands what it was given to the window that is there
app.on('second-instance', (_event, argv, folder) => {
  bridge?.open(argv, folder);
  const [win] = BrowserWindow.getAllWindows();
  if (!win) { if (app.isReady()) createWindow(); return; }
  if (win.isMinimized()) win.restore();
  win.focus();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
