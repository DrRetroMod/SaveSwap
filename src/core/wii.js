// Wii data.bin saves (the files in private/wii/title on an SD card). Read only: a Wii accepts only files signed by a Wii.
import { SaveError, concat, filled, hasAt, put16, text, u16, u32 } from './bytes.js';
import { aesCbc } from './codecs.js';
import { has, lacksText, secret } from './keys.js';

export const isWii = (b) => b.length > 0xf140 && u32(b, 0xf0c0) === 0x70 && hasAt(b, 0xf0c4, 'Bk');
export const wiiGame = (b) => text(b, 0xf0c0 + 0x64, 4);
const wiiNames = (b) => { const r = []; let o = 0xf0c0 + 0x80; for (let i = u32(b, 0xf0cc); i > 0 && o + 0x80 <= b.length && u32(b, o) === 0x03adf17e; i -= 1) { const folder = b[o + 10] === 2; if (!folder) r.push(text(b, o + 0xb, 64)); o += 0x80 + (folder ? 0 : Math.ceil(u32(b, o + 4) / 64) * 64); } return r; };
export function wiiRead(b) {
  if (!isWii(b)) throw new SaveError('This is not a Wii data.bin save.');
  // The names of the files are not locked, so without the key the app can still say which one to look for.
  if (!has('wii')) { const names = wiiNames(b); throw new SaveError(`${names.length ? `This save holds ${names.slice(0, 4).join(', ')}${names.length > 4 ? ' and more' : ''}. ` : ''}${lacksText('wii')}`); }
  // The real start value only changes the first 16 bytes of this header, which are not used here.
  const top = aesCbc(b.slice(0, 0x80), secret('wii'), filled(16), true);
  let name = ''; for (let o = 0x40; o < 0x80; o += 2) { const c = u16(top, o); if (!c) break; name += String.fromCharCode(c); }
  const files = []; let o = 0xf0c0 + 0x80;
  for (let i = u32(b, 0xf0cc); i > 0; i -= 1) {
    if (u32(b, o) !== 0x03adf17e) throw new SaveError('This Wii save is damaged.');
    const size = u32(b, o + 4); const type = b[o + 10]; const path = text(b, o + 0xb, 64); const iv = b.slice(o + 0x50, o + 0x60); o += 0x80;
    if (type === 2) { files.push({ name: path, folder: true }); continue; }
    const padded = Math.ceil(size / 64) * 64; if (o + size > b.length) throw new SaveError('This Wii save is cut short.');
    const body = b.slice(o, o + padded); files.push({ name: path, data: aesCbc(body.length % 16 ? concat(body, filled(16 - (body.length % 16))) : body, secret('wii'), iv, true).slice(0, size) }); o += padded;
  }
  return { title: name, game: wiiGame(b), files };
}
/** The save file inside a Virtual Console game. */
export function wiiVc(b) {
  const w = wiiRead(b); const list = w.files.filter((f) => f.data);
  const f = list.find((x) => /savedata\.bin$/i.test(x.name)) || list.filter((x) => !/banner|tpl|icon/i.test(x.name)).sort((x, y) => y.data.length - x.data.length)[0];
  if (!f) throw new SaveError('This Wii save holds no game save file.');
  return { ...w, data: f.data };
}
/** Virtual Console save files that are already unlocked, as Dolphin keeps them. One test per kind of game, by the first letter of the game ID. */
export const UNLOCKED = {
  F: (b) => b.length === 8256 && hasAt(b, 0, 'EBDM'),
  N: (b, name) => [16, 32, 48, 128, 256].includes(b.length / 1024) && /(^|\/)(RAM|EEP|FLA)_[0-9A-Z]{4}(\.\w+)?$/.test(name),
  L: (b) => hasAt(b, 0, 'VCSD'), M: (b) => hasAt(b, 0, 'VCSD'), P: (b) => b.length === 8224 && hasAt(b, 0, '$PCE'),
};
/** PC Engine saves are scrambled: each 4 bytes are XORed with the inverse of the 4 scrambled bytes before them. */
export function wiiPce(d) {
  const body = d.slice(16, -16); const out = new Uint8Array(body.length);
  for (let i = 0; i < body.length; i += 1) out[i] = body[i] ^ (i < 4 ? d[4 + i] : ~body[i - 4] & 255);
  if (!hasAt(out, 0, 'HUBM')) throw new SaveError('This Wii PC Engine save could not be unscrambled.');
  const r = out.slice(0, 2048); put16(r, 4, 0x8800, true); return r;
}
export function wiiSega(d) {
  const find = (s, from) => { for (let i = from; i < Math.min(d.length - s.length, from + 64); i += 1) if (hasAt(d, i, s)) return i + s.length; return -1; };
  let o = find('VCSD', 0); if (o < 0) throw new SaveError('This Wii Sega save uses an unknown layout.');
  o = find('SRAM', o); let size = u32(d, o, true); o += 4;
  if (hasAt(d, o, 'compound data\0\0\0')) { o = find('SRAM', o + 16) + 4; size = u32(d, o, true); o += 4; }
  if (o < 8 || o + size > d.length) throw new SaveError('This Wii Sega save is damaged.');
  return d.slice(o, o + size);
}
