// Finds, checks and stores updates for the Windows and Linux apps. (The Android app uses the same file, through Update.java.) An update holds only SaveSwap’s own files, not Electron,
// and goes into the user’s data folder, so it works the same for a zip, a tar.gz and a .deb. main.cjs picks the newest one at start.
const crypto = require('node:crypto'); const fs = require('node:fs'); const path = require('node:path'); const zlib = require('node:zlib');

const API = 'https://api.github.com/repos/DrRetroMod/SaveSwap/releases/latest';
const FILES = 'https://github.com/DrRetroMod/SaveSwap/releases/download/';
const NAMES = ['app.cjs', 'icon.png', 'index.html', 'preload.cjs', 'update.cjs']; const MAX = 30 * 1024 * 1024;

const isVersion = (v) => /^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(v);
const newer = (a, b) => { const x = a.split('.').map(Number); const y = b.split('.').map(Number); const i = x.findIndex((v, n) => v !== y[n]); return i >= 0 && x[i] > y[i]; };
async function get(url, limit) {
  const r = await fetch(url, { headers: { 'User-Agent': 'SaveSwap', Accept: url === API ? 'application/vnd.github+json' : 'application/octet-stream' }, signal: AbortSignal.timeout(120000) });
  if (!r.ok) throw new Error(`GitHub answered with error ${r.status}. Try again later.`);
  const parts = []; let size = 0; for await (const p of r.body) { size += p.length; if (size > limit) throw new Error('The download is larger than expected.'); parts.push(p); } return Buffer.concat(parts);
}
/** Asks GitHub for the newest release. Returns its version and, if this app can use it, the file to download. */
async function latest(current) {
  const d = JSON.parse((await get(API, 4 * 1024 * 1024)).toString('utf8')); const version = String(d.tag_name).replace(/^v/, ''); if (!isVersion(version)) throw new Error('The newest release has no usable version number.');
  const a = (d.assets || []).find((x) => x.name === `SaveSwap-${version}-update.json.gz`); const ok = a && /^sha256:[0-9a-f]{64}$/.test(a.digest || '') && a.browser_download_url.startsWith(FILES);
  return { version, newer: newer(version, current), size: a?.size || 0, file: ok ? { url: a.browser_download_url, sha256: a.digest.slice(7) } : null };
}
/** Downloads and checks an update, then puts it in place in one step. It runs on any Electron from the major version it names. */
async function install(found, folder, electron) {
  const b = await get(found.file.url, MAX); if (crypto.createHash('sha256').update(b).digest('hex') !== found.file.sha256) throw new Error('The download is damaged, so nothing was changed. Try again.');
  const p = JSON.parse(zlib.gunzipSync(b, { maxOutputLength: MAX * 4 }).toString('utf8')); if (p.version !== found.version || Object.keys(p.files).sort().join() !== NAMES.join()) throw new Error('The update does not hold what it should, so nothing was changed.');
  if (!(parseInt(electron, 10) >= p.electron)) throw new Error('This update does not fit this version of the app, so nothing was changed.');
  fs.mkdirSync(folder, { recursive: true }); const tmp = path.join(folder, 'new'); fs.rmSync(tmp, { recursive: true, force: true }); fs.mkdirSync(tmp);
  for (const n of NAMES) fs.writeFileSync(path.join(tmp, n), Buffer.from(p.files[n], 'base64'));
  const to = path.join(folder, found.version); fs.rmSync(to, { recursive: true, force: true }); fs.renameSync(tmp, to);
}
module.exports = { NAMES, install, isVersion, latest, newer };
