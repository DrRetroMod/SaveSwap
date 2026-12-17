// Builds the Windows and Linux apps into dist/ on any Mac or Linux computer. Needs Node, curl, unzip, zip and tar.
// Electron is downloaded once from its GitHub releases and checked against the hashes below.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateSync, gzipSync } from 'node:zlib';

const VERSION = '45.8.1';
const HASH = { 'win32-x64': '79952d052efe63056a11e868b1261585222a2bad42591d92ee90e7c0e10d1178', 'linux-x64': 'd481723fa62485b11f9fb475f8d22b4d5646f39a500d4b4767f105c98140ed97' };
const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const run = (cmd, args, opt = {}) => execFileSync(cmd, args, { stdio: ['ignore', 'ignore', 'inherit'], ...opt });
const cache = process.env.ELECTRON_CACHE || join(homedir(), '.cache', 'saveswap-electron'); const tmp = mkdtempSync(join(tmpdir(), 'saveswap-'));

// ---------- icon ----------
/** The app icon as RGBA: a memory card on a rounded square, the same shape as docs/logo.svg (96 units wide). */
function draw(size) {
  const px = new Uint8Array(size * size * 4); const N = 4; const at = (v) => (v * 96) / size;
  const inside = (x, y) => { const r = 21; const dx = Math.max(r - x, x - (96 - r), 0); const dy = Math.max(r - y, y - (96 - r), 0); return dx * dx + dy * dy <= r * r; };
  const card = (x, y) => x >= 28 && x <= 70 && y >= 20 && y <= 76 && !(x > 56 && x - 56 > y - 20) && !(x > 38 && x < 60 && y > 52 && y < 66);
  for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) {
    let a = 0; let c = 0; for (let j = 0; j < N; j += 1) for (let i = 0; i < N; i += 1) { const u = at(x + (i + 0.5) / N); const v = at(y + (j + 0.5) / N); if (inside(u, v)) { a += 1; if (card(u, v)) c += 1; } }
    const t = a ? c / a : 0; [[0x1b, 0xff], [0x1a, 0x8a], [0x1f, 0xb8]].forEach(([from, to], k) => { px[(y * size + x) * 4 + k] = Math.round(from + (to - from) * t); }); px[(y * size + x) * 4 + 3] = Math.round((a * 255) / (N * N));
  }
  return px;
}
const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const v of b) c = crcTable[(c ^ v) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function png(size) {
  const px = draw(size); const rows = Buffer.alloc(size * (size * 4 + 1)); for (let y = 0; y < size; y += 1) rows.set(px.subarray(y * size * 4, (y + 1) * size * 4), y * (size * 4 + 1) + 1);
  const chunk = (type, data) => { const b = Buffer.alloc(data.length + 12); b.writeUInt32BE(data.length, 0); b.write(type, 4, 'latin1'); data.copy(b, 8); b.writeUInt32BE(crc(b.subarray(4, data.length + 8)), data.length + 8); return b; };
  const head = Buffer.alloc(13); head.writeUInt32BE(size, 0); head.writeUInt32BE(size, 4); head.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(rows, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

// ---------- Windows program file ----------
/** Puts our icon and name into electron.exe. Every change is the same size or smaller and stays in its place, so the file’s structure is untouched. */
function brand(exe) {
  const pe = exe.readUInt32LE(60); const count = exe.readUInt16LE(pe + 6); const table = pe + 24 + exe.readUInt16LE(pe + 20);
  const secs = Array.from({ length: count }, (_, i) => table + i * 40); const off = (rva) => { const s = secs.find((o) => rva >= exe.readUInt32LE(o + 12) && rva < exe.readUInt32LE(o + 12) + exe.readUInt32LE(o + 8)); return rva - exe.readUInt32LE(s + 12) + exe.readUInt32LE(s + 20); };
  const base = off(exe.readUInt32LE(pe + 24 + 112 + 16)); const leaves = [];
  const walk = (o, ids) => { const n = exe.readUInt16LE(base + o + 12) + exe.readUInt16LE(base + o + 14); for (let i = 0; i < n; i += 1) { const id = exe.readUInt32LE(base + o + 16 + i * 8); const d = exe.readUInt32LE(base + o + 20 + i * 8); if (d & 0x80000000) walk(d & 0x7fffffff, [...ids, id]); else leaves.push({ ids: [...ids, id], entry: base + d, at: off(exe.readUInt32LE(base + d)), size: exe.readUInt32LE(base + d + 4) }); } };
  walk(0, []); const group = leaves.find((l) => l.ids[0] === 14); let icons = 0;
  for (const l of leaves.filter((x) => x.ids[0] === 3)) {
    if (exe.readUInt32LE(l.at) === 0x474e5089) {
      const size = exe.readUInt32BE(l.at + 16); const p = png(size); if (p.length > l.size) throw new Error('The icon does not fit'); exe.fill(0, l.at, l.at + l.size); p.copy(exe, l.at); exe.writeUInt32LE(p.length, l.entry + 4);
      for (let i = 0; i < exe.readUInt16LE(group.at + 4); i += 1) if (exe.readUInt16LE(group.at + 6 + i * 14 + 12) === l.ids[1]) exe.writeUInt32LE(p.length, group.at + 6 + i * 14 + 8);
    } else { // an uncompressed picture: header, BGRA rows from the bottom up, then a mask that alpha replaces
      const size = exe.readInt32LE(l.at + 4); const px = draw(size); if (exe.readUInt32LE(l.at) !== 40 || exe.readUInt16LE(l.at + 14) !== 32 || l.size < 40 + size * size * 4) throw new Error('Unexpected icon in electron.exe');
      for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) { const s = (y * size + x) * 4; exe.set([px[s + 2], px[s + 1], px[s], px[s + 3]], l.at + 40 + ((size - 1 - y) * size + x) * 4); }
      exe.fill(0, l.at + 40 + size * size * 4, l.at + l.size);
    }
    icons += 1;
  }
  const info = leaves.find((l) => l.ids[0] === 16); const block = exe.subarray(info.at, info.at + info.size); const nums = version.split('.').map(Number);
  const swap = (key, from, to) => { const k = Buffer.from(`${key}\0`, 'utf16le'); const at = block.indexOf(k); const v = block.indexOf(Buffer.from(from, 'utf16le'), at); if (at < 0 || v < 0 || v - at > k.length + 4 || to.length > from.length) throw new Error(`Cannot set ${key}`); block.fill(0, v, v + from.length * 2); block.write(to, v, 'utf16le'); };
  swap('CompanyName', 'GitHub, Inc.', 'DrRetroMod'); swap('FileDescription', 'Electron', 'SaveSwap'); swap('ProductName', 'Electron', 'SaveSwap'); swap('OriginalFilename', 'electron.exe', 'SaveSwap.exe'); swap('InternalName', 'electron.exe', 'SaveSwap.exe'); swap('FileVersion', VERSION, version); swap('ProductVersion', VERSION, version);
  const fixed = block.indexOf(Buffer.from([0xbd, 0x04, 0xef, 0xfe])); for (const o of [8, 16]) { block.writeUInt32LE((nums[0] << 16) | nums[1], fixed + o); block.writeUInt32LE(nums[2] << 16, fixed + o + 4); }
  if (!icons) throw new Error('No icon found in electron.exe'); return exe;
}

// ---------- packages ----------
/** SaveSwap’s own files, which an update replaces. In the update file, “electron” is the oldest major version they run on: raise it only if they use something newer. “android” is the same for SHELL in Update.java. */
const own = () => ({ 'index.html': readFileSync('dist/SaveSwap.html'), 'icon.png': png(256), ...Object.fromEntries(['app.cjs', 'preload.cjs', 'update.cjs'].map((f) => [f, readFileSync(`desktop/${f}`)])) });
function updateFile() {
  const out = `dist/SaveSwap-${version}-update.json.gz`; const list = Object.fromEntries(Object.entries(own()).map(([f, b]) => [f, b.toString('base64')]));
  writeFileSync(out, gzipSync(JSON.stringify({ version, electron: 45, android: 1, files: list }), { level: 9 })); console.log(`${out}  ${(statSync(out).size / 1024).toFixed(0)} KB`);
}
function unpack(target) {
  const name = `electron-v${VERSION}-${target}.zip`; const zip = join(cache, name); mkdirSync(cache, { recursive: true });
  if (!existsSync(zip)) { console.log(`Downloading ${name}`); run('curl', ['-fsL', '-o', `${zip}.part`, `https://github.com/electron/electron/releases/download/v${VERSION}/${name}`]); renameSync(`${zip}.part`, zip); }
  if (createHash('sha256').update(readFileSync(zip)).digest('hex') !== HASH[target]) throw new Error(`${zip} is not the expected file. Delete it and try again.`);
  const dir = join(tmp, `SaveSwap-${version}-${target === 'win32-x64' ? 'windows' : 'linux'}-x64`); mkdirSync(dir); run('unzip', ['-q', zip, '-d', dir]);
  rmSync(join(dir, 'resources', 'default_app.asar')); for (const f of readdirSync(join(dir, 'locales'))) if (!/^en-US\./.test(f)) rmSync(join(dir, 'locales', f));
  renameSync(join(dir, 'LICENSE'), join(dir, 'LICENSE.electron.txt')); copyFileSync('LICENSE', join(dir, 'LICENSE.txt')); copyFileSync('THIRD_PARTY.md', join(dir, 'THIRD_PARTY.txt'));
  const to = join(dir, 'resources', 'app'); mkdirSync(to); copyFileSync('desktop/main.cjs', join(to, 'main.cjs')); for (const [f, data] of Object.entries(own())) writeFileSync(join(to, f), data);
  writeFileSync(join(to, 'package.json'), JSON.stringify({ name: 'saveswap', productName: 'SaveSwap', version, main: 'main.cjs' })); return dir;
}
const size = (f) => console.log(`${f}  ${(statSync(f).size / 1048576).toFixed(0)} MB`);

function windows() {
  const dir = unpack('win32-x64'); writeFileSync(join(dir, 'SaveSwap.exe'), brand(readFileSync(join(dir, 'electron.exe')))); rmSync(join(dir, 'electron.exe'));
  const out = join(process.cwd(), 'dist', `SaveSwap-${version}-windows-x64.zip`); rmSync(out, { force: true }); run('zip', ['-qr9X', out, dir.split('/').pop()], { cwd: tmp }); size(out);
}

/** Writes a tar with everything owned by root, which packages need and which tar programs do differently on each system. */
function tar(entries) {
  const out = []; const oct = (v, n) => `${v.toString(8).padStart(n - 1, '0')}\0`;
  for (const { name, data = Buffer.alloc(0), mode, dir, link = '' } of entries) {
    const h = Buffer.alloc(512); let base = name; let prefix = ''; if (base.length > 100) { const cut = base.lastIndexOf('/', 154); prefix = base.slice(0, cut); base = base.slice(cut + 1); if (base.length > 100) throw new Error(`Name too long: ${name}`); }
    h.write(base, 0); h.write(oct(mode, 8), 100); h.write(oct(0, 8), 108); h.write(oct(0, 8), 116); h.write(oct(data.length, 12), 124); h.write(oct(Math.floor(Date.now() / 1000), 12), 136); h.write('        ', 148); h.write(dir ? '5' : link ? '2' : '0', 156); h.write(link, 157); h.write('ustar\x0000', 257, 'latin1'); h.write('root', 265); h.write('root', 297); h.write(prefix, 345);
    h.write(`${h.reduce((a, b) => a + b, 0).toString(8).padStart(6, '0')}\0 `, 148); out.push(h, data, Buffer.alloc((512 - (data.length % 512)) % 512));
  }
  return gzipSync(Buffer.concat([...out, Buffer.alloc(1024)]), { level: 9 });
}
function files(dir, at) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((f) => { const p = join(dir, f.name); const name = `${at}/${f.name}`; if (f.isDirectory()) return [{ name: `${name}/`, mode: 0o755, dir: true }, ...files(p, name)]; return [{ name, data: readFileSync(p), mode: f.name === 'chrome-sandbox' ? 0o4755 : statSync(p).mode & 0o111 ? 0o755 : 0o644 }]; });
}
function linux() {
  const dir = unpack('linux-x64'); renameSync(join(dir, 'electron'), join(dir, 'SaveSwap')); chmodSync(join(dir, 'SaveSwap'), 0o755); const top = dir.split('/').pop(); const list = files(dir, top);
  const note = { name: `${top}/README.txt`, data: readFileSync('desktop/README.txt'), mode: 0o644 }; const plain = list.map((f) => (f.mode === 0o4755 ? { ...f, mode: 0o755 } : f));
  const tgz = `dist/SaveSwap-${version}-linux-x64.tar.gz`; writeFileSync(tgz, tar([{ name: `${top}/`, mode: 0o755, dir: true }, note, ...plain])); size(tgz);
  const folders = (p) => p.split('/').slice(1).map((_, i, all) => ({ name: `./${all.slice(0, i + 1).join('/')}/`, mode: 0o755, dir: true }));
  const entry = '[Desktop Entry]\nType=Application\nName=SaveSwap\nComment=Convert and edit game saves\nExec=/opt/SaveSwap/SaveSwap %f\nIcon=saveswap\nTerminal=false\nCategories=Utility;Game;\nStartupWMClass=SaveSwap\n';
  const data = [{ name: './', mode: 0o755, dir: true }, ...folders('./opt/SaveSwap'), ...list.map((f) => ({ ...f, name: f.name.replace(top, './opt/SaveSwap') })), ...folders('./usr/bin'), { name: './usr/bin/saveswap', mode: 0o777, link: '/opt/SaveSwap/SaveSwap' },
    ...folders('./usr/share/applications').slice(1), { name: './usr/share/applications/saveswap.desktop', data: Buffer.from(entry), mode: 0o644 }, ...folders('./usr/share/icons/hicolor/256x256/apps').slice(2), { name: './usr/share/icons/hicolor/256x256/apps/saveswap.png', data: png(256), mode: 0o644 }];
  const control = `Package: saveswap\nVersion: ${version}\nArchitecture: amd64\nMaintainer: DrRetroMod <DrRetroMod@users.noreply.github.com>\nInstalled-Size: ${Math.ceil(list.reduce((n, f) => n + (f.data?.length || 0), 0) / 1024)}\nDepends: libgtk-3-0 | libgtk-3-0t64, libnss3, libxss1, libxtst6, libatspi2.0-0 | libatspi2.0-0t64, libasound2 | libasound2t64, libgbm1, libdrm2, libsecret-1-0, xdg-utils\nSection: utils\nPriority: optional\nHomepage: https://github.com/DrRetroMod/SaveSwap\nDescription: Converts and edits game saves\n Converts game saves between emulators, memory cards, flash carts and consoles, offline.\n`;
  const member = (name, b) => { const h = Buffer.alloc(60, ' '); h.write(name, 0); h.write('0', 16); h.write('0', 28); h.write('0', 34); h.write('100644', 40); h.write(String(b.length), 48); h.write('`\n', 58); return [h, b, Buffer.from(b.length % 2 ? '\n' : '')]; };
  const deb = `dist/SaveSwap-${version}-linux-amd64.deb`; writeFileSync(deb, Buffer.concat([Buffer.from('!<arch>\n'), ...member('debian-binary', Buffer.from('2.0\n')), ...member('control.tar.gz', tar([{ name: './', mode: 0o755, dir: true }, { name: './control', data: Buffer.from(control), mode: 0o644 }])), ...member('data.tar.gz', tar(data))])); size(deb);
}

try { await import('../build.mjs'); const want = process.argv[2]; updateFile(); if (want !== 'update' && want !== 'linux') windows(); if (want !== 'update' && want !== 'windows') linux(); } finally { rmSync(tmp, { recursive: true, force: true }); }
