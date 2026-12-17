// A thin Electron window around the bundled page, for Windows and Linux. It adds the save panel,
// opening a file given at launch, and a check for unsaved edits. All save logic lives in the page.
const { app, BrowserWindow, Menu, clipboard, dialog, ipcMain, session } = require('electron');
const fs = require('node:fs'); const path = require('node:path'); const { pathToFileURL } = require('node:url');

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
ipcMain.handle('copy', (e, text) => { if (!fromPage(e) || typeof text !== 'string') return false; clipboard.writeText(text); return true; });

if (!app.requestSingleInstanceLock()) app.quit(); else {
  app.on('second-instance', (_, args, cwd) => { if (!win) return; if (win.isMinimized()) win.restore(); win.focus(); const f = args.slice(1).filter((a) => !a.startsWith('-')).map((a) => path.resolve(cwd, a)).find((a) => a !== __dirname && fs.existsSync(a)); open(f); });
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(async () => {
    Menu.setApplicationMenu(null);
    // The app never uses the network: anything but its own files is blocked, and so is every permission.
    session.defaultSession.webRequest.onBeforeRequest((d, done) => done({ cancel: !/^(file|blob|data|devtools):/.test(d.url) }));
    session.defaultSession.setPermissionRequestHandler((_, __, done) => done(false));
    win = new BrowserWindow({ width: 1080, height: 760, minWidth: 420, minHeight: 480, title: 'SaveSwap', icon: path.join(__dirname, 'icon.png'), webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false } });
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (e) => e.preventDefault());
    win.webContents.on('will-prevent-unload', (e) => { // the page has unsaved edits
      if (dialog.showMessageBoxSync(win, { message: 'You have edits that are not saved. Close anyway?', buttons: ['Close', 'Cancel'], defaultId: 1, cancelId: 1 }) === 0) e.preventDefault();
    });
    win.on('closed', () => { win = null; });
    await win.loadFile(page); await open(given(process.argv));
  });
}
