import { SaveError, ascii, concat, filled, hasAt, put16, put32, swapBytes, text, u16, u32 } from './bytes.js';

// ---------- Dreamcast VMU: 256 blocks of 512 bytes; root 255, FAT 254, directory 253..241, saves 0..199 ----------
export const VMU_SIZE = 131072;
const vmuRoot = (b) => b.length === VMU_SIZE && b.slice(0x1fe00, 0x1fe10).every((v) => v === 0x55);
/** Nexus .dcm: the same image with every four bytes reversed. The root block’s pointer to the file table (254) shows the order. */
export const isDcm = (b) => vmuRoot(b) && u16(b, 0x1fe46, true) !== 254 && u16(b, 0x1fe44) === 254;
export const isVmu = (b) => vmuRoot(b) && !isDcm(b);
const vmuEntry = (entry, data) => {
  const hdr = u16(entry, 0x1a, true) * 512;
  const n = data.length / 512;
  return { name: text(entry, 4, 12, 'shift-jis').trim(), title: text(data, hdr + 16, 32, 'shift-jis').normalize('NFKC').replace(/[\x00-\x1f]/g, '').trim(), size: `${n} block${n > 1 ? 's' : ''}`, entry, data };
};
export function vmuList(b) {
  const fat = (n) => u16(b, 0x1fc00 + n * 2, true);
  const list = [];
  for (let i = 0; i < 208; i += 1) {
    const o = (253 - (i >> 4)) * 512 + (i & 15) * 32;
    const e = b.slice(o, o + 32);
    if (e[0] !== 0x33 && e[0] !== 0xcc) continue;
    const blocks = [];
    for (let n = u16(e, 2, true); n !== 0xfffa; n = fat(n)) {
      if (n > 240 || blocks.includes(n)) throw new SaveError(`The VMU file table is damaged for save "${text(e, 4, 12)}".`);
      blocks.push(n);
    }
    list.push(vmuEntry(e, concat(...blocks.map((n) => b.slice(n * 512, n * 512 + 512)))));
  }
  return list;
}
const bcd = (n) => ((Math.floor(n / 10) % 10) << 4) | (n % 10);
export function vmuBuild(entries, base) {
  const out = filled(VMU_SIZE);
  if (base) out.set(base.slice(0x1fe00), 0x1fe00);
  else {
    const r = filled(512); r.fill(0x55, 0, 16);
    const d = new Date(); const y = d.getFullYear();
    r.set([bcd(Math.floor(y / 100)), bcd(y % 100), bcd(d.getMonth() + 1), bcd(d.getDate()), bcd(d.getHours()), bcd(d.getMinutes()), bcd(d.getSeconds()), d.getDay()], 0x30);
    [[0x40, 255], [0x44, 255], [0x46, 254], [0x48, 1], [0x4a, 253], [0x4c, 13], [0x50, 200], [0x52, 41], [0x56, 128]].forEach(([o, v]) => put16(r, o, v, true));
    out.set(r, 0x1fe00);
  }
  const fat = (n, v) => put16(out, 0x1fc00 + n * 2, v, true);
  for (let n = 0; n < 200; n += 1) fat(n, 0xfffc);
  fat(255, 0xfffa); fat(254, 0xfffa); fat(241, 0xfffa);
  for (let n = 253; n > 241; n -= 1) fat(n, n - 1);
  const games = entries.filter((e) => e.entry[0] === 0xcc);
  if (games.length > 1) throw new SaveError('A VMU holds only one minigame.');
  const used = entries.reduce((n, e) => n + e.data.length / 512, 0);
  if (used > 200) throw new SaveError(`These saves need ${used} blocks, but a VMU holds 200.`);
  let top = 199;
  entries.forEach((e, i) => {
    const n = e.data.length / 512; const game = e.entry[0] === 0xcc;
    const blocks = Array.from({ length: n }, (_, k) => (game ? k : top - k));
    if (!game) top -= n;
    blocks.forEach((blk, k) => { out.set(e.data.slice(k * 512, k * 512 + 512), blk * 512); fat(blk, k === n - 1 ? 0xfffa : blocks[k + 1]); });
    const d = e.entry.slice(); put16(d, 2, blocks[0], true); put16(d, 0x18, n, true);
    out.set(d, (253 - (i >> 4)) * 512 + (i & 15) * 32);
  });
  return out;
}
export const isDci = (b) => (b[0] === 0x33 || b[0] === 0xcc) && u16(b, 0x18, true) > 0 && b.length >= 32 + u16(b, 0x18, true) * 512 && b.length < 32 + (u16(b, 0x18, true) + 1) * 512;
export function dciRead(b) {
  if (!isDci(b)) throw new SaveError('This is not a Dreamcast .dci save.');
  return vmuEntry(b.slice(0, 32), swapBytes(b.slice(32, 32 + u16(b, 0x18, true) * 512), 4));
}
export const dciWrite = (e) => concat(e.entry, swapBytes(e.data, 4));
export function vmiWrite(e, resource) {
  const b = filled(108);
  const res = resource.toUpperCase().replace(/[^A-Z0-9_]/g, '').slice(0, 8).padEnd(8, '_');
  for (let i = 0; i < 4; i += 1) b[i] = res.charCodeAt(i) & 'SEGA'.charCodeAt(i);
  b.set(ascii((e.title || e.name).replace(/[^\x20-\x7e]/g, '').slice(0, 32)), 4);
  const t = e.entry.slice(0x10, 0x18).map((v) => (v >> 4) * 10 + (v & 15));
  put16(b, 0x44, t[0] * 100 + t[1], true); b.set(t.slice(2), 0x46);
  put16(b, 0x4e, 1, true);
  b.set(ascii(res), 0x50); b.set(e.entry.slice(4, 16), 0x58);
  put16(b, 0x64, (e.entry[0] === 0xcc ? 2 : 0) | (e.entry[1] === 0xff ? 1 : 0), true);
  put32(b, 0x68, e.data.length, true);
  return { vmi: b, resource: res };
}

// ---------- Saturn backup RAM: no directory; a save starts at any block beginning 0x80000000 ----------
export const isSaturn = (b) => hasAt(b, 0, 'BackUpRam FormatBackUpRam Format');
export const SAT_INTERNAL = 32768;
export const SAT_CART = 524288;
export function saturnBlank(size) {
  const block = size === SAT_CART ? 512 : 64;
  const b = filled(size);
  for (let i = 0; i < block; i += 16) b.set(ascii('BackUpRam Format'), i);
  return b;
}
const satBlock = (b) => (b.length === SAT_CART ? 512 : 64);
/** `head` is the 30 bytes the BIOS stores per save: name(11) language(1) comment(10) date(4) size(4). */
export function saturnEntry(head, data) {
  return { name: text(head, 0, 11), title: text(head, 12, 10, 'shift-jis').normalize('NFKC').trim(), size: `${data.length.toLocaleString('en-US')} bytes`, head, data };
}
export function saturnList(b) {
  const block = satBlock(b);
  const list = [];
  for (let o = block * 2; o < b.length; o += block) {
    if (u32(b, o) !== 0x80000000) continue;
    const head = b.slice(o + 4, o + 34); const size = u32(head, 26);
    const broken = () => { throw new SaveError(`The Saturn save "${text(head, 0, 11)}" is damaged.`); };
    // The block list starts right after the header and may itself spill into the blocks it names.
    const chunks = [b.slice(o + 34, o + block)]; let have = chunks[0].length; let count = 0;
    const byte = (i) => { let k = i; for (const c of chunks) { if (k < c.length) return c[k]; k -= c.length; } return broken(); };
    for (;;) {
      const n = (byte(count * 2) << 8) | byte(count * 2 + 1); count += 1;
      if (!n) break;
      if (n < 2 || (n + 1) * block > b.length || count > b.length / block) broken();
      chunks.push(b.slice(n * block + 4, (n + 1) * block)); have += block - 4;
    }
    if (have - count * 2 < size) broken();
    list.push(saturnEntry(head, concat(...chunks).slice(count * 2, count * 2 + size)));
  }
  return list;
}
export function saturnBuild(entries, base, size = base.length) {
  const out = saturnBlank(size); const block = satBlock(out);
  let at = 2;
  for (const e of entries) {
    let n = 0;
    while (block - 34 + n * (block - 4) < 2 * (n + 1) + e.data.length) n += 1;
    if ((at + n + 1) * block > size) throw new SaveError(`These saves do not all fit in ${size / 1024} KB of Saturn memory. Delete some under Saves, or export them one by one as .BUP.`);
    const list = filled(2 * (n + 1));
    for (let k = 0; k < n; k += 1) put16(list, k * 2, at + 1 + k);
    const body = concat(list, e.data);
    put32(out, at * block, 0x80000000); out.set(e.head, at * block + 4); put32(out, at * block + 30, e.data.length);
    out.set(body.slice(0, block - 34), at * block + 34);
    for (let k = 0, p = block - 34; k < n; k += 1, p += block - 4) out.set(body.slice(p, p + block - 4), (at + 1 + k) * block + 4);
    at += n + 1;
  }
  return out;
}
/** Emulators differ in how much internal memory they offer; keep the bytes as they are when they fit. */
export function saturnFit(b, size) {
  if (b.length === size) return b;
  if (b.length < size) { const out = filled(size); out.set(b); return out; }
  return b.slice(size).every((v) => v === 0) ? b.slice(0, size) : saturnBuild(saturnList(b), null, size);
}
export const isBup = (b) => hasAt(b, 0, 'Vmem') && b.length > 64;
export function bupRead(b) {
  if (!isBup(b) || u32(b, 0x2c) !== b.length - 64) throw new SaveError('This is not a complete Saturn .BUP save.');
  const head = filled(30);
  head.set(b.slice(0x10, 0x1b)); head[11] = b[0x27]; head.set(b.slice(0x1c, 0x26), 12);
  put32(head, 22, u32(b, 0x28) || u32(b, 0x34)); put32(head, 26, b.length - 64);
  return saturnEntry(head, b.slice(64));
}
export function bupWrite(e) {
  const h = filled(64);
  h.set(ascii('Vmem')); h.set(e.head.slice(0, 11), 0x10); h.set(e.head.slice(12, 22), 0x1c); h[0x27] = e.head[11];
  h.set(e.head.slice(22, 26), 0x28); put32(h, 0x2c, e.data.length); h.set(e.head.slice(22, 26), 0x34);
  return concat(h, e.data);
}

// ---------- Sega CD backup RAM: 64-byte blocks, format footer at the very end ----------
const BRAM_TAIL = 'SEGA_CD_ROM\0\x01\0\0\0RAM_CARTRIDGE___';
export const SCD_SIZES = [8192, 16384, 32768, 65536, 131072, 262144, 524288];
// A cartridge image can hold an old 8 KB footer in the middle, so the one at the very end wins.
export const scdSize = (b) => (SCD_SIZES.includes(b.length) && hasAt(b, b.length - 32, BRAM_TAIL) ? b.length : SCD_SIZES.find((s) => hasAt(b, s - 32, BRAM_TAIL)) || 0);
const repeated = (b, o) => [0, 2, 4, 6].map((i) => u16(b, o + i)).sort((x, y) => x - y)[1];
const put4x = (b, o, v) => [0, 2, 4, 6].forEach((i) => put16(b, o + i, v));
export function scdInfo(b) { return { files: repeated(b, b.length - 40), free: repeated(b, b.length - 48) }; }
export function scdBlank(size) {
  const b = filled(size);
  b.set(ascii('___________\0\0\0\0@'), size - 64); put4x(b, size - 48, size / 64 - 3); b.set(ascii(BRAM_TAIL), size - 32);
  return b;
}
export function scdResize(b, size) {
  if (b.length === size) return b.slice();
  const { files, free } = scdInfo(b);
  const foot = Math.ceil(files / 2) * 64 + 64;
  const body = b.slice(0, b.length - foot);
  const footer = b.slice(b.length - foot);
  const newFree = free + (size - b.length) / 64;
  if (newFree < 0 || (size < b.length && body.slice(size - foot).some((v) => v !== 0 && v !== 0xff))) {
    throw new SaveError('The saves on this backup RAM do not fit in the chosen size.');
  }
  put4x(footer, footer.length - 48, newFree);
  const out = filled(size);
  out.set(body.slice(0, size - foot)); out.set(footer, size - foot);
  return out;
}
