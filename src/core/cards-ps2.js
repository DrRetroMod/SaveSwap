// PlayStation 2 memory card file system and single-save files. Works on card images without ECC.
// Layout facts: Ross Ridge's "PlayStation 2 Memory Card File System" and the public-domain mymc.
import { SaveError, aesBlock, ascii, concat, crc32, filled, hasAt, inflate, put16, put32, sha1, text, u16, u32 } from './bytes.js';
import { packLzari, unLzari } from './codecs.js';

const CL = 1024; const ENT = 512; const END = 0xffffffff; const FREE = 0x7fffffff; const USED = 0x80000000;
const DIR = 0x8427; const FILE = 0x8497;
const isDir = (e) => (u16(e, 0, true) & 0x20) !== 0; const isFile = (e) => (u16(e, 0, true) & 0x10) !== 0;
const round = (n, to) => Math.ceil(n / to) * to;
const nameOf = (e) => text(e, 0x40, 32, 'shift-jis');
const damaged = (what) => { throw new SaveError(`This PlayStation 2 ${what} is damaged.`); };

function dirent(mode, length, created, modified, name, attr = 0) {
  const e = filled(ENT);
  put16(e, 0, mode, true); put32(e, 4, length, true); e.set(created, 8); e.set(modified, 0x18); put32(e, 0x20, attr, true); e.set((typeof name === 'string' ? ascii(name) : name).slice(0, 32), 0x40);
  return e;
}
const now = () => { const d = new Date(Date.now() + 9 * 3600000); const t = filled(8); t.set([0, d.getUTCSeconds(), d.getUTCMinutes(), d.getUTCHours(), d.getUTCDate(), d.getUTCMonth() + 1]); put16(t, 6, d.getUTCFullYear(), true); return t; };
const when = (t) => (t.some((v) => v) ? t : now());

/** Two title lines live in icon.sys as Shift-JIS. */
function titleOf(files) {
  const sys = files.find((f) => nameOf(f.entry) === 'icon.sys')?.data;
  if (!sys || sys.length < 964 || !hasAt(sys, 0, 'PS2D')) return '';
  const raw = text(sys, 192, 68, 'shift-jis').normalize('NFKC'); const cut = text(sys.slice(192, 192 + Math.min(68, u16(sys, 6, true))), 0, 68, 'shift-jis').normalize('NFKC');
  return `${cut} ${raw.slice(cut.length)}`.replace(/\s+/g, ' ').trim();
}
const flat = (files) => files.flatMap((f) => (f.files ? flat(f.files) : [f.data]));
/** One save: a folder entry and its files. `data` is every file back to back, for comparing saves. */
export function ps2Entry(entry, files) {
  const data = concat(...flat(files)); const kb = Math.ceil(files.reduce((n, f) => n + round(f.data?.length || CL, CL), CL) / CL);
  return { name: nameOf(entry), title: titleOf(files), size: `${kb.toLocaleString('en-US')} KB`, entry, files, data };
}

// ---------- card file system ----------
function open(card) {
  const g = { card, clusters: u32(card, 0x30, true), first: u32(card, 0x34, true), end: u32(card, 0x38, true), root: u32(card, 0x3c, true) };
  if (u16(card, 0x28, true) !== 512 || u16(card, 0x2a, true) !== 2 || g.clusters * CL > card.length || g.first + g.end > g.clusters) throw new SaveError('This PlayStation 2 card is not formatted, or uses a layout this app does not know.');
  const fat = (n) => { const l1 = u32(card, 0x50 + (n >> 16) * 4, true); const l2 = u32(card, l1 * CL + ((n >> 8) & 255) * 4, true); if (l1 >= g.clusters || l2 >= g.clusters) damaged('card'); return l2 * CL + (n & 255) * 4; };
  g.get = (n) => u32(card, fat(n), true); g.put = (n, v) => put32(card, fat(n), v, true); g.at = (n) => (g.first + n) * CL;
  g.chain = (start, what) => {
    const list = []; const seen = new Set();
    for (let n = start; ;) {
      if (n >= g.end || seen.has(n)) damaged(what); seen.add(n); list.push(n);
      const v = g.get(n); if (v === END) return list; if (v < USED) damaged(what); n = v - USED;
    }
  };
  g.read = (start, size, what) => { if (!size) return new Uint8Array(0); const c = g.chain(start, what); if (c.length * CL < size) damaged(what); return concat(...c.map((n) => card.slice(g.at(n), g.at(n) + CL))).slice(0, size); };
  return g;
}
/** The root folder records its own length; every other folder's length is in its parent's entry. */
function readDir(g, start, count = u32(g.card, g.at(start) + 4, true), depth = 0) {
  if (depth > 8) damaged('card');
  const raw = g.read(start, count * ENT, 'card'); const out = [];
  for (let i = 2; i < count; i += 1) {
    const e = raw.slice(i * ENT, i * ENT + ENT); if (!(u16(e, 0, true) & 0x8000)) continue;
    const at = u32(e, 0x10, true);
    if (isDir(e)) out.push({ entry: e, files: readDir(g, at, u32(e, 4, true), depth + 1), start: at }); else if (isFile(e)) out.push({ entry: e, data: g.read(at, u32(e, 4, true), `save "${nameOf(e)}"`), start: at });
  }
  return out;
}
const rootOf = (card) => { const g = open(card); return readDir(g, g.root); };
export const ps2List = (card) => rootOf(card).filter((x) => x.files).map((x) => ps2Entry(x.entry, x.files));

/** Names of deleted saves whose folder entry is still there. They are only reported, never restored. */
export function ps2Deleted(card) {
  const g = open(card); const n = u32(card, g.at(g.root) + 4, true); const raw = g.read(g.root, n * ENT, 'card'); const out = [];
  for (let i = 2; i < n; i += 1) { const e = raw.slice(i * ENT, i * ENT + ENT); if (!(u16(e, 0, true) & 0x8000) && isDir(e) && nameOf(e)) out.push(nameOf(e)); }
  return out;
}
/** A formatted, empty 8 MB card. */
export function ps2Blank() {
  const c = filled(8 << 20, 0xff); const sb = c.subarray(0, 512); sb.fill(0);
  sb.set(ascii('Sony PS2 Memory Card Format 1.2.0.0'));
  [[0x28, 512], [0x2a, 2], [0x2c, 16], [0x2e, 0xff00]].forEach(([o, v]) => put16(sb, o, v, true));
  [[0x30, 8192], [0x34, 41], [0x38, 8135], [0x3c, 0], [0x40, 1023], [0x44, 1022], [0x50, 8], [0x154, 1024], [0x158, 256], [0x15c, 8], [0x160, END], [0x170, 8001]].forEach(([o, v]) => put32(sb, o, v, true));
  sb.fill(0xff, 0xd0, 0x150); sb.fill(0xff, 0x17c); sb[0x150] = 2; sb[0x151] = 0x2b;
  for (let i = 0; i < 32; i += 1) put32(c, 8 * CL + i * 4, 9 + i, true);
  for (let i = 0; i < 8192; i += 1) put32(c, 9 * CL + i * 4, FREE, true);
  const g = open(c); const t = now(); g.put(0, END);
  c.fill(0, g.at(0), g.at(1)); c.set(dirent(DIR, 2, t, t, '.'), g.at(0)); c.set(dirent(0xa426, 0, t, t, '..'), g.at(0) + ENT);
  return c;
}
export function ps2Build(entries, base) {
  const card = (base || ps2Blank()).slice(); const g = open(card);
  const old = readDir(g, g.root); const loose = old.filter((x) => !x.files); // files in the root, kept as they are
  const free = (start) => g.chain(start, 'card').forEach((n) => g.put(n, FREE));
  const drop = (list) => list.forEach((x) => { if (x.files) drop(x.files); if (x.files || x.data.length) free(x.start); });
  drop(old); g.chain(g.root, 'card').slice(1).forEach((n) => g.put(n, FREE)); g.put(g.root, END);
  let hint = 0;
  const take = (n, have = []) => {
    const list = have.slice();
    while (list.length < n) { while (hint < g.end && g.get(hint) !== FREE) hint += 1; if (hint >= g.end) throw new SaveError('These saves do not all fit on this PlayStation 2 card.'); list.push(hint); hint += 1; }
    list.forEach((c, i) => g.put(c, i === list.length - 1 ? END : (USED | list[i + 1]) >>> 0));
    return list;
  };
  const store = (list, data) => list.forEach((c, i) => { const s = data.subarray(i * CL, i * CL + CL); card.fill(0, g.at(c), g.at(c) + CL); card.set(s, g.at(c)); });
  function writeDir(list, clusters, dot, dotdot) {
    const t = filled((list.length + 2) * ENT); t.set(dot, 0); t.set(dotdot, ENT);
    list.forEach((x, i) => {
      const e = x.entry.slice(); put32(e, 0x14, 0, true);
      if (x.files) {
        const own = take(Math.ceil((x.files.length + 2) / 2)); put32(e, 4, x.files.length + 2, true); put32(e, 0x10, own[0], true);
        const a = dirent(DIR, 0, e.slice(8, 16), e.slice(0x18, 0x20), '.'); put32(a, 0x10, clusters[0], true); put32(a, 0x14, i + 2, true);
        writeDir(x.files, own, a, dirent(DIR, 0, e.slice(8, 16), e.slice(0x18, 0x20), '..'));
      } else {
        put32(e, 4, x.data.length, true);
        if (x.data.length) { const c = take(Math.ceil(x.data.length / CL)); put32(e, 0x10, c[0], true); store(c, x.data); } else put32(e, 0x10, END, true);
      }
      t.set(e, (i + 2) * ENT);
    });
    store(clusters, t);
  }
  const all = [...loose, ...entries]; const dot = card.slice(g.at(g.root), g.at(g.root) + ENT); const dotdot = card.slice(g.at(g.root) + ENT, g.at(g.root) + CL);
  put32(dot, 4, all.length + 2, true);
  writeDir(all, take(Math.ceil((all.length + 2) / 2), [g.root]), dot, dotdot);
  return card;
}

// ---------- single saves ----------
const plain = (e) => { if (e.files.some((f) => f.files)) throw new SaveError('This save has folders inside it, which single-save files cannot hold. Keep it as a whole card.'); return e.files; };
const b64 = (b, o, n) => b.slice(o, o + n);
const fileEntry = (mode, data, created, modified, name) => ({ entry: dirent(mode | 0x8000, data.length, when(created), when(modified), name), data });

export const isPsu = (b) => b.length >= 1536 && isDir(b) && u32(b, 4, true) >= 2 && b[512 + 0x40] === 0x2e && b[512 + 0x41] === 0 && hasAt(b, 1024 + 0x40, '..\0');
export function psuRead(b) {
  if (!isPsu(b)) throw new SaveError('This is not a PlayStation 2 .psu save.');
  const files = []; let o = 1536;
  for (let i = u32(b, 4, true) - 2; i > 0; i -= 1) {
    const e = b.slice(o, o + ENT); const n = u32(e, 4, true); o += ENT;
    if (!isFile(e) || o + n > b.length) damaged('save');
    files.push({ entry: e, data: b.slice(o, o + n) }); o += round(n, CL);
  }
  return ps2Entry(b.slice(0, ENT), files);
}
export function psuWrite(e) {
  const files = plain(e); const head = e.entry.slice(); put32(head, 4, files.length + 2, true); put32(head, 0x10, 0, true); put32(head, 0x14, 0, true);
  const t = head.slice(8, 16); const dots = ['.', '..'].map((n) => dirent(DIR, 0, t, t, n));
  return concat(head, ...dots, ...files.flatMap((f) => { const d = f.entry.slice(); put32(d, 4, f.data.length, true); put32(d, 0x10, 0, true); put32(d, 0x14, 0, true); return [d, f.data, filled(round(f.data.length, CL) - f.data.length)]; }));
}
export const isMax = (b) => hasAt(b, 0, 'Ps2PowerSave');
export function maxRead(b) {
  if (!isMax(b)) throw new SaveError('This is not an Action Replay MAX save.');
  const raw = unLzari(b.slice(0x5c), u32(b, 0x58, true)); const t = now(); const files = []; let o = 0;
  for (let i = u32(b, 0x54, true); i > 0; i -= 1) {
    const n = u32(raw, o, true); const name = b64(raw, o + 4, 32); o += 36; if (o + n > raw.length) damaged('save');
    files.push(fileEntry(FILE, raw.slice(o, o + n), t, t, name)); o = round(o + n + 8, 16) - 8;
  }
  return ps2Entry(dirent(DIR, files.length + 2, t, t, b64(b, 0x10, 32)), files);
}
export function maxWrite(e) {
  const files = plain(e); const body = []; let at = 0;
  files.forEach((f) => { const h = filled(36); put32(h, 0, f.data.length, true); h.set(f.entry.slice(0x40, 0x60), 4); const end = at + 36 + f.data.length; const next = round(end + 8, 16) - 8; body.push(h, f.data, filled(next - end)); at = next; });
  const packed = packLzari(concat(...body)); const h = filled(0x5c);
  h.set(ascii('Ps2PowerSave')); h.set(e.entry.slice(0x40, 0x60), 0x10); h.set(ascii(e.title.replace(/[^\x20-\x7e]/g, '')).slice(0, 32), 0x30);
  put32(h, 0x50, packed.length + 4, true); put32(h, 0x54, files.length, true); put32(h, 0x58, at, true); put32(h, 12, crc32(concat(h, packed)), true);
  return concat(h, packed);
}
const CBS_KEY = Uint8Array.from('00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000'.match(/../g), (x) => parseInt(x, 16));
export const isCbs = (b) => hasAt(b, 0, 'CFU\0');
export async function cbsRead(b) {
  if (!isCbs(b)) throw new SaveError('This is not a CodeBreaker save.');
  const body = b.slice(u32(b, 8, true)); const s = CBS_KEY.slice(); let j = 0;
  for (let k = 0; k < body.length; k += 1) { const i = (k + 1) & 255; j = (j + s[i]) & 255; [s[i], s[j]] = [s[j], s[i]]; body[k] ^= s[(s[i] + s[j]) & 255]; }
  const raw = await inflate(body); const files = []; let o = 0;
  while (o + 64 <= raw.length) {
    const n = u32(raw, o + 16, true); if (o + 64 + n > raw.length) damaged('save');
    files.push(fileEntry(u16(raw, o + 20, true) || FILE, raw.slice(o + 64, o + 64 + n), b64(raw, o, 8), b64(raw, o + 8, 8), b64(raw, o + 32, 32))); o += 64 + n;
  }
  return ps2Entry(dirent(DIR, files.length + 2, when(b64(b, 0x34, 8)), when(b64(b, 0x3c, 8)), b64(b, 0x14, 32)), files);
}
export const isSps = (b) => u32(b, 0, true) === 13 && hasAt(b, 4, 'SharkPortSave') && u32(b, 17, true) !== 0xf0000;
export function spsRead(b) {
  if (!isSps(b)) throw new SaveError('This is not a PlayStation 2 SharkPort or X-Port save.');
  let o = 21; for (let i = 0; i < 3; i += 1) o += 4 + u32(b, o, true); o += 4;
  const one = () => {
    const size = u16(b, o, true); if (size < 98 || o + size > b.length) damaged('save');
    const r = { name: b64(b, o + 2, 32), n: u32(b, o + 66, true), mode: u16(b, o + 78), created: b64(b, o + 82, 8), modified: b64(b, o + 90, 8) }; o += size; return r;
  };
  const d = one(); const files = [];
  for (let i = d.n - 2; i > 0; i -= 1) { const f = one(); if (o + f.n > b.length) damaged('save'); files.push(fileEntry(f.mode, b.slice(o, o + f.n), f.created, f.modified, f.name)); o += f.n; }
  return ps2Entry(dirent(DIR, files.length + 2, when(d.created), when(d.modified), d.name), files);
}

// PS3 .psv holding a PS2 save (type 2).
const K2 = Uint8Array.of(0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00);
const V2 = Uint8Array.of(0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00);
export function psv2Sign(b) {
  const seed = filled(32); seed.set(b.slice(8, 28)); const salt = filled(64);
  salt.set(aesBlock(seed.slice(0, 16), K2, true).map((v, i) => v ^ V2[i])); salt.set(aesBlock(seed.slice(16), K2, true).map((v, i) => v ^ seed[i]).slice(0, 4), 16);
  const clean = b.slice(); clean.fill(0, 0x1c, 0x30);
  return sha1(concat(salt.map((v) => v ^ 0x5c), sha1(concat(salt.map((v) => v ^ 0x36), clean))));
}
export const isPsv2 = (b) => hasAt(b, 0, '\0VSP') && b[0x3c] === 2;
export function psv2Read(b) {
  if (!isPsv2(b)) throw new SaveError('This is not a PlayStation 2 .psv save.');
  const files = [];
  for (let i = 0, o = 0xa0; i < u32(b, 0x64, true); i += 1, o += 60) { const n = u32(b, o + 16, true); const at = u32(b, o + 56, true); if (at + n > b.length) damaged('save'); files.push(fileEntry(u32(b, o + 20, true), b.slice(at, at + n), b64(b, o, 8), b64(b, o + 8, 8), text(b, o + 24, 32))); }
  return ps2Entry(dirent(DIR, files.length + 2, b64(b, 0x68, 8), b64(b, 0x70, 8), text(b, 0x80, 32)), files);
}
export function psv2Write(e) {
  const files = plain(e); const h = filled(0xa0 + files.length * 60); let at = h.length; const place = new Map();
  h.set([0, 0x56, 0x53, 0x50]); h.set(Uint8Array.from({ length: 20 }, (_, i) => i + 1), 8); put32(h, 0x38, 0x2c, true); put32(h, 0x3c, 2, true);
  h.set(e.entry.slice(8, 16), 0x68); h.set(e.entry.slice(0x18, 0x20), 0x70); put32(h, 0x78, files.length + 2, true); put32(h, 0x7c, u16(e.entry, 0, true) | 0x8000, true); h.set(e.entry.slice(0x40, 0x60), 0x80);
  files.forEach((f, i) => {
    const o = 0xa0 + i * 60; h.set(f.entry.slice(8, 16), o); h.set(f.entry.slice(0x18, 0x20), o + 8); put32(h, o + 16, f.data.length, true); put32(h, o + 20, u16(f.entry, 0, true), true); h.set(f.entry.slice(0x40, 0x60), o + 24); put32(h, o + 56, at, true);
    place.set(nameOf(f.entry), [at, f.data.length]); at += f.data.length;
  });
  const sys = files.find((f) => nameOf(f.entry) === 'icon.sys')?.data;
  if (!sys || sys.length < 964) throw new SaveError('This save has no icon.sys, which a PS3 needs. Use the .psu format instead.');
  put32(h, 0x40, files.reduce((n, f) => n + ENT + round(f.data.length, CL), 1536), true);
  ['icon.sys', text(sys, 260, 64), text(sys, 324, 64), text(sys, 388, 64)].forEach((n, i) => { const [p, s] = place.get(n) || [0, 0]; put32(h, 0x44 + i * 8, p, true); put32(h, 0x48 + i * 8, s, true); });
  put32(h, 0x64, files.length, true);
  const out = concat(h, ...files.map((f) => f.data)); out.set(psv2Sign(out), 0x1c);
  return out;
}

// ---------- PCSX2 folder memory cards ----------
// Each save is a real folder. `_pcsx2_` files next to the data hold what a normal file system cannot: the original directory entries, order and times.
const OWN = /(^|\/)_pcsx2_/; const ROOT = '_pcsx2_superblock';
export const isPcsx2Folder = (names) => names.some((n) => n.split('/').pop() === ROOT);
/** PCSX2 stores the card's own clock (Japan time) as if it were UTC, so no time zone is applied here. */
const stamp = (t) => Math.max(0, Math.floor(Date.UTC(u16(t, 6, true), t[5] - 1, t[4], t[3], t[2], t[1]) / 1000) || 0);
const unstamp = (s) => { const d = new Date(s * 1000); const t = filled(8); t.set([0, d.getUTCSeconds(), d.getUTCMinutes(), d.getUTCHours(), d.getUTCDate(), d.getUTCMonth() + 1]); put16(t, 6, d.getUTCFullYear(), true); return t; };
function readIndex(b) {
  const out = new Map(); let key = null; const set = (k, s) => { const o = out.get(k) || {}; for (const m of s.matchAll(/(order|timeCreated|timeModified)\s*:\s*(-?\d+)/g)) o[m[1]] = Number(m[2]); out.set(k, o); };
  if (b) new TextDecoder().decode(b).split(/\r?\n/).forEach((line) => { const m = line.match(/^(?:"([^"]+)"|'([^']+)'|([^\s'"{][^:]*)):\s*(\{.*)?$/); if (m) { key = m[1] || m[2] || m[3]; set(key, m[4] || ''); } else if (key && /^\s+\w/.test(line)) set(key, line); });
  return out;
}
/** Characters the PS2 allows but Windows does not, replaced the way PCSX2 does it. */
const cleanName = (n) => n.replace(/[\\/%:|"<>\x00-\x1f]/g, '_').replace(/[ .]+$/, (x) => '_'.repeat(x.length));
export function ps2FromFolder(all) {
  const roots = all.filter((f) => f.name.split('/').pop() === ROOT); if (!roots.length) throw new SaveError('This is not a PCSX2 folder memory card: “_pcsx2_superblock” is missing.');
  if (roots.length > 1) throw new SaveError(`This folder holds ${roots.length} memory cards. Open one of them at a time.`);
  if (!hasAt(roots[0].data, 0, 'Sony PS2 Memory Card Format')) throw new SaveError('This PCSX2 folder memory card has not been formatted yet.');
  const top = roots[0].name.slice(0, -ROOT.length); const files = new Map(all.filter((f) => f.name.startsWith(top)).map((f) => [f.name.slice(top.length), f.data])); const names = [...files.keys()];
  const t = now(); let loose = 0; let gone = 0;
  const entryOf = (meta, mode, name, at) => (meta?.length >= 0x60 ? (() => { const e = filled(ENT); e.set(meta.slice(0, ENT)); return e; })() : dirent(mode, 0, at?.timeCreated ? unstamp(at.timeCreated) : t, at?.timeModified ? unstamp(at.timeModified) : t, name));
  const walk = (dir, depth) => {
    if (depth > 8) damaged('card');
    const here = names.filter((n) => n.startsWith(dir)); const index = readIndex(files.get(`${dir}_pcsx2_index`)); const kids = [...new Set(here.map((n) => n.slice(dir.length)).filter((n) => n.includes('/')).map((n) => n.split('/')[0]))].filter((n) => !OWN.test(n));
    const dirs = kids.map((n) => folder(`${dir}${n}/`, n, depth + 1));
    const own = here.map((n) => n.slice(dir.length)).filter((n) => !n.includes('/')); gone += own.filter((n) => n.startsWith('_pcsx2_deleted_')).length;
    const list = own.filter((n) => !OWN.test(n)); if (!dir) { loose += list.length; return dirs; }
    const order = (n) => index.get(n)?.order ?? -1; list.sort((a, b) => order(a) - order(b));
    return [...dirs, ...list.map((n) => { const data = files.get(dir + n); return { entry: entryOf(files.get(`${dir}_pcsx2_meta/${n}`), FILE, n, index.get(n)), data }; })];
  };
  const folder = (dir, n, depth) => { const index = readIndex(files.get(`${dir}_pcsx2_index`)); return { entry: entryOf(files.get(`${dir}_pcsx2_meta_directory`), DIR, n, index.get('$ROOT') || index.get('%ROOT')), files: walk(dir, depth) }; };
  const entries = walk('', 0).map((x) => ps2Entry(x.entry, x.files));
  return { entries, notes: [...(loose ? [`${loose} file${loose > 1 ? 's' : ''} outside any save folder ${loose > 1 ? 'were' : 'was'} left out, as PCSX2 does.`] : []), ...(gone ? [`PCSX2 kept ${gone} deleted item${gone > 1 ? 's' : ''} in this folder. ${gone > 1 ? 'They were' : 'It was'} not brought back.`] : [])] };
}
export function ps2ToFolder(entries) {
  const out = [{ name: ROOT, data: ps2Blank().slice(0, 8192) }]; const seen = new Set(); const quote = (n) => (/^[\w$][\w.$-]*$/.test(n) ? n : `"${n}"`);
  const times = (e) => `timeCreated: ${stamp(e.slice(8, 16))}, timeModified: ${stamp(e.slice(0x18, 0x20))}`;
  const claim = (path) => { if (seen.has(path.toLowerCase())) throw new SaveError(`Two items would both be called “${path}” in a folder memory card. Use a card image instead.`); seen.add(path.toLowerCase()); return path; };
  const add = (dir, e) => {
    const at = claim(`${dir}${cleanName(nameOf(e.entry))}`); out.push({ name: `${at}/_pcsx2_meta_directory`, data: e.entry }); let n = 0; const index = [`$ROOT: {${times(e.entry)}}`];
    e.files.forEach((f) => { if (f.files) { add(`${at}/`, f); return; } const name = cleanName(nameOf(f.entry)); claim(`${at}/${name}`); n += 1; index.push(`${quote(name)}: {order: ${n}, ${times(f.entry)}}`); out.push({ name: `${at}/${name}`, data: f.data }, { name: `${at}/_pcsx2_meta/${name}`, data: f.entry }); });
    out.push({ name: `${at}/_pcsx2_index`, data: new TextEncoder().encode(`${index.join('\n')}\n`) });
  };
  entries.forEach((e) => add('', e)); return out;
}
