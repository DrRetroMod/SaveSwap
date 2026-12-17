<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/title-dark.svg">
    <img src="docs/title-light.svg" width="500" alt="SaveSwap">
  </picture>
</h1>

> [!WARNING]
> **SaveSwap is in alpha.** Results can be wrong, and most formats have not been tried in an emulator or on a console yet. **Always back up your saves before you convert them.** Do this with every version, also after the full release.

Converts and edits game saves for 52 consoles and handhelds: emulator saves, cartridge dumps, memory cards, flash carts and official re-releases. It reads what is inside a file, then offers only the formats that the same console uses. Your saves stay on your device, and the file you open is never changed.

**[See every supported console and save type](#supported-consoles-and-save-types)** · [Download](#download) · [Console keys](#console-keys) · [Sources](#sources) · [Licence](#licence)

## Download

Get it from [Releases](https://github.com/DrRetroMod/SaveSwap/releases/latest).

- **Mac** (macOS 13 or later): unzip it, move it to Applications and open it. It is not notarized by Apple, so the first time macOS blocks it: go to System Settings, Privacy & Security, and choose Open Anyway.
- **Windows** (10 or later, 64-bit): unzip it anywhere and run `SaveSwap.exe`. It is not signed, so Windows may show a warning first: choose More info, then Run anyway.
- **Linux** (64-bit Intel or AMD): install the `.deb`, or unpack the `.tar.gz` and run `SaveSwap`. Its `README.txt` covers the sandbox message some systems show.
- **Android** (8.0 or later): open the `.apk` and allow installing from that source.
- **Any computer:** download the `.html` file and open it in a current browser. It is one file and needs no internet.

## Updates

From version 1.4.0 the apps update themselves. Once a day, when the app opens, it asks GitHub for the newest version number. If there is one, it downloads it, checks its SHA-256 checksum, installs it and restarts. It never does this while a save is open. Nothing about your saves is sent. You can turn both steps off, or check by hand, on the start page or under Formats. The browser version does not update itself.

## Use it

| Tab | What it does |
|---|---|
| Convert | Detects the console and format, then writes the format you pick. If several consoles share the same kind of file, it asks. Every result is opened again and compared, and you can save a report with checksums. Open several saves to convert them together. |
| Saves | Lists the saves on a PS1, PS2 or GameCube card, a VMU, a Controller Pak, or Saturn and Sega CD memory. Export, delete, or add saves from other files. |
| Edit | Hex editor with undo, find and go to offset. Tools: find every match (text, hex, numbers), compare two saves, write numbers, patches, checksums, fill, XOR, resize, byte swapping, and checksum repair for PS1 and GameCube cards. |
| Formats | Every format by console, updates and console keys. |

The Theme menu at the top makes the app light or dark. Auto uses the same as your device.

On an Android device with two screens, such as the AYN Thor, tick **Second screen** on the first page. Your save stays on one screen and the formats it can become show on the other. This was tested with a simulated second screen, not on a real device yet.

Some formats need a second file, such as the game's ROM or a game key. Open the files together or add them when the app asks. A zip with saves in it opens directly. 3DS, Wii U, Switch, PS3, PS4, PS Vita and Xbox saves are folders: drop the whole folder, or use Open folder.

Emulators find a save by name, so name the new file like your ROM.

## Console keys

**You can use SaveSwap without any console keys.** A few formats are locked or signed with keys that belong to Sony, Nintendo or CodeBreaker. SaveSwap does not include them, but for most of these formats there is another way:

<!-- keys: npm run docs -->
| Format | Without keys |
|---|---|
| **PSP saves** | Use a copy that is not locked, and open it as “Decrypted save data”. Apollo Save Tool exports one on a PSP or PS Vita. PPSSPP makes one if you set EncryptSave to False in its ppsspp.ini and save again in the game. |
| **PS3 saves** | Use a copy that is not locked, such as a save from RPCS3 or one exported with Apollo Save Tool. If it still has a PARAM.PFD file, take that file out first. PS3 games that do not lock their files work without keys. |
| **PS1 and PS2 saves for PS3, PSP and Vita (.psv, .vmp)** | Opening works. New files are made without a signature. Apollo Save Tool can sign them on the console. For Apollo you can also use .mcs or .psu, which need no signature. |
| **PocketStation for PS Vita (.mcx)** | To open one, use MemcardRex and save it as .mcr, which works here. This format cannot be written without keys, but the other PlayStation formats can. |
| **Wii SD card saves** | In Dolphin, choose Tools, Import Wii Save. Then right-click the game, choose Open Wii Save Folder, and open the save file from there. If the import fails, start the game in Dolphin once first. |
| **CodeBreaker saves (.cbs)** | mymc+ can open this file and save it as .psu, which works here. Apollo Save Tool on a PS3 can do the same. |

<!-- /keys -->

If you do have keys, open Formats, Console keys, and add any text or binary file that holds them. SaveSwap recognizes the right ones by their fingerprint, keeps them on your device only, and then does these steps itself.

## Limits

- Not every format has been tested with real saves. [The coverage table](docs/SAVE_FORMAT_COVERAGE.md) says which ones have, and [the limits page](docs/KNOWN_LIMITATIONS.md) lists what does not work.
- PS Vita, PS4 and Switch saves must be decrypted on the console first.
- Locked PS3 saves and most locked PSP saves also need the game's own key. Unlocked copies do not.
- Original Xbox disk images and Xbox 360 packages can be read but not written.
- Save states are not saves. The app can take the battery save out of states from Gambatte, Snes9x, mGBA and VBA-Next. It cannot make a state.

## Build

Needs Node 22 or later. There is nothing to install.

```
npm test         # run the tests
npm run build    # dist/SaveSwap.html
npm run mac      # the Mac app (needs the Xcode command line tools)
npm run android  # the Android app (needs a JDK and the Android SDK)
npm run desktop  # the Windows and Linux apps and the update file (downloads Electron once, about 280 MB)
npm run docs     # regenerate the pages in docs/
```

## Add a format

Add one entry to its console in `src/core/systems.js` (or `systems-more.js` for the smaller consoles): a name, extensions, the parts it holds, and `detect`, `read` and `write`. If only some of the consoles in that entry use it, say so in `src/core/consoles.js`. The app, the tests and the format list all read from there. Add a made-up sample in `test/formats.test.mjs` if the console has none, and note your source in `docs/evidence.mjs`.

## Supported consoles and save types

<!-- list: npm run docs -->
52 consoles and 174 save types, in alphabetical order by company. Some consoles share save types.

| Console | Save types |
|---|---|
| **3DO Interactive Multiplayer** | Console memory (NVRAM) (.srm, .nvram, .sav) |
| **Atari 2600** | SaveKey / AtariVox memory (.dat, .eep, .bin) |
| **Atari 7800** | High Score Cartridge (.sav, .srm, .bin) · SaveKey / AtariVox memory (.dat, .eep, .bin) |
| **Atari Jaguar** | Cartridge EEPROM (.eep, .eeprom, .sav) · RetroArch save (.srm) |
| **Atari Jaguar CD** | RetroArch CD save (.srm) · Memory Track (.bin, .sav) |
| **Atari Lynx** | EEPROM (.eeprom, .eep, .sav) |
| **Bandai WonderSwan** | Raw save (.srm, .sav, .save, .eep) · ares clock file (.rtc) · MiSTer (.sav) |
| **Bandai WonderSwan Color / SwanCrystal** | Raw save (.srm, .sav, .save, .eep) · ares clock file (.rtc) · MiSTer (.sav) |
| **Benesse Pocket Challenge V2** | Raw save (.srm, .sav, .save, .eep) · MiSTer (.sav) |
| **Benesse Pocket Challenge W** | Raw save (.srm, .sav) |
| **Casio Loopy** | Raw save (.sav, .srm) |
| **Funtech Super A’Can** | Raw save (.bin, .sav) |
| **LeapFrog Leapster** | EEPROM (.eep) · Flash (.fla) |
| **Microsoft Xbox** | UDATA folder (.zip) |
| **Microsoft Xbox 360** | Xbox 360 save package (.con, .bin, .xbsav) ¹ · Files inside (.zip) · Xenia folders (.zip) |
| **MSX computers with PAC / FM-PAC** | PAC file with header (.pac, .sram) · Raw PAC memory (.bin, .sav) |
| **NEC PC Engine / TurboGrafx-16** | Backup RAM (2 KB) (.srm, .sav, .brm) · Wii Virtual Console (.bin) ¹ ³ |
| **NEC PC Engine CD / TurboGrafx-CD** | Backup RAM (2 KB) (.srm, .sav, .brm) · Wii Virtual Console (.bin) ¹ ³ · MiSTer with Memory Base 128 (.sav) · Memory Base 128 alone (.bin) |
| **NEC PC-FX** | Internal memory + cartridge (.srm, .sav) · Internal memory only (.bin, .sav) · FX-BMP cartridge only (.bin, .sav) |
| **Nintendo 3DS / 2DS** | Save files (Checkpoint, JKSM) (.zip) · Azahar and Citra folders (.zip) |
| **Nintendo 64** | RetroArch combined save (.srm) · EEPROM (.eep, .sav, .eeprom) · SRAM, emulator byte order (.sra) · SRAM, cartridge byte order (.sra, .768, .ram) · FlashRAM, emulator byte order (.fla) · FlashRAM, cartridge byte order (.fla, .flash) · Controller Pak (.mpk, .pak) · Four Controller Paks in one file (.mpk) · MiSTer Controller Pak (.cpk) · DexDrive (.n64) · Nintendo Switch Online (.sram) · Wii Virtual Console (.bin) ¹ ³ |
| **Nintendo DS** | Raw save (.sav, .srm) · DeSmuME (.dsv) · No$GBA (.sav) ¹ · Action Replay DS (.duc, .dss) ¹ |
| **Nintendo Entertainment System (NES) / Famicom** | Raw battery save (.srm, .sav) · Cartridge EEPROM (.eeprom, .sav, .srm) · MiSTer (.sav) · Nintendo Switch Online / NES Classic (.sram) · Wii Virtual Console (.bin) ¹ ³ · PocketNES (GBA) (.esv, .sav, .srm) · Neon64 (N64) (.srm) · EverDrive 64 NES emulator (.srm) · RetroN 5 (.sav) |
| **Nintendo Famicom Disk System** | Disk image, no header (.fds, .srm) · Disk image with fwNES header (.fds) · Disk changes, as an IPS patch (.ips, .sav) · Disk changes, as a UPS patch (.ups, .sav) |
| **Nintendo Game Boy** | Raw battery save (no clock) (.srm, .sav, .ram) · Battery save + 48-byte clock (.sav) · Battery save + 44-byte clock (.sav) · RetroArch clock file (.rtc) · Gambatte clock file (.rtc) · Mesen clock file (.rtc) · ares clock file (.rtc) · MiSTer save with clock (.sav) · Battery save + other clock data (.sav) · Nintendo Switch Online (.sram) · Goomba (GBA) (.esv, .srm, .sav) · GB64 (N64) (.fla) · Save state (.state, .save) ¹ · RetroN 5 (.sav) |
| **Nintendo Game Boy Advance** | Raw cartridge save (.srm, .sav) · Mesen clock file (.rtc) · mGBA save + clock (.sav) · Old VBA-Next / gpSP combined save (.srm) ¹ · MiSTer (.sav) · GameShark / SharkPort (.sps, .xps) · GameShark SP (.gsv) ¹ · Save state (.state, .save) ¹ · Nintendo Switch Online (.sram) · RetroN 5 (.sav) |
| **Nintendo Game Boy Color** | Raw battery save (no clock) (.srm, .sav, .ram) · Battery save + 48-byte clock (.sav) · Battery save + 44-byte clock (.sav) · RetroArch clock file (.rtc) · Gambatte clock file (.rtc) · Mesen clock file (.rtc) · ares clock file (.rtc) · MiSTer save with clock (.sav) · Battery save + other clock data (.sav) · Nintendo Switch Online (.sram) · Goomba (GBA) (.esv, .srm, .sav) · GB64 (N64) (.fla) · Save state (.state, .save) ¹ · RetroN 5 (.sav) |
| **Nintendo GameCube** | Memory card image (.raw, .gcp, .bin) · GCI single save (.gci) · GameShark (.gcs) · MaxDrive / Action Replay (.sav) |
| **Nintendo Pokémon mini** | EEPROM (.eep, .sav) |
| **Nintendo Super NES (SNES) / Super Famicom** | Raw battery save (.srm, .sav, .ram) · Snes9x clock file (.rtc) · bsnes and ares clock file (.rtc) · Nintendo Switch Online (.sram) · SNES Classic Edition (.sram) · Wii Virtual Console (.bin) ¹ ³ · Save state (.state, .save) ¹ · RetroN 5 (.sav) |
| **Nintendo Switch** | Save files (JKSV, Checkpoint) (.zip) · Ryujinx save folder (.zip) · Eden, Citron and yuzu folders (.zip) |
| **Nintendo Virtual Boy** | Raw battery save (.srm, .sav) |
| **Nintendo Wii** | Wii SD card save (.bin) ¹ ³ · Files inside, as a .zip (.zip) ² |
| **Nintendo Wii U** | Save files (common and account folders) (.zip) · SaveMii backup (.zip) · Cemu folders (.zip) |
| **Sega 32X** | Raw save, 16-bit layout (.srm, .sav) · MiSTer (.sav) · Raw save, 8-bit layout (.sram, .ram, .eeprom, .srm) |
| **Sega CD / Mega-CD** | Internal memory (.brm, .srm, .sav) · RAM cartridge (.brm, .srm, .crm) · MiSTer (.sav) · PicoDrive with RAM cartridge (.srm, .brm) · Mega SD (.srm) |
| **Sega Dreamcast** | VMU image (.bin, .vmu) · Nexus DCM card image (.dcm) · Nexus DCI single save (.dci) · VMS + VMI pair (.vms) |
| **Sega Game Gear** | Raw battery save (.srm, .sav) · MiSTer (.sav) · SMS Advance (GBA) (.sav, .srm) · RetroN 5 (.sav) |
| **Sega Genesis / Mega Drive** | Raw save, 16-bit layout (.srm, .sav) · MiSTer (.sav) · Mega SD (.srm) · Raw save, 8-bit layout (.sram, .ram, .eeprom, .srm) · Nintendo Switch Online (.sram) · Wii Virtual Console (.bin) ¹ ³ |
| **Sega Master System** | Raw battery save (.srm, .sav) · MiSTer (.sav) · Wii Virtual Console (.bin) ¹ ³ · SMS Advance (GBA) (.sav, .srm) · Mega SD (.srm) · RetroN 5 (.sav) |
| **Sega Saturn** | Internal memory, raw (.bkr, .srm, .bin) · Internal memory, 16-bit layout (.ram, .bin, .srm) · YabaSanshiro (.bin, .srm) · Backup cartridge, raw (.bcr, .bin) · Backup cartridge, gzip (.bcr) · Backup cartridge, 16-bit layout (.ram, .bin) · MiSTer (.sav) · BUP single save (.bup) · Saroo cartridge memory (.bin) · Saroo per-game memory (.bin) ¹ |
| **SNK Neo Geo AES** | MiSTer (.sav) · Memory card (.mcr, .bin) · FinalBurn Neo memory card (.fc) ¹ |
| **SNK Neo Geo CD** | MiSTer (.sav) · Neo Geo CD memory (.srm, .brm) |
| **SNK Neo Geo MVS** | MVS cabinet memory (.nv, .bin) · MVS cabinet memory, swapped bytes (.bin, .nv) · MiSTer (.sav) · Cartridge RAM (.srm) · Memory card (.mcr, .bin) · FinalBurn Neo cabinet memory (.fs) · FinalBurn Neo memory card (.fc) ¹ |
| **SNK Neo Geo Pocket** | Changed flash blocks (.flash, .srm, .sav) · Changed flash blocks for RACE (.ngf) · Whole flash chip (.sav) |
| **SNK Neo Geo Pocket Color** | Changed flash blocks (.flash, .srm, .sav) · Changed flash blocks for RACE (.ngf) · Whole flash chip (.sav) |
| **Sony PlayStation** | Memory card image (.mcr, .mcd, .srm, .mc) · DexDrive (.gme) · PSP / Vita virtual card (.vmp) ³ · Connectix VGS (.mem, .vgs) · PS3 single save (.psv) ³ · MCS single save (.mcs, .ps1) · Action Replay / Smart Link single save (.psx, .mcb) · Raw single save (no extension) · PocketStation for PS Vita (.mcx) ³ |
| **Sony PlayStation 2** | Card image with ECC (.ps2, .bin, .vm2) · Card image without ECC (.bin, .mcd, .mc2, .ps2) · PCSX2 folder memory card (.zip) · EMS single save (.psu) · PS3 single save (.psv) ³ · Action Replay Max (.max, .pws) · CodeBreaker (.cbs) ¹ ³ · SharkPort / X-Port (.sps, .xps) ¹ |
| **Sony PlayStation 3** | PS3 save (protected) (.zip) ³ · RPCS3 save (not protected) (.zip) |
| **Sony PlayStation 4** | shadPS4 folders (.zip) · Decrypted save for a PS4 (.zip) |
| **Sony PlayStation Portable (PSP)** | Encrypted save (as on the console) (.bin) ³ · Decrypted save data (.bin) |
| **Sony PlayStation Vita** | Vita3K folders (.zip) · Decrypted save for a PS Vita (.zip) |

¹ Can be opened but not written. ² Can be written but not opened. ³ Partly locked or signed: see [console keys](#console-keys) for what works without them.
<!-- /list -->

More detail: [byte order and file types](docs/FORMATS.md), [layouts](docs/FORMAT_SPECIFICATIONS.md), [which format converts to which](docs/CONVERSION_COMPATIBILITY.md), [emulators](docs/EMULATOR_COMPATIBILITY.md), [hardware](docs/ORIGINAL_HARDWARE_COMPATIBILITY.md), [tests](docs/TEST_COVERAGE.md) and [what could come next](docs/SAVE_FORMAT_ROADMAP.md).

## Sources

The save layouts come from studying open projects and from notes their authors published. Thank you to all of them. They were read for facts, such as where a clock is stored and in which byte order. **Their code and files are not in SaveSwap**, with one exception: the small LZARI unpacker is ported from mymc, which is in the public domain. None of the projects has approved or is connected to it.

The most useful ones:

- [save-file-converter](https://github.com/euan-forrester/save-file-converter) by Euan Forrester (GPL-3.0), the most complete converter before this one, for format facts and for checking results
- [mymc+](https://github.com/Adubbz/mymcplusplus) (GPL-3.0) and the public domain mymc by Ross Ridge, for PlayStation 2 saves. The LZARI unpacker is ported from mymc; the method is by Haruhiko Okumura
- [MemcardRex](https://github.com/ShendoXT/memcardrex), [psv-save-converter](https://github.com/bucanero/psv-save-converter) the [Apollo](https://github.com/bucanero/apollo-ps3) tools and [vita-mcr2vmp](https://github.com/dots-tb/vita-mcr2vmp) by dots_tb, for PlayStation saves
- [cartreader](https://github.com/sanni/cartreader) and [FlashGBX](https://github.com/lesserkuma/FlashGBX), for cartridge dumps
- [buram](https://github.com/superctr/buram), for Sega CD memory, and [pfd_sfo_tools](https://github.com/bucanero/pfd_sfo_tools), for PS3 saves
- [Checkpoint](https://github.com/BernardoGiordano/Checkpoint), [JKSV](https://github.com/J-D-K/JKSV), [SaveMii](https://github.com/Xpl0itU/savemii) and [Xenia Canary](https://github.com/xenia-canary/xenia-canary), for folder layouts
- The [RetroArch documentation](https://docs.libretro.com), and the emulators and hardware cores below

<details><summary>Every project whose source was read, with its licence</summary>

<!-- projects -->
[mymcplusplus](https://github.com/Adubbz/mymcplusplus) (GPL-3.0), [EKA2L1](https://github.com/EKA2L1/EKA2L1) (GPL-3.0), [Kronos](https://github.com/FCare/Kronos), [SameBoy](https://github.com/LIJI32/SameBoy) (MIT), [3DO_MiSTer](https://github.com/MiSTer-devel/3DO_MiSTer), [AtariLynx_MiSTer](https://github.com/MiSTer-devel/AtariLynx_MiSTer) (GPL-2.0), [GBA_MiSTer](https://github.com/MiSTer-devel/GBA_MiSTer) (GPL-2.0), [Gameboy_MiSTer](https://github.com/MiSTer-devel/Gameboy_MiSTer), [Jaguar_MiSTer](https://github.com/MiSTer-devel/Jaguar_MiSTer) (GPL-2.0), [Main_MiSTer](https://github.com/MiSTer-devel/Main_MiSTer) (GPL-3.0), [N64_MiSTer](https://github.com/MiSTer-devel/N64_MiSTer) (GPL-3.0), [NES_MiSTer](https://github.com/MiSTer-devel/NES_MiSTer) (GPL-3.0), [NeoGeo_MiSTer](https://github.com/MiSTer-devel/NeoGeo_MiSTer) (GPL-2.0), [SNES_MiSTer](https://github.com/MiSTer-devel/SNES_MiSTer) (GPL-3.0), [TurboGrafx16_MiSTer](https://github.com/MiSTer-devel/TurboGrafx16_MiSTer), [WonderSwan_MiSTer](https://github.com/MiSTer-devel/WonderSwan_MiSTer) (GPL-2.0), [pcsx2](https://github.com/PCSX2/pcsx2) (GPL-3.0), [rpcs3](https://github.com/RPCS3/rpcs3) (GPL-2.0), [RMG](https://github.com/Rosalie241/RMG) (GPL-3.0), [memcardrex](https://github.com/ShendoXT/memcardrex) (GPL-3.0), [Mesen2](https://github.com/SourMesen/Mesen2) (GPL-3.0), [BizHawk](https://github.com/TASEmulators/BizHawk) (MIT), [desmume](https://github.com/TASEmulators/desmume) (GPL-2.0), [fceux](https://github.com/TASEmulators/fceux) (GPL-2.0), [Vita3K](https://github.com/Vita3K/Vita3K) (GPL-2.0), [ares](https://github.com/ares-emulator/ares) (ISC), [azahar](https://github.com/azahar-emu/azahar) (GPL-3.0), [bsnes](https://github.com/bsnes-emu/bsnes) (GPL-3.0), [apollo-lib](https://github.com/bucanero/apollo-lib) (GPL-3.0), [apollo-ps3](https://github.com/bucanero/apollo-ps3) (GPL-3.0), [apollo-ps4](https://github.com/bucanero/apollo-ps4) (GPL-3.0), [apollo-vita](https://github.com/bucanero/apollo-vita) (GPL-3.0), [openfpga-GBC](https://github.com/budude2/openfpga-GBC), [Cemu](https://github.com/cemu-project/Cemu) (MPL-2.0), [dolphin](https://github.com/dolphin-emu/dolphin) (GPL-2.0 or later), [Gearboy](https://github.com/drhelius/Gearboy) (GPL-3.0), [Gearlynx](https://github.com/drhelius/Gearlynx) (GPL-3.0), [nds-bootstrap](https://github.com/ds-homebrew/nds-bootstrap) (GPL-3.0), [save-file-converter](https://github.com/euan-forrester/save-file-converter) (GPL-3.0), [FBNeo](https://github.com/finalburnneo/FBNeo), [flycast](https://github.com/flyinghead/flycast) (GPL-2.0), [gopher64](https://github.com/gopher64/gopher64) (GPL-3.0), [freej2me](https://github.com/hex007/freej2me) (GPL-3.0), [ppsspp](https://github.com/hrydgard/ppsspp) (BSD), [Play-](https://github.com/jpd002/Play-) (BSD), [FlashGBX](https://github.com/lesserkuma/FlashGBX) (GPL-3.0), [Genesis-Plus-GX](https://github.com/libretro/Genesis-Plus-GX) (Non-commercial), [PokeMini](https://github.com/libretro/PokeMini) (GPL-3.0), [RACE](https://github.com/libretro/RACE) (GPL-2.0), [RetroArch](https://github.com/libretro/RetroArch) (GPL-3.0), [arduous](https://github.com/libretro/arduous) (GPL-3.0), [beetle-lynx-libretro](https://github.com/libretro/beetle-lynx-libretro) (GPL-2.0), [beetle-ngp-libretro](https://github.com/libretro/beetle-ngp-libretro) (GPL-2.0), [beetle-pce-libretro](https://github.com/libretro/beetle-pce-libretro) (GPL-2.0), [beetle-pcfx-libretro](https://github.com/libretro/beetle-pcfx-libretro) (GPL-2.0), [beetle-saturn-libretro](https://github.com/libretro/beetle-saturn-libretro) (GPL-2.0), [beetle-vb-libretro](https://github.com/libretro/beetle-vb-libretro) (GPL-2.0), [beetle-wswan-libretro](https://github.com/libretro/beetle-wswan-libretro) (GPL-2.0), [blastem](https://github.com/libretro/blastem) (GPL-3.0), [blueMSX-libretro](https://github.com/libretro/blueMSX-libretro), [fbneo](https://github.com/libretro/fbneo), [gambatte-libretro](https://github.com/libretro/gambatte-libretro) (GPL-2.0), [geolith-libretro](https://github.com/libretro/geolith-libretro) (BSD), [libretro-handy](https://github.com/libretro/libretro-handy), [mednafen-psx-libretro](https://github.com/libretro/mednafen-psx-libretro) (GPL-2.0), [mgba](https://github.com/libretro/mgba) (MPL-2.0), [mupen64plus-libretro-nx](https://github.com/libretro/mupen64plus-libretro-nx) (GPL-2.0), [neocd_libretro](https://github.com/libretro/neocd_libretro) (LGPL-3.0), [nestopia](https://github.com/libretro/nestopia) (GPL-2.0), [opera-libretro](https://github.com/libretro/opera-libretro) (Non-commercial), [parallel-n64](https://github.com/libretro/parallel-n64), [picodrive](https://github.com/libretro/picodrive) (Non-commercial), [potator](https://github.com/libretro/potator) (Non-commercial), [prosystem-libretro](https://github.com/libretro/prosystem-libretro) (GPL-2.0), [retro8](https://github.com/libretro/retro8) (GPL-3.0), [stella-libretro](https://github.com/libretro/stella-libretro), [tgbdual-libretro](https://github.com/libretro/tgbdual-libretro), [vbam-libretro](https://github.com/libretro/vbam-libretro), [virtualjaguar-libretro](https://github.com/libretro/virtualjaguar-libretro) (GPL-3.0), [yabause](https://github.com/libretro/yabause), [mame](https://github.com/mamedev/mame) (GPL-2.0), [melonDS](https://github.com/melonDS-emu/melonDS) (GPL-3.0), [mgba](https://github.com/mgba-emu/mgba) (MPL-2.0), [mupen64plus-core](https://github.com/mupen64plus/mupen64plus-core), [cen64](https://github.com/n64dev/cen64) (BSD), [TIC-80](https://github.com/nesbox/TIC-80) (MIT), [openMSX](https://github.com/openMSX/openMSX), [project64](https://github.com/project64/project64) (GPL-2.0), [shadPS4](https://github.com/shadps4-emu/shadPS4) (GPL-2.0), [snes9x](https://github.com/snes9xgit/snes9x) (Non-commercial), [stella](https://github.com/stella-emu/stella) (GPL-2.0), [gcmm](https://github.com/suloku/gcmm) (GPL-3.0), [visualboyadvance-m](https://github.com/visualboyadvance-m/visualboyadvance-m) (GPL-2.0), [xemu](https://github.com/xemu-project/xemu) (GPL-2.0)
<!-- /projects -->

The exact versions are in [docs/EMULATOR_COMPATIBILITY.md](docs/EMULATOR_COMPATIBILITY.md#source-versions-that-were-read).
</details>

## Licence

SaveSwap is free software under the [GNU General Public License, version 3](LICENSE) or any later version. You may use, share and change it. If you share a changed version, share its source under the same licence. It comes with no warranty.

The Windows and Linux apps contain [Electron](https://github.com/electron/electron) (MIT) and Chromium, with their own licences in the download. [THIRD_PARTY.md](THIRD_PARTY.md) has the details. The Mac, Android and browser versions contain no other software.

Console, emulator and product names belong to their owners and only say what a file works with. SaveSwap is not made or approved by any of them. It contains no games, ROMs, BIOS files, firmware or console keys.
