// Pulls the battery save out of emulator save states. Only where the state marks it clearly.
import { SaveError, hasAt, isBlank, u32 } from './bytes.js';

const find = (b, s, from = 0, to = b.length) => { const end = Math.min(to, b.length - s.length); const c = s.charCodeAt(0); for (let i = from; i <= end; i += 1) if (b[i] === c && hasAt(b, i, s)) return i; return -1; };
export const isRaState = (b) => hasAt(b, 0, 'RASTATE\x01');
/** RetroArch wraps a core's own state in named chunks. */
export function coreState(b) {
  if (!isRaState(b)) return b;
  for (let o = 8; o + 8 <= b.length;) { const n = u32(b, o + 4, true); if (hasAt(b, o, 'MEM ')) return b.slice(o + 8, o + 8 + n); o += 8 + Math.ceil(n / 8) * 8; }
  throw new SaveError('This RetroArch save state is damaged.');
}
export const GB_SIZES = [512, 2048, 8192, 32768, 65536, 131072];
export function gambatte(b) {
  const s = coreState(b); const at = find(s, 'sram\0', 0, 0x10000); if (at < 0) return null;
  const n = (s[at + 5] << 16) | (s[at + 6] << 8) | s[at + 7];
  return GB_SIZES.includes(n) && at + 8 + n <= s.length ? s.slice(at + 8, at + 8 + n) : null;
}
export function snes9x(b) {
  const s = coreState(b); if (!hasAt(s, 0, '#!s9xsnp:')) return null;
  const at = find(s, 'SRA:'); if (at < 0) return null;
  const n = Number(String.fromCharCode(...s.slice(at + 4, at + 10))); return n > 0 && s[at + 10] === 0x3a ? s.slice(at + 11, at + 11 + n) : null;
}
const GBA_SIZES = [512, 8192, 32768, 65536, 131072];
export function mgba(b) {
  const s = coreState(b); if (s.length < 0x61010 || (u32(s, 0, true) & 0xffffff00) >>> 0 !== 0x01000000) return null;
  for (let o = 0x61000; o + 16 <= s.length && o < 0x61200; o += 16) {
    const tag = u32(s, o, true); const n = u32(s, o + 4, true); const at = u32(s, o + 8, true); if (!tag) break;
    if (tag === 2 && GBA_SIZES.includes(n) && at + n <= s.length) return s.slice(at, at + n);
  }
  return null;
}
const shrink = (d, sizes) => sizes.find((n) => n >= d.length || isBlank(d.slice(n)));
export function vbaNext(b) {
  const s = coreState(b); if (s.length !== 733688) return null;
  const eep = s.slice(0x91000, 0x93000); const flash = s.slice(0x93010, 0x93010 + 0x20000);
  return isBlank(flash) ? eep.slice(0, shrink(eep, [512, 8192])) : flash.slice(0, shrink(flash, [32768, 65536, 131072]));
}
