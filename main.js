const { app, BrowserWindow, shell, session } = require('electron');
const { fileURLToPath } = require('url');
const path = require('path');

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
      // The renderer is a plain web app: it needs no Node.js access.
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
  });

  // Open external links in the user's browser instead of a new Electron window.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    // Only the app's own page: not any other file on the computer
    const allowed = app.isPackaged ? isAppPage(url) : sameOrigin(url, DEV_SERVER_URL);
    if (!allowed) {
      event.preventDefault();
      if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    }
  });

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
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('second-instance', () => {
  const [win] = BrowserWindow.getAllWindows();
  if (!win) { if (app.isReady()) createWindow(); return; }
  if (win.isMinimized()) win.restore();
  win.focus();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
