// A thin Electron window around the bundled page, for Windows and Linux. It adds the save panel,
// opening a file given at launch, updates, and a check for unsaved edits. All save logic lives in the page.
const { app, BrowserWindow, Menu, clipboard, dialog, ipcMain, nativeTheme, session } = require('electron');
const fs = require('node:fs'); const path = require('node:path'); const { pathToFileURL } = require('node:url');
const update = require('./update.cjs');

const page = path.join(__dirname, 'index.html'); const home = pathToFileURL(page).href; let win = null;
const fromPage = (e) => e.senderFrame?.url === home;
const given = (args) => args.slice(1).find((a) => !a.startsWith('-') && path.resolve(a) !== __dirname && fs.existsSync(a));

async function open(file) {
  if (!file || !win) return;
  try {
    const info = fs.statSync(file); if (!info.isFile()) return;
    if (info.size > 200 * 1024 * 1024) { await dialog.showMessageBox(win, { message: 'This file is too large to open this way. Use the Open save button in the window.' }); return; }
    await win.webContents.executeJavaScript(`void openSave(${JSON.stringify(path.basename(file))}, '${fs.readFileSync(file).toString('base64')}')`);
  } catch (e) { await dialog.showMessageBox(win, { type: 'error', message: e.message }); }
}

ipcMain.handle('save', async (e, m) => {
  if (!fromPage(e) || typeof m?.name !== 'string' || typeof m?.data !== 'string') return false;
  const answer = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('downloads'), path.basename(m.name)) }); // asks before it replaces a file
  if (answer.canceled || !answer.filePath) return false;
  try { await fs.promises.writeFile(answer.filePath, Buffer.from(m.data, 'base64')); return true; } catch (err) { await dialog.showMessageBox(win, { type: 'error', message: `The file could not be saved. ${err.message}` }); return false; }
});
ipcMain.handle('theme', (e, mode) => { if (!fromPage(e) || !['system', 'light', 'dark'].includes(mode)) return false; nativeTheme.themeSource = mode; return true; });
ipcMain.handle('copy', (e, text) => { if (!fromPage(e) || typeof text !== 'string') return false; clipboard.writeText(text); return true; });

// ---------- updates ----------
// Starts the app again once this one has closed: without the file it was opened with, but with options such as --no-sandbox, which some Linux systems need.
const again = () => app.relaunch({ args: process.argv.slice(1).filter((a) => a.startsWith('-')) });
const DAY = 86400000; let run = null; let found = null;
const prefsFile = () => path.join(app.getPath('userData'), 'updates.json');
const prefs = () => { try { return { check: true, auto: true, last: 0, ...JSON.parse(fs.readFileSync(prefsFile(), 'utf8')) }; } catch { return { check: true, auto: true, last: 0 }; } };
const setPrefs = (p) => fs.writeFileSync(prefsFile(), JSON.stringify({ ...prefs(), ...p }));
async function check() { found = await update.latest(run.version); setPrefs({ last: Date.now() }); return { version: found.version, newer: found.newer, size: found.size, failed: run.failed === found.version }; }
const commands = {
  state: () => ({ check: prefs().check, auto: prefs().auto }),
  'check:on': () => setPrefs({ check: true }), 'check:off': () => setPrefs({ check: false }), 'auto:on': () => setPrefs({ auto: true }), 'auto:off': () => setPrefs({ auto: false }),
  check, launch: () => (prefs().check && Math.abs(Date.now() - prefs().last) > DAY ? check() : {}),
  install: async () => {
    if (!found?.newer) return {};
    if (!found.file) throw new Error('This release has no update for this system yet. Try again later.');
    await update.install(found, run.folder, process.versions.electron);
    again(); setTimeout(() => app.quit(), 300); return { done: 'Restarting…' };
  },
};
ipcMain.handle('update', async (e, name) => {
  if (!fromPage(e) || !Object.hasOwn(commands, name)) return '{}';
  try { return JSON.stringify((await commands[name]()) || {}); } catch (err) { return JSON.stringify({ error: err.name === 'TypeError' || err.name === 'TimeoutError' ? 'GitHub could not be reached. Check your internet connection.' : err.message }); }
});

module.exports.start = (how) => {
  run = how;
  app.on('second-instance', (_, args, cwd) => { if (!win) return; if (win.isMinimized()) win.restore(); win.focus(); const f = args.slice(1).filter((a) => !a.startsWith('-')).map((a) => path.resolve(cwd, a)).find((a) => a !== __dirname && fs.existsSync(a)); open(f); });
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(async () => {
    Menu.setApplicationMenu(null);
    // The page never uses the network: anything but its own files is blocked, and so is every permission. Only update.cjs asks GitHub.
    session.defaultSession.webRequest.onBeforeRequest((d, done) => done({ cancel: !/^(file|blob|data|devtools):/.test(d.url) }));
    session.defaultSession.setPermissionRequestHandler((_, __, done) => done(false));
    win = new BrowserWindow({ width: 1080, height: 760, minWidth: 420, minHeight: 480, title: 'SaveSwap', icon: path.join(__dirname, 'icon.png'), webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false } });
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (e) => e.preventDefault());
    win.webContents.on('will-prevent-unload', (e) => { // the page has unsaved edits
      if (dialog.showMessageBoxSync(win, { message: 'You have edits that are not saved. Close anyway?', buttons: ['Close', 'Cancel'], defaultId: 1, cancelId: 1 }) === 0) e.preventDefault();
    });
    win.on('closed', () => { win = null; });
    await win.loadFile(page); if (await win.webContents.executeJavaScript('typeof window.openSave') === 'function') run.shown(); else if (run.dir !== run.home) { again(); app.exit(1); return; } await open(given(process.argv));
  });
};
