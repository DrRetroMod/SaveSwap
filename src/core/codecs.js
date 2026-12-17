// Compression, encryption and archive code that the less common save formats need. Own code, written from format facts, except the LZARI unpacker (see there).
import { AES_INV, AES_SBOX, SaveError, aesKeys, concat, crc32, filled, gmul, hasAt, inflate, put16, put32, sha1, u16, u32 } from './bytes.js';

// ---------- AES-128 over many blocks, with lookup tables ----------
const word = (a, b, c, d) => ((a << 24) | (b << 16) | (c << 8) | d) | 0;
const ror = (x, n) => (x >>> n) | (x << (32 - n));
const TE = Int32Array.from(AES_SBOX, (s) => word(gmul(s, 2), s, s, gmul(s, 3)));
const TD = Int32Array.from(AES_INV, (s) => word(gmul(s, 14), gmul(s, 9), gmul(s, 13), gmul(s, 11)));
function schedule(key, decrypt) {
  const b = aesKeys(key); const w = Int32Array.from({ length: 44 }, (_, i) => u32(b, i * 4));
  if (!decrypt) return w;
  const out = new Int32Array(44);
  for (let r = 0; r <= 10; r += 1) for (let c = 0; c < 4; c += 1) {
    const v = w[(10 - r) * 4 + c];
    const t = (n) => ror(TD[AES_SBOX[(v >>> (24 - n * 8)) & 255]], n * 8);
    out[r * 4 + c] = r === 0 || r === 10 ? v : t(0) ^ t(1) ^ t(2) ^ t(3);
  }
  return out;
}
function cipher(w, s, decrypt) {
  const T = decrypt ? TD : TE; const S = decrypt ? AES_INV : AES_SBOX; const d = decrypt ? 3 : 1;
  let a = s[0] ^ w[0]; let b = s[1] ^ w[1]; let c = s[2] ^ w[2]; let e = s[3] ^ w[3];
  const x = [a, b, c, e]; const y = [0, 0, 0, 0];
  for (let r = 1; r < 10; r += 1) {
    for (let i = 0; i < 4; i += 1) y[i] = T[x[i] >>> 24] ^ ror(T[(x[(i + d) & 3] >>> 16) & 255], 8) ^ ror(T[(x[(i + 2) & 3] >>> 8) & 255], 16) ^ ror(T[x[(i + 4 - d) & 3] & 255], 24) ^ w[r * 4 + i];
    [a, b, c, e] = y; x[0] = a; x[1] = b; x[2] = c; x[3] = e;
  }
  for (let i = 0; i < 4; i += 1) s[i] = word(S[x[i] >>> 24], S[(x[(i + d) & 3] >>> 16) & 255], S[(x[(i + 2) & 3] >>> 8) & 255], S[x[(i + 4 - d) & 3] & 255]) ^ w[40 + i];
}
export function aesCbc(data, key, iv, decrypt) {
  const w = schedule(key, decrypt); const out = new Uint8Array(data.length & ~15); const s = [0, 0, 0, 0];
  let prev = [0, 4, 8, 12].map((i) => u32(iv, i) | 0);
  for (let o = 0; o < out.length; o += 16) {
    const inp = [0, 4, 8, 12].map((i) => u32(data, o + i) | 0);
    for (let i = 0; i < 4; i += 1) s[i] = decrypt ? inp[i] : inp[i] ^ prev[i];
    cipher(w, s, decrypt);
    for (let i = 0; i < 4; i += 1) { if (decrypt) s[i] ^= prev[i]; put32(out, o + i * 4, s[i] >>> 0); }
    prev = decrypt ? inp : s.slice();
  }
  return out;
}
/** AES on separate 16-byte blocks. */
export function aesEcb(data, key, decrypt) {
  const w = schedule(key, decrypt); const out = new Uint8Array(data.length & ~15); const s = [0, 0, 0, 0];
  for (let o = 0; o < out.length; o += 16) { for (let i = 0; i < 4; i += 1) s[i] = u32(data, o + i * 4) | 0; cipher(w, s, decrypt); for (let i = 0; i < 4; i += 1) put32(out, o + i * 4, s[i] >>> 0); }
  return out;
}
export function hmacSha1(key, data) {
  const k = filled(64); k.set(key); return sha1(concat(k.map((v) => v ^ 0x5c), sha1(concat(k.map((v) => v ^ 0x36), data))));
}
/** AES-CMAC (RFC 4493). */
export function aesCmac(data, key) {
  const zero = filled(16); const l = aesCbc(zero, key, zero, false);
  const twice = (v) => { const r = v.map((x, i) => ((x << 1) | ((v[i + 1] || 0) >> 7)) & 255); if (v[0] & 0x80) r[15] ^= 0x87; return r; };
  const k1 = twice(l); const whole = data.length > 0 && data.length % 16 === 0; const sub = whole ? k1 : twice(k1);
  const m = filled(whole ? data.length : (data.length & ~15) + 16); m.set(data); if (!whole) m[data.length] = 0x80;
  for (let i = 0; i < 16; i += 1) m[m.length - 16 + i] ^= sub[i];
  return aesCbc(m, key, zero, false).slice(-16);
}

// ---------- CRC-16 (polynomial 0x1021) ----------
export function crc16(b) {
  let c = 0;
  for (const v of b) { c ^= v << 8; for (let k = 0; k < 8; k += 1) c = (c & 0x8000 ? (c << 1) ^ 0x1021 : c << 1) & 0xffff; }
  return c;
}

// ---------- LZO1X (Goomba, PocketNES and SMS Advance saves) ----------
export function unLzo(b, limit = 1 << 20) {
  const out = []; let ip = 0; let state = 0;
  const next = () => { if (ip >= b.length) throw new SaveError('The compressed save data is cut short.'); ip += 1; return b[ip - 1]; };
  const more = (base) => { let n = base; let v = next(); while (v === 0) { n += 255; v = next(); } return n + v; };
  const lit = (n) => { for (let i = 0; i < n; i += 1) out.push(next()); };
  if (b[0] > 17) { const n = next() - 17; lit(n); state = n < 4 ? n : 4; }
  while (out.length <= limit) {
    const t = next(); let len; let dist; let tail;
    if (t < 16) {
      if (state === 0) { lit(t ? t + 3 : more(15) + 3); state = 4; continue; }
      dist = (t >> 2) + (next() << 2) + (state === 4 ? 2049 : 1); len = state === 4 ? 3 : 2; tail = t & 3;
    } else if (t >= 64) { len = (t >> 5) + 1; dist = ((t >> 2) & 7) + (next() << 3) + 1; tail = t & 3; } else {
      const far = t < 32; const mask = far ? 7 : 31;
      len = (t & mask || more(mask)) + 2;
      const d = next() | (next() << 8); tail = d & 3; dist = (d >> 2) + 1;
      if (far) { dist += ((t & 8) << 11) + 16383; if (dist === 16384) return Uint8Array.from(out); }
    }
    if (dist > out.length) throw new SaveError('The compressed save data is damaged.');
    for (let i = 0; i < len; i += 1) out.push(out[out.length - dist]);
    lit(tail); state = tail;
  }
  throw new SaveError('The compressed save data is damaged.');
}
export function lzo(b) {
  const out = []; const seen = new Map(); let start = 0; let i = 0;
  const ext = (n) => { let v = n; while (v > 255) { out.push(0); v -= 255; } out.push(v); };
  const flush = () => {
    const n = i - start; if (!n) return;
    if (!out.length && n <= 238) out.push(17 + n); else if (n <= 3) out[out.length - 2] |= n; else if (n <= 18) out.push(n - 3); else { out.push(0); ext(n - 18); }
    for (let k = start; k < i; k += 1) out.push(b[k]);
  };
  while (i < b.length) {
    const key = i + 2 < b.length ? b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) : -1;
    const at = key < 0 ? undefined : seen.get(key); if (key >= 0) seen.set(key, i);
    const dist = i - at;
    if (at === undefined || dist > 0xbfff) { i += 1; continue; }
    let len = 3; while (i + len < b.length && b[at + len] === b[i + len]) len += 1;
    flush();
    if (len <= 8 && dist <= 2048) out.push(((len - 1) << 5) | (((dist - 1) & 7) << 2), (dist - 1) >> 3);
    else {
      const far = dist > 16384; const d = far ? dist - 16384 : dist - 1; const top = far ? 7 : 31; const mark = far ? 16 | ((d >> 11) & 8) : 32;
      if (len - 2 <= top) out.push(mark | (len - 2)); else { out.push(mark); ext(len - 2 - top); }
      out.push((d & 63) << 2, (d >> 6) & 255);
    }
    i += len; start = i;
  }
  flush(); out.push(17, 0, 0);
  return Uint8Array.from(out);
}

// ---------- LZARI (PS2 Action Replay MAX saves). Model by Haruhiko Okumura; ported from the public-domain mymc by Ross Ridge. ----------
export function unLzari(b, size) {
  const HIST = 4096; const CHARS = 314; const Q = 32768;
  const out = new Uint8Array(size); let n = 0; let bit = 0;
  const readBit = () => { const v = (b[bit >> 3] >> (7 - (bit & 7))) & 1; bit += 1; return v; };
  const charOf = Array.from({ length: CHARS + 1 }, (_, i) => i - 1); const freq = Array.from({ length: CHARS + 1 }, (_, i) => (i ? 1 : 0));
  const cum = Array.from({ length: CHARS + 1 }, (_, i) => CHARS - i); const pos = new Array(HIST + 1).fill(0);
  for (let i = HIST; i > 0; i -= 1) pos[i - 1] = pos[i] + Math.floor(10000 / (200 + i));
  let low = 0; let high = 4 * Q; let code = 0;
  for (let i = 0; i < 17; i += 1) code = code * 2 + readBit();
  const take = (table) => {
    const range = high - low; const v = Math.floor(((code - low + 1) * table[0] - 1) / range);
    let lo = 1; let hi = table.length - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (table[m] <= v) hi = m; else lo = m + 1; }
    high = low + Math.floor((table[lo - 1] * range) / table[0]); low += Math.floor((table[lo] * range) / table[0]);
    for (;;) {
      let cut = 0;
      if (low >= 2 * Q) cut = 2 * Q; else if (low >= Q && high <= 3 * Q) cut = Q; else if (high > 2 * Q) break;
      low = (low - cut) * 2; high = (high - cut) * 2; code = (code - cut) * 2 + readBit();
    }
    return lo;
  };
  while (n < size) {
    if (bit > b.length * 8 + 64) throw new SaveError('The compressed save data is cut short.');
    const s = take(cum); const c = charOf[s];
    if (cum[0] >= Q - 1) { let sum = 0; for (let i = CHARS; i > 0; i -= 1) { cum[i] = sum; freq[i] = (freq[i] + 1) >> 1; sum += freq[i]; } cum[0] = sum; }
    let t = s; while (freq[t - 1] === freq[s]) t -= 1;
    if (t !== s) { charOf[s] = charOf[t]; charOf[t] = c; }
    freq[t] += 1; for (let i = 0; i < t; i += 1) cum[i] += 1;
    if (c < 256) { out[n] = c; n += 1; } else {
      const dist = take(pos);
      for (let k = 0; k < c - 253 && n < size; k += 1) { out[n] = n >= dist ? out[n - dist] : 0x20; n += 1; }
    }
  }
  return out;
}

/** The same model, writing. Matches are found with a short chain of earlier places that share three bytes. */
export function packLzari(b) {
  const CHARS = 314; const Q = 32768; const HIST = 4096; const REACH = HIST - 60;
  const out = []; let byte = 0; let count = 0; const push = (v) => { byte = (byte << 1) | v; count += 1; if (count === 8) { out.push(byte); byte = 0; count = 0; } };
  const charOf = Array.from({ length: CHARS + 1 }, (_, i) => i - 1); const symOf = Array.from({ length: CHARS }, (_, i) => i + 1); const freq = Array.from({ length: CHARS + 1 }, (_, i) => (i ? 1 : 0));
  const cum = Array.from({ length: CHARS + 1 }, (_, i) => CHARS - i); const pos = new Array(HIST + 1).fill(0);
  for (let i = HIST; i > 0; i -= 1) pos[i - 1] = pos[i] + Math.floor(10000 / (200 + i));
  let low = 0; let high = 4 * Q; let held = 0;
  const emit = (v) => { push(v); for (; held > 0; held -= 1) push(1 - v); };
  const put = (table, s) => {
    const range = high - low; high = low + Math.floor((table[s - 1] * range) / table[0]); low += Math.floor((table[s] * range) / table[0]);
    for (;;) {
      if (high <= 2 * Q) emit(0); else if (low >= 2 * Q) { emit(1); low -= 2 * Q; high -= 2 * Q; } else if (low >= Q && high <= 3 * Q) { held += 1; low -= Q; high -= Q; } else return;
      low *= 2; high *= 2;
    }
  };
  const code = (c) => {
    const s = symOf[c]; put(cum, s);
    if (cum[0] >= Q - 1) { let sum = 0; for (let i = CHARS; i > 0; i -= 1) { cum[i] = sum; freq[i] = (freq[i] + 1) >> 1; sum += freq[i]; } cum[0] = sum; }
    let t = s; while (freq[t - 1] === freq[s]) t -= 1;
    if (t !== s) { const d = charOf[t]; charOf[s] = d; charOf[t] = c; symOf[d] = s; symOf[c] = t; }
    freq[t] += 1; for (let i = 0; i < t; i += 1) cum[i] += 1;
  };
  const head = new Int32Array(65536).fill(-1); const prev = new Int32Array(b.length); const slot = (i) => ((b[i] * 506832829 + b[i + 1] * 40503 + b[i + 2] * 2654435) >>> 8) & 65535;
  for (let i = 0; i < b.length;) {
    let best = 2; let far = 0; const max = Math.min(60, b.length - i);
    if (max > 2) for (let p = head[slot(i)], tries = 50; p >= 0 && i - p <= REACH && tries > 0; p = prev[p], tries -= 1) { let n = 0; while (n < max && b[p + n] === b[i + n]) n += 1; if (n > best) { best = n; far = i - p; if (n === max) break; } }
    if (far) { code(253 + best); put(pos, far); } else { best = 1; code(b[i]); }
    for (let k = 0; k < best; k += 1, i += 1) if (i + 2 < b.length) { const h = slot(i); prev[i] = head[h]; head[h] = i; }
  }
  held += 1; emit(low < Q ? 0 : 1); while (count) push(0);
  return Uint8Array.from(out);
}

// ---------- ZIP ----------
export const isZip = (b) => hasAt(b, 0, 'PK\x03\x04');
/** Lists the files in a zip. `data()` unpacks one. */
export function zipList(b) {
  let e = b.length - 22;
  while (e >= 0 && !hasAt(b, e, 'PK\x05\x06')) e -= 1;
  if (e < 0) throw new SaveError('This zip file is damaged.');
  const list = []; let o = u32(b, e + 16, true);
  for (let i = u16(b, e + 10, true); i > 0; i -= 1) {
    if (!hasAt(b, o, 'PK\x01\x02')) throw new SaveError('This zip file is damaged.');
    const [method, packed, size, nameLen, extra, comment, at] = [u16(b, o + 10, true), u32(b, o + 20, true), u32(b, o + 24, true), u16(b, o + 28, true), u16(b, o + 30, true), u16(b, o + 32, true), u32(b, o + 42, true)];
    const sum = u32(b, o + 16, true); const locked = u16(b, o + 8, true) & 1; const name = new TextDecoder().decode(b.slice(o + 46, o + 46 + nameLen));
    const start = () => at + 30 + u16(b, at + 26, true) + u16(b, at + 28, true);
    // stored(): the bytes at once, for files that were not compressed.
    if (!name.endsWith('/')) list.push({ name, size, stored: () => (method || locked ? null : b.slice(start(), start() + size)), async data() {
      if (locked) throw new SaveError('This zip file has a password. Unzip it first.');
      const from = start(); const raw = b.slice(from, from + packed);
      if (method !== 0 && method !== 8) throw new SaveError('This zip file uses a compression type that is not supported. Unzip it first.');
      const d = method ? await inflate(raw, 'deflate-raw', size) : raw;
      if (d.length !== size || crc32(d) !== sum) throw new SaveError(`“${name}” in this zip is damaged.`);
      return d;
    } });
    o += 46 + nameLen + extra + comment;
  }
  return list;
}
export function zipStore(files) {
  const odd = files.find((f) => /(^|[\\/])\.\.([\\/]|$)|^[\\/]/.test(f.name)); if (odd) throw new SaveError(`This save holds an unsafe file name: ${odd.name}`);
  const body = []; const dir = []; let at = 0;
  for (const f of files) {
    const name = new TextEncoder().encode(f.name); const h = filled(30 + name.length); const c = filled(46 + name.length);
    const common = (b, o) => { put16(b, o, 20, true); put16(b, o + 2, 0x800, true); put16(b, o + 8, 0x21, true); put32(b, o + 10, crc32(f.data), true); put32(b, o + 14, f.data.length, true); put32(b, o + 18, f.data.length, true); put16(b, o + 22, name.length, true); };
    put32(h, 0, 0x04034b50, true); common(h, 4); h.set(name, 30);
    put32(c, 0, 0x02014b50, true); put16(c, 4, 20, true); common(c, 6); put32(c, 42, at, true); c.set(name, 46);
    body.push(h, f.data); dir.push(c); at += h.length + f.data.length;
  }
  const d = concat(...dir); const end = filled(22);
  put32(end, 0, 0x06054b50, true); put16(end, 8, files.length, true); put16(end, 10, files.length, true); put32(end, 12, d.length, true); put32(end, 16, at, true);
  return concat(...body, d, end);
}

export function sha256(msg) {
  const primes = []; for (let n = 2; primes.length < 64; n += 1) if (primes.every((q) => n % q)) primes.push(n);
  const frac = (x) => Math.floor((x - Math.floor(x)) * 4294967296); const k = primes.map((q) => frac(Math.cbrt(q))); const s = primes.slice(0, 8).map((q) => frac(Math.sqrt(q)));
  const b = new Uint8Array(Math.ceil((msg.length + 9) / 64) * 64); b.set(msg); b[msg.length] = 0x80; const v = new DataView(b.buffer); v.setUint32(b.length - 4, msg.length * 8); v.setUint32(b.length - 8, Math.floor(msg.length / 536870912));
  const r = (x, n) => (x >>> n) | (x << (32 - n)); const w = new Uint32Array(64);
  for (let o = 0; o < b.length; o += 64) {
    for (let i = 0; i < 64; i += 1) w[i] = i < 16 ? v.getUint32(o + i * 4) : w[i - 16] + (r(w[i - 15], 7) ^ r(w[i - 15], 18) ^ (w[i - 15] >>> 3)) + w[i - 7] + (r(w[i - 2], 17) ^ r(w[i - 2], 19) ^ (w[i - 2] >>> 10));
    let [a, c, d, e, f, g, h, j] = s;
    for (let i = 0; i < 64; i += 1) { const t = (j + (r(f, 6) ^ r(f, 11) ^ r(f, 25)) + ((f & g) ^ (~f & h)) + k[i] + w[i]) | 0; const u = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & c) ^ (a & d) ^ (c & d))) | 0; j = h; h = g; g = f; f = (e + t) | 0; e = d; d = c; c = a; a = (t + u) | 0; }
    [a, c, d, e, f, g, h, j].forEach((x, i) => { s[i] = (s[i] + x) | 0; });
  }
  const out = new Uint8Array(32); s.forEach((x, i) => new DataView(out.buffer).setUint32(i * 4, x)); return out;
}
