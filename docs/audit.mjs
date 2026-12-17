// Writes the coverage, compatibility, testing and roadmap pages from the registry and docs/evidence.mjs.
import { readFileSync, writeFileSync } from 'node:fs';
import { SYSTEMS_AZ as SYSTEMS } from '../src/core/systems.js';
import { ADDED, COMMITS, CROSS, LICENCES, SAMPLE, SOURCES } from './evidence.mjs';
import { KEY_GROUPS } from '../src/core/keys.js';
import { CONSOLES, formatsOf } from '../src/core/consoles.js';

const cell = (s) => String(s).replace(/\|/g, '\\|').replace(/\s*\n\s*/g, ' ');
const table = (head, rows) => [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.map(cell).join(' | ')} |`), ''].join('\n');
const all = SYSTEMS.flatMap((s) => s.formats.map((f) => ({ s, f, key: `${s.id}/${f.id}` }))); const isState = (f) => f.id === 'state';
const link = (src) => { const [repo, path] = src.split(': '); return `[${repo.split('/')[1]}/${path.split('/').pop()}](https://github.com/${repo}/blob/${COMMITS[repo]}/${path})`; };
const ext = (f) => f.ext.map((e) => `\`.${e}\``).join(' ') || 'none'; const users = (f) => f.usedBy.split(/, (?![^(]*\))/).map((x) => x.trim()).filter(Boolean);
const sampled = ({ s, f }) => (SAMPLE[s.id] || '').split(' ').find((x) => x.replace('*', '') === f.id);
const tested = (x) => (CROSS[x.key] ? 'Made-up saves, real files (reading), another tool’s data' : sampled(x) ? `Made-up saves, real files${sampled(x).endsWith('*') ? ' (reading)' : ''}` : 'Made-up saves only');
const source = (x) => (SOURCES[x.key] ? SOURCES[x.key].map(link).join(', ') : '[FORMATS.md](FORMATS.md#sources)');
const status = ({ f }) => (f.readOnly ? 'Read only' : f.writeOnly ? 'Write only' : 'Read and write');
/** Feeds plain noise of many sizes to a format. If it answers, it goes by size alone. */
const noise = (n) => Uint8Array.from({ length: n }, (_, i) => (Math.imul(i + 1, 2654435761) >>> 24) | 1); const probes = [128, 256, 512, 1024, 2048, 4096, 8192, 8190, 16384, 32768, 65536, 131072, 524288, 8704, 33280, 66048, 73728, 133120, 32812, 32816, 48, 296960].map(noise);
const how = (f) => (/^\(\) ?=> ?0$/.test(f.detect.toString()) ? 'You choose' : probes.some((b) => { try { return f.detect(b) > 0; } catch { return false; } }) ? 'By size, then asks' : 'By content');
const paths = (s, f) => s.formats.filter((g) => g !== f && !g.readOnly && (s.folder || f.carries.some((k) => g.carries.includes(k)))).length;
const holds = (s, f) => [...new Set(f.carries.map((k) => s.parts[k].replace(/ \d$/, '')))].join(', ');
const page = (name, text) => writeFileSync(new URL(name, import.meta.url), `${text.trim()}\n`); const made = 'Generated with `npm run docs` from the app’s own format list and `docs/evidence.mjs`. Do not edit by hand.';
const pairs = all.filter((x) => !x.f.writeOnly).reduce((n, x) => n + paths(x.s, x.f), 0); const tests = (readFileSync(new URL('../test/formats.test.mjs', import.meta.url), 'utf8').match(/^\s*test\(/gm) || []).length - 1 + SYSTEMS.filter((s) => !s.folder).length;

page('SAVE_FORMAT_COVERAGE.md', `# Save format coverage

${made}

${SYSTEMS.length} consoles, ${all.length} format entries, ${pairs} conversions between two different formats of one console. “Conversion” counts the formats a file can become. “Testing” says what stands behind it: every format is tested with made-up saves, and some were also compared with real files. **No format was tested in an emulator or on hardware as part of this project.**

${table(['Platform', 'Used by', 'Format', 'Extension', 'Holds', 'Detection', 'Open', 'Write', 'Conversion', 'Check after writing', 'Testing', 'Source', 'Status'], all.map((x) => [x.s.name, x.f.usedBy, `${x.f.name}${ADDED.includes(x.key) ? ' (new)' : ''}`, ext(x.f), holds(x.s, x.f), how(x.f), x.f.writeOnly ? 'No' : 'Yes', x.f.readOnly ? 'No' : 'Yes', x.f.writeOnly ? 0 : paths(x.s, x.f), x.f.readOnly ? 'n/a' : x.f.writeOnly ? 'No' : 'Yes', tested(x), source(x), status(x)]))}`);

page('FORMAT_SPECIFICATIONS.md', `# Format specifications

Layouts added or changed in the format audit, in the form the app uses them. Older formats are described in [FORMATS.md](FORMATS.md) and in the comments of the file that reads them. Numbers are little-endian unless noted. Links go to the exact version that was read.

## Game Boy clocks (MBC3)

| Layout | Bytes | Contents |
|---|---|---|
| mGBA, VBA-M, SameBoy, BGB | 48 (older: 44) | Five live registers, then five latched, each 32-bit. Then Unix seconds, 64-bit (44-byte version: 32-bit). |
| Gambatte \`.rtc\` | 8 | The Unix time at which the clock would have read zero. No registers, stop flag or overflow flag. |
| Mesen \`.rtc\` | 13 | Seconds, minutes, hours, day low, day high and flags. Then the time in **milliseconds, big-endian**, 64-bit. |
| ares \`.rtc\` | 13 | The same five registers. Then the time in seconds, 64-bit. |
| MiSTer | 512 after the save | Time (32-bit), registers packed into 29 bits (seconds 6, minutes 6, hours 5, days 10, overflow 1, stop 1), two zero bytes, then FF. |

Flags in the day-high byte: bit 0 is day bit 8, bit 6 is stop, bit 7 is overflow. Mesen and ares files have the same size. The app reads the time both ways, and only one gives a possible date. MiSTer counts in local time, so the app moves the time by this computer’s time zone. Sources: ${['gb/rtcgambatte', 'gb/rtcmesen', 'gb/rtcares', 'gb/mister'].flatMap((k) => SOURCES[k]).map(link).join(', ')}.

Clocks of the HuC-3 and TAMA5 chips (12, 17, 40 or 136 bytes after the save) are kept byte for byte and never changed. Sources: ${SOURCES['gb/tail'].map(link).join(', ')}.

## GBA and WonderSwan clocks

- **mGBA:** 16 bytes after the save. Year, month, day, weekday, hour, minute, second (BCD), control byte, then Unix seconds (64-bit).
- **Mesen \`.rtc\`:** 18 bytes. The same eight, two alarm bytes, then Unix seconds, 64-bit, **big-endian**.
- **ares WonderSwan \`.rtc\`:** 18 bytes. The date in BCD, status, Unix seconds (64-bit), two alarm bytes.
- **MiSTer (both cores):** 512 bytes after the save, the same 16 bytes 32 times: \`TR\`, then without gaps seconds 7 bits, minutes 7, hours 6, weekday 3, day 6, month 5, year 8 (BCD) and 32 bits of local time, then zeros.

Sources: ${['gba/rtcmesen', 'gba/mister', 'ws/rtcares', 'ws/mister'].flatMap((k) => SOURCES[k]).map(link).join(', ')}.

## Super Famicom clocks (S-RTC and SPC7110)

Snes9x writes 20 bytes: 16 registers, one per byte, then 32-bit Unix seconds. bsnes and ares write 16: the same registers, two per byte with the lower one first, then 64-bit seconds. Sources: ${['snes/rtcsnes9x', 'snes/rtcbsnes'].flatMap((k) => SOURCES[k]).map(link).join(', ')}.

## Famicom Disk System patches

Mesen and Nestopia save the changes to the disk as an IPS or UPS patch against the \`.fds\` file they loaded, with its 16-byte header if it has one. So both reading and writing need that exact file. UPS has checksums of both versions and the app checks them. IPS has none, so the app only checks that the result is still a disk. Sources: ${['fds/ips', 'fds/ups'].flatMap((k) => SOURCES[k]).map(link).join(', ')}.

## Neo Geo Pocket

Header: 16-bit 0x53, 16-bit block count, 32-bit file length. Each block: 32-bit address (0x200000 first chip, 0x800000 second), length, data. Mednafen’s length is 16-bit with two unused bytes after it, RACE’s is 32-bit. The app cuts blocks so each emulator can load them. ares keeps the whole flash chip, so the ROM is needed to find the changes. Sources: ${['ngp/flash', 'ngp/race', 'ngp/chip'].flatMap((k) => SOURCES[k]).map(link).join(', ')}.

## Neo Geo

- **Byte order:** cabinet memory is in console order in Geolith, with each pair of bytes swapped in MAME, FinalBurn Neo and MiSTer. The text “BACKUP RAM OK” at 0x10 shows which.
- **MiSTer:** 73,728 bytes: 64 KB cabinet memory, then 8 KB memory card, both swapped. Cartridge games use the first 2 KB of the card area, CD games all of it.
- **FinalBurn Neo \`.fs\`:** \`FB1 FS1 \`, chunk size, three version numbers, packed size, 32-byte game name, frame number, 12 zero bytes, then zlib data. Writing reuses the header of a file FinalBurn Neo made.
- **FinalBurn Neo \`.fc\`:** \`FB1 FC1 \`, size, versions, zeros (32 bytes in all), then the card on every second byte.

Sources: ${['neogeo/nv', 'neogeo/nvswap', 'neogeo/mister', 'neogeo/fs', 'neogeo/fc'].flatMap((k) => SOURCES[k]).map(link).join(', ')}.

## Memory cards

- **PCSX2 folder card:** \`_pcsx2_superblock\` (8 KB) marks the card. Each save is a folder. \`_pcsx2_meta_directory\` and \`_pcsx2_meta/<file>\` hold the original 512-byte directory entries, \`_pcsx2_index\` the order and times. The times are the console’s clock written as if it were UTC. ${SOURCES['ps2/folder'].map(link).join(', ')}
- **Action Replay MAX:** \`Ps2PowerSave\`, CRC-32 of the file with this field at zero, folder name, title, packed size + 4, file count, unpacked size, then LZARI data. ${SOURCES['ps2/max'].map(link).join(', ')}
- **GameCube GameShark:** 0x150 bytes starting \`GCSAVE\`, directory entry at 0x110 with its block count always 1. **MaxDrive:** 0xC0 bytes starting \`DATELGC_SAVE\`, entry at 0x80 with its 16-bit fields swapped. ${SOURCES['gc/gcs'].map(link).join(', ')}
- **Nexus \`.dcm\`:** a VMU image with every four bytes reversed. ${SOURCES['dc/dcm'].map(link).join(', ')}
- **PC Engine on MiSTer:** 2 KB backup RAM, then 128 KB if Memory Base 128 is on. ${SOURCES['pce/mister'].map(link).join(', ')}
- **PicoDrive Sega CD:** 8 KB internal memory, then a 64 KB RAM cartridge. ${SOURCES['scd/pico'].map(link).join(', ')}

## PS Vita and PS4 folders

Only decrypted folders. Files are moved, never changed.

| Place | Folder |
|---|---|
| Vita3K | \`ux0/user/00/savedata/<game ID>/\` |
| PS Vita, Apollo Save Tool | \`data/savegames/<game ID>_<folder>/\` |
| shadPS4 | \`home/1000/savedata/<game ID>/<folder>/\` |
| PS4, Apollo Save Tool | \`PS4/APOLLO/<user>_<game ID>_<folder>/\` |

Sources: ${['vita/vita3k', 'vita/apollo', 'ps4/shadps4', 'ps4/apollo'].flatMap((k) => SOURCES[k]).map(link).join(', ')}.`);

page('CONVERSION_COMPATIBILITY.md', `# Which format converts to which

${made}

Saves only move between formats of one console, and only if the target can hold something the save has. When part of a save does not fit, the app says which part. “Kept” means the saved data is the same after the file is opened again. It is a check of the file, not a promise that an emulator will load it.

${SYSTEMS.map((s) => { const to = s.formats.filter((f) => !f.readOnly); return `## ${s.name}\n\n${table(['From', 'Can become', 'May lose'], s.formats.filter((f) => !f.writeOnly).map((f) => { const t = to.filter((g) => g !== f && (s.folder || f.carries.some((k) => g.carries.includes(k)))); const lose = s.folder ? [] : f.carries.map((k) => [k, t.filter((g) => !g.carries.includes(k))]).filter(([, l]) => l.length); return [f.name, t.map((g) => g.name).join(', ') || 'Nothing else', lose.map(([k, l]) => `${s.parts[k]} (${l.length === t.length ? 'all' : l.map((g) => g.name).join(', ')})`).join('; ') || 'Nothing']; }))}`; }).join('\n')}`);

const emu = (k) => /emulator|dump/i.test(k); const entries = all.flatMap((x) => users(x.f).map((u) => ({ ...x, u }))); const soft = entries.filter((x) => emu(x.f.kind) && !/cartridge dump|card dump|flash cart|everdrive|save editor|gamefaqs/i.test(x.u)); const hard = entries.filter((x) => !emu(x.f.kind) || /everdrive|dump|flash cart|cart/i.test(x.u));
const rows = (list) => table(['Program or device', 'Console', 'Format', 'Status', 'Testing'], [...list].sort((a, b) => a.u.localeCompare(b.u, 'en')).map((x) => [x.u, x.s.name, x.f.name, status(x), tested(x)]));
page('EMULATOR_COMPATIBILITY.md', `# Emulators

${made}

${soft.length} entries. The layouts come from each emulator’s source code or from real files. **Converted files were not loaded in these emulators.** Programs that share a format share one entry in the app, so there are no duplicate converters.

${rows(soft)}
## Source versions that were read

Read for facts about file layouts. Their code is not part of SaveSwap.

${table(['Project', 'Commit', 'Its licence'], Object.entries(COMMITS).map(([r, c]) => [`[${r}](https://github.com/${r}/tree/${c})`, `\`${c.slice(0, 10)}\``, LICENCES[r] || 'See the project']))}`);
page('ORIGINAL_HARDWARE_COMPATIBILITY.md', `# Original hardware and accessories

${made}

Dumpers, flash cartridges, memory card readers, cheat devices, FPGA consoles and official services. **No converted file was tested on hardware.** Keep the old save before you write a new one back.

${rows(hard)}
## What can stop a save from working on a console

- **Account or console signatures:** PS3, PS4, PS Vita, Xbox, Xbox 360 and Wii saves carry them. The app never makes a signature for another account. It says when another tool, such as Apollo Save Tool, must do that step.
- **Memory card locks:** F-Zero GX and Phantasy Star Online tie a save to one GameCube card. Adding the save to your own card under Saves updates the lock.
- **Clocks:** a cartridge’s own clock chip is not part of the save file. Set it with the dumper or flash cartridge.`);

page('KNOWN_LIMITATIONS.md', `# Known limits

## Tested less than it could be

- No converted file was loaded in an emulator or on a console in this project. Every result is opened again by the app and compared, which finds writing mistakes but not a wrong idea of the format.
- ${all.filter((x) => !sampled(x) && !CROSS[x.key]).length} of ${all.length} formats were only tested with made-up saves. [SAVE_FORMAT_COVERAGE.md](SAVE_FORMAT_COVERAGE.md) shows which.

## Detection

- Many raw saves have no mark at all. For these the app asks for the console. It never guesses from the extension alone.
- A Genesis 8-bit save does not say which chip the game has. Files under 512 bytes are treated as EEPROM.
- MiSTer’s HuC-3 clock looks like its normal clock block. The app reads it as a normal one.

## Clocks

- Gambatte’s clock file has no stop flag, overflow flag or latched copy. The app tells you when a save loses one.
- MiSTer uses local time. The app uses this computer’s time zone, so convert on a computer in the same zone as the MiSTer.
- HuC-3 and TAMA5 clocks are kept but not translated between emulators.

## Only read

${all.filter((x) => x.f.readOnly && !isState(x.f)).map((x) => `- **${x.s.name}, ${x.f.name}:** ${x.f.readOnly}`).join('\n')}

## Protected saves

- PS Vita, PS4 and Switch saves must be decrypted on the console first. PS5, Xbox One and newer are not supported.
- These can use console keys, which do not come with the app: ${all.filter((x) => x.f.keys).map((x) => `${x.s.name} “${x.f.name}”`).join(', ')}. [FORMATS.md](FORMATS.md#formats-that-can-use-console-keys) says what works without them.
- Without console keys, \`.vmp\` and \`.psv\` files are written without a signature. A console refuses them until they are signed, for example with Apollo Save Tool.
- PS3 and many PSP saves also need the game’s own key.

## Other

- Action Replay MAX files do not keep dates and attributes.
- A FinalBurn Neo \`.fs\` can only be written over the header of a file the emulator made for that game.
- A zip or save that unpacks to more than 512 MB is refused.
- Deleted PlayStation and PlayStation 2 saves are named but not restored.
- Save states: see “What an extension tells you” in [FORMATS.md](FORMATS.md). States from PCSX2, BizHawk, Dolphin, PPSSPP and VisualBoyAdvance are named and refused.`);

page('TEST_COVERAGE.md', `# Tests

Run \`npm test\`. There are ${tests} tests. Every save in them is made up in code, so there are no game files in the project.

| Kind | What it covers |
|---|---|
| Every format, every target | One test per console writes each format, checks it is recognized, opens it and compares. A new format in the registry is tested without extra work. |
| Exact bytes | Clock layouts, byte order, checksums and headers are compared with values worked out by hand from the source code. |
| Limits and damage | Cut, oversized, empty and changed files. A fuzz test changes every format’s output six ways and fails if a reader stops with anything but a clear message. |
| Safety | Zip damage, unsafe names, unpacking limits, unsafe folder names. |
| Reports and batches | Hashes against Node’s own SHA-256, what was left out, no keys in the report, problems listed. |

## What was checked, and how

| Level | Formats |
|---|---|
| Made-up saves (automatic) | ${all.length} |
| Real files, compared during development, not in the project | ${all.filter(sampled).length} |
| Another tool’s published data | ${Object.keys(CROSS).length} (${Object.keys(CROSS).map((k) => CROSS[k]).join(' ')}) |
| Loaded in an emulator | 0 |
| Loaded on a console | 0 |`);

const later = [
  ['Load results in emulators', 'PCSX2 folder cards, MAX files, Dolphin \`.gcs\`, mGBA and Gambatte clocks first. Needs only test saves made in homebrew.'],
  ['Compare new formats with real files', 'MiSTer Game Boy, GBA, WonderSwan, Neo Geo and PC Engine saves, and Nexus \`.dcm\`.'],
  ['Write CodeBreaker and SharkPort PS2 files', 'The layouts are known from reading. A checked writer is missing. \`.psu\` covers the need.'],
  ['RetroArch saves packed with Zstandard', 'Optional in newer RetroArch builds. Needs a Zstandard unpacker.'],
  ['N64DD disk saves', 'Mupen64Plus writes whole disks (\`.ndr\`, \`.d6r\`) or RAM only (\`.ram\`). Not compared in detail.'],
  ['Translate HuC-3 clocks', 'SameBoy, mGBA, FlashGBX and MiSTer each have a layout. The data is already kept.'],
];
const not = [
  ['TIC-80, PICO-8, Arduboy, Uzebox', 'Each has one emulator family and one layout, so there is nothing to convert to.'],
  ['N-Gage, J2ME phones', 'Saves are a folder of app files, or a record store that each emulator keeps in its own way. No shared layout was confirmed.'],
  ['Supervision, Gamate, Game.com and similar', 'No battery saves, or no emulator format was confirmed.'],
  ['Arcade games in general', 'MAME and FinalBurn Neo keep each board’s memory in its own layout. Only Neo Geo is handled.'],
  ['Home computers', 'Saves are on disk or tape images, which belong to disk tools. MSX PAC memory is supported.'],
  ['Retro Freak', 'No public description was found.'], ['PS5, Xbox One and newer', 'Encrypted for one account, with no documented way to open them.'],
];
page('SAVE_FORMAT_ROADMAP.md', `# What could come next

${table(['Work', 'Why, and what is missing'], later)}
## Looked at and left out

${table(['Platform', 'Reason'], not)}`);
const start = '<!-- list: npm run docs -->'; const end = '<!-- /list -->'; const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8').replace(/game saves for \d+ consoles/, `game saves for ${CONSOLES.length} consoles`);
// Every console and format of the app must be in the list, and the list may only name ones the app has.
for (const c of CONSOLES) { const s = SYSTEMS.find((x) => x.id === c.id); const no = s ? (c.only || []).filter((id) => !s.formats.some((f) => f.id === id)) : [c.id]; if (no.length) throw new Error(`src/core/consoles.js: ${c.name} names ${no.join(', ')}, which the app does not have`); }
for (const { s, f } of all) if (!CONSOLES.some((c) => c.id === s.id && (!c.only || c.only.includes(f.id)))) throw new Error(`src/core/consoles.js: ${s.name} “${f.name}” is missing`);
const listed = (c) => ({ formats: formatsOf(c, SYSTEMS.find((s) => s.id === c.id)) });
const types = (s) => s.formats.map((f) => `${f.name}${f.ext.length ? ` (${f.ext.slice(0, 4).map((e) => `.${e}`).join(', ')})` : ''}${f.readOnly ? ' ¹' : f.writeOnly ? ' ²' : ''}${f.keys ? ' ³' : ''}`).join(' · ');
const projects = Object.keys(COMMITS).map((r) => `[${r.split('/')[1]}](https://github.com/${r})${LICENCES[r] ? ` (${LICENCES[r]})` : ''}`).join(', ');
const fill = (t, a, b, body) => { const i = t.indexOf(a); const j = t.indexOf(b, i); if (i < 0 || j < 0) throw new Error(`README.md has no ${a}`); return `${t.slice(0, i + a.length)}\n${body}\n${t.slice(j)}`; };
writeFileSync(new URL('../README.md', import.meta.url), fill(fill(fill(readme, '<!-- keys: npm run docs -->', '<!-- /keys -->', table(['Format', 'Without keys'], KEY_GROUPS.map((g) => [`**${g.name}**`, g.without]))), start, end, `${CONSOLES.length} consoles and ${all.length} save types, in alphabetical order by company. Some consoles share save types.\n\n${table(['Console', 'Save types'], CONSOLES.map((c) => [`**${c.name}**`, types(listed(c))]))}\n¹ Can be opened but not written. ² Can be written but not opened. ³ Partly locked or signed: see [console keys](#console-keys) for what works without them.`), '<!-- projects -->', '<!-- /projects -->', projects));
export const counts = { consoles: SYSTEMS.length, formats: all.length, pairs, soft: soft.length, hard: hard.length, sampled: all.filter(sampled).length, tests, projects: Object.keys(COMMITS).length };
