'use strict';
/**
 * PIN Store for Windows (Electron shell).
 *
 * - Serves the static app from a private pinstore://app origin: no web server, no open port, works offline.
 *   The origin never changes, so the shop's IndexedDB data survives updates.
 * - Exposes a small, explicit bridge (preload.cjs): device id, license file, backup folder, Google sign-in.
 * - Auto-updates from GitHub Releases (electron-updater) when online.
 */
const { app, BrowserWindow, session, protocol, Menu, ipcMain, shell, dialog, safeStorage } = require('electron');
const fs = require('node:fs/promises');
const fssync = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');
const crypto = require('node:crypto');
const { execFile } = require('node:child_process');

const SCHEME = 'pinstore';
const HOST = 'app';
const ORIGIN = `${SCHEME}://${HOST}`;
const STATIC_ROOT = path.join(__dirname, 'out');
const SMOKE_TEST = process.argv.includes('--smoke-test');
const CONFIG = (() => {
  try {
    return JSON.parse(fssync.readFileSync(path.join(__dirname, 'config.json'), 'utf8'));
  } catch {
    return {};
  }
})();

const MIME = new Map([
  ['.html', 'text/html; charset=utf-8'], ['.js', 'text/javascript; charset=utf-8'], ['.css', 'text/css; charset=utf-8'],
  ['.json', 'application/json'], ['.webmanifest', 'application/manifest+json'], ['.svg', 'image/svg+xml'],
  ['.png', 'image/png'], ['.jpg', 'image/jpeg'], ['.ico', 'image/x-icon'], ['.woff', 'font/woff'], ['.woff2', 'font/woff2'],
  ['.txt', 'text/plain; charset=utf-8'], ['.wasm', 'application/wasm'],
]);

protocol.registerSchemesAsPrivileged([{ scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);

// One window only: a second launch focuses the first (two windows on one IndexedDB would race).
if (!SMOKE_TEST && !app.requestSingleInstanceLock()) app.quit();

/* ---------------------------------------------------------------- static files */

function mapUrl(input) {
  const url = new URL(input);
  if (url.protocol !== `${SCHEME}:` || url.hostname !== HOST) return null;
  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    return null;
  }
  if (pathname.includes('\\') || pathname.includes('\0') || pathname.split('/').includes('..')) return null;
  const target = path.resolve(STATIC_ROOT, pathname.replace(/^\/+/, '') || 'index.html');
  return target === STATIC_ROOT || target.startsWith(STATIC_ROOT + path.sep) ? target : null;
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
  } catch {
    const fallback = path.extname(file) ? null : `${file}.html`;
    if (!fallback || !fssync.existsSync(fallback)) return new Response('Not found', { status: 404 });
    file = fallback;
  }
  const headers = {
    'content-type': MIME.get(path.extname(file).toLowerCase()) || 'application/octet-stream',
    'x-content-type-options': 'nosniff',
    'cache-control': file.includes(`${path.sep}_next${path.sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache',
  };
  if (request.method === 'HEAD') return new Response(null, { status: 200, headers });
  return new Response(await fs.readFile(file), { status: 200, headers });
}

/* ---------------------------------------------------------------- small JSON files in the app data folder */

const dataFile = (name) => path.join(app.getPath('userData'), name);
async function readJson(name, fallback) {
  try {
    return JSON.parse(await fs.readFile(dataFile(name), 'utf8'));
  } catch {
    return fallback;
  }
}
async function writeJson(name, value) {
  const file = dataFile(name);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(`${file}.tmp`, JSON.stringify(value));
  await fs.rename(`${file}.tmp`, file);
}

/* ---------------------------------------------------------------- device id */

let deviceIdPromise;
/** sha256(Windows MachineGuid + app salt): stable across reinstalls, never exposes the raw GUID. */
function deviceId() {
  return (deviceIdPromise ??= new Promise((resolve) => {
    const finish = async (guid) => {
      if (guid) return resolve('win-' + crypto.createHash('sha256').update(`pinstore:${guid}`).digest('hex').slice(0, 40));
      const saved = await readJson('device.json', null);
      if (saved?.id) return resolve(saved.id);
      const id = 'dev-' + crypto.randomBytes(20).toString('hex');
      await writeJson('device.json', { id });
      resolve(id);
    };
    if (process.platform !== 'win32') return void finish(null);
    execFile('reg', ['query', 'HKLM\\SOFTWARE\\Microsoft\\Cryptography', '/v', 'MachineGuid'], { windowsHide: true }, (err, stdout) => {
      const m = !err && /MachineGuid\s+REG_SZ\s+([0-9a-fA-F-]{36})/.exec(stdout || '');
      void finish(m ? m[1].toLowerCase() : null);
    });
  }));
}

/* ---------------------------------------------------------------- backup folder */

const BACKUP_NAME = /^pinstore-[A-Za-z0-9_-]{1,80}\.json$/;
async function backupFolder() {
  const settings = await readJson('settings.json', {});
  return settings.backupFolder || path.join(app.getPath('documents'), 'PIN Store Backups');
}
async function listBackups() {
  const dir = await backupFolder();
  try {
    const names = (await fs.readdir(dir)).filter((n) => BACKUP_NAME.test(n));
    const files = await Promise.all(
      names.map(async (name) => {
        const st = await fs.stat(path.join(dir, name));
        return { name, size: st.size, modifiedAt: st.mtime.toISOString() };
      }),
    );
    return files.sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));
  } catch {
    return [];
  }
}

/* ---------------------------------------------------------------- Google sign-in (loopback + PKCE) */

const GOOGLE_TOKEN_FILE = 'google.bin';
async function saveRefreshToken(token) {
  const file = dataFile(GOOGLE_TOKEN_FILE);
  if (!token) return fs.rm(file, { force: true });
  const data = safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(token) : Buffer.from(token, 'utf8');
  await fs.writeFile(file, data);
}
async function loadRefreshToken() {
  try {
    const data = await fs.readFile(dataFile(GOOGLE_TOKEN_FILE));
    return safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(data) : data.toString('utf8');
  } catch {
    return null;
  }
}
async function tokenRequest(params) {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: CONFIG.googleClientId, client_secret: CONFIG.googleClientSecret || '', ...params }),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error_description || json.error || 'Google token error');
  return json;
}
function interactiveGoogle(scope) {
  return new Promise((resolve, reject) => {
    const verifier = crypto.randomBytes(48).toString('base64url');
    const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
    const state = crypto.randomBytes(16).toString('hex');
    const server = http.createServer(async (req, res) => {
      const url = new URL(req.url, 'http://127.0.0.1');
      if (url.pathname !== '/') return res.writeHead(404).end();
      const done = (ok, msg) => {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(`<meta charset="utf-8"><body style="font-family:sans-serif;padding:40px"><h2>${ok ? '✅ Google যুক্ত হয়েছে' : '❌ সংযোগ হয়নি'}</h2><p>${msg}</p><p>এই ট্যাব বন্ধ করে PIN Store-এ ফিরে যান।</p></body>`);
        clearTimeout(timer);
        server.close();
      };
      if (url.searchParams.get('state') !== state || !url.searchParams.get('code')) {
        done(false, url.searchParams.get('error') || 'অনুরোধ বাতিল হয়েছে');
        return reject(new Error('Google login বন্ধ হয়েছে'));
      }
      try {
        const port = server.address().port;
        const tok = await tokenRequest({ grant_type: 'authorization_code', code: url.searchParams.get('code'), code_verifier: verifier, redirect_uri: `http://127.0.0.1:${port}` });
        if (tok.refresh_token) await saveRefreshToken(tok.refresh_token);
        done(true, 'ব্যাকআপ এখন আপনার Google Drive-এ যাবে।');
        resolve({ access_token: tok.access_token, expires_in: tok.expires_in });
      } catch (e) {
        done(false, String(e.message || e));
        reject(e);
      }
    });
    const timer = setTimeout(() => {
      server.close();
      reject(new Error('Google login-এর সময় শেষ'));
    }, 5 * 60_000);
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      const auth = new URL('https://accounts.google.com/o/oauth2/v2/auth');
      auth.search = new URLSearchParams({
        client_id: CONFIG.googleClientId,
        redirect_uri: `http://127.0.0.1:${port}`,
        response_type: 'code',
        scope,
        code_challenge: challenge,
        code_challenge_method: 'S256',
        access_type: 'offline',
        prompt: 'consent select_account',
        state,
      }).toString();
      void shell.openExternal(auth.toString());
    });
  });
}

/* ---------------------------------------------------------------- IPC bridge */

function registerIpc() {
  const fromApp = (event) => event.senderFrame && event.senderFrame.url.startsWith(`${ORIGIN}/`);
  const handle = (channel, fn) =>
    ipcMain.handle(channel, (event, ...args) => {
      if (!fromApp(event)) throw new Error('blocked');
      return fn(...args);
    });

  handle('device:id', deviceId);
  handle('device:name', () => os.hostname());
  handle('app:openExternal', (url) => {
    if (typeof url === 'string' && /^https:\/\//.test(url)) return shell.openExternal(url);
  });
  handle('license:get', () => readJson('license.json', {}));
  handle('license:set', (state) => writeJson('license.json', state && typeof state === 'object' ? state : {}));

  handle('backup:folder', backupFolder);
  handle('backup:list', listBackups);
  handle('backup:openFolder', async () => {
    const dir = await backupFolder();
    await fs.mkdir(dir, { recursive: true });
    await shell.openPath(dir);
  });
  handle('backup:chooseFolder', async () => {
    const res = await dialog.showOpenDialog({ title: 'ব্যাকআপ ফোল্ডার বাছুন', properties: ['openDirectory', 'createDirectory'], defaultPath: await backupFolder() });
    if (res.canceled || !res.filePaths[0]) return null;
    await writeJson('settings.json', { ...(await readJson('settings.json', {})), backupFolder: res.filePaths[0] });
    return res.filePaths[0];
  });
  handle('backup:write', async (name, json, keep) => {
    if (!BACKUP_NAME.test(String(name)) || typeof json !== 'string') throw new Error('invalid backup');
    const dir = await backupFolder();
    await fs.mkdir(dir, { recursive: true });
    const file = path.join(dir, name);
    await fs.writeFile(`${file}.tmp`, json, 'utf8');
    await fs.rename(`${file}.tmp`, file);
    const keepN = Math.max(3, Math.min(365, Number(keep) || 30));
    for (const old of (await listBackups()).slice(keepN)) await fs.rm(path.join(dir, old.name), { force: true });
    return { path: file };
  });
  handle('backup:read', async (name) => {
    if (!BACKUP_NAME.test(String(name))) throw new Error('invalid name');
    return fs.readFile(path.join(await backupFolder(), name), 'utf8');
  });

  handle('google:getToken', async (interactive) => {
    if (!CONFIG.googleClientId) throw new Error('Google সংযোগ এই ভার্সনে চালু নেই');
    const scope = 'openid email https://www.googleapis.com/auth/drive.file';
    const refresh = await loadRefreshToken();
    if (refresh) {
      try {
        const tok = await tokenRequest({ grant_type: 'refresh_token', refresh_token: refresh });
        return { access_token: tok.access_token, expires_in: tok.expires_in };
      } catch {
        await saveRefreshToken(null); // revoked or expired: needs a fresh sign-in
      }
    }
    return interactive ? interactiveGoogle(scope) : null;
  });
  handle('google:signOut', () => saveRefreshToken(null));
}

/* ---------------------------------------------------------------- window */

let mainWindow;
function createWindow() {
  mainWindow = new BrowserWindow({
    title: 'PIN Store — দোকান হিসাব',
    width: 1280,
    height: 820,
    minWidth: 380,
    minHeight: 560,
    backgroundColor: '#f7f8f5',
    show: false,
    icon: path.join(__dirname, 'icon.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      additionalArguments: [`--pinstore-version=${app.getVersion()}`],
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: false,
      devTools: !app.isPackaged,
    },
  });
  if (!SMOKE_TEST) mainWindow.once('ready-to-show', () => mainWindow.show());
  // Links to the website (buy, help) open in the normal browser; nothing else leaves the app.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (url.startsWith(`${ORIGIN}/`)) return;
    event.preventDefault();
    if (/^https:\/\//.test(url)) void shell.openExternal(url);
  });
  void mainWindow.loadURL(`${ORIGIN}/app/`);

  if (SMOKE_TEST) {
    // CI check: the packaged app must load the shop offline and see its desktop bridge.
    mainWindow.webContents.once('did-finish-load', async () => {
      await new Promise((r) => setTimeout(r, 4000));
      const result = await mainWindow.webContents
        .executeJavaScript(`({ bridge: !!(window.pinstore && window.pinstore.isDesktop), text: document.body.innerText.slice(0, 2000) })`)
        .catch((e) => ({ error: String(e) }));
      const id = await deviceId();
      const ok = result.bridge && /দোকান|লাইসেন্স|ট্রায়াল/.test(result.text || '') && /^(win|dev)-/.test(id);
      console.log('SMOKE_TEST', JSON.stringify({ ok, bridge: result.bridge, id: id.slice(0, 8), sample: (result.text || '').slice(0, 120), error: result.error }));
      app.exit(ok ? 0 : 1);
    });
    setTimeout(() => {
      console.log('SMOKE_TEST timeout');
      app.exit(2);
    }, 60_000);
  }
}

function setupAutoUpdate() {
  if (!app.isPackaged || SMOKE_TEST) return;
  try {
    const { autoUpdater } = require('electron-updater');
    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = true; // installs the next time the shop closes the app; never mid-sale
    const check = () => autoUpdater.checkForUpdates().catch(() => {});
    setTimeout(check, 15_000);
    setInterval(check, 6 * 60 * 60_000);
  } catch (e) {
    console.error('auto-update unavailable', e);
  }
}

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

app.whenReady().then(() => {
  if (process.platform === 'win32') app.setAppUserModelId('com.pincodeit.pinstore');
  protocol.handle(SCHEME, serveLocal);
  // Camera only (barcode scanning), and only for the app itself.
  session.defaultSession.setPermissionRequestHandler((wc, permission, callback, details) => {
    callback(permission === 'media' && (details.requestingUrl || wc.getURL()).startsWith(`${ORIGIN}/`));
  });
  registerIpc();
  Menu.setApplicationMenu(null);
  createWindow();
  setupAutoUpdate();
});
app.on('window-all-closed', () => app.quit());
