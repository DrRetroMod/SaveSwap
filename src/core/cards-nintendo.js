import { SaveError, ascii, concat, filled, put16, put32, text, u16, u32 } from './bytes.js';

// ---------- N64 Controller Pak: 128 pages of 256 bytes; pages 0-4 are ID, index (x2) and note table ----------
export const PAK_SIZE = 32768;
const FONT = { 15: ' ', 52: '!', 53: '"', 54: '#', 55: "'", 56: '*', 57: '+', 58: ',', 59: '-', 60: '.', 61: '/', 62: ':', 63: '=', 64: '?', 65: '@' };
for (let i = 0; i < 10; i += 1) FONT[16 + i] = String(i);
for (let i = 0; i < 26; i += 1) FONT[26 + i] = String.fromCharCode(65 + i);
[...'。゛゜ァィゥェォッャュョヲンアイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワガギグゲゴザジズゼゾダヂヅデドバビブベボパピプペポ'].forEach((c, i) => { FONT[66 + i] = c; });
const pakText = (b) => Array.from(b, (v) => FONT[v] || '').join('').trim();

const idSums = (b, o) => { let a = 0; for (let i = 0; i < 28; i += 2) a = (a + u16(b, o + i)) & 0xffff; return [a, (0xfff2 - a) & 0xffff]; };
export function isPak(b) {
  return b.length >= PAK_SIZE && [0x20, 0x60, 0x80, 0xc0].some((o) => {
    const [a, c] = idSums(b, o); const d = u16(b, o + 30);
    return a !== 0 && u16(b, o + 28) === a && (d === c || (d ^ 0x0c) === c);
  });
}

function pakChains(pak, page, starts) {
  const seen = new Set();
  return starts.map((start) => {
    const pages = [];
    for (let p = start; p !== 1; p = u16(pak, page * 256 + p * 2)) {
      if (p < 5 || p > 127 || seen.has(p)) return null;
      seen.add(p); pages.push(p);
    }
    return pages;
  });
}
export function pakList(pak) {
  const notes = [];
  for (let i = 0; i < 16; i += 1) {
    const n = pak.slice(0x300 + i * 32, 0x320 + i * 32);
    if (n.slice(0, 4).some((v) => v) && u16(n, 6) >= 5 && u16(n, 6) < 128) notes.push(n);
  }
  let chains = pakChains(pak, 1, notes.map((n) => u16(n, 6)));
  if (chains.includes(null)) chains = pakChains(pak, 2, notes.map((n) => u16(n, 6)));
  if (chains.includes(null)) throw new SaveError('The Controller Pak index and its backup are both damaged.');
  return notes.map((note, i) => {
    const ext = pakText(note.slice(12, 16));
    return {
      name: text(note, 0, 4), title: pakText(note.slice(16, 32)) + (ext ? `.${ext}` : ''), size: `${chains[i].length} page${chains[i].length > 1 ? 's' : ''}`,
      note, data: concat(...chains[i].map((p) => pak.slice(p * 256, p * 256 + 256))),
    };
  });
}
export function pakBuild(entries, base) {
  const total = entries.reduce((n, e) => n + e.data.length / 256, 0);
  if (entries.length > 16) throw new SaveError('A Controller Pak holds at most 16 notes.');
  if (total > 123) throw new SaveError(`These notes need ${total} pages, but a Controller Pak holds 123.`);
  const pak = filled(PAK_SIZE);
  if (base && isPak(base)) pak.set(base.slice(0, 256));
  else {
    const id = filled(32);
    for (let i = 1; i < 12; i += 1) id[i] = Math.floor(Math.random() * 256);
    id[1] &= 0x3f; id[2] = 0; id[3] = 0; id[4] = 0; id[5] &= 7; id[8] &= 0xf;
    id[25] = 1; id[26] = 1;
    const [a, c] = idSums(id, 0); put16(id, 28, a); put16(id, 30, c);
    [0x20, 0x60, 0x80, 0xc0].forEach((o) => pak.set(id, o));
  }
  for (let p = 5; p < 128; p += 1) put16(pak, 256 + p * 2, 3);
  let at = 5;
  entries.forEach((e, i) => {
    const n = e.data.length / 256;
    const note = e.note.slice(); put16(note, 6, at); note[8] |= 2;
    pak.set(note, 0x300 + i * 32); pak.set(e.data, at * 256);
    for (let k = 0; k < n; k += 1) put16(pak, 256 + (at + k) * 2, k === n - 1 ? 1 : at + k + 1);
    at += n;
  });
  pak[257] = pak.slice(266, 512).reduce((s, v) => (s + v) & 0xff, 0);
  pak.copyWithin(512, 256, 512);
  return pak;
}

// ---------- GameCube memory card: 8 KB blocks; header, directory (x2), block map (x2), data ----------
const GC_BLOCK = 8192;
export const GC_SIZES = [524288, 1048576, 2097152, 4194304, 8388608, 16777216];
function gcSum(b, o, len) {
  let a = 0; let c = 0;
  for (let i = 0; i < len; i += 2) { const v = u16(b, o + i); a = (a + v) & 0xffff; c = (c + (v ^ 0xffff)) & 0xffff; }
  return [a === 0xffff ? 0 : a, c === 0xffff ? 0 : c];
}
const gcOk = (b, o, len, at) => { const [a, c] = gcSum(b, o, len); return u16(b, at) === a && u16(b, at + 2) === c; };
const gcSign = (b, o, len, at) => { const [a, c] = gcSum(b, o, len); put16(b, at, a); put16(b, at + 2, c); };
export const isGcCard = (b) => GC_SIZES.includes(b.length) && gcOk(b, 0, 0x1fc, 0x1fc);

function gcActive(card, blocks, counterAt, ok, what) {
  const good = blocks.filter((n) => ok(n * GC_BLOCK));
  if (!good.length) throw new SaveError(`Both copies of this card's ${what} are damaged.`);
  const count = (n) => (u16(card, n * GC_BLOCK + counterAt) << 16) >> 16;
  return good.sort((a, b) => count(b) - count(a))[0] * GC_BLOCK;
}
const gcDir = (card) => gcActive(card, [1, 2], 0x1ffa, (o) => gcOk(card, o, 0x1ffc, o + 0x1ffc), 'directory');
const gcMap = (card) => gcActive(card, [3, 4], 4, (o) => gcOk(card, o + 4, GC_BLOCK - 4, o), 'block map');

export function gcEntry(entry, data) {
  const jp = entry[3] === 0x4a;
  const at = ((entry[0x3c] << 24) | (entry[0x3d] << 16) | (entry[0x3e] << 8) | entry[0x3f]) >>> 0;
  const line = (o) => (o + 32 <= data.length ? text(data, o, 32, jp ? 'shift-jis' : 'windows-1252').trim() : '');
  const n = data.length / GC_BLOCK;
  return { name: `${text(entry, 4, 2)}-${text(entry, 0, 4)}-${text(entry, 8, 32)}`, title: [line(at), line(at + 32)].filter(Boolean).join(' — '), size: `${n} block${n > 1 ? 's' : ''}`, entry, data };
}
export function gcList(card) {
  const dir = gcDir(card); const map = gcMap(card);
  const max = card.length / GC_BLOCK;
  const list = [];
  for (let i = 0; i < 127; i += 1) {
    const e = card.slice(dir + i * 64, dir + i * 64 + 64);
    if (e.slice(0, 4).every((v) => v === 0xff)) continue;
    const blocks = [];
    for (let b = u16(e, 0x36); b !== 0xffff; b = u16(card, map + 10 + (b - 5) * 2)) {
      if (b < 5 || b >= max || blocks.includes(b)) throw new SaveError(`The block map is damaged for save "${text(e, 8, 32)}".`);
      blocks.push(b);
    }
    list.push(gcEntry(e, concat(...blocks.map((b) => card.slice(b * GC_BLOCK, (b + 1) * GC_BLOCK)))));
  }
  return list;
}
const gcSerial = (head) => [0, 4].map((k) => [0, 8, 16, 24].reduce((a, o) => (a ^ u32(head, o + k)) >>> 0, 0));
/** F-Zero GX and Phantasy Star Online store the card's serial number in their save and refuse other cards. */
function gcRelock(e, head) {
  const file = text(e.entry, 8, 32); const [a, b] = gcSerial(head);
  if (file === 'f_zero.dat' && e.data.length >= 4 * GC_BLOCK) {
    const d = e.data.slice(); put16(d, 0x2066, a >>> 16); put16(d, 0x7580, b >>> 16); put16(d, 0x2060, a); put16(d, 0x2200, b);
    let c = 0xffff; for (let i = 2; i < 4 * GC_BLOCK; i += 1) { c ^= d[i]; for (let k = 0; k < 8; k += 1) c = c & 1 ? (c >> 1) ^ 0x8408 : c >> 1; }
    put16(d, 0, ~c); return d;
  }
  if (/^PSO3?_SYSTEM$/.test(file) && e.data.length >= 2 * GC_BLOCK) {
    const d = e.data.slice(); put32(d, 0x2158, a); put32(d, 0x215c, b);
    let c = 0xdebb20e3; const end = 0x2164 + (file[3] === '3' ? 16 : 0);
    for (let i = 0x204c; i < end; i += 1) { c ^= d[i]; for (let k = 0; k < 8; k += 1) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; }
    put32(d, 0x2048, ~c); return d;
  }
  return e.data;
}
export function gcBuild(entries, base, size = 2097152) {
  const total = base ? base.length : size;
  const free = total / GC_BLOCK - 5;
  const used = entries.reduce((n, e) => n + e.data.length / GC_BLOCK, 0);
  if (used > free) throw new SaveError(`These saves need ${used} blocks, but this card size holds ${free}. Choose a bigger card.`);
  if (entries.length > 127) throw new SaveError('A GameCube card holds at most 127 saves.');
  let head;
  if (base) head = base.slice(0, GC_BLOCK);
  else {
    head = filled(GC_BLOCK, 0xff); head.fill(0, 0, 0x22);
    put16(head, 0x22, total / 131072);
    put16(head, 0x24, entries[0]?.entry[3] === 0x4a ? 1 : 0);
    gcSign(head, 0, 0x1fc, 0x1fc);
  }
  const dir = filled(GC_BLOCK, 0xff); const map = filled(GC_BLOCK);
  let at = 5;
  entries.forEach((e, i) => {
    const n = e.data.length / GC_BLOCK;
    const d = e.entry.slice(); put16(d, 0x36, at); put16(d, 0x38, n);
    dir.set(d, i * 64);
    for (let k = 0; k < n; k += 1) put16(map, 10 + (at + k - 5) * 2, k === n - 1 ? 0xffff : at + k + 1);
    at += n;
  });
  put16(dir, 0x1ffa, 0); gcSign(dir, 0, 0x1ffc, 0x1ffc);
  put16(map, 6, free - used); put16(map, 8, at - 1); gcSign(map, 4, GC_BLOCK - 4, 0);
  return concat(head, dir, dir, map, map, ...entries.map((e) => gcRelock(e, head)), filled((free - used) * GC_BLOCK, 0xff));
}
export function gciRead(b) {
  if (b.length < 64 + GC_BLOCK || (b.length - 64) % GC_BLOCK) throw new SaveError('This is not a GameCube .gci save: the size does not match whole 8 KB blocks.');
  return gcEntry(b.slice(0, 64), b.slice(64));
}
export const gciWrite = (e) => concat(e.entry, e.data);
// MaxDrive stores these 16-bit directory fields byte-swapped (see Dolphin's GCMemcardUtils).
const MAXDRIVE_FIELDS = [0x06, 0x2c, 0x2e, 0x30, 0x32, 0x34, 0x36, 0x38, 0x3a, 0x3c, 0x3e];
export function maxDriveSwap(entry) {
  const e = entry.slice();
  MAXDRIVE_FIELDS.forEach((o) => { [e[o], e[o + 1]] = [e[o + 1], e[o]]; });
  return e;
}
/** GameShark .gcs always records one block; the real count comes from the file size. Both writers follow Dolphin's. */
export function gcsWrite(e) { const h = filled(0x150); h.set(ascii('GCSAVE')); h.set(e.entry, 0x110); put16(h, 0x148, 1); return concat(h, e.data); }
export function savWrite(e) { const h = filled(0xc0); h.set(ascii('DATELGC_SAVE')); h.set(maxDriveSwap(e.entry), 0x80); return concat(h, e.data); }
/** Recompute header, directory and block map checksums after a hand edit. */
export function repairGc(card) {
  const out = card.slice();
  gcSign(out, 0, 0x1fc, 0x1fc);
  [1, 2].forEach((n) => gcSign(out, n * GC_BLOCK, 0x1ffc, n * GC_BLOCK + 0x1ffc));
  [3, 4].forEach((n) => gcSign(out, n * GC_BLOCK + 4, GC_BLOCK - 4, n * GC_BLOCK));
  return out;
}
