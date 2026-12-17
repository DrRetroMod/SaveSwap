// Consoles with one or two kinds of save file, plus PSP, Wii and Famicom Disk System.
import { ascii, concat, deflate, filled, fmtSize, hasAt, inflate, isBlank, put32, resize, swapBytes, text, u16, u32 } from './bytes.js';
import { K, bad, choice, fileChoice, one, range, raw, textChoice } from './kit.js';
import { zipStore } from './codecs.js';
import * as psp from './psp.js';
import { isWii, wiiRead } from './wii.js';
import * as patch from './patches.js';
import * as np from './ngp.js';

/** The MVS BIOS writes “BACKUP RAM OK” into its memory. Emulators on PCs often keep each pair of bytes swapped. */
const mvsSwapped = (b) => hasAt(b, 0x10, 'ABKCPUR MAO ');
// FinalBurn Neo .fs: “FB1 FS1 ”, chunk size, three version numbers, packed size, 32-byte game name, frame number, 12 zero bytes, then zlib data.
const FS_HINT = 'It names the game and the emulator version. Only the saved data inside is replaced, in a new file.';
const isFs = (b) => hasAt(b, 0, 'FB1 FS1 ') && b.length > 0x48;
async function fsOpen(b) {
  if (!isFs(b)) bad('This is not a FinalBurn Neo .fs file.'); const n = u32(b, 0x18, true); if (0x48 + n > b.length) bad('This FinalBurn Neo file is cut short.');
  const d = await inflate(b.slice(0x48, 0x48 + n)); return d.length >= 64 * K && d.length <= 80 * K && mvsSwapped(d) ? d : bad(`This FinalBurn Neo file belongs to “${text(b, 0x1c, 32)}”, which does not look like a Neo Geo cabinet game. Only those can be opened.`);
}
/** A save with one known size (or several) and no wrapper. */
const plain = (id, name, ext, usedBy, part, sizes, detect, kind = 'Emulator / cartridge dump') => ({
  ...raw({ id, name, ext, usedBy, sizes, part, fill: 0 }), kind, ...(detect && { detect }), ...(sizes.length === 1 && { options: () => [], write: (p) => one(p[part]) }),
});
const simple = (id, name, parts, formats) => ({ id, name, parts, formats });

// ---------- PSP ----------
const listed = (sfo) => { const f = psp.sfoField(sfo, 'SAVEDATA_FILE_LIST'); const r = []; if (f) for (let o = f.at; o < f.at + f.size; o += 32) { const n = text(sfo, o, 13); if (n) r.push(n); } return r; };
const sfoTitle = (s) => [psp.sfoText(s, 'TITLE'), psp.sfoText(s, 'SAVEDATA_TITLE')].filter(Boolean).join(', ');
const SFO_HINT = 'PARAM.SFO from the same save folder. It proves the key is right and is needed to encrypt again.';
const pspSystem = simple('psp', 'Sony PlayStation Portable (PSP)', { data: 'Game save data', sfo: 'PARAM.SFO' }, [
  {
    id: 'enc', name: 'Encrypted save (as on the console)', keys: 'psp', keyIds: (p, o = {}) => psp.pspWriteKeys(p.sfo || o.sfo), ext: ['bin'], usedBy: 'PSP, PS Vita (PSP games and Adrenaline), PPSSPP', kind: 'Console save', carries: ['data'], detect: () => 0,
    inputs: [{ id: 'sfo', label: 'PARAM.SFO', hint: SFO_HINT, match: /\.sfo$/i }, { id: 'key', label: 'Game key', text: true, hint: '16 bytes, from a key list or the SGKeyDumper homebrew. The oldest games need none.', match: /key.*\.(bin|key)$|gamekey/i }],
    read(b, ctx = {}) {
      if (psp.isSfo(b)) bad('This is PARAM.SFO. Open the save’s data file (often DATA.BIN) instead, and add PARAM.SFO next to it.');
      if (ctx.sfo) psp.sfoField(ctx.sfo, 'TITLE');
      const r = psp.pspDecrypt(b, ctx); const t = ctx.sfo ? sfoTitle(ctx.sfo) : '';
      return { parts: { data: r.data, ...(ctx.sfo && { sfo: ctx.sfo }) }, notes: [...(t ? [`Game: ${t}`] : []), r.plain ? 'This save is not encrypted, so no key was needed.' : r.proven ? 'The checksum in PARAM.SFO matches, so the key is right.' : 'The key could not be checked against PARAM.SFO. Look at the data under Edit: a right key shows structure, a wrong one only noise.'] };
    },
    options: (p) => [...(p.sfo ? [] : [fileChoice('sfo', 'PARAM.SFO', SFO_HINT)]), { ...fileChoice('key', 'Game key', '16-byte key file, or type 32 hex digits.'), text: true }, textChoice('inner', 'File name inside the save folder', p.sfo ? listed(p.sfo)[0] || 'DATA.BIN' : 'DATA.BIN')],
    write(p, o) {
      const sfo = p.sfo || o.sfo || bad('Add the PARAM.SFO from this save’s folder first.'); const r = psp.pspEncrypt(p.data, { key: o.key, sfo, name: o.inner });
      const [stem, ext] = r.name.includes('.') ? [r.name.slice(0, r.name.lastIndexOf('.')), r.name.slice(r.name.lastIndexOf('.') + 1)] : [r.name, ''];
      return { files: [{ bytes: r.data, name: stem, ext }, { bytes: r.sfo, name: 'PARAM', ext: 'SFO' }], notes: ['Put both files in the save folder, with these names.'] };
    },
  },
  {
    id: 'plain', name: 'Decrypted save data', ext: ['bin'], usedBy: 'Save editors, cheat makers, PPSSPP with save encryption turned off', kind: 'Emulator', carries: ['data'], detect: () => 0,
    inputs: [{ id: 'sfo', label: 'PARAM.SFO', hint: SFO_HINT, match: /\.sfo$/i }],
    read: (b, ctx = {}) => ({ parts: { data: b, ...(ctx.sfo && { sfo: ctx.sfo }) } }), write: (p) => one(p.data),
  },
]);

// ---------- Wii ----------
const wii = simple('wii', 'Nintendo Wii', { files: 'Save files' }, [
  {
    id: 'databin', name: 'Wii SD card save', keys: 'wii', ext: ['bin'], usedBy: 'Wii (private/wii/title/…/data.bin), Dolphin import', kind: 'Console save', carries: ['files'], readOnly: 'A Wii only accepts saves signed by a Wii, so this app can only read these.', detect: (b) => (isWii(b) ? 70 : 0),
    read(b) { const w = wiiRead(b); const files = w.files.filter((f) => f.data); return files.length ? { parts: { files: zipStore(files) }, notes: [`${w.title || w.game}: ${files.length} file${files.length === 1 ? '' : 's'} inside.`] } : bad('This Wii save is empty.'); },
  },
  { id: 'zip', name: 'Files inside, as a .zip', ext: ['zip'], usedBy: 'Dolphin (NAND folder title/…/data), save editors', kind: 'Emulator', carries: ['files'], writeOnly: 'Wii saves need a signature only a Wii can make, so these files cannot be packed again.', detect: () => 0, write: (p) => one(p.files) },
]);

// ---------- Famicom Disk System ----------
const SIDE = 65500; const isFds = (b) => b[0] === 1 && hasAt(b, 1, '*NINTENDO-HVC*');
const DISK_HINT = 'The unchanged .fds file the emulator used. The patch only holds what the game wrote.';
const bare = (b) => (hasAt(b, 0, 'FDS\x1a') ? b.slice(16) : b); const diskOf = (b) => (b && isFds(bare(b)) ? b : bad(b ? 'The original disk is not a Famicom disk image.' : 'Add the game’s original .fds disk image first. This kind of save only holds what changed on it.'));
const fdsPatch = (id, name, ext, usedBy, is, apply, make) => ({
  id, name, ext, usedBy, kind: 'Emulator', carries: ['disk'], inputs: [{ id: 'disk', label: 'Original disk image (.fds)', hint: DISK_HINT, match: /\.fds$/i, need: true }], detect: (b) => (is(b) ? 60 : 0),
  read(b, ctx = {}) { if (!is(b)) bad(`This is not a ${name}.`); const d = bare(apply(b, diskOf(ctx.disk))); return isFds(d) ? { parts: { disk: d } } : bad('This patch does not give a working disk. It may belong to another game.'); },
  options: () => [fileChoice('disk', 'Original disk image (.fds)', DISK_HINT)],
  write(p, o) { const base = diskOf(o.disk); const head = base.length - bare(base).length; if (base.length - head !== p.disk.length) bad('The original disk image has a different size than this one, so it is not the same disk.'); return one(make(base, concat(base.slice(0, head), p.disk)), ['This works only with the exact disk image you chose.']); },
});
const fds = simple('fds', 'Nintendo Famicom Disk System', { disk: 'Disk with its save' }, [
  { id: 'raw', name: 'Disk image, no header', ext: ['fds', 'srm'], usedBy: 'Many emulators, FDSStick, disk dumpers', kind: 'Emulator / disk dump', carries: ['disk'], detect: (b) => (isFds(b) ? 95 : 0), read: (b) => (isFds(b) ? { parts: { disk: b } } : bad('This is not a Famicom disk image.')), write: (p) => one(p.disk) },
  { id: 'header', name: 'Disk image with fwNES header', ext: ['fds'], usedBy: 'Nestopia, FCEUX, Mesen', kind: 'Emulator', carries: ['disk'], detect: (b) => (hasAt(b, 0, 'FDS\x1a') ? 97 : 0), read: (b) => (hasAt(b, 0, 'FDS\x1a') && isFds(b.slice(16)) ? { parts: { disk: b.slice(16) } } : bad('This disk image has no fwNES header.')), write(p) { const h = filled(16); h.set(ascii('FDS\x1a')); h[4] = Math.ceil(p.disk.length / SIDE); return one(concat(h, p.disk)); } },
  fdsPatch('ips', 'Disk changes, as an IPS patch', ['ips', 'sav'], 'Mesen (.ips), RetroArch Nestopia set to IPS', patch.isIps, patch.ipsApply, patch.ipsMake),
  fdsPatch('ups', 'Disk changes, as a UPS patch', ['ups', 'sav'], 'RetroArch Nestopia set to UPS, Nestopia', patch.isUps, patch.upsApply, patch.upsMake),
]);

// ---------- NEC PC-FX ----------
const FX = (n) => `$\x8a\xdfPCFX${n}`; const fxBlank = (n) => { const b = filled(32 * K); b.set(ascii(FX(n))); b.set([0x80, 0, 1, 1, 0, 1, 0x40, 0, 0, 1, 0xf9, 3, 0, 1, 0, 1], 11); b.set([0xf9, 0xff, 0xff], 128); return b; };
const fxOne = (id, name, part, tag) => ({ id, name, ext: ['bin', 'sav'], usedBy: 'Dumps of one memory', kind: 'Console dump', carries: [part], detect: (b) => (b.length === 32 * K && hasAt(b, 0, FX(tag)) ? 97 : 0), read: (b) => (b.length === 32 * K && hasAt(b, 3, 'PCFX') ? { parts: { [part]: b } } : bad('This is not formatted PC-FX memory.')), write: (p) => one(p[part]) });
const pcfx = simple('pcfx', 'NEC PC-FX', { internal: 'Internal memory', card: 'FX-BMP cartridge' }, [
  { id: 'both', name: 'Internal memory + cartridge', ext: ['srm', 'sav'], usedBy: 'RetroArch Beetle PC-FX, Mednafen', kind: 'Emulator', carries: ['internal', 'card'], ra: true, detect: (b) => (b.length === 64 * K && hasAt(b, 0, FX('Sram')) ? 97 : 0), read: (b) => (b.length === 64 * K && hasAt(b, 3, 'PCFX') ? { parts: { internal: b.slice(0, 32 * K), card: b.slice(32 * K) } } : bad('This is not PC-FX memory.')), write: (p) => one(concat(p.internal || fxBlank('Sram'), p.card || fxBlank('Card'))) },
  fxOne('internal', 'Internal memory only', 'internal', 'Sram'), fxOne('card', 'FX-BMP cartridge only', 'card', 'Card'),
]);

// ---------- Atari Jaguar ----------
const MT = 128 * K; const EEP = range(128, 2 * K);
const jag = simple('jag', 'Atari Jaguar / Jaguar CD', { eeprom: 'Cartridge EEPROM', cd: 'CD EEPROM', mt: 'Memory Track' }, [
  plain('eep', 'Cartridge EEPROM', ['eep', 'eeprom', 'sav'], 'Virtual Jaguar, BigPEmu, Jaguar GameDrive, cartridge dumpers', 'eeprom', EEP),
  { id: 'srm', name: 'RetroArch save', ext: ['srm'], usedBy: 'RetroArch Virtual Jaguar', kind: 'Emulator', carries: ['eeprom', 'cd'], ra: true, detect: (b) => (b.length === 256 ? 8 : 0), read: (b) => (b.length === 256 ? { parts: { eeprom: b.slice(0, 128), ...(!isBlank(b.slice(128)) && { cd: b.slice(128) }) } } : bad('A RetroArch Jaguar cartridge save is 256 bytes.')), write: (p) => (p.eeprom?.length > 128 ? bad('RetroArch only keeps 128-byte Jaguar EEPROMs.') : one(concat(p.eeprom || filled(128), p.cd || filled(128)))) },
  { id: 'cdsrm', name: 'RetroArch CD save', ext: ['srm'], usedBy: 'RetroArch Virtual Jaguar (CD games)', kind: 'Emulator', carries: ['eeprom', 'cd', 'mt'], ra: true, detect: (b) => (b.length === 256 + MT ? 92 : 0), read: (b) => (b.length === 256 + MT ? { parts: { mt: b.slice(256), ...(!isBlank(b.slice(0, 128)) && { eeprom: b.slice(0, 128) }), ...(!isBlank(b.slice(128, 256)) && { cd: b.slice(128, 256) }) } } : bad('A RetroArch Jaguar CD save is 131,328 bytes.')), write: (p) => (p.eeprom?.length > 128 ? bad('RetroArch only keeps 128-byte Jaguar EEPROMs.') : one(concat(p.eeprom || filled(128), p.cd || filled(128), p.mt || filled(MT, 0xff)))) },
  plain('mt', 'Memory Track', ['bin', 'sav'], 'Memory Track cartridge dumps', 'mt', [MT], (b) => (b.length === MT ? 3 : 0)),
]);

// ---------- Neo Geo Pocket: a list of changed flash blocks ----------
const ROM_HINT = 'The game’s ROM. The save is the whole flash chip, so the ROM shows which parts the game changed.';
const ngp = simple('ngp', 'SNK Neo Geo Pocket / Color', { flash: 'Flash save' }, [
  { id: 'flash', name: 'Changed flash blocks', ext: ['flash', 'srm', 'sav'], usedBy: 'Mednafen (.flash), RetroArch Beetle NeoPop, NeoPop', kind: 'Emulator', carries: ['flash'], detect: (b) => (np.isNgp(b) ? 96 : 0), read: (b) => (np.isNgp(b) ? { parts: { flash: b } } : bad('This is not a Neo Geo Pocket flash save.')), equal: np.sameFlash, write: (p) => one(np.forMednafen(p.flash)) },
  { id: 'race', name: 'Changed flash blocks for RACE', ext: ['ngf'], usedBy: 'RACE, RetroArch RACE', kind: 'Emulator', carries: ['flash'], detect: (b) => (np.isNgp(b) ? 95 : 0), read: (b) => (np.isNgp(b) ? { parts: { flash: b } } : bad('This is not a Neo Geo Pocket flash save.')), equal: np.sameFlash, write: (p) => one(np.forRace(p.flash)) },
  {
    restates: true, id: 'chip', name: 'Whole flash chip', ext: ['sav'], usedBy: 'ares', kind: 'Emulator', carries: ['flash'], inputs: [{ id: 'rom', label: 'Game ROM (.ngp / .ngc)', hint: ROM_HINT, match: /\.(ngp|ngc)$/i, need: true }], detect: (b) => (np.isNgpChip(b) ? 94 : 0),
    read: (b, ctx = {}) => (np.isNgpChip(b) ? { parts: { flash: np.ngpFromChip(b, ctx.rom || bad('Add the game’s ROM first. This save is a copy of the whole cartridge.')) } } : bad('This is not a Neo Geo Pocket cartridge copy.')),
    options: () => [fileChoice('rom', 'Game ROM', ROM_HINT)], write: (p, o) => one(np.ngpToChip(p.flash, o.rom || bad('Add the game’s ROM file first. This format is a copy of the whole cartridge.'))),
  },
]);

// ---------- MSX Panasonic Amusement Cartridge ----------
const PAC = 'PAC2 BACKUP DATA';
const msx = simple('msx', 'MSX computers with PAC / FM-PAC', { sram: 'PAC memory' }, [
  { id: 'pac', name: 'PAC file with header', ext: ['pac', 'sram'], usedBy: 'openMSX, blueMSX', kind: 'Emulator', carries: ['sram'], detect: (b) => (hasAt(b, 0, PAC) ? 97 : 0), read: (b) => (hasAt(b, 0, PAC) ? { parts: { sram: b.slice(16) } } : bad('This file has no PAC header.')), write: (p) => one(concat(ascii(PAC), p.sram.slice(0, 8190))) },
  { id: 'raw', name: 'Raw PAC memory', ext: ['bin', 'sav'], usedBy: 'Memory dumps', kind: 'Cartridge dump', carries: ['sram'], detect: (b) => (b.length === 8190 ? 12 : b.length === 8192 ? 3 : 0), read: (b) => (b.length === 8190 || b.length === 8192 ? { parts: { sram: b.slice(0, 8190) } } : bad(`PAC memory is 8 KB, but this file is ${fmtSize(b.length)}.`)), options: () => [choice('size', 'File size', [{ value: 8192, label: '8 KB (8,192 bytes)' }, { value: 8190, label: '8,190 bytes' }])], write: (p, o) => one(Number(o.size) === 8190 ? p.sram : concat(p.sram, Uint8Array.of(0x4d, 0x69))) },
]);

const is3do = (b) => b.length === 32 * K && b[0] === 1 && b.slice(1, 6).every((v) => v === 0x5a);
export const MORE = [
  fds, wii, pspSystem, pcfx, jag, ngp, msx,
  simple('pm', 'Nintendo Pokémon mini', { eeprom: 'Console EEPROM' }, [plain('eep', 'EEPROM', ['eep', 'sav'], 'PokeMini, RetroArch PokeMini (.eep), console dumps', 'eeprom', [8 * K])]),
  simple('lynx', 'Atari Lynx', { eeprom: 'Cartridge EEPROM' }, [plain('eep', 'EEPROM', ['eeprom', 'eep', 'sav'], 'RetroArch Handy (.eeprom), Lynx flash carts, cartridge dumps', 'eeprom', EEP)]),
  simple('a26', 'Atari 2600', { eeprom: 'SaveKey / AtariVox memory' }, [plain('eep', 'SaveKey / AtariVox memory', ['dat', 'eep', 'bin'], 'Stella (savekey_eeprom.dat, atarivox_eeprom.dat), SaveKey dumps', 'eeprom', [32 * K], (b) => (b.length === 32 * K ? 3 : 0))]),
  simple('a78', 'Atari 7800', { hsc: 'High Score Cartridge', eeprom: 'SaveKey / AtariVox memory' }, [plain('hsc', 'High Score Cartridge', ['sav', 'srm', 'bin'], 'High Score Cartridge dumps and emulators', 'hsc', [2 * K], (b) => (b.length === 2 * K ? 3 : 0)), plain('eep', 'SaveKey / AtariVox memory', ['dat', 'eep', 'bin'], 'SaveKey and AtariVox dumps', 'eeprom', [32 * K], (b) => (b.length === 32 * K ? 2 : 0))]),
  simple('3do', '3DO Interactive Multiplayer', { nvram: 'Console memory' }, [plain('nvram', 'Console memory (NVRAM)', ['srm', 'nvram', 'sav'], 'RetroArch Opera, 4DO, console dumps', 'nvram', [32 * K], (b) => (is3do(b) ? 96 : 0))]),
  simple('neogeo', 'SNK Neo Geo (AES, CD, MVS)', { nvram: 'MVS cabinet memory', sram: 'Cartridge RAM', card: 'Memory card', cd: 'Neo Geo CD memory' }, [
    { ...plain('nv', 'MVS cabinet memory', ['nv', 'bin'], 'RetroArch Geolith (.nv)', 'nvram', [64 * K], (b) => (hasAt(b, 0x10, 'BACKUP RAM OK') ? 96 : b.length === 64 * K && !mvsSwapped(b) ? 3 : 0)), read: (b) => (b.length !== 64 * K ? bad('MVS cabinet memory is 64 KB.') : mvsSwapped(b) ? { parts: { nvram: swapBytes(b, 2) }, notes: ['This file had every two bytes swapped, as FinalBurn Neo and MAME store it. They were put back in order.'] } : { parts: { nvram: b } }) },
    { id: 'nvswap', name: 'MVS cabinet memory, swapped bytes', ext: ['bin', 'nv'], usedBy: 'MAME (nvram folder, file “saveram”)', kind: 'Emulator', carries: ['nvram'], detect: (b) => (b.length >= 64 * K && mvsSwapped(b) && b.length <= 80 * K && b.length !== 72 * K ? 96 : 0), read: (b) => (b.length < 64 * K ? bad('MVS cabinet memory is 64 KB.') : { parts: { nvram: swapBytes(b.slice(0, 64 * K), 2) }, notes: b.length > 64 * K ? ['The memory of an extra chip on the cartridge follows in this file. It was left out.'] : [] }), write: (p) => one(swapBytes(p.nvram, 2), ['MAME calls this file “saveram” and wants no extension. Keep a copy of the old one.']) },
    {
      id: 'mister', name: 'MiSTer', ext: ['sav'], usedBy: 'MiSTer Neo Geo core', kind: 'FPGA', carries: ['nvram', 'card', 'cd'], detect: (b) => (b.length === 72 * K ? (mvsSwapped(b) ? 97 : 60) : 0),
      read(b) {
        if (b.length !== 72 * K) bad('A MiSTer Neo Geo save is 72 KB.'); const d = swapBytes(b, 2); const nvram = d.slice(0, 64 * K); const card = d.slice(64 * K); const parts = {};
        if (!isBlank(nvram)) parts.nvram = nvram; if (!isBlank(card)) { if (isBlank(card.slice(2 * K))) parts.card = card.slice(0, 2 * K); else parts.cd = card; }
        return Object.keys(parts).length ? { parts } : bad('This MiSTer save is empty.');
      },
      write: (p) => one(swapBytes(concat(p.nvram || filled(64 * K), resize(p.cd || p.card || new Uint8Array(0), 8 * K, 0)), 2), p.cd && p.card ? ['MiSTer keeps one memory card here. The Neo Geo CD memory was used.'] : []),
    },
    plain('srm', 'Cartridge RAM', ['srm'], 'RetroArch Geolith (.srm)', 'sram', [64 * K], (b) => (b.length === 64 * K ? 2 : 0)),
    plain('mcr', 'Memory card', ['mcr', 'bin'], 'RetroArch Geolith (.mcr), MAME, FinalBurn Neo, card dumps', 'card', [2 * K], (b) => (b.length === 2 * K ? 3 : 0)),
    plain('cd', 'Neo Geo CD memory', ['srm', 'brm'], 'RetroArch NeoCD (.srm), RetroArch Geolith (.brm), MAME (nvram folder, file “saveram”)', 'cd', [8 * K], (b) => (b.length === 8 * K ? 4 : 0)),
    {
      id: 'fs', name: 'FinalBurn Neo cabinet memory', ext: ['fs'], usedBy: 'FinalBurn Neo, RetroArch FinalBurn Neo (fbneo folder)', kind: 'Emulator', carries: ['nvram'], detect: (b) => (isFs(b) ? 90 : 0),
      async read(b) { const d = await fsOpen(b); return { parts: { nvram: swapBytes(d.slice(0, 64 * K), 2) }, notes: d.length > 64 * K ? ['The memory of an extra chip on the cartridge follows in this file. It was left out.'] : [] }; },
      options: () => [fileChoice('base', 'The .fs file FinalBurn Neo made for this game', FS_HINT)],
      async write(p, o) {
        const base = o.base || bad('Add the .fs file that FinalBurn Neo made for this game first. Start the game once to get one.'); const d = await fsOpen(base); d.set(swapBytes(p.nvram, 2)); const z = await deflate(d); const size = (z.length + 0x43) & ~3;
        const out = filled(8 + size); out.set(base.slice(0, 0x48)); put32(out, 8, size, true); put32(out, 0x18, z.length, true); out.set(z, 0x48); return one(out);
      },
    },
    {
      id: 'fc', name: 'FinalBurn Neo memory card', ext: ['fc'], usedBy: 'FinalBurn Neo', kind: 'Emulator', carries: ['card'], readOnly: 'FinalBurn Neo also opens the plain memory card file. Use that one.', detect: (b) => (hasAt(b, 0, 'FB1 FC1 ') ? 97 : 0),
      read(b) {
        if (!hasAt(b, 0, 'FB1 FC1 ')) bad('This is not a FinalBurn Neo memory card.'); const n = u32(b, 8, true) - 32; if (n < 4 * K || 32 + n > b.length) bad('This FinalBurn Neo memory card is damaged or cut short.');
        const d = b.slice(32, 32 + n).filter((_, i) => i % 2); let size = 2 * K; while (size < d.length && !isBlank(d.slice(size))) size *= 2; // the card sits on every second byte
        return { parts: { card: d.slice(0, size) } };
      },
    },
  ]),
  simple('pcw', 'Benesse Pocket Challenge W', { sram: 'Cartridge save' }, [plain('raw', 'Raw save', ['srm', 'sav'], 'Cartridge dumpers', 'sram', [32 * K], (b) => (b.length === 32 * K ? 3 : 0))]),
  simple('loopy', 'Casio Loopy', { sram: 'Cartridge save' }, [plain('raw', 'Raw save', ['sav', 'srm'], 'Cartridge dumpers, emulators', 'sram', range(8 * K, 128 * K), (b) => (range(8 * K, 128 * K).includes(b.length) ? 2 : 0))]),
  simple('acan', 'Funtech Super A’Can', { sram: 'Cartridge save' }, [plain('raw', 'Raw save', ['bin', 'sav'], 'Cartridge dumpers', 'sram', [32 * K], (b) => (b.length === 32 * K ? 2 : 0))]),
  simple('leap', 'LeapFrog Leapster', { eeprom: 'Cartridge EEPROM', flash: 'Cartridge flash' }, [plain('eep', 'EEPROM', ['eep'], 'Cartridge dumpers', 'eeprom', [256], (b) => (b.length === 256 ? 2 : 0)), plain('fla', 'Flash', ['fla'], 'Cartridge dumpers', 'flash', [512 * K], (b) => (b.length === 512 * K ? 2 : 0))]),
];
