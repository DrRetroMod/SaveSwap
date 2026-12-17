// Low-level byte helpers. Everything works on Uint8Array and never mutates its input.

export class SaveError extends Error {}

export const u16 = (b, o, le) => (le ? b[o] | (b[o + 1] << 8) : (b[o] << 8) | b[o + 1]);
export const u32 = (b, o, le) => (le
  ? (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24))
  : ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3])) >>> 0;
export function put16(b, o, v, le) { b[le ? o : o + 1] = v & 0xff; b[le ? o + 1 : o] = (v >> 8) & 0xff; }
export function put32(b, o, v, le) { for (let i = 0; i < 4; i += 1) b[le ? o + i : o + 3 - i] = (v >>> (8 * i)) & 0xff; }

export const filled = (size, value = 0) => new Uint8Array(size).fill(value);
export function concat(...list) {
  const out = new Uint8Array(list.reduce((n, a) => n + a.length, 0));
  let o = 0;
  for (const a of list) { out.set(a, o); o += a.length; }
  return out;
}
export const ascii = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0) & 0xff);
export function text(b, o, len, encoding = 'latin1') {
  let end = o;
  while (end < o + len && end < b.length && b[end] !== 0) end += 1;
  return new TextDecoder(encoding).decode(b.slice(o, end));
}
export const hasAt = (b, o, s) => o >= 0 && o + s.length <= b.length && [...s].every((c, i) => b[o + i] === c.charCodeAt(0));
export const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
export const isPow2 = (n) => n > 0 && Number.isInteger(Math.log2(n));
export const ceilPow2 = (n) => 2 ** Math.ceil(Math.log2(Math.max(1, n)));
export const isBlank = (b) => b.every((v) => v === 0) || b.every((v) => v === 0xff);

/** Reverse the bytes inside every group of `n` bytes (2 = 16-bit, 4 = 32-bit, 8 = 64-bit). */
export function swapBytes(b, n) {
  if (b.length % n) throw new SaveError(`Size must be a multiple of ${n} bytes to swap in groups of ${n}.`);
  const out = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i += 1) out[i] = b[i - (i % n) + (n - 1 - (i % n))];
  return out;
}

/** Drop trailing 0x00 or 0xFF filler. Returns the remaining data and the filler value. */
export function trimTail(b) {
  const fill = b[b.length - 1];
  if (fill !== 0 && fill !== 0xff) return { data: b, fill: 0xff };
  let n = b.length;
  while (n > 0 && b[n - 1] === fill) n -= 1;
  return { data: b.slice(0, n), fill };
}

/** Pad or shorten. Refuses to cut off anything that is not filler. */
export function resize(b, size, fill = 0xff) {
  if (size === b.length) return b.slice();
  if (size > b.length) { const out = filled(size, fill); out.set(b); return out; }
  if (!isBlank(b.slice(size))) {
    throw new SaveError(`Cannot shorten to ${fmtSize(size)}: the part that would be removed contains save data.`);
  }
  return b.slice(0, size);
}

/** 8-bit memory on a 16-bit bus: put one data byte in each 2-byte slot. fill = 0x00, 0xFF or 'repeat'. */
export function expand(b, fill) {
  const out = new Uint8Array(b.length * 2);
  b.forEach((v, i) => { out[2 * i] = fill === 'repeat' ? v : fill; out[2 * i + 1] = v; });
  return out;
}
export const collapse = (b) => Uint8Array.from({ length: b.length >> 1 }, (_, i) => b[2 * i + 1]);
export function isExpanded(b) {
  if (b.length < 4 || b.length % 2) return false;
  let seen = false;
  for (let i = 0; i < b.length; i += 2) {
    if (b[i] !== 0 && b[i] !== 0xff && b[i] !== b[i + 1]) return false;
    if (b[i + 1] !== 0 && b[i + 1] !== 0xff) seen = true;
  }
  return seen;
}

export function fmtSize(n) {
  if (n >= 1048576 && n % 1048576 === 0) return `${n / 1048576} MB`;
  if (n >= 1024 && n % 1024 === 0) return `${n / 1024} KB`;
  return `${n.toLocaleString('en-US')} byte${n === 1 ? '' : 's'}`;
}

export function crc32(b) {
  let c = 0xffffffff;
  for (const v of b) {
    c ^= v;
    for (let k = 0; k < 8; k += 1) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}

export function sha1(msg) {
  const len = msg.length;
  const m = filled(((len + 8) >> 6) * 64 + 64);
  m.set(msg); m[len] = 0x80;
  put32(m, m.length - 8, Math.floor(len / 0x20000000)); put32(m, m.length - 4, (len << 3) >>> 0);
  const rol = (x, n) => (x << n) | (x >>> (32 - n));
  const h = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0];
  const w = new Int32Array(80);
  for (let p = 0; p < m.length; p += 64) {
    for (let i = 0; i < 80; i += 1) w[i] = i < 16 ? u32(m, p + i * 4) : rol(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1);
    let [a, b, c, d, e] = h;
    for (let i = 0; i < 80; i += 1) {
      const [f, k] = i < 20 ? [(b & c) | (~b & d), 0x5a827999] : i < 40 ? [b ^ c ^ d, 0x6ed9eba1]
        : i < 60 ? [(b & c) | (b & d) | (c & d), 0x8f1bbcdc] : [b ^ c ^ d, 0xca62c1d6];
      const t = (rol(a, 5) + f + e + k + w[i]) | 0;
      e = d; d = c; c = rol(b, 30); b = a; a = t;
    }
    [a, b, c, d, e].forEach((v, i) => { h[i] = (h[i] + v) | 0; });
  }
  const out = new Uint8Array(20);
  h.forEach((v, i) => put32(out, i * 4, v >>> 0));
  return out;
}
export const hex = (b) => Array.from(b, (v) => v.toString(16).padStart(2, '0')).join('');

async function pipe(b, stream) {
  return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(stream)).arrayBuffer());
}
/** Unpacks, but stops past `max` bytes, so a tiny file made to unpack without end cannot fill the memory. */
export async function inflate(b, kind = 'deflate', max = 512 << 20) {
  const r = new Blob([b]).stream().pipeThrough(new DecompressionStream(kind)).getReader(); const out = []; let n = 0;
  for (;;) {
    let x; try { x = await r.read(); } catch { throw new SaveError('The compressed data in this file is damaged.'); }
    if (x.done) return concat(...out);
    n += x.value.length; if (n > max) { r.cancel().catch(() => {}); throw new SaveError('This file unpacks to far more data than a save can hold, so it was not opened.'); }
    out.push(x.value);
  }
}
export const deflate = (b, kind = 'deflate') => pipe(b, new CompressionStream(kind));

// --- RetroArch's optional "SaveRAM compression" container ("#RZIPv1#") ---
export const isRzip = (b) => hasAt(b, 0, '#RZIPv') && b[7] === 0x23;
export async function unRzip(b) {
  if (b[6] !== 1) throw new SaveError('This RetroArch save uses Zstandard compression, which is not supported. Turn off SaveRAM compression in RetroArch, save again, then retry.');
  const total = u32(b, 12, true);
  const out = [];
  for (let p = 20; p < b.length;) {
    if (p + 4 > b.length) throw new SaveError('This compressed RetroArch save is cut short.');
    const n = u32(b, p, true);
    if (p + 4 + n > b.length) throw new SaveError('This compressed RetroArch save is cut short.');
    out.push(await inflate(b.slice(p + 4, p + 4 + n)));
    p += 4 + n;
  }
  const data = concat(...out);
  if (data.length !== total) throw new SaveError('This compressed RetroArch save is incomplete.');
  return data;
}
export async function rzip(b) {
  const chunk = 131072;
  const head = filled(20);
  head.set(ascii('#RZIPv')); head[6] = 1; head[7] = 0x23;
  put32(head, 8, chunk, true); put32(head, 12, b.length, true);
  const out = [head];
  for (let p = 0; p < b.length; p += chunk) {
    const z = await deflate(b.slice(p, p + chunk));
    const n = filled(4); put32(n, 0, z.length, true);
    out.push(n, z);
  }
  return concat(...out);
}

// --- AES-128, one block at a time (needed only for Sony's PS1 save signature) ---
export const AES_SBOX = (() => {
  const s = new Uint8Array(256);
  let p = 1; let q = 1;
  do {
    p = (p ^ (p << 1) ^ (p & 0x80 ? 0x11b : 0)) & 0xff;
    q ^= q << 1; q ^= q << 2; q ^= q << 4; q &= 0xff; if (q & 0x80) q ^= 0x09;
    const r = (x, n) => ((x << n) | (x >> (8 - n))) & 0xff;
    s[p] = q ^ r(q, 1) ^ r(q, 2) ^ r(q, 3) ^ r(q, 4) ^ 0x63;
  } while (p !== 1);
  s[0] = 0x63;
  return s;
})();
export const AES_INV = AES_SBOX.reduce((inv, v, i) => { inv[v] = i; return inv; }, new Uint8Array(256));
export const gmul = (a, b) => { let r = 0; for (let x = a, y = b; y; y >>= 1) { if (y & 1) r ^= x; x = ((x << 1) ^ (x & 0x80 ? 0x11b : 0)) & 0xff; } return r; };
export function aesKeys(key) {
  const w = filled(176); w.set(key);
  for (let i = 16, rcon = 1; i < 176; i += 4) {
    let t = w.slice(i - 4, i);
    if (i % 16 === 0) { t = Uint8Array.of(AES_SBOX[t[1]] ^ rcon, AES_SBOX[t[2]], AES_SBOX[t[3]], AES_SBOX[t[0]]); rcon = gmul(rcon, 2); }
    for (let j = 0; j < 4; j += 1) w[i + j] = w[i + j - 16] ^ t[j];
  }
  return w;
}
export function aesBlock(block, key, decrypt) {
  const w = aesKeys(key);
  let s = block.slice(0, 16);
  const addKey = (r) => { s = s.map((v, i) => v ^ w[r * 16 + i]); };
  const mix = (m) => { s = s.map((_, i) => { const c = i & ~3; let v = 0; for (let j = 0; j < 4; j += 1) v ^= gmul(s[c + j], m[(j - (i & 3) + 4) & 3]); return v; }); };
  if (!decrypt) {
    addKey(0);
    for (let r = 1; r <= 10; r += 1) {
      s = s.map((_, i) => AES_SBOX[s[(i + 4 * (i & 3)) & 15]]);
      if (r < 10) mix([2, 3, 1, 1]);
      addKey(r);
    }
  } else {
    addKey(10);
    for (let r = 9; r >= 0; r -= 1) {
      s = s.map((_, i) => AES_INV[s[(i - 4 * (i & 3) + 16) & 15]]);
      addKey(r);
      if (r > 0) mix([14, 11, 13, 9]);
    }
  }
  return s;
}
