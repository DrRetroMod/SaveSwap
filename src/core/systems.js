// Every system and every save format the app knows.
//
// A format is read into named "parts" (the chips or cards that really exist on that system, e.g. N64
// eeprom / sram / flash / pak1..4). A format lists which parts it can `carry`. Two formats are
// convertible only when they belong to the same system AND the target can carry a part the source has.
import {
  ascii, ceilPow2, collapse, concat, deflate, expand, filled, fmtSize, hasAt, hex, isBlank,
  isExpanded, put16, put32, resize, same, sha1, swapBytes, text, trimTail, u16, u32,
} from './bytes.js';
import * as sony from './cards-sony.js';
import * as nin from './cards-nintendo.js';
import * as sega from './cards-sega.js';
import * as scdsat from './cards-sega2.js';
import * as p2 from './cards-ps2.js';
import * as fc from './flashcart.js';
import * as st from './states.js';
import * as wii from './wii.js';
import { has, secret } from './keys.js';
import * as clk from './clocks.js';
import { sha256, aesCbc, zipStore } from './codecs.js';
import { K, bad, choice, entryChoice, needRom, nsoRaw, one, padded, pick, range, raw, retron5, romChoice, sizeChoice } from './kit.js';
import { MORE } from './systems-more.js';
import { FOLDERS, folderFiles, folderNames } from './folders.js';

// ---------- NES / SNES ----------
// Wii Virtual Console saves: the first letter of the game ID says which console the game is from.
const wiiFormat = (letters, carries, parts) => ({
  id: 'wii', name: 'Wii Virtual Console', keys: 'wii', ext: ['bin'], usedBy: 'Virtual Console games on Wii (data.bin on an SD card or the save files in Dolphin’s Wii folder)', kind: 'Official service', carries, readOnly: 'A Wii only accepts saves signed by a Wii, so this app can only read these.',
  detect: (b, name = '') => (wii.isWii(b) ? (letters.includes(wii.wiiGame(b)[0]) ? 99 : 0) : wii.UNLOCKED[letters[0]]?.(b, name) ? 97 : 0),
  read(b, ctx = {}) {
    if (!wii.isWii(b)) {
      const is = wii.UNLOCKED[letters[0]]; if (!is) bad('This is not a Wii data.bin save. If it is a save file from Dolphin’s Wii folder, choose “Raw battery save”.'); if (!is(b, 'RAM_AAAA')) bad('This is not a Virtual Console save for this console.');
      return { parts: parts(b, { game: '', title: ctx.name }), notes: ['This Virtual Console save was already unlocked, so no key was needed.'] };
    }
    if (!letters.includes(wii.wiiGame(b)[0])) bad('This Wii save belongs to a game from another console.'); const w = wii.wiiVc(b); return { parts: parts(w.data, w), notes: [`Virtual Console game: ${w.title}`] };
  },
});
const STATE_NOTE = 'The battery save was taken out of this save state. Progress made after the last in-game save is not in it.';
const stateFormat = (usedBy, part, tries, note = '') => ({
  id: 'state', name: 'Save state', ext: ['state', 'save'], usedBy, kind: 'Emulator', carries: [part], readOnly: 'A save state is a snapshot of one emulator. This app takes the battery save out of it but cannot make one.',
  detect: (b) => (tries.some((t) => t(b)) ? 88 : 0),
  read(b) { for (const t of tries) { const d = t(b); if (d) return { parts: { [part]: d }, notes: [STATE_NOTE, ...(note ? [note] : [])] }; } return bad('No battery save was found in this save state.'); },
});
const advance = (kind, name, part, usedBy, ext, fix = (d) => d) => ({
  id: kind, name, ext, usedBy, kind: 'Emulator on a flash cart', carries: [part],
  detect: (b) => (fc.isAdvance(b, kind) ? 96 : 0),
  read(b) { const r = fc.advanceRead(b, kind); return { parts: { [part]: fix(r.data) }, notes: r.notes }; },
  options: () => [romChoice()], write: (p, o) => one(fc.advanceWrite(p[part], needRom(o), kind)),
});

/** Optional clock file that some emulators keep next to the save. */
const clockInput = (fits) => [{ id: 'rtc', label: 'Clock file (.rtc)', hint: 'Some emulators keep the cartridge’s clock in its own file. Add it to carry the clock over too.', match: /\.rtc$/i, fits }];
const clockFile = (id, name, ext, usedBy, is, read, write) => ({
  id, name, ext, usedBy, kind: 'Emulator', carries: ['rtc'], detect: (b) => (is(b) ? 40 : 0),
  read(b) { if (!is(b)) bad(`This is not a clock file from ${usedBy}.`); const r = read(b); return r.rtc ? { parts: { rtc: r.rtc }, notes: r.notes } : { parts: { rtc: r } }; },
  write(p) { const r = write(p.rtc); return r.b ? one(r.b, r.notes) : one(r); },
});
const withClock = (f, fits, parse) => ({ ...f, inputs: clockInput(fits), read(b, ctx = {}) { const r = f.read(b, ctx); return ctx.rtc ? { parts: { ...r.parts, rtc: parse(ctx.rtc) }, notes: r.notes || [] } : r; } });

const NES_SIZES = range(512, 128 * K);
const nes = {
  id: 'nes', name: 'Nintendo Entertainment System (NES) / Famicom', parts: { sram: 'Battery save', eeprom: 'Cartridge EEPROM' },
  formats: [
    raw({ name: 'Raw battery save', ext: ['srm', 'sav'], usedBy: 'RetroArch (.srm), Mesen, FCEUX, Nestopia, EverDrive N8, cartridge dumpers', sizes: NES_SIZES, ra: true }),
    { ...raw({ id: 'eep', name: 'Cartridge EEPROM', ext: ['eeprom', 'sav', 'srm'], usedBy: 'Mesen (.eeprom), for Bandai games with an EEPROM chip', sizes: [128, 256], part: 'eeprom' }), detect: (b) => ([128, 256].includes(b.length) ? 4 : 0), kind: 'Emulator', options: () => [], write: (p) => one(p.eeprom) },
    padded('mister', 'MiSTer', 'MiSTer NES core', 32 * K),
    {
      id: 'nso', name: 'Nintendo Switch Online / NES Classic', ext: ['sram'], usedBy: 'Switch Online NES app, NES Classic Edition', kind: 'Official service', carries: ['sram'],
      detect: (b) => (b.length === 40 + 32 * K && /^[0-9a-f]{40}$/i.test(text(b, 0, 40)) ? 90 : 0),
      read(b) {
        if (b.length < 40 + 8 * K || !/^[0-9a-f]{40}$/i.test(text(b, 0, 40))) bad('This is not a Switch Online NES save.');
        return { parts: { sram: b.slice(40, 40 + 8 * K) }, notes: hex(sha1(b.slice(40))) === text(b, 0, 40).toLowerCase() ? [] : ['The checksum at the start of this file does not match its contents.'] };
      },
      write(p) { const d = resize(resize(p.sram, 8 * K, 0), 32 * K, 0); return one(concat(ascii(hex(sha1(d))), d)); },
    },
    wiiFormat('F', ['sram'], (d) => ({ sram: d.slice(64, 64 + 8 * K) })),
    advance('pocketnes', 'PocketNES (GBA)', 'sram', 'PocketNES on GBA flash carts', ['esv', 'sav', 'srm']),
    { id: 'neon64', name: 'Neon64 (N64)', ext: ['srm'], usedBy: 'Neon64 on EverDrive 64', kind: 'Emulator on a flash cart', carries: ['sram'], detect: (b) => (fc.isNeon64(b) ? 97 : 0), read: (b) => ({ parts: { sram: fc.neon64Read(b) } }), write: (p) => (p.sram.length > 8 * K ? bad('Neon64 only holds 8 KB saves.') : one(fc.neon64Write(resize(p.sram, 8 * K, 0xff)))) },
    {
      id: 'ed64', name: 'EverDrive 64 NES emulator', ext: ['srm'], usedBy: 'NES emulator built into EverDrive 64', kind: 'Emulator on a flash cart', carries: ['sram'],
      detect: (b) => (b.length === 128 * K && !fc.isNeon64(b) && b.slice(64 * K).every((v) => v === 0xaa) ? 90 : 0),
      read: (b) => ({ parts: { sram: fc.unAA(b) } }), write(p) { const d = resize(p.sram, Math.max(8 * K, p.sram.length), 0xff); return one(concat(d, filled(Math.max(0, 128 * K - d.length), 0xaa))); }, // 0xAA marks the unused part.
    },
    retron5(),
  ],
};
const SNES_SIZES = range(512, 128 * K);
const snesClock = (b) => (clk.isSnes9xRtc(b) ? b : clk.isBsnesRtc(b) ? clk.bsnesRead(b) : bad('This clock file is not from Snes9x, bsnes or ares.'));
const snes = {
  id: 'snes', name: 'Nintendo Super NES (SNES) / Super Famicom', parts: { sram: 'Battery save', rtc: 'Real-time clock' },
  formats: [
    withClock(raw({ name: 'Raw battery save', ext: ['srm', 'sav', 'ram'], usedBy: 'RetroArch, Snes9x, bsnes, ares, ZSNES, SD2SNES / FXPAK, MiSTer, cartridge dumpers', sizes: SNES_SIZES, ra: true }), (b) => clk.isSnes9xRtc(b) || clk.isBsnesRtc(b), snesClock),
    clockFile('rtcsnes9x', 'Snes9x clock file', ['rtc'], 'Snes9x', clk.isSnes9xRtc, (b) => b, (r) => r),
    clockFile('rtcbsnes', 'bsnes and ares clock file', ['rtc'], 'bsnes, ares', clk.isBsnesRtc, clk.bsnesRead, clk.bsnesWrite),
    nsoRaw(SNES_SIZES),
    {
      id: 'classic', name: 'SNES Classic Edition', ext: ['sram'], usedBy: 'SNES Classic Edition (cartridge.sram)', kind: 'Official console', carries: ['sram'],
      detect: (b) => (SNES_SIZES.includes(b.length - 20) && same(sha1(b.slice(0, -20)), b.slice(-20)) ? 98 : 0),
      read: (b) => (SNES_SIZES.includes(b.length - 20) ? { parts: { sram: b.slice(0, -20) }, notes: same(sha1(b.slice(0, -20)), b.slice(-20)) ? [] : ['The checksum at the end of this file does not match its contents.'] } : bad('This is not a SNES Classic save.')),
      write: (p) => one(concat(p.sram, sha1(p.sram))),
    },
    wiiFormat('J', ['sram'], (d) => ({ sram: d })), stateFormat('Snes9x, RetroArch Snes9x', 'sram', [st.snes9x]), retron5(),
  ],
};

// ---------- Game Boy / Color ----------
const GB_SIZES = range(256, 128 * K); // 256 bytes is the EEPROM of the tilt sensor cartridges (Kirby Tilt 'n' Tumble).
function gbRead(b) {
  const size = GB_SIZES.filter((s) => s <= b.length).pop();
  if (!size) bad(`${fmtSize(b.length)} is too small for a Game Boy save.`);
  const extra = b.slice(size); const n = extra.length;
  const parts = { sram: b.slice(0, size) }; const notes = [];
  if (n === 44 || n === 48) parts.rtc = resize(extra, 48, 0);
  else if (clk.isMisterGb(extra)) parts.rtc = clk.misterGbRead(extra);
  else if (n) { parts.tail = extra; notes.push(`${fmtSize(n)} after the save data: ${clk.GB_TAILS[n] || 'not a layout this app knows'}. It is kept unchanged, and only “Battery save + other clock data” can hold it.`); }
  return { parts, notes };
}
const gbAnyClock = (b) => (b.length === 48 ? b : b.length === 44 ? resize(b, 48, 0) : clk.isGambatteRtc(b) ? clk.gambatteRead(b) : clk.isMesenRtc(b) ? clk.mesenRead(b) : clk.isAresRtc(b) ? clk.aresRead(b) : bad('This clock file is not from mGBA, Gambatte, Mesen or ares.'));
const isGbClock = (b) => b.length === 48 || clk.isGambatteRtc(b) || clk.isMesenRtc(b) || clk.isAresRtc(b);
const gbClock = (id, name, usedBy, len) => ({
  id, name, ext: ['sav'], usedBy, kind: 'Emulator', carries: ['sram', 'rtc'], needs: ['sram', 'rtc'],
  detect: (b) => (GB_SIZES.includes(b.length - len) ? 60 : 0), read: gbRead,
  write: (p) => one(concat(p.sram, p.rtc.slice(0, len))),
});
const gb = {
  id: 'gb', name: 'Nintendo Game Boy / Game Boy Color', parts: { sram: 'Battery save', rtc: 'Real-time clock', tail: 'Other clock data' },
  formats: [
    withClock({ ...raw({ name: 'Raw battery save (no clock)', ext: ['srm', 'sav', 'ram'], usedBy: 'RetroArch, SameBoy, Gambatte, Mesen, ares, EverDrive GB, MiSTer, cartridge dumpers', sizes: GB_SIZES, ra: true }), read: gbRead }, isGbClock, gbAnyClock),
    gbClock('rtc48', 'Battery save + 48-byte clock', 'mGBA, VBA-M, SameBoy, BGB, FlashGBX', 48),
    gbClock('rtc44', 'Battery save + 44-byte clock', 'Older VisualBoyAdvance builds', 44),
    {
      id: 'rtcfile', name: 'RetroArch clock file', ext: ['rtc'], usedBy: 'RetroArch with the mGBA core only', kind: 'Emulator', carries: ['rtc'],
      detect: (b) => (b.length === 48 ? 20 : 0),
      read: (b) => (b.length === 48 ? { parts: { rtc: b } } : bad('Only the mGBA core’s 48-byte .rtc file is supported. Other cores use their own clock layouts.')),
      write: (p) => one(p.rtc),
    },
    clockFile('rtcgambatte', 'Gambatte clock file', ['rtc'], 'RetroArch Gambatte', clk.isGambatteRtc, clk.gambatteRead, clk.gambatteWrite),
    clockFile('rtcmesen', 'Mesen clock file', ['rtc'], 'Mesen', clk.isMesenRtc, clk.mesenRead, clk.mesenWrite),
    clockFile('rtcares', 'ares clock file', ['rtc'], 'ares', clk.isAresRtc, clk.aresRead, clk.aresWrite),
    {
      id: 'mister', name: 'MiSTer save with clock', ext: ['sav'], usedBy: 'MiSTer Gameboy core (games with a clock)', kind: 'FPGA', carries: ['sram', 'rtc'], needs: ['sram', 'rtc'],
      detect: (b) => (GB_SIZES.includes(b.length - 512) && clk.isMisterGb(b.slice(-512)) ? 92 : 0), read: gbRead,
      write(p) { const r = clk.misterGbWrite(p.rtc); return one(concat(p.sram, r.b), r.notes); },
    },
    {
      id: 'tail', name: 'Battery save + other clock data', ext: ['sav'], usedBy: 'SameBoy, mGBA and FlashGBX, for games with a HuC-3 or TAMA5 clock', kind: 'Emulator', carries: ['sram', 'tail'], needs: ['sram', 'tail'],
      detect: (b) => (Object.keys(clk.GB_TAILS).some((n) => GB_SIZES.includes(b.length - n)) ? 45 : 0), read: gbRead, write: (p) => one(concat(p.sram, p.tail), ['Each emulator has its own layout for this clock. The file works in the emulator it came from; others may ignore the clock.']),
    },
    {
      id: 'nso', name: 'Nintendo Switch Online', ext: ['sram'], usedBy: 'Switch Online Game Boy app', kind: 'Official service', carries: ['sram'],
      detect: (b) => (hasAt(b, 0, 'SRAM\x03') ? 90 : 0),
      read(b) {
        if (!hasAt(b, 0, 'SRAM\x03')) bad('This is not a Switch Online Game Boy save.');
        let o = 0x34 + b[0x30]; const clock = b[o]; o += 1 + (clock === 1 ? 32 : 0);
        const data = b.slice(o + 40);
        if (clock > 1 || hex(sha1(data)) !== text(b, o, 40).toLowerCase()) bad('This Switch Online save is damaged (checksum mismatch).');
        return { parts: { sram: data }, notes: clock ? ['The Switch Online clock data uses its own layout and is not carried over.'] : [] };
      },
      options: () => [romChoice()],
      write(p, o) { const h = filled(0x34); h.set(ascii('SRAM\x03')); h.set(ascii(hex(sha1(needRom(o)))), 8); h[0x30] = 11; return one(concat(h, ascii('HEAD-v178.0\0'), ascii(hex(sha1(p.sram))), p.sram)); },
    },
    advance('goomba', 'Goomba (GBA)', 'sram', 'Goomba and Goomba Color on GBA flash carts', ['esv', 'srm', 'sav']),
    {
      id: 'gb64', name: 'GB64 (N64)', ext: ['fla'], usedBy: 'GB64 on EverDrive 64', kind: 'Emulator on a flash cart', carries: ['sram'], detect: (b) => (fc.isGb64(b) ? 97 : 0), read: async (b) => ({ parts: { sram: await fc.gb64Read(b) } }),
      options: (p) => [choice('color', 'Game type', [{ value: 'gb', label: 'Game Boy' }, { value: 'gbc', label: 'Game Boy Color' }], p.sram.length === 64 * K ? 'gbc' : 'gb')], write: async (p, o) => (p.sram.length === 64 * K && o.color !== 'gbc' ? bad('A 64 KB save only fits here as a Game Boy Color game. Set Game type to Game Boy Color.') : one(await fc.gb64Write(p.sram, o.color === 'gbc'))),
    },
    stateFormat('Gambatte, RetroArch Gambatte', 'sram', [st.gambatte]), retron5(),
  ],
};

// ---------- Game Boy Advance ----------
const GBA_SIZES = [512, 8 * K, 32 * K, 64 * K, 128 * K];
const gba = {
  id: 'gba', name: 'Nintendo Game Boy Advance', parts: { save: 'Cartridge save', rtc: 'Real-time clock' },
  formats: [
    withClock({
      ...raw({ name: 'Raw cartridge save', ext: ['srm', 'sav'], usedBy: 'RetroArch, VBA-M, No$GBA (raw), Delta, EverDrive GBA, EZ-Flash, cartridge dumpers', sizes: GBA_SIZES, part: 'save', ra: true }),
      read(b) {
        const size = GBA_SIZES.filter((s) => s <= b.length).pop();
        if (!size) bad(`${fmtSize(b.length)} is too small for a Game Boy Advance save.`);
        const extra = b.slice(size); const parts = { save: b.slice(0, size) };
        const date = clk.misterDateRead(extra); if (extra.length === 16) parts.rtc = extra; else if (date) parts.rtc = clk.gbaFromDate(date);
        const used = GBA_SIZES.find((s) => isBlank(b.slice(s, size))); const notes = extra.length && !parts.rtc ? [`Ignored ${fmtSize(extra.length)} after the save data.`] : [];
        if (size === 128 * K && used <= 32 * K && !isBlank(parts.save)) notes.push(`Only the first ${fmtSize(used)} of this 128 KB file hold data. RetroArch pads saves this way. If another emulator does not see the save, choose a smaller File size.`);
        return { parts, notes };
      },
    }, (b) => clk.isMesenGba(b) || clk.isGbaClock(b), (b) => (clk.isMesenGba(b) ? clk.mesenGbaRead(b).rtc : b.length === 16 ? b : bad('This clock file is not from Mesen or mGBA.'))),
    clockFile('rtcmesen', 'Mesen clock file', ['rtc'], 'Mesen', clk.isMesenGba, clk.mesenGbaRead, clk.mesenGbaWrite),
    {
      id: 'mgba', name: 'mGBA save + clock', ext: ['sav'], usedBy: 'mGBA (games with a clock)', kind: 'Emulator', carries: ['save', 'rtc'], needs: ['save', 'rtc'],
      detect: (b) => (GBA_SIZES.includes(b.length - 16) ? 65 : 0), read: (b) => ({ parts: { save: b.slice(0, -16), rtc: b.slice(-16) } }), write: (p) => one(concat(p.save, p.rtc)),
    },
    {
      id: 'vbanext', name: 'Old VBA-Next / gpSP combined save', ext: ['srm'], usedBy: 'Old RetroArch VBA-Next saves (136 KB)', kind: 'Emulator', carries: ['save'], readOnly: 'Current cores load the raw save, so there is no reason to write this one.',
      detect: (b) => (b.length === 139264 ? 80 : 0),
      read(b) {
        if (b.length !== 139264) bad('This combined save is always 136 KB.');
        const flash = b.slice(0, 131072); const eep = b.slice(131072);
        if (!isBlank(flash)) return { parts: { save: isBlank(flash.slice(65536)) ? (isBlank(flash.slice(32768)) ? flash.slice(0, 32768) : flash.slice(0, 65536)) : flash }, notes: ['Size was worked out from where the data ends. Change File size if the game does not see the save.'] };
        return { parts: { save: isBlank(eep.slice(512)) ? eep.slice(0, 512) : eep }, notes: ['Size was worked out from where the data ends. Change File size if the game does not see the save.'] };
      },
    },
    {
      id: 'mister', name: 'MiSTer', ext: ['sav'], usedBy: 'MiSTer GBA core', kind: 'FPGA', carries: ['save', 'rtc'], detect: (b) => (GBA_SIZES.includes(b.length - 512) && clk.isMisterDate(b.slice(-512)) ? 92 : 0),
      read(b) { const size = GBA_SIZES.filter((s) => s <= b.length).pop() || bad('This file is too small.'); const date = clk.misterDateRead(b.slice(size)); return { parts: { save: b.slice(0, size), ...(date && { rtc: clk.gbaFromDate(date) }) }, notes: b.length > size && !date ? ['Data after the save was not a MiSTer clock and was left out.'] : [] }; },
      write(p) { const save = p.save.length < 8 * K ? resize(p.save, 8 * K, 0) : p.save; return p.rtc && clk.isGbaClock(p.rtc) ? one(concat(save, clk.misterDateWrite(clk.gbaToDate(p.rtc)))) : one(save, p.rtc ? ['This save’s clock has no usable date, so it was left out.'] : []); },
    },
    {
      id: 'sps', name: 'GameShark / SharkPort', ext: ['sps', 'xps'], usedBy: 'GameShark, Action Replay', kind: 'Cheat device', carries: ['save'],
      detect: (b) => (hasAt(b, 4, 'SharkPortSave') && u32(b, 17, true) === 0xf0000 ? 95 : 0),
      read(b) {
        if (!hasAt(b, 4, 'SharkPortSave')) bad('This is not a GameShark save.');
        let o = 21; const notes = [];
        for (let i = 0; i < 3; i += 1) { const n = u32(b, o, true); if (n > 4096) bad('This GameShark save is damaged.'); const t = text(b, o + 4, n).trim(); if (t) notes.push(t); o += 4 + n; }
        const n = u32(b, o, true) - 28;
        if (n < 512 || o + 32 + n > b.length) bad('This GameShark save is damaged.');
        return { parts: { save: b.slice(o + 32, o + 32 + n) }, notes: notes.length ? [`Description in file: ${notes.join(' / ')}`] : [] };
      },
      options: () => [romChoice()],
      write(p, o) {
        const rom = needRom(o); if (rom.length < 0xc0) bad('This file is too small to be a Game Boy Advance ROM.');
        const id = filled(28); id.set(rom.slice(0xa0, 0xb0)); id.set(rom.slice(0xbe, 0xc0), 16); id[18] = rom[0xbd]; id[19] = rom[0xb0]; id[20] = 1;
        const num = (n) => { const x = filled(4); put32(x, 0, n, true); return x; }; const str = (t) => concat(num(t.length), ascii(t)); const body = concat(id, p.save);
        let crc = 0; body.forEach((v) => { crc = (crc + (((v << 24) >> 24) << (crc % 24))) >>> 0; }); // signed bytes, as on the real device
        return one(concat(str('SharkPortSave'), num(0xf0000), str(text(rom, 0xa0, 12).trim() || 'Save'), str(''), str(''), num(body.length), body, num(crc)));
      },
    },
    {
      id: 'gsv', name: 'GameShark SP', ext: ['gsv'], usedBy: 'GameShark SP', kind: 'Cheat device', carries: ['save'], readOnly: 'Parts of this header are undocumented, so this app can only read it.',
      detect: (b) => (hasAt(b, 0, 'ADVSAVEG') ? 95 : 0),
      read: (b) => (hasAt(b, 0, 'ADVSAVEG') && u32(b, 1068, true) === 0x12345678 ? { parts: { save: b.slice(1072) } } : bad('This is not a GameShark SP save.')),
    },
    stateFormat('mGBA, RetroArch VBA-Next', 'save', [st.mgba, st.vbaNext], 'Some states do not record the save size. Change File size if the game does not see the save.'),
    nsoRaw(GBA_SIZES, 'save'), retron5('save'),
  ],
};

// ---------- Nintendo 64 ----------
// Parts are held in cartridge byte order. Project64, Mupen64Plus, RetroArch and MiSTer keep SRAM and FlashRAM with
// each 4-byte word reversed. EEPROM and Controller Paks are the same everywhere and are never swapped.
const N64 = { eeprom: [512, 2 * K], sram: [32 * K, 96 * K], flash: [128 * K] };
const N64_MARKS = ['ZELDAZ', 'ZELDA3', 'F-ZERO X', 'HAL_SNAP', 'Mario Story', 'PAPER MARIO'];
const findMark = (b) => { const s = new TextDecoder('latin1').decode(b); return N64_MARKS.find((m) => s.includes(m)); };
/** 'cart' | 'emu' | 'v64' (16-bit swapped) | null when the data gives no proof either way. */
export function n64Order(b) {
  if (b.length % 4) return null;
  if (findMark(b)) return 'cart';
  if (findMark(swapBytes(b, 4))) return 'emu';
  if (findMark(swapBytes(b, 2))) return 'v64';
  return null;
}
const ORDER_NOTE = 'The byte order could not be proven from this file. If the game does not see the save, choose the other byte order as the source.';
// Some emulator versions write only the first part of a FlashRAM save.
const shortFlash = (part, b) => part === 'flash' && b.length >= 16 * K && b.length < 128 * K && b.length % (16 * K) === 0 && b.length !== 32 * K;
function n64File(part, ext, order) {
  const cart = order === 'cart'; const label = part === 'sram' ? 'SRAM' : 'FlashRAM';
  const turn = (b) => (cart ? b : swapBytes(b, 4));
  return {
    id: `${part}-${order}`, name: `${label}, ${cart ? 'cartridge' : 'emulator'} byte order`, ext: [ext], kind: cart ? 'Cartridge dump / flash cart' : 'Emulator / FPGA', carries: [part], order,
    usedBy: cart ? 'Cartridge dumpers, EverDrive 64, SummerCart64, ares (.ram / .flash), Gopher64' : 'Project64, Mupen64Plus, OpenEmu, M64Plus FZ, Delta, MiSTer',
    detect(b, name) { if (shortFlash(part, b)) return /\.fla$/i.test(name) ? (cart ? 10 : 11) : 0; if (!N64[part].includes(b.length)) return 0; const found = n64Order(b); return found === order ? 95 : found ? 4 : cart ? 10 : 11; },
    read(d) {
      const short = shortFlash(part, d); const b = short ? resize(d, 128 * K, 0xff) : d; if (short) { const r = this.read(b); return { ...r, notes: [`This file is ${fmtSize(d.length)} instead of 128 KB. The missing end was filled with empty FlashRAM. Check the save in the game.`, ...r.notes] }; }
      if (!N64[part].includes(b.length)) bad(`An N64 ${label} save is ${N64[part].map(fmtSize).join(' or ')}, but this file is ${fmtSize(b.length)}.`);
      const found = n64Order(b);
      if (found === 'v64') return { parts: { [part]: swapBytes(b, 2) }, notes: ['This file had every 2 bytes swapped (v64 order). That was corrected.'] };
      return { parts: { [part]: turn(b) }, notes: !found && !isBlank(b) ? [ORDER_NOTE] : found && found !== order ? [`The text in this file says it is in ${found === 'cart' ? 'cartridge' : 'emulator'} byte order. Check the source format.`] : [] };
    },
    write: (p) => one(turn(p[part])),
  };
}
const SRM = { eeprom: [0, 0x800], pak1: [0x800, 0x8000], pak2: [0x8800, 0x8000], pak3: [0x10800, 0x8000], pak4: [0x18800, 0x8000], sram: [0x20800, 0x8000], flash: [0x28800, 0x20000] };
const PAKS = ['pak1', 'pak2', 'pak3', 'pak4'];
const N64_PARTS = { eeprom: 'EEPROM', sram: 'SRAM', flash: 'FlashRAM', pak1: 'Controller Pak 1', pak2: 'Controller Pak 2', pak3: 'Controller Pak 3', pak4: 'Controller Pak 4' };
const trimEep = (b) => (isBlank(b.slice(512)) ? b.slice(0, 512) : b);
const pakParts = (p) => PAKS.filter((k) => p[k]);
const pakOption = (p) => (pakParts(p).length > 1 ? [choice('part', 'Controller Pak', pakParts(p).map((k) => ({ value: k, label: N64_PARTS[k] })))] : []);
const onePak = (p, o) => p[o.part] || p[pakParts(p)[0]];
const pakFile = (id, name, ext, usedBy, kind) => ({
  id, name, ext, usedBy, kind, carries: PAKS, single: true,
  detect: (b) => (b.length === nin.PAK_SIZE && nin.isPak(b) ? (id === 'mpk' ? 80 : 75) : 0),
  read: (b) => (b.length === nin.PAK_SIZE && nin.isPak(b) ? { parts: { pak1: b } } : bad('This is not a valid N64 Controller Pak image.')),
  options: pakOption, write: (p, o) => one(onePak(p, o)),
});
const n64 = {
  id: 'n64', name: 'Nintendo 64', parts: N64_PARTS,
  formats: [
    {
      id: 'srm', name: 'RetroArch combined save', ext: ['srm'], usedBy: 'RetroArch Mupen64Plus-Next and ParaLLEl N64, ManicEmu', kind: 'Emulator', carries: Object.keys(SRM), ra: true,
      detect: (b) => (b.length === 0x48800 ? 95 : 0),
      read(b) {
        if (b.length < 0x48800) bad('A RetroArch N64 save is 290 KB (296,960 bytes).');
        const parts = {}; let turned = false;
        for (const [k, [o, n]] of Object.entries(SRM)) {
          const d = b.slice(o, o + n);
          if (isBlank(d)) continue;
          if (k === 'eeprom') parts[k] = trimEep(d);
          else if (k.startsWith('pak')) { const t = nin.isPak(d) ? d : swapBytes(d, 4); if (!nin.isPak(t)) parts[k] = d; else if (nin.pakList(t).length) { parts[k] = t; if (t !== d) turned = true; } } else parts[k] = swapBytes(d, 4);
        }
        if (!Object.keys(parts).length) bad('This RetroArch save is empty: no save chip or Controller Pak in it has any data.');
        return { parts, notes: [...(b.length > 0x48800 ? ['64DD disk data in this file is not converted.'] : []), ...(turned ? ['The Controller Pak in this file had every 4 bytes swapped. That was corrected.'] : [])] };
      },
      write(p) {
        if (p.sram?.length > 0x8000) bad('This game uses 96 KB of SRAM, which does not fit in a RetroArch N64 save.');
        const out = filled(0x48800, 0xff); const blank = nin.pakBuild([]);
        for (const [k, [o]] of Object.entries(SRM)) {
          if (k.startsWith('pak')) out.set(p[k] || blank, o);
          else if (p[k]) out.set(k === 'eeprom' ? p[k] : swapBytes(p[k], 4), o);
        }
        return one(out);
      },
    },
    {
      id: 'eep', name: 'EEPROM', ext: ['eep', 'sav', 'eeprom'], usedBy: 'All emulators (ares calls it .eeprom), MiSTer, EverDrive 64, cartridge dumpers', kind: 'Emulator / cartridge dump', carries: ['eeprom'],
      detect: (b) => (N64.eeprom.includes(b.length) ? 10 : 0),
      read: (b) => (N64.eeprom.includes(b.length) ? { parts: { eeprom: b } } : bad(`An N64 EEPROM save is 512 bytes or 2 KB, but this file is ${fmtSize(b.length)}.`)),
      options: (p) => [sizeChoice(N64.eeprom, p.eeprom.length)], write: (p, o) => one(resize(p.eeprom, Number(o.size ?? p.eeprom.length), 0xff)),
    },
    n64File('sram', 'sra', 'emu'), { ...n64File('sram', 'sra', 'cart'), ext: ['sra', '768', 'ram'] }, n64File('flash', 'fla', 'emu'), { ...n64File('flash', 'fla', 'cart'), ext: ['fla', 'flash'] },
    pakFile('mpk', 'Controller Pak', ['mpk', 'pak'], 'Project64, EverDrive 64, SummerCart64, Controller Pak dumpers', 'Emulator / pak dump'),
    {
      id: 'mpk4', name: 'Four Controller Paks in one file', ext: ['mpk'], usedBy: 'Mupen64Plus (standalone)', kind: 'Emulator', carries: PAKS,
      detect: (b) => (b.length === 4 * nin.PAK_SIZE && nin.isPak(b) ? 90 : 0),
      read(b) {
        if (b.length !== 4 * nin.PAK_SIZE || !nin.isPak(b)) bad('This is not a four-pak file (128 KB).');
        return { parts: Object.fromEntries(PAKS.map((k, i) => [k, b.slice(i * nin.PAK_SIZE, (i + 1) * nin.PAK_SIZE)]).filter(([k, d]) => k === 'pak1' || !nin.isPak(d) || nin.pakList(d).length)) };
      },
      write(p) { const blank = nin.pakBuild([]); return one(concat(...PAKS.map((k) => p[k] || blank))); },
    },
    pakFile('cpk', 'MiSTer Controller Pak', ['cpk'], 'MiSTer N64 core', 'FPGA'),
    {
      id: 'dex', name: 'DexDrive', ext: ['n64'], usedBy: 'InterAct DexDrive, GameFAQs saves', kind: 'Memory card reader', carries: PAKS, single: true,
      detect: (b) => (b.length === 4160 + nin.PAK_SIZE ? 92 : 0),
      read: (b) => (b.length === 4160 + nin.PAK_SIZE && nin.isPak(b.slice(4160)) ? { parts: { pak1: b.slice(4160) } } : bad('This is not an N64 DexDrive file.')),
      options: pakOption, write(p, o) { const h = filled(4160); h.set(ascii('123-456-STD')); return one(concat(h, onePak(p, o))); },
    },
    {
      id: 'nso', name: 'Nintendo Switch Online', ext: ['sram'], usedBy: 'Switch Online N64 app', kind: 'Official service', carries: ['eeprom', 'sram', 'flash'], single: true,
      detect: () => 0,
      read(b) { const k = Object.keys(N64).find((n) => N64[n].includes(b.length)); return k ? { parts: { [k]: b } } : bad(`${fmtSize(b.length)} is not a known N64 save size.`); },
      options: (p) => { const has = ['eeprom', 'sram', 'flash'].filter((k) => p[k]); return has.length > 1 ? [choice('part', 'Save chip', has.map((k) => ({ value: k, label: N64_PARTS[k] })))] : []; },
      write: (p, o) => one(p[o.part] || p.eeprom || p.sram || p.flash),
    },
    wiiFormat('N', ['eeprom', 'sram', 'flash'], (d) => (d.length <= 16 * K ? { eeprom: trimEep(d.slice(0, 2 * K)) } : d.length < 128 * K ? { sram: d.slice(0, 32 * K) } : { flash: d.slice(0, 128 * K) })),
  ],
};

// ---------- Nintendo DS ----------
const DS_SIZES = [512, 8 * K, 32 * K, 64 * K, ...range(256 * K, 64 * K * K)];
const DS_TYPE = { 512: [1, 1], [8 * K]: [2, 2], [64 * K]: [3, 2], [32 * K]: [4, 2] };
range(256 * K, 64 * K * K).forEach((s, i) => { DS_TYPE[s] = [5 + i, 3]; });
const DSV_TEXT = '|<--Snip above here to create a raw sav by excluding this DeSmuME savedata footer:';
const DSV_COOKIE = '|-DESMUME SAVE-|';
const NOGBA = 'NocashGbaBackupMediaSavDataFile';
const fitDs = (d) => resize(d, DS_SIZES.find((s) => s >= d.length) || bad('This is too big for a DS save.'), 0xff);
const nds = {
  id: 'nds', name: 'Nintendo DS', parts: { save: 'Cartridge save' },
  formats: [
    raw({ name: 'Raw save', ext: ['sav', 'srm'], usedBy: 'melonDS, Delta, DraStic, No$GBA (raw), TWiLight Menu++, flash carts, cartridge dumpers', sizes: DS_SIZES, part: 'save', ra: true }),
    {
      id: 'dsv', name: 'DeSmuME', ext: ['dsv'], usedBy: 'DeSmuME, RetroArch DeSmuME core', kind: 'Emulator', carries: ['save'],
      detect: (b) => (hasAt(b, b.length - 16, DSV_COOKIE) ? 98 : 0),
      read(b) {
        if (!hasAt(b, b.length - 16, DSV_COOKIE)) bad('This file has no DeSmuME footer. If it is a raw save, choose Raw save as the source.');
        const d = b.slice(0, b.length - 122); const size = u32(b, b.length - 36, true);
        return { parts: { save: size && size <= d.length ? d.slice(0, size) : fitDs(d) } };
      },
      write(p) {
        const d = fitDs(p.save); const f = filled(24); const [type, addr] = DS_TYPE[d.length];
        [d.length, d.length, type, addr, d.length, 0].forEach((v, i) => put32(f, i * 4, v, true));
        return one(concat(d, ascii(DSV_TEXT), f, ascii(DSV_COOKIE)));
      },
    },
    {
      id: 'nogba', name: 'No$GBA', ext: ['sav'], usedBy: 'No$GBA (its own save format)', kind: 'Emulator', carries: ['save'], readOnly: 'No$GBA also loads raw saves, so convert to Raw save instead.',
      detect: (b) => (hasAt(b, 0, NOGBA) ? 98 : 0),
      read(b) {
        if (!hasAt(b, 0, NOGBA) || !hasAt(b, 0x40, 'SRAM')) bad('This is not a No$GBA save.');
        const packed = u32(b, 0x44, true); let d;
        if (packed === 0) d = b.slice(0x4c, 0x4c + u32(b, 0x48, true));
        else {
          const size = u32(b, 0x4c, true); let o = 0x50; let n = 0;
          if (packed !== 1 || size > 64 * K * K) bad('This No$GBA save uses an unknown compression type.');
          d = filled(size, 0xff);
          while (b[o]) {
            const c = b[o]; let len; let src;
            if (c === 0x80) { len = u16(b, o + 2, true); src = b[o + 1]; o += 4; } else if (c > 0x80) { len = c - 0x80; src = b[o + 1]; o += 2; } else { len = c; o += 1; }
            if (n + len > size || o > b.length) bad('This No$GBA save is damaged.');
            if (c >= 0x80) d.fill(src, n, n + len); else { d.set(b.slice(o, o + len), n); o += len; }
            n += len;
          }
        }
        const rows = trimTail(d); const used = rows.fill === 0xff ? Math.ceil(rows.data.length / 16) * 16 : d.length;
        return { parts: { save: fitDs(d.slice(0, Math.max(used, 1))) }, notes: ['No$GBA does not record the save size. It was worked out from where the data ends.'] };
      },
    },
    {
      id: 'duc', name: 'Action Replay DS', ext: ['duc', 'dss'], usedBy: 'Action Replay DS / DSi', kind: 'Cheat device', carries: ['save'], readOnly: 'The header ties each file to one game, so this app can only read it.',
      detect: (b) => (hasAt(b, 0, 'ARDS000000000001') ? 98 : 0),
      read(b) {
        if (hasAt(b, 0, 'ARDS000000000001')) return { parts: { save: fitDs(b.slice(500)) } };
        if (!u32(b, 0) && b[0xa3] === 0xc0 && (b[0xa1] << 8) + (b[0xa2] << 16) === b.length - 0xa4) return { parts: { save: fitDs(b.slice(0xa4)) } };
        return bad('This is not an Action Replay DS save.');
      },
    },
  ],
};

// ---------- Memory card systems: Nintendo GameCube ----------
const gcSingle = (id, name, ext, usedBy, kind, detect, header, unwrap) => ({
  id, name, ext, usedBy, kind, carries: ['card'], detect,
  read(b) { if (!detect(b)) bad(`This is not a ${name} file.`); const body = b.slice(header); const e = nin.gciRead(unwrap ? concat(unwrap(body.slice(0, 64)), body.slice(64)) : body); return { parts: { card: nin.gcBuild([e], null, Math.max(2097152, ceilPow2(e.data.length + 5 * 8192))) } }; },
  options: (p) => [entryChoice(nin.gcList(p.card))],
});
const GC_LOCK = 'F-Zero GX and Phantasy Star Online lock saves to one memory card. Add the save to your own card under Saves, and this app updates the lock for that card.';
const gc = {
  id: 'gc', name: 'Nintendo GameCube', parts: { card: 'Memory card' },
  card: { part: 'card', list: nin.gcList, build: nin.gcBuild },
  formats: [
    {
      id: 'raw', name: 'Memory card image', ext: ['raw', 'gcp', 'bin'], usedBy: 'Dolphin (.raw / .gcp), Nintendont, MemCard PRO GC, GCMM', kind: 'Emulator / card dump', carries: ['card'],
      detect: (b) => (nin.isGcCard(b) ? 96 : 0),
      read: (b) => (nin.isGcCard(b) ? { parts: { card: b } } : bad('This is not a valid GameCube memory card image (the header checksum is wrong).')),
      options: (p) => [choice('size', 'Card size', nin.GC_SIZES.map((s) => ({ value: s, label: `${s / 8192 - 5} blocks (${fmtSize(s)})` })), p.card.length)],
      write: (p, o) => one(Number(o.size ?? p.card.length) === p.card.length ? p.card : nin.gcBuild(nin.gcList(p.card), null, Number(o.size))),
    },
    { ...gcSingle('gci', 'GCI single save', ['gci'], 'Dolphin (GCI folder), GCMM', 'Emulator', (b) => (b.length % 8192 === 64 && b[6] === 0xff && /^[\w]{6}$/.test(text(b, 0, 6)) ? 94 : 0), 0), write(p, o) { const e = pick(nin.gcList(p.card), o); return { files: [{ bytes: nin.gciWrite(e), name: e.name }], notes: [GC_LOCK] }; } },
    { ...gcSingle('gcs', 'GameShark', ['gcs'], 'GameCube GameShark', 'Cheat device', (b) => (hasAt(b, 0, 'GCSAVE') ? 97 : 0), 0x110), write(p, o) { const e = pick(nin.gcList(p.card), o); return { files: [{ bytes: nin.gcsWrite(e), name: e.name }], notes: [GC_LOCK] }; } },
    { ...gcSingle('maxdrive', 'MaxDrive / Action Replay', ['sav'], 'Datel MaxDrive', 'Cheat device', (b) => (hasAt(b, 0, 'DATELGC_SAVE') ? 97 : 0), 0x80, nin.maxDriveSwap), write(p, o) { const e = pick(nin.gcList(p.card), o); return { files: [{ bytes: nin.savWrite(e), name: e.name }], notes: [GC_LOCK] }; } },
  ],
};

// ---------- PlayStation ----------
const psCard = (b) => (sony.isPs1Card(b) ? { parts: { card: b } } : bad('This is not a valid PlayStation memory card image.'));
const isShortGme = (b) => hasAt(b, 0, '123-456-STD') && hasAt(b, 3904, 'MC') && b.length < 3904 + sony.PS1_SIZE;
const ps1Name = (b, o) => text(b, o, 20);
const ps1Single = (data) => (data.length && data.length % 8192 === 0 && hasAt(data, 0, 'SC') ? data : bad('The save data in this file is damaged.'));
/** Said when a file that consoles want signed is made without the keys for it. */
export const UNSIGNED = 'This file has no signature, because that needs console keys. A console refuses it like this. Sign it first with Apollo Save Tool on the console.';
const ps1 = {
  id: 'ps1', name: 'Sony PlayStation', parts: { card: 'Memory card' },
  card: { part: 'card', list: sony.ps1List, build: sony.ps1Build }, deleted: sony.ps1Deleted,
  formats: [
    { id: 'raw', name: 'Memory card image', ext: ['mcr', 'mcd', 'srm', 'mc', 'bin', 'vm1', 'ps', 'psm', 'ddf'], usedBy: 'DuckStation, ePSXe, PCSX, RetroArch (.srm), MiSTer (.mcd), MemCard PRO (.mcd), PS3 internal (.vm1), card dumpers', kind: 'Emulator / card dump', carries: ['card'], ra: true, detect: (b) => (sony.isPs1Card(b) ? 96 : 0), read: psCard, write: (p) => one(p.card) },
    { id: 'gme', name: 'DexDrive', ext: ['gme'], usedBy: 'InterAct DexDrive, GameFAQs saves', kind: 'Memory card reader', carries: ['card'], detect: (b) => (b.length === 3904 + sony.PS1_SIZE || isShortGme(b) ? 95 : 0),
      read(b) { const r = psCard(resize(b.slice(3904), Math.max(sony.PS1_SIZE, b.length - 3904), 0)); return isShortGme(b) ? { ...r, notes: ['This DexDrive file was cut short after its last used block. The empty blocks were added back.'] } : r; }, write: (p) => one(sony.ps1ToGme(p.card)) },
    {
      id: 'vmp', name: 'PSP / Vita virtual card', keys: 'psv', ext: ['vmp'], usedBy: 'PS1 Classics on PSP and PS Vita', kind: 'Official service', carries: ['card'], detect: (b) => (hasAt(b, 0, '\0PMV') ? 97 : 0),
      read(b) { if (!hasAt(b, 0, '\0PMV')) bad('This is not a PSP memory card.'); return { ...psCard(b.slice(128)), notes: !sony.canSign() || same(sony.sonySign(b, 12, 0x20), b.slice(0x20, 0x34)) ? [] : ['The signature in this file is wrong or missing. The save itself can still be used.'] }; },
      signs: sony.canSign, write: (p) => one(sony.ps1ToVmp(p.card), sony.canSign() ? [] : [UNSIGNED]),
    },
    {
      id: 'vgs', name: 'Connectix VGS', ext: ['mem', 'vgs'], usedBy: 'Connectix Virtual Game Station', kind: 'Emulator', carries: ['card'], detect: (b) => (hasAt(b, 0, 'VgsM') ? 97 : 0), read: (b) => psCard(b.slice(64)),
      write(p) { const h = filled(64); h.set(ascii('VgsM')); h[4] = 1; h[8] = 1; h[12] = 1; h[17] = 2; return one(concat(h, p.card)); },
    },
    {
      id: 'psv', name: 'PS3 single save', keys: 'psv', signs: sony.canSign, ext: ['psv'], usedBy: 'PS3 USB export (PS3/EXPORT/PSV)', kind: 'Official service', carries: ['card'], detect: (b) => (hasAt(b, 0, '\0VSP') && b[0x3c] === 1 ? 97 : 0),
      read(b) {
        if (!hasAt(b, 0, '\0VSP')) bad('This is not a PS3 .psv save.');
        if (b[0x3c] !== 1) bad('This .psv holds a PlayStation 2 save. Choose PlayStation 2 as the console.');
        return { parts: { card: sony.ps1Build([{ name: ps1Name(b, 0x64), data: ps1Single(b.slice(0x84)) }]) }, notes: !sony.canSign() || same(sony.sonySign(b, 8, 0x1c), b.slice(0x1c, 0x30)) ? [] : ['The signature in this file is wrong or missing. The save itself can still be used.'] };
      },
      options: (p) => [entryChoice(sony.ps1List(p.card))],
      write(p, o) { const e = pick(sony.ps1List(p.card), o); return { files: [{ bytes: sony.ps1ToPsv(e), name: sony.psvName(e.name), ext: 'PSV' }], notes: ['Keep this file name: the PS3 checks it.', ...(sony.canSign() ? [] : [UNSIGNED])] }; },
    },
    {
      id: 'mcs', name: 'MCS single save', ext: ['mcs', 'ps1'], usedBy: 'MemcardRex, PSXGameEdit', kind: 'Emulator', carries: ['card'],
      detect: (b) => (b[0] === 0x51 && b.length % 8192 === 128 && hasAt(b, 128, 'SC') ? 97 : 0),
      read: (b) => (b[0] === 0x51 && b.length % 8192 === 128 ? { parts: { card: sony.ps1Build([{ name: ps1Name(b, 10), data: ps1Single(b.slice(128)) }]) } } : bad('This is not an .mcs save.')),
      options: (p) => [entryChoice(sony.ps1List(p.card))], write(p, o) { const e = pick(sony.ps1List(p.card), o); return { files: [{ bytes: sony.ps1ToMcs(e), name: e.name }] }; },
    },
    {
      id: 'ar', name: 'Action Replay / Smart Link single save', ext: ['psx', 'mcb'], usedBy: 'Action Replay, XPlorer, Smart Link', kind: 'Cheat device', carries: ['card'],
      detect: (b) => (b.length % 8192 === 54 && hasAt(b, 54, 'SC') ? 97 : 0),
      read: (b) => (hasAt(b, 54, 'SC') ? { parts: { card: sony.ps1Build([{ name: ps1Name(b, 0), data: ps1Single(b.slice(54)) }]) } } : bad('This is not an Action Replay save.')),
      options: (p) => [entryChoice(sony.ps1List(p.card))],
      write(p, o) { const e = pick(sony.ps1List(p.card), o); const head = filled(54); head.set(ascii(e.name).slice(0, 20)); head.set(ascii(e.title.replace(/[^\x20-\x7e]/g, '')).slice(0, 32), 21); return { files: [{ bytes: concat(head, e.data), name: e.name }] }; },
    },
    {
      id: 'single', name: 'Raw single save (no extension)', ext: [], usedBy: 'MemcardRex, PS1 saves copied from a memory card', kind: 'Emulator', carries: ['card'],
      detect: (b) => (b.length && b.length % 8192 === 0 && b.length <= 15 * 8192 && hasAt(b, 0, 'SC') && b[2] >= 0x11 && b[2] <= 0x13 ? 80 : 0),
      read: (b, ctx = {}) => ({ parts: { card: sony.ps1Build([{ name: (ctx.name || 'SAVE').slice(0, 20), data: ps1Single(b) }]) }, notes: ['This kind of file keeps the save’s ID only in its file name. If it was renamed, the game will not find the save.'] }),
      options: (p) => [entryChoice(sony.ps1List(p.card))], write(p, o) { const e = pick(sony.ps1List(p.card), o); return { files: [{ bytes: e.data, name: e.name }], notes: ['Keep this file name: it holds the save’s ID.'] }; },
    },
    {
      id: 'mcx', name: 'PocketStation for PS Vita', keys: 'mcx', ext: ['mcx'], usedBy: 'PocketStation app on PS Vita', kind: 'Official service', carries: ['card'],
      detect: (b) => (b.length === 0x200a0 && (!has('mcx') || hasAt(aesCbc(b.slice(0, 0x90), secret('mcx'), filled(16), true), 0x80, 'MC')) ? 98 : 0), keyIds: () => ['mcx', 'mcxiv'],
      // The start value only changes the first 16 bytes, and those are always zero. The checksum shows if that was wrong.
      read(b) { if (b.length !== 0x200a0) bad('This is not a PocketStation card.'); const d = aesCbc(b, secret('mcx'), filled(16), true); d.fill(0, 0, 16); return { ...psCard(d.slice(0x80, 0x20080)), notes: same(sha256(d.slice(0, 0x20080)), d.slice(0x20080)) ? [] : ['The checksum in this file is wrong. The converted file will get a correct one.'] }; },
      write(p) { const d = concat(filled(0x80), p.card); return one(aesCbc(concat(d, sha256(d)), secret('mcx'), secret('mcxiv'), false)); },
    },
  ],
};

// ---------- PlayStation 2 ----------
const PS2_SIZES = range(8 * K * K, 64 * K * K);
const ps2File = (ecc) => ({
  id: ecc ? 'ecc' : 'noecc', name: ecc ? 'Card image with ECC' : 'Card image without ECC', ext: ecc ? ['ps2', 'bin', 'vm2'] : ['bin', 'mcd', 'mc2', 'ps2'], kind: ecc ? 'Emulator / card dump' : 'Virtual memory card', carries: ['card'],
  usedBy: ecc ? 'PCSX2, RetroArch PCSX2 core, AetherSX2, raw card dumps' : 'MemCard PRO2, SD2PSX, Open PS2 Loader virtual cards',
  detect: (b) => (sony.isPs2Card(b) && PS2_SIZES.includes(ecc ? (b.length / 528) * 512 : b.length) ? 96 : 0),
  read(b) {
    if (!PS2_SIZES.includes(ecc ? (b.length / 528) * 512 : b.length)) bad(`${fmtSize(b.length)} is not the size of a PlayStation 2 card ${ecc ? 'with' : 'without'} ECC.`);
    return { parts: { card: ecc ? sony.ps2StripEcc(b) : b }, notes: sony.isPs2Card(b) ? [] : ['This card has not been formatted.'] };
  },
  write: (p) => one(ecc ? sony.ps2AddEcc(p.card) : p.card),
});
const ps2Single = (id, name, ext, usedBy, kind, detect, read) => ({
  id, name, ext, usedBy, kind, carries: ['card'], detect: (b) => (detect(b) ? 97 : 0),
  read: async (b) => (detect(b) ? { parts: { card: p2.ps2Build([await read(b)]) } } : bad(`This is not a ${name} file.`)),
  options: (p) => [entryChoice(p2.ps2List(p.card))],
});
const PSU_HINT = 'Use the EMS .psu save instead. Save managers on the PS2 and PCSX2 read it.';
const ps2 = {
  id: 'ps2', name: 'Sony PlayStation 2', parts: { card: 'Memory card' }, card: { part: 'card', list: p2.ps2List, build: p2.ps2Build }, deleted: p2.ps2Deleted,
  formats: [
    ps2File(true), ps2File(false),
    {
      id: 'folder', name: 'PCSX2 folder memory card', ext: ['zip'], zip: true, usedBy: 'PCSX2 (folder memory cards, such as Mcd001.ps2)', kind: 'Emulator', carries: ['card'], detect: (b) => (p2.isPcsx2Folder(folderNames(b)) ? 96 : 0),
      async read(b) { const r = p2.ps2FromFolder(await folderFiles(b)); return { parts: { card: p2.ps2Build(r.entries) }, notes: r.notes }; },
      write(p, o, name) { const list = p2.ps2List(p.card); const notes = ['Unzip it into PCSX2’s memory card folder, then choose the folder under Settings, Memory Cards.']; try { p2.ps2Build(list); } catch { notes.push('These saves need more than 8 MB. PCSX2 folder cards hold 8 MB at a time, so turn on its filter by game.'); } const top = (name || 'Mcd001').replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').replace(/\.ps2$/i, ''); return one(zipStore(p2.ps2ToFolder(list).map((f) => ({ name: `${top}.ps2/${f.name}`, data: f.data }))), notes); },
    },
    { ...ps2Single('psu', 'EMS single save', ['psu'], 'uLaunchELF, wLaunchELF, EMS adapter, mymc, PCSX2', 'Memory card reader', p2.isPsu, p2.psuRead), write(p, o) { const e = pick(p2.ps2List(p.card), o); return { files: [{ bytes: p2.psuWrite(e), name: e.name }] }; } },
    { ...ps2Single('psv', 'PS3 single save', ['psv'], 'PS3 USB export (PS3/EXPORT/PSV)', 'Official service', p2.isPsv2, p2.psv2Read), keys: 'psv', signs: p2.canSign2, write(p, o) { const e = pick(p2.ps2List(p.card), o); return { files: [{ bytes: p2.psv2Write(e), name: sony.psvName(e.name), ext: 'PSV' }], notes: ['Keep this file name: the PS3 checks it.', ...(p2.canSign2() ? [] : [UNSIGNED])] }; } },
    { ...ps2Single('max', 'Action Replay Max', ['max', 'pws'], 'Action Replay Max, MAX Drive', 'Cheat device', p2.isMax, p2.maxRead), write(p, o) { const e = pick(p2.ps2List(p.card), o); return { files: [{ bytes: p2.maxWrite(e), name: e.name }], notes: ['This format keeps the files but not their dates or attributes.'] }; } },
    { ...ps2Single('cbs', 'CodeBreaker', ['cbs'], 'CodeBreaker', 'Cheat device', p2.isCbs, p2.cbsRead), keys: 'cbs', readOnly: PSU_HINT },
    { ...ps2Single('sps', 'SharkPort / X-Port', ['sps', 'xps'], 'SharkPort, X-Port', 'Cheat device', p2.isSps, p2.spsRead), readOnly: PSU_HINT },
  ],
};

// ---------- Master System / Game Gear, Genesis ----------
const SMS_SIZES = range(512, 64 * K);
const BUP2 = (b) => hasAt(b, 0, 'BUP2');
const sms = {
  id: 'sms', name: 'Sega Master System / Game Gear', parts: { sram: 'Battery save' },
  formats: [
    {
      ...raw({ name: 'Raw battery save', ext: ['srm', 'sav'], usedBy: 'RetroArch, Emulicious, Meka, EverDrive, cartridge dumpers', sizes: SMS_SIZES, ra: true }),
      read(b) {
        if (!b.length || b.length > 128 * K) bad(`${fmtSize(b.length)} is not a valid size for this system.`);
        if (b.length === 32 * K && !isBlank(b) && [1, 2, 3].every((i) => same(b.slice(0, 8 * K), b.slice(i * 8 * K, (i + 1) * 8 * K)))) return { parts: { sram: b.slice(0, 8 * K) }, notes: ['The cartridge reader saved the same 8 KB four times. One copy was kept.'] };
        return isExpanded(b) && mdSpread(b) ? { parts: { sram: collapse(b) }, notes: ['This file had a spare byte before every data byte. Those were removed.'] } : { parts: { sram: b } };
      },
    },
    padded('mister', 'MiSTer', 'MiSTer SMS core', 32 * K),
    wiiFormat('L', ['sram'], (d) => ({ sram: wii.wiiSega(d) })),
    advance('smsadvance', 'SMS Advance (GBA)', 'sram', 'SMS Advance on GBA flash carts', ['sav', 'srm'], (d) => resize(d, ceilPow2(d.length), 0)),
    { id: 'megasd', name: 'Mega SD', ext: ['srm'], usedBy: 'Terraonion Mega SD', kind: 'Flash cart', carries: ['sram'], detect: (b) => (BUP2(b) && b.length === 8196 ? 60 : 0), read: (b) => (BUP2(b) ? { parts: { sram: b.slice(4) } } : bad('This is not a Mega SD save.')), write: (p) => one(concat(ascii('BUP2'), p.sram)) },
    retron5(),
  ],
};

// Genesis SRAM is 8-bit memory on a 16-bit bus, so emulators store a spare byte before each data byte.
// `sram` holds just the data bytes. `direct` holds EEPROM or true 16-bit saves, which nobody expands.
const tidy = (b, min) => { const t = trimTail(b); return t.data.length ? resize(t.data, Math.max(min, ceilPow2(t.data.length)), t.fill) : bad('This save is empty.'); };
const mdCompact = (b) => { const t = trimTail(b); if (!t.data.length) bad('This save is empty.'); return ceilPow2(t.data.length) < 512 ? { direct: tidy(b, 128) } : { sram: tidy(b, 8 * K) }; };
const MD_GUESS = 'This file does not say which chip the game uses. Saves under 512 bytes are treated as EEPROM, everything else as battery SRAM.';
// The same byte everywhere also looks like a doubled save. Other consoles leave unused memory like that.
const mdSpread = (b) => new Set(b.filter((v) => v !== 0 && v !== 0xff)).size > 1;
const mdWrite = (p) => p.sram || p.direct;
const md = {
  id: 'md', name: 'Sega Genesis / Mega Drive / 32X', parts: { sram: 'Battery SRAM', direct: 'EEPROM or 16-bit save' },
  formats: [
    {
      id: 'raw', name: 'Raw save, 16-bit layout', ext: ['srm', 'sav'], usedBy: 'RetroArch (Genesis Plus GX, PicoDrive), Kega Fusion, Mega EverDrive, Retrode, cartridge dumpers', kind: 'Emulator / cartridge dump', carries: ['sram', 'direct'], ra: true,
      detect: (b, name) => (b.length <= 128 * K && mdSpread(b) && isExpanded(trimTail(b).data.length % 2 ? b.slice(0, trimTail(b).data.length + 1) : trimTail(b).data) ? 35 : range(128, 64 * K).includes(b.length) ? 6 : b.length > 128 && b.length < 64 * K && b.at(-1) !== 0xff && !isBlank(b) && /\.srm$/i.test(name) ? 4 : 0), // Genesis Plus GX cuts the empty end off.
      read(b) {
        if (!b.length || b.length > 128 * K) bad(`${fmtSize(b.length)} is not a valid size for this system.`);
        const t = trimTail(b); if (!t.data.length) bad('This save is empty.');
        const even = t.data.length % 2 ? concat(t.data, Uint8Array.of(t.fill)) : t.data;
        return { parts: isExpanded(even) ? { sram: tidy(concat(collapse(even), Uint8Array.of(t.fill)), 8 * K) } : { direct: tidy(b, 128) } };
      },
      options: (p) => (p.sram ? [choice('fill', 'Spare bytes', [{ value: '0', label: '00 (emulators, EverDrive)' }, { value: '255', label: 'FF (older Mega SD)' }, { value: 'repeat', label: 'Repeat data byte (Retrode)' }])] : []),
      write: (p, o) => one(p.sram ? expand(p.sram, o.fill === 'repeat' ? 'repeat' : Number(o.fill || 0)) : p.direct),
    },
    { id: 'mister', name: 'MiSTer', ext: ['sav'], usedBy: 'MiSTer Genesis and S32X cores', kind: 'FPGA', carries: ['sram', 'direct'], detect: (b) => (b.length === 64 * K && !isExpanded(b) ? 9 : 0), read: (b) => ({ parts: mdCompact(b), notes: [MD_GUESS] }), write: (p) => one(resize(mdWrite(p), 64 * K, 0xff)) },
    { id: 'megasd', name: 'Mega SD', ext: ['srm'], usedBy: 'Terraonion Mega SD (current firmware)', kind: 'Flash cart', carries: ['sram', 'direct'], detect: (b) => (BUP2(b) && b.length === 32772 ? 85 : 0), read: (b) => (BUP2(b) ? { parts: mdCompact(b.slice(4)), notes: [MD_GUESS] } : bad('This is not a current Mega SD save. Older ones use the raw 16-bit layout.')), write: (p) => one(concat(ascii('BUP2'), resize(mdWrite(p), 32 * K, 0xff))) },
    { id: 'compact', name: 'Raw save, 8-bit layout', ext: ['sram', 'ram', 'eeprom', 'srm', 'sav'], usedBy: 'BlastEm (save.sram), ares (.ram)', kind: 'Emulator', carries: ['sram', 'direct'], detect: (b) => (range(128, 64 * K).includes(b.length) && !isExpanded(b) ? 5 : 0), read: (b) => ({ parts: mdCompact(b), notes: [MD_GUESS] }), options: (p) => [sizeChoice(range(p.direct ? 128 : 8 * K, 64 * K), mdWrite(p).length)], write: (p, o) => one(resize(mdWrite(p), Number(o.size ?? mdWrite(p).length), 0xff)) },
    { id: 'nso', name: 'Nintendo Switch Online', ext: ['sram'], usedBy: 'Switch Online Genesis app', kind: 'Official service', carries: ['sram', 'direct'], detect: () => 0, read: (b) => ({ parts: mdCompact(b), notes: [MD_GUESS] }), write: (p) => one(mdWrite(p)) },
    wiiFormat('M', ['sram', 'direct'], (d, w) => { const b = wii.wiiSega(d); return /^MAV/.test(w.game) || b.length === 128 ? { direct: tidy(b, 128) } : { sram: b }; }),
  ],
};

// ---------- Sega CD ----------
const scdTrim = (b) => { const n = sega.scdSize(b); return n ? b.slice(0, n) : null; };
const scdPart = (b) => { const d = scdTrim(b) || bad('This is not formatted Sega CD backup RAM.'); return { parts: { [d.length === 8 * K ? 'internal' : 'cart']: d } }; };
const scdPair = (id, name, usedBy, kind, ext, head, cart, score) => ({
  id, name, usedBy, kind, ext: [ext], carries: ['internal', 'cart'],
  detect: (b) => (head.length ? (same(b.slice(0, head.length), head) ? score : 0) : sega.scdSize(b) === 8 * K && sega.SCD_SIZES.includes(b.length - 8 * K) ? score : 0),
  read(b) {
    if (!same(b.slice(0, head.length), head)) bad(`This is not a ${name} Sega CD save.`);
    const body = b.slice(head.length); const a = scdTrim(body.slice(0, 8 * K)); const c = body.length > 8 * K ? scdTrim(body.slice(8 * K)) : null;
    if (!a && !c) bad('This file holds no formatted Sega CD backup RAM.');
    return { parts: { ...(a && { internal: a }), ...(c && sega.scdInfo(c).files && { cart: c }) } };
  },
  write: (p) => one(concat(head, p.internal || sega.scdBlank(8 * K), p.cart ? sega.scdResize(p.cart, cart) : new Uint8Array(0))),
});
const scd = {
  id: 'scd', name: 'Sega CD / Mega-CD', parts: { internal: 'Internal memory', cart: 'RAM cartridge' },
  formats: [
    { id: 'brm', name: 'Internal memory', ext: ['brm', 'srm', 'sav'], usedBy: 'RetroArch Genesis Plus GX, Kega Fusion, Mega EverDrive Pro', kind: 'Emulator', carries: ['internal'], detect: (b) => (sega.scdSize(b) === 8 * K && (b.length === 8 * K || isBlank(b.slice(8 * K))) ? 95 : 0), read: scdPart, write: (p) => one(p.internal) },
    { id: 'cart', name: 'RAM cartridge', ext: ['brm', 'srm', 'crm'], usedBy: 'RetroArch Genesis Plus GX (…_cart.brm), Mega EverDrive Pro (128 KB)', kind: 'Emulator', carries: ['cart'], detect: (b) => (sega.scdSize(b) > 8 * K ? 95 : 0), read: scdPart, options: (p) => [sizeChoice(sega.SCD_SIZES.slice(1), p.cart.length, 'Cartridge size')], write: (p, o) => one(sega.scdResize(p.cart, Number(o.size ?? p.cart.length))) },
    scdPair('mister', 'MiSTer', 'MiSTer Mega CD core', 'FPGA', 'sav', new Uint8Array(0), 512 * K, 92),
    { ...scdPair('pico', 'PicoDrive with RAM cartridge', 'RetroArch PicoDrive', 'Emulator', 'srm', new Uint8Array(0), 64 * K, 93), ext: ['srm', 'brm'], detect: (b) => (b.length === 72 * K && sega.scdSize(b.slice(0, 8 * K)) === 8 * K ? 93 : 0) },
    scdPair('megasd', 'Mega SD', 'Terraonion Mega SD', 'Flash cart', 'srm', ascii('BUP3'), 32 * K, 96),
  ],
};

// ---------- Saturn ----------
const satPart = (d) => { if (!sega.isSaturn(d)) bad('This is not formatted Saturn backup memory.'); if (d.length === sega.SAT_INTERNAL) return { parts: { internal: d } }; if (d.length === sega.SAT_CART) return { parts: { cart: d } }; return bad(`${fmtSize(d.length)} is not a known Saturn memory size.`); };
const satInner = (d) => sega.saturnFit(d, sega.SAT_INTERNAL);
const satWide = (id, name, part, size, usedBy, ext) => ({ id, name, ext, usedBy, kind: 'Emulator', carries: [part], detect: (b) => (b.length === size * 2 && sega.isSaturn(collapse(b)) ? 95 : 0), read: (b) => satPart(collapse(b)), write: (p) => one(expand(part === 'internal' ? satInner(p.internal) : p.cart, 0xff)) });
const satSaves = (p) => ['internal', 'cart'].filter((k) => p[k]).flatMap((k) => sega.saturnList(p[k]));
/** The smallest real memory that holds these saves. */
function satHold(list) {
  if (!list.length) bad('This file holds no saves.');
  for (const [part, size] of [['internal', sega.SAT_INTERNAL], ['cart', sega.SAT_CART], ['internal', 4 * K * K]]) { try { return { [part]: sega.saturnBuild(list, null, size) }; } catch (e) { if (size === 4 * K * K) throw e; } }
  return null;
}
const saturn = {
  id: 'saturn', name: 'Sega Saturn', parts: { internal: 'Internal memory', cart: 'Backup cartridge' },
  formats: [
    { id: 'bkr', name: 'Internal memory, raw', ext: ['bkr', 'srm', 'bin'], usedBy: 'Mednafen, RetroArch Beetle Saturn, console dumps', kind: 'Emulator / console dump', carries: ['internal'], ra: true, detect: (b) => (b.length === sega.SAT_INTERNAL && sega.isSaturn(b) ? 96 : 0), read: satPart, write: (p) => one(satInner(p.internal)) },
    satWide('wide', 'Internal memory, 16-bit layout', 'internal', sega.SAT_INTERNAL, 'Yabause, Kronos, SSF, Saroo (SS_BUP.BIN)', ['ram', 'bin', 'srm']),
    {
      id: 'yabasan', name: 'YabaSanshiro', ext: ['bin', 'srm'], usedBy: 'YabaSanshiro 2', kind: 'Emulator', carries: ['internal'], detect: (b) => (b.length === 8 * K * K && sega.isSaturn(collapse(b.slice(0, 256))) ? 97 : 0),
      read(b) { const d = collapse(b); if (!sega.isSaturn(d)) bad('This is not YabaSanshiro backup memory.'); const big = !isBlank(d.slice(sega.SAT_INTERNAL)); return { parts: { internal: big ? d : d.slice(0, sega.SAT_INTERNAL) }, notes: big ? ['YabaSanshiro’s memory is larger than a real Saturn’s, and this one uses the extra space. It only converts to 32 KB formats if the saves fit.'] : [] }; },
      write: (p) => one(expand(sega.saturnFit(p.internal, 4 * K * K), 0xff)),
    },
    { id: 'bcr', name: 'Backup cartridge, raw', ext: ['bcr', 'bin'], usedBy: 'RetroArch Beetle Saturn, console dumps', kind: 'Emulator / console dump', carries: ['cart'], detect: (b) => (b.length === sega.SAT_CART && sega.isSaturn(b) ? 96 : 0), read: satPart, write: (p) => one(p.cart) },
    { id: 'bcrgz', name: 'Backup cartridge, gzip', ext: ['bcr'], usedBy: 'Mednafen (standalone)', kind: 'Emulator', carries: ['cart'], detect: () => 0, read: satPart, write: async (p) => one(await deflate(p.cart, 'gzip')) },
    satWide('cartwide', 'Backup cartridge, 16-bit layout', 'cart', sega.SAT_CART, 'Yabause, Kronos, SSF', ['ram', 'bin']),
    {
      id: 'mister', name: 'MiSTer', ext: ['sav'], usedBy: 'MiSTer Saturn core', kind: 'FPGA', carries: ['internal', 'cart'], detect: (b) => (b.length === 2 * (sega.SAT_INTERNAL + sega.SAT_CART) ? 96 : 0),
      read(b) { const d = collapse(b); const a = satPart(d.slice(0, sega.SAT_INTERNAL)).parts; const c = d.slice(sega.SAT_INTERNAL); return { parts: { ...a, ...(c.length === sega.SAT_CART && sega.isSaturn(c) && sega.saturnList(c).length && { cart: c }) } }; },
      write: (p) => one(expand(concat(p.internal ? satInner(p.internal) : sega.saturnBlank(sega.SAT_INTERNAL), p.cart || new Uint8Array(0)), 0xff)),
    },
    {
      id: 'bup', name: 'BUP single save', ext: ['bup'], usedBy: 'Pseudo Saturn Kai, Save Game Copier, SS Save Parser', kind: 'Homebrew', carries: ['internal', 'cart'], detect: (b) => (sega.isBup(b) ? 97 : 0),
      read(b) { const e = sega.bupRead(b); return { parts: { internal: sega.saturnBuild([e], null, e.data.length < 28000 ? sega.SAT_INTERNAL : 4 * K * K) } }; },
      options: (p) => [entryChoice(satSaves(p))], write(p, o) { const e = pick(satSaves(p), o); return { files: [{ bytes: sega.bupWrite(e), name: e.name, ext: 'BUP' }] }; },
    },
    {
      id: 'saroomems', name: 'Saroo cartridge memory', ext: ['bin'], usedBy: 'Saroo (SS_MEMS.BIN)', kind: 'Flash cart', carries: ['internal', 'cart'], detect: (b) => (scdsat.isSarooCart(b) ? 98 : 0),
      read: (b) => ({ parts: satHold(scdsat.sarooCartList(b)) }), write: (p) => ({ files: [{ bytes: scdsat.sarooCartBuild(satSaves(p).length ? satSaves(p) : bad('This memory holds no saves, so there is nothing to put on a Saroo.')), name: 'SS_MEMS', ext: 'BIN' }], notes: ['This replaces every save in the Saroo’s SS_MEMS.BIN. To keep the ones already there, open that file first and add this save under Saves.'] }),
    },
    {
      id: 'saroosave', name: 'Saroo per-game memory', ext: ['bin'], usedBy: 'Saroo (SS_SAVE.BIN)', kind: 'Flash cart', carries: ['internal', 'cart'], readOnly: 'Saroo ties each game’s slot to its disc, so this app only reads this file. Saroo can copy saves in from SS_MEMS.BIN.', detect: (b) => (scdsat.isSarooSave(b) ? 98 : 0),
      read(b) { const l = scdsat.sarooSaveList(b); return { parts: satHold(l), notes: [`Saves from ${new Set(l.map((e) => e.game)).size} games were put together in one memory.`] }; },
    },
  ],
};

// ---------- Dreamcast ----------
const vmsHead = (b) => [0, 512].some((o) => { const icons = u16(b, o + 0x40, true); return icons >= 1 && icons <= 3 && /^[\x20-\x7e\x80-\xff]{4}/.test(text(b, o, 16, 'latin1').padEnd(4, '\x01')) && u32(b, o + 0x48, true) <= b.length; });
const dc = {
  id: 'dc', name: 'Sega Dreamcast', parts: { card: 'VMU' },
  card: { part: 'card', list: sega.vmuList, build: sega.vmuBuild },
  formats: [
    { id: 'raw', name: 'VMU image', ext: ['bin', 'vmu'], usedBy: 'Flycast, RetroArch Flycast, redream, VMU dumps', kind: 'Emulator / VMU dump', carries: ['card'], detect: (b) => (sega.isVmu(b) ? 96 : 0), read: (b) => (sega.isVmu(b) ? { parts: { card: b } } : bad('This is not a formatted VMU image.')), write: (p) => one(p.card) },
    { id: 'dcm', name: 'Nexus DCM card image', ext: ['dcm'], usedBy: 'Nexus Memory Card', kind: 'Memory card reader', carries: ['card'], detect: (b) => (sega.isDcm(b) ? 96 : 0), read: (b) => (sega.isDcm(b) ? { parts: { card: swapBytes(b, 4) } } : bad('This is not a Nexus card image.')), write: (p) => one(swapBytes(p.card, 4)) },
    { id: 'dci', name: 'Nexus DCI single save', ext: ['dci'], usedBy: 'Nexus Memory Card, GameFAQs saves', kind: 'Memory card reader', carries: ['card'], detect: (b) => (sega.isDci(b) ? 94 : 0), read: (b) => ({ parts: { card: sega.vmuBuild([sega.dciRead(b)]) } }), options: (p) => [entryChoice(sega.vmuList(p.card))], write(p, o) { const e = pick(sega.vmuList(p.card), o); return { files: [{ bytes: sega.dciWrite(e), name: e.name }] }; } },
    {
      id: 'vms', name: 'VMS + VMI pair', ext: ['vms'], usedBy: 'Dreamcast web browser downloads, VMU Explorer', kind: 'Console download', carries: ['card'], inputs: [{ id: 'vmi', label: 'The .VMI file', hint: 'It holds the save’s real file name and type.', match: /\.vmi$/i }],
      detect: (b) => (b.length >= 512 && b.length % 512 === 0 && b.length <= 200 * 512 && vmsHead(b) ? 70 : 0),
      read(file, ctx = {}) {
        if (!file.length || file.length > 200 * 512) bad('A VMU save is 1 to 200 blocks of 512 bytes.');
        const b = resize(file, Math.ceil(file.length / 512) * 512, 0); const v = ctx.vmi; const entry = filled(32); entry[0] = 0x33; entry.set(ascii((ctx.name || 'SAVE').toUpperCase().slice(0, 12).padEnd(12)), 4);
        if (v) { if (v.length !== 108) bad('The .VMI file should be 108 bytes.'); const game = v[0x64] & 2; entry[0] = game ? 0xcc : 0x33; entry[1] = v[0x64] & 1 ? 0xff : 0; entry.set(v.slice(0x58, 0x64), 4); const y = u16(v, 0x44, true); entry.set([Math.floor(y / 100), y % 100, ...v.slice(0x46, 0x4c)].map((n) => ((Math.floor(n / 10) % 10) << 4) | (n % 10)), 0x10); if (game) put16(entry, 0x1a, 1, true); }
        put16(entry, 0x18, b.length / 512, true);
        return { parts: { card: sega.vmuBuild([{ entry, data: b }]) }, notes: v ? [] : ['Without the matching .VMI file the save’s real file name is unknown, so the game may not find it. Add the .VMI file above.'] };
      },
      options: (p) => [entryChoice(sega.vmuList(p.card))],
      write(p, o) { const e = pick(sega.vmuList(p.card), o); const { vmi, resource } = sega.vmiWrite(e, e.name); return { files: [{ bytes: e.data, name: resource, ext: 'VMS' }, { bytes: vmi, name: resource, ext: 'VMI' }], notes: ['Keep both files together with these names.'] }; },
    },
  ],
};

// ---------- Others ----------
/** Empty, formatted backup RAM: the header, the end of its space, and where the first save goes. */
const pceBlank = () => { const b = filled(2 * K); b.set(ascii('HUBM')); b.set([0x00, 0x88, 0x10, 0x80], 4); return b; };
const pce = {
  id: 'pce', name: 'NEC PC Engine / TurboGrafx-16, with CD', parts: { sram: 'Backup RAM', mb128: 'Memory Base 128' },
  formats: [{ ...raw({ name: 'Backup RAM (2 KB)', ext: ['srm', 'sav', 'brm'], usedBy: 'RetroArch Beetle PCE, Mednafen, MiSTer, Turbo EverDrive', sizes: [2048], ra: true }), detect: (b) => (b.length === 2048 && hasAt(b, 0, 'HUBM') ? 96 : 0), read: (b) => (b.length === 2048 && hasAt(b, 0, 'HUBM') ? { parts: { sram: b } } : bad('PC Engine backup RAM is 2 KB and starts with “HUBM”.')) }, wiiFormat('PQ', ['sram'], (d) => ({ sram: wii.wiiPce(d) })),
    { id: 'mister', name: 'MiSTer with Memory Base 128', ext: ['sav'], usedBy: 'MiSTer TurboGrafx-16 core with Memory Base 128 turned on', kind: 'FPGA', carries: ['sram', 'mb128'], detect: (b) => (b.length === 130 * K && hasAt(b, 0, 'HUBM') ? 96 : 0), read: (b) => (b.length === 130 * K ? { parts: { sram: b.slice(0, 2 * K), mb128: b.slice(2 * K) } } : bad('This file should be 130 KB: 2 KB of backup RAM and the 128 KB Memory Base.')), write: (p) => one(concat(p.sram || pceBlank(), p.mb128 || filled(128 * K))) },
    { ...raw({ id: 'mb128', name: 'Memory Base 128 alone', ext: ['bin'], usedBy: 'Backups of the Memory Base 128 contents', sizes: [128 * K], part: 'mb128' }), detect: (b) => (b.length === 128 * K ? 1 : 0), options: () => [], write: (p) => one(p.mb128) }],
};
const WS_SIZES = [128, 1 * K, 2 * K, 8 * K, 32 * K, 128 * K, 256 * K, 512 * K];
const ws = {
  id: 'ws', name: 'Bandai WonderSwan / Color, Benesse Pocket Challenge V2', parts: { sram: 'Cartridge save', rtc: 'Real-time clock' },
  formats: [
    withClock(raw({ name: 'Raw save', ext: ['srm', 'sav', 'save', 'eep', 'ram', 'eeprom'], usedBy: 'RetroArch Beetle WonderSwan, Mednafen, ares (.ram / .eeprom), cartridge dumpers', sizes: WS_SIZES, ra: true }), clk.isWsRtc, (b) => (clk.isWsRtc(b) ? b : bad('This clock file is not from ares.'))),
    clockFile('rtcares', 'ares clock file', ['rtc'], 'ares', clk.isWsRtc, (b) => b, (r) => r),
    {
      id: 'mister', name: 'MiSTer', ext: ['sav'], usedBy: 'MiSTer WonderSwan core', kind: 'FPGA', carries: ['sram', 'rtc'], detect: (b) => (!WS_SIZES.includes(b.length - 512) ? 0 : clk.isMisterDate(b.slice(-512)) ? 92 : isBlank(b.slice(-512)) ? 40 : 0),
      read(b) { if (!WS_SIZES.includes(b.length - 512)) bad('This is not a MiSTer WonderSwan save.'); const date = clk.misterDateRead(b.slice(-512)); return { parts: { sram: b.slice(0, -512), ...(date && { rtc: clk.wsFromDate(date) }) } }; },
      write: (p) => (p.rtc && clk.isWsRtc(p.rtc) ? one(concat(p.sram, clk.misterDateWrite(clk.wsToDate(p.rtc)))) : one(concat(p.sram, filled(512)), p.rtc ? ['This save’s clock has no usable date, so it was left out.'] : [])),
    },
  ],
};
const vb = { id: 'vb', name: 'Nintendo Virtual Boy', parts: { sram: 'Battery save' }, formats: [raw({ name: 'Raw battery save', ext: ['srm', 'sav'], usedBy: 'RetroArch Beetle VB, Mednafen, flash carts', sizes: [8 * K, 16 * K, 64 * K], ra: true })] };

const byId = Object.fromEntries(MORE.map((s) => [s.id, s]));
export const SYSTEMS = [nes, byId.fds, snes, n64, gb, gba, vb, byId.pm, nds, gc, byId.wii, sms, md, scd, saturn, dc, ps1, ps2, byId.psp, pce, byId.pcfx, ws, byId.pcw,
  ...FOLDERS, ...MORE.filter((s) => !['fds', 'pm', 'wii', 'psp', 'pcfx', 'pcw'].includes(s.id))];
/** The same consoles from A to Z, for lists people read. SYSTEMS keeps its own order, which settles ties when a file fits several consoles. */
export const SYSTEMS_AZ = [...SYSTEMS].sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
export const getSystem = (id) => SYSTEMS.find((s) => s.id === id) || bad(`Unknown system: ${id}`);
export const getFormat = (sys, id) => sys.formats.find((f) => f.id === id) || bad(`Unknown format: ${id}`);

// N64 Controller Paks and Saturn memory hold lists of saves too.
export function cardViews(sys, parts) {
  if (sys.card && parts[sys.card.part]) return [{ part: sys.card.part, list: sys.card.list, build: sys.card.build }];
  if (sys.id === 'n64') return pakParts(parts).map((part) => ({ part, list: nin.pakList, build: nin.pakBuild }));
  if (sys.id === 'saturn') return ['internal', 'cart'].filter((k) => parts[k]).map((part) => ({ part, list: sega.saturnList, build: sega.saturnBuild }));
  if (sys.id === 'scd') return ['internal', 'cart'].filter((k) => parts[k]).map((part) => ({ part, list: scdsat.scdList, build: scdsat.scdBuild }));
  return [];
}
