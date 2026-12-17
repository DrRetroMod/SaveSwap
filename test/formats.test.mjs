// Every save here is made up in code, so no game data is stored in this project.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ascii, concat, crc32, deflate, filled, hex, put16, put32, rzip, same, sha1, swapBytes, unRzip } from '../src/core/bytes.js';
import { gcBuild, gcEntry, gcList, pakBuild, pakList, repairGc } from '../src/core/cards-nintendo.js';
import { SAT_CART, SAT_INTERNAL, saturnBlank, saturnBuild, saturnEntry, saturnList, scdBlank, scdResize, vmuBuild, vmuList } from '../src/core/cards-sega.js';
import { ps1Build, ps1Deleted, ps1List, ps2AddEcc, repairPs1 } from '../src/core/cards-sony.js';
import { maxRead, maxWrite, ps2Blank, ps2Build, ps2Deleted, ps2Entry, ps2List } from '../src/core/cards-ps2.js';
import { isSarooCart, sarooCartBuild, sarooCartList, scdBuild, scdList } from '../src/core/cards-sega2.js';
import { aesCbc, packLzari, sha256, unLzari, unLzo, lzo, zipList, zipStore } from '../src/core/codecs.js';
import { diff, findAll, patchApply, patchText, sums, toBytes } from '../src/core/edit.js';
import { pspDecrypt, pspEncrypt, sfoCheck } from '../src/core/psp.js';
import { KEY_GROUPS, findKeys, has, keyState, savedKeys, setKeys } from '../src/core/keys.js';
import { convert, detect, optionsFor, read, targets, unwrap, verify, write } from '../src/core/convert.js';
import { commonSystems, convertMany, inspect } from '../src/core/batch.js';
import { buildReport, reportText } from '../src/core/report.js';
import { foreignState } from '../src/core/refuse.js';
import { INFO } from '../src/core/folders.js';
import { guarded, pfdOpen, pfdSeal } from '../src/core/ps3.js';
import { isDisk, stfsRead, xboxSaves } from '../src/core/xbox.js';
import { SYSTEMS, cardViews, getSystem } from '../src/core/systems.js';
import * as clk from '../src/core/clocks.js';
import { gbClock, gbRegs } from '../src/core/clocks.js';
import { ngpBlocks, ngpPack } from '../src/core/ngp.js';
import { ipsApply, ipsMake, upsApply, upsMake } from '../src/core/patches.js';

// Repeatable noise that never looks blank or doubled.
const noise = (n, seed = 1) => { let s = seed; return Uint8Array.from({ length: n }, () => { s = (Math.imul(s, 1103515245) + 12345) >>> 0; return (s >>> 16) & 0xff; }); };
const put = (b, at, s) => { b.set(typeof s === 'string' ? ascii(s) : s, at); return b; };

const ps1Save = (name, blocks, seed) => ({ name, data: put(noise(8192 * blocks, seed), 0, 'SC\x11\x01') });
const gcSave = (file, blocks, seed) => {
  const e = filled(64, 0xff); put(e, 0, 'GTSE01'); e.fill(0, 8, 0x40); put(e, 8, file); put16(e, 0x38, blocks); put32(e, 0x2c, 0); put32(e, 0x3c, 0);
  return gcEntry(e, put(noise(8192 * blocks, seed), 0, put(filled(64), 0, 'Test game')));
};
const vmuSave = (file, blocks, seed) => {
  const entry = filled(32); entry[0] = 0x33; put(entry, 4, file.padEnd(12)); put16(entry, 0x18, blocks, true);
  const data = put(noise(512 * blocks, seed), 0, 'TEST SAVE'); put16(data, 0x40, 1, true); put32(data, 0x48, 512, true); return { entry, data };
};
const pakSave = (code, pages, seed) => { const note = filled(32); put(note, 0, code); put(note, 4, '01'); note[8] = 2; note.set([0x1a, 0x1b, 0x1c], 16); return { note, data: noise(256 * pages, seed) }; };
const satSave = (file, size, seed) => { const h = filled(30); put(h, 0, file); put(h, 12, 'comment'); put32(h, 22, 1000000); put32(h, 26, size); return saturnEntry(h, noise(size, seed)); };
const scd = put(scdBlank(8192), 64, noise(600));
const sat = saturnBuild([satSave('SAVE_01', 300, 2), satSave('SAVE_02', 9000, 3)], null, SAT_INTERNAL);
const ps2 = put(noise(8 << 20, 4), 0, 'Sony PS2 Memory Card Format 1.2.0.0');
const pce = put(filled(2048), 0, 'HUBM'); pce.set([0, 0x88, 0x10, 0x80], 4); pce.set(noise(300), 16);
const sram = put(noise(32768, 5), 0x20, 'F-ZERO X');

// Made-up console keys: the real ones are not part of this project. Locking and unlocking must work with any key.
const SIZE = { ps3gen: 20, ps3sfo: 20, cbs: 256 }; const fakeKeys = Object.fromEntries(KEY_GROUPS.flatMap((g) => Object.keys(g.keys)).map((id, i) => [id, noise(SIZE[id] || 16, 500 + i)])); setKeys(fakeKeys);
// A made-up GBA/GB/NES ROM and PSP folder, for formats that take details from them.
const rom = put(noise(65536, 99), 0, 'COPYRIGHT BY SNK CORPORATION');
const key = noise(16, 98);
const ps2One = () => { const e = filled(512); put16(e, 0, 0x8427, true); put(e, 0x40, 'BESLES-12345TEST'); const f = filled(512); put16(f, 0, 0x8497, true); put32(f, 4, 3000, true); put(f, 0x40, 'data.bin'); const g = f.slice(); g.fill(0, 0x40); put(g, 0x40, 'icon.sys'); put32(g, 4, 964, true); return ps2Entry(e, [{ entry: g, data: put(put(filled(964), 0, 'PS2D'), 0xc0, 'Test') }, { entry: f, data: noise(3000, 12) }]); };
const sfo = (() => {
  const keys = ['SAVEDATA_FILE_LIST', 'SAVEDATA_PARAMS', 'TITLE']; const sizes = [3168, 128, 16]; const names = ascii(keys.map((k) => `${k}\0`).join('').padEnd(48, '\0'));
  const head = filled(20 + 48); put(head, 0, '\0PSF'); put32(head, 4, 0x101, true); put32(head, 8, 68, true); put32(head, 12, 116, true); put32(head, 16, 3, true);
  let k = 0; let v = 0; keys.forEach((n, i) => { const o = 20 + i * 16; put16(head, o, k, true); put16(head, o + 2, i === 2 ? 0x204 : 4, true); put32(head, o + 4, sizes[i], true); put32(head, o + 8, sizes[i], true); put32(head, o + 12, v, true); k += n.length + 1; v += sizes[i]; });
  const body = filled(v); put(body, 0, 'DATA.BIN'); body[3168] = 0x41; put(body, 3168 + 128, 'Test game'); return concat(head, names, body);
})();
// The unchanged disk that a Famicom Disk System patch starts from, with its fwNES header.
const fdsDisk = put(noise(131000), 0, '\x01*NINTENDO-HVC*'); const disk = concat(put(filled(16), 0, 'FDS\x1a\x02'), noise(131000, 77)); disk.set(fdsDisk.slice(0, 100), 16);
const mvs = put(noise(65536, 31), 0x10, 'BACKUP RAM OK\x80'); // the BIOS's own marker, then made-up data
const fsFile = await (async () => { const z = await deflate(swapBytes(mvs.map((v, i) => (i > 64 ? v ^ 0x55 : v)), 2)); const h = filled(0x48); put(h, 0, 'FB1 FS1 '); put32(h, 8, (z.length + 0x43) & ~3, true); put32(h, 0xc, 0x029743, true); put32(h, 0x10, 0x029713, true); put32(h, 0x14, 0x029713, true); put32(h, 0x18, z.length, true); put(h, 0x1c, 'testgame'); return concat(h, z, filled(-z.length & 3)); })();
const OPTS = { rom, key, sfo, disk, base: fsFile };
// Clocks with a real date, since some formats cannot hold one without it. 1750000000 is 15 June 2025.
const WHEN = 1750000000; const gbTime = gbClock({ sec: 12, min: 34, hour: 5, day: 300, halt: false, carry: true, time: WHEN });
const gbaTime = put(filled(16), 0, [0x25, 0x06, 0x15, 0, 0x15, 0x06, 0x40, 0x40]); put32(gbaTime, 8, WHEN, true); const wsTime = put(filled(18), 0, gbaTime); const snesTime = put(filled(20), 0, [0, 4, 6, 0, 5, 1, 5, 1, 6, 5, 2, 0, 0]); put32(snesTime, 16, WHEN, true);
const ngpSave = (blocks) => ngpPack(blocks.map(([at, n]) => ({ at, data: noise(n, at & 0xffff) })));

const SAMPLES = {
  fds: [{ disk: fdsDisk }], pm: [{ eeprom: noise(8192) }], wii: [{ files: zipStore([{ name: 'a', data: noise(50) }]) }],
  psp: [{ data: put(filled(40000), 100, 'plain text in here') , sfo }], pcfx: [{ internal: put(noise(32768), 0, '$\x8a\xdfPCFXSram') }], pcw: [{ sram: noise(32768) }],
  jag: [{ eeprom: noise(128) }, { mt: noise(131072) }, { eeprom: noise(128), cd: noise(128) }], ngp: [{ flash: ngpSave([[0x27a000, 8192]]) }],
  msx: [{ sram: noise(8190) }], lynx: [{ eeprom: noise(128) }], a26: [{ eeprom: noise(32768) }], a78: [{ hsc: noise(2048) }, { eeprom: noise(32768) }], '3do': [{ nvram: put(noise(32768), 0, '\x01ZZZZZ') }],
  neogeo: [{ nvram: mvs }, { sram: noise(65536) }, { card: noise(2048) }, { cd: noise(8192) }], loopy: [{ sram: noise(32768) }], acan: [{ sram: noise(32768) }], leap: [{ eeprom: noise(256) }, { flash: noise(524288) }],
  nes: [{ sram: noise(8192) }, { eeprom: noise(128) }], snes: [{ sram: noise(2048) }, { sram: noise(32768) }, { sram: noise(8192), rtc: snesTime }],
  n64: [{ eeprom: noise(512) }, { eeprom: noise(2048) }, { sram }, { flash: noise(131072) }, { pak1: pakBuild([pakSave('NTST', 3, 6)]) }],
  gb: [{ sram: noise(32768) }, { sram: noise(32768), rtc: gbTime }, { sram: noise(32768), tail: noise(136) }], gba: [{ save: noise(512) }, { save: noise(8192) }, { save: noise(32768) }, { save: noise(131072) }, { save: noise(131072), rtc: gbaTime }],
  vb: [{ sram: noise(8192) }], nds: [{ save: noise(8192) }, { save: noise(524288) }],
  gc: [{ card: gcBuild([gcSave('a', 2, 7)]) }], sms: [{ sram: noise(8192) }], md: [{ sram: noise(8192) }],
  scd: [{ internal: scd }, { internal: scd, cart: put(scdBlank(131072), 64, noise(5000)) }],
  saturn: [{ internal: sat }, { internal: sat, cart: saturnBuild([satSave('CART_01', 40000, 8)], null, SAT_CART) }],
  dc: [{ card: vmuBuild([vmuSave('SAVE____001', 4, 9)]) }], ps1: [{ card: ps1Build([ps1Save('BESLES-00001TEST', 2, 10)]) }], ps2: [{ card: ps2Build([ps2One()]) }],
  pce: [{ sram: pce }, { sram: pce, mb128: noise(131072) }], ws: [{ sram: noise(8192) }, { sram: noise(32768), rtc: wsTime }],
};

for (const sys of SYSTEMS.filter((x) => !x.folder)) {
  test(`${sys.name}: every format writes a file that it recognizes and reads back`, async () => {
    for (const parts of SAMPLES[sys.id]) {
      const list = targets(sys.id, parts);
      assert.ok(list.length, 'has at least one target');
      for (const f of list) {
        const { files } = await write(sys.id, f.id, parts, OPTS, 'game');
        for (const file of files) assert.ok(file.bytes.length && (!f.ext.length || f.ext.concat(['PSV', 'BUP', 'VMI', 'VMS', 'BIN', 'SFO']).includes(file.name.split('.').pop())), `${f.id} ${file.name}`);
        const opts = { ...OPTS, ...Object.fromEntries(optionsFor(sys.id, f.id, parts).filter((o) => o.id === 'entry').map((o) => [o.id, o.value])) }; const done = await write(sys.id, f.id, parts, opts, 'game'); const check = await verify(sys.id, f.id, parts, done, opts); assert.notEqual(check.level, 'differs', `${sys.id}/${f.id}: ${check.text}`);
        if (f.writeOnly) continue;
        const { bytes } = f.zip ? files[0] : await unwrap(files[0].bytes);
        if (sys.id !== 'psp') assert.ok(sys.formats.some((x) => !x.writeOnly && x.detect(bytes) > 0), `${sys.id}/${f.id} is recognized`);
        const back = (await read(bytes, sys.id, f.id, { name: files[0].name, key, sfo: files[1]?.bytes, disk, rom })).parts;
        const views = cardViews(sys, parts);
        for (const k of Object.keys(back)) {
          if (!parts[k] || k === 'sfo' || f.id === 'rtcgambatte' || f.id === 'chip') continue; // PARAM.SFO gets new checksums; the other two keep the meaning, not the bytes (see their own tests)
          if (views.length && (f.options || f.single || f.zip || f.id === 'saroomems')) {
            const of = (p) => cardViews(sys, p).flatMap((v) => v.list(p[v.part])).map((e) => hex(e.data));
            for (const d of of(back)) assert.ok(of(parts).includes(d), `${sys.id}/${f.id} save data`);
          } else assert.ok(same(back[k].slice(0, f.id === 'rtc44' && k === 'rtc' ? 44 : parts[k].length), f.id === 'rtc44' && k === 'rtc' ? parts[k].slice(0, 44) : parts[k]), `${sys.id}/${f.id} ${k} ${parts[k].length} -> ${back[k].length}`);
        }
      }
    }
  });
}

test('no format is offered or accepted for another system', async () => {
  await assert.rejects(convert(noise(32768), { system: 'gba', format: 'raw' }, { system: 'gb', format: 'raw' }), /same system/);
  assert.ok(!targets('n64', { eeprom: noise(512) }).some((f) => /sram-|flash|mpk|dex/.test(f.id)), 'EEPROM games get no SRAM, FlashRAM or pak targets');
  await assert.rejects(write('n64', 'flash-emu', { eeprom: noise(512) }), /cannot hold/);
});

test('N64 byte order: 4-byte swap for SRAM and FlashRAM only', async () => {
  const n64 = (format) => ({ system: 'n64', format });
  const emu = (await convert(sram, n64('sram-cart'), n64('sram-emu'))).files[0].bytes;
  assert.ok(same(emu, swapBytes(sram, 4)));
  assert.equal(detect(sram, 'x.sra').candidates[0].format, 'sram-cart');
  assert.equal(detect(emu, 'x.sra').candidates[0].format, 'sram-emu');
  assert.ok(same((await read(swapBytes(sram, 2), 'n64', 'sram-emu')).parts.sram, sram), 'v64 order is corrected');
  const srm = (await convert(sram, n64('sram-cart'), n64('srm'))).files[0].bytes;
  assert.equal(srm.length, 296960);
  assert.ok(same(srm.slice(0x20800, 0x28800), emu), 'RetroArch holds emulator order at 0x20800');
  const eep = noise(2048);
  assert.ok(same((await convert(eep, n64('eep'), n64('srm'))).files[0].bytes.slice(0, 2048), eep), 'EEPROM is never swapped');
});

test('ambiguous files are not guessed', () => {
  assert.equal(detect(noise(8192), 'game.srm').certain, false);
  assert.equal(detect(noise(8192), 'game.sav').certain, false);
  assert.equal(detect(ps1Build([]), 'anything.srm').certain, true);
});

test('compression wrappers', async () => {
  const b = noise(300000); const z = await rzip(b);
  assert.ok(same(await unRzip(z), b));
  assert.equal(hex(z.slice(0, 8)), '23525a4950760123');
});

test('checksums match published values', () => {
  assert.equal(crc32(ascii('123456789')) >>> 0, 0xcbf43926);
  assert.equal(hex(sha256(ascii('abc'))), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.equal(hex(sha1(ascii('abc'))), 'a9993e364706816aba3e25717850c26c9cd0d89d');
  assert.equal(ps2AddEcc(filled(8 << 20)).length, 8650752);
});

test('memory cards keep every save when rebuilt', () => {
  const sameAll = (a, b) => { assert.equal(a.length, b.length); a.forEach((e, i) => assert.ok(same(e.data, b[i].data))); };
  const p = [ps1Save('A', 1, 1), ps1Save('B', 3, 2)]; sameAll(p, ps1List(ps1Build(p)));
  const g = [gcSave('a', 2, 3), gcSave('b', 5, 4)]; sameAll(g, gcList(gcBuild(g)));
  const v = [vmuSave('A', 4, 5), vmuSave('B', 9, 6)]; sameAll(v, vmuList(vmuBuild(v)));
  const k = [pakSave('NAAA', 3, 7), pakSave('NBBB', 20, 8)]; sameAll(k, pakList(pakBuild(k)));
  // Sizes around the point where the Saturn block list spills into the next block.
  for (const size of [1, 29, 30, 31, 600, 840, 841, 900, 12000]) { const s = [satSave('X', size, size), satSave('Y', 77, 1)]; sameAll(s, saturnList(saturnBuild(s, null, SAT_INTERNAL))); }
  assert.throws(() => saturnBuild([satSave('X', 40000, 1)], null, SAT_INTERNAL), /do not all fit/);
  assert.equal(saturnList(saturnBlank(SAT_INTERNAL)).length, 0);
});

test('checksum repair restores a hand-edited card', () => {
  const p = ps1Build([ps1Save('A', 1, 1)]); const broken = p.slice(); broken[127] ^= 1; broken[255] ^= 1;
  assert.ok(same(repairPs1(broken), p));
  const g = gcBuild([gcSave('a', 2, 3)]); const bad = g.slice(); bad[0x1fd] ^= 5;
  assert.ok(same(repairGc(bad), g));
});

test('data is never cut off silently', async () => {
  assert.throws(() => scdResize(put(scdBlank(131072), 64, noise(60000)), 8192));
  await assert.rejects(read(filled(0), 'n64', 'eep'));
  assert.ok(getSystem('n64'));
  assert.ok(concat(filled(1), filled(2)).length === 3);
});

test('PS2 cards keep every file inside every save', () => {
  const list = ps2List(ps2Build([ps2One()]));
  assert.equal(list[0].files.length, 2);
  assert.ok(same(list[0].files[1].data, noise(3000, 12)));
  assert.equal(ps2List(ps2Build([], ps2Build([ps2One()]))).length, 0);
});

test('Sega CD: protected saves survive damage to one byte per block', () => {
  const head = filled(16); put(head, 0, 'TEST_SAVE__'); head[11] = 0xff; put16(head, 14, 4); const data = noise(128, 3);
  const card = scdBuild([{ name: 'TEST_SAVE', head, data }], null, 8192);
  assert.ok(same(scdList(card)[0].data, data));
  for (const at of [64 + 5, 128 + 40, 192 + 63, 8192 - 128 + 9]) { const b = card.slice(); b[at] ^= 0x54; assert.ok(same(scdList(b)[0].data, data), `byte ${at}`); }
});

test('Saroo memory holds small and large saves', () => {
  const list = [satSave('SMALL', 300, 1), satSave('LARGE', 60000, 2)]; const b = sarooCartBuild(list);
  assert.ok(isSarooCart(b)); sarooCartList(b).forEach((e, i) => { assert.ok(same(e.data, list[i].data)); assert.ok(same(e.head, list[i].head)); });
});

test('PSP: a wrong key is refused, a right one is proven', async () => {
  const data = put(filled(4096), 50, 'words'); const { files } = await write('psp', 'enc', { data, sfo }, { key: hex(key), inner: 'DATA.BIN' });
  assert.deepEqual(files.map((f) => f.name), ['DATA.BIN', 'PARAM.SFO']);
  assert.ok(sfoCheck(files[1].bytes));
  const r = pspDecrypt(files[0].bytes, { key, sfo: files[1].bytes }); assert.ok(r.proven && same(r.data, data));
  assert.throws(() => pspDecrypt(files[0].bytes, { key: noise(16, 5), sfo: files[1].bytes }), /does not open/);
  await assert.rejects(write('psp', 'enc', { data }, {}), /PARAM\.SFO/);
});

test('formats tied to a ROM ask for it', async () => {
  for (const [sys, f] of [['gb', 'goomba'], ['gb', 'nso'], ['gba', 'sps'], ['nes', 'pocketnes'], ['sms', 'smsadvance']]) await assert.rejects(write(sys, f, SAMPLES[sys][0], {}), /ROM file first/);
});

test('zip files with one save open directly', async () => {
  const save = noise(32768, 8); const one = await unwrap(zipStore([{ name: 'a/game.srm', data: save }, { name: 'a/shot.png', data: noise(9) }]));
  assert.ok(same(one.bytes, save)); assert.equal(one.name, 'game.srm');
  await assert.rejects(unwrap(zipStore([{ name: 'a', data: save }, { name: 'b', data: save }])), /holds 2 files/);
});

test('compression and cipher round trips', () => {
  for (const b of [filled(5000), noise(3000), concat(noise(700), filled(9000), noise(700)), ascii('aaaaaaaabcabcabcabcabc')]) assert.ok(same(unLzo(lzo(b)), b));
  const b = noise(64); assert.ok(same(aesCbc(aesCbc(b, key, filled(16), false), key, filled(16), true), b));
});

test('editor tools', () => {
  const a = noise(600, 1); const b = a.slice(); b[5] ^= 1; b[7] ^= 1; b[300] ^= 1;
  assert.deepEqual(diff(a, b), { runs: [[5, 7], [300, 300]], total: 3 });
  assert.ok(same(patchApply(a, patchText(a, b)), b));
  assert.deepEqual([...patchApply(filled(4), '0x1: FF 02 // gold\n')], [0, 255, 2, 0]);
  assert.throws(() => patchApply(filled(4), '3: 01 02'), /past the end/);
  assert.throws(() => patchApply(filled(4), 'hello'), /Line 1/);
  assert.deepEqual([...toBytes('9999', 'u16le')], [0x0f, 0x27]); assert.deepEqual([...toBytes('-1', 'u32be')], [255, 255, 255, 255]); assert.deepEqual([...toBytes('1.5', 'f32be')], [0x3f, 0xc0, 0, 0]);
  assert.throws(() => toBytes('70000', 'u16le'), /does not fit/); assert.throws(() => toBytes('5', 'hex'), /pairs/);
  assert.deepEqual(findAll(ascii('Link link LINK'), ascii('link'), true), [0, 5, 10]);
  assert.equal(sums(ascii('123456789'))[3][1], '31C3'); assert.equal(sums(ascii('123456789'))[4][1], 'CBF43926');
});

// ---------- folder saves ----------
const tree = (o) => zipStore(Object.entries(o).map(([name, data]) => ({ name, data })));
const sameParts = (a, b, why) => { assert.deepEqual(Object.keys(a).sort(), Object.keys(b).sort(), why); for (const k of Object.keys(a)) assert.ok(same(a[k], b[k]), `${why} ${k}`); };
const defaults = async (sys, f, parts, extra) => { const { optionsFor } = await import('../src/core/convert.js'); return { ...Object.fromEntries(optionsFor(sys, f, parts).map((o) => [o.id, o.value])), ...extra }; };
const Z = '0'.repeat(32); const one1 = noise(700, 21); const two = noise(90, 22);

test('3DS, Switch and Wii U folders are recognized and convert both ways', async () => {
  const extra = filled(512); extra.set([0, 0x80, 0x96, 0x08, 0xf0, 0xab, 0, 1]);
  const cases = [
    ['3ds', 'azahar', { [`sdmc/Nintendo 3DS/${Z}/${Z}/title/00040000/00055d00/data/00000001/main`]: one1, [`sdmc/Nintendo 3DS/${Z}/${Z}/title/00040000/00055d00/data/00000001/d/x`]: two, [`sdmc/Nintendo 3DS/${Z}/${Z}/title/00040000/00055d00/data/00000001.metadata`]: noise(16) }, { main: one1, 'd/x': two }],
    ['3ds', 'files', { '0x0055D Some game/slot 1/main': one1, '0x0055D Some game/slot 1/d/x': two }, { main: one1, 'd/x': two }],
    ['switch', 'ryujinx', { '0000000000000009/0/main': one1, '0000000000000009/1/main': two, '0000000000000009/ExtraData0': extra, '0000000000000009/ExtraData1': extra }, { main: one1 }],
    ['switch', 'yuzu', { [`nand/user/save/${'0'.repeat(16)}/${Z}/0100ABF008968000/main`]: one1 }, { main: one1 }],
    ['wiiu', 'cemu', { 'mlc01/usr/save/00050000/10101010/user/common/a': one1, 'mlc01/usr/save/00050000/10101010/user/80000003/b': two }, { 'common/a': one1, '80000003/b': two }],
    ['wiiu', 'savemii', { 'wiiu/backups/0005000010101010/0/common/a': one1, 'wiiu/backups/0005000010101010/0/80000003/b': two, 'wiiu/backups/0005000010101010/0/savemiiMeta.json': two }, { 'common/a': one1, '80000003/b': two }],
  ];
  for (const [sys, format, files, want] of cases) {
    const zip = tree(files); const d = detect(zip, 'x.zip'); assert.ok(d.certain && d.candidates[0].system === sys && d.candidates[0].format === format, `${sys}/${format} ${JSON.stringify(d)}`);
    const { parts } = await read(zip, sys, format); sameParts(parts, want, format);
    for (const t of targets(sys, parts)) {
      const w = await write(sys, t.id, parts, await defaults(sys, t.id, parts, sys === 'wiiu' ? { from: '*' } : {}), 'game'); sameParts((await read(w.files[0].bytes, sys, t.id)).parts, want, `${format} to ${t.id}`);
    }
  }
  assert.equal((await read(tree(cases[2][2]), 'switch', 'ryujinx')).parts[INFO].tid, '0100abf008968000'); assert.equal((await read(tree(cases[1][2]), '3ds', 'files')).parts[INFO].low, '00055d00');
  const p = (await read(tree(cases[4][2]), 'wiiu', 'cemu')).parts; const w = await write('wiiu', 'savemii', p, await defaults('wiiu', 'savemii', p, { to: '80000007' }), 'g');
  sameParts((await read(w.files[0].bytes, 'wiiu', 'savemii')).parts, { 'common/a': one1, '80000007/b': two }, 'account renamed');
  const sub = (await write('3ds', 'files', { 'only/x': one1 }, {}, 'n')).files[0].bytes; sameParts((await read(sub, '3ds', 'files')).parts, { 'only/x': one1 }, 'a single subfolder is kept');
  const sly = tree({ 'a/xx/xx/b': one1, c: two }); for (let i = 0; i < sly.length - 1; i += 1) if (sly[i] === 0x78 && sly[i + 1] === 0x78 && sly[i - 1] === 0x2f) sly.fill(0x2e, i, i + 2); await assert.rejects(read(sly, '3ds', 'files'), /unsafe/);
  await assert.rejects(write('switch', 'yuzu', { main: one1 }, { tid: '12', user: Z }, 'n'), /16 hex digits/);
});

const sfo3 = (() => { const k = ascii('SAVEDATA_DIRECTORY\0\0TITLE\0\0\0'); const h = filled(20 + 32); put(h, 0, '\0PSF'); put32(h, 8, 52, true); put32(h, 12, 52 + k.length, true); put32(h, 16, 2, true); [[0, 0], [20, 64]].forEach(([n, v], i) => { const o = 20 + i * 16; put16(h, o, n, true); put32(h, o + 4, 64, true); put32(h, o + 8, 64, true); put32(h, o + 12, v, true); }); return concat(h, k, put(put(filled(128), 0, 'BLES00000-TEST'), 64, 'Test game')); })();
test('PS3 saves decrypt, keep their signature, and refuse a wrong key', async () => {
  // An empty PARAM.PFD with two entries, sealed by the app itself. Real saves were checked by hand.
  const { aesCbc: cbc, hmacSha1 } = await import('../src/core/codecs.js'); const { encryptFile } = await import('../src/core/ps3.js'); const hx = (s) => Uint8Array.from(s.match(/../g), (v) => parseInt(v, 16));
  const b = filled(32768); put32(b, 4, 0x50464442); put32(b, 12, 3); b.set(noise(16, 31), 16); b.set(noise(20, 32), 72); put32(b, 100, 57); put32(b, 108, 114); put32(b, 116, 2); for (let i = 0; i < 57; i += 1) put32(b, 124 + i * 8, 114);
  const hash = (n) => Number([...n].reduce((a, c) => BigInt.asUintN(64, a * 31n + BigInt(c.charCodeAt(0))), 0n) % 57n); const table = 120 + 57 * 8;
  ['PARAM.SFO', 'GAME.SAV'].forEach((n, i) => { const at = table + i * 272; put32(b, at + 4, 114); put(b, at + 8, n); b.set(noise(64, 33 + i), at + 80); put32(b, 124 + hash(n) * 8, i); });
  b.set(hmacSha1(fakeKeys.ps3sfo, sfo3), table + 144); const p = { b, cap: 57, reserved: 114, table, sigs: table + 114 * 272, secret: b.slice(72, 92), entries: ['PARAM.SFO', 'GAME.SAV'].map((name, i) => ({ at: table + i * 272, name })) };
  const data = noise(1001, 40); const id = noise(16, 41); const enc = encryptFile(p, p.entries[1], id, data); const pfd = pfdSeal(p); assert.equal(guarded(pfdOpen(pfd)).length, 1); assert.equal(cbc(filled(16), id, filled(16), false).length, 16);
  const zip = tree({ 'BLES00000-TEST/PARAM.SFO': sfo3, 'BLES00000-TEST/PARAM.PFD': pfd, 'BLES00000-TEST/GAME.SAV': enc, 'BLES00000-TEST/ICON0.PNG': two });
  assert.equal(detect(zip, 'x.zip').candidates[0].format, 'console'); await assert.rejects(read(zip, 'ps3', 'console'), /encrypted/); await assert.rejects(read(zip, 'ps3', 'console', { key: noise(16, 42) }), /does not fit/);
  const { parts } = await read(zip, 'ps3', 'console', { key: hex(id) }); assert.ok(same(parts['GAME.SAV'], data));
  const back = await write('ps3', 'console', parts, {}, 'x'); const r2 = await read(back.files[0].bytes, 'ps3', 'console', { key: ascii(`[BLES00000/BLUS00000]\nsecure_file_id:*=${hex(id)}\n`) }); sameParts(r2.parts, parts, 'PS3');
  const emu = await write('ps3', 'rpcs3', parts, {}, 'x'); assert.equal(detect(emu.files[0].bytes, 'x.zip').candidates[0].format, 'rpcs3'); sameParts((await read(emu.files[0].bytes, 'ps3', 'rpcs3')).parts, parts, 'RPCS3');
  await assert.rejects(without(null, () => read(zip, 'ps3', 'console', { key: hex(id) })), /console keys for PS3/); sameParts((await without(['ps3wrap'], () => read(zip, 'ps3', 'console', { key: hex(id) }))).parts, parts, 'one key is enough');
  // A game that locks none of its files: the same PARAM.PFD, without the file it protects.
  const free = tree({ 'BLES00000-TEST/PARAM.SFO': sfo3, 'BLES00000-TEST/PARAM.PFD': pfd, 'BLES00000-TEST/OPEN.DAT': data });
  await without(null, async () => { const r = await read(free, 'ps3', 'console'); assert.ok(same(r.parts['OPEN.DAT'], data)); const w = await write('ps3', 'console', r.parts, {}, 'x'); assert.ok(same((await read(w.files[0].bytes, 'ps3', 'console')).parts['OPEN.DAT'], data)); assert.match(w.notes.join(), /could not check/); assert.ok(same((await read(free, 'ps3', 'rpcs3')).parts['OPEN.DAT'], data)); await assert.rejects(read(zip, 'ps3', 'rpcs3'), /take PARAM\.PFD out/); });
});

/** Lays blocks out one after another, writing a checksum table wherever one is due. */
function stfs(size, copies) {
  const data = noise(size, 50); const n = Math.ceil(size / 4096); const total = n + 1; const blocks = []; const t0 = [];
  const tables = () => { const at = blocks.length; for (let c = 0; c < copies; c += 1) blocks.push(filled(4096)); return at; };
  for (let i = 0; i < total; i += 1) { if (i === 170) tables.l1 = tables(); if (i % 170 === 0) t0.push(tables()); blocks.push(i === 0 ? filled(4096) : put(filled(4096), 0, data.slice((i - 1) * 4096, i * 4096))); }
  const dir = blocks[copies]; put(dir, 0, 'SAVE.DAT'); dir[40] = 8; dir.set([1, 0, 0], 47); put16(dir, 50, 0xffff); put32(dir, 52, size);
  for (let i = 0; i < total; i += 1) { const e = blocks[t0[Math.floor(i / 170)] + copies - 1]; put32(e, (i % 170) * 24 + 20, (0x80000000 + (i === 0 || i === n ? 0xffffff : i + 1)) >>> 0); }
  if (copies === 2 && tables.l1 !== undefined) t0.forEach((_, i) => put32(blocks[tables.l1 + 1], i * 24 + 20, 0x40000000));
  const h = filled(0xa000); put(h, 0, 'CON '); put32(h, 0x340, 0x971a); put32(h, 0x344, 1); h[0x379] = 0x24; h[0x37b] = copies === 1 ? 1 : 2; put16(h, 0x37c, 1, true); put32(h, 0x395, total); put32(h, 0x360, 0x41560000);
  return { data, file: concat(h, ...blocks) };
}
test('Xbox 360 packages unpack, small and large, and go to Xenia folders', async () => {
  for (const [size, copies] of [[5000, 2], [5000, 1], [900000, 2], [900000, 1]]) { const { data, file } = stfs(size, copies); const s = stfsRead(file); assert.equal(s.files[0].name, 'SAVE.DAT'); assert.ok(same(s.files[0].data, data), `${size} bytes, ${copies} tables`); }
  const { data, file } = stfs(5000, 2); assert.equal(detect(file, 'x').candidates[0].format, 'con'); const { parts } = await read(file, 'x360', 'con', { file: 'SLOT1' });
  const w = await write('x360', 'xenia', parts, await defaults('x360', 'xenia', parts, { xuid: 'E000000000000001' }), 'x'); const r = await read(w.files[0].bytes, 'x360', 'xenia'); sameParts(r.parts, { 'SAVE.DAT': data }, 'Xenia'); assert.deepEqual([r.parts[INFO].title, r.parts[INFO].save], ['41560000', 'SLOT1']);
  assert.ok(!targets('x360', parts).some((f) => f.id === 'con')); await assert.rejects(read(file.slice(0, 0xb000), 'x360', 'con'), /cut short|damaged/);
});

test('Xbox disk images: only the saves are read, from raw and QCOW2', async () => {
  const E = 0xabe80000; const CL = 16384; const count = Math.floor(0x1312d6000 / CL) + 1; const dataAt = E + 4096 + Math.ceil((count * 4) / 4096) * 4096; const map = new Map();
  const set = (at, b) => { for (let i = 0; i < b.length; i += 1) { const k = Math.floor((at + i) / 65536); if (!map.has(k)) map.set(k, filled(65536)); map.get(k)[(at + i) % 65536] = b[i]; } };
  const head = put(filled(32), 0, 'FATX'); put32(head, 8, 32, true); put32(head, 12, 1, true); set(E, head); set(0x600, ascii('BRFR')); const fat = filled(64);
  const entry = (name, dir, first, size) => { const e = filled(64); e[0] = name.length; e[1] = dir ? 16 : 0; put(e, 2, name); put32(e, 44, first, true); put32(e, 48, size, true); return e; }; const dir = (...e) => concat(...e, filled(64, 0xff)); const big = noise(20000, 60);
  set(dataAt, dir(entry('UDATA', 1, 2, 0), entry('TDATA', 1, 2, 0))); set(dataAt + CL, dir(entry('4d530004', 1, 3, 0))); set(dataAt + 2 * CL, dir(entry('TitleMeta.xbx', 0, 4, 34), entry('save.bin', 0, 5, 20000)));
  set(dataAt + 3 * CL, concat(Uint8Array.of(0xff, 0xfe), Uint8Array.from([...'TitleName=Halo\r\n'].flatMap((c) => [c.charCodeAt(0), 0])))); set(dataAt + 4 * CL, big.slice(0, CL)); set(dataAt + 6 * CL, big.slice(CL));
  [1, 2, 3, 4].forEach((c) => put32(fat, c * 4, 0xffffffff, true)); put32(fat, 20, 7, true); put32(fat, 28, 0xffffffff, true); set(E + 4096, fat);
  const raw = async (at, n) => { const o = filled(n); for (let i = 0; i < n; i += 1) { const c = map.get(Math.floor((at + i) / 65536)); if (c) o[i] = c[(at + i) % 65536]; } return o; };
  const size = 8 * 2 ** 30; const l1 = filled(65536); const l2s = new Map(); const body = []; let next = 2 * 65536; const be64 = (b, o, v) => { put32(b, o, Math.floor(v / 4294967296)); put32(b, o + 4, v % 4294967296); };
  for (const [k, b] of map) { const t = Math.floor(k / 8192); if (!l2s.has(t)) { const tab = filled(65536); l2s.set(t, tab); be64(l1, t * 8, next); l1[t * 8] |= 0x80; body.push(tab); next += 65536; } be64(l2s.get(t), (k % 8192) * 8, next); l2s.get(t)[(k % 8192) * 8] |= 0x80; body.push(b); next += 65536; }
  const q = filled(65536); put(q, 0, 'QFI\xfb'); put32(q, 4, 3); put32(q, 20, 16); be64(q, 24, size); put32(q, 36, Math.ceil(size / (65536 * 8192))); be64(q, 40, 65536); const file = concat(q, l1, ...body);
  for (const reader of [raw, async (at, n) => file.slice(at, at + n)]) {
    const files = await xboxSaves(reader); assert.deepEqual(files.map((f) => f.name), ['UDATA/4d530004/TitleMeta.xbx', 'UDATA/4d530004/save.bin']); assert.ok(same(files[1].data, big));
    const r = await read(zipStore(files), 'xbox', 'udata'); assert.match(r.notes[0], /Halo \(4d530004\)/);
  }
  assert.ok(isDisk(q, file.length) && isDisk(await raw(0, 2048), size) && !isDisk(noise(2048), size));
});

// ---------- clocks, patches and flash saves ----------
const parts1 = async (bytes, system, format, ctx) => (await read(bytes, system, format, ctx)).parts; const out1 = async (sys, f, p, o = OPTS) => (await write(sys, f, p, o, 'x')).files[0].bytes;
const elapsed = (r, at) => { const c = gbRegs(r); return c.day * 86400 + c.hour * 3600 + c.min * 60 + c.sec + (at - c.time); };

test('Game Boy clocks: exact bytes of every layout', async () => {
  const p = { rtc: gbTime }; const regs = '0c00000022000000050000002c00000081000000'; assert.equal(hex(gbTime), `${regs}${regs}80e14e6800000000`);
  assert.equal(hex(await out1('gb', 'rtcmesen', p)), '0c22052c81000001977420dc00', 'Mesen: big-endian milliseconds'); assert.equal(hex(await out1('gb', 'rtcares', p)), '0c22052c8180e14e6800000000', 'ares: little-endian seconds');
  const base = WHEN - (300 * 86400 + 5 * 3600 + 34 * 60 + 12); const g = await out1('gb', 'rtcgambatte', p); assert.equal(Number(new DataView(g.buffer, g.byteOffset).getBigUint64(0, true)), base, 'Gambatte: the moment the clock read zero');
  assert.equal(elapsed((await parts1(g, 'gb', 'rtcgambatte')).rtc, WHEN + 500), elapsed(gbTime, WHEN + 500), 'Gambatte shows the same time later on');
  const m = await out1('gb', 'mister', { sram: noise(8192), rtc: gbTime }); assert.equal(m.length, 8704); const bits = new DataView(m.buffer, m.byteOffset + 8192).getUint32(4, true); assert.equal(bits, 12 | (34 << 6) | (5 << 12) | (300 << 17) | (1 << 27)); assert.ok(m.slice(8202).every((v) => v === 255) && m[8200] === 0);
  for (const f of ['rtcfile', 'rtcgambatte', 'rtcmesen', 'rtcares']) assert.equal(detect(await out1('gb', f, p), 'game.rtc').candidates[0].format, f, `${f} is told apart`);
  assert.equal(detect(m, 'game.sav').candidates[0].format, 'mister');
});
test('Game Boy clocks: what a format cannot hold is reported', async () => {
  const halted = gbClock({ ...gbRegs(gbTime), halt: true }); halted[20] = 3; const r = await write('gb', 'rtcgambatte', { rtc: halted }, {}, 'x'); assert.match(r.notes.join(' '), /stopped/); assert.match(r.notes.join(' '), /overflow/); assert.match(r.notes.join(' '), /latched/);
  assert.ok(!(await write('gb', 'rtcmesen', { rtc: gbTime }, {}, 'x')).notes.length); await assert.rejects(write('gb', 'rtcgambatte', { rtc: filled(48) }, {}, 'x'), /no usable date/);
  const tail = await read(concat(noise(32768), noise(17, 3)), 'gb', 'raw'); assert.ok(same(tail.parts.tail, noise(17, 3))); assert.match(tail.notes[0], /HuC-3 clock \(SameBoy\)/); assert.match((await write('gb', 'raw', tail.parts, {}, 'x')).notes[0], /Not included.*Other clock data/);
  assert.equal(elapsed((await parts1(concat(noise(8192), gbTime.slice(0, 44)), 'gb', 'raw')).rtc, WHEN), elapsed(gbTime, WHEN), '44 bytes hold the same time');
});
test('a separate clock file joins its save', async () => {
  const save = noise(32768); const p = await parts1(save, 'gb', 'raw', { rtc: await out1('gb', 'rtcares', { rtc: gbTime }) }); assert.ok(same(p.rtc, gbTime)); assert.ok(same(await out1('gb', 'rtc48', p), concat(save, gbTime)));
  await assert.rejects(read(save, 'gb', 'raw', { rtc: noise(9) }), /clock file/); assert.ok(same((await parts1(save, 'gba', 'raw', { rtc: await out1('gba', 'rtcmesen', { rtc: gbaTime }) })).rtc, gbaTime));
});
test('GBA, WonderSwan and Super Famicom clocks', async () => {
  const m = await out1('gba', 'mister', { save: noise(131072), rtc: gbaTime }); const s = m.slice(131072); assert.equal(s.length, 512); assert.equal(hex(s.slice(0, 2)), '5452'); assert.ok(clk.isMisterDate(s)); assert.ok(same(s.slice(0, 16), s.slice(496)));
  const word = (o) => s[o] | (s[o + 1] << 8); assert.equal(word(2) & 127, 0x40, 'seconds sit in the low 7 bits'); assert.equal((word(2) >> 7) & 127, 0x06);
  assert.ok(same((await parts1(m, 'gba', 'mister')).rtc, gbaTime)); assert.equal(detect(m, 'a.sav').candidates[0].system, 'gba'); assert.equal((await out1('gba', 'mister', { save: noise(512), rtc: filled(16) })).length, 8192, 'a clock without a date is left out');
  assert.ok(same((await parts1(await out1('ws', 'mister', { sram: noise(8192), rtc: wsTime }), 'ws', 'mister')).rtc, wsTime));
  assert.equal(hex(await out1('snes', 'rtcbsnes', { rtc: snesTime })), '400615155602000080e14e6800000000');
});
test('disk patches: IPS and UPS', () => {
  const a = noise(70000, 1); const b = a.slice(); b.set(noise(300, 9), 10); b[0] ^= 1; b[69999] ^= 5; b.fill(7, 1000, 69000); assert.ok(same(ipsApply(ipsMake(a, b), a), b)); assert.ok(same(upsApply(upsMake(a, b), a), b)); assert.equal(ipsMake(a, a).length, 8);
  const big = filled(0x460000); const edge = big.slice(); edge[0x454f46] = 1; edge[0x454f47] = 2; assert.ok(same(ipsApply(ipsMake(big, edge), big), edge), 'the offset that spells EOF');
  assert.ok(same(ipsApply(concat(ascii('PATCH'), Uint8Array.of(0, 0, 2, 0, 0, 0, 3, 9), ascii('EOF')), filled(6)), Uint8Array.of(0, 0, 9, 9, 9, 0)), 'run records'); assert.throws(() => ipsApply(ipsMake(a, b).slice(0, -20), a), /cut short/);
  const u = upsMake(a, b); u[40] ^= 1; assert.throws(() => upsApply(u, a), /checksum/); assert.throws(() => upsApply(upsMake(a, b), b.slice(1)), /different disk/);
});
test('Famicom disk patches need the right disk', async () => { await assert.rejects(write('fds', 'ips', { disk: fdsDisk }, {}, 'x'), /original .fds/); await assert.rejects(write('fds', 'ips', { disk: fdsDisk.slice(0, 65500) }, { disk }, 'x'), /different size/); });
test('Neo Geo Pocket: block lists fit each emulator, and a whole chip gives the save back', async () => {
  const flash = ngpSave([[0x210000, 0x10000]]); const m = ngpBlocks(await out1('ngp', 'flash', { flash })); assert.deepEqual(m.map((x) => [x.at, x.data.length]), [[0x210000, 32768], [0x218000, 32768]]); assert.equal((await verify('ngp', 'flash', { flash }, await write('ngp', 'flash', { flash }, {}, 'x'))).level, 'same');
  const r = ngpBlocks(await out1('ngp', 'race', { flash: ngpSave([[0x20f000, 0x2000]]) })); assert.deepEqual(r.map((x) => [x.at, x.data.length]), [[0x20f000, 0x1000], [0x210000, 0x1000]]);
  const chip = await out1('ngp', 'chip', { flash }); assert.equal(chip.length, 524288); const back = (await parts1(chip, 'ngp', 'chip', { rom })).flash; assert.ok(same(await out1('ngp', 'chip', { flash: back }), chip));
  await assert.rejects(read(chip, 'ngp', 'chip'), /ROM first/); await assert.rejects(read(chip, 'ngp', 'chip', { rom: noise(65536) }), /does not belong/); const cut = flash.slice(0, 5000); put32(cut, 4, 5000, true); await assert.rejects(write('ngp', 'flash', { flash: cut }, {}, 'x'), /damaged/);
  const old = noise(1008); put16(old, 0, 0x53, true); put16(old, 2, 1, true); put32(old, 4, 1008, true); put32(old, 8, 0x200000, true); put16(old, 12, 992, true); assert.equal(ngpBlocks(old)[0].data.length, 992, 'Mednafen leaves two bytes after its length unset');
});

// ---------- memory cards ----------
test('LZARI packing reads back, and short text gives the bytes other tools give', () => {
  for (const b of [filled(0), filled(5000), noise(1), noise(40000), Uint8Array.from({ length: 90000 }, (_, i) => (i >> 5) & 63)]) assert.ok(same(unLzari(packLzari(b), b.length), b), `${b.length} bytes`);
  assert.equal(hex(packLzari(ascii('You’ll never see it coming.'.replace('’', "'")))), 'b725f018b212335aa4e9fb3389320eb16e457ef6db803aa69211f8'); assert.ok(packLzari(filled(50000)).length < 2000);
});
test('Action Replay MAX: header and checksum', async () => {
  const e = ps2One(); const m = maxWrite(e); const clean = m.slice(); clean.fill(0, 12, 16); assert.equal(new DataView(m.buffer).getUint32(12, true), crc32(clean)); assert.equal(new DataView(m.buffer).getUint32(0x50, true), m.length - 0x5c + 4);
  assert.ok(same(maxRead(m).data, e.data)); assert.equal(maxRead(m).name, 'BESLES-12345TEST'); assert.equal(detect(m, 'x.max').candidates[0].format, 'max');
});
test('PCSX2 folder memory cards: names, dates and order survive', async () => {
  const when = Uint8Array.from([0, 1, 2, 3, 4, 5, 0xe1, 7]); const save = ps2One(); save.entry.set(when, 8); save.entry.set(when, 0x18);
  const odd = filled(512); put16(odd, 0, 0x8497, true); odd.set(when, 8); put(odd, 0x40, 'a:b.'); save.files.push({ entry: odd, data: noise(1500, 3) }); const card = ps2Build([ps2Entry(save.entry, save.files)]);
  const { files } = await write('ps2', 'folder', { card }, {}, 'Mcd001'); const inside = Object.fromEntries(await Promise.all(zipList(files[0].bytes).map(async (f) => [f.name, await f.data()]))); const dir = 'Mcd001.ps2/BESLES-12345TEST';
  assert.equal(inside['Mcd001.ps2/_pcsx2_superblock'].length, 8192); assert.ok(inside[`${dir}/a_b_`], 'names Windows cannot hold are replaced'); assert.match(new TextDecoder().decode(inside[`${dir}/_pcsx2_index`]), /^\$ROOT: \{timeCreated: 1493866921,/, 'PCSX2 keeps the card’s clock as if it were UTC');
  assert.equal(detect(files[0].bytes, 'Mcd001.zip').candidates[0].format, 'folder'); const list = ps2List((await read(files[0].bytes, 'ps2', 'folder')).parts.card); assert.deepEqual(list[0].files.map((f) => hex(f.entry.slice(0x40, 0x60))), ps2List(card)[0].files.map((f) => hex(f.entry.slice(0x40, 0x60)))); assert.ok(same(list[0].entry.slice(8, 16), when));
  // A folder without PCSX2's own extra files, as older versions made, with the block style of the index.
  const bare = zipStore([{ name: 'c/_pcsx2_superblock', data: ps2Blank().slice(0, 8192) }, { name: 'c/SAVE/b', data: noise(20) }, { name: 'c/SAVE/a', data: noise(30) }, { name: 'c/SAVE/_pcsx2_deleted_x', data: noise(9) }, { name: 'c/SAVE/_pcsx2_index', data: ascii('$ROOT:\n  timeCreated: 1114916521\n  timeModified: 1114916521\nb:\n  order: 1\na:\n  order: 2\n') }]);
  const r = await read(bare, 'ps2', 'folder'); const [x] = ps2List(r.parts.card); assert.deepEqual(x.files.map((f) => f.data.length), [20, 30]); assert.match(r.notes.join(), /deleted/); await assert.rejects(read(zipStore([{ name: '_pcsx2_superblock', data: filled(8192) }]), 'ps2', 'folder'), /not been formatted/);
});
test('deleted saves are named, not restored', () => {
  const card = ps1Build([ps1Save('BESLES-00001A', 1, 1), ps1Save('BESLES-00002B', 1, 2)]); card[128] = 0xa1; assert.deepEqual(ps1Deleted(card), ['BESLES-00001A']); assert.equal(ps1List(card).length, 1);
  const c = ps2Build([ps2One()]); const at = 41 * 1024 + 1024; assert.equal(c[at + 1] & 0x80, 0x80); c[at + 1] &= 0x7f; assert.deepEqual(ps2Deleted(c), ['BESLES-12345TEST']); assert.equal(ps2List(c).length, 0);
});
test('GameShark and MaxDrive GameCube saves follow Dolphin’s layout', async () => {
  const card = gcBuild([gcSave('a', 2, 7)]); const [e] = gcList(card); const s = await out1('gc', 'gcs', { card }); assert.equal(s.length, 0x150 + 16384); assert.equal((s[0x148] << 8) | s[0x149], 1); assert.ok(same(s.slice(0x110, 0x110 + 0x36), e.entry.slice(0, 0x36)));
  const m = await out1('gc', 'maxdrive', { card }); assert.equal(m.length, 0xc0 + 16384); assert.equal(m[0xb8] | (m[0xb9] << 8), 2, 'block count is swapped'); assert.ok(same(gcList((await parts1(m, 'gc', 'maxdrive')).card)[0].entry, e.entry));
});
test('Nexus .dcm is told apart from a plain VMU image', async () => { const { card } = SAMPLES.dc[0]; const d = await out1('dc', 'dcm', { card }); assert.ok(same(d, swapBytes(card, 4))); assert.equal(detect(d, 'x.bin').candidates[0].format, 'dcm'); assert.equal(detect(card, 'x.bin').candidates[0].format, 'raw'); await assert.rejects(read(d, 'dc', 'raw'), /not a formatted/); });
test('Neo Geo: byte order, MiSTer and FinalBurn Neo', async () => {
  const m = await out1('neogeo', 'mister', { nvram: mvs, card: noise(2048) }); assert.equal(m.length, 73728); assert.ok(same(m.slice(0, 65536), swapBytes(mvs, 2))); const p = await parts1(m, 'neogeo', 'mister'); assert.ok(same(p.card, noise(2048)) && same(p.nvram, mvs) && !p.cd);
  assert.ok((await parts1(await out1('neogeo', 'mister', { cd: noise(8192) }), 'neogeo', 'mister')).cd); assert.equal(detect(swapBytes(mvs, 2), 'saveram').candidates[0].format, 'nvswap'); assert.match((await read(swapBytes(mvs, 2), 'neogeo', 'nv')).notes[0], /swapped/);
  const f = await out1('neogeo', 'fs', { nvram: mvs }); assert.equal(f.length % 4, 0); assert.ok(same(f.slice(12, 24), fsFile.slice(12, 24))); assert.ok(same(f.slice(28, 60), fsFile.slice(28, 60))); await assert.rejects(write('neogeo', 'fs', { nvram: mvs }, {}, 'x'), /Start the game once/);
  const card = noise(2048, 8); const wide = filled(0x20000); card.forEach((v, i) => { wide[i * 2 + 1] = v; }); const h = put(filled(32), 0, 'FB1 FC1 '); put32(h, 8, wide.length + 32, true); assert.ok(same((await parts1(concat(h, wide), 'neogeo', 'fc')).card, card)); await assert.rejects(read(concat(h, wide).slice(0, 9000), 'neogeo', 'fc'), /cut short/);
});
test('PC Engine Memory Base 128 travels with the backup RAM', async () => { const p = { sram: pce, mb128: noise(131072) }; const m = await out1('pce', 'mister', p); assert.equal(m.length, 133120); assert.equal(detect(m, 'x.sav').certain, true); assert.match((await write('pce', 'raw', p, {}, 'x')).notes.join(), /Memory Base 128/); });
test('PicoDrive Sega CD file with RAM cartridge', async () => { const p = { internal: scd, cart: put(scdBlank(65536), 64, noise(5000)) }; const b = await out1('scd', 'pico', p); assert.equal(b.length, 73728); assert.equal(detect(b, 'x.srm').candidates[0].format, 'pico'); });

// ---------- PS Vita and PS4 folders ----------
const makeSfo = (fields) => { // a small PARAM.SFO with text fields
  const keys = Object.keys(fields); const names = ascii(keys.map((k) => `${k}\0`).join('')); const pad = filled(-names.length & 3); const head = filled(20 + keys.length * 16); put(head, 0, '\0PSF'); put32(head, 4, 0x101, true); put32(head, 8, head.length, true); put32(head, 12, head.length + names.length + pad.length, true); put32(head, 16, keys.length, true);
  let k = 0; keys.forEach((n, i) => { const o = 20 + i * 16; put16(head, o, k, true); put16(head, o + 2, 0x204, true); put32(head, o + 4, fields[n].length + 1, true); put32(head, o + 8, 64, true); put32(head, o + 12, i * 64, true); k += n.length + 1; }); return concat(head, names, pad, ...keys.map((n) => put(filled(64), 0, fields[n])));
};
test('PS Vita and PS4 folders are recognized and convert both ways; encrypted ones are refused', async () => {
  const body = [{ name: 'sce_sys/param.sfo', data: makeSfo({ TITLE: 'Made up' }) }, { name: 'sce_sys/keystone', data: noise(96) }, { name: 'data/slot0.bin', data: noise(700) }]; const at = (root, list) => zipStore(list.map((f) => ({ name: root + f.name, data: f.data })));
  const v = at('ux0/user/00/savedata/PCSE00001/', body); assert.deepEqual([detect(v, 'a.zip').candidates[0].system, detect(v, 'a.zip').candidates[0].format], ['vita', 'vita3k']); const p = (await read(v, 'vita', 'vita3k')).parts; assert.equal(p[INFO].id, 'PCSE00001');
  const a = (await write('vita', 'apollo', p, {}, 'x')).files[0].bytes; assert.equal(zipList(a)[0].name, 'data/savegames/PCSE00001_PCSE00001/sce_sys/param.sfo'); assert.equal(detect(a, 'a.zip').candidates[0].format, 'apollo'); const back = (await read(a, 'vita', 'apollo')).parts; assert.ok(Object.keys(p).every((k) => same(p[k], back[k])));
  await assert.rejects(read(at('user/00/savedata/PCSE00001/', [...body, { name: 'sce_pfs/files.db', data: noise(9) }]), 'vita', 'vita3k'), /still encrypted/); await assert.rejects(write('vita', 'vita3k', p, { tid: 'nope' }, 'x'), /game’s ID/);
  const four = [{ name: 'sce_sys/param.sfo', data: makeSfo({ MAINTITLE: 'Made up', SAVEDATA_DIRECTORY: 'SAVE01', TITLE_ID: 'CUSA00001' }) }, body[2]]; const s4 = at('PS4/APOLLO/1a2b3c4d_CUSA00001_SAVE01/', four); assert.equal(detect(s4, 'a.zip').candidates[0].system, 'ps4'); const r4 = await read(s4, 'ps4', 'apollo'); assert.match(r4.notes[0], /Made up/);
  const shad = (await write('ps4', 'shadps4', r4.parts, {}, 'x')).files[0].bytes; assert.equal(zipList(shad)[0].name, 'home/1000/savedata/CUSA00001/SAVE01/sce_sys/param.sfo'); assert.equal(detect(shad, 'a.zip').candidates[0].format, 'shadps4');
  await assert.rejects(read(zipStore([{ name: 'PS4/SAVEDATA/0123456789abcdef/CUSA00001/SAVE01.bin', data: noise(96) }]), 'ps4', 'apollo'), /still encrypted/);
});

// ---------- safety: limits, checks, reports, batches ----------
test('zip files: damage, wrong sizes and unsafe names are refused', async () => {
  const z = zipStore([{ name: 'a.sav', data: noise(100) }]); const hurt = z.slice(); hurt[40] ^= 1; await assert.rejects(unwrap(hurt), /damaged/);
  assert.throws(() => zipStore([{ name: '../x', data: noise(4) }]), /unsafe/); assert.throws(() => zipStore([{ name: '/x', data: noise(4) }]), /unsafe/);
  const { inflate } = await import('../src/core/bytes.js'); const bomb = await deflate(filled(3 << 20)); await assert.rejects(inflate(bomb, 'deflate', 1 << 20), /far more data/); assert.equal((await inflate(bomb)).length, 3 << 20);
});
test('the check after writing notices a changed save', async () => {
  const p = { sram: noise(8192) }; const r = await write('snes', 'raw', p, {}, 'x'); assert.equal((await verify('snes', 'raw', p, r)).level, 'same'); r.files[0].bytes = r.files[0].bytes.slice(); r.files[0].bytes[5] ^= 1; assert.equal((await verify('snes', 'raw', p, r)).level, 'differs');
  const c = { card: ps1Build([ps1Save('BESLES-00001A', 1, 1), ps1Save('BESLES-00002B', 1, 2)]) }; const one2 = await write('ps1', 'raw', c, {}, 'x'); one2.files[0].bytes = ps1Build([ps1Save('BESLES-00001A', 1, 1)]); assert.match((await verify('ps1', 'raw', c, one2)).text, /1 of 2/);
  const big = await write('snes', 'raw', p, { size: 32768 }, 'x'); assert.equal((await verify('snes', 'raw', p, big, { size: 32768 })).level, 'padded'); const z = await write('snes', 'raw', p, { rzip: 'on' }, 'x'); assert.equal((await verify('snes', 'raw', p, z, { rzip: 'on' })).level, 'same');
});
test('the report has both hashes, what was left out, and no secret key', async () => {
  const bytes = concat(noise(8192), gbTime); const src = await read(bytes, 'gb', 'rtc48'); const result = await write('gb', 'raw', src.parts, {}, 'game'); result.check = await verify('gb', 'raw', src.parts, result);
  const r = await buildReport({ version: '9', source: { name: 'game.sav', bytes }, system: 'gb', from: 'rtc48', to: 'raw', opts: { key: 'secret', size: 8192 }, result }); const { createHash } = await import('node:crypto'); const want = (b) => createHash('sha256').update(b).digest('hex');
  assert.equal(r.source.sha256, want(bytes)); assert.equal(r.target.files[0].sha256, want(result.files[0].bytes)); assert.deepEqual(r.leftOut, ['Real-time clock']); const t = reportText(r); assert.match(t, /Left out: Real-time clock/); assert.ok(!JSON.stringify(r).includes('secret'));
});
test('several saves convert together, and every problem is listed', async () => {
  const files = await Promise.all([{ name: 'A.sav', bytes: noise(32768) }, { name: 'a.sav', bytes: noise(32768, 2) }, { name: 'bad.sav', bytes: noise(77) }].map(inspect)); assert.ok(commonSystems(files.slice(0, 2)).includes('gb'));
  const r = await convertMany(files, 'gb', 'raw', { extras: [{ name: 'A.rtc', bytes: filled(3) }] }); assert.equal(r.files.length, 0); assert.equal(r.failed.length, 3, 'a wrong clock file is an error, not ignored');
  const ok = await convertMany(files, 'gb', 'raw', {}); assert.deepEqual(ok.files.map((f) => f.name), ['A.srm', 'a (2).srm']); assert.equal(ok.failed[0].name, 'bad.sav'); assert.equal(ok.reports.length, 2);
  const card = { name: 'card.mcr', bytes: ps1Build([ps1Save('BESLES-00001A', 1, 1), ps1Save('BESLES-00002B', 1, 2)]) }; assert.equal((await convertMany([card], 'ps1', 'mcs')).files.length, 2, 'every save on a card is exported');
});
test('save states of other emulators are named, not opened', () => {
  assert.match(foreignState(zipStore([{ name: 'PCSX2 Savestate Version.id', data: noise(4) }]), 'x.p2s'), /PCSX2/); assert.match(foreignState(zipStore([{ name: 'BizState 1.0', data: noise(4) }]), 'x.State'), /BizHawk/); assert.match(foreignState(put(filled(64), 0, 'GTSE01'), 'GTSE01.s01'), /Dolphin/);
  assert.equal(foreignState(noise(8192), 'x.sav'), ''); assert.equal(foreignState(zipStore([{ name: 'a.sav', data: noise(4) }]), 'x.zip'), '');
});
test('damaged input never crashes a reader in an unplanned way', async () => {
  const odd = new Map(); const cases = []; let seed = 7; const rnd = (n) => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) % n; };
  for (const sys of SYSTEMS.filter((x) => !x.folder)) for (const parts of SAMPLES[sys.id]) for (const f of targets(sys.id, parts)) if (!f.writeOnly) cases.push([sys.id, f, (await write(sys.id, f.id, parts, OPTS, 'game')).files[0].bytes]);
  for (const [id, f, good] of cases) for (let i = 0; i < 6; i += 1) {
    let b = good.slice(); if (i === 0) b = b.slice(0, rnd(b.length)); else if (i === 1) b = concat(b, noise(1 + rnd(700), i)); else if (i === 2) b = filled(0); else for (let k = 0; k < 12; k += 1) b[rnd(Math.min(b.length, i === 3 ? 256 : b.length))] = rnd(256);
    try { f.detect(b); const r = await read(b, id, f.id, { name: 'x', rom, disk, key, sfo }); cardViews(getSystem(id), r.parts).forEach((v) => v.list(r.parts[v.part])); } catch (e) { if (e.name !== 'SaveError' && e.constructor.name !== 'SaveError') odd.set(`${id}/${f.id}: ${e.message}`, i); }
  }
  assert.deepEqual([...odd.keys()], []);
});

const without = async (ids, fn) => { try { setKeys(ids === null ? {} : Object.fromEntries(Object.entries(fakeKeys).filter(([id]) => ids.includes(id)))); return await fn(); } finally { setKeys(fakeKeys); } };
test('without console keys: what is possible works, and the rest says what to do', async () => {
  const card = SAMPLES.ps1[0].card; const card2 = SAMPLES.ps2[0].card; const mcx = await out1('ps1', 'mcx', { card }); const signed = await out1('ps1', 'vmp', { card });
  await without(null, async () => {
    assert.ok(KEY_GROUPS.every((g) => keyState(g.id) === (g.open.length ? 'none' : 'open') && g.without.length > 40 && g.open.every((id) => id in g.keys)));
    // .vmp and .psv open and are written without a signature
    assert.ok(same((await read(signed, 'ps1', 'vmp')).parts.card, card)); const v = await write('ps1', 'vmp', { card }, {}, 'x'); assert.match(v.notes.join(), /no signature/); assert.ok(same(v.files[0].bytes.slice(0x20, 0x34), filled(20))); assert.ok(same((await read(v.files[0].bytes, 'ps1', 'vmp')).parts.card, card));
    for (const [sys, parts] of [['ps1', { card }], ['ps2', { card: card2 }]]) { const o = await defaults(sys, 'psv', parts); const w = await write(sys, 'psv', parts, o, 'x'); assert.match(w.notes.join(), /no signature/); assert.equal((await verify(sys, 'psv', parts, w, o)).level, 'same'); }
    assert.equal(detect(mcx, 'x.mcx').candidates[0].format, 'mcx'); await assert.rejects(read(mcx, 'ps1', 'mcx'), /MemcardRex.*Console keys/); await assert.rejects(write('ps1', 'mcx', { card }, {}, 'x'), /console keys/); await assert.rejects(write('psp', 'enc', SAMPLES.psp[0], OPTS, 'x'), /console keys for PSP/);
    assert.deepEqual(findKeys(ascii(`a = ${hex(noise(16, 3))}\nb = 0x12, 0x34`)), []); assert.deepEqual(findKeys(noise(4000)), []); assert.deepEqual(savedKeys(), {});
  });
  await without(['mcx'], async () => { const r = await read(mcx, 'ps1', 'mcx'); assert.deepEqual(r.notes, []); assert.ok(same(r.parts.card, card)); assert.equal(keyState('mcx'), 'open'); });
  for (const sys of SYSTEMS) for (const f of sys.formats) if (f.keys) assert.ok(KEY_GROUPS.some((g) => g.id === f.keys), `${sys.id}/${f.id}`);
});
test('PSP saves need only the keys for their own kind', async () => {
  const data = put(filled(4096), 100, 'plain text in here'); const GB = { 0x41: ['psp18', 'psp100', 'psp5pre', 'psp5post'], 0x21: ['psp14', 'psp87', 'psp3pre', 'psp3post'], 1: ['psp4', 'psp83'] }; const at = sfo.length - 16 - 128;
  for (const [mode, ids] of Object.entries(GB)) {
    const s = sfo.slice(); s[at] = Number(mode); const f = (await write('psp', 'enc', { data, sfo: s }, { key }, 'x')).files;
    await without(ids, async () => { for (const ctx of [{ key, sfo: f[1].bytes }, { key }]) assert.ok(same((await read(f[0].bytes, 'psp', 'enc', ctx)).parts.data, data), mode); });
    await without(ids.slice(1), () => assert.rejects(read(f[0].bytes, 'psp', 'enc', { key, sfo: f[1].bytes }), /console keys for PSP/));
    await without(Object.entries(GB).find(([m]) => m !== mode)[1], () => assert.rejects(read(f[0].bytes, 'psp', 'enc', { key }), /console keys for PSP/));
  }
  const open = sfo.slice(); open[at] = 0; await without(null, async () => { const r = await read(data, 'psp', 'enc', { sfo: open }); assert.ok(same(r.parts.data, data)); assert.match(r.notes.join(), /not encrypted/); });
});
test('Virtual Console saves that Dolphin unlocked open without keys', async () => {
  const sram = noise(8192, 60); await without(null, async () => {
    const nes = concat(put(filled(64), 0, 'EBDM'), sram); assert.deepEqual(detect(nes, 'savedata.bin').candidates[0], { system: 'nes', format: 'wii', score: 112 }); assert.ok(same((await read(nes, 'nes', 'wii')).parts.sram, sram));
    const sega = (d) => { const h = filled(49152); put(h, 0, 'VCSD'); put(h, 12, 'SRAM'); put32(h, 16, d.length, true); h.set(d, 20); return h; };
    assert.deepEqual(detect(sega(sram), 'savedata.bin').candidates.slice(0, 2).map((c) => c.system).sort(), ['md', 'sms']); assert.equal(detect(sega(sram), 'savedata.bin').certain, false);
    assert.ok(same((await read(sega(sram), 'sms', 'wii')).parts.sram, sram)); assert.ok((await read(sega(noise(128, 61)), 'md', 'wii')).parts.direct);
    const flash = noise(131072, 62); assert.equal(detect(flash, 'EEP_NMQE').candidates[0].format, 'wii'); assert.notEqual(detect(flash, 'EEP.bin').candidates[0]?.format, 'wii'); assert.ok(same((await read(flash, 'n64', 'wii')).parts.flash, flash));
    const locked = filled(0xf140 + 0x80 + 64 + 64); put32(locked, 0xf0c0, 0x70); put(locked, 0xf0c4, 'Bk'); put32(locked, 0xf0cc, 1); put(locked, 0xf124, 'FAAE'); put32(locked, 0xf140, 0x03adf17e); put32(locked, 0xf144, 64); locked[0xf14a] = 1; put(locked, 0xf14b, 'savedata.bin');
    await assert.rejects(read(locked, 'nes', 'wii'), /holds savedata\.bin.*Dolphin.*Console keys/);
  });
});

// Runs only where someone has their own keys: SAVESWAP_KEYS=/path/to/keyfile npm test
test('a real key file is recognized', { skip: !process.env.SAVESWAP_KEYS }, async () => {
  const { readFileSync } = await import('node:fs');
  try { setKeys({}); findKeys(new Uint8Array(readFileSync(process.env.SAVESWAP_KEYS))); assert.deepEqual(KEY_GROUPS.filter((g) => keyState(g.id) !== 'all').map((g) => g.id), []); } finally { setKeys(fakeKeys); }
});

test('the console list covers every format, from A to Z', async () => {
  const { CONSOLES, formatsOf } = await import('../src/core/consoles.js'); const { SYSTEMS_AZ } = await import('../src/core/systems.js');
  for (const s of SYSTEMS) { const rows = CONSOLES.filter((c) => c.id === s.id); assert.ok(rows.length, s.id); for (const f of s.formats) assert.ok(rows.some((c) => formatsOf(c, s).includes(f)), `${s.id}/${f.id}`); for (const c of rows) assert.ok(!c.only || c.only.length === formatsOf(c, s).length, c.name); }
  for (const list of [CONSOLES, SYSTEMS_AZ]) { const n = list.map((x) => x.name); assert.deepEqual(n, [...n].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))); assert.equal(new Set(n).size, n.length); }
});

// Each case below was first seen in saves from real emulators. The data here is made up.
test('layouts found in real emulator folders', async () => {
  const eq = (a, b) => assert.ok(same(a, b)); const bytes = (r) => r.files[0].bytes;
  // PPSSPP leaves the 16-byte padding out of the file, but counts it as zeros in the checksum.
  const key = noise(16, 9); const data = put(filled(4100), 50, 'words'); const f = (await write('psp', 'enc', { data, sfo }, { key: hex(key), inner: 'DATA.BIN' })).files;
  const cut = f[0].bytes.slice(0, 16 + 4100); const r = pspDecrypt(cut, { key }); eq(r.data, data);
  assert.throws(() => pspDecrypt(cut, { key: noise(16, 3) }), /does not open/);
  const enc = (d) => pspEncrypt(d, { key: hex(key), sfo, name: 'DATA.BIN' }, noise(16, 4)); const tail = enc(data).data.slice(-12); const z = enc(concat(data, tail)); assert.ok(z.data.slice(-12).every((v) => v === 0));
  const p = pspDecrypt(z.data.slice(0, -12), { key, sfo: z.sfo }); assert.ok(p.proven); eq(p.data, data);

  // Controller Pak stored with every 4 bytes swapped, as older RetroArch cores did.
  const pak = pakBuild([pakSave('NAAA', 3, 7)]); const srm = filled(0x48800, 0xff); srm.set(swapBytes(pak, 4), 0x800); srm.set(swapBytes(pakBuild([]), 4), 0x8800);
  const n = await read(srm, 'n64', 'srm'); assert.deepEqual(Object.keys(n.parts), ['pak1']); eq(n.parts.pak1, pak); assert.match(n.notes.join(), /swapped/);

  // FlashRAM file that stops early.
  const part = noise(48 * 1024); const fla = await read(part, 'n64', 'flash-emu'); assert.equal(fla.parts.flash.length, 131072); eq(bytes(await write('n64', 'flash-emu', fla.parts, {})).slice(0, part.length), part);
  assert.match(fla.notes.join(), /instead of 128 KB/); assert.equal(detect(part, 'game.fla').candidates[0].format, 'flash-emu'); assert.ok(!detect(part, 'game.srm').candidates.some((c) => c.system === 'n64'));

  // One byte value everywhere is unused memory, not a Mega Drive save.
  assert.equal(detect(put(filled(2048), 0, filled(1200, 0x60)), 'game.srm').certain, false);
  assert.ok(detect(noise(256), 'tilt.sav').candidates.some((c) => c.system === 'gb')); eq((await read(noise(256), 'gb', 'raw')).parts.sram, noise(256));
  assert.ok(detect(put(noise(5248), 5247, [7]), 'game.srm').candidates.some((c) => c.system === 'md')); assert.equal(detect(noise(777), 'x.srm').certain, false);

  // Small saves in N64-hosted emulators, and what does not fit.
  for (const to of ['neon64', 'ed64']) { const p = { sram: noise(2048) }; const w = await write('nes', to, p, {}); assert.equal((await verify('nes', to, p, w)).level, 'padded'); }
  const big = { sram: noise(65536) }; await assert.rejects(write('gb', 'gb64', big, { color: 'gb' }), /Game Boy Color/); assert.equal((await verify('gb', 'gb64', big, await write('gb', 'gb64', big, { color: 'gbc' }))).level, 'same');
  await assert.rejects(write('saturn', 'saroomems', { internal: saturnBlank(SAT_INTERNAL) }, {}), /no saves/);
  assert.match((await read(put(filled(131072, 0xff), 0, noise(8192)), 'gba', 'raw')).notes.join(), /first 8 KB/);
});

test('one game’s own folder opens without the folders around it', async () => {
  const zip = (o) => zipStore(Object.entries(o).map(([name, data]) => ({ name, data }))); const d = noise(64); const U = '0123456789ABCDEF0123456789ABCDEF';
  const cases = [
    ['3ds', 'azahar', { '00123400/data/00000001/main': d }, 'title/00040000/00123400/data/00000001/main'],
    ['3ds', 'azahar', { '00000123/user/main': d, '00000123/icon': d }, 'extdata/00000000/00000123/user/main'],
    ['wiiu', 'cemu', { '10101010/user/80000001/main': d, '10101010/meta/meta.xml': d }, 'usr/save/00050000/10101010/user/80000001/main'],
    ['switch', 'yuzu', { '0100AAAABBBB0000/main': d }, '/0100AAAABBBB0000/main'],
    ['switch', 'yuzu', { [`nand/user/save/${U}/0100AAAABBBB0000/main`]: d }, `save/0000000000000000/${U}/0100AAAABBBB0000/main`],
    ['vita', 'vita3k', { 'PCSB00000/main': d }, 'savedata/PCSB00000/main'],
    ['vita', 'vita3k', { 'ux0/user/00/savedata/PCSB00000/main': d, 'ux0/user/00/savedata/PCSB00000/sce_sys/safemem.dat': d }, 'savedata/PCSB00000/main'],
  ];
  for (const [sys, fmt, files, want] of cases) {
    const b = zip(files); const hit = detect(b, 'folder.zip'); assert.ok(hit.certain, want); assert.deepEqual([hit.candidates[0].system, hit.candidates[0].format], [sys, fmt]);
    const { parts } = await read(b, sys, fmt); assert.ok(same(parts.main || parts['80000001/main'], d), want);
    const o = Object.fromEntries(optionsFor(sys, fmt, parts).map((x) => [x.id, x.value])); const w = await write(sys, fmt, parts, o, 'x');
    assert.ok(zipList(w.files[0].bytes).some((x) => x.name.endsWith(want)), want); assert.equal((await verify(sys, fmt, parts, w, o)).level, 'same');
  }
  // A PSP save folder has a name a PS3 save could have. PARAM.SFO says which it is.
  const sf = (cat) => { const s = filled(36 + 12 + 4); put(s, 0, '\0PSF'); put32(s, 8, 36, true); put32(s, 12, 48, true); put32(s, 16, 1, true); put16(s, 20, 0, true); put32(s, 24, 3, true); put32(s, 28, 4, true); put32(s, 32, 0, true); put(s, 36, 'CATEGORY'); put(s, 48, cat); return s; };
  const of = (cat) => zip({ 'NPUZ00000/PARAM.SFO': sf(cat), 'NPUZ00000/DATA.BIN': d });
  assert.equal(detect(of('MS'), 'folder.zip').candidates.length, 0); await assert.rejects(read(of('MS'), 'ps3', 'rpcs3'), /PSP save/); assert.equal(detect(of('SD'), 'folder.zip').candidates[0].system, 'ps3');
});
