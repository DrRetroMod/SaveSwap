// Saves of emulators that run on flash carts: Goomba, PocketNES and SMS Advance on GBA; GB64 and Neon64 on N64.
import { SaveError, ascii, deflate, filled, hasAt, inflate, put16, put32, text, ceilPow2, u16, u32 } from './bytes.js';
import { lzo, unLzo } from './codecs.js';

const KINDS = {
  goomba: { magic: 0x57a731d8, name: 'Goomba', config: 48, sumAt: 8, title: (r) => text(r, 0x134, r[0x143] & 0x80 ? 11 : 16) },
  pocketnes: { magic: 0x57a731d7, name: 'PocketNES', config: 48, sumAt: 8, title: () => 'SAVE' },
  smsadvance: { magic: 0x57a731dc, name: 'SMS Advance', config: 52, sumAt: 12, title: () => 'SaveSwap' },
};
export const isAdvance = (b, kind) => b.length > 52 && u32(b, 0, true) === KINDS[kind].magic;
export function advanceRead(b, kind) {
  const k = KINDS[kind]; if (!isAdvance(b, kind)) throw new SaveError(`This is not a ${k.name} save.`);
  const found = []; let config = null;
  for (let o = 4; o + 48 <= b.length;) {
    const size = u16(b, o, true); const type = u16(b, o + 2, true); if (size < 48 || o + size > b.length) break;
    if (type === 1) found.push({ o, size, sum: u32(b, o + 12, true), full: u32(b, o + 4, true), title: text(b, o + 16, 32) }); else if (type === 2) config = u32(b, o + k.sumAt, true);
    o += size;
  }
  if (!found.length) throw new SaveError(`This ${k.name} file holds no battery save, only settings or save states.`);
  // While a game is running its save sits uncompressed at the end; the emulator packs it later.
  const live = config && found.find((s) => s.sum === config); const s = live || found[0]; const notes = [];
  if (found.length > 1) notes.push(`This file holds saves for ${found.length} games (${found.map((f) => f.title).join(', ')}). “${s.title}” was opened.`);
  if (live && !(kind !== 'smsadvance' && s.full > 8192)) { const at = b.length < 0xe000 ? 0x6000 : 0xe000; return { data: b.slice(at, at + 8192), notes }; }
  return { data: unLzo(b.slice(s.o + 48, s.o + s.size)), notes };
}
/** The emulators tie each save to its ROM with this sum. */
export function advanceSum(rom) {
  let sum = 0; const last = rom.length - 1;
  for (let i = 0; i < 128; i += 1) { const o = i * 128; const at = (n) => rom[Math.min(o + n, last)]; sum = (sum + ((at(0) | (at(1) << 8) | (at(2) << 16) | (at(3) << 24)) >>> 0)) >>> 0; }
  return sum;
}
export function advanceWrite(data, rom, kind) {
  const k = KINDS[kind]; const body = hasAt(rom, 0, 'NES\x1a') ? rom.slice(16) : rom; const sum = advanceSum(body);
  const z = lzo(data); const size = 48 + Math.ceil(z.length / 4) * 4; const save = filled(size);
  put16(save, 0, size, true); put16(save, 2, 1, true); put32(save, 4, kind === 'smsadvance' ? z.length : data.length, true); put32(save, 12, sum, true); save.set(ascii(k.title(body)).slice(0, 31), 16); save.set(z, 48);
  const cfg = filled(k.config); put16(cfg, 0, k.config, true); put16(cfg, 2, 2, true); cfg.set(ascii('CFG'), k.config - 32);
  if (kind === 'pocketnes') cfg[4] = 3; if (kind === 'smsadvance') { cfg[4] = 3; cfg[5] = 2; cfg[8] = 0x40; }
  const out = filled(65536); put32(out, 0, k.magic, true); const list = kind === 'pocketnes' ? [cfg, save] : [save, cfg]; let o = 4;
  if (4 + size + k.config > out.length) throw new SaveError(`This save is too big for ${k.name}.`);
  list.forEach((p) => { out.set(p, o); o += p.length; });
  return out;
}

// ---------- GB64 (Game Boy emulator for N64 flash carts) ----------
const STATE = { gb: 17280, gbc: 50048 }; const GB_SIZES = [8192, 32768, 65536, 131072];
export const isGb64 = (b) => hasAt(b, 0, 'GB64');
export async function gb64Read(b) {
  if (!isGb64(b)) throw new SaveError('This is not a GB64 save.');
  if (u32(b, 48) > 2) throw new SaveError('This GB64 file holds no save data.');
  const size = u32(b, 52); const raw = b.slice(0x80, 0x80 + size); const d = u32(b, 4) >= 2 ? await inflate(raw, 'gzip') : b.slice(0x80);
  const n = GB_SIZES.find((s) => Object.values(STATE).includes(d.length - s));
  return n ? d.slice(0, n) : u32(b, 4) >= 2 ? (() => { throw new SaveError('The size of the save in this GB64 file is unknown.'); })() : d.slice(0, 32768);
}
export async function gb64Write(sram, color) {
  const d = filled((GB_SIZES.find((s) => s >= sram.length) || sram.length) + STATE[color ? 'gbc' : 'gb']); d.set(sram);
  const z = await deflate(d, 'gzip'); const out = filled(0x20000, 0xaa); if (0x80 + z.length > out.length) throw new SaveError('This save is too big for GB64.');
  out.fill(0, 0, 0x80); out.set(ascii('GB64')); put32(out, 4, 2);
  out.set([8, 9, 0x0b, 0x0a, 0x0f, 0x0e, 0x0d, 0x0c, 3, 2, 1, 0], 16); put32(out, 32, 2); put32(out, 44, 0x02c445f9); put32(out, 52, z.length); out.set(z, 0x80);
  return out;
}

// ---------- Neon64 (NES emulator for N64 flash carts) ----------
export const isNeon64 = (b) => b.length === 0x20000 && u32(b, 0x10000) === 0x79783b4a && u32(b, 0x10004) === 0x985626e0;
export const neon64Read = (b) => { if (!isNeon64(b)) throw new SaveError('This is not a Neon64 save.'); return b.slice(0x10008, 0x12008); };
export function neon64Write(sram) {
  const out = filled(0x20000, 0xaa); [[0x10000, 0x79783b4a], [0x10004, 0x985626e0], [0x12008, 0x0bdfd303], [0x1200c, 0x4579bc39]].forEach(([o, v]) => put32(out, o, v));
  out.set(sram.slice(0, 8192), 0x10008); return out;
}
export const unAA = (b) => { let n = b.length; while (n > 0 && b[n - 1] === 0xaa) n -= 1; return b.slice(0, Math.max(8192, ceilPow2(n))); };
