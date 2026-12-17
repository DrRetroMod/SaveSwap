// PS3 save protection. PARAM.PFD lists the protected files, with a wrapped key and checksums for each.
import { concat, filled, same, text, u32, put32 } from './bytes.js';
import { aesCbc, aesEcb, hmacSha1 } from './codecs.js';
import { has, secret } from './keys.js';
import { bad } from './kit.js';
import { parseKey } from './psp.js';

const hexKey = (s) => Uint8Array.from(s.match(/../g), (v) => parseInt(v, 16));
const big = (b, o) => u32(b, o) * 4294967296 + u32(b, o + 4);
const isSfoName = (n) => n.toUpperCase() === 'PARAM.SFO';

export const isPfd = (b) => b.length === 32768 && u32(b, 4) === 0x50464442;
export function pfdOpen(file) {
  const version = u32(file, 12); if (!isPfd(file) || (version !== 3 && version !== 4)) bad('PARAM.PFD is damaged or not from a PS3 save.');
  const b = file.slice(); const open = has('ps3wrap'); if (open) b.set(aesCbc(b.slice(32, 96), secret('ps3wrap'), b.slice(16, 32), true), 32);
  const cap = big(b, 96); const reserved = big(b, 104); const used = big(b, 112); const table = 120 + cap * 8; const sigs = table + reserved * 272;
  if (!cap || used > reserved || sigs + cap * 20 > b.length) bad('PARAM.PFD is damaged.');
  // The list of files is readable without keys. The checksum and the files themselves are not.
  const checked = open && (version === 3 || has('ps3gen')); const seal = !checked ? null : version === 4 ? hmacSha1(secret('ps3gen'), b.slice(72, 92)) : b.slice(72, 92);
  const pfd = { b, raw: file, version, checked, cap, reserved, table, sigs, secret: seal, entries: Array.from({ length: used }, (_, i) => { const at = table + i * 272; return { at, name: text(b, at + 8, 65) }; }) };
  if (checked && !same(topHash(pfd), b.slice(52, 72))) bad('PARAM.PFD is damaged (its checksum does not match).');
  return pfd;
}
const topHash = (p) => hmacSha1(p.secret, p.b.slice(96, p.table));
function chainHash(p, slot) {
  const list = []; let i = big(p.b, 120 + slot * 8);
  while (i < p.reserved && list.length <= p.reserved * 2) { const at = p.table + i * 272; list.push(p.b.slice(at + 8, at + 73), p.b.slice(at + 80, at + 272)); i = big(p.b, at); }
  return hmacSha1(p.secret, concat(...list));
}
export const pfdKeys = (file) => ['ps3wrap', ...(u32(file, 12) === 4 ? ['ps3gen'] : [])];
export function pfdSeal(p) {
  pfdKeys(p.b).forEach(secret);
  for (let i = 0; i < p.cap; i += 1) p.b.set(chainHash(p, i), p.sigs + i * 20);
  p.b.set(hmacSha1(p.secret, p.b.slice(p.sigs, p.sigs + p.cap * 20)), 32); p.b.set(topHash(p), 52);
  const out = p.b.slice(); out.set(aesCbc(out.slice(32, 96), secret('ps3wrap'), out.slice(16, 32), false), 32); return out;
}

/** A game key (16 bytes, the "secure file ID") with four fixed bytes mixed in. */
const mix = (id) => { const k = []; let j = 0; for (let i = 0; i < 20; i += 1) { const fixed = { 1: 11, 2: 15, 5: 14, 8: 10 }[i]; if (fixed) k.push(fixed); else { k.push(id[j]); j += 1; } } return Uint8Array.from(k); };
/** Keys typed as hex, held in a 16-byte file, or listed for this game in a pfdtool games.conf. */
export function ps3Keys(input, title) {
  if (!input) return [];
  const t = typeof input === 'string' ? input : text(input, 0, input.length);
  if (!/secure_file_id/i.test(t)) return [parseKey(input)];
  const found = []; let on = false;
  for (const line of t.split(/\r?\n/)) { const head = line.match(/^\s*\[(.+)\]/); if (head) on = head[1].includes(title); else if (on) { const m = line.match(/^\s*secure_file_id[^=]*=\s*([0-9a-f]{32})/i); if (m) found.push(hexKey(m[1])); } }
  return found.length ? found : bad(`This key list has no key for ${title || 'this game'}.`);
}
const hashOk = (p, e, key, file) => same(hmacSha1(key, file), p.b.slice(e.at + 144, e.at + 164));
const fileKey = (p, e, key) => aesCbc(p.b.slice(e.at + 80, e.at + 144), secret('ps3wrap'), key.slice(0, 16), true).slice(0, 16);
const counters = (n, key) => { const c = filled(n); for (let i = 0; i * 16 < n; i += 1) put32(c, i * 16 + 4, i); return aesEcb(c, key, false); };
export function decryptFile(p, e, ids, file) {
  for (const id of ids) {
    const key = mix(id); if (!hashOk(p, e, key, file)) continue;
    const k = fileKey(p, e, key); const pad = counters(file.length, k); const all = aesEcb(file, k, true).map((v, i) => v ^ pad[i]); const size = big(p.b, e.at + 264); return { id, data: all.slice(0, size), tail: all.slice(size) };
  }
  return null;
}
/** `tail` is the filler after the data in the original file. It is reused when the size is unchanged. */
export function encryptFile(p, e, id, data, tail) {
  const key = mix(id); const k = fileKey(p, e, key); const d = filled(Math.ceil(data.length / 16) * 16); d.set(data); if (tail && data.length + tail.length === d.length) d.set(tail, data.length); const pad = counters(d.length, k);
  const file = aesEcb(d.map((v, i) => v ^ pad[i]), k, false); p.b.set(hmacSha1(key, file), e.at + 144); put32(p.b, e.at + 264, 0); put32(p.b, e.at + 268, data.length); return file;
}
/** True if PARAM.SFO is still the one the console signed. */
export const sfoSigned = (p, sfo) => { const e = p.entries.find((x) => isSfoName(x.name)); return !!e && hashOk(p, e, secret('ps3sfo'), sfo); };
export const guarded = (p) => p.entries.filter((e) => !isSfoName(e.name));
