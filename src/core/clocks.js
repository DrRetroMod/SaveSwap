// Real-time clock layouts. Each emulator stores the same cartridge clock in its own way.
// Game Boy clocks are held as the 48-byte layout VBA started and SameBoy, mGBA and BGB share:
// five live registers, five latched ones (u32 each, little-endian), then the time they were read (u64, Unix seconds).
import { concat, filled, put16, put32, u16, u32 } from './bytes.js';
import { bad } from './kit.js';

const DAY = 86400;
/** Unix seconds that a save file could really hold: 1996 to 2106. */
const sane = (t) => t > 820000000 && t < 4294967296;
const u64 = (b, o, le = true) => (le ? u32(b, o, true) + u32(b, o + 4, true) * 4294967296 : u32(b, o) * 4294967296 + u32(b, o + 4));
const put64 = (b, o, v, le = true) => { const hi = Math.floor(v / 4294967296); const lo = v % 4294967296; put32(b, o, le ? lo : hi, le); put32(b, o + 4, le ? hi : lo, le); };
/** MiSTer counts in local time; everyone else counts in UTC. This is the gap at that moment on this computer. */
const zone = (t) => -new Date(t * 1000).getTimezoneOffset() * 60;

// ---------- Game Boy (MBC3) ----------
export const gbRegs = (rtc) => ({ sec: rtc[0] & 63, min: rtc[4] & 63, hour: rtc[8] & 31, day: rtc[12] | ((rtc[16] & 1) << 8), halt: !!(rtc[16] & 0x40), carry: !!(rtc[16] & 0x80), time: u64(rtc, 40) });
/** Builds the 48-byte layout. Formats without latched registers get a copy of the live ones, as a fresh latch would give. */
export function gbClock({ sec, min, hour, day, halt, carry, time }) {
  const b = filled(48); const regs = [sec, min, hour, day & 255, ((day >> 8) & 1) | (halt ? 0x40 : 0) | (carry ? 0x80 : 0)];
  regs.forEach((v, i) => { put32(b, i * 4, v, true); put32(b, 20 + i * 4, v, true); }); put64(b, 40, time); return b;
}
const latchLost = (rtc) => (rtc.slice(0, 20).some((v, i) => v !== rtc[20 + i]) ? ['This format does not keep the clock’s latched copy. Games make a new one when they next read the clock.'] : []);
const timed = (c) => (sane(c.time) ? c : bad('This clock has no usable date, so its time cannot be moved to a format that needs one.'));

/** Gambatte: only the moment the clock would have read zero. */
export const isGambatteRtc = (b) => b.length === 8 && sane(u64(b, 0));
export const gambatteRead = (b) => gbClock({ sec: 0, min: 0, hour: 0, day: 0, halt: false, carry: false, time: u64(b, 0) });
export function gambatteWrite(rtc) {
  const c = timed(gbRegs(rtc)); const b = filled(8); put64(b, 0, c.time - (c.day * DAY + c.hour * 3600 + c.min * 60 + c.sec));
  return { b, notes: [...(c.halt ? ['The clock was stopped in this save. This format cannot say so, and the clock will run.'] : []), ...(c.carry ? ['The clock’s day-counter overflow flag does not fit in this format.'] : []), ...latchLost(rtc)] };
}
/** Mesen and ares both write 13 bytes: five registers and a time. Mesen: big-endian milliseconds. ares: little-endian seconds. */
const regs13 = (b) => ({ sec: b[0] & 63, min: b[1] & 63, hour: b[2] & 31, day: b[3] | ((b[4] & 1) << 8), halt: !!(b[4] & 0x40), carry: !!(b[4] & 0x80) });
const regsOk = (b) => b.length === 13 && b[0] < 64 && b[1] < 64 && b[2] < 32 && !(b[4] & 0x3e);
export const isMesenRtc = (b) => regsOk(b) && sane(u64(b, 5, false) / 1000);
export const isAresRtc = (b) => regsOk(b) && sane(u64(b, 5));
export const mesenRead = (b) => gbClock({ ...regs13(b), time: Math.floor(u64(b, 5, false) / 1000) });
export const aresRead = (b) => gbClock({ ...regs13(b), time: u64(b, 5) });
function write13(rtc, le) {
  const c = timed(gbRegs(rtc)); const b = filled(13); b.set([c.sec, c.min, c.hour, c.day & 255, ((c.day >> 8) & 1) | (c.halt ? 0x40 : 0) | (c.carry ? 0x80 : 0)]);
  put64(b, 5, le ? c.time : c.time * 1000, le); return { b, notes: latchLost(rtc) };
}
export const mesenWrite = (rtc) => write13(rtc, false);
export const aresWrite = (rtc) => write13(rtc, true);

/** MiSTer adds one 512-byte block: local time, the registers packed into 29 bits, then FF. */
const GB_MISTER = 10;
export const isMisterGb = (s) => s.length === 512 && sane(u32(s, 0, true)) && u32(s, 4, true) < 0x20000000 && u16(s, 8, true) === 0 && s.slice(GB_MISTER).every((v) => v === 0xff);
export function misterGbRead(s) {
  const v = u32(s, 4, true); const local = u32(s, 0, true);
  return gbClock({ sec: v & 63, min: (v >>> 6) & 63, hour: (v >>> 12) & 31, day: (v >>> 17) & 511, carry: !!((v >>> 27) & 1), halt: !!((v >>> 28) & 1), time: local - zone(local) });
}
export function misterGbWrite(rtc) {
  const c = timed(gbRegs(rtc)); const b = filled(512, 0xff); put32(b, 0, c.time + zone(c.time), true);
  put32(b, 4, (c.sec | (c.min << 6) | (c.hour << 12) | (c.day << 17) | ((c.carry ? 1 : 0) << 27) | ((c.halt ? 1 : 0) << 28)) >>> 0, true); put16(b, 8, 0, true);
  return { b, notes: latchLost(rtc) };
}
/** Clocks of rarer Game Boy chips, by the length emulators write. They are kept byte for byte and never reinterpreted. */
export const GB_TAILS = { 12: 'HuC-3 clock (FlashGBX)', 17: 'HuC-3 clock (SameBoy)', 136: 'HuC-3 clock (mGBA)', 40: 'TAMA5 clock (mGBA)' };

// ---------- Game Boy Advance ----------
// Held as mGBA's 16 bytes: year, month, day, weekday, hour, minute, second (BCD), the control byte, then Unix seconds.
const bcd = (v) => (v & 15) < 10 && v >> 4 < 10;
const dateOk = (d) => bcd(d[0]) && bcd(d[1]) && d[1] >= 1 && d[1] <= 0x12 && bcd(d[2]) && d[2] >= 1 && d[2] <= 0x31 && d[3] < 7 && bcd(d[4] & 0x3f) && bcd(d[5]) && d[5] < 0x60 && bcd(d[6]) && d[6] < 0x60;
export const isGbaClock = (r) => r.length === 16 && dateOk(r) && sane(u64(r, 8));
export const isMesenGba = (b) => b.length === 18 && dateOk(b) && sane(u64(b, 10, false));
export function mesenGbaRead(b) { const r = filled(16); r.set(b.slice(0, 8)); put64(r, 8, u64(b, 10, false)); return { rtc: r, notes: b[8] || b[9] ? ['The clock’s alarm time is not carried over.'] : [] }; }
export function mesenGbaWrite(rtc) { const b = filled(18); b.set(rtc.slice(0, 8)); put64(b, 10, u64(rtc, 8), false); return b; }

// MiSTer's GBA and WonderSwan cores share one block: a marker, 42 bits of BCD date, and 32 bits of local time, packed without gaps.
const FIELDS = [['sec', 7], ['min', 7], ['hour', 6], ['wday', 3], ['day', 6], ['mon', 5], ['year', 8]];
export const isMisterDate = (s) => s.length === 512 && s[0] === 0x54 && s[1] === 0x52;
export function misterDateRead(s) {
  if (!isMisterDate(s)) return null;
  let v = 0n; for (let i = 9; i >= 0; i -= 1) v = (v << 8n) | BigInt(s[2 + i]);
  const d = {}; let at = 0n; FIELDS.forEach(([k, n]) => { d[k] = Number((v >> at) & ((1n << BigInt(n)) - 1n)); at += BigInt(n); });
  const local = Number((v >> at) & 0xffffffffn); return { ...d, time: local - zone(local) };
}
export function misterDateWrite(d) {
  let v = 0n; let at = 0n; FIELDS.forEach(([k, n]) => { v |= (BigInt(d[k]) & ((1n << BigInt(n)) - 1n)) << at; at += BigInt(n); });
  v |= BigInt(d.time + zone(d.time)) << at; const u = filled(16); u[0] = 0x54; u[1] = 0x52; for (let i = 0; i < 10; i += 1) u[2 + i] = Number((v >> BigInt(i * 8)) & 255n);
  return concat(...Array.from({ length: 32 }, () => u)); // the core repeats its 16 bytes through the block
}
export const gbaFromDate = (d) => { const r = filled(16); r.set([d.year, d.mon, d.day, d.wday, d.hour, d.min, d.sec, 0x40]); put64(r, 8, d.time); return r; };
export const gbaToDate = (r) => (isGbaClock(r) ? { year: r[0], mon: r[1], day: r[2], wday: r[3], hour: r[4] & 0x3f, min: r[5], sec: r[6], time: u64(r, 8) } : bad('This clock has no usable date, so it cannot be written in this format.'));

// ---------- WonderSwan ----------
// Held as the 18 bytes ares writes: the date in BCD, a status byte, Unix seconds, then the alarm.
export const isWsRtc = (b) => b.length === 18 && dateOk(b) && sane(u64(b, 8));
export const wsFromDate = (d) => { const r = filled(18); r.set([d.year, d.mon, d.day, d.wday, d.hour, d.min, d.sec, 0x40]); put64(r, 8, d.time); return r; };
export const wsToDate = (r) => (isWsRtc(r) ? { year: r[0], mon: r[1], day: r[2], wday: r[3], hour: r[4] & 0x3f, min: r[5], sec: r[6], time: u64(r, 8) } : bad('This clock has no usable date, so it cannot be written in this format.'));

// ---------- Super Famicom (S-RTC and SPC7110 games) ----------
// Snes9x writes one register per byte and a 32-bit time; bsnes and ares pack two registers per byte and use a 64-bit time.
export const isSnes9xRtc = (b) => b.length === 20 && b.slice(0, 16).every((v) => v < 16) && sane(u32(b, 16, true));
export const isBsnesRtc = (b) => b.length === 16 && sane(u64(b, 8));
export function bsnesRead(b) { const r = filled(20); for (let i = 0; i < 8; i += 1) { r[i * 2] = b[i] & 15; r[i * 2 + 1] = b[i] >> 4; } put32(r, 16, u64(b, 8), true); return r; }
export function bsnesWrite(r) { const b = filled(16); for (let i = 0; i < 8; i += 1) b[i] = (r[i * 2] & 15) | ((r[i * 2 + 1] & 15) << 4); put64(b, 8, u32(r, 16, true)); return b; }
