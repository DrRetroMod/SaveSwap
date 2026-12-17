// Byte-level tools behind the Edit tab. No screen code here, so they can be tested.
import { SaveError, crc32, hex, sha1 } from './bytes.js';
import { crc16 } from './codecs.js';

const NUM = { u8: [1], u16le: [2, true], u16be: [2, false], u32le: [4, true], u32be: [4, false], f32le: [4, true], f32be: [4, false] };
export const KINDS = [['text', 'Text'], ['hex', 'Hex bytes'], ['u8', 'Number, 8-bit'], ['u16le', 'Number, 16-bit little-endian'], ['u16be', 'Number, 16-bit big-endian'], ['u32le', 'Number, 32-bit little-endian'], ['u32be', 'Number, 32-bit big-endian'], ['f32le', 'Decimal, 32-bit little-endian'], ['f32be', 'Decimal, 32-bit big-endian']];
/** What the person typed, as the bytes it stands for. */
export function toBytes(value, kind) {
  const v = String(value).trim(); if (!v) throw new SaveError('Type a value first.');
  if (kind === 'text') return Uint8Array.from(v, (c) => { const n = c.codePointAt(0); if (n > 255) throw new SaveError('Only Latin letters, digits and signs can be written as text. Use hex bytes for anything else.'); return n; });
  if (kind === 'hex') { const h = v.replace(/0x|[\s,:]/gi, ''); if (!h || h.length % 2 || /[^0-9a-f]/i.test(h)) throw new SaveError('Hex bytes are pairs of 0–9 and A–F, such as 5A 45.'); return Uint8Array.from(h.match(/../g), (x) => parseInt(x, 16)); }
  const [size, le] = NUM[kind]; const n = Number(v); const out = new Uint8Array(size); const d = new DataView(out.buffer);
  if (Number.isNaN(n)) throw new SaveError(`“${v}” is not a number.`);
  if (kind[0] === 'f') { d.setFloat32(0, n, le); return out; }
  const max = 2 ** (size * 8); if (!Number.isInteger(n) || n >= max || n < -max / 2) throw new SaveError(`${v} does not fit in ${size * 8} bits. The largest value is ${(max - 1).toLocaleString('en-US')}.`);
  if (size === 1) d.setUint8(0, n & 255); else if (size === 2) d.setUint16(0, n & 65535, le); else d.setUint32(0, n >>> 0, le);
  return out;
}
/** Every place `want` appears, up to `limit`. Letters match in either case when `loose`. */
export function findAll(b, want, loose = false, limit = 500) {
  const low = (v) => (v > 64 && v < 91 ? v | 32 : v); const w = loose ? want.map(low) : want; const at = [];
  for (let i = 0; i + w.length <= b.length && at.length < limit; i += 1) { let k = 0; while (k < w.length && (loose ? low(b[i + k]) : b[i + k]) === w[k]) k += 1; if (k === w.length) at.push(i); }
  return at;
}
/** Runs of bytes that differ, joining runs less than 4 bytes apart. */
export function diff(a, b) {
  const n = Math.min(a.length, b.length); const runs = []; let total = 0;
  for (let i = 0; i < n; i += 1) if (a[i] !== b[i]) { total += 1; const last = runs[runs.length - 1]; if (last && i - last[1] < 4) last[1] = i; else runs.push([i, i]); }
  return { runs, total };
}
const pairs = (b) => (hex(b).match(/../g) || []).join(' ').toUpperCase();
/** A patch is plain text, one change per line: `offset: bytes`, both in hex. */
export const patchText = (from, to) => diff(from, to).runs.map(([a, z]) => `${a.toString(16).toUpperCase().padStart(6, '0')}: ${pairs(to.slice(a, z + 1))}`).join('\n');
export function patchApply(b, textValue) {
  const out = b.slice(); let count = 0;
  textValue.split('\n').forEach((raw, i) => {
    const line = raw.replace(/(\/\/|#|;).*$/, '').trim(); if (!line) return;
    const m = line.match(/^(?:0x)?([0-9a-f]+)\s*[:=\s]\s*((?:[0-9a-f]{2}\s*)+)$/i);
    if (!m) throw new SaveError(`Line ${i + 1} is not “offset: bytes” in hex, such as 0001A0: FF 07.`);
    const at = parseInt(m[1], 16); const v = toBytes(m[2], 'hex'); if (at + v.length > out.length) throw new SaveError(`Line ${i + 1} is past the end of this save.`);
    out.set(v, at); count += 1;
  });
  if (!count) throw new SaveError('This patch has no changes in it.');
  return out;
}
export const xor = (b, a, z, key) => b.map((v, i) => (i >= a && i <= z ? v ^ key[(i - a) % key.length] : v));
export function sums(b) {
  let s = 0; let x = 0; let w = 0; b.forEach((v, i) => { s = (s + v) >>> 0; x ^= v; if (i % 2 && i) w = (w + (b[i - 1] | (v << 8))) & 0xffff; });
  const h = (n, d) => (n >>> 0).toString(16).toUpperCase().padStart(d, '0');
  return [['Sum of bytes', `${h(s, 8)} (8-bit ${h(s & 255, 2)}, 16-bit ${h(s & 65535, 4)})`], ['Sum of 16-bit words, little-endian', h(w, 4)], ['XOR of bytes', h(x, 2)], ['CRC-16 (XMODEM)', h(crc16(b), 4)], ['CRC-32', h(crc32(b), 8)], ['SHA-1', hex(sha1(b))]];
}
