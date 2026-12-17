# Save formats

More pages: [coverage table](SAVE_FORMAT_COVERAGE.md), [layouts](FORMAT_SPECIFICATIONS.md), [conversions](CONVERSION_COMPATIBILITY.md), [emulators](EMULATOR_COMPATIBILITY.md), [hardware](ORIGINAL_HARDWARE_COMPATIBILITY.md), [limits](KNOWN_LIMITATIONS.md), [tests](TEST_COVERAGE.md) and [roadmap](SAVE_FORMAT_ROADMAP.md).

The tables are generated from `src/core/systems.js` with `npm run docs`. Edit the text around them in `docs/make.mjs`.

## What an extension tells you

Very little. The same bytes travel under many names, so the app checks size, signatures and contents first and uses the extension only to break ties.

- `.srm`: RetroArch's name for nearly every cartridge or card save. For most systems it is the raw save. For N64 it is a container of every save chip. For Genesis it usually has a spare byte before each data byte. PS1 cores store a whole 128 KB memory card in it. RetroArch can also compress it (it then starts with `#RZIP`), and the app removes that on opening.
- `.sav`: what most standalone emulators and flash carts use. Usually raw, but mGBA and VBA-M add clock data at the end, MiSTer pads or combines chips, and Datel used it for GameCube MaxDrive saves.
- `.rtc`: a separate clock file next to the save. RetroArch's mGBA and Gambatte cores, Mesen, ares, Snes9x and bsnes each use their own layout under this name.
- `.sra`, `.eep`, `.fla`, `.mpk`: N64 SRAM, EEPROM, FlashRAM and Controller Pak.
- `.state` and similar: save states. These are snapshots of one emulator's memory, not saves. The app can take the battery save out of states from Gambatte, Snes9x, mGBA and VBA-Next. It cannot make a state.
- `.bin`: anything at all. A Wii save, a PSP save, a memory card and a Saroo file all use it.

## Byte order

| System | What happens | What the app does |
|---|---|---|
| N64 SRAM and FlashRAM | Cartridge dumps, EverDrive and Switch Online keep the console's order. Project64, Mupen64Plus, RetroArch and MiSTer reverse every 4 bytes. | Looks for game names and known markers in both orders, picks the right one when it finds proof, and otherwise shows the text both ways and asks. |
| N64 EEPROM and Controller Pak | Never swapped. | Copies them unchanged. |
| N64 v64-style dumps | Every 2 bytes swapped. | Corrected when recognized. |
| Genesis | 8-bit SRAM on a 16-bit bus, so many files have a spare 00, FF or repeated byte before each real one. | Removes or adds the spare bytes. |
| Saturn | Same idea: raw (Beetle) or with FF spare bytes (Kronos, Yabause, real cartridge dumps). | Removes or adds them. |
| Dreamcast `.dci` | Every 4 bytes of save data reversed. | Handled for that format only. |
| Neo Geo cabinet memory | MAME, FinalBurn Neo and MiSTer swap every 2 bytes. Geolith does not. | Reads the BIOS's marker text and puts the bytes in order. |
| Dreamcast `.dcm` | Every 4 bytes of the whole card reversed. | Recognized and converted. |
| GBA EEPROM | A few old tools reverse every 8 bytes. | Available by hand under Edit, Tools. |

## N64 RetroArch `.srm` layout

296,960 bytes: EEPROM at 0x0 (2 KB), four Controller Paks at 0x800 (32 KB each), SRAM at 0x20800 (32 KB), FlashRAM at 0x28800 (128 KB). SRAM and FlashRAM are in emulator order.

## Formats by system

### 3DO Interactive Multiplayer

| Format | Extensions | Used by | Holds |
|---|---|---|---|
| Console memory (NVRAM) | `.srm` `.nvram` `.sav` | RetroArch Opera, 4DO, console dumps | Console memory |

### Atari 2600

| Format | Extensions | Used by | Holds |
|---|---|---|---|
| SaveKey / AtariVox memory | `.dat` `.eep` `.bin` | Stella (savekey_eeprom.dat, atarivox_eeprom.dat), SaveKey dumps | SaveKey / AtariVox memory |

### Atari 7800

| Format | Extensions | Used by | Holds |
|---|---|---|---|
| High Score Cartridge | `.sav` `.srm` `.bin` | High Score Cartridge dumps and emulators | High Score Cartridge |
| SaveKey / AtariVox memory | `.dat` `.eep` `.bin` | SaveKey and AtariVox dumps | SaveKey / AtariVox memory |

### Atari Jaguar / Jaguar CD

| Format | Extensions | Used by | Holds |
|---|---|---|---|
| Cartridge EEPROM | `.eep` `.eeprom` `.sav` | Virtual Jaguar, BigPEmu, Jaguar GameDrive, cartridge dumpers | Cartridge EEPROM |
| RetroArch save | `.srm` | RetroArch Virtual Jaguar | Cartridge EEPROM, CD EEPROM |
| RetroArch CD save | `.srm` | RetroArch Virtual Jaguar (CD games) | Cartridge EEPROM, CD EEPROM, Memory Track |
| Memory Track | `.bin` `.sav` | Memory Track cartridge dumps | Memory Track |

### Atari Lynx

| Format | Extensions | Used by | Holds |
|---|---|---|---|
| EEPROM | `.eeprom` `.eep` `.sav` | RetroArch Handy (.eeprom), Lynx flash carts, cartridge dumps | Cartridge EEPROM |

### Bandai WonderSwan / Color, Benesse Pocket Challenge V2

| Format | Extensions | Used by | Holds |
|---|---|---|---|
| Raw save | `.srm` `.sav` `.save` `.eep` `.ram` `.eeprom` | RetroArch Beetle WonderSwan, Mednafen, ares (.ram / .eeprom), cartridge dumpers | Cartridge save |
| ares clock file | `.rtc` | ares | Real-time clock |
| MiSTer | `.sav` | MiSTer WonderSwan core | Cartridge save, Real-time clock |

### Benesse Pocket Challenge W

| Format | Extensions | Used by | Holds |
|---|---|---|---|
| Raw save | `.srm` `.sav` | Cartridge dumpers | Cartridge save |

### Casio Loopy

| Format | Extensions | Used by | Holds |
|---|---|---|---|
| Raw save | `.sav` `.srm` | Cartridge dumpers, emulators | Cartridge save |

### Funtech Super A’Can

| Format | Extensions | Used by | Holds |
|---|---|---|---|
| Raw save | `.bin` `.sav` | Cartridge dumpers | Cartridge save |

### LeapFrog Leapster

| Format | Extensions | Used by | Holds |
|---|---|---|---|
| EEPROM | `.eep` | Cartridge dumpers | Cartridge EEPROM |
| Flash | `.fla` | Cartridge dumpers | Cartridge flash |

### Microsoft Xbox

| Format | Extensions | Used by | Holds |
|---|---|---|---|
| UDATA folder | `.zip` | Xbox hard disk and memory units (through a file manager or FTP), xemu, save collections | Folder of save files |

### Microsoft Xbox 360

| Format | Extensions | Used by | Holds |
|---|---|---|---|
| Xbox 360 save package (read only) | `.con` `.bin` `.xbsav` | Xbox 360 (Content folder on a USB stick), Horizon, Modio | Folder of save files |
| Files inside | `.zip` | Save editors, Xenia save folders | Folder of save files |
| Xenia folders | `.zip` | Xenia Canary and Xenia (the “content” folder) | Folder of save files |

### MSX computers with PAC / FM-PAC

| Format | Extensions | Used by | Holds |
|---|---|---|---|
| PAC file with header | `.pac` `.sram` | openMSX, blueMSX | PAC memory |
| Raw PAC memory | `.bin` `.sav` | Memory dumps | PAC memory |

### NEC PC Engine / TurboGrafx-16, with CD

| Format | Extensions | Used by | Holds |
|---|---|---|---|
| Backup RAM (2 KB) | `.srm` `.sav` `.brm` | RetroArch Beetle PCE, Mednafen, MiSTer, Turbo EverDrive | Backup RAM |
| Wii Virtual Console (read only) | `.bin` | Virtual Console games on Wii (data.bin on an SD card or the save files in Dolphin’s Wii folder) | Backup RAM |
| MiSTer with Memory Base 128 | `.sav` | MiSTer TurboGrafx-16 core with Memory Base 128 turned on | Backup RAM, Memory Base 128 |
| Memory Base 128 alone | `.bin` | Backups of the Memory Base 128 contents | Memory Base 128 |

### NEC PC-FX

| Format | Extensions | Used by | Holds |
|---|---|---|---|
| Internal memory + cartridge | `.srm` `.sav` | RetroArch Beetle PC-FX, Mednafen | Internal memory, FX-BMP cartridge |
| Internal memory only | `.bin` `.sav` | Dumps of one memory | Internal memory |
| FX-BMP cartridge only | `.bin` `.sav` | Dumps of one memory | FX-BMP cartridge |

### Nintendo 3DS / 2DS

| Format | Extensions | Used by | Holds |
|---|---|---|---|
| Save files (Checkpoint, JKSM) | `.zip` | Checkpoint, JKSM, PKSM, save editors, and the folder Azahar and Citra open with “Open Save Data Location” | Folder of save files |
| Azahar and Citra folders | `.zip` | Azahar, Citra, Lime3DS (the “sdmc” folder) | Folder of save files |

### Nintendo 64

| Format | Extensions | Used by | Holds |
|---|---|---|---|
| RetroArch combined save | `.srm` | RetroArch Mupen64Plus-Next and ParaLLEl N64, ManicEmu | EEPROM, Controller Pak, SRAM, FlashRAM |
| EEPROM | `.eep` `.sav` `.eeprom` | All emulators (ares calls it .eeprom), MiSTer, EverDrive 64, cartridge dumpers | EEPROM |
| SRAM, emulator byte order | `.sra` | Project64, Mupen64Plus, OpenEmu, M64Plus FZ, Delta, MiSTer | SRAM |
| SRAM, cartridge byte order | `.sra` `.768` `.ram` | Cartridge dumpers, EverDrive 64, SummerCart64, ares (.ram / .flash), Gopher64 | SRAM |
| FlashRAM, emulator byte order | `.fla` | Project64, Mupen64Plus, OpenEmu, M64Plus FZ, Delta, MiSTer | FlashRAM |
| FlashRAM, cartridge byte order | `.fla` `.flash` | Cartridge dumpers, EverDrive 64, SummerCart64, ares (.ram / .flash), Gopher64 | FlashRAM |
| Controller Pak | `.mpk` `.pak` | Project64, EverDrive 64, SummerCart64, Controller Pak dumpers | Controller Pak |
| Four Controller Paks in one file | `.mpk` | Mupen64Plus (standalone) | Controller Pak |
| MiSTer Controller Pak | `.cpk` | MiSTer N64 core | Controller Pak |
| DexDrive | `.n64` | InterAct DexDrive, GameFAQs saves | Controller Pak |
| Nintendo Switch Online | `.sram` | Switch Online N64 app | EEPROM, SRAM, FlashRAM |
| Wii Virtual Console (read only) | `.bin` | Virtual Console games on Wii (data.bin on an SD card or the save files in Dolphin’s Wii folder) | EEPROM, SRAM, FlashRAM |

### Nintendo DS

| Format | Extensions | Used by | Holds |
|---|---|---|---|
| Raw save | `.sav` `.srm` | melonDS, Delta, DraStic, No$GBA (raw), TWiLight Menu++, flash carts, cartridge dumpers | Cartridge save |
| DeSmuME | `.dsv` | DeSmuME, RetroArch DeSmuME core | Cartridge save |
| No$GBA (read only) | `.sav` | No$GBA (its own save format) | Cartridge save |
| Action Replay DS (read only) | `.duc` `.dss` | Action Replay DS / DSi | Cartridge save |

### Nintendo Entertainment System (NES) / Famicom

| Format | Extensions | Used by | Holds |
|---|---|---|---|
| Raw battery save | `.srm` `.sav` | RetroArch (.srm), Mesen, FCEUX, Nestopia, EverDrive N8, cartridge dumpers | Battery save |
| Cartridge EEPROM | `.eeprom` `.sav` `.srm` | Mesen (.eeprom), for Bandai games with an EEPROM chip | Cartridge EEPROM |
| MiSTer | `.sav` | MiSTer NES core | Battery save |
| Nintendo Switch Online / NES Classic | `.sram` | Switch Online NES app, NES Classic Edition | Battery save |
| Wii Virtual Console (read only) | `.bin` | Virtual Console games on Wii (data.bin on an SD card or the save files in Dolphin’s Wii folder) | Battery save |
| PocketNES (GBA) | `.esv` `.sav` `.srm` | PocketNES on GBA flash carts | Battery save |
| Neon64 (N64) | `.srm` | Neon64 on EverDrive 64 | Battery save |
| EverDrive 64 NES emulator | `.srm` | NES emulator built into EverDrive 64 | Battery save |
| RetroN 5 | `.sav` | Hyperkin RetroN 5 | Battery save |

### Nintendo Famicom Disk System

| Format | Extensions | Used by | Holds |
|---|---|---|---|
| Disk image, no header | `.fds` `.srm` | Many emulators, FDSStick, disk dumpers | Disk with its save |
| Disk image with fwNES header | `.fds` | Nestopia, FCEUX, Mesen | Disk with its save |
| Disk changes, as an IPS patch | `.ips` `.sav` | Mesen (.ips), RetroArch Nestopia set to IPS | Disk with its save |
| Disk changes, as a UPS patch | `.ups` `.sav` | RetroArch Nestopia set to UPS, Nestopia | Disk with its save |

### Nintendo Game Boy / Game Boy Color

| Format | Extensions | Used by | Holds |
|---|---|---|---|
| Raw battery save (no clock) | `.srm` `.sav` `.ram` | RetroArch, SameBoy, Gambatte, Mesen, ares, EverDrive GB, MiSTer, cartridge dumpers | Battery save |
| Battery save + 48-byte clock | `.sav` | mGBA, VBA-M, SameBoy, BGB, FlashGBX | Battery save, Real-time clock |
| Battery save + 44-byte clock | `.sav` | Older VisualBoyAdvance builds | Battery save, Real-time clock |
| RetroArch clock file | `.rtc` | RetroArch with the mGBA core only | Real-time clock |
| Gambatte clock file | `.rtc` | RetroArch Gambatte | Real-time clock |
| Mesen clock file | `.rtc` | Mesen | Real-time clock |
| ares clock file | `.rtc` | ares | Real-time clock |
| MiSTer save with clock | `.sav` | MiSTer Gameboy core (games with a clock) | Battery save, Real-time clock |
| Battery save + other clock data | `.sav` | SameBoy, mGBA and FlashGBX, for games with a HuC-3 or TAMA5 clock | Battery save, Other clock data |
| Nintendo Switch Online | `.sram` | Switch Online Game Boy app | Battery save |
| Goomba (GBA) | `.esv` `.srm` `.sav` | Goomba and Goomba Color on GBA flash carts | Battery save |
| GB64 (N64) | `.fla` | GB64 on EverDrive 64 | Battery save |
| Save state (read only) | `.state` `.save` | Gambatte, RetroArch Gambatte | Battery save |
| RetroN 5 | `.sav` | Hyperkin RetroN 5 | Battery save |

### Nintendo Game Boy Advance

| Format | Extensions | Used by | Holds |
|---|---|---|---|
| Raw cartridge save | `.srm` `.sav` | RetroArch, VBA-M, No$GBA (raw), Delta, EverDrive GBA, EZ-Flash, cartridge dumpers | Cartridge save |
| Mesen clock file | `.rtc` | Mesen | Real-time clock |
| mGBA save + clock | `.sav` | mGBA (games with a clock) | Cartridge save, Real-time clock |
| Old VBA-Next / gpSP combined save (read only) | `.srm` | Old RetroArch VBA-Next saves (136 KB) | Cartridge save |
| MiSTer | `.sav` | MiSTer GBA core | Cartridge save, Real-time clock |
| GameShark / SharkPort | `.sps` `.xps` | GameShark, Action Replay | Cartridge save |
| GameShark SP (read only) | `.gsv` | GameShark SP | Cartridge save |
| Save state (read only) | `.state` `.save` | mGBA, RetroArch VBA-Next | Cartridge save |
| Nintendo Switch Online | `.sram` | Switch Online classics apps | Cartridge save |
| RetroN 5 | `.sav` | Hyperkin RetroN 5 | Cartridge save |

### Nintendo GameCube

| Format | Extensions | Used by | Holds |
|---|---|---|---|
| Memory card image | `.raw` `.gcp` `.bin` | Dolphin (.raw / .gcp), Nintendont, MemCard PRO GC, GCMM | Memory card |
| GCI single save | `.gci` | Dolphin (GCI folder), GCMM | Memory card |
| GameShark | `.gcs` | GameCube GameShark | Memory card |
| MaxDrive / Action Replay | `.sav` | Datel MaxDrive | Memory card |

### Nintendo Pokémon mini

| Format | Extensions | Used by | Holds |
|---|---|---|---|
| EEPROM | `.eep` `.sav` | PokeMini, RetroArch PokeMini (.eep), console dumps | Console EEPROM |

### Nintendo Super NES (SNES) / Super Famicom

| Format | Extensions | Used by | Holds |
|---|---|---|---|
| Raw battery save | `.srm` `.sav` `.ram` | RetroArch, Snes9x, bsnes, ares, ZSNES, SD2SNES / FXPAK, MiSTer, cartridge dumpers | Battery save |
| Snes9x clock file | `.rtc` | Snes9x | Real-time clock |
| bsnes and ares clock file | `.rtc` | bsnes, ares | Real-time clock |
| Nintendo Switch Online | `.sram` | Switch Online classics apps | Battery save |
| SNES Classic Edition | `.sram` | SNES Classic Edition (cartridge.sram) | Battery save |
| Wii Virtual Console (read only) | `.bin` | Virtual Console games on Wii (data.bin on an SD card or the save files in Dolphin’s Wii folder) | Battery save |
| Save state (read only) | `.state` `.save` | Snes9x, RetroArch Snes9x | Battery save |
| RetroN 5 | `.sav` | Hyperkin RetroN 5 | Battery save |

### Nintendo Switch

| Format | Extensions | Used by | Holds |
|---|---|---|---|
| Save files (JKSV, Checkpoint) | `.zip` | JKSV, Checkpoint, save editors, and the folder Ryujinx, Eden or Citron open with “Open Save Data” | Folder of save files |
| Ryujinx save folder | `.zip` | Ryujinx (bis/user/save/…) | Folder of save files |
| Eden, Citron and yuzu folders | `.zip` | Eden, Citron, Suyu, Sudachi, yuzu (nand/user/save/…) | Folder of save files |

### Nintendo Virtual Boy

| Format | Extensions | Used by | Holds |
|---|---|---|---|
| Raw battery save | `.srm` `.sav` | RetroArch Beetle VB, Mednafen, flash carts | Battery save |

### Nintendo Wii

| Format | Extensions | Used by | Holds |
|---|---|---|---|
| Wii SD card save (read only) | `.bin` | Wii (private/wii/title/…/data.bin), Dolphin import | Save files |
| Files inside, as a .zip (write only) | `.zip` | Dolphin (NAND folder title/…/data), save editors | Save files |

### Nintendo Wii U

| Format | Extensions | Used by | Holds |
|---|---|---|---|
| Save files (common and account folders) | `.zip` | SaveMii slots, Loadiine, FTP copies, and the “user” folder inside Cemu’s “Save directory” | Folder of save files |
| SaveMii backup | `.zip` | SaveMii on a Wii U (SD card, wiiu/backups) | Folder of save files |
| Cemu folders | `.zip` | Cemu (the “mlc01” folder), raw copies of a Wii U’s storage | Folder of save files |

### Sega CD / Mega-CD

| Format | Extensions | Used by | Holds |
|---|---|---|---|
| Internal memory | `.brm` `.srm` `.sav` | RetroArch Genesis Plus GX, Kega Fusion, Mega EverDrive Pro | Internal memory |
| RAM cartridge | `.brm` `.srm` `.crm` | RetroArch Genesis Plus GX (…_cart.brm), Mega EverDrive Pro (128 KB) | RAM cartridge |
| MiSTer | `.sav` | MiSTer Mega CD core | Internal memory, RAM cartridge |
| PicoDrive with RAM cartridge | `.srm` `.brm` | RetroArch PicoDrive | Internal memory, RAM cartridge |
| Mega SD | `.srm` | Terraonion Mega SD | Internal memory, RAM cartridge |

### Sega Dreamcast

| Format | Extensions | Used by | Holds |
|---|---|---|---|
| VMU image | `.bin` `.vmu` | Flycast, RetroArch Flycast, redream, VMU dumps | VMU |
| Nexus DCM card image | `.dcm` | Nexus Memory Card | VMU |
| Nexus DCI single save | `.dci` | Nexus Memory Card, GameFAQs saves | VMU |
| VMS + VMI pair | `.vms` | Dreamcast web browser downloads, VMU Explorer | VMU |

### Sega Genesis / Mega Drive / 32X

| Format | Extensions | Used by | Holds |
|---|---|---|---|
| Raw save, 16-bit layout | `.srm` `.sav` | RetroArch (Genesis Plus GX, PicoDrive), Kega Fusion, Mega EverDrive, Retrode, cartridge dumpers | Battery SRAM, EEPROM or 16-bit save |
| MiSTer | `.sav` | MiSTer Genesis and S32X cores | Battery SRAM, EEPROM or 16-bit save |
| Mega SD | `.srm` | Terraonion Mega SD (current firmware) | Battery SRAM, EEPROM or 16-bit save |
| Raw save, 8-bit layout | `.sram` `.ram` `.eeprom` `.srm` `.sav` | BlastEm (save.sram), ares (.ram) | Battery SRAM, EEPROM or 16-bit save |
| Nintendo Switch Online | `.sram` | Switch Online Genesis app | Battery SRAM, EEPROM or 16-bit save |
| Wii Virtual Console (read only) | `.bin` | Virtual Console games on Wii (data.bin on an SD card or the save files in Dolphin’s Wii folder) | Battery SRAM, EEPROM or 16-bit save |

### Sega Master System / Game Gear

| Format | Extensions | Used by | Holds |
|---|---|---|---|
| Raw battery save | `.srm` `.sav` | RetroArch, Emulicious, Meka, EverDrive, cartridge dumpers | Battery save |
| MiSTer | `.sav` | MiSTer SMS core | Battery save |
| Wii Virtual Console (read only) | `.bin` | Virtual Console games on Wii (data.bin on an SD card or the save files in Dolphin’s Wii folder) | Battery save |
| SMS Advance (GBA) | `.sav` `.srm` | SMS Advance on GBA flash carts | Battery save |
| Mega SD | `.srm` | Terraonion Mega SD | Battery save |
| RetroN 5 | `.sav` | Hyperkin RetroN 5 | Battery save |

### Sega Saturn

| Format | Extensions | Used by | Holds |
|---|---|---|---|
| Internal memory, raw | `.bkr` `.srm` `.bin` | Mednafen, RetroArch Beetle Saturn, console dumps | Internal memory |
| Internal memory, 16-bit layout | `.ram` `.bin` `.srm` | Yabause, Kronos, SSF, Saroo (SS_BUP.BIN) | Internal memory |
| YabaSanshiro | `.bin` `.srm` | YabaSanshiro 2 | Internal memory |
| Backup cartridge, raw | `.bcr` `.bin` | RetroArch Beetle Saturn, console dumps | Backup cartridge |
| Backup cartridge, gzip | `.bcr` | Mednafen (standalone) | Backup cartridge |
| Backup cartridge, 16-bit layout | `.ram` `.bin` | Yabause, Kronos, SSF | Backup cartridge |
| MiSTer | `.sav` | MiSTer Saturn core | Internal memory, Backup cartridge |
| BUP single save | `.bup` | Pseudo Saturn Kai, Save Game Copier, SS Save Parser | Internal memory, Backup cartridge |
| Saroo cartridge memory | `.bin` | Saroo (SS_MEMS.BIN) | Internal memory, Backup cartridge |
| Saroo per-game memory (read only) | `.bin` | Saroo (SS_SAVE.BIN) | Internal memory, Backup cartridge |

### SNK Neo Geo (AES, CD, MVS)

| Format | Extensions | Used by | Holds |
|---|---|---|---|
| MVS cabinet memory | `.nv` `.bin` | RetroArch Geolith (.nv) | MVS cabinet memory |
| MVS cabinet memory, swapped bytes | `.bin` `.nv` | MAME (nvram folder, file “saveram”) | MVS cabinet memory |
| MiSTer | `.sav` | MiSTer Neo Geo core | MVS cabinet memory, Memory card, Neo Geo CD memory |
| Cartridge RAM | `.srm` | RetroArch Geolith (.srm) | Cartridge RAM |
| Memory card | `.mcr` `.bin` | RetroArch Geolith (.mcr), MAME, FinalBurn Neo, card dumps | Memory card |
| Neo Geo CD memory | `.srm` `.brm` | RetroArch NeoCD (.srm), RetroArch Geolith (.brm), MAME (nvram folder, file “saveram”) | Neo Geo CD memory |
| FinalBurn Neo cabinet memory | `.fs` | FinalBurn Neo, RetroArch FinalBurn Neo (fbneo folder) | MVS cabinet memory |
| FinalBurn Neo memory card (read only) | `.fc` | FinalBurn Neo | Memory card |

### SNK Neo Geo Pocket / Color

| Format | Extensions | Used by | Holds |
|---|---|---|---|
| Changed flash blocks | `.flash` `.srm` `.sav` | Mednafen (.flash), RetroArch Beetle NeoPop, NeoPop | Flash save |
| Changed flash blocks for RACE | `.ngf` | RACE, RetroArch RACE | Flash save |
| Whole flash chip | `.sav` | ares | Flash save |

### Sony PlayStation

| Format | Extensions | Used by | Holds |
|---|---|---|---|
| Memory card image | `.mcr` `.mcd` `.srm` `.mc` `.bin` `.vm1` `.ps` `.psm` `.ddf` | DuckStation, ePSXe, PCSX, RetroArch (.srm), MiSTer (.mcd), MemCard PRO (.mcd), PS3 internal (.vm1), card dumpers | Memory card |
| DexDrive | `.gme` | InterAct DexDrive, GameFAQs saves | Memory card |
| PSP / Vita virtual card | `.vmp` | PS1 Classics on PSP and PS Vita | Memory card |
| Connectix VGS | `.mem` `.vgs` | Connectix Virtual Game Station | Memory card |
| PS3 single save | `.psv` | PS3 USB export (PS3/EXPORT/PSV) | Memory card |
| MCS single save | `.mcs` `.ps1` | MemcardRex, PSXGameEdit | Memory card |
| Action Replay / Smart Link single save | `.psx` `.mcb` | Action Replay, XPlorer, Smart Link | Memory card |
| Raw single save (no extension) |  | MemcardRex, PS1 saves copied from a memory card | Memory card |
| PocketStation for PS Vita | `.mcx` | PocketStation app on PS Vita | Memory card |

### Sony PlayStation 2

| Format | Extensions | Used by | Holds |
|---|---|---|---|
| Card image with ECC | `.ps2` `.bin` `.vm2` | PCSX2, RetroArch PCSX2 core, AetherSX2, raw card dumps | Memory card |
| Card image without ECC | `.bin` `.mcd` `.mc2` `.ps2` | MemCard PRO2, SD2PSX, Open PS2 Loader virtual cards | Memory card |
| PCSX2 folder memory card | `.zip` | PCSX2 (folder memory cards, such as Mcd001.ps2) | Memory card |
| EMS single save | `.psu` | uLaunchELF, wLaunchELF, EMS adapter, mymc, PCSX2 | Memory card |
| PS3 single save | `.psv` | PS3 USB export (PS3/EXPORT/PSV) | Memory card |
| Action Replay Max | `.max` `.pws` | Action Replay Max, MAX Drive | Memory card |
| CodeBreaker (read only) | `.cbs` | CodeBreaker | Memory card |
| SharkPort / X-Port (read only) | `.sps` `.xps` | SharkPort, X-Port | Memory card |

### Sony PlayStation 3

| Format | Extensions | Used by | Holds |
|---|---|---|---|
| PS3 save (protected) | `.zip` | PS3 (PS3/SAVEDATA on a USB stick), Apollo Save Tool | Folder of save files |
| RPCS3 save (not protected) | `.zip` | RPCS3 (dev_hdd0/home/00000001/savedata), save editors | Folder of save files |

### Sony PlayStation 4

| Format | Extensions | Used by | Holds |
|---|---|---|---|
| shadPS4 folders | `.zip` | shadPS4 (user/home/1000/savedata) | Folder of save files |
| Decrypted save for a PS4 | `.zip` | PS4 with Apollo Save Tool (PS4/APOLLO on a USB stick) | Folder of save files |

### Sony PlayStation Portable (PSP)

| Format | Extensions | Used by | Holds |
|---|---|---|---|
| Encrypted save (as on the console) | `.bin` | PSP, PS Vita (PSP games and Adrenaline), PPSSPP | Game save data |
| Decrypted save data | `.bin` | Save editors, cheat makers, PPSSPP with save encryption turned off | Game save data |

### Sony PlayStation Vita

| Format | Extensions | Used by | Holds |
|---|---|---|---|
| Vita3K folders | `.zip` | Vita3K (the “ux0” folder) | Folder of save files |
| Decrypted save for a PS Vita | `.zip` | PS Vita with Apollo Save Tool (data/savegames) | Folder of save files |

## Formats that can use console keys

These are locked or signed with keys that belong to the console's maker, or to CodeBreaker. SaveSwap does not include them. You can add your own key file under Formats, Console keys.

| Format | Without keys |
|---|---|
| PSP saves | Use a copy that is not locked, and open it as “Decrypted save data”. Apollo Save Tool exports one on a PSP or PS Vita. PPSSPP makes one if you set EncryptSave to False in its ppsspp.ini and save again in the game. |
| PS3 saves | Use a copy that is not locked, such as a save from RPCS3 or one exported with Apollo Save Tool. If it still has a PARAM.PFD file, take that file out first. PS3 games that do not lock their files work without keys. |
| PS1 and PS2 saves for PS3, PSP and Vita (.psv, .vmp) | Opening works. New files are made without a signature. Apollo Save Tool can sign them on the console. For Apollo you can also use .mcs or .psu, which need no signature. |
| PocketStation for PS Vita (.mcx) | To open one, use MemcardRex and save it as .mcr, which works here. This format cannot be written without keys, but the other PlayStation formats can. |
| Wii SD card saves | In Dolphin, choose Tools, Import Wii Save. Then right-click the game, choose Open Wii Save Folder, and open the save file from there. If the import fails, start the game in Dolphin once first. |
| CodeBreaker saves (.cbs) | mymc+ can open this file and save it as .psu, which works here. Apollo Save Tool on a PS3 can do the same. |

Some of the keys are only used for a check. SaveSwap skips such a check if its key is missing, and says so where it matters.

## Formats that need a second file

| Format | Extra file | Why |
|---|---|---|
| Goomba, PocketNES, SMS Advance, Switch Online Game Boy, GameShark `.sps` (writing) | The game's ROM | The save stores the game's name or checksum, taken from the ROM. |
| PSP encrypted saves | `PARAM.SFO` and the game key | The save is encrypted with a key that belongs to the game. The oldest games need no key. |
| Dreamcast `.vms` (reading) | The matching `.vmi` | Only the `.vmi` holds the save's real file name. |
| Famicom Disk System `.ips` and `.ups` | The original `.fds` disk | The save holds only what changed on the disk. |
| Neo Geo Pocket saves from or for ares | The game's ROM | ares keeps the whole cartridge, so the ROM shows what changed. |
| FinalBurn Neo `.fs` (writing) | A `.fs` file the emulator made for that game | It names the game and emulator version. |
| PS3 saves | The game's key ("secure file ID"), typed or from a `games.conf` list | Each game encrypts its saves with its own key. |

Open them together with the save, or add them afterwards. Nothing is uploaded.

## Saves that are folders

3DS, Wii U, Switch, PS3, PS4, PS Vita, Xbox and Xbox 360 saves are folders of files. So are PCSX2's folder memory cards. Drop the whole folder or a zip of it. The result is always a zip, laid out so it can be copied straight into place.

- **3DS, Wii U and Switch:** save managers such as Checkpoint, JKSM, JKSV and SaveMii already write out plain files. Emulators keep the same files, so only the folders change. Saves taken straight off the console without such a tool are encrypted and cannot be opened.
- **PS3:** a save from the console is encrypted and RPCS3 needs it plain. The app converts both ways. A save going back to a PS3 keeps its old signature, so it only fits the account it came from. Apollo Save Tool can resign it for another one.
- **PS Vita and PS4:** only decrypted saves, such as those from Vita3K, shadPS4 and Apollo Save Tool. Files are moved to the right folders and never changed.
- **Xbox:** xemu keeps saves inside its disk image (`.qcow2`). The app takes them out but does not write into the image.
- **Xbox 360:** packages are unpacked into Xenia's folders. They cannot be packed again, because only a console can sign them.

## How sure each format is

**Checked byte for byte against real sample files**

- Nintendo: N64 SRAM, FlashRAM, EEPROM and Controller Paks; Switch Online NES, N64, Game Boy and Genesis; GameCube cards, GCI and MaxDrive, including the F-Zero GX and Phantasy Star Online card locks; GameShark `.sps`, where the checksum matches a genuine file; GameShark SP.
- Wii Virtual Console: NES, N64, PC Engine, Master System and Genesis.
- Emulators on flash carts: Goomba, PocketNES and SMS Advance (reading); GB64, Neon64 and the EverDrive 64 NES emulator (both ways).
- Sega: Sega CD with its error correction; Mega SD; MiSTer Genesis and Saturn; Saturn raw, expanded, BUP, YabaSanshiro and Saroo; Dreamcast VMU, DCI and VMS.
- Sony: PS1 raw, DexDrive, PSP/Vita `.vmp` and PS3 `.psv`; PS2 cards, `.psu`, `.max`, `.cbs`, `.sps` and `.psv`; one PSP game save, decrypted and encrypted again.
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

- PS Vita and PS4 saves that are still encrypted, and all PS5, Xbox One and newer saves. Each console encrypts them with its own keys. PS1 saves from a Vita or PSP (`.vmp`) work, and so do PSP saves from a Vita.
- 3DS and Switch save images that are still encrypted or packed. Export them with a save manager on the console.
- Writing Xbox 360 packages, xemu disk images, Wii `data.bin`, `.cbs`, PS2 `.sps`, GameShark SP and Action Replay DS files. They can be opened.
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
