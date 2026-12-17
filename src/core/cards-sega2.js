// Sega CD save lists and the Saroo flash cart's Saturn memory files.
import { SaveError, ascii, concat, filled, hasAt, put16, put32, text, u16, u32 } from './bytes.js';
import { scdBlank, scdInfo, saturnEntry } from './cards-sega.js';
import { crc16 } from './codecs.js';

// ---------- Sega CD: protected blocks hold 32 bytes in 64, with two layers of error correction ----------
// Layout facts from superctr/buram. Each code word is 6 data symbols + 2 parity symbols chosen so that
// the sum of all symbols, and the sum of symbol i times a^(7-i), are both zero.
function field(bits, poly) {
  const n = (1 << bits) - 1; const exp = []; const log = [];
  for (let i = 0, v = 1; i < n; i += 1) { exp[i] = v; log[v] = i; v <<= 1; if (v > n) v ^= poly; }
  const mul = (a, k) => (a ? exp[(log[a] + k + n) % n] : 0); // a times x^k
  return { exp, log, mul, n };
}
const F8 = field(8, 0x11d); const F6 = field(6, 0x43);
const sums = (w, f) => [w.reduce((a, v) => a ^ v, 0), w.reduce((a, v, i) => a ^ f.mul(v, 7 - i), 0)];
function protect(w, f) { w[6] = 0; w[7] = 0; const [a, b] = sums(w, f); w[6] = f.mul(a ^ b, -f.log[3]); w[7] = a ^ w[6]; return w; }
function correct(w, f) {
  const [a, b] = sums(w, f); if (!a && !b) return w;
  const i = a && b ? 7 - ((f.log[b] - f.log[a] + f.n) % f.n) : -1;
  if (i >= 0) w[i] ^= a;
  return w;
}
const LAST = [0x2d, 0x2e, 0x2f, 0x08, 0x11, 0x1a, 0x23, 0x2c];
const spots = (s) => [0, 9, 18, 27, 36].map((v) => v + s).concat(LAST[s], 0x30 + s, 0x38 + s);
const pass6 = (b, fn) => { for (let s = 0; s < 8; s += 1) { const at = spots(s); fn(at.map((o) => b[o] >> 2), F6).forEach((v, i) => { b[at[i]] = (b[at[i]] & 3) | (v << 2); }); } };
const turn = (w) => w.map((_, j) => w.reduce((a, v, i) => a | (((v >> (7 - j)) & 1) << (7 - i)), 0));
const pass8 = (b, fn) => { for (let s = 0; s < 8; s += 1) turn(fn(turn([0, 1, 2, 3, 4, 5, 6, 7].map((i) => b[s + i * 8])), F8)).forEach((v, i) => { b[s + i * 8] = v; }); };
const unpack = (b) => { const o = []; for (let i = 0; i < 48; i += 4) { const v = ((b[i] >> 2) << 18) | ((b[i + 1] >> 2) << 12) | ((b[i + 2] >> 2) << 6) | (b[i + 3] >> 2); o.push(v >> 16, (v >> 8) & 255, v & 255); } return Uint8Array.from(o); };
function decode(card, at) {
  const good = (d) => { const c = crc16(d.slice(2, 34)); return c === u16(d, 0) || c === (u16(d, 34) ^ 0xffff); };
  let d = unpack(card.slice(at, at + 64));
  if (!good(d)) { const b = card.slice(at, at + 64); pass8(b, correct); pass6(b, correct); d = unpack(b); if (!good(d)) return null; }
  return d.slice(2, 34);
}
function encode(data) {
  const d = filled(36); const c = crc16(data); put16(d, 0, c); d.set(data, 2); put16(d, 34, c ^ 0xffff);
  const b = filled(64);
  for (let i = 0, o = 0; i < 36; i += 3, o += 4) { const v = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2]; [18, 12, 6, 0].forEach((s, k) => { b[o + k] = ((v >> s) & 63) << 2; }); }
  pass6(b, protect); pass8(b, protect);
  return b;
}
export function scdList(card) {
  const list = []; const { files } = scdInfo(card);
  for (let i = 0; i < files; i += 1) {
    const at = card.length - 64 - 64 * (1 + (i >> 1)); const block = decode(card, at); if (!block) throw new SaveError('The directory of this Sega CD memory is damaged beyond repair.');
    const e = block.slice(i % 2 ? 0 : 16, i % 2 ? 16 : 32); const name = text(e, 0, 11).replace(/_+$/, ''); const start = u16(e, 12); const n = u16(e, 14);
    if ((start + n) * 64 > card.length) throw new SaveError(`The Sega CD save "${name}" is damaged.`);
    // A save with a block that cannot be repaired stays listed, and is copied as it is when the memory is rebuilt.
    const raw = card.slice(start * 64, (start + n) * 64); let hurt = 0;
    const data = e[11] ? concat(...Array.from({ length: n }, (_, k) => decode(card, (start + k) * 64) || (() => { hurt += 1; return filled(32); })())) : raw;
    list.push({ name, title: `${name.replace(/_/g, ' ')}${hurt ? ' (damaged)' : ''}`, size: `${n} block${n === 1 ? '' : 's'}`, head: e, data, raw: hurt ? raw : null });
  }
  return list;
}
export function scdBuild(entries, base, size = base.length) {
  const out = scdBlank(size); if (base) out.set(base.slice(-64, -48), size - 64);
  const blocks = entries.reduce((n, e) => n + u16(e.head, 14), 0); const free = size / 64 - 2 - blocks - Math.ceil(entries.length / 2) - (entries.length % 2 ? 0 : 1);
  if (free < 0) throw new SaveError('These saves do not all fit in this Sega CD memory.');
  let at = 1; const dirs = [];
  entries.forEach((e) => {
    const h = e.head.slice(); put16(h, 12, at); dirs.push(h);
    if (e.raw) { out.set(e.raw, at * 64); at += u16(h, 14); return; }
    for (let k = 0; k < u16(h, 14); k += 1) { out.set(h[11] ? encode(e.data.slice(k * 32, k * 32 + 32)) : e.data.slice(k * 64, k * 64 + 64), at * 64); at += 1; }
  });
  for (let i = 0; i < dirs.length; i += 2) out.set(encode(concat(dirs[i + 1] || filled(16), dirs[i])), size - 128 - i * 32);
  [0, 2, 4, 6].forEach((i) => { put16(out, size - 48 + i, free); put16(out, size - 40 + i, entries.length); });
  return out;
}

// ---------- Saroo: cartridge memory (SS_MEMS.BIN) and per-game internal memory (SS_SAVE.BIN) ----------
export const SAROO_SIZE = 8388608;
export const isSarooCart = (b) => b.length === SAROO_SIZE && hasAt(b, 0, 'SaroMems');
export const isSarooSave = (b) => hasAt(b, 0, 'Saroo Save File\0') && b.length >= 65536 && b.length % 65536 === 0;
const headOf = (b, o) => { const h = filled(30); h.set(b.slice(o, o + 11)); h[11] = b[o + 0x1b]; h.set(b.slice(o + 0x10, o + 0x1a), 12); h.set(b.slice(o + 0x1c, o + 0x20), 22); h.set(b.slice(o + 12, o + 16), 26); return h; };
const ruined = () => { throw new SaveError('This Saroo file is damaged.'); };
export function sarooCartList(b) {
  if (!isSarooCart(b)) throw new SaveError('This is not a Saroo SS_MEMS.BIN file.');
  const list = [];
  for (let i = 0; i < 448; i += 1) {
    const d = 1024 + i * 16; const at = u16(b, d + 14) * 1024; if (!b[d] || !at) continue;
    const head = headOf(b, at); const size = u32(head, 26); const chunks = [];
    if (size <= 0x3c0) chunks.push(b.slice(at + 0x40, at + 0x400));
    else for (let o = at + 0x40; o < at + 1024 && u16(b, o); o += 2) { const p = u16(b, o) * 1024; if (p >= b.length) ruined(); chunks.push(b.slice(p, p + 1024)); }
    const data = concat(...chunks).slice(0, size); if (data.length !== size) ruined();
    list.push(saturnEntry(head, data));
  }
  return list;
}
export function sarooCartBuild(entries) {
  const b = filled(SAROO_SIZE); b.set(ascii('SaroMems')); put32(b, 8, SAROO_SIZE);
  if (entries.length > 448) throw new SaveError('A Saroo memory file holds at most 448 saves.');
  let at = 8;
  entries.forEach((e, i) => {
    const n = e.data.length > 0x3c0 ? Math.ceil(e.data.length / 1024) : 0; if (n > 479) throw new SaveError(`"${e.name}" is too big for a Saroo memory file.`);
    if (at + n + 1 > 8064) throw new SaveError('These saves do not all fit in a Saroo memory file.');
    const o = at * 1024; b.set(e.head.slice(0, 11), 1024 + i * 16); put16(b, 1024 + i * 16 + 14, at);
    b.set(e.head.slice(0, 11), o); put32(b, o + 12, e.data.length); b.set(e.head.slice(12, 22), o + 0x10); b[o + 0x1b] = e.head[11]; b.set(e.head.slice(22, 26), o + 0x1c);
    if (!n) b.set(e.data, o + 0x40); else for (let k = 0; k < n; k += 1) { put16(b, o + 0x40 + k * 2, at + 1 + k); b.set(e.data.slice(k * 1024, k * 1024 + 1024), (at + 1 + k) * 1024); }
    at += n + 1;
  });
  for (let i = 0; i < at; i += 1) b[0x10 + (i >> 3)] |= 1 << (i & 7);
  put16(b, 12, 8064 - at);
  return b;
}
/** Every save of every game, with the game's product code as the title when there is no comment. */
export function sarooSaveList(b) {
  if (!isSarooSave(b)) throw new SaveError('This is not a Saroo SS_SAVE.BIN file.');
  const list = [];
  for (let s = 65536; s < b.length; s += 65536) {
    if (!hasAt(b, s, 'SaroSave')) continue;
    const unit = u16(b, s + 12); const slot = b.slice(s, s + 65536); const game = text(slot, 0x20, 16).trim(); const seen = new Set();
    for (let n = u16(slot, 0x3e); n; n = u16(slot, n * unit + 0x3e)) {
      const o = n * unit; if (seen.has(n) || o + unit > 65536) ruined(); seen.add(n);
      const head = headOf(slot, o); const size = u32(head, 26); const chunks = [];
      for (let i = 0; i < 512; i += 1) if (slot[o + 0x40 + (i >> 3)] & (1 << (i & 7))) chunks.push(slot.slice(i * unit, i * unit + unit));
      const data = concat(...chunks).slice(0, size); if (data.length !== size) ruined();
      const e = saturnEntry(head, data); list.push({ ...e, game });
    }
  }
  return list;
}
