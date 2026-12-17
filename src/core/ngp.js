// Neo Geo Pocket saves. The cartridge saves into its own flash ROM, so emulators either list the changed blocks or keep the whole chip.
import { concat, filled, put16, put32, resize, same, u16, u32 } from './bytes.js';
import { K, bad } from './kit.js';

const MB = K * K; const CHIP = 2 * MB;
const SIZES = [512 * K, MB, 2 * MB, 2.5 * MB, 3 * MB, 4 * MB]; // flash sizes ares rounds a ROM up to
export const isNgp = (b) => b.length > 16 && u16(b, 0, true) === 0x53 && u16(b, 2, true) > 0 && u16(b, 2, true) <= 256 && u32(b, 4, true) === b.length;
/** Blocks as { at, data }. Mednafen has a 16-bit length followed by two unused bytes, RACE a 32-bit one. */
export function ngpBlocks(b) {
  const run = (len) => { const list = []; let o = 8; for (let i = u16(b, 2, true); i > 0; i -= 1) { if (o + 8 > b.length) return null; const n = len(b, o + 4, true); if (o + 8 + n > b.length) return null; list.push({ at: u32(b, o, true), data: b.slice(o + 8, o + 8 + n) }); o += 8 + n; } return o === b.length ? list : null; };
  return run(u32) || run(u16) || bad('The block list in this Neo Geo Pocket save is damaged.');
}
export function ngpPack(list) {
  if (!list.length) bad('This save holds no changed flash blocks.');
  const body = list.map((x) => { const h = filled(8); put32(h, 0, x.at, true); put32(h, 4, x.data.length, true); return concat(h, x.data); }); const all = concat(filled(8), ...body);
  put16(all, 0, 0x53, true); put16(all, 2, list.length, true); put32(all, 4, all.length, true); return all;
}
const split = (list, size) => list.flatMap((x) => { const r = []; for (let o = 0; o < x.data.length;) { const n = size(x.at + o, x.data.length - o); r.push({ at: x.at + o, data: x.data.slice(o, o + n) }); o += n; } return r; });
/** Mednafen cannot hold a block of 64 KB or more, because its length field is 16 bits wide. */
export const forMednafen = (b) => { const l = ngpBlocks(b); return l.some((x) => x.data.length > 0xffff) ? ngpPack(split(l, (_, left) => Math.min(left, 0x8000))) : b; };
/** RACE remembers one flash block per entry, so an entry must not cross into the next 64 KB. */
export function forRace(b) {
  const l = split(ngpBlocks(b), (at, left) => Math.min(left, 0x10000 - (at & 0xffff)));
  if (l.length > 35) bad('This save has more separate pieces than RACE can load.');
  return ngpPack(l);
}
/** Two block lists that put the same bytes in the same places, however they are cut up. */
export function sameFlash(a, b) {
  const join = (x) => { const r = []; ngpBlocks(x).sort((p, q) => p.at - q.at).forEach((n) => { const l = r.at(-1); if (l && l.at + l.data.length === n.at) l.data = concat(l.data, n.data); else r.push({ ...n }); }); return r; };
  const [x, y] = [join(a), join(b)]; return x.length === y.length && x.every((n, i) => n.at === y[i].at && same(n.data, y[i].data));
}
const place = (at) => (at >= 0x200000 && at < 0x400000 ? at - 0x200000 : at >= 0x800000 && at < 0xa00000 ? at - 0x800000 + CHIP : bad('This save writes outside the cartridge’s flash memory.'));
const chip = (rom) => { const size = SIZES.find((s) => s >= rom.length); return size ? resize(rom, size, 0xff) : bad('This ROM is too large for a Neo Geo Pocket game.'); };
export const isNgpChip = (b) => SIZES.includes(b.length) && /^(COPYRIGHT| LICENSED) BY SNK/.test(String.fromCharCode(...b.slice(0, 16)));
export function ngpToChip(b, rom) { const out = chip(rom); ngpBlocks(b).forEach((x) => { const at = place(x.at); if (at + x.data.length > out.length) bad('This save does not fit this ROM. Use the ROM of the same game.'); out.set(x.data, at); }); return out; }
export function ngpFromChip(b, rom) {
  let base = chip(rom); if (base.length !== b.length) { if (base.length > b.length) bad('This ROM does not belong to this save.'); base = resize(base, b.length, 0xff); }
  if (b.slice(0, 0x40).some((v, i) => v !== base[i])) bad('This ROM does not belong to this save.');
  const list = []; const last = Math.ceil(b.length / CHIP) - 1;
  for (let o = 0; o < b.length;) {
    // The last 64 KB of each chip is made of smaller blocks: 32, 8, 8 and 16 KB.
    const c = Math.floor(o / CHIP); const top = c < last ? CHIP * (c + 1) : b.length; const left = top - o; const n = left > 0x10000 ? 0x8000 : left > 0x8000 ? 0x8000 : left > 0x6000 ? 0x2000 : left > 0x4000 ? 0x2000 : 0x4000;
    const d = b.slice(o, o + n); if (d.some((v, i) => v !== base[o + i])) list.push({ at: c ? 0x800000 + (o - CHIP) : 0x200000 + o, data: d }); o += n;
  }
  return list.length ? ngpPack(list) : bad('This file is the same as the ROM, so it holds no save.');
}
