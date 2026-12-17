// Newer consoles, where a save is a folder of files. A folder travels through the app as a zip.
// Homebrew save managers and emulators keep the same files, so most conversions only move them.
import { hasAt, hex } from './bytes.js';
import { bad, choice, fileChoice, one, textChoice } from './kit.js';
import { isZip, zipList, zipStore } from './codecs.js';
import { isSfo, sfoText } from './psp.js';
import { decryptFile, encryptFile, guarded, isPfd, pfdKeys, pfdOpen, pfdSeal, ps3Keys, sfoSigned } from './ps3.js';
import { has, secret } from './keys.js';
import { isStfs, metaName, stfsRead } from './xbox.js';

/** Facts about a save that are not files: title ID, account, key. Kept under a symbol so it never shows up as a file. */
export const INFO = Symbol('info');
const JUNK = /(^|\/)(\.DS_Store|\._[^/]*|Thumbs\.db|desktop\.ini)$|(^|\/)__MACOSX\//i;
const listed = new WeakMap();
const namesIn = (b) => { if (!listed.has(b)) { let n = []; try { n = isZip(b) ? zipList(b).map((f) => f.name).filter((x) => !JUNK.test(x)) : []; } catch { n = []; } listed.set(b, n); } return listed.get(b); };
async function open(b) {
  if (!isZip(b)) bad('This console keeps a save as a folder of files. Drop the whole folder here, or a zip of it.');
  const files = []; let size = 0;
  for (const f of zipList(b)) {
    const name = f.name.replace(/\\/g, '/').replace(/^\/+/, ''); if (JUNK.test(name)) continue;
    if (name.split('/').some((x) => x === '..' || x === '__proto__')) bad('This zip holds unsafe file names.');
    size += f.size; if (size > 512 << 20) bad('This folder holds more than 512 MB, which is too much for a save. Open just one game’s save folder.'); files.push({ name, data: await f.data() });
  }
  return files.length ? files : bad('This folder is empty.');
}
export const folderFiles = open;
export const folderNames = namesIn;
/** The files below the folder that `path` matches. Stops if several different saves match. */
function below(files, path, what) {
  const found = new Map(); files.forEach((f) => { const m = f.name.match(path); if (m) { const k = m[0]; if (!found.has(k)) found.set(k, m); } });
  if (!found.size) return null;
  if (found.size > 1) bad(`This folder holds ${found.size} different ${what}. Open the folder of one game at a time.`);
  const [[prefix, m]] = found; return { m, prefix, files: files.filter((f) => f.name.startsWith(prefix)).map((f) => ({ name: f.name.slice(prefix.length), data: f.data })) };
}
/** Leaves out the outer folder, if everything sits in one. */
function inner(files) {
  const top = files[0].name.split('/')[0]; if (files[0].name === top || !files.every((f) => f.name.startsWith(`${top}/`))) return { files, notes: [] };
  return { top, files: files.map((f) => ({ name: f.name.slice(top.length + 1), data: f.data })), notes: [`The outer folder “${top}” was taken as the name of this backup, not as part of the save.`] };
}
const result = (files, info = {}, notes = []) => { if (!files.length) bad('This folder has no save files in it.'); const parts = Object.fromEntries(files.map((f) => [f.name, f.data])); parts[INFO] = info; return { parts, notes }; };
const filesOf = (p) => Object.keys(p).map((name) => ({ name, data: p[name] }));
const pack = (files, prefix = '', notes = [], extra = []) => one(zipStore([...files.map((f) => ({ name: prefix + f.name, data: f.data })), ...extra]), notes);
const folder = (f) => ({ ext: ['zip'], carries: ['files'], detect: (b) => (namesIn(b).some((n) => f.path.test(n)) ? f.score ?? 90 : 0), ...f });
const system = (id, name, formats) => ({ id, name, folder: true, parts: { files: 'Folder of save files' }, formats });
/** Loose files always go out inside one named folder, so reading them back is never a guess. */
const wrap = (name) => `${(name || 'save').replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').replace(/^\.+$/, 'save')}/`;
const digits = (v, n, what) => { const s = String(v || '').replace(/^0x/i, '').trim(); return new RegExp(`^[0-9a-f]{${n}}$`, 'i').test(s) ? s : bad(`Type the ${what} as ${n} hex digits.`); };
const COPY = 'Unzip it, then copy what is inside the folder into the save folder your emulator opens.';
const FIRST = 'Start the game once in the emulator first, so it makes its own save folder. Keep a copy of what was there.';

// ---------- Nintendo 3DS ----------
const CTR_SAVE = /^(?:.*\/)?(?:title\/)?(0004[0-9a-f]{4})\/([0-9a-f]{8})\/data\/00000001\//i; const CTR_EXT = /^(?:.*\/)?extdata\/([0-9a-f]{8})\/([0-9a-f]{8})\/user\//i;
const CHECKPOINT = /^(?:.*\/)?0x([0-9a-f]{5}) [^/]*\/[^/]+\//i; const ZEROS = '0'.repeat(32);
const CTR_ONE = /^([0-9a-f]{8})\/data\/00000001\//i; const CTR_EXT1 = /^([0-9a-f]{8})\/user\/(?!common\/|8[0-9a-f]{7}\/)/i; // One game's own folder, opened by itself.
const isExt = (p) => p[INFO]?.kind === 'extdata';
const ctrBare = (b) => hasAt(b, 0x100, 'DISA') || hasAt(b, 0x100, 'DIFF');
const n3ds = system('3ds', 'Nintendo 3DS / 2DS', [
  folder({
    id: 'files', name: 'Save files (Checkpoint, JKSM)', usedBy: 'Checkpoint, JKSM, PKSM, save editors, and the folder Azahar and Citra open with “Open Save Data Location”', kind: 'Console save manager', path: CHECKPOINT, score: 70,
    async read(b) {
      if (ctrBare(b)) bad('This is a whole 3DS save image. Export the save with Checkpoint or JKSM instead, which writes out the files inside.');
      const all = await open(b); const c = below(all, CHECKPOINT, 'backups'); if (!c) { const i = inner(all); return result(i.files, {}, i.notes); }
      return result(c.files, { low: hex(Uint8Array.from([0, 1, 2, 3], (i) => ((parseInt(c.m[1], 16) * 256) >>> (24 - i * 8)) & 255)), kind: /(^|\/)extdata\//i.test(c.prefix) ? 'extdata' : 'save' });
    },
    write: (p, o, name) => pack(filesOf(p), wrap(name), [`${COPY} For a 3DS, put them in a new folder inside the game’s Checkpoint or JKSM folder, then restore it.`, FIRST]),
  }),
  folder({
    id: 'azahar', name: 'Azahar and Citra folders', usedBy: 'Azahar, Citra, Lime3DS (the “sdmc” folder)', kind: 'Emulator', path: /(^|\/)title\/0004[0-9a-f]{4}\/[0-9a-f]{8}\/data\/00000001\/|(^|\/)extdata\/[0-9a-f]{8}\/[0-9a-f]{8}\/user\/|^[0-9a-f]{8}\/(data\/00000001\/|user\/(?!common\/|8[0-9a-f]{7}\/))/i,
    async read(b) {
      const all = await open(b); let s = below(all, CTR_SAVE, '3DS saves'); let e = s ? null : below(all, CTR_EXT, 'sets of 3DS extra data');
      if (!s && !e) { s = below(all, CTR_ONE, '3DS saves'); e = s ? null : below(all, CTR_EXT1, 'sets of 3DS extra data'); const x = s || e; if (x) x.m = [x.m[0], s ? '00040000' : '00000000', x.m[1]]; }
      const hit = s || e;
      if (!hit) bad('No 3DS save was found here. Open the folder that holds “title” or “extdata”, or choose “Save files” if this folder holds only the files.');
      const metaFile = all.find((f) => f.name === `${hit.prefix.slice(0, -1)}.metadata`);
      return result(hit.files, { low: hit.m[2].toLowerCase(), high: hit.m[1].toLowerCase(), kind: e ? 'extdata' : 'save', meta: metaFile?.data });
    },
    options: (p) => [textChoice('tid', isExt(p) ? 'Extra data ID (8 hex digits)' : 'Title ID (last 8 hex digits)', p[INFO]?.low || '', ''), choice('kind', 'This folder holds', [{ value: 'save', label: 'Save data' }, { value: 'extdata', label: 'Extra data (extdata)' }], isExt(p) ? 'extdata' : 'save')],
    write(p, o) {
      const id = digits(o.tid, 8, 'ID').toLowerCase(); const root = `sdmc/Nintendo 3DS/${ZEROS}/${ZEROS}`; const files = filesOf(p);
      if (o.kind === 'extdata') return pack(files, `${root}/extdata/00000000/${id.toUpperCase()}/user/`, ['Copy the “sdmc” folder over the one in Azahar’s user folder.', FIRST]);
      const at = `${root}/title/${p[INFO]?.high || '00040000'}/${id}/data/00000001`; const meta = p[INFO]?.meta;
      return pack(files, `${at}/`, ['Copy the “sdmc” folder over the one in Azahar’s user folder.', FIRST], meta ? [{ name: `${at}.metadata`, data: meta }] : []);
    },
  }),
]);

// ---------- Nintendo Switch ----------
const NX_META = '.nx_save_meta.bin'; const YUZU = /^(?:.*\/)?(?:nand\/)?user\/save\/(?:0{16}\/)?([0-9a-f]{32})\/([0-9a-f]{16})\//i; const YUZU_ONE = /^()(01[0-9a-f]{14})\//i;
const id64 = (b, o) => hex(b.slice(o, o + 8).reverse());
const nx = system('switch', 'Nintendo Switch', [
  folder({
    id: 'files', name: 'Save files (JKSV, Checkpoint)', usedBy: 'JKSV, Checkpoint, save editors, and the folder Ryujinx, Eden or Citron open with “Open Save Data”', kind: 'Console save manager', path: /(^|\/)\.nx_save_meta\.bin$|(^|\/)0x01[0-9a-f]{14} [^/]*\//i,
    async read(b) {
      const all = await open(b); const c = below(all, /^(?:.*\/)?0x(01[0-9a-f]{14}) [^/]*\/[^/]+\//i, 'backups'); const i = c ? { files: c.files, notes: [] } : inner(all);
      const m = i.files.find((f) => f.name === NX_META); const ok = m && hasAt(m.data, 0, 'JKSV') && m.data.length > 28;
      return result(i.files.filter((f) => f !== m), { tid: ok ? id64(m.data, 5) : c?.m[1].toLowerCase(), meta: ok ? m.data : null }, i.notes);
    },
    options: (p) => (p[INFO]?.meta ? [choice('meta', 'JKSV details file', [{ value: 'no', label: 'Leave out (for emulators)' }, { value: 'yes', label: 'Include (for JKSV)' }])] : []),
    write: (p, o, name) => pack(filesOf(p), wrap(name), [`${COPY} For a Switch, put the zip or folder with the game’s JKSV backups, then restore it.`, FIRST], o.meta === 'yes' && p[INFO]?.meta ? [{ name: wrap(name) + NX_META, data: p[INFO].meta }] : []),
  }),
  folder({
    id: 'ryujinx', name: 'Ryujinx save folder', usedBy: 'Ryujinx (bis/user/save/…)', kind: 'Emulator', path: /(^|\/)ExtraData[01]$/,
    async read(b) {
      const all = await open(b); const hit = below(all, /^(?:.*\/)?(?=ExtraData[01]$)/, 'Ryujinx saves') || (all.every((f) => /^[01]\//.test(f.name)) ? { prefix: '' } : bad('Open the numbered Ryujinx folder that holds “0”, “1” and “ExtraData0”.'));
      const mine = all.filter((f) => f.name.startsWith(hit.prefix)).map((f) => ({ name: f.name.slice(hit.prefix.length), data: f.data })); const side = mine.some((f) => f.name.startsWith('0/')) ? '0/' : '1/';
      const x = mine.find((f) => f.name === 'ExtraData0') || mine.find((f) => f.name === 'ExtraData1'); const tid = x ? id64(x.data, 0) : ''; const files = mine.filter((f) => f.name.startsWith(side)).map((f) => ({ name: f.name.slice(2), data: f.data }));
      return files.length ? result(files, { tid, extra: x?.data }, tid ? [`Title ID: ${tid.toUpperCase()}.`] : []) : bad('This Ryujinx save has no files in it yet.');
    },
    write(p) {
      const files = filesOf(p); const x = p[INFO]?.extra; const twice = ['0/', '1/'].flatMap((d) => files.map((f) => ({ name: d + f.name, data: f.data })));
      return pack(twice, '', ['Start the game once in Ryujinx, close it, right-click the game and open its user save folder. Go up one level and replace the “0” and “1” folders there.'], x ? ['ExtraData0', 'ExtraData1'].map((name) => ({ name, data: x })) : []);
    },
  }),
  folder({
    id: 'yuzu', name: 'Eden, Citron and yuzu folders', usedBy: 'Eden, Citron, Suyu, Sudachi, yuzu (nand/user/save/…)', kind: 'Emulator', path: /(^|\/)user\/save\/(0{16}\/)?[0-9a-f]{32}\/[0-9a-f]{16}\/|^01[0-9a-f]{14}\//i,
    async read(b) { const all = await open(b); const s = below(all, YUZU, 'Switch saves') || below(all, YUZU_ONE, 'Switch saves') || bad('Open the folder that holds “nand” or “user/save”, or choose “Save files” if this folder holds only the files.'); return result(s.files, { tid: s.m[2].toLowerCase(), user: s.m[1] }); },
    options: (p) => [textChoice('tid', 'Title ID (16 hex digits)', (p[INFO]?.tid || '').toUpperCase()), textChoice('user', 'Profile folder (32 hex digits; zeros for saves shared by all)', p[INFO]?.user || ZEROS)],
    write: (p, o) => pack(filesOf(p), `nand/user/save/${'0'.repeat(16)}/${digits(o.user, 32, 'profile folder').toUpperCase()}/${digits(o.tid, 16, 'title ID').toUpperCase()}/`, ['Copy the “nand” folder over the emulator’s own. The profile folder must be the one your emulator already uses.']),
  }),
]);

// ---------- Wii U ----------
const MII = /^(?:.*\/)?(0005[0-9a-f]{4})([0-9a-f]{8})\/\d+\/(?=(?:common|8[0-9a-f]{7})\/)/i; const CEMU = /^(?:.*\/)?(0005[0-9a-f]{4})\/([0-9a-f]{8})\/user\//i; const CEMU_ONE = /^()([0-9a-f]{8})\/user\/(?=common\/|8[0-9a-f]{7}\/)/i; const ACCOUNT = /^8[0-9a-f]{7}$/i;
const accounts = (p) => [...new Set(Object.keys(p).map((n) => n.split('/')[0]).filter((n) => ACCOUNT.test(n)))];
const wiiuOptions = (p, ids) => { const a = accounts(p); return [...(a.length ? [choice('from', 'Account to keep', [...a.map((v) => ({ value: v, label: v })), ...(a.length > 1 ? [{ value: '*', label: 'All of them, unchanged' }] : [])])] : []), ...(a.length ? [textChoice('to', 'Account number on the target (Cemu starts at 80000001)', '80000001')] : []), ...(ids ? [textChoice('high', 'Title ID, first 8 digits', p[INFO]?.high || '00050000'), textChoice('low', 'Title ID, last 8 digits', p[INFO]?.low || '')] : [])]; };
function wiiuFiles(p, o) {
  const a = accounts(p); if (!a.length || o.from === '*') return filesOf(p);
  const from = o.from || a[0]; const to = digits(o.to || '80000001', 8, 'account number').toLowerCase(); if (!ACCOUNT.test(to)) bad('A Wii U account number starts with 8, such as 80000001.');
  return filesOf(p).filter((f) => { const t = f.name.split('/')[0]; return !ACCOUNT.test(t) || t === from; }).map((f) => ({ name: f.name.startsWith(`${from}/`) ? to + f.name.slice(8) : f.name, data: f.data }));
}
const wiiuTree = (files) => files.map((f) => ({ name: f.name.replace(/^c\//, 'common/').replace(/^u\//, '80000001/'), data: f.data })).filter((f) => f.name !== 'savemiiMeta.json');
const ids = (o) => [digits(o.high, 8, 'title ID').toLowerCase(), digits(o.low, 8, 'title ID').toLowerCase()];
const wiiu = system('wiiu', 'Nintendo Wii U', [
  folder({
    id: 'files', name: 'Save files (common and account folders)', usedBy: 'SaveMii slots, Loadiine, FTP copies, and the “user” folder inside Cemu’s “Save directory”', kind: 'Console save manager', path: /(^|\/)(common|8000000[0-9a-f])\/[^/]/i, score: 65,
    async read(b) { const i = inner(await open(b)); const t = /^(8000000[0-9a-f]|common|[cu])$/i.test(i.top || '') ? { files: i.files.map((f) => ({ name: `${i.top}/${f.name}`, data: f.data })), notes: [] } : i; return result(wiiuTree(t.files), {}, t.notes); },
    options: (p) => wiiuOptions(p), write: (p, o, name) => pack(wiiuFiles(p, o), wrap(name), ['In Cemu, right-click the game, open its save directory, and copy these folders into “user”.', FIRST]),
  }),
  folder({
    id: 'savemii', name: 'SaveMii backup', usedBy: 'SaveMii on a Wii U (SD card, wiiu/backups)', kind: 'Console save manager', path: /(^|\/)0005[0-9a-f]{12}\/\d+\/|(^|\/)savemiiMeta\.json$/i, score: 92,
    async read(b) { const all = await open(b); const s = below(all, MII, 'SaveMii backups'); if (s) return result(wiiuTree(s.files), { high: s.m[1].toLowerCase(), low: s.m[2].toLowerCase() }); const i = inner(all); return result(wiiuTree(i.files), {}, i.notes); },
    options: (p) => [...wiiuOptions(p, true), textChoice('slot', 'SaveMii slot (0 to 255)', '0')],
    write(p, o) { const [h, l] = ids(o); const slot = Number(o.slot); if (!Number.isInteger(slot) || slot < 0 || slot > 255) bad('The slot must be a number from 0 to 255.'); return pack(wiiuFiles(p, o), `wiiu/backups/${h}${l}/${slot}/`, ['Copy “wiiu” to the SD card, then restore this slot in SaveMii. The account number must be the one on your Wii U, which SaveMii shows.']); },
  }),
  folder({
    id: 'cemu', name: 'Cemu folders', usedBy: 'Cemu (the “mlc01” folder), raw copies of a Wii U’s storage', kind: 'Emulator', path: /(^|\/)0005[0-9a-f]{4}\/[0-9a-f]{8}\/user\/|^[0-9a-f]{8}\/user\/(common|8[0-9a-f]{7})\//i, score: 94,
    async read(b) { const all = await open(b); const s = below(all, CEMU, 'Wii U saves') || below(all, CEMU_ONE, 'Wii U saves') || bad('Open the folder that holds “mlc01” or “usr/save”, or choose “Save files” if this folder holds only the files.'); return result(s.files, { high: s.m[1].toLowerCase() || undefined, low: s.m[2].toLowerCase() }); },
    options: (p) => wiiuOptions(p, true), write(p, o) { const [h, l] = ids(o); return pack(wiiuFiles(p, o), `mlc01/usr/save/${h}/${l}/user/`, ['Copy the “mlc01” folder over Cemu’s own.', FIRST]); },
  }),
]);

// ---------- PlayStation 3 ----------
const PS3_HINT = 'Each game has its own key, called “secure file ID”. Type it, or add a games.conf key list from Apollo or pfdtool.';
const keyInput = { id: 'key', label: 'Game key', need: true, text: true, hint: PS3_HINT, match: /^games\.conf$/i };
// Homebrew and downloaded PSP games share the PS3's folder naming. PARAM.SFO tells them apart: a PSP save has category MS.
const isPspSfo = (b) => { try { return !!b && sfoText(b, 'CATEGORY') === 'MS'; } catch { return false; } };
const pspFolder = (b) => { try { const f = zipList(b).find((x) => /(^|\/)PARAM\.SFO$/i.test(x.name)); return isPspSfo(f?.stored()); } catch { return false; } };
const ps3Root = async (b) => { const all = await open(b); if (all.some((f) => /(^|\/)PARAM\.SFO$/i.test(f.name) && isPspSfo(f.data))) bad('This is a PSP save, not a PS3 save. Open its folder without zipping it, or open its data file together with PARAM.SFO.'); return below(all, /^(?:.*\/)?(?=PARAM\.SFO$)/i, 'PS3 saves') || (all.some((f) => /^PARAM\.SFO$/i.test(f.name)) ? { prefix: '', files: all } : bad('A PS3 save folder always has a PARAM.SFO file. None was found here.')); };
const find = (files, name) => files.find((f) => f.name.toUpperCase() === name)?.data;
const ps3Info = (files, prefix) => { const sfo = find(files, 'PARAM.SFO'); return { dir: sfoText(sfo, 'SAVEDATA_DIRECTORY') || prefix.split('/').slice(-2)[0] || 'SAVE', title: [sfoText(sfo, 'TITLE'), sfoText(sfo, 'SUB_TITLE')].filter(Boolean).join(', ').replace(/\s+/g, ' ') }; };
const lockedIn = (pfd, files) => guarded(pfd).filter((e) => find(files, e.name.toUpperCase())?.length);
const RPCS3 = /(^|\/)(B[CL][A-Z]{2}|NP[A-Z]{2}|MRTC)\d{5}[^/]*\/PARAM\.SFO$/i;
const ps3 = system('ps3', 'Sony PlayStation 3', [
  folder({
    id: 'console', name: 'PS3 save (protected)', keys: 'ps3', keyIds: (p, o = {}) => { const raw = p[INFO]?.pfd || o.pfd; return raw && isPfd(raw) && lockedIn(pfdOpen(raw), filesOf(p)).length ? pfdKeys(raw) : []; }, usedBy: 'PS3 (PS3/SAVEDATA on a USB stick), Apollo Save Tool', kind: 'Console save', path: /(^|\/)PARAM\.PFD$/i, score: 96, inputs: [keyInput],
    async read(b, ctx = {}) {
      const r = await ps3Root(b); const raw = find(r.files, 'PARAM.PFD') || bad('This save has no PARAM.PFD, so it is not protected. Choose “RPCS3 save”.'); const pfd = pfdOpen(raw); const info = ps3Info(r.files, r.prefix); const id = info.dir.slice(0, 9);
      const locked = lockedIn(pfd, r.files); if (locked.length) secret('ps3wrap'); const keys = ps3Keys(ctx.key, id); const used = {}; const tails = {}; const plain = new Map();
      if (locked.length && !keys.length) bad(`${info.title || id}: this save is encrypted. Add the key for ${id} below to open it.`);
      for (const e of locked) { const file = find(r.files, e.name.toUpperCase()); const d = decryptFile(pfd, e, keys, file); if (!d) bad(`This key does not fit ${e.name}. Every game, and sometimes every file, has its own.`); plain.set(e.name.toUpperCase(), d.data); used[e.name.toUpperCase()] = d.id; tails[e.name.toUpperCase()] = d.tail; }
      return result(r.files.filter((f) => f.name.toUpperCase() !== 'PARAM.PFD').map((f) => ({ name: f.name, data: plain.get(f.name.toUpperCase()) || f.data })), { ...info, pfd: raw, keys: used, tails }, [info.title && `Game: ${info.title}`, locked.length ? `Decrypted ${locked.length} file${locked.length === 1 ? '' : 's'}. The checksums prove the key is right.` : 'No file in this save is encrypted, so no key was needed.', !pfd.checked && 'The checksum of PARAM.PFD was not checked, because that needs a console key.'].filter(Boolean));
    },
    options: (p) => (p[INFO]?.pfd ? [] : [fileChoice('pfd', 'PARAM.PFD from this game’s save on your PS3', 'Save once in the game on your PS3 and copy that save to a USB stick. Its PARAM.PFD is needed as a base.'), { ...fileChoice('key', 'Game key', PS3_HINT), text: true }]),
    write(p, o) {
      const info = p[INFO] || {}; const raw = info.pfd || o.pfd || bad('Add a PARAM.PFD from this game first.'); const pfd = pfdOpen(raw); const files = filesOf(p); const sfo = find(files, 'PARAM.SFO') || bad('PARAM.SFO is missing from this save.');
      const notes = []; if (!has('ps3sfo')) notes.push('SaveSwap could not check that PARAM.SFO and PARAM.PFD belong together, because that needs a console key. Use both from the same PS3 save.'); else if (!sfoSigned(pfd, sfo)) bad('This PARAM.SFO is not the one that PARAM.PFD was made for. Use the PARAM.SFO and PARAM.PFD from the same PS3 save.');
      const keys = info.keys ? [] : ps3Keys(o.key, (info.dir || '').slice(0, 9)); const names = guarded(pfd); const out = files.map((f) => {
        const e = names.find((x) => x.name.toUpperCase() === f.name.toUpperCase()); if (!e || !f.data.length) return f;
        const id = info.keys?.[f.name.toUpperCase()] || (keys.length === 1 ? keys[0] : bad(keys.length ? 'This key list has several keys for this game. Type the one for this save.' : 'Add the game key first.')); return { name: f.name, data: encryptFile(pfd, e, id, f.data, info.tails?.[f.name.toUpperCase()]) };
      });
      return pack(out, `PS3/SAVEDATA/${info.dir}/`, ['This keeps the signature of the PS3 account it came from, so it goes back to that same account. For another account or console, resign it with Apollo Save Tool on the PS3.', ...notes], [{ name: `PS3/SAVEDATA/${info.dir}/PARAM.PFD`, data: lockedIn(pfd, files).length ? pfdSeal(pfd) : raw }]);
    },
  }),
  folder({
    id: 'rpcs3', name: 'RPCS3 save (not protected)', usedBy: 'RPCS3 (dev_hdd0/home/00000001/savedata), save editors', kind: 'Emulator', path: RPCS3, score: 80, detect: (b) => (namesIn(b).some((n) => RPCS3.test(n)) && !pspFolder(b) ? 80 : 0),
    async read(b) { const r = await ps3Root(b); const raw = find(r.files, 'PARAM.PFD'); if (raw && isPfd(raw) && lockedIn(pfdOpen(raw), r.files).length) bad('This save comes from a PS3 and is locked. Choose “PS3 save (protected)”. If you already unlocked it with another tool, take PARAM.PFD out of the folder first.'); const info = ps3Info(r.files, r.prefix); return result(r.files.filter((f) => f.name.toUpperCase() !== 'PARAM.PFD'), raw ? { ...info, pfd: raw } : info, info.title ? [`Game: ${info.title}`] : []); },
    write: (p) => pack(filesOf(p), `${p[INFO]?.dir || 'SAVE'}/`, ['Copy this folder into RPCS3’s dev_hdd0/home/00000001/savedata.']),
  }),
]);

// ---------- PS Vita and PlayStation 4 ----------
// Both keep a save as a folder with a “sce_sys” folder inside. Only decrypted copies can be moved; the console’s own encryption is tied to the account and cannot be made here.
const SCE = /^(?:.*\/)?(?=sce_sys\/)/i;
async function sceRead(b, what, locked) {
  const all = await open(b); if (all.some((f) => locked.test(f.name))) bad(`This ${what} save is still encrypted. Copy it from the console with Apollo Save Tool, which decrypts it.`);
  const r = below(all, SCE, `${what} saves`) || (all.some((f) => /^sce_sys\//i.test(f.name)) ? { prefix: '', files: all } : null); const sfo = r && find(r.files, 'SCE_SYS/PARAM.SFO');
  if (!r) bad(`No decrypted ${what} save was found. It always has a folder named “sce_sys” inside.`); const at = r.prefix.split('/').slice(0, -1);
  if (sfo && !isSfo(sfo)) bad('The param.sfo in this save is damaged.');
  return { ...r, at, sfo, title: sfo ? [sfoText(sfo, 'MAINTITLE'), sfoText(sfo, 'SUBTITLE'), sfoText(sfo, 'TITLE')].filter(Boolean).slice(0, 2).join(', ').replace(/\s+/g, ' ') : '' };
}
const product = (v, kind, sample) => (kind.test(String(v || '').trim()) ? String(v).trim().toUpperCase() : bad(`Type the game’s ID, such as ${sample}.`));
const SERIAL = /^[A-Z]{4}\d{5}$/i; const serialIn = (list) => list.map((x) => x.match(/(?:^|_)([A-Z]{4}\d{5})(?=_|$)/i)?.[1]).filter(Boolean).pop()?.toUpperCase();
const SAME_GAME = 'The game’s region and version should match. Start the game once and save first, and keep a copy of that save.';
const VITA_LOCK = /(^|\/)sce_pfs\//i; const VITA_DIR = /^(?:(?:.*\/)?user\/\d\d\/savedata\/|(?:.*\/)?savegames\/)?([A-Z]{4}\d{5})(?:_[^/]*)?\//i;
// Vita3K only makes “sce_sys” for games that ask for it, so its folders are also found by the game ID.
const vitaRead = async (b) => { const all = await open(b); const one = all.some((f) => /(^|\/)sce_sys\/param\.sfo$/i.test(f.name) || VITA_LOCK.test(f.name)) ? null : below(all, VITA_DIR, 'PS Vita saves'); if (one) return result(one.files, { id: one.m[1].toUpperCase(), bare: true }); const r = await sceRead(b, 'PS Vita', VITA_LOCK); return result(r.files, { id: serialIn(r.at), dir: r.at.at(-1)?.replace(/^[A-Z]{4}\d{5}_/i, '') }, r.title ? [`Game: ${r.title}`] : []); };
const vitaOptions = (p) => [textChoice('tid', 'Game ID', p[INFO]?.id || '', 'Nine characters, such as PCSE00120.')];
const vita = system('vita', 'Sony PlayStation Vita', [
  folder({
    id: 'vita3k', name: 'Vita3K folders', usedBy: 'Vita3K (the “ux0” folder)', kind: 'Emulator', path: /(^|\/)user\/\d\d\/savedata\/[^/]+\/(?!sce_pfs)|^PC[A-Z]{2}\d{5}\/(?!sce_pfs)/i, score: 92, read: vitaRead, options: vitaOptions,
    write(p, o) { const id = product(o.tid || p[INFO]?.id, SERIAL, 'PCSE00120'); return pack(filesOf(p), `ux0/user/00/savedata/${id}/`, ['Copy the “ux0” folder over the one in Vita3K’s storage folder.', SAME_GAME]); },
  }),
  folder({
    id: 'apollo', name: 'Decrypted save for a PS Vita', usedBy: 'PS Vita with Apollo Save Tool (data/savegames)', kind: 'Console save manager', path: /(^|\/)[A-Z]{4}\d{5}_[^/]+\/sce_sys\//i, score: 94, read: vitaRead, options: vitaOptions,
    write(p, o) { const id = product(o.tid || p[INFO]?.id, SERIAL, 'PCSE00120'); return pack(filesOf(p), `data/savegames/${id}_${p[INFO]?.dir || id}/`, ['Copy the “data” folder to ux0: on the PS Vita, then import the save with Apollo Save Tool. It encrypts the save for that console.', SAME_GAME, ...(p[INFO]?.bare ? ['This save has no “sce_sys/param.sfo”, because Vita3K did not make one. If the import fails, copy that file from a save the same game made on your PS Vita.'] : [])]); },
  }),
]);
const PS4_LOCK = /(^|\/)SAVEDATA\/[0-9a-f]{16}\/CUSA\d{5}\//i; const ps4Read = async (b) => { const r = await sceRead(b, 'PlayStation 4', PS4_LOCK); return result(r.files, { id: (r.sfo && sfoText(r.sfo, 'TITLE_ID')) || serialIn(r.at), dir: (r.sfo && sfoText(r.sfo, 'SAVEDATA_DIRECTORY')) || r.at.at(-1)?.replace(/^[0-9a-f]{8}_CUSA\d{5}_/i, '') }, r.title ? [`Game: ${r.title}`] : []); };
const ps4Options = (p) => [textChoice('tid', 'Game ID', p[INFO]?.id || '', 'CUSA and five digits.'), textChoice('dir', 'Save folder name', p[INFO]?.dir || '', 'The name the game gives this save.')];
const ps4Ids = (p, o) => ({ id: product(o.tid || p[INFO]?.id, SERIAL, 'CUSA00001'), dir: String(o.dir || p[INFO]?.dir || '').trim().replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').replace(/^\.+$/, '') || bad('Type the name of the save folder.') });
const ps4 = system('ps4', 'Sony PlayStation 4', [
  folder({
    id: 'shadps4', name: 'shadPS4 folders', usedBy: 'shadPS4 (user/home/1000/savedata)', kind: 'Emulator', path: /(^|\/)savedata\/CUSA\d{5}\/[^/]+\/sce_sys\//i, score: 96, read: ps4Read, options: ps4Options,
    write(p, o) { const { id, dir } = ps4Ids(p, o); return pack(filesOf(p), `home/1000/savedata/${id}/${dir}/`, ['Copy the “home” folder over the one in shadPS4’s user folder. 1000 is its first user.', SAME_GAME]); },
  }),
  folder({
    id: 'apollo', name: 'Decrypted save for a PS4', usedBy: 'PS4 with Apollo Save Tool (PS4/APOLLO on a USB stick)', kind: 'Console save manager', path: /(^|\/)[0-9a-f]{8}_[A-Z]{4}\d{5}_[^/]+\/sce_sys\//i, score: 96, read: ps4Read, options: ps4Options,
    write(p, o) { const { id, dir } = ps4Ids(p, o); return pack(filesOf(p), `PS4/APOLLO/00000001_${id}_${dir}/`, ['Copy the “PS4” folder to a USB stick, then import and resign the save with Apollo Save Tool on the PS4. This app cannot sign it for an account.', SAME_GAME]); },
  }),
]);

// ---------- original Xbox ----------
const UDATA = /^(?:.*\/)?UDATA\/(?=[0-9a-f]{8}\/)/i; const TITLE = /^([0-9a-f]{8})\//i;
const xbGames = (p) => { const g = new Map(); Object.keys(p).forEach((n) => { const m = n.match(TITLE); if (m && !g.has(m[1])) { const t = Object.keys(p).find((x) => x.toLowerCase() === `${m[1].toLowerCase()}/titlemeta.xbx`); g.set(m[1], t ? metaName(p[t], 'TitleName') : ''); } }); return [...g].map(([value, n]) => ({ value, label: n ? `${n} (${value})` : value })); };
const xbox = system('xbox', 'Microsoft Xbox', [
  folder({
    id: 'udata', name: 'UDATA folder', usedBy: 'Xbox hard disk and memory units (through a file manager or FTP), xemu, save collections', kind: 'Console save', path: /(^|\/)(UDATA\/[0-9a-f]{8}\/|[0-9a-f]{8}\/TitleMeta\.xbx$)/i, score: 92,
    async read(b) {
      const all = await open(b); const s = below(all, UDATA, 'Xbox drives') || below(all, /^(?:.*\/)?(?=[0-9a-f]{8}\/TitleMeta\.xbx$)/i, 'groups of Xbox saves') || { files: all }; const files = s.files.filter((f) => TITLE.test(f.name));
      if (!files.length) bad('No Xbox save was found. Open the folder named “UDATA”, or a game’s folder with its 8-digit name.');
      const r = result(files); const g = xbGames(r.parts); r.notes.push(`${g.length} game${g.length === 1 ? '' : 's'}: ${g.map((x) => x.label).join(', ')}.`); return r;
    },
    options: (p) => { const g = xbGames(p); return g.length > 1 ? [choice('game', 'Game to keep', [{ value: '*', label: 'All games' }, ...g])] : []; },
    write: (p, o) => pack(filesOf(p).filter((f) => !o.game || o.game === '*' || f.name.startsWith(`${o.game}/`)), 'UDATA/', ['Copy these into UDATA on the E drive. Some games sign saves with the console’s own key, and those only load on the Xbox they came from.']),
  }),
]);

// ---------- Xbox 360 ----------
const XENIA = /^(?:.*\/)?(?:([0-9a-f]{16})\/)?([0-9a-f]{8})\/00000001\/([^/]+)\//i;
const x360 = system('x360', 'Microsoft Xbox 360', [
  {
    id: 'con', name: 'Xbox 360 save package', ext: ['con', 'bin', 'xbsav'], usedBy: 'Xbox 360 (Content folder on a USB stick), Horizon, Modio', kind: 'Console save', carries: ['files'], readOnly: 'An Xbox 360 only accepts saves signed with a console’s private key, so this app can only read these.', detect: (b) => (isStfs(b) ? 96 : 0),
    read(b, ctx = {}) { const s = stfsRead(b); const title = hex(s.titleId).toUpperCase(); return result(s.files, { title, profile: hex(s.profile).toUpperCase(), save: ctx.file || ctx.name || 'save', head: s.head }, [`${s.game || `Title ${title}`}${s.title ? `: ${s.title}` : ''}.`, ...(s.type === 1 ? [] : ['This package is not marked as a save. It may be a profile or game content.'])]); },
  },
  folder({
    id: 'files', name: 'Files inside', usedBy: 'Save editors, Xenia save folders', kind: 'Save editors', path: /^\b$/, score: 0,
    async read(b) { const i = inner(await open(b)); return result(i.files, {}, i.notes); }, write: (p, o, name) => pack(filesOf(p), wrap(name)),
  }),
  folder({
    id: 'xenia', name: 'Xenia folders', usedBy: 'Xenia Canary and Xenia (the “content” folder)', kind: 'Emulator', path: /(^|\/)[0-9a-f]{8}\/00000001\/[^/]+\/[^/]/i, score: 88,
    async read(b) { const all = await open(b); const s = below(all, XENIA, 'Xbox 360 saves') || bad('Open the folder that holds “content”, or choose “Files inside”.'); return result(s.files, { xuid: s.m[1], title: s.m[2].toUpperCase(), save: s.m[3] }); },
    options: (p) => [textChoice('title', 'Title ID (8 hex digits)', p[INFO]?.title || ''), textChoice('save', 'Save name (the package’s file name)', p[INFO]?.save || ''), textChoice('xuid', 'Xenia profile ID (16 hex digits, blank for older Xenia)', p[INFO]?.xuid || '')],
    write(p, o) {
      const info = p[INFO] || {}; const title = digits(o.title, 8, 'title ID').toUpperCase(); const save = String(o.save || '').trim(); if (!save || /[\\/:*?"<>|]/.test(save)) bad('Type the save’s name. Use the file name of the Xbox 360 package.');
      const root = `content/${o.xuid ? `${digits(o.xuid, 16, 'profile ID').toUpperCase()}/` : ''}${title}`; const extra = [];
      if (info.head && o.xuid) { const h = new Uint8Array(0xa000); h.set(info.head); h.set(new TextEncoder().encode(save).slice(0, 41), 0x971a); extra.push({ name: `${root}/Headers/00000001/${save}.header`, data: h }); }
      return pack(filesOf(p), `${root}/00000001/${save}/`, ['Copy the “content” folder over Xenia’s own. In Xenia Canary, the profile ID is the 16-digit folder already inside “content”.'], extra);
    },
  }),
]);

export const FOLDERS = [n3ds, wiiu, nx, ps3, vita, ps4, xbox, x360];
