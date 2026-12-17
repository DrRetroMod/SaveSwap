// Starts the newest SaveSwap on this computer: the one this app came with, or an update stored by update.cjs.
// An update that does not get as far as showing its page is removed at the next start, so a bad one cannot lock anyone out.
const { app } = require('electron'); const fs = require('node:fs'); const path = require('node:path');

const own = require('./package.json').version; const folder = path.join(app.getPath('userData'), 'updates');
const value = (v) => v.split('.').reduce((n, x) => n * 10000 + Number(x), 0);
function choose() {
  let list = []; try { list = fs.readdirSync(folder).filter((v) => /^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(v)); } catch { /* no updates yet */ }
  let best = { version: own, dir: __dirname, failed: '' };
  for (const version of list) {
    const dir = path.join(folder, version); const broken = fs.existsSync(path.join(dir, 'trying'));
    if (broken || value(version) <= value(own)) { if (broken) best.failed = version; try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* tried again next time */ } } else if (value(version) > value(best.version)) best = { version, dir, failed: best.failed };
  }
  return best;
}
if (!app.requestSingleInstanceLock()) app.quit(); else {
  const pick = choose(); const mark = path.join(pick.dir, 'trying'); if (pick.dir !== __dirname) fs.writeFileSync(mark, '');
  try {
    require(path.join(pick.dir, 'app.cjs')).start({ ...pick, home: __dirname, folder, shown: () => { if (pick.dir !== __dirname) fs.rmSync(mark, { force: true }); } });
  } catch (e) { if (pick.dir === __dirname) throw e; app.relaunch(); app.exit(1); } // the mark makes the next start skip it
}
