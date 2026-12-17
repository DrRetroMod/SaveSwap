// Small helpers shared by the system definitions.
import {
  SaveError, ascii, concat, crc32, deflate, filled, fmtSize, hasAt, inflate, isBlank, isPow2, put16, put32, resize, u16, u32,
} from './bytes.js';

export const K = 1024;
export const range = (lo, hi) => { const r = []; for (let n = lo; n <= hi; n *= 2) r.push(n); return r; };
export const choice = (id, label, list, value) => ({ id, label, choices: list, value: value ?? list[0]?.value });
export const sizeChoice = (sizes, current, label = 'File size') => choice('size', label, [...new Set([current, ...sizes])].sort((a, b) => a - b).map((n) => ({ value: n, label: fmtSize(n) })), current);
export const fileChoice = (id, label, hint) => ({ id, label, hint, type: 'file', value: null });
export const textChoice = (id, label, value, hint) => ({ id, label, hint, type: 'text', value });
export const romChoice = () => fileChoice('rom', 'Game ROM', 'This format ties a save to its game. The ROM is only read, never changed or copied into the save.');
export const needRom = (o) => o.rom || bad('Add the game’s ROM file first. This format stores details taken from it.');
export const entryChoice = (list) => choice('entry', 'Save to export', list.map((e, i) => ({ value: i, label: e.title ? `${e.title} (${e.name})` : e.name })), 0);
export const pick = (list, opts) => { const e = list[opts.entry ?? 0]; if (!e) throw new SaveError('This memory card is empty, so there is no single save to export.'); return e; };
export const one = (bytes, notes = []) => ({ files: [{ bytes }], notes });
export const bad = (msg) => { throw new SaveError(msg); };

// ---------- building blocks shared by cartridge systems ----------
export function raw({ id = 'raw', name, ext, usedBy, sizes, part = 'sram', ra = false, fill = 0xff }) {
  return {
    id, name, ext, usedBy, ra, kind: 'Emulator / cartridge dump', carries: [part],
    detect: (b) => (sizes.includes(b.length) ? 10 : 0),
    read(b) {
      if (!b.length || b.length > Math.max(...sizes)) bad(`${fmtSize(b.length)} is not a valid size for this system.`);
      return { parts: { [part]: b }, notes: sizes.includes(b.length) ? [] : [`${fmtSize(b.length)} is an unusual size for this system. Usual sizes: ${sizes.map(fmtSize).join(', ')}.`] };
    },
    options: (p) => [sizeChoice(sizes, p[part].length)],
    write: (p, o) => one(resize(p[part], Number(o.size ?? p[part].length), fill)),
  };
}
export const padded = (id, name, usedBy, min, fill = 0, part = 'sram') => ({
  id, name, ext: ['sav'], usedBy, kind: 'FPGA', carries: [part],
  detect: (b) => (b.length === min ? 8 : 0),
  read: (b) => ({ parts: { [part]: b }, notes: b.length === min ? [`MiSTer pads small saves to ${fmtSize(min)}. If the target needs the original size, choose it under File size.`] : [] }),
  write: (p) => one(p[part].length >= min ? p[part] : resize(p[part], min, fill)),
});
export const retron5 = (part = 'sram') => ({
  id: 'retron5', name: 'RetroN 5', ext: ['sav'], usedBy: 'Hyperkin RetroN 5', kind: 'Clone console', carries: [part],
  detect: (b) => (hasAt(b, 0, 'RTN5') ? 70 : 0),
  async read(b) {
    if (!hasAt(b, 0, 'RTN5')) bad('This is not a RetroN 5 save.');
    let d = b.slice(u32(b, 16, true));
    if (u16(b, 6, true) & 1) d = await inflate(d);
    if (d.length !== u32(b, 8, true) || crc32(d) !== u32(b, 20, true)) bad('This RetroN 5 save is damaged (checksum mismatch).');
    if (!isPow2(d.length)) { const tail = d.slice(-(2 ** (31 - Math.clz32(d.length & -d.length)))); if (isBlank(d.slice(0, d.length - tail.length))) d = tail; }
    return { parts: { [part]: d } };
  },
  async write(p) {
    const z = await deflate(p[part]); const h = filled(24);
    h.set(ascii('RTN5')); put16(h, 4, 1, true); put16(h, 6, 1, true);
    [p[part].length, z.length, 24, crc32(p[part])].forEach((v, i) => put32(h, 8 + i * 4, v, true));
    return one(concat(h, z));
  },
});
export const nsoRaw = (sizes, part = 'sram') => ({
  id: 'nso', name: 'Nintendo Switch Online', ext: ['sram'], usedBy: 'Switch Online classics apps', kind: 'Official service', carries: [part],
  detect: (b) => (sizes.includes(b.length) ? 5 : 0), read: (b) => ({ parts: { [part]: b } }), write: (p) => one(p[part]),
});
