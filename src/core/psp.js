// PSP game saves. The data file is encrypted with a key that belongs to the game, and PARAM.SFO holds its checksums.
// Algorithm facts from PPSSPP's documentation of the PSP's save encryption; own code.
import { SaveError, filled, hasAt, put32, same, text, u16, u32 } from './bytes.js';
import { aesCbc, aesCmac } from './codecs.js';
import { has, secret } from './keys.js';

const un = (s) => Uint8Array.from(s.match(/../g), (x) => parseInt(x, 16));
const xor = (a, b) => a.map((v, i) => v ^ b[i]);
const ZERO = filled(16);
// mode: 1 = oldest games (no game key), 3 = early firmware, 5 = later firmware
const MODE = {
  1: { mac: 3, seed: 4, stream: 83 },
  3: { mac: 12, seed: 14, stream: 87, own: true },
  5: { mac: 16, seed: 18, stream: 100, own: true },
};
function mac(data, mode, key) {
  const m = MODE[mode] || { mac: 16 }; const k = secret(`psp${m.mac}`); let r = aesCmac(data, k);
  if (m.own) r = xor(r, secret(`psp${mode}after`));
  return key ? aesCbc(xor(r, key), k, ZERO, false) : r;
}
/** Turns plain data into encrypted data and back: both directions XOR with the same stream. */
function scramble(data, iv, mode, key) {
  const m = MODE[mode]; let n = key ? xor(iv, key) : iv.slice();
  if (m.own) n = xor(n, secret(`psp${mode}pre`)); n = aesCbc(n, secret(`psp${m.seed}`), ZERO, true); if (m.own) n = xor(n, secret(`psp${mode}post`));
  const size = Math.ceil(data.length / 16) * 16; const count = filled(size);
  for (let i = 0; i < size; i += 16) { count.set(n.slice(0, 12), i); put32(count, i + 12, i / 16 + 1, true); }
  const s = aesCbc(count, secret(`psp${m.stream}`), ZERO, true); return data.map((v, i) => v ^ s[i]);
}

// ---------- PARAM.SFO ----------
export const isSfo = (b) => hasAt(b, 0, '\0PSF');
export function sfoField(b, name) {
  if (!isSfo(b)) throw new SaveError('This is not a PARAM.SFO file.');
  for (let i = 0; i < u32(b, 16, true); i += 1) { const o = 20 + i * 16; if (text(b, u32(b, 8, true) + u16(b, o, true), 64) === name) return { at: u32(b, 12, true) + u32(b, o + 12, true), size: u32(b, o + 4, true) }; }
  return null;
}
export const sfoText = (b, name) => { const f = sfoField(b, name); return f ? text(b, f.at, f.size, 'utf-8') : ''; };
const sfoMode = (b) => { const f = sfoField(b, 'SAVEDATA_PARAMS'); const v = f ? b[f.at] : 0; return v & 0x40 ? 5 : v & 0x20 ? 3 : v & 1 ? 1 : 0; };
const sfoFiles = (b) => { const f = sfoField(b, 'SAVEDATA_FILE_LIST'); const r = []; if (f) for (let o = f.at; o + 32 <= f.at + f.size && b[o]; o += 32) r.push({ name: text(b, o, 13), at: o + 13, hash: b.slice(o + 13, o + 29) }); return r; };

export function parseKey(v) {
  if (v instanceof Uint8Array) { if (v.length === 16) return v; v = text(v, 0, 64); }
  const h = String(v || '').replace(/0x|[^0-9a-f]/gi, ''); if (h.length !== 32) throw new SaveError('The game key must be 16 bytes: a 16-byte key file, or 32 hex digits.');
  return un(h);
}
/** How far the data is from random noise: encrypted data uses all byte values about equally. */
const order = (b) => { const n = new Array(256).fill(0); const part = b.slice(0, 65536); part.forEach((v) => { n[v] += 1; }); return n.reduce((a, v) => a + (v * v), 0) / (part.length * (part.length / 256 + 1)); };

const OPENS = { 1: ['psp4', 'psp83'], 3: ['psp14', 'psp87', 'psp3pre', 'psp3post'], 5: ['psp18', 'psp100', 'psp5pre', 'psp5post'] };
const CHECKS = { 1: ['psp3'], 3: ['psp12', 'psp3after'], 5: ['psp16', 'psp5after'] };
/** The console keys needed to write a save for this PARAM.SFO. */
export const pspWriteKeys = (sfo) => { const m = sfo && isSfo(sfo) ? sfoMode(sfo) : 0; return m ? [...new Set(['psp3', ...OPENS[m], ...CHECKS[m]])] : []; };
export function pspDecrypt(b, { key, sfo } = {}) {
  // PPSSPP marks a save it did not encrypt with a 0 here. The data itself must also look like data, not noise.
  // With no file listed there either, nothing was encrypted by the console, so noise can only be the game's own scrambling.
  if (sfo && sfoField(sfo, 'SAVEDATA_PARAMS') && !sfoMode(sfo) && b.length && (!sfoFiles(sfo).length || order(b) >= 1.5)) return { mode: 0, data: b.slice(), plain: true, proven: false };
  if (b.length < 17) throw new SaveError('This file is too small to be an encrypted PSP save.');
  // A PSP pads a save to 16 bytes. PPSSPP leaves the padding out of the file and counts it as zeros in the checksum.
  const full = filled(Math.ceil(b.length / 16) * 16); full.set(b); const iv = b.slice(0, 16); const body = b.slice(16); const k = key ? parseKey(key) : null;
  const tries = (sfo && sfoMode(sfo) ? [sfoMode(sfo)] : [5, 3, 1]).filter((m) => m === 1 || k);
  if (!tries.length) throw new SaveError('This game uses its own key. Add the game key to open its save.');
  const usable = tries.filter((m) => has(...OPENS[m])); if (!usable.length) secret(OPENS[tries[0]].find((id) => !has(id)));
  const known = sfo ? sfoFiles(sfo) : [];
  const results = usable.map((m) => { const own = m === 1 ? null : k; const hash = known.length && has(...CHECKS[m]) ? mac(full, m, own) : null; return { mode: m, data: scramble(body, iv, m, own), proven: !!hash && known.some((f) => same(f.hash, hash)), unchecked: !hash }; });
  const best = results.find((r) => r.proven) || results.map((r) => ({ ...r, score: order(r.data) })).sort((x, y) => y.score - x.score)[0];
  if (!best.proven && best.score < 1.5 && usable.length < tries.length) secret(tries.filter((m) => !usable.includes(m)).flatMap((m) => OPENS[m]).find((id) => !has(id)));
  if (!best.proven && best.score < 1.5) throw new SaveError(k ? 'This key does not open this save. Check that the key is for the same game and region.' : 'This save needs its game key. Add the key to open it.');
  return best;
}
export function pspEncrypt(data, { key, sfo, name }, random = crypto.getRandomValues(new Uint8Array(16))) {
  const mode = sfoMode(sfo); if (!mode) throw new SaveError('This PARAM.SFO belongs to a save that is not encrypted. Use one from a save made on a real PSP.');
  const k = mode === 1 ? null : parseKey(key); const files = sfoFiles(sfo);
  const target = files.find((f) => f.name.toLowerCase() === String(name || '').toLowerCase()) || (files.length === 1 ? files[0] : null);
  if (!target) throw new SaveError(`PARAM.SFO lists ${files.length ? files.map((f) => f.name).join(', ') : 'no files'}. Set the file name to one of those.`);
  const plain = filled(Math.ceil(data.length / 16) * 16); plain.set(data);
  const out = filled(plain.length + 16); out.set(random); out.set(scramble(plain, random, mode, k), 16);
  const s = filled(Math.ceil(sfo.length / 16) * 16); s.set(sfo); s.set(mac(out, mode, k), target.at);
  const p = sfoField(sfo, 'SAVEDATA_PARAMS').at; s.fill(0, p, p + 128); s[p] = 1;
  // One of the three checksums needs a key that never leaves the console. PPSSPP writes the same filler.
  s.fill(1, p + 0x20, p + 0x30);
  if (mode > 1) { s[p] |= (mode & 6) << 4; s.set(mac(s, mode === 3 ? 3 : 5), p + 0x70); }
  s.set(mac(s, 1), p + 0x10);
  return { data: out, sfo: s.slice(0, sfo.length), name: target.name };
}
export const sfoCheck = (sfo) => { const p = sfoField(sfo, 'SAVEDATA_PARAMS').at; const s = filled(Math.ceil(sfo.length / 16) * 16); s.set(sfo); const want = s.slice(p + 0x10, p + 0x20); s.fill(0, p + 0x10, p + 0x20); return same(mac(s, 1), want); };
