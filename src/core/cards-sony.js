import { SaveError, aesBlock, ascii, concat, filled, hasAt, put16, put32, sha1, text, u16 } from './bytes.js';

// ---------- PlayStation memory card: 16 blocks of 8 KB; block 0 holds 128-byte directory frames ----------
export const PS1_SIZE = 131072;
const PS1_BLOCK = 8192;
const frameSum = (f) => { f[127] = f.slice(0, 127).reduce((a, v) => a ^ v, 0); return f; };

export const isPs1Card = (b) => b.length === PS1_SIZE && hasAt(b, 0, 'MC');

function ps1Title(data) {
  if (!hasAt(data, 0, 'SC')) return '';
  return text(data, 4, 64, 'shift-jis').normalize('NFKC').replace(/\s+/g, ' ').trim();
}

export function ps1List(card) {
  const list = [];
  for (let i = 0; i < 15; i += 1) {
    const frame = (n) => card.slice(128 * (n + 1), 128 * (n + 2));
    let f = frame(i);
    if (f[0] !== 0x51) continue;
    const name = text(f, 10, 20);
    const blocks = [i];
    let next = u16(f, 8, true);
    while (next !== 0xffff) {
      if (next > 14 || blocks.includes(next)) throw new SaveError(`The memory card directory is damaged (save "${name}" has a broken block chain).`);
      blocks.push(next);
      f = frame(next);
      next = u16(f, 8, true);
    }
    const data = concat(...blocks.map((n) => card.slice(PS1_BLOCK * (n + 1), PS1_BLOCK * (n + 2))));
    list.push({ name, title: ps1Title(data), size: `${blocks.length} block${blocks.length > 1 ? 's' : ''}`, data });
  }
  return list;
}

/** Names of deleted saves whose directory entry is still there. They are only reported, never restored. */
export const ps1Deleted = (card) => Array.from({ length: 15 }, (_, i) => card.slice(128 * (i + 1), 128 * (i + 2))).filter((f) => f[0] === 0xa1 && f[10]).map((f) => text(f, 10, 20));
export function ps1Build(entries) {
  const used = entries.reduce((n, e) => n + e.data.length / PS1_BLOCK, 0);
  if (used > 15) throw new SaveError(`These saves need ${used} blocks, but a PlayStation card holds 15.`);
  const head = filled(PS1_BLOCK);
  const mc = filled(128); mc[0] = 0x4d; mc[1] = 0x43;
  head.set(frameSum(mc));
  for (let i = 1; i < 16; i += 1) { const f = filled(128); f[0] = 0xa0; put16(f, 8, 0xffff, true); head.set(frameSum(f), 128 * i); }
  for (let i = 16; i < 36; i += 1) { const f = filled(128); f.fill(0xff, 0, 4); put16(f, 8, 0xffff, true); head.set(f, 128 * i); }
  head.set(frameSum(mc.slice()), 128 * 63);
  let at = 0;
  for (const e of entries) {
    const n = e.data.length / PS1_BLOCK;
    for (let k = 0; k < n; k += 1) {
      const f = filled(128);
      f[0] = k === 0 ? 0x51 : k === n - 1 ? 0x53 : 0x52;
      if (k === 0) { put32(f, 4, e.data.length, true); f.set(ascii(e.name).slice(0, 20), 10); }
      put16(f, 8, k === n - 1 ? 0xffff : at + k + 1, true);
      head.set(frameSum(f), 128 * (at + k + 1));
    }
    at += n;
  }
  return concat(head, ...entries.map((e) => e.data), filled((15 - at) * PS1_BLOCK));
}

// DexDrive .gme: 3904-byte header, then the card.
export function ps1ToGme(card) {
  const h = filled(3904);
  h.set(ascii('123-456-STD'));
  h[18] = 1; h[20] = 1; h[21] = 0x4d;
  for (let i = 0; i < 15; i += 1) { h[22 + i] = card[128 * (i + 1)]; h[38 + i] = card[128 * (i + 1) + 8]; }
  return concat(h, card);
}

// PSP .vmp / PS3 .psv signature. Algorithm documented by dots_tb's vita-mcr2vmp (psdevwiki: PS1 Savedata).
const SONY_KEY = Uint8Array.of(0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00);
const SONY_IV = Uint8Array.of(0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00);
const SONY_SEED = Uint8Array.from({ length: 20 }, (_, i) => (i < 16 ? i : 0x10 + (i - 16)));
export function sonySign(file, seedAt, sigAt) {
  const seed = file.slice(seedAt, seedAt + 20);
  const salt = filled(64);
  salt.set(aesBlock(seed, SONY_KEY, true).map((v, i) => v ^ SONY_IV[i]), 0);
  const tail = filled(16, 0xff); tail.set(seed.slice(16));
  salt.set(aesBlock(seed, SONY_KEY, false).map((v, i) => v ^ tail[i]), 16);
  salt.fill(0, 20);
  const clean = file.slice(); clean.fill(0, sigAt, sigAt + 20);
  const inner = sha1(concat(salt.map((v) => v ^ 0x36), clean));
  return sha1(concat(salt.map((v) => v ^ 0x5c), inner));
}
export function ps1ToVmp(card) {
  const h = filled(128);
  h.set([0, 0x50, 0x4d, 0x56, 0x80]); h.set(SONY_SEED, 12);
  const out = concat(h, card);
  out.set(sonySign(out, 12, 0x20), 0x20);
  return out;
}
export function ps1ToPsv(e) {
  const h = filled(0x84);
  h.set([0, 0x56, 0x53, 0x50]); h.set(SONY_SEED, 8);
  put32(h, 0x38, 0x14, true); put32(h, 0x3c, 1, true); put32(h, 0x40, e.data.length, true);
  put32(h, 0x44, 0x84, true); put32(h, 0x48, 0x200, true); put32(h, 0x5c, 0x2000, true); put32(h, 0x60, 0x9003, true);
  h.set(ascii(e.name).slice(0, 20), 0x64);
  const out = concat(h, e.data);
  out.set(sonySign(out, 8, 0x1c), 0x1c);
  return out;
}
export const psvName = (name) => name.slice(0, 12) + Array.from(ascii(name.slice(12)), (v) => v.toString(16).toUpperCase().padStart(2, '0')).join('');
export const ps1ToMcs = (e) => concat(ps1Build([e]).slice(128, 256), e.data);

// ---------- PlayStation 2: 512-byte pages, optionally followed by 16 spare bytes (4 x 3-byte ECC + 4) ----------
const PS2_MASKS = [0x07, 0x16, 0x25, 0x34, 0x43, 0x52, 0x61, 0x70];
export function ps2Ecc(b, o) {
  let col = 0x77; let l0 = 0x7f; let l1 = 0x7f;
  for (let i = 0; i < 128; i += 1) {
    const v = b[o + i]; let parity = 0;
    for (let k = 0; k < 8; k += 1) if (v & (1 << k)) { col ^= PS2_MASKS[k]; parity ^= 1; }
    if (parity) { l0 ^= ~i; l1 ^= i; }
  }
  return [col & 0xff, l0 & 0x7f, l1 & 0xff];
}
export function ps2AddEcc(b) {
  const pages = b.length / 512;
  const out = filled(pages * 528, 0xff);
  for (let p = 0; p < pages; p += 1) {
    out.set(b.subarray(p * 512, p * 512 + 512), p * 528);
    for (let j = 0; j < 4; j += 1) out.set(ps2Ecc(b, p * 512 + j * 128), p * 528 + 512 + j * 3);
  }
  return out;
}
export function ps2StripEcc(b) {
  const pages = b.length / 528;
  const out = new Uint8Array(pages * 512);
  for (let p = 0; p < pages; p += 1) out.set(b.subarray(p * 528, p * 528 + 512), p * 512);
  return out;
}
export const isPs2Card = (b) => hasAt(b, 0, 'Sony PS2 Memory Card Format');
/** Recompute the directory checksums after a hand edit. */
export function repairPs1(card) {
  const out = card.slice();
  for (let i = 0; i < 16; i += 1) out.set(frameSum(out.slice(i * 128, i * 128 + 128)), i * 128);
  return out;
}
