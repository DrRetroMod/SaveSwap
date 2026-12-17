// Writes docs/FORMATS.md from the same registry the app uses, so the two cannot disagree.
import { writeFileSync } from 'node:fs';
import { KEY_GROUPS } from '../src/core/keys.js';
import { SYSTEMS_AZ as SYSTEMS } from '../src/core/systems.js';
import { counts } from './audit.mjs';

const cell = (s) => String(s).replace(/\|/g, '\\|');
const table = (s) => [`### ${s.name}`, '', '| Format | Extensions | Used by | Holds |', '|---|---|---|---|',
  ...s.formats.map((f) => `| ${cell(f.name)}${f.readOnly ? ' (read only)' : f.writeOnly ? ' (write only)' : ''} | ${f.ext.map((e) => `\`.${e}\``).join(' ')} | ${cell(f.usedBy)} | ${[...new Set(f.carries.map((k) => s.parts[k].replace(/ \d$/, '')))].join(', ')} |`), ''].join('\n');

writeFileSync(new URL('FORMATS.md', import.meta.url), `# Save formats

More pages: [coverage table](SAVE_FORMAT_COVERAGE.md), [layouts](FORMAT_SPECIFICATIONS.md), [conversions](CONVERSION_COMPATIBILITY.md), [emulators](EMULATOR_COMPATIBILITY.md), [hardware](ORIGINAL_HARDWARE_COMPATIBILITY.md), [limits](KNOWN_LIMITATIONS.md), [tests](TEST_COVERAGE.md) and [roadmap](SAVE_FORMAT_ROADMAP.md).

The tables are generated from \`src/core/systems.js\` with \`npm run docs\`. Edit the text around them in \`docs/make.mjs\`.

## What an extension tells you

Very little. The same bytes travel under many names, so the app checks size, signatures and contents first and uses the extension only to break ties.

- \`.srm\`: RetroArch's name for nearly every cartridge or card save. For most systems it is the raw save. For N64 it is a container of every save chip. For Genesis it usually has a spare byte before each data byte. PS1 cores store a whole 128 KB memory card in it. RetroArch can also compress it (it then starts with \`#RZIP\`), and the app removes that on opening.
- \`.sav\`: what most standalone emulators and flash carts use. Usually raw, but mGBA and VBA-M add clock data at the end, MiSTer pads or combines chips, and Datel used it for GameCube MaxDrive saves.
- \`.rtc\`: a separate clock file next to the save. RetroArch's mGBA and Gambatte cores, Mesen, ares, Snes9x and bsnes each use their own layout under this name.
- \`.sra\`, \`.eep\`, \`.fla\`, \`.mpk\`: N64 SRAM, EEPROM, FlashRAM and Controller Pak.
- \`.state\` and similar: save states. These are snapshots of one emulator's memory, not saves. The app can take the battery save out of states from Gambatte, Snes9x, mGBA and VBA-Next. It cannot make a state.
- \`.bin\`: anything at all. A Wii save, a PSP save, a memory card and a Saroo file all use it.

## Byte order

| System | What happens | What the app does |
|---|---|---|
| N64 SRAM and FlashRAM | Cartridge dumps, EverDrive and Switch Online keep the console's order. Project64, Mupen64Plus, RetroArch and MiSTer reverse every 4 bytes. | Looks for game names and known markers in both orders, picks the right one when it finds proof, and otherwise shows the text both ways and asks. |
| N64 EEPROM and Controller Pak | Never swapped. | Copies them unchanged. |
| N64 v64-style dumps | Every 2 bytes swapped. | Corrected when recognized. |
| Genesis | 8-bit SRAM on a 16-bit bus, so many files have a spare 00, FF or repeated byte before each real one. | Removes or adds the spare bytes. |
| Saturn | Same idea: raw (Beetle) or with FF spare bytes (Kronos, Yabause, real cartridge dumps). | Removes or adds them. |
| Dreamcast \`.dci\` | Every 4 bytes of save data reversed. | Handled for that format only. |
| Neo Geo cabinet memory | MAME, FinalBurn Neo and MiSTer swap every 2 bytes. Geolith does not. | Reads the BIOS's marker text and puts the bytes in order. |
| Dreamcast \`.dcm\` | Every 4 bytes of the whole card reversed. | Recognized and converted. |
| GBA EEPROM | A few old tools reverse every 8 bytes. | Available by hand under Edit, Tools. |

## N64 RetroArch \`.srm\` layout

296,960 bytes: EEPROM at 0x0 (2 KB), four Controller Paks at 0x800 (32 KB each), SRAM at 0x20800 (32 KB), FlashRAM at 0x28800 (128 KB). SRAM and FlashRAM are in emulator order.

## Formats by system

${SYSTEMS.map(table).join('\n')}
## Formats that can use console keys

These are locked or signed with keys that belong to the console's maker, or to CodeBreaker. SaveSwap does not include them. You can add your own key file under Formats, Console keys.

| Format | Without keys |
|---|---|
${KEY_GROUPS.map((g) => `| ${g.name} | ${g.without} |`).join('\n')}

Some of the keys are only used for a check. SaveSwap skips such a check if its key is missing, and says so where it matters.

## Formats that need a second file

| Format | Extra file | Why |
|---|---|---|
| Goomba, PocketNES, SMS Advance, Switch Online Game Boy, GameShark \`.sps\` (writing) | The game's ROM | The save stores the game's name or checksum, taken from the ROM. |
| PSP encrypted saves | \`PARAM.SFO\` and the game key | The save is encrypted with a key that belongs to the game. The oldest games need no key. |
| Dreamcast \`.vms\` (reading) | The matching \`.vmi\` | Only the \`.vmi\` holds the save's real file name. |
| Famicom Disk System \`.ips\` and \`.ups\` | The original \`.fds\` disk | The save holds only what changed on the disk. |
| Neo Geo Pocket saves from or for ares | The game's ROM | ares keeps the whole cartridge, so the ROM shows what changed. |
| FinalBurn Neo \`.fs\` (writing) | A \`.fs\` file the emulator made for that game | It names the game and emulator version. |
| PS3 saves | The game's key ("secure file ID"), typed or from a \`games.conf\` list | Each game encrypts its saves with its own key. |

Open them together with the save, or add them afterwards. Nothing is uploaded.

## Saves that are folders

3DS, Wii U, Switch, PS3, PS4, PS Vita, Xbox and Xbox 360 saves are folders of files. So are PCSX2's folder memory cards. Drop the whole folder or a zip of it. The result is always a zip, laid out so it can be copied straight into place.

- **3DS, Wii U and Switch:** save managers such as Checkpoint, JKSM, JKSV and SaveMii already write out plain files. Emulators keep the same files, so only the folders change. Saves taken straight off the console without such a tool are encrypted and cannot be opened.
- **PS3:** a save from the console is encrypted and RPCS3 needs it plain. The app converts both ways. A save going back to a PS3 keeps its old signature, so it only fits the account it came from. Apollo Save Tool can resign it for another one.
- **PS Vita and PS4:** only decrypted saves, such as those from Vita3K, shadPS4 and Apollo Save Tool. Files are moved to the right folders and never changed.
- **Xbox:** xemu keeps saves inside its disk image (\`.qcow2\`). The app takes them out but does not write into the image.
- **Xbox 360:** packages are unpacked into Xenia's folders. They cannot be packed again, because only a console can sign them.

## How sure each format is

**Checked byte for byte against real sample files**

- Nintendo: N64 SRAM, FlashRAM, EEPROM and Controller Paks; Switch Online NES, N64, Game Boy and Genesis; GameCube cards, GCI and MaxDrive, including the F-Zero GX and Phantasy Star Online card locks; GameShark \`.sps\`, where the checksum matches a genuine file; GameShark SP.
- Wii Virtual Console: NES, N64, PC Engine, Master System and Genesis.
- Emulators on flash carts: Goomba, PocketNES and SMS Advance (reading); GB64, Neon64 and the EverDrive 64 NES emulator (both ways).
- Sega: Sega CD with its error correction; Mega SD; MiSTer Genesis and Saturn; Saturn raw, expanded, BUP, YabaSanshiro and Saroo; Dreamcast VMU, DCI and VMS.
- Sony: PS1 raw, DexDrive, PSP/Vita \`.vmp\` and PS3 \`.psv\`; PS2 cards, \`.psu\`, \`.max\`, \`.cbs\`, \`.sps\` and \`.psv\`; one PSP game save, decrypted and encrypted again.
- Save states: Gambatte, Snes9x, mGBA and VBA-Next.
- PS3: 16 real saves, decrypted and encrypted again with identical results.
- 3DS folders from Azahar and Switch folders from Ryujinx: real saves, converted to every layout and back. The result was not loaded in an emulator.
- Xbox 360: one small real save was unpacked. Large ones were only tested with made-up files.

**Written from emulator source code or published notes, with no sample to compare.** Try these on a copy first:

- Every format marked “new” in [the coverage table](SAVE_FORMAT_COVERAGE.md): the separate clock files, disk patches, PCSX2 folder cards, Neo Geo for MiSTer, MAME and FinalBurn Neo, and the PS Vita and PS4 folders. Writing Action Replay MAX, GameShark and MaxDrive files is new too.
- Connectix VGS, DeSmuME, GameCube GameShark, RetroN 5 writing, MiSTer WonderSwan and GBA, Genesis EEPROM padding sizes.
- Writing Goomba, PocketNES, SMS Advance and Switch Online Game Boy files. The layout follows real files, but the ROM checksum could not be compared without the ROMs.
- SNES Classic Edition, Wii Virtual Console for SNES, Action Replay PS1 saves, PocketStation for PS Vita.
- Wii U folders, the yuzu family's Switch folders, and Xbox disk images.
- Famicom Disk System, PC-FX, Jaguar, Lynx, Neo Geo, Neo Geo Pocket, 3DO, Pokémon mini, Atari 2600 and 7800, MSX, Casio Loopy, Super A'Can, Leapster and Pocket Challenge W.

No converted file has been loaded on real hardware as part of this project.

## Not supported

- PS Vita and PS4 saves that are still encrypted, and all PS5, Xbox One and newer saves. Each console encrypts them with its own keys. PS1 saves from a Vita or PSP (\`.vmp\`) work, and so do PSP saves from a Vita.
- 3DS and Switch save images that are still encrypted or packed. Export them with a save manager on the console.
- Writing Xbox 360 packages, xemu disk images, Wii \`data.bin\`, \`.cbs\`, PS2 \`.sps\`, GameShark SP and Action Replay DS files. They can be opened.
- Making save states, or opening states from other emulators.
- Retro Freak saves: no public description of the format was found.
- Repairing each game's own checksum after a hand edit. Every game does this differently.
- RZIP files compressed with zstd, and N64DD disks.

## Sources

- [euan-forrester/save-file-converter](https://github.com/euan-forrester/save-file-converter): the most complete existing converter (GPL-3.0). Used for format facts and for checking results; none of its code or files are in this project.
- [savefileconverter.com](https://savefileconverter.com) and [save-editor.com tools](https://www.save-editor.com/tools/): which formats and tools people need.
- [sanni/cartreader](https://github.com/sanni/cartreader): what cartridge dumps look like for each console.
- [ShendoXT/memcardrex](https://github.com/ShendoXT/memcardrex), [bucanero/psv-save-converter](https://github.com/bucanero/psv-save-converter), [Adubbz/mymcplusplus](https://github.com/Adubbz/mymcplusplus) and the public domain mymc: PlayStation and PlayStation 2 saves. The LZARI unpacker is ported from mymc; the method is by Haruhiko Okumura.
- [PPSSPP](https://github.com/hrydgard/ppsspp): PSP save encryption.
- [Azahar](https://github.com/azahar-emu/azahar), [Cemu](https://github.com/cemu-project/Cemu), [Xenia Canary](https://github.com/xenia-canary/xenia-canary), [JKSV](https://github.com/J-D-K/JKSV), [SaveMii](https://github.com/Xpl0itU/savemii), [Checkpoint](https://github.com/BernardoGiordano/Checkpoint), [SaveState](https://github.com/Matteo842/SaveState) and [pfd_sfo_tools](https://github.com/bucanero/pfd_sfo_tools): folder layouts, Xbox disks and packages, and PS3 save protection.
- [superctr/buram](https://github.com/superctr/buram): Sega CD backup RAM and its error correction.
- [drehren/ra_mp64_srm_convert](https://github.com/drehren/ra_mp64_srm_convert) and [matt-freed/srm64-converter](https://github.com/matt-freed/srm64-converter): N64 RetroArch containers.
- Source code of the libretro cores, Beetle Saturn, Mednafen, mGBA, PCSX2 and DeSmuME for exact layouts.
- [RetroArch documentation](https://docs.libretro.com).
`);
console.log(JSON.stringify(counts));
