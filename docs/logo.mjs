// The logo: a save with two arrows going around it. Everything that shows it is made from the shapes here.
// `node docs/logo.mjs` writes the SVG files, the Android icon and the ones in the app’s header and start screen. `node docs/logo.mjs out.png` draws the Mac icon.
import { readFileSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

// The titles for the README, and the gap and text beside the icon in style.css, use the same sizes as CoverRelay, DropRelay and FolderTree. Change them together.
const DARK = '#1B1A1F'; const SAVE = '#FF8A1F'; const ARROWS = '#FFFFFF';
// Shows the edge of the tile on a dark page.
const EDGE = '<rect class="edge" x=".5" y=".5" width="95" height="95" rx="20.5" fill="none" stroke="#37363E"/>';
// All in a square of 96. The ring piece runs clockwise from FROM to TO (degrees), then ends in a head.
const MID = 48; const R = 35; const W = 7; const FROM = -158; const TO = -42; const HEAD = 19; const TIP = 29; const K = 0.6; const CARD = [49, 48];
const polar = (r, a) => [MID + r * Math.cos((a * Math.PI) / 180), MID + r * Math.sin((a * Math.PI) / 180)]; const turn = ([x, y]) => [96 - x, 96 - y];
const n = (v) => String(+v.toFixed(2)); const p = (q) => q.map(n).join(' ');
const head = [polar(R + HEAD / 2, TO), polar(R, TO + TIP), polar(R - HEAD / 2, TO)];
const ring = (t) => `M${p(t(polar(R + W / 2, FROM)))}A${n(R + W / 2)} ${n(R + W / 2)} 0 0 1 ${p(t(polar(R + W / 2, TO)))}L${head.map((q) => p(t(q))).join('L')}L${p(t(polar(R - W / 2, TO)))}A${n(R - W / 2)} ${n(R - W / 2)} 0 0 0 ${p(t(polar(R - W / 2, FROM)))}Z`;
const place = ([x, y]) => [MID + (x - CARD[0]) * K, MID + (y - CARD[1]) * K]; const shape = (list) => `M${list.map((q) => p(place(q))).join('L')}Z`;
const arrows = ring((q) => q) + ring(turn); const save = shape([[28, 20], [56, 20], [70, 34], [70, 76], [28, 76]]) + shape([[38, 52], [38, 66], [60, 66], [60, 52]]);

// ---------- pictures ----------
const side = (a, b, x, y) => (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]);
const isArrow = (x, y) => {
  const r = Math.hypot(x - MID, y - MID); const a = (Math.atan2(y - MID, x - MID) * 180) / Math.PI; if (Math.abs(r - R) <= W / 2 && a >= FROM && a <= TO) return true;
  const s = head.map((q, i) => side(q, head[(i + 1) % 3], x, y)); return s.every((v) => v >= 0) || s.every((v) => v <= 0);
};
const isSave = (u, v) => { const x = CARD[0] + (u - MID) / K; const y = CARD[1] + (v - MID) / K; return x >= 28 && x <= 70 && y >= 20 && y <= 76 && !(x > 56 && x - 56 > y - 20) && !(x > 38 && x < 60 && y > 52 && y < 66); };
const isTile = (x, y) => { const r = 21; const dx = Math.max(r - x, x - (96 - r), 0); const dy = Math.max(r - y, y - (96 - r), 0); return dx * dx + dy * dy <= r * r; };
const rgb = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)); const [D, S, A] = [DARK, SAVE, ARROWS].map(rgb);
/** The icon as RGBA. `edge` is the empty part on each side, from 0 to 1. */
export function draw(size, edge = 0) {
  const px = new Uint8Array(size * size * 4); const N = 4; const at = (v) => ((v / size - edge) * 96) / (1 - 2 * edge);
  for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) {
    const sum = [0, 0, 0]; let a = 0;
    for (let j = 0; j < N; j += 1) for (let i = 0; i < N; i += 1) { const u = at(x + (i + 0.5) / N); const v = at(y + (j + 0.5) / N); if (!isTile(u, v)) continue; a += 1; const c = isSave(u, v) ? S : isArrow(u, v) || isArrow(96 - u, 96 - v) ? A : D; for (let k = 0; k < 3; k += 1) sum[k] += c[k]; }
    const o = (y * size + x) * 4; if (a) for (let k = 0; k < 3; k += 1) px[o + k] = Math.round(sum[k] / a); px[o + 3] = Math.round((a * 255) / (N * N));
  }
  return px;
}
const crcTable = Array.from({ length: 256 }, (_, i) => { let c = i; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const v of b) c = crcTable[(c ^ v) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
export function png(size, edge) {
  const px = draw(size, edge); const rows = Buffer.alloc(size * (size * 4 + 1)); for (let y = 0; y < size; y += 1) rows.set(px.subarray(y * size * 4, (y + 1) * size * 4), y * (size * 4 + 1) + 1);
  const chunk = (type, data) => { const b = Buffer.alloc(data.length + 12); b.writeUInt32BE(data.length, 0); b.write(type, 4, 'latin1'); data.copy(b, 8); b.writeUInt32BE(crc(b.subarray(4, data.length + 8)), data.length + 8); return b; };
  const top = Buffer.alloc(13); top.writeUInt32BE(size, 0); top.writeUInt32BE(size, 4); top.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]), chunk('IHDR', top), chunk('IDAT', deflateSync(rows, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

// ---------- files ----------
if (process.argv[1]?.endsWith('logo.mjs')) {
  if (process.argv[2]) writeFileSync(process.argv[2], png(1024, 100 / 1024));
  else {
    const file = (f) => new URL(`../${f}`, import.meta.url); const edit = (f, from, to) => { const s = readFileSync(file(f), 'utf8'); if (!from.test(s)) throw new Error(`${f}: no place for the logo`); writeFileSync(file(f), s.replace(from, to)); };
    const tile = `<rect width="96" height="96" rx="21" fill="${DARK}"/><path fill="${ARROWS}" d="${arrows}"/><path fill="${SAVE}" fill-rule="evenodd" d="${save}"/>`;
    writeFileSync(file('docs/logo.svg'), `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 96 96"><title>SaveSwap</title>${tile}</svg>\n`);
    for (const f of ['docs/title-light.svg', 'docs/title-dark.svg']) edit(f, /<rect width="96".*?(?=<text)/, tile + (f.includes('dark') ? EDGE : ''));
    const path = (c, d, more = '') => `<path android:fillColor="${c}"${more} android:pathData="${d}"/>`;
    edit('android/res/drawable/card.xml', /<group.*<\/group>/s, `<group android:translateX="24" android:translateY="24" android:pivotX="48" android:pivotY="48" android:scaleX="0.92" android:scaleY="0.92">${path(ARROWS, arrows)}${path(SAVE, save, ' android:fillType="evenOdd"')}</group>`);
    edit('src/ui/index.html', /(?<=<div id="splash".*?<svg [^>]*>).*?(?=<\/svg><b>)/, tile);
    edit('src/ui/index.html', /(?<=<h1>)<svg .*?<\/svg>/s, `<svg viewBox="0 0 96 96" aria-hidden="true">${tile}</svg>`);
  }
}
