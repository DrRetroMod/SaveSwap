// Xbox 360 save packages (STFS) and original Xbox hard disk images (QCOW2 or raw, FATX). Reading only.
import { SaveError, hasAt, put16, text, u16, u32 } from './bytes.js';
import { bad } from './kit.js';

// ---------- Xbox 360 ----------
const utf16 = (b, o, max) => { let s = ''; for (let i = 0; i < max; i += 2) { const c = u16(b, o + i); if (!c) break; s += String.fromCharCode(c); } return s; };
const le24 = (b, o) => b[o] | (b[o + 1] << 8) | (b[o + 2] << 16); const be24 = (b, o) => (b[o] << 16) | (b[o + 1] << 8) | b[o + 2];
export const isStfs = (b) => ['CON ', 'LIVE', 'PIRS'].some((m) => hasAt(b, 0, m)) && b.length > 0xa000;
export function stfsRead(b) {
  if (!isStfs(b)) bad('This is not an Xbox 360 save package.');
  if (u32(b, 0x3a9) !== 0) bad('This Xbox 360 package holds a disc image, not a save.');
  const base = Math.ceil(u32(b, 0x340) / 4096) * 4096; const v = 0x379; const copies = b[v + 2] & 1 ? 1 : 2; const total = u32(b, v + 28);
  if (b[v] !== 0x24) bad('This Xbox 360 save package is damaged.');
  // One table of checksums comes before every 170 blocks, another before every 170 of those, and so on.
  const place = (n) => base + (n + (Math.floor(n / 170) + 1 + (n >= 170 ? Math.floor(n / 28900) + 1 : 0) + (n >= 28900 ? 1 : 0)) * copies) * 4096;
  const tableOf = (n, level) => {
    const span = 170 ** (level + 1); const first = Math.floor(n / span) * span;
    if (level === 0) return place(first) - copies * 4096;
    return level === 1 ? place(first || 170) - 2 * copies * 4096 : place(28900) - 3 * copies * 4096;
  };
  const levels = copies === 1 ? 0 : total > 28900 ? 2 : total > 170 ? 1 : 0;
  const next = (n) => {
    let other = copies === 2 && (b[v + 2] & 2) ? 4096 : 0;
    for (let l = levels; l > 0; l -= 1) { const at = tableOf(n, l) + other + (Math.floor(n / 170 ** l) % 170) * 24; other = b[at + 20] & 0x40 ? 4096 : 0; }
    return be24(b, tableOf(n, 0) + other + (n % 170) * 24 + 21);
  };
  const chain = (start, count) => { const r = []; let n = start; while (r.length < count) { const at = place(n); if (n === 0xffffff || at >= b.length) bad('This Xbox 360 save package is cut short or damaged.'); r.push(at); if (r.length < count) n = next(n); } return r; };
  const all = []; const files = [];
  for (const at of chain(le24(b, v + 5), u16(b, v + 3, true))) for (let o = at; o < at + 4096; o += 64) {
    const len = b[o + 40] & 63; if (!len || !b[o]) continue;
    const parent = u16(b, o + 50); const name = `${parent === 0xffff ? '' : `${all[parent] ?? bad('This Xbox 360 save package is damaged.')}/`}${text(b, o, len)}`;
    all.push(name); if (b[o + 40] & 0x80) continue;
    const size = u32(b, o + 52); const data = new Uint8Array(size); chain(le24(b, o + 47), Math.ceil(size / 4096)).forEach((p, i) => data.set(b.slice(p, p + Math.min(4096, size - i * 4096)), i * 4096));
    files.push({ name, data });
  }
  return { files, titleId: b.slice(0x360, 0x364), profile: b.slice(0x371, 0x379), type: u32(b, 0x344), title: utf16(b, 0x411, 256), game: utf16(b, 0x1691, 128), head: b.slice(0, 0x971a) };
}

// ---------- original Xbox disk ----------
const LIMIT = 256 << 20;
/** Guest-disk reader for a QCOW2 or raw image. `file(at, size)` resolves to bytes of the image file. */
async function disk(file) {
  const h = await file(0, 104); if (!hasAt(h, 0, 'QFI\xfb')) return file;
  const big = (b, o) => u32(b, o) * 4294967296 + u32(b, o + 4);
  if (big(h, 8)) bad('This disk image depends on a second (backing) file, so it cannot be read alone.'); if (u32(h, 32)) bad('This disk image is encrypted.');
  if (u32(h, 4) > 2 && (big(h, 72) % 4294967296) & ~1) bad('This disk image uses features this app cannot read.');
  const size = 2 ** u32(h, 20); const per = size / 8; const l1 = await file(big(h, 40), u32(h, 36) * 8); const l2 = new Map();
  const offset = (b, o) => (u32(b, o) & 0xffffff) * 4294967296 + ((u32(b, o + 4) & 0xfffffe00) >>> 0);
  return async (at, len) => {
    const out = new Uint8Array(len);
    for (let done = 0; done < len;) {
      const pos = at + done; const c = Math.floor(pos / size); const inside = pos % size; const n = Math.min(len - done, size - inside); const i = Math.floor(c / per);
      if (i * 8 < l1.length) {
        const t = offset(l1, i * 8);
        if (t) {
          if (!l2.has(t)) l2.set(t, await file(t, size)); const e = (c % per) * 8; const b = l2.get(t);
          if (b[e] & 0x40) {
            const bits = 62 - (u32(h, 20) - 8); const hi = u32(b, e) & 0x3fffffff; const from = (hi % 2 ** (bits - 32)) * 4294967296 + u32(b, e + 4); const sectors = Math.floor(hi / 2 ** (bits - 32)) + 1;
            const raw = await file(from, sectors * 512 - (from % 512)); out.set((await unpackCluster(raw, size)).slice(inside, inside + n), done);
          } else if (!(b[e + 7] & 1)) { const d = offset(b, e); if (d) out.set(await file(d + inside, n), done); }
        }
      }
      done += n;
    }
    return out;
  };
}
/** A compressed cluster is followed by unrelated bytes, so read only as much as needed and ignore the rest. */
async function unpackCluster(raw, size) {
  const s = new DecompressionStream('deflate-raw'); const w = s.writable.getWriter(); w.write(raw).catch(() => {}); w.close().catch(() => {});
  const r = s.readable.getReader(); const out = new Uint8Array(size); let n = 0;
  try { while (n < size) { const { done, value } = await r.read(); if (done) break; out.set(value.subarray(0, size - n), n); n += value.length; } } catch (e) { if (n < size) throw new SaveError('This disk image is damaged.'); }
  return out;
}
const E_START = 0xabe80000; const E_SIZE = 0x1312d6000;
/** True for the first bytes of a disk image that may hold an Xbox drive. */
export const isDisk = (head, size) => hasAt(head, 0, 'QFI\xfb') || (size >= E_START + 65536 && hasAt(head, 0x600, 'BRFR'));
/** Every save on the E drive, as files with their UDATA path. */
export async function xboxSaves(file) {
  const read = await disk(file); const h = await read(E_START, 4096);
  if (!hasAt(h, 0, 'FATX')) bad('No Xbox E drive was found in this disk image.');
  const cluster = u32(h, 8, true) * 512; const root = u32(h, 12, true); const count = Math.floor(E_SIZE / cluster) + 1; const wide = count >= 0xfff0 ? 4 : 2;
  if (!cluster || cluster > 65536) bad('The Xbox E drive in this image is damaged.');
  const fat = await read(E_START + 4096, count * wide); const data = E_START + 4096 + Math.ceil((count * wide) / 4096) * 4096;
  const load = async (first, size) => {
    const parts = []; let n = first; let got = 0; const seen = new Set();
    while (got < size && n > 0 && n < count && !seen.has(n)) { seen.add(n); parts.push(await read(data + (n - 1) * cluster, cluster)); got += cluster; n = wide === 2 ? u16(fat, n * 2, true) : u32(fat, n * 4, true); }
    if (size !== Infinity && got < size) bad('A file on the Xbox E drive is damaged.');
    const out = new Uint8Array(got); parts.forEach((p, i) => out.set(p, i * cluster)); return size === Infinity ? out : out.slice(0, size);
  };
  const list = async (first) => { const b = await load(first, Infinity); const r = []; for (let o = 0; o < b.length; o += 64) { const n = b[o]; if (n === 0 || n === 0xff) break; if (n > 42) continue; r.push({ name: text(b, o + 2, n), dir: !!(b[o + 1] & 16), first: u32(b, o + 44, true), size: u32(b, o + 48, true) }); } return r; };
  const files = []; let total = 0;
  const walk = async (first, path, depth) => {
    for (const e of await list(first)) {
      const name = `${path}/${e.name}`;
      if (e.dir) { if (depth < 16) await walk(e.first, name, depth + 1); } else { total += e.size; if (total > LIMIT) bad('This disk holds more than 256 MB of saves, which is too much to open at once.'); files.push({ name, data: e.size ? await load(e.first, e.size) : new Uint8Array(0) }); }
    }
  };
  const udata = (await list(root)).find((e) => e.dir && e.name.toUpperCase() === 'UDATA');
  if (udata) await walk(udata.first, 'UDATA', 0);
  return files.length ? files : bad('This Xbox disk has no saves on it.');
}
/** "TitleName=Halo" or "Name=Level 3" from the small UTF-16 files the Xbox keeps with saves. */
export function metaName(b, key) {
  const s = new TextDecoder(b[0] === 0xfe ? 'utf-16be' : 'utf-16le').decode(b); return s.match(new RegExp(`(?:^|[\\r\\n\\uFEFF])${key}=([^\\r\\n\\0]*)`, 'i'))?.[1].trim() || '';
}
export const utf16be = (s, size) => { const b = new Uint8Array(size); [...s].slice(0, size / 2 - 1).forEach((c, i) => put16(b, i * 2, c.charCodeAt(0))); return b; };
