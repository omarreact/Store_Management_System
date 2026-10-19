'use strict';

const { app, BrowserWindow, session, protocol, net, Menu } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');

const SCHEME = 'pinstore';
const HOST = 'app';
const ORIGIN = SCHEME + '://' + HOST;
const STATIC_ROOT = path.resolve(__dirname, '..', 'out');
const MIME = new Map([
  ['.html', 'text/html; charset=utf-8'], ['.js', 'text/javascript; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'], ['.json', 'application/json'],
  ['.webmanifest', 'application/manifest+json'], ['.svg', 'image/svg+xml'],
  ['.png', 'image/png'], ['.jpg', 'image/jpeg'], ['.jpeg', 'image/jpeg'],
  ['.gif', 'image/gif'], ['.webp', 'image/webp'], ['.ico', 'image/x-icon'],
  ['.woff', 'font/woff'], ['.woff2', 'font/woff2'], ['.ttf', 'font/ttf'],
  ['.wasm', 'application/wasm'], ['.txt', 'text/plain; charset=utf-8'],
]);

// Stable, secure origin keeps Dexie/IndexedDB data intact across desktop restarts.
// No HTTP server, no listening port, no remote website dependency.
protocol.registerSchemesAsPrivileged([{
  scheme: SCHEME,
  privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true }
}]);

function mapUrl(input) {
  const url = new URL(input);
  if (url.protocol !== SCHEME + ':' || url.hostname !== HOST ||
      url.searchParams.has('__pinstore_admin')) return null;
  let pathname;
  try { pathname = decodeURIComponent(url.pathname); }
  catch { return null; }
  if (pathname.includes('\\') || pathname.includes('\0') || pathname.split('/').includes('..')) return null;
  const relative = pathname.startsWith('/') ? pathname.slice(1) : pathname;
  const target = path.resolve(STATIC_ROOT, relative || 'index.html');
  if (target !== STATIC_ROOT && !target.startsWith(STATIC_ROOT + path.sep)) return null;
  return target;
}

async function serveLocal(request) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, { status: 405 });
  let file = mapUrl(request.url);
  if (!file) return new Response('Forbidden', { status: 403 });
  try {
    let stat = await fs.stat(file);
    if (stat.isDirectory()) {
      file = path.join(file, 'index.html');
      stat = await fs.stat(file);
    }
    if (!stat.isFile()) return new Response('Not found', { status: 404 });
  } catch {
    if (!path.extname(file)) {
      file += '.html';
      try { await fs.access(file); } catch { return new Response('Not found', { status: 404 }); }
    } else return new Response('Not found', { status: 404 });
  }
  const ext = path.extname(file).toLowerCase();
  const headers = {
    'content-type': MIME.get(ext) || 'application/octet-stream',
    'x-content-type-options': 'nosniff',
    'cache-control': file.includes(path.sep + '_next' + path.sep) ? 'public, max-age=31536000, immutable' : 'no-cache',
  };
  if (request.method === 'HEAD') return new Response(null, { status: 200, headers });
  const contents = await fs.readFile(file);
  return new Response(contents, { status: 200, headers });
}

function createWindow() {
  const win = new BrowserWindow({
    title: 'PIN Store — দোকান হিসাব',
    width: 1260, height: 820, minWidth: 360, minHeight: 540,
    backgroundColor: '#f7f8f5',
    show: false,
    webPreferences: {
      contextIsolation: true, nodeIntegration: false, sandbox: true,
      webSecurity: true, spellcheck: false,
      devTools: !app.isPackaged,
    }
  });
  win.once('ready-to-show', () => win.show());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith(ORIGIN + '/')) event.preventDefault();
  });
  win.loadURL(ORIGIN + '/').catch(error => console.error('Failed loading offline app', error));
}

app.whenReady().then(async () => {
  if (process.platform === 'win32') app.setAppUserModelId('com.pincodeit.pinstore');
  protocol.handle(SCHEME, serveLocal);
  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback, details) => {
    const requestingUrl = details.requestingUrl || webContents.getURL();
    callback(permission === 'media' && requestingUrl.startsWith(ORIGIN + '/'));
  });
  Menu.setApplicationMenu(null);
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
