// IPS and UPS patches. Some Famicom Disk System emulators save only what changed on the disk, as a patch.
import { ascii, concat, crc32, filled, hasAt, put32, u16, u32 } from './bytes.js';
import { bad } from './kit.js';

const LIMIT = 16 << 20; // no disk image comes near this, so a patch that asks for more is damaged
export const isIps = (b) => hasAt(b, 0, 'PATCH') && b.length >= 8;
export function ipsApply(patch, base) {
  if (!isIps(patch)) bad('This is not an IPS patch.');
  let out = base.slice(); let o = 5; const cut = () => bad('This IPS patch is damaged or cut short.');
  const grow = (n) => { if (n > LIMIT) cut(); if (n > out.length) { const x = filled(n); x.set(out); out = x; } };
  for (;;) {
    if (o + 3 > patch.length) cut();
    if (hasAt(patch, o, 'EOF')) { if (o + 6 === patch.length) return out.slice(0, (patch[o + 3] << 16) | u16(patch, o + 4)); if (o + 3 === patch.length) return out; }
    if (o + 5 > patch.length) cut();
    const at = (patch[o] << 16) | u16(patch, o + 1); const n = u16(patch, o + 3); o += 5;
    if (n) { if (o + n > patch.length) cut(); grow(at + n); out.set(patch.slice(o, o + n), at); o += n; } else { if (o + 3 > patch.length) cut(); const run = u16(patch, o); grow(at + run); out.fill(patch[o + 2], at, at + run); o += 3; }
  }
}
export function ipsMake(base, next) {
  if (base.length !== next.length || base.length > 0xffffff) bad('An IPS patch needs two disk images of the same size.');
  const out = [ascii('PATCH')];
  for (let i = 0; i < next.length;) {
    if (base[i] === next[i]) { i += 1; continue; }
    let start = i; if (start === 0x454f46) start -= 1; // this offset would read as the end marker
    let end = i + 1; let gap = 0;
    while (end + gap < next.length && gap < 6 && end - start < 0xffff) { if (base[end + gap] !== next[end + gap]) { end += gap + 1; gap = 0; } else gap += 1; }
    end = Math.min(end, start + 0xffff); const n = end - start;
    out.push(Uint8Array.of(start >> 16, (start >> 8) & 255, start & 255, n >> 8, n & 255), next.slice(start, end)); i = end;
  }
  out.push(ascii('EOF')); return concat(...out);
}

export const isUps = (b) => hasAt(b, 0, 'UPS1') && b.length >= 18;
export function upsApply(patch, base) {
  if (!isUps(patch)) bad('This is not a UPS patch.');
  const end = patch.length - 12; let o = 4;
  if (crc32(patch.slice(0, -4)) !== u32(patch, end + 8, true)) bad('This UPS patch is damaged (checksum mismatch).');
  const num = () => { let v = 0; let shift = 1; for (;;) { if (o >= end) bad('This UPS patch is damaged or cut short.'); const x = patch[o]; o += 1; v += (x & 127) * shift; if (x & 128) return v; shift *= 128; v += shift; if (v > LIMIT) bad('This UPS patch is damaged.'); } };
  const a = num(); const b = num(); const crc = crc32(base);
  // The same patch turns the old disk into the new one and back.
  const back = crc === u32(patch, end + 4, true) && base.length === b; if (!back && (crc !== u32(patch, end, true) || base.length !== a)) bad('This patch was made for a different disk image. Use the exact .fds file the emulator used.');
  if (Math.max(a, b) > LIMIT) bad('This UPS patch is damaged.');
  const out = filled(b); out.set(base.slice(0, b)); let at = 0;
  while (o < end) { at += num(); while (o < end) { const x = patch[o]; o += 1; if (at < b) out[at] ^= x; at += 1; if (!x) break; } }
  if (!back && crc32(out) !== u32(patch, end + 4, true)) bad('This UPS patch did not give the expected result.');
  return back ? base.slice() : out;
}
export function upsMake(base, next) {
  const out = [...ascii('UPS1')]; const num = (n) => { let v = n; for (;;) { const x = v % 128; v = Math.floor(v / 128); if (!v) { out.push(x | 128); return; } out.push(x); v -= 1; } };
  num(base.length); num(next.length); const at = (b, i) => (i < b.length ? b[i] : 0); let last = 0; const top = Math.max(base.length, next.length);
  for (let i = 0; i < top; i += 1) { if (at(base, i) === at(next, i)) continue; num(i - last); while (i < top && at(base, i) !== at(next, i)) { out.push(at(base, i) ^ at(next, i)); i += 1; } out.push(0); last = i + 1; }
  const body = Uint8Array.from(out); const sums = filled(8); put32(sums, 0, crc32(base), true); put32(sums, 4, crc32(next), true); const all = concat(body, sums); const tail = filled(4); put32(tail, 0, crc32(all), true); return concat(all, tail);
}
